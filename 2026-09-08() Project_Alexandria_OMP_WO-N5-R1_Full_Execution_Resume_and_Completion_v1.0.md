# Project Alexandria / History Atlas
## OMP WO-N5-R1 — 전체 콘텐츠 구축 재개 및 완료
### Resume Existing Execution · Complete the Full Inventory · Deploy the Full Historical Accounts

**우선순위:** CRITICAL
**실행 담당:** OMP (Oh My Pi)
**상위 기준:** `Project_Alexandria_OMP_WO-N5_Complete_Union_Historical_Narrative_v1.0.md`
**성격:** 새로운 PoC나 재설계가 아니라 이미 승인된 N5 전체 범위의 실행 재개·완료.

> 기존 결과를 보존하고 마지막 정상 체크포인트에서 계속 실행하라. 전체 코퍼스 수집, 합집합 구축, Narrative 저자화, 검증, 런타임 배포를 완료하라. 중간 보고나 향후 계획을 최종 완료로 대체하지 말 것.

## 0. 재개 배경과 목표

사용자는 어제 토큰 부족으로 중단된 뒤 충전 후 다시 작업지시를 내렸다. 재지시 이후 실제로 왜 중단되었는지는 아직 확인되지 않았으므로 실행 로그로 확인한다. 과거의 토큰 부족을 이번 재개를 거부하는 이유로 사용하지 않는다.

최근 OMP 보고 기준:

| 항목 | 보고 수치 |
|---|---:|
| 전체 Entity | 3,004 |
| 전체 Entity–Time Context | 8,467 |
| 코퍼스 검색 완료 Entity | 42 |
| 잔여 코퍼스 검색 | 약 2,962 |
| 승인 Narrative 배포 | 646 |
| 잔여 저자화 | 7,821 |
| PROBABLE Cause 인간 검토 대기 | 2 |
| 기존 매핑 이슈 | 54건으로 보고됨 |
| 최근 테스트 | 388/388 PASS로 보고됨 |

위 숫자는 마지막 보고 스냅샷이지 현재 디스크의 확정값이 아니다. 시작 시 실제 inventory, ledger, checkpoint, runtime index를 대조하여 최신 수치를 재산정한다. 이미 추가 완료된 결과는 보존하고 그 이후부터 계속한다. 42개 Entity나 646개 Narrative부터 무조건 다시 시작하지 않는다.

**최종 목표:** 전체 유효 Entity와 모든 지원 시간구간을 실제로 수집·통합·저자화·검증·배포한다. 새 20건/200건/653건 PoC를 만들거나 전체 작업을 또 다른 확산 계획으로 넘기지 않는다. 사용자는 전체 실행을 이미 승인했으므로 임의의 추가 승인 게이트를 만들지 말 것.

## 1. 최상위 제품 원칙 — 합집합

**Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph**

같은 Entity–Time 범위에서 W=Wikipedia 관련 역사적 사실, D=Wikidata 관련 역사적 사실, K=HA KG 관련 지식이라면 U=W∪D∪K이다. 세 자료원은 독립적으로 기여한다. Wikipedia-only, Wikidata-only, KG-only 사실은 다른 자료원에 중복이 없거나 K2 Change와 연결되지 않았다는 이유로 삭제하지 않는다. Cause 검증은 인과관계 주장에만 적용하며 일반 역사적 사실의 수집·보존 조건이 아니다.

동일 사실은 의미를 확인한 뒤 통합하고 모든 원출처·한정사·참조를 보존한다. 서로 다른 사실은 유지하며, 상충하는 내용은 임의로 하나로 합치지 않고 불확실성을 표시한다.

**재도입 금지:** 중요도에 따른 임의의 사실 생략, 고정 단어 수, top-k 사건·사실 선택, 짧은 Wikidata PID 화이트리스트, Wikipedia 패시지 캡/임의의 ±연도 창, Change-keyed Narrative 필수조건, KG/K2 일치 필터, LLM token-budget pruning, PoC-only 완료 범위. 운영상 API 요청·배치·context window는 유한할 수 있으나 분할·페이지네이션·체크포인트·후속 합성으로 모든 관련 정보를 처리한다. 운영 제한을 콘텐츠 누락의 근거로 사용하지 않는다.

관련 자료가 많으면 시대별 소제목, 여러 문단, 분할된 전체 서술을 사용한다. 긴 원문을 복제하라는 뜻이 아니라 역사적 사실을 보존하는 독창적 서술을 작성하라는 뜻이다. 출처 귀속·저작권·라이선스 준수는 유지한다.

## 2. 재개 전 실제 중단 원인 확인

`reports/wo-n5-resume/00-resume-state.md`에 다음을 기록한다.

- 토큰 부족으로 종료된 최초 세션과 충전 후 재지시 이후의 실제 실행 이력
- 재지시 원문과 이후 실행 명령, 시작·종료시각, 종료 코드
- 마지막 정상 체크포인트, 실패/재시도 로그, rate-limit 기록
- 토큰·모델 실행시간·프로세스 제한이 실제 발생했는지
- 현재 수집·저자화 프로세스의 실행/종료/대기 상태, 가능한 경우 PID·로그 위치
- 현재 Entity/Context/승인/배포/실패/보류 수와 최근 보고 이후 추가 진행 여부
- source cache, input fingerprint, runtime index의 일관성

확인되지 않은 사항은 UNKNOWN으로 둔다. 원인 조사만 하느라 정상 재개를 지연하지 말 것. 이미 정상 배치가 실행 중이면 중복 writer를 시작하지 않고 기존 프로세스를 확인·관리한다. 종료된 경우 마지막 일관된 체크포인트에서 재개한다. 기존 lock/lease를 사용하고, 오래된 lock은 소유 프로세스 생존 여부를 확인한 뒤 처리한다.

## 3. 전체 분모와 작업 큐 확정

현재 v2 Entity–Time inventory, context ledger, source cache, authoring artifacts, runtime indexes를 조사한다. 실제 저장소 경로를 사용하고 파일명이나 실행 명령을 추정하지 않는다. 전체 큐는 현재 유효한 Entity registry와 모든 지원 시간구간에서 생성하며 기존 PoC 대상에 한정하지 않는다.

단계별 상태를 분리한다: NOT_STARTED, SOURCE_RETRIEVAL_PENDING/IN_PROGRESS/COMPLETE, MAPPING_REVIEW_REQUIRED, UNION_PENDING/COMPLETE, AUTHORING_PENDING/IN_PROGRESS/COMPLETE, CLAIM_REVIEW_REQUIRED, HUMAN_REVIEW_REQUIRED, APPROVED, DEPLOYED, BLOCKED_EXTERNAL. 기존 schema에 맞게 구현하되 작성·승인·배포를 혼동하지 않는다.

Stable context_id, 입력 fingerprint, 유효 시간구간 규약을 유지한다. BCE/CE, 불규칙 관측시점, 반열린 구간과 마지막 닫힌 구간을 검증한다. 선택된 연도가 올바른 단일 기본 Context에 매핑되도록 한다.

기존 646 승인본은 source/evidence/context/authoring fingerprint가 유효하면 재사용한다. 기존 640 이월·13 재작성 수치는 최신 디스크로 확인한다. 변경된 입력 때문에 무효화된 결과만 재작성하고, 정상 승인본·N3/N4 증거·캐시·리뷰를 보존한다. 오래된 약한 검증기 PASS만으로 미승인 초안을 승격하지 않는다.

전체 Context = 배포 완료 + 승인 후 배포 대기 + 진행 중 + 미시작 + 검토/차단 등 미완료의 상호배타적 집계가 되어야 한다. 누락·중복 Context ID는 0이어야 한다. 실제 최신 잔여 큐를 사용한다.

## 4. Phase A — 전체 Entity 코퍼스 수집 재개

보고된 잔여 약 2,962개 Entity를 최신 큐 기준으로 모두 처리한다. 50개만 더 실행하고 파이프라인 검증 완료로 종료하지 말 것.

### Wikipedia

정확한 역사적 Entity를 확인하고 관련 historical polity/article, History-of, 필요시 현대 국가 History를 구분하여 사용한다. 실제 History 장과 subsection hierarchy 및 본문, 해당 시간구간의 관련 passage, ongoing process, 연도 없는 문단의 문맥, 구간 경계에 걸친 사건, 관련 역사·전쟁·조약·정치체제·인물 문서를 확보한다. 페이지 ID/revision, URL, section anchor, 출처와 retrieval metadata를 보존한다. 제목·QID·URL·인트로만으로 완료 처리하지 않는다. 본문이 부족하면 실제 대체 자료를 조사하고 결과를 정직하게 기록한다.

### Wikidata

N5의 전체 관련 claim 처리 방식을 유지한다. 실제 statement value, PID 의미, qualifier, 유효기간, reference, rank, revision 및 필요한 linked item을 수집한다. 역사적 정체성·정부·정치상태·계승·수도·인물·사건·관계 등 실제 관련 내용을 활용한다. 무관한 외부 ID 등 기술 메타데이터는 별도 분류할 수 있으나 짧은 PID 화이트리스트로 역사적 사실을 버리지 않는다. 탐색은 유한한 작업 단위로 분할하고 페이지네이션·후속 큐로 계속한다. 후보 수 제한에 도달했다고 미처리 후보를 없애지 않는다.

### History Atlas KG

K1/Entity, SpatialState·polygon, K2, K3 Events, K4 Relationships, K5 Patterns/Sequences, provenance/confidence/quality 및 기타 관련 유효 KG를 모두 사용한다. K2가 없다는 이유로 K3/K4/K5를 제외하지 않는다. K5 cloud placeholder 문제는 실제 유효 artifact 또는 검증된 동등 대체재를 확인하고 레저에 남긴다. 데이터가 불완전하면 복구·보완하되 만들어내지 않는다. 기존 identity/temporal/geometry quarantine 및 provenance 게이트를 유지한다.

한 자료원 실패가 다른 정상 자료원의 수집을 막지 않도록 한다. 실패한 자료원에는 복구 큐를 남기고, 정상 자료를 삭제하거나 Entity 전체를 KG-only로 확정하지 않는다.

## 5. 매핑 오류의 격리·복구

기존 54건 매핑 이슈와 entity-overrides.json의 최신 상태를 확인한다. WRON​​G_ENTITY_MAPPING, AMBIGUOUS_MAPPING, UNMAPPED, SOURCE_PAGE_UNAVAILABLE, RETRIEVAL_FAILED, INCOMPLETE_RETRIEVAL을 구분한다. `ache → Pain`과 같은 잘못된 페이지 연결은 격리한다. 실제 identity, alias, sitelink, predecessor/successor 및 신뢰할 자료로 override를 검증하고 근거를 보존한다.

동명이인·현대국가·다른 시대 polity를 임의로 연결하지 않는다. 수정 가능한 항목은 수정 후 해당 source/context를 재처리한다. 진정으로 모호한 항목은 리뷰 큐에 남기고 다른 정상 자료원을 계속 사용한다. placeholder override를 가짜 데이터로 채우지 않는다. 매핑 검토가 필요하다는 이유로 전체 정상 배치를 중단하지 않는다.

## 6. Phase B — 전체 Context 합집합 구축

실제 최신 8,467개 Context inventory 전체를 처리한다. 각 Context에서 Wikidata, Wikipedia, HA KG를 독립적으로 수집·정규화·결합한다. Source ID, section/statement, normalized fact, 중복 병합, conflict, 제외·보류 사유를 보존한다.

동일한 semantic fact grain에서 다음을 검증한다.

```text
W_accepted ⊆ U
D_accepted ⊆ U
K_accepted ⊆ U
U = distinct(W_accepted ∪ D_accepted ∪ K_accepted)
```

QID 수, 페이지 수, statement 수, passage 수, 사실 수를 혼용하지 않는다. 모든 accepted fact에는 최종 Narrative의 표현 위치 또는 N5에서 허용한 정당한 처분 사유가 있어야 한다. 길이·중요도·Cause 링크·토큰 예산은 제외 사유가 아니다.

실제 범위 밖, 정확한 중복, 잘못된 identity, 근거 없는 주장, unresolved conflict는 명시적으로 기록한다. 필요한 선행 맥락과 지속적 과정은 단순 interval boundary 때문에 버리지 않는다. 수집 실패·미시도·자료 부재·역사적 불확실성을 구분한다.

## 7. Phase C — 잔여 Narrative 전체 저자화

보고된 잔여 7,821개 Context를 최신 큐 기준으로 모두 처리한다. 유효한 기존 승인본은 재사용한다. 기본 입력은 Entity + Year/Interval이며 change_id는 선택적 상세 포커스다. 영토변화가 없어도 해당 시대의 역사 Narrative를 작성한다.

### 사용자의 1 → 2 → 3 → 4

**① Observation — 무엇이 존재했는가?** 실제 역사적 정체성, 영토, 정치·행정체제, 정부·기관, 외교·사회·경제 등 합집합에 존재하는 관련 상태를 설명한다.

**② Change — 무엇이 변했는가?** 영토뿐 아니라 정치·헌정·행정·외교·전쟁·사회·경제·문화 등 관련 변화를 모두 다룬다. 긴 기간의 여러 사건을 하나의 대표 사건으로 축소하지 않는다. K2가 비어 있다고 역사적 Change가 없다고 판단하지 않는다.

**③ Cause — 직접 원인은 무엇인가?** 설명 대상 변화의 직접 사건·과정·mechanism을 실제 근거로 조사한다. 복수 Cause/Change, war→treaty→cession 등의 연결을 허용한다. 공간변화는 시간·entity·지리·영토적 결과를 확인한다. 연대상 일치만으로 인과를 만들지 않는다. 실제 조사 후 미확정이면 UNKNOWN_AFTER_RESEARCH, 수집 실패이면 별도 실패 상태다. Cause 검증은 일반 역사적 사실을 합집합에서 제거하는 조건이 아니다.

**④ Driver — 가능하다면 Cause는 왜 발생했는가?** 정치·전략·경제·사회·종교·왕조·제도 등 실제 근거가 있는 배경을 설명한다. 복수 요인과 논쟁적 해석을 보존한다. 근거가 없으면 UNKNOWN이며 동기를 만들어내지 않는다.

네 요소를 기계적인 네 줄로 출력하지 않고 중립적인 역사 탐구자의 자연스러운 서술로 구성한다. History Atlas·dataset·polygon·pipeline은 서술자가 아니다. 데이터 경계·측정 신뢰도·연구상태는 Data Note에 둔다.

### 저자화 절차

```text
완전한 Union Evidence Set
 → 1–4 역사적 구조화
 → 전체 연대기/주제별 outline
 → 필요한 크기로 분할 저자화
 → 전체 정보보존 합성
 → Claim-to-Evidence + Fact-to-Narrative 감사
 → 승인된 전체 Narrative
```

고정 단어 수, 임의 top-k, 중요도 선별, token-budget pruning 금지. 길면 분할하여 계속 작성하고 전체 내용을 보존한다. 시대별 소제목·목차·접이식 전체 본문은 허용하지만 내용 삭제는 금지한다. LLM은 증거를 서술하는 역할이지 없는 역사 사실을 모델 기억으로 보충하는 권한이 아니다. 긴 원문을 복제하지 말고 사실을 보존한 독창적 서술과 적절한 인용·귀속을 사용한다.

## 8. 검증·인간 리뷰·불완전 자료 처리

Source retrieval completeness, Union completeness, Fact-to-Narrative completeness, Claim-to-Evidence support, identity/time/geography, Cause/Driver relationship support, human review, runtime deployment를 별도로 관리한다. verifyDraft PASS나 인용 번호 해소만으로 역사적 완전성을 승인하지 않는다. 실제 source statement/passage가 해당 주장까지 뒷받침하는지 확인한다.

고위험·분쟁·매핑 모호성·인과 불확실성 및 기존 보류 사례는 검토 큐로 보낸다. PROBABLE Cause 2건은 인간 검토 전 임의로 CONFIRMED로 승격하지 않는다. 단, 이 두 건 때문에 다른 정상 수천 건의 작업을 중단하지 않는다. 실제 인간 검토 권한이 필요한 경우 정확한 리뷰 패키지를 제공하고 검토받지 않았는데 받았다고 보고하지 않는다.

자료 부재, 조사 후 미확정 Cause, 모호한 mapping, 영구적 retrieval failure는 각각 다르게 표시한다. UNKNOWN은 역사적 미확정이지 작업 미실행의 다른 이름이 아니다. 미완료 자료를 완료로 집계하지 않는다.

## 9. Phase D — 전체 런타임 배포

저자화만 완료하고 배포를 후속 작업으로 넘기지 않는다. 승인 Context를 버전·지문이 일치하는 런타임 인덱스로 반영한다. 실제 package scripts와 scripts/research-n5/*를 확인하여 기존 정식 명령을 사용한다. 명령명을 추정해 만들지 말 것. 전체 완료 후 build-contexts/build-runtime-index에 해당하는 기존 명령을 재실행하고 인덱스 커버리지를 대조한다.

UI 유지: LEFT의 Narrative → Data → Sources 하나의 세로 스크롤, CENTER Cesium, RIGHT vertical Time Bar. Entity + Year가 기본 Narrative 키이며 Change 선택은 선택적 상세 포커스다. 연도·entity 변경, deep link, interval endpoint, stale async response, panel/Cesium 상태를 검증한다.

Wikipedia/Wikidata 링크는 History Atlas 내부 Source Viewer를 기본으로 열고 현재 페이지를 떠나지 않는다. 원문 외부 페이지는 Viewer 내부의 명시적인 새 탭 액션으로 제공한다.

`No territorial change selected`, `Narrative for the change is not researched`, `Historical research ... is in progress`, `No historical account covers ...` 등이 완료 Narrative를 대신해서는 안 된다. 실제 미완료 상태는 정직하게 표시하되 완료 건수에 포함하지 않는다. 다른 시대의 nearest-period fallback으로 누락을 숨기지 않는다.

### 실제 브라우저 필수 수용시험

France 1945, Spain 1938, Spain 1920, Hungary 1700–1800/1750, Namibia 1945, Ottoman 1700, 실제 no-K2-change, Wikipedia-only/Wikidata-only/KG-only 사실, dataset boundary, 연속 시점 및 deep-link endpoint를 재검증한다. 기존 승인된 긴 Narrative를 임의로 짧게 대체하지 않는다. 실제 전체 서술 접근, 출처 인용, 내부 Viewer 및 선택연도와 구간 일치를 확인한다.

## 10. 체크포인트 기반 지속 실행

N5의 기존 검증된 재개 가능 배치 루프와 체크포인트를 우선 사용한다. 새 배치 프레임워크나 PoC를 만들지 않는다. 실제 결함이 있을 때만 최소 범위로 수정한다. Entity corpus retrieval, Context union, authoring, verification, deployment는 stable ID와 fingerprint로 멱등적이어야 한다. 성공 결과는 유지하고 실패 항목만 재시도한다. 배치 크기는 자원에 맞게 조정하되 전체 범위나 정보량을 줄이지 않는다.

### 토큰·실행시간 제한

실제 제한이 다시 발생하면 현재 단위를 일관된 상태로 종료하고 정상 체크포인트, 미완료 ID, 실제 로그·종료 사유·재개 명령을 보존한다. 환경이 지원하는 안전한 재개·지속 실행 방식을 사용한다. 지원되지 않는 백그라운드 실행이나 미래 자동재개를 가능하다고 주장하지 않는다. 실제 추가 사용자 조치가 필요할 때만 정확한 제한과 조치를 보고한다.

**“70–100시간 예상”이라는 이유만으로 정상 종료하지 말 것.** 시간이 오래 걸리더라도 승인된 전체 큐를 계속 처리한다. 다만 실제 컴퓨팅·API/모델 예산·운영정책을 초과하거나 실행이 불가능한 상황을 숨기지 않는다.

기존 환경이 허용하면 검증된 배치 명령을 로그·체크포인트·재시작 정책을 가진 기존 지속 실행 방식으로 운영한다. 실제 실행·감독 가능한 방식만 사용하고 새로운 유료 인프라를 임의로 구매·도입하지 않는다. 정상 프로세스가 실행 중이면 중복 writer를 시작하지 않는다. OMP 세션 종료 후 실제 프로세스가 남아 있다면 PID/상태/로그/재개 방법을 보고하고, 남아 있지 않다면 실행 중이라고 주장하지 않는다.

429/rate-limit, 일시적 네트워크 오류, timeout은 기존 정책의 backoff·checkpoint·bounded retry를 사용한다. 반복 실패는 원인별 큐에 남기고 다른 독립 작업을 진행한다. 접근 제한을 우회하거나 무제한 재시도하지 않는다. 매핑 오류·자료원 부재·인간 인과검토는 전체 큐 중단 이유가 아니다. 대량 잘못된 매핑, 정보누락 버그, 데이터 손상, 안전하지 않은 writer 충돌 등 계속 실행하면 결과를 망치는 실제 blocker는 해당 범위를 중단·수정한 뒤 재개한다.

## 11. 실제 진행 보고

배치별로 전체/완료/잔여 Entity와 Context, Union/저자화/승인/배포 단계별 수, Wikipedia 문서·섹션·관련 사실, Wikidata 문서·statement·관련 사실, KG 관련 사실, W-only/D-only/K-only/shared 사실, 합집합 누락·충돌·보류, Fact-to-Narrative coverage, Cause/Driver 상태, 실패·재시도·매핑·인간검토 수, 실제 elapsed time·처리량·잔여 추정, 마지막 checkpoint·현재 프로세스 상태를 보고한다.

수집과 저자화의 처리시간을 구분해 실측 ETA를 갱신한다. 과거 70–100시간은 추정치일 뿐 확정 ETA나 종료조건이 아니다. 실제 승인 artifact, ledger, runtime index의 stable ID를 교차 검증한다.

## 12. 최종 완료조건

최신 전체 분모 기준:

- 전체 eligible Entity 및 Entity–Time inventory 100% accounted for
- 대상 source별 미시도 retrieval 0, 진정한 예외는 별도 기록
- accepted fact 기준 합집합 누락 0, 임의 콘텐츠 pruning 0
- accepted fact의 Narrative 표현/정당한 처분 추적 100%
- 근거 없는 Cause/Driver 확정 주장 0, 가짜 dataset-boundary 건국·소멸 0
- 중복·누락 Context ID 0, 승인 Narrative의 runtime index 누락 0
- 필수 명명 사례의 실제 브라우저 역사 Narrative PASS
- 기존 테스트/typecheck/lint/build/browser regression PASS

모든 Cause를 CONFIRMED로 만들라는 뜻이 아니다. 실제 조사 후 UNKNOWN, 출처 분쟁, 진정한 자료부재는 정직하게 허용한다. 인간 검토가 필요한 항목을 자동 승격하지 않는다.

**최종 PASS는 전체 수집·합집합·저자화·검증·배포가 완료되었을 때만 가능하다.** 실제 미해결 source/identity/역사검토 건이 남으면 ID·이유를 공개하고 완료 범위를 정직하게 PARTIAL로 보고한다. 미완료 작업을 향후 확산 계획으로 옮겨 PASS 처리하지 않는다.

## 13. 산출물

기존 N5 보고서와 데이터를 보존하고 저장소에 맞게 다음을 추가한다.

```text
reports/wo-n5-resume/
  00-resume-state.md
  01-inventory-and-checkpoint-reconciliation.md
  02-full-corpus-execution.md
  03-union-and-fact-preservation.md
  04-full-authoring-and-validation.md
  05-mapping-and-human-review-queue.md
  06-runtime-coverage-and-acceptance.md
  07-final-completion-report.md
```

이미 동등한 보고서가 있으면 갱신·연결하고 중복 산출물을 만들지 않는다. 재지시 이후 중단 원인의 실제 로그, 재개 명령, 전체 큐, source coverage와 mapping 처분, union/fact-to-Narrative ledger, 승인 Narrative/runtime index, 미완료·인간검토 ID와 이유, 필수 화면·증거, 테스트·빌드·배포 결과를 제출한다.

## 14. OMP 최종 보고 형식

```text
WO-N5-R1 STATUS: PASS / PARTIAL / FAIL

1. 충전 후 재지시 이후 실제 실행 이력과 중단 원인
2. 재개 시점의 실제 체크포인트와 전체 분모
3. 전체 Entity 코퍼스 수집 완료/잔여
4. Wikipedia 실제 본문 수집 및 정보 사용
5. Wikidata 실제 statement/qualifier/reference 수집 및 사용
6. HA KG K1–K5 관련 지식 사용
7. 합집합 보존 및 source-only fact 감사
8. 전체 Context 저자화 완료/잔여
9. Observation / Change / Cause / Driver 검증
10. Fact-to-Narrative 및 Claim-to-Evidence 감사
11. 매핑 오류와 인간 검토 대기 처리 결과
12. 전체 runtime index 배포 및 실제 커버리지
13. France 1945 / Spain 1938 / Spain 1920 / Hungary / Namibia / Ottoman / no-Change 수용시험
14. 테스트/typecheck/lint/build/browser 결과
15. 실제 배치 실행시간·처리량·체크포인트
16. 변경 파일 및 산출물
17. 정확한 미완료 ID·원인·재개 상태
18. 최종 완료 판정
```

부분 실행 결과를 PASS로 보고하지 않는다. 실제 blocker가 없다면 다음 실행계획만 작성하지 말고 계속 실행한다.

## 15. OMP에 바로 전달할 실행 프롬프트

이 문서 전체를 읽고 **WO-N5-R1 — 전체 콘텐츠 구축 재개 및 완료**를 실행하라.

사용자는 어제 토큰 부족으로 중단된 뒤 충전 후 다시 계속 진행하도록 지시했으며, 이번에 전체 잔여 작업의 실행을 다시 명확히 승인한다. 이전 종료 원인을 추측하지 말고 실제 로그로 확인한 뒤 마지막 정상 체크포인트에서 바로 재개하라.

**새로운 PoC, 새로운 아키텍처, 새로운 확산 계획을 만들지 말고 기존 N5를 완료하라.**

최근 보고 기준 전체 3,004 Entity/8,467 Context 중 42 Entity 코퍼스 검색 및 646 Narrative 배포가 완료되었고 약 2,962 Entity 검색과 7,821 Context 저자화가 남았다. 실제 최신 디스크·레저로 재확인한 뒤 현재 잔여 큐를 처리하라. 기존 정상 승인본과 source cache를 보존하고 유효한 fingerprint를 재사용하라.

최상위 원칙은 **Wikidata ∪ Wikipedia ∪ History Atlas Knowledge Graph**다. 관련 역사적 사실을 독립적으로 수집하고 모두 보존하라. 임의의 중요도 선별, top-k, 고정 단어 수, PID 화이트리스트, passage cap, Change/Cause 필터, token-budget pruning을 재도입하지 말 것. 길면 분할 처리하고 최종 전체 서술을 보존하라.

합집합을 **1. Observation — 무엇이 존재했는가? 2. Change — 무엇이 변했는가? 3. Cause — 그 변화의 직접 원인은 무엇인가? 4. Driver — 가능하다면 그 Cause는 왜 발생했는가?**로 조직하여 역사 서술을 작성하라. Cause 검증은 인과관계 주장에만 적용하며 일반 역사적 사실을 버리는 조건이 아니다. 없는 Cause/Driver를 만들지 말고 실제 미확정 상태를 보존하라.

전체 코퍼스 수집 → 전체 Union → 전체 저자화 → 검증 → 런타임 배포를 기존 체크포인트 배치로 계속 실행하라. 토큰·시간 제한이 실제로 발생하면 체크포인트와 정확한 종료 사유를 보존하고 지원되는 방식으로 재개하라. 정상 실행 가능한데 시간이 오래 걸린다는 이유로 임의 종료하거나 추가 승인 요청으로 대체하지 말 것. 실제 추가 자원이나 사용자 조치가 필요할 때만 정확한 blocker를 보고하라. 인간 검토 대기 건은 정직하게 분리하고 다른 정상 작업을 계속하라.

최종 완료조건은 **전체 현재 eligible Entity–Time inventory의 실제 수집·정보보존·저자화·검증·배포 완료**다. France 1945, Spain 1938, Spain 1920, Hungary, Namibia, Ottoman 및 no-Change 사례의 실제 역사 Narrative를 브라우저에서 재검증하라.

중간 보고는 가능하지만 중간 보고를 최종 완료로 바꾸지 말 것. 실제 완료한 결과와 실제 남은 작업을 정확히 보고하라.

**UNION FIRST. PRESERVE THE INFORMATION. WRITE THE HISTORY. COMPLETE THE FULL EXECUTION.**
