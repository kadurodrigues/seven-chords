import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";

import { HeaderActions, HeaderBack } from "@/components/AppHeader";
import { IntroBadge } from "@/components/IntroBadge";
import { SongActions } from "@/components/SongActions";
import { SongView } from "@/components/SongView";
import { iconButton } from "@/components/ui";
import { useSetlist } from "@/lib/setlists";
import { useUserId } from "@/hooks/useOwned";
import { usePlaySettings } from "@/hooks/usePlaySettings";
import { useSaveAudioSync, useSaveClick, useSongs } from "@/lib/songs";

/** /setlists/:id/play/:number: one song of the setlist at a time, 1-based. */
export function SetlistPlay() {
  const { id, number } = useParams();
  const navigate = useNavigate();
  const { setlist, entries, isPending } = useSetlist(id);
  const songs = useSongs();
  const { playable, save } = usePlaySettings();
  const me = useUserId();
  const saveSync = useSaveAudioSync();
  const saveClick = useSaveClick();

  const index = Number(number) - 1;
  const entry = entries[index];
  const song = songs.data?.find((s) => s.id === entry?.song_id);
  const next = entries[index + 1] && songs.data?.find((s) => s.id === entries[index + 1].song_id);
  const base = `/setlists/${id}`;

  // replace: so the browser's back button returns to the setlist, not song by song.
  const goTo = useCallback(
    (n: number) => navigate(`${base}/play/${n}`, { replace: true }),
    [base, navigate],
  );
  const onNext = useCallback(
    () => index + 1 < entries.length && goTo(index + 2),
    [entries.length, goTo, index],
  );
  const onPrevious = useCallback(() => index > 0 && goTo(index), [goTo, index]);

  // Each song starts at its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [index]);

  if (isPending || songs.isPending)
    return <p className="py-16 text-center text-stone-500">Loading…</p>;
  if (!setlist) return <Navigate to="/" replace />;
  if (!entry || !song) return <Navigate to={base} replace />;

  return (
    <>
      <HeaderBack to={base} label={setlist.name} />
      <HeaderActions>
        {/* No room beside the song's title on a phone; the Next button below the song stays. */}
        <div className="hidden items-center sm:flex">
          <button
            type="button"
            onClick={onPrevious}
            disabled={index === 0}
            className={`${iconButton} disabled:opacity-25`}
            aria-label="Previous song"
            title="Previous song"
          >
            <ChevronLeft className="size-6" aria-hidden />
          </button>
          <span className="min-w-12 text-center font-semibold text-stone-500 tabular-nums">
            {index + 1} / {entries.length}
          </span>
          <button
            type="button"
            onClick={onNext}
            disabled={!next}
            className={`${iconButton} disabled:opacity-25`}
            aria-label="Next song"
            title="Next song"
          >
            <ChevronRight className="size-6" aria-hidden />
          </button>
        </div>
      </HeaderActions>
      <SongView
        key={entry.id}
        song={playable(song)}
        singer={entry.singer}
        intro={entry.intro}
        // The cache updates at once, so the view follows taps without waiting for the save.
        onPlaySettingsChange={(settings) => save(song, settings)}
        // Only the owner marks where the audio is on the page; bandmates follow along.
        onSyncSave={
          song.user_id === me
            ? (points) => saveSync.mutateAsync({ id: song.id, points })
            : undefined
        }
        onClickSave={
          song.user_id === me
            ? (settings) => saveClick.mutate({ id: song.id, settings })
            : undefined
        }
        onNext={onNext}
        onPrevious={onPrevious}
        // A bandmate's song can be played but not edited.
        actions={(controls) => (
          <SongActions
            song={song}
            place="song"
            afterDelete={base}
            returnTo={`${base}/play/${index + 1}`}
            controls={controls}
            canEdit={song.user_id === me}
          />
        )}
        footer={
          <div className="mt-10 mb-4">
            {next ? (
              <button
                type="button"
                onClick={onNext}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-stone-200 p-4 text-left hover:border-amber-500 dark:border-stone-800"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-stone-500 dark:text-stone-400">
                    Next
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-lg font-semibold">{next.title}</span>
                    <IntroBadge intro={entries[index + 1]?.intro} short />
                  </span>
                </span>
                <ChevronRight className="size-6 shrink-0 text-amber-500" aria-hidden />
              </button>
            ) : (
              <p className="text-center text-stone-500">
                End of {setlist.name}.{" "}
                <Link
                  to={base}
                  className="font-semibold text-amber-700 underline dark:text-amber-400"
                >
                  Back to the setlist
                </Link>
              </p>
            )}
          </div>
        }
      />
    </>
  );
}
