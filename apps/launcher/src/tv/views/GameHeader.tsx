/** The focused game: its name and chips for its console, version and state on one line; and its art behind everything. */
import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowUpCircle, Clock, Download, Gamepad2 } from "lucide-react";
import { t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";
import { SourcedImage, blurSource, cardSources } from "@quiverlauncher/ui";
import type { TvApp } from "../bridge";
import { isBusy } from "./tileActions";
import { versionLabel } from "../../versions";

const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();
const relativeFor = (locale: string) => {
  let fmt = relativeFormatters.get(locale);
  if (!fmt) relativeFormatters.set(locale, (fmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })));
  return fmt;
};

/** When a game was played last, in the language shown: "today", "3 days ago", "last month". */
export function playedWhen(at: number, now = Date.now()) {
  const relative = relativeFor(i18n.locale);
  const days = Math.round((at - now) / 86_400_000);
  if (days > -1) return relative.format(0, "day");
  if (days > -30) return relative.format(days, "day");
  const months = Math.round(days / 30);
  if (months > -12) return relative.format(months, "month");
  return relative.format(Math.round(days / 365), "year");
}

/** "Played today", "Played 3 days ago", "Played last month". */
export function playedLabel(at: number, now = Date.now()) {
  const when = playedWhen(at, now);
  return t({ message: `Played ${when}`, comment: "When a game was played last; {when} is such as today, 3 days ago or last month" });
}

export function GameLogo({ app, className = "", onFallback }: { app: TvApp; className?: string; onFallback?: (fallback: boolean) => void }) {
  const [failed, setFailed] = useState<string | null>(null);
  const logo = app.art.logo && failed !== app.art.logo ? app.art.logo : null;
  const large = className.split(/\s+/).includes("large");
  useEffect(() => {
    onFallback?.(!logo);
  }, [logo, onFallback]);
  // A copy no wider than it shows (the site's resizer): a logo can be 18106 × 4509, which lagged drawn from full size.
  return logo ? (
    <SourcedImage
      key={logo}
      className={`tv-logo block shrink-0 object-contain object-left-bottom [filter:drop-shadow(0_calc(var(--u)*3)_calc(var(--u)*10)_#000d)] ${large ? "max-h-[calc(var(--u)*120)] max-w-[calc(var(--u)*460)]" : "max-h-[calc(var(--u)*60)] max-w-[calc(var(--u)*380)]"} ${className}`}
      sources={cardSources(logo, "40vw")}
      alt={app.title}
      priority
      onFail={() => setFailed(logo)}
    />
  ) : (
    <h1
      className={`tv-title m-0 shrink-0 overflow-hidden leading-[1.1] font-extrabold tracking-[-0.01em] text-ellipsis [text-shadow:0_calc(var(--u)*2)_calc(var(--u)*12)_#000a] ${large ? "text-[calc(var(--u)*44)] whitespace-normal" : "text-[calc(var(--u)*30)] whitespace-nowrap"} ${className}`}
    >
      {app.title}
    </h1>
  );
}

export function GameChips({
  app,
  consoleName,
  inHeader = false,
  hideGameTitle = false,
}: {
  app: TvApp;
  consoleName: string;
  inHeader?: boolean;
  hideGameTitle?: boolean;
}) {
  const base = `tv-chip inline-flex items-center gap-1.5 rounded-full border px-[calc(var(--u)*11)] py-1 text-[calc(var(--u)*12.5)] font-semibold [&>svg]:size-3.5${inHeader ? " flex-none" : ""}`;
  const normal = `${base} border-white/15 bg-[#0b1018a6] text-[#e2e8f0] backdrop-blur-[min(calc(var(--u)*8),16px)]`;
  const accent = `${base} accent border-[#38bdf866] bg-[#0b2738cc] text-[#e0f2fe]`;
  const danger = `${base} danger border-[#e38c8766] bg-[#2a1214cc] text-[#fde2df]`;
  const quiet = `${base} quiet border-transparent bg-transparent text-text-2 [text-shadow:0_1px_4px_#000d]`;
  return (
    <div
      className={`tv-chips flex gap-2 ${inHeader ? "min-w-0 flex-[0_1_auto] flex-nowrap [&>.tv-chip.quiet:last-child]:block [&>.tv-chip.quiet:last-child]:min-w-0 [&>.tv-chip.quiet:last-child]:flex-[0_1_auto] [&>.tv-chip.quiet:last-child]:truncate" : "flex-wrap"}`}
    >
      {consoleName && (
        <span className={normal}>
          <Gamepad2 aria-hidden="true" />
          {consoleName}
        </span>
      )}
      {app.state === "updateAvailable" && app.installedVersion && app.latestVersion ? (
        <span className={accent}>
          <ArrowUpCircle aria-hidden="true" />
          {versionLabel(app.installedVersion)} → {versionLabel(app.latestVersion)}
        </span>
      ) : app.installedVersion ? (
        <span className={normal}>{versionLabel(app.installedVersion)}</span>
      ) : app.latestVersion ? (
        <span className={normal}>{versionLabel(app.latestVersion)}</span>
      ) : null}
      {app.state === "notInstalled" && (
        <span className={accent}>
          <Download aria-hidden="true" />
          {app.inLibrary ? t`In your library · not installed` : t`Not in your library`}
        </span>
      )}
      {app.error && (app.state === "error" || !isBusy(app)) && (
        <span className={danger}>
          <AlertTriangle aria-hidden="true" />
          {!app.installedVersion ? t`Download failed` : app.downloadFailed ? t({ message: "Update failed", comment: "A game's update didn't install; the version it had is still there" }) : t({ message: "Didn't start", comment: "A game's launch failed" })}
        </span>
      )}
      {app.lastPlayed ? (
        <span className={quiet}>
          <Clock aria-hidden="true" />
          {playedLabel(app.lastPlayed)}
        </span>
      ) : null}
      {!hideGameTitle && app.title !== app.gameTitle && <span className={quiet}>{app.gameTitle}</span>}
    </div>
  );
}

/**
 * The focused game's name and chips on one line, and at its end `aside` (Discover's Filter/Sort picks), which keeps its
 * room: the game's line gives way, its name and last chip shortened, rather than running under it.
 */
export function GameHeader({ app, consoleName, aside }: { app: TvApp | null; consoleName: string; aside?: ReactNode }) {
  return (
    <header className="tv-header flex min-w-0 flex-col justify-end px-12 pb-2">
      <div className="tv-header-row flex min-w-0 items-center gap-6">
        {app && (
          <div className="tv-header-inner flex min-w-0 flex-[1_1_auto] items-center gap-3.5 overflow-hidden">
            <h1 className="tv-header-title m-0 min-w-[min(calc(var(--u)*120),40%)] flex-[0_4_auto] truncate text-xl leading-[1.2] font-extrabold tracking-[-0.01em] [text-shadow:0_calc(var(--u)*2)_calc(var(--u)*12)_#000a]">
              {app.title}
            </h1>
            <GameChips app={app} consoleName={consoleName} inHeader />
          </div>
        )}
        {aside}
      </div>
    </header>
  );
}

/** How long the focus rests on a game before the backdrop takes its colours: moving across a row changes nothing until it stops. */
const SETTLE_MS = 350;

/** The focused game's hero, blurred and dim, crossfading slowly from the last one once the focus has settled. */
export function Backdrop({ app }: { app: TvApp | null }) {
  const url = app ? (app.art.hero ?? app.art.capsule ?? null) : null;
  const [layers, setLayers] = useState<string[]>([]);
  const [shown, setShown] = useState<string | null>(null);
  const first = shown === null;
  useEffect(() => {
    if (!url) return;
    const show = () => {
      setLayers((l) => (l.at(-1) === url ? l : [...l.slice(-1), url]));
      setShown(url);
    };
    // The first one has nothing to switch from.
    if (first) return show();
    const timer = setTimeout(show, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [url, first]);
  // A small copy: no more detail than the blur leaves. Cap blur at 64px so 4K screens avoid a GPU compositor cliff.
  return (
    <div
      className="tv-backdrop pointer-events-none absolute inset-0 z-0 overflow-hidden after:absolute after:inset-0 after:bg-[image:linear-gradient(180deg,#090c12aa_0%,transparent_35%,#090c12ee_100%),radial-gradient(ellipse_at_50%_40%,transparent_30%,#090c12bb_100%)] after:content-['']"
      aria-hidden="true"
    >
      {layers.map((src) => (
        <img
          key={src}
          src={blurSource(src)}
          alt=""
          className={`absolute inset-[calc(var(--u)*-60)] h-[calc(100%+var(--u)*120)] w-[calc(100%+var(--u)*120)] object-cover [filter:blur(min(calc(var(--u)*40),64px))_saturate(1.3)_brightness(0.55)] transition-opacity duration-900 ease-in-out ${src === shown ? "shown opacity-36" : "opacity-0"}`}
          decoding="async"
        />
      ))}
    </div>
  );
}
