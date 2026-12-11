# 06a/06b/06c Production Batch Results

**Executed:** Full 06 normalization batch  
**Status:** ✅ **COMPLETE — 178,934 normalized facts, 0 failures**

---

## Summary

| Script | Source Files | Normalized Facts | Entity Coverage | Failures |
|---|---|---|---|---|
| 06a Wikidata | 1,303 | **168,640** | 1,300 entities | **0** |
| 06b OHM | 3,002 | **2,652** | 3,002 entities | **0** |
| 06c Wikipedia | 1,644 | **7,642** | 1,178 entities | **0** |
| **Total** | **5,949** | **178,934** | — | **0** |

---

## 06a Wikidata — 168,640 normalized facts

| Metric | Value |
|---|---|
| Sources | 1,303 Wikidata cache files |
| Source directory | `data/sources/wikidata/` |
| Entities with QID in registry | 1,326 |
| Entities with Wikidata cache | 1,303 (23 without cache = entities without Wikidata QID or missing data) |
| Output file | `data/normalized/wikidata-facts.json` (141.2 MB) |
| Normalized facts | **168,640** |
| Unique entity subjects | 1,300 |
| Fact types | `HISTORICAL_FACT`, `HISTORICAL_STATE` |
| Unique Wikidata properties | 1,613 |
| Temporal fields present | 43 facts |
| Failed entities | 0 |
| Checkpoint | `data/checkpoint/06a-wikidata-normalization.json` |

**Observation:** Every entity with a Wikidata cache was processed. ~23 entities registered with QIDs had no cache file (not collected in 03b batch). The 168,640 facts span 1,613 distinct properties.

---

## 06b OHM — 2,652 spatial facts

| Metric | Value |
|---|---|
| Cache files | 3,002 (3,004 registry − 2 invalid slug caches deleted) |
| Source directory | `data/sources/ohm/` |
| Output file | `data/normalized/ohm-facts.json` (2.0 MB) |
| Normalized facts | **2,652** |
| WITH_DATA entities | (features returned) |
| NO_DATA entities | (COMPLETE_NO_DATA, 0 features) |
| Fact types | `HISTORICAL_FACT` (park_boundary, label) |
| Failed entities | 0 |
| Checkpoint | `data/checkpoint/06b-ohm-normalization.json` |

**Observation:** All 3,002 cache files processed. Zero-result entities (COMPLETE_NO_DATA for non-QID name-based queries) treated as valid success. 0 failed.

---

## 06c Wikipedia — 7,642 extracted facts

| Metric | Value |
|---|---|
| Source files | 1,644 Wikipedia article caches |
| Source directory | `data/sources/wikipedia/` |
| Output file | `data/normalized/wikipedia-facts.json` (6.3 MB) |
| Normalized facts | **7,642** |
| Unique article subjects | 1,178 |
| Fact types | `HISTORICAL_FACT`, `HISTORICAL_PROCESS` |
| Facts with temporal hint | 6,941 (90.8%) |
| Failed articles | 0 |
| Checkpoint | `data/checkpoint/06c-wikipedia-extraction.json` |

**Observation:** Deterministic extraction produces primarily `HISTORICAL_FACT` records with `section_content` property. 90.8% of facts include temporal hints. All quality flags preserved.

---

## Resource Usage

| File | Size |
|---|---|
| `data/normalized/wikidata-facts.json` | 141.2 MB |
| `data/normalized/ohm-facts.json` | 2.0 MB |
| `data/normalized/wikipedia-facts.json` | 6.3 MB |
| **Total** | **149.5 MB** |

---

## Pipeline State

```
06a: ✅ COMPLETE — 168,640 facts (0 failures)
06b: ✅ COMPLETE — 2,652 facts (0 failures)
06c: ✅ COMPLETE — 7,642 facts (0 failures)
────────────────────────────────────
07: ⬜ NEXT — temporal normalization
08: ⬜ NEXT — timeline construction
```

No pipeline errors. Zero unprocessed source files. Ready for 07 temporal normalization.  
READY_FOR_07_TEMPORAL_NORMALIZATION: **YES**