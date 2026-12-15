import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createClient, DEFAULT_API, DEFAULT_CDN, FALLBACK_API } from "./index";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

afterEach(() => {
  vi.useRealTimers();
});

describe("@quiverlauncher/api client", () => {
  it("fails over from DEFAULT_API to FALLBACK_API on transport error, honors cooldown, and probes primary again after cooldown", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 5, 1));

    const calls: string[] = [];
    let primaryDown = true;
    const onFallback = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith(DEFAULT_API) && primaryDown) {
        throw new TypeError("network failed");
      }
      return jsonResponse({ items: [], nextCursor: null });
    });

    const client = createClient(DEFAULT_API, {
      fetch: fetchMock,
      fallbackCooldownMs: 60_000,
      onFallback,
    });

    // First call hits primary, fails with transport error, and succeeds via fallback.
    await client.apps();
    expect(calls).toEqual([`${DEFAULT_API}/apps?limit=48`, `${FALLBACK_API}/apps?limit=48`]);
    expect(onFallback).toHaveBeenCalledTimes(1);

    // Within cooldown, requests go straight to FALLBACK_API without hitting DEFAULT_API.
    calls.length = 0;
    vi.advanceTimersByTime(30_000);
    await client.apps();
    expect(calls).toEqual([`${FALLBACK_API}/apps?limit=48`]);
    expect(onFallback).toHaveBeenCalledTimes(1);

    // Once cooldown elapses and primary recovers, requests return to DEFAULT_API.
    calls.length = 0;
    primaryDown = false;
    vi.advanceTimersByTime(31_000);
    await client.apps();
    expect(calls).toEqual([`${DEFAULT_API}/apps?limit=48`]);
  });

  it("falls back per-request on 5xx without locking cooldown, and calls onUnreachable once when both fail", async () => {
    const calls: string[] = [];
    const onUnreachable = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      return jsonResponse({ error: { message: "bad gateway" } }, 502);
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock, onUnreachable, cdn: null });
    await expect(client.facets()).rejects.toMatchObject({ status: 502, message: "bad gateway" });
    await expect(client.facets()).rejects.toBeInstanceOf(ApiError);
    expect(onUnreachable).toHaveBeenCalledTimes(1);
    // Both calls tried DEFAULT_API first because 5xx does not activate transport cooldown.
    expect(calls.filter((u) => u.startsWith(DEFAULT_API))).toHaveLength(2);
  });

  it("never falls back when given a custom non-default base URL", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      throw new TypeError("offline");
    });

    const client = createClient("http://127.0.0.1:9999/api/v1", { fetch: fetchMock });
    await expect(client.facets()).rejects.toThrow("offline");
    expect(calls).toEqual(["http://127.0.0.1:9999/api/v1/facets"]);
  });

  it("serializes apps() filters, single vs multi params, maker prefixes, hideDevelopers cap, and fresh cache mode", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), init });
      return jsonResponse({ items: [], nextCursor: null });
    });

    const client = createClient("https://test.local/api/v1", { fetch: fetchMock });

    // Single values use the compact legacy param names.
    await client.apps({
      os: "linux",
      projectType: "port",
      console: "maker:nintendo",
      search: "  zelda  ",
      sort: "name",
      fresh: true,
    });
    const first = new URL(seen[0]!.url);
    expect(first.searchParams.get("os")).toBe("linux");
    expect(first.searchParams.get("projectType")).toBe("port");
    expect(first.searchParams.get("maker")).toBe("nintendo");
    expect(first.searchParams.get("search")).toBe("zelda");
    expect(seen[0]!.init?.cache).toBe("no-cache");

    // Multi values use plural params and hideDevelopers is capped at 50 entries.
    const manyDevs = Array.from({ length: 60 }, (_, i) => `dev-${i}`);
    await client.apps({
      platforms: ["windows", "linux"],
      projectTypes: ["port", "tool"],
      consoles: ["n64", "maker:sega", "ps1"],
      hideDevelopers: manyDevs,
    });
    const second = new URL(seen[1]!.url);
    expect(second.searchParams.get("platforms")).toBe("windows,linux");
    expect(second.searchParams.get("projectTypes")).toBe("port,tool");
    expect(second.searchParams.get("consoles")).toBe("n64,ps1");
    expect(second.searchParams.get("makers")).toBe("sega");
    expect(second.searchParams.get("hideDevelopers")!.split(",")).toHaveLength(50);
  });

  it("guards app(), maps 404 to null on optional lookups, and filters matchingGames()", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/apps/bad-shape")) return jsonResponse({ entry: {} });
      if (url.pathname.endsWith("/readme")) return jsonResponse({ error: { message: "nope" } }, 404);
      if (url.pathname.endsWith("/developers/boom")) return jsonResponse({ error: { message: "boom" } }, 500);
      if (url.pathname.endsWith("/games")) {
        return jsonResponse({
          items: [
            { id: "g1", slug: "zelda", title: "Zelda", apps: 2 },
            { id: "g2", slug: "bad", title: "Bad" },
          ],
        });
      }
      return jsonResponse({});
    });

    const client = createClient("https://test.local/api/v1", { fetch: fetchMock });

    await expect(client.app("")).rejects.toMatchObject({ status: 404 });
    await expect(client.app("bad-shape")).rejects.toMatchObject({ status: 404 });
    expect(await client.readme("missing")).toBeNull();
    await expect(client.developer("boom")).rejects.toMatchObject({ status: 500 });

    expect(await client.matchingGames("a")).toEqual([]);
    expect(await client.matchingGames("  zelda ")).toEqual([{ id: "g1", slug: "zelda", title: "Zelda", apps: 2 }]);
  });

  it("rejects malformed JSON and unexpected response envelopes with ApiError(502)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/facets")) return new Response("<html>captive portal</html>", { status: 200 });
      if (url.pathname.endsWith("/apps")) return jsonResponse({ items: "not-an-array", nextCursor: null });
      if (url.pathname.endsWith("/releases")) return jsonResponse({ items: [], nextCursor: 12345 });
      if (url.pathname.endsWith("/readme")) return jsonResponse({ body: "wrong-key" });
      if (url.pathname.endsWith("/setup-file")) return jsonResponse({ text: "ok" });
      if (url.pathname.endsWith("/games/mm")) return jsonResponse({ game: {}, entries: [] });
      if (url.pathname.endsWith("/lists/top")) return jsonResponse({ slug: "top" });
      if (url.pathname.endsWith("/developers/dev")) return jsonResponse({ key: "dev" });
      if (url.pathname.endsWith("/announcements")) return jsonResponse({});
      return jsonResponse({});
    });

    const client = createClient("https://test.local/api/v1", { fetch: fetchMock });

    await expect(client.facets()).rejects.toMatchObject({ status: 502 });
    await expect(client.apps()).rejects.toMatchObject({ status: 502 });
    await expect(client.releases("zelda")).rejects.toMatchObject({ status: 502 });
    await expect(client.readme("zelda")).rejects.toMatchObject({ status: 502 });
    await expect(client.setupFile("zelda")).rejects.toMatchObject({ status: 502 });
    await expect(client.game("mm")).rejects.toMatchObject({ status: 502 });
    await expect(client.sharedList("top")).rejects.toMatchObject({ status: 502 });
    await expect(client.developer("dev")).rejects.toMatchObject({ status: 502 });
    await expect(client.announcements()).rejects.toMatchObject({ status: 502 });
  });

  it("reads static snapshots from DEFAULT_CDN first, handles null readme/setupFile, and falls back to DEFAULT_API on 404 or fresh", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === `${DEFAULT_CDN}/v1/facets.json`) return jsonResponse({ total: 42, consoles: [] });
      if (url === `${DEFAULT_CDN}/v1/announcements.json`) return jsonResponse({ items: [{ id: "a1", message: "hi", parts: [{ text: "hi" }], publishedAt: 1 }] });
      if (url === `${DEFAULT_CDN}/v1/release-status.json`) return jsonResponse({ items: [{ slug: "zelda" }], nextCursor: null, isDone: true });
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/readme.json`) return jsonResponse(null);
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/setup-file.json`) return jsonResponse(null);
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/releases.json`) return jsonResponse({ items: [{ id: "r1" }], nextCursor: null, isDone: true });
      if (url === `${DEFAULT_CDN}/v1/shelves/added-20.json`) return jsonResponse({ items: [{ id: "e1" }], nextCursor: "c1", isDone: false });
      if (url === `${DEFAULT_CDN}/v1/apps/brand-new.json`) return new Response("missing", { status: 404 });
      if (url === `${DEFAULT_API}/apps/brand-new`) return jsonResponse({ entry: { slug: "brand-new", games: [] }, project: { slug: "brand-new" } });
      if (url.startsWith(`${DEFAULT_API}/apps?`)) return jsonResponse({ items: [{ id: "fresh1" }], nextCursor: null, isDone: true });
      return new Response("unexpected", { status: 500 });
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock });

    expect((await client.facets()).total).toBe(42);
    expect(await client.announcements()).toHaveLength(1);
    expect((await client.releaseStatus()).isDone).toBe(true);
    expect(await client.readme("zelda")).toBeNull();
    expect(await client.setupFile("zelda")).toBeNull();
    expect((await client.releases("zelda", 5)).items).toHaveLength(1);
    expect((await client.apps({ sort: "added", limit: 20 })).items).toHaveLength(1);
    // Zero DEFAULT_API calls so far!
    expect(calls.filter((u) => u.startsWith(DEFAULT_API))).toHaveLength(0);

    // 404 on CDN falls back cleanly to DEFAULT_API.
    expect((await client.app("brand-new")).entry.slug).toBe("brand-new");
    expect(calls.slice(-2)).toEqual([`${DEFAULT_CDN}/v1/apps/brand-new.json`, `${DEFAULT_API}/apps/brand-new`]);

    // `fresh: true` bypasses CDN and goes straight to DEFAULT_API.
    await client.apps({ sort: "added", limit: 20, fresh: true });
    expect(calls.at(-1)).toMatch(/^https:\/\/api\.quiverlauncher\.com\/api\/v1\/apps\?/);
  });

  it("cools down CDN on transport failure so blocked networks don't stall repeated calls", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 5, 1));
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith(DEFAULT_CDN)) throw new TypeError("blocked");
      return jsonResponse({ total: 10, consoles: [] });
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock, fallbackCooldownMs: 60_000 });
    expect((await client.facets()).total).toBe(10);
    expect(calls).toEqual([`${DEFAULT_CDN}/v1/facets.json`, `${DEFAULT_API}/facets`]);

    // Second call skips CDN while in cooldown.
    calls.length = 0;
    vi.advanceTimersByTime(30_000);
    expect((await client.facets()).total).toBe(10);
    expect(calls).toEqual([`${DEFAULT_API}/facets`]);
  });
});
