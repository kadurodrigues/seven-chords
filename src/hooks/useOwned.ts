import { useAuth } from "@/components/AuthProvider";
import { useSetlists } from "@/lib/setlists";
import { useSongShares } from "@/lib/songShares";
import { useSongs } from "@/lib/songs";

/** The signed-in user's id, to tell your own songs and setlists from shared ones. */
export function useUserId(): string | undefined {
  return useAuth().user?.id;
}

/**
 * Your own songs. useSongs also has the songs in setlists bandmates shared with
 * you, so they open offline; they don't belong in your library.
 */
export function useLibrary() {
  const songs = useSongs();
  const me = useUserId();
  return { ...songs, data: songs.data?.filter((song) => song.user_id === me) };
}

/**
 * What can go in your setlists: your own songs, and songs bandmates shared with you
 * directly (not ones you only see because they're in someone else's gig).
 */
export function useSetlistSongs() {
  const songs = useSongs();
  const me = useUserId();
  const shares = useSongShares().data;
  const sharedWithMe = new Set(
    shares?.filter((s) => s.owner_id !== me).map((s) => s.song_id) ?? [],
  );
  return {
    ...songs,
    data: songs.data?.filter((song) => song.user_id === me || sharedWithMe.has(song.id)),
  };
}

/** Your own setlists, without the ones bandmates shared with you. */
export function useOwnSetlists() {
  const setlists = useSetlists();
  const me = useUserId();
  return { ...setlists, data: setlists.data?.filter((setlist) => setlist.user_id === me) };
}
