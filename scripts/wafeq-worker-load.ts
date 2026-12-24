// Invocation-local provider stress only, not Wafeq or database throughput.
import { mkdirSync, writeFileSync } from "node:fs";
import { createIsolatedProvider } from "../src/lib/wafeq/isolated-provider";
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from "../src/lib/wafeq/worker";
const out = "/tmp/wafeq-v2/evidence";
mkdirSync(out, { recursive: true });
const results = [];
for (const concurrency of [10, 20]) {
  const provider = createIsolatedProvider(),
    requests: DispatchRequest[] = Array.from({ length: 2000 }, (_, i) => ({
      kind: "contact",
      method: "POST",
      organization: `org-${i % 4}`,
      payload: {
        name: `Synthetic ${i}`,
        external_id: `school-${i % 6}:source-${i}`,
      },
      idempotencyKey: crypto.randomUUID(),
    }));
  const times: number[] = [],
    ids = new Set<string>();
  let next = 0,
    failed = 0,
    missing = 0;
  const before = process.cpuUsage(),
    started = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < requests.length) {
        const r = requests[next++];
        if (!r) break;
        const t = performance.now();
        const result = await dispatchFinancial(provider, r);
        times.push(performance.now() - t);
        if (result.outcome !== "succeeded") failed++;
        else ids.add(String(result.result["documentId"]));
      }
    }),
  );
  const duration = performance.now() - started,
    cpu = process.cpuUsage(before);
  times.sort((a, b) => a - b);
  for (const r of requests) {
    const replay = await dispatchFinancial(provider, {
      ...r,
      idempotencyKey: crypto.randomUUID(),
    });
    if (!ids.has(String(replay.result["documentId"]))) missing++;
  }
  const partial = requests[0]!;
  const dropped = await recoverFinancial(provider, partial);
  if (dropped.outcome !== "succeeded") throw Error("restart recovery failed");
  results.push({
    scope: "in-process isolated provider, not authenticated users or external/database throughput",
    concurrency,
    operations: requests.length,
    meanMs: times.reduce((a, b) => a + b, 0) / times.length,
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    maxMs: times[times.length - 1],
    durationMs: duration,
    operationsPerSecond: requests.length / (duration / 1000),
    cpuMicroseconds: cpu,
    rssBytes: process.memoryUsage().rss,
    duplicates: requests.length - ids.size,
    missing,
    failed,
  });
  if (failed || missing || ids.size !== requests.length) throw Error("load invariant failed");
}
writeFileSync(out + "/worker-load.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
