/**
 * Announcements on screen (announcements.ts): a button in the top bar with
 * how many are waiting, its list, and the newest in a banner above the
 * library or Browse. Both layouts get the same, and a controller reaches the
 * button by moving up into the top bar. With them, signed in: how the
 * player's corrections to app pages were decided (correctionNotices), until
 * they've seen it here or on the website.
 */
import { useEffect, useState } from "react";
import { Flag, Megaphone, X } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Announcement, Entry } from "@quiverlauncher/api";
import { useLauncher } from "./store";
import { useAccount, type OwnCorrection } from "./account";
import { dayLabel } from "./sidebar";
import { track, trackScreen } from "./telemetry";
import { bannerAnnouncement, keptDismissals, sorted, useAnnouncementList } from "./announcements";
import { closesOutside } from "./overlay";

/** Dismissing and showing again, saved on this computer. */
function useDismissals() {
  const { settings, setSettings } = useLauncher();
  const dismissed = settings.dismissedAnnouncements ?? [];
  const save = (ids: string[]) => setSettings({ ...settings, dismissedAnnouncements: ids.length ? ids : undefined });
  return {
    dismissed,
    dismiss: (...ids: string[]) => {
      ids.forEach((id) => track("announcement_dismissed", { id }));
      save([...new Set([...dismissed, ...ids])]);
    },
    restore: (id: string) => save(dismissed.filter((d) => d !== id)),
  };
}

/** Forgets dismissals of announcements the site no longer lists. */
export function useTidyDismissals() {
  const list = useAnnouncementList();
  const { settings, setSettings } = useLauncher();
  const dismissed = settings.dismissedAnnouncements;
  useEffect(() => {
    if (!list || !dismissed) return;
    const kept = keptDismissals(dismissed, list);
    if (kept.length !== dismissed.length) setSettings({ ...settings, dismissedAnnouncements: kept.length ? kept : undefined });
  }, [list, dismissed]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The text with its links, which open in the browser (main.tsx). */
function Message({ announcement }: { announcement: Announcement }) {
  const parts = announcement.parts?.length ? announcement.parts : [{ text: announcement.message }];
  return parts.map((part, i) =>
    part.href ? (
      <a key={i} className="text-link underline hover:opacity-85" href={part.href} onClick={() => track("announcement_link_opened", { id: announcement.id })}>
        {part.text}
      </a>
    ) : (
      part.text
    ),
  );
}

/** How a correction was decided, in a sentence. */
export function decidedText(c: OwnCorrection) {
  const app = c.entryName;
  return c.status === "done"
    ? t`The problem you reported with ${app} was fixed. Thanks!`
    : t`A maintainer looked at the problem you reported with ${app} and left its page as it is.`;
}

/** A notice's sentence and the maintainer's reply, if any. */
function Decided({ notice }: { notice: OwnCorrection }) {
  return (
    <>
      <p className="m-0 whitespace-pre-line text-sm text-fg [overflow-wrap:break-word]">{decidedText(notice)}</p>
      {notice.reply && (
        <blockquote className="correction-reply m-0 whitespace-pre-wrap border-l-2 border-line pl-2.5 text-text-2 [overflow-wrap:anywhere]">
          {notice.reply}
        </blockquote>
      )}
    </>
  );
}

/** Opens a notice's app page, from the site, as it is now. */
function useOpenNotice(onOpenApp: (entry: Entry) => void) {
  const { client } = useLauncher();
  return (notice: OwnCorrection) =>
    notice.entrySlug &&
    client.app(notice.entrySlug).then(
      (detail) => onOpenApp(detail.entry),
      () => {},
    );
}

/** In the top bar, once there's anything: how many haven't been dismissed, with the player's correction notices. */
/** `name`: shown beside the icon (Settings → Top Bar's Show button names). */
export function AnnouncementsButton({ onOpen, name }: { onOpen: () => void; name?: string }) {
  const list = useAnnouncementList();
  const { dismissed } = useDismissals();
  const notices = useAccount().correctionNotices ?? [];
  if (!list?.length && !notices.length) return null;
  const waiting = sorted(list ?? [], dismissed).shown.length + notices.length;
  return (
    <button
      className={`icon announcements-button relative h-[34px] transition-colors hover:bg-field hover:text-strong max-[520px]:p-1.5 [[data-color="match"]_&]:bg-transparent ${name ? 'named inline-flex w-auto items-center gap-[7px] rounded-full py-0 pr-3 pl-2 [[data-compact="2"]_&]:p-2 [[data-compact="3"]_&]:p-1.5' : 'grid w-[34px] place-items-center rounded-full p-0 [[data-compact="3"]_&]:p-1.5'}`}
      aria-label={waiting ? t`Announcements: ${plural(waiting, { one: "# new", other: "# new" })}` : t`Announcements`}
      title={t`Announcements`}
      onClick={onOpen}
    >
      <Megaphone size={18} />
      {name && <span className='topbar-name text-[13px] font-medium whitespace-nowrap [[data-compact="2"]_&]:hidden [[data-compact="3"]_&]:hidden'>{name}</span>}
      {waiting > 0 && (
        <span className="downloads-count absolute -top-[3px] -right-[5px] h-[17px] min-w-[17px] rounded-full bg-accent px-1 text-center text-[11px] leading-[17px] font-bold text-on-accent" aria-hidden="true">
          {waiting}
        </span>
      )}
    </button>
  );
}

/**
 * Above the list: the newest announcement, until it's dismissed. In the
 * Sidebar layout it's a strip across the window under the top bar instead of
 * a box, so it reads as part of the window rather than pushing a box in.
 */
export function AnnouncementBanner({ onOpen, onOpenApp, edge = false }: { onOpen: () => void; onOpenApp: (entry: Entry) => void; edge?: boolean }) {
  const list = useAnnouncementList();
  const { dismissed, dismiss } = useDismissals();
  const { correctionNotices, markCorrectionsSeen } = useAccount();
  const openNotice = useOpenNotice(onOpenApp);
  const bannerBtn =
    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover";
  const bannerBox = `flex flex-wrap items-center gap-4 border-[color-mix(in_srgb,var(--accent)_33%,transparent)] bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] text-sm ${
    edge ? "edge m-0 rounded-none border-0 border-b px-3.5 py-2.5" : "mb-5 rounded-xl border px-4 py-3.5"
  }`;
  // The player's own news first: a correction of theirs decided.
  const notice = correctionNotices?.[0];
  if (notice)
    return (
      <div className={`banner announcement-banner correction-notice ${bannerBox}`} role="status" aria-label={t`Your problem report`}>
        <Flag size={18} className="shrink-0 text-accent" aria-hidden="true" />
        <div className="grid min-w-0 flex-[1_1_200px] gap-1">
          <Decided notice={notice} />
        </div>
        {notice.entrySlug && (
          <button
            className={bannerBtn}
            onClick={() => {
              void markCorrectionsSeen([notice.id]);
              void openNotice(notice);
            }}
          >
            <Trans>Open app</Trans>
          </button>
        )}
        <button className={bannerBtn} onClick={() => void markCorrectionsSeen([notice.id])}>
          <Trans comment="Hide an announcement">Dismiss</Trans>
        </button>
      </div>
    );
  const newest = list && bannerAnnouncement(list, dismissed);
  if (!newest) return null;
  return (
    <div className={`banner announcement-banner ${bannerBox}`} role="status" aria-label={t`Announcement`}>
      <Megaphone size={18} className="shrink-0 text-accent" aria-hidden="true" />
      <p className="m-0 min-w-0 flex-[1_1_200px] whitespace-pre-line text-sm text-fg [overflow-wrap:break-word]">
        <Message announcement={newest} />
      </p>
      {list.length > 1 && (
        <button className={bannerBtn} onClick={onOpen}>
          <Trans>All announcements</Trans>
        </button>
      )}
      <button className={bannerBtn} onClick={() => dismiss(newest.id)}>
        <Trans comment="Hide an announcement">Dismiss</Trans>
      </button>
    </div>
  );
}

/** Every recent announcement, newest first, to read again or dismiss. */
export function AnnouncementsDialog({ onClose }: { onClose: () => void }) {
  const list = useAnnouncementList() ?? [];
  const { dismissed, dismiss, restore } = useDismissals();
  const [showDismissed, setShowDismissed] = useState(false);
  const { shown, dismissed: hidden } = sorted(list, dismissed);
  const count = hidden.length;
  const { correctionNotices: notices = [], markCorrectionsSeen } = useAccount();
  useEffect(() => void trackScreen({ screen: "announcements" }), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const item = (a: Announcement, gone: boolean) => (
    <li
      key={a.id}
      className={`announcement flex items-start gap-3 rounded-xl border border-line bg-panel px-3.5 py-3 text-sm${gone ? " dismissed opacity-70" : ""}`}
    >
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="muted m-0 text-xs text-muted">
          {dayLabel(a.publishedAt)}
          {a.editedAt ? (
            <>
              {" · "}
              <Trans comment="An announcement changed after it was published">edited</Trans>
            </>
          ) : null}
        </p>
        <p className="m-0 whitespace-pre-line text-sm text-fg [overflow-wrap:break-word]">
          <Message announcement={a} />
        </p>
      </div>
      {gone ? (
        <button
          className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-field px-3 py-[5px] text-[13px] font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
          onClick={() => restore(a.id)}
        >
          <Trans>Show again</Trans>
        </button>
      ) : (
        <button
          className="announcement-dismiss grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-transparent p-0 text-muted transition-colors hover:bg-field hover:text-strong"
          aria-label={t({ message: "Dismiss", comment: "Hide an announcement" })}
          title={t({ message: "Dismiss", comment: "Hide an announcement" })}
          onClick={() => dismiss(a.id)}
        >
          <X size={16} />
        </button>
      )}
    </li>
  );
  return (
    <div className="overlay fixed inset-0 z-10 flex items-center justify-center bg-overlay p-6 pb-[calc(24px+max(var(--pad-hints,0px),var(--steam-keyboard,0px)))]" {...closesOutside(onClose)}>
      <section
        className="detail choose announcements relative max-h-full w-[min(480px,100%)] overflow-auto rounded-xl border border-line bg-raised"
        role="dialog"
        aria-label={t`Announcements`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="detail-body flex flex-col gap-3 px-6 pb-6 pt-5">
          <h2 className="m-0 text-lg font-semibold text-strong">
            <Trans>Announcements</Trans>
          </h2>
          {notices.length > 0 && (
            <>
              <h3 className="eyebrow m-0 text-[11px] font-semibold uppercase tracking-[1.4px] text-muted">
                <Trans comment="Above news about the player's own corrections">For you</Trans>
              </h3>
              <ul className="announcement-list m-0 flex list-none flex-col gap-2 p-0">
                {notices.map((n) => (
                  <li key={n.id} className="announcement correction-notice flex items-start gap-3 rounded-xl border border-line bg-panel px-3.5 py-3 text-sm">
                    <div className="grid min-w-0 flex-[1_1_200px] gap-1">
                      <p className="muted m-0 text-xs text-muted">{n.resolvedAt ? dayLabel(n.resolvedAt) : null}</p>
                      <Decided notice={n} />
                    </div>
                    <button
                      className="announcement-dismiss grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-transparent p-0 text-muted transition-colors hover:bg-field hover:text-strong"
                      aria-label={t({ message: "Dismiss", comment: "Hide an announcement" })}
                      title={t({ message: "Dismiss", comment: "Hide an announcement" })}
                      onClick={() => void markCorrectionsSeen([n.id])}
                    >
                      <X size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {shown.length ? (
            <ul className="announcement-list m-0 flex list-none flex-col gap-2 p-0">{shown.map((a) => item(a, false))}</ul>
          ) : notices.length ? null : (
            <p className="muted m-0 text-sm text-muted">
              <Trans>You&apos;re all caught up.</Trans>
            </p>
          )}
          {showDismissed && hidden.length > 0 && (
            <ul className="announcement-list m-0 flex list-none flex-col gap-2 p-0">{hidden.map((a) => item(a, true))}</ul>
          )}
          <div className="row mt-1 flex flex-wrap items-center justify-end gap-2">
            {hidden.length > 0 && (
              <button
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-field px-3.5 py-2 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
                onClick={() => setShowDismissed(!showDismissed)}
              >
                {showDismissed ? t`Hide dismissed` : t`Show dismissed (${count})`}
              </button>
            )}
            {shown.length > 1 && (
              <button
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-field px-3.5 py-2 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
                onClick={() => dismiss(...shown.map((a) => a.id))}
              >
                <Trans>Dismiss all</Trans>
              </button>
            )}
            <button
              className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
              autoFocus
              onClick={onClose}
            >
              <Trans>Done</Trans>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
