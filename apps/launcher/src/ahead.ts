/**
 * Asking ahead: what a page or tab shows, asked for once the pointer or the focus rests on what opens it, so it opens
 * whole. Only once it rests: each thing passed on the way used to be asked for, and asking is what the site pays for.
 */
import type { ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";

/** How long the pointer rests on a card before its page is asked for ahead. */
export const POINTER_REST = 150;
/**
 * How long the focus does. A held direction steps every 120 ms after the first 300 (spatial.ts), and presses in a row
 * come about as fast, so at this only the card a controller or the keys stop on is asked for: each one passed used to
 * be, and asking is what the site pays for.
 */
export const FOCUS_REST = 350;

let resting = 0;
let restingOn: string | undefined;

/** Asks `ask` once the pointer (or with `focus`, the focus) has rested on `key` a moment; another key starts over. */
export function restAhead(key: string, ask: () => void, focus = false) {
  if (key === restingOn) return;
  window.clearTimeout(resting);
  restingOn = key;
  resting = window.setTimeout(
    () => {
      restingOn = undefined;
      ask();
    },
    focus ? FOCUS_REST : POINTER_REST,
  );
}

/**
 * The pointer or the focus left `key` before it rested, or it was opened: it opens with its own asking. Only its own
 * rest: the focus leaving one thing doesn't stop the pointer's rest on another.
 */
export function leaveAhead(key?: string) {
  if (key !== undefined && key !== restingOn) return;
  window.clearTimeout(resting);
  restingOn = undefined;
}

/** The props that ask `ask` ahead for a button opening what it shows, once the pointer or the focus rests on it. */
export const aheadOn = (key: string, ask: () => void) => {
  const leave = () => leaveAhead(key);
  return {
    onPointerEnter: () => restAhead(key, ask),
    onFocus: () => restAhead(key, ask, true),
    onPointerLeave: leave,
    onBlur: leave,
    onClickCapture: leave,
  };
};

/** Queries asked ahead (watchAhead), each watched a while, the newest few. */
const ahead = new Map<string, { stop: () => void; timer: number }>();
/** Long enough for the pointer to go from resting on it to opening it; each moment longer is the site's to answer again. */
export const AHEAD_MS = 15_000;
export const AHEAD_MAX = 12;

/** Watches `query` for AHEAD_MS, or AHEAD_MS more if it's watched already, so the page opened meanwhile has its answer. */
export function watchAhead(client: ConvexReactClient, query: FunctionReference<"query">, args: Record<string, unknown>) {
  const key = `${getFunctionName(query)}|${JSON.stringify(args)}`;
  const had = ahead.get(key);
  let stop = had?.stop;
  if (had) {
    window.clearTimeout(had.timer);
    ahead.delete(key);
  } else {
    try {
      stop = client.watchQuery(query, args).onUpdate(() => {});
    } catch {
      return;
    }
  }
  const timer = window.setTimeout(() => {
    ahead.get(key)?.stop();
    ahead.delete(key);
  }, AHEAD_MS);
  ahead.set(key, { stop: stop!, timer });
  for (const [k, kept] of ahead) {
    if (ahead.size <= AHEAD_MAX) break;
    window.clearTimeout(kept.timer);
    kept.stop();
    ahead.delete(k);
  }
}

/** Stops every watch and the rest under way (tests). */
export function forgetAhead() {
  leaveAhead();
  for (const kept of ahead.values()) {
    window.clearTimeout(kept.timer);
    kept.stop();
  }
  ahead.clear();
}
