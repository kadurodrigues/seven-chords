import { ChevronLeft, Pencil } from "lucide-react";
import { Link, useParams } from "react-router";

import { SongActions } from "@/components/SongActions";
import { SongView } from "@/components/SongView";
import { iconButton } from "@/components/ui";
import { useSavePlaySettings, useSong } from "@/lib/songs";

export function SongPage() {
  const { id } = useParams();
  const { data: song, isPending } = useSong(id);
  const savePlaySettings = useSavePlaySettings();

  if (!song) return <NotFound loading={isPending} />;

  return (
    <SongView
      song={song}
      // The cache updates at once, so the view follows taps without waiting for the save.
      onPlaySettingsChange={(settings) => savePlaySettings.mutate({ id: song.id, settings })}
      leading={
        <Link to="/" className={`${iconButton} -ml-3`} aria-label="All songs" title="All songs">
          <ChevronLeft className="size-6" aria-hidden />
        </Link>
      }
      actions={
        <div className="flex items-center">
          <Link
            to={`/songs/${song.id}/edit`}
            className={iconButton}
            aria-label="Edit song"
            title="Edit song"
          >
            <Pencil className="size-5" aria-hidden />
          </Link>
          <SongActions song={song} afterDelete="/" />
        </div>
      }
    />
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
          <Link to="/" className="font-semibold text-amber-600 underline">
            Back to songs
          </Link>
        </>
      )}
    </main>
  );
}
