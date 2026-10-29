import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import "./index.css";
import { AppLayout } from "./components/AppHeader";
import { AuthProvider, useAuth } from "./components/AuthProvider";
import { RequireAuth } from "./components/RequireAuth";
import { Home } from "./pages/Home";
import { AuthConfirm } from "./pages/AuthConfirm";
import { Login } from "./pages/Login";
import { SetPassword } from "./pages/SetPassword";
import { SetlistPage } from "./pages/SetlistPage";
import { SetlistPlay } from "./pages/SetlistPlay";
import { SongEditor } from "./pages/SongEditor";
import { SongPage } from "./pages/SongPage";
import { deviceStorage } from "./lib/borrowedDevice";

const WEEK = 7 * 24 * 60 * 60 * 1000;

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

// The cache is kept in this browser, so songs open even with no connection; on a
// borrowed device, only until the browser closes.
const persister = createSyncStoragePersister({ storage: deviceStorage, key: "seven-chords" });

/** Signing out forgets this device's copy of the library. */
function ClearCacheOnSignOut() {
  const { status } = useAuth();
  useEffect(() => {
    if (status === "signed-out") queryClient.clear();
  }, [status]);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 4 * WEEK }}
    >
      <AuthProvider>
        <ClearCacheOnSignOut />
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/auth/confirm" element={<AuthConfirm />} />
            <Route element={<RequireAuth />}>
              <Route path="/set-password" element={<SetPassword />} />
              <Route element={<AppLayout />}>
                <Route path="/" element={<Home />} />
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
