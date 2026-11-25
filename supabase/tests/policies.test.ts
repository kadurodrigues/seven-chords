// Applies every migration to an in-memory Postgres (PGlite) and checks the
// row-level security policies by acting as two different signed-in users.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";

const MIGRATIONS = join(import.meta.dirname, "..", "migrations");
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
/** Signed in, but nothing is shared with them. */
const C = "00000000-0000-0000-0000-00000000000c";
/** The email in each user's sign-in token; B's has capitals, as Google may send. */
const EMAILS: Record<string, string> = {
  [A]: "owner@example.com",
  [B]: "Band@Example.com",
  [C]: "stranger@example.com",
};
const SONG_A = "11111111-1111-1111-1111-111111111111";
const SONG_B = "22222222-2222-2222-2222-222222222222";
const SETLIST_A = "33333333-3333-3333-3333-333333333333";

const db = new PGlite();

/** Stand-ins for the parts of Supabase the migrations rely on. */
const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role supabase_auth_admin nologin;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (
    id uuid primary key, raw_user_meta_data jsonb, email text, email_confirmed_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object(
      'sub', current_setting('request.jwt.claim.sub', true),
      'email', current_setting('request.jwt.claim.email', true)
    )
  $$;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create schema storage;
  grant usage on schema storage to anon, authenticated;
  create table storage.buckets (
    id text primary key, name text not null, public boolean not null default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid default auth.uid()
  );
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to anon, authenticated;
  -- As Supabase defines it: the folders in an object's path, without the file name.
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  grant execute on function storage.foldername(text) to anon, authenticated;
  -- A signed up with Google before profiles existed; B and C with a password.
  insert into auth.users values
    ('${A}', '{"full_name": "Ana Maria Silva", "avatar_url": "https://example.com/a.png"}',
      'owner@example.com', now()),
    ('${B}', '{}', 'band@example.com', now()),
    ('${C}', null, 'stranger@example.com', now());
`;

/** Run `sql` as a role, signed in as `user` (or signed out). */
async function as(user: string | null, sql: string, params: unknown[] = []) {
  const role = user ? "authenticated" : "anon";
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  await db.query("select set_config('request.jwt.claim.email', $1, false)", [
    (user && EMAILS[user]) ?? "",
  ]);
  await db.exec(`set role ${role}`);
  try {
    return await db.query<Record<string, unknown>>(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

/** Makes two users accepted bandmates, as sharing with someone needs. */
async function befriend(a: string, b: string) {
  await db.query(
    "insert into public.bandmates (requester_id, addressee_id, status, accepted_at) values ($1, $2, 'accepted', now()) on conflict do nothing",
    [a, b],
  );
}

beforeAll(async () => {
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  await as(A, "insert into public.songs (id, title) values ($1, 'Song A')", [SONG_A]);
  await as(B, "insert into public.songs (id, title) values ($1, 'Song B')", [SONG_B]);
  await as(A, "insert into public.setlists (id, name, gig_date) values ($1, 'Gig', '2026-11-20')", [
    SETLIST_A,
  ]);
  // Sharing is between bandmates; C stays a stranger.
  await befriend(A, B);
});

describe("songs", () => {
  test("a user's rows default to their own id and are hidden from others", async () => {
    expect((await as(A, "select title, user_id from public.songs")).rows).toEqual([
      { title: "Song A", user_id: A },
    ]);
    expect((await as(B, "select title from public.songs")).rows).toEqual([{ title: "Song B" }]);
  });

  test("signed-out visitors can't read anything", async () => {
    await expect(as(null, "select * from public.songs")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select * from public.setlists")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select * from public.setlist_songs")).rejects.toThrow(
      /permission denied/,
    );
  });

  test("no one can write rows for, or hand rows to, another user", async () => {
    await expect(
      as(B, "insert into public.songs (user_id, title) values ($1, 'x')", [A]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(A, "update public.songs set user_id = $1 where id = $2", [B, SONG_A]),
    ).rejects.toThrow(/row-level security/);
  });

  test("another user's updates and deletes touch nothing", async () => {
    await as(B, "update public.songs set title = 'hacked' where id = $1", [SONG_A]);
    await as(B, "delete from public.songs where id = $1", [SONG_A]);
    expect((await as(A, "select title from public.songs")).rows).toEqual([{ title: "Song A" }]);
  });

  test("rejects blank titles and out-of-range capo", async () => {
    await expect(as(A, "insert into public.songs (title) values ('  ')")).rejects.toThrow(
      /check constraint/,
    );
    await expect(as(A, "insert into public.songs (title, capo) values ('x', 13)")).rejects.toThrow(
      /check constraint/,
    );
  });

  test("a medley's YouTube parts are a list of at most 10", async () => {
    const part = { url: "https://youtu.be/aaaaaaaaaaa", start: null, end: 272, name: "One" };
    await as(A, "update public.songs set youtube_parts = $1 where id = $2", [
      JSON.stringify([part, { ...part, end: null }]),
      SONG_A,
    ]);
    expect(
      (await as(A, "select jsonb_array_length(youtube_parts) as n from public.songs")).rows,
    ).toEqual([{ n: 2 }]);
    await expect(
      as(A, "update public.songs set youtube_parts = $1 where id = $2", [
        JSON.stringify(part),
        SONG_A,
      ]),
    ).rejects.toThrow(/check constraint/);
    await expect(
      as(A, "update public.songs set youtube_parts = $1 where id = $2", [
        JSON.stringify(Array(11).fill(part)),
        SONG_A,
      ]),
    ).rejects.toThrow(/check constraint/);
    await as(A, "update public.songs set youtube_parts = '[]' where id = $1", [SONG_A]);
  });
});

describe("setlist songs", () => {
  test("can link the user's own song into the user's own setlist", async () => {
    await as(
      A,
      "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 1)",
      [SETLIST_A, SONG_A],
    );
    expect((await as(A, "select song_id from public.setlist_songs")).rows).toEqual([
      { song_id: SONG_A },
    ]);
    expect((await as(B, "select * from public.setlist_songs")).rows).toEqual([]);
  });

  test("can't put another user's song into a setlist", async () => {
    await expect(
      as(A, "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 2)", [
        SETLIST_A,
        SONG_B,
      ]),
    ).rejects.toThrow(/row-level security/);
  });

  test("can't add songs to another user's setlist", async () => {
    await expect(
      as(B, "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 1)", [
        SETLIST_A,
        SONG_B,
      ]),
    ).rejects.toThrow(/row-level security/);
  });

  test("deleting a song removes it from setlists", async () => {
    await as(A, "delete from public.songs where id = $1", [SONG_A]);
    expect((await as(A, "select * from public.setlist_songs")).rows).toEqual([]);
  });
});

describe("sharing a setlist", () => {
  const SONG = "44444444-4444-4444-4444-444444444444";
  const PRIVATE = "55555555-5555-5555-5555-555555555555";
  const GIG = "66666666-6666-6666-6666-666666666666";
  const OTHER = "77777777-7777-7777-7777-777777777777";
  const rows = async (user: string, sql: string, params: unknown[] = []) =>
    (await as(user, sql, params)).rows;

  beforeAll(async () => {
    await as(A, "insert into public.songs (id, title, capo) values ($1, 'In the set', 2)", [SONG]);
    await as(A, "insert into public.songs (id, title) values ($1, 'Private')", [PRIVATE]);
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Gig', '2099-11-01')",
      [GIG],
    );
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Other', '2099-11-02')",
      [OTHER],
    );
    await as(
      A,
      "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 1)",
      [GIG, SONG],
    );
    await as(
      A,
      "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 1)",
      [OTHER, PRIVATE],
    );
  });

  test("nothing is shared until the owner invites", async () => {
    expect(await rows(B, "select title from public.songs where user_id <> $1", [B])).toEqual([]);
    expect(await rows(B, "select * from public.setlists where user_id = $1", [A])).toEqual([]);
  });

  test("only the owner invites, only a bandmate, by account and never by email", async () => {
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, recipient_id, owner_name) values ($1, $2, 'Ana')",
      [GIG, B],
    );
    expect(
      await rows(A, "select email, recipient_id from public.setlist_shares where setlist_id = $1", [
        GIG,
      ]),
    ).toEqual([{ email: null, recipient_id: B }]);
    // An email, as an older version of the app sends, finds the account and isn't kept.
    await as(A, "insert into public.setlist_shares (setlist_id, email) values ($1, $2)", [
      OTHER,
      "Band@Example.com",
    ]);
    expect(
      await rows(A, "select email, recipient_id from public.setlist_shares where setlist_id = $1", [
        OTHER,
      ]),
    ).toEqual([{ email: null, recipient_id: B }]);
    await as(A, "delete from public.setlist_shares where setlist_id = $1", [OTHER]);
    // Not a stranger, nor someone not on the app.
    await expect(
      as(A, "insert into public.setlist_shares (setlist_id, recipient_id) values ($1, $2)", [
        OTHER,
        C,
      ]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(
        A,
        "insert into public.setlist_shares (setlist_id, email) values ($1, 'nobody@example.com')",
        [OTHER],
      ),
    ).rejects.toThrow(/row-level security/);
    for (const user of [B, C])
      await expect(
        as(user, "insert into public.setlist_shares (setlist_id, recipient_id) values ($1, $2)", [
          GIG,
          C,
        ]),
      ).rejects.toThrow(/row-level security/);
  });

  test("until they accept, the bandmate sees the invite and nothing else", async () => {
    expect(await rows(B, "select status from public.setlist_shares")).toEqual([
      { status: "pending" },
    ]);
    expect(await rows(B, "select name from public.setlists where user_id = $1", [A])).toEqual([]);
    expect(
      await rows(B, "select song_id from public.setlist_songs where user_id = $1", [A]),
    ).toEqual([]);
    expect(await rows(B, "select title from public.songs where user_id = $1", [A])).toEqual([]);
    await as(B, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      GIG,
    ]);
  });

  test("the bandmate reads the setlist, its order and its songs, and nothing else", async () => {
    expect(await rows(B, "select owner_name, seen_at from public.setlist_shares")).toEqual([
      { owner_name: "Ana", seen_at: null },
    ]);
    expect(await rows(B, "select name from public.setlists where user_id = $1", [A])).toEqual([
      { name: "Gig" },
    ]);
    expect(
      await rows(B, "select song_id from public.setlist_songs where user_id = $1", [A]),
    ).toEqual([{ song_id: SONG }]);
    expect(await rows(B, "select title from public.songs where user_id = $1", [A])).toEqual([
      { title: "In the set" },
    ]);
  });

  test("someone else sees none of it", async () => {
    expect(await rows(C, "select * from public.setlist_shares")).toEqual([]);
    expect(await rows(C, "select * from public.setlists")).toEqual([]);
    expect(await rows(C, "select * from public.songs")).toEqual([]);
  });

  test("the bandmate can't change the setlist or its songs", async () => {
    await as(B, "update public.songs set title = 'hacked' where id = $1", [SONG]);
    await as(B, "update public.setlists set name = 'hacked' where id = $1", [GIG]);
    await as(B, "update public.setlist_songs set position = 9 where setlist_id = $1", [GIG]);
    await as(B, "delete from public.setlist_songs where setlist_id = $1", [GIG]);
    expect(await rows(A, "select title from public.songs where id = $1", [SONG])).toEqual([
      { title: "In the set" },
    ]);
    expect(await rows(A, "select name from public.setlists where id = $1", [GIG])).toEqual([
      { name: "Gig" },
    ]);
    expect(
      await rows(A, "select position from public.setlist_songs where setlist_id = $1", [GIG]),
    ).toEqual([{ position: 1 }]);
  });

  test("the bandmate can mark it seen, but not move the invite", async () => {
    await as(B, "update public.setlist_shares set seen_at = now()");
    expect(await rows(B, "select seen_at is not null as seen from public.setlist_shares")).toEqual([
      { seen: true },
    ]);
    await expect(as(B, "update public.setlist_shares set email = $1", [EMAILS[C]])).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(B, "update public.setlist_shares set recipient_id = $1", [C])).rejects.toThrow(
      /permission denied/,
    );
  });

  test("each person's key and capo are their own", async () => {
    await as(
      B,
      `insert into public.song_settings (user_id, song_id, transpose, capo) values ($1, $2, 2, 0)
       on conflict (user_id, song_id) do update set transpose = excluded.transpose, capo = excluded.capo`,
      [B, SONG],
    );
    expect(await rows(A, "select capo, transpose from public.songs where id = $1", [SONG])).toEqual(
      [{ capo: 2, transpose: 0 }],
    );
    expect(await rows(A, "select * from public.song_settings")).toEqual([]);
    await expect(
      as(B, "insert into public.song_settings (user_id, song_id) values ($1, $2)", [A, SONG]),
    ).rejects.toThrow(/row-level security/);
  });

  test("the bandmate can leave, and loses access", async () => {
    await as(B, "delete from public.setlist_shares where setlist_id = $1", [GIG]);
    expect(await rows(B, "select * from public.setlists where user_id = $1", [A])).toEqual([]);
    expect(await rows(B, "select * from public.songs where user_id = $1", [A])).toEqual([]);
  });

  test("deleting the setlist ends its shares", async () => {
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
      [GIG],
    );
    await as(A, "delete from public.setlists where id = $1", [GIG]);
    expect(await rows(B, "select * from public.setlist_shares")).toEqual([]);
    expect(await rows(B, "select * from public.songs where user_id = $1", [A])).toEqual([]);
  });

  test("signed-out visitors get nothing", async () => {
    await expect(as(null, "select * from public.setlist_shares")).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(null, "select * from public.song_settings")).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("invite-only sign-up", () => {
  const GIG = "88888888-8888-8888-8888-888888888888";
  const signUp = async (email: string | null, role = "supabase_auth_admin") => {
    const event = JSON.stringify({ user: { email } });
    await db.exec(`set role ${role}`);
    try {
      return (
        await db.query<{ result: { error?: { http_code: number; message: string } } }>(
          "select public.hook_invite_only_signup($1::jsonb) as result",
          [event],
        )
      ).rows[0].result;
    } finally {
      await db.exec("reset role");
    }
  };

  beforeAll(async () => {
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Invites', '2099-12-01')",
      [GIG],
    );
    // Sent by email before sharing went bandmates-only, still waiting for its sign-up.
    await db.query(
      "insert into public.setlist_shares (setlist_id, owner_id, email) values ($1, $2, 'new@outlook.com')",
      [GIG, A],
    );
  });

  test("lets an invited email sign up, whatever its capitals", async () => {
    expect(await signUp("new@outlook.com")).toEqual({});
    expect(await signUp(" New@Outlook.com ")).toEqual({});
  });

  test("turns away anyone else, with a reason", async () => {
    for (const email of ["stranger@example.com", "", null]) {
      const result = await signUp(email);
      expect(result.error?.http_code).toBe(403);
      expect(result.error?.message).toMatch(/hasn't been invited/);
    }
  });

  test("signed-in and signed-out users can't ask who's invited", async () => {
    await expect(signUp("new@outlook.com", "authenticated")).rejects.toThrow(/permission denied/);
    await expect(signUp("new@outlook.com", "anon")).rejects.toThrow(/permission denied/);
  });
});

describe("song audio stems", () => {
  test("audio_stems accepts the six htdemucs_6s stem paths and rejects others", async () => {
    const id = "99999999-9999-9999-9999-999999999990";
    await as(A, "insert into public.songs (id, title) values ($1, 'Stems')", [id]);
    await as(
      A,
      `update public.songs set audio_stems = '{"vocals":"a/v.mp3","guitar":"a/g.mp3"}'::jsonb where id = $1`,
      [id],
    );
    await as(
      A,
      `update public.songs set audio_stems = '{"piano":"a/p.mp3","other":"a/o.mp3"}'::jsonb where id = $1`,
      [id],
    );
    await expect(
      as(A, `update public.songs set audio_stems = '{"synth":"a/s.mp3"}'::jsonb where id = $1`, [
        id,
      ]),
    ).rejects.toThrow(/audio_stems|check/i);
    await expect(
      as(A, `update public.songs set audio_stems = '{"vocals":""}'::jsonb where id = $1`, [id]),
    ).rejects.toThrow(/audio_stems|check/i);
  });
});

describe("song audio", () => {
  const SONG = "99999999-9999-9999-9999-999999999991";
  const GIG = "99999999-9999-9999-9999-999999999992";
  const path = (owner: string, song: string) => `${owner}/${song}/take.mp3`;
  const upload = (user: string, name: string) =>
    as(user, "insert into storage.objects (bucket_id, name) values ('song-audio', $1)", [name]);
  const visible = async (user: string) =>
    (await as(user, "select name from storage.objects order by name")).rows;

  beforeAll(async () => {
    await as(A, "insert into public.songs (id, title) values ($1, 'With audio')", [SONG]);
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Audio gig', '2099-12-05')",
      [GIG],
    );
    await as(
      A,
      "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 1)",
      [GIG, SONG],
    );
  });

  test("the bucket is private and takes MP3 and M4A only", async () => {
    expect((await db.query("select public, allowed_mime_types from storage.buckets")).rows).toEqual(
      [{ public: false, allowed_mime_types: ["audio/mpeg", "audio/mp4"] }],
    );
  });

  test("the owner uploads into their own song's folder only", async () => {
    await upload(A, path(A, SONG));
    await expect(upload(B, path(B, SONG))).rejects.toThrow(/row-level security/);
    await expect(upload(B, path(A, SONG))).rejects.toThrow(/row-level security/);
    await expect(upload(A, `${A}/not-a-song/take.mp3`)).rejects.toThrow(/row-level security/);
    await expect(upload(A, "take.mp3")).rejects.toThrow(/row-level security/);
  });

  test("only the owner hears it until the song is shared", async () => {
    expect(await visible(A)).toEqual([{ name: path(A, SONG) }]);
    expect(await visible(B)).toEqual([]);
    expect(await visible(C)).toEqual([]);
  });

  test("a bandmate hears a shared song's audio but can't remove it", async () => {
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
      [GIG],
    );
    await as(B, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      GIG,
    ]);
    expect(await visible(B)).toEqual([{ name: path(A, SONG) }]);
    expect(await visible(C)).toEqual([]);
    await as(B, "delete from storage.objects");
    expect(await visible(A)).toEqual([{ name: path(A, SONG) }]);
  });

  test("the owner can remove it, even after the song is gone", async () => {
    await as(A, "delete from public.songs where id = $1", [SONG]);
    expect(await visible(B)).toEqual([]);
    await as(A, "delete from storage.objects where name = $1", [path(A, SONG)]);
    expect((await db.query("select name from storage.objects")).rows).toEqual([]);
  });

  test("signed-out visitors can't upload", async () => {
    await expect(upload(null as unknown as string, path(A, SONG))).rejects.toThrow(
      /row-level security/,
    );
  });
});

describe("stem jobs", () => {
  const SONG = "99999999-9999-9999-9999-999999999993";
  const job = (status: string) =>
    db.query(
      `insert into public.stem_jobs (song_id, user_id, status, source_audio_path)
       values ($1, $2, $3, 'a/take.mp3')`,
      [SONG, A, status],
    );

  beforeAll(async () => {
    await as(A, "insert into public.songs (id, title) values ($1, 'Separated')", [SONG]);
  });

  test("the owner reads their jobs; nobody else does", async () => {
    await job("ready");
    expect((await as(A, "select status from public.stem_jobs")).rows).toEqual([
      { status: "ready" },
    ]);
    expect((await as(B, "select status from public.stem_jobs")).rows).toEqual([]);
    await expect(as(null, "select * from public.stem_jobs")).rejects.toThrow(/permission denied/);
  });

  test("only the server writes jobs, so the app can't skip the daily limit", async () => {
    await expect(
      as(
        A,
        "insert into public.stem_jobs (song_id, user_id, source_audio_path) values ($1, $2, 'x')",
        [SONG, A],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(as(A, "update public.stem_jobs set status = 'error'")).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, "delete from public.stem_jobs")).rejects.toThrow(/permission denied/);
  });

  test("one separation in flight per song", async () => {
    await job("running");
    await expect(job("queued")).rejects.toThrow(/duplicate key|unique/);
    await db.query("update public.stem_jobs set status = 'error' where status = 'running'");
    await job("queued");
  });

  test("jobs go with their song", async () => {
    await as(A, "delete from public.songs where id = $1", [SONG]);
    expect((await db.query("select id from public.stem_jobs")).rows).toEqual([]);
  });
});

describe("sharing a single song", () => {
  const SONG = "aaaaaaaa-0000-0000-0000-000000000001";
  const PRIVATE = "aaaaaaaa-0000-0000-0000-000000000002";
  const audio = `${A}/${SONG}/take.mp3`;
  const stem = `${A}/${SONG}/stem-vocals-1.mp3`;
  const rows = async (user: string, sql: string, params: unknown[] = []) =>
    (await as(user, sql, params)).rows;
  const files = async (user: string) =>
    rows(user, "select name from storage.objects where name like $1 order by name", [
      `${A}/${SONG}/%`,
    ]);

  beforeAll(async () => {
    await as(
      A,
      `insert into public.songs (id, title, audio_path, audio_stems, audio_sync)
       values ($1, 'Shared alone', $2, jsonb_build_object('vocals', $3::text), '[{"t": 1, "line": 0}]')`,
      [SONG, audio, stem],
    );
    await as(A, "insert into public.songs (id, title) values ($1, 'Still private')", [PRIVATE]);
    for (const name of [audio, stem])
      await as(A, "insert into storage.objects (bucket_id, name) values ('song-audio', $1)", [
        name,
      ]);
  });

  test("nothing is shared until the owner invites", async () => {
    expect(await rows(B, "select * from public.songs where id = $1", [SONG])).toEqual([]);
    expect(await files(B)).toEqual([]);
  });

  test("only the owner shares a song, only with a bandmate, by account", async () => {
    await as(
      A,
      "insert into public.song_shares (song_id, recipient_id, owner_name) values ($1, $2, 'Ana')",
      [SONG, B],
    );
    expect(
      await rows(A, "select email from public.song_shares where song_id = $1", [SONG]),
    ).toEqual([{ email: null }]);
    await expect(
      as(A, "insert into public.song_shares (song_id, recipient_id) values ($1, $2)", [PRIVATE, C]),
    ).rejects.toThrow(/row-level security/);
    // Not someone else's song, even by its owner's id.
    await expect(
      as(B, "insert into public.song_shares (song_id, recipient_id) values ($1, $2)", [SONG, A]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(A, "insert into public.song_shares (song_id, recipient_id) values ($1, $2)", [SONG_B, B]),
    ).rejects.toThrow(/row-level security/);
  });

  test("the bandmate reads the song with its marks, recording and parts, and nothing else", async () => {
    expect(await rows(B, "select owner_name, seen_at from public.song_shares")).toEqual([
      { owner_name: "Ana", seen_at: null },
    ]);
    expect(
      await rows(B, "select title, audio_path, audio_sync from public.songs where user_id = $1", [
        A,
      ]),
    ).toEqual([{ title: "Shared alone", audio_path: audio, audio_sync: [{ t: 1, line: 0 }] }]);
    expect(await files(B)).toEqual([{ name: stem }, { name: audio }]);
    expect(await rows(C, "select * from public.song_shares")).toEqual([]);
    expect(await rows(C, "select * from public.songs where id = $1", [SONG])).toEqual([]);
    expect(await files(C)).toEqual([]);
  });

  test("the bandmate can't change the song, its files, or the invite", async () => {
    await as(B, "update public.songs set title = 'hacked', audio_sync = '[]' where id = $1", [
      SONG,
    ]);
    await as(B, "delete from storage.objects where name like $1", [`${A}/${SONG}/%`]);
    expect(await rows(A, "select title from public.songs where id = $1", [SONG])).toEqual([
      { title: "Shared alone" },
    ]);
    expect(await files(A)).toEqual([{ name: stem }, { name: audio }]);
    await expect(as(B, "update public.song_shares set song_id = $1", [PRIVATE])).rejects.toThrow(
      /permission denied/,
    );
    await as(B, "update public.song_shares set seen_at = now()");
    expect(await rows(B, "select seen_at is not null as seen from public.song_shares")).toEqual([
      { seen: true },
    ]);
  });

  test("the bandmate can leave, and loses access", async () => {
    await as(B, "delete from public.song_shares where song_id = $1", [SONG]);
    expect(await rows(B, "select * from public.songs where id = $1", [SONG])).toEqual([]);
    expect(await files(B)).toEqual([]);
  });

  test("deleting the song ends its shares", async () => {
    await as(A, "insert into public.song_shares (song_id, email) values ($1, 'band@example.com')", [
      SONG,
    ]);
    await as(A, "delete from public.songs where id = $1", [SONG]);
    expect(await rows(B, "select * from public.song_shares")).toEqual([]);
  });

  test("signed-out visitors get nothing", async () => {
    await expect(as(null, "select * from public.song_shares")).rejects.toThrow(/permission denied/);
  });
});

describe("app admins", () => {
  beforeAll(async () => {
    // Added by hand in the SQL editor, as the table owner.
    await db.query("insert into public.app_admins (user_id) values ($1)", [A]);
  });

  test("each user sees only whether they themselves are an admin", async () => {
    expect((await as(A, "select user_id from public.app_admins")).rows).toEqual([{ user_id: A }]);
    expect((await as(B, "select user_id from public.app_admins")).rows).toEqual([]);
  });

  test("no one makes themselves, or anyone else, an admin from the app", async () => {
    await expect(as(B, "insert into public.app_admins (user_id) values ($1)", [B])).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, "delete from public.app_admins")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select * from public.app_admins")).rejects.toThrow(/permission denied/);
  });
});

describe("past setlists", () => {
  const PLAYED = "bbbbbbbb-0000-0000-0000-000000000001";
  const rows = async (user: string, sql: string, params: unknown[] = []) =>
    (await as(user, sql, params)).rows;

  beforeAll(async () => {
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Played', current_date - 7)",
      [PLAYED],
    );
  });

  test("can't be shared once the gig is past", async () => {
    await expect(
      as(
        A,
        "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
        [PLAYED],
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test("yesterday's gig still can, as the database's today may be ahead of the owner's", async () => {
    await as(A, "update public.setlists set gig_date = current_date - 1 where id = $1", [PLAYED]);
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
      [PLAYED],
    );
    await as(A, "delete from public.setlist_shares where setlist_id = $1", [PLAYED]);
    await as(A, "update public.setlists set gig_date = current_date - 7 where id = $1", [PLAYED]);
  });

  test("the owner archives and unarchives; a bandmate can't", async () => {
    await as(A, "update public.setlists set archived_at = now() where id = $1", [PLAYED]);
    expect(
      await rows(
        A,
        "select archived_at is not null as archived from public.setlists where id = $1",
        [PLAYED],
      ),
    ).toEqual([{ archived: true }]);
    await as(B, "update public.setlists set archived_at = null where id = $1", [PLAYED]);
    expect(
      await rows(
        A,
        "select archived_at is not null as archived from public.setlists where id = $1",
        [PLAYED],
      ),
    ).toEqual([{ archived: true }]);
    await as(A, "update public.setlists set archived_at = null where id = $1", [PLAYED]);
  });
});

describe("setlist notes", () => {
  const NOTED = "cccccccc-0000-0000-0000-000000000001";

  beforeAll(async () => {
    await as(
      A,
      "insert into public.setlists (id, name, gig_date, notes) values ($1, 'Noted', '2099-01-01', 'Soundcheck 6pm')",
      [NOTED],
    );
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
      [NOTED],
    );
    await as(B, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      NOTED,
    ]);
  });

  test("a bandmate reads the notes but can't change them", async () => {
    expect((await as(B, "select notes from public.setlists where id = $1", [NOTED])).rows).toEqual([
      { notes: "Soundcheck 6pm" },
    ]);
    await as(B, "update public.setlists set notes = 'hacked' where id = $1", [NOTED]);
    expect((await as(A, "select notes from public.setlists where id = $1", [NOTED])).rows).toEqual([
      { notes: "Soundcheck 6pm" },
    ]);
  });

  test("notes have a length limit", async () => {
    await expect(
      as(A, "update public.setlists set notes = repeat('x', 2001) where id = $1", [NOTED]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("singer per setlist entry", () => {
  const SONG = "dddddddd-0000-0000-0000-000000000001";
  const GIG = "dddddddd-0000-0000-0000-000000000002";
  const ENTRY = "dddddddd-0000-0000-0000-000000000003";
  const singer = async (user: string) =>
    (await as(user, "select singer from public.setlist_songs where id = $1", [ENTRY])).rows;

  beforeAll(async () => {
    await as(A, "insert into public.songs (id, title) values ($1, 'Sung')", [SONG]);
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Singers', '2099-02-01')",
      [GIG],
    );
    await as(
      A,
      "insert into public.setlist_songs (id, setlist_id, song_id, position) values ($1, $2, $3, 1)",
      [ENTRY, GIG, SONG],
    );
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
      [GIG],
    );
    await as(B, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      GIG,
    ]);
  });

  test("songs have no singer of their own any more", async () => {
    await expect(as(A, "select singer from public.songs")).rejects.toThrow(/singer/);
  });

  test("the owner sets the singer for this gig; a bandmate reads it but can't change it", async () => {
    expect(await singer(A)).toEqual([{ singer: "" }]);
    await as(A, "update public.setlist_songs set singer = 'Ana' where id = $1", [ENTRY]);
    expect(await singer(B)).toEqual([{ singer: "Ana" }]);
    await as(B, "update public.setlist_songs set singer = 'hacked' where id = $1", [ENTRY]);
    expect(await singer(A)).toEqual([{ singer: "Ana" }]);
  });

  test("a singer's name has a length limit", async () => {
    await expect(
      as(A, "update public.setlist_songs set singer = repeat('x', 101) where id = $1", [ENTRY]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("song folders", () => {
  const MINE = "eeeeeeee-0000-0000-0000-000000000001";
  const SHARED = "eeeeeeee-0000-0000-0000-000000000002";
  const PRIVATE = "eeeeeeee-0000-0000-0000-000000000003";
  const FOLDER = "eeeeeeee-0000-0000-0000-000000000010";
  const rows = async (user: string, sql: string, params: unknown[] = []) =>
    (await as(user, sql, params)).rows;
  const add = (user: string, folder: string, song: string) =>
    as(user, "insert into public.song_folder_items (folder_id, song_id) values ($1, $2)", [
      folder,
      song,
    ]);

  beforeAll(async () => {
    await as(B, "insert into public.songs (id, title) values ($1, 'Mine')", [MINE]);
    await as(A, "insert into public.songs (id, title) values ($1, 'Shared with B')", [SHARED]);
    await as(A, "insert into public.songs (id, title) values ($1, 'Not shared')", [PRIVATE]);
    await as(A, "insert into public.song_shares (song_id, email) values ($1, 'band@example.com')", [
      SHARED,
    ]);
    await as(B, "insert into public.song_folders (id, name) values ($1, 'Worship')", [FOLDER]);
  });

  test("a folder name is one per person, whatever the capitals", async () => {
    await expect(
      as(B, "insert into public.song_folders (name) values (' worship ')"),
    ).rejects.toThrow(/duplicate key/);
    // Someone else can have their own "Worship".
    await as(A, "insert into public.song_folders (name) values ('Worship')");
    await expect(as(B, "insert into public.song_folders (name) values ('  ')")).rejects.toThrow(
      /check constraint/,
    );
  });

  test("holds your own songs and ones shared with you, not others", async () => {
    await add(B, FOLDER, MINE);
    await add(B, FOLDER, SHARED);
    await expect(add(B, FOLDER, PRIVATE)).rejects.toThrow(/row-level security/);
    expect(await rows(B, "select song_id from public.song_folder_items order by song_id")).toEqual([
      { song_id: MINE },
      { song_id: SHARED },
    ]);
  });

  test("private: no one else sees or changes your folders", async () => {
    expect(await rows(A, "select name from public.song_folders")).toEqual([{ name: "Worship" }]);
    expect(await rows(A, "select * from public.song_folder_items")).toEqual([]);
    expect(await rows(C, "select * from public.song_folders")).toEqual([]);
    await as(A, "update public.song_folders set name = 'hacked' where id = $1", [FOLDER]);
    await as(A, "delete from public.song_folder_items where folder_id = $1", [FOLDER]);
    expect(await rows(B, "select name from public.song_folders")).toEqual([{ name: "Worship" }]);
    expect(await rows(B, "select count(*)::int as n from public.song_folder_items")).toEqual([
      { n: 2 },
    ]);
    // Nor put songs in someone else's folder.
    await expect(add(A, FOLDER, PRIVATE)).rejects.toThrow(/row-level security/);
  });

  test("deleting a folder keeps its songs; deleting a song leaves the folder", async () => {
    await as(B, "delete from public.songs where id = $1", [MINE]);
    expect(await rows(B, "select song_id from public.song_folder_items")).toEqual([
      { song_id: SHARED },
    ]);
    await as(B, "delete from public.song_folders where id = $1", [FOLDER]);
    expect(await rows(B, "select * from public.song_folder_items")).toEqual([]);
    expect(await rows(A, "select title from public.songs where id = $1", [SHARED])).toEqual([
      { title: "Shared with B" },
    ]);
  });

  test("signed-out visitors get nothing", async () => {
    await expect(as(null, "select * from public.song_folders")).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(null, "select * from public.song_folder_items")).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("intro per setlist entry", () => {
  const GIG = "ffffffff-0000-0000-0000-000000000001";
  const SONG = "ffffffff-0000-0000-0000-000000000002";
  const ENTRY = "ffffffff-0000-0000-0000-000000000003";
  const intro = async (user: string) =>
    (await as(user, "select intro from public.setlist_songs where id = $1", [ENTRY])).rows;

  beforeAll(async () => {
    await as(A, "insert into public.songs (id, title) values ($1, 'Opens')", [SONG]);
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Intros', '2099-03-01')",
      [GIG],
    );
    await as(
      A,
      "insert into public.setlist_songs (id, setlist_id, song_id, position) values ($1, $2, $3, 1)",
      [ENTRY, GIG, SONG],
    );
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'band@example.com')",
      [GIG],
    );
    await as(B, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      GIG,
    ]);
  });

  test("songs have no intro of their own any more", async () => {
    await expect(as(A, "select intro from public.songs")).rejects.toThrow(/intro/);
  });

  test("the owner sets it for this gig; a bandmate reads it but can't change it", async () => {
    expect(await intro(A)).toEqual([{ intro: "" }]);
    await as(A, "update public.setlist_songs set intro = 'keys' where id = $1", [ENTRY]);
    expect(await intro(B)).toEqual([{ intro: "keys" }]);
    await as(B, "update public.setlist_songs set intro = 'drums' where id = $1", [ENTRY]);
    expect(await intro(A)).toEqual([{ intro: "keys" }]);
  });

  test("only a known instrument", async () => {
    await expect(
      as(A, "update public.setlist_songs set intro = 'kazoo' where id = $1", [ENTRY]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("profiles", () => {
  const NEW = "00000000-0000-0000-0000-0000000000d1";
  const GOOGLE = "00000000-0000-0000-0000-0000000000d2";
  const profile = async (user: string) =>
    (
      await as(
        user,
        "select first_name, last_name, avatar_url from public.profiles where id = $1",
        [user],
      )
    ).rows;

  test("accounts from before get a profile, the Google name split at its first space", async () => {
    expect(await profile(A)).toEqual([
      { first_name: "Ana", last_name: "Maria Silva", avatar_url: "https://example.com/a.png" },
    ]);
    expect(await profile(B)).toEqual([{ first_name: "", last_name: "", avatar_url: "" }]);
    expect(await profile(C)).toEqual([{ first_name: "", last_name: "", avatar_url: "" }]);
  });

  test("a new account gets the name it signed up with, or Google's", async () => {
    await db.query("insert into auth.users values ($1, $2)", [
      NEW,
      { first_name: "  Bea ", last_name: "Costa" },
    ]);
    await db.query("insert into auth.users values ($1, $2)", [
      GOOGLE,
      { given_name: "Rui", family_name: "Lopes", picture: "http://insecure.example/p.png" },
    ]);
    expect(await profile(NEW)).toEqual([{ first_name: "Bea", last_name: "Costa", avatar_url: "" }]);
    expect(await profile(GOOGLE)).toEqual([
      { first_name: "Rui", last_name: "Lopes", avatar_url: "" },
    ]);
  });

  test("a new Google picture is kept, but the name stays the person's own", async () => {
    await as(GOOGLE, "update public.profiles set first_name = 'Rúben'");
    await db.query("update auth.users set raw_user_meta_data = $2 where id = $1", [
      GOOGLE,
      { given_name: "Rui", family_name: "Lopes", picture: "https://example.com/r.png" },
    ]);
    expect(await profile(GOOGLE)).toEqual([
      { first_name: "Rúben", last_name: "Lopes", avatar_url: "https://example.com/r.png" },
    ]);
  });

  test("each person reads and edits only their own name", async () => {
    await as(B, "update public.profiles set first_name = 'Bruno', last_name = 'Dias'");
    expect(await profile(B)).toEqual([{ first_name: "Bruno", last_name: "Dias", avatar_url: "" }]);
    await as(C, "update public.profiles set first_name = 'hacked' where id = $1", [B]);
    expect((await profile(B))[0]?.first_name).toBe("Bruno");
    expect(await profile(C)).toEqual([{ first_name: "", last_name: "", avatar_url: "" }]);
  });

  test("the picture, the id and new rows aren't the app's to write", async () => {
    await expect(
      as(B, "update public.profiles set avatar_url = 'https://evil.example/x.png'"),
    ).rejects.toThrow(/permission denied/);
    await expect(as(B, "update public.profiles set id = $1", [C])).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      as(C, "insert into public.profiles (id, first_name) values ($1, 'x')", [NEW]),
    ).rejects.toThrow(/permission denied/);
    await expect(as(B, "delete from public.profiles")).rejects.toThrow(/permission denied/);
  });

  test("names are trimmed and short", async () => {
    await expect(as(B, "update public.profiles set first_name = ' Bruno'")).rejects.toThrow(
      /check constraint/,
    );
    await expect(
      as(B, "update public.profiles set last_name = $1", ["x".repeat(61)]),
    ).rejects.toThrow(/check constraint/);
  });

  test("signed-out visitors and the app can't run the profile trigger", async () => {
    await expect(as(null, "select * from public.profiles")).rejects.toThrow(/permission denied/);
    await expect(as(B, "select public.sync_profile()")).rejects.toThrow(
      /permission denied|trigger/,
    );
  });
});

describe("bandmates", () => {
  const D = "00000000-0000-0000-0000-0000000000e1";
  const E = "00000000-0000-0000-0000-0000000000e2";
  const LATE = "00000000-0000-0000-0000-0000000000e3";
  const GIG = "eeeeeeee-0000-0000-0000-000000000001";
  const pairs = async (user: string) =>
    (
      await as(
        user,
        "select requester_id, addressee_id, status, accepted_at is not null as dated from public.bandmates order by created_at",
      )
    ).rows;

  beforeAll(async () => {
    await db.query("insert into auth.users values ($1, $2, $3, now()), ($4, $5, $6, now())", [
      D,
      { first_name: "Diana", last_name: "Reis" },
      "diana@example.com",
      E,
      { first_name: "Eva", last_name: "100%_Real" },
      "eva@example.com",
    ]);
    await as(C, "update public.profiles set first_name = 'Carla', last_name = 'Nunes'");
  });

  test("shares name the bandmate's account, never their email", async () => {
    const shares = await as(A, "select distinct email, recipient_id from public.setlist_shares");
    expect(shares.rows).toContainEqual({ email: null, recipient_id: B });
    expect(shares.rows.filter((r) => r.recipient_id !== null && r.email !== null)).toEqual([]);
    expect(await pairs(B)).toEqual([expect.objectContaining({ status: "accepted", dated: true })]);
  });

  test("asking, then only the person asked can accept", async () => {
    await as(C, "insert into public.bandmates (addressee_id) values ($1)", [D]);
    expect(await pairs(D)).toEqual([
      { requester_id: C, addressee_id: D, status: "pending", dated: false },
    ]);
    await expect(
      as(C, "update public.bandmates set status = 'accepted' where addressee_id = $1", [D]),
    ).resolves.toBeDefined();
    expect((await pairs(D))[0]?.status).toBe("pending");
    await as(D, "update public.bandmates set status = 'accepted' where requester_id = $1", [C]);
    expect(await pairs(C)).toEqual([
      { requester_id: C, addressee_id: D, status: "accepted", dated: true },
    ]);
  });

  test("no asking for someone else, already accepted, twice, or yourself", async () => {
    await expect(
      as(E, "insert into public.bandmates (requester_id, addressee_id) values ($1, $2)", [C, E]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(E, "insert into public.bandmates (addressee_id, status) values ($1, 'accepted')", [C]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(D, "insert into public.bandmates (addressee_id) values ($1)", [C]),
    ).rejects.toThrow(/duplicate key/);
    await expect(
      as(E, "insert into public.bandmates (addressee_id) values ($1)", [E]),
    ).rejects.toThrow(/check constraint/);
  });

  test("others can't see or end a pair", async () => {
    expect(await pairs(E)).toEqual([]);
    await as(E, "delete from public.bandmates");
    expect(await pairs(C)).toHaveLength(1);
  });

  test("profiles show to people you're connected with, and no one else", async () => {
    const names = async (user: string) =>
      (await as(user, "select first_name from public.profiles order by first_name")).rows.map(
        (r) => r.first_name,
      );
    expect(await names(C)).toEqual(["Carla", "Diana"]);
    expect(await names(E)).toEqual(["Eva"]);
    await as(E, "insert into public.bandmates (addressee_id) values ($1)", [D]);
    expect(await names(E)).toEqual(["Diana", "Eva"]);
    expect(await names(D)).toEqual(["Carla", "Diana", "Eva"]);
  });

  test("either of the two can end it, which hides the profile again", async () => {
    await as(D, "delete from public.bandmates where requester_id = $1", [E]);
    expect((await as(E, "select 1 from public.profiles where id = $1", [D])).rows).toEqual([]);
  });

  test("search finds names only: two letters or more, never you or the nameless", async () => {
    const search = async (user: string | null, query: string) =>
      (await as(user, "select * from public.search_people($1)", [query])).rows;
    expect(await search(E, "dian")).toEqual([
      { id: D, first_name: "Diana", last_name: "Reis", avatar_url: "" },
    ]);
    expect(await search(E, "Diana Reis")).toHaveLength(1);
    expect(await search(E, "d")).toEqual([]);
    expect(await search(E, "eva")).toEqual([]);
    expect(await search(E, "example.com")).toEqual([]);
    // % and _ are letters here, not wildcards.
    expect(await search(D, "%")).toEqual([]);
    expect((await search(D, "100%_")).map((r) => r.first_name)).toEqual(["Eva"]);
    await expect(search(null, "dia")).rejects.toThrow(/permission denied/);
  });

  test("no one can look up a bandmate's email", async () => {
    await expect(as(C, "select public.bandmate_email($1)", [D])).rejects.toThrow(/does not exist/);
    await as(E, "insert into public.bandmates (addressee_id) values ($1)", [D]);
  });

  test("a share sent before sign-up is claimed once the email is confirmed", async () => {
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Later', '2099-05-01')",
      [GIG],
    );
    // Sent by email before sharing went bandmates-only.
    await db.query(
      "insert into public.setlist_shares (setlist_id, owner_id, email) values ($1, $2, 'late@example.com')",
      [GIG, A],
    );
    await db.query("insert into auth.users values ($1, '{}', 'Late@Example.com', null)", [LATE]);
    const recipient = async () =>
      (await as(A, "select recipient_id from public.setlist_shares where setlist_id = $1", [GIG]))
        .rows[0]?.recipient_id;
    expect(await recipient()).toBeNull();
    await db.query("update auth.users set email_confirmed_at = now() where id = $1", [LATE]);
    expect(await recipient()).toBe(LATE);
    // Found, the email isn't kept.
    expect(
      (await as(A, "select email from public.setlist_shares where setlist_id = $1", [GIG])).rows,
    ).toEqual([{ email: null }]);
    expect(await pairs(LATE)).toEqual([expect.objectContaining({ status: "accepted" })]);
  });

  test("the share helpers aren't the app's to call", async () => {
    await expect(as(C, "select public.account_with_email('diana@example.com')")).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(C, "select public.make_bandmates($1, $2)", [C, E])).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("gig invitations", () => {
  const F = "00000000-0000-0000-0000-0000000000f1";
  const G = "00000000-0000-0000-0000-0000000000f2";
  const GIG = "ffffffff-1111-0000-0000-000000000001";
  const PAST = "ffffffff-1111-0000-0000-000000000002";
  const invitations = async (user: string) =>
    (await as(user, "select name, gig_date::text, owner_name from public.my_gig_invitations()"))
      .rows;
  const members = async (user: string) =>
    (await as(user, "select first_name, is_owner from public.gig_members($1)", [GIG])).rows;
  const answer = (user: string, status: string) =>
    as(user, "update public.setlist_shares set status = $2 where setlist_id = $1", [GIG, status]);

  beforeAll(async () => {
    EMAILS[F] = "fred@example.com";
    EMAILS[G] = "gil@example.com";
    await db.query(
      "insert into auth.users values ($1, $2, 'fred@example.com', now()), ($3, $4, 'gil@example.com', now())",
      [F, { first_name: "Fred" }, G, { first_name: "Gil" }],
    );
    await befriend(A, F);
    await befriend(G, A);
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Rock Gig', '2099-06-06')",
      [GIG],
    );
    await as(
      A,
      "insert into public.setlists (id, name, gig_date) values ($1, 'Long ago', '2000-01-01')",
      [PAST],
    );
    await as(
      A,
      "insert into public.setlist_shares (setlist_id, email, owner_name) values ($1, 'fred@example.com', 'Old name'), ($1, 'gil@example.com', '')",
      [GIG],
    );
    // As if invited back when the gig was ahead.
    await db.query(
      "insert into public.setlist_shares (setlist_id, owner_id, email) values ($1, $2, 'fred@example.com')",
      [PAST, A],
    );
  });

  test("the invited see the gig's name, date and who invited them, from the profile", async () => {
    expect(await invitations(F)).toEqual([
      { name: "Rock Gig", gig_date: "2099-06-06", owner_name: "Ana Maria Silva" },
    ]);
    expect(await invitations(C)).toEqual([]);
    expect(await members(F)).toEqual([]);
  });

  test("only the person invited answers; the owner can't accept for them", async () => {
    await expect(answer(A, "accepted")).rejects.toThrow(/Only the person invited/);
    await expect(
      as(C, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [GIG]),
    ).resolves.toBeDefined();
    expect(
      (await as(A, "select status from public.setlist_shares where setlist_id = $1", [GIG])).rows,
    ).toEqual([{ status: "pending" }, { status: "pending" }]);
  });

  test("accepting opens the setlist and lists them on the gig", async () => {
    await answer(F, "accepted");
    expect(await invitations(F)).toEqual([]);
    expect((await as(F, "select name from public.setlists where id = $1", [GIG])).rows).toEqual([
      { name: "Rock Gig" },
    ]);
    const shares = await as(
      A,
      "select responded_at is not null as answered from public.setlist_shares where recipient_id = $1 and setlist_id = $2",
      [F, GIG],
    );
    expect(shares.rows).toEqual([{ answered: true }]);
    expect(await members(F)).toEqual([
      { first_name: "Ana", is_owner: true },
      { first_name: "Fred", is_owner: false },
    ]);
    expect(await members(A)).toEqual(await members(F));
  });

  test("declining hides the gig, and the owner sees who declined", async () => {
    await answer(G, "declined");
    expect(await invitations(G)).toEqual([]);
    expect((await as(G, "select 1 from public.setlists where id = $1", [GIG])).rows).toEqual([]);
    expect(await members(G)).toEqual([]);
    expect(
      (await as(A, "select status from public.setlist_shares where recipient_id = $1", [G])).rows,
    ).toEqual([{ status: "declined" }]);
  });

  test("an answer never goes back to pending", async () => {
    await expect(answer(G, "pending")).rejects.toThrow(/back to pending/);
  });

  test("past gigs don't ask any more", async () => {
    expect((await invitations(F)).map((i) => i.name)).not.toContain("Long ago");
  });

  test("signed-out visitors can't ask", async () => {
    await expect(as(null, "select * from public.my_gig_invitations()")).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(null, "select * from public.gig_members($1)", [GIG])).rejects.toThrow(
      /permission denied/,
    );
  });

  test("when someone who accepted leaves, the owner hears about it", async () => {
    const departures = async (user: string) =>
      (await as(user, "select name, person_name from public.my_gig_departures()")).rows;
    // Leaving an invitation never accepted (Gil declined) tells no one.
    await as(G, "delete from public.setlist_shares where setlist_id = $1", [GIG]);
    expect(await departures(A)).toEqual([]);

    await as(F, "delete from public.setlist_shares where setlist_id = $1", [GIG]);
    expect(await departures(A)).toEqual([{ name: "Rock Gig", person_name: "Fred" }]);
    expect(await departures(F)).toEqual([]);
    expect((await as(C, "select * from public.gig_departures")).rows).toEqual([]);
    await expect(
      as(F, "insert into public.gig_departures (setlist_id, owner_id) values ($1, $2)", [GIG, A]),
    ).rejects.toThrow(/permission denied/);

    // The owner taking an accepted bandmate off isn't news to the owner.
    await as(A, "insert into public.setlist_shares (setlist_id, email) values ($1, $2)", [
      GIG,
      "gil@example.com",
    ]);
    await answer(G, "accepted");
    await as(A, "delete from public.setlist_shares where setlist_id = $1", [GIG]);
    expect(await departures(A)).toHaveLength(1);

    // Dismissing clears it.
    await as(A, "delete from public.gig_departures");
    expect(await departures(A)).toEqual([]);
  });
});

describe("shared songs in your own setlists", () => {
  /** Owns the song. */
  const H = "00000000-0000-0000-0000-0000000000a1";
  /** Was shared the song, and puts it in their gig. */
  const I = "00000000-0000-0000-0000-0000000000a2";
  /** Invited to I's gig. */
  const J = "00000000-0000-0000-0000-0000000000a3";
  const SONG = "abababab-0000-0000-0000-000000000001";
  const OTHER = "abababab-0000-0000-0000-000000000002";
  const OWN_GIG = "abababab-0000-0000-0000-000000000003";
  const I_GIG = "abababab-0000-0000-0000-000000000004";
  const reads = async (user: string, song: string) =>
    (await as(user, "select title from public.songs where id = $1", [song])).rows.length > 0;
  const add = (user: string, setlist: string, song: string) =>
    as(
      user,
      "insert into public.setlist_songs (setlist_id, song_id, position) values ($1, $2, 1)",
      [setlist, song],
    );

  beforeAll(async () => {
    EMAILS[H] = "hugo@example.com";
    EMAILS[I] = "ines@example.com";
    EMAILS[J] = "joao@example.com";
    await db.query(
      "insert into auth.users values ($1, '{}', 'hugo@example.com', now()), ($2, '{}', 'ines@example.com', now()), ($3, '{}', 'joao@example.com', now())",
      [H, I, J],
    );
    await befriend(H, I);
    await befriend(I, J);
    await as(H, "insert into public.songs (id, title) values ($1, 'Shared'), ($2, 'In a gig')", [
      SONG,
      OTHER,
    ]);
    await as(H, "insert into public.song_shares (song_id, email) values ($1, 'ines@example.com')", [
      SONG,
    ]);
    // OTHER reaches I only through H's gig.
    await as(
      H,
      "insert into public.setlists (id, name, gig_date) values ($1, 'H gig', '2099-01-01')",
      [OWN_GIG],
    );
    await add(H, OWN_GIG, OTHER);
    await as(
      H,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'ines@example.com')",
      [OWN_GIG],
    );
    await as(I, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      OWN_GIG,
    ]);
    await as(
      I,
      "insert into public.setlists (id, name, gig_date) values ($1, 'I gig', '2099-02-02')",
      [I_GIG],
    );
  });

  test("a song shared with you goes in your gig, and your bandmates can read it", async () => {
    await add(I, I_GIG, SONG);
    expect(await reads(J, SONG)).toBe(false);
    await as(
      I,
      "insert into public.setlist_shares (setlist_id, email) values ($1, 'joao@example.com')",
      [I_GIG],
    );
    await as(J, "update public.setlist_shares set status = 'accepted' where setlist_id = $1", [
      I_GIG,
    ]);
    expect(await reads(J, SONG)).toBe(true);
  });

  test("a song you only see through someone else's gig can't be passed on", async () => {
    expect(await reads(I, OTHER)).toBe(true);
    await expect(add(I, I_GIG, OTHER)).rejects.toThrow(/row-level security/);
  });

  test("once the owner stops sharing it with you, your gig stops showing it", async () => {
    await as(H, "delete from public.song_shares where song_id = $1", [SONG]);
    expect(await reads(I, SONG)).toBe(false);
    expect(await reads(J, SONG)).toBe(false);
  });
});
