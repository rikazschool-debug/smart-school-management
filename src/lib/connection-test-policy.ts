export function isConnectionTestBackend(url: string | undefined) {
  return url?.replace(/\/$/, "") === "https://czoaudsfbinpkwqsmhrd.supabase.co";
}

// Vite folds these build-time comparisons, so a VPS bundle has no test target.
// This controls presentation only; server and database authorization remain authoritative.
export function isConnectionTestClient() {
  return import.meta.env["VITE_SUPABASE_URL"] === "https://czoaudsfbinpkwqsmhrd.supabase.co" ||
    import.meta.env["VITE_SUPABASE_URL"] === "https://czoaudsfbinpkwqsmhrd.supabase.co/";
}
