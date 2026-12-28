import { z } from "zod";
import type { Outcome, Session } from "./contracts.ts";

// Optional host-provided model. Only reason codes leave the matcher.
// The model selects an approved framing and cannot author figures or facts.
export type Explainer = (reasons: readonly string[], signal: AbortSignal) => Promise<unknown>;
const selection = z.strictObject({ focus: z.enum(["evidence", "action"]) });

function formatMoney(minor: number) {
  const digits = Math.abs(minor).toString().padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (minor < 0 ? "-" : "") + whole + "." + digits.slice(-2);
}

export async function explain(result: Outcome, preferences: Session["preferences"], model?: Explainer) {
  const facts = result.lines.length && result.decision === "REVIEW"
    ? result.lines.filter(l => l.excess_units || l.price_variance_minor).map(l => {
        const excess = l.excess_units
          ? l.excess_units + " excess units (PKR " + formatMoney(l.quantity_excess_minor) + ")." : "";
        const price = l.price_variance_minor
          ? "Price variance PKR " + formatMoney(l.price_variance_minor) + "." : "";
        return ["Line " + l.line + ":", excess, price].filter(Boolean).join(" ");
      }).join(" ")
    : result.reasons.length ? result.reasons.join(", ") + "." : "The billed lines match the evidence.";
  const fallback = preferences?.detail === "brief" ? result.next_step : facts + " " + result.next_step;
  if (!model || result.decision !== "REVIEW") return fallback;

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error("Timeout")); }, 500);
    });
    const output = await Promise.race([model([...result.reasons], controller.signal), deadline]);
    const { focus } = selection.parse(output);
    return focus === "action" ? result.next_step + " Findings: " + facts :
      "Evidence requires review. " + facts + " " + result.next_step;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
