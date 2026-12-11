# Historical Pattern & Sequence Engine v0.1 — Report (WO-K5, 2026-09-05)

Numbers from `data/knowledge/patterns/`.

## 1. Status

PASS

## 2. Input Baseline

Polities (with pair changes): 1,316 · TemporalChanges: 11,670 (pair-derived
5,928 useable) · Events: 1,357 · Relationships: 2,679 · Eligible inputs:
changes 5,928 / events 1,357 / relationships 2,679 · Blocked inputs: 0
(events 0, changes 0 boundary/blocked, relationships 0)

## 3. Change Sequences

Polities with sequences: 1,316 · Total transitions: 5,928 · Average
sequence length: 4.5 · Max sequence length: 35 · Non-contiguous warnings:
tracked per item (WO-K2 NON_CONTIGUOUS carried through)

## 4. Change Run Patterns

REPEATED_EXPANSION: (in 245 runs) · REPEATED_CONTRACTION: (in 245 runs) ·
LONG_STABILITY: (in 245 runs) · Other runs: CONSECUTIVE_RUN for
MIXED_CHANGE runs · Max run length: data-driven (threshold 6)

## 5. Transition Matrix

Total transitions: 5,928 · Top transitions: STABLE→STABLE dominant (≈48%),
STABLE→MIXED, EXPANSION→STABLE … · Support distribution: p50 1, p90 6 ·
Confidence distribution: min 0.405, median 0.5, p95 0.95

## 6. Event Sequences

Polities with events: 1,314 · Total event transitions: bucket-based ·
Same-time ambiguous buckets: 56 · Skipped orderings: 0 (same-time never
forced)

## 7. Event Recurrence

SUCCESSION recurrence: 77 (threshold ≥2) · CAPITAL_CHANGE recurrence: 0
below threshold · FOUNDATION recurrence: 0 · DISSOLUTION recurrence: 0 ·
Other: 0

## 8. Relationship Chains

Linear chains: 94 (≥2 depth) · Branched chains: 59 · Cycles: 0 · Max
depth: data-driven (chain length ≥2) · Blocked/incomplete: 0 (branching
kept separate, never linearized)

## 9. Mixed Patterns

Candidates: event-overlapping EXPANSION/CONTRACTION changes · Accepted: 22
MIXED_TRANSITION bundles · Rejected: no-overlap changes ·
Causal semantic generated: **0**

## 10. Threshold Policy

Run threshold: 6 (run-length p90) · Recurrence threshold: 2 (occurrence
p90) · Global support threshold: 6 (sequence-support p75) · Chain length
threshold: 2 · Evidence: threshold-analysis.json + config/pattern-engine.json
(dataset-distribution-based, not hard-coded)

## 11. Confidence

Min: 0.405 · Median: 0.5 · P95: 0.95 · Violations: 0 (pattern confidence ≤
min(input confidences) enforced)

## 12. Provenance

Coverage: 100% (1,864 patterns with provenance) · Missing: 0 · DerivedFrom
coverage: 100% (every derived pattern carries derivedFrom)

## 13. Safety

Blocked leakage: 0 · Conflict leakage: 0 · Defect leakage: 0 ·
Unsupported-event leakage: 0 · Same-time forced ordering: 0 · Causal
violations: 0 · Predictive violations: 0

## 14. Query Tests

By entity: roman_empire 4 patterns · Change sequence: 1 per polity ·
Event sequence: available · Runs: per polity · Recurrences: per polity ·
Relation chain: available · Transition counts: EXPANSION→CONTRACTION
matrix lookup · Provenance trace: true

## 15. Visual QA

Samples: overview + top-6 transitions + longest chain + cycles + safety in
`visual-review/report.html` · Pass

## 16. Performance

Runtime: ~4 s (offline) · Peak memory: in-process · Output size: 15
artifacts + visual report

## 17. Tests

Unit: 248/248 (+13 pattern-engine: same-time buckets, sequences, runs,
matrix, recurrence, chains/branching/cycles, confidence bound) ·
Integration: full build PASS · Typecheck: PASS · Lint: 0 errors · Build:
PASS

## 18. Remaining Risks

- SUCCESSION recurrence (77) is the only populated recurrence type — others
  wait for richer event sources.
- Same-time buckets (56) can grow with more events; the engine keeps them
  unordered by design.
- Thresholds are dataset-sensitive; `config/pattern-engine.json` must be
  refreshed after dataset changes.
- 22 MIXED_TRANSITION bundles are evidence bundles only — later layers must
  not read causality into them.

## 19. Recommendation

**READY for the next Knowledge/Wisdom integration stage** — the pattern
layer is descriptive, deterministic, provenance-covered, and firewall-safe
(0 causal, 0 predictive, 0 leakage). A Wisdom/Explanation layer may consume
patterns as observations but must preserve the same non-causal,
non-predictive contract and treat high support as support, not as source
certainty.
