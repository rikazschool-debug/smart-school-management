export const PAYMENT_CATEGORIES = {
  traditional: "تقليدية",
  cards: "البطاقات",
  wallets: "المحافظ الرقمية",
  transfers: "التحويلات",
  deferred: "التقسيط والآجل",
  gateways: "بوابات الدفع ونقاط البيع",
} as const;
export const PAYMENT_TYPES: Record<string, Record<string, string>> = {
  traditional: {
    cash: "النقد",
    paper_cheque: "شيك ورقي",
    electronic_cheque: "شيك إلكتروني",
    cod: "الدفع عند الاستلام",
  },
  cards: { debit: "بطاقة خصم", credit: "بطاقة ائتمان" },
  wallets: {
    apple_pay: "Apple Pay",
    google_pay: "Google Pay",
    stc_pay: "STC Pay",
    paypal: "PayPal",
  },
  transfers: {
    local: "تحويل محلي",
    international: "تحويل دولي",
    swift: "SWIFT",
  },
  deferred: { tamara: "تمارا", tabby: "تابي", pay_later: "الدفع الآجل" },
  gateways: {
    payfort: "PayFort",
    hyperpay: "HyperPay",
    tap: "Tap",
    custom: "بوابة مخصصة",
    pos: "جهاز POS",
  },
};
export const CARD_NETWORKS = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  mada: "مدى",
  mada_pay: "مدى باي",
  other: "أخرى",
};
export type PaymentConfig = {
  category?: string;
  type?: string;
  network?: string;
  provider?: string;
  settlement_days?: number;
  due_terms?: string;
};
export function paymentBase(c: PaymentConfig) {
  if (c.category === "traditional") return c.type === "cash" ? "cash" : "other";
  if (c.category === "cards")
    return c.type === "debit" && c.network === "mada" ? "mada" : "credit_card";
  if (c.category === "transfers") return "bank";
  if (c.category === "deferred") return "other";
  return "electronic";
}
export function collectionNeedsEvidence(c: PaymentConfig) {
  return (
    c.category === "deferred" || ["paper_cheque", "electronic_cheque", "cod"].includes(c.type ?? "")
  );
}
export function initialPaymentConfig(base: string): PaymentConfig {
  if (base === "cash") return { category: "traditional", type: "cash" };
  if (base === "bank") return { category: "transfers", type: "local" };
  if (base === "mada") return { category: "cards", type: "debit", network: "mada" };
  if (base === "credit_card") return { category: "cards", type: "credit", network: "visa" };
  return {}; // No invented provider or deferred nature for legacy electronic/other.
}
export type CollectionChannel = {
  id: string;
  name: string;
  methods: {
    id: string;
    name: string;
    base_method: string;
    config?: PaymentConfig;
  }[];
};
export function channelSelection(
  data: { enforced: boolean; configured?: boolean; outlets: CollectionChannel[] } | undefined,
  failed: boolean,
  pending: boolean,
  outletId: string,
  methodId: string,
) {
  const outlets = (data?.outlets ?? []).filter((o) => o.methods.length > 0);
  const outlet =
    outlets.find((o) => o.id === outletId) ??
    (!outletId && outlets.length === 1 ? outlets[0] : undefined);
  const method =
    outlet?.methods.find((m) => m.id === methodId) ??
    (!methodId && outlet?.methods.length === 1 ? outlet.methods[0] : undefined);
  const configured = !!data?.configured || !!data?.enforced || outlets.length > 0;
  return {
    outlets,
    outlet,
    method,
    useChannels: configured,
    ok: !failed && !pending && !!data && (!configured || (!!outlet && !!method)),
  };
}
