[← ADR 인덱스](../ADR.md)

# ADR-092: 런던 월세 — ONS Price Index of Private Rents(PIPR) 월간 xlsx 의 런던 지역 1·2베드 평균 월세

**상태:** 채택 (2026-12-07) — 결정 7(식재료)은 Superseded by ADR-093

**맥락:**

`uk_ons` 는 도입(2026-05-03) 이래 ONS 에서 값을 한 번도 받지 못했다. 2026-12-04 main `refresh-rent`
(run 47236268683)의 「Refresh UK ONS」 step 은 시계열 7개가 모두 HTTP 404 인 경고 7건과 `updated 0 cities` 로
끝났다. 실제 호출로 확인한 원인은 세 겹이다.

1. **API 퇴역.** `https://api.ons.gov.uk/timeseries/{id}/data` 는 ONS 의 v0 API 다. 어떤 코드로 불러도 404 와
   본문 「This API has been decommissioned … It was fully retired on 25/11/2024.」, 헤더
   `sunset: Mon, 14 Oct 2024`, `link: <https://developer.ons.gov.uk/retirement/v0api/>; rel="sunset"` 이
   돌아온다. 이 fetcher 가 생기기 전에 이미 퇴역했다. 이관 안내는 시계열·데이터셋 모두
   `https://api.beta.ons.gov.uk/v1/data?uri=<페이지 경로>` 로 읽게 한다.
2. **시계열 코드가 엉뚱하다.** 같은 코드를 `v1/data` 로 조회하면(데이터셋 MM23):

   | 필드 | 기존 코드 | 실제 내용 (2026-10 값) |
   |---|---|---|
   | `milk1L` | `D7BT` | CPI INDEX 00: ALL ITEMS 2015=100 (144.9) |
   | `eggs12` | `D7BU` | CPI INDEX 01: FOOD AND NON-ALCOHOLIC BEVERAGES 2015=100 (144.6) |
   | `bread` | `D7BV` | CPI INDEX 02: ALCOHOLIC BEVERAGES, TOBACCO & NARCOTICS 2015=100 (163.7) |
   | `chicken1kg` | `D7BW` | CPI INDEX 03: CLOTHING AND FOOTWEAR 2015=100 (121.5) |
   | `studio` | `MM23-CZMP` | (`CZMP`) RPI: Ave price - Cigarettes 20 king size filter, 펜스, 2025-01 에서 끝남 |
   | `oneBed` | `MM23-CZMQ` | (`CZMQ`) 없음 — 404 |
   | `twoBed` | `MM23-CZMR` | (`CZMR`) RPI: Ave price - Whisky per nip, 펜스, 2025-01 에서 끝남 |

   주소만 고쳤다면 우유 1L 에 지수 144.9 가, 스튜디오 월세에 담배 가격 1660(펜스)이 들어갈 뻔했다.
3. **파서가 다른 응답 형식을 기대한다.** `parseOnsValue` 는 `observations[]` (CMD 데이터셋 형식)을 읽지만
   시계열 응답은 `months[]`·`years[]`·`quarters[]` 에 `{date, value}` 를 담는다.

ONS 가 런던 침실 수별 월세를 내는 곳:

- **Private Rental Market Summary Statistics (PRMS)** — 기존 출처 URL. 스튜디오·1베드 등 중위 월세를 냈지만
  PIPR 로 대체되며 갱신이 멈췄다.
- **Price Index of Private Rents (PIPR)** — `…/datasets/priceindexofprivaterentsukmonthlypricestatistics`.
  월간, 2026-05-20 부터 공식 통계(official statistics). 판(edition)마다 xlsx 1개(약 18MB)만 있고 시계열 CDID 는
  없다(`v1/search` 로 rent·PIPR 시계열 없음). 2026-11-18 판 `Table 1` 시트:
  - 열: `Time period`(엑셀 날짜 일련번호, 매월 1일)·`Area code`·`Area name`·`Region or country name`·
    `Rental price`·`Rental price one bed`·`Rental price two bed`·`Rental price three bed`·
    `Rental price four or more bed`·유형별(detached·semidetached·terraced·flat maisonette). **스튜디오 열은 없다.**
  - 행: 2015-01~2026-10, 영국·국가·잉글랜드 지역·지방자치단체. 런던 지역은 `E12000007`, 런던 자치구는
    `E09…`(Region 열이 London).
  - 단위: 주석 6 「Private rental prices are rounded to the nearest £1」 — 파운드/월. 미제공 값은 `[x]`.
  - 범위: 잉글랜드·웨일스는 신규·기존 임대차 모두의 실제 계약 월세(achieved rents)로, 시장 전체 재고(stock)의
    평균이다. 광고 신규 임대 호가보다 낮다. 최근 2개월은 잠정치로 이후 개정된다.
  - 2026-10 런던: 전체 £2,350, 1베드 £1,774, 2베드 £2,251, 3베드 £2,666 (bulletin
    「Private rent and house prices, UK: November 2026」 의 「Average rent was highest in London (£2,350)」 와 일치).

**결정:**

1. **월세 출처를 PIPR 로 바꾼다.** `v1/data?uri=<PIPR 데이터셋 경로>` → `datasets[0]`(최신 판, ONS 는 최신순으로
   나열) → `v1/data?uri=<판 경로>` 의 `downloads[].file`(xlsx) → `https://www.ons.gov.uk/file?uri=<판 경로>/<파일>`.
2. **읽는 값:** `Area code` 가 `E12000007` 인 행 중 `Time period` 가 가장 늦은 행의 `Rental price one bed` →
   `oneBed`, `Rental price two bed` → `twoBed`. 열은 머리글 이름으로 찾고, 머리글을 가진 시트를 고른다(시트
   순서·열 위치 변경에 견딘다). 환산 없이 파운드 월세 그대로 쓴다.
3. **xlsx 는 의존성 없이 읽는다.** `node:zlib` `inflateRawSync` 로 zip 항목을 풀고 공유 문자열·시트 XML 을 정규식으로
   읽는다. 필요한 것은 한 표의 네 열뿐이라 새 의존성을 들이지 않는다.
4. **studio·share 는 기존 값을 유지한다.** PIPR 에 스튜디오가 없고, 1베드에서 비율로 만들 근거가 없다.
   출처명에 「studio·share 는 정적 추정치」를 밝힌다. 출처명이 바뀌므로 구 이름
   `ONS Private Rental Market Statistics` 는 `legacyNames` 로 지운다.
5. **실패 처리(ADR-079):** 조회·파싱 실패, 런던 행 없음 → warnings 1건 + 기존 월세 유지. 최신 월 값이 `[x]` 면
   그 항목만 기존 값 유지 + warnings.
6. **오래된 자료:** 최신 월이 조회 시점보다 `PIPR_MAX_LAG_MONTHS`(3)개월 넘게 앞서면 월세를 갱신하지 않고 warnings.
   PIPR 은 매월 중순 전월 자료를 내므로(2026-11-18 판 = 2026-10) 평소 차이는 1~2개월이다. 판 목록 순서가 바뀌어
   옛 판을 읽거나 갱신이 멈춘 경우다. ADR-091(KOSIS)은 값을 갱신하고 경고하지만, 여기서는 옛 판의 값으로
   되돌아갈 수 있어 갱신하지 않는다.
7. **식재료(`ONS_CPI_SERIES`)는 이번에 고치지 않는다.** 품목 가격을 내는 ONS 공식 자료를 찾지 못했다.
   - RPI average prices(`CZNT` 우유 1파인트, `CZOH` 식빵 800g, `CZOM` 닭 1kg 등)는 2025-01, 달걀(`CZNU`·`J9DM`)은
     2022-01 에서 멈췄다.
   - 「Consumer price inflation consumption segment indices and price quotes」 는 2026-03 부터 식품(COICOP 1·2)의
     개별 가격 견적을 싣지 않는다(데이터셋 요약).
   - 「Shopping prices comparison tool」 자료의 `/data` 경로는 2026-02-02 에 폐기됐다는 응답만 돌아온다.
   - 품목 CPI 지수(`L793` 전지유·`L79A` 달걀·`L78J` 빵·`L78U` 가금류, 2015=100)는 있지만 영국 전체 지수라,
     기준 가격 × 지수 비율로 환산하려면 기준 가격·기준 시점을 정하는 결정이 따로 필요하다.

   잘못된 코드는 그대로 두고 주석으로 실제 내용을 밝힌다 — 조회는 계속 404 경고를 내고 값은 정적 fallback 이다.

**대안 (기각):**

- **기존 CDID 의 주소만 `v1/data` 로 바꾸기** — 위 표처럼 지수·담배·위스키 값이 들어간다.
- **PRMS** — 갱신이 멈춘 자료다.
- **`index-private-housing-rental-prices` (CMD API)** — PIPR 이전의 IPHRP 지수로, 금액이 아니고 갱신이 멈췄다.
- **런던 자치구(E09…) 평균** — ONS 가 낸 런던 지역 값이 따로 있다.
- **xlsx 라이브러리 도입** — 표 하나의 네 열을 읽으려 의존성·ADR 을 늘릴 이유가 없다.
- **studio = 1베드 × 비율** — 비율의 근거(PRMS 마지막 판 등)를 정하는 일은 제품 결정이라 남긴다.

**결과:**

- 로컬 dry-run(2026-12-07): PIPR 2026-10 — `oneBed` 2,100 → 1,774 (−15.5%), `twoBed` 2,800 → 2,251 (−19.6%).
  월세 경고 0건, 식재료 경고 4건(기존 그대로). 내려받기·파싱 약 9초, 메모리(RSS) 약 420MB.
- 작업 브랜치 `refresh-rent` 실행(2026-12-07, run 47720792423, Node 20): 「Refresh UK ONS」 `updated 1 cities:
  london`, 경고 4건(식재료만), 약 3.5초. 값은 dry-run 과 같다. 런던 변동이 5~30% 라 auto-update PR(#98, base 가
  작업 브랜치)이 만들어졌고 닫았다. main 값은 병합 뒤 정기 실행이 갱신한다.
- 런던 `studio`(1,700)·`share`(1,105)는 초기 시드 값 그대로다. PIPR 1베드(1,774)와 스튜디오(1,700)가 거의 같아진다.
- 식재료 4개 경고는 남는다. 해결하려면 위 7번의 환산 방식을 정하거나 식재료를 정적 추정치로 명시해야 한다.
