import { createFileRoute } from "@tanstack/react-router";
import { PaymentTest } from "@/components/student-finance/payment-test";
export const Route = createFileRoute("/_authenticated/app/payment-test")({
  validateSearch: (s: Record<string, unknown>) => ({
    request: typeof s["request"] === "string" ? s["request"] : "",
  }),
  head: () => ({
    meta: [
      { title: "ركاز — دفع الرسوم التجريبي" },
      {
        name: "description",
        content: "صفحة دفع رسوم الطلاب بالمزوّد المحاكى في بيئة اختبار ركاز.",
      },
      { property: "og:title", content: "ركاز — دفع الرسوم التجريبي" },
      {
        property: "og:description",
        content: "دفع تجريبي موثّق للرسوم دون تحصيل فعلي.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: function Page() {
    const { request } = Route.useSearch();
    return <PaymentTest requestId={request} />;
  },
});
