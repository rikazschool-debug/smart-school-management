import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DocDatePicker } from "@/components/hr/doc-date-picker";
import { setLangMemory } from "@/i18n";

// الأسماء المعروضة يجب أن تكون عربيًا لا مفاتيح القاموس (dh.1 / dg.3 / dw.1).
const KEY = /^[a-z]{2,3}\.\d+$/;

afterEach(() => {
  cleanup();
  setLangMemory("ar");
});

function open(label: string) {
  render(<DocDatePicker value="" cal="" label={label} onPick={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: `اختيار ${label} من التقويم` }));
}

describe("document-date calendar labels in Arabic", () => {
  it("shows Arabic month names in the month selector, never dictionary keys", () => {
    open("تاريخ الهوية");
    const months = within(screen.getByLabelText("الشهر"))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(months).toContain("يناير");
    expect(months).toContain("ديسمبر");
    expect(months.filter((m) => KEY.test(m ?? ""))).toEqual([]);
  });

  it("shows Arabic weekday names in the header row, never dictionary keys", () => {
    open("تاريخ جواز السفر");
    expect(screen.getByText("أحد")).toBeInTheDocument();
    expect(screen.getByText("سبت")).toBeInTheDocument();
    expect(screen.queryByText("dw.1")).toBeNull();
    expect(screen.queryByText("dw.7")).toBeNull();
  });

  it("shows Arabic Hijri month names and a Gregorian tooltip without keys", () => {
    open("تاريخ الرخصة");
    fireEvent.click(screen.getByRole("radio", { name: "هجري (أم القرى)" }));
    const months = within(screen.getByLabelText("الشهر"))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(months).toContain("محرم");
    expect(months).toContain("ذو الحجة");
    expect(months.filter((m) => KEY.test(m ?? ""))).toEqual([]);
    const grid = screen.getByRole("grid", { name: /14\d\d/ });
    const titles = within(grid)
      .getAllByRole("button")
      .map((b) => b.getAttribute("title") ?? "");
    const withTitle = titles.filter(Boolean);
    expect(withTitle.length).toBeGreaterThan(0);
    expect(
      withTitle.some((t) =>
        /يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر/.test(t),
      ),
    ).toBe(true);
    expect(withTitle.filter((t) => KEY.test(t.split(" ")[1] ?? ""))).toEqual([]);
  });

  it("keeps English month names when English is selected", () => {
    setLangMemory("en");
    render(<DocDatePicker value="2026-12-01" cal="gregorian" label="ID date" onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button"));
    const months = within(screen.getAllByRole("combobox")[0]!)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(months).toContain("January");
    expect(months).toContain("December");
    expect(months.filter((m) => KEY.test(m ?? ""))).toEqual([]);
  });
});
