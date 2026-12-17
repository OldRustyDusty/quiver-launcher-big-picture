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
import { KpiCard, KpiStrip } from "@quiverlauncher/ui/kpi";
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
    <KpiStrip label={t`App summary`}>
      {/* 1. Version & safety */}
      <KpiCard
        label={<Trans>Version</Trans>}
        icon={
          withdrawn ? (
            <ShieldX size={14} className="text-danger" aria-hidden="true" />
          ) : updateVersion ? (
            <ArrowUpCircle size={14} className="text-accent" aria-hidden="true" />
          ) : (
            <ShieldCheck size={14} className={entry.verified ? "text-green" : "text-muted"} aria-hidden="true" />
          )
        }
        primary={versionPrimary}
        subtitle={versionSub}
        onClick={onOpenReleases}
      />

      {/* 2. Download size / Latest release */}
      <KpiCard
        label={downloadSize ? <Trans>Download size</Trans> : <Trans>Latest release</Trans>}
        icon={<Download size={14} className="text-muted transition-colors group-hover:text-strong" aria-hidden="true" />}
        primary={downloadSize ? sizeLabel(downloadSize) : latestAt ? relativeTime(latestAt) : t`None yet`}
        subtitle={downloadSize && latestAt ? t`Released ${relativeTime(latestAt)}` : latestAt ? fullDate(latestAt) : t`No release files yet`}
        title={latestAt ? fullDate(latestAt) : undefined}
        onClick={onOpenReleases}
      />

      {/* 3. Player health (clickable → Player feedback) */}
      <KpiCard
        label={<Trans>How it runs</Trans>}
        icon={
          <span className="text-[11px] font-medium tracking-normal text-link normal-case opacity-0 transition-opacity group-hover:opacity-100">
            <Trans>Reviews</Trans>
          </span>
        }
        onClick={onOpenFeedback}
      >
        <div className="min-w-0 truncate text-[15px] font-semibold text-strong [&_.score]:text-[15px] [&_.score]:font-semibold">
          <Score runs={said.runs} issues={issues} minor={minor} broken={said.broken} />
        </div>
        {totalReports > 0 ? (
          <div className="runs-bar mt-0.5 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {said.runs > 0 && <span className="runs-positive runs-runs" style={{ flexGrow: said.runs }} />}
            {said.minor > 0 && <span className="runs-minor" style={{ flexGrow: said.minor }} />}
            {said.major > 0 && <span className="runs-caution runs-major" style={{ flexGrow: said.major }} />}
            {said.broken > 0 && <span className="runs-negative runs-broken" style={{ flexGrow: said.broken }} />}
          </div>
        ) : (
          <span className="truncate text-xs text-muted">
            <Trans>Be the first to share</Trans>
          </span>
        )}
      </KpiCard>

      {/* 4. Play time / Library / Platforms */}
      <KpiCard
        label={
          hasPlayed ? (
            <Trans>Play time</Trans>
          ) : install ? (
            <Trans>Installed</Trans>
          ) : item ? (
            <Trans>Library</Trans>
          ) : (
            <Trans>Platforms</Trans>
          )
        }
        icon={
          hasPlayed ? (
            <Clock size={14} className="text-muted" aria-hidden="true" />
          ) : install ? (
            <HardDrive size={14} className="text-green" aria-hidden="true" />
          ) : (
            <Sparkles size={14} className="text-muted" aria-hidden="true" />
          )
        }
        primary={
          hasPlayed
            ? playedSeconds > 0
              ? playTimeLabel(playedSeconds)
              : t`Played`
            : install
              ? t`Ready to play`
              : item
                ? t`In your library`
                : platformList(entry.supportedOS)
        }
        subtitle={
          install?.lastPlayed
            ? t`Last played ${relativeTime(install.lastPlayed)}`
            : install
              ? t`Not played yet`
              : item?.addedAt
                ? t`Added ${relativeTime(item.addedAt)}`
                : hasEasySetup(entry)
                  ? t`Easy setup supported`
                  : t`Not in library yet`
        }
        onClick={onOpenManage}
      />
    </KpiStrip>
  );
}
