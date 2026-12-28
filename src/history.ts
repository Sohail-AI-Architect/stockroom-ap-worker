import type { Case, Request } from "./contracts.ts";

// The log is authoritative. The two private maps are insert-only indexes.
// No traces, raw document text or payment details are retained.
export class CaseHistory {
  readonly #events = new Map<string, string>();
  readonly #cases = new Map<string, Case>();
  readonly #log: { event: string; key: string }[] = [];

  get count() { return this.#cases.size; }
  get events() { return this.#log.length; }

  read(tenant: string, req: Request) {
    const key = this.#events.get(this.#event(tenant, req));
    return key ? structuredClone(this.#cases.get(key)) : undefined;
  }

  #event(tenant: string, req: Request) {
    return JSON.stringify([tenant, req.invoice_id, req.event_key]);
  }

  // No await between checking the keys and appending. Concurrent calls can
  // race while explaining but only the first completed decision wins.
  append(tenant: string, req: Request, decision: Case): Case {
    const event = this.#event(tenant, req);
    const prior = this.read(tenant, req);
    if (prior) return prior;
    const key = decision.case_key;
    const existing = this.#cases.get(key);
    if (!existing) this.#cases.set(key, structuredClone(decision));
    this.#events.set(event, key);
    this.#log.push({ event, key });
    return structuredClone(existing ?? decision);
  }
}
