// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WafeqOAuthRedirectField } from "../components/integrations/wafeq-oauth-redirect";
import { wafeqOAuthRedirectUri } from "../lib/wafeq-oauth";

afterEach(cleanup);

describe("Wafeq OAuth redirect URI", () => {
  it("builds the exact callback for Lovable, production and local test origins", () => {
    expect(wafeqOAuthRedirectUri("https://id-preview--example.lovable.app")).toBe(
      "https://id-preview--example.lovable.app/api/public/wafeq/oauth/callback",
    );
    expect(wafeqOAuthRedirectUri("https://kalmalki.lovable.app")).toBe(
      "https://kalmalki.lovable.app/api/public/wafeq/oauth/callback",
    );
    expect(wafeqOAuthRedirectUri("http://localhost:8080")).toBe(
      "http://localhost:8080/api/public/wafeq/oauth/callback",
    );
  });

  it("shows the current origin in a read-only field and copies that exact value", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<WafeqOAuthRedirectField />);
    const input = await screen.findByDisplayValue(
      `${window.location.origin}/api/public/wafeq/oauth/callback`,
    );
    expect(input).toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("button", { name: "نسخ الرابط" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/api/public/wafeq/oauth/callback`,
      ),
    );
    expect(screen.getByRole("button", { name: "تم النسخ" })).toBeTruthy();
    expect(
      screen.getByText("انسخ هذا الرابط وأضفه إلى Redirect URIs في بوابة مطوري وافق"),
    ).toBeTruthy();
  });
});
