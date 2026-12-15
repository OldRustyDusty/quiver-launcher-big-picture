//! Minimal localhost HTTP/1.1 transport for the opt-in test control MCP server.
//! Binds strictly to `127.0.0.1`, refuses any request with an `Origin` header (blocking browser CSRF),
//! and verifies `Authorization: Bearer <token>` in constant time.

use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, PartialEq, Eq)]
pub struct HttpRequest {
    pub method: String,
    pub path: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct HttpResponse {
    pub status: u16,
    pub reason: &'static str,
    pub content_type: &'static str,
    pub body: Vec<u8>,
}

impl HttpResponse {
    pub fn json(status: u16, reason: &'static str, value: &serde_json::Value) -> Self {
        Self { status, reason, content_type: "application/json; charset=utf-8", body: serde_json::to_vec(value).unwrap_or_else(|_| b"{}".to_vec()) }
    }

    pub fn empty(status: u16, reason: &'static str) -> Self {
        Self { status, reason, content_type: "application/json; charset=utf-8", body: Vec::new() }
    }

    pub fn text(status: u16, reason: &'static str, msg: &str) -> Self {
        Self { status, reason, content_type: "text/plain; charset=utf-8", body: msg.as_bytes().to_vec() }
    }

    fn header_value<'a>(req: &'a HttpRequest, name: &str) -> Option<&'a str> {
        req.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

/// Constant-time byte comparison for bearer tokens.
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Validates origin rejection, bearer auth, method, and path before passing the JSON body to MCP.
pub fn check_access(req: &HttpRequest, expected_token: &str) -> Result<(), HttpResponse> {
    if HttpResponse::header_value(req, "origin").is_some() {
        return Err(HttpResponse::text(403, "Forbidden", "Browser cross-origin requests are not allowed."));
    }
    let Some(auth) = HttpResponse::header_value(req, "authorization") else {
        return Err(HttpResponse::text(401, "Unauthorized", "Missing Authorization header."));
    };
    let Some(presented) = auth.strip_prefix("Bearer ").or_else(|| auth.strip_prefix("bearer ")) else {
        return Err(HttpResponse::text(401, "Unauthorized", "Expected Bearer token."));
    };
    if !constant_time_eq(presented.trim().as_bytes(), expected_token.as_bytes()) {
        return Err(HttpResponse::text(401, "Unauthorized", "Invalid bearer token."));
    }
    let path = req.path.split('?').next().unwrap_or(&req.path);
    if path != "/mcp" {
        return Err(HttpResponse::text(404, "Not Found", "Only POST /mcp is served."));
    }
    if req.method != "POST" {
        return Err(HttpResponse::text(405, "Method Not Allowed", "Use POST /mcp."));
    }
    Ok(())
}

pub async fn serve<F, Fut>(listener: TcpListener, token: String, handler: F)
where
    F: Fn(Vec<u8>) -> Fut + Send + Sync + 'static,
    Fut: std::future::Future<Output = HttpResponse> + Send + 'static,
{
    let token = Arc::new(token);
    let handler = Arc::new(handler);
    loop {
        let Ok((stream, _peer)) = listener.accept().await else {
            break;
        };
        let token = Arc::clone(&token);
        let handler = Arc::clone(&handler);
        tokio::spawn(async move {
            let _ = handle_connection(stream, &token, handler).await;
        });
    }
}

async fn handle_connection<F, Fut>(mut stream: TcpStream, token: &str, handler: Arc<F>) -> std::io::Result<()>
where
    F: Fn(Vec<u8>) -> Fut + Send + Sync + 'static,
    Fut: std::future::Future<Output = HttpResponse> + Send + 'static,
{
    let response = match read_request(&mut stream).await {
        Ok(req) => match check_access(&req, token) {
            Ok(()) => handler(req.body).await,
            Err(resp) => resp,
        },
        Err(resp) => resp,
    };
    write_response(&mut stream, &response).await
}

async fn read_request(stream: &mut TcpStream) -> Result<HttpRequest, HttpResponse> {
    let mut buf = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];
    let header_end = loop {
        if let Some(pos) = find_header_end(&buf) {
            break pos;
        }
        if buf.len() >= MAX_HEADER_BYTES {
            return Err(HttpResponse::text(431, "Request Header Fields Too Large", "Headers too large."));
        }
        let n = tokio::time::timeout(std::time::Duration::from_secs(10), stream.read(&mut chunk))
            .await
            .map_err(|_| HttpResponse::text(408, "Request Timeout", "Timed out reading headers."))?
            .map_err(|_| HttpResponse::text(400, "Bad Request", "Read failed."))?;
        if n == 0 {
            return Err(HttpResponse::text(400, "Bad Request", "Empty request."));
        }
        buf.extend_from_slice(&chunk[..n]);
    };

    let head = std::str::from_utf8(&buf[..header_end]).map_err(|_| HttpResponse::text(400, "Bad Request", "Invalid UTF-8 headers."))?;
    let mut lines = head.split("\r\n");
    let request_line = lines.next().ok_or_else(|| HttpResponse::text(400, "Bad Request", "Missing request line."))?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().ok_or_else(|| HttpResponse::text(400, "Bad Request", "Missing method."))?.to_string();
    let path = parts.next().ok_or_else(|| HttpResponse::text(400, "Bad Request", "Missing path."))?.to_string();

    let mut headers = Vec::new();
    let mut content_length: usize = 0;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let k = k.trim().to_string();
            let v = v.trim().to_string();
            if k.eq_ignore_ascii_case("content-length") {
                content_length = v.parse::<usize>().map_err(|_| HttpResponse::text(400, "Bad Request", "Invalid Content-Length."))?;
            }
            headers.push((k, v));
        }
    }

    if content_length > MAX_BODY_BYTES {
        return Err(HttpResponse::text(413, "Payload Too Large", "Request body exceeds 2 MiB limit."));
    }

    let body_start = header_end + 4;
    let mut body = buf[body_start..].to_vec();
    while body.len() < content_length {
        let remaining = content_length - body.len();
        let to_read = remaining.min(chunk.len());
        let n = tokio::time::timeout(std::time::Duration::from_secs(10), stream.read(&mut chunk[..to_read]))
            .await
            .map_err(|_| HttpResponse::text(408, "Request Timeout", "Timed out reading body."))?
            .map_err(|_| HttpResponse::text(400, "Bad Request", "Body read failed."))?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(content_length);

    Ok(HttpRequest { method, path, headers, body })
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

async fn write_response(stream: &mut TcpStream, resp: &HttpResponse) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        resp.status,
        resp.reason,
        resp.content_type,
        resp.body.len()
    );
    stream.write_all(head.as_bytes()).await?;
    if !resp.body.is_empty() {
        stream.write_all(&resp.body).await?;
    }
    stream.flush().await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(method: &str, path: &str, headers: Vec<(&str, &str)>) -> HttpRequest {
        HttpRequest { method: method.into(), path: path.into(), headers: headers.into_iter().map(|(k, v)| (k.into(), v.into())).collect(), body: Vec::new() }
    }

    #[test]
    fn rejects_origin_header_even_with_valid_token() {
        let r = req("POST", "/mcp", vec![("Origin", "https://evil.example"), ("Authorization", "Bearer 0123456789abcdef")]);
        let err = check_access(&r, "0123456789abcdef").unwrap_err();
        assert_eq!(err.status, 403);
    }

    #[test]
    fn rejects_missing_or_wrong_token() {
        let missing = req("POST", "/mcp", vec![]);
        assert_eq!(check_access(&missing, "0123456789abcdef").unwrap_err().status, 401);

        let wrong = req("POST", "/mcp", vec![("Authorization", "Bearer wrong-token-1234")]);
        assert_eq!(check_access(&wrong, "0123456789abcdef").unwrap_err().status, 401);
    }

    #[test]
    fn accepts_valid_post_mcp_and_rejects_other_methods_or_paths() {
        let ok = req("POST", "/mcp", vec![("Authorization", "Bearer 0123456789abcdef")]);
        assert!(check_access(&ok, "0123456789abcdef").is_ok());

        let get = req("GET", "/mcp", vec![("Authorization", "Bearer 0123456789abcdef")]);
        assert_eq!(check_access(&get, "0123456789abcdef").unwrap_err().status, 405);

        let other = req("POST", "/other", vec![("Authorization", "Bearer 0123456789abcdef")]);
        assert_eq!(check_access(&other, "0123456789abcdef").unwrap_err().status, 404);
    }

    #[test]
    fn constant_time_eq_handles_equal_and_unequal_slices() {
        assert!(constant_time_eq(b"secret-token-1234", b"secret-token-1234"));
        assert!(!constant_time_eq(b"secret-token-1234", b"secret-token-1235"));
        assert!(!constant_time_eq(b"short", b"longer"));
    }
}
