/**
 * A game's page (Y): its hero, logo, chips, port feature badges, primary
 * actions (Play/Install/Get, Update, Game settings, Saves, Mods, Options),
 * facts, and description. X (or the Options button) opens the slide-over
 * right-hand Options drawer with full per-app management, shortcuts, launch
 * options, updates policy, playlists, Pin to Home, and hold-to-uninstall.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, ArrowUpCircle, Download, History, Layers, MoreHorizontal, Play, Puzzle, SlidersHorizontal } from "lucide-react";
import type { Release } from "@quiverlauncher/api";
import { SourcedImage, heroSources } from "@quiverlauncher/ui";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { useTv, useInputHandler } from "../context";
import { LAYER, type ButtonHint } from "../input/router";
import type { TvApp } from "../bridge";
import { isInstalled } from "../bridge";
import { resolveConsole } from "../consoles/resolve";
import { useLauncher } from "../../store";
import { playTimeLabel } from "../../sidebar";
import { versionLabel } from "../../versions";
import { portFeatures } from "../../detail";
import { usePortSettings } from "../../port-settings";
import { savesOn } from "../../saves";
import { modSettings } from "../../mods";
import { useGameApps } from "../../ways-to-play";
import { GameChips, GameLogo, playedWhen } from "./GameHeader";
import { ConsolePicker } from "./Settings";
import { AppOptionsDrawer } from "./AppOptionsDrawer";
import { TvPortSettings } from "./TvPortSettings";
import { TvLaunchOptions } from "./TvLaunchOptions";
import { TvSaves } from "./TvSaves";
import { TvMods } from "./TvMods";
import { TvWaysToPlay } from "./TvWaysToPlay";
import { HINT, isBusy } from "./tileActions";
import {
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY,
  TV_DIALOG_LEAD,
  TV_DIALOG_LEAD_SMALL,
  TV_DIALOG_TITLE,
  TV_ERROR,
  TV_SETTINGS_LIST,
  tvDetailsButtonClass,
  tvSettingsRowClass,
} from "./TvPrimitives";

const back = () => t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" });

type Button = { id: string; label: string; icon: ReactNode; run: () => void };
type SubView = "options" | "version" | "console" | "port-settings" | "launch-options" | "saves" | "mods" | "ways" | null;

/** The catalog's releases of the game: the player picks one to install (and stays on it until they update). */
function VersionPicker({ app, onClose }: { app: TvApp; onClose: () => void }) {
  const { bridge } = useTv();
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    let live = true;
    // Request 100 so packages/api serves the static R2 CDN snapshot (v1/apps/{slug}/releases.json).
    void bridge
      .releases(app.slug, 100)
      .then((page) => live && setReleases(page.items))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => void (live = false);
  }, [bridge, app.slug]);
  const pick = (release: Release) => {
    void bridge.install(app.entry, release);
    onClose();
  };
  useInputHandler(
    {
      onAction(action) {
        if (action === "up") setIndex((i) => Math.max(0, i - 1));
        else if (action === "down") setIndex((i) => Math.min((releases?.length ?? 1) - 1, i + 1));
        else if (action === "accept" && releases?.[index]) pick(releases[index]);
        else if (action === "back") onClose();
      },
      hints: () => [
        { action: "accept", label: t`Install this version` },
        { action: "back", label: back() },
      ],
    },
    LAYER.dialog,
  );
  useEffect(() => {
    listRef.current?.querySelector(".focused")?.scrollIntoView({ block: "nearest" });
  }, [index]);
  const installed = app.installedVersion && versionLabel(app.installedVersion);
  return (
    <div className={TV_DIALOG_BACKDROP} role="dialog" aria-label={t`Change version`}>
      <section className={`${TV_DIALOG} tv-picker`}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>
            <History aria-hidden="true" /> <Trans>Change version</Trans>
          </h2>
          <p className={TV_DIALOG_LEAD}>{installed ? t`Installed: ${installed}` : t`Installed: nothing yet`}</p>
          {error ? (
            <p className={TV_ERROR}>{error}</p>
          ) : !releases ? (
            <p className={TV_DIALOG_LEAD_SMALL}>
              <Trans>Loading releases…</Trans>
            </p>
          ) : (
            <ul ref={listRef} className={`${TV_SETTINGS_LIST} tv-version-list max-h-[calc(var(--u)*380)]`}>
              {releases.map((r, i) => (
                <li key={r.id} className={tvSettingsRowClass(i === index)} onMouseMove={() => setIndex(i)} onClick={() => pick(r)}>
                  <span className="tv-settings-label flex flex-col gap-[calc(var(--u)*3)] [&>small]:text-[calc(var(--u)*12.5)] [&>small]:font-medium [&>small]:text-muted">
                    {versionLabel(r.version)}
                    <small>
                      {new Date(r.releasedAt).toLocaleDateString(i18n.locale)}
                      {r.prerelease ? ` · ${t({ message: "pre-release", comment: "After a release's date: its developer marked it as not yet stable" })}` : ""}
                    </small>
                  </span>
                  <span className="tv-settings-value inline-flex flex-none items-center gap-1.5 text-[#e0f2fe]">
                    {r.version === app.installedVersion
                      ? t({ message: "Installed", context: "release", comment: "This release is the one on this computer" })
                      : r.version === app.latestVersion
                        ? t({ message: "Latest", comment: "This release is the newest" })
                        : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

/** `app` as it was opened; shown live from the library when it's in it (a game from Discover may not be). */
export function Details({ app: opened, onClose, onMenu }: { app: TvApp; onClose: () => void; onMenu?: () => void }) {
  const { bridge, play, consoles } = useTv();
  const { installs, config } = useLauncher();
  const [stack, setStack] = useState<TvApp[]>([opened]);
  useEffect(() => {
    setStack([opened]);
  }, [opened.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeApp = stack[stack.length - 1] ?? opened;
  const app = bridge.apps.find((a) => a.id === activeApp.id) ?? bridge.view(activeApp.entry);
  const install = installs[app.id];
  const [sub, setSub] = useState<SubView>(null);
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const setIndex = (i: number) => showIndex((atRef.current = i));
  const [notice, setNotice] = useState<string | null>(null);
  const [logoFallback, setLogoFallback] = useState(!app.art.logo);
  const installed = Boolean(isInstalled(app) && app.installedVersion && install);
  const consoleName = consoles.get(resolveConsole(app)).name;
  const portSettings = usePortSettings(app.entry, install);
  const mods = useMemo(
    () => (installed && install && !install.local && !install.installer && config.os !== "android" ? modSettings(app.entry) : undefined),
    [installed, install, config.os, app.entry],
  );
  const features = useMemo(() => portFeatures(app.entry), [app.entry]);
  const game = app.entry.games.length === 1 ? app.entry.games[0] : undefined;
  const gameData = useGameApps(game?.slug);
  const waysCount = gameData?.entries.length ?? 0;

  const next = versionLabel(app.latestVersion);
  const buttons: Button[] = [
    ...(installed ? [{ id: "play", label: HINT.play(), icon: <Play />, run: () => play(app.id) }] : []),
    ...(!installed && !isBusy(app)
      ? [{ id: "get", label: app.inLibrary ? HINT.install() : HINT.get(), icon: <Download />, run: () => void bridge.install(app.entry) }]
      : []),
    ...(app.state === "updateAvailable"
      ? [{ id: "update", label: t`Update to ${next}`, icon: <ArrowUpCircle />, run: () => void bridge.update(app.id) }]
      : []),
    ...(game && waysCount > 1
      ? [{ id: "ways", label: plural(waysCount, { one: "# way to play", other: "# ways to play" }), icon: <Layers />, run: () => setSub("ways") }]
      : []),
    ...(portSettings.view
      ? [{ id: "game-settings", label: t`Game settings`, icon: <SlidersHorizontal />, run: () => setSub("port-settings") }]
      : []),
    ...(installed && savesOn(config.os)
      ? [{ id: "saves", label: t({ message: "Saves", comment: "Tab of an installed app's page: its save backups" }), icon: <Archive />, run: () => setSub("saves") }]
      : []),
    ...(mods
      ? [{ id: "mods", label: t`Mods`, icon: <Puzzle />, run: () => setSub("mods") }]
      : []),
    { id: "options", label: t`Options`, icon: <MoreHorizontal />, run: () => setSub("options") },
  ];
  const percent = app.progress !== null ? Math.round(app.progress * 100) : null;
  const at = Math.min(index, buttons.length - 1);
  atRef.current = at;
  const button = buttons[at];
  const currentButton = () => buttons[Math.min(atRef.current, buttons.length - 1)];

  const goBack = () => {
    if (stack.length > 1) {
      setStack((s) => s.slice(0, -1));
      setIndex(0);
      setNotice(null);
      return;
    }
    onClose();
  };

  useInputHandler(
    {
      onAction(action) {
        if (action === "left") setIndex(Math.max(0, atRef.current - 1));
        else if (action === "right") setIndex(Math.min(buttons.length - 1, atRef.current + 1));
        else if (action === "accept") currentButton()?.run();
        else if (action === "secondary") setSub("options");
        else if (action === "menu") onMenu?.();
        else if (action === "back" || action === "details") goBack();
      },
      hints: (): ButtonHint[] => [
        ...(button ? [{ action: "accept" as const, label: button.label }] : []),
        ...(button?.id !== "options" ? [{ action: "secondary" as const, label: t`Options` }] : []),
        { action: "back", label: back() },
      ],
    },
    LAYER.overlay,
    !sub,
  );

  const hero = app.art.hero ?? app.art.capsule;
  const developer = app.entry.developer?.name;
  const rawGame = app.entry.games.length === 1 ? app.entry.games[0].title : app.gameTitle;
  const basedOn = rawGame && rawGame !== app.title ? rawGame : undefined;
  const showIdentityTitle = Boolean(app.art.logo && !logoFallback);
  const hasIdentity = showIdentityTitle || Boolean(developer) || Boolean(basedOn);
  return (
    <section
      className="tv-overlay tv-details fixed inset-0 z-10 grid grid-rows-[52vh_minmax(0,1fr)] overflow-hidden bg-[#070a10ee] backdrop-blur-[min(calc(var(--u)*10),20px)] animate-[tv-fade_180ms_ease]"
      role="dialog"
      aria-label={app.title}
    >
      {hero && (
        <SourcedImage
          key={hero}
          className="tv-details-hero h-[52vh] min-h-0 w-full object-cover [mask-image:linear-gradient(180deg,#000_35%,rgba(0,0,0,0.45)_72%,transparent_100%)] [-webkit-mask-image:linear-gradient(180deg,#000_35%,rgba(0,0,0,0.45)_72%,transparent_100%)]"
          sources={heroSources(hero)}
          alt=""
          priority
          onFail={() => {}}
        />
      )}
      <div className="tv-details-body -mt-[calc(var(--u)*110)] flex min-h-0 flex-col gap-3.5 overflow-y-auto px-16 pb-[calc(var(--u)*70)] [scrollbar-width:none] [&>*]:shrink-0 animate-[tv-rise_260ms_var(--tv-ease)]">
        <GameLogo app={app} className="large" onFallback={setLogoFallback} />
        {hasIdentity && (
          <p className="tv-details-identity -mt-1 m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[calc(var(--u)*15)] leading-snug text-text-2 [text-shadow:0_1px_6px_#000e]">
            {showIdentityTitle && <strong className="font-bold text-strong">{app.title}</strong>}
            {showIdentityTitle && (developer || basedOn) && (
              <span className="text-muted" aria-hidden="true">
                ·
              </span>
            )}
            {developer && <span>{t`By ${developer}`}</span>}
            {developer && basedOn && (
              <span className="text-muted" aria-hidden="true">
                ·
              </span>
            )}
            {basedOn && <span>{t`Based on ${basedOn}`}</span>}
          </p>
        )}
        <GameChips app={app} consoleName={consoleName} hideGameTitle />
        <div className="tv-details-actions mt-1.5 flex flex-wrap items-center gap-2.5" role="toolbar">
          {buttons.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={tvDetailsButtonClass(i === at, b.id === "play" || b.id === "get", false)}
              onMouseMove={() => setIndex(i)}
              onClick={b.run}
            >
              {b.icon}
              {b.label}
            </button>
          ))}
          {isBusy(app) && (
            <span className="tv-details-busy text-sm font-bold text-accent">
              {app.state === "queued" ? t`Waiting to download…` : percent !== null ? t`Downloading ${percent}%` : t`Downloading…`}
            </span>
          )}
        </div>
        {features.length > 0 && (
          <div className="tv-details-features flex flex-wrap gap-2">
            {features.map((f) => (
              <span
                key={f.tag}
                className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[calc(var(--u)*12)] font-semibold text-text-2"
              >
                {f.label}
              </span>
            ))}
          </div>
        )}
        {notice && <p className="tv-details-hint m-0 text-[calc(var(--u)*13)] text-accent">{notice}</p>}
        <dl className="tv-details-facts mt-1 mb-0 flex flex-wrap gap-7 [&_dd]:m-0 [&_dd]:text-base [&_dd]:font-bold [&_dt]:text-xs [&_dt]:font-bold [&_dt]:tracking-[0.05em] [&_dt]:text-muted [&_dt]:uppercase [&>div]:flex [&>div]:flex-col [&>div]:gap-[calc(var(--u)*2)]">
          {app.installedVersion && (
            <div>
              <dt>{t({ message: "Installed", context: "release", comment: "The version installed, then a version" })}</dt>
              <dd>{versionLabel(app.installedVersion)}</dd>
            </div>
          )}
          {app.latestVersion && (
            <div>
              <dt>{t({ message: "Latest", comment: "The newest version, then a version" })}</dt>
              <dd>{versionLabel(app.latestVersion)}</dd>
            </div>
          )}
          {install?.updates === "pinned" && (
            <div>
              <dt>{t({ message: "Updates", comment: "How an installed app gets new releases" })}</dt>
              <dd className="text-accent">{t`Paused (pinned)`}</dd>
            </div>
          )}
          {app.lastPlayed && (
            <div>
              <dt>
                <Trans>Last played</Trans>
              </dt>
              <dd>{playedWhen(app.lastPlayed)}</dd>
            </div>
          )}
          {app.playTime !== undefined && (
            <div>
              <dt>
                <Trans>Play time</Trans>
              </dt>
              <dd>{playTimeLabel(app.playTime)}</dd>
            </div>
          )}
        </dl>
        <p className="tv-description m-0 max-w-[calc(var(--u)*760)] text-[calc(var(--u)*15)] leading-[1.55] text-text-2">{app.entry.description}</p>
        {app.error && <p className={TV_ERROR}>{app.error}</p>}
      </div>
      {sub === "options" && (
        <AppOptionsDrawer
          app={app}
          consoleName={consoleName}
          hasPortSettings={Boolean(portSettings.view)}
          hasWaysToPlay={Boolean(game)}
          waysCount={waysCount}
          onClose={() => setSub(null)}
          onCloseDetails={goBack}
          onNotice={setNotice}
          onOpenWays={() => setSub("ways")}
          onOpenVersion={() => setSub("version")}
          onOpenConsole={() => setSub("console")}
          onOpenPortSettings={() => setSub("port-settings")}
          onOpenLaunchOptions={() => setSub("launch-options")}
          onOpenSaves={() => setSub("saves")}
          onOpenMods={() => setSub("mods")}
        />
      )}
      {sub === "ways" && game && (
        <TvWaysToPlay
          game={game}
          currentId={app.id}
          onSelect={(entry) => {
            setStack((s) => [...s, bridge.view(entry)]);
            setSub(null);
            setIndex(0);
            setNotice(null);
          }}
          onClose={() => setSub(null)}
        />
      )}
      {sub === "version" && <VersionPicker app={app} onClose={() => setSub(null)} />}
      {sub === "console" && <ConsolePicker app={app} onClose={() => setSub(null)} />}
      {sub === "port-settings" && <TvPortSettings app={app} state={portSettings} onClose={() => setSub(null)} />}
      {sub === "launch-options" && <TvLaunchOptions app={app} onClose={() => setSub(null)} onNotice={setNotice} />}
      {sub === "saves" && <TvSaves app={app} onClose={() => setSub(null)} />}
      {sub === "mods" && mods && install && (
        <TvMods app={app} folder={install.folder} dir={install.dir} mods={mods} onClose={() => setSub(null)} />
      )}
    </section>
  );
}
