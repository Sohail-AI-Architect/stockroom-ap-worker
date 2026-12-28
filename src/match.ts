import { outcome, type Invoice, type Order, type Receipt, type Outcome } from "./contracts.ts";
import type { Policy } from "./policy.ts";

export function stop(reason: string, evidence: string[], next_step: string, review = false): Outcome {
  return outcome.parse({
    decision: review ? "REVIEW" : "INSUFFICIENT_EVIDENCE",
    reasons: [reason], evidence, lines: [], next_step
  });
}

function sum(values: number[]) {
  const total = values.reduce((a, b) => a + BigInt(b), 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError("Total exceeds supported minor units");
  }
  return Number(total);
}

// Exact integer products are bounded by the schemas to at most 10^15 per line.
// Cross-line totals are accumulated as bigint and range checked before serialization.
export function match(invoice: Invoice, po: Order, receipts: Receipt[], policy: Policy): Outcome {
  const docs = [po.id, ...receipts.map(r => r.id), invoice.id];
  const missing = (reason: string, message: string) => stop(reason, docs, message);
  if (invoice.currency !== policy.currency || po.currency !== policy.currency) {
    return missing("CURRENCY_CONFLICT", "Check currencies without conversion.");
  }
  if (invoice.credit || invoice.tax || invoice.freight || invoice.rounding) {
    return missing("UNSUPPORTED_TERMS", "Check credit, tax, freight and rounding terms.");
  }
  if (invoice.po !== po.id || po.supplier !== invoice.supplier ||
      receipts.some(r => r.po !== po.id || r.supplier !== po.supplier)) {
    return missing("LINK_CONFLICT", "Verify the supplier and purchase order links.");
  }
  if (new Set(invoice.lines.map(l => l.line)).size !== invoice.lines.length) {
    return missing("AMBIGUOUS_LINE", "Resolve repeated invoice line identifiers.");
  }

  const lines: Outcome["lines"] = [];
  const reasons = new Set<string>();
  for (const bill of invoice.lines) {
    const candidates = po.lines.filter(row => row.line === bill.line);
    const ordered = candidates[0];
    if (!ordered || candidates.length !== 1) {
      return missing(ordered ? "AMBIGUOUS_LINE" : "MISSING_LINE", "Verify the order line reference.");
    }
    if (bill.sku !== ordered.sku || bill.unit !== ordered.unit) {
      return missing("LINE_CONFLICT", "Check SKU and unit against the purchase order.");
    }

    const accepted = new Map<string, number>();
    for (const receipt of receipts) {
      for (const row of receipt.lines) {
        if (row.poLine !== bill.line) continue;
        const ref = receipt.id + "#" + row.line;
        if (row.sku !== bill.sku || row.unit !== bill.unit || row.returned > row.accepted ||
            receipt.lines.filter(l => l.line === row.line).length !== 1) {
          return missing("RECEIPT_CONFLICT", "Resolve the conflicting receipt line.");
        }
        accepted.set(ref, row.accepted - row.returned);
      }
    }
    if (!accepted.size) return missing("MISSING_RECEIPT", "Find a linked goods receipt.");
    const received = sum([...accepted.values()]);
    const eligible = Math.min(ordered.qty, received) - ordered.previouslyBilled;
    if (eligible < 0) return missing("BILLING_CONFLICT", "Reconcile previously billed quantities.");
    const covered = Math.min(bill.qty, eligible);
    const excess = bill.qty - covered;
    const variance = (bill.price - ordered.price) * covered;
    if (excess) reasons.add("QUANTITY_EXCESS");
    if (Math.abs(variance) > policy.tolerance_minor) reasons.add("PRICE_VARIANCE");
    lines.push({
      line: bill.line, ordered: ordered.qty, received, billed: bill.qty, eligible,
      excess_units: excess, quantity_excess_minor: excess * bill.price,
      price_variance_minor: variance, supported_minor: covered * ordered.price,
      evidence: [po.id + "#" + ordered.line, ...accepted.keys(), invoice.id + "#" + bill.line]
    });
  }

  try {
    const evidence = lines.flatMap(line => line.evidence);
    const signs = new Set(lines.map(l => Math.sign(l.price_variance_minor)).filter(Boolean));
    // Never hide offsetting under- and overcharges behind a net price total.
    return outcome.parse({
      decision: reasons.size ? "REVIEW" : "MATCH", reasons: [...reasons],
      currency: policy.currency, lines, evidence,
      supported_minor: sum(lines.map(l => l.supported_minor)),
      quantity_excess_minor: sum(lines.map(l => l.quantity_excess_minor)),
      ...(signs.size > 1 ? {} : { price_variance_minor: sum(lines.map(l => l.price_variance_minor)) }),
      next_step: reasons.has("QUANTITY_EXCESS")
        ? "Check the order and look for another receipt before making a decision."
        : reasons.size ? "Verify invoice prices with the AP clerk." : "Present the match to the AP clerk."
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return missing("AMOUNT_OUT_OF_RANGE", "Verify the totals manually.");
  }
}
