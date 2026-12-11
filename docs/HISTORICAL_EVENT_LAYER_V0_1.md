# Historical Event Layer v0.1 (WO-K3)

Status: v0.1. Work order:
`2026-09-05() Project_Alexandria_OMP_WO-K3_Historical_Event_Layer_v0.1_Work_Order.md`.
Core: `src/knowledge/eventLayer.ts` (pure, browser-safe). Offline build:
`scripts/run-event-layer.ts` → `data/knowledge/events/`.

## Purpose

Normalize **source-grounded** historical events from the existing source
layer and connect them to WO-K2 temporal changes. Central rule:

> Temporal co-occurrence is not causation.

Only `OVERLAPS_TEMPORAL_CHANGE` / `ASSOCIATED_WITH_TEMPORAL_CHANGE`
relations are ever emitted; CAUSES/CAUSED_BY/RESULTED_IN/LED_TO/TRIGGERED/
EXPLAINS fail validation.

## Source priority (E1)

1. Wikidata-derived facts (inception/dissolution, predecessor/successor,
   capital) from `data/knowledge/entities-knowledge.json`
2. History Atlas entity registry statuses
3. Post-QA KG + WO-K2 temporal-change facts

No scraping, no LLM events, no fabricated claims.

## Event model (E2–E5)

- History Atlas internal IDs (`ha:event:<10-hex>`, deterministic FNV-1a of
  the merge key — **never** Wikidata QID as primary key)
- `factType = asserted`, provenance 100%
- Temporal precision preserved (v0.1: YEAR, from era-string dates); coarse
  precision never promoted to exact dates
- Entity linking: CONFIRMED → allowed; PROBABLE → explicit status/
  confidence/provenance; AMBIGUOUS/UNMATCHED external association blocked
- Merge: identical merge key (QID+type+time, or deterministic
  label+time+entity) merges; name similarity alone never merges

## Safety gates

- E11: APPEARANCE ≠ FOUNDATION and OBSERVATION_END ≠ DISSOLUTION — FOUNDATION
  /DISSOLUTION events only from the entity's own inception/dissolution
  Wikidata dates, never from the temporal-change boundary types.
- E12: SUCCESSION events only when the entity has a dated dissolution and a
  linked predecessor/successor reference — never from a bare
  PREDECESSOR_OF/SUCCESSOR_OF edge.

## Association (E6–E8, E13)

Association requires temporal overlap (precision-padded window) AND entity
overlap (event polity = change polity); place overlap optional (v0.1 not
materialized). Explainable score, no ML:

```text
associationScore = temporalScore × entityScore × placeScore(optional)
                 × sourceConfidence × precisionPenalty
confidence = min(eventConfidence, changeConfidence, associationScore)
```

Precision penalties: DAY 1.0 · MONTH 0.98 · YEAR 0.95 · DECADE 0.85 ·
CENTURY 0.75 · UNKNOWN 0.5. Padding years: YEAR 5 · DECADE 15 · CENTURY 50 ·
UNKNOWN 100.

## Outputs (`data/knowledge/events/`)

```text
k2-closeout.json          E0 authoritative WO-K2 counts + discrepancy resolution
event-candidates.json     E1 source-grounded candidates
events.json               E2/E3 normalized events (HA IDs, asserted)
event-edges.json          E15 INVOLVES_ENTITY + association edges
event-change-associations.json  E6–E8 derived associations
blocked-events.json       E5/E12 blocked candidates
validation-report.json    E17 invariants (causal firewall etc.)
confidence-policy.json    E13 model + penalties
query-smoke.json          E18 results
stats.json                E19 performance
visual-review/report.html E16 representative cases
```

## Validation invariants (E17)

```text
No causal edge exists
No ambiguous/unmatched external association
No blocked temporal change used
No association without temporal/entity evidence
No association confidence > input confidence
No event without provenance
No association without derivedFrom
No APPEARANCE→FOUNDATION / OBSERVATION_END→DISSOLUTION auto-conversion
```

## Usage

```bash
npx tsx scripts/run-event-layer.ts   # offline build
```
