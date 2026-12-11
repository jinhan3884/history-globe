# Source QA Policy v0.1

Normative policy for validation statuses, confidence, derivation eligibility,
and the paused Knowledge Graph work.

## Statuses

| Status      | Meaning                                                            |
| ----------- | ------------------------------------------------------------------ |
| `VALIDATED` | passed every automated check                                       |
| `PROBABLE`  | core checks pass; residual uncertainty (e.g. `probable` match)     |
| `AMBIGUOUS` | more than one entity/source interpretation is possible             |
| `CONFLICT`  | two sources contradict each other (e.g. span vs lifespan)          |
| `INVALID`   | hard format/geometry error (malformed QID, empty summary, …)       |
| `UNMATCHED` | no external entity/source match exists                             |
| `UNKNOWN`   | not enough information to judge (e.g. QID without knowledge entry) |

An entity's overall status is the worst of its five source axes (severity
order: VALIDATED < PROBABLE < UNKNOWN < UNMATCHED < AMBIGUOUS < CONFLICT <
INVALID). Confidence values are 0–1 **data-quality/matching reliability** —
never a probability of historical truth.

## Derivation eligibility gate

```text
VALIDATED          → ALLOWED
PROBABLE           → ALLOWED_WITH_WARNING
AMBIGUOUS          → BLOCKED
CONFLICT           → BLOCKED
INVALID            → BLOCKED
UNMATCHED          → BLOCKED (external-source derivation)
UNKNOWN            → BLOCKED unless explicitly supported
```

Machine-readable gate: `data/validation/derivation-eligibility.json`.
Downstream generation code MUST consume this gate, not raw statuses.

## Confidence propagation

> Derived knowledge confidence MUST NOT exceed the minimum confidence of the
> required source records: `derived confidence ≤ min(source confidences)`.

Implementation reference: `combineConfidences()` in `src/validation/types.ts`.
No derived knowledge is generated in v0.1.

## Provenance rule

Every derived or stored fact must keep source, sourceId, method, and
retrieval timestamp (schema shared with `src/kg/types.ts` Provenance).
Sourceless facts are never created.

## Relationship to Knowledge Graph v0.1 (PAUSED)

Classification of the earlier KG work (2026-09-04):

- **KEEP** — `src/kg/types.ts`, `src/kg/ontology.ts` (node/edge/provenance
  models, ID schemes, asserted/derived distinction), `src/kg/query.ts`,
  pure transforms, tests (`tests/kg*.test.ts`).
- **PAUSE** — `src/kg/builder.ts` `buildKnowledgeGraph()`,
  `scripts/build-kg.ts`, `scripts/validate-kg.ts`, `data/kg/*.json`
  artifacts. Not wired into any production path: `vite.config.ts` copies only
  `entities.json`, `years.json`, GeoJSON slices, and
  `entities-knowledge.json` into `dist/`. KG artifacts must not be consumed
  for derivation until this policy's gate is lifted.
- **REMOVE/REVERT CANDIDATE** — none found. No KG output is served in
  production, no ambiguous mapping was upgraded, no provenance-free edge
  exists (KG validator: 0 errors).

### KG resume conditions

1. Source Validation pipeline PASS.
2. Derivation eligibility generated and consumed.
3. No INVALID geometry used in derivation.
4. No AMBIGUOUS entity mapping used in derivation.
5. No unresolved CONFLICT used in derivation.
6. Provenance available for every consumed fact.
7. Manual review policy documented (this document + MANUAL_REVIEW_GUIDE_V0_1).
