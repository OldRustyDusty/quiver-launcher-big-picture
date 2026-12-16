/**
 * The parts of an app's page beyond Get and Play: its repository, README and
 * releases, the project's details, shortcuts, picking another version, and
 * the player's tags.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, BadgeCheck, Ban, Check, ChevronDown, CircleCheck, CircleX, Copy, Download, ExternalLink, GitBranch, Github, Gitlab, History, Monitor, Package, Pin, ShieldAlert, ShieldCheck, ShieldX, ThumbsUp, TriangleAlert, X } from "lucide-react";
import { FaSteam } from "react-icons/fa6";
import { msg, plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import { ApiError, providerFor, type Asset, type Checking, type Client, type DeveloperProfile, type Detail, type Entry, type HistoryRelease, type Os, type Page, type Readme as ReadmeText, type Release, type ReleaseScan, type RepositoryRef, type Withdrawn } from "@quiverlauncher/api";
import { EasySetupChip, OS_NAMES, ReleaseBadge, alertTitles, badgeState, hasEasySetup, fullDate, platformList, relativeTime, tagLabel } from "@quiverlauncher/ui";
import { AiUseCompactRow, AiUseEvidencePanel } from "@quiverlauncher/ui/ai-use";
import { ReleaseFilterBar, ReleaseRunGroup, ReleaseTimelineItem, buildReleaseTimeline, groupReleaseRuns, releaseKindOf, type ReleaseKind } from "@quiverlauncher/ui/releases";
import { hiddenOnApp, hideOnApp, hideableTags } from "./catalog-tags";
import { Markdown, readmeImages } from "@quiverlauncher/ui/markdown";
import { cacheOf, keepsReadme } from "./cache";
import { FIRST_RELEASES, answer, appKey, keptAnswer, prefetchApp } from "./app-memory";
import { i18n } from "@quiverlauncher/i18n";
import { earlyHereFor, onlyPrereleases, pulledVerified, useLauncher, type Install, type Settings } from "./store";
import { launchCopies } from "./own-copy";
import { bare, changesUpTo, installedAssetName, saidOf, scanAsks, unverifiedFile, unverifiedIn, versionLabel, versionList, withdrawnAsBlocked, type Said, type Version } from "./versions";
import { native, type ShortcutRequest } from "./native";
import { AUXILIARY, formatChoices, hasBuildFor, installable, installPreference, otherSystems, releaseFor, runsHere, wantedFiles } from "./assets";
import { useAccount } from "./account";
import { correctionClient } from "./corrections";
import { track } from "./telemetry";
import { fromKey, isCustom, isLocal } from "./custom";
import { Dialog, PlaylistChoices } from "./library";
import { haloMoved } from "./spatial";

export type Source = RepositoryRef & { url: string };

/** What a source's host is called on screen. */
export const providerName = (provider: string, host?: string) =>
  provider === "github" ? "GitHub" : provider === "gitlab" ? "GitLab" : provider === "gitea" ? "Gitea / Forgejo" : provider === "bitbucket" ? "Bitbucket" : host ?? provider;

const sourceOf = (provider: string, repository?: string, host?: string): Source | null => {
  // A Gitea or Forgejo repository can be on any host: without one, there's nothing to link to.
  if (!repository || (provider === "gitea" && !host)) return null;
  const ref: RepositoryRef = { provider, ...(host ? { host } : {}), repository };
  const found = providerFor(ref);
  return found ? { ...ref, url: found.webUrl(ref) } : null;
};

/**
 * The app's page on the site, and where its code lives. Each is undefined
 * while loading, null when there's none (apps the player added have no page).
 */
export function useAppDetail(entry: Entry): { source: Source | null | undefined; detail: Detail | null | undefined } {
  const { client, library } = useLauncher();
  const custom = library.find((i) => i.id === entry.id)?.custom;
  const own = isCustom(entry.id) || isLocal(entry.id);
  // One asked ahead (app-memory.ts) draws the page whole at once.
  const [detail, setDetail] = useState<Detail | null | undefined>(() => (own ? null : keptAnswer<Detail>(appKey.detail(entry.slug))));
  useEffect(() => {
    if (own) return;
    let live = true;
    // The README with it, not after it.
    prefetchApp(client, entry.slug);
    answer(appKey.detail(entry.slug), () => client.app(entry.slug)).then(
      (d) => live && setDetail(d),
      () => live && setDetail(null),
    );
    return () => void (live = false);
  }, [client, entry.slug, own]);
  const source = custom
    ? sourceOf(custom.provider, custom.repository, custom.host)
    : isCustom(entry.id)
      ? (() => {
          const app = fromKey(entry.id);
          return sourceOf(app.provider, app.repository, app.host);
        })()
      : detail === undefined
        ? undefined
        : detail && sourceOf(detail.project.provider, detail.project.repository, detail.project.host);
  return { source, detail };
}

/** The catalog's apps for one the player added from its repository, once the catalog lists it. */
export function useListed(entry: Entry): Entry[] {
  const { listedAs, moved } = useLauncher();
  const custom = isCustom(entry.id);
  // Asked again once its repository turns out to have a new name, which the catalog may list it under.
  const now = moved[entry.id];
  const [listed, setListed] = useState<Entry[]>([]);
  useEffect(() => {
    setListed([]);
    if (!custom) return;
    let live = true;
    listedAs(entry.id).then(
      (e) => live && setListed(e),
      () => {},
    );
    return () => void (live = false);
  }, [entry.id, custom, now]); // eslint-disable-line react-hooks/exhaustive-deps
  return listed;
}

/** A release its developer marked as a pre-release, with what that means on hover. */
export function PrereleaseTag() {
  return (
    <span
      className="prerelease-tag inline-flex items-center rounded border border-[color-mix(in_srgb,var(--warm)_45%,transparent)] bg-[color-mix(in_srgb,var(--warm)_14%,transparent)] px-[7px] py-0.5 text-[11px] leading-[1.4] font-bold tracking-[0.06em] text-[var(--warm)] uppercase [.version-date_&]:px-[5px] [.version-date_&]:py-0"
      title={t`An early or experimental build the developer marked as a pre-release. It may change how things work or leave out some systems.`}
    >
      <Trans comment="A release its developer marked as a pre-release: an early or experimental build">Pre-release</Trans>
    </span>
  );
}

/**
 * The releases the site approved, newest first: 5, then 10 more at a time. Asked for once `on`: only the feedback
 * form lists them, and the site keeps no copy of this answer, so asked with every page it was the site's biggest read.
 */
export function useReleases(entry: Entry, on: boolean) {
  const { client } = useLauncher();
  const first = () => keptAnswer<Page<Release>>(appKey.releases(entry.slug));
  const [items, setItems] = useState<Release[] | undefined>(() => first()?.items);
  const [next, setNext] = useState<string | null>(() => {
    const page = first();
    return page && !page.isDone ? page.nextCursor : null;
  });
  const [loading, setLoading] = useState(false);
  function load(cursor: string | null, count: number) {
    setLoading(true);
    // The first few as app-memory.ts keeps them, maybe asked ahead; more as asked.
    const asked = cursor ? client.releases(entry.slug, count, cursor) : answer(appKey.releases(entry.slug), () => client.releases(entry.slug, count, null));
    asked.then(
      (page) => {
        setItems((list) => (cursor ? [...(list ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
        setLoading(false);
      },
      () => (setItems((list) => list ?? []), setLoading(false)),
    );
  }
  useEffect(() => {
    if (on) return load(null, FIRST_RELEASES);
    // Not wanted yet: none of another app's, should the page have gone on to this one.
    const page = first();
    setItems(page?.items);
    setNext(page && !page.isDone ? page.nextCursor : null);
  }, [client, entry.slug, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return { items, more: Boolean(next), loading, loadMore: () => load(next, 10) };
}
export type Releases = ReturnType<typeof useReleases>;

/** A verified release as the full list has it, for a site that doesn't list every release yet. */
const asHistory = (r: Release): HistoryRelease => ({
  releaseId: r.id,
  version: r.version,
  releasedAt: r.releasedAt,
  notes: r.notes ?? "",
  prerelease: r.prerelease,
  state: "verified",
  reasons: [],
  assets: r.assets,
  ...(r.installationOverride ? { installationOverride: r.installationOverride } : {}),
});

/** Releases the Releases tab shows at first, and how many more each time. */
const HISTORY_SHOWN = 10;
/**
 * Asked a hundred at a time: the site keeps that one address for every
 * launcher and clears it when the history changes, so it rarely reaches
 * the site's database. Any other size is worked out again each time.
 */
const HISTORY_PAGE = 100;

/** A page of the app's history; of its verified releases from a site that doesn't list them all yet. */
const historyPage = (client: Client, slug: string, cursor?: string | null) =>
  client.releaseHistory(slug, HISTORY_PAGE, cursor).catch((e: unknown) => {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
    return client.releases(slug, HISTORY_PAGE, cursor).then((page) => ({ ...page, items: page.items.map(asHistory) }));
  });

/** The first page of every release, kept with the app's page (app-memory.ts). */
const historyFirst = (client: Client, slug: string) => answer(appKey.history(slug), () => historyPage(client, slug, null));

/**
 * An app's releases asked ahead with its page, as the pointer or the focus rests on its card (App.tsx): the page opens
 * with its Releases tab's count, and the tab whole. The address every launcher asks, which the site's cache keeps.
 */
export function prefetchHistory(client: Client, slug: string) {
  historyFirst(client, slug).catch(() => {});
}

/**
 * Every release of the app's repository, newest first, verified or not, as
 * the website's Releases tab lists them: 10, then 10 more at a time. A site
 * that doesn't list them all yet gives its verified ones. Asked for once
 * `on`; one asked ahead (prefetchHistory) shows at once, `on` or not.
 */
export function useReleaseHistory(entry: Entry, on: boolean) {
  const { client } = useLauncher();
  const [kept] = useState(() => keptAnswer<Page<HistoryRelease>>(appKey.history(entry.slug)));
  const [all, setAll] = useState<HistoryRelease[] | undefined>(kept?.items);
  const [shown, setShown] = useState(HISTORY_SHOWN);
  const [next, setNext] = useState<string | null>(kept && !kept.isDone ? kept.nextCursor : null);
  const [loading, setLoading] = useState(false);
  function load(cursor: string | null) {
    setLoading(true);
    (cursor ? historyPage(client, entry.slug, cursor) : historyFirst(client, entry.slug)).then(
      (page) => {
        setAll((list) => (cursor ? [...(list ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
        setLoading(false);
      },
      () => (setAll((list) => list ?? []), setLoading(false)),
    );
  }
  useEffect(() => {
    setShown(HISTORY_SHOWN);
    if (on) load(null);
  }, [client, entry.slug, on]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = all?.slice(0, shown);
  return {
    items,
    more: (all?.length ?? 0) > shown || Boolean(next),
    loading,
    loadMore: () => {
      setShown((n) => n + HISTORY_SHOWN);
      if (all && shown + HISTORY_SHOWN > all.length && next) load(next);
    },
  };
}
export type ReleaseHistory = ReturnType<typeof useReleaseHistory>;

/** A project's repository: its host's mark (named for a screen reader), then its path, onto another line only after a slash. */
export function RepositoryLink({ source }: { source: Source }) {
  const host = providerName(source.provider, source.host);
  const Mark = source.provider === "github" ? Github : source.provider === "gitlab" ? Gitlab : GitBranch;
  const parts = source.repository.split("/");
  return (
    <a
      className="repo-link inline-flex min-w-0 items-start gap-1.5 text-link no-underline [overflow-wrap:anywhere] hover:underline"
      href={source.url}
      title={`${host}: ${source.repository}`}
      aria-label={`${host}: ${source.repository}`}
    >
      <Mark size={14} aria-hidden="true" className="mt-[0.2em] flex-none" />
      {/* Each part whole (a name's hyphens aren't where it breaks), its slash at the end of the line before. */}
      <span>
        {parts.map((part, i) => (
          <span key={i} className="repo-part inline-block max-w-full">
            {part}
            {i < parts.length - 1 && "/"}
          </span>
        ))}
      </span>
    </a>
  );
}

/**
 * Long text cut to its start, `height` pixels of it fading out, with Read more to show the rest and Show less to fold it
 * again: what's under a README, or a release's long notes, stays in reach. Text that nearly fits shows whole.
 */
function Clipped({ height, opened = false, children }: { height: number; opened?: boolean; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(opened);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    // Its whole height, as pictures in it load too.
    const measure = () => setLong(el.scrollHeight > height + 80);
    measure();
    if (typeof ResizeObserver === "undefined" || !el.firstElementChild) return;
    const sized = new ResizeObserver(measure);
    sized.observe(el.firstElementChild);
    return () => sized.disconnect();
  }, [height]);
  // Where the fold was, once it's open: the focus waits there for the d-pad (or the keys) to read on from.
  const fold = useRef<HTMLSpanElement>(null);
  const folded = long && !open;
  return (
    <>
      <div
        ref={body}
        className={
          folded
            ? "clipped overflow-hidden [mask-image:linear-gradient(to_bottom,#000_calc(100%-72px),transparent)] [-webkit-mask-image:linear-gradient(to_bottom,#000_calc(100%-72px),transparent)]"
            : "clip-open relative"
        }
        style={folded ? { maxHeight: height } : undefined}
        // Tab to a link under the fold: it opens, so what has the focus shows.
        onFocus={(e) => folded && e.target.getBoundingClientRect().bottom > e.currentTarget.getBoundingClientRect().bottom && setOpen(true)}
      >
        {children}
        {long && open && <span ref={fold} className="clip-fold absolute right-0 left-0 h-0 outline-none" tabIndex={-1} style={{ top: height }} />}
      </div>
      {long && (
        <button
          type="button"
          className="clip-toggle mt-2 block bg-transparent px-0 py-0.5 text-[13px] font-semibold text-accent hover:underline"
          aria-expanded={open}
          onClick={(e) => {
            const button = e.currentTarget;
            // A controller's A or the keys (not a click, detail 0): the focus to the fold, as the button goes to the end.
            const keyed = e.detail === 0;
            setOpen(!open);
            requestAnimationFrame(() =>
              // Folding it back, from far down a long text: back to where it now ends.
              open ? button.scrollIntoView({ block: "nearest" }) : keyed && fold.current?.focus({ preventScroll: true }),
            );
          }}
        >
          {open ? <Trans>Show less</Trans> : <Trans>Read more</Trans>}
        </button>
      )}
    </>
  );
}

/** Over a README the download cache kept, shown as quiverlauncher.com can't be reached: that it's a saved copy, and from when. */
function KeptReadmeNote({ at }: { at: number }) {
  const when = new Date(at).toLocaleDateString(i18n.locale, { year: "numeric", month: "short", day: "numeric" });
  return (
    <p
      className="readme-kept mt-0 mb-3 rounded-lg border border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] bg-field px-3 py-2 text-[13px] text-muted"
      role="note"
    >
      <Trans>quiverlauncher.com can't be reached, so this is the copy saved in your download cache on {when}.</Trans>
    </p>
  );
}

/** The window's height, kept current as it's resized. */
function useWindowHeight() {
  const [height, setHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const resized = () => setHeight(window.innerHeight);
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, []);
  return height;
}

/**
 * The project's README: the site's copy, else straight from its host. Asked for (`asked`), it's shown whole, scrolled to, with the focus to read on
 * from. `onArrived` hears once it came, or that there's none: what's under it waits for that, so it isn't pushed down. `tall`, with the
 * app's facts and More like this beside it rather than under it: more of it shows before Read more, most of the window's height.
 */
export function Readme({ entry, source, asked, tall, onArrived }: { entry: Entry; source: Source | null | undefined; asked?: boolean; tall?: boolean; onArrived?: () => void }) {
  const windowHeight = useWindowHeight();
  const { client, providers, settings, config, installs } = useLauncher();
  // A kept copy, while quiverlauncher.com can't be reached: its pictures, and when it was kept. The site's copy, when
  // one asked ahead came (app-memory.ts), is drawn with the page.
  const [readme, setReadme] = useState<(ReadmeText & { images?: Record<string, string>; keptAt?: number }) | null | undefined>(() =>
    isCustom(entry.id) || isLocal(entry.id) ? undefined : (keptAnswer<ReadmeText | null>(appKey.readme(entry.slug)) ?? undefined),
  );
  const start = useRef<HTMLSpanElement>(null);
  const arrived = readme !== undefined;
  useEffect(() => {
    if (!asked || !arrived) return;
    start.current?.parentElement?.scrollIntoView({ block: "start" });
    start.current?.focus({ preventScroll: true });
  }, [asked, arrived]);
  useEffect(() => {
    if (arrived) onArrived?.();
  }, [arrived]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = asked && <span ref={start} className="clip-fold absolute right-0 left-0 h-0 outline-none" tabIndex={-1} />;
  useEffect(() => {
    if (source === undefined || isLocal(entry.id)) return;
    let live = true;
    const upstream = () => (source ? providers.readme(source) : Promise.resolve(null)).catch(() => null);
    const cache = cacheOf(settings.cache, config.cacheDir ?? "");
    void (async () => {
      // The site's copy, else straight from its host, as ever: always the newest there is, when either answers.
      const site = isCustom(entry.id) ? undefined : await answer(appKey.readme(entry.slug), () => client.readme(entry.slug)).then((r) => ({ r, reached: true }), () => ({ r: null, reached: false }));
      const online = site?.r ?? (await upstream());
      if (online) {
        if (live) setReadme(online);
        // Kept for the download cache's apps, in place of the copy before when it changed.
        if (!isCustom(entry.id) && keepsReadme(cache, entry.id, Boolean(installs[entry.id])))
          void native.cacheReadmeSave(cache.dir, entry.id, entry.slug, online, readmeImages(online.markdown, online)).catch(() => {});
        return;
      }
      // Only when the site couldn't be reached at all (not when it has none): the copy the cache keeps.
      const kept = site && !site.reached && cache.on ? await native.cacheReadmeRead(cache.dir, entry.id, entry.slug).catch(() => null) : null;
      if (live) setReadme(kept);
    })();
    return () => void (live = false);
  }, [client, providers, entry.id, entry.slug, source]); // eslint-disable-line react-hooks/exhaustive-deps
  // No README: what the catalog says about it, as on the website.
  if (readme === null && entry.description.trim() && !isLocal(entry.id))
    return (
      <section className="readme rounded-lg border border-line bg-panel px-[30px] py-[26px]">
        {top}
        <h2 className="mb-2.5 text-lg font-semibold">
          <Trans>About this app</Trans>
        </h2>
        <p className="detail-description whitespace-pre-line text-sm leading-[1.7] text-text-2">{entry.description}</p>
      </section>
    );
  if (!readme) return null;
  const host = source && providerName(source.provider, source.host);
  return (
    <section className="readme rounded-lg border border-line bg-panel px-[30px] py-[26px]">
      {top}
      <div className="readme-top mb-2.5 flex flex-wrap items-baseline justify-between gap-x-[15px] gap-y-1.5">
        <h2 className="mb-0 text-lg font-semibold">README</h2>
        {/* The whole README, store badges included, as its host shows it. */}
        {source && (
          <a className="readme-full inline-flex items-center gap-[3px] text-[13px] text-link no-underline hover:underline" href={source.url}>
            <Trans>View full README on {host}</Trans>
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        )}
      </div>
      <div className="readme-body relative -m-[5px] overflow-hidden p-[5px]">
        <Clipped height={tall ? Math.max(320, Math.round(windowHeight * 0.6)) : 320} opened={asked}>
          {readme.keptAt !== undefined && <KeptReadmeNote at={readme.keptAt} />}
          <Markdown text={readme.markdown} rawBase={readme.rawBase} htmlBase={readme.htmlBase} alertTitles={alertTitles()} images={readme.images} />
        </Clipped>
      </div>
    </section>
  );
}

/** Where a newer, unverified release stands, as the website words it; kept current each minute. */
export function CheckingStatus({ checking }: { checking: Checking }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  // Each follows "Version 1.2 is".
  if (checking.checkEndsAt === undefined)
    return checking.needsReview
      ? t({ message: "not offered yet · waiting for a maintainer", comment: "Follows “Version 1.2 is”" })
      : t({ message: "not offered yet · being checked", comment: "Follows “Version 1.2 is”" });
  const hours = Math.ceil((checking.checkEndsAt - now) / 3_600_000);
  return hours <= 0
    ? t({ message: "not offered yet · available shortly", comment: "Follows “Version 1.2 is”" })
    : plural(hours, { one: "not offered yet · available in about # hour", other: "not offered yet · available in about # hours" });
}

/**
 * The newer release being checked, shown only when the app has an approved one to install meanwhile: the one its
 * entry says the launcher installs (`verified`), which is there exactly when its list of approved releases isn't empty.
 */
export const checkingOf = (detail: Detail | null | undefined, entry: Pick<Entry, "verified">) => ((detail?.entry.verified ?? entry.verified) ? detail?.checking : undefined);

/**
 * One release, in release order with the others, as on the website: a
 * verified one links its files; an unverified one stands out in orange and
 * says why, with its files under a warning; a blocked one stands out in red,
 * says why and links nothing.
 */
function ReleaseCard({
  entryId,
  release,
  open,
  onToggle,
  host,
  installed,
  offered,
  checking,
  said,
  onInstall,
  onPickFile,
  runsHere,
  canInstallFile,
}: {
  entryId: string;
  /** A withdrawn one is blocked (withdrawnAsBlocked), with why. */
  release: HistoryRelease & { withdrawn?: Withdrawn };
  open: boolean;
  onToggle: () => void;
  host: string;
  /** The version installed on this computer. */
  installed: boolean;
  /** With Newest right away, the release that's this app's update ahead of its wait: available, as the card has it. */
  offered: boolean;
  /** Where it stands while the site still checks it (how long its wait has left, say): said in its header, with Not offered. */
  checking?: Checking;
  said?: Said;
  /** Installs this release, asking first as Change version does: `asset`, the file the player chose. Unset when it can't install now. */
  onInstall?: (asset?: string) => void;
  /** Opens Which download? for this release (after its warning/consent prompt when blocked). */
  onPickFile?: () => void;
  /** Whether this computer can install a file: those it can install it in place of opening it on its host. */
  runsHere: (asset: Asset) => boolean;
  /** Whether this computer can install an unoffered file picked by hand (whatever system the site says it's for). */
  canInstallFile: (asset: Asset) => boolean;
}) {
  const { state, scan, withdrawn, version } = release;
  const files = release.assets.length;
  const otherAssets = state === "blocked" ? [] : (release.otherAssets ?? []).filter((a) => !AUXILIARY.test(a.filename));
  // A release the site lists no files for (a blocked one from before blocked installs, or one with nothing to install) can't install, as in Change version.
  const install = onInstall && !(state !== "verified" && files === 0 && otherAssets.length === 0) ? onInstall : undefined;
  // On the version already installed, individual files can still be switched to, while the main Install button hides.
  const mainInstall = !installed ? install : undefined;
  const hours = release.checkEndsAt !== undefined ? hoursFrom(release.checkEndsAt) : 0;
  const engines = scan?.engines ?? t({ message: "flagged", comment: "What VirusTotal said of a release's files, after “VirusTotal:”" });
  // The one file this computer runs is named by Install, which installs it, and not listed again; with several, Install asks which.
  const here = mainInstall && state !== "blocked" ? release.assets.filter(runsHere) : [];
  const one = here.length === 1 ? here[0] : undefined;
  // A blocked one doesn't link its files.
  const listed = state === "blocked" ? [] : release.assets.filter((a) => a !== one);
  const [others, setOthers] = useState(false);
  const [showUnoffered, setShowUnoffered] = useState(false);
  const unofferedOpen = files === 0 || showUnoffered;
  const fileVerb = installed
    ? t({ message: "Switch", comment: "Button on the currently installed release that switches to a different download file of the same version" })
    : t({ message: "Install", comment: "Button that installs this version" });
  const hasGetMain = Boolean(mainInstall || (state === "blocked" && install && onPickFile));
  const releaseToneClass =
    state === "blocked"
      ? "[--release-tone:var(--danger)] [--get-tone:var(--danger)] border-[color-mix(in_srgb,var(--danger)_45%,var(--line))] bg-[color-mix(in_srgb,var(--danger)_9%,var(--panel))]"
      : state === "unverified"
        ? "[--release-tone:var(--unverified)] [--get-tone:var(--unverified)] border-line bg-panel"
        : "[--get-tone:var(--accent)] border-line bg-panel";
  const releaseDividerClass = "border-t border-[color-mix(in_srgb,var(--get-tone)_18%,var(--line))] pt-3";
  return (
    <article className={`panel release release-${state}${open ? " open mb-[15px]" : " mb-2"} overflow-hidden rounded-lg border ${releaseToneClass}`}>
      <button
        type="button"
        className={`release-summary group flex w-full flex-wrap items-center justify-between gap-x-3.5 gap-y-2.5 rounded-none bg-strong/4 py-3.5 pr-4 pl-[22px] text-left transition-[background-color] duration-120 hover:bg-strong/8 focus-visible:bg-strong/8 focus-visible:-outline-offset-[3px]${open ? " border-b border-line" : ""}`}
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="flex flex-[1_0_auto] flex-col gap-[3px]">
          <strong className="flex items-center gap-2.5 text-lg text-strong">
            {release.version}
            {release.prerelease && <PrereleaseTag />}
          </strong>
          <small className="muted text-xs text-muted">
            {fullDate(release.releasedAt)} · {plural(files, { one: "# file", other: "# files" })}
          </small>
        </span>
        {/* Everything right of the name, together: on a narrow screen it goes under the name as one. */}
        <span className="release-side ml-auto flex min-w-0 items-center justify-end gap-x-3.5 gap-y-2 [&>.release-badge]:flex-none [&>.release-badge]:flex-row [&>.release-badge]:whitespace-nowrap">
          <span className="release-tags flex min-w-0 flex-[0_1_auto] flex-wrap items-center justify-end gap-x-3.5 gap-y-1.5">
            {said && <SaidLine said={said} />}
            {withdrawn && (
              <span
                className="release-tag withdrawn inline-flex h-6 items-center gap-[5px] rounded-full bg-danger/14 px-[9px] text-xs font-semibold whitespace-nowrap text-danger shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_45%,transparent)]"
                title={withdrawn.reason}
              >
                <Ban size={13} aria-hidden="true" /> <Trans comment="A release that was taken back">Withdrawn</Trans>
              </span>
            )}
            {installed && (
              <span className="release-tag installed inline-flex h-6 items-center gap-[5px] rounded-full bg-accent-soft px-[9px] text-xs font-semibold whitespace-nowrap text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_45%,transparent)]">
                <Check size={13} strokeWidth={3} aria-hidden="true" /> <Trans context="release" comment="This release is the one on this computer">Installed</Trans>
              </span>
            )}
          </span>
          {/* One status each: Withdrawn says it all, in place of Blocked. */}
          {!withdrawn && (
            <ReleaseBadge
              state={offered || checking ? state : badgeState(release)}
              label={
                offered ? (
                  t({ message: "Available", comment: "A release Quiver Launcher offers: its files have been out for 48 hours" })
                ) : checking ? (
                  // Worded to follow "Version 1.2 is": here it stands alone, so its first letter is a capital.
                  <span className="release-checking inline-block first-letter:uppercase">
                    <CheckingStatus checking={checking} />
                  </span>
                ) : undefined
              }
              title={offered ? t`Apps are set to update to the newest release right away, so Quiver Launcher offers this one now` : undefined}
            />
          )}
          <span
            className="release-chevron grid size-[34px] flex-none place-items-center rounded-full bg-field-hover text-text-2 transition-[background-color,color] duration-120 group-hover:bg-accent-soft group-hover:text-accent group-focus-visible:bg-accent-soft group-focus-visible:text-accent"
            aria-hidden="true"
          >
            <ChevronDown size={20} className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
          </span>
        </span>
      </button>
      {(state === "blocked" || (state === "unverified" && open)) && (
        <div className="release-why px-[22px] pt-3 pb-0 text-[13px] leading-normal last:pb-4 [&_p]:m-0 [&_p+p]:mt-1 [&_strong]:text-[var(--release-tone)]">
          {release.reasons.map((r) => (
            <p key={r}>{r}</p>
          ))}
          {release.checkEndsAt !== undefined && (
            <>
              <p>
                {plural(hours, {
                  one: "It's in its 48-hour waiting period, which ends in about # hour.",
                  other: "It's in its 48-hour waiting period, which ends in about # hours.",
                })}
              </p>
              <p className="muted text-[13px] text-muted">
                <Trans>Quiver waits until each file has been out for 48 hours, so a hacked or malicious update can be caught before it reaches you.</Trans>
              </p>
            </>
          )}
          {/* Not offered, in words a player knows: an update won't bring it, and installing it is theirs to choose. */}
          {state === "unverified" && !offered && install && (
            <p>
              <Trans>Updates won&apos;t install it for you, but you can still install it here. You&apos;ll be asked to confirm first.</Trans>
            </p>
          )}
          {state === "blocked" && (
            <p>
              <strong>
                {installed
                  ? t`You have it installed. If you're happy to accept the risk, you can keep using it; otherwise, remove it and install an available release instead.`
                  : t`If you installed it and are happy to accept the risk, you can keep using it; otherwise, remove it and install an available release instead.`}
              </strong>
            </p>
          )}
          {scan?.url && (scan.verdict === "flagged" || scan.verdict === "warning") && (
            <a className="release-hold-link mt-1.5 inline-flex items-center gap-[3px] text-accent no-underline" href={scan.url}>
              VirusTotal: {engines}
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      {open && (
        <div className="release-details px-[22px] pt-5 pb-[22px]">
          {state === "blocked" ? (
            <p className="release-files-note mt-0 mb-3 rounded-lg bg-[color-mix(in_srgb,var(--release-tone)_12%,transparent)] px-3 py-2.5 text-[13px] leading-normal">
              {withdrawn
                ? t`This release was withdrawn, so it doesn't link its files. Installing it asks you to accept the risk first.`
                : t`Quiver blocked this release, so it doesn't link its files. Installing it asks you to accept the risk first.`}
            </p>
          ) : (
            // Not offered, it says so over its files (release-why); offered, nothing, unless its scan still makes it ask (versions.ts's scanAsks).
            state === "unverified" &&
            offered &&
            scanAsks(scan) && (
              <p className="release-files-note mt-0 mb-3 rounded-lg bg-[color-mix(in_srgb,var(--release-tone)_12%,transparent)] px-3 py-2.5 text-[13px] leading-normal">
                <Trans>VirusTotal hasn&apos;t cleared this release, so installing it asks you to confirm first.</Trans>
              </p>
            )
          )}
          {/* Getting it, in a box of its own over the notes: Install, the file it installs beside it, and the release's other files. */}
          {(hasGetMain || listed.length > 0 || otherAssets.length > 0) && (
            <section
              className={`release-get grid gap-3.5 rounded-[10px] p-4 ${
                state === "verified"
                  ? "bg-[color-mix(in_srgb,var(--get-tone)_7%,var(--field))] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--get-tone)_28%,var(--line))]"
                  : "bg-transparent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--get-tone)_40%,var(--line))]"
              }`}
              aria-label={t`Get ${version}`}
            >
              {hasGetMain && (
                <div className="release-get-main flex flex-wrap items-center gap-x-4 gap-y-2.5">
                  {mainInstall && (
                    <button
                      type="button"
                      className={`release-install ${state} inline-flex h-10 flex-none items-center gap-2 rounded-lg px-[18px] text-sm font-semibold ${
                        state === "verified"
                          ? "bg-accent text-on-accent hover:bg-accent-hover"
                          : state === "blocked"
                            ? "bg-transparent text-danger shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_50%,var(--line))] hover:bg-field-hover"
                            : "bg-transparent text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-field-hover"
                      }`}
                      onClick={() => mainInstall(one?.filename)}
                    >
                      <Download size={18} aria-hidden="true" /> {installLabel(version)}
                    </button>
                  )}
                  {state === "blocked" && install && onPickFile && (
                    <button
                      type="button"
                      className="release-choose-file h-[38px] rounded-lg bg-transparent px-3.5 text-[13px] font-semibold whitespace-nowrap text-danger shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_50%,var(--line))] hover:bg-danger/12"
                      onClick={onPickFile}
                    >
                      <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                    </button>
                  )}
                  {one && (
                    <span className="release-get-file flex min-w-0 flex-[1_1_220px] items-center gap-3">
                      <FileFacts file={one} release={release} />
                    </span>
                  )}
                </div>
              )}
              {listed.length > 0 && (
                <div className={`release-files${hasGetMain ? ` ${releaseDividerClass}` : ""}`}>
                  {/* Under the file Install names, the rest fold away, so Install stays the first thing in sight. */}
                  {one ? (
                    <button
                      type="button"
                      className="release-files-toggle -mt-1 -ml-2 inline-flex items-center gap-1.5 rounded-md bg-transparent px-2 py-1.5 text-[13px] font-semibold text-text-2 hover:bg-field-hover hover:text-strong"
                      aria-expanded={others}
                      onClick={() => setOthers((o) => !o)}
                    >
                      {plural(listed.length, { one: "# other file", other: "# other files" })}
                      <ChevronDown size={16} aria-hidden="true" className={`text-muted transition-transform duration-150 ${others ? "rotate-180" : ""}`} />
                    </button>
                  ) : (
                    (mainInstall || installed) && (
                      <h4 className="release-get-title mt-0 mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                        {t({ message: "Files", comment: "Over a release's files" })}
                      </h4>
                    )
                  )}
                  {(!one || others) && (
                    <div className={`download-list -mx-2 flex flex-col gap-0.5${one ? " mt-1.5" : ""}`}>
                      {listed.map((a) =>
                        // One this computer runs installs, as the player chose it; any other opens on its host.
                        install && runsHere(a) ? (
                          <button
                            type="button"
                            className="download group flex w-full items-center gap-3 rounded-md px-2 py-[9px] text-left text-text-3 no-underline hover:bg-field-hover"
                            key={a.id}
                            onClick={() => install(a.filename)}
                          >
                            <Download size={16} aria-hidden="true" className="flex-none text-muted group-hover:text-text-2" />
                            <FileFacts file={a} release={release} />
                            <span className="download-go block flex-none rounded-md bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">{fileVerb}</span>
                          </button>
                        ) : (
                          <a
                            className="download group flex items-center gap-3 rounded-md px-2 py-[9px] text-text-3 no-underline hover:bg-field-hover"
                            key={a.id}
                            href={a.url}
                          >
                            <Download size={16} aria-hidden="true" className="flex-none text-muted group-hover:text-text-2" />
                            <FileFacts file={a} release={release} />
                            <ExternalLink size={14} aria-hidden="true" className="flex-none text-muted group-hover:text-text-2" />
                          </a>
                        ),
                      )}
                    </div>
                  )}
                </div>
              )}
              {otherAssets.length > 0 && (
                <div className={`release-unoffered grid gap-2${hasGetMain || listed.length > 0 ? ` ${releaseDividerClass}` : ""}`}>
                  {files > 0 ? (
                    <button
                      type="button"
                      className="release-files-toggle unoffered-toggle -mt-1 -ml-2 inline-flex items-center gap-1.5 rounded-md bg-transparent px-2 py-1.5 text-[13px] font-semibold text-link hover:bg-field-hover hover:text-strong"
                      aria-expanded={unofferedOpen}
                      onClick={() => setShowUnoffered((o) => !o)}
                    >
                      {unofferedOpen
                        ? plural(otherAssets.length, { one: "Hide # file Quiver doesn't offer", other: "Hide # files Quiver doesn't offer" })
                        : plural(otherAssets.length, { one: "Show # file Quiver doesn't offer", other: "Show # files Quiver doesn't offer" })}
                      <ChevronDown size={16} aria-hidden="true" className={`text-muted transition-transform duration-150 ${unofferedOpen ? "rotate-180" : ""}`} />
                    </button>
                  ) : (
                    <h4 className="release-get-title mt-0 mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                      <Trans comment="Over a release's files that Quiver doesn't offer">Files Quiver doesn&apos;t offer</Trans>
                    </h4>
                  )}
                  {unofferedOpen && (
                    <>
                      <p className="muted release-unoffered-note m-0 text-xs leading-normal text-muted">
                        <Trans>These files aren&apos;t offered by Quiver and may not run on your computer. Installing one asks you to confirm first.</Trans>
                      </p>
                      <div className="download-list -mx-2 flex flex-col gap-0.5">
                        {otherAssets.map((a) => {
                          const flagged = a.scan?.verdict === "flagged";
                          return install && canInstallFile(a) ? (
                            <button
                              type="button"
                              className={`download unoffered group flex w-full items-center gap-3 rounded-md px-2 py-[9px] text-left text-text-3 no-underline hover:bg-field-hover${flagged ? " flagged" : ""}`}
                              key={a.id}
                              onClick={() => install(a.filename)}
                            >
                              <Download size={16} aria-hidden="true" className="flex-none text-muted group-hover:text-text-2" />
                              <UnofferedFileFacts file={a} />
                              <span className="download-go quiet block flex-none rounded-md bg-field px-2.5 py-1 text-xs font-semibold text-text-2 group-hover:text-strong">{fileVerb}</span>
                            </button>
                          ) : (
                            <a
                              className={`download unoffered group flex items-center gap-3 rounded-md px-2 py-[9px] text-text-3 no-underline hover:bg-field-hover${flagged ? " flagged" : ""}`}
                              key={a.id}
                              href={a.url}
                            >
                              <Download size={16} aria-hidden="true" className="flex-none text-muted group-hover:text-text-2" />
                              <UnofferedFileFacts file={a} />
                              <ExternalLink size={14} aria-hidden="true" className="flex-none text-muted group-hover:text-text-2" />
                            </a>
                          );
                        })}
                      </div>
                      <SuggestPlatform
                        entryId={entryId}
                        version={release.version}
                        unapproved={otherAssets.map((a) => a.id)}
                        files={[...release.assets, ...otherAssets]}
                        from="releases_tab"
                      />
                    </>
                  )}
                </div>
              )}
            </section>
          )}
          {/* Its notes after its files, cut to their start: a long changelog doesn't push them out of sight. */}
          <h4 className="release-notes-title mt-[22px] mb-0 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
            <Trans comment="Over a release's notes">Release notes</Trans>
          </h4>
          {release.notes.trim() ? (
            <div className="release-notes mt-2 text-[13px] [overflow-wrap:anywhere] [&_.markdown]:[--ql-md-text:var(--text-3)] [&_.markdown_strong]:text-text-2 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:mt-[1.6em] [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:mb-[0.7em] [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:border-0 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:pb-0 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:font-bold [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:text-strong [&_.markdown_:is(.md-h1,.md-h2)]:text-[1.55em] [&_.markdown_.md-h3]:text-[1.35em] [&_.markdown_:is(.md-h4,.md-h5,.md-h6)]:text-[1.15em] [&_.markdown_:is(h1,h2,h3,h4,h5,h6)~:not(h1,h2,h3,h4,h5,h6)]:ml-4">
              <Clipped height={180}>
                <Markdown text={release.notes} alertTitles={alertTitles()} />
              </Clipped>
            </div>
          ) : (
            <p className="muted release-notes mt-2 text-[13px] text-muted [overflow-wrap:anywhere]">
              <Trans>No release notes provided.</Trans>
            </p>
          )}
          {state !== "verified" && release.upstreamUrl && (
            <a className="release-hold-link mt-1.5 inline-flex items-center gap-[3px] text-accent no-underline" href={release.upstreamUrl}>
              <Trans>
                View {version} on {host}
              </Trans>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </article>
  );
}

/**
 * A release's file: its system, architecture and name, marked when it isn't verified with its release, as on the
 * website, so a player sees which one waits.
 */
function FileFacts({ file: a, release }: { file: Asset; release: HistoryRelease }) {
  const why = unverifiedFile(a, release);
  const changed = why === "changed" ? changedFile(a.checkEndsAt) : undefined;
  return (
    <>
      <span className="file-facts flex min-w-0 flex-1 flex-col gap-px">
        <strong className="text-[13px] text-text-2 [.flagged_&]:text-danger">
          {a.os === "unknown" ? t`Platform unspecified` : (OS_NAMES[a.os] ?? a.os)} · {a.architecture}
        </strong>
        <small className="text-xs text-muted [overflow-wrap:anywhere]">{a.filename}</small>
        {changed && <small className="file-why text-xs text-caution [overflow-wrap:anywhere]">{changed}</small>}
      </span>
      {changed && (
        <span className="file-mark flex-none text-[11px] [&_.release-badge.unverified]:text-caution">
          <ReleaseBadge state="unverified" title={changed} />
        </span>
      )}
      {why === "unchecked" && (
        <span className="file-mark unchecked flex-none text-[11px] text-muted">
          {t({ message: "Not checked by Quiver", comment: "A release's file Quiver has no checksum for, though it has for the release's other files" })}
        </span>
      )}
    </>
  );
}

/** A release's unoffered file: its system, name, approval reason, and VirusTotal status. */
function UnofferedFileFacts({ file: a }: { file: Asset }) {
  const verdict = a.scan?.verdict;
  const engines = a.scan?.engines;
  const mark =
    verdict === "flagged"
      ? engines
        ? t`Flagged by VirusTotal (${engines})`
        : t`Flagged by VirusTotal`
      : verdict === "warning"
        ? engines
          ? t`VirusTotal warning (${engines})`
          : t`VirusTotal warning`
        : verdict === "pending"
          ? t({ message: "Virus scan not finished", comment: "A release file Quiver doesn't offer while its virus scan runs, in Which download?'s Show all files" })
          : t({ message: "Not approved", comment: "A release file a maintainer didn't tick for the app, in Which download?'s Show all files" });
  const markTone =
    verdict === "flagged"
      ? "flagged font-semibold text-danger"
      : verdict === "warning"
        ? "warning text-caution"
        : "unapproved text-muted";
  return (
    <>
      <span className="file-facts flex min-w-0 flex-1 flex-col gap-px">
        <strong className="text-[13px] text-text-2 [.flagged_&]:text-danger">
          {a.os === "unknown" ? t`Platform unspecified` : (OS_NAMES[a.os] ?? a.os)}
          {a.architecture !== "unknown" ? ` · ${a.architecture}` : ""}
        </strong>
        <small className="text-xs text-muted [overflow-wrap:anywhere]">{a.filename}</small>
      </span>
      <span className={`file-mark flex-none text-[11px] ${markTone}`}>{mark}</span>
    </>
  );
}

/**
 * Under Which download?'s and Releases tab's files Quiver doesn't offer: tells the maintainers, in a click, which file
 * is the build for which system, so they can tick it and set its platform. Sent as a correction to the app's downloads,
 * as Report a problem sends one; signed in only, as that is.
 */
export function SuggestPlatform({
  entryId,
  version,
  unapproved,
  files,
  from = "file_choice",
}: {
  entryId: string;
  version: string;
  unapproved: string[];
  files: Asset[];
  from?: string;
}) {
  const { config, installs } = useLauncher();
  const { user, suggestCorrection } = useAccount();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(unapproved[0]);
  const [os, setOs] = useState<string>(config.os in OS_NAMES ? config.os : "windows");
  const [state, setState] = useState<"busy" | "sent" | { error: string }>();
  if (!user)
    return (
      <p className="muted suggest-signin m-0 text-xs leading-normal text-muted">
        <Trans>Sign in to tell the maintainers which file is for which system.</Trans>
      </p>
    );
  if (state === "sent")
    return (
      <p className="correction-sent text-[13px] text-green" role="status">
        <CircleCheck size={14} aria-hidden="true" /> <Trans>Sent. A maintainer will take a look.</Trans>
      </p>
    );
  if (!open)
    return (
      <button type="button" className="show-all self-start border-0 bg-transparent px-0 py-1 text-[13px] text-link hover:underline" onClick={() => setOpen(true)}>
        <Trans>Tell the maintainers which file is for which system</Trans>
      </button>
    );
  const send = () => {
    const asset = files.find((a) => a.id === file);
    if (!asset) return;
    setState("busy");
    // For the maintainers, who read corrections in English.
    const system = OS_NAMES[os] ?? os;
    suggestCorrection({
      entryId,
      topic: "downloads",
      body: `${asset.filename} in ${versionLabel(version)} is the ${system} build${unapproved.includes(asset.id) ? ", but it isn't offered" : `, but it's marked for ${asset.os === "unknown" ? "no platform" : (OS_NAMES[asset.os] ?? asset.os)}`}. Please tick it and set its platform to ${system}. (Sent from Quiver Launcher.)`,
      client: correctionClient(config, installs[entryId]?.version),
    }).then(
      () => (track("correction_sent", { topic: "downloads", from }), setState("sent")),
      (error) => setState({ error: error instanceof Error ? error.message : String(error) }),
    );
  };
  return (
    <div
      className="suggest-platform grid grid-cols-[1fr_auto_auto] items-end gap-2 max-[520px]:grid-cols-[minmax(0,1fr)]"
      role="group"
      aria-labelledby={`suggest-platform-title-${version}`}
    >
      <h3 id={`suggest-platform-title-${version}`} className="col-span-full mt-1 mb-0 text-[13px] font-semibold">
        <Trans>Submit a correction for a release file&apos;s platform</Trans>
      </h3>
      <label className="field grid min-w-0 gap-1 text-xs text-muted">
        <Trans>File</Trans>
        <select
          className="min-w-0 rounded-lg border border-line bg-panel px-2.5 py-[7px] text-fg"
          value={file}
          onChange={(e) => setFile(e.target.value)}
        >
          {files.map((a) => (
            <option key={a.id} value={a.id}>
              {a.filename}
            </option>
          ))}
        </select>
      </label>
      <label className="field grid min-w-0 gap-1 text-xs text-muted">
        <Trans comment="Which download?: the system a release file is the build for, to tell the maintainers">Is for</Trans>
        <select
          className="min-w-0 rounded-lg border border-line bg-panel px-2.5 py-[7px] text-fg"
          value={os}
          onChange={(e) => setOs(e.target.value)}
        >
          {Object.entries(OS_NAMES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
        disabled={state === "busy"}
        onClick={send}
      >
        <Trans comment="Sends the maintainers which system a release file is for">Send</Trans>
      </button>
      {typeof state === "object" && (
        <p className="job-error col-span-full m-0 text-[13px] text-danger" role="status">
          {state.error}
        </p>
      )}
    </div>
  );
}

/** "Install v1.2", as the button that takes an app off a withdrawn release says it. */
function installLabel(release: string) {
  const version = versionLabel(release);
  return t`Install ${version}`;
}

/**
 * Why a file of a verified release isn't verified with it, as the website says it: it changed on GitHub since, and
 * when it's verified by itself, unless the site's automatic verification is paused (no `checkEndsAt`).
 */
function changedFile(checkEndsAt?: number) {
  if (checkEndsAt === undefined) return t`Changed on GitHub after this release finished its 48-hour wait.`;
  // "in 31 hours", as the player's language says it.
  const when = new Intl.RelativeTimeFormat(i18n.locale, { numeric: "auto" }).format(hoursFrom(checkEndsAt), "hour");
  return t({ message: `Changed on GitHub after this release finished its 48-hour wait. Its own wait ends ${when}`, comment: "{when} reads “in 31 hours”" });
}

/**
 * Every release of the app in release order, verified or not, as on the
 * website's Releases tab. Each but the installed one installs from here, or
 * one of its files does, asking first as Change version does.
 */
export function ReleasesTab({
  entry,
  detail,
  history,
  checking,
  openVersion,
}: {
  entry: Entry;
  detail: Detail | null | undefined;
  history: ReleaseHistory;
  /** A newer release the site is still checking, said over the list. */
  checking?: Checking;
  /** A version whose notes start open too, as the one just installed (Downloads' See changelog). */
  openVersion?: string;
}) {
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [expandedRuns, setExpandedRuns] = useState<Set<string>>(new Set());
  const [kindFilter, setKindFilter] = useState<ReleaseKind | "all">("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [groupRuns, setGroupRuns] = useState(true);
  const { items } = history;
  const { client, installs, jobs, catalog, config, settings, library } = useLauncher();
  const install = installs[entry.id];
  // A release the player chose to install, with the file they chose, in Change version's dialog for its questions.
  const [chosen, setChosen] = useState<{ version: string; asset?: string; pickFile?: boolean } | null>(null);
  const job = jobs[entry.id];
  // The player's own files are never downloaded over, and one download at a time.
  const canInstall = !isLocal(entry.id) && !install?.local && !(job && !("error" in job));
  const fits = (a: Asset) => runsHere(a, config.os, config.arch);
  const canInstallFile = (a: Asset) => installable([a], config.os).length > 0;
  // What players said of each version, from the newest feedback: the first page, the one address the site keeps for every launcher.
  const [said, setSaid] = useState<Map<string, Said>>(new Map());
  useEffect(() => {
    let live = true;
    client.reviews(entry.slug, null, 10).then(
      (page) => live && setSaid(saidOf(page.items)),
      () => undefined,
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  const custom = library.find((i) => i.id === entry.id)?.custom;
  const host = custom ? providerName(custom.provider, custom.host) : providerName(detail?.project.provider ?? "github", detail?.project.host);
  // A withdrawn release is blocked, whatever the site still says of it.
  const releases = items && withdrawnAsBlocked<HistoryRelease & { withdrawn?: Withdrawn }>(items, (r) => r.version, detail?.withdrawn);
  const newestVerified = releases?.find((r) => r.state === "verified");
  // Put in the sentence by name, as it was on the page's top.
  const checkingVersion = checking?.version;
  // With Newest right away, the release that's this install's update though its wait isn't over.
  const early = earlyHereFor(catalog[entry.id] ?? entry, install)?.version;
  const isChecking = (r: HistoryRelease & { withdrawn?: Withdrawn }) => Boolean(checking && r.state === "unverified" && !r.withdrawn && bare(r.version) === bare(checking.version));
  const checkingListed = Boolean(releases?.some(isChecking));

  const kindCounts: Record<ReleaseKind, number> = { stable: 0, beta: 0, nightly: 0 };
  for (const r of releases ?? []) kindCounts[releaseKindOf(r)]++;
  const hasMixedStates = Boolean(releases && releases.some((r) => r.state === "verified") && releases.some((r) => r.state !== "verified"));

  const filtered = (releases ?? []).filter(
    (r) => (kindFilter === "all" || releaseKindOf(r) === kindFilter) && (!verifiedOnly || r.state === "verified"),
  );

  const { rows, hasRuns: hasAnyRuns } = groupReleaseRuns(filtered, groupRuns);
  const showTimeline = Boolean(releases && releases.length >= 2);
  const timelineRows = buildReleaseTimeline(rows, (row) => (row.kind === "single" ? row.release.releasedAt : row.items[0]?.releasedAt));

  const renderReleaseCard = (release: HistoryRelease & { withdrawn?: Withdrawn }) => {
    // The newest verified release starts open; the others fold.
    const open = (release === newestVerified || (openVersion !== undefined && bare(release.version) === bare(openVersion))) !== toggled.has(release.releaseId);
    // A fresh set each time: React may run this twice, so it mustn't change the one it's given.
    const flip = () =>
      setToggled((prev) => {
        const next = new Set(prev);
        if (!next.delete(release.releaseId)) next.add(release.releaseId);
        return next;
      });
    const installed = Boolean(install && !install.local && bare(install.version) === bare(release.version));
    const offered = Boolean(early && release.state === "unverified" && bare(early) === bare(release.version));
    const facts = { installed, offered, checking: !offered && isChecking(release) ? checking : undefined, said: said.get(bare(release.version)) };
    const onInstall = canInstall ? (asset?: string) => setChosen({ version: release.version, ...(asset ? { asset } : {}) }) : undefined;
    const onPickFile = canInstall ? () => setChosen({ version: release.version, pickFile: true }) : undefined;
    return <ReleaseCard key={release.releaseId} entryId={entry.id} release={release} open={open} onToggle={flip} host={host} onInstall={onInstall} onPickFile={onPickFile} runsHere={fits} canInstallFile={canInstallFile} {...facts} />;
  };

  return (
    <section className="release-section flex flex-col">
      {/* As on the website: a newer release the site is still checking. */}
      {/* How releases are offered, first: the notices under it are about this app's own. */}
      {releases && releases.length > 0 && (
        <p className="muted release-intro mt-0 mb-3 text-[13px] text-muted">
          {settings.appUpdates === "newest" ? (
            <Trans>Apps are set to update to the newest release right away (Settings, Updates), so Quiver Launcher offers an app&apos;s newest release as soon as it&apos;s out, without the 48-hour wait. A release marked Not offered or Blocked installs only if you choose it and confirm. Quiver Launcher checks that every download hasn&apos;t changed since its release came out.</Trans>
          ) : (
            <Trans>Quiver Launcher offers a release once each of its files has been out for 48 hours, so there was time for a bad upload to be spotted and withdrawn. A release marked Not offered or Blocked installs only if you choose it and confirm. Quiver Launcher checks that every download hasn&apos;t changed since its release came out. If a file is replaced after that, the new one waits its own 48 hours.</Trans>
          )}
        </p>
      )}
      {/* Only when its release isn't in the list below, whose header says it. */}
      {checking && !checkingListed && !(early && bare(early) === bare(checking.version)) && (
        <p className="release-checking-line mt-2.5 mb-0 flex items-center gap-1.5 text-[13px] text-[var(--hold-text)]">
          <ShieldAlert size={14} aria-hidden="true" className="flex-none text-[var(--unverified)]" />
          <span>
            <Trans>
              Version {checkingVersion} is <CheckingStatus checking={checking} />
            </Trans>
          </span>
        </p>
      )}
      {onlyPrereleases(catalog[entry.id] ?? entry) && (
        <div
          className="prerelease-notice mb-[15px] rounded-lg border border-[color-mix(in_srgb,var(--warm)_35%,transparent)] bg-[color-mix(in_srgb,var(--warm)_8%,transparent)] px-[15px] py-3 text-[13px] leading-normal text-[var(--warm-text)] [&_strong]:text-[var(--warm)]"
          role="note"
        >
          <Trans>This project only publishes pre-releases, so Quiver Launcher offers its newest one.</Trans>
        </div>
      )}
      {releases && releases.length >= 2 && (
        <ReleaseFilterBar
          total={releases.length}
          kindCounts={kindCounts}
          kindFilter={kindFilter}
          onKindChange={setKindFilter}
          showVerifiedToggle={hasMixedStates}
          verifiedOnly={verifiedOnly}
          onVerifiedToggle={() => setVerifiedOnly((v) => !v)}
          showGroupToggle={hasAnyRuns}
          groupRuns={groupRuns}
          onGroupToggle={() => setGroupRuns((g) => !g)}
        />
      )}
      {releases === undefined ? (
        <div className="more flex justify-center p-6" role="status" aria-label={t`Loading releases`}>
          <span className="spinner" />
        </div>
      ) : releases.length === 0 ? (
        <div className="empty compact panel flex flex-col items-center gap-3 rounded-lg border border-line bg-panel px-5 py-8 text-center text-muted">
          <Package size={28} />
          <h3 className="text-strong">
            <Trans>Releases are being cataloged</Trans>
          </h3>
          <p>
            <Trans>There are no releases yet. Check the upstream project for downloads.</Trans>
          </p>
        </div>
      ) : timelineRows.length === 0 ? (
        <div className="panel rounded-xl border border-line bg-panel p-5 text-center text-sm text-muted">
          <p className="m-0">
            <Trans>No loaded releases match these filters.</Trans>
          </p>
          <button
            type="button"
            className="text-button mt-2 py-2 text-xs text-link"
            onClick={() => {
              setKindFilter("all");
              setVerifiedOnly(false);
            }}
          >
            <Trans>Reset filters</Trans>
          </button>
        </div>
      ) : (
        <div className={showTimeline ? "flex flex-col" : "flex flex-col gap-2.5"}>
          {timelineRows.map(({ item, mark }) => {
            if (item.kind === "single") {
              return (
                <ReleaseTimelineItem key={item.release.releaseId} mark={mark} showRail={showTimeline}>
                  {renderReleaseCard(item.release)}
                </ReleaseTimelineItem>
              );
            }
            const runId = `run-${item.items[0].releaseId}`;
            const runOpen = expandedRuns.has(runId);
            const toggleRun = () =>
              setExpandedRuns((prev) => {
                const next = new Set(prev);
                if (!next.delete(runId)) next.add(runId);
                return next;
              });
            const count = item.items.length;
            const firstVer = versionLabel(item.items[0].version);
            const lastVer = versionLabel(item.items[count - 1].version);
            return (
              <ReleaseTimelineItem key={runId} mark={mark} showRail={showTimeline}>
                <ReleaseRunGroup
                  runKind={item.runKind}
                  count={count}
                  firstVersion={firstVer}
                  lastVersion={lastVer}
                  open={runOpen}
                  onToggle={toggleRun}
                >
                  {item.items.map(renderReleaseCard)}
                </ReleaseRunGroup>
              </ReleaseTimelineItem>
            );
          })}
        </div>
      )}
      {chosen && <VersionsDialog entry={catalog[entry.id] ?? entry} start={chosen} onClose={() => setChosen(null)} />}
      {history.more && (
        <button
          className="button secondary mt-2 inline-flex items-center justify-center gap-[9px] self-center rounded-lg border border-line-strong bg-field px-[18px] py-[11px] text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
          disabled={history.loading}
          onClick={history.loadMore}
        >
          <Trans>Show older releases</Trans>
        </button>
      )}
    </section>
  );
}

/**
 * A release's notes, read over the page and closed again, with its buttons always in sight. It starts on Close, so a
 * controller's A can't update by accident, and the whole dialog is what the d-pad and the right stick scroll.
 */
export function NotesDialog({
  title,
  releases,
  other,
  update,
  onClose,
}: {
  title: string;
  /** Newest first; undefined while loading, none when they couldn't load. */
  releases: { version: string; releasedAt?: number; notes: string }[] | undefined;
  /** The way to more, at the buttons' start. */
  other: ReactNode;
  /** The way to update, at their end, if there's an update to take. */
  update?: ReactNode;
  onClose: () => void;
}) {
  // Not autoFocus, which would scroll the notes' start away to bring Close clear of the scroll padding (app.css).
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus({ preventScroll: true }), []);
  // Over the page, as Change version's dialog is.
  return createPortal(
    <Dialog label={title} className="changelog w-[min(680px,100%)] overflow-x-hidden [scroll-padding-block:64px_72px]" onClose={onClose}>
      <h2 className="changelog-head sticky top-0 z-[1] border-b border-line bg-raised px-6 pt-[18px] pb-3 text-lg">{title}</h2>
      <div className="changelog-notes grid min-h-24 min-w-0 grid-cols-[minmax(0,1fr)] gap-6 px-6 pt-4 pb-5 [overflow-wrap:anywhere] [&_.markdown]:min-w-0 [&_.markdown]:max-w-full [&_img]:h-auto [&_img]:max-w-full">
        {releases === undefined ? (
          <div className="more flex justify-center p-6" role="status" aria-label={t`Loading releases`}>
            <span className="spinner" />
          </div>
        ) : releases.length === 0 ? (
          <p className="muted text-[13px] text-muted">
            <Trans>Couldn&apos;t load the release notes.</Trans>
          </p>
        ) : (
          releases.map((release) => (
            <article key={release.version} className="min-w-0 max-w-full">
              <h3 className="flex flex-wrap items-baseline gap-2.5 text-base font-bold">
                {versionLabel(release.version)}
                {release.releasedAt ? <small className="text-xs font-normal text-muted">{fullDate(release.releasedAt)}</small> : null}
              </h3>
              {release.notes.trim() ? (
                <div className="release-notes mt-2 min-w-0 max-w-full text-[13px] [overflow-wrap:anywhere] [&_.markdown]:[--ql-md-text:var(--text-3)] [&_.markdown_strong]:text-text-2 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:mt-[1.6em] [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:mb-[0.7em] [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:border-0 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:pb-0 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:font-bold [&_.markdown_:is(h1,h2,h3,h4,h5,h6)]:text-strong [&_.markdown_:is(.md-h1,.md-h2)]:text-[1.15em] [&_.markdown_:is(.md-h3,.md-h4,.md-h5,.md-h6)]:text-[1em] [&_.markdown>:first-child]:mt-0 [&_.markdown_:is(h1,h2,h3,h4,h5,h6)~:not(h1,h2,h3,h4,h5,h6)]:ml-4">
                  <Markdown text={release.notes} alertTitles={alertTitles()} />
                </div>
              ) : (
                <p className="muted release-notes mt-2 min-w-0 max-w-full text-[13px] text-muted [overflow-wrap:anywhere]">
                  <Trans>No release notes provided.</Trans>
                </p>
              )}
            </article>
          ))
        )}
      </div>
      <div className="changelog-foot sticky bottom-0 z-[1] flex flex-wrap justify-end gap-2 border-t border-line bg-raised px-6 py-3">
        {other}
        <button
          type="button"
          ref={close}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
          onClick={onClose}
        >
          <Trans>Close</Trans>
        </button>
        {update}
      </div>
    </Dialog>,
    document.body,
  );
}

/** Downloads' See changelog: what an update brings, from the app's history. */
export function ChangelogDialog({
  entry,
  to,
  have,
  onUpdate,
  onAll,
  onClose,
}: {
  entry: Entry;
  to: string;
  /** The version installed, for an update still to come: the notes go back to it. */
  have?: string;
  /** Updates to `to`; none once it's installed. */
  onUpdate?: () => void;
  /** The app's Releases, with all the rest. */
  onAll: () => void;
  onClose: () => void;
}) {
  const { client, catalog } = useLauncher();
  const [history, setHistory] = useState<HistoryRelease[] | undefined>();
  useEffect(() => {
    let live = true;
    historyPage(client, entry.slug).then(
      (page) => live && setHistory(page.items),
      () => live && setHistory([]),
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  const releases = history && changesUpTo(withdrawnAsBlocked(history, (r) => r.version, catalog[entry.id]?.withdrawn), to, have);
  const name = entry.projectName;
  const out = versionLabel(to);
  return (
    <NotesDialog
      title={t`What's new in ${name}`}
      releases={releases}
      other={
        <button
          type="button"
          className="changelog-other mr-auto inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
          onClick={onAll}
        >
          <Trans>See all releases</Trans>
        </button>
      }
      update={
        onUpdate && (
          <button
            type="button"
            className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
            onClick={onUpdate}
          >
            <Download size={15} /> <Trans>Update to {out}</Trans>
          </button>
        )
      }
      onClose={onClose}
    />
  );
}

/** A version's feedback, in its title bar: how many said it runs great, had minor or major issues, or found it broken. */
function SaidLine({ said }: { said: Said }) {
  // How many players said each: "3 runs great", "1 minor issues", "2 broken".
  const { runs, minor, major, broken } = said;
  const parts: [keyof Said, string, ReactNode][] = [
    ["runs", plural(runs, { one: "# runs great", other: "# runs great" }), <ThumbsUp size={13} aria-hidden="true" />],
    ["minor", plural(minor, { one: "# minor issues", other: "# minor issues" }), <CircleCheck size={13} aria-hidden="true" />],
    ["major", plural(major, { one: "# major issues", other: "# major issues" }), <TriangleAlert size={13} aria-hidden="true" />],
    ["broken", plural(broken, { one: "# broken", other: "# broken" }), <CircleX size={13} aria-hidden="true" />],
  ];
  const total = runs + minor + major + broken;
  const saidTone: Record<keyof Said, string> = {
    runs: "text-green",
    minor: "text-minor",
    major: "text-caution",
    broken: "text-danger",
  };
  return (
    <span
      className="release-said inline-flex min-h-6 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl bg-[color-mix(in_srgb,var(--field)_70%,var(--raised))] px-2.5 py-0.5 text-[13px] font-medium shadow-[inset_0_0_0_1px_var(--button)]"
      title={plural(total, {
        one: "From the newest player feedback: # report on this version",
        other: "From the newest player feedback: # reports on this version",
      })}
    >
      {parts
        .filter(([key]) => said[key])
        .map(([key, words, icon]) => (
          <span key={key} className={`said-${key} inline-flex items-center gap-[5px] ${saidTone[key]}`}>
            {icon} {words}
          </span>
        ))}
    </span>
  );
}

/** Copies a repository's address to the clipboard, confirming briefly with a tick. */
function CopyUrlButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-transparent text-muted transition-colors hover:border-line-strong hover:bg-field hover:text-strong"
      aria-label={copied ? t`Copied repository link` : t`Copy repository link`}
      title={copied ? t`Copied` : t`Copy link`}
      onClick={() => {
        void navigator.clipboard?.writeText(url).then(
          () => setCopied(true),
          () => {},
        );
      }}
    >
      {copied ? <Check size={13} className="text-green" aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    </button>
  );
}

/**
 * Who made it: a link to their profile on the website, with the badges it gives them (Trusted creator, Verified
 * developer). The app's details say which (`badges`), so they show with the page. A site whose details don't yet is
 * asked for the profile, as before; an older site still, or an app the player added, has no profile, and the name is
 * plain.
 */
export function DeveloperLink({ developer, name, own, badges }: { developer: { key: string; name: string }; name: string; own: boolean; badges?: Detail["developerBadges"] }) {
  const { client } = useLauncher();
  const ask = !own && !badges;
  // One asked for before (app-memory.ts) shows with the page, not a moment after.
  const [asked, setAsked] = useState<DeveloperProfile | null | undefined>(() => (ask ? keptAnswer<DeveloperProfile | null>(appKey.developer(developer.key)) : undefined));
  useEffect(() => {
    if (!ask) return;
    let live = true;
    answer(appKey.developer(developer.key), () => client.developer(developer.key)).then(
      (p) => live && setAsked(p),
      () => live && setAsked(null),
    );
    return () => void (live = false);
  }, [client, developer.key, ask]);
  const profile = own ? undefined : badges ? { name, trusted: badges.trusted, verified: badges.verified } : asked;
  if (!profile) return <>{name}</>;
  return (
    <>
      <a
        className="developer-link cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-inherit underline underline-offset-[3px]"
        href={`https://quiverlauncher.com/developers/${encodeURIComponent(developer.key)}`}
        title={t`See ${profile.name} on quiverlauncher.com`}
      >
        {name}
      </a>
      {profile.trusted && (
        <span
          className="trusted-badge inline-flex items-center gap-1 rounded-full bg-caution/16 px-[7px] py-px text-[11px] font-semibold whitespace-nowrap text-caution"
          title={t`Quiver's maintainers trust this creator`}
        >
          <ShieldCheck size={12} aria-hidden="true" /> <Trans>Trusted creator</Trans>
        </span>
      )}
      {!profile.trusted && profile.verified && (
        <span
          className="verified-developer-badge inline-flex items-center gap-1 rounded-full bg-green/16 px-[7px] py-px text-[11px] font-semibold whitespace-nowrap text-green"
          title={t`The developer proved they make this app`}
        >
          <BadgeCheck size={12} aria-hidden="true" /> <Trans>Verified</Trans>
        </span>
      )}
    </>
  );
}

/**
 * The app's facts: who made it, where it runs and its repository, its latest
 * release and its use of AI. Flat hairline rows in the sticky rail; folds away
 * to a line and remembers the choice across apps.
 */
export function ProjectDetails({
  entry,
  detail,
  source,
  compact = false,
  hideFeatures = false,
}: {
  entry: Entry;
  detail: Detail | null | undefined;
  source: Source | null | undefined;
  /** In the sticky right rail: flat key-value rows separated by crisp hairlines. */
  compact?: boolean;
  /** Skip the Features subsection when the hero already shows them inline. */
  hideFeatures?: boolean;
}) {
  const { settings, setSettings } = useLauncher();
  const open = !settings.projectDetailsClosed;
  const latest = entry.verified
    ? { version: entry.verified.version, at: entry.verified.releasedAt }
    : entry.lastReleaseAt
      ? { version: entry.lastReleaseVersion, at: entry.lastReleaseAt }
      : undefined;
  const stale = latest && Date.now() - latest.at > 365 * 24 * 60 * 60 * 1000;
  const developer = detail?.entry.developer ?? entry.developer;
  const ai = detail?.project.aiUse;
  const [evidence, setEvidence] = useState(false);
  const rowClass = compact
    ? "flex flex-col gap-0.5 py-2.5 first:pt-1 last:pb-0"
    : "min-w-0 max-w-full py-1.5";
  return (
    <section
      className={`panel content-panel project-details rounded-xl border border-line bg-panel ${compact ? (open ? "p-4" : "px-4 py-3.5") : open ? "p-5" : "px-5 py-4"}`}
      data-open={open || undefined}
      aria-label={t`App details`}
    >
      <button
        type="button"
        className="eyebrow project-details-toggle flex w-full items-center justify-between bg-transparent p-0 text-[11px] font-semibold tracking-[0.08em] text-muted"
        aria-expanded={open}
        onClick={() => setSettings({ ...settings, projectDetailsClosed: open || undefined })}
      >
        <Trans>APP DETAILS</Trans>
        <ChevronDown size={15} aria-hidden="true" className={`transition-transform duration-[160ms] ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <dl className={compact ? "mt-2.5 flex flex-col divide-y divide-line text-[13px] [[data-tv]_&]:text-sm" : "mt-3 flex flex-wrap gap-x-7 gap-y-2 text-[13px] [[data-tv]_&]:text-sm"}>
          {developer && (
            <div className={rowClass}>
              <dt className="text-[11px] font-medium uppercase tracking-[0.05em] text-muted">
                <Trans>Made by</Trans>
              </dt>
              <dd className="m-0 flex flex-wrap items-center gap-1.5 font-medium text-fg">
                <DeveloperLink developer={developer} name={detail?.project.author || developer.name} own={!detail} badges={detail?.developerBadges} />
              </dd>
            </div>
          )}
          <div className={rowClass}>
            <dt className="text-[11px] font-medium uppercase tracking-[0.05em] text-muted">
              <Trans>Supported platforms</Trans>
            </dt>
            <dd className="m-0 font-medium text-fg">{platformList(entry.supportedOS)}</dd>
            {hasEasySetup(entry) && (
              <dd className="easy-setup m-0 mt-1">
                <EasySetupChip />
              </dd>
            )}
          </div>
          {source !== null && (
            <div className={rowClass}>
              <dt className="text-[11px] font-medium uppercase tracking-[0.05em] text-muted">
                <Trans comment="Where an app's code is: a link to its repository">Source</Trans>
              </dt>
              <dd className="m-0 flex items-center justify-between gap-2 font-medium text-fg">
                {source ? (
                  <>
                    <span className="min-w-0 flex-1">
                      <RepositoryLink source={source} />
                    </span>
                    <CopyUrlButton url={source.url} />
                  </>
                ) : (
                  <span className="muted">…</span>
                )}
              </dd>
            </div>
          )}
          <div className={rowClass}>
            <dt className="text-[11px] font-medium uppercase tracking-[0.05em] text-muted">
              <Trans>Latest release</Trans>
            </dt>
            <dd className="m-0 font-medium text-fg tabular-nums">
              {latest ? (
                <span className={stale ? "release-age stale text-caution" : ""} title={fullDate(latest.at)}>
                  {latest.version ? `${latest.version} · ` : ""}
                  {relativeTime(latest.at)}
                </span>
              ) : (
                t`No releases found`
              )}
            </dd>
          </div>
          <div className={rowClass}>
            <dt className="text-[11px] font-medium uppercase tracking-[0.05em] text-muted">
              <Trans>AI use</Trans>
            </dt>
            <dd className="m-0 font-medium text-fg">
              {detail === undefined ? <span className="muted">…</span> : <AiUseCompactRow ai={ai} evidenceOpen={evidence} onToggleEvidence={() => setEvidence(!evidence)} />}
            </dd>
          </div>
        </dl>
      )}
      {open && evidence && ai && <AiUseEvidencePanel ai={ai} />}
      {open && !hideFeatures && entry.projectType === "port" && <Features entry={entry} />}
    </section>
  );
}

/**
 * A port's features, as on the website (its convex/featureTags.ts and labels.ts): its feature tags in the site's order,
 * display, input, multiplayer, then extras, and Mod support for one with mods set up.
 */
const FEATURES: [string, MessageDescriptor][] = [
  ["widescreen", msg`Widescreen`],
  ["ultrawide", msg`Ultrawide`],
  ["unlocked framerate", msg`Unlocked framerate`],
  ["increased internal resolution", msg`Increased internal resolution`],
  ["controller support", msg`Controller support`],
  ["keyboard and mouse", msg`Keyboard and mouse`],
  ["online co-op", msg`Online co-op`],
  ["split-screen co-op", msg`Split-screen co-op`],
  ["split screen", msg`Split screen`],
  ["online multiplayer", msg`Online multiplayer`],
  ["mod support", msg`Mod support`],
];

/** A port's feature (Widescreen, say): listed under Features in App details, so not among its tags. */
export const isFeatureTag = (tag: string) => FEATURES.some(([feature]) => feature === tag);

/** The localized feature list for an entry (shared between hero chips and App details). */
export function portFeatures(entry: Entry): { tag: string; label: string }[] {
  if (entry.projectType !== "port") return [];
  const has = new Set([...(entry.tags ?? []), ...(entry.launcher?.mods ? ["mod support"] : [])]);
  return FEATURES.filter(([tag]) => has.has(tag)).map(([tag, name]) => ({ tag, label: i18n._(name) }));
}

function Features({ entry }: { entry: Entry }) {
  const has = new Set([...(entry.tags ?? []), ...(entry.launcher?.mods ? ["mod support"] : [])]);
  const features = FEATURES.filter(([tag]) => has.has(tag));
  return (
    <div className="features">
      <h3 className="eyebrow mt-[17px] mb-0 text-[11px] font-normal tracking-[0.06em] text-muted uppercase">
        <Trans comment="Heading over a port's features, as Widescreen or Controller support">FEATURES</Trans>
      </h3>
      {features.length ? (
        <ul className="feature-list mt-1.5 mb-0 flex list-none flex-wrap gap-1.5 p-0 [.app-rail_&]:flex-col">
          {features.map(([tag, name]) => (
            <li key={tag} className="rounded bg-field px-[9px] py-[3px] text-xs leading-[18px]">
              {i18n._(name)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted feature-empty mt-1.5 mb-0 text-[13px] text-muted">
          <Trans>No features listed yet.</Trans>
        </p>
      )}
    </div>
  );
}

/** Why Add to Steam is greyed out where Steam is running Quiver (lib.rs); on Linux it can add games even then. */
export const steamRunsUsNote = () => t`Steam is running Quiver, so it can't add games now. Close Steam and start Quiver on its own, then add it from there.`;

/** A desktop shortcut through Quiver, and a Steam shortcut that launches through Quiver or bypasses it. */
export function Shortcuts({ entry }: { entry: Entry }) {
  const { installs, config, settings } = useLauncher();
  const install = installs[entry.id];
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  if (!install || !shortcutsOn(config.os)) return null;
  const request = shortcutRequest(entry, install, settings);
  const run = (action: Promise<string>) =>
    action.then(
      (text) => setMessage({ text }),
      (e) => setMessage({ text: String(e), error: true }),
    );
  return (
    <div className="shortcuts grid gap-2">
      <button
        className="panel-action flex min-h-[38px] w-full items-center gap-2.5 rounded-lg bg-field px-3 py-2 text-left text-sm font-medium whitespace-normal hover:bg-field-hover"
        onClick={() => run(native.createShortcut(request))}
      >
        <Monitor size={16} aria-hidden="true" className="flex-none text-text-3" /> <Trans>Desktop shortcut</Trans>
      </button>
      <div className="steam-choices grid gap-1.5">
        <p className="muted text-[13px] text-muted">
          <Trans>Add to Steam</Trans>
        </p>
        <button
          className="panel-action flex min-h-[38px] w-full items-center gap-2.5 rounded-lg bg-field px-3 py-2 text-left text-sm font-medium whitespace-normal hover:bg-field-hover"
          disabled={config.steamRunsUs && config.os !== "linux"}
          onClick={() => run(native.addToSteam(request))}
        >
          <FaSteam size={15} aria-hidden="true" className="flex-none text-text-3" /> <Trans>Launch through Quiver</Trans>
        </button>
        <button
          className="panel-action flex min-h-[38px] w-full items-center gap-2.5 rounded-lg bg-field px-3 py-2 text-left text-sm font-medium whitespace-normal hover:bg-field-hover"
          disabled={config.steamRunsUs && config.os !== "linux"}
          onClick={() => run(native.addToSteam(request, true))}
        >
          <FaSteam size={15} aria-hidden="true" className="flex-none text-text-3" /> <Trans>Bypass Quiver (no cloud saves)</Trans>
        </button>
      </div>
      {config.steamRunsUs && config.os !== "linux" && <p className="muted text-[13px] text-muted">{steamRunsUsNote()}</p>}
      {message && (
        <p className={message.error ? "job-error text-[13px] text-danger" : "muted text-[13px] text-muted"} role="status">
          {message.text}
        </p>
      )}
    </div>
  );
}

/** The title of a form opened in the app page's side panel, and its close button. */
export function PanelFormHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="panel-form-head -mt-1 -mr-1.5 -mb-0.5 ml-0 flex items-center justify-between gap-2 [.app-panel_.versions_&]:pl-1">
      <h4 className="m-0 text-sm">{title}</h4>
      <button
        type="button"
        className="panel-close grid size-7 min-h-0 place-items-center rounded-lg bg-transparent p-0 text-text-3 hover:bg-field-hover hover:text-strong"
        aria-label={t({ message: `Close ${title}`, comment: "Close button of a form; {title} is the form's name" })}
        title={t`Close`}
        onClick={onClose}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Desktop and Steam shortcuts are made on Windows and Linux. */
export const shortcutsOn = (os: string) => os === "windows" || os === "linux";

/** Android keeps an app's files to itself: there's no folder to open, or program to choose. */
export const foldersOn = (os: string) => os !== "android" && os !== "ios";

/** What a desktop or Steam shortcut to an installed app starts, and its pictures; `settings` has the runner for Windows programs on Linux. */
export function shortcutRequest(entry: Entry, install: Install, settings: Settings): ShortcutRequest {
  const art = entry.libraryArt ?? {};
  return {
    id: entry.id,
    name: entry.projectName,
    folder: install.folder,
    dir: install.dir,
    preferred: install.executables,
    wine: Boolean(install.wine),
    program: install.program,
    launch: { ...install.launch, windowsRunner: settings.windowsRunner, copies: launchCopies(entry, install) },
    art: { icon: entry.artwork ?? art.logo, header: art.header, capsule: art.capsule, hero: art.hero, logo: art.logo },
  };
}

/** About how many hours from now, at least one, for a release's wait. */
export const hoursFrom = (at: number) => Math.max(1, Math.ceil((at - Date.now()) / 3_600_000));

/** What VirusTotal said, for a player deciding. */
export function scanText(scan: ReleaseScan) {
  // Each follows "VirusTotal:"; engines reads "1 of 70 engines".
  const { engines } = scan;
  if (scan.verdict === "clean") return t({ message: "no antivirus engine flags its files.", comment: "Follows “VirusTotal:”" });
  if (scan.verdict === "warning")
    return engines
      ? t({ message: `${engines} flag one of its files. A lone detection is often a false alarm.`, comment: "Follows “VirusTotal:”; {engines} reads “1 of 70 engines”" })
      : t({ message: "an engine flags one of its files. A lone detection is often a false alarm.", comment: "Follows “VirusTotal:”" });
  if (scan.verdict === "flagged")
    return engines
      ? t({ message: `${engines} flag one of its files.`, comment: "Follows “VirusTotal:”; {engines} reads “3 of 70 engines”" })
      : t({ message: "several engines flag one of its files.", comment: "Follows “VirusTotal:”" });
  if (scan.verdict === "pending") return t({ message: "still scanning its files.", comment: "Follows “VirusTotal:”" });
  return t({ message: "couldn't scan every file.", comment: "Follows “VirusTotal:”" });
}

/** Keeps the app on a version: pressed while it's pinned there. Its label expands on hover or focus, like Open folder and Uninstall. */
function PinButton({ pressed, onClick }: { pressed: boolean; onClick: () => void }) {
  const hint = pressed ? t`Pinned: click to unpin` : t`Always stay on this version`;
  const label = pressed
    ? t({ message: "Unpin", comment: "Short label shown on hover/focus over a pinned version's pin button" })
    : t({ message: "Pin version", comment: "Short label shown on hover/focus over a version's pin button" });
  return (
    <button
      type="button"
      className={`pin-button group inline-flex h-7 min-h-0 min-w-7 items-center justify-center gap-0 overflow-hidden rounded-lg px-[7px] py-0 text-[13px] transition-[background-color,color] duration-120 ${
        pressed
          ? "bg-accent text-on-accent hover:enabled:bg-[color-mix(in_srgb,var(--accent)_85%,var(--strong))] hover:enabled:text-on-accent"
          : "bg-field text-muted hover:enabled:bg-field-hover hover:enabled:text-strong"
      }`}
      aria-pressed={pressed}
      aria-label={hint}
      title={hint}
      onClick={onClick}
    >
      <Pin size={14} aria-hidden="true" className="flex-none" />
      <span
        className="pin-label inline-block max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,margin-left,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:ml-1.5 group-hover:max-w-[120px] group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-[120px] group-focus-visible:opacity-100 motion-reduce:transition-none"
        aria-hidden="true"
      >
        {label}
      </span>
    </button>
  );
}

/**
 * Every release of the app, verified or not. A verified one installs from
 * the site's checked files. For a catalog app, an unverified one asks
 * first, steering toward waiting for it to be verified; a blocked one asks
 * harder, and installs only once the player ticks that they understand.
 * Installing one only installs it: staying on it is the pin, which the
 * player sets on purpose (never on a blocked one).
 */
export function Versions({
  entry,
  source,
  onClose,
  start,
  getting,
  over,
}: {
  entry: Entry;
  source: Source | null | undefined;
  /** Set, the list opens at once in a dialog of its own, which this closes. */
  onClose?: () => void;
  /** A release the player chose already, on the Releases tab: it installs as if picked from the list, which shows only when it isn't there. `asset` is the file they chose; `pickFile` opens Which download?. */
  start?: { version: string; asset?: string; pickFile?: boolean };
  /** Set, it's Get's own choices, from beside Get: what Get would install first, and the build to install where there's a choice. */
  getting?: boolean;
  /** Its dialog over a floating panel that stays open under it (Dialog's `over`). */
  over?: boolean;
}) {
  const { client, providers, installs, get, jobs, setUpdates, catalog, config, settings, library } = useLauncher();
  // On Linux, an app with a build for each: Windows' runs through Wine, which plays some apps better.
  const builds: Os[] = getting && config.os === "linux" && entry.supportedOS.includes("linux") && entry.supportedOS.includes("windows") ? ["linux", "windows"] : [];
  const [platform, setPlatform] = useState<Os | undefined>(builds[0]);
  const lacks = (release: Release) => Boolean(platform) && release.assets.length > 0 && !hasBuildFor(release.assets, config.os, config.arch, platform!);
  const [versions, setVersions] = useState<Version[] | string | null>(null);
  // The list growing the dialog moves Get's button in it, the focus's box with it.
  useEffect(() => haloMoved(), [versions]);
  // The release from `start`, once it's found in the list: cancelling its question closes the dialog, as there's no list behind it.
  const [started, setStarted] = useState<Version | null>(null);
  // An unverified release the player chose, waiting for them to confirm; `pin` keeps the app on it after.
  const [asking, setAsking] = useState<{ version: Version; pin: boolean; pickFile?: boolean } | null>(null);
  // A blocked release the player chose: installed only once they tick that they understand; `pin` keeps the app on it after.
  const [insisting, setInsisting] = useState<{ version: Version; pin?: boolean; pickFile?: boolean } | null>(null);
  const [understood, setUnderstood] = useState(false);
  const install = installs[entry.id];
  const pinned = install?.updates === "pinned";
  // A custom app has nothing Quiver checks, so nothing to mark or warn about.
  const custom = isCustom(entry.id);
  const app = entry.projectName;
  // As a dialog, the list loads as soon as it knows where the app's releases are.
  useEffect(() => {
    if (onClose && source !== undefined && versions === null) void load();
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
  // Before it paints: the list only flashes by otherwise.
  useLayoutEffect(() => {
    if (!start || started || !Array.isArray(versions)) return;
    const chosen = versions.find((v) => bare(v.release.version) === bare(start.version));
    if (!chosen) return;
    setStarted(chosen);
    pick(chosen, false, Boolean(start.pickFile));
  }, [versions]); // eslint-disable-line react-hooks/exhaustive-deps
  if (source === undefined || jobs[entry.id]) return null;
  async function load() {
    setVersions("loading");
    const upstream = async (count = 50) => (!source ? [] : providers.releases(source, count));
    const missing = (e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    };
    try {
      // A withdrawn version is blocked here too: installed only when the player insists.
      const pulled = (list: Version[]) => withdrawnAsBlocked(list, (v) => v.release.version, catalog[entry.id]?.withdrawn);
      if (custom) return setVersions(versionList([], [], await upstream()));
      // The site's history marks every release of the repository itself, at the
      // one address Cloudflare keeps for every launcher. The host only
      // adds the newest few, which the site may not have seen yet: the host
      // allows a network only 60 requests an hour, so the list doesn't wait on it.
      const [checked, history, newest] = await Promise.all([
        // Every verified release, pre-releases too: the player picks.
        client.releases(entry.slug, 100, null, true).then((p) => p.items),
        client.releaseHistory(entry.slug, 100).then((p) => p.items, missing),
        upstream(3).catch((): Release[] => []),
      ]);
      if (history) {
        const otherByVersion = new Map(history.filter((h) => h.otherAssets?.length).map((h) => [bare(h.version), h.otherAssets!]));
        return setVersions(pulled(versionList(checked, unverifiedIn(history), newest, otherByVersion)));
      }
      // A site that doesn't list the history yet: the releases it knows, and the rest from the host.
      const [unverified, others] = await Promise.all([client.unverifiedReleases(entry.slug).catch(missing), upstream()]);
      setVersions(pulled(versionList(checked, unverified, others)));
    } catch (e) {
      setVersions(e instanceof Error ? e.message : String(e));
    }
  }
  async function installVersion(version: Version, pin: boolean, pickFile = false) {
    const blocked = !custom && version.state === "blocked" ? (version.reasons[0] ?? "Quiver blocked this release.") : undefined;
    // By its version: a verified one installs from the effect that found it, before `started` is set.
    const asset = start && bare(version.release.version) === bare(start.version) ? start.asset : undefined;
    const result = await get(entry, version.release, { pin, unverified: !custom && version.state !== "verified", ...(blocked ? { blocked } : {}), ...(asset ? { asset } : {}), ...(pickFile ? { pickFile: true } : {}), ...(platform ? { platform } : {}) });
    // If the player cancelled a prompt (e.g. Which download?) from the Versions list, keep Versions open so they return right to it.
    if (result === "cancelled" && !start) return;
    setVersions(null);
    onClose?.();
  }
  function pick(version: Version, pin = false, pickFile = false) {
    if (version.state === "blocked" && !custom) return (setUnderstood(false), setInsisting({ version, pin, pickFile }));
    // With Newest right away the app's update installs without the question, here as from Update (store.tsx), unless its scan asks.
    const early = earlyHereFor(catalog[entry.id] ?? entry, install)?.version;
    const offered = Boolean(early && bare(early) === bare(version.release.version)) && !scanAsks(version.scan);
    if (version.state === "unverified" && !custom && !offered) return setAsking({ version, pin, pickFile });
    void installVersion(version, pin, pickFile);
  }
  if (insisting) {
    const close = () => (insisting.version === started ? onClose?.() : setInsisting(null));
    const { release, reasons, scan, withdrawn } = insisting.version;
    const keep = install && !install.local ? versionLabel(install.version) : undefined;
    // Withdrawn or blocked, the same insisting: only the words differ.
    const { version } = release;
    return (
      <Dialog label={withdrawn ? t`Install a withdrawn release` : t`Install a blocked release`} onClose={close}>
        <div className="detail-body unverified-prompt blocked-prompt flex flex-col gap-3 px-6 pt-5 pb-6 [&_p]:[overflow-wrap:anywhere]">
          <h2>
            <ShieldX size={18} className="text-danger" /> {withdrawn ? t`Install a withdrawn release?` : t`Install a blocked release?`}
          </h2>
          <p>
            {withdrawn ? t`${version} was withdrawn, so it's not meant to be installed.` : t`Quiver blocked ${version}, so it's not meant to be installed.`}{" "}
            <Trans>Quiver Launcher never updates to it. Install it only if you know why you need this exact version and accept the risk.</Trans>
          </p>
          {reasons.length > 0 && (
            <ul className="unverified-reasons m-0 list-disc pl-[18px] text-text-2">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {scan && (
            <p className="scan-line text-text-2 [&_a]:text-link">
              VirusTotal: {scanText(scan)}{" "}
              {scan.url && (
                <a href={scan.url} target="_blank" rel="noreferrer">
                  <Trans>See the report</Trans>
                </a>
              )}
            </p>
          )}
          <label className="blocked-consent flex items-center gap-2 font-semibold text-strong">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />{" "}
            {withdrawn ? t`I understand this release was withdrawn, and I accept the risk` : t`I understand Quiver blocked this release`}
          </label>
          {insisting.pin && (
            <p>
              <Trans>{app} then stays on this version until you unpin it.</Trans>
            </p>
          )}
          <div className="row flex flex-wrap items-center gap-2">
            {/* Keeping what they have is the easy choice: it's first, and where a controller starts. */}
            <button
              className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
              autoFocus
              onClick={close}
            >
              {keep ? t`Keep ${keep}` : t`Cancel`}
            </button>
            <button
              className="danger inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-danger enabled:shadow-[inset_0_0_0_1px_var(--danger)] hover:enabled:bg-field-hover hover:enabled:text-strong"
              disabled={!understood}
              onClick={() => {
                setInsisting(null);
                void installVersion(insisting.version, Boolean(insisting.pin), insisting.pickFile);
              }}
            >
              {insisting.pickFile ? <Trans>Choose file from {version}</Trans> : <Trans>Install {version} anyway</Trans>}
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  if (asking) {
    const close = () => (asking.version === started ? onClose?.() : setAsking(null));
    const { version, pin, pickFile } = asking;
    const host = providerName(source?.provider ?? "github", source?.host);
    const waits = version.checkEndsAt !== undefined;
    const hours = waits ? hoursFrom(version.checkEndsAt!) : 0;
    const release = version.release.version;
    // Why it asks, by how apps update (Settings, Updates). Newest right away: this app's update, which only its scan
    // holds back, as Update asks of it (App.tsx). Waiting 48 hours: one still in its wait, which is the player's choice.
    const rightAway = settings.appUpdates === "newest";
    const early = earlyHereFor(catalog[entry.id] ?? entry, install)?.version;
    const scanned = version.known && rightAway && Boolean(early && bare(early) === bare(release));
    const chose = version.known && !rightAway && waits;
    const title = scanned
      ? t`Install ${release} with a virus scan warning?`
      : chose
        ? t`Install ${release} before its 48 hours are up?`
        : t`Install ${release} before Quiver offers it?`;
    return (
      <Dialog label={scanned || chose ? title : t`Install a release before Quiver offers it`} onClose={close}>
        <div className="detail-body unverified-prompt flex flex-col gap-3 px-6 pt-5 pb-6 [&_p]:[overflow-wrap:anywhere]">
          <h2>
            <ShieldAlert size={18} /> {title}
          </h2>
          <p>
            {version.known
              ? scanned
                ? t`Apps are set to update to the newest release right away, and ${release} is the newest. Quiver Launcher is asking in this case because of its virus scan.`
                : chose
                  ? t`You've chosen to wait 48 hours for updates, so Quiver Launcher won't install ${release} yet unless you choose to.`
                  : t`Quiver Launcher isn't offering this release as an update yet.`
              : t`Quiver hasn't checked this release's files. It downloads straight from ${host}, as the developer published it.`}
          </p>
          {version.reasons.length > 0 && (
            <ul className="unverified-reasons m-0 list-disc pl-[18px] text-text-2">
              {version.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {version.scan && (
            <p className="scan-line text-text-2 [&_a]:text-link">
              VirusTotal: {scanText(version.scan)}{" "}
              {version.scan.url && (
                <a href={version.scan.url} target="_blank" rel="noreferrer">
                  <Trans>See the report</Trans>
                </a>
              )}
            </p>
          )}
          {waits && (
            <p className="wait-line flex items-center gap-1.5 text-strong">
              <ShieldCheck size={14} aria-hidden="true" className="flex-none text-green" />{" "}
              {plural(hours, {
                one: "If you wait, its 48 hours are up in about # hour, and it's offered as an update then.",
                other: "If you wait, its 48 hours are up in about # hours, and it's offered as an update then.",
              })}
            </p>
          )}
          {pin && (
            <p>
              <Trans>{app} then stays on this version until you unpin it.</Trans>
            </p>
          )}
          <div className="row flex flex-wrap items-center gap-2">
            {/* Waiting is the easy choice: it's first, and where a controller starts. */}
            <button
              className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
              autoFocus
              onClick={close}
            >
              {waits ? t({ message: "Wait", comment: "Button: waits for the release to be verified instead of installing it now" }) : t`Cancel`}
            </button>
            <button
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
              onClick={() => {
                setAsking(null);
                void installVersion(version, pin, pickFile);
              }}
            >
              <Trans>Install anyway</Trans>
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  // Get's own choices: the build, then what Get installs of it (its newest verified release), over the other versions.
  const newest = entry.verified && !pulledVerified(catalog[entry.id] ?? entry) ? entry.verified.version : undefined;
  // The newest verified one this computer can install, as Get would take: the site's newest may only have another system's build.
  const listed = Array.isArray(versions) ? versions : [];
  const checked = listed.filter((v) => custom || v.state === "verified").map((v) => v.release);
  const stable = custom && checked.some((r) => !r.prerelease) ? checked.filter((r) => !r.prerelease) : checked;
  const fitting = newest ? releaseFor(stable, config.os, config.arch, { filter: custom ? undefined : (r) => (r.installationOverride ?? entry.launcher).releaseAssetFilter, platform, files: library.find((i) => i.id === entry.id)?.overrides?.releaseFiles }) : undefined;
  const newestRelease = fitting ?? listed.find((v) => newest && bare(v.release.version) === bare(newest))?.release;
  const buildName = (os: Os) => (os === "windows" ? t`Windows (Wine)` : (OS_NAMES[os] ?? os));
  const build = platform && buildName(platform);
  const missing = build && t`No ${build} build`;
  const version = versionLabel(newestRelease?.version);
  const head = getting && (
    <div className="get-choices mb-4 grid gap-3">
      <PanelFormHead title={t`Install ${app}`} onClose={onClose!} />
      {builds.length > 0 && (
        <div
          className="segmented flex gap-0.5 rounded-lg bg-field p-[3px]"
          role="group"
          aria-label={t({ message: "Build", comment: "Which platform's build of an app to install, as Linux or Windows through Wine" })}
        >
          {builds.map((os) => (
            <button
              key={os}
              type="button"
              className={`min-h-0 flex-1 rounded-lg px-2.5 py-[7px] text-[13px] font-medium hover:text-strong ${
                os === platform
                  ? "bg-[var(--segment-on)] text-strong shadow-[0_1px_3px_var(--card-shadow),inset_0_0_0_1px_var(--line-strong)]"
                  : "bg-transparent text-text-2"
              }`}
              aria-pressed={os === platform}
              onClick={() => setPlatform(os)}
            >
              {buildName(os)}
            </button>
          ))}
        </div>
      )}
      {newestRelease && lacks(newestRelease) ? (
        <p className="muted text-[13px] text-muted">{missing}</p>
      ) : (
        <button
          className="primary inline-flex min-h-10 items-center justify-center gap-1.5 justify-self-start rounded-lg bg-accent px-5 py-0 text-sm font-semibold text-on-accent hover:bg-accent-hover"
          autoFocus
          onClick={async () => {
            const result = await get(entry, undefined, platform ? { platform } : undefined);
            if (result !== "cancelled") onClose?.();
          }}
        >
          <Download size={15} aria-hidden="true" /> {newestRelease ? t`Install ${version}` : t({ message: "Install", comment: "Button that installs an app" })}
        </button>
      )}
    </div>
  );
  // As a dialog: the list, or how it's loading, in one.
  const shown = (body: ReactNode) =>
    onClose ? (
      <Dialog
        label={getting ? t`Install ${app}` : t`Versions`}
        className="versions-window flex w-[min(600px,100%)] flex-col overflow-hidden"
        onClose={onClose}
        over={over}
      >
        <div className="detail-body versions-dialog flex min-h-0 flex-col gap-3 px-6 pt-5 pb-6">
          {head}
          {body}
        </div>
      </Dialog>
    ) : (
      body
    );
  if (versions === null)
    return onClose ? null : (
      <button
        className="panel-action opens flex min-h-[38px] w-full items-center gap-2.5 rounded-lg bg-field px-3 py-2 text-left text-sm font-medium whitespace-nowrap hover:bg-field-hover after:mr-[3px] after:ml-auto after:size-1.5 after:flex-none after:-rotate-45 after:border-r-[1.5px] after:border-b-[1.5px] after:border-muted after:content-['']"
        onClick={load}
      >
        <History size={16} aria-hidden="true" className="flex-none text-text-3" /> <Trans>Change version</Trans>
      </button>
    );
  if (typeof versions === "string")
    return shown(versions === "loading" ? <span className="spinner" /> : <p className="job-error text-[13px] text-danger">{versions}</p>);
  const fileBtnClass = (blocked: boolean) =>
    `quiet version-files inline-flex h-7 min-h-0 items-center justify-center rounded-lg bg-transparent px-2.5 py-0 text-[13px] font-semibold whitespace-nowrap transition-[background-color,color] duration-120 ${
      blocked
        ? "blocked text-danger shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_50%,var(--line))] hover:enabled:bg-danger/12"
        : "text-text-2 shadow-[inset_0_0_0_1px_var(--line)] hover:enabled:bg-field-hover"
    }`;
  return shown(
    <section
      className={
        onClose
          ? "panel-form versions @container/versions flex min-h-0 flex-col gap-2 rounded-lg border-0 bg-transparent p-0"
          : "panel-form versions @container/versions grid gap-2 rounded-lg border border-line bg-[color-mix(in_srgb,var(--panel)_55%,var(--bg))] px-2.5 pt-3.5 pb-2.5"
      }
      aria-label={t`Versions`}
    >
      {getting ? (
        <h3 className="versions-heading mt-0 mb-1.5 text-[13px] font-semibold text-text-2">
          <Trans comment="Over the list of an app's versions, under Get's own button for its newest">Other versions</Trans>
        </h3>
      ) : (
        <PanelFormHead title={onClose ? t`${app} versions` : t`Versions`} onClose={onClose ?? (() => setVersions(null))} />
      )}
      {versions.length === 0 && (
        <p className="muted text-[13px] text-muted">
          <Trans>No releases found.</Trans>
        </p>
      )}
      <ul className={`m-0 flex list-none flex-col gap-1.5 overflow-auto p-0 ${onClose ? "min-h-24 max-h-none" : "max-h-[360px]"}`}>
        {versions.map((version) => {
          const { release, state, reasons } = version;
          const hasOtherFiles = Boolean(release.otherAssets?.some((a) => !AUXILIARY.test(a.filename)));
          const hasAnyFiles = release.assets.length > 0 || hasOtherFiles;
          // A site from before blocked installs lists no files for one; a release with nothing to install has none either.
          const unavailable = !custom && state !== "verified" && !hasAnyFiles;
          const why =
            custom || state !== "blocked" ? "" : [...(version.withdrawn ? [t({ message: "Withdrawn:", comment: "Before why a release was withdrawn" })] : []), ...reasons, ...(unavailable ? [t`Quiver won't install it.`] : [])].join(" ");
          // "No files" for one with nothing to install, though not for one Quiver hasn't seen, whose files the host lists.
          const badge = version.known ? badgeState({ state, assets: hasAnyFiles ? (release.assets.length ? release.assets : (release.otherAssets ?? [])) : [] }) : state;
          // Files for other systems only: still the player's to install, as the site can mark a file wrongly, but it says so.
          const elsewhere = otherSystems(release.assets, config.os, config.arch);
          const systems = platformList(elsewhere);
          const canPickFiles = hasAnyFiles;
          const isInstalled = Boolean(install && bare(install.version) === bare(release.version));
          const installedName = isInstalled ? installedAssetName(install, release) : undefined;
          const releaseFilter = (release.installationOverride ?? entry.launcher).releaseAssetFilter;
          const mine = library.find((i) => i.id === entry.id)?.overrides?.releaseFiles;
          const kind = install?.installer === "msi" ? "msi" : install ? "files" : undefined;
          const recommended = !isInstalled
            ? formatChoices(wantedFiles(release.assets, mine), config.os, config.arch, releaseFilter, kind, platform, install ? "automatic" : installPreference(settings))
            : [];
          const recFile = recommended.length === 1 ? recommended[0].filename : undefined;
          const installTitle = recFile
            ? t`Install recommended download (${recFile})`
            : t`Install recommended download for this computer`;
          const isBlocked = !custom && state === "blocked";
          // One row each: the badge as its icon (its word for screen readers and on hover), the version with when under it, its buttons, and why.
          return (
            <li
              key={release.id + release.version}
              className={`version ${custom ? "verified" : state} grid min-h-[42px] flex-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 rounded-lg py-[7px] pr-1.5 pl-[9px] text-[13px] [grid-template-areas:'badge_name_actions'_'._when_actions'] [&>.release-badge]:h-[17.5px] [&>.release-badge]:gap-0 [&>.release-badge]:self-start [&>.release-badge]:text-[0px] [&>.release-badge]:[grid-area:badge] @max-[440px]/versions:grid-cols-[auto_minmax(0,1fr)] @max-[440px]/versions:gap-y-[3px] @max-[440px]/versions:px-2.5 @max-[440px]/versions:py-[9px] @max-[440px]/versions:[grid-template-areas:'badge_name'_'._when'_'actions_actions'] ${
                isBlocked
                  ? "[--release-tone:var(--danger)] border border-[color-mix(in_srgb,var(--danger)_45%,var(--line))] bg-[color-mix(in_srgb,var(--danger)_9%,var(--panel))]"
                  : "bg-panel"
              }`}
            >
              {!custom && <ReleaseBadge state={badge} title={reasons.join(" ") || undefined} />}
              <strong className="min-w-0 leading-[1.35] [grid-area:name] [overflow-wrap:anywhere]">{release.version}</strong>
              {(release.releasedAt || release.prerelease || elsewhere.length > 0 || installedName) && (
                <span className="version-date muted flex min-w-0 flex-wrap items-center gap-x-2 gap-y-[3px] text-xs text-muted [grid-area:when]">
                  {release.releasedAt ? <span>{fullDate(release.releasedAt)}</span> : null}
                  {release.prerelease && <PrereleaseTag />}
                  {elsewhere.length > 0 && (
                    <span className="other-system-tag rounded border border-muted px-[5px] py-0 text-[11px] font-semibold whitespace-nowrap text-text-2">
                      <Trans comment="A release with files for these systems and none for this computer, as 'Linux only'">{systems} only</Trans>
                    </span>
                  )}
                  {installedName && (
                    <span className="version-installed-file basis-full text-[11.5px] leading-[1.4] text-muted [overflow-wrap:anywhere]" title={installedName}>
                      <Trans comment="Label before the filename of the currently installed download on a version row">Installed file:</Trans>{" "}
                      <code className="font-mono text-[11px] text-text-2">{installedName}</code>
                    </span>
                  )}
                </span>
              )}
              {isInstalled ? (
                <span className="version-actions inline-flex items-center gap-1.5 [grid-area:actions] @max-[440px]/versions:mt-1 @max-[440px]/versions:w-full @max-[440px]/versions:flex-wrap @max-[440px]/versions:justify-end @max-[440px]/versions:border-t @max-[440px]/versions:border-line @max-[440px]/versions:pt-[7px]">
                  {canPickFiles && (
                    <button type="button" className={fileBtnClass(isBlocked)} title={t`Switch to a different file from ${release.version}`} onClick={() => pick(version, false, true)}>
                      <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                    </button>
                  )}
                  <span className="installed version-primary box-border inline-flex h-7 min-w-20 items-center justify-center px-2.5 text-center text-[13px] font-semibold whitespace-nowrap text-green">
                    <Trans context="release" comment="This version is the one on this computer">Installed</Trans>
                  </span>
                  <PinButton pressed={pinned} onClick={() => setUpdates(entry.id, pinned ? undefined : "pinned")} />
                </span>
              ) : unavailable ? null : lacks(release) ? (
                <span className="version-actions muted inline-flex items-center gap-1.5 text-[13px] text-muted [grid-area:actions] @max-[440px]/versions:mt-1 @max-[440px]/versions:w-full @max-[440px]/versions:flex-wrap @max-[440px]/versions:justify-end @max-[440px]/versions:border-t @max-[440px]/versions:border-line @max-[440px]/versions:pt-[7px]">
                  {canPickFiles && (
                    <button type="button" className={fileBtnClass(isBlocked)} title={t`Choose a specific file from ${release.version} to install`} onClick={() => pick(version, false, true)}>
                      <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                    </button>
                  )}
                  {missing}
                </span>
              ) : (
                <span className="version-actions inline-flex items-center gap-1.5 [grid-area:actions] @max-[440px]/versions:mt-1 @max-[440px]/versions:w-full @max-[440px]/versions:flex-wrap @max-[440px]/versions:justify-end @max-[440px]/versions:border-t @max-[440px]/versions:border-line @max-[440px]/versions:pt-[7px]">
                  {canPickFiles && (
                    <button type="button" className={fileBtnClass(isBlocked)} title={t`Choose a specific file from ${release.version} to install`} onClick={() => pick(version, false, true)}>
                      <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                    </button>
                  )}
                  <button
                    className={
                      state === "verified" || custom
                        ? "version-primary box-border inline-flex h-7 min-h-0 min-w-20 items-center justify-center rounded-lg bg-field px-2.5 py-0 text-center text-[13px] font-semibold whitespace-nowrap transition-[background-color,color] duration-120 hover:enabled:bg-field-hover"
                        : isBlocked
                          ? "version-primary quiet blocked box-border inline-flex h-7 min-h-0 min-w-20 items-center justify-center rounded-lg bg-transparent px-2.5 py-0 text-center text-[13px] font-semibold whitespace-nowrap text-danger shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_50%,var(--line))] transition-[background-color,color] duration-120 hover:enabled:bg-danger/12"
                          : `version-primary quiet ${state} box-border inline-flex h-7 min-h-0 min-w-20 items-center justify-center rounded-lg bg-transparent px-2.5 py-0 text-center text-[13px] font-semibold whitespace-nowrap text-text-2 shadow-[inset_0_0_0_1px_var(--line)] transition-[background-color,color] duration-120 hover:enabled:bg-field-hover`
                    }
                    title={installTitle}
                    onClick={() => pick(version)}
                  >
                    <Trans comment="Button that installs this version">Install</Trans>
                  </button>
                  <PinButton pressed={false} onClick={() => pick(version, true)} />
                </span>
              )}
              {why && (
                <span className="version-why col-[2/-1] row-start-3 mt-[3px] text-xs leading-[1.45] text-text-2 [overflow-wrap:anywhere] @max-[440px]/versions:col-span-full @max-[440px]/versions:row-start-4">
                  {why}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>,
  );
}

/**
 * Set inside a floating panel that stays open under the dialogs opened from it (a game's ports, from its card): their
 * versions show over it, and closing them goes back to it.
 */
export const OverMenu = createContext(false);

/**
 * The app's versions in a dialog of their own, from a library card's Install button or its menu's Change version;
 * from the Releases tab, the one release the player chose (`start`). Inside OverMenu, over the panel it came from.
 */
export function VersionsDialog({ entry, onClose, start, getting }: { entry: Entry; onClose: () => void; start?: { version: string; asset?: string; pickFile?: boolean }; getting?: boolean }) {
  const { source } = useAppDetail(entry);
  const over = useContext(OverMenu);
  // Over the page, not in the card, which a lifted (transformed) card would hold it inside.
  return createPortal(<Versions entry={entry} source={source} onClose={onClose} start={start} getting={getting} over={over} />, document.body);
}

/**
 * The consoles a library app is for, as the library groups and filters it:
 * the catalog's (or its game's, for an app the player added), unless the
 * player picked their own. The catalog's consoles by maker, to pick from.
 */
export function useConsolePicks(id: string) {
  const { library, catalog, consoles, setConsoles } = useLauncher();
  const own = library.find((i) => i.id === id)?.overrides?.consoles;
  const chosen = own ?? catalog[id]?.consoles ?? [];
  const brands = [...new Set(consoles.map((c) => c.brand))].map((brand) => ({
    brand,
    label: brand === "OtherPlatforms" ? t`Other platforms` : brand,
    consoles: consoles.filter((c) => c.brand === brand),
  }));
  return {
    chosen,
    brands,
    /** Picked by the player rather than the catalog's. */
    own: Boolean(own),
    toggle: (console: string) => setConsoles(id, chosen.includes(console) ? chosen.filter((c) => c !== console) : [...chosen, console]),
    reset: () => setConsoles(id, undefined),
  };
}

/** The consoles the app is for, to add to or take away from; the library's sections and filters go by them. */
export function Consoles({ id }: { id: string }) {
  const { consoleNames } = useLauncher();
  const { chosen, brands, own, toggle, reset } = useConsolePicks(id);
  return (
    <section className="tags mt-1.5 mb-0 grid gap-3.5" aria-label={t`Consoles`}>
      <div className="tag-field grid gap-[7px]">
        <span className="field-label text-[13px] font-medium text-text-3">
          <Trans>Consoles</Trans>
        </span>
        <div className="chips flex flex-wrap items-center gap-1.5">
          {chosen.map((c) => {
            const name = consoleNames[c] ?? c.toUpperCase();
            return (
              <button
                type="button"
                key={c}
                className="chip on inline-flex h-7 items-center rounded-full border border-chip-line bg-chip-bg px-3 py-0 text-[13px] text-chip-fg"
                aria-label={t`Remove console ${name}`}
                onClick={() => toggle(c)}
              >
                {name} ×
              </button>
            );
          })}
          {/* Picking one adds it; the choice goes back to the prompt. */}
          <select
            className="add-console h-7 rounded-full border border-dashed border-line-strong bg-transparent px-2.5 py-0 text-[13px] text-chip-muted outline-none hover:border-solid hover:border-accent hover:text-strong focus-visible:border-solid focus-visible:border-accent focus-visible:text-strong"
            aria-label={t`Add a console`}
            value=""
            onChange={(e) => e.target.value && toggle(e.target.value)}
          >
            <option value="">{t`Add a console…`}</option>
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
        </div>
        {own && (
          <button
            type="button"
            className="link-button cursor-pointer justify-self-start border-0 bg-transparent p-0 text-[13px] text-accent underline hover:text-strong focus-visible:text-strong"
            onClick={reset}
          >
            <Trans>Use the catalog&apos;s consoles</Trans>
          </button>
        )}
      </div>
    </section>
  );
}

/** An app's tags with a typed one added: within what a tag and an app may have, and not one it has already. */
export const withTag = (tags: string[], input: string) => {
  const tag = input.trim().slice(0, 50);
  return tag && !tags.some((t) => t.toLowerCase() === tag.toLowerCase()) && tags.length < 20 ? [...tags, tag] : tags;
};

/** The player's playlists the app is on (or a new one), and their own tags on it. */
export function Tags({ id }: { id: string }) {
  const { library, collections, setTags, catalog, settings, setSettings, consoleNames } = useLauncher();
  const tags = library.find((i) => i.id === id)?.overrides?.tags ?? [];
  const theirs = hideableTags(catalog[id], settings.hiddenTags, consoleNames);
  const [input, setInput] = useState("");
  const has = (tag: string) => tags.some((t) => t.toLowerCase() === tag.toLowerCase());
  const toggle = (tag: string) => setTags(id, has(tag) ? tags.filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...tags, tag]);
  return (
    <section className="tags mt-1.5 mb-0 grid gap-3.5" aria-label={t`Playlists and tags`}>
      <div className="tag-field grid gap-[7px]">
        <span className="field-label text-[13px] font-medium text-text-3">
          <Trans>Playlists</Trans>
        </span>
        <div className="chips flex flex-wrap items-center gap-1.5 [&>.chip]:inline-flex [&>.chip]:h-7 [&>.chip]:items-center [&>.chip]:px-3 [&>.chip]:py-0 [&>.chip]:text-[13px] [&>.chip:not(.on):hover]:border-accent [&>.chip:not(.on):hover]:text-strong [&_.new-playlist]:contents [&_.new-playlist_input]:h-7 [&_.new-playlist_input]:w-auto [&_.new-playlist_input]:min-w-[110px] [&_.new-playlist_input]:flex-[1_1_110px] [&_.new-playlist_input]:rounded-full [&_.new-playlist_input]:border [&_.new-playlist_input]:border-dashed [&_.new-playlist_input]:border-line-strong [&_.new-playlist_input]:bg-transparent [&_.new-playlist_input]:px-3 [&_.new-playlist_input]:py-0 [&_.new-playlist_input]:text-[13px] [&_.new-playlist_input]:outline-none [&_.new-playlist_input:focus]:border-solid [&_.new-playlist_input:focus]:border-accent">
          <PlaylistChoices id={id} playlists={collections.filter((c) => !c.follows)} />
        </div>
      </div>
      <form
        className="tag-field grid gap-[7px]"
        onSubmit={(e) => {
          e.preventDefault();
          const next = withTag(tags, input);
          if (next !== tags) setTags(id, next);
          setInput("");
        }}
      >
        <span className="field-label text-[13px] font-medium text-text-3">
          <Trans>Your tags</Trans>
        </span>
        <div className="chips flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => (
            <button
              type="button"
              key={tag}
              className="chip on inline-flex h-7 items-center rounded-full border border-chip-line bg-chip-bg px-3 py-0 text-[13px] text-chip-fg"
              aria-label={t`Remove tag ${tag}`}
              onClick={() => toggle(tag)}
            >
              {tag} ×
            </button>
          ))}
          <input
            className="h-7 w-auto min-w-[110px] flex-[1_1_110px] rounded-full border border-dashed border-line-strong bg-transparent px-3 py-0 text-[13px] outline-none focus:border-solid focus:border-accent"
            aria-label={t`Add a tag`}
            placeholder={t`Add a tag…`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
      </form>
      {theirs.length > 0 && (
        <div className="tag-field grid gap-[7px]">
          <span className="field-label text-[13px] font-medium text-text-3">
            <Trans comment="Label on an app's page, over the tags the catalog gave it">From the catalog</Trans>
          </span>
          <div className="chips flex flex-wrap items-center gap-1.5">
            {theirs.map((tag) => {
              const off = hiddenOnApp(settings.hiddenTags, id, tag);
              const name = tagLabel(tag);
              return (
                <button
                  type="button"
                  key={tag}
                  className={
                    off
                      ? "chip inline-flex h-7 items-center rounded-full border border-chip-line px-3 py-0 text-[13px] text-chip-muted hover:border-accent hover:text-strong"
                      : "chip on inline-flex h-7 items-center rounded-full border border-chip-line bg-chip-bg px-3 py-0 text-[13px] text-chip-fg"
                  }
                  aria-pressed={!off}
                  aria-label={off ? t`Show the catalog's tag ${name} on this app` : t`Hide the catalog's tag ${name} on this app`}
                  onClick={() => setSettings((s) => ({ ...s, hiddenTags: hideOnApp(s.hiddenTags, id, tag, !off) }))}
                >
                  {name}
                  {!off && " ×"}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
