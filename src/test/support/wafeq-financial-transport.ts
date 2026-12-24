/** HTTP contract exercise only. A transport is mandatory; native fetch is refused.
 * The app does not import this factory or install an external financial transport. */
import { API_BASE, authHeaders, retryAfter, type Auth } from "../../lib/wafeq/index";
import { FINANCIAL_CONTRACTS, type DocumentKind, type JsonRow } from "../../lib/wafeq/financial";
import type { FinancialProvider } from "../../lib/wafeq/worker";
export function createIsolatedHttpProvider(fetchImpl: typeof fetch, auth: Auth): FinancialProvider {
  if (fetchImpl === globalThis.fetch) throw new Error("external_posting_disabled");
  const documentUrl = (kind: DocumentKind, id?: string) => {
    if (id && !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error("invalid_document_id");
    return `${API_BASE}${FINANCIAL_CONTRACTS[kind].path}${id ? `${id}/` : ""}`;
  };
  const read = async (
    url: string,
    organization: string,
  ): Promise<{ status: number; body: JsonRow; retry: number | undefined }> => {
    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "manual",
      headers: authHeaders(auth, organization),
      signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    if (text.length > 1000000) throw new Error("response_too_large");
    return {
      status: response.status,
      body: JSON.parse(text || "{}") as JsonRow,
      retry: retryAfter(response.headers.get("Retry-After")),
    };
  };
  return {
    mode: "isolated",
    async request(r) {
      const headers = authHeaders(auth, r.organization);
      headers.set("Content-Type", "application/json");
      headers.set("X-Wafeq-Idempotency-Key", r.idempotencyKey);
      const response = await fetchImpl(documentUrl(r.kind, r.documentId), {
        method: r.method,
        redirect: "manual",
        headers,
        body: JSON.stringify(r.payload),
        signal: AbortSignal.timeout(15000),
      });
      const text = await response.text();
      if (text.length > 1000000) throw new Error("response_too_large");
      const delay = retryAfter(response.headers.get("Retry-After"));
      return {
        status: response.status,
        ...(response.ok ? { document: JSON.parse(text || "{}") as JsonRow } : {}),
        ...(delay !== undefined ? { retryAfterSeconds: Math.ceil(delay / 1000) } : {}),
      };
    },
    async retrieve(kind, id, organization) {
      const r = await read(documentUrl(kind, id), organization);
      return r.status === 200 ? { ...r.body, organization_id: organization, _kind: kind } : null;
    },
    async search(kind, externalId, organization) {
      if (!externalId) return { complete: false, documents: [] };
      // No unsupported external_id query is assumed; enumerate documented pages and filter locally.
      let url = `${documentUrl(kind)}?limit=100`,
        pages = 0;
      const documents: JsonRow[] = [];
      while (url && pages++ < 20) {
        const r = await read(url, organization);
        if (r.status !== 200) return { complete: false, documents: [] };
        if (!Array.isArray(r.body["results"])) return { complete: false, documents: [] };
        for (const v of r.body["results"])
          if (
            v &&
            typeof v === "object" &&
            !Array.isArray(v) &&
            (v as JsonRow)["external_id"] === externalId
          )
            documents.push({
              ...(v as JsonRow),
              organization_id: organization,
              _kind: kind,
            });
        const next = r.body["next"];
        if (next === null || next === undefined || next === "")
          return { complete: true, documents };
        if (typeof next !== "string") return { complete: false, documents: [] };
        const parsed = new URL(next, url),
          base = new URL(documentUrl(kind));
        if (
          parsed.origin !== base.origin ||
          parsed.pathname !== base.pathname ||
          parsed.username ||
          parsed.password
        )
          return { complete: false, documents: [] };
        url = parsed.href;
      }
      return { complete: false, documents: [] };
    },
  };
}
