import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PayNow } from "@/components/student-finance/pay-now";
import { PaymentTest } from "@/components/student-finance/payment-test";
import { PaymentGatewaySetup } from "@/components/integrations/payment-gateway";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// No QueryClient provider is supplied: mounting any queried payment child would fail.
// An unsupported environment must stop before a query, provider or payment function is used.
vi.mock("@/lib/payment-gateway.functions", () => ({
  savePaymentGateway: vi.fn(),
  testPaymentGateway: vi.fn(),
  startGuardianPayment: vi.fn(),
  verifyGuardianPayment: vi.fn(),
  paymentRuntimeStatus: vi.fn(),
  beginGatewayVerification: vi.fn(),
  verifyGatewayVerification: vi.fn(),
  gatewayVerificationStatus: vi.fn(),
  guardianLivePaymentAvailable: vi.fn(),
  guardianLivePaymentState: vi.fn(),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("production payment surfaces", () => {
  it.each(["https://api.kalmalki.com", undefined, "https://other.supabase.co"])(
    "does not offer a guardian payment or simulation on %s",
    (url) => {
      vi.stubEnv("VITE_SUPABASE_URL", url);
      vi.stubGlobal("__RIKAZ_TEST_BACKEND__", false);
      vi.stubGlobal("__RIKAZ_PRODUCTION_BACKEND__", false);
      // A leftover public project label must not turn production into the test backend.
      vi.stubEnv("VITE_SUPABASE_PROJECT_ID", "czoaudsfbinpkwqsmhrd");
      expect(renderToStaticMarkup(<PayNow studentId="synthetic-student" obligations={[]} />)).toBe(
        "",
      );
      const page = renderToStaticMarkup(<PaymentTest requestId="synthetic-request" />);
      expect(page).toContain("هذه الصفحة للمحاكاة في بيئة الاختبار فقط");
      expect(page).not.toContain("سداد تجريبي ناجح");
      const setup = renderToStaticMarkup(<PaymentGatewaySetup orgId="synthetic-org" />);
      expect(setup).toContain("بيئة قاعدة البيانات غير معتمدة");
      expect(setup).not.toContain('type="password"');
      expect(setup).not.toContain("تنفيذ دفعة اختبار");
    },
  );
  it("offers generic production configuration without mounting a simulation or initiating a payment", () => {
    vi.stubGlobal("__RIKAZ_TEST_BACKEND__", false);
    vi.stubGlobal("__RIKAZ_PRODUCTION_BACKEND__", true);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const setup = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <PaymentGatewaySetup orgId="synthetic-org" />
      </QueryClientProvider>,
    );
    expect(setup).toContain("إعداد إنتاج — يبدأ كمسودة");
    expect(setup).toContain("حفظ مسودة");
    expect(setup).toContain('type="password"');
    expect(setup).toContain("HMAC SHA-256");
    expect(setup).not.toContain("إنتاج — غير متاح حاليًا");
    expect(setup).not.toContain("مزوّد محاكى — دون دفعات فعلية");
    expect(renderToStaticMarkup(<PaymentTest requestId="synthetic-request" />)).not.toContain(
      "سداد تجريبي ناجح",
    );
    client.clear();
  });
});
