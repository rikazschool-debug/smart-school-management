import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { WafeqSearchPick } from "../components/integrations/wafeq-search-pick";
import { WafeqSetupProgress } from "../components/integrations/wafeq-setup";

const options = [
  {
    id: "acc_4jk9zHBwUHGyipVVqo6jDm",
    label: "رسوم أخرى",
    secondary: "Other Charges · الرمز 415",
    keywords: "Other Charges 415",
  },
  {
    id: "acc_7g8EDPVYAuBKdbfpcDxmZR",
    label: "الرسوم الإضافية البنكية والمصاريف",
    secondary: "Bank Fees and Charges · الرمز 524",
    keywords: "Bank Fees 524",
  },
];
afterEach(cleanup);
describe("searchable Wafeq references", () => {
  it("finds an actual account by Arabic name and returns only its hidden official value", () => {
    const change = vi.fn();
    render(<WafeqSearchPick label="حساب الإيراد" value="" options={options} onChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: "حساب الإيراد" }));
    fireEvent.change(screen.getByRole("textbox", { name: "بحث في حساب الإيراد" }), {
      target: { value: "رسوم أخرى" },
    });
    expect(screen.queryByRole("option", { name: /الرسوم الإضافية/ })).toBeNull();
    fireEvent.click(within(screen.getByRole("option", { name: /رسوم أخرى/ })).getByRole("button"));
    expect(change).toHaveBeenCalledWith(options[0]!.id);
    expect(document.body.textContent).not.toContain("acc_");
  });
  it("shows an honest percentage and the actual missing elements without activating posting", () => {
    render(
      <WafeqSetupProgress
        readiness={{
          setup_percent: 40,
          setup_done: 2,
          setup_required: 5,
          setup_complete: false,
          missing_setup: [{ code: "mapping", label: "الرسوم الدراسية — مدارس الضاحية" }],
        }}
      />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByText(/الرسوم الدراسية — مدارس الضاحية/)).toBeTruthy();
    expect(screen.queryByText(/الإعداد مكتمل/)).toBeNull();
  });
});
