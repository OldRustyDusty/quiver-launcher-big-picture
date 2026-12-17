/**
 * Settings, a page like Downloads: its sections down the left and the one
 * picked beside them, as in Steam's. In a narrow window (a small window, or a
 * large interface size) the list is the page, and a section opens on its own
 * with a way back to the list; Back from a section goes to the list first.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from "react";
import { AlertTriangle, ChevronDown, MonitorCog, Sun, Moon, Tv, MonitorOff, GalleryHorizontal, StepForward, ChevronsRight, FastForward, PackagePlus, Volume2, ListCollapse, Columns3, Plug, Mouse, PanelBottom, Maximize, Palette, Keyboard, ListRestart, RotateCcw, Save, ChevronsDownUp, ChevronsUpDown, AppWindow, ArchiveRestore, Compass, MonitorSmartphone, Music, SlidersHorizontal, ArrowLeft, ArrowRight, ChevronRight, Clock, Cloud, Disc3, Folder, FolderInput, FolderOpen, Gamepad2, HardDrive, Library, Monitor, RefreshCw, Search, Settings as SettingsIcon, X, Rows3 } from "lucide-react";
import { msg, plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n, LANGUAGES, type Language } from "@quiverlauncher/i18n";
import { Button, Dialog as AskDialog, Field, Panel } from "@quiverlauncher/ui/controls";
import { groupMode, play, sound, SLOTS, SOUND_GROUPS, SOUND_NAMES, type GroupMode, type SoundGroup, type SoundLevel, type SoundName, type SoundSlot } from "./ui-sound";
import { OPTION_HOVER } from "./select-picker";
import { Maximize2, MousePointer2, MousePointerClick, ArrowUpFromLine, MoveHorizontal, Layers, ChevronsUp, ChevronsDown, Wind, Zap, Waves, AudioWaveform, RectangleVertical, VolumeX, Volume1 } from "lucide-react";
import { FaSteam } from "react-icons/fa6";
import type { MessageDescriptor } from "@lingui/core";
import { appsFolderRows, appsFolders as listAppsFolders, consoleHome, folderClash, parentOf, placedApps, samePath, useLauncher, type AppsFolder as AppsFolderRow, type MissingFolderRow, type Settings, type StaysReason } from "./store";
import { WHEEL_SPEEDS, pageArea } from "./spatial";
import { native, type AppsMoving, type MovingApp, type WebviewCacheStatus } from "./native";
import { sizeLabel } from "./downloads";
import { BUILT_IN_MUSIC, BUILT_IN_MUSIC_NAME, DEFAULT_MUSIC_VOLUME, musicProblem, watchMusicProblem } from "./music";
import { BrowseCardOptions, PlatformChoice, ViewOptions } from "./library-view";
import { DiscoverRowOptions } from "./discover-rows-ui";
import { Snapshots } from "./recovery";
import { FindOldLibrary } from "./old-library";
import { TagSettings } from "./tag-settings";
import { BindingSettings, ControlSettings } from "./controls";
import { OwnLauncherSetting, WindowsRunnerSetting } from "./launch-options";
import { PortableDefaultSetting } from "./app-files";
import { UpdateSettings } from "./update";
import { AppUpdatesSetting } from "./app-updates";
import { GithubTokenSetting } from "./github-token";
import { GitlabTokenSetting } from "./gitlab-token";
import { RepositoryTokens } from "./repository-tokens";
import { TelemetrySetting } from "./telemetry-ui";
import { savesOn, savesOnComputer } from "./saves";
import { CloudSavesSettings } from "./cloud-saves-page";
import { CacheSettingsSection } from "./cache-page";
import { SyncFolderSettings } from "./sync-folder-page";
import { CustomGames } from "./custom-games";
import { ConsoleFolders } from "./console-folders";
import type { Theme } from "./theme";
import type { Entry } from "@quiverlauncher/api";
import { INTERFACE_SIZES, boxZoom } from "./zoom";
import { GameCopySettings } from "./own-copy-settings";
import { foldersOn, shortcutsOn, useConsolePicks } from "./detail";
import { filterSettings, highlightMatches } from "./settings-search";
import { OptionText, SettingsDivider, SettingsGroup, SettingsHeading } from "./settings-heading";
import { dropOwn, forLayout, hasOwn, ownAllowed, savePart, type OwnPart } from "./layout-settings";
import type { Layout } from "./view";
import { ArrowLeftRight, Globe, LayoutGrid, List } from "lucide-react";
import { TopBarSettings } from "./top-bar-buttons";

type Section = "general" | "look" | "apps" | "controllers" | "updates" | "advanced";
// Names put in the language when shown, not here, where the module loads before any is picked.
const SECTIONS: [Section, MessageDescriptor, ReactNode][] = [
  ["general", msg`General`, <Monitor size={17} />],
  ["look", msg({ message: "UI", comment: "Settings section: how Quiver looks: its interface, the top bar, the library's look and the cards' looks" }), <Palette size={17} />],
  ["apps", msg({ message: "Apps", comment: "Settings section: where apps install, Windows apps, game copies, cloud saves and the download cache" }), <FolderOpen size={17} />],
  ["controllers", msg({ message: "Navigation", comment: "Settings section in the side list: controllers, mouse and scrolling, keys" }), <Gamepad2 size={17} />],
  ["updates", msg({ message: "Quiver App", comment: "Settings section: Quiver Launcher itself: its and the apps' updates, bringing a library back from Quiver Launcher 3 or a backup, and setup again" }), <RefreshCw size={17} />],
  ["advanced", msg({ message: "Integration", comment: "Settings section: connecting Quiver to other services, such as GitHub, GitLab and other hosts' tokens" }), <Plug size={17} />],
];
/** The narrowest window, in CSS pixels at the interface size, the list fits beside a section in. */
const SIDE_BY_SIDE_WIDTH = 720;

const SETTINGS_SWITCH_CLASS =
  "m-0 h-5 w-9 flex-none cursor-pointer appearance-none rounded-full bg-line-strong bg-[image:radial-gradient(circle,#fff_6px,transparent_6.5px)] bg-size-[20px_20px] bg-left bg-no-repeat transition-[background-position,background-color] duration-150 ease-in-out checked:bg-[color-mix(in_srgb,var(--accent)_85%,#000)] checked:bg-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45";

function settingsToggleClass(checked: boolean, opts?: { disabled?: boolean; dependent?: boolean }) {
  const base =
    "toggle box-border ml-5 -mr-3 flex min-h-12 max-w-none flex-row-reverse flex-nowrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-3 py-0 text-[14px] font-[550] transition-[background-color,color] duration-180 [.settings-section_.settings-section>&]:-ml-3 [.toggle+&]:-mt-3 [.ql-field+&]:-mt-3";
  const dep = opts?.dependent ? " settings-dependent [&>.option-text]:ml-5" : "";
  if (opts?.disabled) {
    return `${base}${dep} cursor-not-allowed opacity-40 grayscale hover:bg-transparent`;
  }
  const tone = checked
    ? 'cursor-pointer text-[color-mix(in_srgb,var(--text-2)_50%,#fff)] hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [[data-theme="light"]_&]:text-fg [[data-theme="light"]_&]:hover:text-strong'
    : 'cursor-pointer text-[color-mix(in_srgb,var(--text-2)_66%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [&_.option-description]:text-[color-mix(in_srgb,var(--muted)_76%,transparent)] hover:[&_.option-description]:text-muted [[data-theme="light"]_&]:text-[color-mix(in_srgb,var(--text-2)_70%,transparent)] [[data-theme="light"]_&]:hover:text-strong [[data-theme="light"]_&_.option-description]:text-[color-mix(in_srgb,var(--muted)_85%,transparent)]';
  return `${base}${dep} ${tone}`;
}

const SETTINGS_FIELD_CLASS =
  'box-border ml-5 -mr-3 flex min-h-12 max-w-none cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-3 py-0 text-[14px] text-text-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [[data-theme="light"]_&]:hover:text-strong [.settings-section_.settings-section>&]:-ml-3 [.toggle+&]:-mt-3 [.ql-field+&]:-mt-3 [&>.ql-field-label]:text-[14px] [&>.ql-field-label]:font-[550] [&>.ql-field-label]:text-inherit [&>select]:w-auto [&>select]:min-w-0 [&>select]:max-w-full [&>select]:flex-[0_1_220px] [&>select]:cursor-pointer [&>select]:transition-[background-color,color] [&>select]:duration-200 [&>select]:hover:border-line [&[data-on-control]>select]:bg-[color-mix(in_srgb,var(--accent)_5%,var(--field))] [&>.ql-field-hint]:basis-full [&>.ql-field-error]:basis-full';

const SETTINGS_SECTION_CLASS =
  "settings-section -mx-[min(18px,var(--gutter))] -mt-[7px] grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border-t-0 bg-strong/[0.046] p-[18px] pt-[25px] transition-[background-color] duration-180 motion-reduce:transition-none data-[folded=true]:mt-0 data-[folded=true]:pt-[18px] data-[folded=true]:not-data-[side-open]:bg-transparent data-[side-open]:bg-strong/[0.092] in-[.settings-results]:m-0 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 in-[[data-side-mode]]:mx-[-18px] in-[[data-side-mode]]:my-0 in-[[data-side-mode]]:px-[18px] in-[[data-side-mode]]:py-3 in-[[data-side-mode]]:not-data-[side-open]:hidden! in-[[data-side-mode]]:data-[side-open]:col-start-2 in-[[data-side-mode]]:data-[side-open]:row-start-1 in-[[data-side-mode]]:data-[side-open]:content-start in-[[data-side-mode]]:data-[side-open]:[&>h3]:hidden! in-[[data-side-closing]]:data-[side-open]:bg-transparent in-[[data-side-closing]]:data-[side-open]:[&>:not(h3)]:opacity-0 in-[[data-side-closing]]:data-[side-open]:[&>:not(h3)]:transition-opacity in-[[data-side-closing]]:data-[side-open]:[&>:not(h3)]:duration-180 in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:relative in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:top-0 in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:left-[calc(-1*var(--side-pull,0px))] in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:col-start-1 in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:transition-opacity in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:delay-[80ms] in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:duration-180 motion-reduce:in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:transition-none [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden [&:not([data-folded='true'])>h3+*]:mt-3 in-[[data-side-mode]]:data-[side-open]:[&>h3+*]:mt-0 [&>:not(h3,.settings-group-title,.settings-divider,.toggle,.ql-field,.home-choice)]:ml-8 [&_.settings-section>:not(h3)]:ml-0 [&>button]:justify-self-start";

const HOME_CHOICE_CLASS = "view-options home-choice mr-[-12px] ml-5 grid w-auto max-w-none gap-1.5 px-3 py-0";
const HOME_CHOICE_ROW_CLASS =
  "view-choice -mx-2 flex min-h-12 items-center justify-between gap-4 rounded-lg px-2 py-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] max-[520px]:flex-wrap max-[520px]:gap-y-1.5";
const HOME_CHOICE_LABEL_CLASS = "view-label text-[14px] font-[550] tracking-normal normal-case text-inherit";
const HOME_SEGMENTED_CLASS =
  "segmented relative isolate inline-flex flex-none gap-0.5 rounded-lg bg-field p-[3px] max-[520px]:min-w-0 max-[520px]:max-w-full max-[520px]:flex-[0_1_auto] max-[520px]:flex-wrap";
const HOME_SEG_BTN_CLASS =
  "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-transparent px-2.5 py-[5px] text-[12.5px] font-medium whitespace-nowrap text-text-2 transition-[background-color,color] duration-180 hover:text-strong aria-[pressed=false]:hover:bg-[color-mix(in_srgb,var(--strong)_8%,transparent)] aria-[pressed=false]:hover:[&>svg]:text-text-2 aria-pressed:bg-[var(--segment-on)] aria-pressed:text-strong aria-pressed:shadow-[0_1px_3px_var(--card-shadow),inset_0_0_0_1px_var(--line-strong)] aria-pressed:[&>svg]:text-accent in-[[data-glide]]:aria-pressed:bg-transparent in-[[data-glide]]:aria-pressed:shadow-none disabled:cursor-not-allowed max-[520px]:min-w-0 max-[520px]:px-1.5 max-[520px]:whitespace-normal [&>svg]:shrink-0 [&>svg]:text-muted [&>svg]:transition-colors [&>svg]:duration-180";

const SETTINGS_RANGE_CLASS =
  "m-0 h-1 cursor-pointer appearance-none rounded-full border-0 bg-[linear-gradient(to_right,color-mix(in_srgb,var(--accent)_70%,white)_var(--fill,50%),color-mix(in_srgb,var(--strong)_16%,transparent)_var(--fill,50%))] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

/** Whether the list and a section fit side by side. */
function useSideBySide() {
  const { config, settings } = useLauncher();
  // The interface size zooms the page by its scale.
  const scale = settings.scale ?? 1;
  const [wide, setWide] = useState(() => window.innerWidth / scale >= SIDE_BY_SIDE_WIDTH);
  useEffect(() => {
    const check = () => setWide(window.innerWidth / scale >= SIDE_BY_SIDE_WIDTH);
    check();
    window.addEventListener("resize", check, { passive: true });
    return () => window.removeEventListener("resize", check);
  }, [scale]);
  return wide && config.os !== "android" && config.os !== "ios";
}

/** `onRunSetup` opens the first start's setup (setup.tsx) again, from General. `start`: a section to open on. */
export function SettingsPage({
  back: _back,
  onBack: _onBack,
  onRunSetup,
  onOpen,
  start,
  anchor,
}: {
  back: string;
  onBack: () => void;
  onRunSetup: () => void;
  /** An app's page, from the download cache's selected titles. */
  onOpen: (entry: Entry) => void;
  /** "copies", "cloud": Apps, at its Game copies or App cloud saves. */
  start?: Section | "copies" | "cloud" | "app-updates";
  /** A part of the section to show: "v3", bringing over a Quiver Launcher 3 library (the library's banner); "top-bar", General's Top Bar (the top bar's menu). */
  anchor?: "v3" | "top-bar" | "rows";
}) {
  const sideBySide = useSideBySide();
  // Cloud saves are for computers, riding on save backups.
  const sections = SECTIONS;
  // Side by side, General shows until another is picked; narrow, the list does. Game copies and cloud saves are parts of Apps folder.
  const [picked, setPicked] = useState<Section | null>(start === "copies" || start === "cloud" || start === "app-updates" ? "apps" : (start ?? null));
  const section = picked ?? (sideBySide ? "general" : null);
  const label = sections.find(([key]) => key === section)?.[1];
  const name = label && i18n._(label);
  const backLink = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const left = useRef<Section | null>(null);
  // The search (settings-search.ts): every section at once, what doesn't match hidden.
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const searching = typed !== "";
  const field = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  // The sections something matched in; null until the first look.
  const [found, setFound] = useState<string[] | null>(null);
  useLayoutEffect(() => {
    const root = results.current;
    if (!searching || !root) {
      setFound(null);
      highlightMatches(document.body, "");
      return;
    }
    // Again as a section's settings come in or change (a token's limits, the cache's size…).
    let frame = 0;
    const look = () => {
      frame = 0;
      const now = filterSettings(root, query);
      setFound((was) => (was && was.join() === now.join() ? was : now));
      highlightMatches(root, query);
    };
    look();
    const watch = new MutationObserver(() => void (frame ||= requestAnimationFrame(look)));
    watch.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [searching, query]);
  useEffect(() => () => highlightMatches(document.body, ""), []);
  // Ctrl+F (⌘F) goes to the search, from anywhere on the page; Escape, or a controller's Back, empties it before it leaves the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"], .menu.floating')) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (!sideBySide) setPicked(null);
        requestAnimationFrame(() => {
          field.current?.focus();
          field.current?.select();
        });
      } else if (e.key === "Escape" && searching) {
        e.stopImmediatePropagation();
        e.preventDefault();
        setQuery("");
        field.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sideBySide, searching]);
  // Narrow, Escape or a controller's Back leaves the section for the list, ahead of the page's own Back; a dialog over the page takes it instead.
  useEffect(() => {
    if (sideBySide || !picked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[role="dialog"]')) return;
      e.stopImmediatePropagation();
      setPicked(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sideBySide, picked]);
  // Narrow, the focus follows: onto the way back in a section, and onto the section left on the way back to the list.
  useEffect(() => {
    if (sideBySide) return;
    pageArea().scrollTo(0, 0);
    if (picked) backLink.current?.focus({ preventScroll: true });
    else if (left.current) list.current?.querySelector<HTMLElement>(`[data-section="${left.current}"]`)?.focus({ preventScroll: true });
    left.current = picked;
  }, [sideBySide, picked]);
  // Another section's settings come in as it opens, as a screen's cards do (motion.ts); the list of sections stays put.
  const page = useRef<HTMLElement>(null);
  const folding = useFolding(page);
  // The pointer on a setting's dropdown itself, not just its row (app.css lights the one or the other): a label's
  // :hover reaches the control it names, so CSS alone can't tell them apart.
  useEffect(() => {
    const root = page.current;
    if (!root) return;
    let marked: Element | null = null;
    const over = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const row = target?.closest("select") ? target.closest(".ql-field") : null;
      if (row === marked) return;
      marked?.removeAttribute("data-on-control");
      row?.setAttribute("data-on-control", "");
      marked = row;
    };
    const out = () => (marked?.removeAttribute("data-on-control"), (marked = null));
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerleave", out);
    return () => {
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerleave", out);
    };
  }, []);
  // Another section picked shows at once, its pane fading in (app.css's settings-pane-in, the pane new for each section).
  const pick = (key: Section) => setPicked(key);
  // The new section's parts put folded or open as it shows, at once: their own fades (app.css) left out while it does,
  // so the page's one fade is all that plays.
  useLayoutEffect(() => {
    const root = page.current;
    if (!root) return;
    root.setAttribute("data-switching", "");
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => root.removeAttribute("data-switching"))));
    return () => cancelAnimationFrame(frame);
  }, [section]);
  return (
    <section
      ref={page}
      className="settings-page mx-auto flex w-[min(100%,1160px)] flex-col gap-5 px-[var(--gutter)] pt-5 data-[three-col]:w-[min(100%,1440px)]"
      aria-label={t`Settings`}
      data-side-by-side={sideBySide || undefined}
    >
      {/* No link back to the page under Settings (the top bar's tabs, Escape and Back leave it); narrow, one back to the list from a section. */}
      {!sideBySide && section && (
        <button
          ref={backLink}
          className="back-link inline-flex items-center gap-1.5 self-start rounded-lg px-2 py-1 text-[13px] font-medium text-muted transition-colors hover:bg-field hover:text-strong"
          onClick={() => setPicked(null)}
        >
          <ArrowLeft size={15} /> <Trans>Settings</Trans>
        </button>
      )}
      {/* No heading shown over the page: its search is above the sections' list. Narrow, a section opened has its name. The page's one h1 is there either way, for screen readers (DESIGN.md's One Heading Rule). */}
      {!sideBySide && section ? (
        <h1 className="m-0 -mt-3 -mb-1 text-[26px] font-semibold tracking-tight text-strong">{name}</h1>
      ) : (
        <h1 className="sr-only">{t`Settings`}</h1>
      )}
      <div
        className={
          sideBySide
            ? "settings-columns ml-0 -mb-10 flex items-start gap-10 [&[data-focus-side='list']>.settings-pane]:opacity-70 [&[data-focus-side='page']>.settings-side]:opacity-70"
            : "settings-columns ml-0 flex flex-col items-stretch gap-4"
        }
      >
        {(sideBySide || !section) && (
          <div
            className={
              sideBySide
                ? "settings-side sticky top-5 grid w-[250px] shrink-0 content-start gap-3 transition-opacity duration-200"
                : "settings-side static grid w-full flex-1 content-start gap-3"
            }
          >
            <label className="search settings-search flex min-w-0 max-w-none items-center gap-2 rounded-lg border border-line bg-field px-3 py-2 text-fg transition-[border-color,box-shadow] focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
              <Search size={17} className="shrink-0 text-muted" aria-hidden="true" />
              <input
                ref={field}
                className="min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted"
                type="text"
                aria-label={t`Search settings`}
                placeholder={t`Search settings`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="search-clear grid h-5 w-5 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-field-hover hover:text-strong"
                  aria-label={t`Clear search`}
                  onClick={() => (setQuery(""), field.current?.focus())}
                >
                  <X size={14} />
                </button>
              )}
            </label>
            {/* Searching, the sections something matched in, each a way to its part of the results; narrow, the results are the page. */}
            {(sideBySide || !searching) && (
              <nav
                ref={list}
                className={
                  sideBySide
                    ? "settings-nav static grid gap-1"
                    : "settings-nav static grid flex-1 gap-0 divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel"
                }
                aria-label={t`Settings sections`}
              >
                {sections
                  .filter(([key]) => !searching || !found || found.includes(key))
                  .map(([key, label, icon]) => (
                    <button
                      key={key}
                      data-section={key}
                      aria-current={!searching && key === section ? "page" : undefined}
                      className={
                        sideBySide
                          ? "relative flex items-center gap-3.5 rounded-[10px] bg-transparent px-4 py-[13px] text-left text-[15px] font-medium text-text-3 transition-[background-color,color] duration-180 hover:bg-field hover:text-strong aria-[current=page]:[anchor-name:--settings-picked] aria-[current=page]:bg-field aria-[current=page]:pr-12 aria-[current=page]:text-strong aria-[current=page]:shadow-none after:absolute after:top-1/2 after:left-[5px] after:h-[22px] after:w-[3px] after:-translate-y-1/2 after:scale-y-0 after:rounded-[3px] after:bg-accent after:opacity-0 after:transition-[transform,opacity] after:duration-180 after:content-[''] aria-[current=page]:after:scale-y-100 aria-[current=page]:after:opacity-100 [&>svg:first-child]:h-5 [&>svg:first-child]:w-5 [&>svg:first-child]:shrink-0 [&>svg:first-child]:text-muted aria-[current=page]:[&>svg:first-child]:text-accent"
                          : "flex items-center gap-3 rounded-none bg-transparent px-4 py-[15px] text-left text-[14px] font-medium text-text-2 transition-colors hover:bg-field hover:text-strong [&>svg:first-child]:shrink-0 [&>svg:first-child]:text-muted"
                      }
                      // A double-click on the picked section folds all its parts away, or opens them all (as its button at the end does).
                      onDoubleClick={sideBySide && !searching && key === section ? () => folding.foldAll(!folding.allShut) : undefined}
                      onClick={() =>
                        (sound("settingsNav"), searching)
                          ? results.current?.querySelector(`.settings-search-group[data-section="${key}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" })
                          : pick(key)
                      }
                    >
                      {icon}
                      <span>{i18n._(label)}</span>
                      {!sideBySide && <ChevronRight size={16} className="settings-nav-more ml-auto text-muted" aria-hidden="true" />}
                    </button>
                  ))}
                {/* At the picked section's right edge (app.css): all its parts folded away, or all open. */}
                {sideBySide && !searching && section && (
                  <button
                    type="button"
                    className="settings-fold-all absolute [position-anchor:--settings-picked] [top:anchor(top)] [right:anchor(right)] [bottom:anchor(bottom)] mx-1.5 my-auto grid h-[30px] w-[30px] place-items-center rounded-md p-0 text-muted transition-colors hover:bg-accent/18 hover:text-strong in-[[data-three-col]]:hidden"
                    // For a mouse, over its section's row: the d-pad and Tab fold each part by its heading instead.
                    tabIndex={-1}
                    aria-label={folding.allShut ? t`Expand all` : t`Collapse all`}
                    title={folding.allShut ? t`Expand all` : t`Collapse all`}
                    onClick={() => folding.foldAll(!folding.allShut)}
                  >
                    {folding.allShut ? <ChevronsUpDown size={16} aria-hidden="true" /> : <ChevronsDownUp size={16} aria-hidden="true" />}
                  </button>
                )}
              </nav>
            )}
          </div>
        )}
        {searching ? (
          <div
            ref={results}
            className={`settings-pane settings-results grid min-w-0 max-w-[760px] flex-1 content-start gap-9 text-text-3 transition-opacity duration-200${sideBySide ? " pb-10" : ""}`}
            role="region"
            aria-label={t`Search results`}
          >
            {sections.map(([key, label]) => (
              <div key={key} className="settings-search-group grid min-w-0 content-start gap-3.5 [&>:not(h2,[data-search-hidden])~:is(.toggle,.ql-field)]:pt-3 [&>:not(h2,[data-search-hidden])~:is(.settings-section,.controls)]:pt-3.5" data-section={key}>
                <h2 className="m-0 text-[22px] font-semibold tracking-tight text-strong">{i18n._(label)}</h2>
                <SectionBody section={key} onRunSetup={onRunSetup} onOpen={onOpen} />
              </div>
            ))}
            {found?.length === 0 && (
              <p className="settings-no-match m-0 py-4 text-[14px] text-muted" role="status">
                <Trans>No settings match “{typed}”.</Trans>
              </p>
            )}
          </div>
        ) : (
          section && (
            <div
              key={section}
              className={`settings-pane grid min-w-0 max-w-[760px] flex-1 content-start gap-3.5 text-text-3 transition-opacity duration-200 in-[[data-side-by-side]]:animate-[settings-pane-in_0.16s_ease-out] motion-reduce:animate-none data-[side-mode]:relative data-[side-mode]:max-w-none data-[side-mode]:grid-cols-[minmax(max-content,300px)_minmax(320px,var(--side-max,600px))] data-[side-mode]:items-start data-[side-mode]:justify-start data-[side-mode]:gap-x-9 data-[side-mode]:[&>:not([data-side-open])]:col-start-1 data-[side-mode]:[&>:not(.settings-section)]:max-w-[380px] [&_select]:min-w-0 [&_select]:max-w-full [&_.settings-section[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden data-[side-mode]:[&>.settings-section[data-folded='true']:not([data-side-open])]:hidden${sideBySide ? " pb-10" : ""}`}
              role="region"
              aria-label={name}
            >
              {/* No heading repeating the section's name, picked in the list beside it: its first heading is its own (General, or its first part's). */}
              <SectionBody section={section} v3={anchor === "v3"} topBar={anchor === "top-bar"} rows={anchor === "rows"} part={start === "copies" || start === "cloud" || start === "app-updates" ? start : undefined} onRunSetup={onRunSetup} onOpen={onOpen} />
            </div>
          )
        )}
      </div>
    </section>
  );
}

/**
 * Apps folder's Game copies: the folders the player keeps their ROMs and disc images in, on a computer (a phone keeps
 * an app's files to itself). `shown`: opened for it (Game copies' banner), so scrolled to.
 */
function GameCopiesPart({ shown }: { shown?: boolean }) {
  const { config } = useLauncher();
  const part = useRef<HTMLElement>(null);
  useEffect(() => {
    if (shown) part.current?.scrollIntoView({ block: "start" });
  }, [shown]);
  if (!foldersOn(config.os)) return null;
  return (
    <SubSection ref={part} icon={<Disc3 size={17} aria-hidden="true" />} title={t`Game copies`}
      summary={t({ message: "Manage your game files", comment: "Settings: short description under the Game copies heading" })}
      details={t({ message: "When an app needs your own copy of a game, like a ROM or a disc image, Quiver looks for it in these folders, and nowhere else.", comment: "Settings: description under the Game copies heading, while it's open" })}
    >
      <GameCopySettings />
    </SubSection>
  );
}

/**
 * Apps folder's App cloud saves: backups of saves kept with the player's account, and a folder of their own they're
 * kept in too; where saves are backed up (a computer). `shown`: opened for it (the full cloud's prompt), so scrolled to.
 */
function CloudSavesPart({ shown }: { shown?: boolean }) {
  const { config } = useLauncher();
  const part = useRef<HTMLElement>(null);
  useEffect(() => {
    if (shown) part.current?.scrollIntoView({ block: "start" });
  }, [shown]);
  if (!savesOn(config.os)) return null;
  return (
    <SubSection ref={part} icon={<Save size={17} aria-hidden="true" />} title={t({ message: "Saves", comment: "Heading in Settings → Apps: where apps' save backups are also kept: with the player's account (Cloud saves), and a sync folder of their own" })}
      summary={t({ message: "Back up and sync your saves", comment: "Settings: short description under the Saves heading" })}
      details={
        savesOnComputer(config.os)
          ? t({ message: "Besides this computer, Quiver can keep your apps' save backups with your Quiver account and in a folder of your own, so they follow you to your other computers.", comment: "Settings: description under the Saves heading, while it's open" })
          : t({ message: "Besides this device, Quiver can keep your apps' save backups with your Quiver account, so you get them back after a reinstall or on another Android device.", comment: "Settings on Android: description under the Saves heading, while it's open" })
      }
    >
      {/* Its places, each a group under its title, as Interface's: Cloud saves, Sync folder (not on Android), and the apps given settings of their own. */}
      <SettingsGroup icon={<Cloud size={16} aria-hidden="true" />} title={<Trans>Cloud saves</Trans>} />
      <p className="muted m-0 text-[13px] text-muted">
        {config.os === "android"
          ? t({ message: "While you're signed in, backups of your saves are kept with your Quiver account too, so they follow you to another device. See how much space they use.", comment: "Settings on Android: description under the Cloud saves heading, while it's open" })
          : t({ message: "While you're signed in, backups of your saves are kept with your Quiver account too, so they follow you to another computer. See how much space they use.", comment: "Settings: description under the Cloud saves heading, while it's open" })}
      </p>
      <CloudSavesSettings />
      {savesOnComputer(config.os) && <SyncFolderSettings />}
      <CustomGames />
    </SubSection>
  );
}

/** Apps' App updates (app-updates.tsx). `shown`: opened for it (App updates' banner), so scrolled to. */
function AppUpdatesPart({ shown }: { shown?: boolean }) {
  // Found once drawn: no wrapper round it, which would take it out of the pane's own parts (app.css).
  useEffect(() => {
    if (shown) document.querySelector(".settings-pane .app-updates")?.scrollIntoView({ block: "start" });
  }, [shown]);
  return <AppUpdatesSetting />;
}

/** A part of a section: its heading, with its icon, over its settings (which it folds away, settings-page.tsx's useFolding). */
/** Mouse wheel speed's choices' icons: slower to faster. */
const WHEEL_ICONS: Record<(typeof WHEEL_SPEEDS)[number], ReactNode> = {
  1: <Mouse size={15} aria-hidden="true" />,
  2: <ChevronRight size={15} aria-hidden="true" />,
  3: <ChevronsRight size={15} aria-hidden="true" />,
  5: <FastForward size={15} aria-hidden="true" />,
};

/** Settings → Controllers → Controls: the mouse wheel's speed and smooth scrolling. */
/**
 * A part's settings as edited: the global ones, or a layout's own (layout-settings.ts). `s` is what the part's
 * controls show, `set` saves a change to it for the one picked; a layout with none of its own yet shows the global ones.
 */
type PartEdit = {
  part: OwnPart;
  editing: Layout | "global";
  pick: (to: Layout | "global") => void;
  s: Settings;
  set: (next: Settings) => void;
  /** Whether a setting (what `of` reads) is the layout's own, not as the global one: its name gets a dot (CustomDot). */
  differs: (of: (s: Settings) => unknown) => boolean;
};
function usePartEdit(part: OwnPart): PartEdit {
  const { settings, setSettings } = useLauncher();
  const [editing, pick] = useState<Layout | "global">("global");
  const s = editing === "global" ? settings : forLayout(settings, editing);
  const own = editing !== "global" && hasOwn(settings, editing, part);
  return { part, editing, pick, s, set: (next) => setSettings(savePart(settings, next, part, editing)), differs: (of) => own && JSON.stringify(of(s) ?? null) !== JSON.stringify(of(settings) ?? null) };
}

/** After a setting's name: a dot while it's the layout's own, not the global one. */
function CustomDot({ on }: { on: boolean }) {
  if (!on) return null;
  const says = t({ message: "Custom for this layout", comment: "Settings: a dot after a setting's name, while the library layout picked beside the part's title has its own value for it" });
  return <span className="custom-dot ml-1.5 inline-block h-1.5 w-1.5 flex-none rounded-full bg-accent align-middle" role="img" aria-label={says} data-tip={says} />;
}

/** A part's settings, each by its name and what it reads, to say which differ (LayoutPick's restoring). */
function partSettings(part: OwnPart): [string, (s: Settings) => unknown][] {
  if (part === "music")
    return [
      [t({ message: "Music file", comment: "Setting: the music file played behind Quiver" }), (s) => s.music ?? null],
      [t({ message: "Volume", comment: "Background music's volume" }), (s) => s.musicVolume ?? DEFAULT_MUSIC_VOLUME],
    ];
  if (part === "rows")
    return [
      [t({ message: "When mouse hovers on row, scrolling", comment: "Setting in Settings → Controllers → Mouse and scrolling: what the mouse wheel does over a row of cards in the library (Simple's, or Grid's rows)" }), (s) => Boolean(s.rowWheelCards)],
      [t({ message: "Enlarge on hover", comment: "Setting in Settings → Navigation → Mouse horizontal scrolling: with Card by card, the card under the mouse gets picked and bigger" }), (s) => !s.rowHoverOff],
    ];
  const groups: Record<SoundGroup, string> = {
    cards: t({ message: "Cards", comment: "Settings → Sounds: the group of the cards' sounds" }),
    rows: t({ message: "Rows", comment: "Settings → Sounds: the group of the rows' sounds" }),
    navigation: t({ message: "Navigation", comment: "Settings → Sounds: the group of the sounds as you move around the launcher" }),
  };
  const slots: Record<SoundSlot, string> = {
    cardPick: t({ message: "Card gets bigger", comment: "Settings → Sounds, Advanced: the sound as a card in Simple is picked and grows" }),
    cardHover: t({ message: "Mouse on the picked card", comment: "Settings → Sounds, Advanced: the sound as the mouse goes onto the picked card" }),
    buttonHover: t({ message: "Mouse on a card's button", comment: "Settings → Sounds, Advanced: the sound as the mouse goes onto one of a card's buttons" }),
    cardLift: t({ message: "Card lifts under the mouse", comment: "Settings → Sounds, Advanced: the sound as a card under the mouse lifts a little" }),
    rowStep: t({ message: "Card by card in a row", comment: "Settings → Sounds, Advanced: the sound as the mouse wheel moves card by card in a Grid row" }),
    rowSlide: t({ message: "Row slides", comment: "Settings → Sounds, Advanced: the sound as a row of cards slides along" }),
    pageChange: t({ message: "Page changes", comment: "Settings → Sounds, Advanced: the sound as the launcher changes page" }),
    tabSlider: t({ message: "Tab slider changes", comment: "Settings → Sounds, Advanced: the sound as a tab slider (a choice of buttons side by side) changes" }),
    focusMove: t({ message: "Controller or keys move", comment: "Settings → Sounds, Advanced: the sound as a controller or the keys move the selection" }),
    settingsNav: t({ message: "Settings pages and parts", comment: "Settings → Sounds, Advanced: the sound as a Settings page is picked or a part opens or folds" }),
  };
  const own = Object.fromEntries(SLOTS) as Record<SoundSlot, SoundName>;
  return [
    ...SOUND_GROUPS.map(([g]) => [groups[g], (s: Settings) => groupMode(s, g)] as [string, (s: Settings) => unknown]),
    ...SLOTS.map(([slot]) => [slots[slot], (s: Settings) => [s.uiSoundSlots?.[slot]?.level ?? "on", s.uiSoundSlots?.[slot]?.sound ?? own[slot]]] as [string, (s: Settings) => unknown]),
  ];
}

/** The names of a part's settings that differ between two sets of settings. */
const changedIn = (part: OwnPart, a: Settings, b: Settings) => partSettings(part).filter(([, get]) => JSON.stringify(get(a)) !== JSON.stringify(get(b))).map(([name]) => name);

/**
 * Beside a part's title, past its line: Global, then List, Grid and Simple, the one being edited lit. A layout with none
 * of its own is softer. A right-click on a layout with its own puts it back to the global ones; on Global, the global
 * ones back to their defaults. More than 2 settings changed by it: asked first, with those listed.
 */
function LayoutPick({ edit, only }: { edit: PartEdit; only?: Layout[] }) {
  const { settings, setSettings } = useLauncher();
  const [asking, setAsking] = useState<{ title: string; changed: string[]; apply: () => void } | null>(null);
  const names: Record<Layout, string> = {
    sidebar: t({ message: "List", comment: "Settings: a part's settings for the library's List layout" }),
    grid: t({ message: "Grid", comment: "Settings: a part's settings for the library's Grid layout" }),
    row: t({ message: "Simple", comment: "Settings: a part's settings for the library's Simple layout" }),
  };
  const icons: Record<Layout, ReactNode> = { sidebar: <List size={14} aria-hidden="true" />, grid: <LayoutGrid size={14} aria-hidden="true" />, row: <GalleryHorizontal size={14} aria-hidden="true" /> };
  const global = t({ message: "Show global settings: applies to all layouts", comment: "Settings: the tooltip of the globe beside a part's title: these settings are used by every library layout without its own" });
  const rightClick = t({ message: "Right-click", comment: "In a tooltip, beside a mouse: right-clicking the button…" });
  // The global ones as they'd be with their defaults.
  const defaults = savePart(settings, {} as Settings, edit.part, "global");
  const fromDefaults = changedIn(edit.part, settings, defaults);
  const restore = (title: string, changed: string[], apply: () => void) => (changed.length > 2 ? setAsking({ title, changed, apply }) : apply());
  return (
    <span
      className="layout-pick order-2 inline-flex gap-0.5 rounded-lg border border-line p-0.5"
      role="group"
      aria-label={t({ message: "Settings for", comment: "Settings: the picker beside a part's title, Global or a library layout" })}
    >
      <button
        type="button"
        className="relative grid h-6 w-7 min-h-0 min-w-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted transition-colors hover:bg-fg/8 hover:text-fg aria-pressed:bg-accent/12 aria-pressed:text-accent"
        aria-pressed={edit.editing === "global"}
        aria-label={global}
        data-tip={global}
        data-tip-key={fromDefaults.length ? rightClick : undefined}
        data-tip-hint={fromDefaults.length ? t({ message: "Restore to defaults", comment: "In the tooltip of the globe beside a Settings part's title, after Right-click: the global settings back to how Quiver comes" }) : undefined}
        onClick={() => edit.pick("global")}
        onContextMenu={(e) => {
          e.preventDefault();
          if (fromDefaults.length) restore(t({ message: "Restore the global settings to their defaults?", comment: "Settings: asked before a right-click on the globe beside a part's title puts its global settings back to how Quiver comes" }), fromDefaults, () => setSettings(defaults));
        }}
      >
        <Globe size={14} aria-hidden="true" />
      </button>
      {(only ?? (["sidebar", "grid", "row"] as Layout[])).map((l) => {
        const own = hasOwn(settings, l, edit.part);
        // Not for this part yet (Interface sounds: only Simple): shown, softer, not clickable, its tooltip saying so.
        if (!ownAllowed(l, edit.part)) {
          const soon = t({ message: `Show ${names[l]} layout: same as Global. Not available yet`, comment: "Settings: a layout in the picker beside a part's title that can't have its own settings yet" });
          return (
            <button
              key={l}
              type="button"
              className="relative grid h-6 w-7 min-h-0 min-w-0 cursor-not-allowed place-items-center rounded-md border-0 bg-transparent p-0 text-muted opacity-25 hover:bg-transparent hover:text-muted"
              aria-pressed={false}
              aria-disabled="true"
              data-soon
              aria-label={soon}
              data-tip={soon}
              onContextMenu={(e) => e.preventDefault()}
            >
              {icons[l]}
            </button>
          );
        }
        const says = own
          ? t({ message: `Show ${names[l]} layout: custom settings applied`, comment: "Settings: a layout in the picker beside a part's title, with settings of its own" })
          : t({ message: `Show ${names[l]} layout: same as Global`, comment: "Settings: a layout in the picker beside a part's title, with none of its own: it uses the global ones" });
        return (
          <button
            key={l}
            type="button"
            className={`relative grid h-6 w-7 min-h-0 min-w-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted transition-colors hover:bg-fg/8 hover:text-fg aria-pressed:bg-accent/12 aria-pressed:text-accent ${own ? "after:absolute after:top-[3px] after:right-[4px] after:h-[5px] after:w-[5px] after:rounded-full after:bg-accent after:content-['']" : "opacity-40"}`}
            aria-pressed={edit.editing === l}
            data-own={own || undefined}
            aria-label={says}
            data-tip={says}
            data-tip-key={own ? rightClick : undefined}
            data-tip-hint={own ? t({ message: "Restore to Global", comment: "In the tooltip of a library layout beside a Settings part's title, after Right-click: its own settings let go, the global ones used again" }) : undefined}
            onClick={() => edit.pick(l)}
            // A right-click: its own let go, the global ones used again.
            onContextMenu={(e) => {
              e.preventDefault();
              if (own)
                restore(t({ message: `Restore the ${names[l]} layout to the global settings?`, comment: "Settings: asked before a right-click on a library layout beside a part's title lets go of its own settings" }), changedIn(edit.part, forLayout(settings, l), settings), () =>
                  setSettings(dropOwn(settings, l, edit.part)),
                );
            }}
          >
            {icons[l]}
          </button>
        );
      })}
      {/* Only while asking: a dialog on the page, even closed, would be where a controller looks (spatial.ts). */}
      {asking && (
      <AskDialog
        open
        title={asking.title}
        confirmLabel={t({ message: "Restore", comment: "Settings: the button that puts a part's settings back, in the dialog asking first" })}
        cancelLabel={t`Cancel`}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          asking.apply();
          setAsking(null);
        }}
      >
        <p>{t({ message: "These settings will change:", comment: "Settings: in the dialog asking before a part's settings are put back, over the list of those that will change" })}</p>
        <ul className="restore-list mt-1.5 grid gap-0.5 pl-5">
          {asking.changed.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </AskDialog>
      )}
    </span>
  );
}

function ScrollSettings({ rows }: { rows?: boolean }) {
  const { settings, setSettings } = useLauncher();
  const rowsEdit = usePartEdit("rows");
  const rs = rowsEdit.s;
  // Opened from a card's menu (Scroll behavior): its part open, Mouse and rows in sight.
  const rowsAt = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!rows) return;
    const frame = requestAnimationFrame(() => {
      const at = rowsAt.current;
      const part = at?.closest<HTMLElement>(".settings-section");
      if (!at || !part) return;
      const h = part.querySelector<HTMLElement>(":scope > h3");
      const name = (h?.querySelector(".heading-title") ?? h)?.textContent ?? "";
      const side = [...document.querySelectorAll<HTMLElement>(".settings-side-item")].find((b) => b.dataset.key?.endsWith(`/${name}`));
      if (side) {
        if (!part.hasAttribute("data-side-open")) side.click();
      } else if (part.dataset.folded === "true") h?.click();
      requestAnimationFrame(() => (at.nextElementSibling ?? at).scrollIntoView({ block: "start", behavior: "smooth" }));
    });
    return () => cancelAnimationFrame(frame);
  }, [rows]);
  return (
    <>
      <SettingsGroup icon={<Mouse size={16} aria-hidden="true" />} title={<Trans comment="Settings → Controllers → Controls: the group of the mouse wheel's speed and smooth scrolling">Mouse and scrolling</Trans>} />
      <div className={HOME_CHOICE_CLASS}>
        <div className={HOME_CHOICE_ROW_CLASS}>
          <span className={HOME_CHOICE_LABEL_CLASS}>
            <Trans comment="Setting in Settings → Controllers → Mouse and scrolling: how far a turn of the mouse wheel scrolls">Mouse wheel speed</Trans>
          </span>
          <div className={HOME_SEGMENTED_CLASS} role="group" aria-label={t({ message: "Mouse wheel speed", comment: "Setting in Settings → Controllers → Mouse and scrolling: how far a turn of the mouse wheel scrolls" })}>
            {WHEEL_SPEEDS.map((speed) => (
              <button key={speed} type="button" className={HOME_SEG_BTN_CLASS} data-search={t({ message: "scroll", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Mouse wheel speed" })} aria-pressed={(settings.scrollSpeed ?? 1) === speed} onClick={() => setSettings({ ...settings, scrollSpeed: speed === 1 ? undefined : speed })}>
                {WHEEL_ICONS[speed]}
                {speed === 1 ? t({ message: "Normal", comment: "Mouse wheel speed: the system's" }) : t({ message: `${speed}×`, comment: "Mouse wheel speed: times as far as the system's, such as 2×" })}
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className={settingsToggleClass(!settings.smoothScrollOff)}>
        <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={!settings.smoothScrollOff} onChange={(e) => setSettings({ ...settings, smoothScrollOff: e.target.checked ? undefined : true })} />
        <Trans comment="Setting: the mouse wheel and a controller's steps ease the page there, rather than jumping">Smooth scrolling</Trans>
      </label>
      <span ref={rowsAt} hidden />
      <SettingsGroup icon={<MoveHorizontal size={16} aria-hidden="true" />} title={<Trans comment="Settings → Controllers → Controls: the group of how the mouse and its wheel move along the library's rows">Mouse horizontal scrolling</Trans>} extra={<LayoutPick edit={rowsEdit} only={["grid", "row"]} />} />
      <div className={HOME_CHOICE_CLASS}>
        <div className={HOME_CHOICE_ROW_CLASS}>
          <span className={HOME_CHOICE_LABEL_CLASS}>
            <Trans comment="Setting in Settings → Controllers → Mouse and scrolling: what the mouse wheel does over a row of cards in the library (Simple's, or Grid's rows)">When mouse hovers on row, scrolling</Trans>
            <CustomDot on={rowsEdit.differs((x) => Boolean(x.rowWheelCards))} />
          </span>
          <div className={HOME_SEGMENTED_CLASS} role="group" aria-label={t({ message: "When mouse hovers on row, scrolling", comment: "Setting in Settings → Controllers → Mouse and scrolling: what the mouse wheel does over a row of cards in the library (Simple's, or Grid's rows)" })}>
            <button type="button" className={HOME_SEG_BTN_CLASS} aria-pressed={!rs.rowWheelCards} onClick={() => rowsEdit.set({ ...rs, rowWheelCards: undefined })}>
              <ArrowLeftRight size={15} aria-hidden="true" />
              {t({ message: "Entire row", comment: "Scrolling on a row setting: each turn of the wheel slides the entire row along 3 or 4 cards" })}
            </button>
            <button type="button" className={HOME_SEG_BTN_CLASS} aria-pressed={Boolean(rs.rowWheelCards)} onClick={() => rowsEdit.set({ ...rs, rowWheelCards: true })}>
              <StepForward size={15} aria-hidden="true" />
              {t({ message: "Card by card", comment: "Scrolling on a row setting: each notch of the wheel picks the next card along" })}
            </button>
          </div>
        </div>
      </div>
      {/* Only with Card by card, the wheel then the one way to pick a game. */}
      <label className={settingsToggleClass(!rs.rowHoverOff, { disabled: !rs.rowWheelCards, dependent: true })}>
        {/* Saved the other way round (rowHoverOff): on, the mouse no longer picks the card. */}
        <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={!rs.rowHoverOff} disabled={!rs.rowWheelCards} onChange={(e) => rowsEdit.set({ ...rs, rowHoverOff: e.target.checked ? undefined : true })} />
        <OptionText
          name={
            <>
              <Trans comment="Setting in Settings → Navigation → Mouse horizontal scrolling: with Card by card, the card under the mouse gets picked and bigger">Enlarge on hover</Trans>
              <CustomDot on={rowsEdit.differs((x) => !x.rowHoverOff)} />
            </>
          }
          description={<Trans comment="Under the Enlarge on hover setting">Hovering over a card selects it and makes it bigger.</Trans>}
        />
      </label>
    </>
  );
}

function SubSection({ icon, title, summary, details, children, ref, startFolded }: { icon: ReactNode; title: string; summary: string; details: string; children: ReactNode; ref?: Ref<HTMLElement>; startFolded?: boolean }) {
  return (
    <section
      ref={ref}
      className={SETTINGS_SECTION_CLASS}
      aria-label={title}
      data-start-folded={startFolded ? "" : undefined}
    >
      <SettingsHeading icon={icon} title={title} summary={summary} details={details} />
      {children}
    </section>
  );
}

/**
 * Every part of a section with a heading folds away and back by its heading: clicked, or Enter, Space or a
 * controller's Confirm on it, its settings fading out (app.css). Remembered while Settings is open, per section, and
 * not in the search's results, which show everything that matches.
 */
function useFolding(page: { current: HTMLElement | null }) {
  const folded = useRef(new Set<string>());
  // The parts seen so far: one marked data-start-folded is folded the first time, then as the player leaves it.
  const seen = useRef(new Set<string>());
  // Whether every part of the section showing is folded, for its button in the list (Expand all, or Collapse all).
  const [allShut, setAllShut] = useState(false);
  const foldAll = useRef<(shut: boolean) => void>(() => {});
  // Lays the parts out again, beside their list or under their headings, as the window or the setting has it.
  const refit = useRef<() => void>(() => {});
  // How parts start, and whether and how they were left (store.tsx), for the listeners below to read as they run.
  const { settings, setSettings } = useLauncher();
  const prefs = useRef({ settings, setSettings });
  prefs.current = { settings, setSettings };
  // Before the first paint, so a part folded at first doesn't show for a frame.
  useLayoutEffect(() => {
    const root = page.current;
    if (!root) return;
    // Not a part' title that doesn't fold (data-no-fold: Restore and Reset's three).
    const HEADINGS = ".settings-pane:not(.settings-results) .settings-section:not([data-no-fold]) > h3";
    // By the section and the heading's name (not its description, which says more or less as it folds).
    const keyOf = (h: Element) => `${h.closest(".settings-pane")?.getAttribute("aria-label") ?? ""}/${(h.querySelector(".heading-title") ?? h).textContent ?? ""}`;
    // Kept between starts, where the player asked (Settings → General → Behavior): each part changed, saved at once.
    const changed: Record<string, boolean> = {};
    const save = () => {
      if (!prefs.current.settings.settingsRememberFolds || !Object.keys(changed).length) return;
      const now = { ...changed };
      for (const k of Object.keys(changed)) delete changed[k];
      prefs.current.setSettings((s) => ({ ...s, settingsFolds: { ...s.settingsFolds, ...now } }));
    };
    const report = () => {
      const all = [...root.querySelectorAll<HTMLElement>(HEADINGS)];
      setAllShut(all.length > 0 && all.every((h) => folded.current.has(keyOf(h))));
    };
    // Each heading a button saying whether it's open, its part folded as it was left.
    const mark = () => {
      // A title that doesn't fold is never a button, nor its part folded, whatever it was before.
      for (const h of root.querySelectorAll<HTMLElement>(".settings-section[data-no-fold] > h3[role]")) {
        h.removeAttribute("role");
        h.removeAttribute("aria-expanded");
        h.removeAttribute("tabindex");
        h.parentElement!.removeAttribute("data-folded");
      }
      for (const h of root.querySelectorAll<HTMLElement>(HEADINGS)) {
        const at = keyOf(h);
        if (!seen.current.has(at)) {
          seen.current.add(at);
          // As the player left it, where that's remembered; else as Settings' parts start, or as this one does.
          const { settingsRememberFolds, settingsFolds, settingsStartFolded } = prefs.current.settings;
          const left = settingsRememberFolds ? settingsFolds?.[at] : undefined;
          if (left ?? (Boolean(settingsStartFolded) || h.parentElement!.hasAttribute("data-start-folded"))) folded.current.add(at);
        }
        if (h.getAttribute("role") !== "button") (h.setAttribute("role", "button"), (h.tabIndex = 0));
      }
      place();
      report();
    };
    /*
     * Where the window leaves room beside the pane (sideFits), the parts open beside their list instead of under their
     * headings: the one under the pointer opens on its own, its settings in the room at the right, from the pane's top;
     * a click on its heading puts them away, until the pointer moves to another heading. Narrower, each folds by its
     * heading as above. Whichever, `folded` keeps how the parts were left in the usual layout.
     */
    const PANE = ".settings-pane:not(.settings-results)";
    let side = false;
    let shown: string | null = null;
    let quiet: string | null = null;
    const sideFits = () => {
      // Not where the player turned it off (Settings → General → Settings layout → Allow 3-column layout).
      if (prefs.current.settings.settingsThreeColumnsOff) return false;
      const pane = root.querySelector<HTMLElement>(PANE);
      if (!pane || !pane.querySelector(HEADINGS)) return false;
      const host = root.parentElement ?? root;
      const sideWidth = root.querySelector<HTMLElement>(".settings-side")?.getBoundingClientRect().width ?? 250 * boxZoom();
      return host.getBoundingClientRect().width - sideWidth - 64 * boxZoom() >= 1120 * boxZoom();
    };
    /*
     * Beside the pane, the parts' list is its own (their headings hide): a button for each, with its icon, name, chevron
     * and short description, lit under the pointer and while its part is open at the right. Nothing in it changes size.
     */
    let list: HTMLElement | null = null;
    let listed = "";
    const build = (pane: HTMLElement) => {
      const hs = [...pane.querySelectorAll<HTMLElement>(":scope > .settings-section:not([data-no-fold]) > h3")];
      const now = hs.map(keyOf).join("\n");
      if (list && list.parentElement === pane && now === listed) return;
      list?.remove();
      listed = now;
      list = document.createElement("div");
      list.className = "settings-side-list sticky top-5 col-start-1 row-start-1 grid content-start gap-3.5 self-start";
      for (const h of hs) {
        const b = document.createElement("button");
        b.type = "button";
        b.className =
          'settings-side-item relative mr-0 -ml-[18px] grid min-h-0 cursor-pointer grid-cols-[20px_auto_auto_1fr] items-center justify-stretch gap-x-2.5 gap-y-0.5 rounded-[10px] border-0 bg-transparent px-[18px] py-3 text-left text-[19px] font-bold text-text-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--strong)_5%,transparent)] hover:text-strong focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-[open]:bg-[color-mix(in_srgb,var(--strong)_8%,transparent)] data-[open]:text-strong in-[[data-side-closing]]:data-[open]:bg-[color-mix(in_srgb,var(--strong)_5%,transparent)] motion-reduce:transition-none [[data-theme="light"]_&]:text-[#536175] [[data-theme="light"]_&]:hover:text-[#334155] [[data-theme="light"]_&]:data-[open]:text-[#334155] after:absolute after:top-1/2 after:left-[5px] after:h-[22px] after:w-[3px] after:-translate-y-1/2 after:scale-y-0 after:rounded-[3px] after:bg-accent after:opacity-0 after:transition-[transform,opacity] after:duration-180 after:content-[\'\'] data-[open]:after:scale-y-100 data-[open]:after:opacity-100 in-[[data-side-closing]]:data-[open]:after:scale-y-0 in-[[data-side-closing]]:data-[open]:after:opacity-0 [&>svg]:col-start-1 [&>svg]:block [&>svg]:h-5 [&>svg]:w-5 [&>svg]:min-w-5 [&>svg]:transition-colors [&>svg]:duration-180 data-[open]:[&>svg]:text-accent in-[[data-side-closing]]:data-[open]:[&>svg]:text-inherit';
        b.dataset.key = keyOf(h);
        const icon = h.querySelector(":scope > svg");
        if (icon) b.append(icon.cloneNode(true));
        const name = document.createElement("span");
        name.className = "settings-side-name col-start-2 leading-[26px]";
        name.textContent = (h.querySelector(".heading-title") ?? h).textContent;
        const chevron = document.createElement("span");
        chevron.className =
          "settings-side-chevron absolute top-1/2 right-4 m-0 h-[7px] w-[7px] translate-x-[-6px] -translate-y-1/2 -rotate-45 border-r-2 border-b-2 border-current opacity-0 transition-[opacity,transform] duration-180 motion-reduce:transition-none [[data-open]>&]:translate-x-0 [[data-open]>&]:opacity-60 [[data-side-closing]_[data-open]>&]:translate-x-[-6px] [[data-side-closing]_[data-open]>&]:opacity-0";
        b.append(name, chevron);
        const about = h.querySelector(".heading-summary")?.textContent;
        if (about) {
          const p = document.createElement("span");
          p.className = "settings-side-about col-span-full w-0 min-w-full text-[13px] leading-[1.45] font-normal text-[color-mix(in_srgb,var(--muted)_80%,transparent)]";
          p.textContent = about;
          b.append(p);
        }
        list.append(b);
      }
      pane.prepend(list);
    };
    // Each part open or folded as it is now, and the one open beside the list moved up level with the pane's top.
    const place = () => {
      const pane = root.querySelector<HTMLElement>(PANE);
      // Whether a part was open beside the list already: the grey box fades in only where there was none.
      const had = !!pane?.querySelector(":scope > .settings-section[data-side-open]");
      root.toggleAttribute("data-three-col", side);
      pane?.toggleAttribute("data-side-mode", side);
      if (side && pane) build(pane);
      else if (list) {
        list.remove();
        [list, listed] = [null, ""];
      }
      for (const b of list?.querySelectorAll<HTMLElement>(".settings-side-item") ?? []) {
        const lit = b.dataset.key === shown;
        b.toggleAttribute("data-open", lit);
        b.setAttribute("aria-expanded", String(lit));
      }
      for (const h of root.querySelectorAll<HTMLElement>(HEADINGS)) {
        const part = h.parentElement!;
        // Only the pane's own parts go in the list: a part inside one (Saves' Cloud saves and Sync folder) folds by its heading as above.
        const inList = side && part.parentElement === pane;
        const open = inList ? keyOf(h) === shown : !folded.current.has(keyOf(h));
        // Beside the list every part stays folded as it looks (the open one only shown by data-side-open), so nothing in the list moves.
        const shut = String(inList || !open);
        if (part.getAttribute("data-folded") !== shut) part.setAttribute("data-folded", shut);
        if (h.getAttribute("aria-expanded") !== String(open)) h.setAttribute("aria-expanded", String(open));
        const beside = inList && open;
        if (beside !== part.hasAttribute("data-side-open")) part.toggleAttribute("data-side-open", beside);
        if (!beside) {
          part.style.removeProperty("--side-shift");
          part.style.removeProperty("--side-pull");
          part.style.removeProperty("min-height");
          part.removeAttribute("data-side-flush");
          part.removeAttribute("data-side-flush-top");
          part.style.removeProperty("height");
        }
      }
      const open = side ? pane?.querySelector<HTMLElement>(":scope > .settings-section[data-side-open]") : null;
      const first = pane?.querySelector<HTMLElement>(":scope > *");
      if (open && first) {
        // As tall as its heading, as it is folded: its settings beside the list don't push the parts under it down.
        const style = getComputedStyle(open);
        const top = open.offsetTop + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
        open.style.setProperty("--side-shift", `${first.offsetTop - top}px`);
        // One rounded box behind all its settings, as an open part has in one column.
        const box = pane!.getBoundingClientRect();
        const z = boxZoom();
        let t = Infinity, l = Infinity, r = -Infinity, b = -Infinity;
        for (const el of open.querySelectorAll<HTMLElement>(":scope > :not(h3)")) {
          const at = el.getBoundingClientRect();
          if (!at.width && !at.height) continue;
          [t, l, r, b] = [Math.min(t, at.top), Math.min(l, at.left), Math.max(r, at.right), Math.max(b, at.bottom)];
        }
        if (t < Infinity) {
          pane!.style.setProperty("--side-box-top", `${(t - box.top) / z}px`);
          pane!.style.setProperty("--side-box-left", `${(l - box.left) / z}px`);
          // Its left side against the list's buttons' right side, the two joined.
          const tile = list?.querySelector(".settings-side-item");
          if (tile) pane!.style.setProperty("--side-join", `${(tile.getBoundingClientRect().right - box.left) / z}px`);
          pane!.style.setProperty("--side-box-width", `${(r - l) / z}px`);
          pane!.style.setProperty("--side-box-height", `${(b - t) / z}px`);
          // Its settings 12px in from the grey box's left side (the open part's own), whatever their indent.
          const was = parseFloat(open.style.getPropertyValue("--side-pull")) || 0;
          open.style.setProperty("--side-pull", `${Math.max(0, (l - open.getBoundingClientRect().left) / z - 12 + was)}px`);
        }
      }
      // The grey box at least down to its button's bottom, the two touching along the button's whole side.
      const lit = list?.querySelector<HTMLElement>(".settings-side-item[data-open]");
      // (From the list's own top, level with the box's at rest: the same however far the page is scrolled, the list staying put.)
      if (open && lit && list) open.style.minHeight = `${(lit.getBoundingClientRect().bottom - list.getBoundingClientRect().top) / boxZoom()}px`;
      // Where they end level, the box's bottom left corner square: the two's bottom one line.
      if (open) open.toggleAttribute("data-side-flush", !!lit && Math.abs(open.getBoundingClientRect().bottom - lit.getBoundingClientRect().bottom) < 1);
      // And where they start level (the list's first part), its top left corner square.
      if (open) open.toggleAttribute("data-side-flush-top", !!lit && Math.abs(open.getBoundingClientRect().top - lit.getBoundingClientRect().top) < 1);
      pane?.toggleAttribute("data-side-box", !!open);
      pane?.toggleAttribute("data-side-steady", had && !!open);
      if (side && pane) {
        // Its settings at most twice as wide as the list.
        const list = parseFloat(getComputedStyle(pane).gridTemplateColumns);
        if (list) pane.style.setProperty("--side-max", `${list * 2}px`);
      }
    };
    const fold = (h: HTMLElement, shut: boolean) => {
      const key = keyOf(h);
      if (shut === folded.current.has(key)) return;
      if (shut) folded.current.add(key);
      else folded.current.delete(key);
      changed[key] = shut;
    };
    const flip = (h: HTMLElement) => {
      // The soft tick as a part opens or folds (ui-sound.ts).
      sound("settingsNav");
      fold(h, !folded.current.has(keyOf(h)));
      place();
      report();
      save();
    };
    // Beside the list: a click puts the open one away (until the pointer goes to another), or opens another.
    // Put away, the open part and its button's grey fade out first (app.css's data-side-closing), then it closes.
    let closing = 0;
    const settle = () => {
      clearTimeout(closing);
      closing = 0;
      root.querySelector(PANE)?.removeAttribute("data-side-closing");
    };
    const pick = (k: string) => {
      settle();
      if (shown !== k) {
        [shown, quiet] = [k, null];
        return place();
      }
      quiet = k;
      root.querySelector(PANE)?.setAttribute("data-side-closing", "");
      closing = window.setTimeout(() => {
        settle();
        shown = null;
        place();
      }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180);
    };
    const item = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>(".settings-side-item") : null);
    const over = (e: PointerEvent) => {
      const k = item(e)?.dataset.key;
      if (!side || !k || k === quiet || (k === shown && !closing)) return;
      // The soft tick as the pointer comes to another part beside the list.
      sound("settingsNav");
      settle();
      [shown, quiet] = [k, null];
      place();
    };
    const out = (e: PointerEvent) => {
      if (!quiet) return;
      const from = item(e);
      if (from?.dataset.key === quiet && item({ target: e.relatedTarget } as Event) !== from) quiet = null;
    };
    const fit = () => {
      const now = sideFits();
      if (now !== side) {
        side = now;
        [shown, quiet] = [null, null];
      }
      place();
    };
    refit.current = fit;
    foldAll.current = (shut) => {
      for (const h of root.querySelectorAll<HTMLElement>(HEADINGS)) fold(h, shut);
      place();
      report();
      save();
    };
    const heading = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>(HEADINGS) : null);
    const click = (e: MouseEvent) => {
      const k = item(e)?.dataset.key;
      if (k) return pick(k);
      const h = heading(e);
      if (h) flip(h);
    };
    const key = (e: KeyboardEvent) => {
      const h = heading(e);
      if (!h || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      flip(h);
    };
    side = sideFits();
    mark();
    // Parts come and go (another section picked, a setting that loads): marked as they come.
    const ours = (n: Node) => n instanceof Element && !!n.closest(".settings-side-list");
    const watch = new MutationObserver((records) => {
      // Not the list beside the pane, which this puts there itself.
      if (records.every((r) => ours(r.target) || [...r.addedNodes, ...r.removedNodes].every(ours))) return;
      const now = sideFits();
      if (now !== side) [side, shown, quiet] = [now, null, null];
      mark();
    });
    watch.observe(root, { childList: true, subtree: true });
    const resize = new ResizeObserver(fit);
    resize.observe(root);
    if (root.parentElement) resize.observe(root.parentElement);
    root.addEventListener("click", click);
    root.addEventListener("keydown", key);
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerout", out);
    return () => {
      settle();
      watch.disconnect();
      list?.remove();
      resize.disconnect();
      root.removeEventListener("click", click);
      root.removeEventListener("keydown", key);
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
    };
  }, [page]);
  // The setting changed: laid out again at once, not at the next resize.
  useEffect(() => refit.current(), [settings.settingsThreeColumnsOff]);
  return { allShut, foldAll: (shut: boolean) => foldAll.current(shut) };
}

/** What a section has. */
function SectionBody({ section, v3, topBar, rows, part, onRunSetup, onOpen }: { section: Section; v3?: boolean; topBar?: boolean; rows?: boolean; part?: "copies" | "cloud" | "app-updates"; onRunSetup: () => void; onOpen: (entry: Entry) => void }) {
  switch (section) {
    case "general":
      // Its own headings: Interface, Behavior, then Top Bar.
      return <GeneralSettings onRunSetup={onRunSetup} />;
    case "look":
      // Interface, Top Bar, then the library's look and the cards' looks.
      return <LookSettings topBar={topBar} />;
    case "apps":
      return (
        <>
          <SubSection icon={<FolderOpen size={17} aria-hidden="true" />} title={t({ message: "App install folders", comment: "Heading in Settings → Apps folder: the folders apps install in, and how new installs go there" })}
            summary={t({ message: "Change or move where apps install", comment: "Settings: short description under the App install folders heading" })}
            details={t({ message: "The folders apps install into and the space left in them, moving existing installs to another drive, reconnecting a folder you moved by hand, whether Quiver asks where to install each app, a folder for each system, and how new installs are set up.", comment: "Settings: description under the App install folders heading, while it's open" })}
          >
            <SettingsGroup icon={<FolderOpen size={16} aria-hidden="true" />} title={<Trans comment="Settings → App install folders: the group of the folders apps install in">Folders</Trans>} />
            <AppsFolder />
            <SettingsGroup icon={<PackagePlus size={16} aria-hidden="true" />} title={<Trans comment="Settings → App install folders: the group of how new installs are set up">New installs</Trans>} />
            <PortableDefaultSetting />
          </SubSection>
          {/* How the catalog's apps update (Quiver Launcher's own updates are in Quiver App). */}
          <AppUpdatesPart shown={part === "app-updates"} />
          <OwnLauncherSetting />
          <WindowsRunnerSetting />
          <GameCopiesPart shown={part === "copies"} />
          <CloudSavesPart shown={part === "cloud"} />
          {/* The download cache. */}
          <CacheSettingsSection onOpen={onOpen} />
        </>
      );
    case "controllers":
      return (
        <>
          <SubSection icon={<Mouse size={17} aria-hidden="true" />} title={t({ message: "Mouse", comment: "Heading in Settings → Navigation: the mouse wheel's speed and how it scrolls along the library's rows" })}
            summary={t({ message: "Set up your mouse", comment: "Settings: short description under the Mouse heading" })}
            details={t({ message: "How fast the mouse wheel scrolls, and how it moves along the library's rows.", comment: "Settings: description under the Mouse heading, while it's open" })}
          >
            <ScrollSettings rows={rows} />
          </SubSection>
          <SubSection icon={<Gamepad2 size={17} aria-hidden="true" />} title={t({ message: "Controller", comment: "Heading in Settings → Navigation: using controllers, the hints, swapping buttons and closing a game" })}
            summary={t({ message: "Set up your controllers", comment: "Settings: short description under the Controller heading" })}
            details={t({ message: "The controllers Quiver sees, whether they move around Quiver, the hints along the bottom, swapping Confirm and Back, and the buttons that close a game.", comment: "Settings: description under the Controller heading, while it's open" })}
          >
            <ControlSettings />
          </SubSection>
          <SubSection icon={<Keyboard size={17} aria-hidden="true" />} title={t({ message: "Bindings", comment: "Heading in Settings → Controllers: the key and the controller button for each action" })}
            summary={t({ message: "Change keys and buttons", comment: "Settings: short description under the Bindings heading" })}
            details={t({ message: "Which key and which controller button does each action, such as Confirm, Back or moving around. Pick one, then press the key or button to use.", comment: "Settings: description under the Bindings heading, while it's open" })}
          >
            <BindingSettings />
          </SubSection>
        </>
      );
    case "updates":
      return (
        <>
          {/* Quiver Launcher's own version and updates (the apps' are in Apps). */}
          <SubSection
            icon={<RefreshCw size={17} aria-hidden="true" />}
            title={t({ message: "Quiver updates", comment: "Heading in Settings → Quiver App: Quiver Launcher's own version and updates" })}
            summary={t({ message: "Keep Quiver up to date", comment: "Settings: short description under the Quiver updates heading" })}
            details={t({ message: "The version of Quiver Launcher you have, a way to check for a newer one now, and whether to get preview updates before everyone else.", comment: "Settings: description under the Quiver updates heading, while it's open" })}
          >
            <UpdateSettings />
          </SubSection>
          {/* Bringing the apps over from Quiver Launcher 3: a part of its own (its banner opens here, at it). */}
          <FindOldLibrary shown={v3} />
          {/* WebView2 browser cache (Windows): size readout, Clear cache, and optional folder override. */}
          <BrowserCacheSetting />
          {/* Putting the library back from a backup, and the setup again. */}
          <SubSection
            icon={<RotateCcw size={17} aria-hidden="true" />}
            title={t({ message: "Restore and Reset", comment: "Heading in Settings → Quiver App: bringing a library back from Quiver Launcher 3 or a backup, and running the setup again" })}
            summary={t({ message: "Restore your library or start over", comment: "Settings: short description under the Restore and Reset heading" })}
            details={t({ message: "Put your library back as it was in one of its backups, or run the first start's setup again.", comment: "Settings: description under the Restore and Reset heading, while it's open" })}
          >
            {/* Two parts of it, each a title of its own that doesn't fold (data-no-fold) over its button, a line between them. */}
            <section className="settings-section grid grid-cols-[minmax(0,1fr)] gap-3 border-t-0 pt-0 [&>button]:justify-self-start" aria-label={t`Restore from backup`} data-no-fold="">
              <SettingsHeading
                icon={<ArchiveRestore size={17} aria-hidden="true" />}
                title={<Trans>Restore from backup</Trans>}
                summary={t({ message: "Restore an earlier library", comment: "Settings: short description under the Restore from backup heading" })}
                details={t({ message: "Quiver keeps backups of your library as it changes. Choose one to bring your library back as it was then.", comment: "Settings: description under the Restore from backup heading, while it's open" })}
              />
              <Snapshots />
            </section>
            <SettingsDivider />
            <RunSetupAgain onRunSetup={onRunSetup} />
            <SettingsDivider />
            <ResetEverything />
          </SubSection>
        </>
      );
    case "advanced":
      return (
        <>
          <GithubTokenSetting />
          <GitlabTokenSetting />
          <RepositoryTokens />
        </>
      );
  }
}

/**
 * Close to tray, as Quiver Launcher 3 had it, and starting with Windows in the tray (tray.rs): the launcher keeps
 * running, and updating apps, with its window closed. Whether Windows starts it is Windows' to say, so it's read from there.
 */
function TraySettings() {
  const { settings, setSettings, setNotice } = useLauncher();
  const [starts, setStarts] = useState<boolean | null>(null);
  useEffect(() => {
    native.startWithWindows().then(setStarts, () => setStarts(false));
  }, []);
  return (
    <>
      <label className={settingsToggleClass(Boolean(settings.closeToTray))}>
        <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={Boolean(settings.closeToTray)} onChange={(e) => setSettings({ ...settings, closeToTray: e.target.checked || undefined })} />
        <OptionText name={<Trans comment="Setting: closing the window leaves Quiver running in the system tray">Close to tray</Trans>} description={<Trans comment="Under the Close to tray setting">Quiver keeps running and updating apps in the system tray.</Trans>} />
      </label>
      <label className={settingsToggleClass(Boolean(starts), { disabled: starts === null })}>
        <input
          className={SETTINGS_SWITCH_CLASS}
          type="checkbox"
          disabled={starts === null}
          checked={Boolean(starts)}
          onChange={(e) => {
            const on = e.target.checked;
            native.setStartWithWindows(on).then(
              () => setStarts(on),
              (error) => setNotice(String(error), { stays: true }),
            );
          }}
        />
        <OptionText name={<Trans comment="Setting: Quiver starts when Windows does">Start with Windows</Trans>} description={<Trans comment="Under the Start with Windows setting">Opens in the system tray when Windows starts.</Trans>} />
        <span hidden data-search={t({ message: "startup autostart login boot", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Start with Windows" })} />
      </label>
    </>
  );
}

/** Close to tray as the setting has it, and the tray's menu in the player's language (tray.rs; Windows only). */
export function useTray() {
  const { settings, config } = useLauncher();
  const open = t({ message: "Open Quiver Launcher", comment: "Item in the launcher's menu in the Windows system tray" });
  const quit = t({ message: "Quit", comment: "Item in the launcher's menu in the Windows system tray: closes the launcher" });
  useEffect(() => {
    if (config.os === "windows") native.setTray(Boolean(settings.closeToTray), open, quit).catch(() => {});
  }, [config.os, settings.closeToTray, open, quit]);
}

/** Discord's Rich Presence as the setting has it, in the player's language (discord.rs; computers only). */
export function useDiscordPresence() {
  const { settings, config } = useLauncher();
  const idle = t({ message: "Browsing games", comment: "On the player's Discord profile, under Quiver Launcher's name, while no game they started from it is running" });
  const button = t({
    message: "Get Quiver Launcher",
    comment: "Button on the player's Discord profile that opens Quiver Launcher's download page, for their friends. Discord cuts it at 32 characters",
  });
  const enabled = !settings.discordPresenceOff && onComputer(config.os);
  useEffect(() => void native.setDiscordPresence(enabled, { idle, button }).catch(() => {}), [enabled, idle, button]);
}

const onComputer = (os: string) => os === "windows" || os === "linux" || os === "macos";

/** The window, the interface size and theme, the language, usage data, and the first start's setup again. */
/** Interface's first settings: the interface size, the theme and the language. */
/** A setting as a tab slider, its name at the left and its choices (each its name, and an icon where it has one) at the right, as Top Bar's Home button. */
function TabChoice<V extends string | number | boolean>({ name, label, search, value, choices, disabled, onChange }: { name: ReactNode; label: string; search?: string; value: V; choices: [V, string, ReactNode?][]; disabled?: boolean; onChange: (value: V) => void }) {
  return (
    <div className={`${HOME_CHOICE_CLASS}${disabled ? " cursor-not-allowed opacity-40 grayscale" : ""}`}>
      <div className={`${HOME_CHOICE_ROW_CLASS}${disabled ? " hover:bg-transparent" : ""}`}>
        <span className={HOME_CHOICE_LABEL_CLASS}>{name}</span>
        <div className={HOME_SEGMENTED_CLASS} role="group" aria-label={label} data-search={search}>
          {choices.map(([v, says, icon]) => (
            <button key={String(v)} type="button" className={HOME_SEG_BTN_CLASS} aria-pressed={value === v} disabled={disabled} onClick={() => onChange(v)}>
              {icon}
              {says}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function InterfaceLook() {
  const { settings, setSettings } = useLauncher();
  return (
    <>
      <TabChoice
        name={<Trans>Interface size</Trans>}
        label={t`Interface size`}
        search={t({ message: "zoom scale text", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Interface size" })}
        value={settings.scale ?? 1}
        choices={INTERFACE_SIZES.map((size) => [size, new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(size)])}
        onChange={(scale) => setSettings({ ...settings, scale })}
      />
      <TabChoice
        name={<Trans>Theme</Trans>}
        label={t`Theme`}
        search={t({ message: "appearance dark mode light mode colors", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Theme" })}
        value={settings.theme ?? "system"}
        choices={[
          ["system", t({ message: "System", comment: "Theme setting: the same as the system's" }), <MonitorCog size={15} aria-hidden="true" />],
          ["light", t({ message: "Light", comment: "Theme" }), <Sun size={15} aria-hidden="true" />],
          ["dark", t({ message: "Dark", comment: "Theme" }), <Moon size={15} aria-hidden="true" />],
        ]}
        onChange={(theme) => setSettings({ ...settings, theme: theme === "system" ? undefined : (theme as Theme) })}
      />
      <LanguageSetting />
    </>
  );
}

function GeneralSettings({ onRunSetup: _onRunSetup }: { onRunSetup: () => void }) {
  const { settings, setSettings, setNotice, config } = useLauncher();
  return (
    <>
      <SubSection icon={<SlidersHorizontal size={17} aria-hidden="true" />} title={t({ message: "Behavior", comment: "Heading in Settings → General: how the launcher behaves (the tray, Discord)" })}
        summary={t({ message: "Change launch behavior and more", comment: "Settings: short description under the Behavior heading" })}
        details={t({ message: "How Quiver starts and runs, and how it works with other apps.", comment: "Settings: description under the Behavior heading, while it's open" })}
      >
      {config.os === "windows" && (
        <>
          <SettingsGroup icon={<PanelBottom size={16} aria-hidden="true" />} title={<Trans comment="Settings → Behavior: the group of closing to the tray and starting with Windows">System tray</Trans>} />
          <TraySettings />
          <SettingsGroup icon={<Monitor size={16} aria-hidden="true" />} title={<Trans comment="Settings → Behavior: the group of GPU hardware acceleration for Quiver's window">Graphics</Trans>} />
          <label className={settingsToggleClass(settings.hardwareAcceleration !== false)}>
            <input
              className={SETTINGS_SWITCH_CLASS}
              type="checkbox"
              checked={settings.hardwareAcceleration !== false}
              onChange={(e) => {
                setSettings((s) => (e.target.checked ? (({ hardwareAcceleration: _, ...rest }) => rest)(s) : { ...s, hardwareAcceleration: false }));
                setNotice(t`Takes effect the next time Quiver starts.`);
              }}
            />
            <OptionText
              name={<Trans comment="Setting: whether WebView2 uses the graphics card to draw Quiver's window">Hardware acceleration</Trans>}
              description={<Trans comment="Under the Hardware acceleration setting">Use your graphics card to draw Quiver's window. Turn off if Quiver freezes or causes black screens on launch (takes effect on restart; you can also start with --disable-gpu).</Trans>}
            />
            <span hidden data-search={t({ message: "gpu webview2 graphics driver freeze black screen software rendering --disable-gpu", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Hardware acceleration" })} />
          </label>
        </>
      )}
      {(onComputer(config.os) || shortcutsOn(config.os)) && <SettingsGroup icon={<Plug size={16} aria-hidden="true" />} title={<Trans comment="Settings → Behavior: the group of showing what's played on Discord, and adding Quiver to Steam">Discord and Steam</Trans>} />}
      {onComputer(config.os) && (
        <label className={settingsToggleClass(!settings.discordPresenceOff)}>
          <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={!settings.discordPresenceOff} onChange={(e) => setSettings({ ...settings, discordPresenceOff: e.target.checked ? undefined : true })} />
          <OptionText name={<Trans comment="Setting: Discord shows what the player is playing">Show on Discord</Trans>} description={<Trans comment="Under the Show on Discord setting">What you're playing, or that you're in Quiver.</Trans>} />
        </label>
      )}
      {shortcutsOn(config.os) && <AddQuiverToSteam />}
      <TelemetrySetting />
      </SubSection>
      {config.os !== "android" && config.os !== "ios" && <MusicSetting />}
      <LibrarySettings />
      <SubSection icon={<SettingsIcon size={17} aria-hidden="true" />} title={t({ message: "Settings layout", comment: "Heading in Settings → General: how Settings itself looks and opens" })}
        summary={t({ message: "Change how Settings looks", comment: "Settings: short description under the Settings layout heading" })}
        details={t({ message: "Whether Settings' parts start open or collapsed, and whether wide windows show them beside their list.", comment: "Settings: description under the Settings layout heading, while it's open" })}
      >
      <SettingsGroup icon={<Columns3 size={16} aria-hidden="true" />} title={<Trans comment="Settings → Settings layout: the group of how Settings is laid out in a wide window">Layout</Trans>} />
      <label className={settingsToggleClass(!settings.settingsThreeColumnsOff)}>
        <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={!settings.settingsThreeColumnsOff} onChange={(e) => setSettings({ ...settings, settingsThreeColumnsOff: e.target.checked ? undefined : true })} />
        <OptionText name={<Trans comment="Setting: in a wide enough window, Settings shows a section's parts in a list with the open one's settings beside it (three columns)">Allow 3-column layout</Trans>} description={<Trans comment="Under the Allow 3-column layout setting">When the window is wide enough, use the 3-column layout.</Trans>} />
      </label>
      <SettingsGroup icon={<ListCollapse size={16} aria-hidden="true" />} title={<Trans comment="Settings → Settings layout: the group of how Settings' parts open and fold, which applies only to its 2-column layout">Sections (2-column layout)</Trans>} />
      {/* Settings' own parts: how they start, and whether they stay as they were left (useFolding). */}
      <Field className={SETTINGS_FIELD_CLASS} label={<OptionText name={<Trans comment="Setting: whether the parts of a Settings section start open or folded away">Sections start</Trans>} description={<Trans comment="Under the Sections start setting">Whether Settings sections open expanded or collapsed.</Trans>} />}>
        <select value={settings.settingsStartFolded ? "folded" : "open"} onChange={(e) => setSettings({ ...settings, settingsStartFolded: e.target.value === "folded" || undefined })}>
          <option value="open">{t({ message: "Expanded", comment: "Settings sections start: open" })}</option>
          <option value="folded">{t({ message: "Collapsed", comment: "Settings sections start: folded away" })}</option>
        </select>
      </Field>
      <label className={settingsToggleClass(Boolean(settings.settingsRememberFolds))}>
        <input
          className={SETTINGS_SWITCH_CLASS}
          type="checkbox"
          checked={Boolean(settings.settingsRememberFolds)}
          onChange={(e) => {
            const { settingsFolds: _, ...rest } = settings;
            setSettings(e.target.checked ? { ...rest, settingsRememberFolds: true } : { ...rest, settingsRememberFolds: undefined });
          }}
        />
        <OptionText name={<Trans comment="Setting: Settings' sections open or collapsed as the player left them, kept for next time">Remember sections</Trans>} description={<Trans comment="Under the Remember sections setting">Keep Settings sections open or collapsed as you left them.</Trans>} />
      </label>
      </SubSection>
    </>
  );
}

/**
 * The settings that are choices, how Quiver looks and behaves, which Reset everything puts back to their defaults. Not
 * the player's own things (hidden apps, their folders, the download cache, the sync folder, tokens and sign-ins), nor
 * what they've answered (the setup, notices, usage data, cloud saves turned off: a reset never starts sending saves).
 */
const PREFERENCES: (keyof Settings)[] = [
  "windowsRunner", "projectDetailsClosed", "tvMode", "fullscreen", "systemTitleBar", "closeToTray", "discordPresenceOff",
  "topBarOrder", "topBarHidden", "topBarHome", "topBarColor", "topBarNames", "topBarLayoutTabs", "topBarPageNames", "scale", "scrollSpeed", "smoothScrollOff", "rowWheelCards", "rowHoverOff",
  "settingsStartFolded", "settingsRememberFolds", "settingsFolds", "settingsThreeColumnsOff", "music", "musicVolume", "selectionSoundOff", "uiSounds", "uiSoundGroups", "uiSoundSlots", "layoutOwn", "libraryBackground",
  "libraryBackgroundOpacity", "libraryBackgroundLevel", "libraryBackgroundEffect", "theme", "language", "portableByDefault", "runSetupPrograms", "openOwnLauncher", "downloadsAtOnce",
  "askWhereToInstall", "groupByConsole", "systemFolderNames", "updatesBannerOff", "keys", "pad", "padOff", "padHintsOff",
  "closeComboOff", "closeCombo", "byConsole", "groupBy", "browseShowsLibrary", "browseCards", "librarySort", "libraryTab",
  "libraryFilters", "platforms", "library", "sidebarWidth", "appUpdates", "autoUpdates", "prereleases",
  "previewUpdates", "preferredInstallFormat", "preferFlatpak", "webviewCacheMb", "hardwareAcceleration",
];

const WEBVIEW_CACHE_MIN_MB = 25;
const WEBVIEW_CACHE_DEFAULT_MB = 100;
const WEBVIEW_CACHE_MAX_MB = 1000;

/**
 * Windows WebView2 browser cache (`EBWebView`, webview_cache.rs): shows how much space it uses, lets the player set a
 * cache limit, clear cached images and web files without signing out, and move the folder off the OS drive.
 */
function BrowserCacheSetting() {
  const { config, settings, setSettings } = useLauncher();
  const [status, setStatus] = useState<WebviewCacheStatus | null>(null);
  const [clearing, setClearing] = useState(false);
  const [said, setSaid] = useState<{ text: string; error?: true } | null>(null);

  const savedLimit = Math.min(WEBVIEW_CACHE_MAX_MB, Math.max(WEBVIEW_CACHE_MIN_MB, Math.round(settings.webviewCacheMb ?? WEBVIEW_CACHE_DEFAULT_MB)));
  const [limitDraft, setLimitDraft] = useState(String(savedLimit));
  const [limitError, setLimitError] = useState<string | null>(null);

  // Keep the input in sync if settings reset or change externally.
  useEffect(() => {
    setLimitDraft(String(savedLimit));
    setLimitError(null);
  }, [savedLimit]);

  const load = () => {
    native.webviewCacheStatus().then(setStatus, () => setStatus(null));
  };
  useEffect(() => {
    if (config.os !== "windows") return;
    load();
  }, [config.os]);

  if (config.os !== "windows") return null;

  const applyLimit = (mb: number) => {
    const clamped = Math.min(WEBVIEW_CACHE_MAX_MB, Math.max(WEBVIEW_CACHE_MIN_MB, Math.round(mb)));
    setLimitDraft(String(clamped));
    setLimitError(null);
    if (clamped === savedLimit) return;
    setSettings((s) => (clamped === WEBVIEW_CACHE_DEFAULT_MB ? (({ webviewCacheMb: _, ...rest }) => rest)(s) : { ...s, webviewCacheMb: clamped }));
    setSaid({ text: t`Cache limit updated to ${clamped} MB. Takes effect the next time Quiver starts.` });
  };

  const onLimitChange = (raw: string) => {
    setLimitDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setLimitError(t`Enter a limit between ${WEBVIEW_CACHE_MIN_MB} and ${WEBVIEW_CACHE_MAX_MB} MB.`);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < WEBVIEW_CACHE_MIN_MB || parsed > WEBVIEW_CACHE_MAX_MB) {
      setLimitError(t`Enter a whole number between ${WEBVIEW_CACHE_MIN_MB} and ${WEBVIEW_CACHE_MAX_MB} MB.`);
      return;
    }
    setLimitError(null);
    if (parsed !== savedLimit) {
      setSettings((s) => (parsed === WEBVIEW_CACHE_DEFAULT_MB ? (({ webviewCacheMb: _, ...rest }) => rest)(s) : { ...s, webviewCacheMb: parsed }));
      setSaid({ text: t`Cache limit updated to ${parsed} MB. Takes effect the next time Quiver starts.` });
    }
  };

  const onLimitBlur = () => {
    const trimmed = limitDraft.trim();
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isFinite(parsed)) {
      setLimitDraft(String(savedLimit));
      setLimitError(null);
      return;
    }
    applyLimit(parsed);
  };

  const clear = async () => {
    setSaid(null);
    setClearing(true);
    try {
      await native.webviewCacheClear();
      setSaid({ text: t`Browser cache cleared. Your sign-in and settings were kept.` });
      // WebView2 removes cache files asynchronously on disk; refresh right away and again briefly after.
      load();
      window.setTimeout(load, 800);
    } catch (error) {
      setSaid({ text: String(error), error: true });
    } finally {
      setClearing(false);
    }
  };

  const choose = async () => {
    setSaid(null);
    const picked = await native.pickFolder(t`Choose a folder for Quiver's browser data`, settings.webviewDir ?? status?.dir);
    if (!picked) return;
    setSettings((s) => ({ ...s, webviewDir: picked }));
    setSaid({ text: t`Takes effect the next time Quiver starts. You'll need to sign in again after moving it, and you can delete the old EBWebView folder once Quiver restarts.` });
  };

  const resetDir = () => {
    setSaid(null);
    setSettings(({ webviewDir: _, ...rest }) => rest);
    setSaid({ text: t`Back to the default location the next time Quiver starts.` });
  };

  const cacheSize = status ? sizeLabel(status.cacheBytes) : "";
  const totalSize = status ? sizeLabel(status.totalBytes) : "";

  return (
    <SubSection
      icon={<HardDrive size={17} aria-hidden="true" />}
      title={t({ message: "Browser cache", comment: "Heading in Settings → Quiver App: Windows WebView2 browser data and cache folder (EBWebView)" })}
      summary={t({ message: "Keep WebView2's cached files small", comment: "Settings: short description under the Browser cache heading" })}
      details={t({ message: `Quiver's interface uses Microsoft Edge WebView2 on Windows, which caches artwork and web files inside EBWebView. Cache size is capped automatically at ${savedLimit} MB; you can change the limit, clear cached files without signing out, or move the folder to another drive.`, comment: "Settings: description under the Browser cache heading, while it's open" })}
    >
      <span hidden data-search="EBWebView webview2 appdata disk space browser data cache limit" />
      <p className="save-note m-0 text-[12px] text-muted">
        {status
          ? [
              t`${cacheSize} cached`,
              t`${totalSize} total`,
              plural(status.files, { one: "# file", other: "# files" }),
            ].join(" · ")
          : t`Checking folder size…`}
      </p>
      <Field
        className={SETTINGS_FIELD_CLASS}
        label={<Trans comment="Browser cache setting: maximum HTTP disk cache size in MB">Cache limit</Trans>}
        hint={t`Between ${WEBVIEW_CACHE_MIN_MB} and ${WEBVIEW_CACHE_MAX_MB} MB (default ${WEBVIEW_CACHE_DEFAULT_MB} MB). Applies on restart; WebView2's own profile files still use around 30–50 MB.`}
        error={limitError ?? undefined}
      >
        <div className="browser-cache-limit flex items-center gap-2">
          <input
            className="w-24 rounded-lg border border-line bg-field px-3 py-1.5 text-[13px] text-fg tabular-nums focus:border-accent aria-[invalid=true]:border-danger"
            type="number"
            inputMode="numeric"
            min={WEBVIEW_CACHE_MIN_MB}
            max={WEBVIEW_CACHE_MAX_MB}
            step={1}
            value={limitDraft}
            aria-invalid={Boolean(limitError) || undefined}
            onChange={(e) => onLimitChange(e.target.value)}
            onBlur={onLimitBlur}
            onKeyDown={(e) => {
              if (e.key === "Enter") onLimitBlur();
            }}
          />
          <span className="browser-cache-unit text-[13px] text-muted">MB</span>
          {savedLimit !== WEBVIEW_CACHE_DEFAULT_MB && (
            <button
              type="button"
              className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
              onClick={() => applyLimit(WEBVIEW_CACHE_DEFAULT_MB)}
            >
              <Trans>Use default</Trans>
            </button>
          )}
        </div>
      </Field>
      {status && (
        <div className="save-row cache-folder flex min-h-[38px] flex-wrap items-center gap-2 rounded-lg bg-field px-3 py-2 text-[13px]">
          <span className="save-main flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="save-path break-words text-fg">{settings.webviewDir ? `${settings.webviewDir}\\EBWebView` : status.dir}</span>
            <span className="save-note text-[12px] text-muted">
              {status.isolated
                ? t`Kept beside this portable copy's data folder`
                : settings.webviewDir
                  ? t`Your own folder (applied on restart)`
                  : t`Default Windows WebView2 folder`}
            </span>
          </span>
          <button
            type="button"
            className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
            onClick={() => void native.webviewCacheOpen().catch((e) => setSaid({ text: String(e), error: true }))}
          >
            <FolderOpen size={14} aria-hidden="true" /> <Trans>Open</Trans>
          </button>
          {!status.isolated && (
            <>
              <button
                type="button"
                className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                onClick={() => void choose()}
              >
                <Trans>Change…</Trans>
              </button>
              {settings.webviewDir && (
                <button
                  type="button"
                  className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                  onClick={resetDir}
                >
                  <Trans>Use default</Trans>
                </button>
              )}
            </>
          )}
        </div>
      )}
      <div>
        <Button disabled={clearing} onClick={() => void clear()}>
          {clearing ? <Trans>Clearing…</Trans> : <Trans>Clear browser cache</Trans>}
        </Button>
      </div>
      {said && <p className={said.error ? "save-said error m-0 text-[13px] text-danger" : "save-said m-0 text-[13px] text-fg"}>{said.text}</p>}
    </SubSection>
  );
}

/** Restore and Reset's last: every choice back to its default, asked about first, as it can't be undone. */
function ResetEverything() {
  const { settings, setSettings, setNotice } = useLauncher();
  const [asking, setAsking] = useState(false);
  const reset = () => {
    const next = { ...settings };
    for (const key of PREFERENCES) delete next[key];
    setSettings(next);
    // The window as the defaults have it: not full screen, Quiver's own title bar.
    void native.setFullscreen(false, false).catch(() => {});
    void native.setSystemTitleBar(false).catch(() => {});
    setAsking(false);
    setNotice(t`Settings are back to their defaults.`);
  };
  return (
    <section className="settings-section grid grid-cols-[minmax(0,1fr)] gap-3 border-t-0 pt-0 [&>button]:justify-self-start" aria-label={t`Reset everything to default`} data-no-fold="">
      <SettingsHeading
        icon={<ListRestart size={17} aria-hidden="true" />}
        title={<Trans comment="Heading in Settings → Quiver App → Restore and Reset">Reset everything to default</Trans>}
        summary={t({ message: "Put every setting back as it was", comment: "Settings: short description under the Reset everything to default heading" })}
        details={t({ message: "Every setting goes back to how Quiver first came: its look, the top bar, controls, how apps update and more. Your apps, library, hidden apps, folders and sign-ins stay as they are.", comment: "Settings: description under the Reset everything to default heading" })}
      />
      {asking ? (
        <div className="reset-confirm flex flex-wrap items-center gap-2.5 text-[14px] text-strong" role="group" aria-label={t`Reset everything to default?`}>
          <span>
            <Trans>Reset every setting? This can't be undone.</Trans>
          </span>
          <Button onClick={reset} className="danger bg-[#ef4444]/80 text-white hover:bg-[#ef4444] hover:text-white">
            <Trans comment="Button: confirms putting every setting back to its default">Reset</Trans>
          </Button>
          <Button onClick={() => setAsking(false)}>
            <Trans>Cancel</Trans>
          </Button>
        </div>
      ) : (
        <Button className="justify-self-start" onClick={() => setAsking(true)}>
          <Trans>Reset everything to default…</Trans>
        </Button>
      )}
    </section>
  );
}

/** The first start's setup, again (Settings → Updates + Restore). */
function RunSetupAgain({ onRunSetup }: { onRunSetup: () => void }) {
  return (
    <section className="settings-section grid grid-cols-[minmax(0,1fr)] gap-3 border-t-0 pt-0 [&>button]:justify-self-start" aria-label={t`Run setup again`} data-no-fold="">
      <SettingsHeading
        icon={<RefreshCw size={17} aria-hidden="true" />}
        title={<Trans comment="Heading in Settings → Quiver App → Restore and Reset">Setup</Trans>}
        summary={t({ message: "Run the first start's setup again", comment: "Settings: short description under the Setup heading" })}
        details={t({ message: "The first start's questions, in turn: the language, adding apps from Quiver Launcher 3, where apps install, usage data and signing in.", comment: "Settings: description under the Setup heading" })}
      />
      <Button className="justify-self-start" onClick={onRunSetup}>
        <Trans>Run setup again</Trans>
      </Button>
    </section>
  );
}

/**
 * Quiver Launcher itself in Steam, with its own artwork (src-tauri/steam-art), as Add to Steam puts a game there: to
 * start it from Steam's library, Big Picture or a Steam Deck's Game Mode.
 */
function AddQuiverToSteam() {
  const { config } = useLauncher();
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // As for a game: Steam running Quiver writes its shortcuts as it closes, over Quiver's (lib.rs put_in_steam).
  const blocked = config.steamRunsUs && config.os !== "linux";
  const add = () => {
    setMessage(null);
    setBusy(true);
    native.addQuiverToSteam().then(
      (text) => setMessage({ text }),
      (e) => setMessage({ text: String(e), error: true }),
    ).finally(() => setBusy(false));
  };
  return (
    <div className="settings-section steam-row -mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 border-t-0 pt-0">
      {/* One row as a setting's: its name and a short line on the left, the button on the right. */}
      <div className="steam-row-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 transition-colors duration-180">
        <span className="steam-row-text grid min-w-0 gap-0.5">
          <span className="steam-row-name inline-flex items-center gap-2 text-[14px] font-[550] text-text-2">
            <Trans comment="Setting: adds Quiver Launcher to Steam">Add to Steam</Trans>
          </span>
          <span className="muted text-[12.5px] font-normal text-muted">
            <Trans comment="Settings → Behavior: under Add Quiver Launcher to Steam">Start Quiver from Steam and its Big Picture.</Trans>
          </span>
        </span>
        <Button className="flex-none" disabled={blocked} busy={busy} onClick={add} data-search={t({ message: "shortcut big picture game mode steam deck non-steam", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Add Quiver Launcher to Steam" })}>
          <Trans comment="Button: adds Quiver Launcher to Steam">Add</Trans>
          <FaSteam size={15} className="steam-logo text-[#1a9fff]" aria-hidden="true" />
        </Button>
      </div>
      {blocked && <p className="muted m-0 text-[13px] text-muted">{t`Steam is running Quiver, so it can't add it now. Close Steam and start Quiver on its own, then add it from there.`}</p>}
      {message && (
        <p className={message.error ? "job-error m-0 text-[13px] text-danger" : "muted m-0 text-[13px] text-muted"} role="status">
          {message.text}
        </p>
      )}
    </div>
  );
}

/** The language Quiver shows in, here and in the first start's setup (setup.tsx). */
export function LanguageSetting() {
  const { settings, setSettings } = useLauncher();
  return (
    <Field
      className='in-[.settings-pane]:box-border in-[.settings-pane]:-mr-3 in-[.settings-pane]:ml-5 in-[.settings-pane]:flex in-[.settings-pane]:min-h-12 in-[.settings-pane]:max-w-none in-[.settings-pane]:cursor-pointer in-[.settings-pane]:flex-wrap in-[.settings-pane]:items-center in-[.settings-pane]:justify-between in-[.settings-pane]:gap-x-4 in-[.settings-pane]:gap-y-1 in-[.settings-pane]:rounded-lg in-[.settings-pane]:px-3 in-[.settings-pane]:py-0 in-[.settings-pane]:text-[14px] in-[.settings-pane]:text-text-2 in-[.settings-pane]:transition-[background-color,color] in-[.settings-pane]:duration-180 in-[.settings-pane]:hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.settings-pane]:hover:text-white in-[.settings-pane]:[[data-theme="light"]_&]:hover:text-strong in-[.settings-pane]:[&>.ql-field-label]:text-[14px] in-[.settings-pane]:[&>.ql-field-label]:font-[550] in-[.settings-pane]:[&>.ql-field-label]:text-inherit in-[.settings-pane]:[&>select]:w-auto in-[.settings-pane]:[&>select]:min-w-0 in-[.settings-pane]:[&>select]:max-w-full in-[.settings-pane]:[&>select]:flex-[0_1_220px] in-[.settings-pane]:[&>select]:cursor-pointer in-[.settings-pane]:[&>select]:transition-[background-color,color] in-[.settings-pane]:[&>select]:duration-200 in-[.settings-pane]:[&>select]:hover:border-line in-[.settings-pane]:[&[data-on-control]>select]:bg-[color-mix(in_srgb,var(--accent)_5%,var(--field))]'
      label={<Trans>Language</Trans>}
    >
      <select
        data-search={t({ message: "translation", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Language" })}
        value={settings.language ?? "system"}
        onChange={(e) => setSettings({ ...settings, language: e.target.value === "system" ? undefined : (e.target.value as Language) })}
      >
        <option value="system">{t`Same as the system`}</option>
        {/* Each in itself, so a player finds theirs whatever Quiver shows in now. */}
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** How the library looks, as in its View menu, and Browse's cards; which platforms' apps it shows, the player's tags, importing a Quiver Launcher 3 one, and restoring a backup. */
/** Settings → UI: how Quiver looks. Its interface, its top bar, the library's look and the cards' looks. */
function LookSettings({ topBar }: { topBar?: boolean }) {
  const { settings, setSettings, config } = useLauncher();
  return (
    <>
      <SubSection icon={<AppWindow size={17} aria-hidden="true" />} title={t({ message: "Interface", comment: "Heading in Settings → General: how the launcher looks (full screen, TV mode, size, theme, language)" })}
        summary={t({ message: "Change how Quiver looks", comment: "Settings: short description under the Interface heading" })}
        details={t({ message: "How big Quiver's text and controls are, light or dark, the language it uses, and whether it fills the screen or switches to TV mode for a controller.", comment: "Settings: description under the Interface heading, while it's open" })}
      >
      <SettingsGroup icon={<Palette size={16} aria-hidden="true" />} title={<Trans comment="Settings → Interface: the group of its first settings, the size, theme and language">General UI</Trans>} />
      <InterfaceLook />
      <SettingsGroup icon={<Maximize size={16} aria-hidden="true" />} title={<Trans comment="Settings → Interface: the group of full screen and TV mode">Fullscreen</Trans>} />
      {/* Steam's Game Mode is always full screen (lib.rs in_game_mode). */}
      <TabChoice
        name={<Trans>Full screen</Trans>}
        label={t`Full screen`}
        value={Boolean(settings.fullscreen || config.gameMode)}
        disabled={config.gameMode}
        choices={[
          [false, t({ message: "Window", comment: "Full screen setting: Quiver in a window" }), <AppWindow size={15} aria-hidden="true" />],
          [true, t({ message: "Full screen", comment: "Full screen setting: Quiver filling the screen" }), <Maximize size={15} aria-hidden="true" />],
        ]}
        onChange={(fullscreen) => {
          setSettings({ ...settings, fullscreen });
          void native.setFullscreen(fullscreen, Boolean(settings.systemTitleBar));
        }}
      />
      <TabChoice
        name={<Trans comment="Setting: the launcher's larger, full-screen look for a controller">TV mode</Trans>}
        label={t({ message: "TV mode", comment: "Setting: the launcher's larger, full-screen look for a controller" })}
        search={t({ message: "big picture couch controller", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: TV mode" })}
        value={settings.tvMode ?? "auto"}
        choices={[
          ["auto", t({ message: "In Steam's Game Mode", comment: "TV mode setting: on by itself when the launcher runs in a Steam Deck's Game Mode" }), <Gamepad2 size={15} aria-hidden="true" />],
          ["on", t({ message: "Always", comment: "TV mode setting" }), <Tv size={15} aria-hidden="true" />],
          ["off", t({ message: "Off", comment: "TV mode setting" }), <MonitorOff size={15} aria-hidden="true" />],
        ]}
        onChange={(tv) => setSettings({ ...settings, tvMode: tv === "auto" ? undefined : (tv as "on" | "off") })}
      />
      {/* The window's title bar is in Top Bar (top-bar-buttons.tsx). */}
      </SubSection>
      <TopBarSettings shown={topBar} />
      {/* The library's and Discover's own View options, here too (for the search, and a controller): last, and folded at first. */}
      <SubSection icon={<SlidersHorizontal size={17} aria-hidden="true" />} title={t({ message: "Library look", comment: "Settings section: the library's banners, search bar and playlists, as the library's View options have them" })}
        summary={t({ message: "Customise your library's banners, search bar and playlists", comment: "Settings: short description under the Library look heading" })}
        details={t({ message: "The same options as the library's View menu: the banners, the search bar, where the playlists go and a background picture, with a preview.", comment: "Settings: description under the Library look heading, while it's open" })}
        startFolded
      >
        <ViewOptions inSettings part="library" />
      </SubSection>
      <SubSection icon={<Library size={17} aria-hidden="true" />} title={t({ message: "Cards – Library", comment: "Settings section: how the library's cards look, as the library's View options have it" })}
        summary={t({ message: "Customise your library's cards", comment: "Settings: short description under the Library cards look heading" })}
        details={t({ message: "The same options as the library's View menu: the card layout, names, details and options, and the library's sections, with a preview.", comment: "Settings: description under the Library cards look heading, while it's open" })}
        startFolded
      >
        <ViewOptions groups inSettings part="cards" />
      </SubSection>
      <section
        className={SETTINGS_SECTION_CLASS}
        aria-label={t({ message: "Cards – Discover", comment: "Settings section: how the catalog's cards look in Discover" })}
        data-start-folded=""
      >
        <SettingsHeading
          icon={<Compass size={17} aria-hidden="true" />}
          title={<Trans comment="Settings section: how the catalog's cards look in Discover">Cards – Discover</Trans>}
          summary={t({ message: "Customise Discover's cards", comment: "Settings: short description under the Discover cards look heading" })}
          details={t({ message: "The same options as Discover's View menu: the card style, long names, and what each card shows, with a preview.", comment: "Settings: description under the Discover cards look heading, while it's open" })}
        />
        <BrowseCardOptions />
      </section>
    </>
  );
}

/** Settings → General → Library + Discover: which systems' apps are listed, the tags, and Discover's rows. */
function LibrarySettings() {
  return (
    <SubSection icon={<Library size={17} aria-hidden="true" />} title={t({ message: "Library + Discover", comment: "Heading in Settings → General: the library's and Discover's settings" })}
      summary={t({ message: "Choose which apps you see and manage tags", comment: "Settings: short description under the Library + Discover heading" })}
      details={t({ message: "Which systems' apps your library lists, your own and the catalog's tags, and which rows Discover shows.", comment: "Settings: description under the Library + Discover heading, while it's open" })}
    >
      <SettingsGroup icon={<MonitorSmartphone size={16} aria-hidden="true" />} title={<Trans>Platforms</Trans>} />
      <PlatformChoice />
      <TagSettings />
      {/* The same list as Discover's View menu: untick a row to hide it, and move rows up or down. */}
      <section aria-label={t({ message: "Discover rows", comment: "Settings section: which rows Discover shows, and in what order" })}>
        <SettingsGroup icon={<Rows3 size={16} aria-hidden="true" />} title={<Trans comment="Settings section: which rows Discover shows, and in what order">Discover rows</Trans>} />
        <DiscoverRowOptions />
      </section>
    </SubSection>
  );
}


/**
 * The small sounds Quiver makes as you use it (ui-sound.ts): Off, On, or Advanced, where each is Off, Low or On, and
 * which sound it makes is picked.
 */
function InterfaceSounds({ edit }: { edit: PartEdit }) {
  const settings = edit.s;
  const setSettings = edit.set;
  const slots = settings.uiSoundSlots ?? {};
  const list = useRef<HTMLDivElement>(null);
  const slotNames: Record<SoundSlot, [string, ReactNode]> = {
    cardPick: [t({ message: "Card gets bigger", comment: "Settings → Sounds, Advanced: the sound as a card in Simple is picked and grows" }), <Maximize2 size={15} aria-hidden="true" />],
    cardHover: [t({ message: "Mouse on the picked card", comment: "Settings → Sounds, Advanced: the sound as the mouse goes onto the picked card" }), <MousePointer2 size={15} aria-hidden="true" />],
    buttonHover: [t({ message: "Mouse on a card's button", comment: "Settings → Sounds, Advanced: the sound as the mouse goes onto one of a card's buttons" }), <MousePointerClick size={15} aria-hidden="true" />],
    cardLift: [t({ message: "Card lifts under the mouse", comment: "Settings → Sounds, Advanced: the sound as a card under the mouse lifts a little" }), <ArrowUpFromLine size={15} aria-hidden="true" />],
    rowStep: [t({ message: "Card by card in a row", comment: "Settings → Sounds, Advanced: the sound as the mouse wheel moves card by card in a Grid row" }), <StepForward size={15} aria-hidden="true" />],
    rowSlide: [t({ message: "Row slides", comment: "Settings → Sounds, Advanced: the sound as a row of cards slides along" }), <MoveHorizontal size={15} aria-hidden="true" />],
    pageChange: [t({ message: "Page changes", comment: "Settings → Sounds, Advanced: the sound as the launcher changes page" }), <Layers size={15} aria-hidden="true" />],
    tabSlider: [t({ message: "Tab slider changes", comment: "Settings → Sounds, Advanced: the sound as a tab slider (a choice of buttons side by side) changes" }), <SlidersHorizontal size={15} aria-hidden="true" />],
    focusMove: [t({ message: "Controller or keys move", comment: "Settings → Sounds, Advanced: the sound as a controller or the keys move the selection" }), <Gamepad2 size={15} aria-hidden="true" />],
    settingsNav: [t({ message: "Settings pages and parts", comment: "Settings → Sounds, Advanced: the sound as a Settings page is picked or a part opens or folds" }), <SettingsIcon size={15} aria-hidden="true" />],
  };
  const groupNames: Record<SoundGroup, [string, ReactNode]> = {
    cards: [t({ message: "Cards", comment: "Settings → Sounds: the group of the cards' sounds" }), <RectangleVertical size={15} aria-hidden="true" />],
    rows: [t({ message: "Rows", comment: "Settings → Sounds: the group of the rows' sounds" }), <GalleryHorizontal size={15} aria-hidden="true" />],
    navigation: [t({ message: "Navigation", comment: "Settings → Sounds: the group of the sounds as you move around the launcher" }), <Compass size={15} aria-hidden="true" />],
  };
  // A group's choice: each group's as it is now kept as its own (the one choice for all there was before let go of).
  // Which groups show their sounds (Advanced): only shown here, not a setting, so never a layout's own.
  const [open, setOpen] = useState<Partial<Record<SoundGroup, boolean>>>(() => Object.fromEntries(SOUND_GROUPS.map(([g]) => [g, settings.uiSoundGroups?.[g] === "advanced"])));
  // Its sounds coming or going push what's under it: that fades out and back in as it moves (app.css has the rest).
  const push = (el: HTMLElement) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let next = el.closest(".sound-group")?.nextElementSibling;
    for (; next; next = next.nextElementSibling) next.animate([{ opacity: 1 }, { opacity: 0.15, offset: 0.35 }, { opacity: 1 }], { duration: 450, easing: "ease" });
  };
  const setMode = (g: SoundGroup, v: GroupMode, el: HTMLElement) => {
    const before = groupMode(settings, g);
    if (v === before) return;
    const groups = Object.fromEntries(SOUND_GROUPS.map(([k]) => [k, groupMode(settings, k)])) as Record<SoundGroup, GroupMode>;
    groups[g] = v;
    const kept = Object.fromEntries(Object.entries(groups).filter(([, m]) => m === "off")) as Partial<Record<SoundGroup, "off" | "advanced">>;
    setSettings({ ...settings, uiSoundGroups: kept, uiSounds: undefined, selectionSoundOff: undefined });
    if (open[g]) push(el);
  };
  // Advanced: its sounds shown or hidden; on a group that's off, it's turned on too.
  const advanced = (g: SoundGroup, el: HTMLElement) => {
    const shown = Boolean(open[g]) && groupMode(settings, g) !== "off";
    if (!shown && groupMode(settings, g) === "off") setMode(g, "on", el);
    setOpen({ ...open, [g]: !shown });
    push(el);
  };
  const soundNames: Record<SoundName, [string, ReactNode]> = {
    highClick: [t({ message: "High-pitch click", comment: "Settings → Sounds, Advanced: a sound to pick" }), <ChevronsUp size={14} aria-hidden="true" />],
    lowClick: [t({ message: "Low-pitch click", comment: "Settings → Sounds, Advanced: a sound to pick" }), <ChevronsDown size={14} aria-hidden="true" />],
    whoosh: [t({ message: "Whoosh", comment: "Settings → Sounds, Advanced: a sound to pick" }), <Wind size={14} aria-hidden="true" />],
    highWhoosh: [t({ message: "High quick whoosh", comment: "Settings → Sounds, Advanced: a sound to pick" }), <Zap size={14} aria-hidden="true" />],
    lowWhoosh: [t({ message: "Low whoosh", comment: "Settings → Sounds, Advanced: a sound to pick" }), <Waves size={14} aria-hidden="true" />],
    whoom: [t({ message: "Soft low whoom", comment: "Settings → Sounds, Advanced: a sound to pick" }), <AudioWaveform size={14} aria-hidden="true" />],
  };
  const levels: [SoundLevel, string, ReactNode][] = [
    ["off", t({ message: "Off", comment: "Settings → Sounds, Advanced: a sound's level" }), <VolumeX size={14} aria-hidden="true" />],
    ["low", t({ message: "Low", comment: "Settings → Sounds, Advanced: a sound's level" }), <Volume1 size={14} aria-hidden="true" />],
    ["on", t({ message: "On", comment: "Settings → Sounds, Advanced: a sound's level" }), <Volume2 size={14} aria-hidden="true" />],
  ];
  const own = Object.fromEntries(SLOTS) as Record<SoundSlot, SoundName>;
  const setSlot = (slot: SoundSlot, change: Partial<{ level: SoundLevel; sound: SoundName }>) =>
    setSettings({ ...settings, uiSoundSlots: { ...slots, [slot]: { ...slots[slot], ...change } } });
  // A preview as the mouse goes onto a sound in a dropdown's list (select-picker.ts), as loud as that sound is set.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const hovered = (e: Event) => play((e as CustomEvent<SoundName>).detail, Number((e.target as HTMLElement).dataset.volume ?? 1));
    el.addEventListener(OPTION_HOVER, hovered);
    return () => el.removeEventListener(OPTION_HOVER, hovered);
  }, []);
  return (
    <div className={`${HOME_CHOICE_CLASS} sound-list`} ref={list}>
      {SOUND_GROUPS.map(([group, members]) => {
        const mode = groupMode(settings, group);
        const shown = Boolean(open[group]) && mode !== "off";
        const [title, icon] = groupNames[group];
        return (
          <div className="sound-group" key={group} data-open={shown || undefined}>
            <div className="view-choice sound-group-head -mx-2 flex min-h-10 items-center justify-between gap-3 rounded-lg px-2 py-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] max-[520px]:flex-wrap max-[520px]:gap-y-1.5">
              <span className="view-label with-icon inline-flex flex-1 items-center gap-1.5 text-[14px] font-[550] tracking-normal normal-case text-inherit [&>svg]:shrink-0">
                {icon}
                {title}
                <CustomDot on={edit.differs((x) => groupMode(x, group))} />
              </span>
              {/* Advanced: its sounds shown, each set on its own; pressed again, On, those kept but hidden. */}
              <button
                type="button"
                className="sound-advanced inline-flex h-7 min-h-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-transparent px-2.5 py-0 text-[12.5px] font-medium text-muted transition-colors hover:border-muted hover:text-fg aria-pressed:border-accent aria-pressed:bg-accent/14 aria-pressed:text-accent"
                aria-pressed={shown}
                onClick={(e) => advanced(group, e.currentTarget)}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                {t({ message: "Advanced", comment: "Settings → Sounds, a group of sounds: a button that shows its sounds, each set on its own" })}
              </button>
              <input className={SETTINGS_SWITCH_CLASS} type="checkbox" aria-label={title} checked={mode !== "off"} onChange={(e) => setMode(group, e.target.checked ? "on" : "off", e.currentTarget)} />
            </div>
            {/* Its sounds, shown with Advanced: kept as they are with On or Off, only hidden (and faded out). */}
            <div
              className="sound-slots invisible grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity,visibility] duration-350 ease-in-out [[data-open]>&]:visible [[data-open]>&]:grid-rows-[1fr] [[data-open]>&]:opacity-100 motion-reduce:transition-none"
              inert={!shown}
            >
              <div className="min-h-0 overflow-hidden pl-6">
              {members.map((slot) => {
                const level = slots[slot]?.level ?? "on";
                const picked = slots[slot]?.sound ?? own[slot];
                const volume = level === "low" ? 0.4 : 1;
                const [name, slotIcon] = slotNames[slot];
                return (
                  <div className="view-choice sound-row -mx-2 flex min-h-10 items-center justify-between gap-3 rounded-lg px-2 py-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] max-[520px]:flex-wrap max-[520px]:gap-y-1.5" key={slot}>
                    <span className="view-label with-icon inline-flex flex-1 items-center gap-1.5 text-[13.5px] font-medium tracking-normal normal-case text-inherit [&>svg]:shrink-0">
                      {slotIcon}
                      {name}
                      <CustomDot on={edit.differs((x) => [x.uiSoundSlots?.[slot]?.level ?? "on", x.uiSoundSlots?.[slot]?.sound ?? own[slot]])} />
                    </span>
                    <span className="view-select-wrap with-dot relative flex min-w-0 flex-[0_0_190px]">
                      <span className={`view-select-dot sound-dot pointer-events-none absolute top-1/2 left-[11px] flex -translate-y-1/2 text-muted${level === "off" ? " opacity-40" : ""}`} aria-hidden="true">
                        {soundNames[picked][1]}
                      </span>
                      <select
                        className="view-select h-8 min-w-0 flex-1 cursor-pointer rounded-lg border border-line bg-field pr-3 pl-8 text-[13px] text-fg outline-0 hover:border-muted focus-visible:border-accent focus-visible:shadow-[0_0_0_1px_var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={t`Sound for ${name}`}
                        value={picked}
                        disabled={level === "off"}
                        data-volume={volume}
                        // A preview of the sound picked as the mouse goes onto the dropdown, still closed.
                        onPointerEnter={(e) => e.pointerType === "mouse" && play(picked, volume)}
                        onChange={(e) => setSlot(slot, { sound: e.target.value as SoundName })}
                      >
                        {SOUND_NAMES.map((n) => (
                          <option key={n} value={n}>
                            {soundNames[n][0]}
                          </option>
                        ))}
                      </select>
                      {/* Each sound's icon, for its row in the list (select-picker.ts). */}
                      <span hidden data-option-icons="">
                        {SOUND_NAMES.map((n) => (
                          <span key={n} data-for={n}>
                            {soundNames[n][1]}
                          </span>
                        ))}
                      </span>
                    </span>
                    <div className={HOME_SEGMENTED_CLASS} role="group" aria-label={t`Level of ${name}`}>
                      {levels.map(([v, says, levelIcon]) => (
                        <button key={v} type="button" className={HOME_SEG_BTN_CLASS} aria-pressed={level === v} onClick={() => setSlot(slot, { level: v })}>
                          {levelIcon}
                          {says}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Music behind the launcher (music.ts), as Quiver Launcher 3 had: a file to choose, its volume, and none. Not on a
 * phone, whose picker gives a file without a path to read it by.
 */
function MusicSetting() {
  const musicEdit = usePartEdit("music");
  const soundsEdit = usePartEdit("sounds");
  const settings = musicEdit.s;
  const setSettings = musicEdit.set;
  const problem = useSyncExternalStore(watchMusicProblem, musicProblem);
  const music = settings.music;
  // Quiver's own music (the setup offers it) by its name; a file by its own.
  const builtIn = music === BUILT_IN_MUSIC;
  const name = builtIn ? BUILT_IN_MUSIC_NAME : music?.split(/[\\/]/).pop();
  const volume = Math.round((settings.musicVolume ?? DEFAULT_MUSIC_VOLUME) * 100);
  const choose = async () => {
    // Opening where the last one was.
    const dir = music && name && !builtIn ? music.slice(0, -name.length) : undefined;
    const picked = await native.pickMusic(t`Choose music to play in the background`, dir).catch(() => null);
    if (picked) setSettings({ ...settings, music: picked });
  };
  return (
    <section
      className={SETTINGS_SECTION_CLASS}
      aria-label={t({ message: "Sounds", comment: "Settings → General: the sounds Quiver plays, such as background music" })}
    >
      <SettingsHeading
        icon={<Volume2 size={17} aria-hidden="true" />}
        title={<Trans comment="Settings → General: the sounds Quiver plays, such as background music">Sounds</Trans>}
        summary={t({ message: "Customise Quiver's sounds", comment: "Settings: short description under the Sounds heading" })}
        details={t({ message: "The sounds Quiver plays, such as music of your own in the background while it's open.", comment: "Settings: description under the Sounds heading, while it's open" })}
      />
      <SettingsGroup icon={<Music size={16} aria-hidden="true" />} title={<Trans comment="Settings → Sounds: the group of background music's settings">Background music</Trans>} extra={<LayoutPick edit={musicEdit} />} />
      {/* One row as a setting's: its short name and the file (or none) under it, the buttons on the right. */}
      <div className="steam-row-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 transition-colors duration-180">
        <OptionText
          name={
            <>
              <Trans comment="Setting: the music file played behind Quiver">Music file</Trans>
              <CustomDot on={musicEdit.differs((x) => x.music)} />
            </>
          }
          description={name ?? <Trans comment="Under the Music file setting, while no music is chosen">None chosen. It fades out while you play.</Trans>}
        />
        <div className="music-buttons m-0 flex flex-none flex-wrap gap-2">
          <Button onClick={() => void choose()}>{music ? <Trans>Change…</Trans> : <Trans>Choose music…</Trans>}</Button>
          {music && (
            <Button onClick={() => setSettings({ ...settings, music: undefined })}>
              <Trans comment="Button: no background music, or no background picture">Remove</Trans>
            </Button>
          )}
        </div>
      </div>
      {music && (
        <Field
          className={`${SETTINGS_FIELD_CLASS} settings-dependent [&>.ql-field-label]:ml-5 [&>input]:w-auto [&>input]:min-w-0 [&>input]:max-w-full [&>input]:flex-[0_1_220px]`}
          label={
            <>
              <Trans comment="Background music's volume">Volume</Trans>
              <CustomDot on={musicEdit.differs((x) => x.musicVolume ?? DEFAULT_MUSIC_VOLUME)} />
            </>
          }
        >
          <input className={SETTINGS_RANGE_CLASS} type="range" min={0} max={100} step={5} value={volume} style={{ "--fill": `${volume}%` } as CSSProperties} onChange={(e) => setSettings({ ...settings, musicVolume: Number(e.target.value) / 100 })} />
        </Field>
      )}
      {problem && (
        <p className="job-error m-0 text-[13px] text-danger" role="status">
          {problem}
        </p>
      )}
      <SettingsGroup icon={<Volume2 size={16} aria-hidden="true" />} title={<Trans comment="Settings → Sounds: the group of the small sounds Quiver makes as you use it">Interface sounds</Trans>} extra={<LayoutPick edit={soundsEdit} />} />
      <InterfaceSounds edit={soundsEdit} />
    </section>
  );
}

/** Why apps stay at the top of the apps folder when the others move into system folders: said once over them. */
function staysWhy(why: StaysReason): { title: string; hint: string } {
  switch (why) {
    case "noConsole":
      return { title: t`No system yet`, hint: t`Pick a system to move it, or several for Multi-system.` };
    case "unknown":
      return { title: t`Not found in the catalog`, hint: t`Quiver needs the catalog to know their system. Try again once you're online.` };
    case "own":
      return { title: t`Your own folders and programs`, hint: t`Quiver leaves these where you put them.` };
  }
}
/** The order the reasons are listed in: what the player can do something about first. */
const STAYS_ORDER: StaysReason[] = ["noConsole", "unknown", "own"];

/** A system for an app that has none, picked right where it's said, so it can move into that system's folder. */
/** An app's systems, chosen in the list of apps that stay: one goes in its folder, several in Multi-system. */
function ChooseSystem({ id, name, onPick }: { id: string; name: string; onPick: () => void }) {
  const { consoleNames, consoleFolderOf, settings, config } = useLauncher();
  const { chosen, brands, toggle } = useConsolePicks(id);
  const key = consoleFolderOf(id);
  // Where it goes now: one system's folder, or the multi-system one for several.
  const home = key ? consoleHome(key, settings, consoleNames) : undefined;
  const to = home && ("path" in home ? home.path : home.group.replace(/\//g, config.os === "windows" ? "\\" : "/"));
  return (
    <div className="choose-system-row flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      {chosen.length > 0 && (
        <div className="chips flex flex-wrap gap-1.5">
          {chosen.map((c) => {
            const system = consoleNames[c] ?? c.toUpperCase();
            return (
              <button
                type="button"
                key={c}
                className="chip on inline-flex h-[26px] min-h-0 cursor-pointer items-center rounded-full border border-chip-line bg-chip-bg px-2.5 py-0 text-[12px] font-medium text-chip-fg transition-colors hover:border-accent hover:text-strong"
                aria-label={t`Remove ${system} from ${name}`}
                onClick={() => toggle(c)}
              >
                {system} ×
              </button>
            );
          })}
        </div>
      )}
      <select
        className="choose-system min-w-0 flex-[0_1_13em] rounded-lg border border-line bg-panel px-2 py-1 text-[13px] text-fg focus:border-accent"
        aria-label={chosen.length ? t`Add another system for ${name}` : t`Choose a system for ${name}`}
        value=""
        onChange={(e) => {
          if (!e.target.value) return;
          onPick();
          toggle(e.target.value);
        }}
      >
        <option value="">{chosen.length ? t`Add another…` : t`Choose a system…`}</option>
        {brands.map(({ brand, label, consoles }) => (
          <optgroup key={brand} label={label}>
            {consoles
              .filter((c) => !chosen.includes(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {consoleNames[c.id] ?? c.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {chosen.length > 0 && to && (
        <span className="choose-system-to basis-full text-right text-[12px] text-muted">
          <Trans comment="Where an app goes once its systems are chosen, such as Ports/Multi-system">Goes in {to}</Trans>
        </span>
      )}
    </div>
  );
}

/**
 * Where a path's tail starts (at the separator before its last `segments` folder names, kept with it), for showing the
 * distinguishing end whole while what it's in shortens.
 */
const pathCut = (path: string, segments = 1) => {
  let trimmed = path.replace(/[\\/]+$/, "");
  let cut = 0;
  for (let i = 0; i < segments; i++) {
    const next = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
    if (next <= 0) break;
    cut = next;
    trimmed = trimmed.slice(0, next);
  }
  return cut;
};

/**
 * A folder's path on one line: what it's in cut short where there isn't room, then "…" and its own folder's name
 * (or parent + name when two rows share the same folder name), flush (text-overflow's ellipsis left a gap like a space
 * after it).
 */
function FolderPath({ path, segments = 1 }: { path: string; segments?: number }) {
  const head = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const el = head.current;
    if (!el) return;
    const check = () => setCut(el.scrollWidth > el.clientWidth + 0.5);
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    return () => watch.disconnect();
  }, [path, segments]);
  const at = pathCut(path, segments);
  return (
    <span className="apps-folder-path flex min-w-0 whitespace-nowrap" data-cut={cut || undefined}>
      <span ref={head} className="apps-folder-path-head min-w-0 overflow-hidden">
        {path.slice(0, at)}
      </span>
      <span className="min-w-0 max-w-full flex-none truncate [[data-cut]>&]:before:content-['…']">{path.slice(at)}</span>
    </span>
  );
}

/** What a move came to: how many moved, then any that couldn't (still where they were) and any old files left behind. */
type MoveOutcome = { text: string; error?: boolean; left?: string[]; failed?: { folder: string; why: string }[] };
function MoveMessage({ message }: { message: MoveOutcome }) {
  return (
        <div className={message.error ? "job-error text-[13px] text-danger" : "muted text-[13px] text-muted"} role="status">
          <p>{message.text}</p>
          {message.failed?.length ? (
            <>
              <p>
                {plural(message.failed.length, {
                  one: "This one couldn't move. It's still where it was, with all its files, and plays from there:",
                  other: "These couldn't move. They're still where they were, with all their files, and play from there:",
                })}
              </p>
              <ul className="apps-left mt-1 break-words pl-[18px] text-[12px]">
                {message.failed.map((f) => (
                  <li key={f.folder}>
                    <strong>{f.folder}</strong>: {f.why}.
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {message.left?.length ? (
            <>
              <p>{t`These old copies moved safely, but some of their files were in use and stayed behind. You can delete them:`}</p>
              <ul className="apps-left mt-1 break-words pl-[18px] text-[12px]">
                {message.left.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
  );
}

/**
 * The apps folders: the default, which new apps install in, and each other
 * one the player's apps are kept in (Quiver Launcher 3's, or the one before a
 * Change…). Changing the default keeps every app where it is unless the player
 * asks to move them too; another folder's apps can be moved into the default,
 * or it can become the default itself. A move asks first, says what's moving,
 * and a bar shows how many have moved, and how far a copy to another drive
 * has got.
 */
export function AppsFolder({ inSetup, onBusy }: { inSetup?: boolean; onBusy?: (busy: boolean) => void } = {}) {
  const { config, jobs, movableApps, switchAppsFolder, relocateAppsFolder, reconnectMissingApps, dismissMissingInstalls, moveApps, settings, setSettings, sortPlan, moveApp, installs, catalog, library } = useLauncher();
  const [asking, setAsking] = useState<{ to: string } | null>(null);
  // Moving the apps along is the player's choice; keeping them where they are is instant and first.
  const [keep, setKeep] = useState(true);
  const [bring, setBring] = useState(true);
  // The other apps folder whose apps the player asked to move into the default.
  const [bringing, setBringing] = useState<AppsFolderRow | null>(null);
  // A missing apps folder (or set of missing apps) the player located at a new path, ready to confirm.
  const [locating, setLocating] = useState<{ target: { path: string; apps: MovingApp[]; changeDefault: boolean }; to: string; found: { id: string; dir: string }[] } | null>(null);
  const [moving, setMoving] = useState<AppsMoving | null>(null);
  // Measuring the apps against the drive's free space takes a while for many: said while it does, with nothing to press.
  const [checking, setChecking] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<MoveOutcome | null>(null);
  const [states, setStates] = useState<Record<string, { exists: boolean; free?: number | null }>>({});
  const [missingIds, setMissingIds] = useState<string[]>([]);
  // Which folder rows have their missing-apps list expanded, and which row is confirming a Dismiss missing action.
  const [expandedMissing, setExpandedMissing] = useState<Record<string, boolean>>({});
  const [confirmingDismiss, setConfirmingDismiss] = useState<string | null>(null);
  const [recheck, setRecheck] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const busy = Object.values(jobs).some((j) => !("error" in j));
  const { placed } = movableApps();
  const dir = config.appsDir;
  const folders = useMemo(() => listAppsFolders(installs, dir), [installs, dir]);
  const [home, ...others] = folders;
  const count = home.apps.length;
  const kept = others.reduce((n, f) => n + f.apps.length, 0);
  const rows = useMemo(() => appsFolderRows(folders, installs, new Set(missingIds), states), [folders, installs, missingIds, states]);
  const [homeRow] = rows;
  const homeExists = states[dir]?.exists !== false;
  const visibleRows = inSetup ? [homeRow] : rows;
  useEffect(() => {
    // Only where new apps go changing moves nothing, and needs no bar.
    const off = native.onAppsMoving((m) => m.total > 0 && setMoving(m));
    return () => void off.then((stop) => stop());
  }, []);
  useEffect(() => {
    const onFocus = () => setRecheck((n) => n + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  const checkAndReconnect = async (announce: boolean, alive: () => boolean) => {
    const folderPaths = folders.map((f) => f.path);
    const checkable = [...folders.flatMap((f) => f.apps), ...placedApps(installs)];
    const [folderStates, rawMissing] = await Promise.all([
      native.appsFolderStates(folderPaths).catch(() => folderPaths.map(() => ({ exists: true }))),
      checkable.length ? native.missingApps(checkable).catch(() => []) : Promise.resolve([]),
    ]);
    if (!alive()) return;
    const nextStates: Record<string, { exists: boolean; free?: number | null }> = Object.fromEntries(
      folderPaths.map((p, i) => [p, folderStates?.[i] ?? { exists: true }]),
    );
    let missing = rawMissing ?? [];
    let reconnectedCount = 0;
    // Automatically reconnect any missing apps already sitting in another (or reorganized) configured folder.
    if (!inSetup && !busy && !moving && missing.length > 0) {
      const missingSet = new Set(missing);
      const seen = new Set<string>();
      let remaining = checkable.filter((a) => missingSet.has(a.id) && !seen.has(a.id) && seen.add(a.id));
      const existingCandidates = folders.filter((f) => nextStates[f.path]?.exists !== false);
      const matches: { to: string; found: { id: string; dir: string }[] }[] = [];
      for (const cand of existingCandidates) {
        if (!remaining.length) break;
        const matched = await native.findAppsInFolder(cand.path, undefined, remaining).catch(() => null);
        if (!alive()) return;
        if (matched?.apps.length && samePath(matched.folder, cand.path)) {
          matches.push({ to: cand.path, found: matched.apps });
          const matchedIds = new Set(matched.apps.map((a) => a.id));
          remaining = remaining.filter((a) => !matchedIds.has(a.id));
        }
      }
      if (matches.length > 0 && alive()) {
        reconnectedCount = await reconnectMissingApps(matches).catch(() => 0);
        // `reconnectMissingApps` updates `installs`, which re-runs this effect (setting `live = false`); still show
        // the status message as long as the settings section itself is mounted.
        if (reconnectedCount > 0 && mounted.current) {
          const singleTo = matches.length === 1 ? matches[0].to : null;
          setMessage({
            text: singleTo
              ? plural(reconnectedCount, {
                  one: `Found # moved app in ${singleTo}.`,
                  other: `Found # moved apps in ${singleTo}.`,
                })
              : plural(reconnectedCount, {
                  one: "Found # moved app in your folders.",
                  other: "Found # moved apps in your folders.",
                }),
          });
        }
        if (!alive()) return;
        if (reconnectedCount > 0) {
          const matchedIds = new Set(matches.flatMap((m) => m.found.map((a) => a.id)));
          missing = missing.filter((id) => !matchedIds.has(id));
        }
      }
    }
    // Check existence for any unlisted missing placed-app parent folders too so we know if their folder is gone.
    if (missing.length > 0) {
      const missingSet = new Set(missing);
      const extraPaths: string[] = [];
      for (const app of placedApps(installs)) {
        if (!missingSet.has(app.id)) continue;
        const p = parentOf(app.dir!) || app.dir!;
        if (!folderPaths.some((fp) => samePath(fp, p)) && !extraPaths.some((ep) => samePath(ep, p))) extraPaths.push(p);
      }
      if (extraPaths.length) {
        const extraStates = await native.appsFolderStates(extraPaths).catch(() => extraPaths.map(() => ({ exists: true })));
        if (!alive()) return;
        extraPaths.forEach((p, i) => {
          nextStates[p] = extraStates?.[i] ?? { exists: true };
        });
      }
    }
    setStates(nextStates);
    setMissingIds(missing);
    if (reconnectedCount === 0 && announce) {
      setMessage({
        text:
          missing.length > 0
            ? plural(missing.length, {
                one: "Checked your folders. # app still not found.",
                other: "Checked your folders. # apps still not found.",
              })
            : checkable.length > 0
              ? plural(checkable.length, {
                  one: "All # app found.",
                  other: "All # apps found.",
                })
              : t`No installed apps to check.`,
      });
    }
  };
  useEffect(() => {
    let live = true;
    void checkAndReconnect(false, () => live);
    return () => void (live = false);
  }, [folders, installs, moving, inSetup, busy, recheck]); // eslint-disable-line react-hooks/exhaustive-deps
  const desktop = config.os !== "android" && config.os !== "ios";
  // Quiver Launcher 3's apps folders, which a row says it's from: the folder the player shouldn't delete yet.
  const [v3Folders, setV3Folders] = useState<string[]>([]);
  useEffect(() => {
    if (!desktop || !others.length) return;
    let live = true;
    native.v3AppsFolders().then((found) => live && setV3Folders(found), () => {});
    return () => void (live = false);
  }, [desktop, others.length]);
  const fromV3 = (path: string) => v3Folders.some((f) => samePath(f, path));
  // A path's separator as the player's system writes it, for the help on console folders.
  const slash = config.os === "windows" ? "\\" : "/";
  const example = settings.systemFolderNames === "full" ? "Nintendo 64" : "N64";
  const { moves: unsorted, stays } = sortPlan();
  // Sorting the apps already installed into console folders: how many of how many have moved.
  const [sorting, setSorting] = useState<{ done: number; total: number } | null>(null);
  const [showStays, setShowStays] = useState(false);
  // How the last move into system folders went, said there rather than with the folders above.
  const [sorted, setSorted] = useState<MoveOutcome | null>(null);
  // Apps given systems in the list just now: they stay in it, to add more systems (several go in Multi-system).
  const [picked, setPicked] = useState<{ id: string; folder: string }[]>([]);
  const noSystem = [...stays.filter((a) => a.why === "noConsole"), ...picked.filter((p) => installs[p.id] && !stays.some((a) => a.id === p.id))];
  const idle = !asking && !bringing && !locating && !moving && !checking && !scanning && !sorting;
  // A move under way, or the check before it: the setup's own buttons wait for it.
  const working = Boolean(moving || checking || scanning || sorting);
  useEffect(() => onBusy?.(working), [working]); // eslint-disable-line react-hooks/exhaustive-deps
  const waitTitle = busy ? t`Wait for downloads to finish first` : undefined;
  const homeAllMissing = count > 0 && homeRow.missing.length === homeRow.apps.length;
  const homeHasLiveApps = count > 0 && homeExists && !homeAllMissing;
  const folderLeaf = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || undefined;
  const pick = async () => {
    setMessage(null);
    const to = await native.pickFolder(t`Choose where to install apps`, dir);
    if (!to) return;
    if (samePath(to, dir)) return setMessage({ text: t`Apps already install there.`, error: true });
    if ((!homeExists || homeAllMissing) && count > 0) {
      const missingHere = homeRow.missing.length ? homeRow.missing : home.apps;
      setScanning(true);
      const matched = await native.findAppsInFolder(to, folderLeaf(dir), missingHere).catch(() => ({ folder: to, apps: [] }));
      setScanning(false);
      if (matched.apps.length > 0) {
        const clash = folderClash(matched.folder, folders.filter((f) => !f.default));
        if (clash) return setMessage({ text: clash, error: true });
        setLocating({ target: { path: home.path, apps: missingHere, changeDefault: true }, to: matched.folder, found: matched.apps });
        return;
      }
    }
    const clash = folderClash(to, folders);
    if (clash) return setMessage({ text: clash, error: true });
    setKeep(true);
    setBring(true);
    setAsking({ to });
  };
  const locate = async (row: MissingFolderRow) => {
    setMessage(null);
    const picked = await native.pickFolder(t`Choose where this folder moved to`, row.path);
    if (!picked) return;
    if (samePath(picked, row.path)) return setMessage({ text: t`That's the same folder that wasn't found. Choose where you moved it to.`, error: true });
    const appsToFind = row.missing.length ? row.missing : row.apps;
    const allMissing = row.apps.length > 0 && appsToFind.length === row.apps.length;
    setScanning(true);
    const matched = await native.findAppsInFolder(picked, folderLeaf(row.path), appsToFind).catch(() => ({ folder: picked, apps: [] }));
    setScanning(false);
    if (!matched.apps.length) {
      return setMessage({
        text: plural(appsToFind.length, {
          one: `Your app wasn't found in ${picked}. Choose the folder that has your apps in it.`,
          other: `None of those # apps were found in ${picked}. Choose the folder that has your apps in it.`,
        }),
        error: true,
      });
    }
    const clash = folderClash(matched.folder, folders.filter((other) => !samePath(other.path, row.path)));
    if (clash) return setMessage({ text: clash, error: true });
    setLocating({
      target: { path: row.path, apps: appsToFind, changeDefault: row.default && (!homeExists || allMissing) },
      to: matched.folder,
      found: matched.apps,
    });
  };
  const confirmLocate = () => {
    if (!locating) return;
    const { target, to, found } = locating;
    setLocating(null);
    setMessage(null);
    relocateAppsFolder(target.path, to, found, { changeDefault: target.changeDefault }).then(
      () =>
        setMessage({
          text:
            found.length === target.apps.length
              ? plural(found.length, {
                  one: `Updated # app to ${to}.`,
                  other: `Updated # apps to ${to}.`,
                })
              : t`Updated ${found.length} of ${plural(target.apps.length, { one: "# app", other: "# apps" })} to ${to}.`,
        }),
      (e) => setMessage({ text: String(e), error: true }),
    );
  };
  const scanFolders = async () => {
    setMessage(null);
    setScanning(true);
    try {
      await checkAndReconnect(true, () => true);
    } finally {
      setScanning(false);
    }
  };
  const dismissMissing = async (row: MissingFolderRow) => {
    const ids = row.missing.map((a) => a.id);
    setConfirmingDismiss(null);
    setExpandedMissing((prev) => ({ ...prev, [row.path]: false }));
    setMessage(null);
    try {
      const removed = await dismissMissingInstalls(ids);
      setMissingIds((prev) => prev.filter((id) => !ids.includes(id)));
      if (removed > 0) {
        setMessage({
          text: plural(removed, {
            one: "Dismissed # missing app. Your library entry and saves were kept.",
            other: "Dismissed # missing apps. Your library entries and saves were kept.",
          }),
        });
      }
    } catch (e) {
      setMessage({ text: String(e), error: true });
    }
  };
  const appName = (app: MovingApp) => {
    const entry = catalog[app.id];
    if (entry?.name) return entry.name;
    const item = library.find((i) => i.id === app.id);
    return item?.local?.name ?? app.folder;
  };
  const selectFolder = (to: string) => {
    setAsking(null);
    setMessage(null);
    switchAppsFolder(to).then(
      () =>
        setMessage({
          text: count
            ? plural(count, {
                one: `New apps install in ${to}. Your # installed app stays where it is and plays from there.`,
                other: `New apps install in ${to}. Your # installed apps stay where they are and play from there.`,
              })
            : t`New apps install in ${to}.`,
        }),
      (e) => setMessage({ text: String(e), error: true }),
    );
  };
  /** Checks there's room, then moves: the default's apps when `inside`, and those of the folders in `from`. */
  const checkThenMove = async (to: string, inside: boolean, from: AppsFolderRow[]) => {
    setAsking(null);
    setBringing(null);
    setMessage(null);
    setChecking(true);
    const apps = [...(inside ? home.apps : []), ...from.flatMap((f) => f.apps)];
    const refused = await native.appsFolderRefusal(to, apps).catch((e) => String(e));
    if (refused) {
      setChecking(false);
      return setMessage({ text: refused, error: true });
    }
    const n = (inside && !samePath(to, dir) ? count : 0) + from.reduce((s, f) => s + f.apps.length, 0);
    // Nothing to move (only where new apps go changes): no bar for it.
    if (n) setMoving({ done: 0, total: n, folder: "", copied: 0, size: 0 });
    setChecking(false);
    moveApps(to, { inside, from: from.map((f) => f.path) }).then(
      ({ moved, left, failed }) =>
        setMessage(
          failed.length
            ? { text: t`Moved ${moved} of ${plural(moved + failed.length, { one: "# app", other: "# apps" })}.`, error: true, left, failed }
            : { text: moved ? t`Moved ${plural(moved, { one: "# app", other: "# apps" })}.` : t`New apps install here.`, left },
        ),
      (e) => setMessage({ text: String(e), error: true }),
    ).finally(() => setMoving(null));
  };
  /** Moves each installed app at the top of an apps folder, or in a system folder now elsewhere, into its system's folder, one at a time. */
  const sort = async () => {
    setMessage(null);
    setSorted(null);
    const apps = unsorted;
    const failed: { folder: string; why: string }[] = [];
    const left: string[] = [];
    // The system folders apps leave (Ports\N64, when they're named in full now): gone once they're empty.
    const emptied = new Set<string>();
    setSorting({ done: 0, total: apps.length });
    for (const [n, app] of apps.entries()) {
      try {
        const was = installs[app.id];
        const moved = await moveApp(app.id, app.to);
        if (was?.group && was.dir) emptied.add(parentOf(was.dir));
        if (moved.left) left.push(moved.left);
      } catch (e) {
        failed.push({ folder: app.folder, why: e instanceof Error ? e.message : String(e) });
      }
      setSorting({ done: n + 1, total: apps.length });
    }
    for (const folder of emptied) await native.removeEmptyConsoleFolder(folder).catch(() => {});
    // And any others left empty before: by renaming system folders once, or by an earlier move.
    await native.removeEmptySystemFolders().catch(() => {});
    setSorting(null);
    const n = apps.length;
    setSorted(
      failed.length
        ? { text: t`Moved ${n - failed.length} of ${plural(n, { one: "# app", other: "# apps" })}.`, error: true, left, failed }
        : { text: t`Moved ${plural(n, { one: "# app", other: "# apps" })} into system folders.`, left },
    );
    // What stays at the top of the apps folder is listed below, open, so the player sees why.
    setShowStays(true);
  };
  const open = (path: string) => void native.openAppsFolder(path).catch((e) => setMessage({ text: String(e), error: true }));
  // When two visible rows share the same last folder name (e.g. "Apps"), keep the parent folder visible so they're distinguishable.
  const leafCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of visibleRows) {
      const leaf = folderLeaf(r.path)?.toLowerCase();
      if (leaf) counts.set(leaf, (counts.get(leaf) ?? 0) + 1);
    }
    return counts;
  }, [visibleRows]);
  return (
    <section className="settings-section apps-folder grid grid-cols-[minmax(0,1fr)] gap-3 border-t-0 pt-0 [&>button]:justify-self-start" aria-label={t`Apps folders`}>
      {!inSetup && desktop && (
        <div className="apps-folders-bar flex max-w-[760px] flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="muted m-0 text-[13px] text-muted">
            <Trans>Check your folders for moved or missing apps.</Trans>
          </p>
          <Button disabled={busy || !idle || scanning} title={waitTitle} onClick={() => void scanFolders()}>
            <RefreshCw size={14} aria-hidden="true" />
            <Trans>Scan folders</Trans>
          </Button>
        </div>
      )}
      {/* The folders first, the page's main thing; then where in them new apps go. */}
      <ul className="apps-folders m-0 grid max-w-[760px] list-none gap-2 p-0">
        {visibleRows.map((f) => {
          const state = states[f.path];
          const notFound = state?.exists === false;
          const missingCount = f.missing.length;
          const allMissing = f.apps.length > 0 && missingCount === f.apps.length;
          const hasMissing = missingCount > 0;
          const leaf = folderLeaf(f.path)?.toLowerCase();
          const pathSegments = leaf && (leafCounts.get(leaf) ?? 0) > 1 ? 2 : 1;
          const expanded = Boolean(expandedMissing[f.path]);
          const confirming = confirmingDismiss === f.path;
          const status = notFound
            ? ` · ${t`Folder not found — is its drive connected?`}`
            : state?.free != null
              ? ` · ${t`${space(state.free)} free`}`
              : "";
          const missingList = expanded
            ? [...f.missing].sort((a, b) => appName(a).localeCompare(appName(b)))
            : [];
          return (
            <li
              key={f.path}
              className="apps-folder-row flex flex-col overflow-hidden rounded-lg border border-line data-[default]:border-line-strong data-[default]:bg-panel"
              data-default={f.default || undefined}
            >
              <div className="apps-folder-main grid gap-2.5 px-3.5 py-3">
                <div className="apps-folder-info grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
                  {/* On one line: what it's in shortened first, its own name (and parent if ambiguous) kept; full path on hover. */}
                  <p className="apps-folder-name m-0 flex min-w-0 flex-nowrap items-center gap-2 font-semibold text-strong" title={f.path}>
                    <FolderPath path={f.path} segments={pathSegments} />
                    {f.default && (
                      <span className="apps-folder-badge flex-none rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">
                        {t`Default`}
                      </span>
                    )}
                  </p>
                  <p className={notFound ? "job-error m-0 break-words text-[13px] text-danger" : "muted m-0 break-words text-[13px] text-muted"}>
                    {f.default ? t`New apps install here.` : fromV3(f.path) ? t`From Quiver Launcher 3. Keep this folder until you move its apps.` : t`Kept here from before.`} {plural(f.apps.length, { one: "# app", other: "# apps" })}
                    {status}
                  </p>
                </div>
                {idle && (
                  <div className="row flex flex-none flex-wrap gap-2">
                    {notFound ? (
                      <>
                        {f.apps.length > 0 && (
                          <Button className="flex-none whitespace-nowrap" variant="main" disabled={busy} title={waitTitle} onClick={() => void locate(f)}>
                            <Trans>Locate moved folder…</Trans>
                          </Button>
                        )}
                        {f.default && (
                          <Button className="flex-none whitespace-nowrap" disabled={busy} title={waitTitle} onClick={() => void pick()}>
                            <Trans>Change default…</Trans>
                          </Button>
                        )}
                      </>
                    ) : (
                      <>
                        {allMissing && (
                          <Button className="flex-none whitespace-nowrap" disabled={busy} title={waitTitle} onClick={() => void locate(f)}>
                            <Trans>Find in another folder…</Trans>
                          </Button>
                        )}
                        {!f.unlisted && (
                          <Button className="flex-none whitespace-nowrap" onClick={() => open(f.path)} disabled={state ? !state.exists : false}>
                            <Trans>Open</Trans>
                          </Button>
                        )}
                        {f.default ? (
                          <Button className="flex-none whitespace-nowrap" disabled={busy} title={waitTitle} onClick={() => void pick()}>
                            <Trans>Change default…</Trans>
                          </Button>
                        ) : allMissing || f.unlisted ? null : (
                          <>
                            <Button className="flex-none whitespace-nowrap" disabled={busy} title={waitTitle} onClick={() => setBringing(f)}>
                              <Trans>Move into default</Trans>
                            </Button>
                            <Button className="flex-none whitespace-nowrap" disabled={busy} title={waitTitle} onClick={() => selectFolder(f.path)}>
                              <Trans>Make default</Trans>
                            </Button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
              {!inSetup && hasMissing && (
                <div className="apps-folder-missing border-t border-line bg-danger/[0.06]">
                  <button
                    type="button"
                    className="apps-folder-missing-toggle flex min-h-9 w-full cursor-pointer items-center justify-between gap-2.5 rounded-none border-0 bg-transparent px-3.5 py-2 text-left text-[13px] font-medium text-inherit shadow-none transition-colors hover:bg-fg/5"
                    aria-expanded={expanded}
                    onClick={() => {
                      setExpandedMissing((prev) => ({ ...prev, [f.path]: !prev[f.path] }));
                      if (confirming) setConfirmingDismiss(null);
                    }}
                  >
                    <span className={notFound ? "apps-folder-missing-label muted inline-flex items-center gap-1.5 font-medium text-muted" : "apps-folder-missing-label warning inline-flex items-center gap-1.5 font-medium text-danger"}>
                      {!notFound && <AlertTriangle size={14} aria-hidden="true" />}
                      {notFound
                        ? plural(missingCount, { one: "# app recorded in this folder", other: "# apps recorded in this folder" })
                        : plural(missingCount, { one: "# app not found in this folder", other: "# apps not found in this folder" })}
                    </span>
                    <span className="apps-folder-missing-hint muted inline-flex flex-none items-center gap-1 text-[12px] text-muted">
                      {expanded ? t`Hide list` : t`View list`}
                      <ChevronDown size={14} className={expanded ? "apps-folder-chevron open rotate-180 transition-transform duration-150" : "apps-folder-chevron transition-transform duration-150"} aria-hidden="true" />
                    </span>
                  </button>
                  {expanded && (
                    <div className="apps-folder-missing-body grid gap-3 px-3.5 pb-3">
                      <div className="apps-folder-missing-scroll max-h-[220px] overflow-y-auto border-t border-line pt-2.5 pr-1 pb-0.5">
                        <ul className="apps-folder-missing-list m-0 grid list-none auto-rows-max grid-cols-[repeat(auto-fill,minmax(220px,1fr))] content-start gap-x-[18px] gap-y-1.5 p-0 text-[13px] leading-[1.45] text-fg">
                          {missingList.map((app) => (
                            <li key={app.id} className="min-w-0 truncate leading-[1.45]" title={app.dir ?? app.folder}>
                              {appName(app)}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {idle && (
                        confirming ? (
                          <div className="apps-folder-missing-confirm flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-2 text-[13px]">
                            <p className="m-0 flex-[1_1_240px]">
                              {plural(missingCount, {
                                one: "Dismiss # missing app? It will be marked as not installed — your library entry and saves stay.",
                                other: "Dismiss # missing apps? They'll be marked as not installed — your library entries and saves stay.",
                              })}
                            </p>
                            <div className="row flex flex-none flex-wrap gap-2">
                              <Button onClick={() => setConfirmingDismiss(null)}>
                                <Trans>Cancel</Trans>
                              </Button>
                              <Button variant="danger" disabled={busy} title={waitTitle} onClick={() => void dismissMissing(f)}>
                                <Trans>Dismiss missing</Trans>
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="apps-folder-missing-footer flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-2">
                            <p className="muted m-0 flex-[1_1_240px] text-[12px] text-muted">
                              <Trans>Dismissing clears their installed state while keeping them in your library and keeping your saves.</Trans>
                            </p>
                            <div className="apps-folder-missing-actions flex flex-none flex-wrap justify-end gap-2">
                              {!notFound && !allMissing && (
                                <Button disabled={busy} title={waitTitle} onClick={() => void locate(f)}>
                                  <Trans>Find in another folder…</Trans>
                                </Button>
                              )}
                              <Button disabled={busy} title={waitTitle} onClick={() => setConfirmingDismiss(f.path)}>
                                {plural(missingCount, { one: "Dismiss missing (#)", other: "Dismiss missing (#)" })}
                              </Button>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {asking ? (
        <Panel className="move-confirm max-w-[620px] border-accent" role="group" aria-label={t`Change the default apps folder`} heading="h4" title={t`Install new apps in ${asking.to} from now on?`}>
          {homeHasLiveApps && (
            <div className="move-choice grid gap-1.5" role="radiogroup">
              <label className="toggle flex cursor-pointer items-center gap-2 text-[13px] text-text-3">
                <input type="radio" name="apps-keep" checked={keep} onChange={() => setKeep(true)} />
                <span>{plural(count, { one: `Keep your # installed app where it is, in ${dir}`, other: `Keep your # installed apps where they are, in ${dir}` })}</span>
              </label>
              <label className="toggle flex cursor-pointer items-center gap-2 text-[13px] text-text-3">
                <input type="radio" name="apps-keep" checked={!keep} onChange={() => setKeep(false)} />
                <span>{plural(count, { one: `Move it to ${asking.to} too`, other: `Move them to ${asking.to} too` })}</span>
              </label>
            </div>
          )}
          {count > 0 && !homeHasLiveApps && (
            <p className="muted m-0 text-[13px] text-muted">
              {plural(count, {
                one: `Your # installed app in ${dir} wasn't found in ${asking.to}. It will stay listed under ${dir} until you locate its folder or reconnect its drive.`,
                other: `Your # installed apps in ${dir} weren't found in ${asking.to}. They will stay listed under ${dir} until you locate their folder or reconnect their drive.`,
              })}
            </p>
          )}
          {!keep && homeHasLiveApps && kept > 0 && (
            <label className="toggle flex cursor-pointer items-center gap-2 text-[13px] text-text-3">
              <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={bring} onChange={(e) => setBring(e.target.checked)} />
              {plural(kept, { one: "Include # app from your other apps folders", other: "Include # apps from your other apps folders" })}
            </label>
          )}
          {!keep && homeHasLiveApps && <MoveNotes placed={placed} />}
          <div className="ql-actions">
            <Button onClick={() => setAsking(null)}>
              <Trans>Cancel</Trans>
            </Button>
            <Button variant="main" onClick={() => (keep || !homeHasLiveApps ? selectFolder(asking.to) : void checkThenMove(asking.to, true, bring ? others : []))}>
              {keep || !homeHasLiveApps ? t`Use this folder` : t`Move apps`}
            </Button>
          </div>
        </Panel>
      ) : locating ? (
        <Panel
          className="move-confirm max-w-[620px] border-accent"
          role="group"
          aria-label={t`Locate moved apps folder`}
          heading="h4"
          title={
            locating.found.length === locating.target.apps.length
              ? plural(locating.found.length, {
                  one: `Found your app in ${locating.to}.`,
                  other: `Found all # apps in ${locating.to}.`,
                })
              : t`Found ${locating.found.length} of ${plural(locating.target.apps.length, { one: "# app", other: "# apps" })} in ${locating.to}.`
          }
        >
          <p className="muted m-0 text-[13px] text-muted">
            {locating.found.length === locating.target.apps.length
              ? locating.target.changeDefault
                ? t`Use this folder as your default apps folder and update their locations? No files will be moved.`
                : t`Update their locations to this folder? No files will be moved.`
              : plural(locating.target.apps.length - locating.found.length, {
                  one: `Update the ones found here? The other # wasn't found in this folder and will stay listed as not found. No files will be moved.`,
                  other: `Update the ones found here? The other # weren't found in this folder and will stay listed as not found. No files will be moved.`,
                })}
          </p>
          <div className="ql-actions">
            <Button onClick={() => setLocating(null)}>
              <Trans>Cancel</Trans>
            </Button>
            <Button variant="main" onClick={confirmLocate}>
              <Trans>Use this folder</Trans>
            </Button>
          </div>
        </Panel>
      ) : bringing ? (
        <Panel
          className="move-confirm max-w-[620px] border-accent"
          role="group"
          aria-label={t`Move apps into the default folder`}
          heading="h4"
          title={plural(bringing.apps.length, { one: `Move # app from ${bringing.path} into ${dir}?`, other: `Move # apps from ${bringing.path} into ${dir}?` })}
        >
          <MoveNotes placed={placed} />
          <div className="ql-actions">
            <Button onClick={() => setBringing(null)}>
              <Trans>Cancel</Trans>
            </Button>
            <Button variant="main" onClick={() => void checkThenMove(dir, false, [bringing])}>
              <Trans>Move apps</Trans>
            </Button>
          </div>
        </Panel>
      ) : moving ? (
        <MovingApps moving={moving} />
      ) : checking || scanning ? (
        <div className="apps-moving grid max-w-[460px] gap-1.5" role="status">
          <div className="progress waiting relative h-8 overflow-hidden rounded-lg bg-field" aria-label={t`Checking the folder`} role="progressbar">
            <div className="bar absolute inset-y-0 left-0 w-[30%] bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200 animate-[progress-sweep_1.4s_ease-in-out_infinite] motion-reduce:left-0 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50" />
            <span className="relative block size-full truncate px-2 text-center text-xs leading-8">{scanning ? t`Looking for your apps…` : t`Checking there's room…`}</span>
          </div>
          {checking && <p className="muted m-0 text-[13px] text-muted">{t`Quiver is measuring the apps and the free space on the drive. This can take a moment.`}</p>}
        </div>
      ) : null}
      {message && <MoveMessage message={message} />}
      {/* Where each app goes is the desktop's: on a phone the system keeps apps where it does. */}
      {desktop && !inSetup && (
        <>
          <label className={settingsToggleClass(Boolean(settings.askWhereToInstall))}>
            <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={Boolean(settings.askWhereToInstall)} onChange={(e) => setSettings({ ...settings, askWhereToInstall: e.target.checked || undefined })} />
            <OptionText name={<Trans comment="Setting: every new install asks where it goes">Ask each time</Trans>} description={<Trans comment="Under the Ask each time setting">Ask where to install each new app.</Trans>} />
          </label>
          <label className={settingsToggleClass(Boolean(settings.groupByConsole))}>
            <input className={SETTINGS_SWITCH_CLASS} type="checkbox" checked={Boolean(settings.groupByConsole)} onChange={(e) => setSettings({ ...settings, groupByConsole: e.target.checked || undefined })} />
            <OptionText name={<Trans comment="Setting: new installs go in a folder for their system">System folders</Trans>} description={<Trans comment="Under the System folders setting">Put each new app in a folder for its system.</Trans>} />
          </label>
        </>
      )}
      {/* All about system folders, together under the toggle: how they're named, the apps to move into them, and
          where each is. */}
      {desktop && !inSetup && settings.groupByConsole && (
        <div className="system-folders mt-0.5 mb-3.5 grid gap-2.5 border-l-2 border-line py-0.5 pl-3.5">
          <p className="muted m-0 text-[13px] text-muted">
            <Trans>Ports go in Ports{slash}{example}, or Ports{slash}Multi-system for several. Others get their own folders.</Trans>
          </p>
          <label className="system-naming m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14px]">
            <span>
              <Trans>Name system folders</Trans>
            </span>
            <select
              className="min-w-0 max-w-full rounded-lg border border-line bg-panel px-2.5 py-[7px] text-[13px] text-fg focus:border-accent"
              value={settings.systemFolderNames ?? "short"}
              onChange={(e) => setSettings({ ...settings, systemFolderNames: e.target.value === "full" ? "full" : undefined })}
            >
              <option value="short">{t({ message: "Abbreviated (N64, GBC, PS2)", comment: "How system folders are named: by abbreviation" })}</option>
              <option value="full">{t({ message: "In full (Nintendo 64, Game Boy Color, PlayStation 2)", comment: "How system folders are named: by full name" })}</option>
            </select>
          </label>
          {(unsorted.length > 0 || sorting) && (
            <div className="system-sort flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-accent/40 bg-accent-soft py-2 pr-2 pl-3 text-[14px] text-fg">
              {sorting ? (
                <p className="muted m-0 text-[13px] text-muted" role="status">
                  <Trans>
                    Moving apps into system folders… {sorting.done} of {sorting.total}
                  </Trans>
                </p>
              ) : (
                <>
                  <span>
                    {plural(unsorted.length, { one: "# installed app isn't in its system folder yet.", other: "# installed apps aren't in their system folders yet." })}
                  </span>
                  <Button
                    className="flex-none"
                    variant="main"
                    disabled={!idle || busy}
                    title={waitTitle}
                    aria-label={plural(unsorted.length, { one: "Move # installed app into its system folder", other: "Move # installed apps into their system folders" })}
                    onClick={() => void sort()}
                  >
                    {plural(unsorted.length, { one: "Move it", other: "Move them" })}
                  </Button>
                </>
              )}
            </div>
          )}
          {sorted && <MoveMessage message={sorted} />}
          {!sorting && (stays.length > 0 || noSystem.length > 0) && (
            <details className="apps-staying muted m-0 text-[13px]" open={showStays} onToggle={(e) => setShowStays(e.currentTarget.open)}>
              <summary className="cursor-pointer text-[14px] font-semibold text-strong">
                {stays.length
                  ? plural(stays.length, {
                      one: "# app stays at the top of the apps folder",
                      other: "# apps stay at the top of the apps folder",
                    })
                  : t`Systems chosen for apps`}
              </summary>
              {STAYS_ORDER.filter((why) => (why === "noConsole" ? noSystem.length > 0 : stays.some((a) => a.why === why))).map((why) => {
                const { title, hint } = staysWhy(why);
                return (
                  <section key={why} className="stays-group mt-2.5 max-w-[760px] first-of-type:mt-2" aria-label={title}>
                    <p className="stays-head m-0 mb-1.5 text-[13px]">
                      <strong className="text-strong">{title}</strong> <span>{hint}</span>
                    </p>
                    <ul className="stays-list m-0 list-none divide-y divide-line rounded-lg border border-line p-0">
                      {(why === "noConsole" ? noSystem : stays.filter((a) => a.why === why)).map((a) => (
                        <li key={a.id} className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2.5 py-[5px]">
                          <span className="stays-app min-w-0 break-words text-[13px] font-semibold text-fg">{a.folder}</span>
                          {why === "noConsole" && (
                            <ChooseSystem id={a.id} name={a.folder} onPick={() => setPicked((p) => (p.some((x) => x.id === a.id) ? p : [...p, { id: a.id, folder: a.folder }]))} />
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </details>
          )}
          <ConsoleFolders />
        </div>
      )}
    </section>
  );
}

/**
 * The setup's choice once a Quiver Launcher 3 library is in (setup.tsx): its apps folder on one side, Quiver's on the
 * other, and whether its apps move across now or stay there for now, which `onKeep` goes on from. `dirs` are the
 * library's installs; `onBusy` says a move is under way, which the setup's buttons wait for. Nothing to choose, and
 * nothing shown, when none of them is in an apps folder.
 */
export function MoveOldApps({ dirs, onBusy, onKeep }: { dirs: string[]; onBusy: (busy: boolean) => void; onKeep: () => void }) {
  const { config, jobs, appsFolders, moveApps } = useLauncher();
  const [checking, setChecking] = useState(false);
  const [moving, setMoving] = useState<AppsMoving | null>(null);
  const [outcome, setOutcome] = useState<MoveOutcome | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const dir = config.appsDir;
  const from = appsFolders()
    .slice(1)
    .filter((f) => f.apps.some((a) => a.dir !== undefined && dirs.includes(a.dir)));
  const count = from.reduce((n, f) => n + f.apps.length, 0);
  const downloading = Object.values(jobs).some((j) => !("error" in j));
  useEffect(() => {
    const off = native.onAppsMoving((m) => m.total > 0 && setMoving(m));
    return () => void off.then((stop) => stop());
  }, []);
  useEffect(() => {
    let live = true;
    native.appsFolderStates([dir]).then((found) => live && setFree(found?.[0]?.free ?? null), () => {});
    return () => void (live = false);
  }, [dir, moving]);
  const move = async () => {
    setOutcome(null);
    setChecking(true);
    onBusy(true);
    const refused = await native.appsFolderRefusal(dir, from.flatMap((f) => f.apps)).catch((e) => String(e));
    setChecking(false);
    if (refused) {
      onBusy(false);
      return setOutcome({ text: refused, error: true });
    }
    const n = count;
    setMoving({ done: 0, total: n, folder: "", copied: 0, size: 0 });
    moveApps(dir, { inside: false, from: from.map((f) => f.path) })
      .then(
        ({ left, failed }) =>
          setOutcome(
            failed.length
              ? { text: t`Moved ${n - failed.length} of ${plural(n, { one: "# app", other: "# apps" })}.`, error: true, left, failed }
              : {
                  text: t`Moved ${plural(n, { one: "# app", other: "# apps" })} into Quiver's apps folder. Once you've checked they run, you can delete your Quiver Launcher 3 folder.`,
                  left,
                },
          ),
        (e) => setOutcome({ text: String(e), error: true }),
      )
      .finally(() => {
        setMoving(null);
        onBusy(false);
      });
  };
  if (moving)
    return (
      <>
        <MovingApps moving={moving} />
        <p className="muted m-0 text-[13px] text-muted">{t`Desktop and Steam shortcuts you made point at the old folder, so make them again after.`}</p>
      </>
    );
  if (!count) return outcome ? <MoveMessage message={outcome} /> : null;
  return (
    <>
      <p>{plural(count, { one: "Your # installed app is still in Quiver Launcher 3's folder, and plays from there.", other: "Your # installed apps are still in Quiver Launcher 3's folder, and play from there." })}</p>
      <div className="old-library-move grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" role="group" aria-label={t`Where your Quiver Launcher 3 apps are, and Quiver's apps folder`}>
        <div className="old-library-place flex items-start gap-3 rounded-lg bg-field p-3.5 [&>svg]:flex-none [&>svg]:text-caution">
          <Folder size={28} aria-hidden="true" />
          <div className="grid min-w-0 gap-0.5">
            <strong className="text-strong">{t`Quiver Launcher 3's folder`}</strong>
            <span>{plural(count, { one: "# app", other: "# apps" })}</span>
            {from.map((f) => (
              <small key={f.path} className="break-words text-[12px] text-muted">{f.path}</small>
            ))}
          </div>
        </div>
        <ArrowRight className="old-library-arrow rotate-90 justify-self-center self-center text-muted sm:rotate-0" size={22} aria-hidden="true" />
        <div className="old-library-place flex items-start gap-3 rounded-lg bg-field p-3.5 [&>svg]:flex-none data-[to]:[&>svg]:text-accent" data-to>
          <Folder size={28} aria-hidden="true" />
          <div className="grid min-w-0 gap-0.5">
            <strong className="text-strong">{t`Quiver Launcher 4's folder`}</strong>
            <span>{free != null ? t`${space(free)} free` : t`New apps install here.`}</span>
            <small className="break-words text-[12px] text-muted">{dir}</small>
          </div>
        </div>
      </div>
      {outcome && <MoveMessage message={outcome} />}
      {checking ? (
        <p className="muted m-0 text-[13px] text-muted" role="status">{t`Checking there's room…`}</p>
      ) : (
        <div className="old-library-choices mt-1 grid grid-cols-1 gap-2.5 border-t border-line pt-4 sm:grid-cols-2">
          <button
            className="add-choice flex w-full items-center justify-start gap-3.5 rounded-lg border border-line bg-panel px-4 py-3.5 text-left transition-colors hover:border-accent focus-visible:border-accent [&>svg]:shrink-0 [&>svg]:text-accent"
            disabled={downloading}
            title={downloading ? t`Wait for downloads to finish first` : undefined}
            onClick={() => void move()}
          >
            <FolderInput size={22} aria-hidden="true" />
            <span className="grid gap-0.5">
              <strong className="text-[14px] font-semibold text-strong">{t`Move them now`}</strong>
              <small className="text-[12px] text-muted">{t`Saves and settings come too. After that, you can delete your Quiver Launcher 3 folder.`}</small>
            </span>
          </button>
          <button
            className="add-choice flex w-full items-center justify-start gap-3.5 rounded-lg border border-line bg-panel px-4 py-3.5 text-left transition-colors hover:border-accent focus-visible:border-accent [&>svg]:shrink-0 [&>svg]:text-accent"
            onClick={onKeep}
          >
            <Clock size={22} aria-hidden="true" />
            <span className="grid gap-0.5">
              <strong className="text-[14px] font-semibold text-strong">{t`Keep them there for now`}</strong>
              <small className="text-[12px] text-muted">{t`Don't delete your Quiver Launcher 3 folder yet. Move them anytime in Settings › Apps.`}</small>
            </span>
          </button>
        </div>
      )}
    </>
  );
}

/** Bytes as a drive's room is usually said: TB past a thousand GB. */
function space(bytes: number) {
  const gb = bytes / 1e9;
  return gb >= 1000 ? `${(gb / 1000).toFixed(1)} TB` : `${Math.floor(gb)} GB`;
}

/** What a move means, one point a line under its question, so each can be taken in. */
function MoveNotes({ placed }: { placed: number }) {
  return (
    <ul className="move-notes m-0 grid gap-1.5 pl-[18px] text-[13px] leading-[1.45] text-muted">
      <li>{t`The saves and settings come over too.`}</li>
      {placed > 0 && (
        <li>
          {plural(placed, {
            one: "# app in a folder you chose for it stays where it is.",
            other: "# apps in folders you chose for them stay where they are.",
          })}
        </li>
      )}
      <li>{t`Desktop and Steam shortcuts you made point at the old folder, so make them again after.`}</li>
      <li>{t`Keep Quiver open until it's done. Each app's old copy is deleted only once its new one is checked.`}</li>
    </ul>
  );
}

/** How far a move has got: a bar of the apps moved so far, filling as the one moving copies, and which one that is. */
function MovingApps({ moving }: { moving: AppsMoving }) {
  const { done, total, folder, copied, size } = moving;
  const part = size ? Math.min(copied / size, 1) : 0;
  const width = total ? Math.max(4, Math.floor(((done + part) / total) * 100)) : 4;
  const percent = Math.floor(part * 100);
  return (
    <div className="apps-moving grid max-w-[460px] gap-1.5" role="status">
      {/* Until the first app is on its way the bar moves by itself, so getting ready doesn't look like nothing. */}
      <div className={`${folder || done ? "progress" : "progress waiting"} relative h-8 overflow-hidden rounded-lg bg-field`} aria-label={t`Moving apps`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} role="progressbar">
        <div
          className={`bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200${folder || done ? "" : " w-[30%] animate-[progress-sweep_1.4s_ease-in-out_infinite] motion-reduce:left-0 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50"}`}
          style={{ width: folder || done ? `${width}%` : undefined }}
        />
        <span className="relative block size-full truncate px-2 text-center text-xs leading-8">{t`${done} of ${total} apps moved`}</span>
      </div>
      <p className="muted m-0 text-[13px] text-muted">
        {folder ? (size ? t`Copying ${folder}… ${percent}%` : t`Moving ${folder}…`) : done ? t`Moving apps…` : t`Getting ready…`} {t`Keep Quiver open until it's done.`}
      </p>
    </div>
  );
}
