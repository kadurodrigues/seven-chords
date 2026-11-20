import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable on the tablet's home screen, opening full screen like an app. The
    // service worker caches the app itself so it opens with no connection; songs
    // come from the React Query cache kept in the browser (see main.tsx).
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: null,
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Seven Chords",
        short_name: "Seven Chords",
        description: "Your chord book for studying and playing songs on guitar.",
        theme_color: "#1c1917",
        background_color: "#1c1917",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png}"],
        // The PDF reader loads only when a PDF is imported, which needs the network
        // anyway to save the song, so it isn't downloaded for offline use.
        globIgnores: ["**/pdf-*.js", "**/pdf.worker*"],
        // Every route is the single-page app. Supabase is on another origin, so the
        // service worker never caches it; the app's own query cache does that.
        navigateFallback: "/index.html",
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // Listen on the local network too, so a tablet on the same Wi-Fi can open the dev server.
  server: { host: true },
});
