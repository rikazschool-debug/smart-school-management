import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  FIELDS,
  importCountry,
  importTerms,
  normPhone,
  parseDate,
  parseDueDate,
  parseWorkbook,
  strongEnough,
  templateBook,
  validate,
  type Lookups,
} from "./people-import";
import { verifyAuthHook, watiStatus } from "./wati-otp";

const buf = (wb: XLSX.WorkBook) =>
  XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
const empty: Lookups = {
  sections: new Map(),
  departments: new Map(),
  existingIds: new Map(),
  existingPhones: new Map(),
};

/** Ministry-style student sheet (synthetic names/IDs): titles, «الصف»/«الفصل» labels, two-line header, English duplicate rows, footer. */
function ministrySheet(grade: string, fasl: string, people: [string, string][]) {
  const aoa: (string | number | null)[][] = [];
  aoa[1] = [null, null, "المملكة العربية السعودية"];
  aoa[6] = [null, null, null, grade, null, ":", null, "الصف"];
  aoa[14] = [null, null, fasl, null, null, ":", null, "الفصل"];
  aoa[21] = [null, null, null, "كشف بيانات الطلاب"];
  aoa[24] = ["ملاحظات", "بيانات القيد", "تاريخ الميلاد", "بيانات الهوية", null, "اسم الطالب", "م"];
  aoa[25] = [null, "حالة القيد", "Date of birth", "رقمها", "نوعها", "Student's Name", null];
  people.forEach(([name, id], i) => {
    aoa.push(["", "مستجد", "2015-03-0" + (i + 1), id, "رقم الهوية", name, i + 1]);
    aoa.push(["", "", "2015-03-0" + (i + 1), "", "", "TEST STUDENT", ""]);
  });
  aoa.push([null, null, null, null, null, null, null]);
  aoa.push(["طُبع بواسطة النظام", null, null, null, null, null, null]);
  const ws = XLSX.utils.aoa_to_sheet(aoa.map((r) => r ?? []));
  ws["!merges"] = [{ s: { r: 24, c: 3 }, e: { r: 24, c: 4 } }];
  return ws;
}

describe("phone, date and password rules", () => {
  it("normalizes Saudi mobiles and keeps the leading zero meaning", () => {
    expect(normPhone("0501234567")).toBe("966501234567");
    expect(normPhone("501234567")).toBe("966501234567");
    expect(normPhone("+966 50 123 4567")).toBe("966501234567");
    expect(normPhone("00966501234567")).toBe("966501234567");
    expect(normPhone("0112345678")).toBeNull();
  });
  it("accepts Gregorian dates in two orders and rejects Hijri", () => {
    expect(parseDate("2015-03-01").v).toBe("2015-03-01");
    expect(parseDate("01/03/2015").v).toBe("2015-03-01");
    expect(parseDate("1436/05/10").v).toBe("2015-03-01");
    expect(parseDate("1436/05/10").hijri).toBe(true);
    expect(parseDate("2015-02-30").err).toBeTruthy();
  });
  it("requires 8+ chars with letters and digits", () => {
    expect(strongEnough("abc12")).toBeTruthy();
    expect(strongEnough("abcdefgh")).toBeTruthy();
    expect(strongEnough("abcd1234")).toBeNull();
  });
});

describe("ministry report parsing", () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ministrySheet("الأول الابتدائي", "1", [
      ["طالب أول تجريبي", "1000000001"],
      ["طالب ثان تجريبي", "1000000002"],
    ]),
    "Sheet1",
  );
  XLSX.utils.book_append_sheet(
    wb,
    ministrySheet("الثاني الابتدائي", "2", [["طالب ثالث تجريبي", "1000000003"]]),
    "Sheet2",
  );
  const p = parseWorkbook(buf(wb), "students");
  it("reads every sheet, skips titles, English duplicate lines and footer", () => {
    expect(p.sheets).toBe(2);
    expect(p.rows.map((r) => r.values["full_name"])).toEqual([
      "طالب أول تجريبي",
      "طالب ثان تجريبي",
      "طالب ثالث تجريبي",
    ]);
  });
  it("keeps a row that has an ID but no name so it is reported, and skips an English line repeating the previous ID", () => {
    const w = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      w,
      XLSX.utils.aoa_to_sheet([
        ["اسم الطالب", "رقم الهوية"],
        ["طالب أ", "1000000041"],
        ["Student A", "1000000041"],
        ["", "1000000042"],
      ]),
      "s",
    );
    const q = parseWorkbook(buf(w), "students");
    expect(q.rows.map((r) => r.values["national_id"])).toEqual(["1000000041", "1000000042"]);
    expect(validate("students", q.rows, empty)[1]!.errors).toContain("الاسم مطلوب");
  });
  it("finds the ID under a two-line merged header and the sheet's grade/section", () => {
    expect(p.rows[0]!.values["national_id"]).toBe("1000000001");
    expect(p.rows[2]!.values["grade"]).toBe("الثاني الابتدائي");
    expect(p.rows[2]!.values["section"]).toBe("2");
  });
  it("reports formula cells instead of trusting them", () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["اسم الطالب", "رقم الهوية"],
      ["طالب تجريبي", "1000000009"],
    ]);
    ws["B2"] = { t: "s", v: "1000000009", f: 'CONCAT("1","000000009")' };
    const w2 = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(w2, ws, "x");
    const r = parseWorkbook(buf(w2), "students").rows[0]!;
    expect(validate("students", [r], empty)[0]!.errors.join()).toMatch(/صيغ/);
  });
  it("blank template has only column names", () => {
    const t = XLSX.read(buf(templateBook("teachers")), { type: "array" });
    const rows = XLSX.utils
      .sheet_to_json<string[]>(t.Sheets["البيانات"]!, {
        header: 1,
        blankrows: false,
      })
      .filter((r) => r.some((c) => String(c ?? "").trim()));
    expect(rows).toEqual([FIELDS.teachers.map((f) => f.label)]);
  });
});

describe("validation rules (import and single add)", () => {
  const raw = (values: Record<string, string>, line = 2) => ({
    sheet: "s",
    line,
    values,
    formulas: [],
  });
  const lk: Lookups = {
    ...empty,
    sections: new Map([["الاول|ا", { id: "S1", year_id: "Y", capacity: 1, used: 0 }]]),
    existingIds: new Map([["1000000005", "OLD"]]),
  };
  it("student needs a 10-digit ID; duplicates in the file are rejected", () => {
    const r = validate(
      "students",
      [
        raw({ full_name: "أ ب" }),
        raw({ full_name: "ج د", national_id: "1000000001" }),
        raw({ full_name: "هـ و", national_id: "1000000001" }),
      ],
      lk,
    );
    expect(r[0]!.errors.join()).toMatch(/مطلوب/);
    expect(r[1]!.errors).toEqual([]);
    expect(r[2]!.errors.join()).toMatch(/مكرر/);
  });
  it("existing student is reused, not duplicated", () => {
    const r = validate("students", [raw({ full_name: "قديم", national_id: "1000000005" })], lk)[0]!;
    expect(r.existingId).toBe("OLD");
    expect(r.errors).toEqual([]);
  });
  it("section number is never mapped to a letter automatically; an explicit choice is required", () => {
    const l2: Lookups = {
      ...empty,
      sections: new Map([["الاول|ب", { id: "SB", year_id: "Y", capacity: null, used: 0 }]]),
    };
    const row = raw({
      full_name: "أ",
      national_id: "1000000021",
      grade: "الأول",
      section: "2",
    });
    const before = validate("students", [row], l2)[0]!;
    expect(before.section).toBeUndefined();
    expect(before.unmatchedSection?.key).toBe("الاول|2");
    expect(before.errors.join()).toMatch(/اختر الشعبة/);
    const after = validate("students", [row], {
      ...l2,
      sectionChoice: new Map([["الاول|2", "SB"]]),
    })[0]!;
    expect(after.section?.id).toBe("SB");
    expect(after.errors).toEqual([]);
    expect(after.notes.join()).toMatch(/باختيارك/);
  });
  it("Hijri conversion is shown in the row note with both dates", () => {
    const r = validate(
      "students",
      [
        raw({
          full_name: "أ",
          national_id: "1000000022",
          birth_date: "1436/05/10",
        }),
      ],
      empty,
    )[0]!;
    expect(r.data["birth_date"]).toBe("2015-03-01");
    expect(r.notes.join()).toMatch(/1436\/05\/10.*2015-03-01/);
  });
  it("teacher ID and mobile pointing to different people is a conflict, not a merge", () => {
    const lk: Lookups = {
      ...empty,
      existingIds: new Map([["1000000031", "T1"]]),
      existingPhones: new Map([["966501111112", "T2"]]),
      rowNid: new Map([["T2", "1000000032"]]),
    };
    const a = validate(
      "teachers",
      [raw({ full_name: "م", national_id: "1000000031", phone: "0501111112" })],
      lk,
    )[0]!;
    expect(a.existingId).toBeUndefined();
    expect(a.errors.join()).toMatch(/تعارض/);
    const b = validate(
      "teachers",
      [raw({ full_name: "م", national_id: "1000000033", phone: "0501111112" })],
      lk,
    )[0]!;
    expect(b.existingId).toBeUndefined();
    expect(b.errors.join()).toMatch(/تعارض/);
  });
  it("section capacity is enforced before saving", () => {
    const r = validate(
      "students",
      [
        raw({
          full_name: "أ",
          national_id: "1000000011",
          grade: "الأول",
          section: "أ",
        }),
        raw({
          full_name: "ب",
          national_id: "1000000012",
          grade: "الأول",
          section: "أ",
        }),
      ],
      lk,
    );
    expect(r[0]!.errors).toEqual([]);
    expect(r[1]!.errors.join()).toMatch(/ممتلئة/);
  });
  it("guardian needs a name and a valid mobile; never matched by name alone", () => {
    const r = validate(
      "students",
      [
        raw({
          full_name: "أ",
          national_id: "1000000013",
          guardian_name: "ولي",
          guardian_phone: "123",
        }),
      ],
      lk,
    )[0]!;
    expect(r.errors.join()).toMatch(/جوال ولي الأمر/);
  });
  it("guardian with name + ID and no mobile is accepted (login waits for the mobile)", () => {
    const r = validate(
      "students",
      [
        raw({
          full_name: "أ",
          national_id: "1000000014",
          guardian_name: "ولي",
          guardian_id: "1000000022",
        }),
      ],
      lk,
    )[0]!;
    expect(r.errors).toEqual([]);
    expect(r.data["guardian_phone"]).toBeNull();
  });
  it("guardian ID is required whenever guardian details are given", () => {
    const r = validate(
      "students",
      [
        raw({
          full_name: "أ",
          national_id: "1000000015",
          guardian_name: "ولي",
          guardian_phone: "0501234567",
        }),
      ],
      lk,
    )[0]!;
    expect(r.errors.join()).toMatch(/هوية ولي الأمر مطلوبة/);
  });
  it("teacher needs a valid mobile; same mobile twice is rejected", () => {
    const r = validate(
      "teachers",
      [
        raw({ full_name: "م1", phone: "0501111111" }),
        raw({ full_name: "م2", phone: "501111111" }),
        raw({ full_name: "م3" }),
      ],
      empty,
    );
    expect(r[0]!.errors).toEqual([]);
    expect(r[1]!.errors.join()).toMatch(/مكرر/);
    expect(r[2]!.errors.join()).toMatch(/الجوال مطلوب/);
  });
  it("student template matches intake identity, guardian, address, terms and due-date fields", () => {
    const t = XLSX.read(buf(templateBook("students")), { type: "array" });
    const headers =
      XLSX.utils.sheet_to_json<string[]>(t.Sheets["البيانات"]!, {
        header: 1,
        blankrows: false,
      })[0] ?? [];
    for (const label of [
      "الاسم بالإنجليزية",
      "جنسية الطالب",
      "الفصول المطلوبة",
      "استحقاق الفصل الأول",
      "استحقاق الفصل الثاني",
      "الشارع",
      "الحي",
      "المدينة",
      "الدولة",
      "العنوان الوطني المختصر",
      "جنسية ولي الأمر",
    ])
      expect(headers).toContain(label);
    const help = XLSX.utils
      .sheet_to_json<string[]>(t.Sheets["تعليمات"]!, { header: 1 })
      .flat()
      .join(" ");
    expect(help).toContain("فاتورة وافق");
    expect(help).toContain("رقم ركاز");
  });
  it("new workbook columns parse and validate with explicit term and address choices", () => {
    const row = raw({
      full_name: "طالبة اختبار كاملة",
      national_id: "1000000051",
      name_en: "Synthetic Student",
      nationality: "سعودي",
      terms: "الفصل الأول",
      due1: "2027-09-15",
      addr_city: "الرياض",
      addr_country: "السعودية",
      addr_short: "RRRD2929",
      guardian_name: "ولي أمر اختبار",
      guardian_id: "1000000052",
      guardian_nationality: "مصري",
    });
    const checked = validate("students", [row], empty)[0]!;
    expect(checked.errors).toEqual([]);
    expect(checked.terms).toEqual([1]);
    expect(checked.data["due1"]).toBe("2027-09-15");
    expect(checked.data["nationality"]).toBe("SA");
    expect(checked.data["guardian_nationality"]).toBe("EG");
    expect(checked.data["addr_country"]).toBe("SA");
    expect(checked.data["addr_short"]).toBe("RRRD2929");
  });
  it("legacy blank terms retain both and blank nationality follows the owner's ID rule", () => {
    const saudi = validate(
      "students",
      [raw({ full_name: "طالب أ", national_id: "1000000053" })],
      empty,
    )[0]!;
    const yemeni = validate(
      "students",
      [raw({ full_name: "طالب ب", national_id: "2000000053" })],
      empty,
    )[0]!;
    expect(saudi.terms).toEqual([1, 2]);
    expect(saudi.data["nationality"]).toBe("SA");
    expect(yemeni.data["nationality"]).toBe("YE");
  });
  it("rejects an invalid due date, a date for an unchosen term and a malformed short address", () => {
    const badDate = validate(
      "students",
      [
        raw({
          full_name: "طالب أ",
          national_id: "1000000054",
          due1: "2027-02-30",
        }),
      ],
      empty,
    )[0]!;
    const wrongTerm = validate(
      "students",
      [
        raw({
          full_name: "طالب أ",
          national_id: "1000000054",
          terms: "الفصل الثاني",
          due1: "2027-09-15",
        }),
      ],
      empty,
    )[0]!;
    const badAddress = validate(
      "students",
      [
        raw({
          full_name: "طالب أ",
          national_id: "1000000054",
          addr_short: "123",
        }),
      ],
      empty,
    )[0]!;
    expect(badDate.errors.join()).toMatch(/تاريخ غير صالح/);
    expect(wrongTerm.errors.join()).toMatch(/غير محدد ضمن الفصول/);
    expect(badAddress.errors.join()).toMatch(/4 أحرف/);
  });
  it("parses country labels and supported term choices without guessing unknown values", () => {
    expect(importCountry("يمني", "nationality")).toBe("YE");
    expect(importCountry("اليمن", "country")).toBe("YE");
    expect(importTerms("فصلان")).toEqual([1, 2]);
    expect(importTerms("الفصل الثاني")).toEqual([2]);
    expect(importTerms("ثلاثة فصول")).toBeNull();
    expect(parseDueDate("2027-12-17").v).toBe("2027-12-17");
  });
});

describe("WhatsApp code delivery helpers", () => {
  it("verifies Supabase hook signatures and rejects tampering/old timestamps", async () => {
    const secretBytes = new Uint8Array(32).fill(7);
    const secret = "v1,whsec_" + btoa(String.fromCharCode(...secretBytes));
    const body = JSON.stringify({
      user: { id: "u", phone: "966500000000" },
      sms: { otp: "123456" },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey(
      "raw",
      secretBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = btoa(
      String.fromCharCode(
        ...new Uint8Array(
          await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`id1.${ts}.${body}`)),
        ),
      ),
    );
    const h = (sig: string, t = ts) =>
      new Headers({
        "webhook-id": "id1",
        "webhook-timestamp": t,
        "webhook-signature": `v1,${sig}`,
      });
    expect(await verifyAuthHook(secret, h(mac), body)).toBe(true);
    expect(await verifyAuthHook(secret, h(mac), body.replace("123456", "000000"))).toBe(false);
    expect(await verifyAuthHook(secret, h(mac, String(Number(ts) - 3600)), body)).toBe(false);
  });
  it("maps WATI status events and ignores others", () => {
    expect(
      watiStatus({
        eventType: "templateMessageFailed",
        localMessageId: "x",
        failedCode: "131026",
      })?.status,
    ).toBe("failed");
    expect(watiStatus({ eventType: "sentMessageDELIVERED_v2", localMessageId: "x" })?.status).toBe(
      "delivered",
    );
    expect(watiStatus({ eventType: "message", localMessageId: "" })).toBeNull();
  });
});
