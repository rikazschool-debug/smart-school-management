import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Pick, ReferenceList } from "../components/integrations/wafeq";

const branches = [
  {
    external_id: "br_EzCPeqNu7EVPLympkWD7WH",
    name: { ar: "مدارس الضاحية الاهلية", en: "مدارس الضاحية الاهلية" },
  },
  {
    external_id: "br_FfTzYcDxGLzNWWFKPraxUT",
    name: { ar: "مدارس اجيال المعالى", en: "مدارس اجيال المعالى" },
  },
  {
    external_id: "br_PXkHQUgRqcUirChVrviAuL",
    name: {
      ar: "مدارس الضاحية الاهلية للبنات",
      en: "مدارس الضاحية الاهلية للبنات",
    },
  },
  {
    external_id: "br_Sk6MtzZAjvE8SAgjGBejj2",
    name: { ar: "مدارس قناديل الشرق", en: "مدارس قناديل الشرق" },
  },
];

afterEach(cleanup);
describe("actual Wafeq branch names in selectors and lists", () => {
  it("shows all four official names as option text and keeps br_ IDs only as values", () => {
    render(<Pick label="الفرع الرسمي" value="" onChange={vi.fn()} options={branches} />);
    for (const branch of branches) {
      const option = screen.getByRole("option", { name: branch.name.ar });
      expect(option).toHaveValue(branch.external_id);
      expect(option.textContent).not.toContain("br_");
    }
  });
  it("renders the real branch names without exposing long technical IDs", () => {
    render(<ReferenceList title="الفروع" data={branches} />);
    for (const branch of branches) {
      expect(screen.getAllByText(branch.name.ar).length).toBeGreaterThan(0);
      expect(screen.queryByText(branch.external_id)).toBeNull();
    }
  });
});
