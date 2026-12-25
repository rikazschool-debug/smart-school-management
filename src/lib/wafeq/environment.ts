import { isConnectionTestBackend, isProductionPaymentBackend } from "../connection-test-policy";

export type WafeqConnectionEnvironment = "demo" | "test" | "live";
export type WafeqEnvironmentPair = "test-demo" | "production-live" | "mixed" | "unknown";

/** A provider environment is meaningless without the backend that stores its credentials. */
export function wafeqEnvironmentPair(
  backend: string | undefined,
  environment: unknown,
): WafeqEnvironmentPair {
  if (environment !== "demo" && environment !== "test" && environment !== "live") return "unknown";
  if (isConnectionTestBackend(backend)) return environment === "demo" ? "test-demo" : "mixed";
  if (isProductionPaymentBackend(backend))
    return environment === "live" ? "production-live" : "mixed";
  return "unknown";
}

/** Current approved read plane. Production remains closed until its separate SQL and approval review. */
export function isWafeqTestDemo(backend: string | undefined, environment: unknown): boolean {
  return wafeqEnvironmentPair(backend, environment) === "test-demo";
}

export function requireWafeqTestDemo(
  backend: string | undefined,
  environment: unknown,
  message = "wafeq_test_demo_only",
): void {
  if (!isWafeqTestDemo(backend, environment)) throw new Error(message);
}

/** Discovery never queries credentials from another deployment plane. */
export function wafeqDiscoveryEnvironment(backend: string | undefined): "demo" | null {
  return isConnectionTestBackend(backend) ? "demo" : null;
}

/** A live match also needs a server-verified deployment pin. No browser or provider may supply that pin. */
export function authorizedWafeqPlane(backend: string | undefined, pinned: boolean) {
  if (!pinned) return wafeqDiscoveryEnvironment(backend);
  if (!backend || isConnectionTestBackend(backend)) return null;
  return "live" as const;
}
