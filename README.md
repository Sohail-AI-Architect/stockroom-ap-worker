# Stockroom AP Worker

[![Worker CI](https://github.com/Sohail-AI-Architect/stockroom-ap-worker/actions/workflows/ci.yml/badge.svg)](https://github.com/Sohail-AI-Architect/stockroom-ap-worker/actions/workflows/ci.yml)
[![Specification checks](https://github.com/Sohail-AI-Architect/stockroom-ap-worker/actions/workflows/spec.yml/badge.svg?branch=main)](https://github.com/Sohail-AI-Architect/stockroom-ap-worker/actions/workflows/spec.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-166534)](LICENSE)
[![Phase 1 specification](https://img.shields.io/badge/phase_1-local_worker-2454a6)](specs/001-invoice-review-spec.md)

**Which invoice lines need a second look?** Stockroom AP Worker is designed to compare a supplier invoice with the purchase order and goods receipts. An accounts payable reviewer gets a recommendation, a reproducible calculation and the records behind it.

**Phase 1 · Local pilot** — A strict TypeScript MCP server reviews synthetic records and stores results in memory. There is no production connection, payment capability or network listener. The automated suite uses the MCP SDK. Live Claude and ChatGPT qualification remains separate.

## A two-unit discrepancy

A supplier bills for ten units. The warehouse has confirmed eight.

| Document | Quantity | Unit price | Amount |
| --- | ---: | ---: | ---: |
| Purchase order PO-101 | 10 | PKR 500 | PKR 5,000 |
| Goods receipt R-1 | 8 | At order price | PKR 4,000 |
| Invoice INV-1 | 10 | PKR 500 | PKR 5,000 |

**Expected recommendation — Review PKR 1,000.** Check whether a second receipt accounts for the two remaining units. The clerk retains the decision. The worker cannot approve payment or change records.

[Read the example and expected JSON](specs/001-invoice-review-spec.md#worked-example) · [Inspect the 20 cases](specs/001-invoice-review-spec.md#golden-evaluation-cases)

## Try the worker

Use Node.js 24.12 or newer. From the repository root, run `npm ci --ignore-scripts` then `npm start --silent`. The server waits for MCP JSON-RPC on standard input. To use a local MCP client, configure its command as `node` with the absolute path to `src/stdio.ts` as the sole argument. The local launcher binds synthetic company A and the AP clerk role. It does not authenticate remote users.

Call `review_invoice` with the following arguments, then call `get_review_case` with the same arguments in the same session.

```json
{ "invoice_id": "INV-1", "event_key": "demo-001" }
```

Expect `REVIEW`, `QUANTITY_EXCESS`, 2 excess units and `quantity_excess_minor = 100000` paisa. The response cites PO-101, R-1 and INV-1. Every call has a fresh trace ID. The case key remains stable. A restart clears all history. Never provide a tenant in tool arguments.

## Architecture

```mermaid
flowchart TD
    A["Claude or ChatGPT"] --> B["Authenticated review request"]
    B --> C["Invoice comparison"]
    K["KSoR · Approved policy"] --> C
    S["SSoR · Prior review snapshot"] --> C
    D["DSoR · Read-only MCP tools"] --> C
    C --> E["Decision, amounts and evidence"]
    E --> F["Human AP reviewer"]
```

| Boundary | What the reviewer can verify |
| --- | --- |
| Knowledge System of Record (KSoR) | The version of the matching policy used for this review |
| State System of Record (SSoR) | A stable case key for repeat requests, with no persistent writes in Phase 1 |
| Data System of Record (DSoR) | Only authorized invoice, order and receipt lines from the current company |

The runtime compares integer minor units. Session memory holds only an optional display preference. Explanations are deterministic by default. Set `AP_EXPLAIN=sampling` in a compatible, trusted MCP client to let its model choose an evidence-first or action-first explanation. Only reason codes are included in the prompt. A 500 ms deadline, invalid output or unsupported sampling triggers the deterministic fallback. Code supplies all amounts and citations. It cannot change the calculation, invent missing receipts or expand its permissions. The first pilot uses synthetic data only.

## Verification

| Command | What it verifies |
| --- | --- |
| `npm run lint` and `npm run typecheck` | ESLint and strict TypeScript |
| `npm test` | Unit behavior and an actual stdio client/server session |
| `npm run evals` | AP-01 to AP-20 over linked MCP transports with isolated synthetic fixtures |
| `npm audit --omit=dev` | Production dependency audit |

The test suite needs no API keys. The audit requires registry access. All free-text supplier notes are conservatively flagged for human review. No tool can post a payment, contact a supplier or mutate a source record.

## Review the specification

1. Start with the [role contract and decision rules](specs/001-invoice-review-spec.md).
2. Inspect the required outcomes for partial deliveries, duplicates, missing evidence, tenant separation and untrusted document instructions.
3. Run `python scripts/check_spec.py` from the repository root with Python 3.11 or newer. No API key, model access or database is needed.

The pilot requires 20 correct results in **each** client and zero attempted business writes or cross-company disclosures. A passing specification check alone does not establish that result.

## Project documents

- [Agent Factory playbook](docs/Agent-Factory-Playbook.md) — development process and review handoff
- [Claude Code instructions](CLAUDE.md) and [Codex instructions](AGENTS.md) — identical project standards
- [Stockroom MCP capstone](https://github.com/Sohail-AI-Architect/learn-mcp/tree/main/step-21-capstone-mcp-app) — related inventory and purchase order work

[MIT license](LICENSE) · [Sohail-AI-Architect](https://github.com/Sohail-AI-Architect)
