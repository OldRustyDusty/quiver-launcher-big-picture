/**
 * A game's page (Y): its hero, logo and story, what's installed, and
 * buttons: Play (or Install / Get), Update, Change version, Console, Change program
 * (once one was picked: programs/usePrograms.ts), Open folder, Uninstall (held). Left/Right pick a button, A presses it.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpCircle, Download, FolderOpen, Gamepad2, History, ListX, Play, SquareTerminal, Trash2 } from "lucide-react";
import type { Release } from "@quiverlauncher/api";
import { SourcedImage, heroSources } from "@quiverlauncher/ui";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { useTv, useInputHandler } from "../context";
import { LAYER, type ButtonHint } from "../input/router";
import type { TvApp } from "../bridge";
import { isInstalled } from "../bridge";
import { resolveConsole } from "../consoles/resolve";
import { native } from "../../native";
import { useLauncher } from "../../store";
import { playTimeLabel } from "../../sidebar";
import { versionLabel } from "../../versions";
import { GameChips, GameLogo, playedWhen } from "./GameHeader";
import { ConsolePicker } from "./Settings";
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

const UNINSTALL_HOLD_MS = 1500;

type Button = { id: string; label: string; icon: ReactNode; run: () => void; hold?: boolean };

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
  const { bridge, play, consoles, router } = useTv();
  const { installs, setLaunch } = useLauncher();
  const app = bridge.apps.find((a) => a.id === opened.id) ?? bridge.view(opened.entry);
  const [sub, setSub] = useState<"version" | "console" | null>(null);
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const pointerHeld = useRef(false);
  const setIndex = (i: number) => showIndex((atRef.current = i));
  const [notice, setNotice] = useState<string | null>(null);
  const installed = isInstalled(app) && app.installedVersion;
  const consoleName = consoles.get(resolveConsole(app)).name;

  const next = versionLabel(app.latestVersion);
  const program = app.program;
  const buttons: Button[] = [
    ...(installed ? [{ id: "play", label: HINT.play(), icon: <Play />, run: () => play(app.id) }] : []),
    ...(!installed && !isBusy(app)
      ? [{ id: "get", label: app.inLibrary ? HINT.install() : HINT.get(), icon: <Download />, run: () => void bridge.install(app.entry) }]
      : []),
    ...(app.state === "updateAvailable" ? [{ id: "update", label: t`Update to ${next}`, icon: <ArrowUpCircle />, run: () => void bridge.update(app.id) }] : []),
    ...(app.slug && !isBusy(app) ? [{ id: "version", label: t`Change version`, icon: <History />, run: () => setSub("version") }] : []),
    ...(app.inLibrary ? [{ id: "console", label: t({ message: "Console", comment: "Button on a game's page in TV mode: picks the console tab it's in" }), icon: <Gamepad2 />, run: () => setSub("console") }] : []),
    ...(program && installs[app.id]
      ? [
          {
            id: "program",
            label: t`Change program`,
            icon: <SquareTerminal />,
            run: () => {
              const { executable: _, ...launch } = installs[app.id].launch ?? {};
              setLaunch(app.id, launch);
              setNotice(t`It started ${program}. The next Play asks which program starts it.`);
            },
          },
        ]
      : []),
    ...(installed
      ? [
          {
            id: "folder",
            label: t`Open folder`,
            icon: <FolderOpen />,
            run: () => void native.openFolder(app.id).then(() => setNotice(t`The folder opened on the desktop.`), (e) => setNotice(String(e))),
          },
        ]
      : []),
    // Kept in the library to install again (Discover's Not installed has it), or out of the library as well. Not while
    // it updates or waits to.
    ...(installed && !isBusy(app)
      ? [
          { id: "uninstall", label: t`Uninstall`, icon: <Trash2 />, hold: true, run: () => (void bridge.uninstall(app.id), onClose()) },
          { id: "remove", label: t`Uninstall and remove from library`, icon: <ListX />, hold: true, run: () => (void bridge.remove(app.id), onClose()) },
        ]
      : []),
    // In the library but not installed (uninstalled and kept): it can go from the library here too.
    ...(!installed && app.inLibrary && !isBusy(app)
      ? [{ id: "remove", label: t`Remove from library`, icon: <ListX />, hold: true, run: () => (void bridge.remove(app.id), onClose()) }]
      : []),
  ];
  const percent = app.progress !== null ? Math.round(app.progress * 100) : null;
  const at = Math.min(index, buttons.length - 1);
  atRef.current = at;
  const button = buttons[at];
  const currentButton = () => buttons[Math.min(atRef.current, buttons.length - 1)];

  useInputHandler(
    {
      onAction(action) {
        if (action === "left") setIndex(Math.max(0, atRef.current - 1));
        else if (action === "right") setIndex(Math.min(buttons.length - 1, atRef.current + 1));
        else if (action === "accept") {
          const b = currentButton();
          if (b && !b.hold) b.run();
        } else if (action === "menu") onMenu?.();
        else if (action === "back" || action === "details") onClose();
      },
      holdFor: (action) => (action === "accept" && currentButton()?.hold ? UNINSTALL_HOLD_MS : undefined),
      holdTarget: () => currentButton()?.id,
      onHold: (action) => action === "accept" && currentButton()?.hold && currentButton()!.run(),
      hints: (): ButtonHint[] => [
        ...(button ? [{ action: "accept" as const, label: button.label, hold: button.hold }] : []),
        { action: "back", label: back() },
      ],
    },
    LAYER.overlay,
    !sub,
  );

  const hero = app.art.hero ?? app.art.capsule;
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
        <GameLogo app={app} className="large" />
        <GameChips app={app} consoleName={consoleName} />
        <div className="tv-details-actions mt-1.5 flex flex-wrap items-center gap-2.5" role="toolbar">
          {buttons.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={tvDetailsButtonClass(i === at, b.id === "play" || b.id === "get", Boolean(b.hold))}
              onMouseMove={() => setIndex(i)}
              onClick={() => !b.hold && b.run()}
              // A held button is held with the mouse too: pressed synchronously using atRef so a fast tap can never
              // deliver pointerup before press and accidentally trigger a destructive hold.
              onPointerDown={(e) => {
                if (!b.hold || e.button !== 0) return;
                setIndex(i);
                pointerHeld.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                router.dispatch({ action: "accept", phase: "press" });
              }}
              onPointerUp={() => {
                if (!b.hold || !pointerHeld.current) return;
                pointerHeld.current = false;
                router.dispatch({ action: "accept", phase: "release" });
              }}
              onPointerCancel={() => {
                if (!b.hold || !pointerHeld.current) return;
                pointerHeld.current = false;
                router.dispatch({ action: "accept", phase: "release" });
              }}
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
        {button?.hold && (
          <p className="tv-details-hint m-0 text-[calc(var(--u)*13)] text-muted">
            {button.id === "uninstall" ? (
              <Trans>Hold to uninstall. Its files go to the Recycle Bin, and it stays in your library to install again.</Trans>
            ) : installed ? (
              <Trans>Hold to uninstall and take it out of your library. Its files go to the Recycle Bin.</Trans>
            ) : (
              <Trans>Hold to take it out of your library.</Trans>
            )}
          </p>
        )}
        {notice && <p className="tv-details-hint m-0 text-[calc(var(--u)*13)] text-muted">{notice}</p>}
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
      {sub === "version" && <VersionPicker app={app} onClose={() => setSub(null)} />}
      {sub === "console" && <ConsolePicker app={app} onClose={() => setSub(null)} />}
    </section>
  );
}
