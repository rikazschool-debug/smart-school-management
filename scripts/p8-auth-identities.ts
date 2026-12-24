// Read-only: fetch each TEST Auth user's identities (the list endpoint returns them empty) for the 8.2 restore drill.
// Usage: NODE_PATH=node_modules bun scripts/p8-auth-identities.ts <auth-users.ndjson.gz> <identities.ndjson.gz>
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "fs";
import { gunzipSync, gzipSync } from "zlib";
import { assertTestUrl } from "./lib/cleanup-policy";
const URL = process.env["SUPABASE_URL"];
assertTestUrl(URL);
const a = createClient(URL!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const [inp, out] = process.argv.slice(2);
const ids = gunzipSync(readFileSync(inp!))
  .toString()
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l).id as string);
const rows: string[] = [];
let n = 0;
for (let i = 0; i < ids.length; i += 20) {
  const got = await Promise.all(
    ids.slice(i, i + 20).map(async (id) => {
      const r = await a.auth.admin.getUserById(id);
      if (r.error) throw new Error("identity fetch failed");
      return r.data.user.identities ?? [];
    }),
  );
  for (const list of got)
    for (const x of list) {
      rows.push(JSON.stringify(x));
      n++;
    }
}
writeFileSync(out!, gzipSync(Buffer.from(rows.join("\n"))));
console.log("users", ids.length, "identities", n);
