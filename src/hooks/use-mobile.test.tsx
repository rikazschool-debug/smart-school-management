import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useIsMobile } from "./use-mobile";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useIsMobile", () => {
  it("updates when the viewport crosses the existing mobile breakpoint and removes its listener", () => {
    let onChange: (() => void) | undefined;
    const addEventListener = vi.fn((_event: string, listener: () => void) => {
      onChange = listener;
    });
    const removeEventListener = vi.fn();
    const matchMedia = vi.fn(() => ({ addEventListener, removeEventListener }));
    vi.stubGlobal("matchMedia", matchMedia);
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(768);

    const { result, unmount } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
    expect(matchMedia).toHaveBeenCalledWith("(max-width: 767px)");

    vi.spyOn(window, "innerWidth", "get").mockReturnValue(767);
    act(() => {
      if (!onChange) throw new Error("Viewport listener was not registered");
      onChange();
    });
    expect(result.current).toBe(true);
    unmount();
    expect(removeEventListener).toHaveBeenCalledWith("change", onChange);
  });
});
