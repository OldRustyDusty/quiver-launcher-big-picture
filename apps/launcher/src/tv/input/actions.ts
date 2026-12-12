/**
 * What a press means in TV mode, from the keyboard or a controller. Presses go through the player's bindings
 * (Settings → Controls, spatial.ts) as in the rest of the launcher: Confirm, Back, Quick action, Options, the tabs and
 * the letters keep their buttons here, and the letters' step between the library, Discover and Downloads, as do the
 * triggers while the bumpers change tab too (the launcher's defaults: `TRIGGER_PAGES`). TV mode's own controls (Search, Menu, Tab) come on top, where the player hasn't bound them to anything TV
 * mode does; and an action the bindings leave with no control gets a free one (`controls`).
 */
import { DEFAULT_KEYS, DEFAULT_PAD, combo, type Action, type Bindings } from "../../spatial";

export type InputAction =
  | "up"
  | "down"
  | "left"
  | "right"
  /** Confirm: A / Cross (south) */
  | "accept"
  /** Back: B / Circle (east) */
  | "back"
  /** Quick action: X / Square (west) */
  | "secondary"
  /** Options: Y / Triangle (north) */
  | "details"
  /** Previous tab: LB / L1 */
  | "tabPrev"
  /** Next tab: RB / R1 */
  | "tabNext"
  /** Previous letter: LT / L2 */
  | "pagePrev"
  /** Next letter: RT / R2 */
  | "pageNext"
  /** View / Create */
  | "search"
  /** Menu / Options */
  | "menu";

export type ControllerFamily = "xbox" | "playstation" | "nintendo" | "steam";

export const DIRECTIONS: ReadonlySet<InputAction> = new Set(["up", "down", "left", "right"]);
export const isDirection = (a: InputAction) => DIRECTIONS.has(a);

/** The launcher's actions TV mode answers to, and what each is here. Forward, Back to top and Scroll aren't. */
export const FROM_BINDINGS: Partial<Record<Action, InputAction>> = {
  confirm: "accept",
  back: "back",
  quick: "secondary",
  options: "details",
  prevTab: "tabPrev",
  nextTab: "tabNext",
  prevLetter: "pagePrev",
  nextLetter: "pageNext",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
};
const ACTION_OF = Object.fromEntries(Object.entries(FROM_BINDINGS).map(([a, tv]) => [tv, a])) as Partial<Record<InputAction, Action>>;

/** TV mode's own controls on a controller: View for Search, Menu for the menu. Mode (Guide / PS) never: Game Bar and Steam use it. */
const PAD_EXTRAS: Record<string, InputAction> = { Select: "search", Start: "menu" };
/** And on a keyboard: every screen works without a controller. */
const KEY_EXTRAS: Record<string, InputAction> = {
  Q: "tabPrev",
  E: "tabNext",
  Tab: "tabNext",
  "Shift+Tab": "tabPrev",
  Backspace: "back",
  PageUp: "pagePrev",
  PageDown: "pageNext",
  "/": "search",
  F10: "menu",
  X: "secondary",
  Y: "details",
};

/**
 * The triggers, where they change tab as the bumpers do (the launcher's defaults since 4.3), go between the library,
 * Discover and Downloads in TV mode instead, as they always have there: two controls for one step is one too many. So
 * too where the bumper does nothing TV mode does, which then gets its tab back (`controls`).
 */
const TRIGGER_PAGES = [
  { trigger: "LeftTrigger2", bumper: "LeftTrigger", tab: "tabPrev", page: "pagePrev" },
  { trigger: "RightTrigger2", bumper: "RightTrigger", tab: "tabNext", page: "pageNext" },
] as const;

/** Every TV action, in the order an action left without a control is given one: what every screen needs first. */
const ALL: readonly InputAction[] = ["accept", "back", "up", "down", "left", "right", "menu", "tabPrev", "tabNext", "details", "secondary", "search", "pagePrev", "pageNext"];

/** Each control's TV action: the player's bindings, then TV mode's own controls where those bind nothing TV mode does. */
function mapped(bindings: Bindings, extras: Record<string, InputAction>, pad: boolean): Map<string, InputAction> {
  const map = new Map<string, InputAction>();
  for (const a of Object.keys(bindings) as Action[]) {
    const tv = FROM_BINDINGS[a];
    if (tv) for (const b of bindings[a]) if (!map.has(b)) map.set(b, tv);
  }
  if (pad)
    for (const { trigger, bumper, tab, page } of TRIGGER_PAGES)
      if (map.get(trigger) === tab && (!map.has(bumper) || [...map].some(([b, tv]) => b !== trigger && tv === tab))) map.set(trigger, page);
  // Forward, Back to top and scrolling aren't TV mode's: a control bound only to those is free here.
  for (const [b, tv] of Object.entries(extras)) if (!map.has(b)) map.set(b, tv);
  return map;
}

const KINDS = { keys: { defaults: DEFAULT_KEYS, extras: KEY_EXTRAS }, pad: { defaults: DEFAULT_PAD, extras: PAD_EXTRAS } };
const usual = { keys: mapped(DEFAULT_KEYS, KEY_EXTRAS, false), pad: mapped(DEFAULT_PAD, PAD_EXTRAS, true) };
const seen = { keys: new WeakMap<Bindings, Map<string, InputAction>>(), pad: new WeakMap<Bindings, Map<string, InputAction>>() };

/**
 * Each control's TV action for these bindings. An action they leave with no control at all (Menu's Start bound to
 * Forward, the bumpers given to something else) gets one, so every screen can still be reached and its hints never
 * show "?": its own usual control where that's free, else a usual control the player's bindings left with nothing
 * (Quick action moved to Start: Menu on X).
 */
function controls(bindings: Bindings, kind: "keys" | "pad"): Map<string, InputAction> {
  const known = seen[kind].get(bindings);
  if (known) return known;
  const map = mapped(bindings, KINDS[kind].extras, kind === "pad");
  const has = new Set(map.values());
  const free = [...usual[kind].keys()].filter((b) => !map.has(b));
  for (const tv of ALL) {
    if (has.has(tv)) continue;
    const own = [...usual[kind]].filter(([b, a]) => a === tv && !map.has(b)).map(([b]) => b);
    const b = own[0] ?? free.find((f) => !map.has(f));
    if (b === undefined) continue;
    map.set(b, tv);
    has.add(tv);
  }
  seen[kind].set(bindings, map);
  return map;
}

export const keyAction = (e: KeyboardEvent, keys: Bindings): InputAction | null => controls(keys, "keys").get(combo(e)) ?? null;

/** Controller controls as the Rust side names them (gamepad.rs, gilrs's names): bumpers LeftTrigger, triggers LeftTrigger2. */
export const padAction = (key: string, pad: Bindings): InputAction | null => controls(pad, "pad").get(key) ?? null;

/**
 * The control a hint shows for an action: what the player bound it to, else TV mode's own. On a keyboard, a key
 * without Ctrl or Alt first, TV mode's own before a combination, being shorter to read.
 */
export function controlFor(action: InputAction, bindings: Bindings, kind: "keys" | "pad"): string | undefined {
  const map = controls(bindings, kind);
  const a = ACTION_OF[action];
  const mine = (a ? bindings[a] : []).filter((b) => map.get(b) === action);
  const own = [...map].filter(([b, tv]) => tv === action && !mine.includes(b)).map(([b]) => b);
  if (kind === "pad") return mine[0] ?? own[0];
  const plain = mine.filter((b) => !/^(Ctrl|Alt|Meta)\+/.test(b));
  return plain[0] ?? own.find((b) => !b.includes("+")) ?? mine[0] ?? own[0];
}
