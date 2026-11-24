import { UserRound } from "lucide-react";

import { initials } from "@/lib/profiles";

/**
 * Someone's picture, or their initials, or a person shape when there's neither.
 * Never squeezed by a long name beside it.
 */
export function Avatar({
  src,
  name,
  className,
}: {
  src: string | null | undefined;
  name: string | null | undefined;
  /** Its size, e.g. "size-9 text-sm" (the text size is for the initials). */
  className: string;
}) {
  if (src)
    return (
      <img
        src={src}
        alt=""
        className={`${className} shrink-0 rounded-full object-cover`}
        referrerPolicy="no-referrer"
      />
    );
  const letters = initials(name);
  return (
    <span
      aria-hidden
      className={`${className} flex shrink-0 items-center justify-center rounded-full font-semibold ${
        letters
          ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
          : "bg-stone-200 text-stone-500 dark:bg-stone-800"
      }`}
    >
      {letters || <UserRound className="size-1/2" />}
    </span>
  );
}
