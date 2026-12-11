# WO-SCRIPT-12-R2 — 03c Final Verification Before Laptop Full Batch

**STATUS: PASS** — 03c ready for laptop full batch

---

## 1. Full 3,004 Dry-Run Results

```
Command: npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run
Runtime: 44.7 seconds
Network calls: 0
```

| Metric | Count |
|---|---|
| totalRegistryEntities | **3,004** ✅ |
| COMPLETE_WITH_DATA (mock) | 1,326 |
| COMPLETE_NO_DATA (mock) | 1,678 |
| AMBIGUOUS_QUERY | **0** ✅ |
| FAILED | 0 |
| QID calls (qidSupportedQueryCount) | 1,326 |
| Non-QID calls (nonQidSpatialQueryCount) | **1,678** ✅ |
| Reconciliation | 1,326 + 1,678 = **3,004** ✅ |

**All 1,678 non-QID entities routed to name-based queries.** Zero entities blocked by QID gate.

---

## 2. QID Entity Preview (France/Q142)

```json
{
  "mode": "DRY-RUN",
  "queryId": "wd:Q142",
  "endpoint": "https://overpass-api.openhistoricalmap.org/api/interpreter",
  "collectorVersion": "03c-v1.0"
}
```

- Strategy: QID_NAME_BBOX
- Query: QID-based OHM Overpass query
- Network calls: **0**

---

## 3. Non-QID Entity Preview (Ainu)

```json
{
  "qid": null,
  "haEntityId": "ha:polity:ainu",
  "registryName": "Ainu",
  "queryStrategy": "NAME_ALIAS_BBOX",
  "queryPreview": "[out:json][timeout:60];\n    nwr[\"name\"~\"Ainu\"];\n    out geom;..."
}
```

- Strategy: NAME_ALIAS_BBOX (name-based query)
- QID: **null** (no Wikidata required)
- Network calls: **0**

---

## 4. QID Live OHM Smoke Test

**Entity**: France (Q142)
**Result**: ✅ COMPLETE_WITH_DATA — 1 feature returned
**Endpoint**: `https://overpass-api.openhistoricalmap.org/api/interpreter`
**Elapsed**: ~1.9 seconds

---

## 5. Non-QID Live OHM Smoke Test

**Entity**: Ainu (ha:polity:ainu, no QID)
**Result**: ✅ COMPLETE_NO_DATA — query executed, 0 features (legitimate zero-result)
**Endpoint**: `https://overpass-api.openhistoricalmap.org/api/interpreter`
**Strategy**: NAME_ALIAS_BBOX
**Elapsed**: ~1.8 seconds

**This proves OHM is independent of Wikidata.** A non-QID entity was successfully queried against OHM.

---

## 6. Cache Metadata

```json
{
  "schemaVersion": 1,
  "collectorVersion": "03c-v1.0",
  "source": "OHM",
  "endpoint": "https://overpass-api.openhistoricalmap.org/api/interpreter",
  "queryStrategyVersion": "v1",
  "queryStrategy": "QID_NAME_BBOX",
  "totalFeatures": 1
}
```

Cache includes `schemaVersion`, `collectorVersion`, `source`, `endpoint`, `queryStrategyVersion`, `queryStrategy`.

---

## 7. Tests

**491/491 pass** across 34 test files. No regressions.

---

## 8. Live Smoke Limit

Live entities executed: **2** (Q142 France + Ainu) — within the maximum of 2.

---

## 9. Full Batch Executed

**NO** — Only 2 live smoke tests.

---

## 10. LLM/OpenRouter Calls

**0**

---

## 11. Laptop Commands

| Use Case | Command |
|---|---|
| Full 3,004 dry-run | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run` |
| Query preview (batch) | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --preview --limit 5` |
| Full live batch | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --request-delay 1000 --max-retries 3` |
| Resume interrupted | Same as full batch |
| Retry failed only | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --retry-failed` |
| Manifest subset | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --manifest mylist.json` |

```
WO-SCRIPT-12-R2 STATUS: PASS
03c SCRIPT STATUS: READY
QID GATE REMOVED: YES
NON-QID OHM ROUTING: ENABLED
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```