/**
 * The library's view options (view.ts): the controls, in the library's View
 * menu and in Settings, and the picture a box art or icon card shows.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { boxZoom } from "./zoom";
import { createPortal } from "react-dom";
import { GameTile, LibraryTile } from "./library-tile";
import { Popover } from "./library";
import { SettingsGroup } from "./settings-heading";
import { BackgroundOptions } from "./library-background-setting";
import { WrapText, Heading, AlignLeft, Tag, ThumbsUp, CalendarClock, RefreshCw, Monitor, Bot, CircleCheck, CircleArrowUp, Globe, SlidersHorizontal, Image as ImageIcon, Blend, AppWindow, Play, CircleOff, Sparkles, Circle, Waves, Palette, MousePointer2, Droplets, SunDim, Hash, Search, Pin, ListChecks, Type, GalleryHorizontal, ListVideo, SquareStack, ArrowDownToLine, PanelBottom, SquareDashed, Folder, CaseSensitive, Check, Group, ChevronDown, EyeOff, Gamepad2, Ghost, Layers, Grid2x2, Grid3x3, LayoutGrid, List, PanelLeft, PanelTop, RectangleHorizontal, RectangleVertical, Square, MousePointerClick, PaintBucket, Layers2, Gauge, Repeat } from "lucide-react";
import { msg, plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import type { Entry } from "@quiverlauncher/api";
import { CARD_DETAILS, EntryCardContent, OS_ICONS, OS_NAMES, blurSource, boxOf, cardSources, coverOf, imageLoading, type CardDetail, type CardLook } from "@quiverlauncher/ui";
import { LauncherOverride, catalogOs, tvModeOn, useLauncher, type CatalogEntry, type Settings, type Install } from "./store";
import { PICTURE_OPACITY, backgroundFollows, backgroundLevel, backgroundMode, backgroundSpeed, backgroundTint, useBackgroundImage } from "./library-background";
import { CARD_LOOKS, DETAIL_NAMES, browseCardsOf, sampleEntry, savedBrowseCards, type BrowseCards } from "./browse-cards";
import { PLATFORMS, platformsOf, savedPlatforms, type Platform } from "./platforms";
import { SIDEBAR_SIZES } from "./sidebar";
import { GRID_GROUP_BYS, GROUP_BYS, GROUP_COLORS, gridGroupBy, isGroupBy, type GroupBy } from "./group";
import { libraryGridClass, libraryGridStyle, CARD_FONTS, cardFontFamily, CARD_IMAGES, CARD_SCALE, LAYOUTS, LIBRARY_DETAILS, NAME_ORDERS, NAME_LINES, PLAYLISTS_PLACES, BANNER_PLACES, BANNER_SCROLLS, BANNER_SHOWS, BANNER_SLIDES, SEARCH_LOOKS, SIDEBAR_MIN_WIDTH, TV_VIEW, artFor, savedView, viewOf, type CardClick, type CardImage, type CardSize, type LibraryDetail, type LibraryView, type PlaylistsPlace } from "./view";
import { usePads } from "./pad-hints";
import { padUsed, setPadUsed, watchPadUsed } from "./pad-used";
import { enterLibrary } from "./library-entrance";

const VIEW_SWITCH_CLASS =
  "m-0 h-5 w-9 flex-none cursor-pointer appearance-none rounded-full bg-line-strong bg-[image:radial-gradient(circle,#fff_6px,transparent_6.5px)] bg-size-[20px_20px] bg-left bg-no-repeat transition-[background-position,background-color] duration-150 ease-in-out checked:bg-[color-mix(in_srgb,var(--accent)_85%,#000)] checked:bg-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45";

const VIEW_FIELDSET_CLASS =
  "view-fieldset m-0 grid min-w-0 gap-1.5 border-0 bg-transparent p-0 transition-opacity duration-150 disabled:opacity-40 in-[.view-options.sectioned]:py-0.5";

const VIEW_CHOICE_ROW_CLASS =
  'view-choice inline-choice -mx-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 rounded-lg p-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.view-section-body]:mr-0 in-[.view-section-body]:ml-1 in-[.view-section-body]:hover:bg-transparent in-[.view-options.sectioned]:m-0 in-[.view-options.sectioned]:bg-transparent in-[.view-options.sectioned]:px-2.5 in-[.view-options.sectioned]:py-2 in-[.view-options.sectioned]:hover:bg-black/18 in-[.view-options.sectioned]:[[data-theme="light"]_&]:hover:bg-[color-mix(in_srgb,var(--strong)_6%,transparent)] in-[.view-options.sectioned]:in-[fieldset:disabled]:hover:bg-transparent';

const VIEW_SLIDER_ROW_CLASS =
  'view-choice slider-choice -mx-2 flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-lg p-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.view-section-body]:mr-0 in-[.view-section-body]:ml-1 in-[.view-section-body]:hover:bg-transparent in-[.view-options.sectioned]:m-0 in-[.view-options.sectioned]:bg-transparent in-[.view-options.sectioned]:px-2.5 in-[.view-options.sectioned]:py-2 in-[.view-options.sectioned]:hover:bg-black/18 in-[.view-options.sectioned]:[[data-theme="light"]_&]:hover:bg-[color-mix(in_srgb,var(--strong)_6%,transparent)] in-[.view-options.sectioned]:in-[fieldset:disabled]:hover:bg-transparent';

const VIEW_RANGE_CLASS =
  "m-0 h-1 cursor-pointer appearance-none rounded-full border-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

function viewToggleClass(checked: boolean, opts?: { disabled?: boolean; detail?: boolean }) {
  const tone = checked ? "text-strong" : "text-[color-mix(in_srgb,var(--text-2)_55%,transparent)]";
  if (opts?.detail) {
    return `toggle -mx-2 flex cursor-pointer flex-row-reverse items-center justify-between gap-4 rounded-md p-2 text-[13px] font-[550] transition-[background-color,color,opacity] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.view-panel]:[contain:inline-size] in-[.view-options.sectioned]:-mx-2.5 in-[.view-options.sectioned]:px-2.5 in-[.view-options.sectioned]:py-[3px] in-[.view-options.sectioned]:hover:bg-[color-mix(in_srgb,var(--strong)_6%,transparent)] in-[.detail-options:disabled]:opacity-40 ${tone}`;
  }
  const state = opts?.disabled
    ? "cursor-not-allowed opacity-40 grayscale hover:bg-transparent"
    : 'cursor-pointer hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.view-section-body]:hover:bg-transparent in-[.view-options.sectioned]:hover:bg-black/18 in-[.view-options.sectioned]:[[data-theme="light"]_&]:hover:bg-[color-mix(in_srgb,var(--strong)_6%,transparent)] in-[.view-options.sectioned]:in-[fieldset:disabled]:hover:bg-transparent';
  return `toggle -mx-2 flex flex-row-reverse items-center justify-between gap-4 rounded-lg p-2 text-[13px] font-[550] transition-[background-color,color] duration-180 in-[.view-panel]:[contain:inline-size] in-[.view-section-body]:mr-0 in-[.view-section-body]:ml-1 in-[.view-options.sectioned]:m-0 in-[.view-options.sectioned]:bg-transparent in-[.view-options.sectioned]:px-2.5 in-[.view-options.sectioned]:py-2 ${state} ${tone}`;
}

/** The library page's own boxes, not its background (nor what holds it): what fades as its layout changes. */
function libraryBoxes(el: Element): HTMLElement[] {
  return [...el.children].flatMap((c) =>
    c.matches(".library-background, .svg-defs, [hidden]")
      ? []
      : c.querySelector(".library-background") || getComputedStyle(c).display === "contents"
        ? libraryBoxes(c)
        : [c as HTMLElement],
  );
}

let fadedBoxes: HTMLElement[] = [];

/**
 * The library's contents fading out (and [data-library-swap] on the root, which keeps what the new layout brings
 * hidden, app.css), or back in once it's changed: each box's opacity, so the background behind them stays.
 */
function fadeLibrary(way: "out" | "in") {
  const root = document.documentElement;
  const main = document.querySelector(".shell > main");
  const boxes = main ? libraryBoxes(main) : [];
  if (way === "out") {
    fadedBoxes = boxes;
    for (const box of boxes) Object.assign(box.style, { transition: "opacity 0.25s ease", opacity: "0" });
    return void (root.dataset.librarySwap = "");
  }
  const restore = [...new Set([...fadedBoxes, ...boxes])];
  fadedBoxes = [];
  for (const box of restore) Object.assign(box.style, { transition: "opacity 0.25s ease", opacity: "0" });
  delete root.dataset.librarySwap;
  requestAnimationFrame(() => {
    for (const box of restore) box.style.opacity = "";
    setTimeout(() => restore.forEach((box) => box.style.opacity || (box.style.transition = "")), 300);
  });
}

/** Another layout picked while a controller's Simple was showing: that one kept, until a controller connects again. */
let rowLeft = false;
let padsSeen = 0;

/** This computer's library view, and a way to change it. */
export function useLibraryView() {
  const { settings, setSettings, config } = useLauncher();
  const saved = viewOf(settings.library);
  const tv = tvModeOn(settings, config);
  // Single row with a controller: the Single row layout while one's connected. Going into or out of Single row, by that
  // or by Layout, the page's contents fade out, change, and fade back in, its background staying as it is (fadeLibrary);
  // at once with Reduce motion.
  const pads = usePads();
  const pressed = useSyncExternalStore(watchPadUsed, padUsed);
  if (pads.length > padsSeen) rowLeft = false;
  padsSeen = pads.length;
  // No controller left: a press is needed again (Input).
  if (!pads.length && pressed) queueMicrotask(() => setPadUsed(false));
  const byPad = saved.rowOnPad === "connection" || (saved.rowOnPad === "input" && pressed);
  const target: LibraryView["layout"] = byPad && !tv && pads.length > 0 && !rowLeft ? "row" : saved.layout;
  const [layoutNow, setLayoutNow] = useState(target);
  useEffect(() => {
    if (target === layoutNow) return;
    // Into any other layout, the page fading out and in again.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setLayoutNow(target);
    // One fade for the page, however many of this hook change their layout with it.
    const lead = !document.documentElement.hasAttribute("data-library-swap");
    if (lead) fadeLibrary("out");
    let done = false;
    const timer = setTimeout(() => {
      done = true;
      setLayoutNow(target);
      if (lead)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            // Into Single row: its cards come in as the library's do opening (library-entrance.ts).
            const main = document.querySelector<HTMLElement>(".shell > main");
            if (target === "row" && main) enterLibrary(main);
            fadeLibrary("in");
          }),
        );
    }, 250);
    return () => {
      clearTimeout(timer);
      if (lead && !done) fadeLibrary("in");
    };
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = layoutNow === saved.layout ? saved : { ...saved, layout: layoutNow };
  // TV mode keeps the player's None for the playlists: it shows none there either.
  const view = tv ? { ...saved, ...TV_VIEW, ...(saved.playlists === "none" ? { playlists: "none" as const } : {}) } : shown;
  return {
    view,
    /** The layout picked, at once: `view`'s follows it after the page's fade. */
    picked: target,
    // Sections by console were a switch before there were other sections.
    groupBy: isGroupBy(settings.groupBy) ? settings.groupBy : settings.byConsole ? ("console" as const) : undefined,
    /** `groupBy: null` puts the library in one piece again. */
    set: (next: Partial<LibraryView> & { groupBy?: GroupBy | null }) => {
      const { groupBy, ...rest } = next;
      if (rest.layout) rowLeft = rest.layout !== "row";
      const { byConsole: _, groupBy: __, ...others } = settings;
      // The grouping it had, kept for a right-click on Group by's icon to bring back.
      const was = isGroupBy(settings.groupBy) ? settings.groupBy : settings.byConsole ? "console" : undefined;
      const out: Settings = { ...(groupBy === undefined ? settings : { ...others, ...(groupBy ? { groupBy } : {}), ...(was ? { lastGroupBy: was } : {}) }) };
      let view = { ...saved, ...rest };
      // Into another layout, with General or Cards its own (unlinked): the one left keeps its own, the one come to gets its own back.
      // From the layout showing (a controller's Simple, too), not only the one saved.
      if (rest.layout && rest.layout !== target) {
        const by = { ...settings.lookByLayout };
        for (const group of ["general", "cards"] as const) {
          // What shows now goes back where it came from: the layout's own, or the shared ones; the new layout's are put out.
          const from = settings.lookCustom?.[target]?.[group] ? target : "shared";
          const to = settings.lookCustom?.[rest.layout]?.[group] ? rest.layout : "shared";
          if (from === to) continue;
          by[from] = { ...by[from], [group]: lookOf(group, saved, settings) };
          const back = by[to]?.[group];
          if (back) view = lookPut(group, back, view, out);
        }
        out.lookByLayout = by;
      }
      setSettings({ ...out, library: savedView(view) });
    },
  };
}

/**
 * Library look's two groups, for its link buttons: the library view's settings in each, and the settings of their own
 * (the background's) in General.
 */
const LOOK_GROUPS = {
  general: [
    ["padding", "continuePlaying", "tallBanner", "bannerShows", "bannerSlides", "bannerPlace", "bannerScroll", "searchSize", "searchAlign", "searchLook", "searchShadow", "stickySearch", "playlists", "arrowScroll"],
    ["libraryBackground", "libraryBackgroundOpacity", "libraryBackgroundLevel", "libraryBackgroundSpeed", "libraryBackgroundColor", "libraryBackgroundGames", "libraryBackgroundEffect"],
  ],
  cards: [
    ["image", "cardScale", "size", "names", "nameOrder", "bothNames", "marks", "installedMarks", "hoverColour", "fadeUninstalled", "cardButton", "cardClick", "cardFont", "hoverDarken", "hoverBlur", "details", "wrapNames", "nameLines", "namesInside"],
    [],
  ],
} as const satisfies Record<string, readonly [readonly (keyof LibraryView)[], readonly string[]]>;

const lookPick = (from: object, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, (from as Record<string, unknown>)[k]]).filter(([, v]) => v !== undefined));
/** A group's settings as they are now: the library view's and its own (the background's). */
const lookOf = (group: "general" | "cards", view: LibraryView, settings: Settings) => ({ ...lookPick(view, LOOK_GROUPS[group][0]), ...lookPick(settings, LOOK_GROUPS[group][1]) });
/** A group's settings put back: into the view returned, and the settings of their own into `out`. */
function lookPut(group: "general" | "cards", from: Record<string, unknown>, view: LibraryView, out: Settings): LibraryView {
  for (const k of LOOK_GROUPS[group][1]) (out as Record<string, unknown>)[k] = from[k];
  return { ...view, ...lookPick(from, LOOK_GROUPS[group][0]) };
}

/**
 * Library look's chain button on its General or Cards row, for the layout showing: linked, it has the settings List, Grid
 * and Simple share; pressed, its own (custom), starting as they are, kept as the library goes into another and back.
 */
function LookLink({ group }: { group: "general" | "cards" }) {
  const { settings, setSettings } = useLauncher();
  const shown = useLibraryView().picked;
  const view = { ...viewOf(settings.library), layout: shown };
  const custom = Boolean(settings.lookCustom?.[view.layout]?.[group]);
  const label = custom
    ? t({ message: "Custom for this layout: click to use the settings List, Grid and Simple share", comment: "Library look window: the chain button on its General or Cards row, while the layout showing has its own settings" })
    : t({ message: "Shared by List, Grid and Simple: click for custom settings for this layout", comment: "Library look window: the chain button on its General or Cards row, while the layout showing uses the shared settings" });
  const toggle = () => {
    const out: Settings = { ...settings };
    const by = { ...settings.lookByLayout };
    const marks = { ...settings.lookCustom?.[view.layout] };
    let next = view;
    if (custom) {
      // Back to the shared ones: they show again, this layout's own kept for when it's made custom again.
      by[view.layout] = { ...by[view.layout], [group]: lookOf(group, view, settings) };
      const shared = by.shared?.[group];
      if (shared) next = lookPut(group, shared, view, out);
      delete marks[group];
    } else {
      // Its own: the ones it had before, if it had, else starting as they are; the shared ones kept for the other layouts.
      by.shared = { ...by.shared, [group]: lookOf(group, view, settings) };
      const own = by[view.layout]?.[group];
      if (own) next = lookPut(group, own, view, out);
      marks[group] = true;
    }
    const customs = { ...settings.lookCustom, [view.layout]: marks };
    if (!Object.keys(marks).length) delete customs[view.layout];
    setSettings({ ...out, lookByLayout: by, lookCustom: Object.keys(customs).length ? customs : undefined, library: savedView({ ...next, layout: viewOf(settings.library).layout }) });
  };
  return (
    <button
      type="button"
      className={`look-link mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-0 bg-transparent p-0 transition-[background-color,color,opacity] duration-[180ms] hover:bg-field hover:text-strong hover:opacity-100 focus-visible:bg-field focus-visible:text-strong focus-visible:opacity-100 ${
        custom ? "on text-accent opacity-100" : "text-muted opacity-70"
      }`}
      aria-pressed={custom}
      aria-label={label}
      data-tip={label}
      onClick={toggle}
    >
      {/* Shared: a globe; custom: the layout's own icon, as on Grid, List and Simple. */}
      {custom ? LAYOUT_ICONS[view.layout] : <Globe size={15} aria-hidden="true" />}
    </button>
  );
}

/**
 * The library's sections, a menu of their own beside Sort; the grid's without sections by game (group.ts). In a grid,
 * under a line, a switch for a row of its own for each first letter, in each section (when it's sorted by name).
 */
/** How the library is grouped, in a word, beside Group by's icon in the search bar. */
const GROUP_WORDS: Record<GroupBy, MessageDescriptor> = {
  console: msg({ message: "Console", comment: "Beside the library's Group by icon, one word: grouped by console" }),
  maker: msg({ message: "Maker", comment: "Beside the library's Group by icon, one word: grouped by console maker" }),
  game: msg({ message: "Game", comment: "Beside the library's Group by icon, one word: grouped by game" }),
  developer: msg({ message: "Dev", comment: "Beside the library's Group by icon, one word: grouped by developer (short for developer)" }),
  letter: msg({ message: "Letter", comment: "Beside the library's Group by icon, one word: grouped by first letter" }),
  status: msg({ message: "Status", comment: "Beside the library's Group by icon, one word: grouped by installed status" }),
};

export function GroupBySelect({ grid, inSearch }: { grid?: boolean; inSearch?: boolean }) {
  const { view, groupBy: picked, set } = useLibraryView();
  const { settings, setSettings } = useLauncher();
  const groupBy = grid ? gridGroupBy(picked) : picked;
  const options = grid ? GRID_GROUP_BYS : GROUP_BYS;
  // A row for each letter needs the library sorted by a name: turned on, it's sorted by the game's, unless it is by a name already.
  const letterRows = (on: boolean) => {
    const byName = settings.librarySort === "name" || settings.librarySort === "game";
    setSettings({ ...settings, ...(on && !byName ? { librarySort: "game" } : {}), library: savedView({ ...viewOf(settings.library), letterRows: on }) });
  };
  const name = options.find(([value]) => value === (groupBy ?? ""))?.[1];
  // A mouse's click on the button: groups off, or back to the last way they were grouped (by console at first). Keys
  // and a controller (a click with a count of 0) still open its options, as a right-click does.
  const toggle = (e: ReactMouseEvent) => {
    if (e.detail === 0 || !(e.target instanceof Element) || !e.target.closest("button[aria-haspopup]") || e.currentTarget.querySelector("button[aria-expanded='true']")) return;
    e.preventDefault();
    e.stopPropagation();
    const last = isGroupBy(settings.lastGroupBy) && (!grid || gridGroupBy(settings.lastGroupBy)) ? settings.lastGroupBy : "console";
    set({ groupBy: groupBy ? null : last });
  };
  return (
    <span
      className={`group-by-toggle ${inSearch && groupBy ? "inline-flex h-full items-center" : "contents"}`}
      onClickCapture={toggle}
      // A right-click: its options, as the button's own click (with a count of 0) opens them.
      onContextMenu={(e) => {
        e.preventDefault();
        e.currentTarget.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.click();
      }}
    >
    <Popover
      label={t`Group by`}
      tipKey={t({ message: "Click", comment: "In Group by's tooltip, beside a mouse: clicking the button…" })}
      tipHint={t({ message: "On / off", comment: "In Group by's tooltip, after Click: turns the groups off, or back on as they were" })}
      tipMouse="left"
      tipKey2={t({ message: "Right-click", comment: "In Group by's tooltip, beside a mouse: right-clicking the button…" })}
      tipHint2={t({ message: "Options", comment: "In Group by's tooltip, after Right-click: opens Group by's options" })}
      role="group"
      className={
        inSearch
          ? `search-filters search-groups relative mr-0 inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-[7px] border-0 bg-transparent p-0 text-text-3 transition-colors duration-200 hover:text-strong ${
              groupBy ? "on filled with-word w-auto gap-[5px] px-2" : "w-8"
            }`
          : `group-by-button inline-flex h-full min-h-[34px] cursor-pointer items-center gap-[7px] rounded-lg border-0 bg-transparent px-2.5 py-0 text-[13px] font-medium transition-colors duration-[60ms] hover:bg-field hover:text-strong aria-expanded:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] aria-expanded:text-strong [&>svg]:shrink-0 ${
              groupBy ? "on text-link [&>svg]:text-link" : "text-text-2 [&>svg]:text-muted"
            }`
      }
      panel="view-panel group-by-panel"
      icon={
        inSearch ? (
          <>
            {/* How they're grouped, in a word, after the icon (app.css): part of the same button, so a right-click on it opens the options too. */}
            {groupBy && <span className="group-word order-1 translate-y-px font-[inherit] text-[13px] leading-none font-normal whitespace-nowrap text-text-2 opacity-65">{i18n._(GROUP_WORDS[groupBy])}</span>}
            <Folder size={16} aria-hidden="true" />
          </>
        ) : (
        <>
          <Group size={15} aria-hidden="true" />
          <span>{name ? i18n._(name) : t`Group by`}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </>
        )
      }
    >
      {(close) => (
        <div className="view-options grid gap-0.5">
          {/* A title with an icon, as the other menus have. */}
          <div className="menu-title flex items-center gap-1.5 px-2.5 pt-1.5 pb-1 text-[11px] font-[650] tracking-[0.05em] whitespace-nowrap text-muted uppercase" aria-hidden="true">
            <Folder size={13} aria-hidden="true" />
            {t({ message: "Group options", comment: "Title at the top of the library's Group by menu" })}
          </div>
          <hr className="menu-divider my-1 w-full border-0 border-t border-line" />
          {options.map(([value, label], i) => {
            const on = (groupBy ?? "") === value;
            return [
              // No groups, then a line, then the ways to group.
              value === "" ? null : i === 1 ? <hr key="no-groups-divider" className="view-divider my-0.5 border-0 border-t border-line" /> : null,
              <button
                key={value}
                type="button"
                className={`group-choice -mx-2 flex cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent p-2 text-left text-[13px] hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-strong ${
                  on ? "on text-strong [&>svg]:text-accent" : "text-text-2"
                }`}
                aria-pressed={on}
                onClick={() => (set({ groupBy: isGroupBy(value) ? value : null }), close())}
              >
                {on ? <Check size={15} aria-hidden="true" /> : <span className="menu-check-space w-4 shrink-0" aria-hidden="true" />}
                {i18n._(label)}
              </button>,
            ];
          })}
          {grid && <hr className="view-divider my-0.5 border-0 border-t border-line" />}
          {grid && (
            <label className={viewToggleClass(view.letterRows)} data-tip={t({ message: "Each first letter starts a row of its own, in each group. It needs the library sorted by a name, so turning it on sorts it by the game's name.", comment: "Tooltip in the library's View options: A new row for each letter, in Group by" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.letterRows} onChange={(e) => letterRows(e.target.checked)} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <CaseSensitive size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: sorted by name, each first letter starts a row of its own">A new row for each letter</Trans>
              </span>
            </label>
          )}
          {/* Each group on one row that slides sideways, with arrows (group-row.tsx). On at first. */}
          {grid && (
            <label className={viewToggleClass(view.groupRow)} data-tip={t({ message: "Each group's apps on one row, cut at the edges where there are more: the arrows at its ends slide it along.", comment: "Tooltip in the library's Group by menu: Single row groups" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.groupRow} onChange={(e) => set({ groupRow: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <GalleryHorizontal size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: each group's apps on one row that slides sideways">Single row groups</Trans>
              </span>
            </label>
          )}
          {/* How each group looks: an icon before its name, a box behind it and its apps. Optional, off at first. */}
          {grid && (
            <label className={viewToggleClass(view.groupIcons)} data-tip={t({ message: "An icon before each group's name. For now every group has the same one.", comment: "Tooltip in the library's Group by menu: Show group icons" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.groupIcons} onChange={(e) => set({ groupIcons: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <Folder size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: an icon before each group's name">Show group icons</Trans>
              </span>
            </label>
          )}
          {grid && (
            <label className={viewToggleClass(view.groupBoxes)} data-tip={t({ message: "A rounded box behind each group, its name and all its apps, so the groups stand apart.", comment: "Tooltip in the library's Group by menu: Group backgrounds" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.groupBoxes} onChange={(e) => set({ groupBoxes: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <SquareDashed size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: a box behind each group, its name and its apps">Group backgrounds</Trans>
              </span>
            </label>
          )}
          {grid && (
            <label className={viewToggleClass(view.groupShadow)} data-tip={t({ message: "A drop shadow behind each group's box. Not on Transparent groups, which have none.", comment: "Tooltip in the library's Group by menu: Group shadows" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.groupShadow} onChange={(e) => set({ groupShadow: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <Layers2 size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: a drop shadow behind each group's box">Group shadows</Trans>
              </span>
            </label>
          )}
          {grid && (
            <label className={viewToggleClass(view.groupRowHover)} data-tip={t({ message: "Pointing anywhere on a group's name row lights the group. Off, only its icon, name, number and arrow do.", comment: "Tooltip in the library's Group by menu: Name row hover" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.groupRowHover} onChange={(e) => set({ groupRowHover: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <MousePointer2 size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: the whole of a group's name row reacts to the pointer, not only its name">Name row hover</Trans>
              </span>
            </label>
          )}
          {grid && (
            <label className={viewToggleClass(view.shortNames)} data-tip={t({ message: "Consoles' groups under their short names: Nintendo DS is DS, Nintendo 64 is N64, PlayStation 2 is PS2.", comment: "Tooltip in the library's Group by menu: Shorten names" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.shortNames} onChange={(e) => set({ shortNames: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <Type size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: consoles' groups under their short names (DS, N64, PS2)">Shorten names</Trans>
              </span>
            </label>
          )}
          {grid && (
            <label className={viewToggleClass(view.groupCounts)} data-tip={t({ message: "How many apps each group has, in a circle after its name.", comment: "Tooltip in the library's Group by menu: Show number of titles" })}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.groupCounts} onChange={(e) => set({ groupCounts: e.target.checked })} />
              <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                <Hash size={15} aria-hidden="true" />
                <Trans comment="Library Group by menu: how many apps each group has, in a circle after its name">Show number of titles</Trans>
              </span>
            </label>
          )}
        </div>
      )}
    </Popover>
    </span>
  );
}

/**
 * Whether the List layout fits: a window wide enough, at the interface
 * size, for the list beside an app's page, and not a phone or tablet. The
 * grid's playlists panel goes by the same.
 */
export function useSidebarFits() {
  const { config, settings } = useLauncher();
  // The interface size zooms the page by its scale.
  const scale = settings.scale ?? 1;
  const [wide, setWide] = useState(() => window.innerWidth / scale >= SIDEBAR_MIN_WIDTH);
  useEffect(() => {
    const check = () => setWide(window.innerWidth / scale >= SIDEBAR_MIN_WIDTH);
    check();
    window.addEventListener("resize", check, { passive: true });
    return () => window.removeEventListener("resize", check);
  }, [scale]);
  return wide && config.os !== "android" && config.os !== "ios";
}

/**
 * Layout, card image, card size, names and what the cards show with them; in Settings and on a phone, the library's
 * sections too (elsewhere the library has them beside Sort).
 */
export function ViewOptions({ groups, inSettings, part }: { groups?: boolean; inSettings?: boolean; part?: "library" | "cards" }) {
  const { view, set, picked } = useLibraryView();
  const { settings, setSettings, config } = useLauncher();
  const fits = useSidebarFits();
  // In the menu, one section open at a time: opening another folds the one that was open.
  // In Settings the same, all folded at first and not remembered.
  const [openSection, setOpenSection] = useState<string | null>(() => (inSettings ? null : (openSections()[0] ?? null)));
  // In Settings, Library look (banners, search bar, playlists) and Library cards look are apart, each with its preview.
  // In Settings, the section under the pointer, for the preview while none is open.
  const [hoverSection, setHoverSection] = useState<string | null>(null);
  // While Settings' Card hover is open, the preview's cards look as under the pointer, so its options show on all of them.
  useEffect(() => {
    if (!inSettings || openSection !== "card-hover") return;
    const mark = () => document.querySelectorAll(".library-card-sample .library-tile:not([data-focus])").forEach((tile) => tile.setAttribute("data-focus", "show"));
    mark();
    const cards = new MutationObserver(mark);
    cards.observe(document.body, { childList: true, subtree: true });
    return () => {
      cards.disconnect();
      document.querySelectorAll('.library-card-sample .library-tile[data-focus="show"]').forEach((tile) => tile.removeAttribute("data-focus"));
    };
  }, [openSection, inSettings]);
  const showLibrary = !inSettings || part !== "cards";
  const showCards = !inSettings || part !== "library";
  // TV mode's look decides these (TV_VIEW); the player's choices are kept for when it's left.
  const tv = tvModeOn(settings, config);
  // Where the sidebar doesn't fit, the library is a grid; the choice is kept for a wider window.
  const layout = picked === "sidebar" && !fits ? "grid" : picked;
  const cards = layout !== "sidebar";
  // What goes with a card's names: always there, so it's found, but faded and not to be changed while names are off
  // (a card without them has the art alone). Large name too while each game has one card, which has the game's name.
  const namesOff = !view.names;
  // Names and Name lines: Grid's alone for now, greyed out in Simple, which says so.
  const simple = layout === "row";
  const gridOnly = t({ message: "Only available in Grid.", comment: "Tooltip in the library's View options on Names and Name lines, greyed out in the Simple layout" });
  const marks = cards && (
    <>
      <label className={viewToggleClass(view.installedMarks, { detail: true })} data-tip={t({ message: "A small tick beside the name of an app installed on this computer.", comment: "Tooltip in the library's View options: Show installed" })}>
        <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.installedMarks} onChange={(e) => set({ installedMarks: e.target.checked })} />
        <span className={`toggle-text inline-flex min-w-0 items-center gap-[9px] transition-colors duration-180 [&>svg]:shrink-0 [&>svg]:text-current ${view.installedMarks ? "text-strong" : "text-muted"}`}>
          <CircleCheck size={14} aria-hidden="true" />
          <Trans comment="Library view option: a small tick beside the name of an app installed on this computer">Show installed</Trans>
        </span>
      </label>
      <label className={viewToggleClass(view.marks, { detail: true })} data-tip={t({ message: "A small mark beside the name of an app with an update waiting.", comment: "Tooltip in the library's View options: Show updates" })}>
        <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.marks} onChange={(e) => set({ marks: e.target.checked })} />
        <span className={`toggle-text inline-flex min-w-0 items-center gap-[9px] transition-colors duration-180 [&>svg]:shrink-0 [&>svg]:text-current ${view.marks ? "text-strong" : "text-muted"}`}>
          <CircleArrowUp size={14} aria-hidden="true" />
          <Trans comment="Library view option: a small mark beside the name of an app with an update waiting">Show updates</Trans>
        </span>
      </label>
    </>
  );
  const details = cards && (
    // Show installed and Show updates last in the same list, as rows like the rest (they don't need Names).
    <fieldset className={VIEW_FIELDSET_CLASS} data-tip={t({ message: "What shows with a card's name, such as its icon, subtitle or rating. It needs Names.", comment: "Tooltip in the library's View options: Show on cards" })}>
      <DetailChoice options={LIBRARY_DETAILS} value={view.details} onChange={(details) => set({ details })} names={LIBRARY_DETAIL_NAMES} icons={LIBRARY_DETAIL_ICONS} titleIcon={<ListChecks size={13} aria-hidden="true" />} noTitle off={namesOff}>
        {marks}
      </DetailChoice>
    </fieldset>
  );
  // Off, on the card's picture, or under it: as the card's picture is picked, three side by side.
  const namesPlace = !view.names ? "off" : view.namesInside ? "inside" : "below";
  const showNames = cards && (
    <fieldset className={VIEW_FIELDSET_CLASS} disabled={simple}>
    <Choice
      label={t({ message: "Names", comment: "Library view option: where cards show their names: Off, Inside (on the picture) or Below (under it)" })}
      labelIcon={<Type size={15} aria-hidden="true" />}
      options={NAME_PLACES}
      icons={NAME_PLACE_ICONS}
      value={namesPlace}
      onChange={(place) => set({ names: place !== "off", namesInside: place === "inside" })}
      tip={simple ? gridOnly : t({ message: "Where each card shows its name: not at all, in a band on its picture, or under it. While it's off, cards show the picture alone, so the options under it and Details can't be changed.", comment: "Tooltip in the library's View options: Show names" })}
    />
    </fieldset>
  );
  // Under Names: how many lines a name takes.
  const nameOptions = cards && (
    <fieldset className={VIEW_FIELDSET_CLASS} disabled={namesOff || simple}>
      <Choice
        labelIcon={<WrapText size={15} aria-hidden="true" />}
        label={t({ message: "Name lines", comment: "Library view option: a card's name on one line, two, or in full" })}
        options={NAME_LINES}
        value={view.nameLines}
        onChange={(nameLines) => set({ nameLines, wrapNames: nameLines === "full" })}
        tip={simple ? gridOnly : t({ message: "Single line cuts a long name short with …, Two lines after its second line, and Full shows it all, on as many lines as it takes. It needs Names.", comment: "Tooltip in the library's View options: Name lines" })}
      />
    </fieldset>
  );
  // First under Names, and there with names off too: the name the library sorts by name with, the game's or the app's.
  const largeName = cards && (
    <Choice
      labelIcon={<Heading size={15} aria-hidden="true" />}
      label={t`Large name`}
      options={NAME_ORDERS}
      value={view.nameOrder}
      onChange={(nameOrder) => set({ nameOrder })}
      tip={t({ message: "Which name is the large one on a card, and the one sorting by name goes by: the game's or the app's. Cards that combine a game's apps show the selected app's name, else the game's.", comment: "Tooltip in the library's View options: Large name" })}
    />
  );
  // The font of the cards' names, in a dropdown: each choice written in its own font.
  const fontChoice = cards && (
    <div className={VIEW_CHOICE_ROW_CLASS}>
      <span className="view-label with-icon inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase [&>svg]:shrink-0">
        <CaseSensitive size={15} aria-hidden="true" />
        <Trans comment="Library view option: the font of the cards' names">Font</Trans>
      </span>
      <select className="view-select card-fonts h-[34px] min-w-0 flex-[0_1_180px] cursor-pointer rounded-lg border border-line bg-field px-3 text-[13px] text-fg outline-0 hover:border-muted focus-visible:border-accent focus-visible:shadow-[0_0_0_1px_var(--accent)]" aria-label={t({ message: "Font", comment: "Library view option: the font of the cards' names" })} value={view.cardFont} style={{ fontFamily: cardFontFamily(view.cardFont) }} onChange={(e) => set({ cardFont: e.target.value as LibraryView["cardFont"] })}>
        {CARD_FONTS.map(([font, name]) => (
          <option key={font} value={font} style={{ fontFamily: cardFontFamily(font) }}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
  const sectionsPicker = groups && (
    <div className="view-choice grid gap-1.5">
      <span className="view-label shrink-0 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase">
        <Trans comment="Library view option: how the library is split into sections">Sections</Trans>
      </span>
      <GroupBySelect grid={cards} />
    </div>
  );
  // The menu's: its sections' buttons in a grid at the top, the one picked's options under them (app.css's
  // .sectioned), one always picked: the one kept from last time if it's here, else the first.
  const listBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (inSettings || !listBox.current) return;
    const ids = [...listBox.current.querySelectorAll<HTMLElement>(":scope > .view-section")].map((s) => s.dataset.section);
    // Its side menu's rows (app.css): the General and Cards titles and the sections' buttons, the options beside them all.
    listBox.current.style.setProperty("--nav-rows", String(ids.length + listBox.current.querySelectorAll(":scope > .view-row-title").length));
    if (!openSection || !ids.includes(openSection)) setOpenSection(ids[0] ?? null);
  });
  // The window's title bar, for Grid, List and Single row: found once it's on the page.
  const [barTools, setBarTools] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (inSettings) return;
    setBarTools(listBox.current?.closest(".menu")?.querySelector<HTMLElement>(":scope > .sheet-bar > .sheet-tools") ?? null);
  }, [inSettings]);
  const layoutPicker = (
    <div className="view-choice layout-group m-0 grid flex-none gap-2 bg-transparent p-0" data-tip={t({ message: "Grid shows your apps as cards, List as names down the side with the app picked open beside them.", comment: "Tooltip in the library's View options: Layout" })}>
      <Choice bare label={t({ message: "Layout", comment: "Library view option" })} options={LAYOUTS} icons={LAYOUT_ICONS} value={layout} onChange={(layout) => (keepViewOpen(), set({ layout }))} />
    </div>
  );
  const list = (
    <div
      ref={listBox}
      className={
        inSettings
          ? "view-options grid w-auto min-w-0 max-w-none gap-1.5"
          : "view-options sectioned grid h-auto w-full grid-cols-2 grid-rows-[auto] content-start gap-1.5 overflow-x-hidden overflow-y-auto overscroll-contain min-[601px]:h-[min(540px,calc(100vh-140px))] min-[601px]:w-[min(760px,calc(100vw-60px))] min-[601px]:grid-cols-[200px_minmax(0,1fr)] min-[601px]:grid-rows-[auto_repeat(var(--nav-rows,12),auto)_1fr] min-[601px]:gap-x-4 min-[601px]:gap-y-1"
      }
    >
      {/* The window's title, with its icon, over its sections' buttons (a sheet has its own title bar instead: app.css). */}
      {!inSettings && (
        <div className="view-options-title col-span-full -order-10 mx-0.5 mb-1.5 flex min-h-[34px] items-center justify-between gap-3 in-[.sheet]:invisible in-[.sheet]:m-0 in-[.sheet]:h-0 in-[.sheet]:min-h-0 in-[.sheet]:overflow-hidden">
          <span className='view-options-name flex items-center gap-2.5 font-["Segoe_UI_Variable_Display","Segoe_UI_Variable_Text","SF_Pro_Display","Inter",system-ui,sans-serif] text-[17px] leading-none font-medium tracking-[-0.01em] text-strong' aria-hidden="true">
            <span className="view-options-icon grid size-7 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-accent">
              <SlidersHorizontal size={15} />
            </span>
            {t({ message: "Library look", comment: "The library's button, and the window it opens, for how the library looks: as Settings' Library look" })}
          </span>
          {/* Grid, List or Single row, on the window's title bar (its .sheet-tools), else on this one's right. */}
          {showLibrary && !tv && fits && (barTools ? createPortal(layoutPicker, barTools) : layoutPicker)}
        </div>
      )}
      {/* Settings' Library look: a small picture of the library's top, as these options have it. */}
      {inSettings && part === "library" && <LibraryLookPreview />}
      {/* Settings' Library cards look: a card from the library as these options have it. */}
      {inSettings && part === "cards" && cards && <LibraryCardSample />}
      {/* In the window, its buttons in two rows, each under a title as Settings' groups have: General, then Cards (app.css orders them). */}
      {!inSettings && (
        <div className="view-row-title col-span-full -order-9 flex items-center gap-1.5 min-[601px]:col-span-1 min-[601px]:col-start-1 [&>.settings-group-title]:mx-0.5 [&>.settings-group-title]:mt-0.5 [&>.settings-group-title]:flex-1" data-row="general">
          <SettingsGroup icon={<LayoutGrid size={16} aria-hidden="true" />} title={t({ message: "General", comment: "Library look window: title over the buttons for the library's layout, banners, search, playlists and background" })} />
          {cards && <LookLink group="general" />}
        </div>
      )}
      {!inSettings && showCards && cards && (
        <div className="view-row-title col-span-full -order-7 mt-2.5 flex items-center gap-1.5 min-[601px]:col-span-1 min-[601px]:col-start-1 [&>.settings-group-title]:mx-0.5 [&>.settings-group-title]:mt-0.5 [&>.settings-group-title]:flex-1" data-row="cards">
          <SettingsGroup icon={<SquareStack size={16} aria-hidden="true" />} title={t({ message: "Cards", comment: "Library look window: title over the buttons for how the library's cards look" })} />
          <LookLink group="cards" />
        </div>
      )}
      {/* First of all: Layout, Grid or List (where the sidebar doesn't fit, the grid is the only layout, and there's no choice to show).
          In the popover, List's switcher is already on the title bar and neither option below applies to List, so omit the section there. */}
      {showLibrary && !tv && fits && (inSettings || cards) && (
        <ViewSection id="layout" icon={<LayoutGrid size={15} aria-hidden="true" />} title={t({ message: "Layout", comment: "Library View options: heading over Grid or List" })}>
          {inSettings && (<div className="view-choice layout-group m-0 grid gap-2 bg-transparent p-0" data-tip={t({ message: "Grid shows your apps as cards, List as names down the side with the app picked open beside them.", comment: "Tooltip in the library's View options: Layout" })}>
            <Choice bare label={t({ message: "Layout", comment: "Library view option" })} options={LAYOUTS} icons={LAYOUT_ICONS} value={layout} onChange={(layout) => (inSettings || keepViewOpen(), set({ layout }))} />
          </div>)}
          {/* Not for the Single row layout, whose page fits the window its own way (group-row.tsx). Neither applies to List. */}
          {cards && (
            <>
              {/* Simple's own: greyed out in Grid. */}
              <label className={viewToggleClass(view.arrowScroll, { disabled: layout !== "row" })} data-tip={t({ message: "In Simple, resting the pointer on the arrow at either end of the row slides it on, every second, until the pointer leaves.", comment: "Tooltip in the library's View options: Scroll on arrow hover" })}>
                <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.arrowScroll} disabled={layout !== "row"} onChange={(e) => set({ arrowScroll: e.target.checked })} />
                <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
                  <Repeat size={15} aria-hidden="true" />
                  <Trans comment="Library View options, Simple only: resting the pointer on the row's side arrow scrolls it every second">Scroll on arrow hover</Trans>
                </span>
              </label>
              <fieldset className={VIEW_FIELDSET_CLASS} disabled={view.layout === "row"}>
                <Choice labelIcon={<SquareDashed size={15} aria-hidden="true" />} label={t({ message: "Padding", comment: "Library view option: the room between the banners, the search bar's row and the games (Compact, Normal or Comfortable)" })} options={PADDINGS} value={String(view.padding) as "0" | "1" | "2"} onChange={(padding) => set({ padding: Number(padding) })} tip={t({ message: "The room between the banners, the search bar's row and the games below.", comment: "Tooltip in the library's View options: Padding" })} />
              </fieldset>
            </>
          )}
        </ViewSection>
      )}
      {/* Then the banners, off, on or tall, what they show and how many. The sidebar has none. */}
      {showLibrary && cards && (
        <ViewSection id="banners" icon={<GalleryHorizontal size={15} aria-hidden="true" />} title={t({ message: "Banners", comment: "Library view option: Continue playing's banner above the library (Off, On or Tall)" })}>
          <Choice
            labelIcon={<GalleryHorizontal size={15} aria-hidden="true" />}
            label={t({ message: "Banners", comment: "Library view option: Continue playing's banner above the library (Off, On or Tall)" })}
            options={BANNER_SIZES}
            icons={BANNER_ICONS}
            value={!view.continuePlaying ? "off" : view.tallBanner ? "tall" : "on"}
            onChange={(size) => set({ continuePlaying: size !== "off", tallBanner: size === "tall" })}
            tip={t({ message: "Banners above the library, sliding from one app to the next, to start it again in one press. Tall makes them taller.", comment: "Tooltip in the library's View options: Banners" })}
          />
          <fieldset className={VIEW_FIELDSET_CLASS} disabled={!view.continuePlaying}>
            <Choice
              labelIcon={<PanelTop size={15} aria-hidden="true" />}
              label={t({ message: "Place", comment: "Library view option: where the banners go (Top or Middle)" })}
              options={BANNER_PLACES}
              value={view.bannerPlace}
              onChange={(bannerPlace) => set({ bannerPlace })}
              tip={t({ message: "Top: the banners over the search. Middle: under the search, over the library, as Discover has its featured apps. It needs Banners.", comment: "Tooltip in the library's View options: where the banners go" })}
            />
            <Choice
              labelIcon={<ListVideo size={15} aria-hidden="true" />}
              label={t({ message: "Shows", comment: "Library view option: which apps the banners show (Playing, Updates or All)" })}
              options={BANNER_SHOWS}
              value={view.bannerShows}
              onChange={(bannerShows) => set({ bannerShows })}
              tip={t({ message: "Playing: the apps you played last. Updates: apps updated lately or with an update waiting. All: both. It needs Banners.", comment: "Tooltip in the library's View options: Banners show" })}
            />
            <Choice
              labelIcon={<Hash size={15} aria-hidden="true" />}
              label={t({ message: "Slides", comment: "Library view option: how many banners slide by (3, 5 or 10)" })}
              options={BANNER_SLIDES}
              value={view.bannerSlides}
              onChange={(bannerSlides) => set({ bannerSlides })}
              tip={t({ message: "How many banners slide by. With the pointer on them, the mouse wheel goes to the next or previous one. It needs Banners.", comment: "Tooltip in the library's View options: Slides" })}
            />
            <Choice
              labelIcon={<ArrowDownToLine size={15} aria-hidden="true" />}
              label={t({ message: "Scroll", comment: "Library view option: what the mouse wheel does over the banners (Scroll down or Scroll tabs)" })}
              options={BANNER_SCROLLS}
              value={view.bannerScroll}
              onChange={(bannerScroll) => set({ bannerScroll })}
              tip={t({ message: "Scroll down: the mouse wheel over the banners scrolls the page down, as anywhere else. Scroll tabs: it goes to the next or previous banner. It needs Banners.", comment: "Tooltip in the library's View options: Banners scroll" })}
            />
          </fieldset>
        </ViewSection>
      )}
      {/* The search bar: whether it stays on screen as the library scrolls. The List layout has its own, in its list. */}
      {showLibrary && cards && (
      <ViewSection id="search-bar" icon={<Search size={15} aria-hidden="true" />} title={t({ message: "Search bar", comment: "Library View options: heading over the options for the library's search bar" })} short={t({ message: "Search", comment: "Library look window: the short name of its Search bar section's button, under Cards or General" })}>
        <label className={viewToggleClass(view.stickySearch, { disabled: layout === "row" })} data-tip={t({ message: "The search bar and its filters stay at the top as you scroll down the library, over a dark shade.", comment: "Tooltip in the library's View options: Sticky search bar" })}>
          {/* Simple doesn't scroll: greyed out there. */}
          <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.stickySearch} disabled={layout === "row"} onChange={(e) => set({ stickySearch: e.target.checked })} />
          <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
            <Pin size={15} aria-hidden="true" />
            <Trans comment="Library View options: the search bar and filters stay at the top while scrolling">Sticky search bar</Trans>
          </span>
        </label>
        <Choice labelIcon={<AlignLeft size={15} aria-hidden="true" />} label={t({ message: "Search bar place", comment: "Library view option: the search bar in the middle or at the left" })} options={SEARCH_ALIGNS} value={view.searchAlign} onChange={(searchAlign) => set({ searchAlign })} tip={t({ message: "Middle: the search bar in the middle. Left: at the left, with the playlists in the middle beside it.", comment: "Tooltip in the library's View options: Search bar place" })} />
        <Choice labelIcon={<Search size={15} aria-hidden="true" />} label={t({ message: "Search bar size", comment: "Library view option: the search bar small, medium or large" })} options={SEARCH_SIZES} value={String(view.searchSize) as "0" | "1" | "2"} onChange={(size) => set({ searchSize: Number(size) })} tip={t({ message: "The search bar small, medium or large, with a little less or more room above and below it.", comment: "Tooltip in the library's View options: Search bar size" })} />
        <label className={viewToggleClass(view.searchShadow)} data-tip={t({ message: "A soft shadow under the search bar.", comment: "Tooltip in the library's View options: Search bar shadow" })}>
          <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.searchShadow} onChange={(e) => set({ searchShadow: e.target.checked })} />
          <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
            <SunDim size={15} aria-hidden="true" />
            <Trans comment="Library View options: a shadow under the library's search bar">Search bar shadow</Trans>
          </span>
        </label>
        <Choice labelIcon={<Blend size={15} aria-hidden="true" />} label={t({ message: "Colour", comment: "Library view option: the search bar's look (Classic, Transparent or Acrylic)" })} options={SEARCH_LOOKS} value={view.searchLook} onChange={(searchLook) => set({ searchLook })} tip={t({ message: "Classic: as it has always looked. Transparent: see-through, flat once clicked. Acrylic: frosted glass.", comment: "Tooltip in the library's View options: Search bar colour" })} />
      </ViewSection>
      )}
      {/* Then where the playlists go, along the top, down a panel beside the grid, or nowhere. The List layout has them in its Show menu. */}
      {showLibrary && !tv && cards && (
        <ViewSection id="playlists" icon={<ListVideo size={15} aria-hidden="true" />} title={t({ message: "Playlists", comment: "Library view option: where the library's playlists go (Top, Side or None)" })}>
          <Choice
            labelIcon={<Layers2 size={15} aria-hidden="true" />}
            label={t({ message: "Playlists", comment: "Library view option: where the library's playlists go (Top, Side or None)" })}
            // Simple: along the top (a row over the search) or none, no side panel.
            options={layout === "row" ? PLAYLISTS_PLACES.filter(([place]) => place !== "side") : PLAYLISTS_PLACES}
            icons={PLAYLISTS_ICONS}
            value={layout === "row" && view.playlists === "side" ? "top" : view.playlists}
            onChange={(playlists) => set({ playlists })}
            tip={t({ message: "Where your playlists show: as tabs along the top, in a panel at the side, or nowhere. Hide hides the tabs, All included, and the library shows all your apps.", comment: "Tooltip in the library's View options: Playlists" })}
          />
        </ViewSection>
      )}
      {/* Card shape: the cards' picture and their size, for the grid (the sidebar has no cards). */}
      {showCards && cards && (
        <ViewSection id="card-shape" icon={<RectangleVertical size={15} aria-hidden="true" />} title={t({ message: "Card shape", comment: "Library View options: heading over the card picture (Cover, Box art, Icon) and the card size" })} short={t({ message: "Shape", comment: "Library look window: the short name of its Card shape section's button, under Cards or General" })}>
          {!tv && (
            <>
              <Choice labelIcon={<ImageIcon size={15} aria-hidden="true" />} label={t`Card image`} options={CARD_IMAGES} icons={IMAGE_ICONS} value={view.image} onChange={(image) => set({ image })} tip={t({ message: "The picture the cards show, and how big they are.", comment: "Tooltip in the library's View options: the Card shape box" })} />
              <CardSizeSlider value={view.cardScale} onChange={(cardScale) => set({ cardScale })} />
            </>
          )}
          <label className={viewToggleClass(view.byGame)} data-tip={t({ message: "Apps that play the same game share one card, which lists them.", comment: "Tooltip in the library's View options: Combine same game" })}>
            <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.byGame} onChange={(e) => set({ byGame: e.target.checked })} />
            <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
              <Layers size={15} aria-hidden="true" />
              <Trans comment="Library view option: a game's ports (apps that play it) share one card, which lists them">Combine same game</Trans>
            </span>
          </label>
          <label className={viewToggleClass(view.fadeUninstalled)} data-tip={t({ message: "Apps in your library that aren't installed on this computer are see-through, names and all, until you point at or select them, so the ones ready to play stand out.", comment: "Tooltip in the library's View options: Uninstalled transparency" })}>
            <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.fadeUninstalled} onChange={(e) => set({ fadeUninstalled: e.target.checked })} />
            <span className="toggle-text inline-flex min-w-0 items-center gap-[9px] [&>svg]:shrink-0 [&>svg]:text-muted">
              <Ghost size={15} aria-hidden="true" />
              <Trans comment="Library view option: the cards of apps not installed on this computer are see-through until pointed at">Uninstalled transparency</Trans>
            </span>
          </label>
          {!inSettings && sectionsPicker}
        </ViewSection>
      )}
      {showCards && cards && (
        <ViewSection id="card-names" icon={<Type size={15} aria-hidden="true" />} title={t({ message: "Card names", comment: "Library View options: heading over where cards show their names and how" })} short={t({ message: "Names", comment: "Library look window: the short name of its Card names section's button, under Cards or General" })}>
          {largeName}
          {showNames}
          {nameOptions}
          {fontChoice}
        </ViewSection>
      )}
      {showCards && cards && (
        <ViewSection id="card-details" icon={<ListChecks size={15} aria-hidden="true" />} title={t({ message: "Card details", comment: "Library View options: heading over what cards show with their names, and their marks" })} short={t({ message: "Details", comment: "Library look window: the short name of its Card details section's button, under Cards or General" })}>
          {details}
        </ViewSection>
      )}
      {showCards && cards && (
        <ViewSection id="card-hover" icon={<MousePointer2 size={15} aria-hidden="true" />} title={t({ message: "Card hover", comment: "Library View options: heading over how a card looks while the pointer is over it" })} short={t({ message: "Hover", comment: "Library look window: the short name of its Card hover section's button, under Cards or General" })}>
          <Choice
            label={t({ message: "Click card", comment: "Library view option: what a mouse click on a library card does (open the app's page, or Play / Install)" })}
            labelIcon={<MousePointerClick size={15} aria-hidden="true" />}
            options={CARD_CLICKS}
            icons={CARD_CLICK_ICONS}
            value={view.cardClick}
            onChange={(cardClick) => set({ cardClick })}
            tip={t({ message: "What a click on a card does: open its app page, press its Play or Install button, or nothing. The buttons that show on hover work whichever you pick.", comment: "Tooltip in the library's View options: Clicking a card" })}
          />
          <Choice
            label={t({ message: "Button colour", comment: "Library view option: the colour of a card's Play or Install button (dark or blue)" })}
            labelIcon={<PaintBucket size={15} aria-hidden="true" />}
            options={CARD_BUTTONS}
            value={view.cardButton}
            onChange={(cardButton) => set({ cardButton })}
            tip={t({ message: "The colour of a card's buttons: Neutral is frosted dark, or frosted white with Darken on hover; or blue.", comment: "Tooltip in the library's View options: Main button" })}
          />
          <LevelSlider label={t({ message: "Darken on hover", comment: "Library view option: how much a card's picture darkens when the pointer is over it (4 steps)" })} icon={<SunDim size={14} aria-hidden="true" />} value={view.hoverDarken} onChange={(hoverDarken) => set({ hoverDarken })} />
          <LevelSlider label={t({ message: "Blur on hover", comment: "Library view option: how much a card's picture blurs when the pointer is over it (4 steps)" })} icon={<Droplets size={14} aria-hidden="true" />} value={view.hoverBlur} onChange={(hoverBlur) => set({ hoverBlur })} />
          <LevelSlider label={t({ message: "Colour on hover", comment: "Library view option: how grey the cards but the one under the pointer are (4 steps; at 0 all in colour)" })} icon={<Palette size={14} aria-hidden="true" />} value={view.hoverColour} onChange={(hoverColour) => set({ hoverColour })} />
        </ViewSection>
      )}
      {/* The List layout's own options: in Settings under Cards – Library, and in the popover in a List section of their own. */}
      {showCards && layout === "sidebar" && (() => {
        const listControls = (
          <>
            {/* The same choice as a card's Large name, for the sidebar's names: the one shown, or the one on top of both. */}
            <Choice label={view.bothNames ? t`Name on top` : t({ message: "Name", comment: "Library view option: which name the sidebar shows, the game's or the app's" })} options={NAME_ORDERS} value={view.nameOrder} onChange={(nameOrder) => set({ nameOrder })} />
            <label className={viewToggleClass(view.bothNames)}>
              <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={view.bothNames} onChange={(e) => set({ bothNames: e.target.checked })} />
              <Trans>Show both names</Trans>
            </label>
            <SidebarWidth />
            {sectionsPicker}
          </>
        );
        return inSettings ? (
          listControls
        ) : (
          <ViewSection id="list" icon={<List size={15} aria-hidden="true" />} title={i18n._(LAYOUTS.find(([v]) => v === "sidebar")![1])}>
            {listControls}
          </ViewSection>
        );
      })()}
      {/* What's behind the grid: a picture of the player's own, or something moving. Not in List (which renders no library background) and not on a phone, whose picker gives no path to read a picture by. */}
      {showLibrary && cards && config.os !== "android" && config.os !== "ios" && (
        <ViewSection id="background" icon={<ImageIcon size={15} aria-hidden="true" />} title={t({ message: "Background", comment: "Settings → Library look: heading over the picture shown behind the library's grid" })}>
          <Choice
            label={t({ message: "Style", comment: "Settings → Library look → Background: what's behind the library's grid, a picture or something moving" })}
            labelIcon={<Sparkles size={15} aria-hidden="true" />}
            options={BACKGROUND_EFFECTS}
            icons={BACKGROUND_EFFECT_ICONS}
            value={backgroundMode(settings)}
            onChange={(effect) => setSettings((s) => ({ ...s, libraryBackgroundEffect: effect }))}
            tip={t({ message: "What's behind the library: a picture of your own, bubbles rising, waves, or the colours of the game you're pointing at, blurred over the whole window.", comment: "Tooltip in Settings → Library look → Background" })}
          />
          <fieldset className={VIEW_FIELDSET_CLASS} disabled={backgroundMode(settings) === "off"}>
            <LevelSlider
              label={t({ message: "Opacity", comment: "Library view option: how strongly the background shows, its picture, bubbles, waves or game colours (4 steps, 0 to 100%)" })}
              icon={<Blend size={14} aria-hidden="true" />}
              value={backgroundLevel(settings)}
              onChange={(level) => setSettings({ ...settings, libraryBackgroundLevel: level })}
            />
          </fieldset>
          {/* Game colours: the game under the pointer's, or every game's in turn by themselves. */}
          <fieldset className={VIEW_FIELDSET_CLASS} disabled={backgroundMode(settings) !== "game"}>
            <Choice
              label={t({ message: "Blur colours", comment: "Library view option, Blurred background: whose colours show, the pointed-at game's, the banner's or every game's in turn" })}
              labelIcon={<Repeat size={15} aria-hidden="true" />}
              options={GAME_COLOUR_MODES}
              value={settings.libraryBackgroundGames ?? "hover"}
              onChange={(mode) => setSettings({ ...settings, libraryBackgroundGames: mode === "hover" ? undefined : mode })}
              tip={t({ message: "Card: the colours of the game you point at. Banner: the colours of the banner showing at the top of your library. Auto: every game in your library in turn, by themselves, as if the pointer moved to another card every few seconds: every 5 seconds at the slowest Speed, every second at the fastest.", comment: "Tooltip in the library's Background options: Games" })}
            />
          </fieldset>
          {/* How fast the bubbles, the waves and the game colours' changes go: not a picture's, which stays still. */}
          <fieldset className={VIEW_FIELDSET_CLASS} disabled={!["bubbles", "waves", "game"].includes(backgroundMode(settings)) || (backgroundMode(settings) === "game" && settings.libraryBackgroundGames === "banner")}>
            <LevelSlider
              label={t({ message: "Speed", comment: "Library view option: how fast the background moves, its bubbles, waves or game colours' changes (4 steps)" })}
              icon={<Gauge size={14} aria-hidden="true" />}
              always
              value={backgroundSpeed(settings).step}
              onChange={(step) => setSettings({ ...settings, libraryBackgroundSpeed: step })}
            />
          </fieldset>
          {/* The bubbles' and waves' colour: greyed out for the others, as the picture's part is but for Picture. */}
          <fieldset className={VIEW_FIELDSET_CLASS} disabled={!["bubbles", "waves"].includes(backgroundMode(settings))}>
            <div className={VIEW_CHOICE_ROW_CLASS} data-tip={t({ message: "The colour the bubbles and waves are drawn in: your accent colour, the colours of the card you're on or of the banner showing, or one of the groups' colours.", comment: "Tooltip in the library's Background options: Colour" })}>
              <span className="view-label with-icon inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase [&>svg]:shrink-0">
                <Palette size={15} aria-hidden="true" />
                {t({ message: "Colour", comment: "Library view option: the colour of the background's bubbles or waves" })}
              </span>
              <span className="view-select-wrap with-dot relative flex min-w-0 flex-[0_1_180px]">
                {/* The colour picked's circle, on the dropdown too (the colour wheel for Card and Banner). */}
                <span
                  className="group-color-dot view-select-dot pointer-events-none absolute top-1/2 left-[11px] size-3.5 shrink-0 -translate-y-1/2 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.2)]"
                  aria-hidden="true"
                  style={{ background: backgroundFollows(settings) ? WHEEL : (backgroundTint(settings) ?? "var(--accent)") }}
                />
                <select className="view-select h-[34px] min-w-0 flex-1 cursor-pointer rounded-lg border border-line bg-field pr-3 pl-8 text-[13px] text-fg outline-0 hover:border-muted focus-visible:border-accent focus-visible:shadow-[0_0_0_1px_var(--accent)]" aria-label={t({ message: "Colour", comment: "Library view option: the colour of the background's bubbles or waves" })} value={backgroundTint(settings) || backgroundFollows(settings) ? settings.libraryBackgroundColor : ""} onChange={(e) => setSettings({ ...settings, libraryBackgroundColor: e.target.value || undefined })}>
                  <option value="">{t({ message: "Accent", comment: "The background's colour: the accent colour, as the rest of Quiver" })}</option>
                  <option value="card">{t({ message: "Card", comment: "The background's colour: the colours of the card the pointer or the controller is on" })}</option>
                  <option value="banner">{t({ message: "Banner", comment: "The background's colour: the colours of the banner showing at the top of the library" })}</option>
                  {GROUP_COLORS.filter(([value]) => value !== "transparent").map(([value, , label]) => (
                    <option key={value} value={value}>
                      {i18n._(label)}
                    </option>
                  ))}
                </select>
                {/* Each colour's circle, for its row in the list (select-picker.ts). */}
                <span hidden data-option-icons="">
                  <span data-for="">
                    <span className="group-color-dot size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.2)]" style={{ background: "var(--accent)" }} aria-hidden="true" />
                  </span>
                  <span data-for="card">
                    <span className="group-color-dot size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.2)]" style={{ background: WHEEL }} aria-hidden="true" />
                  </span>
                  <span data-for="banner">
                    <span className="group-color-dot size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.2)]" style={{ background: WHEEL }} aria-hidden="true" />
                  </span>
                  {GROUP_COLORS.filter(([value]) => value !== "transparent").map(([value, hex]) => (
                    <span key={value} data-for={value}>
                      <span className="group-color-dot size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.2)]" style={{ background: hex }} aria-hidden="true" />
                    </span>
                  ))}
                </span>
              </span>
            </div>
          </fieldset>
          <BackgroundOptions disabled={backgroundMode(settings) !== "picture"} />
        </ViewSection>
      )}
    </div>
  );
  return <OneOpen.Provider value={{ open: openSection, setOpen: setOpenSection, remember: !inSettings, ...(inSettings ? { hover: hoverSection, setHover: setHoverSection } : {}) }}>{list}</OneOpen.Provider>;
}

/** The platforms whose apps the library shows on this device (platforms.ts), and a way to change them. */
export function usePlatforms() {
  const { config, settings, setSettings } = useLauncher();
  return {
    platforms: platformsOf(settings.platforms, config.os),
    /** The player picked other platforms than this device's own. */
    picked: settings.platforms !== undefined,
    set: (picked: Platform[]) => setSettings({ ...settings, platforms: savedPlatforms(picked, config.os) }),
  };
}

/**
 * A box for each platform, at least one ticked; in the library's platform menu and in Settings. In the library's, by
 * each platform not ticked, how many of its apps ticking it would show (`hidden`), rather than a line under its filters.
 */
export function PlatformChoice({ onChange, hidden }: { onChange?: () => void; hidden?: Partial<Record<Platform, number>> }) {
  const { platforms, picked, set } = usePlatforms();
  const change = (next: Platform[]) => (set(next), onChange?.());
  return (
    <div className="view-choice platform-choice grid gap-1.5">
      <span className="view-label shrink-0 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase">
        <Trans comment="Above a box for each platform (Windows, macOS, Linux, Android): the library lists apps for the ones ticked">Show apps for</Trans>
      </span>
      {PLATFORMS.map((os) => {
        const on = platforms.includes(os);
        const Icon = OS_ICONS[os];
        const count = on ? 0 : (hidden?.[os] ?? 0);
        return (
          <label key={os} className={viewToggleClass(on, { disabled: on && platforms.length === 1 })}>
            {/* The last one ticked stays: a library of no platform's apps would be empty. */}
            <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={on} disabled={on && platforms.length === 1} onChange={() => change(on ? platforms.filter((p) => p !== os) : [...platforms, os])} />
            <Icon className="shrink-0 text-muted" aria-hidden />
            {OS_NAMES[os]}
            {count > 0 && (
              <span className="platform-count ml-auto min-w-5 rounded-full bg-field px-[7px] py-px text-center text-xs font-semibold text-text-2">
                <span aria-hidden="true">{count}</span>
                <span className="sr-only">{plural(count, { one: "# app hidden", other: "# apps hidden" })}</span>
              </span>
            )}
          </label>
        );
      })}
      <p className="muted platform-hint mt-0.5 mb-0 text-xs text-muted in-[.view-panel]:[contain:inline-size]">
        <Trans>Apps installed here always show.</Trans>
      </p>
      {picked && (
        <button type="button" className="text-button justify-self-start p-0 text-[13px] text-link hover:underline" onClick={() => change([])}>
          <Trans comment="Puts the library's platforms back to this device's own">Just this device's</Trans>
        </button>
      )}
    </div>
  );
}

/** A picture of each layout and card image, for players who don't know the words yet. */
const SEARCH_ALIGNS: ["center" | "left", MessageDescriptor][] = [
  ["left", msg({ message: "Left", comment: "Library view option, Search bar place: at the left, the playlists in the middle" })],
  ["center", msg({ message: "Middle", comment: "Library view option, Search bar place: in the middle" })],
];
const PADDINGS: ["0" | "1" | "2", MessageDescriptor][] = [
  ["0", msg({ message: "Compact", comment: "Library view option, Padding: as little room as before" })],
  ["1", msg({ message: "Normal", comment: "Library view option, Padding" })],
  ["2", msg({ message: "Comfortable", comment: "Library view option, Padding: the most room" })],
];
const SEARCH_SIZES: ["0" | "1" | "2", MessageDescriptor][] = [
  ["0", msg({ message: "Small", comment: "Library view option, Search bar size" })],
  ["1", msg({ message: "Medium", comment: "Library view option, Search bar size" })],
  ["2", msg({ message: "Large", comment: "Library view option, Search bar size" })],
];
const CARD_BUTTONS: ["dark" | "blue", MessageDescriptor][] = [
  ["dark", msg({ message: "Neutral", comment: "Library view option, Button colour: frosted dark, or frosted white with Darken on hover" })],
  ["blue", msg({ message: "Blue", comment: "Library view option, Button colour: blue, as before" })],
];
const CARD_CLICKS: [CardClick, MessageDescriptor][] = [
  ["page", msg({ message: "App page", comment: "Library view option, Clicking a card: opens the app's page" })],
  ["play", msg({ message: "Play / Install", comment: "Library view option, Clicking a card: plays the app, or installs it when it isn't installed" })],
  ["none", msg({ message: "Nothing", comment: "Library view option, Clicking a card: a click on the card does nothing, only the buttons on it do" })],
];
const CARD_CLICK_ICONS: Record<CardClick, ReactNode> = {
  page: <AppWindow size={15} aria-hidden="true" />,
  play: <Play size={15} aria-hidden="true" />,
  none: <CircleOff size={15} aria-hidden="true" />,
};
const LAYOUT_ICONS: Record<LibraryView["layout"], ReactNode> = { grid: <LayoutGrid size={15} aria-hidden="true" />, row: <GalleryHorizontal size={15} aria-hidden="true" />, sidebar: <List size={15} aria-hidden="true" /> };
const PLAYLISTS_ICONS: Record<PlaylistsPlace, ReactNode> = { top: <PanelTop size={15} aria-hidden="true" />, side: <PanelLeft size={15} aria-hidden="true" />, none: <EyeOff size={15} aria-hidden="true" /> };
const IMAGE_ICONS: Record<CardImage, ReactNode> = {
  cover: <RectangleHorizontal size={15} aria-hidden="true" />,
  box: <RectangleVertical size={15} aria-hidden="true" />,
  icon: <Square size={13} aria-hidden="true" />,
};

/** The sidebar's width, from a few; one dragged to with the mouse is none of them. */
function SidebarWidth() {
  const { settings, setSettings } = useLauncher();
  const picked = SIDEBAR_SIZES.find(([, , width]) => width === settings.sidebarWidth)?.[0] ?? null;
  return (
    <Choice
      label={t({ message: "List width", comment: "Library view option: how wide the List layout's list of names is" })}
      options={SIDEBAR_SIZES.map(([size, text]) => [size, text])}
      value={picked}
      onChange={(size) => setSettings({ ...settings, sidebarWidth: SIDEBAR_SIZES.find(([s]) => s === size)?.[2] })}
    />
  );
}

/** Where Card size's slider is while it moves (CardSizeSlider): an earlier step's save landing then doesn't take the cards back to it. */
let sliding: number | null = null;
/** The library grids' card size (app.css's --card-scale), on the page itself, so a change shows without drawing them again. */
export const showCardScale = (scale: number) => document.documentElement.style.setProperty("--card-scale", String(sliding ?? scale));

/** A slider of four steps (none, a little, some, a lot), a tick under each: the cards' hover look. */
/** `always`: its first step is a setting like the others (Speed's Slow), not off, so it isn't greyed. */
function LevelSlider({ label, icon, value, onChange, always }: { label: string; icon: ReactNode; value: number; onChange: (level: number) => void; always?: boolean }) {
  const steps = 4;
  const max = steps - 1;
  const off = !always && value === 0;
  return (
    <div className={VIEW_SLIDER_ROW_CLASS}>
      <span className="view-label with-icon inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase [&>svg]:shrink-0">
        {icon}
        {label}
      </span>
      <div className={`card-size level-slider mx-auto box-border flex w-[260px] max-w-full flex-[0_1_260px] items-center gap-2.5 self-center justify-self-center px-0.5 py-1.5 in-[.slider-choice]:m-0 ${off ? "text-[color-mix(in_srgb,var(--muted)_50%,transparent)]" : "text-muted"}`} data-arrows="x" data-off={off || undefined}>
        <span className="level-track relative grid min-w-0 flex-1">
          <input
            className={`${VIEW_RANGE_CLASS} w-full min-w-0 flex-1 accent-accent ${
              off
                ? "bg-[color-mix(in_srgb,var(--strong)_8%,transparent)]"
                : "bg-[linear-gradient(to_right,color-mix(in_srgb,var(--accent)_70%,white)_var(--fill,50%),color-mix(in_srgb,var(--strong)_16%,transparent)_var(--fill,50%))]"
            }`}
            type="range"
            aria-label={label}
            min={0}
            max={max}
            step={1}
            value={value}
            style={{ "--fill": `${(value / max) * 100}%` } as CSSProperties}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <span className="level-ticks pointer-events-none mt-[5px] flex justify-between px-1.5" aria-hidden="true">
            {Array.from({ length: steps }, (_, n) => (
              <span
                key={n}
                className={`size-1 rounded-full ${
                  off
                    ? "bg-[color-mix(in_srgb,var(--strong)_12%,transparent)]"
                    : n <= value
                      ? "bg-[color-mix(in_srgb,var(--accent)_60%,white)]"
                      : "bg-[color-mix(in_srgb,var(--strong)_25%,transparent)]"
                }`}
                data-on={n <= value || undefined}
              />
            ))}
          </span>
        </span>
      </div>
    </div>
  );
}

/**
 * The cards' size, on a slider between a 3x3 grid (more, smaller cards) and a 2x2 one (fewer, larger). A controller's
 * left and right move it (data-arrows), as the arrow keys do; up and down leave it. While it moves, only the grids'
 * size changes; it's saved once it stops, as saving draws the whole launcher again, every card with it.
 */
function CardSizeSlider({ value, onChange }: { value: number; onChange: (scale: number) => void }) {
  const label = t`Card size`;
  const [moving, setMoving] = useState<number | null>(null);
  const shown = moving ?? value;
  const pending = useRef<{ timer: number; scale: number } | null>(null);
  const save = useRef(onChange);
  save.current = onChange;
  const settle = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    sliding = null;
    save.current(pending.current.scale);
    pending.current = null;
    setMoving(null);
  };
  // Closing the menu mid-move keeps the size it had come to.
  useEffect(() => settle, []); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (scale: number) => {
    setMoving(scale);
    sliding = scale;
    showCardScale(scale);
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { scale, timer: window.setTimeout(settle, 250) };
  };
  const step = (by: number) => move(Math.min(CARD_SCALE.max, Math.max(CARD_SCALE.min, Number((shown + by * CARD_SCALE.step).toFixed(2)))));
  return (
    <div className={VIEW_SLIDER_ROW_CLASS}>
      <span className="view-label with-icon inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase [&>svg]:shrink-0">
        <Grid3x3 size={15} aria-hidden="true" />
        {label}
      </span>
      <div className="card-size mx-auto box-border flex w-[260px] max-w-full flex-[0_1_260px] items-center gap-2.5 self-center justify-self-center px-0.5 py-1.5 text-muted in-[.slider-choice]:m-0" data-arrows="x">
        <input
          className={`${VIEW_RANGE_CLASS} min-w-0 flex-1 bg-[linear-gradient(to_right,color-mix(in_srgb,var(--accent)_70%,white)_var(--fill,50%),color-mix(in_srgb,var(--strong)_16%,transparent)_var(--fill,50%))] accent-accent`}
          type="range"
          aria-label={label}
          aria-valuetext={`${Math.round(shown * 100)}%`}
          min={CARD_SCALE.min}
          max={CARD_SCALE.max}
          step={CARD_SCALE.step}
          value={shown}
          // How far along it is, for its filled part (app.css).
          style={{ "--fill": `${((shown - CARD_SCALE.min) / (CARD_SCALE.max - CARD_SCALE.min)) * 100}%` } as CSSProperties}
          onChange={(e) => move(Number(e.target.value))}
          onKeyDown={(e) => {
            // The arrow keys, and a controller's left and right (sent as them): a step each, the same either way.
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            step(e.key === "ArrowRight" ? 1 : -1);
          }}
        />
        <Grid2x2 size={18} aria-hidden="true" />
      </div>
    </div>
  );
}

/** A few choices side by side, one picked, each with its picture when it has one. */
/** `bare`: its buttons alone, its label for a screen reader only, in a group of choices that has its own (View options' Layout). */
/**
 * A View options section: its title with an icon, the whole row a button that folds it and what's under it (the
 * chevron). In the View menu, each opens folded; in Settings, open.
 */
const SectionsOpen = createContext(false);

/**
 * Layout's Grid or List puts the library in another page, View options' button with it, so its menu would close: the
 * button that comes opens it again (library.tsx's Popover `reopen`), focus in it if a key or a controller picked.
 */
export const viewReopen: { at: number; keys: boolean; pin?: { left: number; top: number } | null } = { at: -Infinity, keys: false };
const keepViewOpen = () => {
  const now = document.activeElement;
  viewReopen.at = performance.now();
  viewReopen.keys = Boolean(now?.closest(".view-panel") && now.matches(":focus-visible"));
  // The window kept just where it is (its place in its own pixels, as its style has them), not moved or slid in again.
  const panel = document.querySelector<HTMLElement>(".menu.floating.view-panel");
  const r = panel?.getBoundingClientRect();
  const z = boxZoom();
  if (r) viewReopen.pin = { left: r.left / z, top: r.top / z };
};

/** Which of View options' sections the player left open, kept on this computer, so the menu opens as they left it. */
const OPEN_SECTIONS_KEY = "quiver.viewSectionsOpen";
/** The next time View options opens, this section is the one open (a banner's right-click menu: Customise banners). */
/** A card's menu asks the library to open Library look at its Cards (card-menu.tsx's Customise cards; library.tsx opens it). */
export const CUSTOMISE_CARDS = "quiver-customise-cards";

export const openViewSection = (id: string) => {
  try {
    localStorage.setItem(OPEN_SECTIONS_KEY, JSON.stringify([id]));
  } catch {
    // Not kept: it opens as it was.
  }
};
const openSections = (): string[] => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(OPEN_SECTIONS_KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

/** The menu's one open section, which opening another replaces. */
const OneOpen = createContext<{ open: string | null; setOpen: (id: string | null) => void; remember: boolean; hover?: string | null; setHover?: (id: string | null) => void } | null>(null);

/** `short`: its button's name in the window, under its row's title (Cards' Names for Card names). */
function ViewSection({ id, icon, title, children }: { id: string; icon: ReactNode; title: string; short?: string; children: ReactNode }) {
  const inSettings = useContext(SectionsOpen);
  const one = useContext(OneOpen);
  const [ownOpen, setOwnOpen] = useState(inSettings);
  const open = one ? one.open === id : ownOpen;
  const toggle = () => {
    if (!one) {
      setOwnOpen(!open);
      return;
    }
    // In the menu, its sections are tabs: the one picked stays picked. In the window, its options fade in (app.css).
    if (one.remember && open) return;
    one.setOpen(open ? null : id);
    // In the menu, remembered: it opens that way next time.
    if (!one.remember) return;
    try {
      localStorage.setItem(OPEN_SECTIONS_KEY, JSON.stringify(open ? [] : [id]));
    } catch {
      // Not kept: it still opens and folds.
    }
  };
  const sectioned = Boolean(one?.remember);
  const isCardSection = id === "card-shape" || id === "card-names" || id === "card-details" || id === "card-hover" || id === "cards";
  return (
    <div
      className={
        sectioned
          ? "view-section contents"
          : `view-section -mx-1.5 grid gap-2.5 rounded-[10px] px-1.5 transition-[background-color] duration-180 ${
              open
                ? "-mt-1 bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] pt-1 pb-2.5 hover:bg-[color-mix(in_srgb,var(--accent)_24%,transparent)]"
                : "py-0"
            }`
      }
      data-section={id}
      data-open={open || undefined}
    >
      <button
        type="button"
        className={
          sectioned
            ? `view-section-head ${isCardSection ? "-order-6" : "-order-8"} relative col-auto m-0 flex min-h-0 w-full cursor-pointer items-center justify-start gap-2 rounded-[10px] border-0 bg-transparent px-3 py-[9px] text-left text-[13px] font-medium tracking-normal normal-case text-text-3 shadow-none transition-[background-color,color] duration-180 hover:bg-field hover:text-strong focus-visible:bg-field focus-visible:text-strong aria-expanded:bg-field aria-expanded:text-strong aria-expanded:shadow-none min-[601px]:col-start-1 min-[601px]:gap-3.5 min-[601px]:px-4 min-[601px]:py-[13px] min-[601px]:text-[15px] motion-reduce:transition-none after:absolute after:top-1/2 after:left-[5px] after:h-[22px] after:w-[3px] after:-translate-y-1/2 after:scale-y-0 after:rounded-[3px] after:bg-accent after:opacity-0 after:transition-[transform,opacity] after:duration-180 after:content-[''] aria-expanded:after:scale-y-100 aria-expanded:after:opacity-100 motion-reduce:after:transition-none [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-[color-mix(in_srgb,var(--muted)_80%,transparent)] [&>svg]:transition-colors [&>svg]:duration-180 aria-expanded:[&>svg]:text-accent min-[601px]:[&>svg]:size-5`
            : `view-section-head m-0 flex w-full cursor-pointer items-center gap-2 rounded-md border-0 px-1.5 py-1 text-left text-[13px] font-[650] tracking-[0.05em] text-text-2 uppercase transition-[background-color,color] duration-150 hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:text-strong focus-visible:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] focus-visible:text-strong [&>svg]:shrink-0 ${
                open ? "bg-transparent" : "bg-[color-mix(in_srgb,var(--field),white_4%)]"
              }`
        }
        aria-expanded={open}
        onClick={toggle}
        onPointerEnter={one?.remember ? (e) => e.pointerType === "mouse" && toggle() : one?.setHover && (() => one.setHover?.(id))}
        onPointerLeave={one?.setHover && (() => one.setHover?.(null))}
      >
        {icon}
        <span className={sectioned ? "view-section-title min-w-0 flex-[0_1_auto] truncate" : "view-section-title min-w-0 flex-1"}>{title}</span>
        <ChevronDown
          size={16}
          className={sectioned ? "view-section-chevron hidden" : `view-section-chevron text-text-3 transition-transform duration-180 ${open ? "" : "-rotate-90"}`}
          aria-hidden="true"
        />
      </button>
      {/* Folded, it's still there, hidden, so the menu keeps its width. */}
      <div
        className={
          sectioned
            ? "view-section-body relative isolate col-span-full row-auto order-1 mt-1.5 grid content-start gap-2 border-t-0 p-2.5 before:absolute before:inset-0 before:-z-10 before:rounded-[10px] before:bg-[color-mix(in_srgb,var(--strong)_5%,transparent)] before:content-[''] data-[hidden]:hidden min-[601px]:col-span-1 min-[601px]:col-start-2 min-[601px]:row-[2/-1] min-[601px]:mt-0"
            : `view-section-body grid gap-2 ${open ? "" : "invisible -mt-2.5 h-0 overflow-hidden"}`
        }
        data-hidden={!open || undefined}
        inert={!open}
      >
        {children}
      </div>
    </div>
  );
}

function Choice<T extends string>({ label, labelIcon, options, icons, value, onChange, bare, tip, className }: { className?: string; label: string; labelIcon?: ReactNode; options: [T, MessageDescriptor][]; icons?: Record<T, ReactNode>; value: T | null; onChange: (value: T) => void; bare?: boolean; tip?: string }) {
  const buttons = (
    <div
      className='segmented relative isolate flex min-w-0 flex-wrap gap-0.5 rounded-lg bg-field p-[3px] in-[.sheet-tools]:bg-black/30 in-[.sheet-tools]:[[data-theme="light"]_&]:bg-[color-mix(in_srgb,var(--strong)_14%,transparent)] in-[.view-options.sectioned]:w-fit in-[.view-options.sectioned]:max-w-full in-[.view-options.sectioned]:bg-black/30 in-[.view-options.sectioned]:[[data-theme="light"]_&]:bg-[color-mix(in_srgb,var(--strong)_14%,transparent)]'
      role="group"
      aria-label={label}
      data-tip={bare ? tip : undefined}
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          className={`inline-flex ${bare ? "flex-1 px-2" : "flex-none px-2 in-[.view-options.sectioned]:px-2.5"} cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-transparent py-1.5 text-[13px] font-medium whitespace-nowrap text-text-2 transition-[background-color,color] duration-180 hover:text-strong aria-[pressed=false]:hover:bg-[color-mix(in_srgb,var(--strong)_8%,transparent)] aria-[pressed=false]:hover:[&>svg]:text-text-2 aria-pressed:bg-[var(--segment-on)] aria-pressed:text-strong aria-pressed:shadow-[0_1px_3px_var(--card-shadow),inset_0_0_0_1px_var(--line-strong)] aria-pressed:[&>svg]:text-accent in-[[data-glide]]:aria-pressed:bg-transparent in-[[data-glide]]:aria-pressed:shadow-none [&>svg]:shrink-0 [&>svg]:text-muted [&>svg]:transition-colors [&>svg]:duration-180`}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {icons?.[option]}
          {i18n._(text)}
        </button>
      ))}
    </div>
  );
  if (bare) return buttons;
  return (
    <div className={`${VIEW_CHOICE_ROW_CLASS}${className ? ` ${className}` : ""}`} data-tip={tip}>
      <span className={`view-label${labelIcon ? " with-icon inline-flex items-center gap-1.5 [&>svg]:shrink-0" : ""} shrink-0 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase`}>
        {labelIcon}
        {label}
      </span>
      {buttons}
    </div>
  );
}

const GAME_COLOUR_MODES: ["hover" | "auto" | "banner", MessageDescriptor][] = [
  ["hover", msg({ message: "Card", comment: "Library view option, Game colours: the colours of the card the pointer is on" })],
  ["auto", msg({ message: "Auto", comment: "Library view option, Game colours: every game's colours in turn, by themselves" })],
  ["banner", msg({ message: "Banner", comment: "Library view option, Game colours: the colours of the banner showing at the top of the library" })],
];

/** A colour wheel: the Colour dropdown's Card and Banner, whose colours are a picture's. */
const WHEEL = "conic-gradient(#e0673a, #e6c13c, #4cc38a, #4c8dff, #7b4bd8, #e0673a)";

/** Something moving behind the library's grid (Settings' Library look > Background, library-background.tsx). */
type Effect = "off" | "picture" | "bubbles" | "waves" | "game";
const BACKGROUND_EFFECTS: [Effect, MessageDescriptor][] = [
  ["off", msg({ message: "Off", comment: "Background animation: none" })],
  ["picture", msg({ message: "Picture", comment: "Background: a picture of the player's own" })],
  ["bubbles", msg({ message: "Bubbles", comment: "Background animation: circles rising and swaying" })],
  ["waves", msg({ message: "Waves", comment: "Background animation: slow waves along the bottom" })],
  ["game", msg({ message: "Blurred", comment: "Background animation: the pointed-at game's colours, blurred over the window" })],
];
const BACKGROUND_EFFECT_ICONS: Record<Effect, ReactNode> = {
  off: <EyeOff size={15} aria-hidden="true" />,
  picture: <ImageIcon size={15} aria-hidden="true" />,
  bubbles: <Circle size={15} aria-hidden="true" />,
  waves: <Waves size={15} aria-hidden="true" />,
  game: <Palette size={15} aria-hidden="true" />,
};

/** Continue playing's banner (View options' Banners). */
const BANNER_SIZES: ["off" | "on" | "tall", MessageDescriptor][] = [
  ["off", msg({ message: "Off", comment: "Banners: no Continue playing banner" })],
  ["on", msg({ message: "Short", comment: "Banners: the banners at their usual height" })],
  ["tall", msg({ message: "Tall", comment: "Banners: the Continue playing banner, taller" })],
];
const BANNER_ICONS: Record<"off" | "on" | "tall", ReactNode> = {
  off: <EyeOff size={15} aria-hidden="true" />,
  on: <RectangleHorizontal size={15} aria-hidden="true" />,
  tall: <Square size={15} aria-hidden="true" />,
};

/** Where cards show their names (View options' Show names). */
const NAME_PLACES: ["off" | "inside" | "below", MessageDescriptor][] = [
  ["off", msg({ message: "Off", comment: "Show names: cards show no name" })],
  ["inside", msg({ message: "Inside", comment: "Show names: in a band on the card's picture" })],
  ["below", msg({ message: "Below", comment: "Show names: under the card's picture" })],
];
const NAME_PLACE_ICONS: Record<"off" | "inside" | "below", ReactNode> = {
  off: <EyeOff size={15} aria-hidden="true" />,
  inside: <PanelBottom size={15} aria-hidden="true" />,
  below: <ArrowDownToLine size={15} aria-hidden="true" />,
};

/** About how wide a card's picture shows (app.css's grids), for the size of copy to load: a catalog card's cover is a medium cover's. */
const ART_WIDTHS: Record<CardImage, Record<CardSize, number>> = {
  box: { small: 160, medium: 200, large: 260 },
  icon: { small: 100, medium: 120, large: 160 },
  cover: { small: 240, medium: 300, large: 380 },
};
export const artSizes = (image: CardImage, size: CardSize) => `${ART_WIDTHS[image][size]}px`;
/** About how wide the catalog's box art shows (Browse, a game's ways to play), for the size of copy to load. */
const CATALOG_BOX = artSizes("box", "medium");
/** And its wide cards' art. */
const CATALOG_COVER = artSizes("cover", "medium");

/** The picture a Browse card of `entry` loads first, with these Browse cards (settings.browseCards): to load it ahead. */
export function browseCardSource(saved: Parameters<typeof browseCardsOf>[0], entry: Entry) {
  const box = browseCardsOf(saved).look === "box";
  const art = box ? boxOf(entry) : coverOf(entry);
  return art ? cardSources(art, box ? CATALOG_BOX : CATALOG_COVER)[0] : undefined;
}

/**
 * This computer's Browse cards (browse-cards.ts), and a way to change them; with what an `EntryCard` takes of them for
 * an app (its look, details and the copy of its picture to load) and the class of the grid they sit in.
 */
export function useBrowseCards() {
  const { settings, setSettings } = useLauncher();
  const cards = browseCardsOf(settings.browseCards);
  const box = cards.look === "box";
  return {
    ...cards,
    set: (next: Partial<BrowseCards>) => setSettings({ ...settings, browseCards: savedBrowseCards({ ...cards, ...next }) }),
    card: (entry: Entry) => {
      const art = box ? boxOf(entry) : coverOf(entry);
      return { look: cards.look, details: cards.details, wrap: cards.wrap, coverSources: art ? cardSources(art, box ? CATALOG_BOX : CATALOG_COVER) : undefined };
    },
    grid: box ? "catalog-grid boxes" : "catalog-grid",
  };
}

/** Browse's card style, and a box for each detail its cards can show, beside a card showing them; in Browse's View menu and Settings. */
export function BrowseCardOptions() {
  const { look, details, wrap, set } = useBrowseCards();
  return (
    <div className="view-options card-options grid max-w-[460px] gap-1.5">
      <Choice label={t({ message: "Card style", comment: "Browse view option" })} options={CARD_LOOKS} icons={LOOK_ICONS} value={look} onChange={(look) => set({ look })} />
      <WrapNamesToggle value={wrap} onChange={(wrap) => set({ wrap })} />
      <div className="card-preview grid grid-cols-[max-content_minmax(170px,1fr)] items-start gap-4 max-[520px]:grid-cols-[max-content_minmax(150px,1fr)] max-[520px]:gap-2.5 max-[359px]:grid-cols-[minmax(0,1fr)] [&>:only-child]:col-span-full">
        <CardSample />
        <DetailChoice options={CARD_DETAILS} value={details} onChange={(details) => set({ details })} />
      </div>
    </div>
  );
}

/**
 * Settings' Library look: a small drawing of the library's top as its options have it: the banners (none, or short or
 * tall, at the top or under the search), the search bar (at the left or in the middle, small to large), the playlists'
 * tabs (along the top, or a panel at the side) and a row of cards.
 */
/** The Background section's choices in the preview, simply: the picture at its opacity, and a few bubbles, waves or blurred colours moving. */
function LookBackdrop() {
  const { settings } = useLauncher();
  const effect = backgroundMode(settings);
  const url = useBackgroundImage(effect === "picture" ? settings.libraryBackground : undefined);
  if (!url && effect === "off") return null;
  // The Opacity slider's, over all of it, as in the library (library-background.tsx).
  const strength = backgroundLevel(settings) / 3;
  return (
    <span className="look-backdrop pointer-events-none absolute inset-0 overflow-hidden" data-effect={effect} style={{ opacity: strength }}>
      {url && <img className="absolute inset-0 size-full object-cover" src={url} alt="" style={{ opacity: PICTURE_OPACITY }} />}
      {effect === "bubbles" && [0, 1, 2, 3, 4, 5, 6].map((n) => <span key={n} className="look-bubble" />)}
      {effect === "waves" && [0, 1, 2].map((n) => (
        <svg key={n} className="look-wave" viewBox="0 0 200 40" preserveAspectRatio="none">
          <path d="M0 14 C 25 10, 75 18, 100 14 C 125 10, 175 18, 200 14 L 200 26 C 175 30, 125 22, 100 26 C 75 30, 25 22, 0 26 Z" />
        </svg>
      ))}
      {effect === "game" && [0, 1, 2].map((n) => <span key={n} className="look-glow" />)}
    </span>
  );
}

function LibraryLookPreview() {
  const { view } = useLibraryView();
  // Blue: only what the open box changes (Banners, Search bar or Playlists); the rest grey.
  // While none is open, the one under the pointer.
  const one = useContext(OneOpen);
  const lit = one?.open ?? one?.hover;
  // Its slide dots down its right side, as the banners have them: the one showing in the middle, a tall one, and the
  // rest after it, the next fainter and the others faded away.
  const padGap = view.padding === 2 ? " mb-2.5" : view.padding === 1 ? " mb-[5px]" : "";
  const banner = view.continuePlaying && (
    <span
      className={`look-banner${view.tallBanner ? " tall h-14" : " h-9"} relative shrink-0 rounded-md transition-[margin,background-color] duration-[250ms]${padGap} ${
        lit === "banners" ? "bg-[color-mix(in_srgb,var(--accent)_45%,transparent)]" : "bg-[color-mix(in_srgb,var(--strong)_12%,transparent)]"
      }`}
    >
      <span className="look-dots absolute top-1/2 right-[5px]">
        {Array.from({ length: Number(view.bannerSlides) }, (_, i) => {
          const far = Math.min(3, i);
          return (
            <span
              key={i}
              className={`absolute top-0 right-0 w-[3px] rounded-full bg-[#0f172a]/75 [transform:translateY(calc(var(--y)-50%))] ${
                i === 0 ? "h-[7px]" : "h-[3px]"
              } ${far === 2 ? "opacity-35" : far >= 3 ? "opacity-0" : ""}`}
              data-current={i === 0 || undefined}
              data-far={far}
              style={{ "--y": `${i * 5 + (i ? 2 : 0)}px` } as CSSProperties}
            />
          );
        })}
      </span>
    </span>
  );
  const tabs = view.playlists === "top" && (
    <span className={`look-tabs flex gap-[5px]${view.searchAlign === "left" ? " flex-1 justify-center" : ""}`}>
      <span className={`on h-2 w-[26px] rounded transition-colors duration-[250ms] ${lit === "playlists" ? "bg-accent" : "bg-[color-mix(in_srgb,var(--strong)_24%,transparent)]"}`} />
      <span className={`h-2 w-[26px] rounded transition-colors duration-[250ms] ${lit === "playlists" ? "bg-[color-mix(in_srgb,var(--accent)_35%,transparent)]" : "bg-[color-mix(in_srgb,var(--strong)_12%,transparent)]"}`} />
      <span className={`h-2 w-[26px] rounded transition-colors duration-[250ms] ${lit === "playlists" ? "bg-[color-mix(in_srgb,var(--accent)_35%,transparent)]" : "bg-[color-mix(in_srgb,var(--strong)_12%,transparent)]"}`} />
    </span>
  );
  const search = (
    <span
      className={`look-search w-[38%] shrink-0 rounded transition-colors duration-[250ms] ${
        view.searchSize === 0 ? "h-[9px]" : view.searchSize === 2 ? "h-4" : "h-3"
      } ${lit === "search-bar" ? "bg-[color-mix(in_srgb,var(--accent)_55%,transparent)]" : "bg-[color-mix(in_srgb,var(--strong)_14%,transparent)]"}`}
    />
  );
  const tools = (
    <span className={`look-tools flex shrink-0 gap-1${view.searchAlign === "left" ? "" : " flex-1 justify-end"}`}>
      <span className="size-2.5 rounded-[3px] bg-[color-mix(in_srgb,var(--strong)_14%,transparent)]" />
      <span className="size-2.5 rounded-[3px] bg-[color-mix(in_srgb,var(--strong)_14%,transparent)]" />
    </span>
  );
  return (
    <div className="view-choice look-sample grid justify-self-stretch gap-1.5" aria-hidden="true">
      <span className="view-label shrink-0 justify-self-center text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase">
        <Trans comment="Above a sample card, showing how the options picked look">Preview</Trans>
      </span>
      <div className="look-preview relative flex h-[190px] gap-2 overflow-hidden rounded-[10px] border border-line bg-bg p-2.5" data-lit={lit ?? undefined} data-size={view.searchSize} data-padding={view.padding} data-side={view.playlists === "side" || undefined}>
        {view.layout !== "sidebar" && <LookBackdrop />}
        {view.playlists === "side" && (
          <span
            className={`look-panel relative w-14 shrink-0 rounded-md transition-colors duration-[250ms] ${
              lit === "playlists" ? "bg-[color-mix(in_srgb,var(--accent)_35%,transparent)]" : "bg-[color-mix(in_srgb,var(--strong)_8%,transparent)]"
            }`}
          />
        )}
        <span className="look-page relative flex min-w-0 flex-1 flex-col gap-2">
          {view.bannerPlace === "top" && banner}
          {view.searchAlign === "left" ? (
            <span className={`look-bar flex shrink-0 items-center gap-2 transition-[margin] duration-[250ms]${padGap}`}>
              {search}
              {tabs || <span className="look-gap flex-1" />}
              {tools}
            </span>
          ) : (
            <span className={`look-bar centred flex shrink-0 items-center gap-2 transition-[margin] duration-[250ms]${padGap}`}>
              <span className="look-start flex min-w-0 flex-1 overflow-hidden">{tabs}</span>
              {search}
              {tools}
            </span>
          )}
          {view.bannerPlace === "middle" && banner}
          {/* The List layout: a narrow sidebar full of games (an icon and a name each), the app picked open beside it; the Grid, cards. */}
          {view.layout === "sidebar" ? (
            <span className="look-list flex min-h-0 flex-1 gap-2">
              <span className="look-list-names flex min-h-0 w-[24%] shrink-0 flex-col gap-1 overflow-hidden">
                {Array.from({ length: 14 }, (_, n) => (
                  <span
                    key={n}
                    className={`flex h-[7px] shrink-0 items-center gap-1 before:h-[7px] before:w-[7px] before:shrink-0 before:rounded-[2px] before:transition-colors before:duration-[250ms] before:content-[''] after:h-[5px] after:flex-1 after:rounded-[2px] after:transition-colors after:duration-[250ms] after:content-[''] ${
                      lit === "layout"
                        ? "before:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] after:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)]"
                        : "before:bg-[color-mix(in_srgb,var(--strong)_10%,transparent)] after:bg-[color-mix(in_srgb,var(--strong)_10%,transparent)]"
                    } ${n % 3 === 1 ? "after:mr-[18%]" : n % 3 === 2 ? "after:mr-[34%]" : ""}`}
                  />
                ))}
              </span>
              <span className="look-list-page flex-1 rounded-md bg-[color-mix(in_srgb,var(--strong)_6%,transparent)]" />
            </span>
          ) : (
            <span className="look-cards grid min-h-0 flex-1 grid-cols-6 gap-1.5">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <span
                  key={n}
                  className={`rounded-[5px] transition-colors duration-[250ms] ${
                    lit === "layout" ? "bg-[color-mix(in_srgb,var(--accent)_40%,transparent)]" : "bg-[color-mix(in_srgb,var(--strong)_10%,transparent)]"
                  }`}
                />
              ))}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

/**
 * Settings' Library cards look preview: the library's own cards (LibraryTile, GameTile) in a grid with the library's own
 * class and style (libraryGridClass), at the library's size. Only to look at, with nothing to focus or press.
 */
function LibraryCardSample() {
  const { view } = useLibraryView();
  const launcher = useLauncher();
  const entries = useSampleEntries();
  // The library's own cards at the library's own size: as many as fit across the preview, the rest left out.
  const box = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(4);
  useEffect(() => {
    const area = box.current;
    const grid = area?.querySelector<HTMLElement>(".library-grid");
    if (!area || !grid) return;
    const measure = () => {
      const style = getComputedStyle(grid);
      const card = parseFloat(style.getPropertyValue("--card-min")) * (parseFloat(style.getPropertyValue("--card-scale")) || 1);
      const gap = parseFloat(style.columnGap) || 0;
      if (card > 0) setFits(Math.max(1, Math.floor((area.clientWidth + gap) / (card + gap))));
    };
    measure();
    // The preview's width, and the cards' (Card size's slider sets --card-scale without drawing them again).
    const sizes = new ResizeObserver(measure);
    sizes.observe(area);
    sizes.observe(grid);
    return () => sizes.disconnect();
  }, [entries, view.image]);
  if (!entries?.length) return null;
  // Cards side by side: one installed (made up, for this card alone), one not installed, and a real game with two of its
  // real ports, installed or not as they are here: one card with Combine same game on, else each port's own.
  const [installed, updating, port, other] = entries;
  const now = Date.now();
  const installs: Record<string, Install> = { [installed.id]: { version: installed.verified?.version ?? "1.0.0", releasedAt: installed.verified?.releasedAt ?? now, folder: "", executables: [] } };
  const catalog: Record<string, CatalogEntry> = { ...launcher.catalog, [installed.id]: installed };
  const game = port?.games[0];
  // The second card shows as not installed, even where this computer has it; the game's ports, as they are here.
  const shown = { ...launcher.installs, ...installs };
  if (updating) delete shown[updating.id];
  const combined = !!(view.byGame && game && other && other.games[0]?.id === game.id);
  const card = { image: view.image, size: view.size, names: view.names, marks: view.marks, installedMarks: view.installedMarks, details: view.details, action: () => null, onOpen: () => {} };
  const tiles = [
    <LibraryTile key="installed" entry={installed} nameOrder={view.nameOrder} inLibrary {...card} />,
    updating && <LibraryTile key="updating" entry={updating} nameOrder={view.nameOrder} inLibrary {...card} />,
    ...(combined && port && other && game
      ? [<GameTile key="game" stack={{ game, ports: [port, other] }} nameOrder={view.nameOrder} inLibrary={() => true} {...card} />]
      : [port, other].map((e) => e && <LibraryTile key={e.id} entry={e} nameOrder={view.nameOrder} inLibrary {...card} />)),
  ].filter(Boolean);
  const count = Math.min(tiles.length, fits);
  return (
    <div ref={box} className="view-choice card-sample library-card-sample pointer-events-none grid justify-items-center justify-self-stretch gap-1.5 overflow-hidden [container-type:inline-size]" aria-hidden="true">
      <span className="view-label shrink-0 justify-self-center text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase">
        <Trans comment="Above a sample card, showing how the options picked look">Preview</Trans>
      </span>
      <LauncherOverride value={{ ...launcher, installs: shown, jobs: {}, catalog }}>
        <div
          className={`${libraryGridClass(view)} m-0 grid w-max max-w-full justify-center p-0 text-start text-base leading-normal font-normal text-fg [grid-template-columns:repeat(var(--sample-cards,3),min(100cqw,calc(var(--card-min)*var(--card-scale,1))))]`}
          style={{ ...libraryGridStyle(view), "--sample-cards": count } as CSSProperties}
          inert
        >
          {tiles.slice(0, count)}
        </div>
      </LauncherOverride>
    </div>
  );
}

// Library cards an earlier copy of this file marked as under the pointer (for Card hover) go back to normal.
if (typeof document !== "undefined") document.querySelectorAll('.library-tile[data-focus="show"]').forEach((tile) => tile.removeAttribute("data-focus"));

/** The catalog's app for the sample card, kept while the launcher runs so it stays the same one each time the menu opens. */
let sampled: Entry | undefined;

/**
 * The app the sample cards show, Discover's and the library's the same one: the catalog's best rated, or offline, one
 * the launcher has. Undefined while it's asked for; null with none.
 */
/**
 * Four of the catalog's apps for Settings' sample cards: the one sampleEntry picks, one more with art, then two real ports
 * of one real game (the page's first game with two, else one asked for), or, with none found, one app with art.
 */
let sampledList: Entry[] | undefined;
function useSampleEntries() {
  const { client, config, catalog } = useLauncher();
  const [entries, setEntries] = useState<Entry[] | null | undefined>(sampledList);
  useEffect(() => {
    if (sampledList) return;
    let live = true;
    const hasArt = (e: Entry) => !!(e.libraryArt?.capsule || e.libraryArt?.header || e.artwork);
    const pick = (items: readonly Entry[], ports: Entry[]) => {
      const first = sampleEntry(items);
      if (!first) return [];
      const rest = items.filter((e) => e !== first && !ports.includes(e) && hasArt(e));
      return [first, ...rest.slice(0, 1), ...(ports.length >= 2 ? ports.slice(0, 2) : rest.slice(1, 2))];
    };
    // Two ports of one game: from the apps at hand, else asked for, game by game, of the first few games they play.
    const portsOf = (items: readonly Entry[]) => {
      const byGame = new Map<string, Entry[]>();
      for (const e of items) if (e.games[0] && hasArt(e)) byGame.set(e.games[0].id, [...(byGame.get(e.games[0].id) ?? []), e]);
      return [...byGame.values()].find((ports) => ports.length >= 2) ?? [];
    };
    const findPorts = async (items: readonly Entry[]) => {
      const found = portsOf(items);
      if (found.length) return found;
      const slugs = [...new Set(items.flatMap((e) => (e.games[0] ? [e.games[0].slug] : [])))].slice(0, 5);
      for (const slug of slugs) {
        const ports = await client.game(slug).then((d) => (d ? portsOf(d.entries) : []), () => []);
        if (ports.length) return ports;
      }
      return [];
    };
    const choose = async (items: readonly Entry[]) => pick(items, await findPorts(items));
    client.apps({ sort: "rating", os: catalogOs(config.os) }).then(
      async (page) => {
        sampledList = await choose(page.items);
        if (live) setEntries(sampledList);
      },
      async () => {
        const list = await choose(Object.values(catalog));
        if (live) setEntries(list);
      },
    );
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return entries;
}

function useSampleEntry() {
  const { client, config, catalog } = useLauncher();
  const [entry, setEntry] = useState<Entry | null | undefined>(sampled);
  useEffect(() => {
    if (sampled) return;
    let live = true;
    client.apps({ sort: "rating", os: catalogOs(config.os) }).then(
      (page) => {
        sampled = sampleEntry(page.items);
        if (live) setEntry(sampled ?? null);
      },
      () => live && setEntry(sampleEntry(Object.values(catalog)) ?? null),
    );
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return entry;
}

/**
 * A card as the options have it, since the page's own are out of sight: under Browse's banner, or not there at all in
 * Settings. Only to look at, with nothing to focus or press. Offline, one from the library; with none, no card.
 */
function CardSample() {
  const { consoleNames } = useLauncher();
  const { look, details, wrap, card } = useBrowseCards();
  const entry = useSampleEntry();
  if (entry === null) return null;
  return (
    <div className="view-choice card-sample pointer-events-none grid gap-1.5" aria-hidden="true">
      <span className="view-label shrink-0 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase">
        <Trans comment="Above a sample card, showing how the options picked look">Preview</Trans>
      </span>
      <div
        className={`entry-card ${look}${wrap ? " wrap-names" : ""} [zoom:0.8] max-[520px]:[zoom:0.62] [@media(max-height:720px)]:[zoom:0.62] ${
          look === "box" ? "w-[200px]" : "w-[300px] max-[520px]:w-[250px] max-[400px]:w-[200px]"
        }`}
      >
        <div className="card-open">
          {/* Any app can be New here, or its box would seem to do nothing. */}
          {entry ? (
            <EntryCardContent entry={{ ...entry, addedAt: Date.now() }} look={look} details={details} coverSources={card(entry).coverSources} consoleName={(tag) => (Object.hasOwn(consoleNames, tag) ? consoleNames[tag] : undefined)} />
          ) : (
            <span className="card-cover" />
          )}
        </div>
      </div>
    </div>
  );
}

/** Whether the cards' long names wrap onto more lines (issue 507), in the library's View menu and Browse's. */
function WrapNamesToggle({ value, onChange }: { value: boolean; onChange: (wrap: boolean) => void }) {
  return (
    <label className={viewToggleClass(value)}>
      <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <Trans comment="Library and Browse view option: a card's long name (and the line under it) goes onto more lines, rather than being cut short with … and scrolling on hover">Show long names on more lines</Trans>
    </label>
  );
}

/** A box for each detail cards can show, in the library's View menu and Browse's; `names` in place of Browse's words for some. */
/** `off`: its own boxes greyed and not to be changed; `children` (more rows, after them) stay as they are. */
function DetailChoice<D extends string>({ options, value, onChange, names, icons, title, titleIcon, noTitle, off, children }: { options: readonly D[]; value: readonly D[]; onChange: (details: D[]) => void; names?: Partial<Record<D, MessageDescriptor>>; icons?: Partial<Record<D, ReactNode>>; title?: string; titleIcon?: ReactNode; noTitle?: boolean; off?: boolean; children?: ReactNode }) {
  return (
    <div className="view-choice detail-list grid gap-0.5 rounded-lg p-2 in-[.view-options.sectioned]:m-0 in-[.view-options.sectioned]:bg-transparent in-[.view-options.sectioned]:px-2.5 in-[.view-options.sectioned]:py-2">
      {!noTitle && (
        <span className={`view-label${titleIcon ? " with-icon inline-flex items-center gap-1.5 [&>svg]:shrink-0" : ""} shrink-0 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase`}>
          {titleIcon}
          {title ?? <Trans comment="Above a box for each detail the cards can show">Show on cards</Trans>}
        </span>
      )}
      {/* Not a box of its own (app.css): only greys its rows out. */}
      <fieldset className="detail-options contents" disabled={off}>
      {options.map((detail) => {
        const checked = value.includes(detail);
        return (
          <label key={detail} className={viewToggleClass(checked, { detail: true })}>
            <input className={VIEW_SWITCH_CLASS} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked ? [...value, detail] : value.filter((d) => d !== detail))} />
            {icons?.[detail] ? (
              <span className={`toggle-text inline-flex min-w-0 items-center gap-[9px] transition-colors duration-180 [&>svg]:shrink-0 [&>svg]:text-current ${checked ? "text-strong" : "text-muted"}`}>
                {icons[detail]}
                {i18n._(names?.[detail] ?? DETAIL_NAMES[detail as unknown as CardDetail])}
              </span>
            ) : (
              i18n._(names?.[detail] ?? DETAIL_NAMES[detail as unknown as CardDetail])
            )}
          </label>
        );
      })}
      </fieldset>
      {children}
    </div>
  );
}
/** A library card's line under its name is the other name, the app's or its game's, not always the game and console. */
/** An icon before each of Card details' names, a hint of what it shows. */
const LIBRARY_DETAIL_ICONS: Partial<Record<LibraryDetail, ReactNode>> = {
  icon: <AppWindow size={14} aria-hidden="true" />,
  subtitle: <AlignLeft size={14} aria-hidden="true" />,
  kinds: <Tag size={14} aria-hidden="true" />,
  rating: <ThumbsUp size={14} aria-hidden="true" />,
  updated: <CalendarClock size={14} aria-hidden="true" />,
  version: <Hash size={14} aria-hidden="true" />,
  update: <RefreshCw size={14} aria-hidden="true" />,
  platforms: <Monitor size={14} aria-hidden="true" />,
  ai: <Bot size={14} aria-hidden="true" />,
};
const LIBRARY_DETAIL_NAMES: Partial<Record<LibraryDetail, MessageDescriptor>> = {
  subtitle: msg({ message: "Name underneath", comment: "Library card detail: the other name (the app's or the game's) under the large one" }),
  version: msg({ message: "Installed version", comment: "Library card detail: the version installed on this computer, always shown under the name" }),
  update: msg({ message: "Update available", comment: "Library card detail: the newer version there is to update to, on a line under the name" }),
};
const LOOK_ICONS: Record<CardLook, ReactNode> = { box: <RectangleVertical size={15} aria-hidden="true" />, wide: <RectangleHorizontal size={15} aria-hidden="true" /> };

/**
 * A card's box art or icon, at about the size it shows (cardSources: a resized copy, else SteamGridDB's thumbnail,
 * else the picture itself); the next picture when one doesn't load, then the placeholder.
 */
export function CardArt({ entry, image, sizes = artSizes(image, "medium"), className }: { entry: Pick<Entry, "projectName" | "libraryArt" | "artwork">; image: Exclude<CardImage, "cover">; sizes?: string; className?: string }) {
  const tries = artFor(entry, image).flatMap((art) => cardSources(art.src, sizes).map((source) => ({ ...source, fit: art.fit, art: art.src })));
  const key = tries.map((a) => a.src).join(" ");
  const [failed, setFailed] = useState({ key, count: 0 });
  const art = tries[failed.key === key ? failed.count : 0];
  const name = entry.projectName;
  if (!art)
    return (
      <div className={`card-art placeholder relative grid size-full place-items-center overflow-hidden bg-field text-muted${className ? ` ${className}` : ""}`} data-fit="none">
        <Gamepad2 size={44} strokeWidth={1} />
      </div>
    );
  return (
    <div className={`card-art ${art.fit} relative grid size-full place-items-center overflow-hidden text-muted${art.fit === "icon" ? " bg-field" : ""}${className ? ` ${className}` : ""}`} data-fit={art.fit}>
      {art.fit === "letterbox" && (
        <img
          className="card-art-blur absolute inset-0 block size-full scale-[1.2] object-cover opacity-50 blur-[16px] saturate-[1.2]"
          src={blurSource(art.art)}
          alt=""
          aria-hidden="true"
          {...imageLoading({ src: blurSource(art.art) })}
        />
      )}
      <img
        key={art.src}
        className={
          art.fit === "fill"
            ? "block size-full object-cover"
            : art.fit === "icon"
              ? "block size-[58%] object-contain [filter:drop-shadow(0_6px_10px_#0004)] in-[.layout-grid.image-icon_.library-tile]:size-full in-[.layout-grid.image-icon_.library-tile]:min-h-0 in-[.layout-grid.image-icon_.library-tile]:filter-none"
              : "relative block size-full object-contain"
        }
        src={art.src}
        srcSet={art.srcSet}
        sizes={art.sizes}
        alt={image === "box" ? t`${name} box art` : t`${name} icon`}
        {...imageLoading(art)}
        onError={() => setFailed((f) => ({ key, count: (f.key === key ? f.count : 0) + 1 }))}
      />
    </div>
  );
}
