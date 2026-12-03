/*
BUILD SETTINGS (Vite). Tailwind provides the base CSS reset.
Libraries (React, Supabase, icons) change rarely, so the production build keeps
them in separate files: browsers keep those cached between releases and only
download the app's own code again after an update.
*/
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id))
            return "react";
          return "vendor";
        },
      },
    },
  },
});
