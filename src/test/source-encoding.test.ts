// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("keeps replacement characters out of application text and migration sources", () => {
  const damaged: string[] = [];
  const scan = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) scan(file);
      else if (
        /\.(?:tsx?|sql|json|svg)$/.test(name) &&
        readFileSync(file, "utf8").includes("\uFFFD")
      )
        damaged.push(file);
    }
  };
  scan("src");
  scan("supabase/migrations");
  expect(damaged).toEqual([]);
});
