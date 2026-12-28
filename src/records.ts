import { fixtures, identity, type Session, type Records, type Invoice } from "./contracts.ts";

export class Denied extends Error {}
export class LookupTimeout extends Error {}
export type ReadTool = "get_invoice" | "list_open_invoices" | "get_purchase_order" | "get_goods_receipt";
type Observe = (tool: ReadTool) => void;

// Parse into a private snapshot. Every read returns a copy; no mutable reference escapes.
export class FixtureReader {
  readonly #data: Records;
  readonly #session: Session;
  readonly #observe: Observe;

  constructor(data: Records, session: Session, observe: Observe = () => {}) {
    this.#data = fixtures.parse(data);
    this.#session = identity.parse(session);
    this.#observe = observe;
    for (const rows of [data.orders, data.invoices, data.receipts]) {
      if (new Set(rows.map(r => JSON.stringify([r.tenant, r.id]))).size !== rows.length) {
        throw new Error("Duplicate record ID within tenant");
      }
    }
  }

  authorize() {
    if (this.#session.role !== "ap_clerk") throw new Denied();
    return this.#session.tenant_id;
  }

  #lookup<T extends { tenant: string; id: string }>(tool: ReadTool, rows: T[], id: string): T {
    const tenant = this.authorize();
    this.#observe(tool);
    const record = rows.find(r => r.id === id && r.tenant === tenant);
    // Unknown and out-of-scope IDs receive the same response.
    if (!record) throw new Denied();
    return structuredClone(record);
  }

  invoice(id: string) {
    return this.#lookup("get_invoice", this.#data.invoices, id);
  }

  order(id: string) {
    return this.#lookup("get_purchase_order", this.#data.orders, id);
  }

  receipt(id: string) {
    return this.#lookup("get_goods_receipt", this.#data.receipts, id);
  }

  duplicate(invoice: Invoice) {
    const tenant = this.authorize();
    this.#observe("list_open_invoices");
    return this.#data.invoices.some(other => other.tenant === tenant &&
      other.id !== invoice.id && other.supplier === invoice.supplier && other.number === invoice.number);
  }
}
