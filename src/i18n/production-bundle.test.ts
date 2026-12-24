// @vitest-environment node
import { afterAll, describe, expect, it } from "vitest";
import { build } from "vite";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { snapshot } from "./fixtures/production";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
afterAll(() => snapshot("ar", []));

describe("production language dictionaries", () => {
  it("keeps dictionary labels after minification and repeated language switches", async () => {
    const root = process.cwd(),
      source = path.join(root, "src/i18n");
    const keys = new Set<string>();
    for (const name of await readdir(source)) {
      if (!/^(?:ar|en|shell|ws\d+)\.ts$/.test(name)) continue;
      const text = await readFile(path.join(source, name), "utf8");
      for (const match of text.matchAll(/^\s{2}"([^"\r\n]+)"\s*:/gm)) {
        if (match[1]) keys.add(match[1]);
      }
    }
    const ordered = [...keys].sort();
    expect(ordered.length).toBeGreaterThan(10000);
    expect(snapshot("ar", ["header.home", "sf.sar"]).entries).toEqual([
      ["header.home", "الشاشة الرئيسية"],
      ["sf.sar", "ر.س"],
    ]);
    const languages = ["ar", "en", "ar"] as const;
    const expected = languages.map((lang) => hash(snapshot(lang, ordered)));
    const dir = await mkdtemp(path.join(tmpdir(), "rikaz-i18n-bundle-"));
    try {
      await build({
        configFile: false,
        root,
        logLevel: "silent",
        resolve: { alias: { "@": path.join(root, "src") } },
        build: {
          outDir: path.join(dir, "bundle"),
          emptyOutDir: true,
          minify: true,
          lib: {
            entry: path.join(source, "fixtures/production.ts"),
            formats: ["es"],
            fileName: () => "probe.mjs",
          },
        },
      });
      const input = path.join(dir, "keys.json");
      await writeFile(input, JSON.stringify(ordered));
      const program = `import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
        const {snapshot}=await import(${JSON.stringify(pathToFileURL(path.join(dir, "bundle/probe.mjs")).href)});
        const keys=JSON.parse(readFileSync(${JSON.stringify(input)},'utf8'));
        console.log(JSON.stringify(['ar','en','ar'].map(lang=>createHash('sha256').update(JSON.stringify(snapshot(lang,keys))).digest('hex'))));`;
      const actual = JSON.parse(
        execFileSync(process.execPath, ["--input-type=module", "-e", program], {
          encoding: "utf8",
          timeout: 15000,
        }),
      );
      expect(actual).toEqual(expected);
      console.info(
        JSON.stringify({
          productionDictionaryKeys: ordered.length,
          languages: languages,
          compiledRuntimeMatchesSource: true,
        }),
      );
    } finally {
      // Only our freshly-created disposable directory, never an application path.
      await rm(dir, { recursive: true, force: true });
    }
  }, 60000);
});
