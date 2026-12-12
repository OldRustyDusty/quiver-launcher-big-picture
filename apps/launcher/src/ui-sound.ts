/**
 * The launcher's small sounds: clicks and whooshes as cards are picked, rows slide, pages change. Made on the spot (Web
 * Audio), no file; quiet, and nothing before the player's first click or key, which a browser won't let make a sound.
 *
 * Each place that makes one is a slot (SLOTS), with a sound of its own (SOUNDS), in a group (Cards, Rows, Navigation).
 * Settings → Sounds' Interface sounds, each group: Off, On (each slot's own sound, full), or Advanced, where each slot is
 * Off, Low or On, and its sound picked.
 */
export type SoundName = "highClick" | "lowClick" | "whoosh" | "highWhoosh" | "lowWhoosh" | "whoom";
export type SoundSlot = "cardPick" | "rowStep" | "cardLift" | "cardHover" | "buttonHover" | "rowSlide" | "pageChange" | "tabSlider" | "focusMove" | "settingsNav";
export type SoundLevel = "off" | "low" | "on";
export type SlotSetting = { level?: SoundLevel; sound?: SoundName };

/** The sounds there are, in the order Settings lists them. */
export const SOUND_NAMES: SoundName[] = ["highClick", "lowClick", "whoosh", "highWhoosh", "lowWhoosh", "whoom"];

/** The slots, in the order Settings lists them, each with its own sound. */
export const SLOTS: [SoundSlot, SoundName][] = [
  ["cardPick", "whoom"],
  ["cardHover", "whoom"],
  ["buttonHover", "highClick"],
  ["cardLift", "highWhoosh"],
  ["rowStep", "highClick"],
  ["rowSlide", "whoosh"],
  ["pageChange", "lowWhoosh"],
  ["tabSlider", "whoosh"],
  ["focusMove", "lowClick"],
  ["settingsNav", "highClick"],
];
const DEFAULTS = Object.fromEntries(SLOTS) as Record<SoundSlot, SoundName>;

export type SoundGroup = "cards" | "rows" | "navigation";
export type GroupMode = "off" | "on" | "advanced";
/** The groups, in the order Settings lists them, with their slots. */
export const SOUND_GROUPS: [SoundGroup, SoundSlot[]][] = [
  ["cards", ["cardPick", "cardHover", "buttonHover", "cardLift"]],
  ["rows", ["rowStep", "rowSlide"]],
  ["navigation", ["pageChange", "tabSlider", "focusMove", "settingsNav"]],
];
const GROUP_OF = Object.fromEntries(SOUND_GROUPS.flatMap(([g, list]) => list.map((slot) => [slot, g]))) as Record<SoundSlot, SoundGroup>;

type SoundSettings = { selectionSoundOff?: boolean; uiSounds?: "off" | "advanced"; uiSoundGroups?: Partial<Record<SoundGroup, "off" | "advanced">>; uiSoundSlots?: Partial<Record<SoundSlot, SlotSetting>> };
/**
 * A group's Off or On: its own, else as the one choice for all there was before. Advanced (once saved) is On: it only
 * shows the group's sounds in Settings, each always as set there.
 */
export const groupMode = (s: SoundSettings, g: SoundGroup): GroupMode => ((s.uiSoundGroups?.[g] ?? s.uiSounds ?? (s.selectionSoundOff ? "off" : "on")) === "off" ? "off" : "on");

let audio: AudioContext | null = null;
let modes: Record<SoundGroup, GroupMode> = { cards: "on", rows: "on", navigation: "on" };
let slots: Partial<Record<SoundSlot, SlotSetting>> = {};
export const setUiSounds = (s: SoundSettings) => {
  modes = { cards: groupMode(s, "cards"), rows: groupMode(s, "rows"), navigation: groupMode(s, "navigation") };
  slots = s.uiSoundSlots ?? {};
};

/** Till when no click plays: a page changing by the shoulder buttons, whose own sound is enough (spatial.ts). */
let hushed = 0;
export const hush = (ms: number) => void (hushed = performance.now() + ms);

const LOW = 0.4;

/** A slot's sound, as Settings has it. */
export function sound(slot: SoundSlot) {
  const mode = modes[GROUP_OF[slot]];
  if (mode === "off") return;
  const own = slots[slot];
  const level = own?.level ?? "on";
  if (level === "off") return;
  play(own?.sound ?? DEFAULTS[slot], level === "low" ? LOW : 1);
}

/** One of the sounds, as it is (Settings' list plays it as it's picked). */
export function play(name: SoundName, volume = 1) {
  if (name === "highClick") click(2200, 1400, volume);
  else if (name === "lowClick") click(1100, 700, volume);
  else if (name === "whoosh") noise(1, 0.32, volume);
  else if (name === "highWhoosh") noise(1.5, 0.12, volume);
  else if (name === "lowWhoosh") noise(0.5, 0.32, volume);
  else noise(0.35, 0.22, volume);
}

const context = () => {
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
  return audio.state === "running" ? audio : null;
};

function click(high: number, low: number, volume: number) {
  if (performance.now() < hushed) return;
  try {
    const audio = context();
    if (!audio) return;
    const now = audio.currentTime;
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(high, now);
    tone.frequency.exponentialRampToValueAtTime(low, now + 0.03);
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(0.06 * volume, now + 0.002);
    level.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    tone.connect(level).connect(audio.destination);
    tone.start(now);
    tone.stop(now + 0.05);
  } catch {
    // No sound where there's no audio: nothing else changes.
  }
}

/** A soft whoosh: a puff of noise, its pitch sweeping up then down. */
function noise(pitch: number, length: number, volume: number) {
  try {
    const audio = context();
    if (!audio) return;
    const now = audio.currentTime;
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(500 * pitch, now);
    band.frequency.exponentialRampToValueAtTime(2400 * pitch, now + length * 0.4);
    band.frequency.exponentialRampToValueAtTime(700 * pitch, now + length);
    const level = audio.createGain();
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(0.09 * volume, now + length * 0.3);
    level.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(band).connect(level).connect(audio.destination);
    source.start(now);
    source.stop(now + length);
  } catch {
    // No sound where there's no audio: nothing else changes.
  }
}

/**
 * A whoosh as any tab slider (a segmented choice, anywhere: Settings, the library's View options, the top bar's Layout
 * switch) moves to another of its choices. One listener for all of them, not one on each.
 */
export function startSliderSounds() {
  document.addEventListener(
    "click",
    (e) => {
      const button = (e.target as Element | null)?.closest?.(":is(.segmented, .layout-tabs) > button");
      if (button && button.getAttribute("aria-pressed") === "false" && !(button as HTMLButtonElement).disabled) sound("tabSlider");
    },
    true,
  );
}
