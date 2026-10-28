import { ChevronLeft } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Outlet, useMatch } from "react-router";

import { AccountMenu } from "./AccountMenu";
import { iconButton } from "./ui";

/** Height of the header, also read by the song screen's sticky chord panel. */
export const HEADER_HEIGHT = "4.2rem";

/** Where a page's back button goes in the header. */
const BackSlot = createContext<HTMLElement | null>(null);

/**
 * Every signed-in page sits under the app header. While a song is open (on its own
 * or in a setlist) the header slides away as the page scrolls down, auto-scroll
 * included, and returns on a scroll up.
 */
export function AppLayout() {
  const onSong = useMatch("/songs/:id");
  const onPlay = useMatch("/setlists/:id/play/:number");
  const hidden = useHiddenOnScroll(Boolean(onSong || onPlay));
  const [backSlot, setBackSlot] = useState<HTMLElement | null>(null);

  // Lets sticky elements below sit under the header only while it is showing.
  useEffect(() => {
    document.documentElement.style.setProperty("--header-offset", hidden ? "0px" : HEADER_HEIGHT);
  }, [hidden]);

  return (
    <BackSlot.Provider value={backSlot}>
      <AppHeader hidden={hidden} backSlot={setBackSlot} />
      <Outlet />
    </BackSlot.Provider>
  );
}

/**
 * A page's way back, shown at the left of the app header so it's never more than a
 * small scroll up away, however far down a long song the page is.
 */
export function HeaderBack({
  to,
  onClick,
  label,
}: {
  to?: string;
  /** Instead of `to`, e.g. to ask before discarding changes. */
  onClick?: () => void;
  label: string;
}) {
  const slot = useContext(BackSlot);
  if (!slot) return null;
  const className = `${iconButton} -ml-3`;
  const icon = <ChevronLeft className="size-6" aria-hidden />;
  return createPortal(
    to ? (
      <Link to={to} className={className} aria-label={label} title={label}>
        {icon}
      </Link>
    ) : (
      <button
        type="button"
        onClick={onClick}
        className={className}
        aria-label={label}
        title={label}
      >
        {icon}
      </button>
    ),
    slot,
  );
}

function AppHeader({
  hidden,
  backSlot,
}: {
  hidden: boolean;
  backSlot: (element: HTMLElement | null) => void;
}) {
  return (
    <header
      className={`sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur transition-transform duration-200 dark:border-stone-800/80 dark:bg-stone-950/90 ${
        hidden ? "-translate-y-full" : ""
      }`}
    >
      <div className="mx-auto flex h-[4.2rem] max-w-3xl items-center gap-1 px-5">
        <span ref={backSlot} className="contents" />
        <Link to="/" className="-ml-1 flex flex-1 items-center gap-2.5 rounded-lg py-1 pr-2 pl-1">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="text-lg font-bold">Seven Chords</span>
        </Link>
        <AccountMenu />
      </div>
    </header>
  );
}

/** True after scrolling down past the header, false again on any scroll up. */
function useHiddenOnScroll(enabled: boolean): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    // Distance is measured from where the scroll last changed direction, so the
    // slow, steady steps of auto-scroll add up just like a swipe.
    let last = window.scrollY;
    let turn = last;
    let direction = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const now = Math.sign(y - last);
      if (now !== 0 && now !== direction) {
        direction = now;
        turn = last;
      }
      if (y < 67) setHidden(false);
      else if (direction > 0 && y - turn > 8) setHidden(true);
      else if (direction < 0 && turn - y > 8) setHidden(false);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);

  // Only pages that hide it report it hidden, so leaving one always shows the header.
  return enabled && hidden;
}
