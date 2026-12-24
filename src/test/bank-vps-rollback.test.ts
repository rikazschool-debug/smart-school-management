import { afterEach, describe, expect, it } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  symlinkSync,
  readlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture(current: boolean) {
  const root = mkdtempSync(join(tmpdir(), "bank-rollback-"));
  roots.push(root);
  const release = join(root, "releases", "old");
  mkdirSync(join(release, "ops/banking-vps"), { recursive: true });
  const files = ["gateway.mjs", "worker.mjs", "database.mjs"].map(
    (name) => `ops/banking-vps/${name}`,
  );
  for (const file of files) writeFileSync(join(release, file), "approved-test-artifact");
  writeFileSync(
    join(release, current ? "COMPATIBLE-P89-LIMITED-IDENTITY" : "COMPATIBLE-P88"),
    files
      .map(
        (file) =>
          `${createHash("sha256")
            .update(readFileSync(join(release, file)))
            .digest("hex")}  ${file}`,
      )
      .join("\n") + "\n",
  );
  symlinkSync("untouched-current", join(root, "current"));
  return {
    root,
    release,
    run: () =>
      spawnSync("bash", ["ops/banking-vps/bin/rollback.sh", "old"], {
        env: { ...process.env, BANK_ISOLATED: "1", BANK_RELEASE_ROOT: root },
        encoding: "utf8",
      }),
  };
}
describe("limited-identity code rollback", () => {
  it("refuses old P88 compatibility without changing the active release", () => {
    const f = fixture(false);
    expect(f.run().status).toBe(3);
    expect(readlinkSync(join(f.root, "current"))).toBe("untouched-current");
  });
  it("accepts only the approved exact limited-identity artifacts", () => {
    const f = fixture(true);
    expect(f.run().status).toBe(0);
    expect(readlinkSync(join(f.root, "current"))).toBe(f.release);
  });
  it("refuses a modified gateway without changing the active release", () => {
    const f = fixture(true);
    writeFileSync(join(f.release, "ops/banking-vps/gateway.mjs"), "modified");
    expect(f.run().status).toBe(3);
    expect(readlinkSync(join(f.root, "current"))).toBe("untouched-current");
  });
});
