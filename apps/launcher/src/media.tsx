import type { MediaVideo } from "@quiverlauncher/api";
import { MEDIA_KIND_LABELS, MediaGallery, thumbnailUrl, youtubeUrl } from "@quiverlauncher/ui/media";
import { track } from "./telemetry";

export { MEDIA_KIND_LABELS, thumbnailUrl, youtubeUrl };

/**
 * YouTube's privacy-enhanced player, through the website's page for it:
 * YouTube only plays for a page that says which site it's on, and the
 * launcher's own page can't (tauri:// on macOS and Linux).
 */
export const embedUrl = (video: MediaVideo) =>
  `https://quiverlauncher.com/embed/youtube/${video.youtubeId}${video.start ? `?start=${video.start}` : ""}`;

/**
 * An app's videos on its Media tab, shared with the website via @quiverlauncher/ui/media:
 * in the order staff set, each a thumbnail until played, one playing at a time.
 */
export function MediaTab({ videos, slug }: { videos: MediaVideo[]; slug: string }) {
  return (
    <MediaGallery
      videos={videos}
      embedUrl={embedUrl}
      externalLink={false}
      onPlay={(video, index) => track("media_played", { slug, kind: video.kind, position: index + 1 })}
    />
  );
}
