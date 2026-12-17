/**
 * The on-screen keyboard: QWERTY, digits and - _ . : / @. A types the
 * focused key, X deletes, Y is a space, LB / RB move the caret, Menu is done, B
 * cancels. A physical keyboard types into it too. Used for search.
 */
import { useRef, useState } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useInputHandler } from "../context";
import type { InputAction } from "../input/actions";
import { LAYER } from "../input/router";
import { Glyph } from "./Glyph";

type Key = { label: string; type?: string; action?: "space" | "delete" | "done"; wide?: number };

const space = () => t({ message: "Space", comment: "On-screen keyboard: the space bar, and the controller hint that types a space" });
const done = () => t({ message: "Done", comment: "On-screen keyboard: the key, and the controller hint, that finishes typing" });

const letters = (row: string): Key[] => [...row].map((c) => ({ label: c, type: c }));
/** The keys; the words on them are read when shown, in the language shown then. */
export const LAYOUT: Key[][] = [
  letters("1234567890"),
  letters("qwertyuiop"),
  letters("asdfghjkl@"),
  letters("zxcvbnm-_."),
  [
    { label: ":", type: ":" },
    { label: "/", type: "/" },
    { get label() { return space(); }, action: "space", wide: 4 },
    { label: "⌫", action: "delete", wide: 2 },
    { get label() { return done(); }, action: "done", wide: 2 },
  ],
];

/** Where each key starts, in tenths of the row (wide keys take more). */
const starts = (row: Key[]) => row.reduce<number[]>((at, key, i) => [...at, i ? at[i - 1] + (row[i - 1].wide ?? 1) : 0], []);

/** The key reached from (row, col): Left/Right along the row (round), Up/Down to the key below the same spot. */
export function moveKey(rows: Key[][], at: { r: number; c: number }, action: InputAction): { r: number; c: number } {
  if (action === "left") return { r: at.r, c: (at.c - 1 + rows[at.r].length) % rows[at.r].length };
  if (action === "right") return { r: at.r, c: (at.c + 1) % rows[at.r].length };
  if (action !== "up" && action !== "down") return at;
  const r = Math.min(rows.length - 1, Math.max(0, at.r + (action === "down" ? 1 : -1)));
  if (r === at.r) return at;
  const x = starts(rows[at.r])[at.c];
  const target = starts(rows[r]);
  let c = 0;
  for (let i = 0; i < target.length; i++) if (target[i] <= x) c = i;
  return { r, c };
}

type Props = {
  title: string;
  value: string;
  /** Every change, for results that update as the player types. */
  onChange: (value: string) => void;
  onDone: (value: string) => void;
  onCancel: () => void;
};

export function Osk({ title, value: initial, onChange, onDone, onCancel }: Props) {
  const [value, setValue] = useState(initial);
  const [caret, setCaret] = useState(initial.length);
  const [at, setAt] = useState({ r: 1, c: 0 });
  // Keep synchronous refs so rapid physical keystrokes in the same frame never overwrite each other.
  const valueRef = useRef(value);
  const caretRef = useRef(caret);

  const set = (next: string, nextCaret: number) => {
    const clamped = Math.max(0, Math.min(next.length, nextCaret));
    valueRef.current = next;
    caretRef.current = clamped;
    setValue(next);
    setCaret(clamped);
    onChange(next);
  };
  const moveCaret = (delta: number) => {
    const clamped = Math.max(0, Math.min(valueRef.current.length, caretRef.current + delta));
    caretRef.current = clamped;
    setCaret(clamped);
  };
  const type = (text: string) => {
    const v = valueRef.current;
    const c = caretRef.current;
    set(v.slice(0, c) + text + v.slice(c), c + text.length);
  };
  const remove = () => {
    const v = valueRef.current;
    const c = caretRef.current;
    if (c > 0) set(v.slice(0, c - 1) + v.slice(c), c - 1);
  };
  const press = (key: Key) => {
    if (key.type) type(key.type);
    else if (key.action === "space") type(" ");
    else if (key.action === "delete") remove();
    else if (key.action === "done") onDone(valueRef.current);
  };

  useInputHandler(
    {
      onAction(action) {
        if (action === "up" || action === "down" || action === "left" || action === "right") setAt((p) => moveKey(LAYOUT, p, action));
        else if (action === "accept") press(LAYOUT[at.r][at.c]);
        else if (action === "secondary") remove();
        else if (action === "details") type(" ");
        else if (action === "tabPrev") moveCaret(-1);
        else if (action === "tabNext") moveCaret(1);
        else if (action === "menu") onDone(valueRef.current);
        else if (action === "back") onCancel();
      },
      onText(text) {
        if (text === "\b") remove();
        else if (text === "\n") onDone(valueRef.current);
        else type(text);
      },
      hints: () => [
        // On a physical keyboard its own keys: letters type, so G and O can't be Delete and Space there.
        { action: "accept", label: t({ message: "Type", comment: "Controller hint: what Confirm does on a text field" }), key: null },
        { action: "secondary", label: t({ message: "Delete", comment: "On-screen keyboard's controller hint: deletes the letter before the caret" }), key: "Backspace" },
        { action: "details", label: space(), key: "Space" },
        { action: "menu", label: done(), key: "Enter" },
        { action: "back", label: t`Cancel`, key: "Escape" },
      ],
    },
    LAYER.keyboard,
  );

  return (
    <div
      className="tv-osk-backdrop fixed inset-0 z-16 flex items-end justify-center bg-[linear-gradient(180deg,transparent_30%,#05070bdd_70%)] pb-[calc(var(--u)*70)] animate-[tv-fade_140ms_ease]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <section className="tv-osk w-[min(calc(var(--u)*760),96vw)] rounded-2xl border border-white/12 bg-[#121826f5] p-4 shadow-[0_calc(var(--u)*24)_calc(var(--u)*60)_#000c] animate-[tv-pop_200ms_var(--tv-ease)]">
        <header className="mb-3 flex items-center gap-3">
          <span className="tv-osk-title text-[calc(var(--u)*13)] font-bold tracking-[0.06em] text-muted uppercase">{title}</span>
          <div
            className="tv-osk-field flex min-h-10 flex-1 items-center overflow-hidden rounded-lg bg-[#0a0e15] px-3.5 text-lg font-semibold whitespace-pre shadow-[inset_0_0_0_1px_#38bdf855]"
            aria-live="polite"
          >
            <span>{value.slice(0, caret)}</span>
            <i className="tv-osk-caret mx-[1px] h-[calc(var(--u)*22)] w-[2px] bg-accent animate-[tv-blink_1s_steps(2)_infinite]" />
            <span>{value.slice(caret)}</span>
            {!value && (
              <span className="tv-osk-placeholder text-[#5c6879]">
                <Trans>Type a game's name</Trans>
              </span>
            )}
          </div>
          <span className="tv-osk-caret-hint inline-flex items-center gap-1 text-xs text-muted">
            <Glyph action="tabPrev" size={20} />
            <Glyph action="tabNext" size={20} />{" "}
            {t({ message: "caret", comment: "On-screen keyboard: after the shoulder buttons' pictures, which move the caret (the text cursor)" })}
          </span>
        </header>
        <div className="tv-osk-keys flex flex-col gap-1.5">
          {LAYOUT.map((row, r) => (
            <div key={r} className="tv-osk-row flex gap-1.5">
              {row.map((key, c) => {
                const focused = at.r === r && at.c === c;
                return (
                  <button
                    key={key.label}
                    type="button"
                    className={`tv-osk-key h-[calc(var(--u)*42)] min-w-0 flex-1 rounded-lg border font-[inherit] font-bold [.tv-root.tv-pointer_&]:cursor-pointer ${
                      key.action ? "action text-sm" : "text-[calc(var(--u)*17)]"
                    } ${
                      focused
                        ? "focused border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*16)_var(--tv-glow)]"
                        : key.action
                          ? "border-white/8 bg-white/6 text-text-2"
                          : "border-white/8 bg-white/6 text-[#e2e8f0]"
                    }`}
                    style={{ flexGrow: key.wide ?? 1 }}
                    onMouseMove={() => setAt({ r, c })}
                    onClick={() => press(key)}
                  >
                    {key.label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
