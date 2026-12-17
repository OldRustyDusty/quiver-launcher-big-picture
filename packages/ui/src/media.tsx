/**
 * Shared YouTube media gallery for Quiver Launcher and quiverlauncher.com.
 * Shows lazy thumbnails until played, one player active at a time, with kind filters.
 */
import { useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { MEDIA_KINDS, type MediaKind, type MediaVideo } from "@quiverlauncher/api";
import { i18n } from "@quiverlauncher/i18n";

export const MEDIA_KIND_LABELS: Record<MediaKind, MessageDescriptor> = {
  trailer: msg({ message: "Trailer", comment: "A kind of video" }),
  gameplay: msg({ message: "Gameplay", comment: "A kind of video" }),
  review: msg({ message: "Review", comment: "A kind of video" }),
  other: msg({ message: "Other", comment: "A kind of video" }),
};

const UNTITLED_VIDEO: Record<MediaKind, MessageDescriptor> = {
  trailer: msg`Trailer video`,
  gameplay: msg`Gameplay video`,
  review: msg`Review video`,
  other: msg`Other video`,
};

/** The video's YouTube thumbnail, which needs no player loaded. */
export const thumbnailUrl = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

/** The video on YouTube itself, at its start time. */
export const youtubeUrl = (video: MediaVideo) => `https://www.youtube.com/watch?v=${video.youtubeId}${video.start ? `&t=${video.start}s` : ""}`;

/** Privacy-enhanced YouTube embed URL (default for web; desktop can pass its own relay URL). */
export function youtubeNoCookieEmbedUrl(video: MediaVideo) {
  const params = new URLSearchParams({ autoplay: "1", rel: "0" });
  if (video.start) params.set("start", String(video.start));
  return `https://www.youtube-nocookie.com/embed/${video.youtubeId}?${params}`;
}

export function MediaGallery({
  videos,
  embedUrl = youtubeNoCookieEmbedUrl,
  externalLink = true,
  heroFirst = true,
  onPlay,
}: {
  videos: MediaVideo[];
  /** Custom embed URL builder (e.g. desktop launcher relay). Defaults to youtube-nocookie.com. */
  embedUrl?: (video: MediaVideo) => string;
  /** Open YouTube link in a new tab (`target="_blank" rel="noreferrer"`). */
  externalLink?: boolean;
  /** Span the first video across both columns on desktop. */
  heroFirst?: boolean;
  /** Optional analytics callback fired when the user clicks play on a thumbnail. */
  onPlay?: (video: MediaVideo, index: number) => void;
}) {
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [playing, setPlaying] = useState<number | null>(null);
  const kinds = MEDIA_KINDS.filter((k) => videos.some((v) => v.kind === k));
  const shown = videos.map((video, index) => ({ video, index })).filter(({ video }) => kind === "all" || video.kind === kind);

  return (
    <section className="media-section flex flex-col gap-4" aria-label={t`Media`}>
      {kinds.length > 1 && (
        <div className="media-filters flex flex-wrap gap-1.5" role="group" aria-label={t`Show videos`}>
          {(["all", ...kinds] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors ${
                kind === k
                  ? "border-chip-line bg-chip-bg font-medium text-chip-fg"
                  : "border-line bg-raised text-text-2 hover:text-strong"
              }`}
            >
              {k === "all" ? t({ message: "All", comment: "Shows videos of every kind" }) : i18n._(MEDIA_KIND_LABELS[k])}
              <span className="tab-count">{k === "all" ? videos.length : videos.filter((v) => v.kind === k).length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="media-grid grid grid-cols-1 gap-4 md:grid-cols-2">
        {shown.map(({ video, index }, pos) => {
          const kindName = i18n._(MEDIA_KIND_LABELS[video.kind]);
          const name = video.title || i18n._(UNTITLED_VIDEO[video.kind]);
          return (
            <figure
              className={`media-card panel m-0 overflow-hidden rounded-xl border border-line bg-panel p-0 ${heroFirst && pos === 0 ? "md:col-span-2" : ""}`}
              key={index}
            >
              <div className="media-frame relative aspect-video bg-black">
                {playing === index ? (
                  <iframe
                    className="absolute inset-0 h-full w-full border-0"
                    src={embedUrl(video)}
                    title={name}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                ) : (
                  <button
                    type="button"
                    className="media-play group absolute inset-0 h-full w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:rounded-t-xl focus-visible:-outline-offset-3"
                    aria-label={t`Play ${name}`}
                    onClick={() => {
                      setPlaying(index);
                      onPlay?.(video, index);
                    }}
                  >
                    <img className="block h-full w-full object-cover" src={thumbnailUrl(video.youtubeId)} alt="" loading="lazy" />
                    <span
                      className="media-play-icon absolute top-1/2 left-1/2 grid h-[42px] w-[60px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl bg-black/75 text-white transition-colors group-hover:bg-[#e62117] group-focus-visible:bg-[#e62117]"
                      aria-hidden="true"
                    >
                      <Play size={22} fill="currentColor" />
                    </span>
                  </button>
                )}
              </div>
              <figcaption className="flex items-center gap-2.5 px-3.5 py-3 text-[13px]">
                <span className={`media-kind ${video.kind} shrink-0 rounded border border-chip-line bg-chip-bg px-2 py-0.5 text-[11px] font-medium text-chip-fg`}>
                  {kindName}
                </span>
                {video.title && <span className="media-title min-w-0 truncate text-strong">{video.title}</span>}
                <a
                  className="text-link media-youtube ml-auto inline-flex shrink-0 items-center gap-1 text-link no-underline hover:underline"
                  href={youtubeUrl(video)}
                  {...(externalLink ? { target: "_blank", rel: "noreferrer" } : {})}
                >
                  YouTube <ExternalLink size={12} aria-hidden="true" />
                </a>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}
