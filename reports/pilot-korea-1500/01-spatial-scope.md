# Korea 1500 CE — spatial scope resolution (WO §2)

Generated 2026-12-11T08:46:22.886Z by `npx tsx scripts/pilot-korea-1500/resolve-scope.ts`.

## Probe

- Point: `126.9779, 37.5663` — Hanyang (Seoul). Modern Seoul city centre, used as the click coordinate proxy.
- Slice file: `data/world_1500.geojson` (225 features, sha256 `0e873773a04e0a77…`)
- Boundary source year: **1500** (the slice carries its own date; no interpolation from a neighbour slice is used).

## Click path reproduced

1. Cesium pick (LEFT_CLICK) → picked.id.name  [src/cesium/interaction.ts]
2. entity.name ← feature NAME property  [src/cesium/renderGeoJson.ts]
3. knowledgePanel.openForName(name)  [src/ui/knowledgePanel.ts]
4. resolveFeatureToEntity(registry, name) by nameKey  [src/knowledge/adapters/knowledgeUi.ts]

## Features containing the probe

| feature # | NAME | ABBREVN | SUBJECTO | BORDERPRECISION | bbox (minLon, minLat, maxLon, maxLat) | rings | vertices | geometry sha256 (first 16) |
|---:|---|---|---|---|---|---:|---:|---|
| 66 | Korea | Korea | Korea | 1 | 124.6097, 33.1903, 130.9241, 41.6558 | 14 | 802 | 8cebfd1c7eea036a |

A pick returns the LAST containing feature (later features draw on top):
**research polygon NAME = `Korea`** (feature #66).

The topmost containing feature is the named research polygon: a click at the probe point resolves to it directly.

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
| geometry bbox | 124.6097, 33.1903, 130.9241, 41.6558 |
| geometry sha256 | `8cebfd1c7eea036ae499d7cd0b510813b5ebbd0a7025222a130906e17fb27abb` |
| vertices | 802 in 14 ring(s) |

## Neighbour slices at the same probe point

- **1400** (`data/world_1400.geojson`, 193 features): `Great Khanate` bbox 81.253…141.257 / 19.661…57.599, geometry a5c561fa31119b2b…
- **1492** (`data/world_1492.geojson`, 1903 features): `Korea` bbox 124.610…130.924 / 33.190…41.656, geometry 5413fe2e3aa23560…
- **1530** (`data/world_1530.geojson`, 486 features): `null` bbox 124.610…130.924 / 33.190…38.625, geometry d272e20ec6752c14…
- **1600** (`data/world_1600.geojson`, 858 features): `Korea` bbox 124.134…130.435 / 34.269…42.957, geometry 39ebca03cbed4699…; `null` bbox 124.610…130.924 / 33.190…38.625, geometry 30d4381f9b0f3866…

## Control points on the 1500 slice

- Busan [expect inside] → `Korea`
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
