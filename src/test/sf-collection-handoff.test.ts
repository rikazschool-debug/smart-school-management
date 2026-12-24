import { expect, it, vi } from "vitest";
import {
  completeCollectionHandoff,
  recordCollectionOnce,
} from "@/lib/student-finance/collection-handoff";
const collectionId = "b76d5167-cc61-422e-b43c-36784d8a83c4";
it("a lost response recovers the original saved collection without another recording call", async () => {
  const record = vi.fn().mockRejectedValue(new Error("network"));
  const findExisting = vi.fn().mockResolvedValue({ data: { id: collectionId }, error: null });
  expect(await recordCollectionOnce({ record, findExisting })).toBe(collectionId);
  expect(record).toHaveBeenCalledTimes(1);
  expect(findExisting).toHaveBeenCalledTimes(1);
});
it("unavailable recovery leaves the result unknown rather than authorizing another write", async () => {
  const record = vi.fn().mockResolvedValue({ data: null, error: new Error("network") }),
    findExisting = vi.fn().mockResolvedValue({ data: null, error: new Error("offline") });
  await expect(recordCollectionOnce({ record, findExisting })).rejects.toThrow(
    "collection_result_unknown",
  );
  expect(record).toHaveBeenCalledTimes(1);
});
it("a confirmed recording does not call recovery", async () => {
  const record = vi.fn().mockResolvedValue({ data: collectionId, error: null }),
    findExisting = vi.fn();
  expect(await recordCollectionOnce({ record, findExisting })).toBe(collectionId);
  expect(findExisting).not.toHaveBeenCalled();
});
it("an empty read after a lost write remains unknown because the original transaction may still commit", async () => {
  const record = vi.fn().mockRejectedValue(new Error("network"));
  await expect(
    recordCollectionOnce({
      record,
      findExisting: async () => ({ data: null, error: null }),
    }),
  ).rejects.toThrow("collection_result_unknown");
  expect(record).toHaveBeenCalledTimes(1);
});
it("a definitive PostgreSQL refusal stays a refusal rather than inventing a recorded payment", async () => {
  const rejected = { code: "23514", message: "invalid source" };
  await expect(
    recordCollectionOnce({
      record: async () => ({ data: null, error: rejected }),
      findExisting: async () => ({ data: null, error: null }),
    }),
  ).rejects.toEqual(rejected);
});
it("receipt lookup failure retains the saved ID and makes no new recording request", async () => {
  const notify = vi.fn().mockResolvedValue({ postingEnabled: false }),
    readReceipt = vi.fn().mockResolvedValue({ data: null, error: new Error("offline") });
  const r = await completeCollectionHandoff(collectionId, {
    notify,
    readReceipt,
  });
  expect(r.collectionId).toBe(collectionId);
  expect(r.receipt).toBeNull();
  expect(r.warnings).toHaveLength(1);
  expect(readReceipt).toHaveBeenCalledTimes(1);
});
it("worker failure does not undo the payment or discard its existing receipt", async () => {
  const receipt = { collection_id: collectionId, number: "existing" };
  const r = await completeCollectionHandoff(collectionId, {
    notify: async () => {
      throw Error("paused");
    },
    readReceipt: async () => ({ data: [receipt], error: null }),
  });
  expect(r.receipt).toEqual(receipt);
  expect(r.collectionId).toBe(collectionId);
  expect(r.warnings).toHaveLength(1);
});
it("a verified Wafeq receipt remains displayable even when local receipt issuance is deferred", async () => {
  const id = "pay_DgB595ZWAUND7roCvKxSBB";
  const r = await completeCollectionHandoff(collectionId, {
    notify: async () => ({ accountingConfirmed: true, documentId: id }),
    readReceipt: async () => ({ data: [], error: null }),
  });
  expect(r.officialDocumentId).toBe(id);
  expect(r.warnings).toEqual([]);
});
it("paused ordinary posting explains why no Wafeq payment was sent without requiring accountant approval", async () => {
  const r = await completeCollectionHandoff(collectionId, {
    notify: async () => ({ queued: true, postingEnabled: false }),
    readReceipt: async () => ({
      data: [{ collection_id: collectionId }],
      error: null,
    }),
  });
  expect(r.warnings).toEqual(["سُجل السداد؛ لم يُرسل إلى وافق لأن الترحيل العام غير مفعّل."]);
});
it("only bank review has an accountant waiting message", async () => {
  const r = await completeCollectionHandoff(collectionId, {
    notify: async () => ({
      queued: true,
      postingEnabled: false,
      bankReviewRequired: true,
    }),
    readReceipt: async () => ({
      data: [{ collection_id: collectionId }],
      error: null,
    }),
  });
  expect(r.warnings).toEqual(["سُجل السداد؛ إرسال الحوالة إلى وافق ينتظر اعتماد المحاسب."]);
});
