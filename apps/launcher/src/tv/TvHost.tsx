/**
 * TV mode: a fullscreen, controller-first layer over the launcher, mounted around <App/> (main.tsx). The desktop
 * stays mounted underneath, inert, so both share one store and leaving TV mode finds the desktop as it was. This is
 * what the desktop always has of it; TV mode itself (TvMode.tsx) loads when it opens.
 */
import { Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLauncher } from "../store";
import { FilePicker } from "../file-picker";
import { OwnCopyPrompt } from "../own-copy-setup";
import { Notice, PlaceAppPrompt, SavesConflictPrompt, SavesFullPrompt, SavesPlacesPrompt, SetupPrompt, UnverifiedPrompt } from "../App";
import { PortPreparePrompt } from "../port-prepare";
import { tvNative } from "./tvNative";
import { useTvMode, useTvSettings } from "./mode";
import { useWindowHeight } from "./useWindowHeight";
import { ControllerToast } from "./ControllerToast";
import { useFailures } from "./programs/usePrograms";
import { romNeed } from "./programs/romNeed";

// Loaded when first wanted: a desktop that never opens TV mode, or never has a game ask for its ROM, never loads them.
const TvMode = lazy(() => import("./TvMode"));
const RomDialogDesktop = lazy(() => import("./programs/RomDialog").then((m) => ({ default: m.RomDialogDesktop })));

export function TvHost({ children }: { children: ReactNode }) {
  const tv = useTvMode();
  const { settings } = useTvSettings();
  const { settings: launcherSettings, settingUpCopy, savesConflict, savesFull, savesPlaces, preparing, asking: askingInstall, askingSetup, placing, notice } = useLauncher();
  const [debug, setDebug] = useState(false);
  /** The launcher's file browser is open (Steam's Game Mode): over TV mode, which lets it have the controls. */
  const [picking, setPicking] = useState(false);
  const height = useWindowHeight();
  // Games that fail right after starting, in both modes.
  useFailures();
  const turnOn = useCallback(() => tv.set(true), [tv]);
  const askingForRom = useSyncExternalStore(romNeed.subscribe, romNeed.get) !== null;
  /**
   * A question Play or an install waits for (the player's own copy of the game, the port's own setup, which saves to
   * keep, installing a release Quiver hasn't verified, opening a setup program, where to install it), or a notice to
   * read and close, is open over TV mode, which lets it have the controls too. Left under the desktop, TV mode would
   * show the install downloading for ever, or do nothing.
   * When PortPreparePrompt is minimized ("Keep using Quiver"), `preparing.hidden` is true and it shouldn't block TV input.
   */
  const preparingModal = Boolean(preparing && (!preparing.hidden || preparing.failed));
  const asking = Boolean(settingUpCopy || preparingModal || savesConflict || savesFull || savesPlaces || askingInstall || askingSetup || placing || notice?.stays);

  // spatial.ts's data-navigating, copied from html onto the dialogs' layer as data-ring: its focus ring (app.css) then
  // restyles only what's in the layer as the mouse or the keys take over, not the whole page.
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const copy = () => layer.current?.toggleAttribute("data-ring", root.hasAttribute("data-navigating"));
    copy();
    const watch = new MutationObserver(copy);
    watch.observe(root, { attributes: true, attributeFilter: ["data-navigating"] });
    return () => watch.disconnect();
  }, []);

  // Started with --tv-mode (a Steam shortcut's), or QUIVER_TV_DEBUG=1.
  useEffect(() => {
    void tvNative.launchArgs().then((args) => {
      setDebug(Boolean(args?.debug));
      if (args?.tvMode) turnOn();
    }, () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="tv-desktop contents" inert={tv.open}>
        {children}
      </div>
      <Suspense>
        {tv.open && <TvMode debug={debug} picking={picking || asking} exit={() => tv.set(false)} />}
        {!tv.open && askingForRom && <RomDialogDesktop />}
      </Suspense>
      {!tv.open && <ControllerToast enabled={settings.offerOnController} onOpen={turnOn} />}
      {/*
        Over both modes, as large in TV mode as the desktop's would be: what Play asks before a game starts (the player's
        own copy of it, the port's own setup, which saves to keep), what an install asks (a release Quiver hasn't
        verified, a setup program, where to install it), the launcher's notices, and over those and every dialog that
        asks for a file or a folder in Steam's Game Mode, the file browser.
      */}
      <div
        ref={layer}
        className="tv-picker-layer relative z-1001"
        style={
          tv.open
            ? ({ zoom: Math.max(1, (height / 1080) * 1.15) * (launcherSettings.scale ?? 1), "--pad-hints": "64px" } as React.CSSProperties)
            : undefined
        }
      >
        <OwnCopyPrompt />
        <PortPreparePrompt />
        <SavesConflictPrompt />
        <SavesPlacesPrompt />
        {tv.open && <SavesFullPrompt onFreeUp={() => tv.set(false)} />}
        <UnverifiedPrompt />
        <SetupPrompt />
        <PlaceAppPrompt />
        <Notice />
        <FilePicker onAsking={setPicking} />
      </div>
    </>
  );
}
