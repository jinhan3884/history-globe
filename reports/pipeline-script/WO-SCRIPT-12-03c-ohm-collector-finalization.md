# WO-SCRIPT-12 — 03c OHM Collector Finalization

**STATUS: PASS** — 03c ready for laptop batch execution

---

## 1. Changes to `03c_collect_ohm.ts`

| Change | Detail |
|---|---|
| `SCHEMA_VERSION` | Added `= 1` |
| `COLLECTOR_VERSION` | Added `= '03c-v1.0'` |
| `CacheEntry` interface | Added `schemaVersion`, `collectorVersion` |
| `validCacheEntry()` | New — validates schema + collector version |
| `writeCache()` | Now stores version fields in cache JSON |
| `runBatch()` | New — full 3,004-entity batch mode with `--registry` |
| CLI controls | Added `--limit`, `--offset`, `--retry-failed`, `--manifest`, `--verbose` |
| Batch summary | Written to `reports/pipeline-script/03c-ohm-batch-summary.json` |
| Status model | `COMPLETE_WITH_DATA`, `COMPLETE_NO_DATA`, `AMBIGUOUS_QUERY`, `FAILED`, `SKIPPED_CACHE_VALID` |
| Help text | Updated with all new options |
| Endpoint validation | Preserved — rejects OSM endpoints, default is OHM-specific |

## 2. Status Model

| Status | Meaning |
|---|---|
| COMPLETE_WITH_DATA | OHM features found |
| COMPLETE_NO_DATA | QID query succeeded but no features returned |
| AMBIGUOUS_QUERY | No QID available for entity |
| FAILED | API/network error after retries |
| SKIPPED_CACHE_VALID | Current valid cache reused |

## 3. Tests

**491/491 tests pass** across 34 test files. No regressions.

## 4. Laptop Execution Commands

| Use Case | Command |
|---|---|
| **Single-entity smoke** | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --qid Q142 --dry-run` |
| **First-10 smoke** | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run --limit 10` |
| **Dry-run full 3,004** | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run` |
| **Full batch** | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --request-delay 1000 --max-retries 3` |
| **Resume interrupted** | Same as full batch (auto resume) |
| **Retry failed only** | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --retry-failed` |
| **Manifest subset** | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --manifest mylist.json` |

## 5. Verified Behaviors (Preserved)

- OHM-specific default endpoint (`overpass-api.openhistoricalmap.org`)
- Endpoint validation (rejects known OSM patterns)
- Cache-first with version validation
- Retry/backoff via `fetchWithRetry`
- Checkpoint ledger (resumable)
- Request pacing (configurable delay)
- QID/name/bbox+time query builders
- Overpass response parser
- No PID/historical relevance filtering

## 6. Verification

| Test | Result |
|---|---|
| 491 existing tests | ALL PASS |
| Batch dry-run (limit 5) | COMPLETE_WITH_DATA=1, AMBIGUOUS_QUERY=4, reconciled=true |
| Single dry-run (Q142) | DRY-RUN, config valid, collectorVersion=03c-v1.0 |

## 7. Cache Policy

Do NOT delete `data/checkpoint/ohm-collection.json` or `data/sources/ohm/*.json` between runs. The system is designed for safe resume.

```bash
# Run once, stop anytime, re-run same command to resume
npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --request-delay 1000 --max-retries 3
```