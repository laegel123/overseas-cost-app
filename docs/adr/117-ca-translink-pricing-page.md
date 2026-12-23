[← ADR 인덱스](../ADR.md)

# ADR-117: 밴쿠버 교통 요금은 TransLink 요금 페이지의 Compass Stored Value·성인 월 정기권 1-Zone 요금을 읽는다

**상태:** 채택 (2026-12-23)

**맥락:**

- 밴쿠버 `transport` 는 `singleRide` 3.35·`monthlyPass` 104 이고 교통 출처 접속일이 2026-05-02 에서 멈춰 있었다.
- `ca_translink` 가 받던 `https://www.translink.ca/transit-fares` 는 하위 페이지로 가는 **안내 허브**라 금액이 하나도 없다.
  파서는 `{}` 를 돌려주고, `refresh()` 는 받기 실패일 때만 warnings 를 남겨서 **받았는데 못 읽은 경우는 경고 없이**
  `STATIC_FARES`(3.35·104)를 썼다. 값이 같으니 파일도 쓰지 않아 접속일도 그대로였다. ADR-099 가 TTC·STM 에서 고친 것과
  같은 결함인데 TransLink 는 빠졌다.
- 금액은 `https://www.translink.ca/transit-fares/pricing-and-fare-zones` 에 있다 (2026-12-23 확인). 요금 카드마다
  제목(`<h4>`) 아래 `<p>1-Zone: $X</p>` 문단이 있고, 그 앞 HTML 주석에 지난 인상 때의 요금표("Current Fares / July 1 Fares")가
  남아 있다. 화면에 보이는 부분에는 시행 연도가 없다.

  | 카드 | 1-Zone | 비고 |
  |---|---|---|
  | Adult Cash Fares | $3.50 | 현금 (Compass Ticket) |
  | Concession Cash Fares | $2.30 | 할인 |
  | **Stored Value Adult Fares** | **$2.85** | Compass Card 충전금 |
  | Stored Value Concession Fares | $2.30 | 할인 |
  | **Adult Monthly Pass** | **$117.20** | 2-Zone $156.70, 3-Zone $211.65 |
  | Concession Monthly Pass | — | All Zones $66.95 |
  | Contactless Payment Fares | $3.50 | 신용·직불 카드 탭 |

- 예전 정규식(`Adult\s*Fare[^$]*\$…`)을 이 페이지에 돌리면 "Adult Fares" 안내 카드 뒤 첫 금액인 **현금가 3.50** 을 잡는다.
  DATA.md §11.4 의 `singleRide` 는 교통카드 가격이다 (현금가 X).

**결정:**

1. **받는 주소**를 `https://www.translink.ca/transit-fares/pricing-and-fare-zones` 로 바꾼다.
2. **`singleRide` = "Stored Value Adult Fares" 카드의 1-Zone 요금** (지금 2.85). 현금가·비접촉 카드 요금(3.50)과 할인 요금(2.30)은 쓰지 않는다.
3. **`monthlyPass` = "Adult Monthly Pass" 카드의 1-Zone 요금** (지금 117.20).
4. **읽는 방법**: HTML 주석을 걷어낸 뒤, 제목 `<h4>` 안 전체가 일치하는 카드에서 다음 제목 전까지 `<p>1-Zone: $X</p>` 를 찾는다.
   제목이 없으면 다른 카드로 넘어가지 않는다. 범위 검사(1회 1~10, 월 50~300 CAD)는 종전 그대로다.
5. **실패 처리**: 받기 실패는 종전대로 `STATIC_FARES` + warnings. 페이지를 받았는데 한쪽이라도 못 읽으면 읽은 값은 쓰고,
   못 읽은 필드는 `STATIC_FARES` 로 두고 **warnings 를 남긴다** (ADR-079 경고 채널, ADR-099 의 몬트리올과 같은 방식).
   빈 본문도 못 읽은 경우로 본다.
6. **`STATIC_FARES`** 를 지금 공식 값으로 맞춘다 — 2.85·117.2. `taxiBase` 3.95 는 바꾸지 않는다.
7. **출처 표기**는 그대로 둔다 (`TransLink`, `https://www.translink.ca/`). 토론토(`https://www.ttc.ca/`)와 같다.
8. **`data/cities/*.json` 은 손으로 고치지 않는다** (ADR-032). 이 PR 의 밴쿠버 값은 고친 fetcher 를 실행해
   (`node scripts/refresh/_run.mjs ca_translink` → `node scripts/build_data.mjs --keep-generated-at`) 만들었다.

**검증 (2026-12-23, 실제 페이지에 실행):**

| 필드 | 지금 값 | 새 값 | 변동 |
|---|---|---|---|
| `singleRide` | 3.35 | 2.85 | −14.9% |
| `monthlyPass` | 104 | 117.2 | +12.7% |

- 둘 다 이상값 임계(30%) 안이다 (`detect_outliers`: pr-update 2건, pr-outlier 0건). warnings 0건.
- 같은 날 허브 페이지(`/transit-fares`)를 고친 파서에 돌리면 `{}` → warnings 1건.

**결과·한계:**

- 서울(정기권 65,000원·1회 1,400원) 대비 밴쿠버 교통은 정기권 +49% → +68%, 1회권 2.2배 → +90% 가 된다
  (1 CAD = 932.35원, 2026-12-23 open.er-api 기준. 환율에 따라 달라진다). 1회권은 이 환율에서 2배 아래로 내려가
  `isHot` 이 아니게 된다 (1 CAD 가 약 982.5원 이상이면 다시 2배 이상).
- 파서는 지금 페이지 구조(카드 제목 `<h4>` + `<p>1-Zone: $X</p>`)에 맞춰져 있다. TransLink 가 인상 때 요금표를 주석 밖으로 꺼내고
  문단을 지우면 정적 값 + warnings 로 간다.
- 요금 시행 연도는 페이지에서 확인하지 못했다. 1-Zone 요금은 Compass Card 로 버스·SkyTrain 1-Zone 구간(버스는 언제나 1-Zone)을 탈 때의 값이다.

**버린 방법:**

- **현금가 3.50 을 `singleRide` 로 쓰기.** DATA.md §11.4 는 교통카드 가격이다. 비접촉 카드 요금도 현금가와 같아서 쓰지 않는다.
- **허브 페이지를 계속 받고 정적 값만 고치기.** 다음 인상을 놓치고 또 조용히 낡는다.
- **주석 속 요금표(`<td>`)를 읽기.** 화면에 보이지 않는 지난 인상 때의 표라 지금 요금이라는 보장이 없다.

**출처:**

- TransLink Pricing and Fare Zones: https://www.translink.ca/transit-fares/pricing-and-fare-zones
- TransLink Fares (안내 허브): https://www.translink.ca/transit-fares
