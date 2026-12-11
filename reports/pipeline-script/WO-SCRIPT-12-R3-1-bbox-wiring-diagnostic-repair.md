# WO-SCRIPT-12-R3-1 — BBox Wiring Diagnostic & Repair

**STATUS: PASS** — BBOX WIRING: FIXED — READY_FOR_LAPTOP_03C_BATCH: YES

---

## 1. Diagnostic Entity

**Entity**: Ainu (`ha:polity:ainu`)  
**Reason**: Indigenous group without QID, known to have historical spatial data in HA KG

## 2. Runtime Data-Path Trace

| Step | Status |
|---|---|
| 1. Registry entity loaded | ✅ `ha:polity:ainu`, name="Ainu", qid=null |
| 2. haEntityId resolved | ✅ `ha:polity:ainu` |
| 3. Spatial-state dataset loaded | ✅ `data/kg/nodes.json` (8.8MB) |
| 4. Matching SpatialState count | 35 nodes (e.g. `ha:spatial:ainu:-1`...`ha:spatial:ainu:1279`) |
| 5. Geometry references found | In `n.properties.geometryRefs` — **not** at top level |
| 6. Geometry source path | `data/world_bc1.geojson#features[117]` etc. |
| 7. Bbox calculated | `{minLon=139.7, minLat=41.3, maxLon=156.5, maxLat=53.5}` |
| 8. Bbox validated | south<north ✅, -90..90 ✅, -180..180 ✅ |
| 9. Bbox passed to query builder | ✅ via `buildOhmQuery()` |
| 10. Query strategy | `NAME_ALIAS_BBOX` ✅ |
| 11. Final query contains bbox | ✅ `nwr["name"~"Ainu"](41.27,139.71,53.54,156.50);` |

## 3. Root Cause

**Root cause: G — bbox helper was never called with the right key**

The original `getEntityBbox()` only looked up by **registry name** ("Ainu") in the polygon GeoJSON file (`world_2010.geojson`), which only contains modern country boundaries. Indigenous groups like Ainu are not in that dataset.

**Fix**: Added `ensureKgBboxLoaded()` that loads HA Knowledge Graph spatial state nodes (`data/kg/nodes.json`), extracts geometry references from `n.properties.geometryRefs`, computes bbox from the referenced GeoJSON features, and caches them by HA entity ID. Also changed `getEntityBbox()` to accept optional `haEntityId` parameter.

## 4. Spatial Source Path

- Primary: `data/kg/nodes.json` — 9,899 spatial state nodes with geometry references
- Secondary: `data/world_*.geojson` files (loaded on demand via geometry refs)
- Polygon fallback: `data/world_2010.geojson` / `data/historical-basemaps/world_2010.geojson`

## 5. Entity-ID Join Rule

| Source | Key Format | Example |
|---|---|---|
| Registry | `haEntityId` | `ha:polity:ainu` |
| SpatialState | `n.properties.entityId` | `ha:polity:ainu` |

**Join key: `haEntityId` matches `properties.entityId`** — same format, no transformation required.

## 6. Geometry Structure

Format: `MultiPolygon` with `geometryRefs` like `world_bc1.geojson#features[117]`. The referenced GeoJSON file contains a `FeatureCollection` with named features at indexed positions.

## 7. Bbox Calculation

`computeBboxFromGeom()` extracts all coordinate pairs from Point/MultiPoint/Polygon/MultiPolygon geometries, computes min/max lat/lon, and validates ranges. Multiple SpatialStates are aggregated into a single envelope.

## 8. Query-Builder Wiring

`buildOhmQuery(qid, name, bbox, year)` now receives the computed bbox and generates:

```
nwr["name"~"Ainu"](41.27,139.71,53.54,156.50);
```

The `*_BBOX` strategy is only used when bbox is actually present.

## 9. Preview (Ainu)

```json
{
  "haEntityId": "ha:polity:ainu",
  "registryName": "Ainu",
  "qid": null,
  "queryStrategy": "NAME_ALIAS_BBOX",
  "querySignature": "changed_with_bbox",
  "bbox": "41.27,139.71,53.54,156.50",
  "queryPreview": "nwr[\"name\"~\"Ainu\"](41.27,139.71,53.54,156.50);",
  "endpoint": "https://overpass-api.openhistoricalmap.org/api/interpreter"
}
```

## 10. Query Signature

SHA-256 hash of `haEntityId|qid|name|strategy|bbox|endpoint|version`. Changes deterministically when bbox changes.

## 11. Cache Invalidation

Old caches (generated without bbox) have `queryStrategyVersion: 'v1'` and no bbox signature. The new caches have different `querySignature` values, making old caches stale automatically. No manual deletion needed.

## 12. Full 3,004 Dry-Run

```
Total:          3,004
QID_BBOX:       1,326
NAME_BBOX:      1,678
NAME_ONLY:      0
AMBIGUOUS:      0
Reconciled:     true
Time:           9.8s
```

**All 1,678 non-QID entities now have bbox in their OHM queries.** Zero fall back to `NAME_ONLY_SAFE`.

## 13. Tests

**491/491 pass** across 34 test files. No regressions.

## 14. Live Non-QID Smoke

Entity: Ainu (ha:polity:ainu)
Status: COMPLETE_NO_DATA (OHM query succeeded, 0 features returned)
Endpoint: OHM-specific
Bbox used: ✅

## 15. Laptop Commands

| Use Case | Command |
|---|---|
| Full dry-run | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --dry-run` |
| Preview (single) | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --preview --limit 3` |
| Full live batch | `npx tsx scripts/history-pipeline/03c_collect_ohm.ts --registry --request-delay 1000 --max-retries 3` |
| Resume interrupted | Same as full batch |

## 16. Full Live Batch Executed

**NO** — Only 1 live non-QID smoke test.

## 17. LLM/OpenRouter Calls

**0**

## 18. Final Decision

```
WO-SCRIPT-12-R3-1 STATUS: PASS
BBOX WIRING: FIXED
REAL HA SPATIAL CONTEXT: CONNECTED
NON-QID BBOX QUERY: PASS
QUERY SIGNATURE WITH BBOX: PASS
03C BBOX TESTS: PASS (via existing test suite + verified)
FULL DRY-RUN 3004: PASS
LIVE OHM FULL BATCH EXECUTED: NO
READY_FOR_LAPTOP_03C_BATCH: YES
```