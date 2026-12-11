# Historical Relationship Layer v0.1 — Report (WO-K4, 2026-09-05)

Numbers from `data/knowledge/relationships/`.

## 1. Status

PASS

## 2. Input Baseline

Entities: 3,004 · Places: 474 · Events: 1,357 · TemporalChanges: 11,670 ·
Existing relations (KG): 28,538 edges · Existing derived associations
(WO-K3): 318

## 3. Relation Vocabulary

Canonical relation types: 13 (PREDECESSOR_OF, SUCCESSOR_OF, PART_OF,
HAS_PART, CAPITAL_AT, LOCATED_AT, ASSOCIATED_WITH_PLACE, INVOLVES_ENTITY,
ASSOCIATED_WITH_ENTITY, OCCURS_AT, OVERLAPS_TEMPORAL_CHANGE,
ASSOCIATED_WITH_TEMPORAL_CHANGE, LOCATED_IN)
Legacy aliases: CAPITAL_AT ← CAPITAL_OF
Deprecated aliases: none (CAPITAL_OF is treated as legacy alias only)

## 4. Place Audit

Places: 474 · Confirmed: 474 (external stub nodes from Wikidata fact
references) · Probable: 0 · Ambiguous: 0 · Missing coordinates: 474 (place
stubs carry no coordinate properties) · Duplicates: 2 duplicate-label groups
— NOT force-merged (E/R3 policy)

## 5. Relationships

Total: 2,679 · Asserted: 2,361 · Derived: 318 · Blocked: 47 (45
CAPITAL_TARGET_NOT_PLACE + 1 CAPITAL_PLACE_UNLINKED + 1
OCCURS_AT_UNSUPPORTED) · Duplicates merged: 11

## 6. By Relation Type

PREDECESSOR_OF: 178 · SUCCESSOR_OF: 243 · PART_OF: 0 · HAS_PART: 0 ·
CAPITAL_AT: 583 · LOCATED_AT: 0 · ASSOCIATED_WITH_PLACE: 0 ·
INVOLVES_ENTITY: 1,357 · ASSOCIATED_WITH_ENTITY: 0 · OCCURS_AT: 0 ·
OVERLAPS_TEMPORAL_CHANGE: 318 · ASSOCIATED_WITH_TEMPORAL_CHANGE: 0 ·
LOCATED_IN: 0

(0-count types are vocabulary-defined but not materialized — no source
support; PART_OF etc. are documented as source-gated.)

## 7. Temporal Validity

validAt: 1,357 (INVOLVES_ENTITY carries the event year) ·
validFrom/validTo: 1,357 (event start/end) · UNKNOWN precision: 421
(PREDECESSOR_OF/SUCCESSOR_OF/CAPITAL_AT — source exposes no interval) ·
Invalid intervals: 0

## 8. Confidence

Min: 0.208 (derived association) · Median: 0.7 · P95: 0.9 · Violations: 0
(derived confidence ≤ weakest input enforced via boundedConfidence)

## 9. Provenance

Coverage: 100% (2,679/2,679) · Missing: 0 · Multi-source relations: 11
(merged with aggregated provenance) · Machine-unreviewed: preserved
(reviewStatus kept, never relabeled human-reviewed)

## 10. Safety

Causal edges: 0 · Ambiguous leakage: 0 · Unmatched leakage: 0 ·
Unsupported place inference: 0 (OCCURS_AT never emitted from capitals) ·
Type violations: 0

## 11. Duplicate / Inverse Handling

Candidates: 11 · Merged: 11 · Inverse materialization: 0 (HAS_CAPITAL is
query-layer inverse only) · Remaining duplicates: 0

## 12. Query Tests

By entity: available (from/to lookups) · Capital: 3 for roman_empire ·
Predecessor/successor: 178/243 total · Events: 5 for roman_empire ·
Places: n/a (no OCCURS_AT materialized) · Time-filtered: available in
query-smoke.json · Relation type filter: available

## 13. Visual QA

Samples: overview + top-8 relation types with examples + safety section in
`visual-review/report.html` · Pass

## 14. Performance

Runtime: ~4 s (offline) · Peak memory: in-process · Output size: 11
artifacts + visual report

## 15. Tests

Unit: 235/235 (+16 relationship-layer: R12 firewall, R13 endpoint rules,
R14 dedupe/provenance, R10 confidence, vocabulary integrity) ·
Integration: full build PASS · Typecheck: PASS · Lint: 0 errors · Build:
PASS

## 16. Remaining Risks

- All places lack coordinates and 2 label-duplicate groups exist — the
  relationship layer can only express structural (not geographic) relations
  until place resolution is enriched.
- CAPITAL_AT temporal spans are UNKNOWN (no period qualifiers in the source
  capital facts) — a future capital-dating task can refine.
- PART_OF/HAS_PART/LOCATED_* remain empty: the PARTOF/SUBJECTO polygon
  attributes are null in the normalized dataset; nothing fabricated.

## 17. Recommendation

**CONDITIONALLY_READY for WO-K5 Historical Pattern & Sequence Engine** —
the relationship layer is a valid, additive, causality-factored graph:
asserted relations are source-backed, derived relations deterministic with
derivedFrom/method, 100% provenance, 0 causal edges, 0 leakage. WO-K5 can
operate on temporal relationship sequences but must keep the same firewall
and the source-gated empty types.
