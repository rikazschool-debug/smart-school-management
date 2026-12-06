export function isConnectionTestBackend(url: string | undefined) {
  return url?.replace(/\/$/, "") === "https://czoaudsfbinpkwqsmhrd.supabase.co";
}

// Vite supplies only a boolean; the test URL belongs to build/server configuration.
// This controls presentation only; server and database authorization remain authoritative.
export function isConnectionTestClient() {
  return typeof __RIKAZ_TEST_BACKEND__ === "boolean" && __RIKAZ_TEST_BACKEND__;
}

export function isProductionPaymentBackend(url: string | undefined) {
  return url?.replace(/\/$/, "") === "https://api.kalmalki.com";
}

export function isProductionPaymentClient() {
  return typeof __RIKAZ_PRODUCTION_BACKEND__ === "boolean" && __RIKAZ_PRODUCTION_BACKEND__;
}

export function isPaymentClient() {
  return isConnectionTestClient() || isProductionPaymentClient();
}
