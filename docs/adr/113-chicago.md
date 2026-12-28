[← ADR 인덱스](../ADR.md)

# ADR-113: 시카고를 추가한다 — BLS Midwest 시리즈 구성, CTA 요금 기준, 택시 추정치

**상태:** 채택 (2026-12-21) — 결정 5 의 "추정치" 표기·출처 이름·접속일은 Superseded by ADR-119 (2026-07-01 시행 시 조례로 $3.25 확인, 값은 그대로)

**맥락:**

- 주인 결정(2026-12-21): 시카고를 24번째 도시로 추가한다. 댈러스·오스틴(ADR-111)과 같은 틀로 한다. 같은 조사에서 본
  브리즈번은 넣지 않는다. 월 정기권도 월 상한도 없고(50센트 균일 요금), 공공 식품 가격 출처가 없어 식비가 시드니·멜버른
  정적값을 그대로 복사한 값이 되기 때문이다.
- 조사(2026-12-21): 시카고는 HUD·Census·BLS·CTA 모두 공공 자동 출처가 있다. 다만 BLS Midwest 식품 평균가 시리즈
  일부가 비어 있고, CTA 요금 페이지는 기존 일반 파서로 읽히지 않는다. 시 택시 요금표 PDF 는 이 망에서 403 이다.
- 이미 나간 앱(1.1.0·1.1.1·1.2.0)은 도시 수·ID 를 고정한 검증이 없다. 앱은 `parseLenient` 로 도시마다 검증해 통과한
  도시만 싣는다(ADR-111 과 같다).

**결정:**

1. **도시와 이름.** ID `chicago`, 한글 "시카고", 영문 "Chicago", 미국·USD·권역 `na`(북미). 출시 도시는
   서울 + 해외 23개 = 24개가 된다.
2. **월세 — HUD FMR.** `METRO16980M16980` "Chicago-Joliet-Naperville, IL HUD Metro FMR Area"
   (Cook·DuPage·Kane·Lake·McHenry·Will). Small Area FMR 지역이라 응답의 `zip_code: "MSA level"` 행을 쓴다
   (ADR-086 파서 그대로). 기능 브랜치 `refresh-rent` 실행(50945416339, 2026-12-22)의 HUD API 응답 값은
   studio·1베드·2베드 1,678 / 1,780 / 2,011 이다(조사 보고서가 옮긴 FY2027 공개 파일 `FY27_FMRs.xlsx` 값과 같다).
   - 같은 MSA 의 다른 FMR 지역(DeKalb `METRO16980MM2050`, Grundy `MM3170`, Kendall `MM3780`, Gary IN `MM2960`,
     Jasper IN `N18073`)은 넣지 않는다. 댈러스에서 포트워스를 뺀 것과 같다.
   - share 는 studio × 0.65 추정(ADR-059). Census ACS 교차 검증(`rent.censusMedian`, 화면 미노출)은
     CBSA 16980 "Chicago-Naperville-Elgin, IL-IN" — 인디애나를 포함한다.
   - 교외 5개 카운티를 포함한 값이라 시카고 시내 체감가보다 낮을 수 있다. 다른 미국 도시도 같은 구조다.
3. **식비 — BLS Midwest + 보정계수.**
   - 일리노이는 BLS Midwest 권역(`0200`)이다. 시카고 대도시(`S23A`)·East North Central(`0230`) 식품 평균가 시리즈는
     없다("Series does not exist").
   - `BLS_SERIES.midwest` = 우유 `APU0000709112`·달걀 `APU0000708111`·식빵 `APU0000702111`(셋 다 미국 전체)·
     닭가슴살 `APU0200FF1101`(Midwest). BLS v1 공개 API 로 2026-12-21 확인한 상태:
     - Midwest 우유 `APU0200709112`·달걀 `APU0200708111` 은 2026년 값이 없다 → 미국 전체(Northeast 와 같은 방식, ADR-096).
     - Midwest 식빵 `APU0200702111` 은 2026-05(1.658) 뒤로 값이 없다. `parseBlsResponse` 는 최신 달이 `"-"` 일 때만
       대체를 알리고(ADR-097) 시리즈가 그냥 끊기면 옛 값을 경고 없이 쓴다. 그래서 **식빵도 미국 전체**를 쓴다
       (주인 결정 — 끊김 검사를 새로 넣지 않는다).
   - **보정계수 1.04** = BEA 2024 대도시 RPP(All items) ÷ 100 을 소수 둘째 자리로 반올림, ADR-111 과 같은 규칙
     (1.03505 → 1.04 — 다른 도시 계수와 자릿수를 맞추려고 셋째 자리 1.035 를 쓰지 않는다). BEA 공개 파일
     `MARPP_MSA_2008_2025.csv` 의 CBSA 16980 2024 = 103.505(2025 = 103.644 도 1.04). FRED 는 이 망에서 응답이 없어
     BEA 원본으로 확인했다(같은 파일의 댈러스 2024 = 102.879 가 ADR-111 의 FRED 값과 같다).
   - 결과: 2026-11 BLS 값 × 1.04 = 우유 1L 1.15 · 달걀 12개 2.39 · 닭가슴살 1kg 8.83 · 식빵 1.95. 정적 품목·외식·카페는
     정적 값 × 1.04(외식 18.72 · 카페 5.72).
   - 한계는 ADR-111 그대로다. 기존 5개 도시 계수는 이 규칙이 아니라서 시카고(1.04)가 시애틀(1.00)보다 식비가 비싸게
     나온다(RPP 는 시애틀이 더 높다). 댈러스(1.03)와는 정적 품목이 계수 비율만큼만 다르다.
4. **교통 — CTA 요금표.** 전용 파서 `parseCtaFareHtml` 이 https://www.transitchicago.com/fares/ 의 요금표에서 첫 칸이
   정확히 그 이름인 행의 Full 칸을 읽는다.
   - `singleRide` = "'L' train fare" **$2.50** (주인 결정 — 버스 $2.25 가 아니라 전철). "'L' train fare from
     O'Hare"($5)·Reduced 칸은 읽지 않는다.
   - `monthlyPass` = "30-Day CTA/Pace Pass" **$75**. 금액 칸에 `$` 가 없다(`75`). 일반 파서 `parseFareHtml` 은
     "1-Day CTA/Pace Pass $5" 를 먼저 잡고 범위(30~300) 밖이라 버려 이 페이지를 읽지 못한다.
   - 요금표는 "Fare chart effective February 20, 2023" 그대로다. 2025-10 보도된 2026 인상안(L $2.75, 30-Day $85)은
     공식 요금표에 반영되지 않았다. NITA(Northern Illinois Transit Authority) 2027 예산서는 2027-06-01 전에는 요금을
     올리지 않는다고 적었다. 페이지가 바뀌면 파서가 새 값을 읽는다(인상 뒤 표 픽스처로 테스트).
   - NITA 법에 따라 2028-06-01 까지 지역 요금 상한(fare capping)이 생긴다. 월 상한이 생기면 월 금액 기준을 다시 본다.
5. **택시 기본요금 $3.25 — 추정치.**
   - 시 BACP 안내 페이지(RideSmart Chicago)는 "Chicago Taxi Fare Rates Information Sheet – Effective July 1, 2026" 를
     요금표 PDF(`chicagotaxiplacard2026.pdf`)로만 건다. 그 PDF·2020 요금표 PDF·시 조례집(amlegal)이 모두 자동 요청을
     403 으로 막아 **원문을 확인하지 못했다**(우회하지 않았다).
   - 값의 근거는 2020 요금표(검색 결과 발췌)와 2026-04 시의회 요금 인상 보도("flag pull $3.25 그대로, 마일당
     $2.25 → $2.79")다. 2026-10-21 에 생긴 유류 할증은 2026-11-20 에 끝났다(안내 페이지 직접 확인).
   - `taxiBase` 는 양수 필수라 비울 수 없어 이 값을 쓰고, 교통 출처에 안내 페이지를 따로 남긴다 — 이름
     "City of Chicago 택시 요금 안내 — 2026-07-01 시행 요금표 원문은 확인하지 못함 (추정치)", 접속일 = 사람이 페이지를
     확인한 날(2026-12-21, `SourceDescriptor.accessedAt`, ADR-111).
6. **학비 — 공식 페이지에서 직접 확인한 2026-27 학부 국제학생 금액만.**
   - UIC $35,596 — OIS 2026-27 estimated expenses "All undergraduate programs unless otherwise mentioned below" Tuition &
     Fees(9개월). 단과대학별로는 $36,660~$40,392 다.
   - UChicago $78,675 — Bursar "Tuition and Fees 2026-27 College": College (Flat-Rate) $25,320/분기 + 분기 fees
     (College Student Services $559 · U-Pass $106 · Class $240) × 3분기. SMU 처럼 fees 를 포함한 연 합계다(주인 결정,
     ADR-109). 학생 건강보험(USHIP)은 넣지 않는다 — 다른 도시도 보험료는 넣지 않았다.
   - Northwestern 은 시카고 밖(Evanston)이라 넣지 않았다.
7. **비자** — 미국 등록부 재사용(`CITY_TO_COUNTRY` 에 `US`). 값은 다른 미국 도시와 같다. travel.state.gov 는 이 망에서
   403 이라 다시 확인하지 못했다.
8. **데이터는 fetcher 결과로만 만든다 (ADR-032).** ADR-111 §8 순서 그대로 — 키 없는 fetcher(`us_transit`,
   `us_bls --useStatic`, `universities --useStatic`, `visas --useStatic`)를 시카고만 대상으로 로컬 실행 →
   `build_data.mjs --keep-generated-at` → 기능 브랜치에서 `refresh-rent`·`refresh-prices` 를 `workflow_dispatch`
   (StatCan 점검 구간 KST 14:00~22:30 밖) → 자동 PR 에서 `chicago.json` 만 가져와 다시 빌드 → `validate_cities` 와
   기존 23개 도시 불변 확인.
9. **앱 코드** — `src/lib/sourceAgency.ts` 에 `transitchicago.com`(시카고 교통공사)·`chicago.gov`(시카고시)를 더한다.
   다음 빌드(또는 OTA)부터 한글 기관명이 나오고, 그 전의 1.2.0 은 줄인 원문 이름("CTA"·"City of Chicago 택시 요금
   안내 — 2026-07-01 시행 요금표 원문은 확인하지 못함")을 낸다. 1.1.x 에는 출처 띠가 없다.

**대안 (기각):**

- **식빵 Midwest 시리즈 + 끊김 검사** — Midwest 값(2026-05, 1.658 × 1.04 = 1.72)을 쓰려면 `parseBlsResponse` 에
  "최신 값이 N개월보다 오래됐다" 검사를 새로 넣어야 한다. 주인이 미국 전체를 골랐다.
- **1회 = 버스 $2.25** — 주인이 전철('L') 요금을 골랐다.
- **UChicago 수업료만($75,960)** — 다른 도시(SMU 등)의 연 합계와 기준이 달라진다. 주인이 fees 포함을 골랐다.
- **택시 요금표 PDF 를 다른 경로로 받기** — 막힌 사이트는 우회하지 않는다.
- **브리즈번 함께 추가** — 월 교통 금액 규칙과 식비 출처가 먼저 필요해 보류(주인 결정).

**결과 / 영향:**

- 출시 도시 24개(서울 + 23). 북미 권역 목록·검색·온보딩·비교 탭 시트에 데이터만으로 나타난다(앱 업데이트 불필요).
- 오프라인 시드 fallback 은 배포된 바이너리의 시드라 시카고가 없다(ADR-111 과 같다).
- 시카고 식비는 댈러스와 약 1% 차이다(계수 1.04 대 1.03, 식재료 4종은 권역 값 차이도 있다).
- 택시 기본요금은 공식 원문을 확인하지 못한 추정치다. 다른 망에서 2026-07-01 요금표를 확인하면 `taxiSource` 이름에서
  "(추정치)" 를 빼고 접속일을 고친다.
- App Store 문구는 다음 버전 제출 때 고친다(`docs/RELEASE_CHECKLIST_IOS.md` "다음 버전에서 바꿀 문구"). Play
  등록정보(`docs/store-metadata.md`)는 제출 전 초안이라 23개로 바로 고쳤다.
- 새 테스트: `us_transit`(CTA 파서·택시 근거 출처), `us_bls`(Midwest), `us_hud`·`us_census`(시카고),
  `universities`·`visas`·`_cities`·`_registry`·`sourceAgency`, 도시 수 24 고정 테스트.
