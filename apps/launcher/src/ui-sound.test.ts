import { afterEach, expect, test, vi } from "vitest";
import { groupMode, hush, play, setUiSounds, sound } from "./ui-sound";

const originalAudioContext = globalThis.AudioContext;

afterEach(() => {
  setUiSounds({});
  hush(0);
  globalThis.AudioContext = originalAudioContext;
});

test("groupMode resolves per-group settings, global uiSounds, and legacy selectionSoundOff", () => {
  expect(groupMode({}, "cards")).toBe("on");
  expect(groupMode({ selectionSoundOff: true }, "cards")).toBe("off");
  expect(groupMode({ uiSounds: "off" }, "rows")).toBe("off");
  expect(groupMode({ uiSounds: "advanced" }, "navigation")).toBe("on");
  expect(groupMode({ uiSounds: "off", uiSoundGroups: { cards: "advanced" } }, "cards")).toBe("on");
  expect(groupMode({ uiSoundGroups: { rows: "off" } }, "rows")).toBe("off");
  expect(groupMode({ uiSoundGroups: { rows: "off" } }, "cards")).toBe("on");
});

test("sound respects group mode, slot level, custom sound, and hush without throwing when audio is unavailable", () => {
  const gainRamps: number[] = [];
  const started: string[] = [];

  class FakeAudioContext {
    state = "running";
    currentTime = 1;
    sampleRate = 48000;
    destination = {};
    resume = vi.fn();
    createOscillator() {
      return {
        type: "sine",
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect(node: unknown) {
          return node;
        },
        start: () => started.push("osc"),
        stop: vi.fn(),
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: (value: number) => gainRamps.push(value),
        },
        connect(node: unknown) {
          return node;
        },
      };
    }
    createBuffer(_channels: number, length: number) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      return {
        buffer: null as unknown,
        connect(node: unknown) {
          return node;
        },
        start: () => started.push("noise"),
        stop: vi.fn(),
      };
    }
    createBiquadFilter() {
      return {
        type: "bandpass",
        Q: { value: 0 },
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect(node: unknown) {
          return node;
        },
      };
    }
  }

  globalThis.AudioContext = FakeAudioContext as unknown as typeof AudioContext;

  // Off group plays nothing.
  setUiSounds({ uiSoundGroups: { rows: "off" } });
  sound("rowStep");
  expect(started).toEqual([]);

  // Off slot plays nothing even when group is on.
  setUiSounds({ uiSoundSlots: { rowStep: { level: "off" } } });
  sound("rowStep");
  expect(started).toEqual([]);

  // Low slot plays at 0.4x gain.
  setUiSounds({ uiSoundSlots: { rowStep: { level: "low", sound: "highClick" } } });
  sound("rowStep");
  expect(started).toEqual(["osc"]);
  expect(gainRamps[0]).toBeCloseTo(0.06 * 0.4, 5);

  // Hush suppresses click sounds temporarily.
  started.length = 0;
  hush(500);
  play("highClick");
  expect(started).toEqual([]);

  // Noise sounds still work.
  play("whoosh");
  expect(started).toEqual(["noise"]);
});
