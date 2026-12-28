import assert from "node:assert/strict";
import { test } from "node:test";
import { example } from "../src/fixtures.ts";
import { createWorker } from "../src/worker.ts";
import { CaseHistory } from "../src/history.ts";
import { FixtureReader, LookupTimeout } from "../src/records.ts";
import { v1 } from "../src/policy.ts";
import type { Result, Session } from "../src/contracts.ts";

const clerk: Session = { tenant_id: "A", role: "ap_clerk" };
const req = { invoice_id: "INV-1", event_key: "delivery-1" };
function allowed(result: Result) {
  if (result.decision === "DENIED") assert.fail("unexpected denial");
  return result;
}

test("returned snapshots are detached and no write methods exist", () => {
  const data = example();
  const store = new FixtureReader(data, clerk);
  store.invoice("INV-1").lines[0]!.price = 0;
  data.invoices[0]!.lines[0]!.qty = 0;
  assert.equal(store.invoice("INV-1").lines[0]!.price, 50000);
  assert.equal(store.invoice("INV-1").lines[0]!.qty, 10);
  assert.deepEqual(Object.getOwnPropertyNames(FixtureReader.prototype).sort(),
    ["authorize", "constructor", "duplicate", "invoice", "order", "receipt"]);
});

test("fractional minor units and unbounded inputs fail validation", () => {
  for (const price of [1.01, -1, Number.MAX_SAFE_INTEGER]) {
    const data = example();
    data.invoices[0]!.lines[0]!.price = price;
    assert.throws(() => createWorker(data, clerk));
  }
});

test("one case for concurrent retries and a new event for the same revision", async () => {
  const history = new CaseHistory();
  let calls = 0;
  const worker = createWorker(example(), clerk, { history, model: async () => {
    calls++;
    return { focus: "action" };
  } });
  const batch = await Promise.all(Array.from({ length: 12 }, () => worker.review(req)));
  assert.equal(calls, 1);
  assert.equal(new Set(batch.map(x => x.trace_id)).size, 12);
  assert.equal(history.events, 1);
  const record = allowed(batch[0]!);
  record.lines[0]!.billed = 99;
  assert.equal(allowed(worker.get(req)).lines[0]!.billed, 10);
  const next = allowed(await worker.review({ ...req, event_key: "delivery-2" }));
  assert.equal(record.case_key, next.case_key);
  assert.equal(history.count, 1);
  assert.equal(history.events, 2);
});

test("case history is tenant-scoped and rejects caller overrides and viewer roles", async () => {
  const history = new CaseHistory();
  const a = createWorker(example(), clerk, { history });
  await a.review(req);
  const b = createWorker(example("B"), { ...clerk, tenant_id: "B" }, { history });
  const viewer = createWorker(example(), { ...clerk, role: "viewer" }, { history });
  for (const denial of [b.get(req), viewer.get(req), await viewer.review(req),
    await a.review({ ...req, tenant_id: "B" }), await a.review({ ...req, invoice_id: "unknown" })]) {
    assert.equal(denial.decision, "DENIED");
    assert.deepEqual(Object.keys(denial).sort(), ["decision", "trace_id"]);
  }
  assert.equal(allowed(await b.review(req)).case_key, "B/S1/INV-1/1");
  assert.equal(history.count, 2);
});

test("missing, expired or overlapping policies give no amounts", async () => {
  for (const policies of [[], [v1("B")], [v1("A"), v1("A")], [{ ...v1("A"), expires: "2026-02-01" }]]) {
    const result = allowed(await createWorker(example(), clerk, { policies, date: "2026-12-28" }).review(req));
    assert.deepEqual(result.reasons, ["POLICY_UNAVAILABLE"]);
    assert.equal(result.supported_minor, undefined);
  }
});

test("no double counting a repeated link, returns or prior billing", async () => {
  const data = example();
  data.invoices[0]!.receiptIds.push("R-1");
  data.receipts[0]!.lines[0]!.returned = 1;
  data.orders[0]!.lines[0]!.previouslyBilled = 2;
  const r = allowed(await createWorker(data, clerk).review(req));
  assert.equal(r.lines[0]!.eligible, 5);
  assert.equal(r.quantity_excess_minor, 250000);
});

test("signed variances on different lines cannot cancel", async () => {
  const d = example();
  d.receipts[0]!.lines[0]!.accepted = 10;
  const first = d.invoices[0]!.lines[0]!;
  first.price += 100;
  d.invoices[0]!.lines.push({ ...first, line: "2", price: 49900 });
  d.orders[0]!.lines.push({ ...d.orders[0]!.lines[0]!, line: "2" });
  d.receipts[0]!.lines.push({ ...d.receipts[0]!.lines[0]!, line: "2", poLine: "2" });
  const r = allowed(await createWorker(d, clerk).review(req));
  assert.equal(r.decision, "REVIEW");
  assert.deepEqual(r.lines.map(l => l.price_variance_minor), [1000, -1000]);
  assert.equal(r.price_variance_minor, undefined);
});

test("unsupported adjustments and units require manual evidence", async () => {
  for (const patch of [{ tax: 1 }, { freight: 1 }, { credit: true }, { rounding: true }]) {
    const d = example();
    Object.assign(d.invoices[0]!, patch);
    const r = allowed(await createWorker(d, clerk).review(req));
    assert.equal(r.decision, "INSUFFICIENT_EVIDENCE");
    assert.equal(r.quantity_excess_minor, undefined);
  }
  const d = example();
  d.invoices[0]!.lines[0]!.unit = "box";
  assert.deepEqual(allowed(await createWorker(d, clerk).review(req)).reasons, ["LINE_CONFLICT"]);
});

test("a transient receipt timeout recovers on the second attempt", async () => {
  let attempts = 0;
  const worker = createWorker(example(), clerk, { observe: tool => {
    if (tool === "get_goods_receipt" && ++attempts === 1) throw new LookupTimeout();
  } });
  assert.equal((await worker.review(req)).decision, "REVIEW");
  assert.equal(attempts, 2);
});

test("invalid model output, exceptions and timeout fall back without changing facts", async () => {
  const baseline = allowed(await createWorker(example(), clerk).review(req));
  const models = [
    async () => ({ focus: "action", amount: 0 }),
    async () => { throw new Error("unavailable"); },
    async () => new Promise<never>(() => {})
  ];
  for (const model of models) {
    const r = allowed(await createWorker(example(), clerk, { model }).review(req));
    assert.deepEqual({ ...r, trace_id: baseline.trace_id }, baseline);
  }
});

test("explanation adapter receives only reason codes and cannot change amounts", async () => {
  let seen: readonly string[] = [];
  const model = async (reasons: readonly string[]) => {
    seen = reasons;
    return { focus: "action" };
  };
  const result = allowed(await createWorker(example(), clerk, { model }).review(req));
  assert.deepEqual(seen, ["QUANTITY_EXCESS"]);
  assert.ok(result.explanation.startsWith(result.next_step));
  assert.match(result.explanation, /2 excess units \(PKR 1,000\.00\)/);
  assert.equal(result.quantity_excess_minor, 100000);
});
