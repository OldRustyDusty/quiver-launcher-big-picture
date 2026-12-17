/**
 * Settings, Cloud saves: everything the account keeps, across every app. A bar of the room used, then each app that
 * has copies, biggest first; an app opens to its copies, which can be removed, and for an app installed here restored,
 * with a way to send its saves now and to open its save folder. An app's own Saves tab (saves-tab.tsx) has the same
 * copies beside its backups; this is where to see what they add up to and to make room.
 */
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, CloudDownload, CloudUpload, FolderOpen, LayoutGrid, Trash2 } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { Artwork, cardSources } from "@quiverlauncher/ui";
import { sizeLabel } from "./downloads";
import { native } from "./native";
import { onSavesChanged, savesChanged, savesOf } from "./saves";
import { fetchCopy, sendBackup, type CloudCopy, type CloudUsage } from "./cloud-saves";
import { SYSTEM_NAMES, when } from "./saves-tab";
import { useAccount } from "./account";
import { useLauncher } from "./store";

type App = CloudUsage["apps"][number];

/** Asks for an app's page, which App.tsx opens over Settings. */
export const OPEN_APP = "quiver-open-app";
const openPage = (entry: Entry) => window.dispatchEvent(new CustomEvent<Entry>(OPEN_APP, { detail: entry }));

export function CloudSavesSettings() {
  const { settings, setSettings, installs, catalog, cloudCatchUp, client, confirmSavePlaces, config } = useLauncher();
  const android = config.os === "android";
  const account = useAccount();
  const api = account.cloudSaves;
  /** Undefined while it loads; null when the account can't be reached. */
  const [usage, setUsage] = useState<CloudUsage | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The copy Restore asks about, or the app Remove all asks about. */
  const [asking, setAsking] = useState<string | null>(null);
  /** What was last said, under the app it's about. */
  const [said, setSaid] = useState<{ app: string; text: string; error?: true } | null>(null);

  const load = useCallback(() => {
    if (!api) return setUsage(undefined);
    // A site from before this page lists each app's copies as a number: taken as out of reach.
    api.usage().then((u) => setUsage(u && u.apps.every((app) => Array.isArray(app.copies)) ? u : null), () => setUsage(null));
  }, [Boolean(api)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
    return onSavesChanged(load);
  }, [load]);

  /** One thing at a time: the buttons wait, and what it says goes under its app. */
  const run = (app: App, work: () => Promise<string | null>) => {
    setBusy(true);
    setSaid(null);
    setAsking(null);
    work()
      .then(
        (text) => text && setSaid({ app: app.entryId, text }),
        (e) => setSaid({ app: app.entryId, text: typeof e === "string" ? e : t`Couldn't reach your cloud saves. Check your connection and try again.`, error: true }),
      )
      .finally(() => (setBusy(false), load()));
  };
  /** The app as installed here, for what needs its files; null when it isn't. */
  const here = (app: App) => {
    const install = installs[app.entryId];
    return install ? savesOf(app.entryId, install, catalog[app.entryId]) : null;
  };
  const restore = (app: App, copy: CloudCopy) =>
    run(app, async () => {
      const of = here(app);
      if (!api || !of) return null;
      const restored = await fetchCopy(of, copy, { api, native, confirm: confirmSavePlaces(app.name) });
      // Taken in among the app's backups either way.
      savesChanged(app.entryId);
      if (!restored) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });
  const remove = (app: App, what: { id: string } | { entryId: string }) =>
    run(app, async () => {
      await api?.remove(what);
      cloudCatchUp();
      return null;
    });
  const sendNow = (app: App) =>
    run(app, async () => {
      const of = here(app);
      if (!api || !of) return null;
      if ((await native.savesCloud(of)).off) return t`Cloud saves are switched off for this app on its Saves tab.`;
      const made = await native.savesBackup(of, "manual");
      const backups = (await native.savesInfo(of))?.backups ?? [];
      const newest = made ?? backups.find((b) => b.reason !== "restore") ?? backups[0];
      if (!newest) return (android ? t`This app has no saves on this device yet.` : t`This app has no saves on this computer yet.`);
      const how = await sendBackup(of, app.entryId, newest, { api, native, manual: true });
      savesChanged(app.entryId);
      const limit = usage ? sizeLabel(usage.limit) : "";
      if (how === "sent") return t`Sent to your cloud saves.`;
      if (how === "full") return Promise.reject(t`Your cloud saves are full (${limit}). Remove copies to make room.`);
      if (how === "big") return Promise.reject(t`These saves are too big for cloud saves.`);
      return Promise.reject(t`Couldn't send them just now. Try again soon.`);
    });
  const openFolder = (app: App) =>
    run(app, async () => {
      const of = here(app);
      const place = of && (await native.savesInfo(of))?.places.find((p) => p.exists);
      if (!of || !place) return (android ? t`This app has no saves on this device yet.` : t`This app has no saves on this computer yet.`);
      await native.savesOpen(of, place.template);
      return null;
    });

  /** The app's page: straight away for an app in the library, else once the site has said what it is. */
  const page = (app: App) =>
    run(app, async () => {
      const entry = catalog[app.entryId] ?? (app.slug ? (await client.app(app.slug)).entry : null);
      if (entry) openPage(entry);
      return null;
    });

  const cloudOn = !settings.cloudSavesOff;
  const toggle = (
    <div className="telemetry-setting grid gap-1">
      <label
        className={`toggle flex cursor-pointer items-center gap-2 text-[14px] font-[550] transition-colors duration-180 ${
          cloudOn
            ? 'text-[color-mix(in_srgb,var(--text-2)_50%,#fff)] hover:text-white [[data-theme="light"]_&]:text-fg [[data-theme="light"]_&]:hover:text-strong'
            : 'text-[color-mix(in_srgb,var(--text-2)_66%,transparent)] hover:text-white [[data-theme="light"]_&]:text-[color-mix(in_srgb,var(--text-2)_70%,transparent)] [[data-theme="light"]_&]:hover:text-strong'
        }`}
      >
        <input
          type="checkbox"
          className="m-0 h-5 w-9 flex-none cursor-pointer appearance-none rounded-full bg-line-strong bg-[image:radial-gradient(circle,#fff_6px,transparent_6.5px)] bg-size-[20px_20px] bg-left bg-no-repeat transition-[background-position,background-color] duration-150 ease-in-out checked:bg-[color-mix(in_srgb,var(--accent)_85%,#000)] checked:bg-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45"
          checked={cloudOn}
          onChange={(e) => setSettings({ ...settings, cloudSavesOff: e.target.checked ? undefined : true })}
        />
        <Trans>Cloud saves</Trans>
      </label>
      <p className="muted m-0 text-[13px] text-muted">
        {android ? (
          <Trans>While you&apos;re signed in, backups of your saves are also kept with your Quiver account, so they follow you to another device. Each app&apos;s Saves tab has its own switch.</Trans>
        ) : (
          <Trans>While you&apos;re signed in, backups of your saves are also kept with your Quiver account, so they follow you to another computer. Each app&apos;s Saves tab has its own switch.</Trans>
        )}
      </p>
    </div>
  );
  if (!account.user || !api)
    return (
      <>
        {toggle}
        <p className="muted m-0 text-[13px] text-muted">
          {android ? (
            <Trans>Sign in to keep your saves with your Quiver account, so they follow you to another device.</Trans>
          ) : (
            <Trans>Sign in to keep your saves with your Quiver account, so they follow you to another computer.</Trans>
          )}
        </p>
      </>
    );
  if (!usage)
    return (
      <>
        {toggle}
        <p className="muted m-0 text-[13px] text-muted" role="status">
          {usage === undefined ? t`Loading your cloud saves…` : t`Couldn't reach your cloud saves. Check your connection and try again.`}
        </p>
      </>
    );
  const used = sizeLabel(usage.used);
  const limit = sizeLabel(usage.limit);
  const keep = usage.keep;
  const sending = usage.on && !settings.cloudSavesOff;
  const full = usage.used >= usage.limit;
  return (
    <>
      {toggle}
      <section className="settings-section cloud-usage grid grid-cols-[minmax(0,1fr)] gap-3 border-t-0 pt-0" aria-label={t`Space used`}>
        <div
          className={full ? "storage-bar full h-2 max-w-[760px] overflow-hidden rounded-lg bg-field" : "storage-bar h-2 max-w-[760px] overflow-hidden rounded-lg bg-field"}
          role="progressbar"
          aria-label={t`Cloud saves used`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.round((usage.used / usage.limit) * 100))}
        >
          <span className={`block h-full rounded-lg ${full ? "bg-danger" : "bg-accent"}`} style={{ width: `${Math.min(100, (usage.used / usage.limit) * 100)}%` }} />
        </div>
        <p className="muted m-0 text-[13px] text-muted">{t`${used} of ${limit} used. Each app keeps its newest ${keep} copies. If an app's saves don't work across systems, each system keeps its own ${keep}.`}</p>
        {usage.why === "paused" && (
          <p className="save-said m-0 text-[13px] text-fg" role="status">
            {android ? <Trans>Cloud saves are paused for now, so nothing new is being sent. Your copies are safe, and backups carry on on this device.</Trans> : <Trans>Cloud saves are paused for now, so nothing new is being sent. Your copies are safe, and backups carry on on this computer.</Trans>}
          </p>
        )}
        {usage.why === "suspended" && (
          <p className="save-said m-0 text-[13px] text-fg" role="status">
            <Trans>Quiver has stopped this account adding to its cloud saves. You can still restore and remove the copies you have.</Trans>
          </p>
        )}
        {!usage.apps.length && (
          <p className="muted m-0 text-[13px] text-muted">
            <Trans>Nothing in your account yet. Copies appear here after you play an app from the catalog.</Trans>
          </p>
        )}
        <ul className="cloud-apps m-0 grid max-w-[760px] list-none gap-2 p-0">
          {usage.apps.map((app) => {
            const [newest] = app.copies;
            const count = app.copies.length;
            const size = sizeLabel(app.size);
            const date = when(newest.createdAt);
            const lastDevice = newest.device;
            const name = app.name;
            const installed = Boolean(installs[app.entryId]);
            const shown = open === app.entryId;
            const entry = catalog[app.entryId];
            const art = entry?.artwork ?? entry?.libraryArt?.logo ?? app.artwork;
            return (
              <li key={app.entryId} className="cloud-app rounded-lg border border-line bg-panel transition-colors hover:border-line-strong">
                <button
                  className="cloud-app-row flex min-h-0 w-full items-center justify-start gap-2.5 rounded-lg bg-transparent px-3.5 py-2.5 text-left text-[13px] font-medium text-fg transition-colors hover:bg-transparent hover:text-strong [&>svg]:flex-none [&>svg]:text-text-3"
                  aria-expanded={shown}
                  onClick={() => (setOpen(shown ? null : app.entryId), setAsking(null))}
                >
                  {shown ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                  <span className="cloud-app-icon h-9 w-9 flex-none overflow-hidden rounded-lg bg-field [&_.artwork]:h-full [&_.artwork]:w-full">
                    <Artwork src={art} sources={art ? cardSources(art, "36px") : undefined} name={name} />
                  </span>
                  <span className="save-main flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-strong">{name}</span>
                    <span className="save-note text-[12px] font-normal text-muted">
                      {[plural(count, { one: "# copy", other: "# copies" }), size, t`Last synced ${date} from ${lastDevice}`].join(" · ")}
                    </span>
                  </span>
                </button>
                {shown && (
                  <div className="cloud-app-copies flex flex-col gap-2 px-3.5 pb-3.5">
                    {!app.allowed && (
                      <p className="muted save-source m-0 text-[13px] text-muted">
                        <Trans>Quiver has switched cloud saves off for this app. These copies stay until you remove them.</Trans>
                      </p>
                    )}
                    {!installed && (
                      <p className="muted save-source m-0 text-[13px] text-muted">
                        {android ? <Trans>This app isn&apos;t installed on this device. Install it to restore a copy.</Trans> : <Trans>This app isn&apos;t installed on this computer. Install it to restore a copy.</Trans>}
                      </p>
                    )}
                    {said?.app === app.entryId && (
                      <p className={said.error ? "save-said error m-0 text-[13px] text-danger" : "save-said m-0 text-[13px] text-fg"} role={said.error ? "alert" : "status"}>
                        {said.text}
                      </p>
                    )}
                    {app.copies.map((copy) => {
                      const files = plural(copy.files, { one: "# file", other: "# files" });
                      const version = copy.version ?? "";
                      const device = copy.device;
                      return (
                        <div className="save-row cloud-row flex min-h-[38px] flex-wrap items-center gap-2 rounded-lg bg-field px-3 py-2 text-[13px] sm:flex-nowrap" key={copy.id}>
                          <span className="save-main flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="text-fg">{when(copy.madeAt)}</span>
                            <span className="save-note text-[12px] text-muted">
                              {[t({ message: `From ${device}`, comment: "Which computer a cloud save was made on" }), SYSTEM_NAMES[copy.os] ?? copy.os, files, sizeLabel(copy.size), version && t({ message: `Version ${version}`, comment: "The app's version when a save backup was made" })]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                            {asking === copy.id && (
                              <span className="save-note text-[12px] text-muted">
                                <Trans>Restore this copy? Your saves now are backed up first.</Trans>
                              </span>
                            )}
                          </span>
                          {asking === copy.id ? (
                            <>
                              <button
                                className="save-button primary inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-2.5 py-1 text-[12px] font-medium text-on-accent transition-colors hover:enabled:bg-accent-hover"
                                disabled={busy}
                                onClick={() => restore(app, copy)}
                              >
                                <Trans>Restore</Trans>
                              </button>
                              <button
                                className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                                disabled={busy}
                                onClick={() => setAsking(null)}
                              >
                                <Trans>Cancel</Trans>
                              </button>
                            </>
                          ) : (
                            <>
                              {installed && (
                                <button
                                  className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                                  disabled={busy}
                                  onClick={() => setAsking(copy.id)}
                                >
                                  <CloudDownload size={14} aria-hidden="true" /> <Trans>Restore</Trans>
                                </button>
                              )}
                              <button
                                className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                                disabled={busy}
                                aria-label={t`Remove this copy from your account`}
                                title={t`Remove`}
                                onClick={() => remove(app, { id: copy.id })}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                    <div className="cloud-app-actions flex flex-wrap items-center gap-2">
                      {installed && sending && app.allowed && (
                        <button
                          className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                          disabled={busy}
                          onClick={() => sendNow(app)}
                        >
                          <CloudUpload size={14} aria-hidden="true" /> <Trans>Send saves now</Trans>
                        </button>
                      )}
                      {installed && (
                        <button
                          className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                          disabled={busy}
                          onClick={() => openFolder(app)}
                        >
                          <FolderOpen size={14} aria-hidden="true" /> <Trans>Open save folder</Trans>
                        </button>
                      )}
                      {(entry || app.slug) && (
                        <button
                          className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                          disabled={busy}
                          onClick={() => page(app)}
                        >
                          <LayoutGrid size={14} aria-hidden="true" /> <Trans>App page</Trans>
                        </button>
                      )}
                      {asking === app.entryId ? (
                        <>
                          <span className="save-note text-[12px] text-muted">{(android ? t`Remove every copy of ${name} from your account? Saves on your devices aren't touched.` : t`Remove every copy of ${name} from your account? Saves on your computers aren't touched.`)}</span>
                          <button
                            className="save-button danger inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-danger transition-colors hover:enabled:bg-line"
                            disabled={busy}
                            onClick={() => remove(app, { entryId: app.entryId })}
                          >
                            <Trans>Remove all</Trans>
                          </button>
                          <button
                            className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                            disabled={busy}
                            onClick={() => setAsking(null)}
                          >
                            <Trans>Cancel</Trans>
                          </button>
                        </>
                      ) : (
                        <button
                          className="save-button inline-flex min-h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field-hover px-2.5 py-1 text-[12px] font-medium text-fg transition-colors hover:enabled:bg-line"
                          disabled={busy}
                          onClick={() => setAsking(app.entryId)}
                        >
                          <Trash2 size={14} aria-hidden="true" /> <Trans>Remove all copies</Trans>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
