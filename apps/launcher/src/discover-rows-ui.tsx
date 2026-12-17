/**
 * The list the player arranges Discover's rows in (discover-rows.ts): a box for each row to show or hide it, and Move
 * up and Move down beside it, which the keys and a controller reach too. In Discover's View menu and Settings.
 */
import { useLayoutEffect, useRef } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useLauncher } from "./store";
import { frontRowNames, frontRows } from "./discover";
import { arrangedRows, hiddenRow, movedRow, type DiscoverRows } from "./discover-rows";

export function DiscoverRowOptions() {
  const { consoles, settings, setSettings } = useLauncher();
  const usual = frontRows(consoles);
  const names = frontRowNames(consoles);
  const rows = arrangedRows(usual, settings.discoverRows);
  const change = (next: (saved: DiscoverRows | undefined) => DiscoverRows | undefined) => setSettings((s) => ({ ...s, discoverRows: next(s.discoverRows) }));
  // The button pressed goes with its row, and the focus with it; at the top or the bottom, where it can't be pressed
  // again, the focus goes to the row's other button, so it isn't lost.
  const list = useRef<HTMLOListElement>(null);
  const moved = useRef<{ key: string; by: -1 | 1 } | null>(null);
  useLayoutEffect(() => {
    const last = moved.current;
    moved.current = null;
    if (!last) return;
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-move]") ?? [])].filter((b) => b.dataset.row === last.key);
    (buttons.find((b) => Number(b.dataset.move) === last.by && !b.disabled) ?? buttons.find((b) => !b.disabled))?.focus();
  });
  const move = (key: string, by: -1 | 1) => {
    moved.current = { key, by };
    change((saved) => movedRow(usual, saved, key, by));
  };
  return (
    <div className="view-options discover-rows grid max-w-[460px] gap-1.5">
      <ol ref={list} className="discover-row-list m-0 grid list-none gap-0.5 p-0">
        {rows.map(({ key, hidden }, i) => {
          const name = names[key] ?? key;
          return (
            <li key={key} className="flex items-center gap-1">
              <label
                className={`toggle -mx-2 flex min-w-0 flex-1 cursor-pointer flex-row-reverse items-center justify-between gap-4 rounded-lg p-2 text-[13px] font-[550] transition-[background-color,color] duration-150 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.view-panel]:[contain:inline-size] ${
                  !hidden ? "text-strong" : "text-[color-mix(in_srgb,var(--text-2)_55%,transparent)]"
                }`}
              >
                <input
                  type="checkbox"
                  className="m-0 h-5 w-9 flex-none cursor-pointer appearance-none rounded-full bg-line-strong bg-[image:radial-gradient(circle,#fff_6px,transparent_6.5px)] bg-size-[20px_20px] bg-left bg-no-repeat transition-[background-position,background-color] duration-150 ease-in-out checked:bg-[color-mix(in_srgb,var(--accent)_85%,#000)] checked:bg-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45"
                  checked={!hidden}
                  onChange={(e) => change((saved) => hiddenRow(usual, saved, key, !e.target.checked))}
                />
                {name}
              </label>
              <button type="button" className="tool icon-only inline-grid size-[26px] min-h-0 shrink-0 place-items-center rounded-lg border border-transparent bg-transparent p-0 text-text-2 transition-colors hover:bg-field hover:text-strong disabled:opacity-30" data-row={key} data-move={-1} disabled={i === 0} aria-label={t({ message: `Move ${name} up`, comment: "Button beside a row's name in the list of Discover's rows: puts the row one place higher on Discover" })} title={t({ message: "Move up", comment: "Tooltip of the button that puts a row of Discover one place higher" })} onClick={() => move(key, -1)}>
                <ChevronUp size={15} aria-hidden="true" />
              </button>
              <button type="button" className="tool icon-only inline-grid size-[26px] min-h-0 shrink-0 place-items-center rounded-lg border border-transparent bg-transparent p-0 text-text-2 transition-colors hover:bg-field hover:text-strong disabled:opacity-30" data-row={key} data-move={1} disabled={i === rows.length - 1} aria-label={t({ message: `Move ${name} down`, comment: "Button beside a row's name in the list of Discover's rows: puts the row one place lower on Discover" })} title={t({ message: "Move down", comment: "Tooltip of the button that puts a row of Discover one place lower" })} onClick={() => move(key, 1)}>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      {settings.discoverRows && (
        <button type="button" className="text-button discover-rows-reset min-h-0 justify-self-start bg-transparent p-0 text-[13px] font-medium text-link hover:underline" onClick={() => change(() => undefined)}>
          <Trans comment="Button under the list of Discover's rows: shows every row again, in the usual order">Reset to default</Trans>
        </button>
      )}
    </div>
  );
}
