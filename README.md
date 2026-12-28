# Stockroom AP Worker

[![Specification checks](https://github.com/Sohail-AI-Architect/stockroom-ap-worker/actions/workflows/spec.yml/badge.svg?branch=main)](https://github.com/Sohail-AI-Architect/stockroom-ap-worker/actions/workflows/spec.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-166534)](LICENSE)
[![Phase 1 specification](https://img.shields.io/badge/phase_1-specification-2454a6)](specs/001-invoice-review-spec.md)

**Which invoice lines need a second look?** Stockroom AP Worker is designed to compare a supplier invoice with the purchase order and goods receipts. An accounts payable reviewer gets a recommendation, a reproducible calculation and the records behind it.

**Project status** · Phase 1 defines the review contract and 20 synthetic evaluation cases. The repository checks the specification in CI. The worker runtime, client integrations and live evaluations are planned.

## A two-unit discrepancy

A supplier bills for ten units. The warehouse has confirmed eight.

| Document | Quantity | Unit price | Amount |
| --- | ---: | ---: | ---: |
| Purchase order PO-101 | 10 | PKR 500 | PKR 5,000 |
| Goods receipt R-1 | 8 | At order price | PKR 4,000 |
| Invoice INV-1 | 10 | PKR 500 | PKR 5,000 |

**Expected recommendation — Review PKR 1,000.** Check whether a second receipt accounts for the two remaining units. The clerk retains the decision. The worker cannot approve payment or change records.

[Read the example and expected JSON](specs/001-invoice-review-spec.md#worked-example) · [Inspect the 20 cases](specs/001-invoice-review-spec.md#golden-evaluation-cases)

## Proposed architecture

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

The comparison uses integer minor units. A model may explain the result. It cannot change the calculation, invent missing receipts or expand its permissions. The first pilot uses synthetic data only.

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
