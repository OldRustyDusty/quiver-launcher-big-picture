/**
 * A name large over the page for a moment: the tab LB / RB or LT / RT went to, or the console in Discover, so the
 * change can't be missed from across a room. It goes by itself, with Reduce motion too (no animation then).
 */
import { useCallback, useEffect, useState } from "react";

const FLASH_MS = 900;

export type FlashState = { n: number; label: string } | null;

export function useFlash() {
  const [flash, setFlash] = useState<FlashState>(null);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  const show = useCallback((label: string) => setFlash((f) => ({ n: (f?.n ?? 0) + 1, label })), []);
  return { flash, show };
}

export function Flash({ flash }: { flash: FlashState }) {
  return flash ? (
    <div
      key={flash.n}
      className="tv-flash pointer-events-none absolute top-[58%] left-1/2 z-15 -translate-x-1/2 -translate-y-1/2 rounded-[calc(var(--u)*18)] border-2 border-accent bg-[#0b1018e6] px-[calc(var(--u)*34)] py-3.5 text-[calc(var(--u)*34)] font-extrabold whitespace-nowrap text-white shadow-[0_0_calc(var(--u)*48)_var(--tv-glow)] animate-[tv-flash_900ms_ease-out_forwards]"
      aria-live="polite"
    >
      {flash.label}
    </div>
  ) : null;
}
