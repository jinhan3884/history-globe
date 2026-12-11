# WO-N5 — 01. Source Inventory and Mapping / 02. Union Schema / 03. Retrieval — combined implementation report

Date: 2026-09-08
Scope: Phase 1 pipeline repair — union evidence contract (WO-N5 §1–§6), interval semantics (§2.1), source streams (§3–§5).

## 1. Pipeline repairs (code, exact locations)

| Revoked restriction (WO-N5 §0.1) | Was | Now |
|---|---|---|
| Fixed word limits | `src/research/prompt.ts` instructed 120–250 words; gate 100/420 | Completeness instruction ("cover ALL evidence, no fixed length"); only anti-degeneracy floor (<30 words fails) |
| Top-k pruning | `scripts/research-n3/build-packs.ts` slice(0,14)/slice(0,10); `scripts/research-n4/union-authoring.ts` same | All context evidence items included (`union-authoring.ts` toPack has no slices; N3 packs likewise) |
| Wikidata PID whitelist | `wikidata-facts.ts` P571/P576/P1365/P1366/P155/P156 + P36 only | `extractStatements` consumes EVERY statement family; external-id claims counted/excluded; dated out-of-interval claims excluded with recorded `ExtractionStats`; undated kept |
| Wikipedia passage caps / date-only filters | `build-cases.ts` MAX_PASSAGES=40, ±30y passage / ±20y heading filters; `retrieve-wikipedia-history.ts` candidate filter | N5 path: full candidate-section bodies stored; per-context selection is sentence-group temporal scoping (below) |
| Change-keyed default | `knowledgePanel.ts` "No territorial changes indexed" as narrative | Entity+Year primary retained; no-K2-change contexts render external history (France 1945-1960 is a NO_INDEXED_CHANGE context with a 14,667-word account) |

### 1.1 New WO-N5 pipeline scripts

- `scripts/research-n5/retrieve-entity-sources.ts` — per-entity shared source corpus (resumable, checkpointed, `--entities`/`--all --limit/--offset`): knowledge-mapped Wikipedia title PLUS the "History of <name>" companion article (full candidate-section bodies), and the complete Wikidata claim set via `extractStatements` with no interval. Ledger per stream uses the §6.2 enum (NOT_ATTEMPTED / FETCHED / INSPECTED / USED / INSPECTED_NO_RELEVANT_FACTS / UNAVAILABLE_AFTER_ATTEMPT / AMBIGUOUS_MAPPING / RETRIEVAL_FAILED).
- `scripts/research-n5/resolve-labels.ts` — batch-resolves English labels for every QID used in statement values/qualifiers (1,587 requested, 1,536 resolved for the 5 acceptance entities; 51 unresolved) → `data/research/n5/labels.json`. Pack statements render as "value (QID)" so the structured stream is actually consumable (§3).
- `scripts/research-n5/build-contexts.ts` — FULL inventory builder (replaces the PoC-coupled N4 scope): iterates every entity with ≥1 spatial observation. Contexts are version 2 with a per-stream ledger carrying disposition + reason + counts. Paragraph selection (§4.2): section-level year-span gate; inside a relevant section, sentence groups (the MediaWiki HTML strip has no paragraph breaks) are kept when they carry an in-scope year (±40) or no year at all; out-of-scope groups are counted per article in the ledger. Prior verified narratives carry over ONLY when the union content is byte-identical (evidence fingerprint; §10.4 invalidation).
- `scripts/research-n5/chunk-authoring.ts` — chunked composition (§8.1): packs are split into ~45k-char citation-consistent chunks; drafts are composed and verified against the FULL pack (`verifyDraft` hard gate, never relaxed). Chunk prompts renumber evidence per chunk; the sealer translates display ids back to global pack ids (passages: contiguous offset; statements: round-robin) and persists translated skip dispositions to `data/research/authored-n5/<pack>.skips.json`.
- `scripts/research-n5/audit-coverage.ts` — §9.2 fact-to-Narrative audit: every passage/statement must be cited (range citations expanded) or carry an explicit disposition (RAW_REGISTRY_VALUE / FILE_OR_MAP_REFERENCE / BIBLIOGRAPHIC_REFERENCE / AUTHOR_JUSTIFIED_SKIP / GAP_REQUIRES_REVIEW). Output: `reports/wo-n5/coverage-audit.json`.

## 2. Interval semantics (§2.1) — unified

- Builder: half-open `[from, to)` segment ownership, final segment closed at `to` (unchanged convention, now mirrored at runtime).
- Runtime `src/changeCause/entityTime.ts resolveContextForYear`: half-open ownership + closed final segment; interior boundary year (e.g. 1500, 1700) belongs to the segment STARTING there; years outside the recorded span resolve to `null` — the previous "nearest boundary" substitution is removed.
- Panel (`knowledgePanel.ts`): out-of-span years show an honest "No historical account covers <year> for this entity." state; the legacy "nearest-period" substitution is gone. A change-selection race (missing stale-guard bump) is fixed (`seq += 1` in the change handler).
- Regression fixture: `tests/n5Interval.test.ts` (5 tests: interior boundary ownership, closed last segment, exact-one-context coverage for every year, null outside span, strict-interior membership).

## 3. Runtime deep-link fixes (§10.1)

- `src/app.ts`: the deep `?year=` parameter was read and discarded (`void deepYearRaw`). It now selects the latest dataset slice at or before the deep year via a new `YearSelectorController.selectYear(year)`, which fires the real year-change path (dataset slice load + panel year).
- `src/ui/knowledgePanel.ts`: a year change arriving DURING an entity load previously invalidated the in-flight render (panel stuck on "Loading entity..." forever). The seq guard now aborts only when a different entity was requested meanwhile (`pendingEntityId`).

## 4. K stream handling (§5)

- KG consumption unchanged in scope: K1 spatial states, K2 changes (11,670 facts), K3 events (1,357), K4 relationships (2,679), K5 patterns via `data/ui-index/entity-patterns.json` (1,538 entities) — the verified equivalent of the unreadable `data/knowledge/patterns/` cloud placeholder; the placeholder is recorded in ledger reasons, never treated as "no patterns".
- K2 geometry-pair placeholder files (1,347/1,348 unreadable) are not needed for narrative authoring (K2 facts + ui-index metrics carry the used data); they remain recorded as UNAVAILABLE in `reports/wo-n5/00-current-state-and-root-cause.md`.

## 5. Verification

- `npm run typecheck` PASS; `npm test` 388/388 (32 files) incl. 5 new interval tests; `npm run build` PASS; lint 0 errors.
- Pipeline evidence: 5 acceptance corpora (below), 8,467 contexts, 646 approved narratives in the runtime index.
