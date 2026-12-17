/**
 * Along the bottom while a controller is connected: what its buttons do for
 * the focused control (spatial.ts's buttonsNow), labelled as on the controller
 * used last, by the player's bindings. Settings can hide it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "@lingui/core/macro";
import { native, type PadLabels } from "./native";
import { tvModeOn, useLauncher } from "./store";
import { DEFAULT_PAD, buttonsNow, confirmButton, haloMoved, label, pageArea, quickButton, takesText, withDefaults, type Action, type Bindings } from "./spatial";
import { boxZoom } from "./zoom";
import { PadGlyph } from "./pad-glyph";

/**
 * Something the launcher's told of and can ask for (the controllers, what they call their buttons), kept once for
 * every component: one drawn later (an app's page, its tab prompts) has it from its first render, rather than asking
 * again and showing it a moment after the rest. Listening before asking: one there from the start (a Steam Deck's own)
 * is told of at once, maybe before this listens.
 */
function shared<T>(start: T, listen: (handler: (value: T) => void) => Promise<() => void>, ask: () => Promise<T>) {
  let now = start;
  let started = false;
  const told = new Set<() => void>();
  const set = (value: T) => {
    now = value;
    told.forEach((tell) => tell());
  };
  const subscribe = (tell: () => void) => {
    told.add(tell);
    if (!started) {
      started = true;
      void listen(set).then(() => ask()).then(set, () => {});
    }
    return () => void told.delete(tell);
  };
  return function useShared() {
    return useSyncExternalStore(subscribe, () => now);
  };
}

/** The connected controllers' names, kept up to date. */
export const usePads = shared<string[]>([], native.onControllers, () => native.controllers());

/**
 * Beside a row of tabs while a controller's connected: the shoulder button that goes to the tab before (or after) the
 * open one (spatial.ts), as a console's store pages show it; beside a TV mode page's way back, the button that goes back. None where Steam's desktop layout has the controller, whose
 * shoulder buttons aren't Quiver's there, or with the hints turned off.
 */
export function TabPrompt({ step }: { step: "prevTab" | "nextTab" | "back" }) {
  const { settings } = useLauncher();
  const pads = usePads();
  const labels = usePadLabels();
  const binding = withDefaults(settings.pad, DEFAULT_PAD)[step][0];
  if (!pads.length || settings.padOff || settings.padHintsOff || labels?.desktop || !binding) return null;
  const generic = settings.padPrompts === "generic";
  return (
    <span
      className={`tab-prompt shrink-0 self-center rounded-lg bg-field text-xs font-semibold tracking-[0.02em] text-text-3 shadow-[0_2px_0_var(--line-strong),0_4px_10px_var(--shadow)] [.tv-mode_.topbar_&]:mt-0 [.app-page[data-tv]_.app-path_.back-link_&]:m-0 [.app-page[data-tv]_.app-path_.back-link_&]:ml-1 ${
        generic ? "inline-flex px-1.5 py-0.5" : "px-[9px] py-[3px]"
      }`}
      data-step={step}
      data-generic={generic || undefined}
      aria-hidden="true"
    >
      {generic ? <PadGlyph binding={binding} labels={labels} generic /> : label("pad", binding, labels)}
    </span>
  );
}

/** What the controller used last calls its buttons, kept up to date. */
export const usePadLabels = shared<PadLabels | null>(null, native.onControllerLabels, () => native.controllerLabels());

/** The right stick alone ("RightStick", drawn as RS) when it scrolls both ways, else the two bindings. */
function scrollBindings(pad: Bindings) {
  const [up, down] = [pad.scrollUp[0], pad.scrollDown[0]];
  if (up === "RightStickUp" && down === "RightStickDown") return ["RightStick"];
  if (up === "LeftStickUp" && down === "LeftStickDown") return ["LeftStick"];
  return [up, down].filter(Boolean);
}

/** A binding's name, as the controller used last calls it. */
const nameOf = (binding: string, labels: PadLabels | null) => (binding === "RightStick" ? "RS" : binding === "LeftStick" ? "LS" : label("pad", binding, labels));

/** The face buttons by place, for Generic prompts: what the buttons on a card or page are marked with (app.css). */
const FACE_PLACE: Record<string, string> = { South: "south", East: "east", West: "west", North: "north" };

/** What the face buttons do, at the bar's right; the rest (Top, Scroll) at its left, fainter. */
const MAIN: string[] = ["confirm", "options", "quick", "back", "keyboard"];

/**
 * The hints for a controller whose presses come as Steam's desktop layout's keys, whatever the bindings say: A is
 * Enter, so Select, B is Escape, so Back, Y is Space, so Options, and on a text field X brings up Steam's keyboard.
 * Its other buttons are Steam's mouse and keys there, so nothing of Quiver's.
 */
function desktopHints(labels: PadLabels, { buttons, typing }: Now) {
  return buttons.flatMap(([action, does]) => {
    if (action === "confirm" && typing)
      return [{ action: "keyboard", bindings: ["West"], does: t({ message: "Keyboard", comment: "Controller hint: what the button bringing up Steam's on-screen keyboard does" }) }];
    if (action === "confirm") return [{ action, bindings: ["South"], does }];
    if (action === "back") return [{ action, bindings: ["East"], does }];
    // Y is Space there, which spatial.ts takes as Options.
    if (action === "options") return [{ action, bindings: ["North"], does }];
    return [];
  });
}

/** What the buttons do now (spatial.ts's buttonsNow), and whether the focus is on a text field. */
type Now = { buttons: [Action, string][]; typing: boolean };

export function PadHints() {
  const { settings, config } = useLauncher();
  const pads = usePads();
  const labels = usePadLabels();
  // Not under TV mode, which has its own: looking again at every change TV mode made, it searched the whole page each step.
  const shown = pads.length > 0 && !settings.padOff && !settings.padHintsOff && !tvModeOn(settings, config);
  // The button a press of the controller's presses from the focus shows which: the Play or Get that Confirm presses on a
  // library card, where it has a word beside it (not an icon card's round Play, with no room); else the Get (or Play)
  // that Quick action presses (a catalog card's, or the page's), as A opens such a card. Not in Steam's desktop layout,
  // where that button isn't Quiver's (desktopHints).
  const bound = withDefaults(settings.pad, DEFAULT_PAD);
  const quickGlyph = shown && !labels?.desktop && bound.quick[0] ? label("pad", bound.quick[0], labels) : "";
  const confirmGlyph = shown && bound.confirm[0] ? label("pad", bound.confirm[0], labels) : "";
  // Generic prompts: the face button by its place, drawn as four circles (app.css), in place of its name.
  const generic = settings.padPrompts === "generic";
  const quickFace = generic && bound.quick[0] ? (FACE_PLACE[bound.quick[0]] ?? "") : "";
  const confirmFace = generic && bound.confirm[0] ? (FACE_PLACE[bound.confirm[0]] ?? "") : "";
  const glyphs = useRef({ quickGlyph, confirmGlyph, quickFace, confirmFace });
  glyphs.current = { quickGlyph, confirmGlyph, quickFace, confirmFace };
  // Changed only when it does, and the mark taken off and put back restyled the button each time.
  const marked = useRef<HTMLElement | null>(null);
  const mark = useCallback(() => {
    const { quickGlyph, confirmGlyph, quickFace, confirmFace } = glyphs.current;
    const play = confirmGlyph ? confirmButton(document.activeElement) : null;
    const quick = !play && quickGlyph ? quickButton(document.activeElement) : null;
    const button = quick ?? play;
    const glyph = quick ? quickGlyph : confirmGlyph;
    const face = quick ? quickFace : confirmFace;
    if (marked.current !== button) (marked.current?.removeAttribute("data-pad-glyph"), marked.current?.removeAttribute("data-pad-face"));
    if (button && button.getAttribute("data-pad-glyph") !== glyph) button.setAttribute("data-pad-glyph", glyph);
    if (button && face && button.getAttribute("data-pad-face") !== face) button.setAttribute("data-pad-face", face);
    if (button && !face) button.removeAttribute("data-pad-face");
    // The glyph makes its button wider, and moves what's beside it: the focus's box with them.
    if (marked.current !== button) haloMoved();
    marked.current = button;
  }, []);
  useLayoutEffect(mark, [mark, quickGlyph, confirmGlyph, quickFace, confirmFace]);
  useEffect(() => () => (marked.current?.removeAttribute("data-pad-glyph"), marked.current?.removeAttribute("data-pad-face")), []);
  // Looked at again whenever the focus moves, the page changes (a dialog, a menu) or has scrolled, and drawn again
  // only when what it says does: on a Steam Deck, drawing it anew with each frame a held d-pad scrolled the page, and
  // with each step, was most of that time.
  const [now, setNow] = useState<Now>({ buttons: [], typing: false });
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    let settled = 0;
    let said = "";
    const check = () => {
      mark();
      const next = { buttons: buttonsNow(), typing: takesText(document.activeElement) };
      const saying = JSON.stringify(next);
      if (saying !== said) (said = saying), setNow(next);
    };
    check();
    // After the frame that shows the move, not in it: the hints are looked at again (most of a step's work in a large
    // library, the page asked whether a dialog, tabs or a grid show) once the focus box has been drawn where it went.
    let later = 0;
    const soon = () => (frame ||= requestAnimationFrame(() => (later = window.setTimeout(() => ((frame = 0), check())))));
    // Scrolling changes only Top, Scroll and Show (spatial.ts's buttonsNow): looked at once it stops.
    const scrolled = () => {
      clearTimeout(settled);
      settled = window.setTimeout(soon, 150);
    };
    // The button the focus's controls press marked as the focus comes to it, before it's drawn; the rest after.
    const focused = () => (mark(), soon());
    document.addEventListener("focusin", focused);
    document.addEventListener("focusout", soon);
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    // Not its own changes, which would have it go round again.
    const changes = new MutationObserver((records) => records.some((r) => !bar.current?.contains(r.target)) && soon());
    changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
      clearTimeout(settled);
      document.removeEventListener("focusin", focused);
      document.removeEventListener("focusout", soon);
      window.removeEventListener("scroll", scrolled, { capture: true });
      changes.disconnect();
    };
    // Again with the settings, the language among them, which what it says is in.
  }, [shown, settings, mark]);
  // The page leaves room for it at the bottom (app.css, and spatial.ts scrolls out from under it).
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (!shown || !bar.current) {
      root.removeProperty("--pad-hints");
      return;
    }
    // Set only when its height changes: as the hints change, it gets wider or narrower, and each new value on the
    // page's root restyled the whole page.
    const room = new ResizeObserver(() => {
      const height = `${bar.current?.offsetHeight ?? 0}px`;
      if (root.getPropertyValue("--pad-hints") !== height) root.setProperty("--pad-hints", height);
    });
    room.observe(bar.current);
    return () => {
      room.disconnect();
      root.removeProperty("--pad-hints");
    };
  }, [shown]);
  // Beside the library's sidebar when it shows (the Sidebar layout), which runs to the window's bottom, and
  // as tall as the strip along its foot (app.css makes that as tall as this), so their tops are one line.
  // The page runs on under it there, so it stops at the page's scrollbar.
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(0);
  const [foot, setFoot] = useState(0);
  useLayoutEffect(() => {
    if (!shown) return;
    const side = document.querySelector<HTMLElement>(".library-sidebar");
    const strip = side?.querySelector<HTMLElement>(".sidebar-foot");
    const measure = () => {
      const showing = Boolean(side?.getClientRects().length);
      // The interface size zooms the page; the bar's place is set in unzoomed pixels (zoom.ts).
      setLeft(showing ? Math.round(side!.getBoundingClientRect().right / boxZoom()) : 0);
      const page = pageArea();
      setRight(showing ? page.offsetWidth - page.clientWidth : 0);
      setFoot(showing ? (strip?.offsetHeight ?? 0) : 0);
    };
    measure();
    // As it's dragged wider or narrower, and as the window changes size.
    const resized = side ? new ResizeObserver(measure) : undefined;
    if (side) resized?.observe(side);
    if (strip) resized?.observe(strip);
    window.addEventListener("resize", measure);
    return () => {
      resized?.disconnect();
      window.removeEventListener("resize", measure);
    };
  });
  if (!shown) return null;
  const hints = labels?.desktop
    ? desktopHints(labels, now)
    : now.buttons.flatMap(([action, does]) => {
        const bindings = action === "scrollDown" ? scrollBindings(bound) : bound[action].slice(0, 1);
        return bindings.length ? [{ action: action as string, bindings, does }] : [];
      });
  const hint = ({ action, bindings, does }: (typeof hints)[number]) => {
    const isMinor = !MAIN.includes(action);
    return (
      <span key={action} className={`inline-flex items-center gap-2${isMinor ? " opacity-55" : ""}`} data-action={action} data-minor={isMinor ? "" : undefined}>
        {generic ? (
          <span className="pad-glyph pad-glyph-drawn inline-flex h-auto min-w-0 gap-0.5 border-0 p-0 text-strong [&_.pad-shape]:size-6">
            {bindings.map((b) => (
              <PadGlyph key={b} binding={b} labels={labels} generic />
            ))}
          </span>
        ) : (
          <span className="pad-glyph inline-grid h-6 min-w-6 place-items-center rounded-full border-[1.5px] border-line-strong px-[7px] text-xs leading-none font-bold text-strong">
            {bindings.map((b) => nameOf(b, labels)).join(" ")}
          </span>
        )}
        {does}
      </span>
    );
  };
  const minor = hints.filter((h) => !MAIN.includes(h.action));
  const main = hints.filter((h) => MAIN.includes(h.action));
  return (
    // Only what the buttons say already: not for a screen reader, nor anything to move to.
    <footer
      ref={bar}
      className="pad-hints pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-wrap content-center items-center justify-center gap-x-[26px] gap-y-1.5 border-t border-line bg-[var(--topbar)] px-4 pt-[9px] pb-[calc(9px+env(safe-area-inset-bottom,0px))] text-[13px] text-muted"
      aria-hidden="true"
      data-kind={labels?.kind}
      style={left ? { left, right, minHeight: foot || undefined } : undefined}
    >
      {minor.map(hint)}
      {/* Between them: the face buttons' at the far right. */}
      <i className="pad-hints-gap flex-1" />
      {main.map(hint)}
    </footer>
  );
}
