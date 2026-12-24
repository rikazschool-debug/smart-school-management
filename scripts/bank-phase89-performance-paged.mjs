// Real worker-sized committed pages on the registered synthetic account; never financial rows.
import postgres from "postgres";
import { readFileSync, writeFileSync } from "node:fs";
const f = JSON.parse(readFileSync("/tmp/browser/bank87/fixture.json", "utf8"));
const u = process.env.RIKAZ_TEST_DB_URL;
if (!u?.includes("czoaudsfbinpkwqsmhrd")) throw Error("test_required");
const sql = postgres(u, { max: 1, prepare: false });
const out = "/tmp/bank89/performance-paged.json";
const results = [];
try {
  for (const size of [1000, 5000, 10000]) {
    for (const replay of [false, true]) {
      const started = performance.now();
      let created = 0,
        duplicates = 0;
      const job = await sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claim.sub',${f.users[0]},true)`;
        return (
          await tx`select bank_sync_request(${f.conn}::uuid,${f.acc}::uuid,'2026-12-01','2026-12-10') id`
        )[0].id;
      });
      for (let p = 0; p < size / 500; p++) {
        const lease = (await sql`select _bank_sync_claim('test',${job}::uuid) result`)[0].result;
        const txns = Array.from({ length: 500 }, (_, i) => ({
          account: { iban: f.iban },
          bank_txn_id: `P89-paged-${size}-${p * 500 + i}`,
          bank_ref: `P89-paged-${size}-${p * 500 + i}`,
          amount: "10.01",
          currency: "SAR",
          direction: "in",
          value_date: "2026-12-10",
        }));
        const next = p + 1 === size / 500 ? null : String((p + 1) * 500);
        const r = (
          await sql`select _bank_sync_commit(${job}::uuid,${lease.lease_token}::uuid,${p},${sql.json(txns)},${next}::text) result`
        )[0].result;
        created += r.created;
        duplicates += r.duplicates;
      }
      if (created !== (replay ? 0 : size) || duplicates !== (replay ? size : 0))
        throw Error("counts_failed");
      results.push({
        size,
        replay,
        new: created,
        duplicate: duplicates,
        pages: size / 500,
        seconds: (performance.now() - started) / 1000,
      });
      console.log("PERF", size, replay, created, duplicates);
      writeFileSync(
        out,
        JSON.stringify(
          {
            scope:
              "actual committed 500-row worker pages; registered synthetic account, no financial changes; timestamps include RPC round trips",
            runs: results,
            shared_memory_limit_workaround:
              "use existing per-page commit rather than 10000-row single transaction; no server resource setting changed",
          },
          null,
          2,
        ),
      );
    }
  }
} finally {
  await sql.end();
}
