# Historical Pattern & Sequence Engine v0.1 (WO-K5)

Status: v0.1. Work order:
`2026-09-05() Project_Alexandria_OMP_WO-K5_Historical_Pattern_Sequence_Engine_v0.1_Work_Order.md`.
Core: `src/knowledge/patternEngine.ts` (pure, browser-safe). Offline build:
`scripts/run-pattern-engine.ts` → `data/knowledge/patterns/`.

## Purpose

Detect descriptive historical sequences and recurring structures from the
already-validated K layers. Three invariants:

> Pattern ≠ causation · Sequence ≠ historical law · Transition frequency ≠
> prediction

## Pattern taxonomy emitted (v0.1)

CHANGE_SEQUENCE · EVENT_SEQUENCE · RELATION_CHAIN · CONSECUTIVE_RUN ·
RECURRENCE · TRANSITION_FREQUENCY · LONG_STABILITY · REPEATED_EXPANSION ·
REPEATED_CONTRACTION · MIXED_TRANSITION · RECURRENT_PATTERN (support-scoped)

Forbidden (never emitted): RISE_AND_FALL, IMPERIAL_CYCLE, COLLAPSE_PATTERN,
CONQUEST_CYCLE, REVOLUTIONARY_CYCLE, GOLDEN_AGE, DECLINE_PHASE.

## Gates implemented

- **P1 Eligible gate (fail closed)**: pair-derived TemporalChange facts only
  (APPEARANCE/OBSERVATION_END excluded from transitions); events only
  VALIDATED/PROBABLE with provenance; relationships asserted/derived valid,
  provenance-complete, non-causal.
- **P2 Same-time safety**: same-time items stay in unordered buckets; no
  arbitrary A→B ordering.
- **P3 Change sequences**: per polity, sorted by fromTime, with
  temporalChangeId / fromTime / toTime / confidence / noncontiguous flag.
- **P4 Runs**: REPEATED_EXPANSION / REPEATED_CONTRACTION / LONG_STABILITY at
  runLength ≥ threshold (data-driven).
- **P5 Transition matrix**: count / support / polityCount / avg confidence
  — descriptive only, never predictive.
- **P6/P7 Event sequences + recurrence**: same-time-safe buckets; RECURRENCE
  per event type (e.g. SUCCESSION ×N) with avg interval; no
  "political instability" labeling.
- **P8/P9 Relation chains**: linear predecessor/successor chains; BRANCHED
  structures kept separate (never forced linear); cycles recorded, never
  narrated.
- **P10 Mixed cross-layer**: MIXED_TRANSITION bundles raw linked fact IDs —
  no semantic label beyond the evidence bundle.
- **P11/P12 Support ≠ confidence**: support is a separate metric;
  patternConfidence ≤ min(input confidences).
- **P16 Thresholds**: run length, recurrence, global support, chain length
  — all from dataset distributions, stored in `config/pattern-engine.json`.

## Firewalls

- P14 causality/law: CAUSES, EXPLAINS, LEADS_TO, PREDICTS, RESULTS_IN,
  INEVITABLY_FOLLOWS, HISTORICAL_LAW, DECLINE, RISE_AND_FALL,
  COLLAPSE_CAUSE, ... → validator FAIL on any violation.
- P15 prediction: no next-state / future-outcome / collapse-probability
  semantics; transition frequency is descriptive statistics only.

## Outputs (`data/knowledge/patterns/`)

```text
preflight.json · eligible-inputs.json · blocked-inputs.json
change-sequences.json · run-patterns.json · transition-matrix.json
event-sequences.json · recurrence-patterns.json · relation-chains.json
mixed-patterns.json · patterns.json · stats.json · threshold-analysis.json
confidence-policy.json · validation-report.json
visual-review/report.html
```

## Usage

```bash
npx tsx scripts/run-pattern-engine.ts   # offline build
```
