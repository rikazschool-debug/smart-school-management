// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

describe("full-project quality scope", () => {
  it.each([
    ".oj-cache/client/chunk.js",
    ".tanstack/tmp/router.js",
    ".nitro/server/index.js",
    "dist/client/main.js",
    "ops/banking-vps/dist/index.js",
    "src/routeTree.gen.ts",
    "src/integrations/supabase/types.ts",
    "bridge/service/web/vendor/xlsx.full.min.js",
    "bridge/service/web/vendor/jspdf.umd.min.js",
    "bridge/service/web/vendor/html-to-image.js",
  ])("excludes generated output %s", async (file) => {
    expect(await eslint.isPathIgnored(file)).toBe(true);
  });

  it.each([
    "src/routes/join.$token.tsx",
    "src/routes/_authenticated/app/hr_.performance.tsx",
    "src/lib/wafeq/environment.ts",
    "scripts/hr-perf-e2e.ts",
    "src/test/eslint-scope.test.ts",
    "bridge/service/web/exports.js",
  ])("keeps real source %s in the full check", async (file) => {
    expect(await eslint.isPathIgnored(file)).toBe(false);
  });

  it("keeps real code and formatting rules active", async () => {
    const config = await eslint.calculateConfigForFile("src/lib/wafeq/environment.ts");
    expect(config.rules["@typescript-eslint/no-explicit-any"][0]).toBe(2);
    expect(config.rules["no-restricted-imports"][0]).toBe(2);
    expect(config.rules["react-hooks/rules-of-hooks"][0]).toBe(2);
    expect(config.rules["prettier/prettier"][0]).toBe(2);
  });
});
