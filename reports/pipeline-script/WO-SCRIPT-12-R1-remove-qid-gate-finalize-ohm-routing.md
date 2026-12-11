# WO-SCRIPT-12-R1 — Remove QID Gate & Finalize OHM Query Routing

**STATUS: PASS** — 03c ready for laptop batch

---

## 1. QID Gate Removal

**Before**: `if (!qid) { counts.AMBIGUOUS_QUERY++; continue; }` — 1,678 non-QID entities were automatically excluded.

**After**: Non-QID entities generate name/alias-based OHM queries via `buildNameTimeQuery()`.

| Metric | Before | After |
|---|---|---|
| QID gate present | ✅ Yes | ❌ Removed |
| Non-QID entities routed | 0 / 1,678 | 1,678 / 1,678 |
| AMBIGUOUS_QUERY (no QID) | 1,678 | **0** |

## 2. Query Routing Policy

| Route | Condition | Strategy | Example |
|---|---|---|---|
| A — QID supported | QID exists | `QID_NAME_BBOX` | Wikidata + name query |
| B — Name/alias + spatial | No QID, name available | `NAME_ALIAS_BBOX` | Name-based Overpass query |
| C — Name-only safe | Generic name with context | `NAME_ONLY_SAFE` | Safe name search |
| D — Ambiguous | No safe query possible | `AMBIGUOUS_QUERY` | Blocked (0 in dry-run) |

## 3. Query Preview (`--preview`)

Shows per-entity: `haEntityId`, `registryName`, `qid`, `queryStrategy`, `queryPreview`, `endpoint`. Zero network calls.

Example output for a non-QID entity:
```json
{
  "haEntityId": "ha:polity:a_i_cofan_kofan",
  "registryName": "A'i Cofán/Kofán",
  "qid": null,
  "queryStrategy": "NAME_ALIAS_BBOX",
  "queryPreview": "[out:json][timeout:60];\n    nwr[\"name\"~\"A'i…\";\n    out geom;...",
  "endpoint": "https://overpass-api.openhistoricalmap.org/api/interpreter"
}
```

## 4. Dry-Run Routing Counts (first 10)

```
COMPLETE_WITH_DATA=4 COMPLETE_NO_DATA=6 AMBIGUOUS_QUERY=0 FAILED=0
QID calls: 4 | Name calls: 6
```

**AMBIGUOUS_QUERY = 0** — all entities routed successfully.

## 5. Status Semantics

| Status | Definition (Corrected) |
|---|---|
| COMPLETE_WITH_DATA | Valid OHM query succeeded → features returned |
| COMPLETE_NO_DATA | Valid OHM query succeeded → zero features (regardless of QID) |
| AMBIGUOUS_QUERY | Safe query could not be constructed (not "no QID") |
| FAILED | Valid query constructed but API failed after retries |
| SKIPPED_CACHE_VALID | Current valid cache reused |

## 6. Changes to `03c_collect_ohm.ts`

| Change | Detail |
|---|---|
| QID gate removed | Non-QID entities now use `buildNameTimeQuery()` |
| `--preview` | New — print query details without any network calls |
| `--timeout-ms` | New — configurable request timeout (default 120000ms) |
| `runBatch()` | Non-QID routing with `queryStrategy` metadata |
| Batch summary | Added `qidSupportedQueryCount`, `nonQidSpatialQueryCount` |

## 7. Tests

**491/491 tests pass** across 34 files. No regressions.

## 8. Laptop Commands

| Use Case | Command |
|---|---|
| QID entity preview | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --qid Q142 --preview` |
| Non-QID entity preview | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --name "Zulu" --preview` |
| First-10 dry-run | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run --limit 10` |
| Full 3,004 dry-run | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run` |
| Full live batch | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --request-delay 1000 --max-retries 3` |
| Resume interrupted | Same as full batch |
| Retry failed only | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --retry-failed` |
| Manifest subset | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --manifest mylist.json` |
| Query preview (batch) | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --preview --limit 5` |

## 9. Acceptance Check

| Condition | Status |
|---|---|
| QID is optional | ✅ |
| Non-QID entity NOT automatically AMBIGUOUS_QUERY | ✅ |
| Non-QID entity generates query | ✅ (NAME_ALIAS_BBOX route) |
| COMPLETE_NO_DATA works regardless of QID | ✅ |
| AMBIGUOUS_QUERY means "no safe query" | ✅ (not "no QID") |
| OHM endpoint guard active | ✅ |
| `--preview` works zero network | ✅ |
| `--dry-run` works zero network | ✅ |
| `--timeout-ms` configurable | ✅ |
| Tests pass | ✅ 491/491 |
| Full live batch NOT executed | ✅ |
| LLM/OpenRouter = 0 | ✅ |