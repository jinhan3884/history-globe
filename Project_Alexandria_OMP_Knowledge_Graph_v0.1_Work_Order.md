# Project Alexandria / History Atlas
## OMP(Oh My Pi) 상세 작업지시서
### 작업명: History Atlas Spatio-Temporal Knowledge Graph v0.1 구축

## 0. 작업 목적
현재 History Atlas는 시대별 역사적 정치체 Polygon, 시간 정보, History Atlas Entity Registry, Wikidata QID 연결, Wikidata structured facts, Wikipedia summary/canonical link, Polygon click → Knowledge Panel을 이미 보유하거나 바로 연결 가능한 상태라고 가정한다.

이번 작업의 목적은 새로운 대규모 역사 데이터를 수집하는 것이 아니다. 현재 보유 자료를 Knowledge Graph 구조로 정리하여 History Atlas의 K(Knowledge) Layer v0.1을 만드는 것이다.

> **Polity + Time + Geometry + External Knowledge + Provenance를 하나의 Spatio-Temporal Knowledge Graph로 표현한다.**

이번 단계에서는 Graph Database를 도입하는 것이 목적이 아니다. Knowledge Graph는 먼저 논리적 데이터 모델과 관계 구조로 만든다.

```text
Entity
  │
  ├── relationship → Entity
  ├── spatialState → Geometry
  ├── validAt / validFrom / validTo
  └── provenance
```

## 1. 프로젝트 현재 상태
OMP는 작업 시작 전에 실제 repository를 조사하여 다음이 존재하는지 확인한다.

- Entity Registry
- `entity_id`
- Wikidata QID
- Knowledge JSON 또는 fetcher
- Wikipedia summary
- Historical polygon source
- year/time structure
- polygon click handler
- Knowledge Panel
- 기존 build/test 구조

기존 구현이 본 작업지시서와 다르면 실제 코드를 우선한다. 단, 아래 원칙은 유지한다.

## 2. 핵심 설계 원칙
### 2.1 Knowledge Graph ≠ Graph Database
이번 작업에서는 Neo4j, RDF store, graph DB를 도입하지 않는다. v0.1은 TypeScript types + JSON + static/generated data + pure transformation scripts로 충분하다. 향후 필요 시 Neo4j/PostgreSQL/RDF로 옮길 수 있도록 데이터 모델만 clean하게 만든다.

### 2.2 Wikidata QID는 Primary Key가 아니다
History Atlas 자체 ID를 유지한다.

```json
{
  "entity_id": "ha:polity:roman_empire",
  "wikidata_id": "Q2277"
}
```

Knowledge Graph 내부 node 식별자는 History Atlas ID를 사용한다.

### 2.3 Polygon과 Entity는 분리한다
한 정치체는 여러 시점의 geometry를 가질 수 있다.

```text
Roman Empire
   ├── SpatialState @ 100
   ├── SpatialState @ 200
   └── SpatialState @ 300
```

### 2.4 시간은 1급 데이터로 취급한다
가능하면 모든 historical fact는 `valid_at`, `valid_from`, `valid_to`를 가질 수 있어야 한다. 값이 없으면 null 가능.

### 2.5 출처(Provenance)를 반드시 유지한다
Wikidata source와 History Atlas 자체 계산값을 구분한다.

### 2.6 자동 생성 사실과 외부 출처 사실을 구분한다
최소 `asserted`와 `derived`를 구분한다. `inferred`는 추후 reasoning layer에서 추가한다.

## 3. Knowledge Graph v0.1 Ontology
### 3.1 Node Types
필수:
- Polity
- Place
- SpatialState
- Source

선택적/향후 확장:
- Event
- Person

이번 v0.1에서는 Event/Person을 본격 수집하지 않는다.

### 3.2 Edge / Relationship Types
필수:
- `HAS_SPATIAL_STATE`
- `CAPITAL_OF`
- `PREDECESSOR_OF`
- `SUCCESSOR_OF`
- `HAS_EXTERNAL_ID`
- `HAS_SOURCE`

선택적으로 실제 current data에 값이 있을 경우:
- `PART_OF`
- `LOCATED_IN`
- `NEXT_SPATIAL_STATE`

새 관계를 임의로 만들지 않는다.

### 3.3 Temporal predicates
- `valid_at`
- `valid_from`
- `valid_to`

### 3.4 Spatial predicates
- `geometry_ref`
- `geometry_type`
- `area`
- `centroid`

단, `area`와 `centroid`는 기존 코드에서 안전하게 계산 가능할 때만 생성한다.

## 4. 권장 데이터 모델
### 4.1 Node
```ts
export type NodeType = "polity" | "place" | "spatial_state" | "source";

export interface KGNode {
  id: string;
  type: NodeType;
  label: string;
  properties?: Record<string, unknown>;
  externalIds?: { wikidata?: string };
  provenance?: Provenance[];
}
```

### 4.2 Edge
```ts
export type EdgeType =
  | "HAS_SPATIAL_STATE"
  | "CAPITAL_OF"
  | "PREDECESSOR_OF"
  | "SUCCESSOR_OF"
  | "HAS_EXTERNAL_ID"
  | "HAS_SOURCE"
  | "PART_OF"
  | "LOCATED_IN"
  | "NEXT_SPATIAL_STATE";

export interface KGEdge {
  id: string;
  from: string;
  to: string;
  type: EdgeType;
  validAt?: string | number | null;
  validFrom?: string | number | null;
  validTo?: string | number | null;
  factType: "asserted" | "derived";
  provenance: Provenance[];
}
```

### 4.3 Provenance
```ts
export interface Provenance {
  source: "historyatlas" | "wikidata" | "wikipedia";
  sourceId?: string | null;
  sourceUrl?: string | null;
  retrievedAt?: string | null;
  method?: string | null;
}
```

### 4.4 SpatialState
SpatialState는 별도 node로 표현한다.

```json
{
  "id": "ha:spatial:roman_empire:100",
  "type": "spatial_state",
  "label": "Roman Empire @ 100",
  "properties": {
    "year": 100,
    "geometry_ref": "feature:123"
  }
}
```

## 5. 구축 단계
### Gate 1 — Repository Audit
현재 Knowledge Layer가 실제로 어떻게 구현되어 있는지 확인한다.

조사 항목:
1. Entity Registry 파일
2. entity schema
3. polygon data location
4. time/year representation
5. Wikidata data location
6. Wikipedia summary location
7. current knowledge builder
8. source/provenance fields
9. tests
10. build scripts

보고 항목:
```text
Current data sources:
Entity count:
Polygon feature count:
Available Wikidata fields:
Available Wikipedia fields:
Available temporal fields:
Existing provenance:
Recommended KG integration point:
```

### Gate 2 — Ontology v0.1 정의
`src/kg/ontology.ts` 또는 동등한 위치에 NodeType, EdgeType, factType, temporal fields, provenance schema 정의.

문서 생성:
`docs/HISTORY_ATLAS_ONTOLOGY_V0_1.md`

포함 내용:
- scope
- node types
- edge types
- temporal semantics
- provenance semantics
- exclusions
- extension rules

### Gate 3 — Entity → KG Node 변환
현재 Entity Registry를 polity KG node로 변환한다.

필수:
- 기존 entity_id 보존
- label 보존
- Wikidata ID 보존
- aliases 가능하면 보존
- source metadata 보존
- deterministic 변환

### Gate 4 — Polygon → SpatialState Node 변환
각 historical polygon/time slice를 SpatialState node로 만든다.

```text
feature 123 / Roman Empire / year=100
→ ha:spatial:roman_empire:100
```

그리고 polity에서 `HAS_SPATIAL_STATE` edge를 생성한다. 원본 geometry는 그대로 유지하고 가능하면 `geometry_ref`를 사용한다.

### Gate 5 — Wikidata facts → Edges
현재 확보된 structured facts를 graph edge로 변환한다.

예:
```text
Roman Empire → CAPITAL_OF → Rome
Roman Empire → PREDECESSOR_OF → Roman Republic
Roman Empire → SUCCESSOR_OF → ...
```

주의:
- source 없는 관계 생성 금지
- null이면 edge 생성 금지
- string 값을 그대로 object node처럼 쓰지 말 것
- 연결 대상이 registry에 없으면 최소 external node 생성 규칙을 명시할 것

### Gate 6 — Graph Builder
예: `scripts/build-kg.ts`

입력:
- Entity Registry
- Historical polygon metadata
- Knowledge data
- Wikidata mapping
- provenance

출력:
```text
data/kg/nodes.json
data/kg/edges.json
data/kg/stats.json
```

### Gate 7 — Graph Validation
필수 검증:
- duplicate node IDs 없음
- empty label 없음
- invalid node type 없음
- 모든 edge endpoint 존재
- invalid edge type 없음
- invalid time range 없음
- duplicate edge 검사
- provenance integrity

### Gate 8 — Derived Temporal Knowledge v0.1
같은 polity의 연속 시점 SpatialState를 `NEXT_SPATIAL_STATE`로 연결한다.

```text
Roman Empire @ 100
   ↓ NEXT_SPATIAL_STATE
Roman Empire @ 200
```

조건:
- 동일 entity
- 명확한 연도 순서
- `factType = derived`
- `source = historyatlas`
- `method = temporal_ordering`

영역 팽창/축소율 계산은 optional이다. 면적 계산이 안정적일 때만 구현한다.

### Gate 9 — Query Helper
Graph DB 없이 간단한 helper 제공.

예:
```ts
getNode(id)
getOutgoingEdges(id)
getIncomingEdges(id)
getSpatialStatesForEntity(entityId)
getSuccessors(entityId)
getPredecessors(entityId)
getCapital(entityId)
```

### Gate 10 — Tests / Build / Documentation
필수 테스트:
- polity node creation
- spatial state creation
- external node creation
- duplicate prevention
- spatial state edge
- capital edge
- predecessor/successor edge
- source preservation
- invalid target detection
- ordered spatial states
- invalid date range
- missing year
- asserted vs derived
- Wikidata source
- History Atlas source

Regression:
- 기존 globe 동작
- polygon rendering
- Knowledge Panel
- existing build

## 6. 이번 작업에서 하지 말 것
- Neo4j
- RDF triple store
- SPARQL server
- PostgreSQL/PostGIS
- Event 전체 수집
- Battle/War/Treaty 전체 수집
- Person graph
- AI chatbot
- RAG
- vector DB
- embeddings
- causal inference
- historical truth scoring
- graph visualization UI
- edge arrows on globe
- recommendation engine
- counterfactual reasoning
- full History Data Hub

## 7. 권장 폴더 구조
```text
src/
├── kg/
│   ├── types.ts
│   ├── ontology.ts
│   ├── builder.ts
│   ├── validators.ts
│   ├── query.ts
│   └── transforms/
│       ├── entities.ts
│       ├── spatialStates.ts
│       └── wikidata.ts
scripts/
├── build-kg.ts
└── validate-kg.ts

data/
└── kg/
    ├── nodes.json
    ├── edges.json
    └── stats.json

docs/
├── HISTORY_ATLAS_ONTOLOGY_V0_1.md
└── KNOWLEDGE_GRAPH_V0_1.md
```

## 8. 필수 통계
```text
Total nodes:
Polity nodes:
Place nodes:
SpatialState nodes:
Source nodes:

Total edges:
HAS_SPATIAL_STATE:
CAPITAL_OF:
PREDECESSOR_OF:
SUCCESSOR_OF:
NEXT_SPATIAL_STATE:

Asserted facts:
Derived facts:

Edges with provenance:
Edges without provenance:

Validation errors:
Validation warnings:
```

## 9. 완료 조건
```text
[ ] Ontology v0.1 정의
[ ] 기존 entity가 KG node로 변환됨
[ ] polygon/time slice가 SpatialState node로 변환됨
[ ] polity → spatial state edge 생성
[ ] Wikidata facts가 edge로 변환됨
[ ] provenance 유지
[ ] asserted / derived 구분
[ ] graph JSON 생성 가능
[ ] validation PASS
[ ] query helper 동작
[ ] tests PASS
[ ] production build PASS
[ ] 기존 globe regression 없음
[ ] 기존 Knowledge Panel regression 없음
[ ] 문서 작성
```

## 10. OMP가 반드시 피해야 할 행동
- 기존 globe 재작성
- 기존 Knowledge Layer 재설계
- Wikidata QID를 primary key로 변경
- Neo4j부터 도입
- 원본 polygon overwrite
- relationship fabrication
- source 없는 역사적 사실 생성
- Wikipedia 문장을 parsing하여 무검증 관계 생성
- causal edge 자동 생성
- Event/Person domain으로 범위 확장
- 테스트 없이 PASS 선언

## 11. 최종 산출물
최소 산출물:
```text
src/kg/*
scripts/build-kg.ts
scripts/validate-kg.ts

data/kg/nodes.json
data/kg/edges.json
data/kg/stats.json

docs/HISTORY_ATLAS_ONTOLOGY_V0_1.md
docs/KNOWLEDGE_GRAPH_V0_1.md
```

## 12. 최종 보고 형식
```text
Project Alexandria — Knowledge Graph v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Existing Inputs
- Entity Registry:
- Polygon source:
- Wikidata source:
- Wikipedia source:

3. Ontology
Node types:
Edge types:
Temporal model:
Provenance model:

4. Graph Statistics
Total nodes:
Polity:
Place:
SpatialState:
Source:

Total edges:
HAS_SPATIAL_STATE:
CAPITAL_OF:
PREDECESSOR_OF:
SUCCESSOR_OF:
NEXT_SPATIAL_STATE:

5. Validation
Errors:
Warnings:

6. Derived Knowledge
Implemented:
Deferred:

7. Files Changed

8. Tests
Unit:
Integration:
Build:
Regression:

9. Remaining Risks

10. Recommended Next Step
```

## 13. OMP 실행용 PROMPT
아래 내용을 그대로 OMP에 전달한다.

---

### PROMPT START

You are the lead engineer for **History Atlas / Project Alexandria**.

The application already has a working historical globe, historical polity polygons, entity IDs, and a Knowledge Layer connected to Wikidata/Wikipedia or is currently finalizing that connection.

Your task is **not** to redesign the globe and **not** to introduce a graph database.

Your task is to build:

> **History Atlas Spatio-Temporal Knowledge Graph v0.1**

using the data that already exists in the repository.

The graph must combine:
- History Atlas polity entities
- historical time slices
- polygon/spatial-state references
- available Wikidata structured facts
- provenance
- simple temporal relationships

The key product idea is:

> History Atlas already has D and I. This task turns current structured information into K by representing entities, spatial states, time, and relationships as a graph.

#### Mandatory first action
Inspect the actual repository before implementing anything substantial.

Report:
1. Current Entity Registry location and schema.
2. Historical polygon file location and schema.
3. How time/year is represented.
4. Where Wikidata QIDs are stored.
5. Where Wikidata structured facts are stored or retrieved.
6. Where Wikipedia data is stored or retrieved.
7. Existing provenance fields.
8. Existing tests and build scripts.
9. Recommended integration point for the Knowledge Graph layer.

Do not assume these details.

#### Critical architecture rules
Do NOT use Wikidata QIDs as History Atlas internal primary keys. Preserve existing `entity_id`.

Do NOT treat polygons as polity entities. Represent each historical polygon/time slice as a separate SpatialState linked to the polity.

```text
ha:polity:roman_empire
        |
        | HAS_SPATIAL_STATE
        v
ha:spatial:roman_empire:100
```

Time must be first-class data. Use `validAt`, `validFrom`, `validTo` where applicable.

Every historical relationship must preserve provenance. Distinguish asserted facts and derived facts. Do not fabricate missing facts.

#### Ontology v0.1
Minimum node types:
- polity
- place
- spatial_state
- source

Minimum edge types:
- HAS_SPATIAL_STATE
- CAPITAL_OF
- PREDECESSOR_OF
- SUCCESSOR_OF
- HAS_EXTERNAL_ID
- HAS_SOURCE

Add only relationships actually supported by current data.

Optional:
- PART_OF
- LOCATED_IN
- NEXT_SPATIAL_STATE

#### Spatial-state rules
A single polity may have multiple geometries through time. Do not duplicate full geometry into graph JSON unless there is a strong reason. Prefer a stable `geometry_ref` pointing to the existing polygon feature/data. Keep original polygon source untouched.

#### Wikidata transformation
Transform only currently available structured facts into graph edges.

Examples:
```text
Polity --CAPITAL_OF--> Place
Polity --PREDECESSOR_OF--> Polity
Polity --SUCCESSOR_OF--> Polity
```

If the target entity does not exist in the History Atlas Entity Registry, create a minimal external node only if needed and clearly mark its provenance.

Do not parse Wikipedia prose into graph relationships in v0.1.

#### Derived temporal knowledge
Generate a simple temporal sequence for spatial states of the same polity:

```text
SpatialState@100
   |
   | NEXT_SPATIAL_STATE
   v
SpatialState@200
```

Mark this as:
```text
factType = derived
source = historyatlas
method = temporal_ordering
```

Area-based expansion/contraction is optional. Only implement it if geometry area calculation is reliable with the current data and libraries. If not reliable, defer it and report why.

#### Storage
Do not introduce Neo4j, RDF, SPARQL server, PostgreSQL, or PostGIS.

Use a simple generated graph artifact such as:
```text
data/kg/nodes.json
data/kg/edges.json
data/kg/stats.json
```

The logical graph model matters more than the database technology.

#### Validation
At minimum verify:
- unique node IDs
- all edge endpoints exist
- valid node types
- valid edge types
- no invalid time ranges
- no duplicate edges where inappropriate
- provenance exists for generated relationships
- asserted and derived facts are distinguishable

#### Query helper
Provide lightweight access functions such as:
```text
getNode
getOutgoingEdges
getIncomingEdges
getSpatialStatesForEntity
getCapital
getPredecessors
getSuccessors
```

No graph database is required.

#### Required implementation gates
Proceed in this order:
1. Repository audit
2. Ontology v0.1
3. Entity → KG node transformation
4. Polygon/time slice → SpatialState node transformation
5. Wikidata structured facts → graph edges
6. Graph builder and JSON output
7. Graph validation
8. NEXT_SPATIAL_STATE derived temporal edges
9. Query helper
10. Tests, production build, regression, documentation

#### Scope exclusions
Do NOT implement:
- Neo4j
- RDF database
- SPARQL server
- PostGIS
- event graph
- battle/treaty ingestion
- person graph
- AI chatbot
- RAG
- vector database
- embeddings
- causal inference
- graph visualization
- relationship arrows on the globe
- recommendation engine
- counterfactual reasoning
- full History Data Hub

#### Documentation
Create:
```text
docs/HISTORY_ATLAS_ONTOLOGY_V0_1.md
docs/KNOWLEDGE_GRAPH_V0_1.md
```

Document node model, edge model, time model, spatial-state model, provenance, asserted vs derived facts, build pipeline, validation, current limitations, and future extension points.

#### Final PASS criteria
PASS requires:
- ontology implemented
- graph artifacts generated
- graph validation successful
- existing entity IDs preserved
- spatial states represented
- available Wikidata facts represented as edges
- provenance retained
- derived temporal sequence implemented
- query helpers working
- tests pass
- production build passes
- existing globe still works
- existing Knowledge Panel still works
- documentation complete

Do not declare PASS just because graph JSON was generated.

#### Final report format
Use exactly:
```text
Project Alexandria — Knowledge Graph v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Existing Inputs

3. Ontology

4. Graph Statistics
Total nodes:
Polity:
Place:
SpatialState:
Source:

Total edges:
HAS_SPATIAL_STATE:
CAPITAL_OF:
PREDECESSOR_OF:
SUCCESSOR_OF:
NEXT_SPATIAL_STATE:

5. Validation
Errors:
Warnings:

6. Derived Knowledge
Implemented:
Deferred:

7. Files Changed

8. Tests
Unit:
Integration:
Build:
Regression:

9. Remaining Risks

10. Recommended Next Step
```

Stop and report before making any broad architectural refactor not required by this work order.

### PROMPT END

## 14. 본 작업 완료 후의 다음 단계
본 작업이 PASS되면 권장 순서는 다음과 같다.

```text
Knowledge Graph v0.1
       ↓
Temporal Change Engine
       ↓
Event Layer
       ↓
War / Battle / Treaty / Alliance
       ↓
Entity-to-Entity Relationship Graph
       ↓
Context-aware Historical Reasoning
       ↓
History Atlas W Layer
```

특히 다음 작업에서는 동일 polity의 연속 polygon을 비교하여 expansion / contraction / emergence / disappearance를 계산하는 Temporal Change Engine을 우선 검토한다. 이는 외부 지식의 단순 복제가 아니라 History Atlas 자체 geometry로 새로운 Knowledge를 생성하는 첫 단계다.
