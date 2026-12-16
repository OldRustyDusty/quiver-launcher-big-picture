/**
 * What players say about how an app runs, as on the website's Player feedback
 * tab: the list, and sharing your own (signed in; anyone can start, and
 * signing in comes first).
 */
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, ChevronDown, CircleCheck, MessageSquare, MessageSquarePlus, Pencil, TriangleAlert } from "lucide-react";
import { msg, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import { tierOf, type Entry, type Feedback, type FeedbackSpecs, type FeedbackTier, type Page, type Release } from "@quiverlauncher/api";
import { OS_NAMES, Score, fullDate } from "@quiverlauncher/ui";
import {
  FeedbackFilterBar,
  HowItRunsCard,
  REVIEW_RESULTS as RESULTS,
  REVIEW_TIERS as TIERS,
  REVIEW_TONE_CLASS,
  ResultBadge,
  ReviewAvatar,
  SpecsLine,
} from "@quiverlauncher/ui/feedback";
import { useLauncher } from "./store";
import { useAccount } from "./account";
import { NOTE_LIMIT, NOT_SURE, clearDraft, missing, readDraft, saveDraft } from "./reviewDraft";
import { moveFocus } from "./spatial";
import { pcSpecs } from "./specs";
import { FIRST_REVIEWS, answer, appKey, keptAnswer } from "./app-memory";
import { bare, versionLabel } from "./versions";

export { ResultBadge, SpecsLine };
export type Result = FeedbackTier;
/** What the player asked to do: give feedback with this answer, or edit what they gave. */
export type Intent = Result | "edit";

/** Why others can't see the player's own feedback, if they can't. */
const ownStatus = (own: Feedback) =>
  own.moderatorHidden
    ? t`A moderator hid your feedback, so others can't see it.`
    : own.underReview
      ? t`Your feedback is waiting for a moderator to review it before others can see it.`
      : null;

/** The release a player tried, among the facts under their name. */
const testedOn = (version: string) => t({ message: `tested on ${version}`, comment: "Under a player's name on their feedback, after the date and platform" });

/**
 * The player's own feedback on an app, one for each platform they said how it ran on, newest first (`mine`), and the
 * newest (`own`): undefined while loading, none signed out.
 */
export function useOwnFeedback(entry: Entry, on: boolean) {
  const { user, ownReviews } = useAccount();
  const [mine, setMine] = useState<Feedback[] | undefined>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!on || !user) {
      setMine([]);
      return;
    }
    let live = true;
    ownReviews(entry.id).then(
      (r) => live && setMine(r),
      () => live && setMine([]),
    );
    return () => void (live = false);
  }, [entry.id, user?.id, on, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { own: mine && (mine[0] ?? null), mine, refresh: () => setRound((r) => r + 1) };
}

/** Thanks for their feedback, naming the platforms it's for ("Windows and Linux"). */
function sharedOn(mine: Feedback[]) {
  const names = mine.flatMap((r) => (r.platform && r.platform in OS_NAMES ? [OS_NAMES[r.platform]] : []));
  if (!names.length) return t`You've shared how it ran. Has anything changed since?`;
  const list = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(names);
  return t({ message: `You've shared how it ran on ${list}. Has anything changed since?`, comment: "On an app's feedback tab; the platforms are like 'Windows and Linux'" });
}

/** Beside the other tabs, as on the website: one tap to say how it ran. */
export function ReportPrompt({ entry, count, own, onShare }: { entry: Entry; count: number; own: Feedback | null | undefined; onShare: (intent: Intent) => void }) {
  const { user } = useAccount();
  if (user && readDraft(user.id, entry.id))
    return (
      <section className="panel report-prompt done draft flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel px-5 py-[18px] [.feedback-box_&]:absolute [.feedback-box_&]:top-[calc(100%+8px)] [.feedback-box_&]:right-0 [.feedback-box_&]:w-[max(100%,340px)] [.feedback-box_&]:rounded-xl [.feedback-box_&]:bg-panel [.feedback-box_&]:shadow-[0_18px_40px_var(--shadow)]">
        <p className="m-0 inline-flex items-center gap-2 text-[13px]">
          <Pencil size={16} className="shrink-0 text-caution" aria-hidden /> <Trans>Your feedback isn't shared yet. What you wrote is still here.</Trans>
        </p>
        <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={() => onShare("edit")}>
          <Trans>Finish your feedback</Trans>
        </button>
      </section>
    );
  if (own)
    return (
      <section className="panel report-prompt done flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel px-5 py-[18px] [.feedback-box_&]:absolute [.feedback-box_&]:top-[calc(100%+8px)] [.feedback-box_&]:right-0 [.feedback-box_&]:w-[max(100%,340px)] [.feedback-box_&]:rounded-xl [.feedback-box_&]:bg-panel [.feedback-box_&]:shadow-[0_18px_40px_var(--shadow)]">
        <p className="m-0 inline-flex items-center gap-2 text-[13px]">
          <CircleCheck size={16} className="shrink-0 text-green" aria-hidden /> {ownStatus(own) ?? t`Thanks for sharing how it ran.`}
        </p>
        <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={() => onShare("edit")}>
          <Trans>Update your feedback</Trans>
        </button>
      </section>
    );
  return (
    <section
      className="panel report-prompt rounded-lg border border-[var(--prompt-line)] bg-[linear-gradient(160deg,var(--prompt-bg),var(--panel)_70%)] px-5 py-[18px] [.feedback-box_&]:absolute [.feedback-box_&]:top-[calc(100%+8px)] [.feedback-box_&]:right-0 [.feedback-box_&]:w-[max(100%,340px)] [.feedback-box_&]:rounded-xl [.feedback-box_&]:border-line-strong [.feedback-box_&]:bg-panel [.feedback-box_&]:bg-none [.feedback-box_&]:shadow-[0_18px_40px_var(--shadow)]"
      aria-label={t`How did it run`}
    >
      <h2 className="m-0 mb-1 text-base font-semibold">
        <Trans>Played it? How did it run?</Trans>
      </h2>
      <p className="muted m-0 mb-3.5 text-xs text-muted">{count ? t`Your feedback helps the next player know what to expect.` : t`Nobody has said yet. Be the first.`}</p>
      <div className="report-prompt-answers grid gap-2">
        {TIERS.map((result) => (
          <button
            key={result}
            type="button"
            className={`report-answer ${RESULTS[result].tone} ${REVIEW_TONE_CLASS[result]} block rounded-lg border border-[color-mix(in_srgb,currentColor_40%,transparent)] bg-[color-mix(in_srgb,currentColor_10%,transparent)] px-3 py-[9px] text-left text-[13px] font-semibold transition-colors duration-150 hover:bg-[color-mix(in_srgb,currentColor_20%,transparent)] focus-visible:bg-[color-mix(in_srgb,currentColor_20%,transparent)]`}
            onClick={() => onShare(result)}
          >
            {
              {
                runs: t`Runs great`,
                minor: t({ message: "Minor issues", comment: "Answer to “How did it run?”: it runs well, with minor issues" }),
                major: t({ message: "Major issues", comment: "Answer to “How did it run?”: it runs poorly, with major issues" }),
                broken: t`Doesn't run`,
              }[result]
            }
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Beside an app's tabs, as on the website: what players said of how it runs,
 * drawn as a bar with clickable tier chips that jump straight to filtered feedback.
 */
export function HowItRuns({ entry, onOpen }: { entry: Entry; onOpen?: (tier?: Result) => void }) {
  return (
    <HowItRunsCard
      runs={entry.recommended ?? 0}
      issues={entry.reportIssues ?? 0}
      minor={entry.reportMinor ?? 0}
      broken={entry.reportBroken ?? 0}
      onOpen={onOpen}
    />
  );
}

/**
 * Beside an app's page, on every tab: what players said of how it runs (all of it is on the Player feedback tab under
 * it); opened, the player's own say (ReportPrompt), which closes again once they've answered, the tab's form taking it from there.
 * Closed to start with, so the page's top stays simple, unless the player left feedback unfinished, which it shows to
 * come back to.
 */
export function FeedbackBox({
  entry,
  count,
  own,
  onShare,
}: {
  entry: Entry;
  count: number;
  own: Feedback | null | undefined;
  onShare: (intent: Intent) => void;
}) {
  const { user } = useAccount();
  const [open, setOpen] = useState(() => Boolean(user && readDraft(user.id, entry.id)));
  const box = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // Escape or Back closes it, ahead of the page going back. Not from under a dialog or menu, or on a page covered by another.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !box.current?.getClientRects().length || document.querySelector('[role="dialog"], [role="menu"], .menu.floating')) return;
      e.stopImmediatePropagation();
      if (box.current.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open]);
  const name = entry.projectName;
  return (
    <section
      ref={box}
      className="panel feedback-box relative z-[3] rounded-[10px] border border-line-strong bg-[color-mix(in_srgb,var(--panel)_88%,transparent)] py-1.5 pr-2 pl-3 backdrop-blur-[6px] [.app-backdrop.has-art_&]:border-white/22 [.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.66)] [.app-backdrop.has-art_&]:text-[#f3f7fb] [.app-backdrop.has-art_&]:backdrop-blur-[8px] [.app-backdrop.has-art_&_.score.positive]:text-[#4ade80] [.app-backdrop.has-art_&_.score.minor]:text-[#86efac] [.app-backdrop.has-art_&_.score.caution]:text-[#fbbf24] [.app-backdrop.has-art_&_.score.negative]:text-[#f87171] [.app-backdrop.has-art_&_.score_small]:text-[#cbd5e1]"
      data-open={open || undefined}
      aria-label={t`What players said`}
    >
      <div className="feedback-box-head flex items-center gap-3 [&_.score]:min-w-0 [&_.score]:flex-1 [&_.score]:text-[13px]">
        <Score runs={entry.recommended} issues={entry.reportIssues} minor={entry.reportMinor} broken={entry.reportBroken} />
        <button
          ref={toggle}
          type="button"
          className="feedback-box-toggle grid h-[30px] w-[30px] shrink-0 self-start place-items-center rounded-lg bg-field p-0 text-text-3 hover:bg-field-hover hover:text-strong focus-visible:bg-field-hover focus-visible:text-strong"
          aria-expanded={open}
          aria-label={open ? t`Hide your feedback for ${name}` : t`Say how ${name} ran for you`}
          title={open ? t`Hide` : t`Say how it ran for you`}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={18} className={`transition-transform duration-[160ms] ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
      {open && <ReportPrompt entry={entry} count={count} own={own} onShare={(intent) => (setOpen(false), onShare(intent))} />}
    </section>
  );
}

export function FeedbackTab({
  entry,
  releases,
  own,
  mine,
  onSaved,
  intent,
  onIntentDone,
  onShare,
  initialFilter = "all",
}: {
  entry: Entry;
  /** The releases loaded so far, to say which one was tested. */
  releases: Release[] | undefined;
  own: Feedback | null | undefined;
  /** All the player's feedback on it, one for each platform, newest first (useOwnFeedback). */
  mine: Feedback[] | undefined;
  onSaved: () => void;
  intent: Intent | null;
  onIntentDone: () => void;
  onShare: (intent: Intent) => void;
  /** Pre-selected compatibility tier filter (e.g. from clicking a health breakdown pill). */
  initialFilter?: Result | "all";
}) {
  const { client, config, installs } = useLauncher();
  const { user } = useAccount();
  const install = installs[entry.id];
  const installedVersion = install && !install.local && install.version ? install.version : undefined;
  const [tierFilter, setTierFilter] = useState<Result | "all">(initialFilter);
  const [myOsOnly, setMyOsOnly] = useState(false);
  const [myVersionOnly, setMyVersionOnly] = useState(false);
  const [writtenOnly, setWrittenOnly] = useState(false);
  const [repliedOnly, setRepliedOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  useEffect(() => {
    setTierFilter(initialFilter);
    setMyOsOnly(false);
    setMyVersionOnly(false);
    setWrittenOnly(false);
    setRepliedOnly(false);
    setSortOrder("newest");
  }, [initialFilter, entry.slug]);
  // The first page, when it was asked ahead (app-memory.ts's prefetchReviews), drawn as the tab opens.
  const kept = keptAnswer<Page<Feedback>>(appKey.reviews(entry.slug));
  const [list, setList] = useState<Feedback[] | undefined>(() => kept?.items);
  const [next, setNext] = useState<string | null>(() => (kept && !kept.isDone ? kept.nextCursor : null));
  const [round, setRound] = useState(0);
  // The form, with the answer picked to open it, if any; `asked` counts the presses that asked for it (an answer in the
  // box at the page's top, a button here), each taking the focus to its answer.
  // `platform` is "" for feedback on another platform than those they've said how it ran on.
  const [form, setForm] = useState<{ picked?: Result; platform?: ""; asked: number } | null>(null);
  const ask = (picked?: Result, platform?: "") => setForm((f) => ({ picked, platform, asked: (f?.asked ?? 0) + 1 }));
  function load(cursor: string | null) {
    // Ten at a time: the first page is the one address the site keeps for
    // every launcher, so it rarely reaches the site's database.
    // The first page shared with one asked ahead; after a change (`round`), asked anew.
    const asked = cursor || round ? client.reviews(entry.slug, cursor, FIRST_REVIEWS) : answer(appKey.reviews(entry.slug), () => client.reviews(entry.slug, null, FIRST_REVIEWS));
    asked.then(
      (page) => {
        setList((l) => (cursor ? [...(l ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
      },
      () => setList((l) => l ?? []),
    );
  }
  useEffect(() => {
    load(null);
  }, [client, entry.slug, round]); // eslint-disable-line react-hooks/exhaustive-deps
  // Asked for before signing in, or from elsewhere on the page: the form opens once signed in.
  useEffect(() => {
    if (!user || !intent) return;
    ask(intent === "edit" ? undefined : intent);
    onIntentDone();
  }, [user, intent]); // eslint-disable-line react-hooks/exhaustive-deps
  // Unsent feedback from before (another tab, or a restart) opens the form again, leaving the focus be.
  useEffect(() => {
    if (user && readDraft(user.id, entry.id)) setForm((f) => f ?? { asked: 0 });
  }, [user?.id, entry.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = list !== undefined && list.length === 0 && !next;
  const issues = entry.reportIssues ?? 0;
  const minor = entry.reportMinor ?? 0;
  const counts: Record<Result, number> = { runs: entry.recommended ?? 0, minor, major: issues - minor, broken: entry.reportBroken ?? 0 };
  const totalReports = counts.runs + issues + counts.broken;
  const matchesFilter = (review: Feedback) => {
    if (tierFilter !== "all" && tierOf(review) !== tierFilter) return false;
    if (myOsOnly && review.platform !== config.os) return false;
    if (myVersionOnly && (!installedVersion || bare(review.version ?? "") !== bare(installedVersion))) return false;
    if (writtenOnly && !review.body.trim()) return false;
    if (repliedOnly && !review.replies?.length) return false;
    return true;
  };
  const ordered = (items: Feedback[]) => (sortOrder === "oldest" ? [...items].sort((a, b) => a.createdAt - b.createdAt) : items);
  const activeReviews = ordered(list?.filter((r) => !r.fixed && matchesFilter(r)) ?? []);
  const fixedReviews = ordered(list?.filter((r) => r.fixed && matchesFilter(r)) ?? []);
  const hasAnyExtraFilter = myOsOnly || myVersionOnly || writtenOnly || repliedOnly;
  const hasAnyFilter = tierFilter !== "all" || hasAnyExtraFilter;
  const showSmartFilters = Boolean((list && list.length >= 2) || hasAnyExtraFilter);
  const hasReplies = Boolean(list?.some((r) => r.replies?.length));
  const resetFilters = () => {
    setTierFilter("all");
    setMyOsOnly(false);
    setMyVersionOnly(false);
    setWrittenOnly(false);
    setRepliedOnly(false);
  };
  return (
    <section className="feedback flex flex-col" aria-label={t`Player feedback`}>
      {user && form ? (
        <ReviewEditor
          userId={user.id}
          entry={entry}
          mine={mine}
          picked={form.picked}
          startPlatform={form.platform}
          asked={form.asked}
          releases={releases ?? []}
          onCancel={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            onSaved();
            setRound((r) => r + 1);
          }}
        />
      ) : user && own && mine ? (
        <div className="share-prompt compact panel mb-5 flex flex-row flex-wrap items-center justify-center gap-x-4 gap-y-3 rounded-lg border border-line bg-panel px-[18px] py-3.5 text-center">
          <p className="m-0 flex items-center gap-2 text-[13px] text-text-3">
            <CircleCheck size={16} className="shrink-0 text-green" /> {mine.map(ownStatus).find(Boolean) ?? sharedOn(mine)}
          </p>
          <div className="share-prompt-actions flex flex-wrap justify-center gap-2">
            <button
              type="button"
              className="button small secondary inline-flex items-center justify-center gap-[7px] rounded-lg border border-line-strong bg-field px-3 py-[7px] text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
              onClick={() => ask()}
            >
              <Pencil size={13} /> <Trans>Update your notes</Trans>
            </button>
            {mine.length < Object.keys(OS_NAMES).length && (
              <button
                type="button"
                className="button small secondary inline-flex items-center justify-center gap-[7px] rounded-lg border border-line-strong bg-field px-3 py-[7px] text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
                onClick={() => ask(undefined, "")}
              >
                <MessageSquarePlus size={13} /> <Trans comment="Button: share feedback on how an app ran on another platform than the ones already done">Add another platform</Trans>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="share-prompt panel mb-5 flex flex-col items-center gap-2 rounded-lg border border-line bg-panel px-6 py-[34px] text-center">
          <MessageSquare size={24} className="mb-1 text-accent" />
          <h3 className="m-0 text-base font-semibold">{empty ? t`Nobody has shared how it runs yet` : t`Your experience helps the next person`}</h3>
          <p className="m-0 mb-2 text-[13px] text-text-3">{!user ? t`Sign in to share how it runs for you.` : empty ? t`Be the first to say how it went.` : t`Tell others how it ran after following the setup.`}</p>
          <button
            type="button"
            className="button inline-flex items-center justify-center gap-[9px] rounded-lg border border-transparent bg-accent px-[18px] py-[11px] text-xs font-semibold text-on-accent hover:bg-accent-hover"
            onClick={() => onShare("edit")}
          >
            <MessageSquare size={15} /> <Trans>Share how it ran</Trans>
          </button>
        </div>
      )}
      <FeedbackFilterBar
        counts={counts}
        total={totalReports}
        tierFilter={tierFilter}
        onTierChange={setTierFilter}
        showSmartFilters={showSmartFilters}
        sortOrder={sortOrder}
        onSortChange={setSortOrder}
        myOs={config.os}
        myOsOnly={myOsOnly}
        onMyOsToggle={() => setMyOsOnly((v) => !v)}
        myVersionLabel={installedVersion ? versionLabel(installedVersion) : undefined}
        myVersionOnly={myVersionOnly}
        onMyVersionToggle={installedVersion ? () => setMyVersionOnly((v) => !v) : undefined}
        writtenOnly={writtenOnly}
        onWrittenToggle={() => setWrittenOnly((v) => !v)}
        hasReplies={hasReplies}
        repliedOnly={repliedOnly}
        onRepliedToggle={() => setRepliedOnly((v) => !v)}
        hasAnyFilter={hasAnyFilter}
        onReset={resetFilters}
      />
      {list === undefined ? (
        <div className="more flex justify-center p-6" role="status" aria-label={t`Loading player notes`}>
          <span className="spinner" />
        </div>
      ) : (
        <>
          {activeReviews.length > 0 ? (
            activeReviews.map(card)
          ) : hasAnyFilter && fixedReviews.length === 0 ? (
            <div className="panel rounded-xl border border-line bg-panel p-5 text-center text-sm text-muted">
              <p className="m-0">
                <Trans>No loaded feedback matches these filters yet.</Trans>
              </p>
              <div className="mt-2.5 flex items-center justify-center gap-3">
                <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={resetFilters}>
                  <Trans>Reset filters</Trans>
                </button>
                {next && (
                  <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={() => load(next)}>
                    <Trans>Load more feedback</Trans>
                  </button>
                )}
              </div>
            </div>
          ) : null}
          {fixedReviews.length > 0 && (
            <details className="fixed-reviews">
              <summary className="mt-1 mb-3.5 cursor-pointer text-[13px] text-muted">{t`Fixed in an update (${fixedReviews.length})`}</summary>
              {fixedReviews.map(card)}
            </details>
          )}
        </>
      )}
      {next && (
        <button
          type="button"
          className="button secondary mt-1 inline-flex items-center justify-center gap-[9px] self-center rounded-lg border border-line-strong bg-field px-[18px] py-[11px] text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
          onClick={() => load(next)}
        >
          <Trans>Load more</Trans>
        </button>
      )}
    </section>
  );
  function card(review: Feedback) {
    return (
          // A stop of its own, for a controller's d-pad (and Tab) to read down the list, which has no buttons.
          <article key={review.id} className="review panel mb-[15px] rounded-lg border border-line bg-panel p-[23px]" tabIndex={0}>
            <div className="review-header flex flex-wrap items-center justify-between gap-2.5">
              <div className="review-author flex items-center gap-2.5">
                <ReviewAvatar name={review.author} />
                <div className="flex flex-col text-xs">
                  <strong>
                    {review.author}
                    {user?.id === review.userId && (
                      <span className="you-tag ml-2 rounded-full bg-[var(--you-bg)] px-[7px] py-px align-[1px] text-[11px] font-semibold text-[var(--you-fg)]">
                        <Trans comment="Tag by the player's own name on their feedback">You</Trans>
                      </span>
                    )}
                  </strong>
                  <small className="text-[11px] text-muted">
                    {[fullDate(review.createdAt), review.platform && OS_NAMES[review.platform], review.version && testedOn(review.version)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
              </div>
              <ResultBadge result={tierOf(review)} />
            </div>
            {review.body && <p className="review-body mt-[22px] mb-0 whitespace-pre-wrap text-[13px] text-text-3 [overflow-wrap:anywhere]">{review.body}</p>}
            <SpecsLine specs={review.specs} specsPublic={review.specsPublic} />
            {review.fixed && (
              <p className="fixed-note mt-3 mb-0 flex items-center gap-1.5 text-xs text-green">
                <CircleCheck size={13} className="shrink-0" aria-hidden /> {t`The developer says ${review.fixed.version} fixed this.`}
              </p>
            )}
            {!review.fixed && review.disputed && (
              <p className="fixed-note disputed mt-3 mb-0 flex items-center gap-1.5 text-xs text-caution">
                <TriangleAlert size={13} className="shrink-0" aria-hidden /> <Trans>Its author says it's still broken after the last fix.</Trans>
              </p>
            )}
            {!!review.replies?.length && (
              <div className="review-replies mt-3.5 mb-0 ml-3.5 border-l-2 border-[color-mix(in_srgb,var(--green)_45%,transparent)] pl-3">
                {review.replies.map((reply) => (
                  <div key={reply.id} className="review-reply mt-2.5 first:mt-0">
                    <div className="review-reply-head flex flex-wrap items-center gap-2 text-xs">
                      <strong>{reply.author}</strong>
                      <span className="developer-tag inline-flex items-center gap-[3px] rounded-full bg-[color-mix(in_srgb,var(--green)_16%,transparent)] px-[7px] py-px text-[11px] font-semibold text-green">
                        <BadgeCheck size={11} aria-hidden /> <Trans comment="Tag on a reply from the app's verified developer">Developer</Trans>
                      </span>
                      <small className="text-[11px] text-muted">{fullDate(reply.createdAt)}</small>
                    </div>
                    <p className="mt-1.5 mb-0 whitespace-pre-wrap text-[13px] text-text-3 [overflow-wrap:anywhere]">{reply.body}</p>
                  </div>
                ))}
              </div>
            )}
          </article>
    );
  }
}

// Put in the language when shown, as RESULTS are.
const CHOICES: [Result, MessageDescriptor][] = [
  ["runs", msg`A nearly flawless experience after following the setup on this page.`],
  ["minor", msg`Mostly enjoyable, with infrequent or minor issues, or I had to do some setup this page didn't mention.`],
  ["major", msg`It runs, but has frequent or severe problems, such as crashes, broken controls or features, or very poor performance, which make it unpleasant to play.`],
  ["broken", msg`It wouldn't install, open, or start.`],
];

/**
 * The website's form: how it went, where, which release, and a note. Saving
 * again replaces what the player said before for that platform; what they
 * said for other platforms stays. It starts on their feedback for this
 * computer's platform, or else their newest. The app needn't be installed.
 * The release starts on the installed one; otherwise the player picks one, or
 * Not sure, so a report never lacks it only because nobody looked. Anything
 * but "Runs great" needs a note saying what went wrong. Tried on this
 * computer's platform, its PC specs go with it: shown to other players unless
 * unticked, and to the app's developer either way.
 */
function ReviewEditor({
  userId,
  entry,
  mine,
  picked,
  startPlatform,
  asked,
  releases,
  onCancel,
  onSaved,
}: {
  userId: string;
  entry: Entry;
  /** Their feedback on it, one for each platform, newest first; undefined while loading. */
  mine: Feedback[] | undefined;
  picked?: Result;
  /** "" to start on a platform of their choosing, for feedback on another one. */
  startPlatform?: "";
  /** More with each press that asks for the form (FeedbackTab), which takes the focus to its answer. */
  asked: number;
  releases: Release[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { config, installs, catalog } = useLauncher();
  const { review } = useAccount();
  const install = installs[entry.id];
  // A release the site withdrew can't be named.
  const installed = install?.releaseId && !catalog[entry.id]?.withdrawn?.some((w) => w.version === install.version) ? install.releaseId : undefined;
  // Unsent changes from earlier (another tab, or before a restart) come back.
  const [draft] = useState(() => readDraft(userId, entry.id));
  // What they said before from the start, when it's here, so the focus goes to that answer.
  const here = config.os === "unknown" ? "" : config.os;
  // Feedback from before it named a platform is taken over by the first platform saved without feedback of its own
  // (reviews.save on the site).
  const unnamed = mine?.find((r) => !r.platform || r.platform === "unknown");
  const forPlatform = (p: string) => (p && mine?.find((r) => r.platform === p)) || unnamed;
  /** Where the form starts: on another platform when asked, else this computer's if they said, else their newest. */
  const startOn = () => {
    if (startPlatform === "") return "";
    const newest = mine?.[0]?.platform;
    return here && (forPlatform(here) || !newest || newest === "unknown") ? here : (newest ?? "");
  };
  const [platform, setPlatform] = useState<string>(draft?.platform ?? startOn());
  const existing = forPlatform(platform);
  const named = (mine ?? []).filter((r) => r.platform && r.platform !== "unknown");
  const [result, setResult] = useState<Result>(picked ?? draft?.result ?? (existing ? tierOf(existing) : "runs"));
  const [releaseId, setReleaseId] = useState(draft?.releaseId ?? (installed && releases.some((r) => r.id === installed) ? installed : ""));
  const [body, setBody] = useState(draft?.body ?? "");
  // Whether other players see the specs, once the player changed it; until then, what they chose before (shown by default).
  const [specsPublic, setSpecsPublic] = useState(draft?.specsPublic);
  const showSpecs = specsPublic ?? existing?.specsPublic ?? true;
  // This computer's specs, read as the form opens: null when none could be.
  const [specs, setSpecs] = useState<FeedbackSpecs | null>(null);
  useEffect(() => {
    let live = true;
    pcSpecs(config).then((s) => live && setSpecs(s), () => undefined);
    return () => void (live = false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Only the computer it was tried on: feedback on another platform says nothing of this one.
  const sendsSpecs = !!specs && platform === config.os;
  const shownSpecs = sendsSpecs ? specs : platform === existing?.platform ? existing?.specs : undefined;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Changed here since opening (or kept from before): what's kept if they leave.
  const [changed, setChanged] = useState(!!draft);
  /** What they said before for a platform, in the form. */
  const load = (r: Feedback) => {
    setResult(picked ?? tierOf(r));
    setBody(r.body);
    setReleaseId(r.entryReleaseId ?? NOT_SURE);
  };
  // What they said before, when it arrives, unless they've changed it since.
  const loaded = useRef(false);
  useEffect(() => {
    if (!mine || loaded.current) return;
    loaded.current = true;
    if (changed) return;
    const p = startOn();
    setPlatform(p);
    const r = forPlatform(p);
    if (r) load(r);
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Another platform: what they said for it, when they did, in the form; else what's there stays. */
  const choosePlatform = (p: string) => {
    const theirs = p ? mine?.find((r) => r.platform === p) : undefined;
    if (theirs && theirs !== existing) load(theirs);
    setChanged(true);
    setPlatform(p);
  };
  // The installed release, once the releases it's among have loaded.
  useEffect(() => {
    if (!changed && !existing && !releaseId && installed && releases.some((r) => r.id === installed)) setReleaseId(installed);
  }, [releases]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (changed) saveDraft(userId, entry.id, { result, platform, releaseId, body, ...(specsPublic === undefined ? {} : { specsPublic }) });
  }, [changed, userId, entry.id, result, platform, releaseId, body, specsPublic]);
  // Asked for by a press: its answer, if it named one (picked again in the box while the form's open, too), and the
  // focus on the answer, eased into view.
  const answers = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asked) return;
    if (picked) setResult(picked);
    const answer = answers.current?.children[CHOICES.findIndex(([value]) => value === (picked ?? result))];
    if (answer instanceof HTMLElement) moveFocus(answer);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setChanged(true);
      set(value);
    };
  return (
    <form
      className="review-editor panel mb-5 rounded-lg border border-line bg-panel p-[23px]"
      onSubmit={(e) => {
        e.preventDefault();
        const needs = missing({ result, platform, releaseId, body }, releases.length > 0);
        if (needs)
          return setMessage(
            {
              platform: t`Choose the platform you tried.`,
              release: t`Choose the release you tried, or Not sure.`,
              note: t`Say what went wrong, so the developer and other players can make sense of it.`,
            }[needs],
          );
        setBusy(true);
        setMessage("");
        review({
          entryId: entry.id,
          result,
          body: body.trim(),
          platform: platform as Exclude<typeof config.os, "unknown">,
          ...(releaseId && releaseId !== NOT_SURE ? { entryReleaseId: releaseId } : {}),
          ...(sendsSpecs ? { specs, specsPublic: showSpecs } : specsPublic !== undefined ? { specsPublic } : {}),
        }).then(() => {
          clearDraft(userId, entry.id);
          onSaved();
        }, (error) => {
          setMessage(error instanceof Error ? error.message : String(error));
          setBusy(false);
        });
      }}
    >
      <h3 className="m-0 text-base font-semibold">{existing ? t`Update your notes` : t`How did it go?`}</h3>
      <p className="muted my-2 text-xs text-muted">
        <Trans>Tell others how it worked for you after following the setup on this page.</Trans>
      </p>
      <div className="result-options mt-3 mb-4 flex flex-col gap-2" ref={answers}>
        {CHOICES.map(([value, text]) => {
          const selected = result === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              className={
                selected
                  ? `selected ${RESULTS[value].tone} ${REVIEW_TONE_CLASS[value]} flex flex-col items-start gap-1 rounded border border-current bg-[color-mix(in_srgb,currentColor_4%,transparent)] px-3 py-2.5 text-left`
                  : "flex flex-col items-start gap-1 rounded border border-line-strong px-3 py-2.5 text-left"
              }
              onClick={() => edit(setResult)(value)}
            >
              <strong className="text-xs">{i18n._(RESULTS[value].label)}</strong>
              <small className={selected ? "text-[11px] text-inherit opacity-80" : "text-[11px] text-muted"}>{i18n._(text)}</small>
            </button>
          );
        })}
      </div>
      <div className="form-row flex items-end gap-[15px] max-[760px]:flex-col max-[760px]:items-stretch max-[760px]:gap-0">
        <label className="field my-3.5 flex flex-1 flex-col gap-[7px] text-xs text-text-3">
          <Trans comment="The platform the player tried the app on">Tested on</Trans>
          <select
            className="rounded-lg border border-line bg-panel px-2.5 py-[7px] text-fg outline-none focus:border-accent"
            required
            value={platform}
            onChange={(e) => choosePlatform(e.target.value)}
          >
            <option value="">{t`Choose a platform`}</option>
            {Object.entries(OS_NAMES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field my-3.5 flex flex-1 flex-col gap-[7px] text-xs text-text-3">
          <Trans>Tested release</Trans>
          <select
            className="rounded-lg border border-line bg-panel px-2.5 py-[7px] text-fg outline-none focus:border-accent"
            required={releases.length > 0}
            value={releaseId}
            onChange={(e) => edit(setReleaseId)(e.target.value)}
          >
            <option value="">{t`Choose a release`}</option>
            <option value={NOT_SURE}>{t({ message: "Not sure", comment: "Which release the player tested" })}</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>
                {r.version}
              </option>
            ))}
          </select>
        </label>
      </div>
      {platform && named.some((r) => r.platform !== platform) && (
        <p className="muted review-platform-note my-2 text-xs text-muted">
          {existing
            ? t`This updates your feedback for ${OS_NAMES[platform]}. What you said for other platforms stays as it is.`
            : t`This adds feedback for ${OS_NAMES[platform]}. What you said for other platforms stays as it is.`}
        </p>
      )}
      <label className="field my-3.5 flex flex-col gap-[7px] text-xs text-text-3">
        <Trans comment="The player's note about how the app ran">Note</Trans>
        <textarea
          className="min-h-[70px] w-full resize-y rounded border border-line-strong bg-[var(--input-bg)] px-3 py-2.5 font-[inherit] outline-none focus:border-accent"
          maxLength={NOTE_LIMIT}
          required={result !== "runs"}
          rows={4}
          value={body}
          aria-describedby="review-note-count"
          placeholder={
            result === "runs"
              ? t`What worked well, and what didn't? Did you do anything to get it running or fix a problem?`
              : t`What went wrong, and when? What did you try to fix it?`
          }
          onChange={(e) => edit(setBody)(e.target.value)}
        />
      </label>
      <CharacterCount id="review-note-count" length={body.length} limit={NOTE_LIMIT} />
      {shownSpecs && (
        <div className="review-specs-choice mt-1 mb-4 grid gap-1">
          <label className="toggle flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={showSpecs} onChange={(e) => edit(setSpecsPublic)(e.target.checked)} />
            <span>
              <Trans>Show my PC specs to other players</Trans>
            </span>
          </label>
          <SpecsLine specs={shownSpecs} />
          <small className="text-xs text-muted">
            <Trans>The app's developer sees them either way.</Trans>
          </small>
        </div>
      )}
      <div className="review-editor-actions flex gap-2.5">
        <button
          className="button inline-flex items-center justify-center gap-[9px] rounded-lg border border-transparent bg-accent px-[18px] py-[11px] text-xs font-semibold text-on-accent hover:bg-accent-hover"
          disabled={busy}
        >
          {busy ? t`Saving…` : existing ? t`Update notes` : t({ message: "Share", comment: "Button: share the player's feedback" })}
        </button>
        <button
          type="button"
          className="button secondary inline-flex items-center justify-center gap-[9px] rounded-lg border border-line-strong bg-field px-[18px] py-[11px] text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
          disabled={busy}
          onClick={() => {
            clearDraft(userId, entry.id);
            onCancel();
          }}
        >
          <Trans>Cancel</Trans>
        </button>
      </div>
      {message && (
        <p className="mt-3 text-xs text-danger" role="status">
          {message}
        </p>
      )}
    </form>
  );
}

/** "120/500" under the note, and a clear message once it's full, so typing never just stops. */
export function CharacterCount({ id, length, limit }: { id: string; length: number; limit: number }) {
  const full = length >= limit;
  return (
    <div
      id={id}
      className={`character-count${full ? " full text-caution" : " text-muted"} -mt-2 mb-3.5 flex justify-end gap-2 text-[11px] tabular-nums [.correction-form_&]:-mt-1.5 [.correction-form_&]:mb-0`}
    >
      <span aria-live="polite">{full ? t`You've reached the ${limit}-character limit.` : ""}</span>
      <span>
        {length}/{limit}
      </span>
    </div>
  );
}
