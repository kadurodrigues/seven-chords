import { useEffect } from "react";
import { Link, useParams } from "react-router";

import { HeaderBack } from "@/components/AppHeader";
import { SongActions } from "@/components/SongActions";
import { SongView } from "@/components/SongView";
import { useUserId } from "@/hooks/useOwned";
import { usePlaySettings } from "@/hooks/usePlaySettings";
import { useMarkSongShareSeen, useSongShares } from "@/lib/songShares";
import { useSaveAudioSync, useSaveClick, useSong } from "@/lib/songs";

export function SongPage() {
  const { id } = useParams();
  const { data: song, isPending } = useSong(id);
  const { playable, save } = usePlaySettings();
  const me = useUserId();
  const saveSync = useSaveAudioSync();
  const saveClick = useSaveClick();

  // Opening a song shared with you on its own clears its "New" mark.
  const unseen = useSongShares().data?.find(
    (s) => s.song_id === id && s.owner_id !== me && !s.seen_at,
  )?.id;
  const markSeen = useMarkSongShareSeen().mutate;
  useEffect(() => {
    if (unseen) markSeen(unseen);
  }, [unseen, markSeen]);

  if (!song) return <NotFound loading={isPending} />;

  return (
    <>
      <HeaderBack to="/?tab=songs" label="Songs" />
      <SongView
        key={song.id}
        song={playable(song)}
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
        // A bandmate's song can be played but not edited.
        actions={(controls) => (
          <SongActions
            song={song}
            place="song"
            afterDelete="/?tab=songs"
            controls={controls}
            canEdit={song.user_id === me}
          />
        )}
      />
    </>
  );
}

function NotFound({ loading }: { loading: boolean }) {
  return (
    <main className="px-5 py-16 text-center text-stone-500">
      {loading ? (
        "Loading…"
      ) : (
        <>
          <p className="mb-4">This song doesn't exist, or it was deleted.</p>
          <Link
            to="/?tab=songs"
            className="font-semibold text-amber-700 underline dark:text-amber-400"
          >
            Back to songs
          </Link>
        </>
      )}
    </main>
  );
}
