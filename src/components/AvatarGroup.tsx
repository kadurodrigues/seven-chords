import type { GigMember } from "@/lib/database.types";
import { namesList } from "@/lib/invitations";
import { fullName } from "@/lib/profiles";

import { Avatar } from "./Avatar";

const SHOWN = 5;

/**
 * Who's playing a gig, as overlapping pictures: the owner first, then everyone who
 * accepted. Their names are in the tooltip and read out by screen readers.
 */
export function AvatarGroup({ members }: { members: GigMember[] }) {
  const names = members.map((m) => fullName(m)?.split(" ")[0] ?? "A bandmate");
  const extra = members.length - SHOWN;
  const label = `${namesList(names)} ${members.length === 1 ? "is" : "are"} playing`;
  return (
    <span className="flex shrink-0 -space-x-2" title={label}>
      <span className="sr-only">{label}</span>
      {members.slice(0, SHOWN).map((member, i) => (
        <span
          key={member.user_id}
          aria-hidden
          className="rounded-full ring-2 ring-white dark:ring-stone-950"
        >
          <Avatar
            src={member.avatar_url}
            name={fullName(member) ?? names[i]}
            className="size-9 text-xs"
          />
        </span>
      ))}
      {extra > 0 && (
        <span
          aria-hidden
          className="flex size-9 items-center justify-center rounded-full bg-stone-200 text-xs font-semibold text-stone-600 ring-2 ring-white dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-950"
        >
          +{extra}
        </span>
      )}
    </span>
  );
}
