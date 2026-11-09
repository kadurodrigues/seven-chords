import { ExternalLink } from "lucide-react";

import { FloatingWindow } from "@/components/FloatingWindow";
import { embedUrl, watchUrl, type YouTubeVideo } from "@/lib/youtube";

/** YouTube asks for an embedded player of at least 200×200; 16:9 at 200 high. */
const VIDEO_WIDTH = 356;

/** The song's YouTube video in a small floating window that can be dragged anywhere. */
export function YouTubePlayer({
  video,
  title,
  onClose,
}: {
  video: YouTubeVideo;
  title: string;
  onClose: () => void;
}) {
  return (
    <FloatingWindow
      storageKey="playerPosition"
      label={`YouTube player: ${title}`}
      title={title}
      width={VIDEO_WIDTH}
      dark
      onClose={onClose}
      closeLabel="Close YouTube"
      actions={
        <a
          href={watchUrl(video)}
          target="_blank"
          rel="noreferrer"
          className="flex size-9 items-center justify-center rounded-full text-stone-300 hover:bg-white/10 hover:text-white"
          aria-label="Open in YouTube"
          title="Open in YouTube"
        >
          <ExternalLink className="size-4" aria-hidden />
        </a>
      }
    >
      {(dragging) => (
        <iframe
          src={embedUrl(video)}
          title={`YouTube video: ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          // While dragging, the video mustn't swallow the pointer.
          className={`block aspect-video w-full bg-black ${dragging ? "pointer-events-none" : ""}`}
        />
      )}
    </FloatingWindow>
  );
}
