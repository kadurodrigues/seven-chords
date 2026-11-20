import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { FloatingWindow } from "@/components/FloatingWindow";
import type { AudioLink } from "@/lib/audioSync";
import { YouTubeSyncedPlayer, embedUrl, watchUrl, type YouTubeVideo } from "@/lib/youtube";

/** YouTube asks for an embedded player of at least 200×200; 16:9 at 200 high. */
const VIDEO_WIDTH = 356;

/**
 * The song's YouTube video in a small floating window that can be dragged anywhere.
 * Connected to the YouTube IFrame Player API so the page can sync and auto-scroll
 * with the video; falls back to a plain embed if the script is blocked.
 */
export function YouTubePlayer({
  video,
  title,
  initialSeek,
  onClose,
  onLink,
  footer,
}: {
  video: YouTubeVideo;
  title: string;
  /** Seconds to jump to and play from as soon as the video opens (e.g. from a tapped line). */
  initialSeek?: number | null;
  onClose: () => void;
  onLink?: (link: AudioLink | null) => void;
  footer?: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubeSyncedPlayer | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const queued = useRef<{ from?: number } | null>(
    initialSeek !== undefined && initialSeek !== null ? { from: initialSeek } : { from: undefined },
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let teardown: (() => void) | undefined;
    let cancelled = false;

    void YouTubeSyncedPlayer.mount(container, video, initialSeek == null, {
      onReady: (created) => {
        if (cancelled) return;
        playerRef.current = created;
        setMuted(created.muted);
        setStatus("ready");
        if (queued.current) {
          const pending = queued.current;
          queued.current = null;
          if (pending.from !== undefined) created.seek(pending.from);
          created.play();
          setPlaying(true);
        }
      },
      onStateChange: (next) => {
        if (!cancelled) setPlaying(next);
      },
      onEnd: () => {
        if (!cancelled) setPlaying(false);
      },
      onFallback: () => {
        if (cancelled) return;
        playerRef.current = null;
        setPlaying(false);
        setStatus("fallback");
      },
    }).then((dispose) => {
      if (cancelled) dispose();
      else teardown = dispose;
    });

    return () => {
      cancelled = true;
      playerRef.current = null;
      teardown?.();
    };
  }, [video, initialSeek]);

  const toggle = useCallback(() => {
    const p = playerRef.current;
    if (!p) {
      if (status !== "loading") return;
      queued.current = queued.current ? null : {};
      setPlaying(Boolean(queued.current));
      return;
    }
    if (p.isPlaying) {
      p.pause();
      setPlaying(false);
    } else {
      p.play();
      setPlaying(true);
    }
  }, [status]);

  const playFrom = useCallback(
    (seconds: number) => {
      const p = playerRef.current;
      if (!p) {
        if (status !== "loading") return;
        queued.current = { from: seconds };
        setPlaying(true);
        return;
      }
      p.seek(seconds);
      p.play();
      setPlaying(true);
    },
    [status],
  );

  const toggleMute = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    const next = !p.muted;
    p.setMuted(next);
    setMuted(next);
  }, []);

  useEffect(() => {
    if (!onLink) return;
    if (status === "fallback") {
      onLink(null);
      return;
    }
    onLink({
      status,
      player: status === "ready" ? playerRef.current : null,
      playing,
      toggle,
      playFrom,
      muted,
      toggleMute,
    });
  }, [onLink, status, playing, toggle, playFrom, muted, toggleMute]);
  useEffect(() => () => onLink?.(null), [onLink]);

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
        <div>
          {status === "fallback" ? (
            <iframe
              src={embedUrl(video)}
              title={`YouTube video: ${title}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              // While dragging, the video mustn't swallow the pointer.
              className={`block aspect-video w-full bg-black ${dragging ? "pointer-events-none" : ""}`}
            />
          ) : (
            <div
              ref={containerRef}
              className={`aspect-video w-full bg-black ${dragging ? "pointer-events-none" : ""}`}
            />
          )}
          {footer && status !== "fallback" && <div className="px-3 pb-3">{footer}</div>}
        </div>
      )}
    </FloatingWindow>
  );
}
