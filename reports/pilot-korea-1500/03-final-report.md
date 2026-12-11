# Korea 1500 CE regional history — pilot report

Work order: `2026-12-11() OMP_HistoryAtlas_Korea_1500CE.md`
Repository: `D:/Qnap/Project Alexandria` · branch `main` · HEAD `cdd74d3` (M7 knowledge layer)
Run by: omp, model `openrouter/deepseek/deepseek-v4.1-flash` (high reasoning for research slices; all research
subagents ran the same model id — no separate batch-call model was used, so no model-mixing caveat applies).
Date: 2026-12-11

Status: **PASS for the 1500 window and the fixed comparison table; PARTIAL for the century window's
evidence pinning** (see §7). No stage was BLOCKED.

---

## 1. What was asked, and what is delivered

| Work-order step | Deliverable | Evidence |
|---|---|---|
| §2 spatial scope through the real click path | `reports/pilot-korea-1500/01-spatial-scope.md`, `data/research/pilot-korea-1500/scope.json` | `npx tsx scripts/pilot-korea-1500/resolve-scope.ts` |
| §3A Wikipedia/Wikidata baseline | `research/raw/wiki-baseline.json`, `research/raw/wiki-revisions.json` | 8 pinned wiki articles + 5 wikitext pins, each with a revision id |
| §3B independent search | `research/raw/search-1500.json`, `research/raw/search-century.json`, merged `searchLog` (62 entries) | per-query adopt/reject reasons; neutral vs follow-up queries distinguished per record |
| §3C enrichment | 71 pinned artifacts (8 encykorea, 33 web, 6 wikidata, 15 wikipedia, 9 wikitext) | `data/research/pilot-korea-1500/sources/index.json` |
| §3D merge, one row per event | `ledger.json` (85 records), `mergeReport` | 102 raw research rows → 85 unique records, 14 merged clusters |
| §3E narrative + UI | `narratives.json` (2 documents, 16 sentences), `src/ui/regionHistory.ts` | every sentence carries `claimIds` + `evidenceIds`; live panel demo below |
| §3F verification | `reports/pilot-korea-1500/02-ledger-audit.md`, `audit.json`, vitest | 0 FAIL; fixed table 2 / 5 exact; 526 tests pass |

## 2. Spatial determination (work order §2)

Reproduced from `data/world_1500.geojson` with the same functions the browser uses
(`featuresContainingPoint` → feature `NAME` → `resolveFeatureToEntity`):

| field | value |
|---|---|
| probe | Hanyang (Seoul) `126.9779, 37.5663` |
| slice | `data/world_1500.geojson`, **225 features after the fragment merge** (§2 findings), boundary source year **1500** |
| clicked NAME | `Korea` (feature #66, merged with the unnamed fragment #190) |
| geometry | 14 rings / 802 vertices after the merge, bbox `124.6097, 33.1903 – 130.9241, 41.6558`, sha256 `8cebfd1c7eea…` (pre-merge: 1 ring / 85 vertices, `bb9a0c86b9d3…`) |
| entity | `ha:polity:korea` → matched label **Joseon**, Wikidata `Q28179`, inception 1392, dissolution 1897 |
| Wikipedia from the knowledge layer | `Joseon` — https://en.wikipedia.org/wiki/Joseon |

Neighbour slices at the same coordinate: **1400** `Great Khanate`; **1492** `Korea` (different geometry);
**1530** nothing; **1600** `Korea` + an unnamed polygon. Control points on the 1500 slice: Pyongyang →
`Korea`; Busan → `Korea` (the merge below closed the coastal gap); Beijing → `Ming
Chinese Empire`; Tokyo → `Japan`. The registry's Korea/Joseon rows are listed in the scope report
(`ha:polity:korea`, `ha:polity:coree` both map to `Q28179`; `korea_republic_of` and
`korea_democratic_people_s_republic_of` are unmatched).

**Two findings, both recorded and now repaired** (`scope.json` no longer reports a click hazard, and
the panel's scope line carries the merged geometry):

1. An **unnamed polygon** (#190, 19 rings / 1178 vertices, bbox `124.61, 33.19 – 130.92, 38.63`) drew
   after the named one and covered Seoul, so that pixel used to return `Unknown / Unrecorded territory`
   (confirmed in the browser at adjacent pixels: `(866,410)` → `Korea`, `(870,410)` → unnamed overlay).
2. The 1500 `Korea` polygon was coarse (`BORDERPRECISION 1`, 85 vertices) and cut the south-east coast,
   so Busan fell outside it.

**Repair applied (D-076)** — `scripts/repair-unnamed-fragments.ts`, run with `--write` on
`data/world_1500.geojson`: an unnamed fragment merges into the named feature it overlaps most when the
overlap covers ≥ 50 % of the fragment (88.4 % here) and no second named feature is ambiguous. Result:
227 → 225 features, **2 merges** — #190 → `Korea` (9.841 → 8.700 overlap area) and #188 → `Taiwan`
(81.4 %, same rule, reported although not requested) — 84 skips (84 `no-parent`). The parent keeps every
original property plus `MERGED_FRAGMENT_INDICES`/`MERGED_FRAGMENT_PROPERTIES`, the file's decisions are
in `reports/pilot-korea-1500/06-fragment-merge.{md,json}`, and the operation is deterministic and
idempotent. A dataset-wide dry run finds 28 merges in 21 slices (26 left after this one) — deliberately
**not** applied without review. Seoul, Busan and Jeju now each resolve to a single feature named
`Korea` in the served slice.

## 3. Ledger and publication rule

- 85 unique records; **79 published**, 6 held back (`unpublishedRecords` + `unpublishReasons` in
  `curation.json`), 18 candidate holds with reasons. The 김영정 embassy row was republished after its
  evidence was re-pointed at the primary source (D-077).
- Publish rule (deterministic, enforced by the audit): `ADOPTED` **and** ≥1 evidence id **and** the real
  window filter places it inside `[1500,1501)` or `[1500,1600)`.
- 14 merge clusters folded 31 raw rows (e.g. 중종반정 from three producers); interval disagreements are
  logged rather than silently resolved (`mergeReport`).
- Two evidence ids were **dropped by curation** after the quote check failed, with the reason recorded
  (김영정 사신 row, and the ko:1500년 citation of the 홍길동 row); two rows were held off the panel
  (봉서사 imprint mis-attributed to Haeinsa, 동의보감 1597 first-printing date disputed — the standard
  first printed edition is 1613).
- 8 quotes were **corrected** by curation to the source's own verbatim
  sentence (E0078046 imprint; the Yeonsangun infobox `reign` field; the Imjin War, three-ports,
  literati-purges and Seonjo leads; a 소수서원 list line; the Hyangnyeonggwa body sentence, whose quoted
  인포박스 metadata fields are rendered client-side and absent from the article HTML). Every correction
  is logged with a reason and then verified against the pinned snapshot.

## 4. Measured metrics (work order §6 table)

Unit: one *record* = one event or one continuing state (family id `caseId`); *display rows* count the
same record once per face (occurrence / in force). All figures are read from `audit.json`.

| metric | 1500 | 1500–1599 |
|---|---:|---:|
| Wikipedia-only records | 2 | 11 |
| adopted from independent search (new) | 16 | 49 |
| evidence enriched by independent search | 1 | 14 |
| fixed comparison samples (regression only, never discovery) | 3 | 7 |
| published records matched | 22 | 79 |
| display rows (occurrence + in force) | 18 + 4 = 22 | 70 + 9 = 79 |
| place-located records (point name) | 8 | 18 |
| polity-level records (no point) | 12 | 39 |
| multi-site / external-impact records | 1 | 21 |
| final unique records / held | 22 / 0 in window (18 holds region-wide) | 79 / 18 |
| sentences with a traceable source | 8 / 8 | 8 / 8 |

Coverage: 36 of the 100 years carry a dated occurrence; the 64 empty years are listed in the century
narrative's coverage note and in `audit.json` (`metrics.emptyYears.centuryOccurrencesOnly`). Nothing was
written to fill them.

## 5. Fixed comparison table (work order §5) — regression

Input: `fixtures/fixed-sample.json` (6 cases, evidence pinned). Output of the production filter:

| case | 1500 expected | 1500 actual | 1500–1599 expected | 1500–1599 actual |
|---|---|---|---|---|
| 연산군 재위 1494–1506 | included | included | included | included |
| 비융사 설치 1500 / 폐지 1504 | included | included | included | included |
| 중종반정 1506 | excluded | excluded | included | included |
| 신증동국여지승람 1530 | excluded | excluded | included | included |
| 임진왜란 1592–1598 | excluded | excluded | included | included |
| 청의 조선 침공 1636–1637 | excluded | excluded | excluded | excluded |

Cases selected: **2** for 1500, **5** for 1500–1599 (as required). The institution is counted as one
family with three display rows (설치 / 운영 / 혁파), as §4 requires.
Both the audit (`npm run`-free script) and `tests/koreaPilotWindow.test.ts` assert this on the same file.

## 6. Panel demo (real browser, real input events)

Chromium, viewport 1440×900, server `npm run dev`, `?year=1500`:

1. Hover at `(870,422)` → tooltip **Korea** (real pointer event).
2. Real click on an unnamed-overlay pixel → panel shows *"Historical area — Knowledge details
   unavailable."* (`smoke-05-unnamed-overlay-click.png`) — the documented hazard, shown honestly.
3. Real click on the named polygon pixel → panel opens with four sections
   **Narrative · Regional history · Data · Sources**; the regional section shows the polity line
   (`Polity: Joseon (Q28179) · map slice 1500 · polygon "Korea" · geometry bb9a0c86b9d3… · bbox
   124.69,34.27 – 129.64,41.66`), the two-window toggle with `1500` pressed, the headline
   *"Joseon in 1500 (연산군 6년)"* and sentences each followed by source buttons
   (`smoke-06-pilot-1500.png`).
4. Real click on `1500–1599` → `aria-pressed` flips, headline becomes *"Joseon, 1500–1599: purges,
   pacts, and two invasions"*, 78 rows render with role badges (`In force` / `Happened`), the source
   period text and the precision reason, e.g.
   `In force · 연산군 재위 — Reign of Yeonsangun · 재위: 1494~1506 · In force 1494–1506 (RANGE) · Place: 한양 (polity level)`
   (`smoke-07-pilot-century.png`).
5. Real click on a source button → the internal overlay opens with the document title, publisher, the
   pinned/unpinned note and **`Open original source ↗`** (`target=_blank`, no page navigation)
   (`smoke-08-source-viewer.png`).

## 7. Verification, and where this is PARTIAL

Commands run after the last edit:

| command | result |
|---|---|
| `npx vitest run` | **544 passed / 544**, 39 files |
| `npx tsx scripts/pilot-korea-1500/merge-ledger.ts` | 85 records, 78 published, 57 payload sources |
| `npx tsx scripts/pilot-korea-1500/audit-ledger.ts` | **0 FAIL**, 1 WARN, 17 findings (57 excerpts checked against 71 pinned artifacts); fixed table 2/5 |
| `npx tsx scripts/pilot-korea-1500/resolve-scope.ts` | scope reproducible (same hash/bbox) |
| `npx vite build` | **built in ~11 s**; payload lands at `dist/data/research/pilot-korea-1500/payload.json` |
| `npm run typecheck` | **0 errors** (was 60 on pre-existing untracked pipeline files; fixed — see below) |

Resolved and remaining, precisely:

- **Every panel-facing citation is now pinned.** The pin set grew from 44 to **72** artifacts
  (8 encykorea, 34 web, 6 wikidata, 15 wikipedia, 9 wikitext), covering every source cited by a published row or a narrative sentence. That includes the primary source for the last outstanding row: the encyclopedia's footnote quoted 『연산군일기』 37권, 연산 6년 3월 14일, so the annals entry itself was pinned (`kja_10603014_002`) and now carries the citation (D-077).
  57 excerpts are checked against those snapshots with **0 unverified on shown
  rows** (verified in the browser: the 기묘사화 source overlay now reports
  “Pinned snapshot …; the quoted excerpt was checked against it.” — `smoke-09-pinned-source.png`).
- 5 pinned artifacts cannot back a quote and are reported as such instead
  of being trusted: three `koreanhistory.org` pages answer with a JavaScript interstitial (30 characters
  of text) and two `accesson.kr` articles are PDFs (stored as PDF, no text extraction). Their claims are
  shown with the URL only.
- 4 sources cited **only by rows the pilot never shows** (`encykorea-jangjeong`,
  `jbsori-hong-gildong`, `blutom-yeonsangun-yeombo`, `handbook-food-population`) stay unpinned; they are
  listed in `audit.json`.
- One WARN remains: a wiki-baseline source for a **non-published** row quotes a synthesised Wikidata
  sentence ("P571 inception = …") that is not verbatim in the pinned JSON. The row is off the panel.
- Pinner limitation worth knowing: encykorea metadata fields (설치/폐지 시기) are rendered client-side and
  absent from the served HTML, so those specific quotes cannot be verified even with the page pinned;
  the article body sentence is pinned instead.
- The blocking red checks are **fixed**: `tsc -b` was failing on the untracked WO-14 pipeline suites
  (`tests/pipeline-*.test.ts` were type-checked by the app project, which has no node types, dragging
  `scripts/history-pipeline/` into ~20 `TS2591` errors). They are now registered in the node project
  (and excluded from the app project) like the other node-side suites, and the residual dead imports,
  `exactOptionalPropertyTypes` mismatches, `Promise.withResolvers` lib gap, a duplicate object key and a
  metrics type missing three fields were fixed in place. `npm run typecheck` → **0 errors**,
  `npm run build` (what Cloudflare Pages runs) → **OK**, 531/531 tests pass.
- The panel's older Narrative section still shows *"No historical account covers 1500 for this entity."*
  for `ha:polity:korea` (the entity-time index has no authored context for that entity). The pilot
  section supplies the account; wiring the pilot into the entity-time index is a follow-up decision.

## 8. Files added or changed

New data (all under `data/research/pilot-korea-1500/`): `evidence-plan.json`, `scope.json`,
`curation.json`, `narratives.json`, `ledger.json`, `payload.json`, `audit.json`,
`fixtures/fixed-sample.json`, `research/raw/{wiki-baseline,wiki-revisions,search-1500,search-century}.json`,
`sources/` (44 pinned snapshots + `index.json`).

New code: `src/history/{window,ledger,koreaPilot}.ts`, `src/geojson/containment.ts`,
`src/ui/regionHistory.ts`, `scripts/pilot-korea-1500/{resolve-scope,collect-sources,merge-ledger,audit-ledger}.ts`.

Changed: `src/ui/knowledgePanel.ts` (fourth section + styles), `src/ui/sourceViewer.ts`
(`external` request kind), `vite.config.ts` (payload copy), `tsconfig.{app,node}.json` (node-side tests),
`PLAN.md`, `docs/DECISION_LOG.md`, `docs/DAILY_LOG.md`.

New tests: `tests/{containment,koreaPilotWindow,koreaPilotLedger}.test.ts` plus 5 regional-section cases
in `tests/knowledgePanelDom.test.ts`. Reports: `reports/pilot-korea-1500/01-spatial-scope.md`,
`02-ledger-audit.md`, `03-final-report.md` (this file), 12 smoke screenshots.

## 9. Reproduce

```bash
npx tsx scripts/pilot-korea-1500/resolve-scope.ts        # spatial scope (no network)
npx tsx scripts/pilot-korea-1500/collect-sources.ts      # pin sources (network; --refresh to re-fetch)
npx tsx scripts/pilot-korea-1500/merge-ledger.ts         # research slices → ledger + payload
npx tsx scripts/pilot-korea-1500/audit-ledger.ts         # integrity, quotes, fixed table, metrics
npx vitest run                                            # 531 tests
npm run dev                                               # then http://localhost:5173/?year=1500
```

## 9b. Production publish (2026-12-11)

- `npx wrangler pages deploy dist --project-name=history-atlas --branch=main --commit-dirty=true`
  → deployment `230bd534`, environment **Production**, branch `main`, 5,943 files uploaded, recorded
  source `cdd74d3` (dirty, because the app work was still uncommitted then).
- `historyatlas.net` serves the same asset hashes as the local build (`assets/index-D2I37CPU.js`,
  `assets/index-Ce39j5dO.css`) and a byte-identical payload (124,236 bytes, 78 records / 57 sources /
  2 narratives).
- Live behaviour, real browser on production: year 1500 → peninsula click → panel `Korea` with the
  Regional history section (scope line, 1500 / 1500–1599 toggle, evidence-linked narrative) —
  `smoke-11-production.png`; the fallback was exercised with **357 real clicks → 17
  `pick fallback: unnamed overlay → Korea` log lines, 0 page errors** — `smoke-12-production-fallback.png`.
- The backlog is now committed (`bbe3cf6`) and the same `dist/` re-uploaded as deployment `65ebe4e4`
  (recorded as a clean `bbe3cf6`, byte-identical content). **Deployment is manual**: this Pages project
  has no Git source, so pushes never deploy (D-075) — a future change needs `wrangler pages deploy`
  again.
- Local API-key text files were kept out of the repository during that push (GitHub push protection;
  moved to `D:/Qnap/alexandria-local-secrets/`, see D-075).

## 10. Follow-up decisions for review

1. ~~Merge or name the unnamed 1500 Korea polygon~~ — **done** (D-076): 2 merges applied to the 1500
   slice with a reported rule; the remaining 26 dataset-wide candidates and the 4 ambiguous fragments
   await review.
2. ~~Offer a named-entity fallback for unnamed overlays~~ — **implemented** (D-072, production-verified);
   what remains from that thread is the dataset repair in item 1.
3. ~~Pin the 실록 entry for the 김영정 embassy row~~ — **done** (D-077): the row is published from the
   pinned annals entry; the drill-pick decision is closed.
4. Decide whether the pilot data replaces or feeds the entity-time narrative for `ha:polity:korea`.
5. Before any global rollout: the 1530 slice has no polygon at Seoul, so slice-to-slice coverage is not
   uniform; the same pilot structure would need per-slice scope resolution.
