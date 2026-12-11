# WO-N3 Phase 0 — Current State & Source Inventory

Generated: 2026-09-07 (audit of the actual repository, not hand-over figures)

## 1. Repository inventory (real paths + counts)

| Artifact | Path | Count | State |
|---|---|---|---|
| Entity registry | `data/entities.json` | 3,004 | 1,326 matched to QIDs; 1,159 cached Wikipedia summaries |
| KG nodes (spatial states) | `data/kg/nodes.json` | 14,957 (9,899 spatial_state) | validated post-QA |
| K2 temporal-change facts | `data/knowledge/temporal-change/temporal-change-facts.json` | 11,670 | STABLE 4,929 · APPEARANCE 2,871 · OBSERVATION_END 2,871 · MIXED 545 · CONTRACTION 273 · EXPANSION 181 |
| K3 events | `data/knowledge/events/events.json` | 1,357 | CAPITAL_CHANGE/FOUNDATION/DISSOLUTION/SUCCESSION (Wikidata-provenanced) |
| K4 relationships | `data/knowledge/relationships/relationships.json` | 2,679 | provenance-complete |
| C1 change-causes | `data/change-cause/change-causes.json` | 213 | 200 PoC changes covered; 2 PROBABLE (extract-verified), rest UNKNOWN_AFTER_RESEARCH / NOT_APPLICABLE boundary |
| C1 drivers | `data/change-cause/drivers.json` | 213 | all UNKNOWN after N1 QA demotion |
| C1 source-evidence | `data/change-cause/source-evidence.json` | 2,173 | WIKIPEDIA 2,118 (intro-summary extracts + observation context), WIKIDATA 55 (claim references, **no qualifiers/references captured**) |
| Narratives | `data/change-cause/narratives.json` | 11,670 | N2 historical voice, 0 placeholders, 0 meta-narrator hits |
| N2 classification | `data/change-cause/n2-classification.json` | 11,670 | 200 PoC: 40 HISTORICAL_TRANSITION / 160 DATASET_BOUNDARY |
| Retrieval caches | `data/change-cause/cache/wikidata/` (295), `cache/n1/` (525) | — | entity claims (labels+claims JSON) + SPARQL responses + event summaries |

UI: `src/ui/knowledgePanel.ts` (continuous Narrative→Data→Sources + Data Note + DRIVER), `src/ui/sourceViewer.ts` (internal viewer). Generator: `src/changeCause/narrative.ts`. Research: `scripts/research-n1-causes.ts` (SPARQL P710/P607 + extract check), `scripts/enrich-causes.ts` (entity claims).

## 2. Root cause: why prior narratives never consumed sources deeply

1. **Wikipedia was consumed as an intro summary only.** Every pipeline path used
   `REST /page/summary/<title>` (title + extract ≤ ~2 sentences). No History
   chapter, no sections, no subsection text was ever fetched. The 2,118
   WIKIPEDIA evidence rows are all intro-extract snippets.
2. **Wikidata was consumed as labels + selected claims (P576/P571/P1366/P1365/P31).**
   Qualifiers, references, ranks and most relevant property families (replaces,
   significant events, participant/conflict links with time qualifiers) were
   parsed only in the N1 SPARQL pass, and even there reduced to
   `"P710/P607 -> event (year)"` strings — no statement-level provenance.
3. **The narrative generator is a deterministic template** over K2 metrics +
   one-line status + cause/driver rows. It cannot synthesize interval history
   because its input never contained interval history.
4. **No workspace existed** joining the four streams; evidence was collected
   per-cause, not per-research-case with stream coverage dispositions.

## 3. What has actually been fetched vs stored-only

- Fetched: 295 entity claim documents (`wbgetentities`), 525 SPARQL/summary
  responses (N1), 1,159 intro summaries (C1), 53 slice GeoJSON parses (C1
  centroids).
- Stored-only (never read): K3/K4 full records (only counts + id joins),
  entity History chapters (never fetched), qualifiers/references on claims
  (present in cached JSON but not extracted), sitelink graphs.
- NOT_ATTEMPTED: History-section retrieval; qualifier-level Wikidata facts;
  non-English alternates.

## 4. Reconciled source-count units (comparable, per WO §1)

```text
Wikidata mapped entities                1,326 / 3,004
Wikidata retrieved entity documents     295
Wikidata relevant statements (used)     55 evidence rows (claim-level)
Wikidata relevant referenced statements 0 (qualifiers/references not extracted)
Wikidata linked event candidates        27 discovered events (events-enriched.json)
Wikipedia mapped entities               1,159 with cached summaries
Wikipedia fetched articles (intro)      1,159
Wikipedia fetched History chapters      0
Wikipedia relevant passages/events      2,118 intro-extract rows (not interval-researched)
```

## 5. Dependency diagram (research pipeline as-built)

```text
entities.json ─┐
kg/nodes.json ─┤
K2 facts ──────┼─→ scripts/build-change-cause-db.ts ─→ data/change-cause/*.json
K3 events ─────┘         │
                         ├─→ sample-poc-changes.ts ─→ poc-sample.json (200)
                         ├─→ enrich-causes.ts ─(wbgetentities+REST summary)─→ causes/drivers/evidence
                         ├─→ research-n1-causes.ts ─(SPARQL+extracts)─→ ↑ + n1-audit/coverage
                         ├─→ build-narratives.ts ─→ narratives.json + chunks + ui-bundle
                         └─→ voice/semantic gates (tests) ─→ dist
```

Missing edge (N3 target): `Wikipedia History sections → evidence pack →
authored narrative → claim verification`.
