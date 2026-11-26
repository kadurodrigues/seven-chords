// Types for supabase/migrations, in the shape `supabase gen types typescript` emits.
// Keep in step when the schema changes. These are `type` aliases, not interfaces:
// supabase-js only accepts row types that are assignable to a plain record.

export type SongRow = {
  id: string;
  user_id: string;
  title: string;
  artist: string;
  key: string;
  /** Where the capo is when playing, chosen on the song screen. */
  capo: number;
  /** The capo the chords in `content` are written for (their shapes). */
  chart_capo: number;
  transpose: number;
  content: string;
  /**
   * The YouTube video(s) to rehearse along with: one, or a medley's played one after
   * another (see lib/youtube). Empty when there's none.
   */
  youtube_parts: YouTubePartRow[];
  /** The recording in the "song-audio" storage bucket; empty when there's none. */
  audio_path: string;
  /** Half steps from the recorded key that the audio plays in by default. */
  audio_transpose: number;
  /** Marks syncing the page to the recording (see lib/audioSync); empty when there are none. */
  audio_sync: { t: number; line: number }[];
  /**
   * Experimental Demucs stems in the song-audio bucket (htdemucs_6s: vocals, drums,
   * bass, guitar, piano, other). Empty object when none are attached.
   */
  audio_stems: Partial<Record<"vocals" | "drums" | "bass" | "guitar" | "piano" | "other", string>>;
  /** Beats per minute, for the click track; null when not set. */
  bpm: number | null;
  /** "4/4", "3/4", "2/4" or "6/8". */
  time_signature: string;
  /** Where a bar starts in the audio file, for the click to follow it; null: at 0. */
  click_beat: number | null;
  created_at: string;
  updated_at: string;
};

/** One video of a song's YouTube recording, as saved; times in seconds. */
export type YouTubePartRow = {
  url: string;
  /** Null: from the link's own start (its ?t=, else the beginning). */
  start: number | null;
  /** Null: to the end of the video; only the last part. */
  end: number | null;
  /** The song this part is, e.g. in a medley; may be empty. */
  name: string;
  /** A medley part's own tempo for the click; missing or null: the song's. */
  bpm?: number | null;
  /** Where a bar starts in the video, for the click; missing or null: at the part's start. */
  beat_one?: number | null;
};

export type SetlistRow = {
  id: string;
  user_id: string;
  name: string;
  gig_date: string;
  /** Set by the owner to move a played setlist into Archived; null otherwise. */
  archived_at: string | null;
  /** The owner's notes for the gig, read by everyone it's shared with; empty if none. */
  notes: string;
  created_at: string;
  updated_at: string;
};

export type SetlistSongRow = {
  id: string;
  setlist_id: string;
  song_id: string;
  user_id: string;
  position: number;
  /** Who leads this song at this gig; empty when not set. Set by the setlist's owner. */
  singer: string;
  /** The instrument that starts it alone at this gig (see lib/intro); empty for the whole band. */
  intro: string;
  created_at: string;
};

/**
 * A bandmate invited to a setlist (a gig). It opens for them once they accept.
 */
export type SetlistShareRow = {
  id: string;
  setlist_id: string;
  owner_id: string;
  /**
   * Only on an invitation sent by email before sharing went bandmates-only, while
   * it waits for that person to sign up (lower-case); null otherwise.
   */
  email: string | null;
  /** The owner's name as the bandmate sees it, copied when inviting. */
  owner_name: string;
  /** The bandmate's account; null only on an email invitation still waiting. */
  recipient_id: string | null;
  created_at: string;
  /** When the bandmate first opened it; null while it's new to them. */
  seen_at: string | null;
  /** Their answer; only "accepted" opens the setlist. Set by the person invited. */
  status: "pending" | "accepted" | "declined";
  /** When they answered; set by the database. */
  responded_at: string | null;
};

/** One of the app's admins (added by hand); see the app_admins migration. */
export type AppAdminRow = {
  user_id: string;
  created_at: string;
};

/** A single song shared with a bandmate. */
export type SongShareRow = {
  id: string;
  song_id: string;
  owner_id: string;
  /**
   * Only on an invitation sent by email before sharing went bandmates-only, while
   * it waits for that person to sign up (lower-case); null otherwise.
   */
  email: string | null;
  /** The owner's name as the bandmate sees it, copied when inviting. */
  owner_name: string;
  /** The bandmate's account; null only on an email invitation still waiting. */
  recipient_id: string | null;
  created_at: string;
  /** When the bandmate first opened it; null while it's new to them. */
  seen_at: string | null;
};

/** One of a person's own folders for organizing songs; private to them. */
export type SongFolderRow = {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
};

/** A song in a folder. A song can be in any number of folders. */
export type SongFolderItemRow = {
  folder_id: string;
  song_id: string;
  user_id: string;
  created_at: string;
};

/** A bandmate's own key and capo for a song shared with them. */
export type SongSettingsRow = {
  user_id: string;
  song_id: string;
  transpose: number;
  capo: number;
  updated_at: string;
};

/** One automatic stem separation (see supabase/functions). Written only by the server. */
export type StemJobRow = {
  id: string;
  song_id: string;
  user_id: string;
  status: "queued" | "running" | "saving" | "ready" | "error";
  /** Replicate's prediction id; empty until Replicate accepts the job. */
  replicate_id: string;
  /** The recording that was separated, to tell when stems are from an older one. */
  source_audio_path: string;
  /** Why it failed; empty otherwise. */
  error: string;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

/** A person's name as bandmates see it; made by the database when the account is. */
export type ProfileRow = {
  /** The account's id. */
  id: string;
  first_name: string;
  last_name: string;
  /** Google's picture; empty when there's none. */
  avatar_url: string;
  created_at: string;
  updated_at: string;
};

/**
 * Two bandmates, or a request between them: one row per pair, pending until the
 * person asked accepts. Deleting it declines, cancels or removes.
 */
export type BandmateRow = {
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
  created_at: string;
  /** Set by the database when accepted. */
  accepted_at: string | null;
};

/** A note for a gig's owner that someone who accepted left; dismissed by deleting. */
export type GigDepartureRow = {
  id: string;
  setlist_id: string;
  owner_id: string;
  /** Who left; null once their account is gone. */
  user_id: string | null;
  person_name: string;
  created_at: string;
};

/** What finding people by name returns: what a profile shows, never an email. */
export type PersonResult = Pick<ProfileRow, "id" | "first_name" | "last_name" | "avatar_url">;

/** An open invitation to a gig, with what's needed to answer it (my_gig_invitations). */
export type GigInvitation = {
  share_id: string;
  setlist_id: string;
  name: string;
  gig_date: string;
  owner_id: string;
  owner_name: string;
  owner_avatar: string;
  created_at: string;
};

/** A bandmate who accepted one of your gigs and then left it (my_gig_departures). */
export type GigDeparture = {
  id: string;
  setlist_id: string;
  name: string;
  gig_date: string;
  user_id: string | null;
  person_name: string;
  person_avatar: string;
  created_at: string;
};

/** Someone playing a gig: its owner, or a bandmate who accepted (gig_members). */
export type GigMember = Pick<ProfileRow, "first_name" | "last_name" | "avatar_url"> & {
  user_id: string;
  is_owner: boolean;
};

type Generated = "id" | "user_id" | "created_at" | "updated_at";

/** Required columns as in Row; columns with database defaults are optional. */
type Insert<Row, Defaults extends keyof Row> = Omit<Row, Generated | Defaults> &
  Partial<Pick<Row, Generated & keyof Row>> &
  Partial<Pick<Row, Defaults>>;

type Table<Row, Defaults extends keyof Row = never> = {
  Row: Row;
  Insert: Insert<Row, Defaults>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  __InternalSupabase: { PostgrestVersion: "13" };
  public: {
    Tables: {
      songs: Table<
        SongRow,
        | "artist"
        | "key"
        | "capo"
        | "chart_capo"
        | "transpose"
        | "content"
        | "youtube_parts"
        | "audio_path"
        | "audio_transpose"
        | "audio_sync"
        | "audio_stems"
        | "bpm"
        | "time_signature"
        | "click_beat"
      >;
      setlists: Table<SetlistRow, "archived_at" | "notes">;
      setlist_songs: Table<SetlistSongRow, "singer" | "intro">;
      setlist_shares: Table<
        SetlistShareRow,
        "owner_id" | "owner_name" | "email" | "seen_at" | "recipient_id" | "status" | "responded_at"
      >;
      app_admins: Table<AppAdminRow>;
      song_shares: Table<
        SongShareRow,
        "owner_id" | "owner_name" | "email" | "seen_at" | "recipient_id"
      >;
      song_folders: Table<SongFolderRow, "user_id">;
      song_folder_items: Table<SongFolderItemRow, "user_id">;
      song_settings: Table<SongSettingsRow, "transpose" | "capo">;
      bandmates: Table<BandmateRow, "requester_id" | "status" | "accepted_at">;
      gig_departures: Table<GigDepartureRow, "user_id" | "person_name">;
      profiles: Table<ProfileRow, "first_name" | "last_name" | "avatar_url">;
      stem_jobs: Table<StemJobRow, "status" | "replicate_id" | "error" | "finished_at">;
    };
    Views: { [_ in never]: never };
    Functions: {
      search_people: { Args: { query: string }; Returns: PersonResult[] };
      my_gig_invitations: { Args: Record<PropertyKey, never>; Returns: GigInvitation[] };
      gig_members: { Args: { setlist: string }; Returns: GigMember[] };
      my_gig_departures: { Args: Record<PropertyKey, never>; Returns: GigDeparture[] };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
