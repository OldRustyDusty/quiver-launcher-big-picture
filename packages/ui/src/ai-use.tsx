/**
 * Shared AI-use disclosure helpers and summary UI for Quiver Launcher and quiverlauncher.com.
 */
import { t } from "@lingui/core/macro";
import type { AiUse } from "@quiverlauncher/api";
import { ChevronRight } from "lucide-react";
import { fullDate } from "./index";

/** Localized AI use headline label ("Developer states no AI", "No AI use found", "AI-assisted", "Mostly AI-generated"). */
export function aiUseLabel(ai?: Pick<AiUse, "level" | "source" | "developerAnswer" | "answeredBy">) {
  if (!ai || ai.level === "none") {
    return ai?.source === "readme" || (ai?.developerAnswer === "none" && ai.answeredBy === "developer")
      ? t`Developer states no AI`
      : t`No AI use found`;
  }
  return ai.level === "assisted" ? t`AI-assisted` : t`Mostly AI-generated`;
}

/** Where an AI-use label came from, with checked date. */
export function aiBasedOnText(source: AiUse["source"], checkedAt: number) {
  const date = fullDate(checkedAt);
  switch (source) {
    case "developer":
      return t`Based on the developer's answer, checked ${date}`;
    case "readme":
      return t`Based on the project's README, checked ${date}`;
    case "signals":
      return t`Based on repository signals, checked ${date}`;
    case "admin":
      return t`Based on a moderator, checked ${date}`;
  }
}

/** Full findings tuple used by both desktop facts rail and website detail summary. */
export function aiUseFindings(ai?: AiUse) {
  const label = aiUseLabel(ai);
  const answer = ai?.developerAnswer && ai.developerAnswer !== "unknown" && ai.source !== "developer" ? ai.developerAnswer : undefined;
  const from = ai ? aiBasedOnText(ai.source, ai.checkedAt) : t`Not checked yet`;
  const developer =
    answer &&
    (ai?.answeredBy === "submitter"
      ? answer === "credited"
        ? t`Submitter: AI tools appear as contributors`
        : answer === "none"
          ? t`Submitter: the project says no AI was used`
          : answer === "assisted"
            ? t`Submitter: the project mentions some AI assistance`
            : t`Submitter: the project says it's mostly AI-generated`
      : answer === "credited"
        ? t`Developer wasn't sure`
        : answer === "none"
          ? t`Developer says: No AI used`
          : answer === "assisted"
            ? t`Developer says: Some AI assistance`
            : t`Developer says: Mostly AI-generated`);
  return { label, from, developer };
}

/** Compact trigger row (used in narrow facts rails): headline + optional expandable Evidence button. */
export function AiUseCompactRow({
  ai,
  evidenceOpen,
  onToggleEvidence,
}: {
  ai?: AiUse;
  evidenceOpen: boolean;
  onToggleEvidence: () => void;
}) {
  const { label, from } = aiUseFindings(ai);
  return (
    <div className="ai-use">
      <strong>{label}</strong>
      {ai ? (
        <button
          type="button"
          className="ai-evidence-toggle"
          aria-expanded={evidenceOpen}
          aria-controls="ai-evidence"
          onClick={onToggleEvidence}
        >
          <ChevronRight size={14} aria-hidden="true" />
          {t`Evidence`}
        </button>
      ) : (
        <span className="muted"> · {from}</span>
      )}
    </div>
  );
}

/** Expanded evidence list for an AI-use finding. */
export function AiUseEvidencePanel({ ai, externalLinks = false }: { ai: AiUse; externalLinks?: boolean }) {
  const { from, developer } = aiUseFindings(ai);
  const linkProps = externalLinks ? { target: "_blank" as const, rel: "noreferrer" } : {};
  return (
    <div className="ai-evidence" id="ai-evidence">
      <p className="muted">{developer ? `${from} · ${developer}` : from}</p>
      {ai.evidence.length > 0 && (
        <ul>
          {ai.evidence.map((e, i) => (
            <li key={i}>{e.url ? <a href={e.url} {...linkProps}>{e.detail}</a> : e.detail}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
