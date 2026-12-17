/**
 * Controller-first Saves drawer for TV mode:
 * Back up now, local backups (hold A to restore, hold X to delete),
 * cloud saves (toggle on/off, send newest, restore/delete cloud copies),
 * sync folder backups, open save folder, and choose/reset custom save folder.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Cloud, CloudDownload, CloudUpload, FolderOpen, FolderSearch, FolderSync, RotateCcw, Undo2 } from "lucide-react";
import { t } from "@lingui/core/macro";
import { useLauncher } from "../../store";
import { useAccount } from "../../account";
import { native, type SaveBackup, type SavesFolder, type SavesInfo } from "../../native";
import { onSavesChanged, savesOf, savesOnComputer } from "../../saves";
import { fetchCopy, restoreBackup, sendBackup, type CloudCopy, type CloudMine } from "../../cloud-saves";
import { restoreFromFolder } from "../../sync-folder";
import { sizeLabel } from "../../downloads";
import { isLocal } from "../../custom";
import { SYSTEM_NAMES, when } from "../../saves-tab";
import type { TvApp } from "../bridge";
import { TvDrawer, type DrawerRow } from "./TvDrawer";
import { TV_ERROR } from "./TvPrimitives";

const NOTHING: SavesInfo = { places: [], from: "none", backups: [] };

function reasonLabel(reason: string) {
  if (reason === "played") return t({ message: "After playing", comment: "Why a save backup was made" });
  if (reason === "update") return t({ message: "Before an update", comment: "Why a save backup was made" });
  if (reason === "uninstall") return t({ message: "Before uninstalling", comment: "Why a save backup was made" });
  if (reason === "restore") return t({ message: "Before a restore", comment: "Why a save backup was made: it holds what was there before another backup was put back" });
  return t({ message: "Made by you", comment: "Why a save backup was made: the player pressed Back up now" });
}

export function TvSaves({ app, onClose }: { app: TvApp; onClose: () => void }) {
  const { installs, catalog, settings, config, cloudSavesFor, cloudCatchUp, confirmSavePlaces } = useLauncher();
  const account = useAccount();
  const install = installs[app.id];
  const known = catalog[app.id] ?? app.entry;
  const key = JSON.stringify(install ? savesOf(app.id, install, known) : null);
  const of = useMemo(() => (install ? savesOf(app.id, install, known) : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const [info, setInfo] = useState<SavesInfo | null>(null);
  const [cloud, setCloud] = useState<CloudMine | null>(null);
  const [kept, setKept] = useState<SavesFolder | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);

  const api = cloudSavesFor(app.id);
  const syncFolder = savesOnComputer(config.os) ? settings.syncFolder : undefined;
  const confirm = confirmSavePlaces(known.projectName);

  const load = useCallback(() => {
    if (!of) return;
    void native.savesInfo(of).then(
      (i) => setInfo(i ?? NOTHING),
      (e) => setStatus({ text: String(e), error: true }),
    );
    if (api) void api.mine(app.id).then(setCloud, () => setCloud(null));
    else setCloud(null);
    if (syncFolder) void native.savesFolderState(of, syncFolder).then(setKept, () => setKept(null));
    else setKept(null);
  }, [of, Boolean(api), app.id, syncFolder]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
    return onSavesChanged((id) => id === app.id && load());
  }, [load, app.id]);

  if (!of) return null;

  const run = (work: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    work()
      .then((text) => text && setStatus({ text }), (e) => setStatus({ text: String(e), error: true }))
      .finally(() => {
        setBusy(false);
        load();
      });
  };

  const cloudAvailable = Boolean(api && cloud?.on && cloud.allowed);
  const cloudOn = Boolean(cloudAvailable && info && !info.cloudOff);

  const backUpNow = () =>
    run(async () => {
      const made = await native.savesBackup(of, "manual");
      if (made && api && cloudOn) await sendBackup(of, app.id, made, { api, native, manual: true });
      if (made && syncFolder) await native.savesFolderPut(of, syncFolder, made.name).catch(() => {});
      return made ? t({ message: "Backed up.", comment: "Said after a save backup was made" }) : t`Nothing changed since the last backup.`;
    });

  const restoreLocal = (b: SaveBackup) =>
    run(async () => {
      if (!(await restoreBackup(of, b.name, { native, confirm }))) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });

  const deleteLocal = (b: SaveBackup) =>
    run(async () => {
      await native.savesRemove(of.id, b.name);
      return t`Backup deleted.`;
    });

  const restoreCloud = (copy: CloudCopy) =>
    run(async () => {
      if (!api) return null;
      if (!(await fetchCopy(of, copy, { api, native, confirm }))) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });

  const deleteCloud = (copy: CloudCopy) =>
    run(async () => {
      await api?.remove({ id: copy.id });
      cloudCatchUp();
      return t`Cloud backup deleted.`;
    });

  const restoreSync = (b: SaveBackup) =>
    run(async () => {
      if (!syncFolder || !(await restoreFromFolder(of, syncFolder, b, { native, confirm }))) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });

  const rows: DrawerRow[] = [];

  // ── Group 1: Actions & Folder ───────────────────────────────────────────
  const actionsGroup = t({ message: "Save actions", comment: "Group heading in TV mode's Saves drawer" });
  rows.push({
    kind: "action",
    id: "backup-now",
    group: actionsGroup,
    icon: <Archive aria-hidden="true" />,
    label: busy ? t`Working…` : t`Back up now`,
    detail:
      info?.from === "none"
        ? t`Quiver doesn't know where this game saves yet. Play it once, or choose its save folder.`
        : info?.places.length
          ? info.places.map((p) => p.path).join(" · ")
          : t`Save a fresh backup right now`,
    disabled: busy || !info || info.places.length === 0,
    run: backUpNow,
  });

  if (info?.places.some((p) => p.exists)) {
    const first = info.places.find((p) => p.exists)!;
    rows.push({
      kind: "action",
      id: "open-saves",
      group: actionsGroup,
      icon: <FolderOpen aria-hidden="true" />,
      label: t`Open save folder`,
      detail: first.path,
      disabled: busy,
      run: () =>
        run(async () => {
          await native.savesOpen(of, first.template);
          return t`Save folder opened on the desktop.`;
        }),
    });
  }

  rows.push({
    kind: "action",
    id: "choose-save-folder",
    group: actionsGroup,
    icon: <FolderSearch aria-hidden="true" />,
    label: info?.from === "you" ? t`Change save folder…` : t`Choose save folder…`,
    detail: t`Tell Quiver where this game keeps its saves`,
    disabled: busy,
    run: () =>
      run(async () => {
        const path = await native.pickFolder(
          t`Choose where this app saves`,
          info?.from === "you" ? info.places.find((p) => p.exists)?.path : undefined,
          install ? [install.folder, install.dir] : undefined,
        );
        if (!path) return null;
        await native.savesChoose(of, path);
        return t`Save folder updated.`;
      }),
  });

  if (info?.from === "you") {
    rows.push({
      kind: "action",
      id: "reset-save-folder",
      group: actionsGroup,
      icon: <Undo2 aria-hidden="true" />,
      label: t`Reset save folder`,
      detail: t`Let Quiver find this game's saves automatically again`,
      disabled: busy,
      run: () =>
        run(async () => {
          await native.savesChoose(of);
          return t`Save folder reset.`;
        }),
    });
  }

  // ── Group 2: Cloud saves ────────────────────────────────────────────────
  if (cloudAvailable && info && cloud) {
    const cloudGroup = t({ message: "Cloud saves", comment: "Heading on an app's Saves tab: the copies of its saves kept with the player's account" });
    rows.push({
      kind: "choice",
      id: "cloud-toggle",
      group: cloudGroup,
      icon: <Cloud aria-hidden="true" />,
      label: t`Cloud saves for this game`,
      detail: t`${sizeLabel(cloud.used)} of ${sizeLabel(cloud.limit)} used`,
      disabled: busy,
      options: [
        { value: true, label: t({ message: "On", comment: "A TV mode setting's value: turned on" }) },
        { value: false, label: t({ message: "Off", comment: "A TV mode setting's value: turned off" }) },
      ],
      value: !info.cloudOff,
      set: (v) =>
        run(async () => {
          await native.savesCloudOff(of, !v);
          return null;
        }),
    });

    const newest = info.backups.find((b) => b.reason !== "restore") ?? info.backups[0];
    const unsent = !info.cloudOff && newest && !cloud.copies.some((c) => c.hash === newest.hash);
    if (unsent && newest) {
      rows.push({
        kind: "action",
        id: "cloud-send",
        group: cloudGroup,
        icon: <CloudUpload aria-hidden="true" />,
        label: t`Upload newest backup to cloud`,
        detail: `${when(newest.at)} · ${sizeLabel(newest.size)}`,
        disabled: busy,
        run: () =>
          run(async () => {
            if (!api) return null;
            const how = await sendBackup(of, app.id, newest, { api, native, manual: true });
            return how === "sent" ? t`Sent to your cloud saves.` : null;
          }),
      });
    }

    for (const copy of cloud.copies) {
      const fromOs = SYSTEM_NAMES[copy.os] ?? copy.os;
      rows.push({
        kind: "action",
        id: `cloud:${copy.id}`,
        group: cloudGroup,
        icon: <CloudDownload aria-hidden="true" />,
        label: when(copy.createdAt),
        detail: `${fromOs} · ${sizeLabel(copy.size)}`,
        value: t`Restore`,
        hold: true,
        holdLabel: t`Restore cloud save`,
        secondaryLabel: t`Delete`,
        secondaryHold: true,
        onSecondary: () => deleteCloud(copy),
        disabled: busy,
        run: () => restoreCloud(copy),
      });
    }
  } else if (!isLocal(app.id) && known.slug && !account.user) {
    rows.push({
      kind: "action",
      id: "cloud-signin-note",
      group: t({ message: "Cloud saves", comment: "Heading on an app's Saves tab: the copies of its saves kept with the player's account" }),
      icon: <Cloud aria-hidden="true" />,
      label: t`Sign in on desktop for cloud saves`,
      detail: t`Your saves sync across computers when signed into a Quiver account`,
      disabled: true,
      run: () => {},
    });
  }

  // ── Group 3: Sync folder backups ────────────────────────────────────────
  if (syncFolder && kept?.copies.length) {
    const syncGroup = t`Sync folder`;
    for (const b of kept.copies) {
      rows.push({
        kind: "action",
        id: `sync:${b.name}`,
        group: syncGroup,
        icon: <FolderSync aria-hidden="true" />,
        label: when(b.at),
        detail: `${reasonLabel(b.reason)} · ${sizeLabel(b.size)}`,
        value: t`Restore`,
        hold: true,
        holdLabel: t`Restore backup`,
        disabled: busy,
        run: () => restoreSync(b),
      });
    }
  }

  // ── Group 4: Local backups on this computer ─────────────────────────────
  const localGroup = t`Backups on this computer`;
  if (info?.backups.length) {
    for (const b of info.backups) {
      rows.push({
        kind: "action",
        id: `local:${b.name}`,
        group: localGroup,
        icon: <RotateCcw aria-hidden="true" />,
        label: when(b.at),
        detail: `${reasonLabel(b.reason)} · ${sizeLabel(b.size)}`,
        value: t`Restore`,
        hold: true,
        holdLabel: t`Restore backup`,
        secondaryLabel: t`Delete`,
        secondaryHold: true,
        onSecondary: () => deleteLocal(b),
        disabled: busy,
        run: () => restoreLocal(b),
      });
    }
  } else if (info) {
    rows.push({
      kind: "action",
      id: "no-local-backups",
      group: localGroup,
      icon: <Archive aria-hidden="true" />,
      label: t`No backups yet`,
      detail: t`Quiver backs up saves automatically after you play, or press Back up now above.`,
      disabled: true,
      run: () => {},
    });
  }

  const banner = status ? (
    <p className={status.error ? TV_ERROR : "m-0 text-sm font-semibold text-green"}>{status.text}</p>
  ) : undefined;

  return (
    <TvDrawer
      title={t({ message: "Saves", comment: "Tab of an installed app's page: its save backups" })}
      subtitle={app.title}
      banner={banner}
      rows={rows}
      onClose={onClose}
      wide
      className="tv-saves"
      emptyText={t`Reading save backups…`}
    />
  );
}
