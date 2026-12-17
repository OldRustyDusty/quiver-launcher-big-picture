/**
 * The top bar: Quiver's mark, the tabs (LB  Home  All  N64 … │ Discover
 * Downloads  RB) with an underline that slides to the selected one, and on the
 * right downloads, controllers and the time. The library's tabs use short
 * console names when the full ones don't fit, and scroll if even those don't.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Gamepad2 } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";
import { useTv } from "../context";
import type { Tab } from "../consoles/tabs";
import { Glyph } from "./Glyph";
import { revealInRow } from "./glide";

function TabLabel({ tab, selected, compact, pop, onSelect }: { tab: Tab; selected: boolean; compact: boolean; pop: boolean; onSelect: (id: string) => void }) {
  return (
    <span
      role="tab"
      aria-selected={selected}
      data-tab={tab.id}
      className={`tv-tab inline-flex items-center gap-1.5 px-3 py-2 text-[calc(var(--u)*15)] font-semibold tracking-[0.01em] transition-colors duration-160 [.tv-root.tv-pointer_&]:cursor-pointer${selected ? " selected text-white [text-shadow:0_0_calc(var(--u)*12)_#ffffff40]" : " text-muted"}${pop ? " pop animate-[tv-chip-pop_320ms_cubic-bezier(0.2,0.9,0.3,1.3)]" : ""}`}
      onClick={() => onSelect(tab.id)}
    >
      {compact && tab.kind === "console" ? tab.short : tab.label}
      {tab.kind === "downloads" && tab.count ? (
        <span className="tv-tab-count min-w-[calc(var(--u)*18)] rounded-full bg-accent px-1.5 py-[calc(var(--u)*1)] text-center text-[calc(var(--u)*11)] font-extrabold text-on-accent">
          {tab.count}
        </span>
      ) : null}
    </span>
  );
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now.toLocaleTimeString(i18n.locale, { hour: "numeric", minute: "2-digit" });
}

/** A ring filling with the active download, and how many are going. */
function DownloadStatus() {
  const { bridge } = useTv();
  const busy = bridge.apps.filter((a) => a.state === "downloading" || a.state === "updating" || a.state === "queued");
  if (!busy.length) return null;
  const p = busy.find((a) => a.progress !== null)?.progress ?? 0;
  const active = busy.length;
  return (
    <span
      className="tv-status-downloads relative inline-grid size-[calc(var(--u)*26)] place-items-center text-[calc(var(--u)*10)] font-extrabold"
      title={plural(active, { one: "# downloading", other: "# downloading" })}
    >
      <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" className="track fill-none stroke-[#ffffff22] stroke-[3.5]" />
        <circle
          cx="18"
          cy="18"
          r="15"
          className="fill fill-none stroke-accent stroke-[3.5] [stroke-dasharray:94.25] [stroke-linecap:round] transition-[stroke-dashoffset] duration-300 ease-linear"
          style={{ strokeDashoffset: 94.25 * (1 - p) }}
        />
      </svg>
      <span>{busy.length}</span>
    </span>
  );
}

/** `pop`: LB / RB or LT / RT just came to the selected tab (each time a new number), which pops as it does. */
export function TabStrip({ tabs, selected, onSelect, pop }: { tabs: Tab[]; selected: string; onSelect: (id: string) => void; pop?: number }) {
  const tabLabel = (tab: Tab) => (
    <TabLabel
      key={tab.id === selected && pop ? `${tab.id}:${pop}` : tab.id}
      tab={tab}
      selected={tab.id === selected}
      compact={compact}
      pop={tab.id === selected && Boolean(pop)}
      onSelect={onSelect}
    />
  );
  const { pads, tap, scale } = useTv();
  const clock = useClock();
  const nav = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const [resized, setResized] = useState(0);
  /** Library tabs past the row's edges (more consoles than fit): each side fades to say so. */
  const [more, setMore] = useState({ left: false, right: false });
  const library = tabs.filter((t) => t.kind !== "discover" && t.kind !== "downloads");
  const end = tabs.filter((t) => t.kind === "discover" || t.kind === "downloads");
  const key = library.map((t) => t.id).join(" ");

  useEffect(() => {
    const onResize = () => setResized((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Full names first whenever the tabs, scale, or window width change; short ones if they overflow.
  useLayoutEffect(() => setCompact(false), [key, scale, resized]);
  // By the tabs' own boxes, not scrollWidth: a tab's pop (scaled up) would overflow for a moment and shorten them for good.
  useLayoutEffect(() => {
    const el = scroller.current;
    const items = el ? ([...el.children] as HTMLElement[]) : [];
    if (!el || compact || !items.length) return;
    const style = getComputedStyle(el);
    const room = el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const last = items[items.length - 1];
    if (last.offsetLeft + last.offsetWidth - items[0].offsetLeft > room + 1) setCompact(true);
  }, [compact, key, scale, resized]);
  // The underline follows the selected tab.
  useLayoutEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(selected)}"]`);
    revealInRow(scroller.current, tab);
    const frame = nav.current?.getBoundingClientRect();
    const box = tab?.getBoundingClientRect();
    setBar(frame && box ? { left: box.left - frame.left, width: box.width } : null);
    const el = scroller.current;
    if (el) {
      const next = { left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 };
      setMore((m) => (m.left === next.left && m.right === next.right ? m : next));
    }
  }, [selected, compact, key, tabs.length, scale, resized]);

  const glyphBtn =
    "tv-glyph-button inline-grid place-items-center border-0 bg-transparent p-0 text-inherit [.tv-root.tv-pointer_&]:cursor-pointer";
  const tabMask =
    more.left && more.right
      ? "linear-gradient(90deg, transparent, #000 calc(var(--u) * 56), #000 calc(100% - var(--u) * 56), transparent)"
      : more.left
        ? "linear-gradient(90deg, transparent, #000 calc(var(--u) * 56))"
        : more.right
          ? "linear-gradient(90deg, #000 calc(100% - var(--u) * 56), transparent)"
          : undefined;

  return (
    <nav className="tv-topbar relative z-1 flex items-center gap-3 bg-[linear-gradient(180deg,#090c12f0,#090c1200)] px-8" aria-label={t`Library`} ref={nav}>
      <img className="tv-mark mr-2.5 size-7 [filter:drop-shadow(0_0_calc(var(--u)*8)_#38bdf855)]" src="/quiver-icon-96.png" alt="Quiver" />
      <button
        type="button"
        className={glyphBtn}
        aria-label={t({ message: "Previous tab", comment: "Controller action: the tab before the open one, as on an app's page" })}
        onClick={() => tap("tabPrev")}
      >
        <Glyph action="tabPrev" />
      </button>
      <div
        className={`tv-tabs flex min-w-0 flex-[0_1_auto] items-center gap-1 overflow-hidden whitespace-nowrap${more.left ? " more-left" : ""}${more.right ? " more-right" : ""}`}
        style={tabMask ? { maskImage: tabMask, WebkitMaskImage: tabMask } : undefined}
        ref={scroller}
        role="tablist"
      >
        {library.map(tabLabel)}
      </div>
      <div className="tv-tabs-end ml-1 flex flex-none items-center gap-1 border-l border-line pl-2.5 whitespace-nowrap" role="tablist">
        {/* LT / RT go straight between the library tab, Discover and Downloads. */}
        <button
          type="button"
          className={glyphBtn}
          aria-label={t({ message: "Library, Discover, Downloads: back", comment: "TV mode's button that steps back between the library, Discover and Downloads" })}
          onClick={() => tap("pagePrev")}
        >
          <Glyph action="pagePrev" size={22} />
        </button>
        {end.map(tabLabel)}
        <button
          type="button"
          className={glyphBtn}
          aria-label={t({ message: "Library, Discover, Downloads: forward", comment: "TV mode's button that steps on between the library, Discover and Downloads" })}
          onClick={() => tap("pageNext")}
        >
          <Glyph action="pageNext" size={22} />
        </button>
      </div>
      <button
        type="button"
        className={glyphBtn}
        aria-label={t({ message: "Next tab", comment: "Controller action: the tab after the open one, as on an app's page" })}
        onClick={() => tap("tabNext")}
      >
        <Glyph action="tabNext" />
      </button>
      {bar && (
        <span
          className="tv-tab-bar pointer-events-none absolute bottom-3 h-[calc(var(--u)*3)] rounded-[calc(var(--u)*2)] bg-white shadow-[0_0_calc(var(--u)*10)_var(--tv-glow)] transition-[left,width] duration-240 ease-[var(--tv-ease)]"
          style={{ left: bar.left, width: bar.width }}
        />
      )}
      <div className="tv-status ml-auto flex items-center gap-4 pl-4 text-text-2">
        <DownloadStatus />
        <span
          className={`tv-status-pads inline-flex items-center gap-1 text-xs font-bold [&>svg]:size-5${pads.length ? " on text-[#e2e8f0]" : " text-[#5c6879]"}`}
          title={pads.join(", ") || t`No controller connected`}
        >
          <Gamepad2 aria-hidden="true" />
          {pads.length > 1 ? pads.length : null}
        </span>
        <span className="tv-clock whitespace-nowrap text-[calc(var(--u)*15)] font-semibold tabular-nums">{clock}</span>
      </div>
    </nav>
  );
}
