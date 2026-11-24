import { Check, Search, UserPlus, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";

import { HeaderBack } from "@/components/AppHeader";
import { useAuth } from "@/components/AuthProvider";
import { Avatar } from "@/components/Avatar";
import { useConfirm } from "@/components/ConfirmDialog";
import { field } from "@/components/ui";
import {
  personName,
  useAcceptBandmate,
  useAskBandmate,
  useBandmates,
  useEndBandmate,
  useSearchPeople,
  type Person,
} from "@/lib/bandmates";

const smallPrimary =
  "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-amber-500 px-3 text-sm font-semibold text-stone-950 hover:bg-amber-400 disabled:opacity-60";
const smallQuiet =
  "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-60 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100";

/**
 * /bandmates: find people by name and ask them to be bandmates, answer requests,
 * and see who you can share with in a tap.
 */
export function BandmatesPage() {
  const { user, profile } = useAuth();
  const me = user?.id;
  const { bandmates, incoming, outgoing, status, isPending } = useBandmates(me);
  const ask = useAskBandmate();
  const accept = useAcceptBandmate();
  const end = useEndBandmate(me);
  const { confirm, dialog } = useConfirm();
  const [query, setQuery] = useState("");
  const typed = useDebounced(query, 250);
  const search = useSearchPeople(typed);
  const searching = query.trim().length >= 2;

  const remove = async (person: Person) => {
    const name = personName(person);
    const confirmed = await confirm({
      title: `Remove ${name}?`,
      message:
        "You won't be bandmates any more. Songs and setlists already shared between you stay shared.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (confirmed) end.mutate(person.id);
  };

  const actionFor = (person: Person): ReactNode => {
    switch (status.get(person.id)) {
      case "bandmate":
        return (
          <span className="flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            <Check className="size-4" aria-hidden /> Bandmate
          </span>
        );
      case "incoming":
        return (
          <button type="button" className={smallPrimary} onClick={() => accept.mutate(person.id)}>
            Accept
          </button>
        );
      case "outgoing":
        return (
          <button type="button" className={smallQuiet} onClick={() => end.mutate(person.id)}>
            Requested · Cancel
          </button>
        );
      default:
        return (
          <button
            type="button"
            className={smallPrimary}
            onClick={() => ask.mutate(person.id)}
            disabled={ask.isPending && ask.variables === person.id}
          >
            <UserPlus className="size-4" aria-hidden /> Add
          </button>
        );
    }
  };

  const error = (ask.error ?? accept.error ?? end.error)?.message;

  return (
    <main className="mx-auto max-w-xl px-5 pt-6 pb-16">
      <HeaderBack to="/" label="Home" />
      <h1 className="text-2xl font-bold">Bandmates</h1>
      <p className="mt-1 text-stone-500 dark:text-stone-400">
        Share songs with bandmates by picking their name. Anyone you share with by email becomes a
        bandmate too.
      </p>

      {profile?.needsName && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <Link to="/profile" className="font-semibold underline underline-offset-2">
            Add your name
          </Link>{" "}
          so bandmates can find you.
        </p>
      )}

      <label className="relative mt-5 block">
        <span className="sr-only">Find people by name</span>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-stone-400"
          aria-hidden
        />
        <input
          className={`${field} pl-10`}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find people by name"
          autoComplete="off"
          enterKeyHint="search"
        />
      </label>

      {error && <p className="mt-2 text-red-600 dark:text-red-400">{error}</p>}

      {searching ? (
        <Section title="People">
          {search.isError ? (
            <Empty>Searching needs a connection. Try again when you're online.</Empty>
          ) : search.data?.length ? (
            search.data.map((person) => (
              <PersonRow key={person.id} person={person}>
                {actionFor(person)}
              </PersonRow>
            ))
          ) : (
            <Empty>
              {search.isFetching || typed !== query ? "Searching…" : "No one by that name."}
            </Empty>
          )}
        </Section>
      ) : (
        <>
          {incoming.length > 0 && (
            <Section title="Asking to be your bandmate">
              {incoming.map((person) => (
                <PersonRow key={person.id} person={person}>
                  <button
                    type="button"
                    className={smallPrimary}
                    onClick={() => accept.mutate(person.id)}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className={smallQuiet}
                    onClick={() => end.mutate(person.id)}
                    aria-label={`Decline ${personName(person)}`}
                  >
                    Decline
                  </button>
                </PersonRow>
              ))}
            </Section>
          )}

          <Section title="Your bandmates">
            {bandmates.length ? (
              bandmates.map((person) => (
                <PersonRow key={person.id} person={person}>
                  <button
                    type="button"
                    className={smallQuiet}
                    onClick={() => void remove(person)}
                    aria-label={`Remove ${personName(person)}`}
                  >
                    Remove
                  </button>
                </PersonRow>
              ))
            ) : (
              <Empty>
                {isPending ? "Loading…" : "No bandmates yet. Find people by name above."}
              </Empty>
            )}
          </Section>

          {outgoing.length > 0 && (
            <Section title="Waiting for them">
              {outgoing.map((person) => (
                <PersonRow key={person.id} person={person}>
                  <button
                    type="button"
                    className={smallQuiet}
                    onClick={() => end.mutate(person.id)}
                    aria-label={`Cancel the request to ${personName(person)}`}
                  >
                    <X className="size-4" aria-hidden /> Cancel
                  </button>
                </PersonRow>
              ))}
            </Section>
          )}
        </>
      )}
      {dialog}
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400">{title}</h2>
      <ul className="mt-1">{children}</ul>
    </section>
  );
}

function PersonRow({ person, children }: { person: Person; children: ReactNode }) {
  const name = personName(person, "Someone");
  return (
    <li className="flex items-center gap-3 py-2">
      <Avatar src={person.avatar_url} name={name} className="size-10 text-base" />
      <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
      <span className="flex shrink-0 items-center gap-1">{children}</span>
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <li className="py-3 text-stone-500 dark:text-stone-400">{children}</li>;
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
