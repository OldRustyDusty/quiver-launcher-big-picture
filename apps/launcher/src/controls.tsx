/** Settings: the controllers connected now, and keyboard and controller bindings. */
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpToLine, Check, ChevronLeft, ChevronRight, ChevronsDown, ChevronsUp, Ellipsis, Gamepad2, Keyboard, Play, Redo2, SkipBack, SkipForward, Undo2, Zap } from "lucide-react";
import { PadGlyph } from "./pad-glyph";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { usePadLabels, usePads } from "./pad-hints";
import { useLauncher } from "./store";
import { OptionText } from "./settings-heading";
import { Field } from "@quiverlauncher/ui/controls";
import { useLibraryView } from "./library-view";
import { ACTIONS, ACTION_NAMES, DEFAULT_KEYS, DEFAULT_PAD, assign, captureNext, confirmBackSwapped, label, swapConfirmBack, withDefaults, type Action } from "./spatial";

/**
 * Buttons held together to close a game (session.rs), the first unless another is chosen. None is the guide button,
 * which Steam and Windows keep for themselves, and each takes two or more so a game can't be closed mid-play.
 */
export const CLOSE_COMBOS = [
  ["Start", "Select"],
  ["LeftThumb", "RightThumb"],
  ["Select", "LeftTrigger", "RightTrigger"],
  ["Start", "LeftTrigger", "RightTrigger"],
];

export function ControlSettings() {
  const { settings, setSettings, config } = useLauncher();
  const { view, set } = useLibraryView();
  const pads = usePads();
  // A controller's buttons as the one used last labels them (✕ ○ on a PlayStation pad).
  const labels = usePadLabels();
  const bindings = { keys: withDefaults(settings.keys, DEFAULT_KEYS), pad: withDefaults(settings.pad, DEFAULT_PAD) };
  const closeCombo = CLOSE_COMBOS.find((c) => c.join("+") === settings.closeCombo?.join("+")) ?? CLOSE_COMBOS[0];
  const south = label("pad", "South", labels);
  const east = label("pad", "East", labels);
  return (
    <>
      {pads.length ? (
        <ol className="pads m-0 pl-5 text-[13px] text-fg">
          {pads.map((name, i) => (
            <li key={i}>{name}</li>
          ))}
        </ol>
      ) : (
        <p className="muted m-0 text-[13px] text-muted">
          <Trans>No controllers detected. Connect one and it appears here.</Trans>
        </p>
      )}
      <label className="toggle flex items-center gap-2">
        <input type="checkbox" checked={!settings.padOff} onChange={(e) => setSettings({ ...settings, padOff: !e.target.checked })} />
        <OptionText name={<Trans comment="Setting in Settings → Controllers → Controller">Use controllers</Trans>} description={<Trans>Use controllers to move around Quiver</Trans>} />
      </label>
      {/* The library's Simple layout with a controller: never, as soon as one connects, or once one is pressed (library-view.tsx). */}
      <div className="view-options home-choice settings-dependent">
        <div className="view-choice">
          <span className="view-label">
            <Trans comment="Setting: the library's Simple layout with a controller">Controller activates Simple mode</Trans>
          </span>
          <div className="segmented" role="group" aria-label={t({ message: "Controller activates Simple mode", comment: "Setting: the library's Simple layout with a controller" })}>
            {(
              [
                ["off", t({ message: "Off", comment: "Controller activates Simple mode: never" })],
                ["connection", t({ message: "Connection", comment: "Controller activates Simple mode: as soon as a controller is connected" })],
                ["input", t({ message: "Input", comment: "Controller activates Simple mode: once a connected controller is pressed" })],
              ] as const
            ).map(([v, says]) => (
              <button key={v} type="button" aria-pressed={view.rowOnPad === v} disabled={settings.padOff} onClick={() => set({ rowOnPad: v })}>
                {says}
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className="toggle settings-dependent flex items-center gap-2">
        <input
          type="checkbox"
          checked={!settings.padHintsOff}
          disabled={settings.padOff}
          onChange={(e) => setSettings({ ...settings, padHintsOff: !e.target.checked })}
        />
        <OptionText name={<Trans comment="Setting in Settings → Controllers → Controller: what the buttons do, along the bottom">Button hints</Trans>} description={<Trans>Show what the buttons do along the bottom while a controller is connected</Trans>} />
      </label>
      {/* As the controller used last names its buttons, or drawn by their places, the same for every controller (pad-glyph.tsx). */}
      <div className="view-options home-choice settings-dependent">
        <div className="view-choice">
          <span className="view-label">
            <Trans comment="Setting: how the controller's buttons are shown in the hints and prompts">Button prompts</Trans>
          </span>
          <div className="segmented" role="group" aria-label={t({ message: "Button prompts", comment: "Setting: how the controller's buttons are shown in the hints and prompts" })}>
            {(
              [
                [undefined, t({ message: "Controller-specific", comment: "Button prompts: as the controller names its buttons, like A and B or ✕ and ○" })],
                ["generic", t({ message: "Generic", comment: "Button prompts: drawn by the buttons' places, the same for every controller" })],
              ] as const
            ).map(([v, says]) => (
              <button key={says} type="button" aria-pressed={settings.padPrompts === v} disabled={settings.padOff} onClick={() => setSettings({ ...settings, padPrompts: v })}>
                {says}
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className="toggle settings-dependent flex items-center gap-2">
        <input
          type="checkbox"
          checked={confirmBackSwapped(bindings.pad)}
          disabled={settings.padOff}
          onChange={() => setSettings({ ...settings, pad: swapConfirmBack(bindings.pad) })}
        />
        <OptionText
          name={<Trans comment="Setting: south and east are a controller's buttons as it labels them, like A and B or ✕ and ○">Swap {south} and {east}</Trans>}
          description={<Trans comment="Under the Swap setting: south and east are a controller's buttons as it labels them, like A and B or ✕ and ○">Confirm on {east}, Back on {south}.</Trans>}
        />
      </label>
      {/* Heard while a game runs in front of Quiver, which otherwise lets go of the controllers (gamepad.rs). */}
      <label className="toggle flex items-center gap-2">
        <input type="checkbox" checked={!settings.closeComboOff} onChange={(e) => setSettings({ ...settings, closeComboOff: !e.target.checked })} />
        <OptionText name={<Trans comment="Setting in Settings → Controllers → Controller: holding buttons closes the game">Close games with buttons</Trans>} description={<Trans>Close a game by holding buttons together for a second, for games with no way to quit</Trans>} />
      </label>
      <Field className="settings-dependent" label={<Trans>Buttons that close a game</Trans>}>
        <select
          disabled={settings.closeComboOff}
          value={closeCombo.join("+")}
          onChange={(e) => setSettings({ ...settings, closeCombo: e.target.value === CLOSE_COMBOS[0].join("+") ? undefined : e.target.value.split("+") })}
        >
          {CLOSE_COMBOS.map((buttons) => (
            <option key={buttons.join("+")} value={buttons.join("+")}>
              {buttons.map((b) => label("pad", b, labels)).join(" + ")}
            </option>
          ))}
        </select>
      </Field>
      {config.os === "linux" && (
        <label className="toggle flex items-center gap-2">
          <input type="checkbox" checked={Boolean(settings.selectPointer)} onChange={(e) => setSettings({ ...settings, selectPointer: e.target.checked || undefined })} />
          <OptionText
            name={<Trans comment="Setting in Settings → Controllers → Controller, Linux only">Mouse pointer with Select</Trans>}
            description={<Trans>While a game runs, hold Select for a mouse pointer: the right stick moves it, RT clicks, LT right-clicks, the left stick scrolls</Trans>}
          />
        </label>
      )}
    </>
  );
}

/** Settings → Controllers → Bindings: the key and the controller button for each action, picked by pressing them. */
const ACTION_ICONS: Record<Action, ReactNode> = {
  confirm: <Check size={14} />,
  back: <Undo2 size={14} />,
  forward: <Redo2 size={14} />,
  options: <Ellipsis size={14} />,
  quick: <Play size={14} />,
  top: <ArrowUpToLine size={14} />,
  up: <ArrowUp size={14} />,
  down: <ArrowDown size={14} />,
  left: <ArrowLeft size={14} />,
  right: <ArrowRight size={14} />,
  scrollUp: <ChevronsUp size={14} />,
  scrollDown: <ChevronsDown size={14} />,
  prevTab: <ChevronLeft size={14} />,
  nextTab: <ChevronRight size={14} />,
  prevLetter: <SkipBack size={14} />,
  nextLetter: <SkipForward size={14} />,
};

export function BindingSettings() {
  const { settings, setSettings } = useLauncher();
  const labels = usePadLabels();
  const [listening, setListening] = useState<{ action: Action; kind: "keys" | "pad" } | null>(null);
  const bindings = { keys: withDefaults(settings.keys, DEFAULT_KEYS), pad: withDefaults(settings.pad, DEFAULT_PAD) };
  async function rebind(action: Action, kind: "keys" | "pad") {
    setListening({ action, kind });
    const binding = await captureNext(kind);
    setListening(null);
    if (binding) setSettings({ ...settings, [kind]: assign(bindings[kind], action, binding) });
  }
  const cell = (action: Action, kind: "keys" | "pad") => {
    const now = listening?.action === action && listening.kind === kind;
    const name = ACTION_NAMES[action];
    return (
      <button
        aria-label={kind === "keys" ? t`${name}: keyboard` : t`${name}: controller`}
        className={`${now ? "chosen bg-accent text-on-accent [&_.pad-lit]:fill-on-accent" : "bg-field text-fg hover:enabled:bg-field-hover"} ${kind === "pad" ? "flex min-h-[30px] items-center justify-center gap-1" : "min-h-[30px]"} w-full rounded-lg px-2.5 py-[5px] text-[12px] font-medium transition-colors`}
        disabled={Boolean(listening) && !now}
        onClick={() => rebind(action, kind)}
      >
        {now
          ? kind === "keys"
            ? t`Press a key…`
            : t`Press a button…`
          : kind === "pad"
            ? bindings.pad[action].length
              ? bindings.pad[action].map((b, i) => (
                  <span key={b} className="pad-binds inline-flex items-center gap-1 max-[420px]:flex-wrap max-[420px]:justify-center">
                    {i > 0 && <span className="pad-or opacity-50">/</span>}
                    <PadGlyph binding={b} labels={labels} generic={settings.padPrompts === "generic"} />
                  </span>
                ))
              : "—"
            : bindings.keys[action].map((b) => label(kind, b, labels)).join(" / ") || "—"}
      </button>
    );
  };
  return (
    <section className="controls grid gap-2.5 pt-3.5" aria-label={t`Bindings`}>
      <p className="muted m-0 text-[13px] text-muted">
        {listening ? t`Press what you want to use, or Esc to cancel.` : t`Pick a binding, then press the key or button to use for it.`}
      </p>
      <table
        className="bindings w-full border-collapse text-[13px]"
        data-search={t({ message: "keys keyboard buttons shortcuts remap", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: the table of key and controller bindings" })}
      >
        <thead>
          <tr>
            <th className="px-1.5 py-1 text-left font-medium text-muted max-[420px]:w-[34%] max-[420px]:px-[3px]">
              <span className="bindings-head inline-flex items-center gap-1.5 max-[420px]:[&>svg]:hidden">
                <Zap size={14} aria-hidden="true" />
                <Trans comment="Heading of the bindings table's column of things to do">Action</Trans>
              </span>
            </th>
            <th className="px-1.5 py-1 text-left font-medium text-muted max-[420px]:px-[3px]">
              <span className="bindings-head inline-flex items-center gap-1.5 max-[420px]:[&>svg]:hidden">
                <Keyboard size={14} aria-hidden="true" />
                <Trans comment="Heading of the bindings table's column of keys and mouse buttons; kept short">Keys & mouse</Trans>
              </span>
            </th>
            <th className="px-1.5 py-1 text-left font-medium text-muted max-[420px]:px-[3px]">
              <span className="bindings-head inline-flex items-center gap-1.5 max-[420px]:[&>svg]:hidden">
                <Gamepad2 size={14} aria-hidden="true" />
                <Trans comment="Heading of the bindings table's column of controller buttons">Controller</Trans>
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {ACTIONS.map((action) => (
            <tr key={action}>
              <td className="px-1.5 py-1 text-left max-[420px]:px-[3px]">
                <span className="bindings-action inline-flex items-center gap-1.5 text-fg">
                  <span className="bindings-icon inline-flex text-muted max-[420px]:hidden" aria-hidden="true">
                    {ACTION_ICONS[action]}
                  </span>
                  {ACTION_NAMES[action]}
                </span>
              </td>
              <td className="px-1.5 py-1 text-left max-[420px]:px-[3px]">{cell(action, "keys")}</td>
              <td className="px-1.5 py-1 text-left max-[420px]:px-[3px]">{cell(action, "pad")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="justify-self-start rounded-lg bg-field px-4 py-2 text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
        onClick={() => setSettings({ ...settings, keys: undefined, pad: undefined })}
      >
        <Trans>Reset bindings to defaults</Trans>
      </button>
    </section>
  );
}
