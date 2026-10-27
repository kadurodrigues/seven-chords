// Mirrors supabase/migrations. Keep in step when the schema changes.

type Table<Row, Insert> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Insert>;
  Relationships: [];
};

export interface SongRow {
  id: string;
  user_id: string;
  title: string;
  artist: string;
  key: string;
  capo: number;
  transpose: number;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface SetlistRow {
  id: string;
  user_id: string;
  name: string;
  gig_date: string;
  created_at: string;
  updated_at: string;
}

export interface SetlistSongRow {
  id: string;
  setlist_id: string;
  song_id: string;
  user_id: string;
  position: number;
  created_at: string;
}

type Generated = "id" | "user_id" | "created_at" | "updated_at";

export interface Database {
  public: {
    Tables: {
      songs: Table<SongRow, Omit<SongRow, Generated> & { id?: string }>;
      setlists: Table<SetlistRow, Omit<SetlistRow, Generated> & { id?: string }>;
      setlist_songs: Table<SetlistSongRow, Omit<SetlistSongRow, Generated> & { id?: string }>;
    };
    Views: Record<never, never>;
    Functions: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
}
