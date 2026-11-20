import { useEffect, useRef, useState } from "react";

import { ChordDiagram } from "@/components/ChordDiagram";

/**
 * The song's chord diagrams on tablets and desktops (`sm:` and wider), in a sticky
 * column beside the lyrics. When there are more than fit, scrolling the page (by
 * hand or auto-scroll) scrolls the column in step, so later chords come into view
 * as they're reached.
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
      className="sticky top-[calc(var(--header-offset,0px)+0.75rem)] hidden max-h-[calc(100dvh-var(--header-offset,0px)-7.5rem)] w-28 shrink-0 gap-4 overflow-y-auto rounded-2xl bg-stone-50 px-2 pt-3 pb-3 transition-[top,max-height] duration-200 [overflow-anchor:none] sm:grid dark:bg-stone-900/70"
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

/**
 * On phones (`< sm`), chord diagrams sit in a horizontal strip above the lyrics
 * instead of a side column, so lyric lines keep the full width of the screen.
 */
export function ChordStrip({ chords }: { chords: string[] }) {
  return (
    <aside
      aria-label="Chords in this song"
      className="mx-5 mb-4 flex gap-3 overflow-x-auto rounded-2xl bg-stone-50 px-3 py-2.5 sm:hidden dark:bg-stone-900/70"
    >
      {chords.map((chord) => (
        <div key={chord} className="w-20 shrink-0">
          <ChordDiagram chord={chord} />
        </div>
      ))}
    </aside>
  );
}
