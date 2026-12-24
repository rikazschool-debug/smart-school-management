import { describe, expect, it } from "vitest";
import { checkAutomaticTemplate } from "@/lib/message-delivery.server";
import { changedColumns, displayNameOf, editIssues, localMobile } from "@/lib/student-intake";
import {
  termsOf,
  trackLabel,
  arabicToEnglishName,
  intakeCodeHash,
  intakeIssues,
  intakeTemplateParams,
  INTAKE_TEMPLATE_PARAMS,
  intakeSchema,
} from "@/lib/student-intake";
import { COUNTRIES } from "@/lib/countries";

const valid = {
  schoolId: "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427",
  student: {
    full_name: "سارة محمد عبدالله القحطاني",
    display_name: "",
    name_en: "Sarah Mohammed Abdullah Alqahtani",
    national_id: "1999999031",
    birth_date: "2019-03-04",
    gender: "female",
    nationality: "SA",
  },
  guardian: {
    full_name: "محمد عبدالله القحطاني",
    national_id: "1999999032",
    phone: "0551234567",
    relationship: "father",
    nationality: "SA",
  },
  address: {
    street: "طريق الملك فهد",
    district: "العليا",
    city: "الرياض",
    country: "SA",
    short: "RRRD2929",
  },
};

describe("student intake", () => {
  it("accepts complete data and names each missing field", () => {
    expect(intakeIssues(valid)).toEqual({});
    const bad = intakeIssues({
      ...valid,
      student: { ...valid.student, national_id: "123", gender: "" },
      guardian: { ...valid.guardian, phone: "12345" },
      address: { ...valid.address, short: "12AB" },
    });
    expect(Object.keys(bad).sort()).toEqual([
      "address.short",
      "guardian.phone",
      "student.gender",
      "student.national_id",
    ]);
  });
  it("refuses a guardian ID equal to the student ID", () => {
    expect(
      intakeIssues({
        ...valid,
        guardian: { ...valid.guardian, national_id: valid.student.national_id },
      })["guardian.national_id"],
    ).toBeTruthy();
  });
  it("fills every data-template variable in order and never carries the code", () => {
    const p = intakeTemplateParams(
      intakeSchema.parse({
        ...valid,
        address: { street: "", district: "", city: "", country: "", short: "" },
      }),
      "مدرسة الاختبار",
    );
    expect(Object.keys(p)).toEqual([...INTAKE_TEMPLATE_PARAMS]);
    expect(p["1"]).toBe("محمد عبدالله القحطاني");
    expect(p["2"]).toBe("مدرسة الاختبار");
    expect(p["6"]).toBe("أنثى");
    expect(p["7"]).toBe("سعودي");
    expect(p["9"]).toBe("أب");
    expect(p["10"]).toBe("—");
    expect(p["11"]).toBeUndefined();
    expect(Object.keys(p)).toHaveLength(10);
    expect(Object.values(p).every((x) => x.length > 0)).toBe(true);
  });
  it("hashes the code with the same formula as the database", async () => {
    // sha256("a:1") computed independently
    expect(await intakeCodeHash("a", "1")).toBe(
      "2b2c40a6706d9e5f320d553628313833e3668d8b0c8f5b0a25a2ca7d926df6d4",
    );
    expect(await intakeCodeHash("a", "1")).not.toBe(await intakeCodeHash("a", "2"));
  });
  it("suggests an English spelling from the Arabic name", () => {
    expect(arabicToEnglishName("سارة محمد عبدالله")).toBe("Sarah Mohammed Abdullah");
    expect(arabicToEnglishName("فهد بن عبد الرحمن")).toMatch(/^Fahad bin Abdul/);
    expect(arabicToEnglishName("")).toBe("");
  });
  it("charges only the chosen terms and takes the track from the gender", () => {
    expect(termsOf("both")).toEqual([1, 2]);
    expect(termsOf("first")).toEqual([1]);
    expect(termsOf("second")).toEqual([2]);
    expect(termsOf("")).toEqual([]);
    expect(trackLabel("female")).toBe("بنات");
    expect(trackLabel("male")).toBe("بنين");
  });
  it("lists unique country codes with a nationality each", () => {
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
    expect(COUNTRIES.length).toBeGreaterThan(180);
    expect(COUNTRIES.every((c) => /^[A-Z]{2}$/.test(c.code) && c.country && c.nationality)).toBe(
      true,
    );
  });
  it("accepts the data template only as Utility without a code variable, and the code template only as Authentication", () => {
    const data = {
      name: "rikaz_student_intake_confirm",
      status: "approved",
      category: "UTILITY",
      header: { type: "none" },
      body_original: "{{1}} {{2}} {{3}} {{4}} {{5}} {{6}} {{7}} {{8}} {{9}} {{10}}",
      buttons: [],
    };
    const otp = {
      name: "rikaz_student_intake_otp",
      status: "approved",
      category: "AUTHENTICATION",
      body_original: "{{1}} هو رمز التحقق الخاص بك.",
      buttons: [{ type: "copy_code" }],
    };
    expect(checkAutomaticTemplate(data, "rikaz_student_intake_confirm")).toBe(true);
    expect(checkAutomaticTemplate(otp, "rikaz_student_intake_otp")).toBe(true);
    expect(() =>
      checkAutomaticTemplate(
        { ...data, body_original: data.body_original + " {{11}}" },
        "rikaz_student_intake_confirm",
      ),
    ).toThrow();
    expect(() =>
      checkAutomaticTemplate(
        { ...data, category: "AUTHENTICATION" },
        "rikaz_student_intake_confirm",
      ),
    ).toThrow();
    expect(() =>
      checkAutomaticTemplate({ ...otp, category: "UTILITY" }, "rikaz_student_intake_otp"),
    ).toThrow();
  });
  it("suggests the display name from the first and last name", () => {
    expect(displayNameOf("سارة محمد عبدالله القحطاني")).toBe("سارة القحطاني");
    expect(displayNameOf("عبد الله محمد آل سعود")).toBe("عبد الله آل سعود");
    expect(displayNameOf("سارة")).toBe("سارة");
    expect(displayNameOf("")).toBe("");
  });
  it("keeps the 9 digits after the fixed 966 prefix", () => {
    for (const x of [
      "0570567341",
      "570567341",
      "966570567341",
      "+966 57 056 7341",
      "00966570567341",
      "٠٥٧٠٥٦٧٣٤١",
    ])
      expect(localMobile(x)).toBe("570567341");
    expect(localMobile("57056734199")).toBe("570567341");
    expect(
      intakeIssues({
        ...valid,
        guardian: {
          ...valid.guardian,
          phone: "966" + localMobile("0570567341"),
        },
      })["guardian.phone"],
    ).toBeUndefined();
    expect(
      intakeIssues({
        ...valid,
        guardian: { ...valid.guardian, phone: "966470567341" },
      })["guardian.phone"],
    ).toBeTruthy();
  });
  it("edits an older record without forcing data it never had, and writes only what changed", () => {
    const rec = {
      student: {
        full_name: "أحمد خليفة الدوسري",
        display_name: "",
        name_en: "",
        national_id: "",
        birth_date: "",
        gender: "",
        nationality: "",
        email: "",
        csmart_no: "9246",
        status: "active",
      },
      address: { street: "", district: "", city: "", country: "", short: "" },
      guardians: [
        {
          full_name: "خليفة أحمد الدوسري",
          national_id: "",
          phone: "",
          relationship: "father",
          nationality: "",
        },
      ],
    };
    expect(editIssues(rec)).toEqual({});
    expect(
      editIssues({
        ...rec,
        student: { ...rec.student, national_id: "1179255318" },
        guardians: [{ ...rec.guardians[0]!, national_id: "1179255318", phone: "12345" }],
      }),
    ).toEqual(
      expect.objectContaining({
        "guardians.0.national_id": expect.any(String),
        "guardians.0.phone": expect.any(String),
      }),
    );
    expect(
      changedColumns(
        {
          full_name: "أ",
          nationality: null,
          email: "x@y.sa",
          national_id: "1179255318",
        },
        {
          full_name: "أ",
          nationality: "SA",
          email: "",
          national_id: "1179255318",
        },
      ),
    ).toEqual({ nationality: "SA", email: null });
  });
});
