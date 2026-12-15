// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { AHEAD_MAX, AHEAD_MS, FOCUS_REST, POINTER_REST, aheadOn, forgetAhead, restAhead, watchAhead } from "./ahead";

/** A site that counts the queries watched on it and how many are still watched. */
function site() {
  let watched = 0;
  let open = 0;
  const client = {
    watchQuery: () => ({
      onUpdate: () => {
        watched++;
        open++;
        return () => open--;
      },
    }),
  } as unknown as ConvexReactClient;
  return { client, watched: () => watched, open: () => open };
}
const get = makeFunctionReference<"query">("discussions:get");
const comments = makeFunctionReference<"query">("discussions:comments");

/** As a row of a discussion list asks for it (discussions.tsx). */
const row = (s: ReturnType<typeof site>, id: string) =>
  aheadOn(`thread:${id}`, () => {
    watchAhead(s.client, get, { id });
    watchAhead(s.client, comments, { discussionId: id, paginationOpts: { numItems: 30, cursor: null } });
  });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  forgetAhead();
  vi.useRealTimers();
});

test("the pointer sweeping down a list of 20 discussions asks for none of them, and the one it rests on for its two queries", () => {
  const s = site();
  const rows = Array.from({ length: 20 }, (_, i) => row(s, `d${i}`));
  for (const r of rows) {
    r.onPointerEnter();
    vi.advanceTimersByTime(POINTER_REST / 2);
    r.onPointerLeave();
  }
  // It used to be two watches a row: 40.
  expect(s.watched()).toBe(0);
  rows[7].onPointerEnter();
  vi.advanceTimersByTime(POINTER_REST);
  expect(s.watched()).toBe(2);
});

test("the focus stepping along a list asks for the one it stops on, after resting longer than the pointer", () => {
  const s = site();
  const rows = Array.from({ length: 5 }, (_, i) => row(s, `d${i}`));
  for (const r of rows) {
    r.onFocus();
    vi.advanceTimersByTime(POINTER_REST);
  }
  expect(s.watched()).toBe(0);
  vi.advanceTimersByTime(FOCUS_REST - POINTER_REST);
  expect(s.watched()).toBe(2);
});

test("opening it before the rest is up asks nothing ahead: the page asks for its own", () => {
  const s = site();
  const r = row(s, "d1");
  r.onPointerEnter();
  // A mouse press focuses the button before the click.
  r.onFocus();
  r.onClickCapture();
  vi.advanceTimersByTime(FOCUS_REST * 2);
  expect(s.watched()).toBe(0);
});

test("the focus leaving one row doesn't stop the pointer's rest on another", () => {
  const s = site();
  const [a, b] = [row(s, "d1"), row(s, "d2")];
  b.onPointerEnter();
  a.onBlur();
  a.onPointerLeave();
  vi.advanceTimersByTime(POINTER_REST);
  expect(s.watched()).toBe(2);
});

test("the pointer and the focus coming to the same thing start one rest, not two", () => {
  const ask = vi.fn();
  restAhead("a", ask);
  vi.advanceTimersByTime(POINTER_REST - 10);
  restAhead("a", ask, true);
  vi.advanceTimersByTime(10);
  expect(ask).toHaveBeenCalledTimes(1);
});

test("a query asked ahead is watched AHEAD_MS, a while more if asked again, and only the newest AHEAD_MAX are kept", () => {
  const s = site();
  watchAhead(s.client, get, { id: "a" });
  vi.advanceTimersByTime(AHEAD_MS - 1000);
  // Asked again: the same watch, kept longer.
  watchAhead(s.client, get, { id: "a" });
  expect(s.watched()).toBe(1);
  vi.advanceTimersByTime(AHEAD_MS - 1);
  expect(s.open()).toBe(1);
  vi.advanceTimersByTime(1);
  expect(s.open()).toBe(0);
  for (let i = 0; i < AHEAD_MAX + 3; i++) watchAhead(s.client, get, { id: `b${i}` });
  expect(s.open()).toBe(AHEAD_MAX);
});
