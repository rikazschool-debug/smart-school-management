import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/dist-ssr/**",
      "**/.output/**",
      "**/.vinxi/**",
      "**/.oj-cache/**",
      "**/.tanstack/**",
      "**/.nitro/**",
      "**/.wrangler/**",
      "src/routeTree.gen.ts",
      "src/integrations/supabase/types.ts",
      // Immutable pre-upgrade evidence, checked byte-for-byte by the release guard.
      // Keep the historical snapshot intact; the current MCP implementation is linted.
      "infrastructure/vps-app/release/mcp-review/fixtures/gateway-before.mjs",
      "bridge/service/web/vendor/xlsx.full.min.js",
      "bridge/service/web/vendor/jspdf.umd.min.js",
      "bridge/service/web/vendor/html-to-image.js",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  eslintPluginPrettier,
);
