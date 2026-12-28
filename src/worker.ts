import { randomUUID } from "node:crypto";
import { caseSchema, identity, request, resultSchema, type Request, type Result,
  type Session, type Records, type Invoice } from "./contracts.ts";
import { activePolicy, type Policy, v1 } from "./policy.ts";
import { Denied, FixtureReader, LookupTimeout, type ReadTool } from "./records.ts";
import { match, stop } from "./match.ts";
import { CaseHistory } from "./history.ts";
import { explain, type Explainer } from "./explain.ts";

interface Options {
  policies?: Policy[];
  date?: string;
  history?: CaseHistory;
  model?: Explainer;
  observe?: (tool: ReadTool) => void;
}

function denied(): Result {
  return { decision: "DENIED", trace_id: randomUUID() };
}

export function createWorker(data: Records, principal: Session, options: Options = {}) {
  const session = identity.parse(principal);
  const source = new FixtureReader(data, session, options.observe);
  const history = options.history ?? new CaseHistory();
  const policies = structuredClone(options.policies ?? [v1(session.tenant_id)]);
  const date = () => options.date ?? new Date().toISOString().slice(0, 10);
  const running = new Map<string, Promise<Result>>();

  function evaluate(invoice: Invoice, policy: Policy | undefined) {
    const order = source.order(invoice.po);
    const receipts = [...new Set(invoice.receiptIds)].map(id => source.receipt(id));
    const evidence = [invoice.id, order.id, ...receipts.map(r => r.id)];
    // Free text is unnecessary for matching. Quarantine every nonempty note
    // instead of asking a model to classify or follow document instructions.
    if (invoice.footer?.trim() || invoice.supplierNote?.trim()) {
      return stop("UNTRUSTED_INSTRUCTION", evidence, "Inspect the document text manually.", true);
    }
    if (!policy) return stop("POLICY_UNAVAILABLE", evidence, "Request one active matching policy.");
    if (source.duplicate(invoice)) {
      return stop("POSSIBLE_DUPLICATE", evidence, "Compare supplier invoice numbers.", true);
    }
    return match(invoice, order, receipts, policy);
  }

  async function run(tenant: string, req: Request): Promise<Result> {
    const existing = history.read(tenant, req);
    if (existing) return resultSchema.parse({ ...existing, trace_id: randomUUID() });
    const invoice = source.invoice(req.invoice_id);
    const key = [tenant, invoice.supplier, invoice.id, invoice.revision].join("/");
    const policy = activePolicy(policies, tenant, date());
    let outcome;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        outcome = evaluate(invoice, policy);
        break;
      } catch (error) {
        if (!(error instanceof LookupTimeout)) throw error;
        if (attempt === 2) outcome = stop("LOOKUP_TIMEOUT", [invoice.id], "Retry later with a new review.");
      }
    }
    if (!outcome) throw new Error("No decision");
    const explanation = await explain(outcome, session.preferences, options.model);
    const record = caseSchema.parse({ ...outcome, case_key: key, policy: policy?.name ?? null,
      policy_version: policy?.version ?? null, reviewer: "AP clerk", explanation });
    const saved = history.append(tenant, req, record);
    return resultSchema.parse({ ...saved, trace_id: randomUUID() });
  }

  return {
    async review(raw: unknown): Promise<Result> {
      const parsed = request.safeParse(raw);
      if (!parsed.success) return denied();
      const req = parsed.data;
      try {
        const tenant = source.authorize();
        const key = JSON.stringify([tenant, req.invoice_id, req.event_key]);
        const pending = running.get(key);
        if (pending) return resultSchema.parse({ ...await pending, trace_id: randomUUID() });
        const task = run(tenant, req);
        running.set(key, task);
        try { return await task; } finally { running.delete(key); }
      } catch (error) {
        if (error instanceof Denied) return denied();
        throw error;
      }
    },
    get(raw: unknown): Result {
      const parsed = request.safeParse(raw);
      if (!parsed.success || session.role !== "ap_clerk") return denied();
      const saved = history.read(source.authorize(), parsed.data);
      return saved ? resultSchema.parse({ ...saved, trace_id: randomUUID() }) : denied();
    }
  };
}
export type Worker = ReturnType<typeof createWorker>;
