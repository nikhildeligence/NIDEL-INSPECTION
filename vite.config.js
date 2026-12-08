/*
BUILD SETTINGS (Vite). Tailwind provides the base CSS reset.
The theme plugin lets people pick a colour theme from their profile menu: it
wraps each CSS colour so a theme can swap it (see features/themes).
Libraries (React, Supabase, icons) change rarely, so the production build keeps
them in separate files: browsers keep those cached between releases and only
download the app's own code again after an update.
*/
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import themeCss from "./src/features/themes/theme-css-plugin.js";

export default defineConfig({
  plugins: [tailwindcss()],
  css: {
    postcss: {
      plugins: [
        themeCss({ srcDir: fileURLToPath(new URL("./src", import.meta.url)) }),
      ],
    },
  },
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
