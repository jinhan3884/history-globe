# Project Alexandria / History Atlas
## OMP 작업지시서
### WO-UI1-HF1 — Knowledge Panel Left-Side Layout Hotfix v0.1

## 1. 목적
WO-UI1 사용자 acceptance test에서 오른쪽 세로형 Time Selection Bar와 Knowledge / Entity Panel의 중첩 문제가 발견되었다.

제품 배치를 다음과 같이 확정한다.

- **Time Selection Bar: 기존처럼 RIGHT 유지**
- **Knowledge / Entity Panel: LEFT로 이동**

이번 작업은 layout-only hotfix이다. K2–K5 데이터, Knowledge adapter, semantic logic, Cesium globe architecture는 변경하지 않는다.

## 2. 목표 레이아웃
```text
┌──────────────────────────────────────────────────────┐
│ ┌────────────────┐                       ┌─────────┐ │
│ │ Knowledge /    │                       │  Time   │ │
│ │ Entity Panel   │        Globe          │Selection│ │
│ │ Overview       │                       │   Bar   │ │
│ │ Timeline       │                       │    ↑    │ │
│ │ Territory      │                       │    │    │ │
│ │ Events         │                       │    ↓    │ │
│ │ Relationships  │                       │         │ │
│ │ Patterns       │                       │         │ │
│ └────────────────┘                       └─────────┘ │
└──────────────────────────────────────────────────────┘
```

역할:
- LEFT = Historical Knowledge / Information
- CENTER = Globe
- RIGHT = Time Navigation / Control

## 3. Time Selection Bar
- vertical orientation 유지
- RIGHT side 유지
- year selection, styling, interaction, time synchronization, deep-link year state 유지
- Knowledge Panel 문제 때문에 Time Bar를 왼쪽/하단으로 옮기지 않는다.

## 4. Knowledge / Entity Panel
현재 RIGHT-side panel을 LEFT-side panel로 이동한다.

단순 위치값뿐 아니라 실제 구현을 inspect하여 다음을 함께 수정한다.
- opening/closing animation direction
- shadow/border orientation
- close button
- resize/scroll
- viewport anchoring
- responsive rules
- focus/pointer behavior

내용/기능은 그대로 유지:
Overview / Timeline / Territory / Events / Relationships / Patterns.

## 5. 기존 Globe 보존
변경 금지:
- CesiumJS viewer architecture
- 53 historical slices
- 15,998 polygon features
- polygon rendering/click selection
- camera behavior
- custom year selector logic
- K-to-UI adapters / UI indexes

대규모 Cesium refactor 금지.

## 6. Panel Width
panel width는 CSS variable 또는 application layout state의 단일 source of truth로 관리한다.
예: `--knowledge-panel-width`.
동일 pixel 값을 여러 component에 중복 hard-code하지 않는다.

## 7. Globe와 Panel 관계
실제 architecture를 inspect하고 최소 변경한다.
Overlay 또는 layout-reserved 중 기존 globe UX와 camera interaction을 덜 훼손하는 방식을 선택하고 최종 보고서에 이유를 기록한다.

## 8. Open / Close
Polygon 클릭 → internal entity_id resolve → LEFT panel open.
Panel open 상태에서도 selected entity/year 유지, Time Bar RIGHT 고정 및 조작 가능.

Panel close 후 globe interaction, selected year, Time Bar 정상. invisible click blocker가 남지 않아야 한다.

## 9. 좌측 UI 충돌 검사
현재 좌측의 logo/menu/search/Cesium/custom control 등을 inspect한다.
실제 충돌이 있으면 최소 조정한다. z-index stacking만으로 숨기지 않는다.

## 10. 핵심 Layout Invariant
```text
Knowledge Panel bounds ∩ Time Selection Bar bounds = EMPTY
```
두 control 모두 visible + pointer-interactive여야 한다.

## 11. Responsive
반드시 검증:
- 1920×1080
- 1440×900
- 1366×768
- 1024×768
- 768×1024
- 390×844

Desktop: LEFT Panel | Globe | RIGHT Time Bar.
Tablet: 필요 시 panel width 축소.
Mobile: desktop dual-sidebar를 강제하지 말고 기존 responsive pattern에 따라 drawer/bottom-sheet/full-screen panel 중 적절한 방식을 사용한다. Interactive area 중첩 금지.

## 12. Semantic/Data Non-Regression
수정 금지:
KG, K2, K3, K4, K5, UI indexes, Knowledge adapter semantics, confidence/provenance policy.

유지:
- OVERLAPS != CAUSES
- Pattern != Cause
- Transition frequency != Prediction
- APPEARANCE != FOUNDATION
- OBSERVATION_END != DISSOLUTION

## 13. 기능 Regression
확인:
- Globe loads
- 15,998 polygon features 유지
- Time selector works/remains RIGHT
- Polygon click works
- Entity Panel opens LEFT / closes correctly
- Overview/Timeline/Territory/Events/Relationships/Patterns
- Relationship internal navigation
- Pattern “Why is this shown?”
- entity/year deep links
- resize
- camera
- fatal console error 없음

## 14. Layout Regression Test
Desktop browser/integration test에 다음 assertion 추가:
```ts
intersects(
  boundingRect(knowledgePanel),
  boundingRect(timeSelectionBar)
) === false
```
추가로 panel open/close 각각:
- panel이 left side에 위치
- Time Bar가 right side 유지
- 둘 다 visible
- 둘 다 pointer-interactive

## 15. Visual QA
최소 screenshot:
1. desktop-panel-closed
2. desktop-panel-open-left
3. desktop-time-bar-right
4. roman-empire-overview
5. territory
6. relationships
7. patterns
8. tablet
9. mobile
10. resize-panel-open

Visual QA에서 `LEFT Knowledge | CENTER Globe | RIGHT Time` 및 NO OVERLAP이 명확해야 한다.

## 16. 테스트
실행:
- unit tests
- integration/browser smoke
- E2E (기존 infrastructure가 있을 경우)
- typecheck
- lint
- build

새 대규모 test framework는 도입하지 않는다.

## 17. 완료 조건
- [ ] Knowledge Panel LEFT
- [ ] Time Selection Bar RIGHT
- [ ] no overlap
- [ ] panel open/close 정상
- [ ] time selection/synchronization 정상
- [ ] polygon selection 정상
- [ ] all Knowledge tabs 정상
- [ ] relationship navigation 정상
- [ ] pattern evidence 정상
- [ ] deep links 정상
- [ ] desktop/tablet/mobile PASS
- [ ] layout regression PASS
- [ ] globe regression PASS
- [ ] semantic/data regression PASS
- [ ] typecheck PASS
- [ ] lint 0 errors
- [ ] build PASS
- [ ] visual QA PASS

## 18. Scope Exclusions
하지 말 것:
- WO-W1
- LLM/RAG/Ask History Atlas
- K2–K5 재계산
- source/place enrichment
- polygon repair
- causal inference/forecasting
- Cesium 대규모 rewrite
- 새로운 UI redesign
- Time Bar orientation 변경

## 19. 최종 보고 형식
```text
Project Alexandria — WO-UI1-HF1 Knowledge Panel Left-Side Layout Hotfix Report

1. Status
PASS / PARTIAL / BLOCKED

2. Root Cause
Previous layout:
Overlap mechanism:

3. Implementation
Knowledge Panel position:
Time Bar position:
Layout method:
Shared sizing variable:
Files changed:

4. Desktop Validation
1920×1080:
1440×900:
1366×768:

5. Tablet / Mobile
1024×768:
768×1024:
390×844:
Responsive behavior:

6. Overlap Validation
Panel ∩ Time Bar:
Automated assertion:
Pointer interaction:

7. Knowledge UI Regression
Overview:
Timeline:
Territory:
Events:
Relationships:
Patterns:

8. Globe / Time Regression
Globe:
Polygon rendering:
Polygon selection:
Camera:
Time selection:
Time synchronization:
Deep links:

9. Semantic/Data Regression
K artifacts changed:
Blocked leakage:
Causal wording:
Predictive wording:

10. Visual QA
Screenshots:
PASS/FAIL:

11. Tests
Unit:
Integration:
E2E:
Typecheck:
Lint:
Build:

12. Remaining Issues

13. Recommendation
WO-UI1 FINAL ACCEPTANCE READY / NOT READY
```

## 20. OMP 실행용 PROMPT
### PROMPT START
You are the lead product engineer for History Atlas / Project Alexandria.

WO-UI1 passed engineering tests, but manual user acceptance testing found a layout defect: the vertical Time Selection Bar and Knowledge/Entity Panel overlap because both occupy the right side.

The product decision is fixed:
**KEEP the vertical Time Selection Bar on the RIGHT.**
**MOVE the Knowledge / Entity Panel to the LEFT.**

This is WO-UI1-HF1 — Knowledge Panel Left-Side Layout Hotfix v0.1.

First inspect the actual current layout implementation. Do not assume class names or CSS structure. Implement the smallest structurally correct change.

Required desktop layout:
`LEFT Knowledge Panel | CENTER Cesium Globe | RIGHT Time Selection Bar`

Preserve the Time Selection Bar's vertical orientation, right-side position, year selection, styling unless minor spacing is needed, and synchronization.

Move the Knowledge Panel from right to left while preserving Overview, Timeline, Territory, Events, Relationships, Patterns, relationship navigation, pattern evidence drill-down, and deep links.

Update positioning, animation direction, borders/shadows, close behavior, responsive rules, and focus/pointer behavior as required.

Do not fix overlap with z-index alone. Inspect existing left-side controls and resolve actual collisions minimally. Use a single source of truth for panel width where practical.

Mandatory invariant:
`boundingRect(KnowledgePanel) ∩ boundingRect(TimeSelectionBar) = EMPTY`

Add a regression assertion for this.

Test viewports:
1920×1080, 1440×900, 1366×768, 1024×768, 768×1024, 390×844.

On mobile, do not force desktop dual sidebars if usability suffers. Ensure interactive controls do not overlap.

Do NOT modify K2/K3/K4/K5, knowledge semantics, provenance/confidence, entity mapping, historical data, or polygon data.

Do not start WO-W1, LLM, RAG, Ask History Atlas, causal inference, forecasting, or source/place enrichment.

Run unit tests, browser/integration smoke, existing E2E if available, typecheck, lint, build, and visual QA. Verify all existing Globe and Knowledge UI functions.

Stop after this hotfix and use the exact final report format above.
### PROMPT END
