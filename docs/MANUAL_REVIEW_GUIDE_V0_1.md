# Manual Review Guide v0.1

How to work through `data/validation/manual-review-queue.json` and
`data/validation/sampling-qa.json`.

## Queue item shape

```json
{
  "entity_id": "ha:polity:example",
  "source": "wikidata | wikipedia | polygon | temporal | cross_source",
  "issue_type": "issue code",
  "current_value": "…",
  "conflicting_value": "…",
  "reason": "human-readable message",
  "suggested_review_action": "review-match | review-dates | review-geometry | review-wikipedia | manual-review"
}
```

Items enter the queue when an entity's overall status is AMBIGUOUS, CONFLICT,
INVALID, UNMATCHED, or PROBABLE with confidence < 0.7.

## Issue code cheat sheet

| Code                                                     | Axis         | Typical correct action                                                                                                                                        |
| -------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ambiguous_match`                                        | wikidata     | Inspect `candidates` in `data/entities.json`; disambiguate via `data/entity-overrides.json`                                                                   |
| `confirmed_without_type_signal`                          | wikidata     | Verify the mapping manually; override or downgrade                                                                                                            |
| `malformed_qid` / `missing_label`                        | wikidata     | Fix QID via override file                                                                                                                                     |
| `inception_after_dissolution`                            | wikidata     | Check Wikidata P571/P576; report upstream if wrong                                                                                                            |
| `self_reference_claim`                                   | wikidata     | Check P155/P1366 on Wikidata                                                                                                                                  |
| `pred_succ_overlap`                                      | wikidata     | Often legitimate (successor-of-predecessor chains); review                                                                                                    |
| `duplicate_claims`                                       | wikidata     | Deduplicate claim on Wikidata side                                                                                                                            |
| `summary_empty` / `malformed_url`                        | wikipedia    | Re-run `npx tsx scripts/build-knowledge.ts` (cache refresh)                                                                                                   |
| `possible_disambiguation`                                | wikipedia    | Confirm the sitelink points at the concept, not the disambig page                                                                                             |
| `title_entity_implausibility`                            | wikipedia    | Compare title vs concept; may be a legitimate naming difference                                                                                               |
| `possible_self_intersection`                             | polygon      | Inspect geometry; heuristic — duplicates/degenerate vertices likely; NEVER hand-edit `data/world_*.geojson` (fix upstream raw data + rerun `prepare-data.ts`) |
| `sliver_area` / `sliver_bbox`                            | polygon      | Inspect; tiny artifacts usually safe to ignore for rendering                                                                                                  |
| `extreme_coordinate_jump`                                | polygon      | Check for dateline/antimeridian crossings before flagging                                                                                                     |
| `polygon_before_inception` / `polygon_after_dissolution` | temporal     | Compare dataset slice year vs Wikidata lifespan; dataset inheritance of territory is common — decide per case                                                 |
| `name_label_divergence`                                  | cross_source | Dataset names often differ from modern Wikidata labels; confirm identity, not spelling                                                                        |
| `sitelink_redirect` / `sitelink_page_mismatch`           | cross_source | Verify canonical page is the right concept                                                                                                                    |

## Correction path

- Entity mapping fixes → `data/entity-overrides.json` (overrides always win),
  then re-run `match-wikidata.ts` / `build-knowledge.ts`.
- Polygon defects → fix in the upstream raw dataset (`data/raw/`), re-run
  `scripts/prepare-data.ts`. The normalized files are regenerated, never
  hand-edited.
- Re-run `npm run validate:sources` after any fix; statuses update
  deterministically.

## Sampling QA

`data/validation/sampling-qa.json` holds three deterministic samples
(FNV-1a keyed, stable across runs):

- **random** — up to 100 entities, unbiased (hash bucket).
- **critical** — top 100 by polygon feature count.
- **flagged** — up to 100 entities with non-VALIDATED overall status.

Rules:

- Sampling lists are review aids only. Checking them does NOT make the
  automatic validation "manually verified" — never record manual sign-off
  that did not happen.
- Record findings in the entity override file or upstream dataset, then
  re-run the pipeline.
