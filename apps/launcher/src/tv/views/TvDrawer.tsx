/**
 * Slide-over right-hand drawer for TV mode: per-app Options, Game settings,
 * Launch options, Playlists, and Saves. Controller-first: Up/Down moves between
 * rows, Left/Right steps choices and sliders, A activates (or holds for
 * destructive actions), X triggers an optional secondary row action, B closes.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { t } from "@lingui/core/macro";
import { useInputHandler, useTv } from "../context";
import { LAYER, type ButtonHint, type Layer } from "../input/router";

export const HOLD_MS = 1500;

export type DrawerChoiceOption<T = unknown> = { value: T; label: string };

export type DrawerRow =
  | {
      kind: "action";
      id: string;
      group?: string;
      divider?: boolean;
      icon?: ReactNode;
      label: string;
      detail?: string;
      value?: string;
      chevron?: boolean;
      danger?: boolean;
      hold?: boolean;
      holdLabel?: string;
      disabled?: boolean;
      acceptLabel?: string;
      secondaryLabel?: string;
      secondaryHold?: boolean;
      onSecondary?: () => void;
      run: () => void;
    }
  | {
      kind: "choice";
      id: string;
      group?: string;
      divider?: boolean;
      icon?: ReactNode;
      label: string;
      detail?: string;
      disabled?: boolean;
      options: DrawerChoiceOption[];
      value: unknown;
      set: (value: unknown) => void;
    }
  | {
      kind: "slider";
      id: string;
      group?: string;
      divider?: boolean;
      icon?: ReactNode;
      label: string;
      detail?: string;
      disabled?: boolean;
      min: number;
      max: number;
      step: number;
      value: number | null;
      display: string;
      set: (value: number) => void;
    };

type Props = {
  title: string;
  subtitle?: string;
  header?: ReactNode;
  banner?: ReactNode;
  footer?: ReactNode;
  rows: DrawerRow[];
  onClose: () => void;
  active?: boolean;
  layer?: Layer;
  wide?: boolean;
  className?: string;
  emptyText?: string;
};

/** Precision-safe step arithmetic so 0.1 + 0.2 doesn't drift to 0.30000000000000004. */
function stepSlider(current: number | null, min: number, max: number, step: number, dir: 1 | -1) {
  const safeStep = step > 0 ? step : 1;
  const base = current ?? min;
  const raw = Math.min(max, Math.max(min, base + dir * safeStep));
  const decimals = Math.min(4, (String(safeStep).split(".")[1] ?? "").length);
  return Number(raw.toFixed(decimals));
}

export function TvDrawer({
  title,
  subtitle,
  header,
  banner,
  footer,
  rows,
  onClose,
  active = true,
  layer = LAYER.dialog,
  wide = false,
  className = "",
  emptyText,
}: Props) {
  const { router } = useTv();
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const pointerHeld = useRef(false);
  const listRef = useRef<HTMLUListElement>(null);

  // Local optimistic values for fast Left/Right slider/choice stepping.
  const choiceValues = useRef(new Map<string, unknown>());
  const [sliderDraft, setSliderDraft] = useState<Record<string, number>>({});
  const sliderDraftRef = useRef<Record<string, number>>({});
  const sliderTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  for (const r of rows) {
    if (r.kind === "choice") choiceValues.current.set(r.id, r.value);
  }

  useEffect(() => {
    const timers = sliderTimers.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const at = rows.length ? Math.min(index, rows.length - 1) : -1;
  atRef.current = at;
  const setIndex = (i: number) => {
    const clamped = rows.length ? Math.max(0, Math.min(rows.length - 1, i)) : -1;
    atRef.current = clamped;
    showIndex(clamped);
  };

  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>(".focused");
    if (!list || !item) return;
    // Scroll only the drawer's own vertical list (never scrollIntoView, which can shift ancestor containers
    // horizontally while the slide-in transform starts slightly past the right edge of the viewport).
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [at, rows.length]);

  const currentRow = () => (rows.length ? rows[Math.min(Math.max(0, atRef.current), rows.length - 1)] : undefined);

  const stepChoice = (row: Extract<DrawerRow, { kind: "choice" }>, by: 1 | -1) => {
    if (row.disabled || !row.options.length) return;
    const now = choiceValues.current.get(row.id);
    const from = row.options.findIndex((o) => o.value === now);
    const next = row.options[(Math.max(0, from) + by + row.options.length) % row.options.length].value;
    choiceValues.current.set(row.id, next);
    row.set(next);
  };

  const stepRange = (row: Extract<DrawerRow, { kind: "slider" }>, by: 1 | -1) => {
    if (row.disabled) return;
    const cur = sliderDraftRef.current[row.id] ?? row.value;
    const next = stepSlider(cur, row.min, row.max, row.step, by);
    sliderDraftRef.current = { ...sliderDraftRef.current, [row.id]: next };
    setSliderDraft(sliderDraftRef.current);
    const prevTimer = sliderTimers.current.get(row.id);
    if (prevTimer) clearTimeout(prevTimer);
    sliderTimers.current.set(
      row.id,
      setTimeout(() => {
        sliderTimers.current.delete(row.id);
        row.set(next);
        const { [row.id]: _, ...rest } = sliderDraftRef.current;
        sliderDraftRef.current = rest;
        setSliderDraft(rest);
      }, 280),
    );
  };

  const focused = at >= 0 ? rows[at] : undefined;

  useInputHandler(
    {
      onAction(action) {
        if (action === "back") return onClose();
        if (!rows.length) return;
        const row = currentRow();
        if (action === "up") setIndex((atRef.current - 1 + rows.length) % rows.length);
        else if (action === "down") setIndex((atRef.current + 1) % rows.length);
        else if (action === "left") {
          if (row?.kind === "choice") stepChoice(row, -1);
          else if (row?.kind === "slider") stepRange(row, -1);
        } else if (action === "right") {
          if (row?.kind === "choice") stepChoice(row, 1);
          else if (row?.kind === "slider") stepRange(row, 1);
        } else if (action === "accept") {
          if (!row || row.disabled) return;
          if (row.kind === "action" && !row.hold) row.run();
          else if (row.kind === "choice") stepChoice(row, 1);
          else if (row.kind === "slider") stepRange(row, 1);
        } else if (action === "secondary") {
          if (row?.kind === "action" && !row.disabled && row.onSecondary && !row.secondaryHold) row.onSecondary();
        }
      },
      holdFor: (action) => {
        const row = currentRow();
        if (!row || row.disabled || row.kind !== "action") return undefined;
        if (action === "accept" && row.hold) return HOLD_MS;
        if (action === "secondary" && row.secondaryHold && row.onSecondary) return HOLD_MS;
        return undefined;
      },
      holdTarget: () => currentRow()?.id,
      onHold: (action) => {
        const row = currentRow();
        if (!row || row.disabled || row.kind !== "action") return;
        if (action === "accept" && row.hold) row.run();
        else if (action === "secondary" && row.secondaryHold && row.onSecondary) row.onSecondary();
      },
      hints: (): ButtonHint[] => {
        const out: ButtonHint[] = [];
        if (focused && !focused.disabled) {
          if (focused.kind === "choice" || focused.kind === "slider") {
            out.push({ action: "right", label: t({ message: "Change", comment: "Controller hint in TV mode's settings: changes the focused setting's value" }) });
          } else {
            out.push({
              action: "accept",
              label: focused.hold ? (focused.holdLabel ?? focused.label) : (focused.acceptLabel ?? t({ message: "Select", comment: "Controller hint in a TV mode drawer: picks the focused item" })),
              hold: focused.hold,
            });
            if (focused.onSecondary && focused.secondaryLabel) {
              out.push({ action: "secondary", label: focused.secondaryLabel, hold: focused.secondaryHold });
            }
          }
        }
        out.push({ action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) });
        return out;
      },
    },
    layer,
    active,
  );

  return (
    <div
      className="tv-dialog-backdrop fixed inset-0 z-15 flex justify-end overflow-hidden bg-[#05070b99] backdrop-blur-[min(calc(var(--u)*4),8px)] animate-[tv-fade_160ms_ease]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={`tv-drawer ${wide ? "w-[min(calc(var(--u)*560),56vw)]" : "w-[min(calc(var(--u)*480),48vw)]"} flex h-full flex-col border-l border-white/12 bg-[linear-gradient(180deg,#151c29fa,#0c1018fa)] pt-5 pb-[calc(var(--u)*66)] shadow-[calc(var(--u)*-24)_0_calc(var(--u)*64)_#000c] animate-[tv-page-in_200ms_var(--tv-ease)] ${className}`}
      >
        <header className="flex flex-none items-center gap-3.5 border-b border-white/8 px-6 pb-4">
          {header ?? (
            <div className="min-w-0 flex-1">
              <h2 className="m-0 truncate text-[calc(var(--u)*20)] font-extrabold text-strong">{title}</h2>
              {subtitle && <p className="m-0 mt-0.5 truncate text-[calc(var(--u)*13)] text-muted">{subtitle}</p>}
            </div>
          )}
        </header>
        {banner && <div className="flex-none px-6 pt-3">{banner}</div>}
        {rows.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted">
            {emptyText ?? t`Nothing to show here.`}
          </div>
        ) : (
          <ul
            ref={listRef}
            className="tv-drawer-list relative m-0 flex min-h-0 flex-1 list-none flex-col gap-1.5 overflow-y-auto px-5 py-4 [scrollbar-width:none]"
          >
            {rows.map((row, i) => {
              const isFocused = i === at;
              const prevGroup = i > 0 ? rows[i - 1].group : undefined;
              const showGroup = Boolean(row.group && row.group !== prevGroup);
              const showDivider = Boolean(row.divider && i > 0 && !showGroup);
              const isDanger = row.kind === "action" && Boolean(row.danger);
              const isHold = row.kind === "action" && Boolean(row.hold);
              const isDisabled = Boolean(row.disabled);

              const rowStyle = isFocused
                ? isDanger
                  ? "focused danger border-[#e38c87cc] bg-[#f3c2bc] text-[#0b1018] shadow-[0_0_calc(var(--u)*16)_#e38c8766]"
                  : "focused border-white/80 bg-white/12 text-white shadow-[inset_calc(var(--u)*3)_0_0_var(--accent)]"
                : isDanger
                  ? "danger border-white/8 bg-[#e38c8712] text-[#f3c2bc]"
                  : "border-white/8 bg-white/4 text-fg";

              const detailColor = isFocused && isDanger ? "text-[#2a0c0a]/80" : "text-muted";
              const iconColor = isFocused && isDanger ? "text-[#2a0c0a]" : isDanger ? "text-danger" : isFocused ? "text-accent" : "text-muted";

              const choiceLabel =
                row.kind === "choice" ? (row.options.find((o) => o.value === row.value)?.label ?? "") : undefined;
              const sliderVal = row.kind === "slider" ? (sliderDraft[row.id] ?? row.value) : null;
              const sliderPct =
                row.kind === "slider" && row.max > row.min
                  ? Math.max(0, Math.min(100, (((sliderVal ?? row.min) - row.min) / (row.max - row.min)) * 100))
                  : 0;
              const sliderDisplay =
                row.kind === "slider"
                  ? sliderDraft[row.id] !== undefined
                    ? String(sliderDraft[row.id])
                    : row.display
                  : "";

              return (
                <li key={row.id} className="flex flex-col">
                  {showGroup && (
                    <div className={`${i > 0 ? "mt-3 border-t border-white/8 pt-3" : ""} mb-1 px-1.5 text-[calc(var(--u)*11.5)] font-bold tracking-[0.06em] text-muted uppercase`}>
                      {row.group}
                    </div>
                  )}
                  {showDivider && <hr className="my-2 border-0 border-t border-white/8" />}
                  <div
                    role="button"
                    aria-disabled={isDisabled || undefined}
                    data-row-id={row.id}
                    className={`tv-drawer-row flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-[background-color,border-color] duration-140 ${rowStyle} ${isDisabled ? "opacity-45" : "[.tv-root.tv-pointer_&]:cursor-pointer"}`}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => {
                      if (isDisabled) return;
                      setIndex(i);
                      if (row.kind === "action" && !isHold) row.run();
                      else if (row.kind === "choice") stepChoice(row, 1);
                      else if (row.kind === "slider") stepRange(row, 1);
                    }}
                    onPointerDown={(e) => {
                      if (!isHold || isDisabled || e.button !== 0) return;
                      setIndex(i);
                      pointerHeld.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      router.dispatch({ action: "accept", phase: "press" });
                    }}
                    onPointerUp={() => {
                      if (!isHold || !pointerHeld.current) return;
                      pointerHeld.current = false;
                      router.dispatch({ action: "accept", phase: "release" });
                    }}
                    onPointerCancel={() => {
                      if (!isHold || !pointerHeld.current) return;
                      pointerHeld.current = false;
                      router.dispatch({ action: "accept", phase: "release" });
                    }}
                  >
                    {row.icon && <span className={`flex-none [&>svg]:size-[calc(var(--u)*18)] ${iconColor}`}>{row.icon}</span>}
                    <span className="tv-drawer-label flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[calc(var(--u)*14.5)] font-bold leading-snug">{row.label}</span>
                      {row.detail && <small className={`line-clamp-2 text-[calc(var(--u)*12)] font-medium leading-snug ${detailColor}`}>{row.detail}</small>}
                      {row.kind === "slider" && (
                        <span className="mt-1.5 flex items-center gap-2.5">
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                            <i className="block h-full rounded-full bg-accent" style={{ width: `${sliderPct}%` }} />
                          </span>
                          <span className="min-w-[4ch] text-right text-[calc(var(--u)*12.5)] font-bold text-[#e0f2fe] tabular-nums">
                            {sliderDisplay}
                          </span>
                        </span>
                      )}
                    </span>
                    {row.kind === "choice" && (
                      <span className="tv-drawer-value inline-flex flex-none items-center gap-1.5 text-[calc(var(--u)*13.5)] font-semibold text-[#e0f2fe] [&>svg]:size-4 [&>svg]:text-accent">
                        {isFocused && !isDisabled && (
                          <ChevronLeft aria-hidden="true" onClick={(e) => (e.stopPropagation(), stepChoice(row, -1))} />
                        )}
                        <span>{choiceLabel}</span>
                        {isFocused && !isDisabled && (
                          <ChevronRight aria-hidden="true" onClick={(e) => (e.stopPropagation(), stepChoice(row, 1))} />
                        )}
                      </span>
                    )}
                    {row.kind === "action" && (row.value || row.chevron) && (
                      <span className={`tv-drawer-value inline-flex flex-none items-center gap-1 text-[calc(var(--u)*13)] font-semibold ${isFocused && isDanger ? "text-[#2a0c0a]" : "text-[#e0f2fe]"}`}>
                        {row.value && <span>{row.value}</span>}
                        {row.chevron && <ChevronRight className={`size-4 ${isFocused && isDanger ? "text-[#2a0c0a]" : "text-muted"}`} aria-hidden="true" />}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {footer && <div className="flex-none border-t border-white/8 px-6 pt-3">{footer}</div>}
      </aside>
    </div>
  );
}
