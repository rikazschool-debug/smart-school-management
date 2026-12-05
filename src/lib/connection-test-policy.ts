export function isConnectionTestBackend(url: string | undefined) {
  return url?.replace(/\/$/, "") === "https://czoaudsfbinpkwqsmhrd.supabase.co";
}