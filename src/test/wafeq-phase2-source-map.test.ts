import { expect, it } from "vitest";
import { serviceSkuForSource } from "@/lib/wafeq-phase2-services";

it("maps DHG elementary and middle grades to the exact approved workbook identities", () => {
  expect(
    serviceSkuForSource({
      branchCode: "DHG",
      stageName: "المرحلة الابتدائية",
      gradeName: "أول",
    }),
  ).toBe("DHG-TUI-EARLY-01");
  expect(
    serviceSkuForSource({
      branchCode: "DHG",
      stageName: "المرحلة المتوسطة",
      gradeName: "الثالث المتوسط",
    }),
  ).toBe("DHG-TUI-MID-03");
});
it("maps actual KG source labels without guessing a different level", () => {
  expect(
    serviceSkuForSource({
      branchCode: "AJY",
      stageName: "رياض الأطفال",
      gradeName: "KG1",
    }),
  ).toBe("AJY-TUI-KG-01");
  expect(
    serviceSkuForSource({
      branchCode: "AJY",
      stageName: "رياض الأطفال",
      gradeName: "KG4",
    }),
  ).toBeNull();
});
it("uses only base transport because Rikaz source and prices have no far-area dimension", () => {
  expect(serviceSkuForSource({ branchCode: "DHG", transportType: "outbound" })).toBe(
    "DHG-TRN-OW-BASE",
  );
  expect(serviceSkuForSource({ branchCode: "DHG", transportType: "return" })).toBe(
    "DHG-TRN-OW-BASE",
  );
  expect(serviceSkuForSource({ branchCode: "DHG", transportType: "round_trip" })).toBe(
    "DHG-TRN-RT-BASE",
  );
  expect(serviceSkuForSource({ branchCode: "DHG", transportType: "far" })).toBeNull();
});
it("maps only exact approved course fee names in the DHB branch and never invents a source", () => {
  expect(serviceSkuForSource({ branchCode: "DHB", extraFeeName: "دورة التحصيلي" })).toBe(
    "DHB-COURSE-ACH",
  );
  expect(serviceSkuForSource({ branchCode: "DHB", extraFeeName: "دورة القدرات" })).toBe(
    "DHB-COURSE-APT",
  );
  expect(serviceSkuForSource({ branchCode: "DHG", extraFeeName: "دورة القدرات" })).toBeNull();
  expect(serviceSkuForSource({ branchCode: "DHB", extraFeeName: "قدرات" })).toBeNull();
});
it("refuses unknown branches, stages and grades instead of inventing an item", () => {
  expect(
    serviceSkuForSource({
      branchCode: "OTHER",
      stageName: "المرحلة الابتدائية",
      gradeName: "أول",
    }),
  ).toBeNull();
  expect(
    serviceSkuForSource({
      branchCode: "DHG",
      stageName: "غير معروف",
      gradeName: "أول",
    }),
  ).toBeNull();
  expect(
    serviceSkuForSource({
      branchCode: "DHG",
      stageName: "المرحلة الابتدائية",
      gradeName: "سابع",
    }),
  ).toBeNull();
});
