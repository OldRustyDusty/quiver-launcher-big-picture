import { useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { msg, t } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { MEDIA_KINDS, type MediaKind, type MediaVideo } from "@quiverlauncher/api";
import { i18n } from "@quiverlauncher/i18n";
import { track } from "./telemetry";

export const MEDIA_KIND_LABELS: Record<MediaKind, MessageDescriptor> = {
  trailer: msg({ message: "Trailer", comment: "A kind of video" }),
  gameplay: msg({ message: "Gameplay", comment: "A kind of video" }),
  review: msg({ message: "Review", comment: "A kind of video" }),
  other: msg({ message: "Other", comment: "A kind of video" }),
};

/** The video's YouTube thumbnail, which needs no player loaded. */
export const thumbnailUrl = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

/** The video on YouTube itself, at its start time. */
export const youtubeUrl = (video: MediaVideo) => `https://www.youtube.com/watch?v=${video.youtubeId}${video.start ? `&t=${video.start}s` : ""}`;

/**
 * YouTube's privacy-enhanced player, through the website's page for it:
 * YouTube only plays for a page that says which site it's on, and the
 * launcher's own page can't (tauri:// on macOS and Linux).
 */
export const embedUrl = (video: MediaVideo) => `https://quiverlauncher.com/embed/youtube/${video.youtubeId}${video.start ? `?start=${video.start}` : ""}`;

/**
 * An app's videos on its Media tab, as the website shows them: in the order
 * staff set, each a thumbnail until it's played, one playing at a time.
 */
export function MediaTab({ videos, slug }: { videos: MediaVideo[]; slug: string }) {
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
                  ? "border-chip-line bg-chip-bg text-chip-fg font-medium"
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
          const name = video.title || t`${kindName} video`;
          return (
            <figure
              className={`media-card m-0 overflow-hidden rounded-xl border border-line bg-panel ${pos === 0 ? "md:col-span-2" : ""}`}
              key={index}
            >
              <div className="media-frame relative aspect-video bg-black">
                {playing === index ? (
                  <iframe
                    className="absolute inset-0 h-full w-full border-0"
                    src={embedUrl(video)}
                    title={name}
                    allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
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
                      track("media_played", { slug, kind: video.kind, position: index + 1 });
                    }}
                  >
                    <img className="block h-full w-full object-cover" src={thumbnailUrl(video.youtubeId)} alt="" loading="lazy" />
                    <span
                      className="media-play-icon absolute top-1/2 left-1/2 grid h-[42px] w-[60px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl bg-black/75 text-white transition-colors group-hover:bg-[#e62117] group-focus-visible:bg-[#e62117]"
                      aria-hidden
                    >
                      <Play size={22} fill="currentColor" />
                    </span>
                  </button>
                )}
              </div>
              <figcaption className="flex items-center gap-2.5 px-3.5 py-3 text-[13px]">
                <span className="media-kind shrink-0 rounded border border-chip-line bg-chip-bg px-2 py-0.5 text-[11px] font-medium text-chip-fg">
                  {kindName}
                </span>
                {video.title && <span className="media-title min-w-0 truncate text-strong">{video.title}</span>}
                <a className="media-youtube ml-auto inline-flex shrink-0 items-center gap-1 text-link no-underline hover:underline" href={youtubeUrl(video)}>
                  YouTube <ExternalLink size={12} />
                </a>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}
