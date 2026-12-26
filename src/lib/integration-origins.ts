// Deployment policy, shared by UI, transport and origin checks. Static pins only.
// No request header, tenant setting, OAuth parameter or return URL can override a host.
export const integrationOrigins = Object.freeze({
  app: "https://app.kalmalki.com",
  wafeqApi: "https://api.wafeq.com",
  wafeqOAuth: "https://app.wafeq.com",
  agora: "https://api.agora.io",
  gemini: "https://generativelanguage.googleapis.com",
  speech: "https://ai.gateway.lovable.dev",
  api: "https://api.kalmalki.com",
  preview: "https://kalmalki.lovable.app",
  payments: "https://cpay.kalmalki.com",
  classeraSandbox: "https://cpay-stg.classera.com",
  bank: "https://banking.kalmalki.com",
  bankTest: "https://banking-test.kalmalki.com",
});

export function wafeqReceiverUrl(origin: string, connection: string) {
  return new URL("/api/public/wafeq/webhook?connection=" + encodeURIComponent(connection), origin)
    .href;
}

export function wafeqReceiverConnection(params: URLSearchParams) {
  if ([...params.keys()].some((k) => k !== "connection" && k.toLowerCase() === "connection"))
    return undefined;
  const ids = params.getAll("connection");
  return ids.length === 1 && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ids[0] ?? "")
    ? ids[0]
    : undefined;
}
