// Applies every migration to an in-memory Postgres (PGlite) and checks the
// row-level security policies by acting as two different signed-in users.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";

const MIGRATIONS = join(import.meta.dirname, "..", "migrations");
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const SONG_A = "11111111-1111-1111-1111-111111111111";
const SONG_B = "22222222-2222-2222-2222-222222222222";
const SETLIST_A = "33333333-3333-3333-3333-333333333333";

const db = new PGlite();

/** Stand-ins for the parts of Supabase the migrations rely on. */
const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  insert into auth.users values ('${A}'), ('${B}');
`;

/** Run `sql` as a role, signed in as `user` (or signed out). */
async function as(user: string | null, sql: string, params: unknown[] = []) {
  const role = user ? "authenticated" : "anon";
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    return await db.query<Record<string, unknown>>(sql, params);
  } finally {
    await db.exec("reset role");
  }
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
