# Source Data Validation & Quality Gate v0.1

Status: v0.1. Work order: `Project_Alexandria_OMP_Source_Data_Validation_Quality_Gate_v0.1_Work_Order.md`.

## Purpose

Machine-detectable defect detection across the three source layers — historical
polygons, Wikidata, Wikipedia — plus cross-source consistency. It is **not**
an automated judge of historical truth. Output: validation statuses,
confidence (data quality, not truth probability), derivation eligibility, a
manual review queue, and sampling QA lists.

## Pipeline

```bash
npm run validate:sources   # tsx scripts/validate-sources.ts
```

Fully offline; consumes only existing artifacts and never modifies source data.

| Module                          | Consumes                                  | Checks                                                                                                                                                                                                                                                                              |
| ------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/validation/wikidata.ts`    | `data/entities.json`, `data/knowledge/*`  | QID format, label presence, name-only-confirmation block (type signal or manual override required), inception ≤ dissolution, malformed dates, duplicate/self/overlapping P155·P1366 claims                                                                                          |
| `src/validation/wikipedia.ts`   | `data/knowledge/entities-knowledge.json`  | summary non-empty/≤800, language, canonical URL shape, title↔URL consistency, sitelink redirect, disambiguation heuristics, title/entity plausibility                                                                                                                               |
| `src/validation/polygons.ts`    | `data/world_*.geojson` (read-only)        | geometry type, empty geometry, coordinate ranges, ring closure, malformed positions, extreme jumps (>90°), shoelace-area slivers, bbox slivers, exact duplicate geometries, bounded self-intersection detection (polygon-clipping union, ≤3,000 vertices/feature), high part counts |
| `src/validation/temporal.ts`    | registry, knowledge, feature→entity years | duplicate time slices, entity span inversion, suspicious >2,000-year slice gaps, dataset span vs Wikidata lifespan (±150 y tolerance)                                                                                                                                               |
| `src/validation/crossSource.ts` | registry, knowledge                       | dataset NAME vs Wikidata label/alias divergence, Wikipedia title plausibility, sitelink↔page consistency, QID-without-knowledge-entry                                                                                                                                               |

Orchestration and the shared status/confidence/eligibility policy live in
`src/validation/types.ts` and `scripts/validate-sources.ts`.

## Outputs (`data/validation/`)

```text
source-validation.json        per-entity combined record (status per source + overall + eligibility)
wikidata-validation.json      counts + per-entity Wikidata record
wikipedia-validation.json     counts + per-entity Wikipedia record
polygon-validation.json       counts, per-file summary, per-feature issues, duplicate geometry groups
cross-source-validation.json  counts + per-entity record
derivation-eligibility.json   policy, counts, per-entity gate + propagated confidence
manual-review-queue.json      flagged items with review actions
sampling-qa.json              random / critical / flagged samples (deterministic)
validation-stats.json         all aggregates (CLI report mirrors this)
```

## Current dataset snapshot (2026-09-04 run)

```text
Entities: 3,004 · Polygon features: 15,998 (53 slices)
Wikidata:  VALIDATED 428 · PROBABLE 898 · AMBIGUOUS 618 · UNMATCHED 1,060 · CONFLICT/INVALID/UNKNOWN 0
Wikipedia: VALIDATED 1,078 · PROBABLE 81 · INVALID 0 · MISSING 1,845
Polygon:   VALID 12,896 · WARNING 3,102 (possible_self_intersection 3,096, sliver_area 4, geometry_op_failed 2) · INVALID 0
Temporal:  PASS 2,884 · CONFLICT 120 (dataset span outside Wikidata lifespan beyond ±150 y)
Cross:     VALIDATED 903 · PROBABLE 423 · UNKNOWN 1,678
Eligibility: ALLOWED 187 · ALLOWED_WITH_WARNING 857 · BLOCKED 1,960
Manual review queue: 4,371 items
```

## Known limitations

- `possible_self_intersection` (19% of features) is a heuristic (union
  vertex-count delta). It likely reflects duplicate/degenerate vertices and
  the known legacy polygon artifacts — review candidates, not confirmed
  topology errors. Never auto-repaired.
- Self-intersection checks skip features above 3,000 vertices (reported as
  warnings only if polygon-clipping throws).
- Wikipedia live page resolution (HTTP status, redirects) is deferred —
  offline checks use the pre-fetched summaries only.
- Wikidata geographic region vs polygon centroid cross-validation is
  deferred: no region/location field is persisted in the knowledge JSON.
- Name-divergence warnings are similarity heuristics; they never auto-fix or
  change match statuses — the manual override file remains the correction path.
