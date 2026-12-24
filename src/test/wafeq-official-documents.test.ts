import { describe, expect, it } from "vitest";
import {
  officialReceipt,
  receiptFeeLines,
  receiptRemaining,
  receiptSettlement,
  statementExportRows,
} from "@/lib/wafeq/official-documents";
import {
  officialReceiptHtml,
  officialStatementHtml,
} from "@/components/student-finance/wafeq-official-docs";
const payment = {
  id: "pay_1",
  payment_number: "PAY-0007",
  reference: "ref",
  date: "2026-12-20",
  amount: "500.05",
  currency: "SAR",
  journal: "jou_1",
  contact: { id: "c1", name: "الطالبة أ" },
  paid_through_account: { id: "acc", name_ar: "مدى — الضاحية" },
  invoice_payments: [
    { invoice: "inv_1", amount: "300.05" },
    { invoice: { id: "inv_2", invoice_number: "INV-2" }, amount: "200.00" },
  ],
};
const invoices = [{ id: "inv_1", invoice_number: "INV-1" }];
const who = {
  school: "مدارس الضاحية الأهلية للبنات",
  student: "الطالبة أ",
  studentNumber: "0002",
};
describe("receipt in the Rikaz design from the confirmed Wafeq payment", () => {
  const collection = {
    wafeq_id: payment.id,
    accounting_confirmed: true,
    amount: payment.amount,
    status: "pending_accounting",
    payload: { payer_name: "عمّ الطالبة" },
  };
  const snapshot = {
    payer_name: "المسدد المحفوظ",
    ref: "POS-123",
    method: "mada",
    notes: "دفعة جزئية",
    allocations: [
      {
        kind: "tuition",
        year: "2025/2026",
        carried: true,
        term: 1,
        amount: "300.05",
      },
      { kind: "uniform", year: "2026/2027", amount: "200.00" },
    ],
  };
  it("shows Wafeq tuition and bus descriptions without a local settlement link", () => {
    const r = officialReceipt(payment, [
      {
        id: "inv_1",
        line_items: [{ description: "رسوم دراسية — الفصل الأول" }],
      },
      { id: "inv_2", line_items: [{ description: "رسوم باص — الفصل الأول" }] },
    ]);
    expect(receiptFeeLines(r)).toEqual([
      {
        description: "رسوم دراسية — الفصل الأول",
        amount: "300.05",
        source: "invoice",
      },
      {
        description: "رسوم باص — الفصل الأول",
        amount: "200.00",
        source: "invoice",
      },
    ]);
    const html = officialReceiptHtml(r, who);
    expect(html).toContain("رسوم دراسية — الفصل الأول");
    expect(html).toContain("رسوم باص — الفصل الأول");
  });
  it("does not divide a partial mixed invoice payment among fee kinds", () => {
    const r = officialReceipt(
      {
        ...payment,
        invoice_payments: [{ invoice: "inv_1", amount: "500.05" }],
      },
      [
        {
          id: "inv_1",
          line_items: [
            { description: "رسوم دراسية", amount: "9000" },
            { description: "رسوم مواصلات", amount: "1000" },
          ],
        },
      ],
    );
    expect(receiptFeeLines(r)).toEqual([
      {
        description: "رسوم دراسية؛ رسوم مواصلات",
        amount: "500.05",
        source: "invoice",
      },
    ]);
  });
  it("uses exact linked settlement breakdown ahead of invoice descriptions", () => {
    const settlement = receiptSettlement(payment, collection, snapshot)!;
    const r = officialReceipt({ ...payment, rikaz_settlement: settlement }, [
      { id: "inv_1", line_items: [{ description: "وصف عام" }] },
    ]);
    expect(receiptFeeLines(r)).toEqual(
      settlement.lines.map((line) => ({ ...line, source: "settlement" })),
    );
  });
  it("makes unknown fee descriptions explicit without guessing tuition or transport", () => {
    const r = officialReceipt({ ...payment, invoice_payments: [] }, []);
    expect(receiptFeeLines(r)).toEqual([
      {
        description: "لم يرد بيان يحدد نوع الرسوم لهذا السند من المصدر",
        amount: "500.05",
        source: "unknown",
      },
    ]);
  });
  it("adds the frozen payer and exact per-fee settlement without replacing official financial facts", () => {
    const settlement = receiptSettlement(payment, collection, snapshot);
    expect(settlement).toMatchObject({
      payerName: "المسدد المحفوظ",
      reference: "POS-123",
      lines: [
        {
          description: "رسوم مرحلة من عام سابق — رسوم دراسية — 2025/2026 — الفصل 1",
          amount: "300.05",
        },
        { description: "رسوم الزي — 2026/2027", amount: "200.00" },
      ],
    });
    const r = officialReceipt({ ...payment, rikaz_settlement: settlement }, invoices);
    expect(r.number).toBe("PAY-0007");
    expect(r.amount).toBe("500.05");
    expect(r.customer).toBe("الطالبة أ");
    const html = officialReceiptHtml(r, who);
    expect(html).toContain("المسدد المحفوظ");
    expect(html).toContain("مكان الختم");
    expect(html).toContain("التوقيع");
    expect(html).toContain("رسوم الزي");
    expect(html).toContain("POS-123");
  });
  it("keeps each receipts frozen payer distinct from the guardian and later payer choices", () => {
    for (const payerName of ["ام ليلي", "جاسم محمد رشيدان"]) {
      const settlement = receiptSettlement(payment, collection, {
        ...snapshot,
        payer_name: payerName,
      });
      const r = officialReceipt(
        {
          ...payment,
          payer_name: "اسم قديم من المصدر",
          rikaz_settlement: settlement,
        },
        invoices,
      );
      expect(r.payerName).toBe(payerName);
      expect(officialReceiptHtml(r, who)).toContain(payerName);
    }
  });
  it("refuses another payment, an unconfirmed or reversed collection and an incomplete distribution", () => {
    for (const c of [
      { ...collection, wafeq_id: "other" },
      { ...collection, accounting_confirmed: false },
      { ...collection, status: "reversed" },
      { ...collection, amount: "500.00" },
    ])
      expect(receiptSettlement(payment, c, snapshot)).toBeNull();
    expect(
      receiptSettlement(payment, collection, {
        ...snapshot,
        allocations: snapshot.allocations.slice(0, 1),
      }),
    ).toBeNull();
    expect(
      receiptSettlement(payment, collection, {
        allocations: [{ amount: "bad" }],
      }),
    ).toBeNull();
  });
  it("does not invent a payer or call current-year tuition carried fees", () => {
    const settlement = receiptSettlement(
      payment,
      { ...collection, payload: {} },
      {
        allocations: [{ kind: "tuition", year: "2026/2027", amount: payment.amount }],
      },
    );
    expect(settlement?.payerName).toBeNull();
    expect(settlement?.lines[0]?.description).toBe("رسوم دراسية — 2026/2027");
  });
  it("uses the named extra fee without treating every extra fee as uniform or tuition", () => {
    const settlement = receiptSettlement(payment, collection, {
      allocations: [
        {
          kind: "extra:fee-id",
          label: "الزي المدرسي الصيفي",
          amount: payment.amount,
        },
      ],
    });
    expect(settlement?.lines).toEqual([{ description: "الزي المدرسي الصيفي", amount: "500.05" }]);
  });
  it("retains verified invoice descriptions in the model without rendering the removed invoice section", () => {
    const r = officialReceipt(payment, [
      {
        ...invoices[0],
        line_items: [{ description: "رسوم دراسية — الفصل الأول" }],
      },
    ]);
    expect(r.allocations[0]?.description).toBe("رسوم دراسية — الفصل الأول");
    expect(officialReceiptHtml(r, who)).not.toContain("لا تتوفر بيانات سداد مرتبطة");
    expect(officialReceiptHtml(r, who)).not.toContain("بيانات السداد المسجلة في ركاز");
    expect(officialReceiptHtml(r, who)).not.toContain('<th style="' + "unused" + '">الفاتورة</th>');
  });
  it("shows current remaining issued invoice balances from complete Wafeq reads only", () => {
    const documents = {
      invoices: [
        {
          id: "i1",
          status: "PARTIALLY_PAID",
          currency: "SAR",
          balance: "9900.00",
        },
        { id: "draft", status: "DRAFT", currency: "SAR", balance: "500.00" },
      ],
      payments: [],
      credits: [],
    };
    expect(receiptRemaining(documents)).toBe("9900.00");
    expect(
      receiptRemaining({
        ...documents,
        invoices: [{ ...documents.invoices[0], balance: "0.00" }],
      }),
    ).toBe("0.00");
    for (const problem of [
      undefined,
      { ...documents, invoices: undefined },
      { ...documents, paymentError: "failed" },
      { ...documents, creditError: "failed" },
      { ...documents, paymentScopeNotice: "hidden" },
      { ...documents, branchScopeNotice: "hidden" },
      { ...documents, invoices: [{ ...documents.invoices[0], balance: null }] },
    ])
      expect(receiptRemaining(problem)).toBeNull();
    const html = officialReceiptHtml(
      {
        ...officialReceipt(payment, invoices),
        remaining: receiptRemaining(documents),
      },
      who,
    );
    expect(html).toContain("9900.00");
    expect(html).toContain("المبلغ المتبقي");
    expect(html).toContain("الرصيد الحالي حسب آخر قراءة من وافق");
  });
  it("copies every financial field from Wafeq unchanged", () => {
    const r = officialReceipt(payment, invoices, "عمّ الطالبة");
    expect(r).toMatchObject({
      confirmed: true,
      number: "PAY-0007",
      date: "2026-12-20",
      customer: "الطالبة أ",
      amount: "500.05",
      currency: "SAR",
      method: "مدى — الضاحية",
      payerName: null,
      missing: [],
    });
    expect(officialReceiptHtml(r, who)).not.toContain("عمّ الطالبة");
    expect(r.allocations).toEqual([
      { invoice: "INV-1", amount: "300.05" },
      { invoice: "INV-2", amount: "200.00" },
    ]);
    const html = officialReceiptHtml(r, who);
    for (const value of [
      "PAY-0007",
      "2026-12-20",
      "500.05",
      "ريال سعودي",
      "مدى — الضاحية",
      "0002",
      "العميل في وافق",
    ])
      expect(html).toContain(value);
  });
  it("leaves the Wafeq number empty and says waiting until the payment is confirmed", () => {
    for (const p of [null, { ...payment, journal: null }]) {
      const r = officialReceipt(p, invoices, "عمّ الطالبة");
      expect(r).toMatchObject({ confirmed: false, number: null, amount: null });
      const html = officialReceiptHtml(r, who);
      expect(html).toContain("بانتظار تأكيد وافق");
      expect(html).not.toContain("PAY-0007");
    }
  });
  it("names a field the source did not return instead of inventing it", () => {
    const r = officialReceipt(
      { ...payment, paid_through_account: "acc", contact: "c1" },
      invoices,
      null,
    );
    expect(r.missing).toEqual(["customer", "method"]);
    expect(officialReceiptHtml(r, who)).toContain("حقول غير متاحة من المصدر");
  });
  it("never displays technical payment and invoice IDs as official document numbers", () => {
    const r = officialReceipt(
      {
        ...payment,
        payment_number: null,
        reference: "pay_technical",
        invoice_payments: [{ invoice: "inv_missing", amount: "500.05" }],
      },
      [],
    );
    expect(r.number).toBeNull();
    expect(r.missing).toContain("number");
    expect(r.allocations[0]?.invoice).toBe("غير متاح من وافق");
    const html = officialReceiptHtml(r, who);
    expect(html).not.toContain("pay_technical");
    expect(html).not.toContain("inv_missing");
  });
});
describe("statement in the Rikaz design from Wafeq movements", () => {
  const lines = [
    {
      date: "2026-12-17",
      kind: "فاتورة",
      reference: "INV-1",
      description: "رسوم",
      debit: "1000.00",
      credit: "0.00",
      balance: "1000.00",
    },
    {
      date: "2026-12-20",
      kind: "سند قبض",
      reference: "PAY-0007",
      description: "سداد",
      debit: "0.00",
      credit: "500.05",
      balance: "499.95",
    },
  ];
  it("uses the same order, references and exact amounts on screen, print/PDF and Excel", () => {
    const rows = statementExportRows(lines);
    expect(rows).toEqual([
      ["2026-12-17", "فاتورة", "INV-1", "رسوم", "1000.00", "0.00", "1000.00"],
      ["2026-12-20", "سند قبض", "PAY-0007", "سداد", "0.00", "500.05", "499.95"],
    ]);
    const html = officialStatementHtml({
      ...who,
      guardianName: "ولي أمر تجريبي",
      period: "من البداية — حتى آخر حركة",
      opening: "0.00",
      closing: "499.95",
      providerClosing: "499.95",
      matched: true,
      lines,
    });
    expect(html.indexOf("INV-1")).toBeLessThan(html.indexOf("PAY-0007"));
    for (const row of rows) for (const cell of row) expect(html).toContain(cell);
    expect(html).toContain("0002");
    expect(html).toContain("499.95");
    expect(html).toContain("اسم ولي الأمر");
    expect(html).toContain("ولي أمر تجريبي");
  });
});
