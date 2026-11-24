import { ChevronDown, ChevronUp, GripHorizontal, X } from "lucide-react";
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
/** Fallback room left clear for the song toolbar at the bottom of the screen. */
const BOTTOM_CLEARANCE = 88;

function toolbarClearance(): number {
  const toolbar = document.querySelector<HTMLElement>("[data-song-toolbar]");
  if (!toolbar) return BOTTOM_CLEARANCE;
  return Math.max(BOTTOM_CLEARANCE, window.innerHeight - toolbar.getBoundingClientRect().top + 12);
}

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
  collapsed = false,
  onCollapsedChange,
  collapsedContent,
  collapsedWidth,
  open = true,
  attached,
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
  /**
   * Shrunk to one bar showing `collapsedContent` in place of the title and content.
   * With `onCollapsedChange`, the top bar has a button to collapse and expand it.
   */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  collapsedContent?: ReactNode;
  collapsedWidth?: number;
  /**
   * False keeps the window mounted but hidden (e.g. a YouTube player that still
   * drives the song toolbar after its sync marks are saved).
   */
  open?: boolean;
  /**
   * A card of its own just below the window, moving with it (e.g. the controls for
   * marking lines). Shown collapsed or not.
   */
  attached?: ReactNode;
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
          y: window.innerHeight - box.height - toolbarClearance(),
        },
      ),
    );
  }, [clamp, moveTo]);

  // Collapsing or expanding changes the size: the window keeps the corner of the
  // screen it's nearest, so a bar left at the bottom stays at the bottom.
  const before = useRef<DOMRect | null>(null);
  const setCollapsed = (next: boolean) => {
    before.current = ref.current!.getBoundingClientRect();
    onCollapsedChange?.(next);
  };
  useLayoutEffect(() => {
    const old = before.current;
    if (!old) return;
    before.current = null;
    const box = ref.current!.getBoundingClientRect();
    const right = old.left + old.width / 2 > window.innerWidth / 2;
    const bottom = old.top + old.height / 2 > window.innerHeight / 2;
    const next = clamp({
      x: right ? old.right - box.width : old.left,
      y: bottom ? old.bottom - box.height : old.top,
    });
    moveTo(next);
    setSaved(next);
  }, [collapsed, clamp, moveTo, setSaved]);

  useEffect(() => {
    const onResize = () => latest.current && moveTo(clamp(latest.current));
    window.addEventListener("resize", onResize);
    // Growing (e.g. the attached card appearing) mustn't push it off the screen.
    const observer = new ResizeObserver(onResize);
    observer.observe(ref.current!);
    return () => {
      window.removeEventListener("resize", onResize);
      observer.disconnect();
    };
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
      aria-hidden={!open}
      className="fixed z-40 flex flex-col gap-2"
      style={{
        width: `min(${collapsed && collapsedWidth ? collapsedWidth : width}px, calc(100vw - ${MARGIN * 2}px))`,
        ...(position ? { left: position.x, top: position.y } : { left: -9999, top: -9999 }),
        // Keep the iframe in the DOM (so YouTube's API still runs) while the window is closed.
        ...(!open && { visibility: "hidden", pointerEvents: "none" }),
      }}
    >
      <div
        className={`overflow-hidden rounded-2xl shadow-2xl ring-1 ${
          dark
            ? "bg-stone-900 text-white ring-black/10"
            : "bg-white text-stone-900 ring-stone-200 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700"
        }`}
      >
        <div
          className={`flex ${collapsed ? "h-14" : "h-11"} touch-none items-center gap-1 pr-1 pl-3 select-none ${
            dragging ? "cursor-grabbing" : "cursor-grab"
          }`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          title="Drag to move"
        >
          <GripHorizontal className="size-5 shrink-0 text-stone-400" aria-hidden />
          {collapsed ? (
            <div className="flex min-w-0 flex-1 items-center">{collapsedContent}</div>
          ) : (
            <span className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{title}</span>
          )}
          {!collapsed && actions}
          {onCollapsedChange && (
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              className={`flex size-9 shrink-0 items-center justify-center rounded-full ${barButton}`}
              aria-label={collapsed ? "Expand" : "Collapse to a bar"}
              aria-expanded={!collapsed}
              title={collapsed ? "Expand" : "Collapse"}
            >
              {collapsed ? (
                <ChevronUp className="size-5" aria-hidden />
              ) : (
                <ChevronDown className="size-5" aria-hidden />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`flex size-9 shrink-0 items-center justify-center rounded-full ${barButton}`}
            aria-label={closeLabel}
            title="Close"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {!collapsed && children(dragging)}
      </div>
      {attached && (
        <div className="rounded-2xl bg-white p-3 text-stone-900 shadow-xl ring-1 ring-stone-200 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700">
          {attached}
        </div>
      )}
    </div>,
    document.body,
  );
}
