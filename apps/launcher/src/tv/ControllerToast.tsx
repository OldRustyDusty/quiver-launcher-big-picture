/**
 * Desktop mode: when a controller is turned on, a note offers TV mode; its Menu button (Start), which the desktop
 * leaves unbound, or a click opens it. A stays the desktop's. Not Start when the player gave it to something else.
 * TV mode's Settings → "Offer TV mode when a controller connects" turns it off.
 */
import { useEffect, useRef, useState } from "react";
import { Gamepad2, X } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { native } from "../native";
import { useLauncher } from "../store";
import { DEFAULT_PAD, label, withDefaults } from "../spatial";
import { usePadLabels } from "../pad-hints";

const SHOWN_FOR = 10_000;

export function ControllerToast({ enabled, onOpen }: { enabled: boolean; onOpen: () => void }) {
  const [shown, setShown] = useState<string | null>(null);
  const known = useRef<number | null>(null);
  const { settings } = useLauncher();
  const labels = usePadLabels();
  const startFree = !Object.values(withDefaults(settings.pad, DEFAULT_PAD)).some((bound) => bound.includes("Start"));

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (names: string[]) => {
      // The first list is what was already connected; only a new pad after that is news.
      if (known.current !== null && names.length > known.current) {
        setShown(names.at(-1) ?? t({ message: "Controller", comment: "A controller that gives no name of its own, as in “Controller connected”" }));
        clearTimeout(timer);
        timer = setTimeout(() => setShown(null), SHOWN_FOR);
      }
      known.current = names.length;
    };
    void native.controllers().then(update, () => {});
    const off = native.onControllers(update);
    return () => {
      clearTimeout(timer);
      void off.then((stop) => stop());
    };
  }, [enabled]);

  // Start on the pad that was just turned on.
  useEffect(() => {
    if (!shown || !startFree) return;
    const pad = listen<{ key: string; down: boolean }>("pad", ({ payload }) => {
      if (payload.key === "Start" && payload.down) {
        setShown(null);
        onOpen();
      }
    });
    return () => void pad.then((stop) => stop());
  }, [shown, onOpen, startFree]);

  if (!enabled || !shown) return null;
  const name = shown;
  const button = label("pad", "Start", labels ?? { kind: "xbox", south: "A", east: "B", west: "X", north: "Y" });
  return (
    <div
      className="tv-toast fixed right-6 bottom-6 z-2000 flex items-center gap-3 rounded-[14px] border border-accent/40 bg-raised/95 py-3 pr-3 pl-4 text-fg shadow-[0_18px_48px_var(--shadow)] backdrop-blur-md animate-[tv-toast-in_260ms_cubic-bezier(0.2,0.8,0.2,1)]"
      role="status"
    >
      <Gamepad2 aria-hidden="true" className="size-7 shrink-0 text-accent" />
      <button
        type="button"
        className="tv-toast-main flex cursor-pointer flex-col gap-0.5 border-0 bg-transparent p-0 text-left font-[inherit] text-inherit"
        onClick={() => {
          setShown(null);
          onOpen();
        }}
      >
        <strong className="text-sm font-semibold text-strong">
          <Trans comment="{name} is a controller's name">{name} connected</Trans>
        </strong>
        <span className="text-[13px] text-muted">
          {startFree ? (
            <Trans comment="{button} is the controller's Menu button, as it's labelled (Menu, Options, +)">
              Press <b className="tv-toast-a box-border inline-grid h-[18px] min-w-[18px] place-items-center rounded-[9px] bg-strong px-1.5 text-[11px] font-bold text-bg">{button}</b> for TV mode
            </Trans>
          ) : (
            <Trans>Open TV mode</Trans>
          )}
        </span>
      </button>
      <button
        type="button"
        className="tv-toast-close grid cursor-pointer place-items-center rounded-md border-0 bg-transparent p-1 text-muted hover:bg-field hover:text-strong"
        aria-label={t`Dismiss`}
        onClick={() => setShown(null)}
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
