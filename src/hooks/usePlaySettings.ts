import { useCallback } from "react";

import {
  useSavePlaySettings,
  useSaveSongSettings,
  useSongSettings,
  type PlaySettings,
  type Song,
} from "@/lib/songs";

import { useUserId } from "./useOwned";

/**
 * Key and capo as you play them. Your own songs keep them on the song; a song a
 * bandmate shared starts with theirs, and what you change is saved just for you.
 */
export function usePlaySettings() {
  const me = useUserId();
  const settings = useSongSettings();
  const saveOwn = useSavePlaySettings();
  const saveMine = useSaveSongSettings();

  const playable = useCallback(
    <T extends Song>(song: T): T => {
      if (song.user_id === me) return song;
      const mine = settings.data?.find((s) => s.song_id === song.id);
      return mine ? { ...song, transpose: mine.transpose, capo: mine.capo } : song;
    },
    [me, settings.data],
  );

  const save = (song: Song, next: PlaySettings) => {
    if (song.user_id === me) return saveOwn.mutate({ id: song.id, settings: next });
    if (!me) return;
    const current = playable(song);
    saveMine.mutate({
      user_id: me,
      song_id: song.id,
      transpose: next.transpose ?? current.transpose,
      capo: next.capo ?? current.capo,
    });
  };

  return { playable, save };
}
