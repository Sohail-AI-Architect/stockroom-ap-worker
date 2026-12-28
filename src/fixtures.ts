import { fixtures, type Records } from "./contracts.ts";

export function example(tenant = "A"): Records {
  const shared = { tenant, supplier: "S1", currency: "PKR" };
  const item = { line: "1", sku: "SKU-A", unit: "each", qty: 10, price: 50_000 };
  return fixtures.parse({
    invoices: [{ ...shared, id: "INV-1", number: "N1", revision: "1", po: "PO-101",
      receiptIds: ["R-1"], lines: [item] }],
    orders: [{ ...shared, id: "PO-101", lines: [item] }],
    receipts: [{ tenant, supplier: "S1", id: "R-1", po: "PO-101",
      lines: [{ line: "1", poLine: "1", sku: "SKU-A", unit: "each", accepted: 8 }] }]
  });
}
