/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// GitHub Pages: Projektseite unter https://nekoff.github.io/Lotse/, die App unter /Lotse/app/.
export default defineConfig({
  base: "/Lotse/app/",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Die KI-Bibliothek (~6 MB) wird nur geladen, wenn jemand die KI einschaltet – nicht für alle vorab speichern
      workbox: {
        globIgnores: ["**/ki-*.js"],
        // Bei schwachem Netz: Kartenbilder (14 Tage) und Antworten der Dienste (1 Tag, Datensparsamkeit) bleiben nur auf diesem Gerät.
        // Normal kommt immer die frische Antwort aus dem Netz; nur wenn das Netz ausfällt oder zu langsam ist,
        // nimmt Lotse die gespeicherte. Löschen: „Alle meine Daten löschen“ (Caches „lotse-…“).
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\//,
            handler: "CacheFirst",
            options: { cacheName: "lotse-karte", expiration: { maxEntries: 4000, maxAgeSeconds: 14 * 24 * 3600 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: /^https:\/\/(nominatim\.openstreetmap\.org|routing\.openstreetmap\.de|api\.transitous\.org|commons\.wikimedia\.org|www\.wikidata\.org|upload\.wikimedia\.org)\//,
            handler: "NetworkFirst",
            options: { cacheName: "lotse-antworten", networkTimeoutSeconds: 6, expiration: { maxEntries: 600, maxAgeSeconds: 24 * 3600 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
      includeAssets: ["apple-touch-icon.png", "favicon.png"],
      manifest: {
        name: "Lotse",
        short_name: "Lotse",
        description: "Vom Anliegen bis zur Tür.",
        lang: "de",
        start_url: "/Lotse/app/",
        scope: "/Lotse/app/",
        display: "standalone",
        background_color: "#f2f2f7",
        theme_color: "#2447e6",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: { manualChunks: (id) => (id.includes("@mlc-ai") ? "ki" : undefined) },
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
