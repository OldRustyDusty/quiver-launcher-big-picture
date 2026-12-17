/**
 * A 2:3 tile: the art (or a stand-in), the title over a scrim when
 * focused or when there's no art, a state badge, and a progress bar. Focus
 * comes from the view (`focused`), not the browser.
 */
import { memo, useState } from "react";
import { AlertTriangle, ArrowUp, CheckCircle2, Download, Loader2 } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { SourcedImage, cardSources } from "@quiverlauncher/ui";
import type { TvApp } from "../bridge";
import { isBusy } from "./tileActions";
import { useIconColors } from "../art/useIconColors";

/** A steady hue per app, for tiles without art. */
export function hueOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** A tile for an app without a 2:3 picture: its icon on a gradient of the icon's own colours, the title below. */
export function FallbackArt({ app }: { app: TvApp }) {
  const [iconFailed, setIconFailed] = useState(false);
  const icon = app.art.icon && !iconFailed ? app.art.icon : undefined;
  const colors = useIconColors(icon);
  const hue = hueOf(app.id);
  const [top, bottom] = colors ?? [`hsl(${hue} 45% 32%)`, `hsl(${(hue + 40) % 360} 50% 12%)`];
  return (
    <div
      className={`tv-fallback flex size-full items-center justify-center pb-[30%]${app.fresh ? " [filter:grayscale(0.85)_brightness(0.55)]" : ""}`}
      style={{ background: `radial-gradient(circle at 50% 35%, ${top} 0%, transparent 70%), linear-gradient(180deg, ${top}, ${bottom})` }}
    >
      {icon ? (
        <img
          className="aspect-square w-[46%] object-contain [filter:drop-shadow(0_calc(var(--u)*6)_calc(var(--u)*14)_#0009)]"
          src={icon}
          alt=""
          onError={() => setIconFailed(true)}
        />
      ) : (
        <span className="tv-fallback-letter text-[calc(var(--u)*56)] font-extrabold text-white/80 [text-shadow:0_calc(var(--u)*4)_calc(var(--u)*16)_#0008]">
          {app.title.charAt(0)}
        </span>
      )}
    </div>
  );
}

function Badge({ app }: { app: TvApp }) {
  const base = "tv-badge absolute top-[calc(var(--u)*7)] right-[calc(var(--u)*7)] grid size-6 place-items-center rounded-full [&>svg]:size-3.5";
  const dark = "bg-[#0b1018e6] text-white shadow-[0_0_0_1px_#ffffff26]";
  // What went wrong first, over its update: an installed game's error rides along in `error` (bridge.ts).
  if (app.error && !isBusy(app)) return <span className={`${base} error bg-danger text-[#2a0c0a]`} title={app.error}><AlertTriangle /></span>;
  switch (app.state) {
    case "notInstalled":
      return <span className={`${base} ${dark}`} title={app.inLibrary ? t`In your library, not installed` : t`Not in your library`}><Download /></span>;
    case "updateAvailable":
      return <span className={`${base} update bg-accent text-on-accent shadow-[0_0_calc(var(--u)*10)_var(--tv-glow)]`} title={t`Update available`}><ArrowUp /></span>;
    case "error":
      return <span className={`${base} error bg-danger text-[#2a0c0a]`} title={app.error}><AlertTriangle /></span>;
    case "queued":
    case "downloading":
    case "updating":
      return <span className={`${base} busy ${dark} [&>svg]:animate-spin`} title={app.state === "queued" ? t`Waiting to download` : t`Downloading`}><Loader2 /></span>;
    default:
      return null;
  }
}

/** Placed by the grid: numbers, not a style object, so unchanged tiles skip rendering. */
export const GameTile = memo(function GameTile({ app, focused, x, y, w, h, index }: { app: TvApp; focused: boolean; x: number; y: number; w: number; h: number; index?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const art = app.art.capsule && failed !== app.art.capsule ? app.art.capsule : null;
  const busy = app.state === "downloading" || app.state === "updating";
  return (
    <div
      className={`tv-tile absolute transition-transform duration-160 ease-[var(--tv-ease)] [.tv-root.tv-pointer_&]:cursor-pointer${focused ? " focused z-2 scale-108" : " scale-100"}${art ? "" : " no-art"}${app.fresh ? " fresh" : ""}`}
      aria-label={app.title}
      aria-current={focused || undefined}
      data-index={index}
      style={{ left: x, top: y, width: w, height: h }}
    >
      <div
        className={`tv-tile-inner relative size-full overflow-hidden rounded-lg bg-[#1a2130] transition-[box-shadow,filter] duration-160 ease-in-out ${
          focused
            ? "filter-none shadow-[0_0_0_calc(var(--u)*2.5)_#fff,0_0_0_calc(var(--u)*6)_#38bdf84d,0_0_calc(var(--u)*30)_var(--tv-glow),0_calc(var(--u)*16)_calc(var(--u)*34)_#000c]"
            : "[filter:brightness(0.82)_saturate(0.95)] shadow-[inset_0_0_0_1px_#ffffff12,0_calc(var(--u)*8)_calc(var(--u)*18)_#0008]"
        }`}
      >
        {/* A copy about the tile's size (the site's resizer, as the desktop's cards ask for it), not the 600×900 original. */}
        {art ? (
          <SourcedImage
            key={art}
            className={`tv-tile-art block size-full object-cover${app.fresh ? " [filter:grayscale(0.85)_brightness(0.55)]" : ""}`}
            sources={cardSources(art, `${Math.round(w)}px`)}
            alt=""
            onFail={() => setFailed(art)}
          />
        ) : (
          <FallbackArt app={app} />
        )}
        {(focused || !art) && (
          <div
            className={`tv-tile-scrim absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent,#000000e0)] px-2.5 pt-[calc(var(--u)*30)] pb-[calc(var(--u)*11)] leading-[1.25] font-bold [text-shadow:0_1px_3px_#000] animate-[tv-fade_160ms_ease] ${
              art ? "text-[calc(var(--u)*13)]" : "flex min-h-[34%] items-end text-sm"
            }`}
          >
            <span>{app.title}</span>
          </div>
        )}
        {app.fresh ? (
          <div className="tv-fresh absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-sm font-extrabold tracking-[0.02em] text-white [text-shadow:0_1px_4px_#000] animate-[tv-pop_260ms_var(--tv-ease)] [&>svg]:size-10 [&>svg]:text-green [&>svg]:[filter:drop-shadow(0_0_calc(var(--u)*10)_#8ac3a288)]">
            <CheckCircle2 aria-hidden="true" />
            <span>
              <Trans comment="On a game's tile in Discover: the game just got has finished installing">Installed</Trans>
            </span>
          </div>
        ) : (
          <Badge app={app} />
        )}
        {busy && (
          <div
            className={`tv-progress absolute inset-x-2 bottom-2 h-[calc(var(--u)*5)] overflow-hidden rounded-full bg-[#000000a0] shadow-[0_0_0_1px_#ffffff1a]${app.progress === null ? " indeterminate" : ""}`}
          >
            <i
              className={`block h-full rounded-full bg-[linear-gradient(90deg,#0ea5e9,#7dd3fc)] shadow-[0_0_calc(var(--u)*8)_var(--tv-glow)] transition-[width] duration-250 ease-linear${app.progress === null ? " animate-[tv-slide_1.2s_ease-in-out_infinite]" : ""}`}
              style={{ width: `${(app.progress ?? 0.3) * 100}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
});
