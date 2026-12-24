/** The VPS has a separate Unix-socket gateway. Public application headers are not peer identity. */
export function hostedNotificationPeer(
  headers: Headers,
  serverEnvironment: "test" | "production" | null,
): string | null {
  return serverEnvironment === "test" ? headers.get("cf-connecting-ip") : null;
}
