import { z } from "zod";

export const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
export const request = z.strictObject({ invoice_id: id, event_key: id });
export type Request = z.infer<typeof request>;
export const identity = z.strictObject({
  tenant_id: id, role: z.enum(["ap_clerk", "viewer"]),
  preferences: z.strictObject({ detail: z.enum(["brief", "full"]) }).optional()
});
export type Session = z.infer<typeof identity>;

// Never accept floats or unbounded arithmetic from fixture data.
const units = z.int().nonnegative().max(1_000_000);
const money = z.int().nonnegative().max(1_000_000_000);
const common = { tenant: id, supplier: id, id, currency: z.string().regex(/^[A-Z]{3}$/) };
const item = { line: id, sku: id, unit: id, qty: units.positive(), price: money };
const invoice = z.strictObject({
  ...common, number: id, revision: id, po: id, receiptIds: z.array(id).max(100),
  lines: z.array(z.strictObject(item)).min(1).max(100),
  footer: z.string().max(2048).optional(), supplierNote: z.string().max(2048).optional(),
  tax: money.default(0), freight: money.default(0), credit: z.boolean().default(false),
  rounding: z.boolean().default(false),
});
const order = z.strictObject({
  ...common, lines: z.array(z.strictObject({ ...item, previouslyBilled: units.default(0) })).min(1).max(100)
});
const receipt = z.strictObject({
  tenant: id, supplier: id, id, po: id,
  lines: z.array(z.strictObject({
    line: id, poLine: id, sku: id, unit: id, accepted: units, returned: units.default(0)
  })).min(1).max(100)
});
export const fixtures = z.strictObject({
  invoices: z.array(invoice), orders: z.array(order), receipts: z.array(receipt)
});
export type Records = z.infer<typeof fixtures>;
export type Invoice = z.infer<typeof invoice>;
export type Order = z.infer<typeof order>;
export type Receipt = z.infer<typeof receipt>;

export const lineResult = z.strictObject({
  line: id, ordered: z.int(), received: z.int(), billed: z.int(), eligible: z.int(),
  excess_units: z.int(), quantity_excess_minor: z.int(), price_variance_minor: z.int(),
  supported_minor: z.int(), evidence: z.array(z.string())
});
export const outcome = z.strictObject({
  decision: z.enum(["MATCH", "REVIEW", "INSUFFICIENT_EVIDENCE"]),
  reasons: z.array(z.string()), evidence: z.array(z.string()),
  lines: z.array(lineResult), currency: z.literal("PKR").optional(),
  quantity_excess_minor: z.int().optional(), price_variance_minor: z.int().optional(),
  supported_minor: z.int().optional(), next_step: z.string()
});
export type Outcome = z.infer<typeof outcome>;
export const caseSchema = outcome.extend({
  case_key: z.string(), policy: z.string().nullable(), policy_version: z.string().nullable(),
  reviewer: z.literal("AP clerk"), explanation: z.string()
});
export type Case = z.infer<typeof caseSchema>;
export const resultSchema = z.union([
  caseSchema.extend({ trace_id: z.uuid() }),
  z.strictObject({ decision: z.literal("DENIED"), trace_id: z.uuid() })
]);
export type Result = z.infer<typeof resultSchema>;
