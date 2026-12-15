/**
 * Four-column KPI summary strip shown at the top of an app's Overview tab.
 * Answers the four highest-signal questions above the fold without scrolling:
 * version/safety, download size/recency, clickable player health, and playtime/library status.
 */
import { ArrowUpCircle, Clock, Download, HardDrive, ShieldCheck, ShieldX, Sparkles } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry, HistoryRelease, Os } from "@quiverlauncher/api";
import { Score, fullDate, hasEasySetup, platformList, relativeTime } from "@quiverlauncher/ui";
import type { Install, LibraryItem } from "./store";
import { sizeLabel } from "./downloads";
import { playTimeLabel } from "./sidebar";
import { versionLabel } from "./versions";
import { runsHere } from "./assets";

export function AppKpiStrip({
  entry,
  install,
  item,
  os,
  arch,
  updateVersion,
  withdrawn,
  latestHistory,
  onOpenReleases,
  onOpenFeedback,
  onOpenManage,
}: {
  entry: Entry;
  install?: Install;
  item?: LibraryItem;
  os: Os;
  arch: string;
  updateVersion?: string;
  withdrawn?: boolean;
  latestHistory?: HistoryRelease;
  onOpenReleases?: () => void;
  onOpenFeedback?: () => void;
  onOpenManage?: () => void;
}) {
  const verifiedVersion = entry.verified ? versionLabel(entry.verified.version) : undefined;
  const installedVersion = install && !install.local && install.version !== "0.0.0" ? versionLabel(install.version) : undefined;
  const latestAt = entry.verified?.releasedAt ?? entry.lastReleaseAt;

  // Match the download file for this computer's OS/arch from cached release history if available.
  const matchingAsset = latestHistory?.assets.find((a) => runsHere(a, os, arch) && typeof a.size === "number" && a.size > 0);
  const fallbackAsset = latestHistory?.assets.find((a) => typeof a.size === "number" && a.size > 0);
  const downloadSize = matchingAsset?.size ?? fallbackAsset?.size;

  const issues = entry.reportIssues ?? 0;
  const minor = entry.reportMinor ?? 0;
  const said = {
    runs: entry.recommended ?? 0,
    minor,
    major: issues - minor,
    broken: entry.reportBroken ?? 0,
  };
  const totalReports = said.runs + issues + said.broken;

  const cardBase =
    "group flex flex-col justify-between gap-1.5 rounded-xl border border-line bg-panel px-4 py-3.5 text-left transition-colors";
  const interactiveCard = `${cardBase} cursor-pointer hover:border-line-strong hover:bg-field/45`;

  const versionPrimary = updateVersion
    ? t`Update ${updateVersion}`
    : installedVersion ?? verifiedVersion ?? (entry.lastReleaseVersion ? versionLabel(entry.lastReleaseVersion) : t`No release`);

  const versionSub = withdrawn
    ? t`Release withdrawn`
    : updateVersion && installedVersion
      ? t`Installed ${installedVersion}`
      : installedVersion && verifiedVersion && installedVersion === verifiedVersion
        ? t`Verified · Up to date`
        : installedVersion
          ? t`Installed on this device`
          : entry.verified?.pinned
            ? t`Verified by Quiver`
            : entry.verified
              ? t`Available to install`
              : t`Check Releases tab`;

  const playedSeconds = install?.playTime ?? 0;
  const hasPlayed = playedSeconds > 0 || Boolean(install?.lastPlayed);

  return (
    <section
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      aria-label={t`App summary`}
    >
      {/* 1. Version & safety */}
      <button
        type="button"
        className={onOpenReleases ? interactiveCard : cardBase}
        disabled={!onOpenReleases}
        onClick={onOpenReleases}
      >
        <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
          <Trans>Version</Trans>
          {withdrawn ? (
            <ShieldX size={14} className="text-danger" aria-hidden="true" />
          ) : updateVersion ? (
            <ArrowUpCircle size={14} className="text-accent" aria-hidden="true" />
          ) : (
            <ShieldCheck size={14} className={entry.verified ? "text-green" : "text-muted"} aria-hidden="true" />
          )}
        </span>
        <span className="truncate text-[16px] font-semibold tracking-tight text-strong tabular-nums">
          {versionPrimary}
        </span>
        <span className="truncate text-xs text-muted">{versionSub}</span>
      </button>

      {/* 2. Download size / Latest release */}
      <button
        type="button"
        className={onOpenReleases ? interactiveCard : cardBase}
        disabled={!onOpenReleases}
        onClick={onOpenReleases}
      >
        <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
          {downloadSize ? <Trans>Download size</Trans> : <Trans>Latest release</Trans>}
          <Download size={14} className="text-muted transition-colors group-hover:text-strong" aria-hidden="true" />
        </span>
        <span
          className="truncate text-[16px] font-semibold tracking-tight text-strong tabular-nums"
          title={latestAt ? fullDate(latestAt) : undefined}
        >
          {downloadSize
            ? sizeLabel(downloadSize)
            : latestAt
              ? relativeTime(latestAt)
              : t`None yet`}
        </span>
        <span className="truncate text-xs text-muted">
          {downloadSize && latestAt
            ? t`Released ${relativeTime(latestAt)}`
            : latestAt
              ? fullDate(latestAt)
              : t`No release files yet`}
        </span>
      </button>

      {/* 3. Player health (clickable → Player feedback) */}
      <button
        type="button"
        className={onOpenFeedback ? interactiveCard : cardBase}
        disabled={!onOpenFeedback}
        onClick={onOpenFeedback}
      >
        <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
          <Trans>How it runs</Trans>
          <span className="text-[11px] font-medium normal-case tracking-normal text-link opacity-0 transition-opacity group-hover:opacity-100">
            <Trans>Reviews</Trans>
          </span>
        </span>
        <div className="min-w-0 truncate text-[15px] font-semibold text-strong [&_.score]:text-[15px] [&_.score]:font-semibold">
          <Score runs={said.runs} issues={issues} minor={minor} broken={said.broken} />
        </div>
        {totalReports > 0 ? (
          <div className="runs-bar mt-0.5 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {said.runs > 0 && <span className="runs-positive" style={{ flexGrow: said.runs }} />}
            {said.minor > 0 && <span className="runs-minor" style={{ flexGrow: said.minor }} />}
            {said.major > 0 && <span className="runs-caution" style={{ flexGrow: said.major }} />}
            {said.broken > 0 && <span className="runs-negative" style={{ flexGrow: said.broken }} />}
          </div>
        ) : (
          <span className="truncate text-xs text-muted">
            <Trans>Be the first to share</Trans>
          </span>
        )}
      </button>

      {/* 4. Play time / Library / Platforms */}
      <button
        type="button"
        className={onOpenManage ? interactiveCard : cardBase}
        disabled={!onOpenManage}
        onClick={onOpenManage}
      >
        <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
          {hasPlayed ? (
            <Trans>Play time</Trans>
          ) : install ? (
            <Trans>Installed</Trans>
          ) : item ? (
            <Trans>Library</Trans>
          ) : (
            <Trans>Platforms</Trans>
          )}
          {hasPlayed ? (
            <Clock size={14} className="text-muted" aria-hidden="true" />
          ) : install ? (
            <HardDrive size={14} className="text-green" aria-hidden="true" />
          ) : (
            <Sparkles size={14} className="text-muted" aria-hidden="true" />
          )}
        </span>
        <span className="truncate text-[16px] font-semibold tracking-tight text-strong tabular-nums">
          {hasPlayed
            ? playedSeconds > 0
              ? playTimeLabel(playedSeconds)
              : t`Played`
            : install
              ? t`Ready to play`
              : item
                ? t`In your library`
                : platformList(entry.supportedOS)}
        </span>
        <span className="truncate text-xs text-muted">
          {install?.lastPlayed
            ? t`Last played ${relativeTime(install.lastPlayed)}`
            : install
              ? t`Not played yet`
              : item?.addedAt
                ? t`Added ${relativeTime(item.addedAt)}`
                : hasEasySetup(entry)
                  ? t`Easy setup supported`
                  : t`Not in library yet`}
        </span>
      </button>
    </section>
  );
}
