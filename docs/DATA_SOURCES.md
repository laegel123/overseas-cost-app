# 도시별 데이터 출처 매핑 (공공 출처 100%)

각 도시·항목의 **공공 출처 + 자동 fetch endpoint + 데이터 정의** 를 명시한다. 모든 데이터는 `scripts/refresh/<source>.mjs` 가 자동으로 갱신 (AUTOMATION.md 참조).

수동 큐레이션은 **금지** (ADR-028 supersede). 자동화 한계가 있는 항목은 명시적으로 "static" 또는 "estimated" 마커.

---

## 0. 데이터 정의 표준 (모든 도시 공통)

ADR-027 + 자동화 정책에 따른 표준. 공공 통계 입자도가 거칠어 일부 항목은 "도시 평균" 으로 정의 변경.

### 0.1 월세 (rent)

| 필드     | 정의 (자동화 기준)                                          | 출처 종류 |
| -------- | ----------------------------------------------------------- | --------- |
| `share`  | 공공 통계상 single room rent 메디안. 도시 평균.             | 정부 통계 |
| `studio` | 1-bedroom 또는 studio median rent (도시 평균). 가구 미포함. | 정부 통계 |
| `oneBed` | 1-bedroom median rent. 도시 평균.                           | 정부 통계 |
| `twoBed` | 2-bedroom median rent. 도시 평균.                           | 정부 통계 |

**자동화 한계**: 동네별 입자도 손실. 시내 vs 외곽 구분 불가 → 도시 평균만.

### 0.2 식비 외식 (food.restaurantMeal, food.cafe)

| 필드             | 정의                                                      | 출처                  |
| ---------------- | --------------------------------------------------------- | --------------------- |
| `restaurantMeal` | CPI "Food away from home" 카테고리 평균값 + 도시 보정계수 | 정부 통계 + 정적 보정 |
| `cafe`           | CPI 카페·음료 평균값 또는 정적 추정                       | 정부 통계             |

**자동화 한계**: CPI 는 인플레이션 지수 + 평균값. 실제 식당 1끼 가격은 추정. 도시 보정계수 (예: 도쿄 1.0 vs 오사카 0.9) 는 정적, 연 1회 검토.

### 0.3 식재료 (food.groceries) 8개 표준

CPI 또는 공공 가격조사 데이터에서 매핑. 항목별 매핑은 도시별 섹션 참조.

| 항목         | 정의                                                               |
| ------------ | ------------------------------------------------------------------ |
| `milk1L`     | 우유 1L 평균가                                                     |
| `eggs12`     | 계란 12개 평균가                                                   |
| `rice1kg`    | 백미 1kg 평균가                                                    |
| `chicken1kg` | 닭고기 1kg 평균가                                                  |
| `bread`      | 식빵 1봉 평균가                                                    |
| `onion1kg`   | 양파 1kg 평균가                                                    |
| `apple1kg`   | 사과 1kg 평균가                                                    |
| `ramen`      | 라면 1봉 평균가 (한국식 라면 매핑 어려운 도시는 일반 인스턴트라면) |

### 0.4 교통 (transport)

| 필드          | 정의                   | 출처          |
| ------------- | ---------------------- | ------------- |
| `monthlyPass` | 시내 월정기권 성인 1인 | 교통공사 공식 |
| `singleRide`  | 1회권 기본 구간        | 동일          |
| `taxiBase`    | 일반택시 기본요금      | 동일          |

### 0.5 학비 (tuition)

| 필드     | 정의                            | 출처             |
| -------- | ------------------------------- | ---------------- |
| `school` | 도시별 한국인 인기 대학 1~3개   | 대학 공식        |
| `level`  | undergrad / graduate / language | —                |
| `annual` | 국제학생 연간 등록금            | 대학 공식 페이지 |

### 0.6 세금/실수령 (tax)

각국 공식 정적 brackets 적용. 연 1회 갱신.

### 0.7 비자 (visa)

| 필드                    | 정의                                                  |
| ----------------------- | ----------------------------------------------------- |
| `studentApplicationFee` | 정부 공식 학생비자 신청 수수료                        |
| `workApplicationFee`    | 워홀·취업비자 (한국인 적용) 수수료                    |

정착 비용 추정(`settlementApprox`)은 공식 출처가 없어 없앴다 (ADR-110).

---

## 1. 서울 (KRW) — 본국

### 임차료

- **출처**: 국토교통부 **실거래가 공개시스템**
- **API**: `https://apis.data.go.kr/1613000/RTMSDataSvcRHRent` (전월세)
- **공공데이터포털 키 필요** (`KR_DATA_API_KEY`)
- **자동화**: `scripts/refresh/kr_molit.mjs` — 월 1회
- **방법**: 서울특별시 25개 자치구 월세 계약의 **환산 월세** (월세 + 보증금 × 전월세전환율 ÷ 12) 메디안 → share/studio/oneBed/twoBed 매핑 (ADR-087)
- **전월세전환율**: 4.6% 상수 (`DEPOSIT_CONVERSION_RATE`). 한국부동산원 전국주택가격동향조사 「지역별 전월세 전환율_연립/다세대」 서울 2026년 9월 (R-ONE 통계표 `A_2024_00157`, 익익월 15일 공표). 갱신 시 상수·테스트·ADR-087 을 함께 고친다
- **응답**: 정상 resultCode `000`. `deposit`·`monthlyRent` 는 만원 단위 → 원 환산, 월세 0 (전세) 제외, 보증금 태그가 없는 item 제외. 자치구별 `totalCount` 가 1000건을 넘으면 `pageNo` 로 이어 받음
- **최소 표본**: 구간의 월세 계약이 30건 (`MIN_SAMPLE_SIZE`) 미만이면 그 구간은 갱신하지 않고 기존 값 유지 + warnings 에 구간·표본 수 기록. 네 구간 같은 기준 (ADR-088). 30건이면 메디안의 95% 신뢰구간(순서통계량 10번째~21번째)을 만들 수 있고, 2026-10 기준 share 3건 · 나머지 1,129~2,966건이라 어느 구간도 경계 근처가 아니다
- **한계**: 매물 면적 기준 → "share" 는 면적 가장 작은 그룹 (10㎡ 이하) — 2026-10 계약 기준 25개 구 합계 월세 3건으로 표본 부족, 최소 표본 규칙에 따라 갱신되지 않는다. 표본은 연립·다세대만 (오피스텔·단독/다가구 미포함)

### 식재료

- **출처**: 한국소비자원 **참가격**
- **API**: `https://apis.data.go.kr/B551919/ProductPriceInfoService` — 공공데이터포털 「한국소비자원_생필품 가격 정보_GW」 (https://www.data.go.kr/data/15158701/openapi.do)
- **공공데이터포털 키 필요** (`KR_DATA_API_KEY`, 활용신청 자동승인)
- **자동화**: `scripts/refresh/kr_kca.mjs` — 주 1회
- **방법**: 필드별 대표 상품(`PRODUCTS`, 5개 필드 18개 상품)의 최근 조사일 판매가 중 **서울(`020100000`) 대형마트(`LM`)** 판매가만 모아 (판매가 ÷ 용량) 메디안 × 기준 용량 (ADR-090). 조사일은 매주 금요일이고 약 1주 뒤 공개돼, 가장 최근 금요일부터 4주 전까지 거슬러 자료가 있는 날을 쓴다
- **응답**: XML 인데 content-type 은 `text/html`. 정상 resultCode `00` (자료 없는 조사일도 `00` + 빈 `<result/>`), 조사일 형식 오류 `01`. resultCode 는 본문 맨 끝에 와서, 없으면 잘린 응답으로 보고 다시 요청한다
- **갱신하지 않는 필드 (기존 값 유지)**: `apple1kg` — 참가격 상품 목록에 신선 과일이 없다. `eggs12`·`chicken1kg` — 참가격에 브랜드란(CJ 1등급 등)·토종닭/동물복지 백숙만 있어 대표성이 없다 (2026-12-01 결정, ADR-090)
- **한계**: 서울 대형마트는 이마트·농협유통 31곳이라 지점 간 가격 차이가 거의 없다. 참가격은 브랜드 상품 단위라 앱 값은 '서울 시세 평균' 이 아니라 '서울 대형마트 대표 브랜드 상품 가격' 이다

### 외식·카페

- **출처**: 통계청 **KOSIS 소비자물가지수 (외식)** + 정적 보정
- **API**: `https://kosis.kr/openapi/Param/statisticsParameterData.do`
- **KOSIS 인증키 필요** (`KOSIS_API_KEY`) — https://kosis.kr/openapi/ 에서 따로 발급한다. 공공데이터포털 키는 `err 11 유효하지 않은 인증KEY` 로 거부된다. 키가 없으면 워크플로가 건너뛴다 (ADR-090)
- **자동화**: `scripts/refresh/kr_kosis.mjs` — 주 1회
- **통계표**: 품목별 소비자물가지수(품목성질별: 2025=100) `DT_1M25112` — `objL1=T11` (도시별 서울특별시), `objL2=F01+F01K01134` (품목별 외식·커피(외식)), `itmId=T` (소비자물가지수), 월별. 여러 코드는 `+` 로 잇는다 (ADR-091). 2020=100 표 `DT_1J22112` 는 2026-12-18 개편으로 삭제됐고, 새 표에서 `F01K01133` 은 쌀국수다 (ADR-115)
- **방법**: 서울 최신 월 지수 × 2025 기준 가격(외식 11,223·카페 6,091) ÷ 100 × 보정계수 1.0, 100원 단위 반올림 (ADR-059). 2025 기준 가격 = 2020 기준 가격(9,000·5,500) × 100 ÷ 새 표의 서울 2020 연평균 지수(80.192·90.299) (ADR-115). 2020 기준 가격의 근거는 확인되지 않았다 (ADR-091)
- **응답**: JSON 인데 content-type 은 `text/html`. 오류도 HTTP 200 + `{"err": "...", "errMsg": "..."}`. 품목 코드는 `C2`, 품목 이름은 `C2_NM` 에 오고 (`ITM_ID` 는 항목 `T`), 새 표 행에는 `UNIT_NM` 이 없어 기준년도는 항목 이름 `ITM_NM` = `소비자물가지수(2025＝100)` (전각 `＝`) 에서 읽는다 (ADR-115)
- **검증**: 단위가 2025=100 이 아니거나 `C2_NM` 이 외식·커피(외식)가 아니면 errors (갱신 없음, ADR-115), 최신 월이 3개월보다 오래되면 warnings — 표 갱신이 멈추면 드러난다 (ADR-091). 기준년도 개편 때 표가 삭제되면 err 21 로 실패한다

### 교통

- **출처**: 서울교통공사 + 서울 열린데이터광장
- **API**: `http://openapi.seoul.go.kr:8088/`
- **자동화**: `scripts/refresh/kr_seoul_metro.mjs` — 분기 1회
- **방법**: 정기권·1회권·택시 기본요금 공식 페이지 fetch + parse

### 학비/세금/비자

- **N/A** (서울은 본국, 비교 안 함)

---

## 2. 밴쿠버 (CAD)

### 임차료

- **출처**: **Statistics Canada Table 34-10-0133-01** (CMHC 평균 월세 원자료, StatCan WDS 벡터 API 수신)
- **URL**: https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3410013301
- **API**: `https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods` (키 불필요)
- **자동화**: `scripts/refresh/ca_cmhc.mjs` — 월 1회
- **방법**: Vancouver CMA 의 `Apartment structures of six units and over` (6세대 이상 아파트) 평균 임대료 by # bedrooms — Bachelor → `studio`, 1BR → `oneBed`, 2BR → `twoBed`. structure 3종 중 CMHC 표준 보도 기준인 6+ 를 쓴다 (ADR-078). `share` 는 CMHC 가 제공하지 않아 `studio × 0.65` 추정 (ADR-059).
- **라이선스**: StatCan Open Licence — `Adapted from Statistics Canada, <product>` 인용 필수. CMHC 포털 약관(상업 파생물 금지)이 아니라 StatCan 라이선스가 적용된다 (ADR-076).

### 식재료·외식

- **출처**: Statistics Canada Table 18-10-0245-01 (Monthly average retail prices for selected products) — **British Columbia 주 평균** (밴쿠버 값이 아니다. 이 표는 주 단위까지만 낸다)
- **URL**: https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501
- **API**: `https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods` (StatCan WDS API, POST, 키 불필요)
- **자동화**: `scripts/refresh/ca_statcan.mjs` — 주 1회 (표는 월 1회 갱신, ADR-098)
- **방법**: 7개 품목의 최신 달 평균가를 앱 단위로 환산한다. 도시 보정계수는 곱하지 않는다.

  | 앱 필드 | StatCan 품목 | 환산 |
  |---|---|---|
  | `milk1L` | Milk, 1 litre | 그대로 |
  | `eggs12` | Eggs, 1 dozen | 그대로 |
  | `rice1kg` | White rice, 2 kilograms | ÷ 2 |
  | `chicken1kg` | Chicken breasts, per kilogram | 그대로 |
  | `bread` | White bread, 675 grams | × 500/675 |
  | `onion1kg` | Onions, 1.36 kilograms | ÷ 1.36 |
  | `apple1kg` | Apples, per kilogram | 그대로 |

- **정적 추정치**: `ramen`·`restaurantMeal`·`cafe` 는 이 표에 없어 조회하지 않는다 (`ca_statcan.mjs` 의 `STATIC_PRICES`).
- **실패 처리**: 조회 실패·값 없음·범위 밖이면 기존 값을 유지하고 warnings. 최신 달 값이 비어 있으면 직전 유효한 달 값을 쓴다.
- **라이선스**: StatCan Open Licence — `Adapted from Statistics Canada, <product>` 인용 (ADR-076).

### 교통 — TransLink

- **출처**: TransLink 요금 공식 페이지 (Pricing and Fare Zones)
- **URL**: https://www.translink.ca/transit-fares/pricing-and-fare-zones (`/transit-fares` 는 금액 없는 안내 허브)
- **자동화**: `scripts/refresh/ca_translink.mjs` — 분기 1회
- **방법** (ADR-117): `singleRide` = "Stored Value Adult Fares" 카드의 1-Zone 요금 (Compass Card 가격, 현금가 X). `monthlyPass` = "Adult Monthly Pass" 카드의 1-Zone 요금. HTML 주석 속 지난 요금표는 읽지 않는다. 받았는데 못 읽으면 정적 값 + warnings. `taxiBase` 는 정적 값.

### 학비

- **자동화**: `scripts/refresh/universities.mjs` (공통)
- **출처**: UBC, SFU, BCIT 공식 international tuition 페이지
- **URL**:
  - UBC: https://you.ubc.ca/financial-planning/cost/
  - SFU: https://www.sfu.ca/students/fees/calculator.html
  - BCIT: https://www.bcit.ca/admission/international/
- **방법**: HTML fetch + parse (international undergrad Arts 또는 average)

### 세금

- **출처**: Canada Revenue Agency + BC provincial tax 정적 brackets
- **자동화**: 정적 데이터 (`data/static/tax_brackets.json`), 연초 갱신
- **방법**: 연봉 60k/80k/100k 에 federal + BC 세율 적용 후 takeHomePctApprox 계산

### 비자

- **출처**: IRCC 공식
- **URL**: https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html
- **자동화**: `scripts/refresh/visas.mjs` — 분기 1회. HTML fetch.

---

## 3. 토론토 (CAD)

### 임차료

- **출처**: Statistics Canada Table 34-10-0133-01 (CMHC 평균 월세 원자료, StatCan WDS 벡터 API 수신) — Toronto CMA
- **URL**: https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3410013301
- **자동화**: `ca_cmhc.mjs` (밴쿠버와 동일 스크립트, 벡터 ID 만 다름) — 월 1회
- **방법**: Toronto CMA 의 `Apartment structures of six units and over` (6세대 이상 아파트) 평균 임대료 by # bedrooms. `share` 는 `studio × 0.65` 추정 (밴쿠버와 동일 기준 — ADR-078, ADR-059).

### 식재료·외식

- **출처**: Statistics Canada Table 18-10-0245-01 — **Ontario 주 평균** (밴쿠버와 같은 품목·환산, ADR-098)
- **자동화**: `ca_statcan.mjs`. `ramen`·`restaurantMeal`·`cafe` 는 정적 추정치

### 교통 — TTC

- **출처**: TTC fare 공식
- **URL**: https://www.ttc.ca/Fares-and-passes
- **자동화**: `ca_ttc.mjs`
- **방법** (ADR-099): `singleRide` = 요금표 `PRESTO card` 행의 Adult 요금 (현금가 X). `monthlyPass` = **월 요금 상한** = 상한 횟수(페이지 문구에서 읽음) × `singleRide`. 성인 월 정기권은 2026-08-31 폐지, 월 상한제는 2026-09-01 시행. 12개월 약정 정기권은 쓰지 않는다. `taxiBase` 는 정적 값.

### 학비

- **출처**: University of Toronto, York, Seneca 공식 international tuition
- **URL**:
  - U of T: https://studentaccount.utoronto.ca/tuition-fees/
  - York: https://sfs.yorku.ca/fees/
  - Seneca: https://www.senecapolytechnic.ca/admissions/fees-and-financial.html
- **자동화**: `universities.mjs`

### 세금

- Canada federal + Ontario provincial 정적 brackets

### 비자

- 캐나다 공통 (밴쿠버와 동일 IRCC)

---

## 4. 몬트리올 (CAD)

### 임차료·식재료·외식

- 임차료: Statistics Canada Table 34-10-0133-01 (CMHC 평균 월세 원자료, StatCan WDS 벡터 API 수신) — Montreal CMA, https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3410013301
- 임차료 방법: Montreal CMA 의 `Apartment structures of six units and over` (6세대 이상 아파트) 평균 임대료 by # bedrooms. `share` 는 `studio × 0.65` 추정 (밴쿠버와 동일 기준 — ADR-078, ADR-059).
- 식재료·외식: Statistics Canada Table 18-10-0245-01 — **Quebec 주 평균** (밴쿠버와 같은 품목·환산, ADR-098). `ramen`·`restaurantMeal`·`cafe` 는 정적 추정치

### 교통 — ARTM (STM 지하철·버스)

- **출처**: ARTM (Autorité régionale de transport métropolitain) 요금표 — 몬트리올 권역 요금은 ARTM 이 정한다 (ADR-099)
- **URL**: https://www.artm.quebec/en/fare-schedule/
- **자동화**: `ca_stm.mjs`
- **방법**: `monthlyPass` = "Monthly, All Modes A" 일반 요금, `singleRide` = "1-trip, All Modes A" 일반 요금 (Zone A = 몬트리올 섬). 요금표는 매년 7월 1일 기준으로 바뀐다. `taxiBase` 는 정적 값.

### 학비

- McGill, Concordia, Université de Montréal
- McGill: https://www.mcgill.ca/student-accounts/tuition-charges
- 자동화: `universities.mjs`

### 세금

- Canada federal + Quebec provincial brackets (QC 별도 세금 시스템)

### 비자

- 캐나다 공통 + Quebec CAQ 추가 (정부 페이지 fetch)

---

## 5. 뉴욕 (USD)

### 임차료

- **출처**: **HUD Fair Market Rents** + **US Census ACS** (American Community Survey 5-year median rent)
- **API**:
  - HUD: https://www.huduser.gov/hudapi/public/fmr (키 필요 — `US_HUD_API_KEY`)
  - Census ACS: https://api.census.gov/data/2022/acs/acs5 (키 필요 — `US_CENSUS_API_KEY`)
- **자동화**: `scripts/refresh/us_hud.mjs` + `us_census.mjs` — 월 1회
- **방법**: HUD FMR `New York, NY HUD Metro FMR Area` (HMFA `METRO35620MM5600`, ADR-086) + ACS B25064 median gross rent (New York-Newark-Jersey City MSA)

### 식재료·외식

- **출처**: **US BLS Average Retail Food Prices** + **CPI by Region**
- **API**: `https://api.bls.gov/publicAPI/v2/timeseries/data/` (키 필요 — `US_BLS_API_KEY`)
- **자동화**: `scripts/refresh/us_bls.mjs` — 주 1회
- **방법**: BLS Average Price(APU) 시리즈 4개 품목 — 우유(709112, per gallon → 1L), 달걀(708111, 12개), 닭가슴살(FF1101, per lb → 1kg), 식빵(702111, per lb). Northeast region 시리즈에 도시 보정계수(ADR-059)를 곱한다. 지역 값이 없는 달걀·우유는 미국 전체 평균 시리즈를 쓴다 (ADR-096). 최신 달 값이 비어 있으면(`"-"`) 같은 시리즈의 직전 유효한 달 값을 쓰고 warnings 에 남긴다 (ADR-097). 쌀·양파·사과·라면·외식·카페는 정적 추정치.

### 교통 — MTA

- **URL**: https://www.mta.info/fares-tolls/subway-bus
- **자동화**: `us_transit.mjs` — 분기 1회, 전용 파서 `parseMtaFareHtml` (ADR-101)
- **방법**: `singleRide` = 탭 결제 1회 요금, `monthlyPass` = 지하철·시내버스 7일 요금 상한 × 30/7 (30일 Unlimited 는 2026-01-04 판매 종료). MTA 가 자동 요청을 403 으로 막으면 정적 값 + warnings.

### 학비

- Columbia, NYU, CUNY 공식
- Columbia: https://www.studentfinancialservices.columbia.edu/tuition-fees
- NYU: https://www.nyu.edu/admissions/tuition-and-financial-aid.html
- CUNY: https://www.cuny.edu/admissions/tuition-fees/

### 세금

- US federal + NY state + NYC city tax 정적 brackets

### 비자

- US State Department visa fees: https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/fees.html
- 자동화: `visas.mjs`
- 값 (미국 9개 도시 공통, ADR-119): 22 CFR 22.1 Item 21 — `studentApplicationFee` 185 = (a) 청원 없는 비이민 비자(E 제외, F·M·J 포함), `workApplicationFee` 205 = (b) H·L·O·P·Q·R(청원 기반 취업). 2023-06-17 시행. travel.state.gov 가 자동 요청을 403 으로 막아 eCFR 규정 원문으로 확인했다 (2026-12-28)
- Visa Integrity Fee(P.L. 119-21 §100007 — 발급 때 내는 요금, 징수 시작 공식 미확인)·SEVIS I-901·H-1B 청원 납부금은 신청 수수료가 아니라 넣지 않는다

---

## 6. LA (USD)

### 임차료

- HUD FMR `Los Angeles-Long Beach-Glendale, CA HUD Metro FMR Area` (HMFA `METRO31080MM4480`, Small Area FMR → `MSA level` 행, ADR-086) + Census ACS (LA-Long Beach-Anaheim MSA)
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS Western region (WA·CA 묶음)
- 자동화: `us_bls.mjs`

### 교통 — LA Metro

- URL: https://www.metro.net/fares/fare-capping/
- 자동화: `us_transit.mjs` — 전용 파서 `parseLaMetroFareHtml` (ADR-101)
- 방법: `singleRide` = 일반 요금 기본 요금, `monthlyPass` = 일반 요금 7일 상한 × 30/7 (30일권은 2023-07-01 폐지, EZ Transit Pass 미사용)

### 학비

- UCLA, USC, Santa Monica College 공식
- UCLA: https://www.registrar.ucla.edu/Fees-Residence/Fee-Amounts
- USC: https://financialaid.usc.edu/tuition-costs/
- SMC: https://www.smc.edu/admission/

### 세금

- federal + CA state 정적

### 비자

- 미국 공통

---

## 7. 샌프란시스코 베이 (USD)

### 임차료

- HUD FMR `San Francisco, CA HUD Metro FMR Area` (HMFA `METRO41860MM7360`, ADR-086) + Census ACS (San Francisco-Oakland-Fremont MSA)

### 식재료·외식

- BLS Western region (LA 와 같은 시리즈, 도시 보정계수 다름)

### 교통 — SFMTA

- URL: https://www.sfmta.com/fares (→ https://www.sfmta.com/getting-around/muni/fares)
- 자동화: `us_transit.mjs` — 전용 파서 `parseSfmtaFareHtml` (ADR-100)
- 방법: `monthlyPass` = "Monthly - Adult" 상품의 **"M" Pass**(Muni 전용, 지금 86). `singleRide` = "Single Ride - Adult" 상품의 **Clipper 요금**(지금 2.85, 현금가 3.00 X). Monthly - Discount·Lifeline(43)·"A" Pass(104)·Visitor Passport 는 쓰지 않는다. 페이지는 받았는데 값을 못 읽으면 정적 값 + warnings.

### 학비

- UC Berkeley, Stanford, City College of SF
- Berkeley: https://registrar.berkeley.edu/tuition-fees-residency/
- Stanford: https://financialaid.stanford.edu/undergrad/cost/

### 세금/비자

- 미국 공통 (CA state)

---

## 8. 시애틀 (USD)

### 임차료

- HUD FMR `Seattle-Bellevue, WA HUD Metro FMR Area` (HMFA `METRO42660MM7600`, Small Area FMR → `MSA level` 행, ADR-086) + Census ACS (Seattle-Tacoma-Bellevue MSA)

### 식재료·외식

- BLS Western region

### 교통 — King County Metro

- URL: https://kingcounty.gov/en/dept/metro/fares-and-payment/prices
- 자동화: `us_transit.mjs` — 전용 파서 `parseKingCountyFareHtml` (ADR-101)
- 방법: `singleRide` = "Adult fares" 의 Single ride 요금(ORCA), `monthlyPass` = PugetPass 표에서 그 요금 가치 행의 월 금액. HTML 주석은 읽지 않는다.

### 학비

- University of Washington, Seattle Central College
- UW: https://opb.washington.edu/content/tuition-fees

### 세금

- federal only (WA 는 주 소득세 없음)

### 비자

- 미국 공통

---

## 9. 보스턴 (USD)

### 임차료

- HUD FMR `Boston-Cambridge-Quincy, MA-NH HUD Metro FMR Area` (HMFA `METRO14460MM1120`, ADR-086) + Census ACS (Boston-Cambridge-Newton MSA)

### 식재료·외식

- BLS Northeast region (NY 와 같은 시리즈, 보정계수 약간 다름)

### 교통 — MBTA

- URL: https://www.mbta.com/fares

### 학비

- Harvard, MIT, BU, Northeastern
- Harvard: https://college.harvard.edu/financial-aid/cost-attendance
- MIT: https://sfs.mit.edu/undergraduate-students/the-cost-of-attendance/
- BU: https://www.bu.edu/admissions/tuition-aid/
- Northeastern: https://studentfinance.northeastern.edu/billing-payments/tuition-fees/

### 세금/비자

- 미국 공통 (MA state)

---

## 10. 런던 (GBP)

### 임차료

- **출처**: **ONS Price Index of Private Rents (PIPR)** — 월간, 2026-05-20 부터 공식 통계 (ADR-092)
  - https://www.ons.gov.uk/economy/inflationandpriceindices/datasets/priceindexofprivaterentsukmonthlypricestatistics
- **API**: `https://api.beta.ons.gov.uk/v1/data?uri=<데이터셋 경로>` → 최신 판(`datasets[0]`)의 `downloads[].file`
  → `https://www.ons.gov.uk/file?uri=<판 경로>/<파일>.xlsx` (약 18MB, 키 불필요). 구 v0 API(`api.ons.gov.uk`)는
  2024-11-25 퇴역 — 모든 경로 404.
- **자동화**: `scripts/refresh/uk_ons.mjs` — 월 1회
- **방법**: `Table 1` 시트에서 `Area code` = `E12000007`(런던 지역) 의 최신 `Time period` 행 →
  `Rental price one bed` → `oneBed`, `Rental price two bed` → `twoBed` (£/월, £1 단위 반올림, 신규·기존 임대차 전체 평균)
- **한계**: 스튜디오 열이 없어 `studio`·`share`(= studio × 0.65)는 기존 값(초기 시드)을 유지한다. 최근 2개월은 잠정치.

### 식재료·외식

- **출처**: **ONS Shopping Prices Comparison Tool** — 품목 평균가, 월간, **런던이 아니라 영국 전체 평균** (ADR-094)
  - https://www.ons.gov.uk/economy/inflationandpriceindices/articles/shoppingpricescomparisontool/2023-05-03
- **파일**: `https://github.com/onsdigital/cpi-items-actions/raw/main/datadownload.xlsx` (약 4.3MB, 키 불필요, 매월 중순 전월 자료로 갱신)
- **자동화**: `scripts/refresh/uk_ons.mjs` — 월 1회 (월세와 따로 조회)
- **방법**: `Average price` 시트의 최신 `INDEX_DATE` 에서 `ID_DESC` 로 품목을 찾아 `AVERAGE_PRICE` ÷ `WEIGHT_SIZE` × 앱 기준 수량

  | 필드         | ONS 품목 (`ID_DESC`)        | 용량    | 환산  |
  | ------------ | --------------------------- | ------- | ----- |
  | `milk1L`     | Milk - cow's (whole, fresh) | 2272 ml | 1L    |
  | `eggs12`     | Eggs - free-range           | 12 pack | 12개  |
  | `chicken1kg` | Chicken - fillet or steak   | 1000 g  | 1kg   |
  | `bread`      | Bread - sliced white        | 800 g   | 500g  |
  | `onion1kg`   | Onions                      | 1000 g  | 1kg   |
  | `apple1kg`   | Apples - not cooking        | 1000 g  | 1kg   |

- **정적 추정치**: `rice1kg`·`ramen` (기준에 맞는 ONS 품목 없음), `restaurantMeal`·`cafe` — `STATIC_GROCERIES`·`STATIC_FOOD` 상수
- **한계**: 달걀은 free-range 뿐이라 `DATA.md` §11.3 (자유방목 제외)의 예외. ONS 는 이 값을 「official statistics in development」
  로 표시한다. 품목·용량이 바뀌면 그 품목은 기존 값을 유지하고 warnings.

### 교통 — TfL

- **출처**: TfL 운임 안내 페이지 (정적 추정치), https://tfl.gov.uk/fares/ — Unified API 는 운행 상태 연결 확인용, 운임값은 정적 상수
- **API**: `https://api.tfl.gov.uk/Line/Mode/tube/Status` (연결 확인 전용, 데이터 출처 아님 — ADR-076)
- **자동화**: `uk_tfl.mjs` — 분기 1회

### 학비

- Imperial, UCL, KCL 공식
- Imperial: https://www.imperial.ac.uk/study/fees-and-funding/tuition-fees/
- UCL: https://www.ucl.ac.uk/prospective-students/undergraduate/fees-funding
- KCL: https://www.kcl.ac.uk/study/undergraduate/fees-and-funding

### 세금

- HMRC 정적 brackets (income tax + NI)

### 비자

- gov.uk visa fees: https://www.gov.uk/government/publications/visa-regulations-revised-table
- 자동화: `visas.mjs`

---

## 11. 베를린 (EUR)

### 임차료

- **출처**: **Destatis** (Federal Statistical Office) GENESIS-Online API
- **API**: `https://www-genesis.destatis.de/genesis/online`
- **자동화**: `scripts/refresh/de_destatis.mjs` — 월 1회
- **방법**: Berlin Bundesland 평균 임대료 통계

### 식재료·외식

- **출처**: Destatis CPI by item (COICOP)
- **API**: 동일 GENESIS
- **자동화**: `de_destatis.mjs`
- **방법**: 항목별 독일 평균 + Berlin 보정계수 1.0

### 교통 — BVG

- URL: https://www.bvg.de/en/tickets-fares
- 자동화: `de_transit.mjs`

### 학비

- TU Berlin, HU Berlin, FU Berlin 공식 (모두 등록비 EUR 350/학기)
- TU Berlin: https://www.tu.berlin/en/studying/courses-of-study/fees-and-financing
- 자동화: `universities.mjs`

### 세금

- 독일 federal + Berlin solidarity surcharge 정적 brackets

### 비자

- BAMF: https://www.bamf.de/EN/Themen/MigrationAufenthalt/ZuwandererDrittstaaten/zuwandererdrittstaaten-node.html
- 자동화: `visas.mjs`

---

## 12. 뮌헨 (EUR)

### 임차료

- Destatis Bavaria 평균 + Munich 보정계수 (높음)

### 식재료·외식

- Destatis CPI Germany 평균 + Munich 보정계수

### 교통 — MVV

- URL: https://www.mvv-muenchen.de/en/tickets-fares/
- 자동화: `de_transit.mjs`

### 학비

- LMU München, TU München (등록비만, 학비 무료)
- LMU: https://www.lmu.de/en/study/all-information-on-degree-programmes/student-fees-and-charges/

### 세금/비자

- 독일 공통

---

## 13. 파리 (EUR)

### 임차료

- **출처**: **INSEE** (Institut national de la statistique)
- **API**: `https://api.insee.fr/series/BDM/V1/`
- **자동화**: `scripts/refresh/fr_insee.mjs` — 월 1회
- **방법**: Paris Île-de-France region 평균 임대료

### 식재료·외식

- INSEE CPI by item
- 자동화: `fr_insee.mjs`

### 교통 — RATP

- URL: https://www.ratp.fr/en/titres-et-tarifs
- 자동화: `fr_ratp.mjs`

### 학비

- Sorbonne Université, Sciences Po, École Polytechnique
- Sorbonne: https://www.sorbonne-universite.fr/en/admissions
- Sciences Po: https://www.sciencespo.fr/students/en/cost-of-studies
- 자동화: `universities.mjs`

### 세금

- France 정적 brackets

### 비자

- France-Visas: https://france-visas.gouv.fr/
- 자동화: `visas.mjs`

---

## 14. 암스테르담 (EUR)

### 임차료

- **출처**: **CBS** (Centraal Bureau voor de Statistiek)
- **API**: `https://opendata.cbs.nl/ODataApi/odata/`
- **자동화**: `scripts/refresh/nl_cbs.mjs` — 월 1회
- **방법**: Amsterdam 평균 임대료

### 식재료·외식

- CBS CPI

### 교통 — GVB

- URL: https://en.gvb.nl/abonnementen
- 자동화: `nl_gvb.mjs`

### 학비

- UvA, VU Amsterdam, Amsterdam UAS 공식
- UvA: https://www.uva.nl/en/education/fees-and-finance/tuition-fees/

### 세금

- Belastingdienst 정적 brackets (30% ruling 별도 노트)

### 비자

- IND 공식: https://ind.nl/en/Pages/Costs.aspx

---

## 15. 시드니 (AUD)

### 임차료

- **출처**: **정적 추정치** (주 단위 월세 × 4.33 월 환산). 출처명·URL 은 ABS 로 남아 있다
- **자동화**: `scripts/refresh/au_abs.mjs` — 월 1회 실행하지만 **외부 호출이 없다.** ABS 는 품목 가격 수준이 아니라
  CPI 지수만 내서 가격 칸에 쓸 값이 없다. 실행마다 "정적 추정치" 경고를 남긴다 (ADR-114)
- 공공 자동 출처(주 정부 보증금 통계 등)로 바꾸는 일은 아직 하지 않았다

### 식재료·외식

- 정적 추정치 (ABS CPI 는 지수라 쓰지 않는다, ADR-114)
- 자동화: `au_abs.mjs` (경고만 남기고 값은 그대로)

### 교통 — Transport NSW

- URL: https://transportnsw.info/tickets-opal/opal/fares
- 자동화: `au_transit.mjs`

### 학비

- USyd, UNSW, Macquarie
- USyd: https://www.sydney.edu.au/students/student-fees.html
- UNSW: https://www.unsw.edu.au/study/how-to-apply/fees
- 자동화: `universities.mjs`

### 세금

- ATO 정적 brackets

### 비자

- Department of Home Affairs: https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing
- 자동화: `visas.mjs`
- 학생비자(subclass 500)는 "From AUD2,500.00" (2026-12-21 확인). 워킹홀리데이 417 은 페이지가 금액을 스크립트로
  그려 확인하지 못해 450 그대로 (ADR-114)

---

## 16. 멜버른 (AUD)

### 임차료·식재료·외식

- 시드니와 같다 — `au_abs.mjs` 의 정적 추정치, 외부 호출 없음 (ADR-114)

### 교통 — PTV

- URL: https://www.ptv.vic.gov.au/tickets/myki-fares/
- 자동화: `au_transit.mjs`

### 학비

- UniMelb, Monash, RMIT
- UniMelb: https://study.unimelb.edu.au/how-to-apply/international-fees
- Monash: https://www.monash.edu/fees/international
- RMIT: https://www.rmit.edu.au/study-with-us/international-students/applying-to-rmit-international-students/fees

### 세금/비자

- 호주 공통

---

## 17. 도쿄 (JPY)

### 임차료

- **출처**: **e-Stat (政府統計)** 住宅・土地統計調査 + 都道府県別民営賃貸住宅平均賃料
- **API**: `https://api.e-stat.go.jp/rest/3.0/app/json/getStatsData` (`JP_ESTAT_APP_ID` 필요)
- **자동화**: `scripts/refresh/jp_estat.mjs` — 월 1회
- **방법**: 東京都 23구 평균 임대료

### 식재료·외식

- e-Stat 消費者物価指数 (CPI Tokyo)
- 자동화: `jp_estat.mjs`

### 교통 — JR + 도쿄메트로

- URL: 도쿄메트로 https://www.tokyometro.jp/en/ticket/, JR https://www.jreast.co.jp/e/
- 자동화: `jp_transit.mjs`

### 학비

- 東京大学, 早稲田, 慶應
- 東大: https://www.u-tokyo.ac.jp/en/prospective-students/admission_fees.html
- 早稲田: https://www.waseda.jp/inst/admission/en/
- 慶應: https://www.keio.ac.jp/en/admissions/

### 세금

- 国税庁 정적 brackets (소득세 + 주민세)

### 비자

- 외무성: https://www.mofa.go.jp/j_info/visit/visa/short/novisa.html
- 자동화: `visas.mjs`

---

## 18. 오사카 (JPY)

### 임차료·식재료·외식

- e-Stat 大阪府 CMA (도쿄와 같은 스크립트)

### 교통 — 大阪Metro

- URL: https://subway.osakametro.co.jp/en/guide/page/fare.php
- 자동화: `jp_transit.mjs`

### 학비

- 大阪大学, 京大, 関西学院
- 阪大: https://www.osaka-u.ac.jp/en/admissions/tuition_fees
- 京大: https://www.kyoto-u.ac.jp/en/admissions/

### 세금/비자

- 일본 공통

---

## 19. 싱가포르 (SGD)

### 임차료

- **출처**: **SingStat** (Singapore Department of Statistics) Rental Index
- **API**: `https://tablebuilder.singstat.gov.sg/api/table/tabledata/<resourceId>`
- **자동화**: `scripts/refresh/sg_singstat.mjs` — 월 1회
- **방법**: HDB rental + private property rental 평균

### 식재료·외식

- SingStat CPI by item
- 자동화: `sg_singstat.mjs`
- **특수**: hawker centre 가격은 별도 정적 추정 (CPI 의 "Hawker food" 카테고리 사용)

### 교통 — LTA

- URL: https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/fares_payment_methods.html
- API: `https://datamall.lta.gov.sg/` (LTA DataMall, 키 필요)
- 자동화: `sg_lta.mjs`

### 학비

- NUS, NTU, SMU 공식
- NUS: https://www.nus.edu.sg/oam/admissions/international/applying/fees

### 세금

- IRAS 정적 brackets (낮음 — 0~22%)

### 비자

- ICA: https://www.ica.gov.sg/enter-transit-depart/entering-singapore
- 자동화: `visas.mjs`

---

## 20. 호치민 (VND)

### 임차료·식재료·외식

- **출처**: **GSO** (General Statistics Office of Vietnam)
- **URL**: https://www.gso.gov.vn/en/
- **API**: 제한적 (CSV 다운로드 위주). 영문 부족.
- **자동화**: `scripts/refresh/vn_gso.mjs` — 월 1회 best-effort
- **한계**: 도시별 입자도 거침. Hồ Chí Minh City 단위 데이터 일부 부재.
- **fallback**: 부재 시 기본값 + sources 에 "estimated, GSO 도시 단위 데이터 부재" 마커

### 교통

- 호치민시 공식: https://hochiminhcity.gov.vn/
- HTML fetch (영문 일부) + 정적 보완

### 학비

- VNU-HCMC, RMIT Vietnam, Fulbright
- VNU: https://en.vnuhcm.edu.vn/admissions/
- RMIT: https://www.rmit.edu.vn/study-at-rmit/fees-scholarships
- 자동화: `universities.mjs`

### 세금

- General Department of Taxation (Vietnam) 정적 brackets

### 비자

- Vietnam Immigration Department: https://immigration.gov.vn/en/
- 수수료는 달러 고시 (재무부 Thông tư 28/2026/TT-BTC — 단수 25 USD, 복수 90일 이하 50 USD). `visas.mjs` 가 `VN_USD_TO_VND` 로 동으로 환산 (ADR-105)
- 자동화: `visas.mjs`

---

## 21. 두바이 (AED)

### 임차료

- **출처**: **DSC** (Dubai Statistics Center) + **RERA** (Real Estate Regulatory Agency) Rent Index
- **URL**:
  - DSC: https://www.dsc.gov.ae/en-us/
  - RERA: https://dubailand.gov.ae/en/eservices/rental-index/
- **API**: 제한적 (CSV)
- **자동화**: `scripts/refresh/ae_fcsc.mjs` — 월 1회 (DSC + FCSC 통합)

### 식재료·외식

- **출처**: **FCSC** (UAE Federal Competitiveness and Statistics Centre) CPI
- **URL**: https://fcsc.gov.ae/en-us/
- **자동화**: `ae_fcsc.mjs`

### 교통 — RTA

- URL: https://www.rta.ae/wps/portal/rta/ae/home/fares-and-payment
- 자동화: `ae_rta.mjs`

### 학비

- AUD (American University in Dubai), University of Wollongong Dubai (선택)
- AUD: https://www.aud.edu/admissions/tuition-fees/
- 자동화: `universities.mjs`

### 세금

- N/A (UAE 개인소득세 0%)

### 비자

- UAE Government Portal: https://u.ae/en/information-and-services/visa-and-emirates-id
- 자동화: `visas.mjs`

---

## 22. 댈러스 (USD)

ADR-111 로 추가 (2026-12-17). 섹션 번호는 기존 도시 번호를 바꾸지 않으려고 끝에 붙였다.

### 임차료

- HUD FMR `Dallas, TX HUD Metro FMR Area` (HMFA `METRO19100M19100` — Collin·Dallas·Denton·Ellis·Hunt·Kaufman·Rockwall, Small Area FMR → `MSA level` 행). 같은 MSA 의 Fort Worth-Arlington HMFA(`METRO19100MM2800`)는 쓰지 않는다 (ADR-111)
- Census ACS 교차 검증(화면 미노출): CBSA 19100 Dallas-Fort Worth-Arlington — 포트워스 포함
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS South region 시리즈(`APU0300…`, 달걀·우유 포함) × 보정계수 **1.03** = BEA 2024 대도시 RPP(`RPPALL19100` 102.879) ÷ 100. 기존 5개 미국 도시 계수와 규칙이 다르다 (ADR-111)
- 자동화: `us_bls.mjs`

### 교통 — DART

- URL: https://www.dart.org/fare/general-fares-and-overview/fares/cost-calculator (요금 메인 페이지는 Angular 렌더라 HTML 에 금액이 없다)
- 자동화: `us_transit.mjs` — 전용 파서 `parseDartFareHtml` (ADR-111)
- 방법: `monthlyPass` = Local Monthly Pass (지금 126, Regional 192 미사용). `singleRide` = 3-Hour Pass 3 — 2025-03-01 개편으로 1회권이 3시간권으로 바뀌었고 금액을 담은 정적 페이지가 없어 **정적 값만** 쓴다(`staticFields`). `taxiBase` = 3.00 정적 — Dallas City Code 47A-2.4.8(f)(1)(A) 최대 initial meter drop (조례 32467, 2023-06-14). 그 뒤 개정 여부는 통합 조례집(amlegal)이 자동 요청을 403 으로 막아 확인하지 못했다 (2026-12-17) — 요금 재확인 때 함께 본다
- 차량비는 넣지 않는다 — 대중교통 요금만 (ADR-111)

### 학비

- UT Dallas, SMU (공식 페이지에서 직접 확인한 2026-27 학부 비거주 금액)
- UT Dallas: https://enroll.utdallas.edu/affordability/ — Non-Texas Resident Tuition & Fees 40,164
- SMU: https://www.smu.edu/enrollment-services/student-financial-services/cost-and-payment/cost-of-attendance — tuition 63,736 + fees 8,080
- 자동화: `universities.mjs`

### 세금/비자

- 미국 공통 (TX 는 주 소득세 없음)

---

## 23. 오스틴 (USD)

ADR-111 로 추가 (2026-12-17).

### 임차료

- HUD FMR `Austin-Round Rock-San Marcos, TX MSA` (`METRO12420M12420`) + Census ACS (CBSA 12420)
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS South region (댈러스와 같은 시리즈) × 보정계수 **0.98** = BEA 2024 대도시 RPP(`RPPALL12420` 98.120) ÷ 100 — 두 텍사스 도시의 식비 차이는 계수뿐 (ADR-111)
- 자동화: `us_bls.mjs`

### 교통 — CapMetro

- URL: https://www.capmetro.org/fare/general-fares-overview/fares
- 자동화: `us_transit.mjs` — 전용 파서 `parseCapMetroFareHtml` (ADR-111)
- 방법: 제목이 정확히 "Local Fares" 인 표에서 `singleRide` = Single Ride (지금 1.25), `monthlyPass` = Per Calendar Month **월 요금 상한** (지금 41.25, Umo 앱·충전식 카드). Commuter·Reduced·Equifare 미사용
- **요금 인상**: 2027-01-10 Local 1.50 / 월 상한 49.50, 2029-01 에 또 인상. 정기 `refresh-transit`(분기 1일)로는 늦으므로 인상 뒤 main 에서 수동 실행한다 (AUTOMATION.md §4.3)
- `taxiBase` = 2.50 **추정치** — 2018-06 요금 자율화로 시가 정한 현재 요금이 없다. 자율화 이전 시 문서 "Taxi Cab Rate Comparison by City"(https://services.austintexas.gov/edims/document.cfm?id=134536, 날짜 없음)의 drop charge 를 쓰고, 교통 출처에 이 문서를 확인일 고정으로 함께 남긴다 (ADR-111)

### 학비

- UT Austin: https://onestop.utexas.edu/managing-costs/cost-tuition-rates/cost-of-attendance/ — 2026-27 Non-Resident Tuition 42,554–51,106 의 하한 (전공마다 다름)
- 자동화: `universities.mjs`

### 세금/비자

- 미국 공통 (TX 는 주 소득세 없음)

---

## 24. 시카고 (USD)

ADR-113 으로 추가 (2026-12-21).

### 임차료

- HUD FMR `Chicago-Joliet-Naperville, IL HUD Metro FMR Area` (HMFA `METRO16980M16980` — Cook·DuPage·Kane·Lake·McHenry·Will, Small Area FMR → `MSA level` 행). 같은 MSA 의 DeKalb·Grundy·Kendall·Gary(IN)·Jasper(IN) FMR 지역은 쓰지 않는다 (ADR-113)
- Census ACS 교차 검증(화면 미노출): CBSA 16980 Chicago-Naperville-Elgin, IL-IN — 인디애나 포함
- 교외 5개 카운티를 포함한 지역 값이라 시카고 시내 체감가보다 낮을 수 있다 (다른 미국 도시도 같은 구조)
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS Midwest region × 보정계수 **1.04** = BEA 2024 대도시 RPP(CBSA 16980 All items 103.505) ÷ 100 — 텍사스와 같은 규칙 (ADR-111·ADR-113)
- 닭가슴살만 Midwest 시리즈 `APU0200FF1101`. 우유·달걀은 Midwest 시리즈에 2026년 값이 없고, 식빵(`APU0200702111`)은 2026-05 뒤로 끊겨 셋 다 미국 전체(`APU0000…`)를 쓴다 (주인 결정, ADR-113)
- 시카고 대도시(`S23A`)·East North Central(`0230`) 식품 평균가 시리즈는 없다
- 자동화: `us_bls.mjs`

### 교통 — CTA

- URL: https://www.transitchicago.com/fares/ (정적 HTML 요금표, "Fare chart effective February 20, 2023")
- 자동화: `us_transit.mjs` — 전용 파서 `parseCtaFareHtml` (ADR-113). 일반 파서는 "1-Day CTA/Pace Pass $5" 를 먼저 잡고 범위 밖이라 버려 이 페이지를 읽지 못한다
- 방법: 첫 칸이 정확히 "'L' train fare" 인 행의 Full 칸 = `singleRide` (지금 2.50, 버스 2.25 아님), "30-Day CTA/Pace Pass" 행의 Full 칸 = `monthlyPass` (지금 75). O'Hare 요금(5)·Reduced 칸 미사용
- 요금 동결: NITA 2027 예산서 — 2027-06-01 전에는 요금을 올리지 않는다. NITA 법에 따라 2028-06-01 까지 지역 요금 상한(fare capping)을 도입한다 — 월 상한이 생기면 월 금액 기준을 다시 본다
- `taxiBase` = 3.25 — 시 조례 9-112-600(a) 첫 1/9마일 요금. 2026-04-15 통과한 조례 SO2025-0019931(시 의회 사무처 eLMS 의 통과본, https://api.chicityclerkelms.chicago.gov/matter/8EF0B273-1F9A-F011-B4CB-001DD80F82AD)은 거리 요금(1/9마일 0.25 → 0.31)·시간 요금(45초 0.31)만 올리고 이 값은 그대로 뒀다. 2026-07-01 시행, 2026-12-28 확인 (ADR-119). 같은 조례가 새로 넣은 러시아워 2.50(15:30~19:00)·야간 1.00(20:00~06:00)은 넣지 않는다. 유류 할증은 2026-11-20 에 끝났다. 시 BACP 의 2026-07-01 요금표 PDF 는 여전히 자동 요청을 403 으로 막는다. 교통 출처에 BACP 안내 페이지(https://www.chicago.gov/city/en/depts/bacp/provdrs/vehic/svcs/ridesmartchicago.html)를 확인일 고정으로 함께 남긴다 — ADR-113 때 이름("… 원문은 확인하지 못함 (추정치)")은 `legacyNames` 로 지운다

### 학비

- UIC: https://ois.uic.edu/immigration/estimated-expenses/ — 2026-27 학부 "All undergraduate programs" Tuition & Fees 35,596 (단과대학별 36,660~40,392)
- UChicago: https://bursar.uchicago.edu/tuition-and-fees/tuition-and-fees-2026-27/tuition-and-fees-2026-27-college — College (Flat-Rate) 25,320/분기 + 분기 fees (Student Services 559 · U-Pass 106 · Class 240) × 3분기 = 78,675. 학생 건강보험(USHIP) 제외
- 자동화: `universities.mjs`

### 세금/비자

- 미국 공통

---

## 25. 캘거리 (CAD)

ADR-116 으로 추가 (2026-12-23).

### 임차료

- Statistics Canada Table 34-10-0133-01 (CMHC 평균 월세 원자료, StatCan WDS 벡터 API 수신) — Calgary CMA (geo 146), https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3410013301
- 방법: `Apartment structures of six units and over` 평균 임대료 — bachelor `v3824422` → studio, 1BR `v3824610` → oneBed, 2BR `v3824798` → twoBed (2026-10 조사 1,367 / 1,576 / 1,923). `share` 는 `studio × 0.65` 추정 (다른 캐나다 도시와 같은 기준 — ADR-078, ADR-059)
- 자동화: `ca_cmhc.mjs`

### 식재료·외식

- 식재료: Statistics Canada Table 18-10-0245-01 — **Alberta 주 평균** (에드먼턴 등 포함, 다른 캐나다 도시와 같은 품목·환산, ADR-098). 벡터: 우유 1159447307 · 달걀 1159447314 · 쌀 1458870234 · 닭가슴살 1159447302 · 식빵 1353834658 · 양파 1159447329 · 사과 1159447315
- `ramen`·`restaurantMeal`·`cafe` 는 공공 가격 출처가 없어 **토론토 정적 추정치(1.4 · 21 · 5.8)** 를 그대로 쓴다 (주인 결정, ADR-116)
- 자동화: `ca_statcan.mjs`

### 교통 — Calgary Transit

- **출처**: Calgary Transit 요금 페이지
- **URL**: https://www.calgarytransit.com/fares---passes.html (서버 렌더 HTML 표)
- **자동화**: `ca_calgary_transit.mjs` (ADR-116)
- **방법**: 제목이 "Fares" 인 표의 Adult 행 `Cash Fares` 칸 = `singleRide` (지금 4.00), 제목이 "Passes" 인 표의 Adult 행 `Monthly Pass` 칸 = `monthlyPass` (지금 126.00). 칸 안 기울임 예고 문구 "($4.15 effective Jan 1, 2027)"·"($131.00 …)" 의 금액은 읽지 않는다
- **2027-01-01 인상**: 1회 4.15, 월 131. 페이지가 새 요금으로 바뀌면 파서가 새 값을 읽는다. 정기 실행은 2027-01-02 09:00 UTC 다 (AUTOMATION.md §4.3)
- `taxiBase` = 4.50 — City of Calgary 택시 미터 요금 안내(https://www.calgary.ca/taxis-ride-share/meter-rates.html)의 "첫 120m 최대 규정요금" (2026-12-23 확인). **최대** 요금이라 회사는 더 낮게 받을 수 있다. 교통 출처에 확인일 고정으로 함께 남긴다

### 학비

- University of Calgary: https://calendar.ucalgary.ca/pages/b15b7e973a234197aded0daf61f34b9a — 학사편람 P.1.1 International "Most Faculties" 과목당 3,078.21 × 10과목 = 30,782 + 일반 수수료(P.1.2, Fall·Winter 2학기 — 대학 수수료·학생회·UPass) 1,366 = **32,148**. 건강·치과 플랜과 기부금은 뺀다 (시카고에서 학생 보험을 뺀 것과 같은 기준)
- Mount Royal University: https://www.mtroyal.ca/academics/fees/pages/2026-27/international-student-tuition-max.php — 2026-27 Year 1 수업료 24,277 + 필수 수수료 2,432.68 = **26,710** (학교가 적은 합계)
- 자동화: `universities.mjs`

### 세금

- Canada federal + Alberta provincial brackets

### 비자

- 캐나다 공통 (`VISA_REGISTRY.CA`)

---

## 26. 애틀랜타 (USD)

ADR-116 으로 추가 (2026-12-23).

### 임차료

- HUD FMR `Atlanta-Sandy Springs-Roswell, GA HUD Metro FMR Area` (HMFA `METRO12060M12060`). 같은 MSA 의 외곽 5개 카운티 FMR 지역(Butts·Haralson·Lumpkin·Meriwether·Morgan)은 쓰지 않는다 (ADR-116)
- Census ACS 교차 검증(화면 미노출): CBSA 12060 Atlanta-Sandy Springs-Roswell, GA
- 교외 카운티를 포함한 지역 값이라 시내 체감가보다 낮을 수 있다 (다른 미국 도시도 같은 구조)
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS South region × 보정계수 **1.00** = BEA 2024 대도시 RPP(CBSA 12060 All items 100.047) ÷ 100 — 텍사스와 같은 규칙 (ADR-111·ADR-116)
- 우유·달걀·식빵·닭가슴살 모두 South 시리즈(`APU0300…`) — 댈러스·오스틴과 같은 시리즈라 세 도시 차이는 보정계수뿐이다
- 애틀랜타 대도시(`S35C`)·South Atlantic(`0350`) 식품 평균가 시리즈는 없다
- 쌀·양파·사과·라면·외식·카페는 정적 추정치 × 1.00 이라 보정계수가 같은 시애틀과 값이 같다
- 자동화: `us_bls.mjs`

### 교통 — MARTA

- URL: https://itsmarta.com/ride/how-to-pay/fares-and-transfers (서버 렌더 HTML 요금 타일)
- 자동화: `us_transit.mjs` — 전용 파서 `parseMartaFareHtml` (ADR-116). 일반 파서는 이 페이지에서 1회 요금을 읽지 못한다
- 방법: 요금 타일(`<h3>` 이름 + 바로 뒤 `<span>` 금액)에서 이름이 정확히 "Standard fare" 인 타일 = `singleRide` (지금 2.50, 3시간 환승 포함), "30-Day Pass" 타일 = `monthlyPass` (지금 95). Reduced·스트리트카·7-Day Pass 타일은 쓰지 않는다
- `taxiBase` = 3.50 **추정치** — 2023-06 시의회 요금 인상 안내(조례 23-O-1235, 첫 1/8마일 요금)의 값이다. 시의회 안내 페이지(https://citycouncil.atlantaga.gov/Home/Components/News/News/3457/175)와 조례 원문이 자동 요청을 403 으로 막아 원문을 확인하지 못했다 (2026-12-23). 최소요금 10 은 앱에 넣지 않는다. 교통 출처에 안내 페이지를 확인일 고정으로 함께 남긴다 (ADR-116)

### 학비

- Georgia Tech: https://finaid.gatech.edu/costs/undergraduate-costs — 2026-27 First-Year Out of Country 수업료 35,610 + 필수 학생 수수료 1,716 = **37,326**
- Emory: https://studentfinancials.emory.edu/_includes/documents/website_eu_bot_2026-2027-tuition-and-fee-schedule_final-3_updated-7.16.26.pdf — 2026-27 학부 수업료 70,300 + Activity 274 + Athletic 562 + Health & Wellness 312 = **71,448** (사립, 거주 구분 없음)
- 자동화: `universities.mjs`

### 세금/비자

- 미국 공통

---

## 27. 워싱턴 DC (USD)

ADR-120 으로 추가 (2026-12-29).

### 임차료

- HUD FMR `Washington-Arlington-Alexandria, DC-VA-MD HUD Metro FMR Area` (HMFA `METRO47900M47900`). 같은 MSA 의 외곽 4개 FMR 지역(Jefferson WV·Warren VA·Culpeper VA·Rappahannock VA)은 쓰지 않는다 (ADR-120)
- Census ACS 교차 검증(화면 미노출): CBSA 47900 Washington-Arlington-Alexandria, DC-VA-MD-WV — 외곽 4개 FMR 지역 포함
- 버지니아·메릴랜드 교외를 포함한 지역 값이라 DC 시내 체감가보다 낮을 수 있다 (다른 미국 도시도 같은 구조)
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS South region × 보정계수 **1.09** = BEA 2024 대도시 RPP(CBSA 47900 All items 108.811) ÷ 100 — 텍사스와 같은 규칙 (ADR-111·ADR-120)
- 우유·달걀·식빵·닭가슴살 모두 South 시리즈(`APU0300…`) — 댈러스·오스틴·애틀랜타와 같은 시리즈라 차이는 보정계수뿐이다
- DC 대도시(`S35A`)·South Atlantic(`0350`) 식품 평균가 시리즈는 없다
- 쌀·양파·사과·라면·외식·카페는 정적 추정치 × 1.09
- 자동화: `us_bls.mjs`

### 교통 — WMATA

- URL: https://www.wmata.com/pay/pay-passes.html (서버 렌더 HTML — 요금 카드 + 패스 표)
- 자동화: `us_transit.mjs` — 전용 파서 `parseWmataFareHtml` (ADR-120). 일반 파서는 이 페이지에서 월 패스를 읽지 못한다
- 방법: 요금 카드 "Local bus, one-way" 의 Full fare = `singleRide` (지금 2.25). Metrorail 은 거리 요금(`$2.25-$6.75`)이라 1회 요금으로 쓰지 않는다. 패스 표 "Monthly Metro Rail and Metro Bus Pass" 의 `$72.00 - $216.00` 에서 가장 낮은 값 = `monthlyPass` (지금 72 — 1회 2.25 단계 × 32회분, 시애틀 PugetPass 와 같은 기준). 할인·7-Day·Short Trip Pass 미사용
- `taxiBase` = 4.00 — DC 차량영업국(DFHV) 택시 요금 안내(https://dfhv.dc.gov/page/taxicab-fares)의 첫 1/8마일 요금 (2024-08-02 시행, 2026-12-29 확인). 승객 추가 0.50·유류 할증 1.00 은 넣지 않는다. 교통 출처에 확인일 고정으로 함께 남긴다

### 학비

- Georgetown: https://studentaccounts.georgetown.edu/tuition/undergraduate/ — 2026-27 Full-Time 학기당 37,260 × 2 + Student Activity Fee 105.50 × 2 = **74,731** (건강보험 제외, 사립)
- GWU: https://bulletin.gwu.edu/fees-financial-regulations/ — 2026-27 입학 학부 수업료 72,000 + 학생회비(학기 최대 45) × 2 + U-Pass 115 × 2 + 국제학생 수수료 60 × 2 = **72,440** (입학 1회 수수료·기숙사생 활동비 제외). Student Accounts 페이지는 403 이라 Bulletin 을 쓴다
- 자동화: `universities.mjs`

### 세금/비자

- 미국 공통

---

## 28. 샌디에이고 (USD)

ADR-120 으로 추가 (2026-12-29).

### 임차료

- HUD FMR `San Diego-Chula Vista-Carlsbad, CA MSA` (`METRO41740M41740` — San Diego 카운티 하나)
- Census ACS 교차 검증(화면 미노출): CBSA 41740
- 카운티 전체 값이라 해안·시내 체감가보다 낮을 수 있다
- 자동화: `us_hud.mjs` + `us_census.mjs`

### 식재료·외식

- BLS West region × 보정계수 **1.12** = BEA 2024 대도시 RPP(CBSA 41740 All items 111.998) ÷ 100 (ADR-111·ADR-120)
- 우유·식빵·닭가슴살은 West 시리즈(`APU0400…`), 달걀은 미국 전체(`APU0000708111`, ADR-096) — LA·SF·시애틀과 같은 시리즈
- 샌디에이고 대도시(`S49E`) 식품 평균가 시리즈는 없다
- 같은 권역 LA(1.05)·SF(1.25)·시애틀(1.00)의 계수는 RPP 규칙으로 만든 값이 아니라, 정적 품목·외식·카페가 LA 보다 비싸게 나온다
- 자동화: `us_bls.mjs`

### 교통 — MTS

- URL: https://www.sdmts.com/fares/fare-chart (서버 렌더 HTML 요금표)
- 자동화: `us_transit.mjs` — 전용 파서 `parseMtsFareHtml` (ADR-120). 일반 파서는 이 페이지에서 월 정기권을 읽지 못한다
- 방법: 행 "MTS Bus" 의 Adult = `singleRide` (지금 3, 트롤리와 같다), 행 "Regional Adult Month Pass" 의 Standard = `monthlyPass` (지금 85). Premium(125)·Reduced·PRONTO LIFE 미사용
- `taxiBase` = 4.00 — MTS 2026 택시 최대 요금 공청회 공고 PDF(https://www.sdmts.com/sites/default/files/2026-02/public-hearing-notice-2026-taxicab-maximum-rates-of-fare-2.pdf)의 일반 택시 flag drop (MTS 이사회 정책 34, 2026-12-29 확인). **최대** 요금이라 회사는 더 낮게 받을 수 있다. 카드 단말기(POS) 차 상한 4.20 은 쓰지 않는다. MTS 택시 안내 페이지(https://www.sdmts.com/taxi)는 403 이라 공고 PDF 를 확인일 고정으로 남긴다

### 학비

- UC San Diego: https://students.ucsd.edu/finances/fees/registration/2026-27/index.html — 2026-27 첫 등록 학부생 분기 Student Services Fee 462 + Tuition 4,734 + Nonresident Supplemental Tuition 13,090 + 전 학부생 분기 fees 821.32, × 3분기 = **57,322** (건강보험·1회성 수수료·칼리지별 활동비 제외)
- University of San Diego: https://www.sandiego.edu/torero-hub/tuition-and-fees/undergraduate.php — 2026-27 Full-Time 수업료 64,100 + Fees 1,099 = **65,199** (건강보험 제외, 사립)
- 자동화: `universities.mjs`

### 세금/비자

- 미국 공통

---

## 부록 A — 자동화 스크립트 매핑

> **`sources[].url` 은 도시별 실제 공공 출처를 가리킨다 (ADR-071).** `universities.mjs` / `visas.mjs` 는 모듈 상수 `SOURCE` 대신 `buildSource(cityId)` 로 도시별 디스크립터를 만든다 — 학비는 위 각 도시 §학비 절의 **첫 번째 대학 URL**, 비자는 §비자 절의 **정부 공식 페이지 URL** 이 그대로 기록되고, 출처명도 `UBC · SFU · BCIT 공식 국제학생 학비 페이지 (정적 추정치)` / `캐나다 이민·난민·시민권부(IRCC) 공식 비자 수수료 페이지 (정적 추정치)` 처럼 도시별로 구체화된다. 이전에는 두 카테고리 40개 출처가 모두 본 문서의 GitHub URL 을 가리켰다. 도시별 학비·비자 URL 을 수정할 때는 본 문서와 `scripts/refresh/{universities,visas}.mjs` 의 registry 를 함께 갱신한다 (registry 가 코드상 단일 출처).

| 도시       | 임차료           | 식재료·외식     | 교통           | 학비         | 세금   | 비자  |
| ---------- | ---------------- | --------------- | -------------- | ------------ | ------ | ----- |
| 서울       | kr_molit         | kr_kca·kr_kosis | kr_seoul_metro | N/A          | N/A    | N/A   |
| 밴쿠버     | ca_cmhc          | ca_statcan      | ca_translink   | universities | static | visas |
| 토론토     | ca_cmhc          | ca_statcan      | ca_ttc         | universities | static | visas |
| 몬트리올   | ca_cmhc          | ca_statcan      | ca_stm         | universities | static | visas |
| 캘거리     | ca_cmhc          | ca_statcan      | ca_calgary_transit | universities | static | visas |
| 뉴욕       | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| LA         | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| SF Bay     | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 시애틀     | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 보스턴     | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 댈러스     | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 오스틴     | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 시카고     | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 애틀랜타   | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 워싱턴 DC  | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 샌디에이고 | us_hud·us_census | us_bls          | us_transit     | universities | static | visas |
| 런던       | uk_ons           | uk_ons·static   | uk_tfl         | universities | static | visas |
| 베를린     | de_destatis      | de_destatis     | de_transit     | universities | static | visas |
| 뮌헨       | de_destatis      | de_destatis     | de_transit     | universities | static | visas |
| 파리       | fr_insee         | fr_insee        | fr_ratp        | universities | static | visas |
| 암스테르담 | nl_cbs           | nl_cbs          | nl_gvb         | universities | static | visas |
| 시드니     | au_abs           | au_abs          | au_transit     | universities | static | visas |
| 멜버른     | au_abs           | au_abs          | au_transit     | universities | static | visas |
| 도쿄       | jp_estat         | jp_estat        | jp_transit     | universities | static | visas |
| 오사카     | jp_estat         | jp_estat        | jp_transit     | universities | static | visas |
| 싱가포르   | sg_singstat      | sg_singstat     | sg_lta         | universities | static | visas |
| 호치민     | vn_gso           | vn_gso          | static         | universities | static | visas |
| 두바이     | ae_fcsc          | ae_fcsc         | ae_rta         | universities | N/A    | visas |

## 부록 B — 자동화 한계 명시 매트릭스

| 도시·항목               | 자동화 가능? | 한계                                                   |
| ----------------------- | ------------ | ------------------------------------------------------ |
| 호치민 임차료           | ⚠️ 부분      | GSO 도시별 데이터 부재 → "estimated" 마커              |
| 호치민 외식             | ⚠️ 부분      | 동일                                                   |
| 런던 식재료             | ⚠️ 부분      | ONS 영국 전체 평균 6개, 쌀·라면은 정적 (ADR-094)       |
| 런던 외식               | ✅ 정적      | `uk_ons` 정적 추정치, 외부 조회 없음 (ADR-093)         |
| 두바이 학비             | ⚠️ 부분      | DSC 데이터 부재 → AUD/Wollongong 공식만                |
| 모든 도시 외식 1끼      | ⚠️ 보정      | CPI 평균값 + 정적 보정계수. 실제 식당 가격 추정.       |
| 모든 도시 세금          | ✅ 정적      | 연 1회 brackets 갱신 (`data/static/tax_brackets.json`) |
| 호치민·두바이 비자 영문 | ⚠️ 부분      | 영문 정보 제한 → 추정 + 마커                           |

위 한계는 모두 sources 배열에 "static", "estimated", "manual-fallback" 마커로 표기하여 사용자에게 투명하게 노출.

## 부록 C — 환율 fallback chain (재확인)

ADR-026 에 따라 3단계:

1. open.er-api.com (클라이언트, 일별)
2. ECB Exchange Rates (자동 백업)
3. 한국은행 환율 (`scripts/refresh/fx_backup.mjs` 가 분기별 갱신, `data/fx_fallback.json`)
