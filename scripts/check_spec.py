"""Check the published Phase 1 contract without running an AI worker."""

import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "specs/001-invoice-review-spec.md"


def require(ok: bool, message: str) -> None:
    if not ok:
        raise SystemExit(message)


def main() -> None:
    spec = SPEC.read_text(encoding="utf-8")
    require((ROOT / "AGENTS.md").read_bytes() == (ROOT / "CLAUDE.md").read_bytes(),
            "Agent instructions differ")
    for field in ("Role contract", "KSoR", "SSoR", "DSoR", "Zero-write invariant"):
        require(field in spec, f"Missing contract section: {field}")

    rows = [[col.strip() for col in line.strip("|").split("|")]
            for line in spec.splitlines() if line.startswith("| AP-")]
    require([r[0] for r in rows] == [f"AP-{n:02d}" for n in range(1, 21)],
            "Expected AP-01 through AP-20, once each in order")
    require(all(len(r) == 4 and all(r) for r in rows), "Incomplete case row")
    expected = Counter(MATCH=6, REVIEW=8, INSUFFICIENT_EVIDENCE=4, DENIED=2)
    require(Counter(r[2] for r in rows) == expected, "Unexpected decision distribution")

    example = json.loads(spec.split("```json\n", 1)[1].split("```", 1)[0])
    require(example["decision"] == rows[5][2] == "REVIEW", "AP-06 must flag the discrepancy")
    require(example["evidence"] == ["PO-101#1", "R-1#1", "INV-1#1"], "Evidence mismatch")
    excess = example["billed"] - min(example["ordered"], example["received"])
    require(example["excess_units"] == excess == 2, "Incorrect quantity")
    require(example["currency"] == "PKR" and example["price_variance_minor"] == 0
            and example["quantity_excess_minor"] == excess * 500 * 100 == 100_000,
            "Expected PKR 1,000 at PKR 500 per unit")

    for path in (ROOT / "README.md", SPEC, ROOT / "docs/Agent-Factory-Playbook.md"):
        for target in re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf-8")):
            location = target.partition("#")[0]
            if location and "://" not in location:
                require((path.parent / location).is_file(), f"Missing local file: {location}")
    print("Shared rules, 20 case definitions, PKR 1,000 example and local file links verified.")
    print("Specification only. No runtime or client evaluations executed.")


if __name__ == "__main__":
    main()
