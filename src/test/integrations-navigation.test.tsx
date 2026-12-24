import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { IntegrationSections, INT_TABS } from "@/components/integrations/sections";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
afterEach(() => {
  cleanup();
  navigate.mockClear();
});

it("opens banking through its existing central route", () => {
  render(<IntegrationSections value="overview" />);
  fireEvent.click(screen.getByRole("button", { name: "إدارة الربط البنكي" }));
  expect(navigate).toHaveBeenCalledExactlyOnceWith({ to: "/app/banking" });
});

it("returns from banking to the selected existing integrations section", () => {
  render(<IntegrationSections value="banking" />);
  const keys = INT_TABS.find((t) => t.k === "keys");
  if (!keys) throw new Error("keys section missing");
  fireEvent.click(screen.getByRole("button", { name: keys.l }));
  expect(navigate).toHaveBeenCalledExactlyOnceWith({
    to: "/app/integrations",
    search: { tab: "keys" },
  });
});

it("preserves every existing integrations destination", () => {
  expect(INT_TABS.map((t) => t.k)).toEqual([
    "overview",
    "services",
    "keys",
    "resources",
    "logs",
    "webhooks",
    "inbox",
    "explorer",
    "docs",
    "banking",
  ]);
});
