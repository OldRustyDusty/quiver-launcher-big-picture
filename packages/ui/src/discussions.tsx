/**
 * Shared Discussions presentation primitives for Quiver Launcher and quiverlauncher.com.
 * Router-free & backend-free: callers inject navigation links and Convex/HTTP data adapters.
 */
import type { ReactNode } from "react";
import { EyeOff, Lock, Pin } from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";

export type DiscussionCategory = "general";

export type DiscussionAuthor = {
  userId: string;
  author: string;
  avatar?: string;
  badge?: "developer" | "staff";
  developerKey?: string;
};

export const DISCUSSION_CATEGORY_LABELS: Record<DiscussionCategory, MessageDescriptor> = {
  general: msg({ message: "General", comment: "Community board category for anything about ports and games" }),
};

export const DISCUSSION_CATEGORY_HINTS: Record<DiscussionCategory, MessageDescriptor> = {
  general: msg`Ports, games, mods and anything else.`,
};

/** Splits plain text and turns http(s) URLs into safe clickable links. */
export function Linkified({ text, external = true }: { text: string; external?: boolean }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <a
            key={i}
            href={part}
            className="text-link underline hover:opacity-85"
            target={external ? "_blank" : undefined}
            rel="noopener noreferrer nofollow ugc"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Author avatar image or initial monogram fallback. */
export function DiscussionAvatar({ author, className = "" }: { author: Pick<DiscussionAuthor, "author" | "avatar">; className?: string }) {
  return author.avatar ? (
    <img className={`avatar size-7 shrink-0 rounded-full object-cover ${className}`.trim()} src={author.avatar} alt="" />
  ) : (
    <span
      className={`avatar grid size-7 shrink-0 place-items-center rounded-full bg-field text-xs font-semibold text-text-2 ${className}`.trim()}
      aria-hidden="true"
    >
      {author.author.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Author name with optional Developer / Quiver staff / You badges. */
export function DiscussionAuthorName({
  author,
  me,
  renderDeveloper,
}: {
  author: DiscussionAuthor;
  me?: string;
  /** Optional custom renderer for a verified developer name (e.g. a Router `<Link>`). */
  renderDeveloper?: (author: DiscussionAuthor) => ReactNode;
}) {
  return (
    <span className="discussion-name inline-flex flex-wrap items-center gap-1.5">
      {author.badge === "developer" && author.developerKey && renderDeveloper ? (
        renderDeveloper(author)
      ) : (
        <strong className="text-sm font-semibold text-strong">{author.author}</strong>
      )}
      {author.badge === "developer" && (
        <span className="developer-tag inline-flex items-center rounded-full border border-chip-line bg-chip-bg px-2 py-px text-[11px] font-medium text-chip-fg">
          {t({ message: "Developer", comment: "Tag after the name of an app's developer" })}
        </span>
      )}
      {author.badge === "staff" && (
        <span className="developer-tag inline-flex items-center rounded-full border border-chip-line bg-chip-bg px-2 py-px text-[11px] font-medium text-chip-fg">
          {t({ message: "Quiver staff", comment: "Tag after the name of someone who runs Quiver" })}
        </span>
      )}
      {me === author.userId && (
        <span className="you-tag inline-flex items-center rounded-full border border-line bg-field px-2 py-px text-[11px] font-medium text-text-2">
          {t({ message: "You", comment: "Tag on the viewer's own post" })}
        </span>
      )}
    </span>
  );
}

/** Moderation visibility banner shown to the author when a post/comment is hidden or pending review. */
export function DiscussionHiddenNote({ post }: { post: { underReview?: boolean; moderatorHidden?: boolean } }) {
  if (!post.underReview && !post.moderatorHidden) return null;
  return (
    <p className="discussion-hidden flex items-center gap-2 rounded-lg border border-line bg-field/60 px-3 py-2 text-xs text-muted" role="note">
      <EyeOff size={15} className="shrink-0" aria-hidden="true" />
      <span>
        {post.moderatorHidden
          ? t`Quiver staff hid this, so others can't see it.`
          : t`This is waiting for Quiver staff to review it before others can see it.`}
      </span>
    </p>
  );
}

/** Unseen, Pinned, & Locked flags rendered inline before a discussion thread title. */
export function DiscussionFlags({ unseen, pinned, locked }: { unseen?: boolean; pinned?: boolean; locked?: boolean }) {
  if (!unseen && !pinned && !locked) return null;
  return (
    <>
      {unseen && (
        <span className="discussion-flag new inline-flex items-center gap-1 rounded-full border border-accent px-2 py-0 text-[11px] font-medium text-accent">
          {t({ message: "New comments", comment: "A followed discussion has comments the viewer hasn't seen" })}
        </span>
      )}
      {pinned && (
        <span className="discussion-flag inline-flex items-center gap-1 rounded-full border border-line px-2 py-0 text-[11px] font-medium text-muted">
          <Pin size={12} aria-hidden="true" />
          {t({ message: "Pinned", comment: "A discussion kept at the top of the list" })}
        </span>
      )}
      {locked && (
        <span className="discussion-flag inline-flex items-center gap-1 rounded-full border border-line px-2 py-0 text-[11px] font-medium text-muted">
          <Lock size={12} aria-hidden="true" />
          {t({ message: "Locked", comment: "A discussion that takes no new comments" })}
        </span>
      )}
    </>
  );
}
