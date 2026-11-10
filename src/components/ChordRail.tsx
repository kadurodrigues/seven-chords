import { useEffect, useRef, useState } from "react";

import { ChordDiagram } from "@/components/ChordDiagram";

/**
 * The song's chord diagrams, in a column beside it that stays in view. When there
 * are more than fit, the column follows the song: scrolling the page (by hand or
 * auto-scroll) scrolls it in step, so the diagrams for the later part of the song
 * come into view as it's reached, and the last ones are fully shown at the end.
 * It can still be scrolled on its own. The bottom fades only while more is below.
 */
export function ChordRail({ chords }: { chords: string[] }) {
  const ref = useRef<HTMLElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const update = () => setMoreBelow(rail.scrollTop + rail.clientHeight < rail.scrollHeight - 2);
    const follow = () => {
      const page = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = page > 0 ? Math.min(1, window.scrollY / page) : 0;
      rail.scrollTop = ratio * (rail.scrollHeight - rail.clientHeight);
      update();
    };
    follow();
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    rail.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
      rail.removeEventListener("scroll", update);
    };
  }, [chords]);

  return (
    <aside
      ref={ref}
      aria-label="Chords in this song"
      className="sticky top-[calc(var(--header-offset,0px)+0.75rem)] grid max-h-[calc(100dvh-var(--header-offset,0px)-7.5rem)] w-24 shrink-0 gap-4 overflow-y-auto rounded-2xl bg-stone-50 px-2 pt-3 pb-3 transition-[top,max-height] duration-200 sm:w-28 dark:bg-stone-900/70"
      // While more diagrams are below, the bottom fades out rather than cutting one off.
      style={
        moreBelow
          ? { maskImage: "linear-gradient(to bottom, black calc(100% - 3rem), transparent)" }
          : undefined
      }
    >
      {chords.map((chord) => (
        <ChordDiagram key={chord} chord={chord} />
      ))}
    </aside>
  );
}
