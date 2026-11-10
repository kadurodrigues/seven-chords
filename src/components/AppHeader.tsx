import { ChevronLeft } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, Outlet, useMatch } from "react-router";

import { AccountMenu } from "./AccountMenu";
import { SharedNotice } from "./SharedNotice";

/** Height of the header, also read by the song screen's sticky chord panel. */
export const HEADER_HEIGHT = "4.2rem";

/** Where pages put their own things in the header: a way back, a title, and actions. */
const Slots = createContext<{
  back: HTMLElement | null;
  title: HTMLElement | null;
  actions: HTMLElement | null;
}>({
  back: null,
  title: null,
  actions: null,
});

/**
 * Every signed-in page sits under the app header. While a song is open (on its own
 * or in a setlist) the header slides away as the page scrolls down, auto-scroll
 * included, and returns on a scroll up.
 */
export function AppLayout() {
  const onSong = useMatch("/songs/:id");
  const onPlay = useMatch("/setlists/:id/play/:number");
  const reading = Boolean(onSong || onPlay);
  const hidden = useHiddenOnScroll(reading);
  const [back, setBack] = useState<HTMLElement | null>(null);
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ back, title, actions }), [back, title, actions]);

  // Lets sticky elements below sit under the header only while it is showing.
  useEffect(() => {
    document.documentElement.style.setProperty("--header-offset", hidden ? "0px" : HEADER_HEIGHT);
  }, [hidden]);

  return (
    <Slots.Provider value={slots}>
      <AppHeader
        hidden={hidden}
        wide={reading}
        backRef={setBack}
        titleRef={setTitle}
        actionsRef={setActions}
      />
      <Outlet />
      <SharedNotice />
    </Slots.Provider>
  );
}

/**
 * A page's way back, at the left of the header where the app name is on the home
 * screen, named after where it goes. It's never more than a small scroll up away,
 * however far down a long song the page is.
 */
export function HeaderBack({
  to,
  onClick,
  label,
}: {
  to?: string;
  /** Instead of `to`, e.g. to ask before discarding changes. */
  onClick?: () => void;
  /** Where it goes: "Songs", or the setlist's name. */
  label: string;
}) {
  const { back } = useContext(Slots);
  if (!back) return null;
  const className =
    "-ml-2 flex min-h-11 min-w-0 items-center gap-1 rounded-full py-1 pr-3.5 pl-1 text-lg font-semibold hover:bg-stone-100 active:bg-stone-200 dark:hover:bg-stone-800 dark:active:bg-stone-700";
  const content = (
    <>
      <ChevronLeft className="size-6 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <span className="truncate">{label}</span>
    </>
  );
  return createPortal(
    to ? (
      <Link to={to} className={className}>
        {content}
      </Link>
    ) : (
      <button type="button" onClick={onClick} className={className}>
        {content}
      </button>
    ),
    back,
  );
}

/**
 * What's open, in the middle of the header: a song's title, with its artist below
 * and anything that goes with it (`extra`, e.g. the singer).
 */
export function HeaderTitle({
  title,
  subtitle,
  extra,
}: {
  title: string;
  subtitle?: string;
  extra?: ReactNode;
}) {
  const slot = useContext(Slots).title;
  return (
    slot &&
    createPortal(
      <>
        <h1 className="truncate text-lg leading-tight font-bold">{title}</h1>
        {(subtitle || extra) && (
          <div className="mt-0.5 flex min-w-0 items-center justify-center gap-2">
            {subtitle && (
              <p className="truncate text-sm leading-tight text-stone-500 dark:text-stone-400">
                {subtitle}
              </p>
            )}
            {extra}
          </div>
        )}
      </>,
      slot,
    )
  );
}

/** A page's own controls, at the right of the header next to the account menu. */
export function HeaderActions({ children }: { children: ReactNode }) {
  const { actions } = useContext(Slots);
  return actions && createPortal(children, actions);
}

function AppHeader({
  hidden,
  wide,
  backRef,
  titleRef,
  actionsRef,
}: {
  hidden: boolean;
  /** Lines up with the song screen, which is wider for the chord diagrams. */
  wide: boolean;
  backRef: (element: HTMLElement | null) => void;
  titleRef: (element: HTMLElement | null) => void;
  actionsRef: (element: HTMLElement | null) => void;
}) {
  const home = useMatch("/");
  return (
    <header
      className={`sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur transition-transform duration-200 dark:border-stone-800/80 dark:bg-stone-950/90 ${
        hidden ? "-translate-y-full" : ""
      }`}
    >
      <div
        className={`mx-auto flex h-[4.2rem] items-center gap-2 px-5 ${wide ? "max-w-6xl" : "max-w-3xl"}`}
      >
        {/* Back and the actions take equal room on each side, keeping the title centred. */}
        <div ref={backRef} className="flex min-w-0 flex-1 basis-0 items-center">
          {home && (
            <Link
              to="/"
              className="-ml-1 flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-2 pl-1"
            >
              <img src="/favicon.svg" alt="" className="size-8" />
              <span className="text-lg font-bold whitespace-nowrap">Seven Chords</span>
            </Link>
          )}
        </div>
        <div ref={titleRef} className="max-w-[50%] min-w-0 text-center empty:hidden" />
        <div className="flex min-w-0 flex-1 basis-0 items-center justify-end gap-1">
          <div ref={actionsRef} className="flex shrink-0 items-center gap-1" />
          <AccountMenu />
        </div>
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
