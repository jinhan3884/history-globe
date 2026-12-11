# Korea 1500 CE — ledger audit (WO §3F / §6)

Generated 2026-12-11T04:50:17.290Z by `npx tsx scripts/pilot-korea-1500/audit-ledger.ts`.

Region: **Joseon** (`ha:polity:korea`, Q28179) — polygon `Korea`, boundary year 1500, geometry `bb9a0c86b9d3076c…`.

**0 FAIL / 1 WARN** out of 17 findings.

## Metrics (measured, not estimated)

| metric | 1500 | 1500–1599 |
|---|---:|---:|
| published records matched | 21 | 78 |
| display rows (occurrence + ongoing state) | 17 + 4 = 21 | 69 + 9 = 78 |
| Wikipedia-only records | 2 | 11 |
| adopted from independent search (new) | 16 | 49 |
| evidence enriched by independent search | 1 | 14 |
| fixed comparison samples (regression only) | 3 | 7 |
| place-located records (point name) | 8 | 18 |
| polity-level records (no point) | 12 | 39 |
| multi-site / external-impact records | 1 | 21 |

Ledger totals: 85 records, 78 published, 31 raw rows folded into 14 merged clusters, 18 held candidates.

Narratives: 2 documents, 16/16 sentences with at least one resolvable evidence link.

Payload served to the panel: 78 records, 57 sources.

Excerpt pinning: 57 excerpts checked against pinned snapshots — 0 unverified quote(s) on panel-facing rows/sentences, 1 on unpublished rows, 4 source(s) with no local snapshot (URL + excerpt only), 5 pinned artifact(s) without extractable text (PDF).

## Empty years in the published record

- Year window 1500: covered by at least one record.
- Century window: 0 of 100 years carry no published record — —.

These gaps are reported, never filled with inferred narrative.

## Fixed comparison table (work order §5)

| case | 1500 expected | 1500 actual | 1500–1599 expected | 1500–1599 actual |
|---|---|---|---|---|
| yeonsangun-reign | included | included | included | included |
| biyungsa-office | included | included | included | included |
| jungjong-coup-1506 | excluded | excluded | included | included |
| sinjeung-donggukyeojiseungnam-1530 | excluded | excluded | included | included |
| imjin-war-1592-1598 | excluded | excluded | included | included |
| manchu-invasion-1636-1637 | excluded | excluded | excluded | excluded |

Cases selected: **2** for 1500 (expected 2), **5** for 1500–1599 (expected 5) — PASS.

## Findings

- **INFO** `record identity` — 85 records, 85 distinct ids
- **INFO** `evidence resolves` — every evidence id resolves (66 sources in the ledger)
- **INFO** `publish rule` — 78 published rows, 0 violations
- **INFO** `fixed comparison table counts` — 1500 window selects 2 of 6 cases (expected 2); 1500–1599 selects 5 (expected 5)
- **INFO** `curated evidence drop` — kv:evt:gim-yeongjeong-ming-envoy: src:encykorea-gim-yeongjeong removed — The cited encyclopedia article does not contain the quoted embassy sentence (no 정조사 string in the pinned snapshot).
- **INFO** `curated evidence drop` — kv:evt:hong-gildong-captured: src:kowiki-1500 removed — ko:1500년 article text (plaintext and wikitext) contains no 홍길동 sentence; the 실록 entry stays as evidence.
- **INFO** `curated excerpt fix` — src:encykorea-hyeonsu-jeseung-beopsu: research snippet replaced for checking — Research snippet reworded the imprint date; replaced with the article's own sentence (verified verbatim in the pinned snapshot).
- **INFO** `curated excerpt fix` — src:enwiki-yeonsangun-reign: research snippet replaced for checking — Research quote compressed two infobox fields; replaced with the verbatim reign field from the pinned wikitext.
- **INFO** `curated excerpt fix` — src:enwiki-three-ports: research snippet replaced for checking — Research snippet dropped the Korean/Japanese parentheticals; replaced with the article sentence verbatim.
- **INFO** `curated excerpt fix` — src:enwiki-literati-purges: research snippet replaced for checking — Research snippet paraphrased the purge summary; replaced with the article sentence verbatim.
- **INFO** `curated excerpt fix` — src:enwiki-imjin-war: research snippet replaced for checking — Research snippet abridged the lead sentence; replaced with the article sentence verbatim.
- **INFO** `curated excerpt fix` — src:encykorea-hyangnyeonggwa: research snippet replaced for checking — The quoted 제정/시행/폐지 metadata fields are rendered client-side and absent from the article HTML; replaced with the article body sentence that states the same facts.
- **INFO** `curated excerpt fix` — src:yeongju-sosu: research snippet replaced for checking — Research snippet carried a list bullet marker; replaced with the page line verbatim.
- **INFO** `curated excerpt fix` — src:enwiki-seonjo: research snippet replaced for checking — Research snippet reworded the accession sentence; replaced with the article sentence verbatim (plaintext snapshot).
- **WARN** `excerpt in pinned snapshot (row not published)` — src:cache-wikidata-q28179 (RWikiBaseline): 1/1 quoted segment(s) not found; first missing "P571inception=+1392-08-05T00:00:00Z(calendarmodelQ1985786);P576dissolved=+1897-10-12T00:00"
- **INFO** `excerpt pinning` — 57 excerpts checked against pinned snapshots: 0 unverified on shown rows/wording, 1 on unpublished rows, 4 source(s) unpinned
- **INFO** `binary snapshots` — 5 pinned artifact(s) hold no extractable text (src:khs-1575, src:khs-1583, src:khs-seonjo, src:kj-hyujeong, src:kj-munjeong); their excerpts are counted as not text-verifiable

## Merge log

- merged 3 rows into kv:fix:yeonsangun-reign-1494-1506 (key merge:yeonsangun-reign): kv:evt:yeonsangun-reign, kv:evt:yeonsangun-reign-1500, kv:fix:yeonsangun-reign-1494-1506
- interval disagreement on kv:fix:yeonsangun-reign-1494-1506: sources give 1500–1500 (YEAR); 1495–1506 (RANGE); 1494–1506 (RANGE); canonical interval kept, wording preserved in sourcePeriodText
- merged 2 rows into kv:evt:gapja-sahwa-1504 (key OCCURRENCE|1504|null|갑자사화): kv:evt:gapja-sahwa-1504, kv:evt:gapja-sahwa-1504
- merged 3 rows into kv:fix:jungjong-coup-1506 (key merge:jungjong-coup): kv:evt:jungjong-banjeong-1506, kv:evt:jungjong-coup-1506, kv:fix:jungjong-coup-1506
- merged 2 rows into kv:evt:gimyo-sahwa-1519 (key OCCURRENCE|1519|null|기묘사화): kv:evt:gimyo-sahwa-1519, kv:evt:gimyo-sahwa-1519
- interval disagreement on kv:evt:gimyo-sahwa-1519: sources give 1519 (MONTH); 1519 (YEAR); canonical interval kept, wording preserved in sourcePeriodText
- merged 2 rows into kv:evt:eulsa-sahwa-1545 (key OCCURRENCE|1545|null|을사사화): kv:evt:eulsa-sahwa-1545, kv:evt:eulsa-sahwa-1545
- merged 2 rows into kv:evt:eulmyo-waebyeon-1555 (key OCCURRENCE|1555|null|을묘왜변): kv:evt:eulmyo-waebyeon-1555, kv:evt:eulmyo-waebyeon-1555
- merged 2 rows into kv:evt:munjeong-death-1565 (key merge:munjeong-death): kv:evt:munjeong-death-1565, kv:evt:munjeong-death-1565
- merged 2 rows into kv:evt:seonjo-accession-1567 (key OCCURRENCE|1567|null|선조즉위): kv:evt:seonjo-accession-1567, kv:evt:seonjo-accession-1567
- interval disagreement on kv:evt:seonjo-accession-1567: sources give 1567 (MONTH); 1567 (YEAR); canonical interval kept, wording preserved in sourcePeriodText
- merged 2 rows into kv:evt:dongseo-bundang-1575 (key merge:east-west-split): kv:evt:dongseo-bundang-1575, kv:evt:east-west-split-1575
- merged 2 rows into kv:evt:gichuk-oksa-1589 (key OCCURRENCE|1589|null|기축옥사): kv:evt:gichuk-oksa-1589, kv:evt:jeong-yeolip-1589
- interval disagreement on kv:evt:gichuk-oksa-1589: sources give 1589 (MONTH); 1589 (YEAR); canonical interval kept, wording preserved in sourcePeriodText
- merged 3 rows into kv:evt:imjin-war-1592 (key merge:imjin-war): kv:evt:imjin-war-1592-1598, kv:evt:imjin-war-1592, kv:fix:imjin-war-1592-1598
- merged 2 rows into kv:evt:hunryeondogam-1593 (key merge:hunryeondogam): kv:evt:hunryeondogam-1593, kv:evt:hunyyeondogam-1594
- interval disagreement on kv:evt:hunryeondogam-1593: sources give 1593 (APPROX_YEAR); 1594 (YEAR); canonical interval kept, wording preserved in sourcePeriodText
- merged 2 rows into kv:evt:jeongyu-jeran-1597 (key OCCURRENCE|1597|null|정유재란): kv:evt:jeongyu-war-1597, kv:evt:jeongyu-jeran-1597
- merged 2 rows into kv:evt:noryang-1598 (key merge:noryang): kv:evt:noryang-1598, kv:evt:noryang-1598
- interval disagreement on kv:evt:noryang-1598: sources give 1598 (YEAR); 1598 (DAY); canonical interval kept, wording preserved in sourcePeriodText
- evidence dropped from kv:evt:gim-yeongjeong-ming-envoy: src:encykorea-gim-yeongjeong — The cited encyclopedia article does not contain the quoted embassy sentence (no 정조사 string in the pinned snapshot).
- evidence dropped from kv:evt:hong-gildong-captured: src:kowiki-1500 — ko:1500년 article text (plaintext and wikitext) contains no 홍길동 sentence; the 실록 entry stays as evidence.
- held off the panel: kv:evt:haeinsa-tripitaka-printed — Only evidence (E0078046) documents the 봉서사 imprint, not a Haeinsa printing; kept off the panel until a Haeinsa-specific source is pinned.
- held off the panel: kv:evt:gim-yeongjeong-ming-envoy — Evidence dropped: the cited article does not contain the quoted sentence; the 실록 entry for the embassy still needs pinning.
- held off the panel: kv:evt:donguibogam-1597 — Wikipedia dates a first printing to 1597 (reprint 1608); standard scholarship places the first printed edition in 1613, so the row stays off the panel until a reference work is pinned.
