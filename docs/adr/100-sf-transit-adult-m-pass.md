[← ADR 인덱스](../ADR.md)

# ADR-100: 샌프란시스코 `monthlyPass` 는 SFMTA 성인 "M" Pass, `singleRide` 는 성인 Clipper 요금

**상태:** 채택 (2026-12-11)

**맥락:**

- `us_transit` 은 5개 도시 페이지에 같은 정규식(`parseFareHtml`)을 쓴다. 샌프란시스코 페이지에서 이 정규식은
  "monthly pass" 뒤 첫 금액을 잡는데, 그것은 **Monthly - Discount** 상품의 안내 문구
  ("Discounted unlimited monthly pass for eligible riders")와 그 요금 **$43.00** 이다. 할인 문구 차단 목록
  (ADR-082)에는 `lifeline`·`senior` 등만 있고 `discount`·`eligible` 이 없어 걸러지지 않았다.
- 저장소 값은 81 이라 −47% 이상값이 됐고, 교통 갱신 PR #56·#66 이 이 값 때문에 닫혔다.
- SFMTA 요금 페이지(2026-12-11 확인)는 상품마다 `<article>` 하나이고, 그 안에 결제 수단별로
  `fare-title`(결제 수단)·`fare-price`(금액)·`fare-help`(상품 설명) 묶음이 있다.
  - Single Ride - Adult (ages 19-64): MuniMobile / Clipper® / Credit/Debit **$2.85**, Cash/Metro Ticket Machine $3.00
  - Monthly - Adult (ages 19-64): Clipper® **$86** — "M" Pass: Muni (includes Cable Car), Clipper® $104 — "A" Pass: Muni + BART within SF
  - Monthly - Discount: Clipper® $43.00, Lifeline Pass: $43.00

**결정:**

1. **샌프란시스코는 전용 파서 `parseSfmtaFareHtml` 로 읽는다.** 다른 4개 도시는 종전 `parseFareHtml` 그대로다.
2. **`monthlyPass` = 제목이 "Monthly - Adult" 로 시작하는 상품에서 설명이 `"M" Pass` 인 묶음의 요금** (지금 86).
   "A" Pass(Muni + 시내 BART, 104)·Monthly - Discount·Lifeline·Visitor Passport 는 읽지 않는다.
   M Pass 가 Muni 만 타는 성인이 약정 없이 내는 월 요금이다(DATA.md §11.4).
3. **`singleRide` = 제목이 "Single Ride - Adult" 로 시작하는 상품에서 결제 수단에 `Clipper` 가 들어 있는 묶음의 요금**
   (지금 2.85). 현금가(3.00)는 쓰지 않는다(DATA.md §11.4 — 교통카드 가격).
4. **조건에 맞는 묶음의 금액이 하나로 정해질 때만 값을 채운다.** 같은 제목의 상품이 여럿이면 모두 본다.
   금액이 같으면(중복 렌더링) 그 값을 쓰고, 없거나 서로 다르면 그 필드는 정적 값으로 둔다.
   다른 상품의 금액으로 넘어가지 않는다.
5. **실패 처리**: 페이지는 받았는데 값을 못 읽으면 그 필드는 `staticFares` 로 가고 **warnings 를 남긴다**
   (ADR-079, ADR-099 와 같은 방식). 두 필드는 서로 독립이라 읽은 쪽은 그대로 쓴다.
6. **`staticFares`** 를 86·2.85 로 맞춘다. `taxiBase` 는 바꾸지 않는다.
7. **`data/cities/*.json` 은 손으로 고치지 않는다**(ADR-032). 값은 병합 뒤 `refresh-transit` 실행으로 들어간다.

**검증 (2026-12-11, 실제 페이지에 `dryRun` 실행):**

| 도시 | 필드 | 지금 값 | 새 값 | 변동 |
|---|---|---|---|---|
| 샌프란시스코 | `monthlyPass` | 81 | 86 | +6.2% |
| 샌프란시스코 | `singleRide` | 3 | 2.85 | −5.0% |

**결과·한계:**

- SFMTA 는 **2027-01-04 에 요금을 올린다**고 같은 페이지에 공지했다
  (공지 표: Adult "M" Monthly Pass $90.00, Full Fare Single Ride $3.00). 파서는 페이지 값을 읽으므로
  페이지가 바뀐 뒤 첫 실행에서 따라간다. 그때 상품 제목·결제 수단 표기가 바뀌면 정적 값 + warnings 로 간다.
- 파서는 지금 페이지 구조(`<article>`·`fare-title`·`fare-price`·`fare-help`)에 맞춰져 있다.
- **이 ADR 의 범위 밖 — 같은 fetcher 의 다른 도시 (2026-12-11 실제 페이지 확인, 고치지 않음):**
  - 시애틀 `monthlyPass` 99 는 HTML 주석 안에 남아 있는 **Vanpool Pass** 문구("$99 towards your Vanpool fare")에서
    읽힌다. 성인 요금 $3.00 에 맞는 Monthly PugetPass 는 $108.00 이다. `singleRide` 3 은 공식 성인 요금
    (2025-09-01 시행)과 같다.
  - 뉴욕·LA·보스턴은 페이지에서 아무 값도 못 읽고 경고 없이 정적 값을 쓴다. 뉴욕 정적 값 2.90·132 는
    지금 페이지(1회 $3, 7일 상한 $35, 30일권 안내 없음)와 다르다. LA 정적 값 100 은 지금 페이지에 없는 상품이다
    (1회 $1.75, 1일 상한 $5, 7일 상한 $18). 보스턴 정적 값 2.40·90 은 페이지와 같다.

**버린 방법:**

- **할인 문구 차단 목록에 `discount`·`eligible` 추가.** 43 은 걸러지지만, 그다음으로 잡히는 금액이 성인 M Pass 라는
  보장이 없다. 어느 상품인지 제목으로 고르는 쪽이 맞다.
- **"Monthly - Adult" 의 첫 금액 쓰기.** 묶음 순서가 바뀌면 "A" Pass 를 읽게 된다.

**출처:**

- SFMTA 요금: https://www.sfmta.com/getting-around/muni/fares
- SFMTA 2027-01-04 요금 변경 공지: https://www.sfmta.com/notices/muni-fare-changes-effective-jan-4-2027
