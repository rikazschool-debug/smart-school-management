import { chmodSync, existsSync } from "node:fs";
import { receiveBankNotification } from "../../src/lib/banking/notification-handler.server.ts";
import { configuration, rpcClient } from "./runtime.mjs";
import { snbRelayHandler } from "./snb-relay.ts";
/** @param {ReturnType<typeof configuration>} config @param {import('../../src/lib/banking/sync.server').SyncRpc} rpc @param {()=>boolean} stop */
export function gatewayHandler(config, rpc, stop = () => false) {
  const relay = snbRelayHandler(rpc, () => !config.enabled || stop(), config.environment);
  /** @param {Request} request */
  return async (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/healthz")
      return Response.json(
        { state: config.enabled && !stop() ? "ready" : "paused" },
        { status: config.enabled && !stop() ? 200 : 503 },
      );
    if (!config.enabled || stop())
      return new Response('{"status":"paused"}', {
        status: 503,
        headers: { "Retry-After": "300" },
      });
    const control = /^\/api\/private\/bank\/transport\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (control?.[1]) return relay(request, control[1]);
    const match = /^\/api\/public\/bank\/notify\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (request.method !== "POST" || !match?.[1]) return new Response("", { status: 404 });
    // Only nginx can reach the protected Unix socket; it overwrites these headers from verified TLS state.
    let peer;
    if (
      request.headers.get("x-rikaz-bank-verified") === "SUCCESS" ||
      (config.environment === "production" &&
        request.headers.get("x-rikaz-bank-verified") === "PINNED_CLIENT_CERTIFICATE")
    ) {
      try {
        peer = decodeURIComponent(request.headers.get("x-rikaz-bank-certificate") ?? "");
      } catch {
        return new Response("", { status: 403 });
      }
    }
    try {
      return await receiveBankNotification(
        request,
        match[1],
        request.headers.get("x-rikaz-peer-ip"),
        config.environment,
        async (name, args) => {
          if (stop()) throw new Error("bank_notify:paused");
          return rpc(name, args);
        },
        undefined,
        peer,
      );
    } catch {
      return new Response('{"status":"unavailable"}', {
        status: 503,
        headers: { "Retry-After": "30" },
      });
    }
  };
}
if (import.meta.main) {
  try {
    const config = configuration();
    const socket = process.env.BANK_SOCKET ?? "/run/rikaz-bank/gateway.sock";
    const server = Bun.serve({
      unix: socket,
      maxRequestBodySize: 393216,
      fetch: gatewayHandler(config, rpcClient(config), () =>
        existsSync(config.stopFile ?? "/etc/rikaz-bank/STOP"),
      ),
    });
    chmodSync(socket, 0o660);
    const stop = () => {
      server.stop(false);
      setTimeout(() => process.exit(0), 25000).unref();
    };
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
    console.log(
      JSON.stringify({
        event: "gateway_started",
        environment: config.environment,
      }),
    );
  } catch {
    console.error('{"event":"gateway_start_refused"}');
    process.exit(1);
  }
}
