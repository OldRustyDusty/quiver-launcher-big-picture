/**
 * Beside a grid of cards sorted by name (TV mode's library, the library's), down its right: the letters its apps file
 * under, the focused app's in the accent. The triggers jump letter to letter (spatial.ts's jump) and the letter come to
 * shows large for a moment, readable from across a room; a letter clicked or tapped goes to its first app. Its letters
 * aren't stops for the d-pad, which moves through the cards: the triggers are its way there.
 */
import { useEffect, useState, type RefObject } from "react";
import { t } from "@lingui/core/macro";
import { focusOn } from "./spatial";

export function LetterIndex({ grid, letters }: { grid: RefObject<HTMLElement | null>; letters: readonly string[] }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [big, setBig] = useState<{ letter: string; at: number } | null>(null);
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const focus = (e: Event) => {
      const letter = e.target instanceof Element ? e.target.closest("[data-letter]")?.getAttribute("data-letter") : null;
      if (letter) setCurrent(letter);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const jumped = (e: Event) => {
      setBig({ letter: (e as CustomEvent<string>).detail, at: performance.now() });
      clearTimeout(timer);
      timer = setTimeout(() => setBig(null), 900);
    };
    el.addEventListener("focusin", focus);
    el.addEventListener("letterjump", jumped);
    return () => {
      el.removeEventListener("focusin", focus);
      el.removeEventListener("letterjump", jumped);
      clearTimeout(timer);
    };
  }, [grid]);
  const go = (letter: string, mouse: boolean) => {
    const to = grid.current?.querySelector<HTMLElement>(`[data-letter="${CSS.escape(letter)}"] .card-open, .card-open[data-letter="${CSS.escape(letter)}"]`);
    if (!to) return;
    setCurrent(letter);
    // A click scrolls it to the top and puts the focus there quietly; a controller's or the keys' press, with its box.
    if (mouse) {
      to.focus({ preventScroll: true });
      to.scrollIntoView({ block: "start" });
    } else focusOn(to);
  };
  const shown = current ?? letters[0];
  return (
    <>
      <nav
        className="letter-index sticky top-3 flex flex-col items-center gap-px rounded-full bg-[color-mix(in_srgb,var(--panel)_70%,transparent)] px-1 py-1.5 min-[1150px]:ml-[calc((var(--gutter)-34px)/2)] min-[1150px]:w-max"
        aria-label={t({ message: "Letters", comment: "The list of letters beside a library sorted by name, each going to its first app" })}
      >
        {letters.map((letter) => {
          const isCurrent = letter === shown;
          return (
            <button
              key={letter}
              type="button"
              tabIndex={-1}
              className={`grid h-[22px] w-[26px] place-items-center rounded-lg p-0 text-xs leading-none font-bold [.tv-mode_&]:h-6 [.tv-mode_&]:w-[30px] [.tv-mode_&]:text-[13px] [@media(max-height:820px)]:[.tv-mode_&]:h-[18px] [@media(max-height:820px)]:[.tv-mode_&]:text-[11px] ${
                isCurrent ? "bg-accent text-on-accent" : "bg-transparent text-text-3 hover:bg-field hover:text-strong"
              }`}
              data-current={isCurrent || undefined}
              onClick={(e) => go(letter, e.detail > 0)}
            >
              {letter}
            </button>
          );
        })}
      </nav>
      {big && (
        <span
          key={big.at}
          className="letter-big pointer-events-none fixed top-1/2 left-1/2 z-[900] grid size-[136px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-[color-mix(in_srgb,var(--panel)_88%,transparent)] text-[80px] leading-none font-bold text-accent shadow-[0_20px_50px_var(--shadow)] animate-[letter-big_0.9s_ease_forwards] motion-reduce:animate-[letter-big-still_0.9s_ease_forwards]"
          aria-hidden="true"
        >
          {big.letter}
        </span>
      )}
    </>
  );
}
