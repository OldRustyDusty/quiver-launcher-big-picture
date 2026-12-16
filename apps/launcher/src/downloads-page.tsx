/**
 * Downloads, like Steam's: what's downloading now, the updates waiting, and
 * what finished since the launcher started. One page in every layout,
 * reached from the Downloads button in the top bar, the strip above the
 * library while something is happening, and the Sidebar layout's foot.
 */
import { useState, type ReactNode } from "react";
import { Check, Copy, Download, HardDrive, Play, ScrollText, TriangleAlert, X } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import type { Entry } from "@quiverlauncher/api";
import { Artwork, cardSources, coverOf } from "@quiverlauncher/ui";
import { updateFor, useJobs, useLauncher } from "./store";
import { downloadsLine, downloadsOf, leftOutOfUpdateAll, offersUpdates, sizeLabel, updateAllLabel, updateAllOf, updateKeysOf } from "./downloads";
import { LauncherNotes, useLauncherUpdate } from "./update";
import { namesOf } from "./library-tile";
import { withOverrides } from "./library";
import { dayLabel } from "./sidebar";
import { versionLabel } from "./versions";
import { native } from "./native";
import { ChangelogDialog } from "./detail";
import { isCustom, isLocal } from "./custom";
import { cacheOf, fetches } from "./cache";
import { clearCacheFiles, fetchNow, useFetchState, type CacheFile } from "./cache-fetch";
import { topbarPageBtnClass } from "./top-bar-buttons";

/** What's downloading and waiting, and the apps by the player's names for them. */
function useDownloads() {
  const { library, catalog, installs, settings } = useLauncher();
  const jobs = useJobs();
  const launcher = useLauncherUpdate();
  const downloads = downloadsOf(library, jobs, installs, catalog, settings.hidden);
  const entryOf = (id: string): Entry | undefined => catalog[id] && withOverrides(catalog[id], library.find((i) => i.id === id)?.overrides);
  // What downloads is the app, so it goes by its own name, not its game's.
  const name = (id: string) => entryOf(id)?.projectName ?? t`An app`;
  // Things waiting on the player: updates, downloads that didn't finish, and Quiver Launcher's own update.
  const waiting = downloads.updates.length + downloads.failed.length + (launcher.available ? 1 : 0);
  return { downloads, jobs, entryOf, name, waiting, launcher };
}

/** The top bar's Downloads button: a ring while something downloads, and a count of what's waiting. */
/** `name`: shown beside the icon (Settings → Top Bar's Show button names). */
export function DownloadsButton({ open, onOpen, name }: { open: boolean; onOpen: () => void; name?: string }) {
  const { downloads, waiting } = useDownloads();
  const busy = downloads.active.length > 0;
  const active = downloads.active.length;
  const percent = downloads.percent;
  const said = [
    busy
      ? percent === null
        ? plural(active, { one: "# downloading", other: "# downloading" })
        : plural(active, { one: `# downloading, ${percent}%`, other: `# downloading, ${percent}%` })
      : "",
    waiting ? plural(waiting, { one: "# waiting", other: "# waiting" }) : "",
  ].filter(Boolean);
  const list = said.join(", ");
  // The ring's circumference: 2πr for r = 15.
  const around = 94.25;
  return (
    <button
      className={topbarPageBtnClass("downloads-button", open, Boolean(name))}
      aria-label={said.length ? t`Downloads: ${list}` : t`Downloads`}
      title={t`Downloads`}
      aria-current={open ? "page" : undefined}
      data-busy={busy || undefined}
      onClick={onOpen}
    >
      {busy && (
        <svg className={`downloads-ring pointer-events-none absolute -rotate-90 ${name ? "top-0.5 left-1.5 h-[34px] w-[34px]" : "inset-0 size-full"}`} viewBox="0 0 34 34" aria-hidden="true">
          <circle className="fill-none stroke-line-strong [stroke-width:2.5]" cx="17" cy="17" r="15" />
          <circle
            className={`fill-none stroke-accent [stroke-linecap:round] [stroke-width:2.5] transition-[stroke-dashoffset] duration-300${downloads.percent === null ? " spin origin-center [transform-box:fill-box] animate-[spin_1.2s_linear_infinite]" : ""}`}
            cx="17"
            cy="17"
            r="15"
            strokeDasharray={around}
            strokeDashoffset={downloads.percent === null ? around * 0.75 : around * (1 - downloads.percent / 100)}
          />
        </svg>
      )}
      <Download size={18} />
      {name && <span className='topbar-name text-[13px] font-medium whitespace-nowrap [[data-compact="2"]_&]:hidden [[data-compact="3"]_&]:hidden'>{name}</span>}
      {waiting > 0 && (
        <span className="downloads-count absolute -top-[3px] -right-[5px] h-[17px] min-w-[17px] rounded-full bg-accent px-1 text-center text-[11px] leading-[17px] font-bold text-on-accent" aria-hidden="true">
          {waiting > 99 ? "99+" : waiting}
        </span>
      )}
    </button>
  );
}

/**
 * Above the library and Browse while something downloads or has an update;
 * the updates can be put away until another one comes, even after a restart,
 * or not offered here at all (Settings, Updates). A download that didn't
 * finish says so on its card, and counts on the Downloads button.
 */
export function DownloadsStrip({
  onOpen,
  active,
  offerUpdates = true,
}: {
  onOpen: () => void;
  /** Shown only while something's downloading (over the other banners, App.tsx), or only while nothing is. */
  active: boolean;
  /** Says how many updates wait and offers them: on the Library page, not Browse, which is for finding apps. */
  offerUpdates?: boolean;
}) {
  const { downloads, jobs, name } = useDownloads();
  const { catalog, installs, get, settings, setSettings } = useLauncher();
  if (active !== downloads.active.length > 0) return null;
  const keys = updateKeysOf(downloads.updates, catalog, installs);
  const updates = offerUpdates && !settings.updatesBannerOff && offersUpdates(keys, settings.updatesPutAway);
  const lines = downloadsLine({ ...downloads, failed: [] }, jobs, name, updates);
  if (!lines.length) return null;
  return (
    <div
      className="banner downloads-strip mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-[color-mix(in_srgb,var(--accent)_33%,transparent)] bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] px-3.5 py-2.5 text-sm max-[520px]:flex-nowrap max-[520px]:gap-1.5 max-[520px]:py-2 max-[520px]:pr-2 max-[520px]:pl-3"
      role="status"
      aria-label={t`Downloads`}
    >
      <p className="flex-[1_1_220px] max-[520px]:min-w-0 max-[520px]:flex-[1_1_auto] max-[520px]:text-[13px]">{lines.join(" ")}</p>
      {/* Not for apps whose update opens a setup window: those wait for the player, so they're updated one at a time. */}
      {updates && updateAllOf(downloads.updates, installs).length > 0 && (
        <button
          className="primary inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-on-accent shadow-none transition-colors hover:bg-accent-hover max-[520px]:px-[9px]"
          onClick={() => updateAllOf(downloads.updates, installs).forEach((id) => void get(catalog[id]))}
        >
          {downloads.updates.length === 1 ? t({ message: "Update", comment: "Button: update the one app with an update" }) : t`Update all`}
        </button>
      )}
      {/* On a phone these two are icons, so the line and its buttons share one row. */}
      <button
        className="inline-flex items-center gap-1.5 rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover max-[520px]:px-[9px]"
        onClick={onOpen}
      >
        <Download size={15} className="strip-icon hidden max-[520px]:block" aria-hidden="true" />
        <span className="strip-label max-[520px]:sr-only">
          <Trans>See downloads</Trans>
        </span>
      </button>
      {updates && !downloads.active.length && (
        <button
          className="inline-flex items-center gap-1.5 rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover max-[520px]:px-[9px]"
          onClick={() => setSettings((s) => ({ ...s, updatesPutAway: keys }))}
        >
          <X size={15} className="strip-icon hidden max-[520px]:block" aria-hidden="true" />
          <span className="strip-label max-[520px]:sr-only">
            <Trans>Not now</Trans>
          </span>
        </button>
      )}
    </div>
  );
}

/** At the foot of the Sidebar layout, as in Steam: the way to Downloads, and how they're going. */
export function SidebarDownloads({ onOpen }: { onOpen: () => void }) {
  const { downloads, jobs, name } = useDownloads();
  const [line] = downloadsLine(downloads, jobs, name);
  const busy = downloads.active.length > 0;
  return (
    <button
      type="button"
      className="sidebar-add sidebar-downloads inline-flex min-w-0 flex-1 items-center justify-center gap-[7px] rounded-lg bg-transparent px-2 py-[7px] text-[13px] font-medium text-text-2 hover:bg-panel hover:text-strong focus-visible:bg-panel focus-visible:text-strong"
      data-busy={busy || undefined}
      title={line}
      onClick={onOpen}
    >
      <Download size={15} className={busy ? "shrink-0 text-accent" : "shrink-0"} />
      <span className="sidebar-downloads-label truncate">{line ? line.replace(/\.$/, "") : t`Downloads`}</span>
    </button>
  );
}

/** The time a download finished: "Today 4:58 AM". */
function finishedAt(at: number) {
  const day = dayLabel(at);
  const time = new Date(at).toLocaleTimeString(i18n.locale, { hour: "numeric", minute: "2-digit" });
  return t({ message: `${day} ${time}`, comment: "When a download finished: a day (Today, Yesterday, Sep 3) and a time" });
}

export function DownloadsPage({
  onOpen,
  action,
}: {
  back: string;
  onBack: () => void;
  /** An app's page; with `at`, at its Releases with that version's notes open. */
  onOpen: (entry: Entry, at?: { releases: string }) => void;
  /** An app's usual button, for a download: its progress and Cancel, or what went wrong. */
  action: (entry: Entry) => ReactNode;
}) {
  const { config, installs, catalog, finished, clearFinished, get, play } = useLauncher();
  const { downloads, jobs, entryOf, launcher } = useDownloads();
  const now: string[] = [...downloads.active, ...downloads.failed];
  // One downloading again shows under Downloading only.
  const done = finished.filter((f) => entryOf(f.id) && installs[f.id] && !now.includes(f.id));
  // Update all leaves out apps whose update opens a setup window, which waits for the player.
  const updateAll = updateAllOf(downloads.updates, installs);
  const updateCount = updateAll.length;
  const bySetup = downloads.updates.length - updateCount;
  const newest = launcher.available?.version;
  const yours = config.version;
  /** `button` in place of the app's usual one: Update for one waiting, Play for one that's done. */
  const row = (id: string, detail: ReactNode, button?: ReactNode) => {
    const entry = entryOf(id);
    return entry && <DownloadRow key={id} entry={entry} detail={detail} onOpen={() => onOpen(catalog[id] ?? entry)} action={button ?? action(catalog[id] ?? entry)} />;
  };
  const [changelog, setChangelog] = useState<{ id: string; to: string; have?: string } | null>(null);
  const reading = changelog && entryOf(changelog.id);
  // Quiver Launcher's own update: its notes, as the banner's What's new shows them.
  const [launcherNotes, setLauncherNotes] = useState(false);
  /** What's new, over this page. An app the player added has no history on the site, so its own page, as for all its releases. */
  const seeChangelog = (entry: Entry, to: string, have?: string) => {
    if (isCustom(entry.id) || isLocal(entry.id)) onOpen(catalog[entry.id] ?? entry, { releases: to });
    else setChangelog({ id: entry.id, to, ...(have ? { have } : {}) });
  };
  return (
    <section
      className="downloads-page mx-auto flex w-[min(100%,max(1120px,82%),1440px)] flex-col gap-7 px-[var(--gutter)] pt-5"
      aria-label={t`Downloads`}
    >
      <h1 className="m-0 flex items-center gap-3 text-[26px] font-semibold tracking-tight text-strong">
        <Download size={24} className="shrink-0 text-accent" aria-hidden="true" />
        <Trans>Downloads</Trans>
      </h1>
      <DownloadSection title={t`Downloading`} count={now.length}>
        {now.length ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {now.map((id) => {
              const job = jobs[id];
              const going = job && !("error" in job) ? job : undefined;
              const received = going ? sizeLabel(going.received) : "";
              const size = going?.total ? sizeLabel(going.total) : undefined;
              const failed = job && "error" in job ? job.error : "";
              const detail = !going
                ? failed
                  ? (
                    <span className="download-failed line-clamp-2 text-danger" title={failed}>
                      <TriangleAlert size={14} aria-hidden="true" /> {failed}
                    </span>
                  )
                  : t`Didn't finish`
                : going.phase === "installing"
                  ? t`Installing`
                  : going.phase === "waiting"
                    ? t`Waiting its turn`
                    : size
                    ? t`${received} of ${size}`
                    : going.received
                      ? t`${received} so far`
                      : t`Starting`;
              return row(id, detail);
            })}
          </ul>
        ) : (
          <p className="muted px-0.5 py-1 text-[13px] text-muted">
            <Trans>Nothing is downloading.</Trans>
          </p>
        )}
      </DownloadSection>
      <DownloadSection
        title={t`Updates available`}
        count={downloads.updates.length + (launcher.available ? 1 : 0)}
        tools={
          downloads.updates.length > 1 &&
          updateCount > 0 && (
            <button
              className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"
              onClick={() => updateAll.forEach((id) => void get(catalog[id]))}
            >
              {updateAllLabel(updateCount)}
            </button>
          )
        }
      >
        {downloads.updates.length > 1 && bySetup > 0 && <p className="muted update-all-note mb-2 text-[13px] text-muted">{leftOutOfUpdateAll(bySetup)}</p>}
        {downloads.updates.length || launcher.available ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {launcher.available && (
              <li
                className="download-row flex flex-wrap items-center gap-4 rounded-xl border border-line bg-panel p-2.5 md:flex-nowrap"
                data-slug="quiver-launcher"
              >
                <span className="download-thumb launcher-thumb grid h-[48px] w-[96px] shrink-0 place-items-center overflow-hidden rounded-lg bg-field md:h-[60px] md:w-[128px]">
                  <img src="/quiver-icon-96.png" alt="" width="40" height="40" />
                </span>
                <div className="download-names grid min-w-0 flex-1 gap-0.5">
                  <span className="download-name truncate text-left text-sm font-semibold text-strong">Quiver Launcher</span>
                  <span className="download-detail text-[13px] text-muted tabular-nums">
                    <Trans>{newest} is out. You have {yours}.</Trans>
                  </span>
                  {launcher.error && <span className="job-error download-detail text-[13px] text-danger">{launcher.error}</span>}
                </div>
                <div className="download-action flex w-full shrink-0 justify-end md:w-auto">
                  {launcher.installing ? (
                    <div className="progress relative h-8 w-full overflow-hidden rounded-lg bg-field md:w-[260px]" aria-label={t`Updating Quiver Launcher`}>
                      <div className="bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200" style={{ width: `${launcher.installing.total ? Math.floor((launcher.installing.done / launcher.installing.total) * 100) : 5}%` }} />
                      <span className="relative block size-full truncate px-2 text-center text-xs leading-8">
                        <Trans>Updating…</Trans>
                      </span>
                    </div>
                  ) : (
                    <span className="download-buttons flex w-full flex-wrap gap-2 md:w-auto md:flex-nowrap">
                      <button
                        className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-text-2 transition-colors hover:bg-field-hover hover:text-strong md:flex-none"
                        onClick={() => setLauncherNotes(true)}
                      >
                        <ScrollText size={15} /> <Trans>See changelog</Trans>
                      </button>
                      {launcher.available.manual ? (
                        <button className="primary inline-flex min-h-9 flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent transition-colors hover:bg-accent-hover md:flex-none" onClick={() => void native.openUrl(launcher.available!.url)}>
                          <Trans>Open the release page</Trans>
                        </button>
                      ) : (
                        <button className="primary inline-flex min-h-9 flex-1 min-w-[140px] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent transition-colors hover:bg-accent-hover md:flex-none" onClick={() => void launcher.install(launcher.available!.version)}>
                          {launcher.error ? t`Try again` : t`Update and restart`}
                        </button>
                      )}
                    </span>
                  )}
                </div>
              </li>
            )}
            {downloads.updates.map((id) => {
              const out = versionLabel(updateFor(catalog[id], installs[id])?.version);
              const have = versionLabel(installs[id]?.version);
              const entry = entryOf(id);
              return row(
                id,
                t`${out} is out. You have ${have}.`,
                <span className="download-buttons flex w-full flex-wrap gap-2 md:w-auto md:flex-nowrap">
                  {entry && catalog[id]?.verified && (
                    <button
                      className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-text-2 transition-colors hover:bg-field-hover hover:text-strong md:flex-none"
                      onClick={() => seeChangelog(entry, catalog[id].verified!.version, installs[id]?.version)}
                    >
                      <ScrollText size={15} /> <Trans>See changelog</Trans>
                    </button>
                  )}
                  <button
                    className={`${downloads.updates.length > 1 ? "inline-flex items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-medium text-text-2 transition-colors hover:bg-field-hover hover:text-strong" : "primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"} flex-1 min-w-[140px] whitespace-nowrap md:flex-none`}
                    onClick={() => void get(catalog[id])}
                  >
                    <Download size={15} /> <Trans>Update to {out}</Trans>
                  </button>
                </span>,
              );
            })}
          </ul>
        ) : (
          <p className="muted px-0.5 py-1 text-[13px] text-muted">
            <Trans>Everything is up to date.</Trans>
          </p>
        )}
      </DownloadSection>
      <DownloadSection
        title={t`Recently finished`}
        count={done.length}
        tools={
          done.length > 0 && (
            <button
              className="rounded-lg bg-field px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-field-hover hover:text-strong"
              onClick={clearFinished}
            >
              <Trans>Clear all</Trans>
            </button>
          )
        }
      >
        {done.length ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {done.map((f) => {
              const version = versionLabel(f.version);
              const when = finishedAt(f.at);
              const entry = entryOf(f.id);
              return row(
                f.id,
                f.update ? t`Updated to ${version} · ${when}` : t`Installed ${version} · ${when}`,
                <span className="download-buttons flex w-full flex-wrap gap-2 md:w-auto md:flex-nowrap">
                  {f.update && entry && (
                    <button
                      className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-text-2 transition-colors hover:bg-field-hover hover:text-strong md:flex-none"
                      onClick={() => seeChangelog(entry, f.version)}
                    >
                      <ScrollText size={15} /> <Trans>See changelog</Trans>
                    </button>
                  )}
                  <button
                    className="inline-flex flex-1 min-w-[120px] items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-text-2 transition-colors hover:bg-field-hover hover:text-strong md:flex-none"
                    onClick={() => void play(f.id)}
                  >
                    <Play size={15} /> <Trans comment="Button: start the app">Play</Trans>
                  </button>
                </span>,
              );
            })}
          </ul>
        ) : (
          <p className="muted px-0.5 py-1 text-[13px] text-muted">
            <Trans>Downloads that finish while Quiver Launcher is open show here.</Trans>
          </p>
        )}
      </DownloadSection>
      <CacheDownloads onOpen={(entry) => onOpen(catalog[entry.id] ?? entry)} />
      {launcherNotes && launcher.available && <LauncherNotes update={launcher.available} onClose={() => setLauncherNotes(false)} />}
      {changelog && reading && (
        <ChangelogDialog
          entry={catalog[changelog.id] ?? reading}
          to={changelog.to}
          have={changelog.have}
          onUpdate={downloads.updates.includes(changelog.id) && updateFor(catalog[changelog.id], installs[changelog.id])?.version === changelog.to ? () => (setChangelog(null), void get(catalog[changelog.id])) : undefined}
          onAll={() => (setChangelog(null), onOpen(catalog[changelog.id] ?? reading, { releases: changelog.to }))}
          onClose={() => setChangelog(null)}
        />
      )}
    </section>
  );
}

function DownloadSection({ title, count, tools, children }: { title: string; count: number; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className="download-section" aria-label={title}>
      <header className="mb-3 flex items-center gap-4">
        <h2 className="m-0 flex flex-1 items-center gap-2 text-[16px] font-semibold whitespace-nowrap text-strong">
          <span>{title}</span>
          <span className="download-count font-normal text-muted tabular-nums">({count})</span>
          <span className="ml-2 h-px flex-1 bg-line" aria-hidden="true" />
        </h2>
        {tools}
      </header>
      {children}
    </section>
  );
}

function DownloadRow({ entry, detail, action, onOpen }: { entry: Entry; detail: ReactNode; action: ReactNode; onOpen: () => void }) {
  const [name, other] = namesOf(entry, "app");
  return (
    <li
      className="download-row flex flex-wrap items-center gap-4 rounded-xl border border-line bg-panel p-2.5 transition-colors hover:border-line-strong md:flex-nowrap"
      data-slug={entry.slug}
    >
      <button
        type="button"
        className="download-thumb grid h-[48px] w-[96px] shrink-0 place-items-center overflow-hidden rounded-lg bg-field p-0 md:h-[60px] md:w-[128px]"
        aria-label={entry.projectName}
        onClick={onOpen}
      >
        <Artwork
          src={coverOf(entry)}
          sources={coverOf(entry) ? cardSources(coverOf(entry)!, "100px") : undefined}
          name={entry.projectName}
          className={entry.libraryArt?.header || entry.libraryArt?.capsule ? "cover-photo h-full w-full p-0" : "h-full w-full p-2"}
        />
      </button>
      <div className="download-names grid min-w-0 flex-1 gap-0.5">
        <button
          type="button"
          className="download-name max-w-full justify-self-start truncate bg-transparent p-0 text-left text-sm font-semibold text-strong transition-colors hover:text-accent focus-visible:text-accent"
          tabIndex={-1}
          onClick={onOpen}
        >
          {name}
        </button>
        {other && <span className="download-other truncate text-xs text-text-3">{other}</span>}
        <span className="download-detail text-[13px] text-muted tabular-nums">{detail}</span>
      </div>
      <div className="download-action flex w-full shrink-0 justify-end md:w-auto md:min-w-[240px]">{action}</div>
    </li>
  );
}

/**
 * The download cache's own downloads (cache-fetch.ts), apart from the apps being installed: the one under way, then
 * what it kept or couldn't, each by its app, version and file as published. One an antivirus took away says so, and
 * its details copy for a report, so the release can be checked and taken out of the catalog.
 */
function CacheDownloads({ onOpen }: { onOpen: (entry: Entry) => void }) {
  const { settings, config } = useLauncher();
  const cache = cacheOf(settings.cache, config.cacheDir ?? "");
  const run = useFetchState();
  const [copied, setCopied] = useState<string | null>(null);
  if (!fetches(cache) && !run.files.length) return null;
  const copy = (f: CacheFile) => {
    const name = f.entry.projectName;
    const page = `https://quiverlauncher.com/apps/${f.entry.slug}`;
    void navigator.clipboard?.writeText(`${name} ${f.version}: ${f.filename} (${whyLabel(f)})\n${page}`).then(() => setCopied(f.key));
  };
  return (
    <DownloadSection
      title={t({ message: "Download cache", comment: "Section of Downloads: the files the download cache downloads by itself" })}
      count={run.files.length}
      tools={
        <span className="download-buttons flex flex-wrap gap-2">
          {run.files.length > 0 && !run.running && (
            <button
              className="rounded-lg bg-field px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-field-hover hover:text-strong"
              onClick={clearCacheFiles}
            >
              <Trans>Clear list</Trans>
            </button>
          )}
          {fetches(cache) &&
            (run.running ? (
              <button
                className="inline-flex items-center gap-1.5 rounded-lg bg-field px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-field-hover hover:text-strong"
                onClick={() => void native.cacheFetchCancel().catch(() => {})}
              >
                <X size={15} /> <Trans comment="Stops the download cache's current download">Stop</Trans>
              </button>
            ) : (
              <button
                className="inline-flex items-center gap-1.5 rounded-lg bg-field px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-field-hover hover:text-strong"
                onClick={fetchNow}
              >
                <HardDrive size={15} /> <Trans>Check now</Trans>
              </button>
            ))}
        </span>
      }
    >
      {run.files.length ? (
        <ul className="m-0 grid list-none gap-2 p-0">
          {run.files.map((f) => {
            const version = versionLabel(f.version);
            const file = f.filename;
            const when = finishedAt(f.at);
            const percent = f.total ? Math.min(100, Math.floor(((f.received ?? 0) / f.total) * 100)) : null;
            const received = sizeLabel(f.received ?? 0);
            const size = f.total ? sizeLabel(f.total) : undefined;
            const detail =
              f.state === "downloading" ? (
                size ? t`${version} · ${file} · ${received} of ${size}` : t`${version} · ${file}`
              ) : f.state === "kept" ? (
                t({ message: `Kept ${version} · ${file} · ${when}`, comment: "Downloads, Download cache: a file it downloaded and kept, and when" })
              ) : (
                <span className="download-failed line-clamp-2 text-danger" title={`${whyLabel(f)}: ${file}`}>
                  <TriangleAlert size={14} aria-hidden="true" /> {whyLabel(f)}: {version} · {file}
                </span>
              );
            const action =
              f.state === "downloading" ? (
                <div className="row progress-row flex w-full flex-nowrap items-center gap-1.5 md:w-[260px]">
                  <div className="progress relative h-8 min-w-0 flex-1 overflow-hidden rounded-lg bg-field" aria-label={t`Downloading`}>
                    <div className="bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200" style={{ width: `${percent ?? 5}%` }} />
                    <span className="relative block size-full truncate px-2 text-center text-xs leading-8">{percent === null ? t`Downloading…` : t`Downloading ${percent}%`}</span>
                  </div>
                  <button className="icon cancel-download inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-field p-0 text-text-2 transition-colors hover:bg-field-hover hover:text-strong" aria-label={t`Stop the download cache`} title={t`Stop`} onClick={() => void native.cacheFetchCancel().catch(() => {})}>
                    <X size={15} />
                  </button>
                </div>
              ) : f.state === "failed" ? (
                <span className="download-buttons flex w-full flex-wrap gap-2 md:w-auto md:flex-nowrap">
                  <button
                    className="inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-medium whitespace-nowrap text-text-2 transition-colors hover:bg-field-hover hover:text-strong md:flex-none"
                    onClick={() => copy(f)}
                  >
                    {copied === f.key ? <Check size={15} /> : <Copy size={15} />} {copied === f.key ? t`Copied` : t`Copy details`}
                  </button>
                </span>
              ) : null;
            return <DownloadRow key={f.key} entry={f.entry} detail={detail} onOpen={() => onOpen(f.entry)} action={action} />;
          })}
        </ul>
      ) : (
        <p className="muted px-0.5 py-1 text-[13px] text-muted">
          {run.running ? <Trans>Looking for files to keep…</Trans> : <Trans>The files the download cache downloads by itself show here.</Trans>}
        </p>
      )}
    </DownloadSection>
  );
}

/** Why a cache download failed, as it reads. */
function whyLabel(f: CacheFile) {
  if (f.why === "blocked") return t({ message: "Removed by your antivirus", comment: "Downloads, Download cache: the file went as it downloaded, as antivirus software (Windows Defender) removes a file it flags" });
  if (f.why === "mismatch") return t`Not the file Quiver checked`;
  if (f.why === "missing") return t`Gone from where it was published`;
  return t`Couldn't download`;
}
