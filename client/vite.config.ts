import path from "node:path";
import { defineConfig, normalizePath, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createLocalHandler } from "../local/http";

// Local build: the Vite dev server also runs the app's API
// (api/actions.ts, loaded through Vite so its TypeScript just works),
// saves progress to ../local-data, and talks to Anki through
// AnkiConnect. See LOCAL-SETUP.md.
function localApi(): Plugin {
  return {
    name: "ese-local-api",
    configureServer(server: ViteDevServer) {
      const projectRoot = path.resolve(server.config.root, "..");
      const { handle, dataDir } = createLocalHandler(projectRoot, (file) => server.ssrLoadModule(normalizePath(file)));
      server.middlewares.use((req, res, next) => {
        handle(req, res, next).catch((e) => {
          res.statusCode = 500;
          res.end(String(e));
        });
      });
      server.httpServer?.once("listening", () => {
        console.log(`\n  Progress is saved in: ${dataDir}\n`);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    open: true,
    watch: { ignored: ["**/local-data/**"] },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});











