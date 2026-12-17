#!/usr/bin/env bash
# What a CI job needs to build the launcher for Linux on Chromium (Tauri's CEF runtime, apps/launcher/CEF-SPIKE.md)
# with apps/launcher/scripts/tauri-cef.sh, on Ubuntu 22.04. Run it after the System libraries step; the job caches
# ~/.cache/tauri-cef-cli and ~/.cache/cef, keyed on REV and Cargo.cef.lock.
set -euo pipefail

# The CEF build of the Tauri CLI, from Readest's fork of feat/cef: its AppImage bundling deploys the NSS and audio
# libraries Chromium loads at run time.
REV=6beeb209b5514f597a26f48b7a5b9fe4c59b5f12
cli=$HOME/.cache/tauri-cef-cli

# patchelf for the AppImage bundling; NSS, ALSA, PulseAudio and libxkbcommon-x11 for the bundler to copy in.
# CI workflows install these inside the cached System libraries step; fall back to apt-install.sh when invoked standalone.
# Ubuntu 24.04 and later (the aarch64 job) name ALSA's library package libasound2t64.
lib=/usr/lib/$(uname -m)-linux-gnu
asound=libasound2; apt-cache show libasound2t64 > /dev/null 2>&1 && asound=libasound2t64
if ! command -v patchelf >/dev/null 2>&1 \
  || [ ! -e $lib/libxkbcommon-x11.so.0 ] \
  || { [ ! -e $lib/nss/libsoftokn3.so ] && [ ! -e $lib/libsoftokn3.so ]; } \
  || [ ! -e $lib/libasound.so.2 ] \
  || [ ! -e $lib/libpulse.so.0 ]; then
  "$(dirname "$0")/apt-install.sh" patchelf libnss3 "$asound" libpulse0 libxkbcommon-x11-0
fi

# Ubuntu keeps NSS's modules in nss/, where the bundler doesn't look. Without them in the AppImage, Chromium loads the
# player's own, which on SteamOS need a newer glibc than the bundle's, and aborts.
# Some are links into nss/ there already (libfreebl3, libfreeblpriv3 on GitHub's runner), which the bundler follows
# into the AppImage's lib/nss/, where libsoftokn3 doesn't look for them: a real copy goes in their place.
# Ubuntu 24.04 and later keep them in <triple>/ already, with no nss/.
if [ -d "$lib/nss" ]; then
  for f in "$lib"/nss/*.so; do
    [ -e "$f" ] || continue
    t=$lib/${f##*/}
    [ -L "$t" ] && sudo rm "$t"
    [ -e "$t" ] || sudo cp "$f" "$t"
  done
fi

[ -x "$cli/bin/cargo-tauri" ] || cargo install --git https://github.com/readest/tauri --rev "$REV" tauri-cli --locked --root "$cli"
echo "TAURI_CEF_CLI=$cli/bin/cargo-tauri" >> "$GITHUB_ENV"
# cef-dll-sys and the CLI take the CEF distribution from here, downloading it only when it's missing.
echo "CEF_PATH=$HOME/.cache/cef" >> "$GITHUB_ENV"
