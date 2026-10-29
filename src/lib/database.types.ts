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
  /** A YouTube link to rehearse along with; empty when there's none. */
  youtube_url: string;
  /** The instrument that starts the song alone (see lib/intro); empty for the whole band. */
  intro: string;
  /** What happens after the intro, e.g. "Band joins at the chorus". */
  intro_note: string;
  created_at: string;
  updated_at: string;
};

export type SetlistRow = {
  id: string;
  user_id: string;
  name: string;
  gig_date: string;
  created_at: string;
  updated_at: string;
};

export type SetlistSongRow = {
  id: string;
  setlist_id: string;
  song_id: string;
  user_id: string;
  position: number;
  created_at: string;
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
        | "youtube_url"
        | "intro"
        | "intro_note"
      >;
      setlists: Table<SetlistRow>;
      setlist_songs: Table<SetlistSongRow>;
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
