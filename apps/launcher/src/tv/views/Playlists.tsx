/**
 * Playlists tab in TV mode: a horizontal chip row of the player's playlists
 * (manual, smart filter, and followed shared lists) over the game grid.
 * Up from the grid's top row enters the playlist chips (Left/Right switches
 * playlists immediately); Down, A, or B returns to the games.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Globe, ListMusic } from "lucide-react";
import type { SharedList } from "@quiverlauncher/api";
import { plural, t } from "@lingui/core/macro";
import { useLauncher } from "../../store";
import { isLocal, isOwn } from "../../custom";
import { inCollection, type AppFacts, type Collection } from "../../sync";
import { useTv, useInputHandler } from "../context";
import { isInstalled, type TvApp } from "../bridge";
import type { InputAction } from "../input/actions";
import { GameHeader } from "./GameHeader";
import { revealInRow } from "./glide";
import { GridTab, type Back } from "./GridTab";
import { matchesSearch, sortApps } from "./lists";
import { sortHint } from "./SortList";
import { usesX } from "./tileActions";

const sharedCache = new Map<string, SharedList | null>();

type Props = {
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  memory: Map<string, string>;
  focused: TvApp | null;
  onFocus: (app: TvApp | null) => void;
  onGlobal: (action: InputAction) => boolean;
  back?: Back;
  onDetails: (app: TvApp) => void;
  onDownloads: () => void;
  consoleName: (app: TvApp) => string;
  search: string;
  years: Record<string, number | null>;
};

const gamesHint = () => t({ message: "Games", comment: "Controller hint on Discover's filters: back down to the games" });

export function Playlists({
  selectedKey,
  onSelectKey,
  memory,
  focused,
  onFocus,
  onGlobal,
  back,
  onDetails,
  onDownloads,
  consoleName,
  search,
  years,
}: Props) {
  const { bridge, settings, consoles } = useTv();
  const { client, collections, installs, settings: launcherSettings } = useLauncher();

  const ordered = useMemo(() => [...collections].sort((a, b) => a.order - b.order), [collections]);
  const selected: Collection | undefined = ordered.find((c) => c.key === selectedKey) ?? ordered[0];
  const at = selected ? Math.max(0, ordered.findIndex((c) => c.key === selected.key)) : 0;

  const [zone, setZone] = useState<"playlists" | "grid">("grid");
  const rowRef = useRef<HTMLDivElement>(null);

  // Followed shared list state (undefined while loading, null if unshared, "failed" offline).
  const [shared, setShared] = useState<SharedList | null | undefined | "failed">(() =>
    selected?.follows && sharedCache.has(selected.follows) ? sharedCache.get(selected.follows) : undefined,
  );
  useEffect(() => {
    const slug = selected?.follows;
    if (!slug) {
      setShared(undefined);
      return;
    }
    if (sharedCache.has(slug)) {
      setShared(sharedCache.get(slug));
      return;
    }
    setShared(undefined);
    let live = true;
    client.sharedList(slug).then(
      (list) => {
        sharedCache.set(slug, list);
        if (live) setShared(list);
      },
      () => live && setShared("failed"),
    );
    return () => void (live = false);
  }, [client, selected?.follows]);

  const hidden = useMemo(() => new Set(launcherSettings.hidden ?? []), [launcherSettings.hidden]);
  const makers = useMemo(
    () => Object.fromEntries([...consoles.ids()].map((id) => [id, consoles.get(id).brand])),
    [consoles],
  );

  const visibleLibrary = useMemo(
    () => bridge.apps.filter((a) => a.inLibrary && !hidden.has(a.id)),
    [bridge.apps, hidden],
  );

  const factsById = useMemo(() => {
    const map = new Map<string, AppFacts>();
    for (const app of visibleLibrary) {
      map.set(app.id, {
        id: app.id,
        tags: app.tags,
        consoles: app.ownConsoles ?? app.consoles,
        installed: isInstalled(app),
        manual: isLocal(app.id) || Boolean(installs[app.id]?.local),
        projectType: isOwn(app.id) ? undefined : app.projectType,
        aiLevel: app.entry.aiLevel,
        platforms: app.entry.supportedOS,
        names: [app.title, ...app.entry.games.map((g) => g.title)],
      });
    }
    return map;
  }, [visibleLibrary, installs]);

  const countsByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of ordered) {
      if (c.follows) {
        const cached = sharedCache.get(c.follows);
        if (cached) map.set(c.key, cached.items.filter((i) => i.kind === "entry").length);
      } else {
        let n = 0;
        for (const app of visibleLibrary) {
          const f = factsById.get(app.id);
          if (f && inCollection(c, f, makers)) n++;
        }
        map.set(c.key, n);
      }
    }
    return map;
  }, [ordered, visibleLibrary, factsById, makers, shared]); // eslint-disable-line react-hooks/exhaustive-deps

  const apps = useMemo(() => {
    if (!selected) return [];
    let list: TvApp[];
    if (selected.follows) {
      const loaded = shared && shared !== "failed" ? shared : undefined;
      const byId = new Map(bridge.apps.map((a) => [a.id, a]));
      list = (loaded?.items ?? []).flatMap((item) =>
        item.kind === "entry" ? [byId.get(item.entry.id) ?? bridge.view(item.entry)] : [],
      );
    } else {
      list = visibleLibrary.filter((app) => {
        const f = factsById.get(app.id);
        return Boolean(f && inCollection(selected, f, makers));
      });
    }
    return sortApps(list.filter((a) => matchesSearch(a, search)), settings.sort, years);
  }, [selected, shared, bridge, visibleLibrary, factsById, makers, search, settings.sort, years]);

  const selectAt = (index: number) => {
    const next = ordered[index];
    if (next) onSelectKey(next.key);
  };

  useInputHandler(
    {
      onAction(action) {
        if (onGlobal(action)) return;
        if (action === "left") selectAt(Math.max(0, at - 1));
        else if (action === "right") selectAt(Math.min(ordered.length - 1, at + 1));
        else if (action === "accept" || action === "down") {
          if (apps.length > 0) setZone("grid");
        } else if (action === "back") {
          if (apps.length > 0) setZone("grid");
          else back?.go();
        }
      },
      hints: () => [
        ...(apps.length > 0 ? [{ action: "accept" as const, label: gamesHint() }] : []),
        { action: "secondary", label: sortHint() },
        ...(apps.length === 0 && back ? [{ action: "back" as const, label: back.label }] : []),
      ],
    },
    undefined,
    zone === "playlists",
  );

  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.querySelector(".tv-playlist-chip.focused") ?? row?.querySelector(".tv-playlist-chip.chosen");
    if (row && chip && chip === row.querySelector(".tv-playlist-chip")) row.scrollLeft = 0;
    else revealInRow(row, chip);
  }, [zone, selected?.key, at]);

  const owner = selected?.follows && shared && shared !== "failed" ? shared.owner.name : undefined;
  const empty = search
    ? { title: t`Nothing matches “${search}”`, text: t`Search again, or B to clear the search.` }
    : selected?.follows && shared === undefined
      ? { title: t`Loading playlist…`, text: "" }
      : selected?.follows && shared === "failed"
        ? { title: t`Couldn't load this playlist`, text: t`Check your connection and try again.` }
        : selected?.follows && shared === null
          ? { title: t`This shared playlist is no longer available`, text: "" }
          : { title: t`This playlist is empty`, text: t`Add games from a game's Details → Options → Playlists.` };

  const chipBase =
    "tv-playlist-chip inline-flex flex-none items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-[inherit] text-[calc(var(--u)*13)] font-semibold transition-[background-color,box-shadow] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer";

  const ownerBadge = owner ? (
    <span className="ml-auto inline-flex max-w-[40%] flex-none items-center gap-1.5 truncate rounded-full border border-white/12 bg-white/6 px-3 py-1 text-[calc(var(--u)*12.5)] font-semibold text-text-2">
      <Globe className="size-3.5 flex-none text-accent" aria-hidden="true" />
      <span className="truncate">{t`By ${owner}`}</span>
    </span>
  ) : undefined;

  return (
    <div className="tv-playlists relative grid h-full grid-rows-[calc(var(--u)*48)_calc(var(--u)*48)_minmax(0,1fr)]">
      <div
        ref={rowRef}
        className={`tv-chip-row playlists flex items-center gap-2 overflow-hidden px-12 whitespace-nowrap transition-opacity duration-160 ease-in-out${zone === "playlists" ? " active opacity-100" : " opacity-80"}`}
        role="toolbar"
        aria-label={t`Playlists`}
      >
        {ordered.map((c, i) => {
          const isChosen = c.key === selected?.key;
          const isFocused = zone === "playlists" && i === at;
          const count = countsByKey.get(c.key);
          return (
            <button
              key={c.key}
              type="button"
              data-playlist={c.key}
              className={`${chipBase}${isChosen ? " chosen" : ""}${
                isFocused
                  ? " focused border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*16)_var(--tv-glow)]"
                  : isChosen
                    ? " border-transparent bg-accent text-[#06121f] shadow-[0_0_calc(var(--u)*14)_var(--tv-glow)]"
                    : " border-white/11 bg-white/5 text-text-2"
              }`}
              onClick={() => onSelectKey(c.key)}
            >
              {c.follows ? <Globe className="size-3.5 opacity-80" aria-hidden="true" /> : <ListMusic className="size-3.5 opacity-80" aria-hidden="true" />}
              <span>{c.name}</span>
              {count !== undefined && (
                <span className={`text-[calc(var(--u)*11.5)] font-bold ${isFocused || isChosen ? "opacity-75" : "text-muted"}`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {zone === "grid" && focused ? (
        <GameHeader app={focused} consoleName={consoleName(focused)} aside={ownerBadge} />
      ) : (
        <header className="tv-header flex min-w-0 flex-col justify-end px-12 pb-2">
          {selected && (
            <div className="tv-header-row flex min-w-0 items-center gap-3.5">
              <h1 className="tv-header-title m-0 min-w-0 flex-[0_1_auto] truncate text-xl leading-[1.2] font-extrabold tracking-[-0.01em] [text-shadow:0_calc(var(--u)*2)_calc(var(--u)*12)_#000a]">
                {selected.name}
              </h1>
              <span className="tv-chip inline-flex flex-none items-center gap-1.5 rounded-full border border-white/15 bg-[#0b1018a6] px-[calc(var(--u)*11)] py-1 text-[calc(var(--u)*12.5)] font-semibold text-[#e2e8f0]">
                {plural(apps.length, { one: "# game", other: "# games" })}
              </span>
              {ownerBadge}
            </div>
          )}
        </header>
      )}
      <GridTab
        key={selected?.key ?? "none"}
        tabId={`playlist:${selected?.key ?? "none"}`}
        apps={apps}
        memory={memory}
        onFocus={onFocus}
        onGlobal={onGlobal}
        back={back}
        onDetails={onDetails}
        onDownloads={onDownloads}
        active={zone === "grid"}
        onEdge={(a) => {
          if (a === "up") setZone("playlists");
          else if (apps.length === 0 && (a === "left" || a === "right")) {
            setZone("playlists");
            selectAt(a === "left" ? Math.max(0, at - 1) : Math.min(ordered.length - 1, at + 1));
          }
        }}
        onPointerFocus={() => setZone("grid")}
        empty={empty}
        moreHints={usesX(focused) ? [] : [{ action: "secondary", label: sortHint() }]}
      />
    </div>
  );
}
