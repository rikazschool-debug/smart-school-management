import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    onClick,
    ...props
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    "aria-current"?: "page";
  }) => (
    <a
      href="#"
      aria-current={props["aria-current"]}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
}));

import { WafeqSidebarSections } from "@/components/integrations/wafeq-sidebar";
import {
  WAFEQ_SIDEBAR_GROUPS,
  wafeqSidebarSearch,
} from "@/components/integrations/wafeq-workspace-state";

afterEach(cleanup);

it("lists every accounting destination and panel directly in the main sidebar", () => {
  render(<WafeqSidebarSections current="overview" onPick={vi.fn()} itemCls="item" />);
  const navigation = screen.getByRole("navigation", {
    name: "أقسام التكامل المحاسبي",
  });
  const labels = WAFEQ_SIDEBAR_GROUPS.flatMap((group) => group.items.map((item) => item.label));
  expect(labels).toHaveLength(10);
  for (const label of labels) expect(screen.getByRole("link", { name: label })).toBeVisible();
  expect(navigation).toContainElement(
    screen.getByRole("link", { name: "الحسابات ومراكز التكلفة" }),
  );
  expect(screen.getByRole("heading", { name: "الإعداد المحاسبي" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "العمليات والمطابقة" })).toBeVisible();
});

it("marks the normalized legacy panel active and closes the drawer on selection", () => {
  const pick = vi.fn();
  render(<WafeqSidebarSections current="receipts" onPick={pick} itemCls="item" />);
  expect(screen.getByRole("link", { name: "ربط القبض بوافق" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByRole("link", { name: "المتابعة" })).not.toHaveAttribute("aria-current");
  fireEvent.click(screen.getByRole("link", { name: "التدقيق المالي" }));
  expect(pick).toHaveBeenCalledOnce();
});

it("keeps the authorized scope, filters and finance display state while closing operation detail", () => {
  expect(
    wafeqSidebarSearch(
      {
        v: "dashboard",
        y: "year",
        b: "branch",
        tab: "unrelated",
        wf_connection: "connection",
        wf_school: "school",
        wf_filter: "state:unknown",
        wf_detail: "operation",
      },
      "audit",
    ),
  ).toEqual({
    v: "wafeq",
    y: "year",
    b: "branch",
    wf_connection: "connection",
    wf_school: "school",
    wf_filter: "state:unknown",
    wf_tab: "audit",
    wf_detail: "",
  });
});
