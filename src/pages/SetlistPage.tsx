import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Library,
  ListOrdered,
  LogOut,
  Megaphone,
  Pencil,
  Play,
  Plus,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";

import { AvatarGroup } from "@/components/AvatarGroup";
import { SetlistDialog } from "@/components/SetlistDialog";
import { SongPicker } from "@/components/SongPicker";
import { HeaderActions, HeaderBack } from "@/components/AppHeader";
import { useConfirm } from "@/components/ConfirmDialog";
import { ShareDialog } from "@/components/ShareDialog";
import { GigDetailsDialog } from "@/components/GigDetailsDialog";
import { SongActions } from "@/components/SongActions";
import { SongRow } from "@/components/SongRow";
import { iconButton, primaryButton, secondaryButton } from "@/components/ui";
import {
  gigWhen,
  isUpcoming,
  parseGigDate,
  positionForMove,
  useAddToSetlist,
  useMoveInSetlist,
  useArchiveSetlist,
  useRemoveFromSetlist,
  useSetEntryDetails,
  useSetlist,
  useSetlists,
  type SetlistEntry,
} from "@/lib/setlists";
import { useOnline } from "@/hooks/useOnline";
import { useUserId } from "@/hooks/useOwned";
import { usePlaySettings } from "@/hooks/usePlaySettings";
import { saveSongAudio } from "@/lib/audio";
import {
  gigsOnSameDay,
  useAnswerInvitation,
  useGigInvitations,
  useGigMembers,
} from "@/lib/invitations";
import { useMarkShareSeen, useRemoveShare, useShares } from "@/lib/shares";
import { useSongs } from "@/lib/songs";

export function SetlistPage() {
  const { id } = useParams();
  const { setlist, entries, isPending } = useSetlist(id);
  const songs = useSongs();
  const add = useAddToSetlist();
  const remove = useRemoveFromSetlist();
  const move = useMoveInSetlist();
  const [editing, setEditing] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** The entry whose singer and intro are being set. */
  const [detailsFor, setDetailsFor] = useState<SetlistEntry | null>(null);
  const setDetails = useSetEntryDetails();
  const navigate = useNavigate();
  const me = useUserId();
  const shares = useShares();
  const markSeen = useMarkShareSeen();
  const leave = useRemoveShare();
  const archive = useArchiveSetlist();
  // Invites that failed while creating the setlist (SetlistDialog).
  const shareProblems =
    (useLocation().state as { shareProblems?: string[] } | null)?.shareProblems ?? [];
  const { playable } = usePlaySettings();
  const { confirm, dialog } = useConfirm();

  // A bandmate's setlist is view only; `shared` is their invite to it.
  const mine = setlist?.user_id === me;
  const shared = mine ? undefined : shares.data?.find((s) => s.setlist_id === id);
  // How many bandmates said they're playing it.
  const going = mine
    ? (shares.data?.filter((s) => s.setlist_id === id && s.status === "accepted").length ?? 0)
    : 0;
  const members = useGigMembers(setlist ? id : undefined).data ?? [];

  // Opening it is what makes a shared setlist no longer new.
  const unseen = shared && !shared.seen_at ? shared.id : null;
  const { mutate: markShareSeen } = markSeen;
  useEffect(() => {
    if (unseen) markShareSeen(unseen);
  }, [unseen, markShareSeen]);

  // Opening a setlist saves its songs' recordings on the device, so the whole set
  // plays at the gig with no connection.
  const online = useOnline();
  const audioPaths = (entries ?? [])
    .map((entry) => songs.data?.find((song) => song.id === entry.song_id)?.audio_path ?? "")
    .filter(Boolean)
    .join("\n");
  useEffect(() => {
    if (online && audioPaths) void saveSongAudio(audioPaths.split("\n"));
  }, [online, audioPaths]);

  if (!setlist)
    return (
      <main className="px-5 py-16 text-center text-stone-500">
        <HeaderBack to="/" label="Setlists" />
        {isPending ? "Loading…" : id ? <InvitationOrMissing setlistId={id} /> : null}
      </main>
    );

  const songById = new Map(songs.data?.map((song) => [song.id, song]));
  const when = gigWhen(setlist.gig_date);
  const error =
    add.error ?? remove.error ?? move.error ?? leave.error ?? archive.error ?? setDetails.error;
  // From their profile (as it is now), else the name copied when they invited you.
  const ownerMember = members.find((m) => m.is_owner);
  const owner = (ownerMember && fullNameOf(ownerMember)) || shared?.owner_name || "a bandmate";

  const leaveSetlist = async () => {
    if (!shared) return;
    const confirmed = await confirm({
      title: `Leave “${setlist.name}”?`,
      message: `You're taken off the gig and it's removed from your setlists. ${owner} can invite you again.`,
      confirmLabel: "Leave setlist",
      destructive: true,
    });
    if (!confirmed) return;
    const left = await leave.mutateAsync({ share: shared, leaving: true }).then(
      () => true,
      () => false,
    );
    if (left) navigate("/", { replace: true });
  };

  return (
    <main className="mx-auto max-w-6xl px-5 pt-4 pb-32">
      <HeaderBack to="/" label="Setlists" />
      {editing && <SetlistDialog setlist={setlist} onClose={() => setEditing(false)} />}
      {sharing && <ShareDialog setlist={setlist} onClose={() => setSharing(false)} />}
      {detailsFor && (
        <GigDetailsDialog
          title={songById.get(detailsFor.song_id)?.title ?? "this song"}
          singer={detailsFor.singer ?? ""}
          intro={detailsFor.intro ?? ""}
          onSave={(details) => setDetails.mutate({ entryId: detailsFor.id, ...details })}
          onClose={() => setDetailsFor(null)}
        />
      )}
      {dialog}
      {/* Sharing is for gigs still ahead; a played one can be archived instead. */}
      {mine && !isUpcoming(setlist) && (
        <HeaderActions>
          <button
            type="button"
            onClick={() =>
              archive.mutate(
                { id: setlist.id, archived: !setlist.archived_at },
                { onSuccess: (saved) => saved.archived_at && navigate("/", { replace: true }) },
              )
            }
            disabled={archive.isPending}
            className="flex min-h-11 items-center gap-2 rounded-full px-3.5 font-semibold text-stone-700 hover:bg-stone-100 active:bg-stone-200 disabled:opacity-50 dark:text-stone-200 dark:hover:bg-stone-800"
            title={setlist.archived_at ? "Move back to Past" : "Move to Archived"}
          >
            {setlist.archived_at ? (
              <ArchiveRestore className="size-5 text-stone-500" aria-hidden />
            ) : (
              <Archive className="size-5 text-stone-500" aria-hidden />
            )}
            {setlist.archived_at ? "Unarchive" : "Archive"}
          </button>
        </HeaderActions>
      )}

      <header className="mb-10">
        <div className="flex items-start gap-1">
          <h1 className="min-w-0 pt-1 text-3xl leading-tight font-bold">{setlist.name}</h1>
          {mine && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={`${iconButton} text-stone-500!`}
              aria-label="Edit setlist details"
              title="Edit setlist details"
            >
              <Pencil className="size-5" aria-hidden />
            </button>
          )}
          {/* Who's playing, at the right of the title, and (on your upcoming gig) Invite. */}
          <div className="ml-auto flex shrink-0 items-center gap-1 pl-3">
            {members.length > 1 &&
              (mine && isUpcoming(setlist) ? (
                <button
                  type="button"
                  onClick={() => setSharing(true)}
                  className="rounded-full p-1 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <AvatarGroup members={members} />
                </button>
              ) : (
                <AvatarGroup members={members} />
              ))}
            {mine && isUpcoming(setlist) && (
              <button
                type="button"
                onClick={() => setSharing(true)}
                // Neutral like Leave and Archive, so it isn't read as one more avatar.
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full font-semibold text-stone-700 hover:bg-stone-100 active:bg-stone-200 sm:px-3.5 dark:text-stone-200 dark:hover:bg-stone-800"
                aria-label={going > 0 ? `Invite bandmates, ${going} playing` : "Invite bandmates"}
                title="Invite bandmates to this gig"
              >
                <UserPlus className="size-5 text-stone-500" aria-hidden />
                <span className="hidden sm:inline">Invite</span>
              </button>
            )}
            {/* A played gig stays, to look back at what was played. */}
            {!mine && isUpcoming(setlist) && (
              <button
                type="button"
                onClick={leaveSetlist}
                disabled={!shared || leave.isPending}
                className="-mr-2 flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-50 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <LogOut className="size-5" aria-hidden /> Leave
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg text-stone-600 dark:text-stone-300">
          {parseGigDate(setlist.gig_date).toLocaleDateString(undefined, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
          <span
            className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${
              when === "Played"
                ? "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
                : "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
            }`}
          >
            {when}
          </span>
        </p>
        {!mine && (
          <p className="mt-3 text-stone-500 dark:text-stone-400">Invited by {owner}, view only</p>
        )}
        {setlist.notes && (
          <p className="mt-4 flex gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-stone-700 dark:bg-amber-500/10 dark:text-stone-200">
            <Megaphone
              className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400"
              aria-label="Notes"
            />
            <span className="min-w-0 whitespace-pre-wrap">{setlist.notes}</span>
          </p>
        )}
        {shareProblems.length > 0 && (
          <p className="mt-3 text-red-600 dark:text-red-400" role="alert">
            The setlist is saved, but not everyone could be invited: {shareProblems.join(" ")} Try
            again with Invite.
          </p>
        )}
      </header>

      {entries.length === 0 && !mine ? (
        <p className="py-10 text-center text-stone-500 dark:text-stone-400">
          No songs in this setlist yet.
        </p>
      ) : entries.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StartTile
            icon={Library}
            title="Add from library"
            detail="Pick songs you already have, in the order you'll play them."
            onClick={() => setPicking(true)}
          />
          <StartTile
            icon={Plus}
            title="Add new song"
            detail="Paste one from a chord site. It's saved to your library too."
            to={`/songs/new?setlist=${setlist.id}`}
          />
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-stone-500 dark:text-stone-400">
              {entries.length === 1 ? "1 song" : `${entries.length} songs`}
            </h2>
            {mine && (
              <button
                type="button"
                onClick={() => setReordering((r) => !r)}
                aria-pressed={reordering}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
                  reordering
                    ? "bg-amber-500 text-stone-950"
                    : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                }`}
              >
                <ListOrdered className="size-4" aria-hidden />
                {reordering ? "Done" : "Reorder"}
              </button>
            )}
          </div>

          <ol>
            {entries.map((entry, index) => {
              const found = songById.get(entry.song_id);
              const song = found && playable(found);
              const title = song?.title ?? "Loading…";
              const moveTo = (direction: -1 | 1) => {
                const position = positionForMove(entries, index, direction);
                if (position !== null) move.mutate({ entryId: entry.id, position });
              };
              // The running order, kept quiet so the row matches the library's.
              const order = (
                <span className="w-6 shrink-0 text-right text-sm font-semibold text-stone-400 tabular-nums">
                  {index + 1}
                </span>
              );
              return (
                <li key={entry.id}>
                  <SongRow
                    song={song}
                    singer={entry.singer}
                    intro={entry.intro}
                    showCapo
                    to={reordering ? undefined : `/setlists/${setlist.id}/play/${index + 1}`}
                    leading={order}
                    trailing={
                      !mine ? undefined : !reordering ? (
                        song && (
                          <SongActions
                            song={song}
                            place="list"
                            onRemoveFromSetlist={() => remove.mutate(entry.id)}
                            onSetGigDetails={() => setDetailsFor(entry)}
                          />
                        )
                      ) : (
                        <div className="flex shrink-0">
                          <button
                            type="button"
                            onClick={() => moveTo(-1)}
                            disabled={index === 0}
                            className={`${iconButton} disabled:opacity-25`}
                            aria-label={`Move ${title} up`}
                          >
                            <ArrowUp className="size-5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveTo(1)}
                            disabled={index === entries.length - 1}
                            className={`${iconButton} disabled:opacity-25`}
                            aria-label={`Move ${title} down`}
                          >
                            <ArrowDown className="size-5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove.mutate(entry.id)}
                            className={`${iconButton} text-red-600! dark:text-red-400!`}
                            aria-label={`Remove ${title} from setlist`}
                          >
                            <X className="size-5" aria-hidden />
                          </button>
                        </div>
                      )
                    }
                  />
                </li>
              );
            })}
          </ol>
        </>
      )}

      {error && <p className="mt-4 text-red-600 dark:text-red-400">{error.message}</p>}

      {entries.length > 0 && !reordering && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
          {/* Adding on the left, playing on the right; on a phone the add buttons
              keep only their icons so the bar stays on one line. */}
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {mine && (
              <>
                <button
                  type="button"
                  onClick={() => setPicking(true)}
                  className={secondaryButton}
                  aria-label="Add from library"
                  title="Add from library"
                >
                  <Library className="size-5" aria-hidden />
                  <span className="hidden sm:inline">Add from library</span>
                </button>
                <Link
                  to={`/songs/new?setlist=${setlist.id}`}
                  className={secondaryButton}
                  aria-label="Add new song"
                  title="Add new song"
                >
                  <Plus className="size-5" aria-hidden />
                  <span className="hidden sm:inline">Add new song</span>
                </Link>
              </>
            )}
            <Link
              to={`/setlists/${setlist.id}/play/1`}
              className={`${primaryButton} ml-auto text-lg`}
            >
              <Play className="size-5 fill-current" aria-hidden /> Play setlist
            </Link>
          </div>
        </div>
      )}

      {picking && (
        <SongPicker
          alreadyIn={new Set(entries.map((e) => e.song_id))}
          busy={add.isPending}
          onClose={() => setPicking(false)}
          onAdd={(songIds) =>
            add.mutate({ setlistId: setlist.id, songIds }, { onSuccess: () => setPicking(false) })
          }
        />
      )}
    </main>
  );
}

/** One of the two ways to start an empty setlist. */
function StartTile({
  icon: Icon,
  title,
  detail,
  onClick,
  to,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  onClick?: () => void;
  to?: string;
}) {
  const className =
    "flex flex-col items-start gap-3 rounded-2xl border-2 border-dashed border-stone-300 p-5 text-left transition-colors hover:border-amber-500 hover:bg-amber-50/50 dark:border-stone-700 dark:hover:bg-amber-500/5";
  const content = (
    <>
      <span className="flex size-11 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
        <Icon className="size-5" aria-hidden />
      </span>
      <span>
        <span className="block text-lg font-semibold">{title}</span>
        <span className="mt-1 block text-stone-500 dark:text-stone-400">{detail}</span>
      </span>
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}

/** Rename, move to another date, or delete the setlist. */

function fullNameOf(member: { first_name: string; last_name: string }): string {
  return [member.first_name, member.last_name].filter(Boolean).join(" ");
}

/**
 * A setlist you can't open: either you're invited and haven't answered (so it asks
 * you here, with the gig's name and date), or it doesn't exist.
 */
function InvitationOrMissing({ setlistId }: { setlistId: string }) {
  const invitations = useGigInvitations();
  const setlists = useSetlists().data;
  const answer = useAnswerInvitation();
  const navigate = useNavigate();
  const invitation = invitations.data?.find((i) => i.setlist_id === setlistId);

  if (invitations.isPending) return <>Loading…</>;
  if (!invitation)
    return (
      <>
        <p className="mb-4">This setlist doesn't exist, or it was deleted.</p>
        <Link to="/" className="font-semibold text-amber-700 underline dark:text-amber-400">
          Back to setlists
        </Link>
      </>
    );

  const clashes = gigsOnSameDay(invitation, setlists);
  return (
    <div className="mx-auto max-w-sm text-stone-700 dark:text-stone-200">
      <p>
        <strong>{invitation.owner_name || "A bandmate"}</strong> invited you to play
      </p>
      <h1 className="mt-2 text-3xl font-bold">{invitation.name}</h1>
      <p className="mt-1 text-lg text-stone-500 dark:text-stone-400">
        {parseGigDate(invitation.gig_date).toLocaleDateString(undefined, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      </p>
      {clashes.length > 0 && (
        <p className="mt-3 font-semibold text-amber-800 dark:text-amber-300">
          You're already on {clashes.map((s) => `“${s.name}”`).join(" and ")} that day.
        </p>
      )}
      <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">
        Accept to open the setlist and its songs.
      </p>
      {answer.error && (
        <p className="mt-3 text-red-600 dark:text-red-400">{answer.error.message}</p>
      )}
      <div className="mt-6 flex justify-center gap-2">
        <button
          type="button"
          className={secondaryButton}
          disabled={answer.isPending}
          onClick={() =>
            answer.mutate(
              { invitation, answer: "declined" },
              { onSuccess: () => navigate("/", { replace: true }) },
            )
          }
        >
          Decline
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={answer.isPending}
          onClick={() => answer.mutate({ invitation, answer: "accepted" })}
        >
          Accept
        </button>
      </div>
    </div>
  );
}
