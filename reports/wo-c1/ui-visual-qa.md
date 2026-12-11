# WO-C1 UI Visual QA

Date: 2026-09-06 · Method: headless Chromium against `npm run dev` (localhost:5199), deep link `?entity=ha:polity:almohad_caliphate`, plus scripted rect measurements per viewport.

## Layout matrix results (measured, not estimated)

| Viewport | Panel position | Time bar | Overlap | Result |
|---|---|---|---|---|
| 1920×1080 | LEFT (0–340px) | RIGHT | none | PASS |
| 1440×900 | LEFT (0–340px) | RIGHT (1383–1440) | none | PASS |
| 1366×768 | LEFT (0–340px) | RIGHT (1309–1366) | none | PASS |
| 1024×768 | LEFT (0–340px) | RIGHT (967–1024) | none | PASS |
| 768×1024 | bottom sheet (0–711px) | RIGHT (711–768) | none | PASS (after fix) |
| 390×844 | bottom sheet (0–333px) | RIGHT (333–390) | none | PASS (after fix) |

Fix applied during QA: the mobile bottom sheet initially used `width:100%`, reintroducing the overlap the WO-UI1-HF1 hotfix had removed; restored `right:calc(var(--timebar-width,56px) + 1px)` and re-verified.

## Functional checks (desktop 1920×1080)

- Panel opens via feature click path (deep link used for determinism) with header, change selector, sticky navigator.
- Section order in DOM and visually: **Narrative → Data → Sources** (asserted in tests).
- Sticky navigator buttons scroll the continuous body (anchor scrolling, no tab swap).
- Change selector switches between enriched ("Appearance", full narrative + cause) and unresearched ("End of observation", neutral "not yet researched" line + measured sentence) — no fabricated content in either state.
- Sources section: Wikipedia/Wikidata entries are buttons opening the internal viewer; zero `<a>` navigation elements in the panel.
- Source viewer (Wikipedia): overlay opens in place, title/type/extract rendered, canonical URL preserved as the only external link (`target=_blank rel="noopener noreferrer"`), attribution line present, URL of History Atlas unchanged.
- Source viewer (Wikidata): QID item opens with label + description ("1121–1269 Berber empire in North Africa and Iberia").
- Viewer close (button; Escape and backdrop also tested in unit tests) returns to the exact panel state; globe/camera/year untouched (overlay only).
- No fatal console errors observed during the smoke run.

## Screenshots

Captured during the session (1920×1080 desktop panel + globe; 390×844 mobile bottom sheet). Stored in session artifacts; representative layout values recorded above. Reproduce with `npm run dev` + `?entity=ha:polity:almohad_caliphate`.
