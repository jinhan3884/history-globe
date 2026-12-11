# Project Alexandria / History Atlas
## OMP(Oh My Pi) 상세 작업지시서
### 작업명: Source Data Validation & Quality Gate v0.1

## 0. 작업 배경

History Atlas는 현재 다음 3종류의 핵심 원천데이터를 사용한다.

1. Historical Polygon / Time
2. Wikidata
3. Wikipedia

이 자료들은 이후 Knowledge Graph와 Derived Knowledge의 원천이 된다.
따라서 현재 단계에서는 Knowledge Graph 확장보다 먼저 다음을 수행한다.

> 원천데이터 자체의 결함을 자동 검출하고, 세 원천 간의 불일치를 교차검증하며, 파생지식 생성에 사용 가능한 데이터와 사용하면 안 되는 데이터를 구분한다.

이 작업의 목적은 역사적 사실의 절대적 진실을 자동 판정하는 것이 아니다. 목적은 다음이다.

- 기계적으로 발견 가능한 결함을 최대한 탐지
- 잘못된 entity mapping 탐지
- 시간 모순 탐지
- 공간/geometry 결함 탐지
- Wikidata/Wikipedia/Polygon 간 cross-source inconsistency 탐지
- provenance 확보
- confidence / validation status 부여
- downstream KG/Derived Knowledge가 신뢰 가능한 source만 사용하도록 gate 제공

---

## 1. 기존 KG v0.1 작업 취소 관련 처리 원칙

기존 `Knowledge Graph v0.1` 작업은 중단되었으므로 OMP는 먼저 repository를 audit하여 기존 작업에서 생성된 변경사항을 분류한다.

절대 기존 변경사항을 무조건 삭제하거나 덮어쓰지 않는다.

### A. KEEP
Source QA 이후에도 그대로 사용할 수 있는 것.

예:
- ontology type 정의
- node/edge interface
- provenance type
- asserted / derived 구분
- entity ID 유지 원칙
- SpatialState 개념
- documentation skeleton
- pure helper utility

### B. PAUSE
향후 KG 작업에서 사용할 수 있지만 지금 활성화하면 안 되는 것.

예:
- KG builder
- nodes.json / edges.json generation
- NEXT_SPATIAL_STATE 생성
- Wikidata fact → graph edge transform
- graph query helper
- derived knowledge generation

이 코드는 삭제하지 말고 비활성화하거나 별도 상태로 유지한다.

### C. REMOVE / REVERT CANDIDATE
잘못된 source를 이미 KG에 넣었거나 현재 QA gate를 우회하게 만드는 코드.

예:
- validation 없이 KG를 production build에 강제 포함
- ambiguous mapping을 confirmed로 처리
- source/provenance 없는 edge 생성
- polygon anomaly를 그대로 derived fact로 사용
- runtime에서 무검증 entity auto-match

삭제 여부는 실제 diff를 보고 판단한다.

---

## 2. 최우선 작업: Repository Audit

OMP는 구현 전에 반드시 현재 repository를 조사한다.

확인할 항목:
- polygon files / schema
- time/year fields
- entity registry
- wikidata mapping files
- wikidata facts/cache
- wikipedia sitelink/summary data
- provenance fields
- existing KG work
- modified/new files
- ontology/builder/generated artifacts/tests/docs

먼저 다음 형식으로 보고한다.

```text
Source QA Pre-Audit

1. Current source inputs
Polygon:
Entity Registry:
Wikidata:
Wikipedia:

2. Existing KG v0.1 changes
KEEP:
PAUSE:
REMOVE/REVERT CANDIDATE:

3. Risks found

4. Recommended preservation plan

5. Files that will be modified for Source QA
```

---

## 3. Source QA Framework

모든 원천데이터는 공통적으로 다음 7개 품질축을 갖는다.

```text
1. Completeness
2. Validity
3. Consistency
4. Identity
5. Temporal validity
6. Spatial validity
7. Provenance
```

---

## 4. Validation Status Model

공통 상태:

```text
VALIDATED
PROBABLE
AMBIGUOUS
CONFLICT
INVALID
UNMATCHED
UNKNOWN
```

의미:
- VALIDATED: 자동검증 기준을 모두 통과
- PROBABLE: 핵심 검사는 통과하나 일부 불확실성 존재
- AMBIGUOUS: entity/source interpretation이 둘 이상 가능
- CONFLICT: 원천 간 모순 존재
- INVALID: 형식/geometry/time 등 명백한 오류
- UNMATCHED: 외부 entity/source와 매칭 실패
- UNKNOWN: 판단 정보 부족

---

## 5. Confidence Model

필요하면 0~1 confidence를 사용한다. 단, 역사적 진실 확률이 아니라 데이터 품질 및 매칭 신뢰도를 의미한다.

```json
{
  "status": "PROBABLE",
  "confidence": 0.91,
  "checks": {
    "identity": 0.95,
    "temporal": 1.0,
    "spatial": 0.90,
    "cross_source": 0.80
  }
}
```

---

## 6. Wikidata Validation

### 6.1 Entity Resolution Validation
이름 문자열만으로 confirmed 처리하지 않는다.
최소 다음을 함께 사용한다.

```text
name
entity type
historical period
geographic region
```

가능하면 aliases, inception/dissolution, description도 사용한다.

### 6.2 Wikidata field validation
자동검사:
- QID format
- label exists
- entity type plausibility
- inception <= dissolution
- malformed date
- duplicate/conflicting claims
- missing important fields warning

multiple capitals, multiple predecessor/successor는 자동 오류로 판정하지 않는다.

---

## 7. Wikipedia Validation

Wikipedia는 narrative/context source로 취급한다.

자동검사:
- sitelink exists
- page resolves
- canonical page exists
- summary non-empty
- expected language
- title/entity plausibility
- redirect handling
- disambiguation detection if possible
- Wikidata ↔ Wikipedia sitelink consistency

Wikipedia prose를 parsing하여 새로운 graph fact를 만들지 않는다.

---

## 8. Polygon / Geometry Validation

Polygon은 향후 Temporal Change Engine의 핵심 source이므로 엄격히 검증한다.

### 8.1 Structural validation
- valid GeoJSON
- supported geometry type
- empty geometry / coordinates
- malformed ring
- ring closure
- self-intersection where detectable
- invalid topology
- longitude/latitude range

좌표 범위:
```text
longitude: -180 to +180
latitude:  -90 to +90
```

### 8.2 Geometry anomaly detection
가능하면 계산:
- bounding box
- centroid
- area
- geometry part count
- tiny slivers
- extreme coordinate jumps
- duplicate geometry
- near-duplicate geometry

원본 geometry는 자동 수정하지 않는다. 검출과 보고가 우선이다.

---

## 9. Temporal Validation

검사:
- parseable year/date
- validFrom <= validTo
- duplicate time slice
- impossible ordering
- suspicious large temporal gap
- entity lifespan vs polygon year

예:
```text
Wikidata: inception=330, dissolution=1453
Polygon: year=1600
```
→ `CONFLICT` 또는 강한 warning. 자동 삭제 금지.

---

## 10. Spatial Cross-Validation

Wikidata geographic region/location과 History Atlas polygon 위치가 크게 충돌하는지 검사한다.
가능한 경우:
- centroid continent
- bounding box continent
- polygon-region overlap
- expected region

예:
```text
Wikidata: Europe
Polygon centroid: South America
```
→ strong warning / conflict

새로운 무거운 dependency는 필요할 때만 도입한다.

---

## 11. Cross-Source Consistency Validation

```text
Polygon
   ↕
Entity Registry
   ↕
Wikidata
   ↕
Wikipedia
```

필수 검증:
- Polygon name vs Entity Registry vs Wikidata label/aliases vs Wikipedia title
- Polygon year vs Wikidata inception/dissolution
- History Atlas entity type vs Wikidata entity class/type
- polygon geographic context vs Wikidata region/location where feasible
- Wikidata sitelink vs 실제 Wikipedia page

---

## 12. Source Record Validation Output

권장 구조:

```json
{
  "entity_id": "ha:polity:ottoman_empire",
  "overall_status": "VALIDATED",
  "confidence": 0.97,
  "wikidata": {"status": "VALIDATED", "confidence": 0.98, "issues": []},
  "wikipedia": {"status": "VALIDATED", "confidence": 0.97, "issues": []},
  "polygon": {"status": "VALIDATED", "confidence": 0.96, "issues": []},
  "cross_source": {"status": "VALIDATED", "confidence": 0.96, "issues": []}
}
```

---

## 13. Derivation Eligibility Gate

각 entity / spatial state에 대해 downstream derived knowledge 생성 가능 여부를 명시한다.

기본 규칙:
```text
VALIDATED → allowed
PROBABLE → allowed with warning
AMBIGUOUS → blocked
CONFLICT → blocked
INVALID → blocked
UNMATCHED → blocked for external-source derivation
UNKNOWN → blocked unless explicitly supported
```

---

## 14. Confidence Propagation Rule

향후 derived knowledge는 source 품질을 상속한다.

기본 원칙:
```text
derived confidence <= minimum confidence of required source records
```

이번 작업에서는 derived knowledge를 만들지 않는다. 정책/interface만 정의한다.

---

## 15. Automated Validation Pipeline

권장 구조:

```text
scripts/
├── validate-sources.ts
├── validate-wikidata.ts
├── validate-wikipedia.ts
├── validate-polygons.ts
└── validate-cross-source.ts
```

실행 예:
```text
npm run validate:sources
```

출력 예:
```text
data/validation/
├── source-validation.json
├── wikidata-validation.json
├── wikipedia-validation.json
├── polygon-validation.json
├── cross-source-validation.json
├── derivation-eligibility.json
├── manual-review-queue.json
└── validation-stats.json
```

---

## 16. Manual Review Queue

자동검사 결과 중 다음만 review queue로 보낸다.

```text
AMBIGUOUS
CONFLICT
INVALID
UNMATCHED
low-confidence PROBABLE
```

각 item에는:
- entity_id
- source
- issue type
- current value
- conflicting value
- reason
- suggested review action

을 포함한다.

---

## 17. Sampling QA

자동검증 자체의 오류를 잡기 위해 sample list를 만든다.

최소:
```text
Random sample
Critical/high-importance sample
Flagged/error-biased sample
```

권장 초기 목표:
```text
Random: 50~100
Critical: 50~100
Flagged: 50~100
```

수동 검토를 자동 완료했다고 표시하지 않는다.

---

## 18. Quality Report

최소 다음 통계를 생성한다.

```text
SOURCE DATA QUALITY REPORT

Entities:
Spatial states:
Polygon features:

Wikidata
VALIDATED:
PROBABLE:
AMBIGUOUS:
CONFLICT:
INVALID:
UNMATCHED:

Wikipedia
VALIDATED:
MISSING:
AMBIGUOUS:
INVALID:

Polygon
VALID:
WARNING:
INVALID:

Temporal
PASS:
WARNING:
CONFLICT:

Cross-source
VALIDATED:
PROBABLE:
AMBIGUOUS:
CONFLICT:

Derivation eligibility
ALLOWED:
ALLOWED_WITH_WARNING:
BLOCKED:
```

UI dashboard는 필수가 아니다. CLI summary + JSON이면 충분하다.

---

## 19. 기존 KG v0.1 작업과의 연결

### 유지
- ontology
- provenance schema
- internal entity ID
- SpatialState concept
- clean type definitions

### 중지
Source QA PASS 전까지 production pipeline에서 실행하지 않는다.

```text
KG builder
Temporal derived edge generation
Wikidata → graph edge generation
NEXT_SPATIAL_STATE generation
derived knowledge generation
```

### KG 재개 조건
```text
Source Validation pipeline PASS
Derivation eligibility generated
No INVALID geometry used
No AMBIGUOUS entity mapping used
No unresolved CONFLICT used in derivation
Provenance available
Manual review policy documented
```

---

## 20. 범위 밖

이번 작업에서 하지 말 것:
- KG 확장
- Neo4j
- PostGIS
- Event ingestion
- Person ingestion
- causal inference
- Temporal Change Engine
- expansion/contraction derived facts
- AI chatbot
- RAG
- embeddings
- automatic historical truth correction
- Wikipedia prose fact extraction
- automatic geometry repair
- destructive overwrite of original source data

---

## 21. 문서 산출물

```text
docs/SOURCE_DATA_VALIDATION_V0_1.md
docs/SOURCE_QA_POLICY_V0_1.md
docs/MANUAL_REVIEW_GUIDE_V0_1.md
```

---

## 22. Acceptance Criteria

```text
[ ] Existing source datasets audited
[ ] Previous KG changes classified KEEP / PAUSE / REMOVE-CANDIDATE
[ ] Wikidata entity resolution validation implemented
[ ] Wikidata logical checks implemented
[ ] Wikipedia sitelink/page validation implemented
[ ] Polygon structural validation implemented
[ ] Polygon anomaly checks implemented
[ ] Temporal consistency checks implemented
[ ] Cross-source validation implemented
[ ] Validation statuses assigned
[ ] Confidence model implemented or documented
[ ] Derivation eligibility generated
[ ] Manual review queue generated
[ ] Validation statistics generated
[ ] Sampling QA list generated
[ ] Original source data remains untouched
[ ] Existing globe regression test passes
[ ] Existing Knowledge Panel regression test passes
[ ] Production build passes
[ ] Documentation complete
```

---

## 23. 최종 보고 형식

```text
Project Alexandria — Source Data Validation & Quality Gate v0.1 Work Report

1. Status
PASS / PARTIAL / BLOCKED

2. Existing Sources
Polygon:
Entity Registry:
Wikidata:
Wikipedia:

3. Previous KG v0.1 Work
KEEP:
PAUSE:
REMOVE/REVERT CANDIDATE:

4. Validation Statistics

Wikidata
VALIDATED:
PROBABLE:
AMBIGUOUS:
CONFLICT:
INVALID:
UNMATCHED:

Wikipedia
VALIDATED:
MISSING:
AMBIGUOUS:
INVALID:

Polygon
VALID:
WARNING:
INVALID:

Temporal
PASS:
WARNING:
CONFLICT:

Cross-source
VALIDATED:
PROBABLE:
AMBIGUOUS:
CONFLICT:

5. Derivation Eligibility
Allowed:
Allowed with warning:
Blocked:

6. Manual Review Queue
Count:
Main issue categories:

7. Files Changed

8. Tests
Unit:
Integration:
Build:
Regression:

9. Remaining Risks

10. Recommendation
Ready / Not Ready to Resume KG v0.1
```

---

# 24. OMP 실행용 PROMPT

## PROMPT START

You are the lead engineer for **History Atlas / Project Alexandria**.

The previously started **Knowledge Graph v0.1** task was cancelled because the project must validate its source data before building or expanding derived knowledge.

Do not delete the partially completed KG work blindly.

Your first responsibility is to audit and classify all existing KG-related changes into:

- KEEP
- PAUSE
- REMOVE / REVERT CANDIDATE

Preserve reusable ontology/type/provenance work where appropriate.
Pause KG builders and derived knowledge generation until source validation passes.

Your primary task is now:

> **Build History Atlas Source Data Validation & Quality Gate v0.1**

The source layer consists primarily of:
1. historical polygons / time slices
2. Wikidata
3. Wikipedia

The purpose is not to determine absolute historical truth. The purpose is to detect machine-detectable defects, incorrect entity resolution, temporal inconsistencies, spatial anomalies, source conflicts, missing provenance, and records that must not be used for downstream derivation.

### Mandatory first action
Inspect the actual repository and report:
1. polygon source files and schema
2. entity registry location/schema
3. Wikidata mappings and knowledge fields
4. Wikipedia sitelinks/summaries
5. provenance fields
6. existing tests/build scripts
7. all files changed or created by the cancelled KG v0.1 work
8. classification of those changes into KEEP / PAUSE / REMOVE-CANDIDATE
9. proposed files to modify for Source QA

Do not make a broad architectural refactor before this audit.

### Validation framework
Implement quality checks around:
- Completeness
- Validity
- Consistency
- Identity
- Temporal validity
- Spatial validity
- Provenance

Use statuses:
- VALIDATED
- PROBABLE
- AMBIGUOUS
- CONFLICT
- INVALID
- UNMATCHED
- UNKNOWN

Confidence values may be used, but they represent source/matching quality, not probability of historical truth.

### Wikidata validation
Do not confirm mappings using name matching alone. Use where available:
- name
- aliases
- entity type
- historical period
- geographic region
- inception/dissolution
- description

Check malformed QID, missing label, implausible type, inception > dissolution, malformed dates, duplicate/conflicting claims. Multiple capitals or predecessor/successor claims are not automatically errors.

### Wikipedia validation
Treat Wikipedia primarily as narrative/context. Validate sitelink, page resolution, canonical page, redirect handling, summary, language, title/entity plausibility, disambiguation if detectable, and Wikidata sitelink consistency. Do not parse Wikipedia prose into new historical facts in this task.

### Polygon validation
Check GeoJSON validity, supported geometry type, empty geometry, malformed coordinates, ring closure, self-intersection where detectable, topology, coordinate range, bbox, centroid, area, suspicious tiny slivers, extreme geometries, duplicates/near-duplicates where practical. Do not automatically repair original polygons.

### Temporal validation
Check parseable year/date, validFrom <= validTo, duplicate time slice, suspicious gaps, entity lifespan vs polygon year, and obvious ordering conflicts. A polygon outside Wikidata lifespan should normally be marked CONFLICT or warning rather than deleted.

### Cross-source consistency
Compare Polygon name, History Atlas Entity Registry, Wikidata labels/aliases/type, Wikipedia title, Polygon year vs Wikidata lifespan, polygon geographic context vs Wikidata region/location where feasible, and Wikidata sitelink vs actual Wikipedia page.

### Derivation eligibility
Generate a downstream gate:
- VALIDATED → allowed
- PROBABLE → allowed with warning
- AMBIGUOUS → blocked
- CONFLICT → blocked
- INVALID → blocked
- UNMATCHED → blocked for external-source derivation
- UNKNOWN → blocked unless explicitly supported

### Confidence propagation
Define:
> Derived knowledge confidence must not exceed the minimum confidence of the required source records.

Do not generate derived knowledge in this task.

### Outputs
Create validation artifacts such as:
```text
data/validation/source-validation.json
data/validation/wikidata-validation.json
data/validation/wikipedia-validation.json
data/validation/polygon-validation.json
data/validation/cross-source-validation.json
data/validation/derivation-eligibility.json
data/validation/manual-review-queue.json
data/validation/validation-stats.json
```
Adapt paths to the actual repository if needed.

### Manual review queue
Flag AMBIGUOUS, CONFLICT, INVALID, UNMATCHED, and low-confidence PROBABLE. Each item must include entity_id, source, issue type, current value, conflicting value if any, reason, and suggested review action.

### Sampling QA
Generate review samples for random records, critical/high-importance entities, and flagged/error-biased records. Do not claim manual historical validation has occurred unless it actually has.

### Existing KG work
Preserve reusable ontology, provenance schema, internal entity IDs, SpatialState concepts, and clean types. Pause KG builders, graph artifact generation, Wikidata → edge transformation, NEXT_SPATIAL_STATE generation, and derived knowledge generation until Source QA is complete.

### Scope exclusions
Do not implement Neo4j, PostGIS, Event Layer, Person Layer, Temporal Change Engine, expansion/contraction facts, causal inference, AI chatbot, RAG, embeddings, automatic Wikipedia fact extraction, automatic polygon repair, or destructive source overwrite.

### Final PASS criteria
PASS requires source audit complete, cancelled KG changes classified, Wikidata/Wikipedia/polygon/temporal/cross-source validation implemented, derivation eligibility generated, manual review queue generated, validation statistics generated, original source preserved, globe and Knowledge Panel regression pass, production build pass, and documentation complete.

### Final report format
Use exactly the report format defined in Section 23.

Do not resume KG v0.1 automatically. Finish Source QA, report results, and wait for explicit instruction.

## PROMPT END
