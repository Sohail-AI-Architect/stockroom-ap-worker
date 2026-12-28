import { z } from "zod";

const policy = z.strictObject({
  tenant: z.string(), name: z.literal("AP-MATCH-v1"), version: z.literal("1.0.0"),
  approver: z.literal("Synthetic AP lead"), effective: z.iso.date(), expires: z.iso.date(),
  currency: z.literal("PKR"), tolerance_minor: z.literal(0),
  rounding: z.literal("reject"), tax: z.literal("escalate"), freight: z.literal("escalate"),
  duplicates: z.literal("review"), partialDelivery: z.literal("cap-at-received")
});
export type Policy = z.infer<typeof policy>;

export function v1(tenant: string): Policy {
  return policy.parse({
    tenant, name: "AP-MATCH-v1", version: "1.0.0", approver: "Synthetic AP lead",
    effective: "2026-01-01", expires: "2099-01-01", currency: "PKR", tolerance_minor: 0,
    rounding: "reject", tax: "escalate", freight: "escalate",
    duplicates: "review", partialDelivery: "cap-at-received"
  });
}

export function activePolicy(policies: readonly Policy[], tenant: string, date: string) {
  const valid = policies.map(p => policy.parse(p)).filter(
    p => p.tenant === tenant && p.effective <= date && date < p.expires
  );
  return valid.length === 1 ? valid[0] : undefined;
}
