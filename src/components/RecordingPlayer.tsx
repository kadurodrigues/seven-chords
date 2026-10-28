import { ExternalLink, GripHorizontal, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";

import { useStoredState } from "@/hooks/useStoredState";
import { embedUrl, watchUrl, type YouTubeVideo } from "@/lib/youtube";

/** YouTube asks for an embedded player of at least 200×200; 16:9 at 200 high. */
const VIDEO_WIDTH = 356;
const MARGIN = 8;
/** Clear of the song toolbar at the bottom of the screen. */
const BOTTOM_CLEARANCE = 88;

interface Position {
  x: number;
  y: number;
}

/**
 * The song's YouTube recording in a small floating window. Dragging its top bar
 * moves it anywhere over the song, so it never has to cover the lines being read;
 * where it was left is remembered for the next song.
 */
export function RecordingPlayer({
  video,
  title,
  onClose,
}: {
  video: YouTubeVideo;
  title: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useStoredState<Position | null>("playerPosition", null);
  const [position, setPosition] = useState<Position | null>(null);
  const [dragging, setDragging] = useState(false);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  // The latest position, for saving when the drag ends: a pointerup can arrive
  // before React has rendered the last move.
  const latest = useRef<Position | null>(null);
  const moveTo = useCallback((p: Position) => {
    latest.current = p;
    setPosition(p);
  }, []);

  /** Keeps the whole window on screen. */
  const clamp = useCallback((p: Position): Position => {
    const box = ref.current!.getBoundingClientRect();
    return {
      x: Math.min(Math.max(MARGIN, p.x), window.innerWidth - box.width - MARGIN),
      y: Math.min(Math.max(MARGIN, p.y), window.innerHeight - box.height - MARGIN),
    };
  }, []);

  // Where it was left last time, or the bottom right corner above the toolbar. Only
  // on opening; afterwards the position follows the drag.
  const openAt = useRef(saved);
  useLayoutEffect(() => {
    const box = ref.current!.getBoundingClientRect();
    moveTo(
      clamp(
        openAt.current ?? {
          x: window.innerWidth - box.width - 16,
          y: window.innerHeight - box.height - BOTTOM_CLEARANCE,
        },
      ),
    );
  }, [clamp, moveTo]);

  useEffect(() => {
    const onResize = () => latest.current && moveTo(clamp(latest.current));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clamp, moveTo]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("button, a") || !position) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { dx: event.clientX - position.x, dy: event.clientY - position.y };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!grab.current) return;
    moveTo(clamp({ x: event.clientX - grab.current.dx, y: event.clientY - grab.current.dy }));
  };
  const onPointerUp = () => {
    if (!grab.current) return;
    grab.current = null;
    setDragging(false);
    if (latest.current) setSaved(latest.current);
  };

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={`Recording of ${title}`}
      className="fixed z-40 overflow-hidden rounded-2xl bg-stone-900 text-white shadow-2xl ring-1 ring-black/10"
      style={{
        width: `min(${VIDEO_WIDTH}px, calc(100vw - ${MARGIN * 2}px))`,
        ...(position ? { left: position.x, top: position.y } : { left: -9999, top: -9999 }),
      }}
    >
      <div
        className={`flex h-11 touch-none items-center gap-1 pr-1 pl-3 select-none ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        title="Drag to move"
      >
        <GripHorizontal className="size-5 shrink-0 text-stone-400" aria-hidden />
        <span className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{title}</span>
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
        <button
          type="button"
          onClick={onClose}
          className="flex size-9 items-center justify-center rounded-full text-stone-300 hover:bg-white/10 hover:text-white"
          aria-label="Close recording"
          title="Close"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <iframe
        src={embedUrl(video)}
        title={`YouTube video: ${title}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        // While dragging, the video mustn't swallow the pointer.
        className={`block aspect-video w-full bg-black ${dragging ? "pointer-events-none" : ""}`}
      />
    </div>,
    document.body,
  );
}
