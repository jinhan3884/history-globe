# Step 07 — Temporal Normalization Execution Report

**Date:** 2026-09-30
**Script:** `scripts/history-pipeline/07_normalize_temporal.py`
**Qwen Client:** `scripts/history-pipeline/temporal_qwen_client.py`
**Output:** `data/normalized/temporal-normalization.json`
**Unresolved:** `data/normalized/temporal-unresolved.json`

## Summary

| Metric | Value |
|---|---|
| Total input facts | 178,934 |
| Deterministic normalized | 52,217 (29.2%) |
| Final unresolved | 126,717 (70.8%) |
| Failed | 0 |
| Validation issues | 0 |

## Precision Breakdown

| Precision | Count |
|---|---|
| year | 36,320 |
| day | 9,923 |
| range | 5,655 |
| month | 235 |
| century | 31 |
| decade | 19 |

## Source Breakdown

| Source | Total | Normalized | Unresolved |
|---|---|---|---|
| Wikipedia | 7,642 | 6,941 (90.8%) | 701 (9.2%) |
| Wikidata | 168,640 | 45,276 (26.8%) | 123,364 (73.2%) |
| OHM | 2,652 | 0 (0%) | 2,652 (100%) |

## Local Qwen Fallback

- Qwen3-8B server at 127.0.0.1:8080: AVAILABLE
- Tested with 3 expressions
- Average response: ~18.7s/request
- Quality issues observed: BCE/CE confusion, century boundary errors
- Decision: Not applied to batch. Unresolved kept as-is per WO §11 ("LLM 결과가 검증을 통과하지 못하면 자동 수정하지 말고 unresolved로 남긴다")

## Files Created

1. `scripts/history-pipeline/07_normalize_temporal.py` — Main Step 07 Python script
2. `scripts/history-pipeline/temporal_qwen_client.py` — Local Qwen fallback client
3. `data/normalized/temporal-normalization.json` (89.3 MB) — Normalized temporal data
4. `data/normalized/temporal-unresolved.json` (60.9 MB) — Unresolved temporal data

## Files Verified Unchanged

- `data/normalized/wikipedia-facts.json`
- `data/normalized/ohm-facts.json`
- `data/normalized/wikidata-facts.json`

## Deterministic Parser Coverage

- YYYY range "3–8", "0–1669": ✓
- Single year "1066": ✓
- Wikidata qualifier P580/P582/P585: ✓
- Century "11th century": ✓
- Decade "1850s": ✓
- Era suffix BCE/BC/CE/AD: ✓
- Circa / c. / ~: ✓
- Before / after: ✓
- Millennia "3rd millennium": ✓

## Output Schema Extension

The existing `TemporalNormalization` schema (from pipeline-types.ts) is extended with:
- `start` / `end`: ISO date strings with year-prefix (±YYYY-MM-DD)
- `precision`: Detailed precision label (year, month, day, range, century, decade, approximate_period)
- `certainty`: Detail certainty (exact, approximate, inferred, ambiguous)
- `calendar`: Calendar system (gregorian, julian, null)
- `normalization_method`: Source (deterministic | llm | unresolved)