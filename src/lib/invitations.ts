// Gig invitations: a setlist shared with you opens once you accept it. Until then
// my_gig_invitations() gives just enough to decide: the gig's name and date, and
// who invited you. gig_members() lists who's playing a gig (owner and everyone who
// accepted). my_gig_departures() tells an owner who left one of their gigs after
// accepting. Before the gig_invitations migration has run these fail, and there's
// simply nothing to show.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { GigDeparture, GigInvitation } from "./database.types";
import { entriesKey, setlistsKey, type Setlist } from "./setlists";
import { sharesKey } from "./shares";
import { songsKey } from "./songs";
import { supabase } from "./supabase";

export const invitationsKey = ["gig_invitations"] as const;
export const departuresKey = ["gig_departures"] as const;
export const gigMembersKey = (setlistId: string) => ["gig_members", setlistId] as const;

export function useGigInvitations() {
  return useQuery({
    queryKey: invitationsKey,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_gig_invitations");
      if (error) throw error;
      return data;
    },
    // Invitations arrive while the app is open; look now and then.
    refetchInterval: 60_000,
  });
}

/** Bandmates who left one of your gigs after accepting, newest first. */
export function useGigDepartures() {
  return useQuery({
    queryKey: departuresKey,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_gig_departures");
      if (error) throw error;
      return data;
    },
    refetchInterval: 60_000,
  });
}

/** Clears a "left the gig" note. */
export function useDismissDeparture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (departure: GigDeparture) => {
      const { error } = await supabase.from("gig_departures").delete().eq("id", departure.id);
      if (error) throw new Error(`Couldn't dismiss it: ${error.message}`);
    },
    onMutate: (departure) =>
      queryClient.setQueryData<GigDeparture[]>(departuresKey, (list = []) =>
        list.filter((d) => d.id !== departure.id),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: departuresKey }),
  });
}

/** Who's playing a gig: its owner first, then everyone who accepted. */
export function useGigMembers(setlistId: string | undefined) {
  return useQuery({
    queryKey: gigMembersKey(setlistId ?? ""),
    enabled: Boolean(setlistId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("gig_members", { setlist: setlistId! });
      if (error) throw error;
      return data;
    },
  });
}

/** Accepts or declines. Accepting brings the setlist and its songs onto this device. */
export function useAnswerInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      invitation,
      answer,
    }: {
      invitation: GigInvitation;
      answer: "accepted" | "declined";
    }) => {
      const { error } = await supabase
        .from("setlist_shares")
        .update({
          status: answer,
          ...(answer === "accepted" && { seen_at: new Date().toISOString() }),
        })
        .eq("id", invitation.share_id);
      if (error)
        throw new Error(
          `Couldn't ${answer === "accepted" ? "accept" : "decline"} it: ${error.message}`,
        );
    },
    onMutate: ({ invitation }) =>
      queryClient.setQueryData<GigInvitation[]>(invitationsKey, (list = []) =>
        list.filter((i) => i.share_id !== invitation.share_id),
      ),
    onError: () => queryClient.invalidateQueries({ queryKey: invitationsKey }),
    onSuccess: (_, { invitation, answer }) => {
      void queryClient.invalidateQueries({ queryKey: sharesKey });
      if (answer !== "accepted") return;
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: setlistsKey }),
        queryClient.invalidateQueries({ queryKey: entriesKey }),
        queryClient.invalidateQueries({ queryKey: songsKey }),
        queryClient.invalidateQueries({ queryKey: gigMembersKey(invitation.setlist_id) }),
      ]);
    },
  });
}

/**
 * The other gigs you're on that day: your own setlists and the ones you accepted,
 * left out when archived.
 */
export function gigsOnSameDay(
  invitation: Pick<GigInvitation, "setlist_id" | "gig_date">,
  setlists: Setlist[] | undefined,
): Setlist[] {
  return (setlists ?? []).filter(
    (s) => s.gig_date === invitation.gig_date && s.id !== invitation.setlist_id && !s.archived_at,
  );
}

/** "Ana", "Ana and Rui", "Ana, Rui and Inês", "Ana, Rui and 3 others". */
export function namesList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
}
