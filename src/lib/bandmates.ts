// Bandmates (public.bandmates): people found by name and added once, so sharing
// is picking a name instead of typing an email. A request is pending until the
// person asked accepts; deleting the row declines, cancels or removes. Sharing
// anything with someone makes you bandmates without asking (the database does it).
//
// Names come from the profiles you can read: your own, and those of people you're
// connected to (see the bandmates migration). Before that migration has run the
// queries fail, and there are simply no bandmates.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { BandmateRow, PersonResult, ProfileRow } from "./database.types";
import { fullName } from "./profiles";
import { songSharesKey } from "./songShares";
import { sharesKey } from "./shares";
import { supabase } from "./supabase";

export type Person = Pick<ProfileRow, "id" | "first_name" | "last_name" | "avatar_url">;

export const bandmatesKey = ["bandmates"] as const;
export const peopleKey = ["people"] as const;

export function useBandmateRows() {
  return useQuery({
    queryKey: bandmatesKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bandmates")
        .select("*")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

/** Every profile you can read, by id: yours and the people you're connected to. */
export function usePeople() {
  return useQuery({
    queryKey: peopleKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, first_name, last_name, avatar_url");
      if (error) throw error;
      return data;
    },
    // Saved on the device as a list; looked up by id.
    select: toMap,
  });
}

function toMap(people: Person[]): Map<string, Person> {
  return new Map(people.map((person) => [person.id, person]));
}

/** "Ana Silva", or a stand-in when their name isn't known (yet). */
export function personName(person: Person | undefined, fallback = "A bandmate"): string {
  return fullName(person) ?? fallback;
}

export interface Bandmates {
  /** Accepted, by name. */
  bandmates: Person[];
  /** Asking you, oldest first. */
  incoming: Person[];
  /** You asked, waiting for them. */
  outgoing: Person[];
  /** Where you stand with anyone, by their id. */
  status: Map<string, "bandmate" | "incoming" | "outgoing">;
}

/** Sorts the pairs you're in into bandmates and requests each way. */
export function groupBandmates(
  rows: BandmateRow[] | undefined,
  people: Map<string, Person> | undefined,
  me: string | undefined,
): Bandmates {
  const result: Bandmates = { bandmates: [], incoming: [], outgoing: [], status: new Map() };
  if (!rows || !me) return result;
  for (const row of rows) {
    const otherId = row.requester_id === me ? row.addressee_id : row.requester_id;
    const person = people?.get(otherId) ?? {
      id: otherId,
      first_name: "",
      last_name: "",
      avatar_url: "",
    };
    const kind =
      row.status === "accepted" ? "bandmate" : row.requester_id === me ? "outgoing" : "incoming";
    result.status.set(otherId, kind);
    (kind === "bandmate"
      ? result.bandmates
      : kind === "incoming"
        ? result.incoming
        : result.outgoing
    ).push(person);
  }
  result.bandmates.sort((a, b) => personName(a).localeCompare(personName(b)));
  return result;
}

export function useBandmates(me: string | undefined): Bandmates & { isPending: boolean } {
  const rows = useBandmateRows();
  const people = usePeople();
  return { ...groupBandmates(rows.data, people.data, me), isPending: rows.isPending };
}

/** People whose name has `query` in it (two letters or more); never an email. */
export function useSearchPeople(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ["search_people", q.toLowerCase()],
    enabled: q.length >= 2,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    // Only online: a search can't be answered from what's saved on the device.
    networkMode: "online",
    queryFn: async (): Promise<PersonResult[]> => {
      const { data, error } = await supabase.rpc("search_people", { query: q });
      if (error) throw error;
      return data;
    },
  });
}

/** Refetched after any change: who you can see depends on who you're connected to. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: bandmatesKey }),
      queryClient.invalidateQueries({ queryKey: peopleKey }),
    ]);
}

/** Asks someone found by name to be your bandmate. */
export function useAskBandmate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (personId: string) => {
      const { error } = await supabase.from("bandmates").insert({ addressee_id: personId });
      // 23505: a request between you already exists, maybe from them; the refresh shows it.
      if (error && error.code !== "23505")
        throw new Error(`Couldn't send the request: ${error.message}`);
    },
    onSettled: refresh,
  });
}

export function useAcceptBandmate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (personId: string) => {
      const { error } = await supabase
        .from("bandmates")
        .update({ status: "accepted" })
        .eq("requester_id", personId);
      if (error) throw new Error(`Couldn't accept: ${error.message}`);
    },
    onSettled: refresh,
  });
}

/** Declines their request, cancels yours, or stops being bandmates. */
export function useEndBandmate(me: string | undefined) {
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (personId: string) => {
      const { error } = await supabase
        .from("bandmates")
        .delete()
        .or(
          `and(requester_id.eq.${me},addressee_id.eq.${personId}),and(requester_id.eq.${personId},addressee_id.eq.${me})`,
        );
      if (error) throw new Error(`Couldn't do that: ${error.message}`);
    },
    onMutate: (personId) =>
      queryClient.setQueryData<BandmateRow[]>(bandmatesKey, (rows = []) =>
        rows.filter((r) => r.requester_id !== personId && r.addressee_id !== personId),
      ),
    onSettled: refresh,
  });
}

/**
 * A bandmate's email, to share with them by name. Shares are still matched by
 * email; the database only gives it out to an accepted bandmate.
 */
export async function bandmateEmail(personId: string): Promise<string> {
  const { data, error } = await supabase.rpc("bandmate_email", { bandmate: personId });
  if (error) throw new Error(`Couldn't share it: ${error.message}`);
  if (!data) throw new Error("You can only share by name with an accepted bandmate.");
  return data;
}

/** After sharing: the new recipient's name may have become readable. */
export function useRefreshAfterShare() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: peopleKey });
    void queryClient.invalidateQueries({ queryKey: bandmatesKey });
    void queryClient.invalidateQueries({ queryKey: sharesKey });
    void queryClient.invalidateQueries({ queryKey: songSharesKey });
  };
}
