[← ADR 인덱스](../ADR.md)

# ADR-111: 댈러스·오스틴을 추가한다 — 텍사스 식비 보정계수(BEA RPP)와 교통 기준

**상태:** 채택 (2026-12-17)

**맥락:**

- 출시 도시는 PRD §8.1 의 20개 + 서울이다. PRD 는 수정하지 않으므로(CLAUDE.md) 도시를 늘리는 결정은 이 ADR 로 남긴다.
- 주인 결정(2026-12-17): 댈러스와 오스틴을 함께 추가한다. 데이터가 준비되면 바로 공개하고, 텍사스의 "차 필요"
  표시는 다음 앱 버전에서 따로 한다(이번 범위 아님).
- 근거 조사: 댈러스는 텍사스 최대 한인 사회(재외동포청 「재외동포현황 2025」 주댈러스출장소 관할 64,310명)와
  텍사스 유일의 인천 직항, 오스틴은 삼성 오스틴 반도체·UT Austin(한국 학생 다수)이다. 휴스턴은 월 정기권·월 상한이
  없어 교통 월 금액 규칙이 먼저 필요해 보류했다.
- 이미 나간 앱(1.1.0·1.1.1·1.2.0)은 도시 수·ID 를 고정한 검증이 없다. 앱은 GitHub main 의 `data/all.json` 을
  받고 `parseLenient` 가 도시마다 검증해 통과한 도시만 싣는다. 1.1.1(`84458cb`)·1.2.0(`d2c7882`) 커밋의
  `loadAllCities` 에 새 all.json 을 원격 응답으로 넣어 23개 도시가 모두 실리는 것을 확인했다(2026-12-17).

**결정:**

1. **도시와 이름.** ID `dallas`·`austin`, 한글 이름 "댈러스"(외교부 표기)·"오스틴", 영문 "Dallas"·"Austin",
   미국·USD·권역 `na`(북미). 출시 도시는 서울 + 해외 22개 = 23개가 된다.
2. **월세 — HUD FMR.** `GET /fmr/listMetroAreas` 로 확인한 코드(2026-12-17 임시 진단 실행 49992948502)를 쓴다.
   - 댈러스 `METRO19100M19100` "Dallas, TX HUD Metro FMR Area" — Collin·Dallas·Denton·Ellis·Hunt·Kaufman·Rockwall.
     같은 MSA 의 Fort Worth-Arlington HMFA(`METRO19100MM2800`)는 넣지 않는다. Small Area FMR 지역이라 응답의
     `zip_code: "MSA level"` 행을 쓴다(ADR-086 파서 그대로).
   - 오스틴 `METRO12420M12420` "Austin-Round Rock-San Marcos, TX MSA" — MSA 하나가 FMR 지역이다.
   - share 는 기존 규칙대로 studio × 0.65 추정(ADR-059).
   - Census ACS 교차 검증(`rent.censusMedian`, 화면 미노출)은 CBSA 19100(Dallas-Fort Worth-Arlington, 포트워스
     포함)·12420. Census 는 HUD 처럼 MSA 를 나누지 않는다.
3. **식비 — BLS South 권역 + 보정계수.**
   - 텍사스는 BLS South 권역(지역 코드 0300)이다. 대도시·소권역(West South Central) 식품 평균가 시리즈는 없다
     ("Series does not exist"). `BLS_SERIES.south` = 우유 `APU0300709112`·달걀 `APU0300708111`·식빵
     `APU0300702111`·닭가슴살 `APU0300FF1101`. South 는 달걀도 자체 시리즈가 있어 미국 전체 값을 쓰지 않는다.
   - **보정계수 = BEA 2024 대도시 RPP(All items) ÷ 100, 소수 둘째 자리 반올림.** FRED 원본으로 확인한 값
     (2026-12-17, 현재 vintage): 댈러스 `RPPALL19100` 2024 = 102.879 → **1.03**, 오스틴 `RPPALL12420` 2024 =
     98.120 → **0.98**. 조사 시점의 2차 자료(103.090·98.066)와 소수점 아래가 다르지만(BEA 수정) 반올림한 계수는
     같다. FRED 에는 2025 값도 있다(댈러스 102.690 → 1.03, 오스틴 97.344 → 0.97). 주인 결정대로 2024 값을 쓴다.
   - **기존 5개 도시 계수는 바꾸지 않는다. 그 계수는 이 규칙으로 만든 값이 아니다.** ADR-059 는 "All items RPP 와
     ±2pt 이내" 라고 적었지만 FRED 값과 맞지 않는다.

     | 도시 | 기존 계수 | RPP 2022 | RPP 2024 |
     |---|---|---|---|
     | 뉴욕 | 1.15 | 112.708 | 112.282 |
     | LA | 1.05 | 113.109 | 113.754 |
     | 샌프란시스코 | 1.25 | 117.756 | 115.846 |
     | 시애틀 | 1.00 | 114.978 | 110.910 |
     | 보스턴 | 1.10 | 112.046 | 108.107 |

     따라서 계수끼리는 같은 잣대가 아니다. 예: 댈러스(1.03)의 정적 품목(외식·카페·쌀·양파·사과·라면)이 시애틀(1.00)
     보다 비싸게 나오지만 RPP 는 시애틀이 더 높다. 또 RPP 는 미국 전체 대비 값인데 BLS 원값은 South 권역 평균이라
     식재료 4종에는 권역 차이와 계수가 겹친다(기존 도시도 같은 구조).
   - 결과: **두 텍사스 도시의 식비 차이는 계수 차이뿐이다** — 권역 값이 같다.
   - 계수의 근거(BEA RPP)는 도시 JSON `sources` 에 넣지 않는다(기존 미국 도시와 같다). 화면에 보이는 식비 출처는
     `US BLS CPI + 정적 추정치` 하나이고, 계수 근거는 `us_bls.mjs` 주석과 이 ADR 에만 있다.
4. **교통 — 대중교통 요금만.** 차량비를 `monthlyPass` 에 넣지 않는다. 출시된 앱이 그 값을 "대중교통 정기권" 으로
   보여 주기 때문이다. 차가 필요하다는 표시는 다음 앱 버전의 별도 결정이다.
   - **댈러스 DART** — `monthlyPass` = Local Monthly Pass $126 (비용 계산기 페이지
     `dart.org/fare/general-fares-and-overview/fares/cost-calculator` 의 두 문구를 읽는 전용 파서
     `parseDartFareHtml`; 요금 메인 페이지는 Angular 렌더라 HTML 에 금액이 없다). Regional($192) 은 읽지 않는다.
     `singleRide` = 3-Hour Pass $3 — DART 는 2025-03-01 요금 개편으로 1회권을 없애고 3시간권으로 합쳤다(DART
     Daily 개편 안내). 이 금액을 담은 정적 HTML 페이지가 없어 **정적 값만 쓴다** — `staticFields: ['singleRide']`
     로 "페이지를 받고도 못 읽음" 경고에서 뺀다. 다른 도시의 1회 요금과 달리 3시간 안 환승이 포함된 값이다.
   - **오스틴 CapMetro** — `parseCapMetroFareHtml` 이 요금 페이지의 제목이 정확히 "Local Fares" 인 표에서
     "Single Ride" $1.25, "Per Calendar Month" $41.25(월 요금 상한, Umo 앱·충전식 카드)를 읽는다.
     Commuter·Reduced·Equifare(행 이름이 일반 요금과 같다)는 제목으로 거른다. 월 상한은 뉴욕·LA 의 7일 상한 환산
     (ADR-101)처럼 정기권 자리에 넣는다.
   - **CapMetro 요금 인상.** 2027-01-10 부터 Local $1.50 / 월 상한 $49.50 (CapMetro "Fare Increase in 2027 &
     2029" 페이지, 2029-01 에 또 오른다). 지금은 현재 요금을 넣는다. 요금 페이지가 바뀌면 파서가 새 값을 읽는다
     (인상 뒤 표 픽스처로 테스트). 다만 `refresh-transit` 정기 실행은 분기 1일(18:00 UTC)이라 다음 실행
     2027-01-01 은 인상 전, 그다음은 2027-04-01 이다. **인상 뒤 운영자가 main 에서 `refresh-transit` 을 한 번 수동
     실행한다** (StatCan 을 부르지 않아 시각 제약 없음). 코드에 날짜별 요금표를 넣지 않는다 — 공식 페이지가 바뀐 뒤
     읽는 것이 ADR-032 의 자동 갱신과 맞다. 정적 fallback 은 인상 전 값이라, 인상 뒤 페이지를 못 읽으면 옛 요금 +
     경고가 남는다.
5. **택시 기본요금 — 정적 값, 근거를 출처에 남긴다.**
   - 댈러스 $3.00 — Dallas City Code 47A-2.4.8(f)(1)(A) 의 최대 initial meter drop (조례 32467, 2023-06-14 통과).
     그 뒤 조례 32704(2024-04-10)는 DFW 공항 요금만 바꿨다. 현재 통합 조례집(amlegal) 페이지는 403 이라 그 이후
     개정이 없는지는 직접 확인하지 못했다.
   - 오스틴 $2.50 — **추정치.** 오스틴 시의회가 2018-06 택시 요금을 자율화해 시가 정한 현재 요금이 없다. 시 문서는
     자율화 이전의 "Taxi Cab Rate Comparison by City"(시 EDIMS `document.cfm?id=134536`, 날짜 없음, 약 2010년
     기준)뿐이고 그 drop charge 가 $2.50 이다. `taxiBase` 는 출시된 앱 스키마와 `validate_cities` 에서 양수 필수라
     비울 수 없어, 주인 결정으로 이 값을 쓰고 교통 출처에 문서를 따로 남긴다 — 이름 "City of Austin 택시 요금
     비교표 — 2018년 요금 자율화 이전의 옛 시 자료 (추정치)", 접속일 = 사람이 문서를 확인한 날(2026-12-17).
   - 이를 위해 `SourceDescriptor` 에 선택 필드 `accessedAt` 을 더한다. 있으면 실행 날짜 대신 그 날짜를 쓴다 —
     실행마다 다시 확인하지 않는 정적 값의 근거 문서가 "오늘 확인한 것처럼" 보이지 않게 한다.
6. **학비 — 공식 페이지에서 직접 확인한 2026-27 학부 비거주 금액만.**
   - 댈러스: UT Dallas $40,164 (2026–2027 Estimated COA, Non-Texas Resident "Tuition & Fees"), SMU $71,816
     (2026-2027 Estimated tuition 12-18학점 $63,736 + general student fees $8,080, 사립이라 거주 구분 없음).
   - 오스틴: UT Austin $42,554 — 2026-27 Non-Resident Tuition(가을+봄) 범위 $42,554–$51,106 의 하한. 전공(college)
     마다 다르다.
   - 커뮤니티칼리지는 공식 값을 확인하지 못해 넣지 않았다. 학비 출처명의 "(정적 추정치)" 표기는 기존 규칙(ADR-070)
     그대로다.
7. **비자** — 미국 등록부 재사용(`CITY_TO_COUNTRY` 에 `US`). 값은 다른 미국 도시와 같다.
8. **데이터는 fetcher 결과로만 만든다 (ADR-032).** 부트스트랩 순서:
   1. 기능 브랜치에서 fetcher 에 도시 등록 + 테스트.
   2. 키 없는 fetcher(`us_transit`, `us_bls --useStatic`, `universities --useStatic`, `visas --useStatic`)를 두
      도시만 대상으로 로컬 실행(`refresh({ cities: ['dallas', 'austin'] })`) → `build_data.mjs --keep-generated-at`.
      월세는 null 로 남는다.
   3. 같은 기능 브랜치에서 `refresh-rent`·`refresh-prices` 를 `workflow_dispatch` 로 실행해 HUD·Census·BLS 실값을
      채운다(StatCan 점검 구간 KST 14:00~22:30 밖에서). 다른 도시의 변경은 이 PR 에 넣지 않는다.
   4. `validate_cities` 통과, 두 도시 월세 not null, 식비·교통 > 0, 기존 21개 도시 값이 main 과 같은지 확인한 뒤 병합.
   - 반쪽 JSON(식비·교통 0)이 main 에 들어가면 모든 refresh 워크플로(매일 FX 포함)가 `validate_cities` 에서 멈추고,
     월세 null 은 검증을 통과하지만 홈 합계에서 0원이 되어 도시가 싸 보인다 — 그래서 병합 전에 위 4 를 확인한다.
9. **앱 코드** — `src/lib/sourceAgency.ts` 에 `dart.org`(댈러스 교통공사)·`capmetro.org`(오스틴 교통공사)·
   `austintexas.gov`(오스틴시)를 더한다. 다음 빌드(또는 OTA)부터 한글 기관명이 나오고, 그 전의 1.2.0 은 줄인 원문
   이름("DART"·"CapMetro")을 낸다. 1.1.x 에는 출처 띠가 없다.

**대안 (기각):**

- **모든 텍사스 계수를 1.00** — 두 도시 식비가 완전히 같아진다. 주인이 RPP 를 골랐다.
- **기존 5개 도시 계수도 RPP 로 다시 맞추기** — 기존 도시 식비가 바뀐다. 이번 범위 밖(주인 결정: 바꾸지 않음).
- **차량비(IRS 단가 × 주행거리 등)를 교통에 넣기** — 가정이 크고, `monthlyPass` 에 넣으면 출시된 앱이 "대중교통
  정기권" 으로 잘못 보여 준다. 다음 버전의 "차 필요" 표시(새 선택 필드)로 따로 다룬다.
- **오스틴 택시 — 택시 회사가 게시한 요금표** — 현재값이지만 상업 출처라 ADR-032 예외가 필요하고, 회사 공식
  요금 페이지도 찾지 못했다.
- **오스틴은 보류하고 댈러스만 넣기** — 주인이 두 도시를 함께 넣기로 했다.
- **CapMetro 인상 요금을 날짜로 코드에 넣기** — 공식 페이지가 아니라 코드가 요금을 정하게 된다.

**결과 / 영향:**

- 출시 도시 23개(서울 + 22). 북미 권역 목록·검색·온보딩·비교 탭 시트에 데이터만으로 나타난다(앱 업데이트 불필요).
- 오프라인 시드 fallback 은 배포된 바이너리의 시드(21개)라 새 도시가 없다 — 즐겨찾기·최근 목록은 숨기고 비교 화면은
  "도시 데이터를 찾을 수 없습니다" 를 낸다(오류 아님).
- 홈 검색은 이름 부분 일치뿐이라 "달라스"·"텍사스" 로는 못 찾는다(별칭은 앱 변경 필요, 범위 밖).
- App Store 문구의 "20개" 는 이미 제출된 문구라 기록은 그대로 두고 다음 버전 제출 때 고친다
  (`docs/RELEASE_CHECKLIST_IOS.md` "다음 버전에서 바꿀 문구"). Play 등록정보(`docs/store-metadata.md`)는 아직 제출 전
  초안이라 22개로 바로 고쳤다.
- 텍사스는 차가 없으면 생활이 어려운 곳이 많다. 교통이 정기권 기준이라 실제보다 싸게 보인다 — 다음 버전에서 표시.
- 새 테스트: `us_transit`(CapMetro·DART 파서, 고정 접속일 출처), `us_bls`(South), `us_hud`·`us_census`(텍사스 실제
  응답), `_common`(`accessedAt`), `universities`·`visas`·`_cities`·`_registry`·`sourceAgency`, 도시 수 23 고정 테스트.
