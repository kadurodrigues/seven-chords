import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";

import "./index.css";
import { AppLayout } from "./components/AppHeader";
import { AuthProvider, useAuth } from "./components/AuthProvider";
import { RequireAuth } from "./components/RequireAuth";
import { BandmatesPage } from "./pages/BandmatesPage";
import { Home } from "./pages/Home";
import { AuthConfirm } from "./pages/AuthConfirm";
import { Login } from "./pages/Login";
import { ProfilePage } from "./pages/ProfilePage";
import { SetPassword } from "./pages/SetPassword";
import { SetlistPage } from "./pages/SetlistPage";
import { SetlistPlay } from "./pages/SetlistPlay";
import { SongEditor } from "./pages/SongEditor";
import { SongPage } from "./pages/SongPage";
import { clearSongAudio, pruneSongAudio } from "./lib/audio";
import { audioStemPaths, readAudioStems } from "./lib/stems";
import { applyPendingUpdateIfIdle, initServiceWorkerUpdates } from "./lib/pwaUpdate";
import { libraryPersister } from "./lib/queryPersister";
import { useSongs } from "./lib/songs";

const WEEK = 7 * 24 * 60 * 60 * 1000;

initServiceWorkerUpdates();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Show what's cached straight away and refresh behind it; at a venue with bad
      // Wi-Fi the cached library is what gets played from.
      staleTime: 30_000,
      // Never dropped from memory: the persisted copy below expires instead. (A finite
      // gcTime longer than ~24.8 days overflows the browser's timer and fires at once,
      // which would empty the cache whenever a page stops showing a query.)
      gcTime: Infinity,
      networkMode: "offlineFirst",
      retry: 2,
    },
  },
});

/** Signing out forgets this device's copy of the library, recordings included. */
function ClearCacheOnSignOut() {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== "signed-out") return;
    queryClient.clear();
    void libraryPersister.removeClient();
    void clearSongAudio();
  }, [status]);
  return status === "signed-in" ? <PruneSongAudio /> : null;
}

/** Saved recordings of songs that were deleted, lost their recording or stopped being shared go. */
function PruneSongAudio() {
  const { data, isFetchedAfterMount, isError } = useSongs();
  const inUse = data
    ?.flatMap((song) => [song.audio_path ?? "", ...audioStemPaths(readAudioStems(song.audio_stems))])
    .join("\n");
  useEffect(() => {
    // Only from a fresh list: the copy kept on the device may be out of date.
    if (isFetchedAfterMount && !isError && inUse !== undefined)
      void pruneSongAudio(inUse.split("\n"));
  }, [isFetchedAfterMount, isError, inUse]);
  return null;
}

/** Reloads into a newly installed service worker once the user leaves a song or editor. */
function ApplyUpdateOnIdleRoute() {
  const { pathname } = useLocation();
  useEffect(() => {
    applyPendingUpdateIfIdle(pathname);
  }, [pathname]);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister: libraryPersister, maxAge: 4 * WEEK }}
    >
      <AuthProvider>
        <ClearCacheOnSignOut />
        <BrowserRouter>
          <ApplyUpdateOnIdleRoute />
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/auth/confirm" element={<AuthConfirm />} />
            <Route element={<RequireAuth />}>
              <Route path="/set-password" element={<SetPassword />} />
              <Route element={<AppLayout />}>
                <Route path="/" element={<Home />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/bandmates" element={<BandmatesPage />} />
                <Route path="/songs/new" element={<SongEditor />} />
                <Route path="/songs/:id" element={<SongPage />} />
                <Route path="/songs/:id/edit" element={<SongEditor />} />
                <Route path="/setlists/:id" element={<SetlistPage />} />
                <Route path="/setlists/:id/play/:number" element={<SetlistPlay />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
);
