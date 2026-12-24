[← ADR 인덱스](../ADR.md)

# ADR-118: 서울 월세 — '자료 없음' 경고는 25개 구가 모두 정상 응답일 때만, 필수 태그 없는 응답은 errors, 연결 실패는 원인 코드를 남긴다

**상태:** 채택 (2026-12-24)

**맥락:**

2026-12-23 Refresh Rent 실행 51214147710 (캘거리·애틀랜타 브랜치 dispatch) 에서 `kr_molit` 이
25개 구 요청 모두 `fetch failed after 4 attempts: fetch failed` 로 실패해 exit 1 이 났다. run 요약에는
함께 `seoul: No rental data for previous month (MOLIT publication lag, retry next cycle)` 경고가 떴다.
이 경고 때문에 원인이 '국토부 자료 미공개' 처럼 보였지만 실제로는 달랐다.

- 하루 전 12-22 실행을 비롯한 12월 rent 실행 9건이 같은 달(`202611`)을 조회해 서울을 갱신했다.
- 2초 뒤 시작한 Refresh Prices(Azure westus2 러너)의 `kr_kca` 는 같은 `apis.data.go.kr` 에 정상 접속했다.
  실패한 실행은 AWS us-west-2 러너였다.
- 12-17 13:40·12-23 00:07 의 Refresh Prices 실패도 같은 모습이었다. 그 러너에서만 `apis.data.go.kr`·`kosis.kr`
  이 모두 실패했고, 다른 러너에서 다시 돌리면 성공했다.
- 요청 1건이 실패하는 데 49초(10초 × 4번 시도 + 대기 7초)가 걸렸다. undici 의 기본 연결 타임아웃 10초와
  맞아 연결 단계에서 응답이 없었던 것으로 추정한다. 다만 `fetchWithRetry` 가 `err.cause` 를 버려
  로그로는 연결 타임아웃·DNS 실패·연결 끊김을 가를 수 없었다.

코드에서 확인한 문제는 둘이다.

1. `kr_molit.mjs` 는 모은 매물이 0건이면 오류가 난 구가 있어도 '공개 지연' 경고를 넣었다. 그 결과
   진짜 원인(errors 25건)과 엇갈리는 설명이 annotation 에 함께 올라갔다.
2. 정상 응답(`000`, `totalCount > 0`)인데 item 의 태그 이름이 바뀌면 `parseRentXml` 이 0건을 돌려줬다.
   그러면 '공개 지연' 경고 + exit 0 으로 끝나, 응답 형식 변경이 초록불 아래 묻혔다.

**결정:**

1. **'자료 없음' 경고는 25개 구가 모두 정상 응답했을 때만 남긴다.** 정상 응답은 결과 코드 `03`, 또는
   `000` 이면서 필수 태그를 갖춘 응답이다. 오류가 난 구가 하나라도 있으면 매물 0건의 원인을 알 수 없으므로
   경고를 넣지 않고 errors 만 돌려준다. 전부 실패면 종전대로 `isTotalFailure` 로 exit 1 이다.
   이 규칙은 모은 매물이 0건일 때만 적용된다. 일부 구만 실패하고 나머지 구에서 매물을 받았으면 종전대로
   받은 매물로 갱신하고, 실패한 구는 errors 에 남는다 (부분 실패, exit 0).
   문구에는 조회 달과 구 수를 적는다. 예: `No rental data for 202611 in all 25 districts (MOLIT publication lag, retry next cycle)`.
2. **응답 형식 변경은 errors 로 보낸다.** `<item>` 이 있는데 `excluUseAr`·`deposit`·`monthlyRent` 를 모두 갖춘
   item 이 하나도 없으면, 그 구는 `Response items missing required tags (…) for <구 코드> (page N) — response format changed?`
   오류로 남기고 매물을 쓰지 않는다 (`hasItemsWithoutRequiredTags`). 전세 item 은 태그를 갖추고 월세만 0 이므로
   여기에 걸리지 않는다. 일부 item 만 태그가 빠진 경우는 종전대로 `parseRentXml` 이 그 item 만 거른다.
   태그 검사는 `parseRentXml` 과 같이 `<태그>` 그대로의 여는 태그를 본다. 속성이 붙거나 자기닫힘으로 바뀌면 파서도
   값을 읽지 못하므로 오류로 잡는 것이 맞다.
3. **`fetchWithRetry` 는 네트워크 오류의 `err.cause.code` 를 문구에 붙인다.** 예:
   `fetch failed after 4 attempts: fetch failed (UND_ERR_CONNECT_TIMEOUT) <URL>`. `cause.message` 는 접속 IP 를
   담고 길어서 넣지 않는다. 문구는 종전대로 `redactErrorMessage` 를 거친다. cause 가 없으면 종전 문구 그대로다.
   이 변경은 모든 fetcher 의 오류 문구에 적용된다.
4. **연결 실패는 errors 로 둔다 (종전 유지).** 대응은 다른 러너에서 다시 실행하는 것이다. 진단과 처치는
   `docs/AUTOMATION.md` §7.6 에 적는다.

**대안 (기각):**

- **연결 실패를 warnings 로 내림** — 기존 값이 남으니 ADR-079 W2 처럼 볼 수도 있다. 그러나 `kr_molit` 은
  서울 월세의 유일한 출처이고, 서울은 모든 비교의 기준 도시다. 영구 차단도 노란 경고로만 남아 ADR-078 이 막으려던
  '조용한 무동작' 이 된다.
- **자동 재실행** (`workflow_run` 으로 실패한 잡을 한 번 다시 돌림) — 사람 손 없이 새 러너로 넘어간다. 대신
  `actions: write` 권한이 필요하다. 잡 전체가 반복되고, 같은 `run_id` 라 PR 브랜치 이름이 겹칠 수 있다.
  지금 빈도(2026-12-17 이후 일주일에 3건, 모두 수동 실행)에서는 문서화로 충분하다고 본다.
- **첫 묶음이 모두 연결 실패면 나머지 구 조기 중단** — 실패 시간이 245초에서 49초로 준다. 잡 timeout 이
  30분이라 급하지 않아 이번 범위에서 뺐다.
- **조회 달을 '자료 있는 최근 달' 로 물림** (ADR-097 `us_bls` 식) — 전월이 비면 전전월은 이미 지난번에 반영한
  달이라 얻는 것이 거의 없다. 오히려 API 이상을 '옛 달로 갱신 성공' 처럼 보이게 할 수 있다.

**결과:**

- 12-23 형태의 실패에서는 errors 25건만 남고 '공개 지연' 경고는 뜨지 않는다. 오류 문구에
  `(UND_ERR_CONNECT_TIMEOUT)` 같은 원인 코드가 붙는다.
- 태그 이름이 바뀐 응답은 25개 구 errors → exit 1 로 드러난다.
- 진짜 자료 미공개(25개 구 모두 `03` 또는 월세 계약 0건)는 종전대로 warnings + 기존 값 유지 + exit 0 이다.
- 조회 달은 종전대로 러너 시간(UTC) 기준 전월로 고정이다.

**검증:**

- `scripts/refresh/__tests__/kr_molit.test.ts`:
  - 25개 구 모두 연결 실패 → errors 25건·warnings 없음·`isTotalFailure` 참
  - 1개 구 HTTP 400 + 나머지 `03` → errors 1건·warnings 없음
  - 필수 태그 이름이 바뀐 응답 → errors 25건 (문구 고정)·warnings 없음
  - 전세만 있는 응답 → errors 없음·'자료 없음' 경고
  - 경고 문구에 조회 달 `202611`·구 수 25
  - `hasItemsWithoutRequiredTags` 단위 테스트
  - 기존 '매물 0건 (공개 지연)'·'결과 코드 03'·표본 부족 테스트 무변경 통과
- `scripts/refresh/__tests__/_common.test.ts` — `cause.code` 가 있으면 문구에 붙고 `cause.message`(IP)·키는 안 나옴,
  cause 가 없으면 종전 문구.

**관련:** ADR-078 (`isTotalFailure`), ADR-079 (경고 채널), ADR-088 (`kr_molit` 최소 표본),
`docs/AUTOMATION.md` §7.1·§7.6, `docs/TESTING.md` §9-A.1·§9-A.3.
