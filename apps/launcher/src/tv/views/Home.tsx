/**
 * Home: the focused game large across the top, and shelves below:
 * recently played, updates (with Update all), recently installed. Each shelf
 * remembers its column; the whole thing remembers its place across tabs.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useTv, useInputHandler } from "../context";
import { SourcedImage, heroSources } from "@quiverlauncher/ui";
import type { TvApp } from "../bridge";
import type { InputAction } from "../input/actions";
import { ShelfNavigator } from "../nav/shelf";
import { glideIntoView } from "./glide";
import { GameTile } from "./GameTile";
import { GameChips, GameLogo } from "./GameHeader";
import { Glyph } from "./Glyph";
import { appAt, homeShelves, rowLength } from "./homeShelves";
import { tileHints, useTileActions } from "./tileActions";
import { TV_EMPTY, tvDetailsButtonClass } from "./TvPrimitives";

type Props = {
  nav: ShelfNavigator;
  onFocus: (app: TvApp | null) => void;
  onGlobal: (action: InputAction) => boolean;
  onDetails: (app: TvApp) => void;
  onDownloads: () => void;
  consoleName: (app: TvApp) => string;
};

/** Sizes at 720p, times the scale. */
const TILE_W = 124;
const TILE_H = 186;
const GAP = 18;

function UpdateAllCard({ count, focused }: { count: number; focused: boolean }) {
  return (
    <div
      className={`tv-tile tv-update-all absolute inset-0 transition-transform duration-160 ease-[var(--tv-ease)] [.tv-root.tv-pointer_&]:cursor-pointer${focused ? " focused z-2 scale-108" : " scale-100"}`}
      aria-label={t`Update all`}
    >
      <div
        className={`tv-tile-inner relative flex size-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-[linear-gradient(160deg,#1f3b5c_0%,#101a2b_100%)] text-center transition-[box-shadow,filter] duration-160 ease-in-out ${
          focused
            ? "filter-none shadow-[0_0_0_calc(var(--u)*2.5)_#fff,0_0_0_calc(var(--u)*6)_#38bdf84d,0_0_calc(var(--u)*30)_var(--tv-glow),0_calc(var(--u)*16)_calc(var(--u)*34)_#000c]"
            : "[filter:brightness(0.82)_saturate(0.95)] shadow-[inset_0_0_0_1px_#ffffff12,0_calc(var(--u)*8)_calc(var(--u)*18)_#0008]"
        }`}
      >
        <RefreshCw className="mb-1.5 size-[calc(var(--u)*34)] text-accent [filter:drop-shadow(0_0_calc(var(--u)*10)_var(--tv-glow))]" aria-hidden="true" />
        <strong className="text-[calc(var(--u)*15)]">
          <Trans>Update all</Trans>
        </strong>
        <span className="text-xs text-muted">{plural(count, { one: "# game", other: "# games" })}</span>
        <span className="tv-update-all-glyph mt-2.5">
          <Glyph action="secondary" />
        </span>
      </div>
    </div>
  );
}

/**
 * Nothing installed yet. With a Quiver Launcher 3 library on this computer, Home
 * offers to bring it over (A), as desktop mode does: a first start straight into
 * TV mode shouldn't need desktop mode for that.
 */
function EmptyHome({ onGlobal }: { onGlobal: (action: InputAction) => boolean }) {
  const { bridge } = useTv();
  const [state, setState] = useState<"idle" | "busy" | string[]>("idle");
  const old = bridge.oldApps;
  const bring = () => {
    if (state === "busy" || !old.length) return;
    setState("busy");
    void bridge.importOld().then(setState, () => setState("idle"));
  };
  useInputHandler({
    onAction(action) {
      if (!onGlobal(action) && action === "accept") bring();
    },
    hints: () => (old.length && state === "idle" ? [{ action: "accept", label: t`Bring them over` }] : []),
  });
  const count = old.length;
  if (count && state !== "busy" && !Array.isArray(state))
    return (
      <div className={`${TV_EMPTY} tv-import justify-items-center gap-1.5 [&_p]:mb-3.5 [&_p]:max-w-[calc(var(--u)*520)]`}>
        <h2>
          <Trans>Bring over your Quiver Launcher 3 library?</Trans>
        </h2>
        <p>
          {plural(count, {
            one: "It's on this computer with # game. Installed games stay where they are, so nothing downloads again.",
            other: "It's on this computer with # games. Installed games stay where they are, so nothing downloads again.",
          })}
        </p>
        <button type="button" className={tvDetailsButtonClass(true, false, false)} onClick={bring}>
          <Glyph action="accept" size={22} />
          <Trans>Bring them over</Trans>
        </button>
      </div>
    );
  const names = Array.isArray(state) ? state.join(", ") : "";
  return (
    <div className={TV_EMPTY}>
      <h2>{state === "busy" ? t`Bringing your games over…` : t`Your library is empty`}</h2>
      <p>
        {state === "busy"
          ? t`Matching them with the catalog.`
          : names
            ? t`Couldn't bring over: ${names}. Find them in Discover.`
            : t`Find something to play in Discover.`}
      </p>
    </div>
  );
}

/** The shelf row and column of the tile under the mouse, if any. */
function cellAt(target: EventTarget) {
  const cell = (target as Element).closest?.("[data-row][data-col]");
  return cell ? { row: Number(cell.getAttribute("data-row")), col: Number(cell.getAttribute("data-col")) } : null;
}

export function Home({ nav, onFocus, onGlobal, onDetails, onDownloads, consoleName }: Props) {
  const { bridge, settings, scale, pointer } = useTv();
  const actions = useTileActions(onDownloads);
  const shelves = useMemo(() => homeShelves(bridge.apps, settings.pinned), [bridge.apps, settings.pinned]);
  const lengths = shelves.map(rowLength);
  nav.reset(lengths);
  const [, setVersion] = useState(0);
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const shelf = shelves[nav.row];
  const app = shelf ? appAt(shelf, nav.col) : null;

  useEffect(() => onFocus(app), [app, onFocus]);
  const focusCell = (at: { row: number; col: number }) => {
    nav.reset(lengths, at);
    setVersion((v) => v + 1);
  };

  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (list.current) glideIntoView(list.current, list.current.querySelector(`[data-row="${nav.row}"]`), settings.reduceMotion);
  }, [nav.row, settings.reduceMotion]);

  useInputHandler({
    onAction(action) {
      if (onGlobal(action)) return;
      if (action === "up" || action === "down" || action === "left" || action === "right") {
        if (nav.move(action).moved) setVersion((v) => v + 1);
      } else if (action === "accept") {
        if (shelf?.updateAll && !app) actions.updateAll(shelf.apps);
        else actions.primary(app);
      } else if (action === "secondary") {
        if (shelf?.updateAll && !app) actions.updateAll(shelf.apps);
        else actions.update(app);
      } else if (action === "details" && app) onDetails(app);
    },
    holdFor: (action) => (action === "secondary" ? actions.holdFor(app) : undefined),
    holdTarget: () => app?.id,
    onHold: (action) => action === "secondary" && actions.cancel(app),
    hints: () => (shelf?.updateAll && !app ? [{ action: "secondary", label: t`Update all` }] : tileHints(app)),
    // With nothing to show, the empty state (below) takes the input: a child's handler is pushed
    // before its parent's, so this one would otherwise sit on top of it.
  }, undefined, shelves.length > 0);

  if (!shelves.length) return <EmptyHome onGlobal={onGlobal} />;

  const hero = app?.art.hero ?? app?.art.capsule;
  const step = (TILE_W + GAP) * scale;
  return (
    <div className="tv-home grid h-full grid-rows-[minmax(calc(var(--u)*200),1fr)_auto]">
      <section className="tv-home-hero relative flex min-h-0 items-end overflow-hidden" aria-live="polite">
        {hero && (
          <SourcedImage
            key={hero}
            className="tv-home-hero-art absolute top-0 right-0 h-full w-[74%] object-cover object-[center_30%] [mask-composite:intersect] [mask-image:linear-gradient(90deg,transparent_0%,#000_38%),linear-gradient(180deg,#000_50%,transparent_100%)] [-webkit-mask-composite:source-in] [-webkit-mask-image:linear-gradient(90deg,transparent_0%,#000_38%),linear-gradient(180deg,#000_50%,transparent_100%)] animate-[tv-fade_350ms_ease]"
            sources={heroSources(hero)}
            alt=""
            priority
            onFail={() => {}}
          />
        )}
        <div className="tv-home-info relative flex max-w-[60%] flex-col gap-3 px-12 pb-[calc(var(--u)*18)] animate-[tv-rise_260ms_var(--tv-ease)]" key={app?.id ?? "all"}>
          {app ? (
            <>
              <GameLogo app={app} className="large" />
              <GameChips app={app} consoleName={consoleName(app)} />
            </>
          ) : (
            <>
              <h1 className="tv-title large m-0 text-[calc(var(--u)*44)] leading-[1.1] font-extrabold tracking-[-0.01em] whitespace-normal [text-shadow:0_calc(var(--u)*2)_calc(var(--u)*12)_#000a]">
                <Trans>Updates waiting</Trans>
              </h1>
              <p className="tv-lead m-0 max-w-[calc(var(--u)*460)] text-[calc(var(--u)*15)] text-text-2">
                <Trans>Update every game with one press, then play the newest versions.</Trans>
              </p>
            </>
          )}
        </div>
      </section>
      <div
        className="tv-shelves h-[calc(var(--u)*262)] overflow-hidden"
        ref={list}
        // The mouse: pointing at a tile focuses it, a click does what A does (X on Update all), a right click opens details.
        onMouseMove={(e) => {
          const at = cellAt(e.target);
          if (pointer && at && (at.row !== nav.row || at.col !== nav.col)) focusCell(at);
        }}
        onClick={(e) => {
          const at = cellAt(e.target);
          if (!at) return;
          focusCell(at);
          const s = shelves[at.row];
          const a = appAt(s, at.col);
          if (s.updateAll && !a) actions.updateAll(s.apps);
          else actions.primary(a);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const at = cellAt(e.target);
          const a = at && appAt(shelves[at.row], at.col);
          if (a) onDetails(a);
        }}
      >
        {shelves.map((s, row) => {
          const length = rowLength(s);
          const col = row === nav.row ? nav.col : (nav.memory[row] ?? 0);
          // Keep the focused tile a tile away from the right edge while there's more to show.
          const visible = Math.max(1, Math.floor((windowWidth - 96 * scale) / step));
          const offset = Math.max(0, Math.min(col - visible + 2, length - visible)) * step;
          return (
            <section
              key={s.id}
              className={`tv-shelf pt-2.5 pb-[calc(var(--u)*26)] transition-opacity duration-200 ease-in-out${row === nav.row ? " active opacity-100" : " opacity-50"}`}
              data-row={row}
            >
              <h3 className="m-0 mb-3 flex items-center gap-2 pl-12 text-base font-bold text-[#e2e8f0]">
                {s.title}
                <span className="tv-shelf-count text-[calc(var(--u)*13)] font-semibold text-[#5c6879]">{s.apps.length}</span>
              </h3>
              <div className="tv-shelf-row relative overflow-x-clip overflow-y-visible" style={{ height: TILE_H * scale }}>
                <div className="tv-shelf-track absolute inset-y-0 right-0 left-12 transition-transform duration-280 ease-[var(--tv-ease)]" style={{ transform: `translateX(${-offset}px)` }}>
                  {Array.from({ length }, (_, c) => {
                    const a = appAt(s, c);
                    const focused = row === nav.row && c === nav.col;
                    const x = c * step;
                    return a ? (
                      <div key={a.id} data-row={row} data-col={c} className="tv-tile-slot absolute top-0 [&>.tv-tile]:inset-0" style={{ left: x, width: TILE_W * scale, height: TILE_H * scale }}>
                        <GameTile app={a} focused={focused} x={0} y={0} w={TILE_W * scale} h={TILE_H * scale} />
                      </div>
                    ) : (
                      <div key="all" data-row={row} data-col={c} className="tv-tile-slot absolute top-0 [&>.tv-tile]:inset-0" style={{ left: x, width: TILE_W * scale, height: TILE_H * scale }}>
                        <UpdateAllCard count={s.apps.length} focused={focused} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
