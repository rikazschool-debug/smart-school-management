// Read-only Storage inventory of the TEST project for the 8.2 isolated restore drill: buckets (id/public/limits/types)
// and every object (bucket, path, size, etag), walked recursively through the Storage API. Writes JSON to the given paths.
// Usage: NODE_PATH=node_modules bun scripts/p8-storage-inventory.ts <objects.json> <buckets.json>
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "fs";
import { assertTestUrl } from "./lib/cleanup-policy";
const URL = process.env["SUPABASE_URL"];
assertTestUrl(URL);
const a = createClient(URL!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const [objOut, bucketOut] = process.argv.slice(2);
const b = await a.storage.listBuckets();
if (b.error) throw b.error;
const buckets = b.data.map((x) => ({
  id: x.id,
  name: x.name,
  public: x.public,
  file_size_limit: x.file_size_limit ?? null,
  allowed_mime_types: x.allowed_mime_types ?? null,
}));
const objs: {
  b: string;
  n: string;
  size: number;
  etag: string | null;
  mimetype: string | null;
}[] = [];
const walk = async (bucket: string, prefix: string): Promise<void> => {
  for (let off = 0; ; off += 1000) {
    const r = await a.storage.from(bucket).list(prefix, {
      limit: 1000,
      offset: off,
      sortBy: { column: "name", order: "asc" },
    });
    if (r.error) throw r.error;
    for (const it of r.data) {
      const path = prefix ? `${prefix}/${it.name}` : it.name;
      if (it.id === null) await walk(bucket, path);
      else
        objs.push({
          b: bucket,
          n: path,
          size: Number(it.metadata?.size ?? -1),
          etag: it.metadata?.eTag ?? null,
          mimetype: it.metadata?.mimetype ?? null,
        });
    }
    if (r.data.length < 1000) break;
  }
};
for (const x of buckets) await walk(x.id, "");
writeFileSync(objOut!, JSON.stringify(objs));
writeFileSync(bucketOut!, JSON.stringify(buckets));
console.log(
  "buckets",
  buckets.length,
  "objects",
  objs.length,
  "bytes",
  objs.reduce((s, o) => s + o.size, 0),
);
