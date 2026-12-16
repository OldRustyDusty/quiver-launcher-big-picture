/**
 * Settings, Cloud saves, Sync folder: the folder of the player's own that save backups are also kept in
 * (sync-folder.ts), with what it holds for each app. Choosing it is all there is to set up; an app's own Saves tab
 * lists the folder's backups of that app, and restores them.
 */
import { useCallback, useEffect, useState } from "react";
import { FolderOpen, FolderSync } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { OptionText, SettingsGroup } from "./settings-heading";
import { Button } from "@quiverlauncher/ui/controls";
import { Trans } from "@lingui/react/macro";
import { Artwork, cardSources } from "@quiverlauncher/ui";
import { sizeLabel } from "./downloads";
import { native, type SyncFolderApp } from "./native";
import { onSavesChanged, savesOf } from "./saves";
import { seed } from "./sync-folder";
import { when } from "./saves-tab";
import { useLauncher } from "./store";

export function SyncFolderSettings() {
  const { settings, setSettings, installs, catalog, config } = useLauncher();
  const folder = settings.syncFolder;
  /** Null while it's read. */
  const [kept, setKept] = useState<{ there: boolean; apps: SyncFolderApp[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; error?: true } | null>(null);
  /** Stop using asks first. */
  const [asking, setAsking] = useState(false);

  const load = useCallback(() => {
    if (!folder) return setKept(null);
    native.savesFolderSummary(folder).then(setKept, () => setKept({ there: false, apps: [] }));
  }, [folder]);
  useEffect(() => {
    load();
    return onSavesChanged(load);
  }, [load]);

  const choose = async () => {
    setSaid(null);
    setAsking(false);
    const picked = await native.pickFolder(t`Choose your sync folder`, folder);
    if (!picked) return;
    setBusy(true);
    try {
      const to = await native.savesFolderChoose(picked);
      const there = (await native.savesFolderSummary(to)).apps.length;
      setSettings((s) => ({ ...s, syncFolder: to }));
      // What this computer has goes in for the apps the folder has nothing of. The rest are asked about when they start.
      const apps = Object.entries(installs).map(([id, install]) => savesOf(id, install, catalog[id]));
      const put = await seed(apps, to, { native });
      setKept(await native.savesFolderSummary(to));
      setSaid({
        text: there
          ? plural(there, {
              one: "This folder already has saves of # app. Quiver offers them when you start it here.",
              other: "This folder already has saves of # apps. Quiver offers them when you start those apps here.",
            })
          : put
            ? plural(put, { one: "The saves of # app were copied in. New backups follow after you play.", other: "The saves of # apps were copied in. New backups follow after you play." })
            : t`Your save backups go here from now on, after you play.`,
      });
    } catch (e) {
      setSaid({ text: typeof e === "string" ? e : t`Couldn't use that folder. Choose another.`, error: true });
    }
    setBusy(false);
  };
  const stop = () => {
    setAsking(false);
    setSaid(null);
    setSettings((s) => ({ ...s, syncFolder: undefined }));
  };

  const count = kept?.apps.reduce((sum, app) => sum + app.copies, 0) ?? 0;
  const size = sizeLabel(kept?.apps.reduce((sum, app) => sum + app.size, 0) ?? 0);
  const apps = kept?.apps.length ?? 0;
  return (
    <>
      <SettingsGroup icon={<FolderSync size={16} aria-hidden="true" />} title={<Trans comment="Heading in Settings: a folder of the player's own that save backups are also kept in">Sync folder</Trans>} />
      {/* One row as a setting's, as General's: its short name and the folder (or what it's for) under it, the buttons on the right. */}
      <div className="steam-row-line sync-folder-row flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <OptionText
          name={<Trans comment="Setting: the folder of the player's own that save backups are also kept in">Folder</Trans>}
          description={
            !folder ? (
              t({ message: "Keep your save backups in a folder of your own too, such as one inside Dropbox, OneDrive, Google Drive or Syncthing. Choose the same folder on your other computers, and Quiver offers your newest saves when you start an app there. It needs no Quiver account, and works for apps you added yourself.", comment: "Settings: description under the Sync folder heading, while it's open" })
            ) : (
              <>
                <span className="save-path break-words [overflow-wrap:anywhere]">{folder}</span>
                {kept?.there && (
                  <>
                    <br />
                    {apps
                      ? [plural(apps, { one: "# app", other: "# apps" }), plural(count, { one: "# backup", other: "# backups" }), size, t`the newest 5 of each app are kept`].join(" · ")
                      : t`Nothing here yet. Backups appear after you play.`}
                  </>
                )}
              </>
            )
          }
        />
        <div className="music-buttons m-0 flex flex-none flex-wrap gap-2">
          {!folder ? (
            <Button disabled={busy} onClick={() => void choose()}>
              <Trans>Choose folder</Trans>
            </Button>
          ) : (
            <>
              {kept?.there && (
                <Button disabled={busy} onClick={() => void native.savesFolderOpen(folder).catch((e) => setSaid({ text: String(e), error: true }))}>
                  <FolderOpen size={14} aria-hidden="true" /> <Trans>Open folder</Trans>
                </Button>
              )}
              <Button disabled={busy} onClick={() => void choose()}>
                <Trans comment="Button: choose another sync folder">Change</Trans>
              </Button>
              <Button disabled={busy} onClick={() => setAsking(true)}>
                <Trans comment="Button: no longer keep save backups in the sync folder">Stop using</Trans>
              </Button>
            </>
          )}
        </div>
      </div>
      {folder && (
        <>
          {asking && (
            <div className="cloud-app-actions flex flex-wrap items-center gap-2">
              <span className="save-note text-[12px] text-muted">
                <Trans>Stop keeping backups in this folder? The backups in it stay there, and the ones on this computer aren&apos;t touched.</Trans>
              </span>
              <button
                className="save-button danger inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-danger transition-colors hover:enabled:bg-line"
                onClick={stop}
              >
                <Trans comment="Button: no longer keep save backups in the sync folder">Stop using</Trans>
              </button>
              <button
                className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                onClick={() => setAsking(false)}
              >
                <Trans>Cancel</Trans>
              </button>
            </div>
          )}
          {kept && !kept.there && (
            <p className="save-said error m-0 text-[13px] text-danger" role="alert">
              <Trans>Quiver can&apos;t find this folder right now. If it&apos;s on a drive, plug it in. Backups carry on on this computer and go in the folder once it&apos;s back.</Trans>
            </p>
          )}
        </>
      )}
      {said && (
        <p className={said.error ? "save-said error m-0 text-[13px] text-danger" : "save-said m-0 text-[13px] text-fg"} role={said.error ? "alert" : "status"}>
          {said.text}
        </p>
      )}
      {folder && Boolean(apps) && (
        <ul className="cloud-apps m-0 grid max-w-[760px] list-none gap-2 p-0">
          {kept!.apps.map((app) => {
            const entry = catalog[app.id];
            const name = entry?.projectName ?? app.label;
            const art = entry?.artwork ?? entry?.libraryArt?.logo;
            const date = when(app.newest.at);
            const device = app.newest.device;
            return (
              <li
                key={app.id}
                className="cloud-app sync-app-row flex items-center gap-2.5 rounded-lg border border-line bg-panel px-3.5 py-2.5 text-[13px] font-medium text-fg"
              >
                <span className="cloud-app-icon h-9 w-9 flex-none overflow-hidden rounded-lg bg-field [&_.artwork]:h-full [&_.artwork]:w-full">
                  <Artwork src={art} sources={art ? cardSources(art, "36px") : undefined} name={name} />
                </span>
                <span className="save-main flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-strong">{name}</span>
                  <span className="save-note text-[12px] font-normal text-muted">
                    {[plural(app.copies, { one: "# backup", other: "# backups" }), sizeLabel(app.size), t`Newest from ${device}, ${date}`, !installs[app.id] && (config.os === "android" ? t`not installed on this device` : t`not installed on this computer`)].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
