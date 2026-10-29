import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ChordDiagram } from "./ChordDiagram";

export interface ChordAnchor {
  chord: string;
  /** The chord name on the page; the popover follows it as the page scrolls. */
  element: HTMLElement;
  /** Opened by a click or tap, so it stays until dismissed; hovering only previews. */
  pinned: boolean;
}

const GAP = 10;

/** A chord diagram floating next to the chord name it belongs to. */
export function ChordPopover({ anchor, onClose }: { anchor: ChordAnchor; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    /** Where the arrow meets the chord, from the popover's left edge. */
    arrow: number;
    above: boolean;
  } | null>(null);

  // Centred above the chord name, or below it when there's no room at the top;
  // kept inside the screen, with the arrow still pointing at the chord. Recomputed
  // on scroll, so it rides along with auto-scroll.
  useLayoutEffect(() => {
    const place = () => {
      const box = ref.current!.getBoundingClientRect();
      const rect = anchor.element.getBoundingClientRect();
      const above = rect.top - GAP - box.height >= 8;
      const top = above ? rect.top - GAP - box.height : rect.bottom + GAP;
      const centre = rect.left + rect.width / 2;
      const left = Math.min(Math.max(8, centre - box.width / 2), window.innerWidth - box.width - 8);
      setPosition({ left, top, arrow: centre - left, above });
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [anchor]);

  // A pinned diagram closes on a tap elsewhere or Escape.
  useEffect(() => {
    if (!anchor.pinned) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (ref.current?.contains(target) || target.closest("[data-chord-name]")) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [anchor.pinned, onClose]);

  // On the body rather than in the sheet: as the sheet's first child it took
  // `first:` styles from the opening section, moving the whole lyric down and out
  // from under the mouse, which closed it again, over and over.
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={`${anchor.chord} chord diagram`}
      className="fixed z-50 w-32 rounded-xl border border-stone-200 bg-white p-3 text-base shadow-xl dark:border-stone-700 dark:bg-stone-900"
      style={position ? { left: position.left, top: position.top } : { left: -9999, top: -9999 }}
    >
      <ChordDiagram chord={anchor.chord} />
      {position && (
        <span
          aria-hidden
          className={`absolute size-3 -translate-x-1/2 rotate-45 border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900 ${
            position.above ? "-bottom-1.5 border-r border-b" : "-top-1.5 border-t border-l"
          }`}
          style={{ left: position.arrow }}
        />
      )}
    </div>,
    document.body,
  );
}
