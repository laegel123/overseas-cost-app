[← ADR 인덱스](../ADR.md)

# ADR-093: 런던 식재료·외식 — ONS 조회를 없애고 정적 추정치로 표기 (Supersedes ADR-092 결정 7)

**상태:** 채택 (2026-12-07) — 식재료 6개 품목의 값과 출처명(결정 1 일부·2·3)은 Superseded by ADR-094

**맥락:**

ADR-092 결정 7 은 런던 식재료 4개(`milk1L`·`eggs12`·`bread`·`chicken1kg`)의 ONS 조회를 미해결로 남겼다.

- 조회 주소 `api.ons.gov.uk/timeseries/{D7BT,D7BU,D7BV,D7BW}/data` 는 2024-11-25 퇴역한 v0 API 라 항상 404 다.
  실행마다 경고 4건이 남고 값은 코드의 정적 fallback 이었다.
- 네 코드는 품목 가격이 아니라 CPI 분류 지수라 주소만 고쳐 쓸 수 없다 (ADR-092).
- 나머지 식재료 4개와 외식·카페는 처음부터 정적 상수였다. 런던 식품 값은 도입(2026-05-03) 이래 한 번도 바뀌지 않았다.

그런데 출처명은 `ONS Consumer Price Inflation + static estimates` 였다. ONS 값을 받은 적이 없으므로 사실과 다르다.

**ADR-092 의 조사를 바로잡는다.** ADR-092 는 품목 가격을 내는 ONS 공식 자료를 찾지 못했다고 적었지만, 이 ADR 을
쓰면서 다시 확인하니 ONS 「Shopping prices comparison tool」 이 품목 평균가를 매월 낸다.

- 페이지: https://www.ons.gov.uk/economy/inflationandpriceindices/articles/shoppingpricescomparisontool/2023-05-03
- 자료: 도구의 내려받기 링크 `https://github.com/onsdigital/cpi-items-actions/raw/main/datadownload.xlsx`
  (ONS 공식 GitHub 조직, 2026-11-18 갱신, `Average price` 시트). ONS 는 이 값을 「official statistics in development」 로
  표시한다. 지역 구분이 없는 영국 전체 값이다.

| 항목 | 앱 값 (£) | ONS 품목 (단위) | ONS 2026-10 (£) |
|---|---|---|---|
| `milk1L` | 1.50 | Milk - cow's whole (2272 ml) / semi-skimmed (1136 ml) | 1.85 / 1.14 |
| `eggs12` | 3.50 | Eggs - free-range (12 pack) | 3.96 |
| `bread` | 1.40 | Bread - sliced white (800 g) | 1.35 |
| `chicken1kg` | 6.00 | Chicken - fillet or steak / whole (1000 g) | 9.13 / 4.55 |
| `rice1kg` | 2.20 | Rice - basmati or jasmine (750 g) | 1.89 |
| `onion1kg` | 1.50 | Onions (1000 g) | 1.15 |
| `apple1kg` | 2.80 | Apples - not cooking (1000 g) | 2.26 |
| `ramen` | 1.20 | Pasta and noodles - instant pots or packets (100 g) | 1.18 |
| `cafe` | 4.00 | Restaurant coffee (each) | 3.49 |

이 자료를 쓰면 사용자에게 보이는 값이 바뀌고, 품목 선택(닭가슴살과 통닭 등)·용량 환산·영국 평균을 런던에 쓰는 문제를
정해야 한다. 이 ADR 은 값을 바꾸지 않고 지금 상태를 사실대로 표기하는 데까지만 정한다.

출처의 `accessedAt` 도 문제였다. `uk_ons` 는 월세와 식품 중 하나라도 바뀌면 두 출처를 함께 기록했다. 월세가
PIPR 로 매달 바뀌면(ADR-092) 다시 확인한 적 없는 식품 추정치의 접속일도 매달 새 날짜가 된다.

**결정:**

1. **식재료 ONS 조회를 없앤다.** 시계열 표(`ONS_CPI_SERIES`)·파서(`parseOnsValue`)·매핑(`mapToGroceries`)을 지우고
   8개 품목을 모두 `STATIC_GROCERIES` 에 둔다. 값은 그대로다.
2. **출처명은 `런던 식재료·외식 물가 (정적 추정치)`.** 서술형 이름은 한국어, 마커는 `(정적 추정치)` (ADR-070).
   ONS 는 이름에 쓰지 않는다 (ADR-076 의 TfL 과 같은 이유).
3. **출처 URL 은 런던시 공식 사이트 `https://www.london.gov.uk/`.** 학비·비자·교통의 정적 추정치는 그 항목을 안내하는
   공식 페이지를 URL 로 쓴다. 런던 식품에서 그런 페이지는 위 ONS 도구지만, 앱 값은 거기서 온 것이 아니고 값도 달라
   링크하면 ONS 값으로 읽힌다. 그래서 근거 페이지가 없는 정적 추정치의 선례인 호치민 교통
   (`Ho Chi Minh City static estimates` → `hochiminhcity.gov.vn`)처럼 도시 공식 사이트를 쓴다.
   이 사이트에 식품 값이 실려 있는 것은 아니다.
4. **이름은 다음 실행이 옮긴다.** 구 이름을 `legacyNames` 에 두고, 값이 그대로여도 구 이름이 남아 있으면 한 번
   쓴다(`hasLegacySourceName`, ADR-070). 도시 JSON 은 직접 고치지 않는다 (ADR-032).
5. **바뀐 쪽 출처만 기록한다.** 월세가 바뀌면 월세 출처를, 식품 값이 바뀌거나 이름을 옮길 때 식품 출처를 쓴다.
   식품 `accessedAt` 은 다른 정적 추정치 출처(`uk_tfl`·`universities`·`visas`)처럼 값 변경·이름 이전 때만 바뀐다.
   PIPR 조회가 실패한 실행이 이름을 옮기더라도 월세 출처는 그대로 남는다.

**대안 (기각):**

- **이번에 ONS 품목 평균가로 바꾸기** — 값이 바뀌는 제품 결정이라 분리한다. 채택하면 새 ADR 이 이 결정을 대체한다.
- **품목 CPI 지수(`L793`·`L79A`·`L78J`·`L78U`) × 기준 가격** — 평균가를 직접 내는 자료가 있어 환산할 이유가 없다.
- **출처 URL 을 ONS 물가 페이지로 유지** — 이름을 바꿔도 링크가 ONS 로 가면 ONS 에서 받은 값으로 읽힌다.
- **도시 JSON 의 출처명 직접 수정** — ADR-032 위반이고 월세 자동 갱신과 충돌한다.

**결과:**

- 런던 식품 값은 물가 변동을 따라가지 않는다 (ADR-032 자동 갱신의 예외, ADR-082 와 같은 성격).
- **후속:** ONS 품목 평균가를 쓸지 결정 (`docs/AUTOMATION.md` §8.1).
- 로컬 dry-run(2026-12-07): ONS 요청은 PIPR 3건뿐, 경고 0건, 식품 변경 0건, 월세 `oneBed` 1,774·`twoBed` 2,251.
- 월세 조회까지 실패하면 경고 1건만 남고 step 은 성공으로 끝난다 (ADR-079, 이 결정의 범위 밖).

**관련:** ADR-032, ADR-070, ADR-071, ADR-076, ADR-079, ADR-092.
