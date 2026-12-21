[← ADR 인덱스](../ADR.md)

# ADR-114: 호주 학생비자 수수료를 AUD 2,500 으로 고치고, `au_abs` 는 ABS 를 부르지 않는 정적 fetcher 로 둔다

**상태:** 채택 (2026-12-21)

**맥락:**

시카고·브리즈번 추가 조사(2026-12-21)에서 시드니·멜버른 데이터의 기존 결함 두 가지가 나왔다.

1. **학생비자 수수료가 낡았다.** `scripts/refresh/visas.mjs` 의 `VISA_REGISTRY.AU.studentApplicationFee` 가 `710` 이다.
   내무부 Student visa (subclass 500) 페이지 <https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/student-500>
   의 Cost 칸은 **"From AUD2,500.00 (concessions apply in limited circumstances)"** 다 (2026-12-21 직접 확인 — 서버가 HTML 에
   글자로 넣어 주는 값이다). 710 의 근거 기록은 저장소에 없다.
   - 워킹홀리데이 417 (`workApplicationFee = 450`) 은 **확인하지 못했다.** 417 페이지는 스트림 선택 화면이고, 첫 번째
     워킹홀리데이 페이지(`…/work-holiday-417/first-working-holiday-417`)의 Cost 칸은
     `<span data-svpattribute="BasePrice" data-svpproductcode="4214" data-svpvisasubclasscode="417-A">` 빈 자리뿐이라
     금액은 브라우저에서 스크립트가 채운다. 공식 가격표 페이지(`…/fees-and-charges/current-visa-pricing`)의 HTML 에도
     금액이 없다. 스크립트가 부르는 가격 서비스를 따로 찾아 부르는 우회는 하지 않았다.
2. **`au_abs.mjs` 의 ABS 호출이 늘 실패하고, 실패를 알리지 않는다.**
   - `ABS_API_BASE` 호스트 `api.data.abs.gov.au` 는 공개 DNS(8.8.8.8, 1.1.1.1)에 A 레코드가 없다 (NOERROR, ANSWER 0 —
     2026-12-21 확인). 지금 ABS Data API 는 `data.api.abs.gov.au` 다.
   - `fetchAbsSeries` 가 예외를 잡아 `null` 을 돌려주므로 refresh 의 `warnings` 에 아무것도 남지 않았다. 실행은 매달
     성공으로 끝났고, 시드니·멜버른 월세·식비는 처음부터 정적값이었다 (출처 접속일 2026-05-03 그대로).
   - 주소를 고쳐도 쓸 값이 없다. 시리즈 키(`CPI.Q.10.110401.10.Q` 등)는 지금 구조(`ABS,CPI` 2.0.0, 월간)와 맞지 않고,
     무엇보다 **ABS 는 품목 가격 수준이 아니라 CPI 지수만 낸다.** 받는 데 성공하면 우유 1L 칸에 지수(약 100)가 들어간다.
     월세용 `ABS_RENT_SERIES` 는 어디서도 쓰이지 않았다.
   - `mapToRent` 는 `STATIC_RENT` 에 없는 도시에 `?? STATIC_RENT.sydney` 로 시드니 월세를 조용히 넣는다. 브리즈번을
     `CITY_CONFIGS` 에만 더하면 브리즈번 JSON 에 시드니 월세가 들어간다.

**결정:**

1. `VISA_REGISTRY.AU.studentApplicationFee` 를 `710` → **`2500`** 으로 고친다. `workApplicationFee` 는 확인하지 못해
   `450` 그대로 둔다. 도시 JSON 은 손으로 고치지 않고 `visas --useStatic` 실행으로 다시 만든다 (ADR-032).
2. `au_abs.mjs` 에서 ABS 호출을 없앤다 — `ABS_API_BASE`·`ABS_CPI_SERIES`·`ABS_RENT_SERIES`·`fetchAbsSeries`·
   `parseAbsValue`·`mapToGroceries`. 우유·계란·식빵·닭고기의 예전 기본값은 `STATIC_GROCERIES` 로 옮긴다 (값은 같다).
3. 실행할 때마다 `warnings` 에 1건(`cityId: 'all'`)을 남긴다 — "ABS 는 지수만 내므로 시드니·멜버른 월세·식비는 자동으로
   갱신되지 않는 정적 추정치" 라는 뜻. `_run.mjs` 가 `::warning::` annotation 으로 띄운다 (ADR-079).
4. `mapToRent` 는 `STATIC_RENT` 에 없는 도시면 throw 한다. refresh 는 이 예외를 잡지 않으므로 실행이 exit 1 로 끝난다.
5. 출처명(`ABS … + static estimates`)·URL 은 바꾸지 않는다.

**이유:**

- 주소만 고치는 것은 정직한 수정이 아니다. 받아 오는 값이 지수라 가격 칸에 넣을 수 없고, 넣으면 지금보다 나빠진다.
  호출을 남겨 두고 실패만 경고로 올리면 매달 같은 "호출 실패" 경고가 뜨는데 고칠 방법이 없다.
- 호출이 없어도 "값이 갱신되지 않는다" 는 사실은 숨기지 않아야 한다. 매 실행 경고가 그 자리다. 값 자체는 유효하므로
  errors 가 아니라 warnings 다 (ADR-079).
- 미등록 도시는 설정 실수다. 다른 도시의 값을 대신 쓰는 것보다 실행을 멈추는 쪽이 바로 보인다.
- 출처명에는 이미 `static estimates` 가 붙어 있다. 이름만 바꾸면 사용자 화면 문구와 `data/all.json` 이 바뀌고
  (`legacyNames` 이전이 필요), 앱 출처 화면의 기관 표시('호주 통계청')는 URL 로 정해지므로 그대로 남는다. 제대로 된
  출처는 새 공공 통계를 붙일 때 함께 정한다.

**트레이드오프 · 남은 것:**

- 시드니·멜버른 월세·식비는 여전히 근거 문서가 없는 2026-05-03 정적 추정치이고, 앱 출처 화면에는 '호주 통계청' 으로
  나온다. 새 공공 출처(주 정부 보증금 통계 등)로 바꾸는 일은 이번 범위가 아니다.
- `refresh-rent` 의 au_abs step 은 그대로 둔다. 데이터는 바뀌지 않고 매달 경고만 남긴다.
- 워킹홀리데이 417 수수료 450 은 미확인이다. 스크립트 없이 읽을 수 있는 공식 문서를 찾으면 고친다.
- 학생비자 2,500 은 "From" 금액(주 신청자 기본 요금)이다. 동반 가족·국내 신청 추가 요금은 넣지 않는다.
- `CITY_CONFIGS` 의 `absRegion` 은 예전에도 읽는 곳이 없던 필드이며 이번에 건드리지 않았다.
