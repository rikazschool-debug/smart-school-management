/** Invocation-local synthetic provider. Never persists business data or represents Wafeq acceptance. */
import { requestHash, type DocumentKind, type JsonRow } from "./financial";
import type { DispatchRequest, FinancialProvider } from "./worker";
export function createIsolatedProvider(seed: JsonRow[] = []): FinancialProvider {
  const documents = new Map(seed.map((r) => [String(r["id"]), r]));
  const facts = new Map<string, { hash: string; id: string }>();
  return {
    mode: "isolated",
    async request(r: DispatchRequest & { path: string }) {
      const identity = requestHash([
        r.organization,
        r.kind,
        r.method,
        r.documentId ?? "",
        r.payload["external_id"] ?? r.idempotencyKey,
      ]);
      const hash = requestHash(r.payload),
        previous = facts.get(identity);
      if (previous && previous.hash !== hash) return { status: 409 };
      const id = previous?.id ?? r.documentId ?? `synthetic-${identity}`;
      const document: JsonRow = {
        ...r.payload,
        id,
        organization_id: r.organization,
        _kind: r.kind,
      };
      facts.set(identity, { hash, id });
      documents.set(id, document);
      return { status: r.method === "PATCH" ? 200 : 201, document };
    },
    async retrieve(kind: DocumentKind, id: string, organization: string) {
      const r = documents.get(id);
      return r?.["_kind"] === kind && r["organization_id"] === organization ? r : null;
    },
    async search(kind: DocumentKind, externalId: string, organization: string) {
      return {
        complete: true,
        documents: [...documents.values()].filter(
          (r) =>
            r["_kind"] === kind &&
            r["external_id"] === externalId &&
            r["organization_id"] === organization,
        ),
      };
    },
  };
}
