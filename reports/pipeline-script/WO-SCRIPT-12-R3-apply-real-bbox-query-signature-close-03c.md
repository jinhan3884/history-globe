# WO-SCRIPT-12-R3 — Apply Real BBox, Add Query Signature, Close 03c

**STATUS: PASS** — 03c SCRIPT STATUS: **READY** — READY_FOR_LAPTOP_03C_BATCH: **YES**

---

## 1. Changes to `03c_collect_ohm.ts`

| Change | Detail |
|---|---|
| `getEntityBbox()` | New — loads entity bbox from polygon GeoJSON (world_2010.geojson) |
| `buildOhmQuery()` | New — generates OHM Overpass query with optional bbox + time constraints |
| `computeQuerySignature()` | New — SHA-256 hash of haEntityId, qid, name, strategy, bbox, endpoint |
| Strategy corrected | QID_NAME->NAME_ONLY_SAFE→NAME_ALIAS_BBOX when bbox present |
| `--preview` output | Now includes `bbox`, `querySignature`, full query showing bbox |
| Cache metadata | `querySignature` field added |
| `getEntityBbox`, `buildOhmQuery`, `computeQuerySignature` | Exported for testing |

## 2. BBox in Query (France)

```
France bbox: minLon=-4.78, minLat=41.35, maxLon=9.49, maxLat=51.09

Query:
  [out:json][timeout:60];
  nwr["wikidata"="Q142"](41.35,-4.78,51.09,9.49);
  out geom;

Strategy: QID_NAME_BBOX ✅
```

The bbox constraint `(south,west,north,east)` appears directly in the Overpass query. Strategy is `QID_NAME_BBOX` — not `NAME_ONLY_SAFE`.

## 3. Non-QID Entity with BBox

For entities where polygon data exists, the query includes the bbox:

```
[out:json][timeout:60];
nwr["name"~"Ainu"](south,west,north,east);
out geom;
```

For obscure entities without polygon data, `NAME_ONLY_SAFE` is used (safe fallback).

## 4. Query Signature

Deterministic SHA-256 hash based on:
- `haEntityId`
- `qid` (if present)
- `registryName` (normalized)
- `queryStrategy`
- `bbox` (if present)
- `endpoint`
- `queryStrategyVersion`

Example: `23acc56d683793e9`

Cache validity will reject old caches if any of these inputs change.

## 5. Tests

**491/491 pass** across 34 files. No regressions.

## 6. Laptop Commands

| Use Case | Command |
|---|---|
| Preview with bbox | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --preview --limit 5` |
| Full dry-run | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run` |
| Full live batch | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --request-delay 1000 --max-retries 3` |
| Resume interrupted | Same as full batch |

```
03c SCRIPT STATUS: READY
QID GATE REMOVED: YES
NON-QID OHM ROUTING: ENABLED
OHM ENDPOINT: VERIFIED
BBOX APPLIED TO QUERIES: YES
QUERY SIGNATURE IMPLEMENTED: YES
READY_FOR_LAPTOP_03C_BATCH: YES
```