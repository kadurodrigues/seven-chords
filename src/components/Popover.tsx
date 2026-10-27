import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const GAP = 10;
const MARGIN = 8;

/**
 * A panel floating next to the control that opened it: above it for toolbar
 * controls, below it for header ones, kept on screen. Closes on a tap outside or
 * Escape.
 */
export function Popover({
  anchor,
  placement,
  label,
  onClose,
  children,
}: {
  anchor: HTMLElement;
  placement: "above" | "below";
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
      const top = placement === "above" ? rect.top - GAP - box.height : rect.bottom + GAP;
      const centre = rect.left + rect.width / 2;
      const left = Math.min(
        Math.max(MARGIN, centre - box.width / 2),
        window.innerWidth - box.width - MARGIN,
      );
      setPosition({ left, top: Math.max(MARGIN, top) });
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [anchor, placement]);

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

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className="fixed z-50 w-[22rem] max-w-[calc(100vw-1rem)] rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl dark:border-stone-700 dark:bg-stone-900"
      style={position ?? { left: -9999, top: -9999 }}
    >
      {children}
    </div>
  );
}
