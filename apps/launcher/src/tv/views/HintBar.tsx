/**
 * The footer: Menu on the left, always, and Search beside it while a tab is
 * in front (nothing open over it); on the right what the buttons do now,
 * which is always the top handler's hints.
 */
import { useSyncExternalStore, type PointerEvent } from "react";
import { t } from "@lingui/core/macro";
import { useTv } from "../context";
import { Glyph } from "./Glyph";
import type { InputAction } from "../input/actions";
import { LAYER } from "../input/router";

/** Pressing a hint with the mouse presses its button, held as long as the mouse is, so holds work too. */
function useHintPress() {
  const { router } = useTv();
  return (action: InputAction) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      router.dispatch({ action, phase: "press" });
    },
    onPointerUp: () => router.dispatch({ action, phase: "release" }),
    onPointerCancel: () => router.dispatch({ action, phase: "release" }),
  });
}

export function HintBar() {
  const { router, family } = useTv();
  const press = useHintPress();
  useSyncExternalStore(router.subscribe, router.snapshot);
  // On a keyboard, what it does by itself (typing on the on-screen keyboard) needs no hint.
  const hints = router.hints().filter((hint) => !(family === "keyboard" && hint.key === null));
  // Hide the left Menu shortcut while a modal dialog (e.g., UpdatePrompt) claims the menu button for a dialog action.
  const showMenu = router.topLayer !== LAYER.dialog;
  const hintCls =
    "tv-hint inline-flex items-center gap-2 animate-[tv-fade_160ms_ease] [.tv-root.tv-pointer_&]:cursor-pointer";
  return (
    <footer className="tv-hints relative row-start-3 z-20 flex items-center gap-6 border-t border-line bg-[#090c12d9] px-8 text-sm font-semibold backdrop-blur-[min(calc(var(--u)*14),24px)]">
      {showMenu && (
        <span className={`${hintCls} tv-hint-menu text-muted`} role="button" {...press("menu")}>
          <Glyph action="menu" />
          {t({ message: "Menu", comment: "TV mode's controller hint: what Start does, opening its menu (Settings)" })}
        </span>
      )}
      {router.topLayer === LAYER.view && (
        <span className={`${hintCls} tv-hint-menu text-muted`} role="button" {...press("search")}>
          <Glyph action="search" />
          {t({ message: "Search", comment: "TV mode's controller hint: what Select (View) does, opening the search" })}
        </span>
      )}
      <span className="tv-hints-right ml-auto flex items-center gap-6">
        {hints.map((hint) => (
          <span key={hint.action} className={hintCls} role="button" {...press(hint.action)}>
            <Glyph action={hint.action} keyControl={hint.key ?? undefined} />
            {hint.label}
            {hint.hold && (
              <span className="tv-hold-note rounded-sm bg-white/8 px-1.5 py-[calc(var(--u)*1)] text-[calc(var(--u)*11)] font-bold tracking-[0.04em] text-muted uppercase">
                {t({ message: "hold", comment: "After a controller hint, such as Cancel: the button must be held down to do it" })}
              </span>
            )}
          </span>
        ))}
      </span>
    </footer>
  );
}
