import { useAuth } from "@/components/AuthProvider";
import { useSetlists } from "@/lib/setlists";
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

/** Your own setlists, without the ones bandmates shared with you. */
export function useOwnSetlists() {
  const setlists = useSetlists();
  const me = useUserId();
  return { ...setlists, data: setlists.data?.filter((setlist) => setlist.user_id === me) };
}
