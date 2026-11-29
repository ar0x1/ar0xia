import { execSync } from "node:child_process";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: "./",
  define: {
    "import.meta.env.VITE_BUILD_HASH": JSON.stringify(
      execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim(),
    ),
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    target: "es2022",
    sourcemap: mode === "profile",
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        manualChunks(id: string): string | undefined {
          if (id.includes("node_modules/@dimforge/rapier")) {
            return "vendor-rapier";
          }
          if (id.includes("node_modules/three")) {
            return "vendor-three";
          }
          return undefined;
        },
      },
    },
  },
}));
