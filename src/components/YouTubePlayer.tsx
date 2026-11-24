import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { FloatingWindow } from "@/components/FloatingWindow";
import type { AudioLink } from "@/lib/audioSync";
import { YouTubeSyncedPlayer, embedUrl, watchUrl, type YouTubePart } from "@/lib/youtube";

/** YouTube asks for an embedded player of at least 200×200; 16:9 at 200 high. */
const VIDEO_WIDTH = 356;

/**
 * The song's YouTube video (a medley's videos, one after another) in a small
 * floating window that can be dragged anywhere.
 * Connected to the YouTube IFrame Player API so the page can sync and auto-scroll
 * with the video; falls back to a plain embed if the script is blocked.
 *
 * With `windowOpen` false the window is hidden but the player stays mounted, so a
 * song whose page is synced to YouTube can still be followed from the toolbar.
 */
export function YouTubePlayer({
  parts,
  title,
  initialSeek,
  onClose,
  onLink,
  footer,
  windowOpen = true,
}: {
  /** At least one; a medley's play in order (see readYouTubeParts). */
  parts: YouTubePart[];
  title: string;
  /** Seconds to jump to and play from as soon as the video opens (e.g. from a tapped line). */
  initialSeek?: number | null;
  onClose: () => void;
  onLink?: (link: AudioLink | null) => void;
  /** More controls, in a card of their own under the window. */
  footer?: ReactNode;
  /**
   * False keeps the recording loaded and playable from the song's toolbar, with no
   * window: for songs whose page follows the YouTube video.
   */
  windowOpen?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubeSyncedPlayer | null>(null);
  const windowOpenRef = useRef(windowOpen);
  windowOpenRef.current = windowOpen;
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  /** The medley part playing. */
  const [partIndex, setPartIndex] = useState(0);
  const part = parts[partIndex] ?? parts[0]!;
  /** Play or seek+play requested while the API was still loading. */
  const queued = useRef<{ from?: number } | null>(
    initialSeek !== undefined && initialSeek !== null ? { from: initialSeek } : null,
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let teardown: (() => void) | undefined;
    let cancelled = false;

    // Never autoplay on mount: a song with sync marks keeps this player hidden and
    // must not start the video until the toolbar or a marked line asks for it.
    void YouTubeSyncedPlayer.mount(container, parts, false, {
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
        } else if (windowOpenRef.current) {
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
      onPartChange: (index) => {
        if (!cancelled) setPartIndex(index);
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
  }, [parts]);

  // A seek requested after the player is already up (tap a marked line, then open).
  useEffect(() => {
    if (initialSeek === undefined || initialSeek === null) return;
    const p = playerRef.current;
    if (!p) {
      queued.current = { from: initialSeek };
      setPlaying(true);
      return;
    }
    p.seek(initialSeek);
    p.play();
    setPlaying(true);
  }, [initialSeek]);

  // Opening the window (with no queued seek) starts the video, as before.
  useEffect(() => {
    if (!windowOpen) return;
    const p = playerRef.current;
    if (!p || p.isPlaying || queued.current) return;
    p.play();
    setPlaying(true);
  }, [windowOpen]);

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
      // A medley says which of its songs is playing.
      title={parts.length > 1 ? `${partIndex + 1}/${parts.length} · ${part.name || title}` : title}
      width={VIDEO_WIDTH}
      dark
      open={windowOpen}
      onClose={onClose}
      closeLabel="Close YouTube"
      attached={status !== "fallback" ? footer : undefined}
      actions={
        <a
          href={watchUrl({ id: part.video.id, start: Math.floor(part.start) })}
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
              src={embedUrl({ id: part.video.id, start: Math.floor(part.start) })}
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
        </div>
      )}
    </FloatingWindow>
  );
}
