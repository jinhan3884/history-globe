# WO-SCRIPT-11 — 03b Wikidata Collector Finalization

**STATUS: PASS** — 03b ready for laptop batch execution

---

## 1. Changes to `03b_collect_wikidata.ts`

| Change | Detail |
|---|---|
| `SCHEMA_VERSION` | Added `= 2` |
| `COLLECTOR_VERSION` | Added `= '03b-v1.0'` |
| `User-Agent` header | Added to `fetchWikidataEntity` and `fetchEntityData` |
| `CacheEntry` interface | Added `schemaVersion`, `collectorVersion` fields |
| `validCacheEntry()` | **New** — validates version + revision match before accepting cache |
| `writeCache()` | Now stores version fields in cache JSON |
| `collectWikidata()` | Fixed `snapshot` variable hoisting bug (was using before definition) |
| Imports | Added `createHash`, `fileURLToPath`; renamed `__filename` → `SCRIPT_PATH` |

## 2. Status Model

| Status | Usage |
|---|---|
| `FETCHED` | Successful retrieval (COMPLETE mapped in checkpoint) |
| `UNAVAILABLE_AFTER_ATTEMPT` | QID not found in Wikidata |
| `RETRIEVAL_FAILED` | Network/API error |
| `SKIPPED_CACHE_VALID` | Cache hit with current version + matching revision |

## 3. Tests

**491/491 tests pass** across 34 test files. No regressions.

## 4. CLI Usage

```bash
# Single entity
npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --qid Q142 --entity ha:polity:france

# Batch (laptop execution)
npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --request-delay 500 --max-retries 3

# Dry-run validation
npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --qid Q142 --dry-run
```

## 5. Batch Execution Instructions (for laptop)

```bash
# 1. Clear old checkpoint/cache
del data\checkpoint\wikidata-collection.json
del /s data\sources\wikidata\*.json

# 2. Run batch (~1,326 entities with QID)
npx tsx scripts/history-pipeline/03b_collect_wikidata.ts --registry --request-delay 500 --max-retries 3

# Expected: ~13 min at 500ms delay for 1,326 QIDs
```

## 6. Output Format

Each cache file at `data/sources/wikidata/<QID>.json`:
```json
{
  "schemaVersion": 2,
  "collectorVersion": "03b-v1.0",
  "revision": "123456",
  "fetchedAt": "2026-09-17T...",
  "snapshot": {
    "qid": "Q142",
    "labels": { "en": { "value": "France" } },
    "descriptions": { "en": { "value": "Country" } },
    "claims": { "P31": [...] },
    "sitelinks": { "enwiki": { "site": "enwiki", "title": "France" } }
  }
}
```

## 7. Preserved Behaviors

- Cache-first with revision tracking
- Retry/backoff via `fetchWithRetry`
- Checkpoint ledger (resumable)
- Request pacing (configurable delay)
- No PID whitelist (all claims preserved)
- HA entity ID as authoritative key