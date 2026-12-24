import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
const ask = vi.hoisted(() => vi.fn());
vi.mock("@/components/confirm", () => ({ ask }));
import { WafeqSection, WafeqEditor, WafeqRecords } from "@/components/integrations/wafeq-ui";
afterEach(cleanup);
it("sections show their heading, actions and draft inputs directly without an accordion", () => {
  render(
    <WafeqSection title="قسم اختبار" action={<button>إجراء اختبار</button>}>
      <label>
        بيانات غير محفوظة
        <input defaultValue="" />
      </label>
    </WafeqSection>,
  );
  expect(screen.getByRole("heading", { name: "قسم اختبار" })).toBeVisible();
  expect(screen.getByRole("button", { name: "إجراء اختبار" })).toBeVisible();
  expect(document.querySelector("details")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("بيانات غير محفوظة"), {
    target: { value: "مسودة" },
  });
  expect(screen.getByLabelText("بيانات غير محفوظة")).toHaveValue("مسودة");
});
it("record content is directly visible inside a contained scroll region", () => {
  render(
    <WafeqRecords>
      <table>
        <tbody>
          <tr>
            <td>سجل اختبار</td>
          </tr>
        </tbody>
      </table>
    </WafeqRecords>,
  );
  expect(screen.getByRole("table")).toBeVisible();
  expect(screen.queryByRole("button", { name: "عرض السجلات" })).not.toBeInTheDocument();
});
it("editor opening neither submits nor changes existing data", () => {
  const save = vi.fn();
  render(
    <WafeqEditor title="تعديل اختبار">
      <form onSubmit={save}>
        <label>
          القيمة
          <input defaultValue="مسودة" />
        </label>
        <button type="submit">حفظ</button>
      </form>
    </WafeqEditor>,
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "تعديل اختبار" }));
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(screen.getByLabelText("القيمة")).toHaveValue("مسودة");
  expect(save).not.toHaveBeenCalled();
});
