[← ADR 인덱스](../ADR.md)

# ADR-101: 뉴욕·LA `monthlyPass` 는 7일 요금 상한 × 30/7, 시애틀은 성인 요금 가치의 Monthly PugetPass

**상태:** 채택 (2026-12-11)

**맥락:**

- `us_transit` 의 뉴욕·LA·시애틀은 공용 정규식(`parseFareHtml`)을 썼다. 2026-12-11 실제 페이지로 확인한 결과:
  - **뉴욕.** 아무것도 못 읽고 **경고 없이** 정적 값 2.90·132 를 썼다. MTA 는 **2026-01-04** 에 기본 요금을 $3 으로 올리고
    7일·30일 Unlimited MetroCard 판매를 끝냈다. 지금 남은 것은 탭 결제(OMNY 카드·비접촉 카드·기기) 1회 $3 과
    **연속 7일 요금 상한 $35** 다(첫 탭이 7일 구간을 시작, "12회 요금을 내면 나머지 무료"). 월 정기권도 월 상한도 없다.
  - **LA.** 아무것도 못 읽고 경고 없이 정적 값 1.75·100 을 썼다. LA Metro 는 **2023-07-01** 에 1일·7일·30일권을 없애고
    요금 상한제로 바꿨다. 기본 요금 $1.75, **1일 상한 $5**(달력 하루), **7일 상한 $18**(첫 탭부터 연속 7일). 월 상한은 없다.
    100 은 폐지된 30일권 가격이다.
  - **시애틀.** `monthlyPass` 99 는 HTML **주석 안에 남아 있는 Vanpool Pass** 문구("$99 towards your Vanpool fare")에서
    읽혔다. 성인 요금은 **2025-09-01** 부터 $3.00 이고, 그 요금 가치의 Monthly PugetPass 는 $108.00 이다.
- 일반 파서를 쓰는 도시는 페이지를 받고도 값을 못 읽으면 경고 없이 정적 값으로 갔다(ADR-100 은 전용 파서 도시에만 경고를 넣었다).
- 2026-12-11 Actions 실행에서 MTA 는 자동 요청에 `HTTP 403` 을 돌려줬다(Akamai).

**결정:**

1. **월 정기권도 월 요금 상한도 없고 7일 요금 상한만 있는 도시는 `monthlyPass` = 7일 상한 × 30/7** (소수 둘째 자리 반올림).
   약정 없이 매일 타는 성인이 30일 동안 내는 금액이다(7일 구간 4번 + 2일). 폐지된 30일권과 기간이 같다.
   상한 금액은 페이지에서 읽고, 코드에 두는 것은 30/7 뿐이다.
2. **뉴욕** — 전용 파서 `parseMtaFareHtml`, 출처 `https://www.mta.info/fares-tolls/subway-bus`.
   - `singleRide` = "The fare is $3 for most riders on subways …" 의 금액 (지금 3.00).
   - `monthlyPass` = 지하철·시내버스 7일 상한("more than $35 a week on subway and local bus", "cap of $35 in a 7-day period")
     × 30/7 (지금 35 × 30/7 = **150.00**). 급행버스 포함 상한($67)·할인 상한($17.50)·Single-Ride 티켓($3.50)은 읽지 않는다.
3. **LA** — 전용 파서 `parseLaMetroFareHtml`, 출처 `https://www.metro.net/fares/fare-capping/`.
   - `singleRide` = "Regular Fare: Base fare $1.75" 의 금액 (지금 1.75).
   - `monthlyPass` = 같은 묶음의 "never more than $18 within seven days" × 30/7 (지금 18 × 30/7 = **77.14**).
     1일 상한·할인 상한·EZ Transit Pass 는 읽지 않는다.
4. **시애틀** — 전용 파서 `parseKingCountyFareHtml`, 출처 `https://kingcounty.gov/en/dept/metro/fares-and-payment/prices`.
   - HTML 주석을 먼저 버린다.
   - `singleRide` = "Adult fares" 묶음의 Single ride 요금 (ORCA, 지금 3.00).
   - `monthlyPass` = PugetPass 표("Trip value" · "Pass total cost per month")에서 1회 요금 가치가 `singleRide` 와 같은 행의
     월 금액 (지금 **108.00**). 성인 요금이 바뀌면 그 요금의 행을 따라간다. `singleRide` 를 못 읽으면 `monthlyPass` 도 정하지 않는다.
5. **금액이 하나로 정해질 때만 채운다** (ADR-100 과 같은 원칙). 같은 값을 말하는 문구·묶음·행이 여럿이면 모두 보고,
   서로 다르거나 범위(1회 0.5~10, 월 30~300)를 벗어나면 그 필드는 정하지 않는다. 다른 상품의 금액으로 넘어가지 않는다.
6. **실패 처리**: 받기 실패(403 포함)와 파싱 실패 모두 그 필드는 `staticFares` + **warnings** (ADR-079).
   **일반 파서를 쓰는 도시(보스턴)도** 페이지를 받고 값을 못 읽으면 이제 warnings 를 남긴다(빈 응답 포함).
   MTA 차단을 피하려는 장치(브라우저 User-Agent 흉내 등)는 넣지 않는다.
7. **`staticFares`** 를 새 값으로 맞춘다 — 뉴욕 3.00·150.00, LA 1.75·77.14, 시애틀 3.00·108.00. `taxiBase` 는 바꾸지 않는다.
8. **필드 정의(DATA.md §11.4)** 에 7일 상한 환산 규칙을 더한다.
9. **`data/cities/*.json` 은 손으로 고치지 않는다**(ADR-032). 값은 병합 뒤 `refresh-transit` 실행으로 들어간다.

**검증 (2026-12-11, 실제 페이지에 `dryRun` 실행):**

| 도시 | 필드 | 지금 값 | 새 값 | 변동 |
|---|---|---|---|---|
| 뉴욕 | `singleRide` | 2.9 | 3 | +3.4% |
| 뉴욕 | `monthlyPass` | 132 | 150 | +13.6% |
| LA | `singleRide` | 1.75 | 1.75 | 없음 |
| LA | `monthlyPass` | 100 | 77.14 | −22.9% |
| 시애틀 | `singleRide` | 3 | 3 | 없음 |
| 시애틀 | `monthlyPass` | 99 | 108 | +9.1% |

보스턴은 MBTA 페이지에서 값을 못 읽어 정적 값(2.40·90, 공식 요금과 같다)을 쓰고 warnings 를 남긴다.

**결과·한계:**

- **뉴욕·LA 값은 최대치다.** 상한에 닿을 만큼 타는 사람이 30일에 내는 금액이지 일반 통근자의 지출이 아니다.
  뉴욕에서 주 5일 하루 2번 타면 주 $30 로 상한($35)에 닿지 않아 한 달 약 $130 이다. LA 는 주 5일 하루 2번이 $17.50 로 상한과 거의 같다.
  토론토(ADR-099)의 월 상한도 같은 성격이다.
- 뉴욕 `monthlyPass` 는 132 → 150 으로 13.6% 오르지만 실제 요금 인상은 3.4% 다. 나머지는 기준이 30일권에서 상한 환산으로 바뀐 데서 온다.
- 뉴욕·LA 값은 공식 페이지에 적힌 숫자가 아니라 계산값이다. 앱 화면의 항목 이름은 여전히 "정기권"이다.
- 세 파서는 지금 페이지의 문구·마크업에 맞춰져 있다. 바뀌면 정적 값 + warnings 로 간다.
  시애틀 PugetPass 표는 **칸이 2개인 행**(요금 가치·월 금액)만 읽는다. 표에 열이 더해지면 `monthlyPass` 는 정적 값 + warnings 다.
- MTA 가 Actions 러너를 계속 403 으로 막으면 뉴욕은 매번 정적 값 + warnings 다. 요금이 바뀌면 정적 값을 손으로 맞춰야 한다.
  MTA 11월 재정계획(2026-11-18)은 2027년 요금 조정(수입 4% 증가, 이사회 승인 필요)을 전제로 한다. 금액과 시행일은 정해지지 않았다.
- 시애틀 PugetPass 는 $3 을 넘는 구간(Sounder 등)에서 차액을 낸다.

**버린 방법:**

- **7일 상한 × 4** (뉴욕 140, LA 72). 28일치라 한 달 금액으로는 낮고, 종전 30일권과 기간이 다르다.
- **LA EZ Transit Pass** (월 $110). 23개 기관 지역 통합권이다. Metro 만 타면 상한 환산(77.14)보다 비싸 살 이유가 없다.
- **예전 30일권 가격 유지** (뉴욕 132, LA 100). 판매가 끝난 상품이다.
- **시애틀 PugetPass $2.75 가치(99) 유지.** 지금 성인 요금보다 낮은 가치라 탈 때마다 $0.25 를 더 낸다.
- **차단 우회(브라우저 User-Agent 등).** 공식 사이트가 자동 접속을 막는 것을 속여서 넘지 않는다.

**출처:**

- MTA 지하철·버스 요금: https://www.mta.info/fares-tolls/subway-bus
- MTA 7일 상한 규칙: https://www.mta.info/fares-tolls/subway-bus/tap-and-ride
- MTA 2026-01-04 요금 변경(30일권 판매 종료): https://www.mta.info/fares-tolls/2025-changes
- LA Metro 요금 상한: https://www.metro.net/fares/fare-capping/
- LA Metro EZ Transit Pass: https://www.metro.net/fares/ez-transit-pass/
- King County Metro 요금: https://kingcounty.gov/en/dept/metro/fares-and-payment/prices
