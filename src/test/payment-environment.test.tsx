import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PayNow } from "@/components/student-finance/pay-now";
import { PaymentTest } from "@/components/student-finance/payment-test";
import { PaymentGatewaySetup } from "@/components/integrations/payment-gateway";

// No QueryClient provider is supplied: mounting any queried payment child would fail.
// An unsupported environment must stop before a query, provider or payment function is used.
vi.mock("@/lib/payment-gateway.functions", () => ({
  savePaymentGateway: vi.fn(), testPaymentGateway: vi.fn(),
  startGuardianPayment: vi.fn(), verifyGuardianPayment: vi.fn(),
}));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("production payment surfaces", () => {
  it.each(["https://api.kalmalki.com", undefined, "https://other.supabase.co"])("does not offer a guardian payment or simulation on %s", (url) => {
    vi.stubEnv("VITE_SUPABASE_URL", url);
    vi.stubGlobal("__RIKAZ_TEST_BACKEND__", false);
    // A leftover public project label must not turn production into the test backend.
    vi.stubEnv("VITE_SUPABASE_PROJECT_ID", "czoaudsfbinpkwqsmhrd");
    expect(renderToStaticMarkup(<PayNow studentId="synthetic-student" obligations={[]} />)).toBe("");
    const page = renderToStaticMarkup(<PaymentTest requestId="synthetic-request" />);
    expect(page).toContain("لم يُفعّل الدفع الإلكتروني على الإنتاج");
    expect(page).not.toContain("سداد تجريبي ناجح");
    const setup = renderToStaticMarkup(<PaymentGatewaySetup orgId="synthetic-org" />);
    expect(setup).toContain("بيئة الاختبار فقط");
    expect(setup).not.toContain("type=\"password\"");
    expect(setup).not.toContain("تنفيذ دفعة اختبار");
  });
});
