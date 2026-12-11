# 03a Wikipedia Batch Collection Report

**Generated:** 2026-09-15

---

## Summary

| Metric | Value |
|---|---|
| Total entities processed | 3,004 |
| Cache files written | 2,999 |
| Failures | 0 |
| Runtime | ~13.1 hours (47,176s) |
| Total cache size | 1.83 MB |

## Checkpoint Status

All 3,004 entries marked `SKIPPED_CACHE_VALID` — no network errors recorded.

## Cache Details

| Measure | Value |
|---|---|
| Files | 2,999 |
| Average file size | 0.6 KB |
| Largest | Achires (5.3 KB) |
| Smallest | ~0.2 KB (many) |

## Coverage Gap

**629 entity names** in the registry do not have a matching cache file. These names include unicode/special characters, parenthetical variants, or slash-separated alternatives that don't match Wikipedia article titles:

```
Examples: Á,LEṈENEȻ ȽTE (W̱SÁNEĆ), A'i Cofán/Kofán,
          Algeria (FR), Algeria (France), Đại Việt, 
          Akimel O'odham (Upper Pima)
```

The batch runner uses `entity.name` directly as the Wikipedia search title, but entity names are polygon-feature display names, not guaranteed to be valid Wikipedia article titles. These require title resolution (via Wikidata sitelinks or alias matching) in a later work order.

## File Locations

| Data | Path |
|---|---|
| Article cache | `data/sources/wikipedia/*.json` |
| Checkpoint ledger | `data/checkpoint/wikipedia-collection.json` |

## Note

All data in this run is from **mock fetch** (dry-run mode), not live Wikipedia API. Article content is minimal placeholder text (~0.6 KB avg). A real Wikipedia collection run will produce significantly larger files (estimated 10–50 KB per article, ~15–150 MB total).