import { expect, test } from "vitest";
import { dropOwn, forLayout, hasOwn, ownAllowed, partOf, savePart } from "./layout-settings";
import type { Settings } from "./store";

test("ownAllowed restricts interface sounds to the Simple (row) layout while allowing music and rows on all layouts", () => {
  expect(ownAllowed("row", "sounds")).toBe(true);
  expect(ownAllowed("grid", "sounds")).toBe(false);
  expect(ownAllowed("sidebar", "sounds")).toBe(false);
  for (const layout of ["sidebar", "grid", "row"] as const) {
    expect(ownAllowed(layout, "music")).toBe(true);
    expect(ownAllowed(layout, "rows")).toBe(true);
  }
});

test("forLayout returns the original settings object when a layout has no overrides and merges allowed overrides only", () => {
  const base: Settings = {
    music: "quiver:ethos",
    musicVolume: 0.2,
    rowWheelCards: false,
    uiSounds: undefined,
    layoutOwn: {
      row: {
        music: { music: "/custom.mp3", musicVolume: 0.6 },
        sounds: { uiSounds: "off" },
      },
      // Disallowed part for grid should be ignored by both hasOwn and forLayout.
      grid: {
        sounds: { uiSounds: "off" },
      },
    },
  };

  expect(forLayout(base, "sidebar")).toBe(base);
  expect(hasOwn(base, "row", "music")).toBe(true);
  expect(hasOwn(base, "row", "sounds")).toBe(true);
  expect(hasOwn(base, "grid", "sounds")).toBe(false);

  const rowSettings = forLayout(base, "row");
  expect(rowSettings.music).toBe("/custom.mp3");
  expect(rowSettings.musicVolume).toBe(0.6);
  expect(rowSettings.uiSounds).toBe("off");
  expect(rowSettings.rowWheelCards).toBe(false);

  const gridSettings = forLayout(base, "grid");
  expect(gridSettings.uiSounds).toBeUndefined();
});

test("savePart and dropOwn update global vs per-layout parts and prune empty layoutOwn containers", () => {
  const base: Settings = { music: "quiver:ethos", musicVolume: 0.2, rowWheelCards: false, rowHoverOff: false };

  const globalUpdated = savePart(base, { ...base, rowWheelCards: true, musicVolume: 0.9 }, "rows", "global");
  expect(globalUpdated.rowWheelCards).toBe(true);
  expect(globalUpdated.musicVolume).toBe(0.2);

  const rowMusic = savePart(globalUpdated, { ...globalUpdated, music: "/row.mp3", musicVolume: 0.5 }, "music", "row");
  expect(rowMusic.music).toBe("quiver:ethos");
  expect(partOf(forLayout(rowMusic, "row"), "music")).toEqual({ music: "/row.mp3", musicVolume: 0.5 });

  const rowBoth = savePart(rowMusic, { ...rowMusic, rowWheelCards: false, rowHoverOff: true }, "rows", "row");
  expect(hasOwn(rowBoth, "row", "music")).toBe(true);
  expect(hasOwn(rowBoth, "row", "rows")).toBe(true);

  const afterDropMusic = dropOwn(rowBoth, "row", "music");
  expect(hasOwn(afterDropMusic, "row", "music")).toBe(false);
  expect(hasOwn(afterDropMusic, "row", "rows")).toBe(true);
  expect(afterDropMusic.layoutOwn?.row).toBeDefined();

  const afterDropAll = dropOwn(afterDropMusic, "row", "rows");
  expect(afterDropAll.layoutOwn).toBeUndefined();
});
