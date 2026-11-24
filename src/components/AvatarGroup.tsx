import type { GigMember } from "@/lib/database.types";
import { namesList } from "@/lib/invitations";
import { fullName } from "@/lib/profiles";

import { Avatar } from "./Avatar";

const SHOWN = 5;

/**
 * Who's playing a gig, as overlapping pictures with their names beside them: the
 * owner first, then everyone who accepted.
 */
export function AvatarGroup({ members }: { members: GigMember[] }) {
  const names = members.map((m) => fullName(m)?.split(" ")[0] ?? "A bandmate");
  const extra = members.length - SHOWN;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="flex shrink-0 -space-x-2">
        {members.slice(0, SHOWN).map((member, i) => (
          <span
            key={member.user_id}
            className="rounded-full ring-2 ring-white dark:ring-stone-950"
            title={fullName(member) ?? undefined}
          >
            <Avatar
              src={member.avatar_url}
              name={fullName(member) ?? names[i]}
              className="size-8 text-xs"
            />
          </span>
        ))}
        {extra > 0 && (
          <span className="flex size-8 items-center justify-center rounded-full bg-stone-200 text-xs font-semibold text-stone-600 ring-2 ring-white dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-950">
            +{extra}
          </span>
        )}
      </span>
      <span className="min-w-0 truncate text-stone-600 dark:text-stone-300">
        {namesList(names)} {members.length === 1 ? "is" : "are"} playing
      </span>
    </span>
  );
}
