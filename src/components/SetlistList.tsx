import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import {
  formatGigDate,
  gigWhen,
  parseGigDate,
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
        <div className="mb-4 flex justify-end">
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
          <div className="rounded-2xl border-2 border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
            <p className="mb-2 text-lg font-semibold">No setlists yet</p>
            <p className="mx-auto max-w-sm text-stone-500 dark:text-stone-400">
              Make one for your next gig, then add the songs you'll play in order.
            </p>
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
    <section className="mb-6">
      <h2 className="mb-1 text-sm font-bold text-stone-400">{title}</h2>
      <ul>
        {setlists.map((setlist) => {
          const count = songCount(setlist.id);
          const date = parseGigDate(setlist.gig_date);
          const when = gigWhen(setlist.gig_date);
          return (
            <li key={setlist.id}>
              <Link
                to={`/setlists/${setlist.id}`}
                className="-mx-2 flex min-h-16 items-center gap-4 rounded-xl px-2 py-2 hover:bg-stone-50 dark:hover:bg-stone-900"
              >
                {/* The gig date as a calendar tile, as the song list shows keys. */}
                <span
                  className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-xl leading-none ${
                    when === "Played"
                      ? "bg-stone-100 text-stone-500 dark:bg-stone-900 dark:text-stone-400"
                      : "text-chord bg-amber-100/70 dark:bg-amber-500/10"
                  }`}
                  title={formatGigDate(setlist.gig_date)}
                >
                  <span className="text-[11px] font-semibold">
                    {date.toLocaleDateString(undefined, { month: "short" })}
                  </span>
                  <span className="mt-0.5 text-lg font-bold">{date.getDate()}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-semibold">{setlist.name}</span>
                  <span className="block truncate text-stone-500 dark:text-stone-400">
                    {when === "Played" ? formatGigDate(setlist.gig_date) : when},{" "}
                    {count === 1 ? "1 song" : `${count} songs`}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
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
