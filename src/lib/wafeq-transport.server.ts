/** Real Accounting API transport. Authorization is rechecked before EVERY request.
 * The application never supplies a true posting grant in this phase. */
import { API_BASE, authHeaders, retryAfter, type Auth } from "./wafeq";
import { FINANCIAL_CONTRACTS, type DocumentKind, type JsonRow } from "./wafeq/financial";
import type { FinancialProvider } from "./wafeq/worker";
export type WafeqResponseDiagnostic = {
  method: string;
  resource: string;
  status: number;
  code: string | null;
  fields: string[];
};
/** Keep only public error codes and the names of fields this request itself sent, never provider prose or credentials. */
const PUBLIC_CODES = [
  "payment_changed",
  "permission_denied",
  "insufficient_scope",
  "invalid_credentials",
  "validation_error",
  "not_found",
  "sales_line_tax_rate_type",
  "vat_trn_required",
  "required",
  "invalid",
  "does_not_exist",
  "unique",
  "null",
  "blank",
];
export function rejectionDiagnostic(raw: string, sent: JsonRow = {}) {
  let body: JsonRow = {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as JsonRow;
  } catch {
    /* Non-JSON rejection still retains HTTP status. */
  }
  const isRow = (v: unknown): v is JsonRow => !!v && typeof v === "object" && !Array.isArray(v);
  const fields = new Set<string>();
  const walk = (errors: JsonRow, request: JsonRow, prefix: string, depth: number) => {
    for (const key of Object.keys(request)) {
      if (key.startsWith("_") || !Object.hasOwn(errors, key)) continue;
      fields.add(prefix + key);
      if (depth >= 2) continue;
      const nestedErrors = errors[key],
        nestedRequest = request[key];
      const errorRows = Array.isArray(nestedErrors)
        ? nestedErrors.filter(isRow)
        : isRow(nestedErrors)
          ? [nestedErrors]
          : [];
      const requestRow = Array.isArray(nestedRequest)
        ? nestedRequest.find(isRow)
        : isRow(nestedRequest)
          ? nestedRequest
          : undefined;
      if (requestRow && key !== "custom_fields")
        for (const row of errorRows) walk(row, requestRow, `${prefix}${key}.`, depth + 1);
    }
  };
  // Some rejections nest the field errors under `errors`; both shapes are read against the sent payload only.
  // Payment field names stay reported even when the request left them out (a missing field is itself the rejection).
  const known: JsonRow = {
    ...Object.fromEntries(
      [
        "amount",
        "currency",
        "date",
        "contact",
        "paid_through_account",
        "invoice_payments",
        "payment_fees",
        "payment_fees_account",
      ].map((key) => [key, true]),
    ),
    ...sent,
  };
  walk(body, known, "", 0);
  if (isRow(body["errors"])) walk(body["errors"], known, "", 0);
  return {
    code: PUBLIC_CODES.includes(String(body["code"])) ? String(body["code"]) : null,
    fields: [...fields].sort(),
  };
}
export function createWafeqHttpProvider(
  auth: Auth,
  authorize: () => Promise<boolean>,
  fetchImpl: typeof fetch = fetch,
  observe?: (diagnostic: WafeqResponseDiagnostic) => Promise<void>,
): FinancialProvider {
  const urlFor = (kind: DocumentKind, id?: string) => {
    if (id && !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error("invalid_document_id");
    return `${API_BASE}${FINANCIAL_CONTRACTS[kind].path}${id ? `${encodeURIComponent(id)}/` : ""}`;
  };
  const send = async (
    url: string,
    organization: string,
    method = "GET",
    payload?: JsonRow,
    key?: string,
  ) => {
    if (!(await authorize())) throw new Error("external_posting_disabled");
    const headers = authHeaders(auth, organization);
    if (key) headers.set("X-Wafeq-Idempotency-Key", key);
    if (payload) headers.set("Content-Type", "application/json");
    const response = await fetchImpl(url, {
      method,
      redirect: "manual",
      headers,
      signal: AbortSignal.timeout(15000),
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const raw = await response.text();
    if (raw.length > 1_000_000) throw new Error("response_too_large");
    if (method !== "GET") {
      const diagnostic = {
        method,
        resource: new URL(url).pathname.split("/")[2] ?? "",
        status: response.status,
        ...rejectionDiagnostic(response.ok ? "{}" : raw, payload),
      };
      console.info("[wafeq-write-response]", diagnostic);
      if (observe) await observe(diagnostic);
    }
    const body = response.ok ? (JSON.parse(raw || "{}") as JsonRow) : {};
    return {
      status: response.status,
      body,
      retry: retryAfter(response.headers.get("Retry-After")),
    };
  };
  return {
    mode: "external",
    authorize,
    async request(r) {
      const response = await send(
        urlFor(r.kind, r.documentId),
        r.organization,
        r.method,
        r.payload,
        r.idempotencyKey,
      );
      return {
        status: response.status,
        ...(response.status >= 200 && response.status < 300 ? { document: response.body } : {}),
        ...(response.retry !== undefined
          ? { retryAfterSeconds: Math.ceil(response.retry / 1000) }
          : {}),
      };
    },
    async retrieve(kind, id, organization) {
      const response = await send(urlFor(kind, id), organization);
      return response.status === 200
        ? { ...response.body, organization_id: organization, _kind: kind }
        : null;
    },
    async availablePrepayments(input) {
      if (
        !input.organization ||
        (!input.invoice && !input.contact) ||
        (input.invoice && input.contact)
      )
        return { complete: false, documents: [] };
      const base = new URL(`${API_BASE}/invoices/available-prepayments/`);
      for (const [key, value] of Object.entries({
        invoice: input.invoice,
        contact: input.contact,
        branch: input.branch,
        project: input.project,
        place_of_supply: input.placeOfSupply,
      })) {
        if (value !== undefined) {
          if (!/^[A-Za-z0-9_-]{1,200}$/.test(value)) return { complete: false, documents: [] };
          base.searchParams.set(key, value);
        }
      }
      const response = await send(base.href, input.organization);
      if (response.status !== 200 || !Array.isArray(response.body))
        return { complete: false, documents: [] };
      return {
        complete: true,
        documents: response.body.filter(
          (value): value is JsonRow =>
            !!value && typeof value === "object" && !Array.isArray(value),
        ),
      };
    },
    async search(kind, externalId, organization) {
      const base = new URL(urlFor(kind));
      let url = `${base.href}?limit=100`;
      const visited = new Set<string>(),
        documents: JsonRow[] = [];
      // A bounded interruption is explicitly incomplete, never a proof of absence.
      while (url && visited.size < 100) {
        if (visited.has(url)) return { complete: false, documents: [] };
        visited.add(url);
        const response = await send(url, organization);
        if (response.status !== 200 || !Array.isArray(response.body["results"]))
          return { complete: false, documents: [] };
        for (const value of response.body["results"])
          if (
            value &&
            typeof value === "object" &&
            !Array.isArray(value) &&
            (!externalId || (value as JsonRow)["external_id"] === externalId)
          ) {
            documents.push({
              ...(value as JsonRow),
              organization_id: organization,
              _kind: kind,
            });
            if (documents.length > 10000) return { complete: false, documents: [] };
          }
        const next = response.body["next"];
        if (next === null || next === undefined || next === "")
          return { complete: true, documents };
        if (typeof next !== "string") return { complete: false, documents: [] };
        const parsed = new URL(next, url);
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
