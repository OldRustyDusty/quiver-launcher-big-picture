/**
 * Shared Releases filter bar, pre-release run grouping, and visual date timeline
 * for Quiver Launcher and quiverlauncher.com.
 */
import type { ReactNode } from "react";
import { ChevronDown, FlaskConical, Layers, Moon, ShieldCheck, Tag } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";

export type ReleaseKind = "stable" | "beta" | "nightly";

const NIGHTLY_RE = /(?:^|[^a-z])(nightly|nightlies|daily|dev|snapshot|canary|wip|experimental|unstable)(?:[^a-z]|$)/i;
const BETA_RE = /(?:^|[^a-z])(beta|rc|alpha|preview|prerelease)(?:[^a-z]|$)/i;

/** Classifies a release into stable, beta, or nightly by version naming and prerelease flag. */
export function releaseKindOf(r: { prerelease: boolean; version: string }): ReleaseKind {
  if (NIGHTLY_RE.test(r.version)) return "nightly";
  if (BETA_RE.test(r.version) || r.prerelease) return "beta";
  return "stable";
}

export type ReleaseTimelineMark = {
  day: number;
  month: string;
  year?: string;
  first: boolean;
  last: boolean;
  sameDay: boolean;
};

/** Annotates an ordered release list with timeline date marks (day/month/year + month boundary flags). */
export function buildReleaseTimeline<T>(items: T[], atOf: (item: T) => number | undefined): { item: T; mark?: ReleaseTimelineMark }[] {
  const thisYear = new Date().getFullYear();
  const monthKey = (ms: number) => {
    const d = new Date(ms);
    return d.getFullYear() * 12 + d.getMonth();
  };
  const dayKey = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };
  return items.map((item, i) => {
    const ms = atOf(item);
    if (!ms) return { item };
    const prevItem = i > 0 ? items[i - 1] : undefined;
    const nextItem = i < items.length - 1 ? items[i + 1] : undefined;
    const prevMs = prevItem !== undefined ? atOf(prevItem) : undefined;
    const nextMs = nextItem !== undefined ? atOf(nextItem) : undefined;
    const d = new Date(ms);
    const shortMonth = new Intl.DateTimeFormat(i18n.locale, { month: "short" }).format(d).toUpperCase();
    return {
      item,
      mark: {
        day: d.getDate(),
        month: shortMonth,
        year: d.getFullYear() !== thisYear ? String(d.getFullYear()) : undefined,
        first: !prevMs || monthKey(prevMs) !== monthKey(ms),
        last: !nextMs || monthKey(nextMs) !== monthKey(ms),
        sameDay: Boolean(prevMs && dayKey(prevMs) === dayKey(ms)),
      },
    };
  });
}

export type GroupedReleaseRow<R> = { kind: "single"; release: R } | { kind: "run"; runKind: ReleaseKind; items: R[] };

/** Collapses runs of 2+ consecutive beta or nightly releases into expandable groups when `groupRuns` is true. */
export function groupReleaseRuns<R extends { prerelease: boolean; version: string }>(
  releases: R[],
  groupRuns: boolean,
): { rows: GroupedReleaseRow<R>[]; hasRuns: boolean } {
  let hasRuns = false;
  for (let i = 1; i < releases.length; i++) {
    const cur = releases[i];
    const prev = releases[i - 1];
    if (!cur || !prev) continue;
    const k = releaseKindOf(cur);
    if (k !== "stable" && releaseKindOf(prev) === k) {
      hasRuns = true;
      break;
    }
  }
  if (!groupRuns || !hasRuns) {
    return { rows: releases.map((release) => ({ kind: "single", release })), hasRuns };
  }
  const rows: GroupedReleaseRow<R>[] = [];
  for (let i = 0; i < releases.length; ) {
    const start = releases[i];
    if (!start) break;
    const k = releaseKindOf(start);
    let j = i + 1;
    while (j < releases.length) {
      const next = releases[j];
      if (!next || releaseKindOf(next) !== k) break;
      j++;
    }
    const slice = releases.slice(i, j);
    if (k !== "stable" && slice.length > 1) rows.push({ kind: "run", runKind: k, items: slice });
    else for (const release of slice) rows.push({ kind: "single", release });
    i = j;
  }
  return { rows, hasRuns };
}

/** Left vertical timeline rail with day/month pill beside each release card. */
export function ReleaseTimelineItem({ mark, showRail, children }: { mark?: ReleaseTimelineMark; showRail: boolean; children: ReactNode }) {
  if (!showRail) return <>{children}</>;
  return (
    <div className="release-timeline-row grid grid-cols-1 sm:grid-cols-[52px_minmax(0,1fr)] sm:gap-3">
      <div className="hidden flex-col items-center sm:flex" aria-hidden="true">
        <span className={`w-px ${mark?.first ? "h-4 bg-transparent" : "h-4 bg-line"}`} />
        {mark && !mark.sameDay ? (
          <div className="flex w-11 flex-col items-center rounded-lg border border-line bg-panel px-1 py-1 text-center leading-none">
            <span className="text-[13px] font-bold tabular-nums text-strong">{mark.day}</span>
            <span className="mt-0.5 text-[9px] font-semibold tracking-[0.06em] text-muted">{mark.month}</span>
            {mark.year && <span className="mt-0.5 text-[9px] tabular-nums text-text-3">{mark.year}</span>}
          </div>
        ) : (
          <span className="my-2 size-2 rounded-full border border-line-strong bg-panel" />
        )}
        <span className={`w-px flex-1 ${mark?.last ? "bg-transparent" : "bg-line"}`} />
      </div>
      <div className="min-w-0 pb-2.5">{children}</div>
    </div>
  );
}

/** Compact pill filter bar for Releases tabs (kind pills, Verified only, and Group pre-releases). */
export function ReleaseFilterBar({
  total,
  kindCounts,
  kindFilter,
  onKindChange,
  showVerifiedToggle,
  verifiedOnly,
  onVerifiedToggle,
  showGroupToggle,
  groupRuns,
  onGroupToggle,
}: {
  total: number;
  kindCounts: Record<ReleaseKind, number>;
  kindFilter: ReleaseKind | "all";
  onKindChange: (kind: ReleaseKind | "all") => void;
  showVerifiedToggle?: boolean;
  verifiedOnly?: boolean;
  onVerifiedToggle?: () => void;
  showGroupToggle?: boolean;
  groupRuns?: boolean;
  onGroupToggle?: () => void;
}) {
  const presentKinds = (["stable", "beta", "nightly"] as const).filter((k) => kindCounts[k] > 0);
  if (presentKinds.length <= 1 && !showVerifiedToggle && !showGroupToggle) return null;

  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={t`Filter releases`}>
      {presentKinds.length > 1 && (
        <>
          <button
            type="button"
            aria-pressed={kindFilter === "all"}
            onClick={() => onKindChange("all")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              kindFilter === "all" ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
            }`}
          >
            {t`All`}
            <span className="tabular-nums text-muted">{total}</span>
          </button>
          {presentKinds.map((kind) => {
            const Icon = kind === "stable" ? Tag : kind === "beta" ? FlaskConical : Moon;
            const label = kind === "stable" ? t`Stable` : kind === "beta" ? t`Beta` : t`Nightly`;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={kindFilter === kind}
                onClick={() => onKindChange(kindFilter === kind ? "all" : kind)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  kindFilter === kind ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
                }`}
              >
                <Icon size={12} aria-hidden="true" />
                <span>{label}</span>
                <span className="tabular-nums text-muted">{kindCounts[kind]}</span>
              </button>
            );
          })}
        </>
      )}
      {showVerifiedToggle && onVerifiedToggle && (
        <button
          type="button"
          aria-pressed={Boolean(verifiedOnly)}
          onClick={onVerifiedToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            verifiedOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <ShieldCheck size={12} aria-hidden="true" />
          {t`Verified only`}
        </button>
      )}
      {showGroupToggle && onGroupToggle && (
        <button
          type="button"
          aria-pressed={Boolean(groupRuns)}
          onClick={onGroupToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            groupRuns ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <Layers size={12} aria-hidden="true" />
          {t`Group pre-releases`}
        </button>
      )}
    </div>
  );
}

/** Expandable summary container for a run of consecutive nightly or beta releases. */
export function ReleaseRunGroup({
  runKind,
  count,
  firstVersion,
  lastVersion,
  open,
  onToggle,
  children,
}: {
  runKind: ReleaseKind;
  count: number;
  firstVersion: string;
  lastVersion: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const RunIcon = runKind === "nightly" ? Moon : FlaskConical;
  return (
    <div className="rounded-xl border border-line bg-panel/70">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-field/60"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <RunIcon size={15} className="shrink-0 text-muted" aria-hidden="true" />
          <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-strong">
            {runKind === "nightly"
              ? plural(count, { one: "# nightly build", other: "# nightly builds" })
              : plural(count, { one: "# beta release", other: "# beta releases" })}
          </span>
          <span className="truncate text-xs text-muted">
            {firstVersion} → {lastVersion}
          </span>
        </span>
        <ChevronDown size={15} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && <div className="flex flex-col gap-2 border-t border-line p-2.5">{children}</div>}
    </div>
  );
}
