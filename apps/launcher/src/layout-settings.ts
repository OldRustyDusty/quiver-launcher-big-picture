/**
 * Settings that each library layout (List, Grid, Simple) can have its own of, a part at a time: Sounds' Background music
 * and Interface sounds, and Navigation's Mouse and rows. Unset, a layout follows the global ones (Settings' picker
 * beside each part's title, settings-page.tsx). The layout the library is in decides which are used.
 */
import type { Settings } from "./store";
import type { Layout } from "./view";

export type OwnPart = "music" | "sounds" | "rows";
export const PART_KEYS: Record<OwnPart, (keyof Settings)[]> = {
  music: ["music", "musicVolume"],
  sounds: ["uiSounds", "uiSoundGroups", "uiSoundSlots", "selectionSoundOff"],
  rows: ["rowWheelCards", "rowHoverOff"],
};
const PARTS = Object.keys(PART_KEYS) as OwnPart[];

/** The layouts a part can have its own of so far; unlisted, all. Interface sounds were made for Simple. */
export const PART_LAYOUTS: Partial<Record<OwnPart, Layout[]>> = { sounds: ["row"] };
/** Whether a layout can have its own of a part yet. */
export const ownAllowed = (layout: Layout, part: OwnPart) => PART_LAYOUTS[part]?.includes(layout) ?? true;

/** A part's settings, out of all of them. */
export const partOf = (s: Settings, part: OwnPart): Partial<Settings> => Object.fromEntries(PART_KEYS[part].map((k) => [k, s[k]]));

/** Whether a layout has its own of a part. */
export const hasOwn = (s: Settings, layout: Layout, part: OwnPart) => ownAllowed(layout, part) && Boolean(s.layoutOwn?.[layout]?.[part]);

/** The settings as `layout` has them: its own parts over the global ones. */
export function forLayout(s: Settings, layout: Layout): Settings {
  const own = s.layoutOwn?.[layout];
  if (!own) return s;
  let out = s;
  for (const part of PARTS) {
    const mine = own[part];
    if (!mine || !ownAllowed(layout, part)) continue;
    out = { ...out };
    for (const k of PART_KEYS[part]) (out as Record<string, unknown>)[k] = mine[k];
  }
  return out;
}

/**
 * `next` (the settings as shown, changed) saved for `editing`: the part's settings into the global ones, or as that
 * layout's own, the rest as they are.
 */
export function savePart(s: Settings, next: Settings, part: OwnPart, editing: Layout | "global"): Settings {
  if (editing === "global") {
    const out = { ...s };
    for (const k of PART_KEYS[part]) (out as Record<string, unknown>)[k] = next[k];
    return out;
  }
  return { ...s, layoutOwn: { ...s.layoutOwn, [editing]: { ...s.layoutOwn?.[editing], [part]: partOf(next, part) } } };
}

/** A layout's own of a part let go: it follows the global ones again. */
export function dropOwn(s: Settings, layout: Layout, part: OwnPart): Settings {
  const mine = { ...s.layoutOwn?.[layout] };
  delete mine[part];
  const all = { ...s.layoutOwn, [layout]: mine };
  if (!Object.keys(mine).length) delete all[layout];
  return { ...s, layoutOwn: Object.keys(all).length ? all : undefined };
}
