# Drill-pick fallback — design review

Scope: should a click that lands on an *unnamed* polygon fall back to the topmost **named** entity
under the pointer? Raised by the Korea-1500 pilot (work order §2), where the Seoul pixel resolves to an
unnamed overlay and the panel shows its neutral state.

Status: **implemented and shipping (D-072).** The fallback lives in `src/cesium/pickName.ts` (unit-tested
in `tests/pickName.test.ts`) and is wired into hover + click in `src/cesium/interaction.ts`. Browser
verification after implementation: a sweep of the Korean peninsula logged **143 fallback resolutions**
(`drill Unknown…, Unknown…, Korea, Korea → Korea`), i.e. pixels that used to resolve to the unnamed label
now resolve to Joseon; the 35 pixels covered only by nameless polygons still show the neutral unmatched
state, which is correct because no named object lies beneath them. The measurement in §2 is unchanged and
still reproducible. Production confirmation (historyatlas.net, released build): 357 real clicks over the
peninsula produced 17 `pick fallback: unnamed overlay → Korea` log lines with no page errors.

---

## 1. Problem, as measured

`renderGeoJson.ts` sets `entity.name` from the feature's `NAME` property and the interaction handler
returns the topmost pick's name. When a feature has no usable `NAME`, the click yields
`UNKNOWN / Unrecorded territory` and `resolveFeatureToEntity` cannot match it, so the panel shows
“Historical area — Knowledge details unavailable.”

Reproduced deterministically (`reports/pilot-korea-1500/01-spatial-scope.md`) and in the browser
(`smoke-05-unnamed-overlay-click.png`): in the 1500 slice, feature #190 (unnamed, 19 rings, 1178
vertices, bbox `124.61,33.19 – 130.92,38.63`) draws after feature #66 (`NAME="Korea"`) and covers
Seoul; adjacent pixels `(866,410)` → `Korea`, `(870,410)` → the unnamed overlay.

## 2. How big is the affected surface?

Sweep over **all 53 slices**
(`npx tsx scripts/pilot-korea-1500/measure-unnamed-overlays.ts`, reproducible, ~3 s): for every named
feature, interior sample points were tested against the full set of containing features — what
`scene.drillPick` would return, in draw order.

| measure | value |
|---|---:|
| slices swept | 53 |
| named features sampled | 10,166 |
| interior sample points | 30,023 |
| points where the **topmost** feature is unnamed ("shadowed") | **75** (0.25 %) |
| …of those, a named feature is underneath ("recoverable") | **75** (100 % of shadowed) |
| …of those, **≥2** named features underneath ("ambiguous") | **0** |
| …of those, no named feature underneath ("unresolvable") | **0** |
| points where ≥2 **named** features already overlap (pre-existing ambiguity) | 4,364 (14.5 %) |

Worst slices by shadowed points: `1492` (9), `200` (9), `400` (9), `500` (6), `600` (6), `1500` (5),
`1000` (3), `1600` (3), `1715` (3), `bc1000` (3).

Two readings matter:

- The fallback would change behaviour for a **small, bounded set of pixels** (0.25 % of sampled
  territory), and in **every** measured case exactly one named feature lies beneath — so the fallback
  never has to choose between two named candidates.
- The ambiguity that *does* exist is unrelated to this change: 14.5 % of sampled points sit where two
  named polities overlap, and the current “topmost wins” rule already arbitrates them.

Limitation of the sweep: it samples inside named features only. Regions that are unnamed at every depth
(oceans, “unorganized peoples” polygons) were not enumerated, because the fallback leaves them
unchanged — a global grid sweep would only confirm that.

## 3. Options

**A. Fallback in the click/hover path (recommended).**
On a pick whose entity name is empty/`UNNAMED_LABEL`, call `scene.drillPick(position, 8)` and take the
topmost entity whose name is usable; if none, keep today's behaviour.

**B. Fix the data instead.** Merge the unnamed duplicate into the named polygon, or name it, in
`prepare-data.ts`, with a report entry (`AGENTS.md`: “Do not silently discard features”). This is the
root cause, but the dataset author may have split it deliberately (`SUBJECTO`/`PARTOF` are null in the
source, and the same pattern repeats in other slices), and it rewrites a shipped dataset.

**C. Keep the documented coordinates.** What the pilot does today: the hazard is recorded, safe click
coordinates are published, nothing changes.

## 4. Risks of Option A, and their mitigation

| risk | assessment | mitigation |
|---|---|---|
| Wrong attribution: the unnamed polygon is a *different* polity that overlaps a named one | Not observed in 75/75 cases (exactly one named candidate), but co-location is not proof of identity — e.g. the dataset also contains “foraging/hunter-gatherer” polygons that overlap named polities | Only fire on an unnamed pick; take the topmost *named* entity; keep the unnamed overlay unselected; log the fallback to the console for audit (`[history-atlas] pick fallback: unnamed → <name>`) |
| Hover cost | `drillPick` is heavier than `pick` | Call it **only** when the first pick is unnamed — the common path is unchanged in cost |
| Behaviour change beyond Korea | 75 pixels across 53 slices today | Ship behind a single constant + a test that asserts both branches; reverting is a one-line change |
| Determinism | `drillPick` returns draw order, the same order `pick` uses | Asserted by the unit test (unnamed first, named second) |
| Hides a dataset defect | The panel would show a polity name where the dataset says “unknown” | Keep the pilot's recorded hazard in the docs; offer the caveat line in the panel (optional follow-up) |

## 5. Change and tests, if approved

Implementation (one file, `src/cesium/interaction.ts`):

1. `pickEntityName` gains a fallback: when the first `scene.pick()` yields an entity whose name is
   empty or `UNNAMED_LABEL`, call `viewer.scene.drillPick(position, 8)` and return the first entity
   with a usable name.
2. Keep `tooltip.show/hide` semantics: a hover with no named entity anywhere still hides the tooltip.

Tests to add with it:

- unit (`tests/`): fake viewer where `pick` returns the unnamed entity and `drillPick` returns
  `[unnamed, named]` → name is the named one; `drillPick` returning only unnamed → `null`; empty name →
  `null` (current behaviour preserved).
- DOM/e2e: the pilot's Seoul case becomes a regression test — the pixel that reports the unnamed
  overlay must open the panel for `ha:polity:korea` after the change.

## 6. Recommendation

Implement **Option A**, and keep **Option B** open as the dataset-level fix (it removes the unnamed
overlay rather than routing around it). Evidence: 75 bounded pixels, always a single named candidate,
zero ambiguity, no cost on the common path — the upside (a click on the Korean peninsula always
resolves) outweighs the small, measured risk. If the CEO prefers no behavioural change before launch,
**Option C** is already in place and needs nothing.
