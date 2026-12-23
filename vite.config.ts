import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  // Relative paths, so the build works at a domain root or under /repo-name/.
  base: "./",
  build: { outDir: "../dist", emptyOutDir: true, target: "es2023", chunkSizeWarningLimit: 1600 },
  server: { port: 5199, strictPort: true },
  preview: { port: 5199, strictPort: true },
});
