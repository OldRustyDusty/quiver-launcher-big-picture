import { expect, test } from "vitest";
import { accentHue, backgroundFollows, backgroundLevel, backgroundMode, backgroundSpeed, backgroundTint } from "./library-background";

test("accentHue parses both #rrggbb hex and rgba() strings from canvas fillStyle", () => {
  const ctx = { fillStyle: "" };

  expect(accentHue(ctx, "#ff0000")).toBeCloseTo(0, 1);
  expect(accentHue(ctx, "#00ff00")).toBeCloseTo(120, 1);
  expect(accentHue(ctx, "#0000ff")).toBeCloseTo(240, 1);

  // Translucent rgba() string (canvas returns rgba(...) when alpha < 1).
  expect(accentHue(ctx, "rgba(0, 255, 0, 0.5)")).toBeCloseTo(120, 1);
  expect(accentHue(ctx, "rgba(255, 0, 0, 0.25)")).toBeCloseTo(0, 1);
  expect(accentHue(ctx, "rgba(0, 0, 255, 0.8)")).toBeCloseTo(240, 1);

  // Neutral grey falls back to the default blue hue (220).
  expect(accentHue(ctx, "rgba(128, 128, 128, 0.5)")).toBe(220);
});

test("background helpers clamp level and speed, resolve tint/follow, and infer mode", () => {
  expect(backgroundLevel({})).toBe(1);
  expect(backgroundLevel({ libraryBackgroundLevel: 9 })).toBe(3);
  expect(backgroundLevel({ libraryBackgroundLevel: -2 })).toBe(0);
  expect(backgroundLevel({ libraryBackgroundOpacity: 0.6 })).toBe(3);

  expect(backgroundSpeed({})).toEqual({ step: 1, factor: 1 });
  expect(backgroundSpeed({ libraryBackgroundSpeed: 3 })).toEqual({ step: 3, factor: 2.4 });
  expect(backgroundSpeed({ libraryBackgroundSpeed: 99 })).toEqual({ step: 3, factor: 2.4 });

  expect(backgroundTint({ libraryBackgroundColor: "clear" })).toBeUndefined();
  expect(backgroundTint({ libraryBackgroundColor: "blue" })).toMatch(/^#/);
  expect(backgroundFollows({ libraryBackgroundColor: "card" })).toBe("card");
  expect(backgroundFollows({ libraryBackgroundColor: "banner" })).toBe("banner");
  expect(backgroundFollows({ libraryBackgroundColor: "blue" })).toBeUndefined();

  expect(backgroundMode({})).toBe("off");
  expect(backgroundMode({ libraryBackground: "/wall.png" })).toBe("picture");
  expect(backgroundMode({ libraryBackground: "/wall.png", libraryBackgroundEffect: "waves" })).toBe("waves");
});
