import { describe, expect, test } from "vitest";
import { topBarHidden, topBarShows } from "./top-bar-buttons";

describe("top bar buttons hidden by default", () => {
  test("until the player chooses, Change layout, TV mode, Announcements and Community are hidden, while Account and Settings always show", () => {
    for (const os of ["windows", "linux", "android"]) {
      for (const b of ["layout", "tv", "announcements", "community"] as const) expect(topBarShows(topBarHidden(undefined, os), b)).toBe(false);
      for (const b of ["account", "theme", "downloads", "settings"] as const) expect(topBarShows(topBarHidden(undefined, os), b)).toBe(true);
      // Account and Settings stay shown even if listed in saved hidden buttons.
      expect(topBarShows(["account", "settings"], "account")).toBe(true);
      expect(topBarShows(["account", "settings"], "settings")).toBe(true);
    }
    // All shown again in Settings → Top Bar: saved as an empty list, which keeps them shown.
    expect(topBarShows(topBarHidden([], "windows"), "tv")).toBe(true);
  });
  test("what the player hid is kept on every system", () => {
    expect(topBarHidden(["theme"], "android")).toEqual(["theme"]);
    expect(topBarHidden(["tv"], "macos")).toEqual(["tv"]);
  });
});
