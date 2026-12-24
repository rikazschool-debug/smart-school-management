import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { PageSections } from "@/components/ui/page-sections";

afterEach(cleanup);

it("passes the original transport destination to the caller without resetting its state", () => {
  const navigate = vi.fn();
  function Example() {
    const [tab, setTab] = useState("requests");
    return (
      <PageSections
        label="transport"
        value={tab}
        items={[
          { value: "requests", label: "Requests" },
          { value: "students", label: "Students" },
          { value: "buses", label: "Buses" },
        ]}
        onValueChange={(next) => {
          setTab(next);
          navigate({ search: { tab: next } });
        }}
      />
    );
  }
  render(<Example />);
  fireEvent.click(screen.getByRole("button", { name: "Students" }));
  fireEvent.click(screen.getByRole("button", { name: "Buses" }));
  expect(navigate.mock.calls).toEqual([
    [{ search: { tab: "students" } }],
    [{ search: { tab: "buses" } }],
  ]);
});

it("does not call the destination handler for a disabled section", () => {
  const onSelect = vi.fn();
  render(
    <PageSections
      label="sections"
      value="requests"
      items={[
        { value: "requests", label: "Requests" },
        { value: "locked", label: "Locked", disabled: true },
      ]}
      onValueChange={onSelect}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Locked" }));
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Requests" }));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("requests");
});
