# Source QA Remediation v0.1

Status: v0.1. Work order:
`2026-09-04() Project_Alexandria_OMP_Source_QA_Remediation_v0.1_Work_Order.md`.
Executed 2026-09-04. Baseline: Source Data Validation & Quality Gate v0.1 (PASS).

## Scope

Distinguish real source defects from validator false positives, triage all
temporal conflicts, conservatively improve entity resolution (accuracy >
coverage), harden the derivation gate, and re-run the full QA with a frozen
BEFORE/AFTER baseline. The Knowledge Graph stays PAUSED (PRE-QA /
PROVISIONAL) — nothing was rebuilt or expanded.

## Gates

| Gate | What was done                                                                                                                                                                                                                                                                                                                                    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1   | `data/validation/remediation/baseline-before.json` — frozen copy of the pre-remediation `validation-stats.json` (now includes `matchStatusCounts`)                                                                                                                                                                                               |
| R2   | `src/validation/topology.ts` — exact ring topology (grid-accelerated): proper crossings, vertex-on-edge, vertex revisit, duplicate consecutive vertices, degenerate rings. Full triage of the 3,096 heuristic warnings + sliver 4 + validator failures 2 in `geometry-triage.json`; visual samples in `geometry-manual-sample.json`              |
| R3   | All 120 temporal conflicts classified in `temporal-conflict-review.json` (per-entity QID/spans/deltas/mapping status). Wikidata was NOT treated as ground truth; no polygon touched                                                                                                                                                              |
| R4   | `entity-resolution-review.json` (evidence for all 1,326 confirmed/probable mappings + ambiguous/unmatched re-evaluation) and `entity-resolution-overrides.json` (25 conservative, machine-unreviewed candidates). `data/entities.json` untouched — overrides are a separate artifact applied in-memory by `validate-sources --apply-remediation` |
| R5   | `wikipedia-review.json` — follows R4: 25 new-QID entities, 21 with a cached `enwikiTitle` = potential new summaries for an approved knowledge rebuild. No network fetch                                                                                                                                                                          |
| R6   | `name-divergence-review.json` — the divergence warnings classified NORMAL_ALIAS / LANGUAGE_VARIANT / HISTORICAL_NAME_VARIANT / ABBREVIATION / POSSIBLE_WRONG_ENTITY / UNKNOWN                                                                                                                                                                    |
| R7   | `sampling-review.json` — machine-evidence rates only; explicitly NOT "manually validated"                                                                                                                                                                                                                                                        |
| R8   | `isDerivationAllowed` / `derivationBlockReason` / `assertDerivationAllowed` in `src/validation/types.ts` + tests (blocked sources cannot produce derived facts, override recomputation, confidence ≤ min(sources))                                                                                                                               |
| R9   | Full re-run; BEFORE/AFTER in `remediation-stats.json`                                                                                                                                                                                                                                                                                            |
| R10  | Readiness verdict: **CONDITIONALLY_READY** (see report)                                                                                                                                                                                                                                                                                          |

## Commands

```bash
npx tsx scripts/validate-sources.ts                     # BEFORE (no overrides)
npx tsx scripts/remediate-sources.ts                    # R1 freeze + R2–R8 artifacts
npx tsx scripts/validate-sources.ts --apply-remediation # AFTER (overrides in memory)
npx tsx scripts/remediate-sources.ts --compare          # R9 BEFORE/AFTER stats
```

`data/entities.json`, `data/world_*.geojson`, and every cache remain untouched.

## Key findings

- Geometry: the union-delta heuristic is ~90% false positive. Exact topology
  found **327 confirmed ring topology defects** (crossings / self-touches) —
  the first concrete, reproducible measure of the known "polygon artifact"
  problem. 227 features are benign (duplicate-vertex kinks), 2 are validator
  failures, 4 slivers are topologically valid.
- Temporal: 0 of 120 conflicts are unresolvable mechanically. The dominant
  pattern (87) is Wikidata inception precision (dataset starts earlier than
  the formal inception); 18 are the 1492 ethnographic-snapshot semantics;
  only 9 look like mapping errors and 1 like a polygon error.
- Entity resolution: all 618 ambiguous and 1,060 unmatched entities were
  re-evaluated offline against cached evidence with the production scorer.
  Only 25 passed the conservative upgrade rule (exact/alias name + polity
  type + temporal agreement); fuzzy-name-only candidates never qualify.
- Mapping evidence: 15.4% of confirmed and 3.7% of probable mappings carry a
  machine-detectable suspicion flag (temporal mismatch and/or weak type
  signal) — review queue material, not verdicts.

## Limitations

- All "review" outputs are machine-generated evidence. Nothing is manually
  validated; the sampling lists exist precisely to enable that next.
- R4 upgrades are applied only in-memory at validation time. Making them
  permanent requires the (already supported) `data/entity-overrides.json`
  path plus a network knowledge rebuild — a separate approved step.
- Unresolved temporal conflicts remain derivation-blocked by policy.
