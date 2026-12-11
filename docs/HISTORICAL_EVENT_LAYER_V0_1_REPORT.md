# Historical Event Layer v0.1 — Report (WO-K3, 2026-09-05)

Numbers from `data/knowledge/events/`.

## 1. Status

PASS

## 2. K2 Close-out

Reported fact count: 11,673 · Actual fact count: 11,670 · Discrepancy: −3
Resolution: the report number came from an intermediate WO-K2 run (5,931
processed pairs); the final authoritative build processed 5,928 pairs
(3 pairs failed between runs: 46 vs 43) + 2,871 APPEARANCE + 2,871
OBSERVATION_END = **11,670**. Frozen in `k2-closeout.json`.

## 3. Event Candidates

Candidates: 1,423 · Normalized: 1,357 · Duplicates merged: 66 · Blocked:
211 (E5/E12 gate: succession without dissolution date 145, unlinked
predecessor/successor 47, capital-no-ref 19)
Unknown: 0

## 4. Event Types

WAR: 0 · BATTLE: 0 · TREATY: 0 · ANNEXATION: 0 · INDEPENDENCE: 0 ·
SECESSION: 0 · UNIFICATION: 0 · DISSOLUTION: 276 · SUCCESSION: 310 ·
CAPITAL_CHANGE: 225 · FOUNDATION: 546 · CONQUEST: 0 · REVOLT: 0 ·
MIGRATION: 0 · ADMINISTRATIVE_CHANGE: 0 · OTHER: 0

(All non-event categories = 0 because the v0.1 source layer contains no
structured WAR/BATTLE/... data — nothing fabricated.)

## 5. Temporal Precision

DAY: 0 · MONTH: 0 · YEAR: 1,357 · DECADE: 0 · CENTURY: 0 · UNKNOWN: 0
(era-string dates are exactly year precision; coarse precision is preserved
as-is elsewhere.)

## 6. Entity Linking

Confirmed: 966 (VALIDATED) · Probable: 391 (PROBABLE, explicit
status/confidence/provenance) · Ambiguous blocked: 0 (excluded by candidate
gate) · Unmatched blocked: 0 · Machine-unreviewed: 0 (no machine-unreviewed
overrides carried Wikidata dates)

## 7. Event-Change Associations

Evaluated: 8,044,296 (1,357 events × 5,928 changes) · Accepted: 318 ·
Rejected: 8,043,978 (no temporal-overlap or no entity-overlap) ·
OVERLAPS_TEMPORAL_CHANGE: 318 · ASSOCIATED_WITH_TEMPORAL_CHANGE: 0 ·
Causal edges: **0**

## 8. Confidence

Event min/median/p95: 0.70 / 0.90 / 0.90
Association min/median/p95: 0.208 / 0.421 / 0.475
Violations: 0 (association confidence ≤ min(event, change) enforced)

## 9. Provenance

Events with provenance: 1,357/1,357 (100%) · Associations with provenance:
318/318 (100%) · Missing: 0 · FactType asserted (events): 1,357 ·
FactType derived (associations): 318

## 10. Safety

APPEARANCE→FOUNDATION auto-conversions: 0 · OBSERVATION_END→DISSOLUTION
auto-conversions: 0 · Causal violations: 0 · Blocked-source leakage: 0

## 11. Query Tests

By polity (roman_empire): 5 · By interval (−100..500): 92 · By place:
n/a (v0.1 no place linkage) · By temporal change: association lookup
available · Provenance trace: true · Confidence filtering: 391 probable
events honor status

## 12. Visual QA

Samples: FOUNDATION / DISSOLUTION / SUCCESSION / CAPITAL_CHANGE + event→
EXPANSION / CONTRACTION / MIXED_CHANGE / STABLE associations + safety note
in `visual-review/report.html`. Pass.

## 13. Performance

Runtime: ~3 s (offline, in-memory associations; 8M evaluates is dominated
by the 1,357 × 5,928 loop — acceptable offline) · Peak memory: in-process
(not separately instrumented) · Output size: 10 artifacts + visual report

## 14. Tests

Unit: 219/219 (+17 event-layer: E1 extraction/safety, E2/E3 normalization +
deterministic IDs, E6 window + precision, E8 score, E9 firewall, E13
confidence, hash) · Integration: full build PASS · Typecheck: PASS ·
Lint: 0 errors · Build: PASS

## 15. Remaining Risks

- Only 5 event types populated — the taxonomy (WAR/BATTLE/TREATY/etc.)
  remains dormant until a structured source provides such records (v0.1
  exclusions forbid scraping/synthesis).
- 318 associations from 8M evaluations is a low acceptance rate (overlap +
  entity tags on 5,928 changes); expected given v0.1's conservative gate.
- Place overlap is not yet materialized in the graph (placeScore undefined),
  so place-based association refinement is future work.
- Boundary events (FOUNDATION/DISSOLUTION/SUCCESSION/CAPITAL_CHANGE) carry
  Wikidata-era dates only — human precision review may refine later.

## 16. Recommendation

**CONDITIONALLY_READY for WO-K4 Historical Relationship Layer** — the event
layer is safe to consume: asserted events with 100% provenance, derived
associations with causality firewall, and zero blocked leakage. WO-K4 may
link events/entities via the relationship layer but must preserve the same
firewall (no causal edge synthesis) and the event taxonomy's dormant
categories until a structured source populates them.
