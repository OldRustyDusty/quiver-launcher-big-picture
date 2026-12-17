/**
 * Right-hand Options drawer for a game's Details screen in TV mode:
 * Pin to Home, Playlists, Console, Hide, Change version, Per-app Updates &
 * Pre-releases, Linux/Windows build switch, Download cache, Game settings,
 * Saves, Mods, Launch options, Add to Steam, Desktop shortcut, Open folder,
 * Run installer again, and hold-to-confirm Uninstall / Remove.
 */
import { useState } from "react";
import {
  Archive,
  Check,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  HardDriveDownload,
  History,
  Layers,
  ListPlus,
  ListX,
  Monitor,
  Pin,
  PinOff,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { FaSteam } from "react-icons/fa6";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { SourcedImage, cardSources } from "@quiverlauncher/ui";
import { useTv } from "../context";
import type { TvApp } from "../bridge";
import { isInstalled } from "../bridge";
import { isCustom, isLocal, isOwn } from "../../custom";
import { foldersOn, shortcutRequest, shortcutsOn, steamRunsUsNote } from "../../detail";
import { canGet, pulledVerified, updatesByItself, useLauncher, versionKnown } from "../../store";
import { bare, versionLabel } from "../../versions";
import { toggleHidden } from "../../browse-hidden";
import { cacheOf, isSelected, withSelected } from "../../cache";
import { requestCache } from "../../cache-signal";
import { newKey } from "../../library";
import { playTimeLabel } from "../../sidebar";
import { savesOn } from "../../saves";
import { modSettings } from "../../mods";
import { native, type ShortcutRequest } from "../../native";
import { LAYER } from "../input/router";
import { isBusy } from "./tileActions";
import { playedWhen } from "./GameHeader";
import { TvDrawer, type DrawerRow } from "./TvDrawer";
import { Osk } from "./Osk";

type SubDrawer = "playlists" | "steam" | "new-playlist" | null;

type Props = {
  app: TvApp;
  consoleName: string;
  hasPortSettings: boolean;
  hasWaysToPlay: boolean;
  waysCount: number;
  onClose: () => void;
  onCloseDetails: () => void;
  onNotice: (text: string) => void;
  onOpenWays: () => void;
  onOpenVersion: () => void;
  onOpenConsole: () => void;
  onOpenPortSettings: () => void;
  onOpenLaunchOptions: () => void;
  onOpenSaves: () => void;
  onOpenMods: () => void;
};

/** Checklist drawer for adding/removing an app from the player's playlists. */
function PlaylistsDrawer({ app, onClose, onCreate }: { app: TvApp; onClose: () => void; onCreate: () => void }) {
  const { collections, saveCollection } = useLauncher();
  const playlists = collections.filter((c) => !c.follows);
  const inPlaylist = (key: string) => Boolean(playlists.find((c) => c.key === key)?.apps?.includes(app.id));
  const toggle = (key: string) => {
    const c = playlists.find((p) => p.key === key);
    if (!c) return;
    saveCollection({ ...c, apps: inPlaylist(key) ? (c.apps ?? []).filter((a) => a !== app.id) : [...(c.apps ?? []), app.id] });
  };
  const rows: DrawerRow[] = [
    ...playlists.map((c): DrawerRow => {
      const has = inPlaylist(c.key);
      return {
        kind: "action",
        id: `pl:${c.key}`,
        icon: has ? <Check aria-hidden="true" /> : <ListPlus aria-hidden="true" />,
        label: c.name,
        value: has ? "✓" : "",
        acceptLabel: has ? t`Remove` : t`Add`,
        run: () => toggle(c.key),
      };
    }),
    {
      kind: "action",
      id: "new-playlist",
      divider: playlists.length > 0,
      icon: <Plus aria-hidden="true" />,
      label: t`New playlist…`,
      detail: t`Create a playlist and add this game to it`,
      chevron: true,
      run: onCreate,
    },
  ];
  return <TvDrawer title={t`Playlists`} subtitle={app.title} rows={rows} onClose={onClose} layer={LAYER.dialog} />;
}

/** 2-choice drawer for adding an installed game to Steam. */
function SteamShortcutDrawer({
  app,
  onPick,
  onClose,
}: {
  app: TvApp;
  onPick: (bypass: boolean) => void;
  onClose: () => void;
}) {
  const rows: DrawerRow[] = [
    {
      kind: "action",
      id: "steam-quiver",
      icon: <FaSteam aria-hidden="true" />,
      label: t`Launch through Quiver`,
      detail: t`Keeps playtime tracking, cloud saves, and launch options`,
      run: () => (onPick(false), onClose()),
    },
    {
      kind: "action",
      id: "steam-bypass",
      icon: <FaSteam aria-hidden="true" />,
      label: t`Bypass Quiver (no cloud saves)`,
      detail: t`Starts the game's executable directly from Steam`,
      run: () => (onPick(true), onClose()),
    },
  ];
  return <TvDrawer title={t`Add to Steam`} subtitle={app.title} rows={rows} onClose={onClose} layer={LAYER.dialog} />;
}

export function AppOptionsDrawer({
  app,
  consoleName,
  hasPortSettings,
  hasWaysToPlay,
  waysCount,
  onClose,
  onCloseDetails,
  onNotice,
  onOpenWays,
  onOpenVersion,
  onOpenConsole,
  onOpenPortSettings,
  onOpenLaunchOptions,
  onOpenSaves,
  onOpenMods,
}: Props) {
  const { bridge, settings: tvSettings, setSettings: setTvSettings } = useTv();
  const {
    config,
    settings: launcherSettings,
    setSettings: setLauncherSettings,
    installs,
    catalog,
    collections,
    saveCollection,
    setUpdates,
    setPrereleases,
    reinstall,
    get,
  } = useLauncher();

  const [sub, setSub] = useState<SubDrawer>(null);
  const [playlistDraft, setPlaylistDraft] = useState("");

  const install = installs[app.id];
  const installed = Boolean(isInstalled(app) && app.installedVersion && install);
  const busy = isBusy(app);
  const latest = catalog[app.id] ?? app.entry;
  const pinned = tvSettings.pinned.includes(app.id);
  const hiddenInLib = Boolean(launcherSettings.hidden?.includes(app.id));
  const hiddenInDiscover = Boolean(launcherSettings.browseHidden?.some((h) => h.id === app.id));
  const cache = cacheOf(launcherSettings.cache, config.cacheDir ?? "");
  const hasMods = Boolean(installed && !install?.local && !install?.installer && modSettings(app.entry) && config.os !== "android");
  const hasSaves = Boolean(installed && savesOn(config.os));

  const togglePin = () => {
    const next = pinned ? tvSettings.pinned.filter((id) => id !== app.id) : [app.id, ...tvSettings.pinned];
    setTvSettings({ pinned: next });
    onNotice(pinned ? t`Removed from Home's Pinned shelf.` : t`Pinned to the top of Home.`);
  };

  const runShortcut = (make: (request: ShortcutRequest) => Promise<string>) => {
    if (!install) return;
    void make(shortcutRequest(app.entry, install, launcherSettings)).then(
      (text) => onNotice(text),
      (e) => onNotice(String(e)),
    );
  };

  const rows: DrawerRow[] = [];

  // ── Group 1: Library & Home ─────────────────────────────────────────────
  const orgGroup = t({ message: "Library", comment: "Group heading in TV mode's game Options drawer" });
  if (installed) {
    rows.push({
      kind: "action",
      id: "pin-home",
      group: orgGroup,
      icon: pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />,
      label: pinned ? t`Unpin from Home` : t`Pin to Home`,
      detail: pinned ? t`Remove it from the Pinned shelf on Home` : t`Keep it on Home's top Pinned shelf`,
      value: pinned ? t`Pinned` : undefined,
      run: togglePin,
    });
  }
  if (hasWaysToPlay) {
    rows.push({
      kind: "action",
      id: "ways-to-play",
      group: orgGroup,
      icon: <Layers aria-hidden="true" />,
      label: waysCount > 1 ? plural(waysCount, { one: "# way to play", other: "# ways to play" }) : t`Ways to play`,
      detail: t`See the game's page and compare ports`,
      chevron: true,
      run: () => (onClose(), onOpenWays()),
    });
  }
  if (app.inLibrary) {
    const count = collections.filter((c) => !c.follows && c.apps?.includes(app.id)).length;
    rows.push({
      kind: "action",
      id: "playlists",
      group: orgGroup,
      icon: <ListPlus aria-hidden="true" />,
      label: t`Playlists`,
      detail: t`Add or remove from your playlists`,
      value: count ? String(count) : undefined,
      chevron: true,
      run: () => setSub("playlists"),
    });
    rows.push({
      kind: "action",
      id: "console",
      group: orgGroup,
      icon: <Gamepad2 aria-hidden="true" />,
      label: t({ message: "Console", comment: "Button on a game's page in TV mode: picks the console tab it's in" }),
      detail: t`Which console tab it appears in`,
      value: consoleName,
      chevron: true,
      run: () => (onClose(), onOpenConsole()),
    });
    rows.push({
      kind: "action",
      id: "hide-library",
      group: orgGroup,
      icon: hiddenInLib ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />,
      label: hiddenInLib ? t`Show in library` : t`Hide from library`,
      detail: hiddenInLib ? t`Make this game visible in your library again` : t`Hide it from your library tabs without uninstalling`,
      run: () => {
        setLauncherSettings((s) => ({
          ...s,
          hidden: hiddenInLib ? (s.hidden ?? []).filter((h) => h !== app.id) : [...(s.hidden ?? []), app.id],
        }));
        onNotice(hiddenInLib ? t`Shown in library.` : t`Hidden from library.`);
      },
    });
  } else {
    rows.push({
      kind: "action",
      id: "hide-discover",
      group: orgGroup,
      icon: hiddenInDiscover ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />,
      label: hiddenInDiscover ? t`Show in Discover` : t`Hide from Discover`,
      detail: t`Hide this game from Browse and Discover`,
      run: () => {
        setLauncherSettings((s) => ({ ...s, browseHidden: toggleHidden(s.browseHidden, app.entry) }));
        onNotice(hiddenInDiscover ? t`Shown in Discover.` : t`Hidden from Discover.`);
      },
    });
  }

  // ── Group 2: Versions & Updates ─────────────────────────────────────────
  const updatesGroup = t({ message: "Versions & updates", comment: "Group heading in TV mode's game Options drawer" });
  if (app.slug && !busy && !isLocal(app.id) && !install?.local) {
    rows.push({
      kind: "action",
      id: "version",
      group: updatesGroup,
      icon: <History aria-hidden="true" />,
      label: t`Change version`,
      detail: t`Install an older or newer release`,
      value: app.installedVersion ? versionLabel(app.installedVersion) : undefined,
      chevron: true,
      run: () => (onClose(), onOpenVersion()),
    });
  }
  if (install && !install.local) {
    const auto = updatesByItself(install);
    const ver = versionLabel(install.version);
    const updateOptions = [
      { value: "default", label: launcherSettings.autoUpdates && auto ? t`Default (Auto)` : t`Default (Ask)` },
      { value: "ask", label: t`Offer them` },
      ...(auto ? [{ value: "auto", label: t`Automatic` }] : []),
      ...(versionKnown(install) || install.updates === "pinned" ? [{ value: "pinned", label: t`Stay on ${ver}` }] : []),
    ];
    const currentUpdates = install.updates === "auto" && !auto ? "ask" : (install.updates ?? "default");
    rows.push({
      kind: "choice",
      id: "updates-policy",
      group: updatesGroup,
      icon: <RefreshCw aria-hidden="true" />,
      label: t({ message: "Updates", comment: "How an installed app gets new releases" }),
      detail: t`Automatic, ask first, or stay pinned on this version`,
      options: updateOptions,
      value: currentUpdates,
      set: (v) => setUpdates(app.id, v === "default" ? undefined : (v as "auto" | "ask" | "pinned")),
    });
    if (!isCustom(app.id)) {
      rows.push({
        kind: "choice",
        id: "prereleases",
        group: updatesGroup,
        icon: <Sparkles aria-hidden="true" />,
        label: t({ message: "Pre-releases", comment: "Which of an app's releases it gets: main releases only, or pre-releases too" }),
        detail: t`Include early or experimental builds for this game`,
        options: [
          { value: "default", label: launcherSettings.prereleases ? t`Default (Include)` : t`Default (Main only)` },
          { value: "main", label: t`Main only` },
          { value: "include", label: t`Include` },
        ],
        value: install.prereleases ?? "default",
        set: (v) => setPrereleases(app.id, v === "default" ? undefined : (v as "include" | "main")),
      });
    }
  }
  // Linux: switch between native Linux and Windows (Wine/Proton) builds when both exist.
  const newest = latest.verified?.version ?? latest.lastReleaseVersion;
  const both = config.os === "linux" && latest.supportedOS.includes("linux") && latest.supportedOS.includes("windows");
  const onNewest = !install || Boolean(newest && bare(install.version) === bare(newest));
  if (both && onNewest && canGet(latest, config.os) && !pulledVerified(latest) && !isLocal(app.id) && !install?.local && !install?.installer && !busy) {
    rows.push({
      kind: "action",
      id: "switch-platform",
      group: updatesGroup,
      icon: <RefreshCw aria-hidden="true" />,
      label: install?.wine ? t`Switch to the Linux version` : install ? t`Switch to the Windows version (Wine)` : t`Install the Windows version (Wine)`,
      detail: t`Switch which platform build is installed`,
      run: () => {
        onClose();
        void get(latest, undefined, { platform: install?.wine ? "linux" : "windows" });
      },
    });
  }
  if (cache.mode === "selected" && !isOwn(app.id) && app.slug) {
    const kept = isSelected(cache, app.id);
    rows.push({
      kind: "action",
      id: "cache-selected",
      group: updatesGroup,
      icon: <HardDriveDownload aria-hidden="true" />,
      label: kept ? t`Stop keeping in download cache` : t`Keep in download cache`,
      detail: t`Keep the newest release cached offline`,
      value: kept ? t`On` : t`Off`,
      run: () => setLauncherSettings((s) => ({ ...s, cache: withSelected(s.cache, app.entry, !kept) })),
    });
  } else if (cache.mode === "installed" && install && !install.local && !isOwn(app.id) && app.slug) {
    rows.push({
      kind: "action",
      id: "cache-now",
      group: updatesGroup,
      icon: <HardDriveDownload aria-hidden="true" />,
      label: t`Cache now`,
      detail: t`Copy the installed release into your download cache`,
      run: () => {
        requestCache([app.id]);
        onNotice(t`Queued for download cache.`);
      },
    });
  }

  // ── Group 3: Play & Setup ───────────────────────────────────────────────
  const setupGroup = t({ message: "Game & setup", comment: "Group heading in TV mode's game Options drawer" });
  if (hasPortSettings) {
    rows.push({
      kind: "action",
      id: "game-settings",
      group: setupGroup,
      icon: <SlidersHorizontal aria-hidden="true" />,
      label: t`Game settings`,
      detail: t`Change the game's own settings`,
      chevron: true,
      run: () => (onClose(), onOpenPortSettings()),
    });
  }
  if (hasSaves) {
    rows.push({
      kind: "action",
      id: "saves",
      group: setupGroup,
      icon: <Archive aria-hidden="true" />,
      label: t({ message: "Saves", comment: "Tab of an installed app's page: its save backups" }),
      detail: t`Back up, restore, or manage cloud saves`,
      chevron: true,
      run: () => (onClose(), onOpenSaves()),
    });
  }
  if (hasMods) {
    rows.push({
      kind: "action",
      id: "mods",
      group: setupGroup,
      icon: <Puzzle aria-hidden="true" />,
      label: t`Mods`,
      detail: t`Browse, install, and update mods`,
      chevron: true,
      run: () => (onClose(), onOpenMods()),
    });
  }
  if (installed && foldersOn(config.os)) {
    rows.push({
      kind: "action",
      id: "launch-options",
      group: setupGroup,
      icon: <SlidersHorizontal aria-hidden="true" />,
      label: t`Launch options`,
      detail: app.program ? t`Starts ${app.program}` : t`Executable, runner, own launcher, and arguments`,
      value: install?.launch ? t`Custom` : undefined,
      chevron: true,
      run: () => (onClose(), onOpenLaunchOptions()),
    });
  }

  // ── Group 4: Shortcuts & Files ──────────────────────────────────────────
  const filesGroup = t({ message: "Shortcuts & files", comment: "Group heading in TV mode's game Options drawer" });
  if (installed && shortcutsOn(config.os)) {
    const steamBlocked = Boolean(config.steamRunsUs && config.os !== "linux");
    rows.push({
      kind: "action",
      id: "add-steam",
      group: filesGroup,
      icon: <FaSteam aria-hidden="true" />,
      label: t`Add to Steam`,
      detail: steamBlocked ? steamRunsUsNote() : t`Add a Steam shortcut with its art`,
      chevron: !steamBlocked,
      disabled: steamBlocked,
      run: () => setSub("steam"),
    });
    rows.push({
      kind: "action",
      id: "desktop-shortcut",
      group: filesGroup,
      icon: <Monitor aria-hidden="true" />,
      label: t`Add to Desktop`,
      detail: t`Create a desktop shortcut that starts this game`,
      run: () => runShortcut(native.createShortcut),
    });
  }
  if (installed && foldersOn(config.os)) {
    rows.push({
      kind: "action",
      id: "open-folder",
      group: filesGroup,
      icon: <FolderOpen aria-hidden="true" />,
      label: t`Open folder`,
      detail: t`Opens the game's folder on the desktop`,
      run: () =>
        void native
          .openFolder(app.id)
          .then(() => onNotice(t`The folder opened on the desktop.`), (e) => onNotice(String(e))),
    });
  }
  if (install?.installer && !busy) {
    rows.push({
      kind: "action",
      id: "reinstall",
      group: filesGroup,
      icon: <RotateCw aria-hidden="true" />,
      label: t`Run installer again`,
      detail: t`Re-run this game's setup installer`,
      run: () => {
        onClose();
        void reinstall(app.id);
      },
    });
  }

  // ── Group 5: Destructive (hold-to-confirm) ──────────────────────────────
  if (installed && !busy) {
    rows.push({
      kind: "action",
      id: "uninstall",
      divider: true,
      icon: <Trash2 aria-hidden="true" />,
      label: t`Uninstall`,
      detail: t`Hold to uninstall. Files go to the Recycle Bin; it stays in your library.`,
      danger: true,
      hold: true,
      run: () => {
        void bridge.uninstall(app.id);
        onClose();
        onCloseDetails();
      },
    });
    rows.push({
      kind: "action",
      id: "remove",
      icon: <ListX aria-hidden="true" />,
      label: t`Uninstall and remove from library`,
      detail: t`Hold to uninstall and take it out of your library.`,
      danger: true,
      hold: true,
      run: () => {
        void bridge.remove(app.id);
        onClose();
        onCloseDetails();
      },
    });
  } else if (!installed && app.inLibrary && !busy) {
    rows.push({
      kind: "action",
      id: "remove",
      divider: true,
      icon: <ListX aria-hidden="true" />,
      label: t`Remove from library`,
      detail: t`Hold to take it out of your library.`,
      danger: true,
      hold: true,
      run: () => {
        void bridge.remove(app.id);
        onClose();
        onCloseDetails();
      },
    });
  }

  const metaParts = [
    app.lastPlayed ? playedWhen(app.lastPlayed) : null,
    app.playTime !== undefined ? playTimeLabel(app.playTime) : null,
  ].filter(Boolean);

  const header = (
    <div className="flex min-w-0 flex-1 items-center gap-3.5">
      {app.art.capsule && (
        <SourcedImage
          key={app.art.capsule}
          className="h-14 w-10 flex-none rounded-md bg-[#1a2130] object-cover"
          sources={cardSources(app.art.capsule, "96px")}
          alt=""
          onFail={() => {}}
        />
      )}
      <div className="min-w-0 flex-1">
        <h2 className="m-0 truncate text-[calc(var(--u)*18)] font-extrabold text-strong">{app.title}</h2>
        <p className="m-0 mt-0.5 truncate text-[calc(var(--u)*12.5)] text-muted">
          {metaParts.length ? metaParts.join(" · ") : <Trans>Game options</Trans>}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <TvDrawer
        title={t`Options`}
        header={header}
        rows={rows}
        onClose={onClose}
        active={sub === null}
        className="tv-options-drawer"
      />
      {sub === "playlists" && (
        <PlaylistsDrawer app={app} onClose={() => setSub(null)} onCreate={() => (setPlaylistDraft(""), setSub("new-playlist"))} />
      )}
      {sub === "new-playlist" && (
        <Osk
          title={t`New playlist`}
          value={playlistDraft}
          onChange={setPlaylistDraft}
          onDone={(value) => {
            const name = value.trim().slice(0, 60);
            if (name) {
              saveCollection({ key: newKey(), name, tags: [], consoles: [], apps: [app.id], order: collections.length });
              onNotice(t`Added to “${name}”.`);
            }
            setSub("playlists");
          }}
          onCancel={() => setSub("playlists")}
        />
      )}
      {sub === "steam" && (
        <SteamShortcutDrawer
          app={app}
          onPick={(bypass) => runShortcut((r) => native.addToSteam(r, bypass))}
          onClose={() => setSub(null)}
        />
      )}
    </>
  );
}
