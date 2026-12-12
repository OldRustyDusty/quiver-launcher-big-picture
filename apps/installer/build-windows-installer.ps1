<#
.SYNOPSIS
  Packages the custom Quiver Launcher Windows installer (QuiverLauncher_<version>_x64-setup.exe).

.DESCRIPTION
  Compresses quiver-launcher.exe and quiver-uninstall.exe with zstd and embeds them into
  quiver-setup.exe. When -Sign is passed, Authenticode-signs quiver-launcher.exe,
  quiver-uninstall.exe, and the final setup executable using SIGNTOOL / SIGN_DLIB / SIGN_METADATA.
#>
[CmdletBinding()]
param(
    [string]$AppExe = "apps\launcher\src-tauri\target\release\quiver-launcher.exe",
    [string]$OutPath = "",
    [string]$SignedAppOut = "",
    [switch]$Sign
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Push-Location $repoRoot
try {
    $tauriConf = Get-Content "apps\launcher\src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
    $version = $tauriConf.version

    if (-not (Test-Path $AppExe)) {
        throw "Launcher binary not found at '$AppExe'. Run 'pnpm --filter @quiver/launcher tauri build --no-bundle' first."
    }

    if ([string]::IsNullOrWhiteSpace($OutPath)) {
        $OutPath = "apps\installer\target\release\QuiverLauncher_${version}_x64-setup.exe"
    }

    function Invoke-CodeSign([string]$FilePath) {
        if (-not $Sign) { return }
        if (-not $env:SIGNTOOL -or -not $env:SIGN_DLIB -or -not $env:SIGN_METADATA) {
            throw "-Sign requires SIGNTOOL, SIGN_DLIB, and SIGN_METADATA environment variables."
        }
        Write-Host "Signing $FilePath..."
        & $env:SIGNTOOL sign /v /fd SHA256 /tr http://timestamp.acs.microsoft.com /td SHA256 `
            /dlib $env:SIGN_DLIB /dmdf $env:SIGN_METADATA $FilePath
        if ($LASTEXITCODE -ne 0) {
            throw "signtool failed for $FilePath with exit code $LASTEXITCODE"
        }
    }

    $manifest = "apps\installer\Cargo.toml"
    $staging = "apps\installer\target\staging"
    $payloadDir = Join-Path $staging "payload"
    if (Test-Path $staging) {
        Remove-Item -Recurse -Force $staging
    }
    New-Item -ItemType Directory -Force $payloadDir | Out-Null

    Write-Host "Building quiver-uninstall and pack-payload..."
    & cargo build --manifest-path $manifest --release --bin quiver-uninstall --bin pack-payload
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $stagedApp = Join-Path $staging "quiver-launcher.exe"
    $stagedUninstall = Join-Path $staging "uninstall.exe"
    Copy-Item $AppExe $stagedApp -Force
    Copy-Item "apps\installer\target\release\quiver-uninstall.exe" $stagedUninstall -Force

    Invoke-CodeSign $stagedApp
    Invoke-CodeSign $stagedUninstall

    if (-not [string]::IsNullOrWhiteSpace($SignedAppOut)) {
        $signedDir = Split-Path -Parent $SignedAppOut
        if ($signedDir) { New-Item -ItemType Directory -Force $signedDir | Out-Null }
        Copy-Item $stagedApp $SignedAppOut -Force
    }

    Write-Host "Compressing installer payload..."
    & "apps\installer\target\release\pack-payload.exe" $stagedApp $stagedUninstall $payloadDir
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "Building quiver-setup (v$version)..."
    $env:QUIVER_SETUP_PAYLOAD_DIR = (Resolve-Path $payloadDir).Path
    try {
        & cargo build --manifest-path $manifest --release --bin quiver-setup --features embed-payload
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Remove-Item Env:QUIVER_SETUP_PAYLOAD_DIR -ErrorAction SilentlyContinue
    }

    $outDir = Split-Path -Parent $OutPath
    if ($outDir) { New-Item -ItemType Directory -Force $outDir | Out-Null }
    Copy-Item "apps\installer\target\release\quiver-setup.exe" $OutPath -Force

    Invoke-CodeSign $OutPath

    $sizeMb = [math]::Round((Get-Item $OutPath).Length / 1MB, 2)
    Write-Host "Built Windows installer: $OutPath ($sizeMb MB)"
} finally {
    Pop-Location
}
