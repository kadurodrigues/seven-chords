import { GripHorizontal, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { useStoredState } from "@/hooks/useStoredState";

const MARGIN = 8;
/** Clear of the song toolbar at the bottom of the screen. */
const BOTTOM_CLEARANCE = 88;

interface Position {
  x: number;
  y: number;
}

/**
 * A small window floating over the song. Dragging its top bar moves it anywhere,
 * so it never has to cover the lines being read; where it was left is remembered
 * (under `storageKey`) for the next song.
 */
export function FloatingWindow({
  storageKey,
  label,
  title,
  width,
  actions,
  onClose,
  closeLabel,
  dark = false,
  children,
}: {
  storageKey: string;
  /** What the window is, for screen readers: "YouTube player: Song". */
  label: string;
  title: string;
  width: number;
  /** Extra buttons in the top bar, before Close. */
  actions?: ReactNode;
  onClose: () => void;
  closeLabel: string;
  /** Dark in both themes, as around a video. */
  dark?: boolean;
  /** Told whether it's being dragged, so content can stop catching the pointer. */
  children: (dragging: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useStoredState<Position | null>(storageKey, null);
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
    if ((event.target as Element).closest("button, a, input") || !position) return;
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

  const barButton = dark
    ? "text-stone-300 hover:bg-white/10 hover:text-white"
    : "text-stone-500 hover:bg-stone-200 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100";

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={`fixed z-40 overflow-hidden rounded-2xl shadow-2xl ring-1 ${
        dark
          ? "bg-stone-900 text-white ring-black/10"
          : "bg-white text-stone-900 ring-stone-200 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700"
      }`}
      style={{
        width: `min(${width}px, calc(100vw - ${MARGIN * 2}px))`,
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
        {actions}
        <button
          type="button"
          onClick={onClose}
          className={`flex size-9 items-center justify-center rounded-full ${barButton}`}
          aria-label={closeLabel}
          title="Close"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {children(dragging)}
    </div>,
    document.body,
  );
}
