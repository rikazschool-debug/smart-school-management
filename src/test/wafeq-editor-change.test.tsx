import { expect, it } from "vitest";
import { isWafeqEditorChange } from "@/components/integrations/wafeq-workspace-state";
it.each(["بحث الموردين", "محاكاة المورد"])("does not turn %s into an editor draft", () => {
  const root = document.createElement("div");
  root.innerHTML = "<form data-wafeq-filters><input></form>";
  expect(isWafeqEditorChange(root.querySelector("input")!)).toBe(false);
});
it("leaves the document proposal draft to its own save/close lifecycle", () => {
  const root = document.createElement("div");
  root.innerHTML = "<form data-wafeq-managed-draft><input></form>";
  expect(isWafeqEditorChange(root.querySelector("input")!)).toBe(false);
});
it("still protects genuine unsaved policy or mapping edits", () => {
  const root = document.createElement("div");
  root.innerHTML = "<form><input></form>";
  expect(isWafeqEditorChange(root.querySelector("input")!)).toBe(true);
});
