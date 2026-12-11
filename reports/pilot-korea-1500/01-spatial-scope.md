# Korea 1500 CE — spatial scope resolution (WO §2)

Generated 2026-12-11T03:36:11.706Z by `npx tsx scripts/pilot-korea-1500/resolve-scope.ts`.

## Probe

- Point: `126.9779, 37.5663` — Hanyang (Seoul). Modern Seoul city centre, used as the click coordinate proxy.
- Slice file: `data/world_1500.geojson` (227 features, sha256 `b14b8c12c24abd4b…`)
- Boundary source year: **1500** (the slice carries its own date; no interpolation from a neighbour slice is used).

## Click path reproduced

1. Cesium pick (LEFT_CLICK) → picked.id.name  [src/cesium/interaction.ts]
2. entity.name ← feature NAME property  [src/cesium/renderGeoJson.ts]
3. knowledgePanel.openForName(name)  [src/ui/knowledgePanel.ts]
4. resolveFeatureToEntity(registry, name) by nameKey  [src/knowledge/adapters/knowledgeUi.ts]

## Features containing the probe

| feature # | NAME | ABBREVN | SUBJECTO | BORDERPRECISION | bbox (minLon, minLat, maxLon, maxLat) | rings | vertices | geometry sha256 (first 16) |
|---:|---|---|---|---|---|---:|---:|---|
| 66 | Korea | Korea | Korea | 1 | 124.6937, 34.2690, 129.6413, 41.6558 | 1 | 85 | bb9a0c86b9d3076c |
| 190 | — | — | — | 1 | 124.6097, 33.1903, 130.9241, 38.6252 | 19 | 1178 | 30d4381f9b0f3866 |

A pick returns the LAST containing feature (later features draw on top):
**research polygon NAME = `Korea`** (feature #66).

### Click hazard at the probe point

The topmost containing feature is **unnamed** (feature #190, drawn after the named polygon, geometry `30d4381f9b0f3866…`, 19 rings, 1178 vertices, bbox 124.610…130.924 / 33.190…38.625).
Because it draws after the named polygon, a Cesium pick there returns `Unknown / Unrecorded territory (UNNAMED_LABEL)`.
A click exactly at this coordinate resolves to the unnamed feature and the panel shows its neutral unmatched state.

Recorded, not hidden: the 1500 slice carries both a named `Korea` polygon and this unnamed polygon over the same ground (source file `data/raw/world_1500.geojson` already has features with `NAME: null`), so the dataset is untouched here. A dataset-level merge is a separate, reportable repair.

### Coordinates that select the research polygon alone

Grid-scan (0.25°) of the research polygon, keeping coordinates where the named polygon is the only containing feature — these are safe demo click targets (nearest to the probe first):

- `126.6937, 37.269` (0.41° from the probe)
- `126.6937, 38.019` (0.53° from the probe)
- `126.4437, 37.519` (0.54° from the probe)
- `126.4437, 38.019` (0.70° from the probe)
- `126.9437, 38.269` (0.70° from the probe)
- `126.6937, 38.269` (0.76° from the probe)
- `126.1937, 37.769` (0.81° from the probe)
- `126.4437, 38.269` (0.88° from the probe)

## Resolved identity

| field | value |
|---|---|
| clicked NAME | Korea |
| registry entity id | ha:polity:korea |
| matched polity (knowledge label) | Joseon |
| Wikidata QID | Q28179 |
| match status | probable (0.95) |
| inception / dissolution | 1392 CE / 1897 CE |
| Wikipedia article | Joseon — https://en.wikipedia.org/wiki/Joseon |
| geometry bbox | 124.6937, 34.2690, 129.6413, 41.6558 |
| geometry sha256 | `bb9a0c86b9d3076cc98e212ab51c918b33d6d67030a16888824384271769fa50` |
| vertices | 85 in 1 ring(s) |

## Neighbour slices at the same probe point

- **1400** (`data/world_1400.geojson`, 193 features): `Great Khanate` bbox 81.253…141.257 / 19.661…57.599, geometry a5c561fa31119b2b…
- **1492** (`data/world_1492.geojson`, 1903 features): `Korea` bbox 124.610…130.924 / 33.190…41.656, geometry 5413fe2e3aa23560…
- **1530** (`data/world_1530.geojson`, 486 features): `null` bbox 124.610…130.924 / 33.190…38.625, geometry d272e20ec6752c14…
- **1600** (`data/world_1600.geojson`, 858 features): `Korea` bbox 124.134…130.435 / 34.269…42.957, geometry 39ebca03cbed4699…; `null` bbox 124.610…130.924 / 33.190…38.625, geometry 30d4381f9b0f3866…

## Control points on the 1500 slice

- Busan [expect inside] → `(unnamed)`
- Pyongyang [expect inside] → `Korea`
- Yellow Sea (west of Korea) [expect outside] → (no feature)
- Beijing [expect outside] → `Ming Chinese Empire`
- Tokyo [expect outside] → `Japan`

## Joseon vs modern Korea — registry identity check

| entity | name | QID | status | matched label | source names | years | knowledge label | Wikipedia |
|---|---|---|---|---|---|---|---|---|
| `ha:polity:coree` | Coree | Q28179 | probable | Joseon | Coree | 1492…1492 | Joseon | Joseon |
| `ha:polity:gojoseon` | Gojoseon | Q28405 | confirmed | Gojoseon | Gojoseon | -400…-400 | Gojoseon | Old Chosŏn |
| `ha:polity:korea` | Korea | Q28179 | probable | Joseon | Korea | 1000…1900 | Joseon | Joseon |
| `ha:polity:korea_democratic_people_s_republic_of` | Korea, Democratic People's Republic of | — | unmatched | — | Korea, Democratic People's Republic of | 1960…2010 | — | — |
| `ha:polity:korea_republic_of` | Korea, Republic of | — | unmatched | — | Korea, Republic of | 1960…2010 | — | — |
| `ha:polity:korea_usa` | Korea (USA) | — | unmatched | — | Korea (USA) | 1945…1945 | — | — |
| `ha:polity:korea_ussr` | Korea (USSR) | — | unmatched | — | Korea (USSR) | 1945…1945 | — | — |
| `ha:polity:koreans` | Koreans | Q484464 | probable | Koreans | Koreans | -2000…-2000 | Koreans | Koreans |
| `ha:polity:paleo_koreans` | Paleo-Koreans | — | unmatched | — | Paleo-Koreans | -1500…-700 | — | — |
