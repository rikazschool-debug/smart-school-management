import { describe, expect, it, vi } from "vitest";
import { importedInvoiceStage } from "@/lib/student-import-invoice";

const student = "c0000000-0000-4000-8000-000000000001";

describe("Excel student Wafeq invoice result", () => {
  it("uses the existing saved-student path and reports a sent invoice", async () => {
    const issue = vi.fn(async () => ({ state: "sent" as const, total: 2, sent: 2 }));
    const stage = await importedInvoiceStage(student, issue);
    expect(issue).toHaveBeenCalledExactlyOnceWith(student);
    expect(stage.ok).toBe(true);
    expect(stage.msg).toContain("2 من 2");
  });

  it("keeps a held invoice visible without treating the student save as undone", async () => {
    const stage = await importedInvoiceStage(student, async () => ({ state: "held" as const, total: 2, sent: 1 }));
    expect(stage.ok).toBe(false);
    expect(stage.msg).toContain("1 من 2");
    expect(stage.msg).toContain("موقوف للمراجعة");
  });

  it("returns a readable failure and never throws a second import error", async () => {
    const stage = await importedInvoiceStage(student, async () => { throw new Error("private provider detail"); });
    expect(stage).toEqual({ ok: false, msg: "الطالب والرسوم محفوظان، وتعذّر إرسال الفاتورة إلى وافق الآن." });
    expect(stage.msg).not.toContain("private provider detail");
  });
});
