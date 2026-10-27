import { CalendarDays, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import {
  formatGigDate,
  todayIso,
  useEntries,
  useSaveSetlist,
  useSetlists,
  type Setlist,
} from "@/lib/setlists";

import { field, primaryButton, secondaryButton } from "./ui";

/** The Setlists tab: upcoming gigs soonest first, then past gigs latest first. */
export function SetlistList() {
  const setlists = useSetlists();
  const entries = useEntries();
  const [creating, setCreating] = useState(false);

  const today = todayIso();
  const all = setlists.data ?? [];
  const upcoming = all.filter((s) => s.gig_date >= today).reverse();
  const past = all.filter((s) => s.gig_date < today);
  const songCount = (id: string) => entries.data?.filter((e) => e.setlist_id === id).length ?? 0;

  return (
    <section>
      {creating ? (
        <NewSetlistForm onCancel={() => setCreating(false)} />
      ) : (
        <div className="mb-5 flex justify-end">
          <button type="button" onClick={() => setCreating(true)} className={primaryButton}>
            <Plus className="size-5" aria-hidden /> New setlist
          </button>
        </div>
      )}

      {setlists.isPending ? (
        <p className="py-16 text-center text-stone-500">Loading setlists…</p>
      ) : setlists.isError && !setlists.data ? (
        <p className="py-16 text-center text-red-600">
          Couldn't load setlists: {setlists.error.message}
        </p>
      ) : all.length === 0 ? (
        !creating && (
          <div className="py-16 text-center text-stone-500">
            <p className="mb-2 text-lg">No setlists yet.</p>
            <p>Make one for your next gig and add the songs you'll play.</p>
          </div>
        )
      ) : (
        <>
          <Group title="Upcoming" setlists={upcoming} songCount={songCount} />
          <Group title="Past" setlists={past} songCount={songCount} />
        </>
      )}
    </section>
  );
}

function Group({
  title,
  setlists,
  songCount,
}: {
  title: string;
  setlists: Setlist[];
  songCount: (id: string) => number;
}) {
  if (setlists.length === 0) return null;
  return (
    <div className="mb-8">
      <h2 className="mb-3 text-sm font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
        {title}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {setlists.map((setlist) => {
          const count = songCount(setlist.id);
          return (
            <li key={setlist.id}>
              <Link
                to={`/setlists/${setlist.id}`}
                className="block rounded-xl border border-stone-200 p-4 transition-colors hover:border-amber-500 dark:border-stone-800"
              >
                <div className="truncate text-lg font-semibold">{setlist.name}</div>
                <div className="mt-1 flex items-center gap-2 text-stone-500 dark:text-stone-400">
                  <CalendarDays className="size-4" aria-hidden />
                  {formatGigDate(setlist.gig_date)}
                </div>
                <div className="text-chord mt-2 text-sm font-semibold">
                  {count === 1 ? "1 song" : `${count} songs`}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NewSetlistForm({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate();
  const save = useSaveSetlist();
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayIso());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await save
      .mutateAsync({ fields: { name: name.trim(), gig_date: date } })
      .catch(() => null);
    if (saved) navigate(`/setlists/${saved.id}`);
  };

  return (
    <form
      onSubmit={submit}
      className="mb-6 rounded-xl border border-amber-500 p-4"
      aria-label="New setlist"
    >
      <div className="mb-3 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <input
          className={field}
          placeholder="Gig name, e.g. Friday at Blue Note"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={200}
          autoFocus
          aria-label="Gig name"
        />
        <input
          className={field}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
          aria-label="Gig date"
        />
      </div>
      {save.error && <p className="mb-3 text-red-600 dark:text-red-400">{save.error.message}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={save.isPending}>
          {save.isPending ? "Creating…" : "Create setlist"}
        </button>
      </div>
    </form>
  );
}
