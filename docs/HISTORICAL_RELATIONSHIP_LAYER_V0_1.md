# Historical Relationship Layer v0.1 (WO-K4)

Status: v0.1. Work order:
`2026-09-05() Project_Alexandria_OMP_WO-K4_Historical_Relationship_Layer_v0.1_Work_Order.md`.
Core: `src/knowledge/relationshipLayer.ts` (pure, browser-safe). Offline
build: `scripts/run-relationship-layer.ts` →
`data/knowledge/relationships/` (additive layer — Post-QA KG / WO-K2 /
WO-K3 source artifacts untouched).

## Purpose

Materialize a clean, source-grounded relationship graph over Polity, Place,
HistoricalEvent, and TemporalChange. Central rule:

> Relationship does not imply causation.

Only the canonical, non-causal vocabulary is emitted; every forbidden
causal relation fails validation.

## Canonical vocabulary (R2)

| Canonical                                                                    | Legacy alias | Direction     | Source                                       |
| ---------------------------------------------------------------------------- | ------------ | ------------- | -------------------------------------------- |
| PREDECESSOR_OF                                                               | —            | polity→polity | Wikidata P155                                |
| SUCCESSOR_OF                                                                 | —            | polity→polity | Wikidata P1366                               |
| CAPITAL_AT                                                                   | CAPITAL_OF   | polity→place  | Wikidata P36                                 |
| INVOLVES_ENTITY                                                              | —            | event→polity  | event.involvedEntities                       |
| OVERLAPS_TEMPORAL_CHANGE                                                     | —            | event→change  | WO-K3 association                            |
| PART_OF / HAS_PART / LOCATED_AT / LOCATED_IN / ASSOCIATED_WITH_* / OCCURS_AT | —            | defined       | no source support in v0.1 → not materialized |

`HAS_CAPITAL` is query-layer inverse only (no edge duplication).

## Rules enforced

- **R4 Polity↔Place**: CAPITAL_AT only for QIDs materialized as _place_
  nodes in the KG; P36 references that resolve to polity stubs or absent
  nodes are blocked (CAPITAL_TARGET_NOT_PLACE), never guessed.
- **R5 Event↔Place**: OCCURS_AT / ASSOCIATED_WITH_PLACE are NOT emitted —
  the event layer has no explicit event place; capital is never inferred as
  an event location.
- **R6 Event↔Polity**: INVOLVES_ENTITY only from source-grounded
  `involvedEntities`; temporal/geographic overlap alone never upgrades.
- **R7 Polity↔Polity**: PREDECESSOR_OF/SUCCESSOR_OF from the asserted KG
  edges; PART_OF/HAS_PART only when a source value exists (none currently).
- **R9 Derived**: only the WO-K3 event↔temporal-change associations are
  reused (deterministic, derivedFrom + derivationMethod, confidence ≤
  weakest input). No new derived relation.
- **R12 Firewall**: CAUSES / CAUSED_BY / RESULTED_IN / LED_TO / TRIGGERED /
  EXPLAINS / RESPONSIBLE_FOR / DIRECTLY_PRODUCED / HISTORICAL_REASON_FOR all
  banned (unit-tested).
- **R13 Type consistency**: per-relation endpoint node-type rules validated.
- **R14 Dedupe**: key = from|type|to|validFrom|validTo; multi-source
  duplicates aggregate provenance instead of duplicating edges.

## Outputs (`data/knowledge/relationships/`)

```text
preflight.json            R0 hashes + counts
existing-relations.json   R1 inventory (KG edges + event layer)
relation-vocabulary.json  R2 canonical vocabulary
place-audit.json          R3 audit
relationships.json        R4–R9 materialized relations
blocked-relations.json    R4/R5 blocked + unsupported
duplicate-report.json     R14
confidence-policy.json    R10
validation-report.json    R12/R13/R17 invariants
relationship-edges.json   R15 additive KG-integration artifact
stats.json                R19
query-smoke.json          R17
visual-review/report.html R18
```

## Usage

```bash
npx tsx scripts/run-relationship-layer.ts   # offline build
```
