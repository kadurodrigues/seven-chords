import { Drum, Guitar, GuitarElectric, MicVocal, Piano, type LucideIcon } from "lucide-react";

import { introFor, type Intro } from "@/lib/intro";

const ICONS: Record<Exclude<Intro, "">, LucideIcon> = {
  acoustic: Guitar,
  electric: GuitarElectric,
  keys: Piano,
  bass: GuitarElectric,
  drums: Drum,
  vocals: MicVocal,
};

export function IntroIcon({ intro, className }: { intro: Exclude<Intro, "">; className: string }) {
  const Icon = ICONS[intro];
  return <Icon className={className} aria-hidden />;
}

/**
 * A reminder that one instrument starts the song alone. `short` is for list rows
 * ("Acoustic"); otherwise it reads "Starts with acoustic guitar". Nothing when the
 * whole band starts.
 */
export function IntroBadge({
  intro,
  short = false,
}: {
  intro: string | undefined;
  short?: boolean;
}) {
  const found = introFor(intro);
  if (!found) return null;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 ${
        short ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.5 text-sm"
      }`}
      title={`Starts with ${found.name.toLowerCase()}`}
    >
      <IntroIcon intro={found.id} className={short ? "size-3.5" : "size-4"} />
      {short ? found.short : `Starts with ${found.name.toLowerCase()}`}
    </span>
  );
}
