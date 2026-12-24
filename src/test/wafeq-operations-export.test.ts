import { expect, it } from "vitest";
import { allOperationResults, operationExportRows } from "@/lib/wafeq-operations-export";
import { buildSheet } from "@/lib/export";
it("collects every matching page, retaining one time boundary and numeric amounts", async () => {
  const rows = Array.from({ length: 121 }, (_, i) => ({
    id: `id-${i}`,
    external_id: `00${i}`,
    operation: "payment.create",
    document_amount: "500.00",
    created_at: "2026-12-21T01:00:00Z",
    state: "succeeded",
  }));
  const calls: [number, string][] = [];
  const result = await allOperationResults(async (offset, until) => {
    calls.push([offset, until]);
    return { items: rows.slice(offset, offset + 50), total: rows.length };
  });
  expect(result).toHaveLength(121);
  expect(calls.map((c) => c[0])).toEqual([0, 50, 100]);
  expect(new Set(calls.map((c) => c[1])).size).toBe(1);
  const exported = operationExportRows(result);
  expect(exported[0]?.[0]).toBe("000");
  expect(exported[0]?.[2]).toBe(500);
  const sheet = buildSheet(
    { title: "عمليات", filters: [] },
    ["المرجع", "النوع", "المبلغ", "التاريخ", "الحالة", "وافق", "المحاكاة"],
    exported,
  );
  const cells = Object.values(sheet) as { t?: string; v?: unknown }[];
  expect(cells.filter((c) => c.t === "n" && c.v === 500)).toHaveLength(121);
  expect(cells.some((c) => c.t === "s" && c.v === "000")).toBe(true);
});
it("refuses partial pages instead of silently exporting fewer results", async () => {
  await expect(
    allOperationResults(async (offset) => ({
      items: offset ? [] : [{ id: "a" }],
      total: 2,
    })),
  ).rejects.toThrow("لم يُصدّر ملف ناقص");
});
it("refuses changed totals or duplicate IDs during export", async () => {
  await expect(
    allOperationResults(async (offset) => ({
      items: [{ id: String(offset) }],
      total: offset ? 3 : 2,
    })),
  ).rejects.toThrow("تغيّرت نتائج");
  await expect(
    allOperationResults(async () => ({ items: [{ id: "a" }], total: 2 })),
  ).rejects.toThrow("تغيّرت صفحات");
});
it("returns empty matching export without further reads", async () => {
  expect(await allOperationResults(async () => ({ items: [], total: 0 }))).toEqual([]);
});
