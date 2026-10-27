import { LogOut } from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "@/components/AuthProvider";

// Placeholder until the song list and setlists arrive.
export function Home() {
  const { profile, signOut } = useAuth();
  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold">Seven Chords</h1>
        <button
          onClick={() => void signOut()}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        >
          {profile?.avatarUrl && (
            <img src={profile.avatarUrl} alt="" className="size-7 rounded-full" />
          )}
          <LogOut className="size-5" aria-hidden />
          Sign out
        </button>
      </header>
      <p className="mb-4 text-stone-500">Signed in as {profile?.name ?? profile?.email}</p>
      <Link to="/songs/sample" className="text-lg font-semibold text-amber-600 underline">
        Open the sample song
      </Link>
    </main>
  );
}
