// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import {
  isConnectionTestBackend,
  isProductionPaymentBackend,
} from "./src/lib/connection-test-policy";
import { assertIsolatedSupabaseUrl } from "./src/integrations/supabase/isolated-guard";

const isolatedStack = process.env["RIKAZ_ISOLATED_STACK"] === "1";
// Acceptance never inherits repository environment files or silently falls back to a connected backend.
if (!isolatedStack)
  Object.assign(process.env, loadEnv(process.env["NODE_ENV"] ?? "development", process.cwd(), ""));
if (isolatedStack) {
  const publicUrl = process.env["VITE_SUPABASE_URL"] ?? "";
  const serverUrl = process.env["SUPABASE_URL"] ?? "";
  assertIsolatedSupabaseUrl(publicUrl, true);
  assertIsolatedSupabaseUrl(serverUrl, true);
  if (publicUrl.replace(/\/+$/, "") !== serverUrl.replace(/\/+$/, ""))
    throw new Error("Isolated browser and server Supabase URLs must match.");
}

export default defineConfig({
  vite: {
    ...(isolatedStack
      ? {
          envDir: process.env["RIKAZ_ISOLATED_ENV_DIR"] ?? "/tmp/p7-isolated-empty-env",
        }
      : {}),
    define: {
      __RIKAZ_TEST_BACKEND__: JSON.stringify(
        isConnectionTestBackend(process.env["VITE_SUPABASE_URL"]),
      ),
      __RIKAZ_PRODUCTION_BACKEND__: JSON.stringify(
        isProductionPaymentBackend(process.env["VITE_SUPABASE_URL"]),
      ),
    },
    resolve: {
      alias: [
        {
          find: "entities/lib/decode.js",
          replacement: path.resolve(__dirname, "node_modules/entities/lib/decode.js"),
        },
        {
          find: "entities/lib/encode.js",
          replacement: path.resolve(__dirname, "node_modules/entities/lib/encode.js"),
        },
        {
          find: /^entities$/,
          replacement: path.resolve(__dirname, "node_modules/entities"),
        },
      ],
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
