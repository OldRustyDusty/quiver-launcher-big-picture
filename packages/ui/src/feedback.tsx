/**
 * Shared Player Feedback / Reviews UI primitives for Quiver Launcher and quiverlauncher.com.
 * Pure Tailwind v4 presentation components (zero data fetching or platform IPC).
 */
import type { ReactNode } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, BadgeCheck, ChevronDown, CircleCheck, CircleX, Cpu, MessageSquare, Monitor, PackageCheck, TriangleAlert } from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import type { FeedbackSpecs, FeedbackTier } from "@quiverlauncher/api";
import { i18n } from "@quiverlauncher/i18n";
import { OS_ICONS, OS_NAMES, Score } from "./index";

export type ReviewResult = FeedbackTier;

export const REVIEW_TIERS: readonly ReviewResult[] = ["runs", "minor", "major", "broken"];

export const REVIEW_RESULTS: Record<ReviewResult, { label: MessageDescriptor; tone: string; Icon: typeof CircleCheck }> = {
  runs: { label: msg`Runs great`, tone: "positive", Icon: CircleCheck },
  minor: { label: msg`Runs well, minor issues`, tone: "minor", Icon: CircleCheck },
  major: { label: msg`Runs poorly, major issues`, tone: "caution", Icon: TriangleAlert },
  broken: { label: msg`Doesn't run`, tone: "negative", Icon: CircleX },
};

export const SHORT_REVIEW_RESULTS: Record<ReviewResult, MessageDescriptor> = {
  runs: msg`Runs great`,
  minor: msg`Minor issues`,
  major: msg`Major issues`,
  broken: msg`Doesn't run`,
};

export const REVIEW_DOT_CLASS: Record<ReviewResult, string> = {
  runs: "bg-green",
  minor: "bg-minor",
  major: "bg-caution",
  broken: "bg-danger",
};

export const REVIEW_TONE_CLASS: Record<ReviewResult, string> = {
  runs: "text-green",
  minor: "text-minor",
  major: "text-caution",
  broken: "text-danger",
};

const AVATAR_TONES = [
  "bg-sky-500/15 text-sky-400 border-sky-500/25",
  "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
  "bg-violet-500/15 text-violet-400 border-violet-500/25",
  "bg-amber-500/15 text-amber-400 border-amber-500/25",
  "bg-rose-500/15 text-rose-400 border-rose-500/25",
  "bg-cyan-500/15 text-cyan-400 border-cyan-500/25",
];

/** Deterministic tinted monogram circle for a reviewer or discussion author. */
export function ReviewAvatar({ name, className = "" }: { name: string; className?: string }) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
  return (
    <span className={`avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs ${tone} ${className}`.trim()}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Semantic status pill for a single review result (Runs great / Minor issues / Major issues / Doesn't run). */
export function ResultBadge({ result }: { result: ReviewResult }) {
  const { label, tone, Icon } = REVIEW_RESULTS[result];
  return (
    <span
      className={`result-badge ${tone} ${REVIEW_TONE_CLASS[result]} inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[color-mix(in_srgb,currentColor_40%,transparent)] bg-[color-mix(in_srgb,currentColor_10%,transparent)] py-[5px] pr-[11px] pl-2 text-xs font-semibold`}
    >
      <Icon size={15} aria-hidden="true" /> {i18n._(label)}
    </span>
  );
}

/** One-line hardware/OS specs summary attached to a player report. */
export function SpecsLine({
  specs,
  specsPublic,
  privateBadgeClassName = "chip",
}: {
  specs?: FeedbackSpecs;
  specsPublic?: boolean;
  /** Badge class for the "Not shown to other players" tag (defaults to "chip"; website passes "status-badge"). */
  privateBadgeClassName?: string;
}) {
  if (!specs) return null;
  const ram = specs.ramGb === undefined ? undefined : i18n.number(specs.ramGb);
  const parts = [
    specs.osVersion,
    specs.cpu,
    specs.gpu,
    ram !== undefined && t({ message: `${ram} GB RAM`, comment: "The memory of the computer a player tried an app on" }),
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <p className="review-specs mt-3 mb-0 flex items-start gap-2 text-xs text-muted [.review-specs-choice_&]:mt-0">
      <Cpu size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        <span className="sr-only">{t({ message: "PC specs:", comment: "Before the computer a player tried an app on" })}</span>
        {parts.join(" · ")}
        {specsPublic === false && (
          <span className={`${privateBadgeClassName} ml-2`}>
            {t({ message: "Not shown to other players", comment: "On PC specs only the app's developer and the player who shared them can see" })}
          </span>
        )}
      </span>
    </p>
  );
}

/**
 * Compact "HOW IT RUNS" panel: score summary, 4-color proportional health bar,
 * clickable tier pills (when `onOpen` is provided), and a link to all feedback.
 */
export function HowItRunsCard({
  runs,
  issues,
  minor = 0,
  broken,
  onOpen,
  ctaLabel,
}: {
  runs: number;
  issues: number;
  minor?: number;
  broken: number;
  /** Called when the user clicks a tier chip or the CTA link. */
  onOpen?: (tier?: ReviewResult) => void;
  /** Optional custom CTA label when reports exist (defaults to "See all player feedback"). */
  ctaLabel?: ReactNode;
}) {
  const said: Record<ReviewResult, number> = { runs, minor, major: Math.max(0, issues - minor), broken };
  const total = said.runs + issues + said.broken;
  const activeTiers = REVIEW_TIERS.filter((tier) => said[tier] > 0);
  return (
    <section
      className="panel content-panel how-it-runs rounded-xl border border-line bg-panel p-4 [&_.score]:block [&_.score]:text-sm"
      aria-labelledby="how-it-runs-title"
    >
      <h2 id="how-it-runs-title" className="eyebrow m-0 mb-2.5 text-[11px] font-semibold tracking-[0.08em] text-muted">
        {t({ message: "HOW IT RUNS", comment: "Heading beside an app's README: what players said of how it runs" })}
      </h2>
      <Score runs={said.runs} issues={issues} minor={minor} broken={said.broken} />
      {total > 0 && (
        <div className="runs-bar mt-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          {activeTiers.map((result) => (
            <span
              key={result}
              className={`runs-${REVIEW_RESULTS[result].tone} runs-${result} min-w-[6px] ${REVIEW_DOT_CLASS[result]}`}
              style={{ flexGrow: said[result] }}
            />
          ))}
        </div>
      )}
      {onOpen && activeTiers.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {activeTiers.map((tier) => (
            <button
              key={tier}
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field/70 px-2.5 py-1 text-[11px] font-medium text-text-2 transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong"
              onClick={() => onOpen(tier)}
            >
              <span className={`h-2 w-2 rounded-full ${REVIEW_DOT_CLASS[tier]}`} aria-hidden="true" />
              <span>{i18n._(SHORT_REVIEW_RESULTS[tier])}</span>
              <span className="tabular-nums text-muted">{said[tier]}</span>
            </button>
          ))}
        </div>
      )}
      {onOpen && (
        <button type="button" className="text-button text-link mt-2.5 block pt-2 pb-0 text-[13px] text-link hover:underline" onClick={() => onOpen()}>
          {total ? (ctaLabel ?? t`See all player feedback`) : t`Be the first to say how it runs`}
        </button>
      )}
    </section>
  );
}

/**
 * Shared smart filter bar for Player Feedback lists:
 * Row 1: clickable tier filter pills + Newest/Oldest sort
 * Row 2: optional OS filter, installed-version filter, written-note filter, developer-replied filter, and Reset.
 */
export function FeedbackFilterBar({
  counts,
  total,
  tierFilter,
  onTierChange,
  showSmartFilters,
  sortOrder,
  onSortChange,
  myOs,
  myOsOnly,
  onMyOsToggle,
  myVersionLabel,
  myVersionOnly,
  onMyVersionToggle,
  writtenOnly,
  onWrittenToggle,
  hasReplies,
  repliedOnly,
  onRepliedToggle,
  hasAnyFilter,
  onReset,
}: {
  counts: Record<ReviewResult, number>;
  total: number;
  tierFilter: ReviewResult | "all";
  onTierChange: (tier: ReviewResult | "all") => void;
  showSmartFilters?: boolean;
  sortOrder?: "newest" | "oldest";
  onSortChange?: (order: "newest" | "oldest") => void;
  myOs?: string;
  myOsOnly?: boolean;
  onMyOsToggle?: () => void;
  myVersionLabel?: string;
  myVersionOnly?: boolean;
  onMyVersionToggle?: () => void;
  writtenOnly?: boolean;
  onWrittenToggle?: () => void;
  hasReplies?: boolean;
  repliedOnly?: boolean;
  onRepliedToggle?: () => void;
  hasAnyFilter?: boolean;
  onReset?: () => void;
}) {
  if (total <= 0) return null;
  const MyOsIcon = (myOs && OS_ICONS[myOs]) || Monitor;
  const myOsLabel = myOs ? OS_NAMES[myOs] : undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t`Filter feedback by result`}>
          <button
            type="button"
            aria-pressed={tierFilter === "all"}
            onClick={() => onTierChange("all")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              tierFilter === "all"
                ? "border-accent bg-accent-soft text-strong"
                : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
            }`}
          >
            {t`All`}
            <span className="tabular-nums text-muted">{total}</span>
          </button>
          {REVIEW_TIERS.filter((tier) => counts[tier] > 0).map((tier) => (
            <button
              key={tier}
              type="button"
              aria-pressed={tierFilter === tier}
              onClick={() => onTierChange(tierFilter === tier ? "all" : tier)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                tierFilter === tier
                  ? "border-accent bg-accent-soft text-strong"
                  : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${REVIEW_DOT_CLASS[tier]}`} aria-hidden="true" />
              <span>{i18n._(SHORT_REVIEW_RESULTS[tier])}</span>
              <span className="tabular-nums text-muted">{counts[tier]}</span>
            </button>
          ))}
        </div>
        {showSmartFilters && sortOrder && onSortChange && (
          <span className="relative inline-flex items-center">
            {sortOrder === "newest" ? (
              <ArrowDownWideNarrow size={14} className="pointer-events-none absolute left-2.5 text-muted" aria-hidden="true" />
            ) : (
              <ArrowUpNarrowWide size={14} className="pointer-events-none absolute left-2.5 text-muted" aria-hidden="true" />
            )}
            <select
              aria-label={t`Sort feedback`}
              value={sortOrder}
              onChange={(e) => onSortChange(e.target.value as "newest" | "oldest")}
              className="h-8 cursor-pointer appearance-none [-webkit-appearance:none] rounded-full border border-line bg-panel py-1 pr-7 pl-8 text-xs font-medium text-strong transition-colors hover:border-line-strong hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <option value="newest">{t`Newest first`}</option>
              <option value="oldest">{t`Oldest first`}</option>
            </select>
            <ChevronDown size={13} className="pointer-events-none absolute right-2.5 text-muted" aria-hidden="true" />
          </span>
        )}
      </div>
      {showSmartFilters && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t`Additional feedback filters`}>
          {myOsLabel && onMyOsToggle && (
            <button
              type="button"
              aria-pressed={Boolean(myOsOnly)}
              onClick={onMyOsToggle}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                myOsOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
              }`}
            >
              <MyOsIcon size={12} aria-hidden="true" />
              <span>{t`${myOsLabel} only`}</span>
            </button>
          )}
          {myVersionLabel && onMyVersionToggle && (
            <button
              type="button"
              aria-pressed={Boolean(myVersionOnly)}
              onClick={onMyVersionToggle}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                myVersionOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
              }`}
            >
              <PackageCheck size={12} aria-hidden="true" />
              <span>{t`My version`}</span>
              <span className="tabular-nums text-muted">{myVersionLabel}</span>
            </button>
          )}
          {onWrittenToggle && (
            <button
              type="button"
              aria-pressed={Boolean(writtenOnly)}
              onClick={onWrittenToggle}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                writtenOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
              }`}
            >
              <MessageSquare size={12} aria-hidden="true" />
              {t`With note`}
            </button>
          )}
          {hasReplies && onRepliedToggle && (
            <button
              type="button"
              aria-pressed={Boolean(repliedOnly)}
              onClick={onRepliedToggle}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                repliedOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
              }`}
            >
              <BadgeCheck size={12} aria-hidden="true" />
              {t`Developer replied`}
            </button>
          )}
          {hasAnyFilter && onReset && (
            <button type="button" className="text-button text-link px-1.5 py-1 text-xs" onClick={onReset}>
              {t`Reset`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
