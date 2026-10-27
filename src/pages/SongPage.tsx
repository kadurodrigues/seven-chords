import { ChevronLeft, Pencil } from "lucide-react";
import { Link, useParams } from "react-router";

import { SongView } from "@/components/SongView";
import { iconButton } from "@/components/ui";
import { useSaveTranspose, useSong } from "@/lib/songs";

export function SongPage() {
  const { id } = useParams();
  const { data: song, isPending } = useSong(id);
  const saveTranspose = useSaveTranspose();

  if (!song) return <NotFound loading={isPending} />;

  return (
    <SongView
      song={song}
      // The cache updates at once, so the view follows taps without waiting for the save.
      transpose={song.transpose}
      onTransposeChange={(transpose) => saveTranspose.mutate({ id: song.id, transpose })}
      leading={
        <Link to="/" className={`${iconButton} -ml-3`} aria-label="All songs" title="All songs">
          <ChevronLeft className="size-6" aria-hidden />
        </Link>
      }
      actions={
        <Link
          to={`/songs/${song.id}/edit`}
          className={iconButton}
          aria-label="Edit song"
          title="Edit song"
        >
          <Pencil className="size-5" aria-hidden />
        </Link>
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
