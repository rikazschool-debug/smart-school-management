const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function isLoopbackHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname) && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

export function assertIsolatedSupabaseUrl(value: string, enabled: boolean): void {
  if (enabled && !isLoopbackHttpUrl(value)) {
    throw new Error(
      "Isolated Rikaz acceptance requires an explicit loopback Supabase URL; remote fallback is disabled.",
    );
  }
}

export function assertIsolatedRequestUrl(input: RequestInfo | URL, enabled: boolean): void {
  if (!enabled) return;
  const value = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  assertIsolatedSupabaseUrl(value, true);
}

export function isolatedFetchInit(
  init: RequestInit | undefined,
  enabled: boolean,
): RequestInit | undefined {
  return enabled ? { ...init, redirect: "error" } : init;
}
