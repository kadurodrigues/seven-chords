import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const GAP = 10;
const MARGIN = 8;

/** Room left free at the bottom of the screen for the pages' bottom bars. */
const BOTTOM_BAR = 96;

/**
 * A panel floating next to the control that opened it: above it for toolbar
 * controls, below it for header ones, or whichever fits for "auto". Centred on the
 * control, or lined up with its right edge for menus ("end"). Kept on screen;
 * closes on a tap outside or Escape.
 *
 * Drawn at the end of the page rather than where it's opened: inside a toolbar with
 * a backdrop blur, "fixed" would be measured from the toolbar, not the screen.
 */
export function Popover({
  anchor,
  placement,
  align = "center",
  role = "dialog",
  className = "w-[22rem] p-3",
  label,
  onClose,
  children,
}: {
  anchor: HTMLElement;
  placement: "above" | "below" | "auto";
  align?: "center" | "end";
  role?: "dialog" | "menu";
  /** Width and padding. */
  className?: string;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const box = ref.current!.getBoundingClientRect();
      const rect = anchor.getBoundingClientRect();
      const fitsBelow = rect.bottom + GAP + box.height <= window.innerHeight - BOTTOM_BAR;
      const above = placement === "above" || (placement === "auto" && !fitsBelow);
      // Opened from the song's toolbar: clear of the whole bar, not just the button.
      const bar = anchor.closest("[data-song-toolbar]")?.getBoundingClientRect();
      const top = above ? (bar?.top ?? rect.top) - GAP - box.height : rect.bottom + GAP;
      const preferred =
        align === "end" ? rect.right - box.width : rect.left + rect.width / 2 - box.width / 2;
      const left = Math.min(Math.max(MARGIN, preferred), window.innerWidth - box.width - MARGIN);
      setPosition({ left, top: Math.max(MARGIN, top) });
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    // Content that grows (a section opening) moves it, so one above its control
    // grows upward instead of under the toolbar.
    const observer = new ResizeObserver(place);
    observer.observe(ref.current!);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      observer.disconnect();
    };
  }, [anchor, placement, align]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className={`fixed z-50 max-w-[calc(100vw-1rem)] rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900 ${className}`}
      style={position ?? { left: -9999, top: -9999 }}
    >
      {children}
    </div>,
    document.body,
  );
}
