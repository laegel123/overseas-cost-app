# Step 4: compare-screen

## 배경

비교 화면(`app/compare/[cityId].tsx` — 앱의 메인 화면)은 아직 옛 표기다: 제목 아래 환율 부제("1 CAD = 980원 · 04-30"), 주황 합계 카드(`HeroCard` — 만원 합계 두 개 + `↑1.9×` + 차액), 항목 카드 6개(`ComparePair` — 만원 값 두 개 + 듀얼 막대 + `↑1.9×`), 맨 아래 "출처 N개 · 갱신 MM-DD". 카드를 누르면 상세로 들어가는데, 식비·교통·월세 상세는 이미 새 구성(퍼센트 차이·원 단위·기준선 막대, ADR-102 / 이 phase 의 ADR)이라 같은 값을 두 화면이 다른 단위로 말한다.

이 step 은 비교 화면의 표기를 상세와 한 벌로 맞춘다. **주인은 이 화면의 시안을 본 적이 없다** — 식비 상세와 나란히 놓았을 때 같은 앱의 화면으로 보이는 것이 기준이다.

바꾸지 않는 것: 포함/제외 토글(ADR-062), 합계의 뜻(포함한 항목의 값 합 — ADR-075 "항목 단가 합"), 카드 → 상세 이동, 카테고리별 값 계산(`getValue` 들), 즐겨찾기 별·최근 기록, `?base=` 처리(ADR-089), 광고 footer.

## 읽어야 할 파일

- `CLAUDE.md` — CRITICAL: Hot 규칙(`isHot` 단일 함수, 아이콘 박스 orange tint), 광고 위치, `?base=` 규칙
- `docs/adr/062-*.md`, `docs/adr/075-*.md`, `docs/adr/089-compare-tab-city-pair.md`, `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`docs/adr/103-*.md` — 결정 7 포함)
- `docs/UI_GUIDE.md` — "Hero card", "ComparePair", "상세·비교 공통 구성 (ADR-103)"
- `app/compare/[cityId].tsx` — 전체
- `src/components/ComparePair.tsx` (+ 테스트) — 특히 파일 머리의 접근성 구조 주석(Switch 를 Pressable 의 형제로 두는 이유, iOS Switch 폭 63pt)
- `src/components/cards/HeroCard.tsx`, `src/components/cards/DiffSummaryCard.tsx` (step 3 에서 `lead`·`counts`·금액 줄 prop 이 더해짐), `src/components/DiffRow.tsx`, `src/components/RateBand.tsx`, `src/components/InfoBand.tsx`
- `src/lib/priceDiff.ts`, `src/lib/format.ts`
- `app/compare/__tests__/[cityId].test.tsx`
- `.maestro/flows/03-compare/*.yaml`, `.maestro/flows/07-visual-a11y/screenshots.yaml`, `.maestro/GOTCHAS.md` §5·§7
- `docs/TESTING.md` §9.17, §9.24, §18-A.3

## 작업

### 1. 환율 띠

`TopBar` 의 `subtitle` 을 없애고 제목 아래에 `RateBand`(`testID="compare-rate"`)를 둔다. 통화 목록은 지금 부제와 같은 규칙(서울 모드 = 대상 도시 통화 1개, 도시끼리 = 두 통화·중복 제거·KRW 생략). 화면의 `formatRateLabel` 은 지운다.

### 2. 합계 카드 (`compare-hero`)

주황 `HeroCard` 를 **남색 요약 카드(`DiffSummaryCard`)** 로 바꾼다 — 식비 상세의 요약 카드와 같은 부품, 같은 색(주인 결정, 2026-12-11).

```
 밴쿠버 합계는 서울보다
 +94%
 서울 1,750,000원
 밴쿠버 3,400,000원
 차이 +1,650,000원
 ─────────────────
 포함한 항목의 단가 합 · 월세·식비·교통
```

(숫자는 예시)

- 첫 줄 "{도시} 합계는 {기준}보다" — 차이가 "비슷" 이면 "{기준} 대비".
- 큰 글자 = `priceDiff(기준 합계, 대상 합계)` 의 label. "평균" 을 붙이지 않는다(평균이 아니라 합계끼리의 차이다).
- 금액 줄 3개: 기준 합계, 대상 합계, 차이(부호 포함, `formatKRWFull` — 음수는 U+2212 `−`).
- 맨 아래 한 줄: "포함한 항목의 단가 합" + 지금 포함된 카테고리 이름 목록. 합계가 월 지출 추정치로 읽히지 않게 하는 ADR-075 의 뜻을 유지한다 — "월 생활비"·"/월" 같은 말을 쓰지 마라.
- 기준 합계가 0 이면(서울 모드에서 서울 0원 항목만 켠 경우) 큰 글자는 `—`, 금액 줄은 그대로. `priceDiff` 에 0 을 넣지 마라(throw 한다).
- 포함된 항목이 하나도 없으면 큰 글자 `—`, 금액은 0원 두 줄 — 지금 동작(0 합계 표시)과 같은 뜻.
- 칩(비쌈·비슷·쌈 개수)과 가장 비싼/싼 항목 줄은 그리지 않는다.
- `DiffSummaryCard` 에 맨 아래 줄 prop 이 없으면 선택 prop 으로 더한다(기존 호출 렌더 불변).

### 3. 항목 카드 (`compare-pair-<category>`)

`ComparePair` 를 고쳐 쓴다(사용처는 이 화면 하나다 — 새 컴포넌트를 따로 만들지 않는다). 머리 줄은 그대로 두고 몸통을 식비 목록의 한 행과 같은 모양으로 바꾼다.

```
 ┌────────────────────────────────────────────┐
 │ [아이콘] 월세   (제외됨)                     [토글] │
 │ 서울 776,667원      ━━━━━      1,605,578원  2.1배 │
 └────────────────────────────────────────────┘
```

- 머리 줄: 아이콘 박스 + 카테고리 이름 + "제외됨" 배지 + Switch. **지금 구조 그대로**(Switch 는 Pressable 의 형제, 절대 배치 — 파일 머리 주석의 이유를 지킨다). 머리 줄 오른쪽에 있던 배수 글자는 몸통의 차이 표기로 옮긴다.
- 몸통: 왼쪽 "{기준} 776,667원"(작게), 가운데 기준선 막대(비싸면 오른쪽 주황, 싸면 왼쪽 청록, 비슷하면 기준선 위 회색 표시 — `DiffRow` 와 같은 그림), 오른쪽 대상 도시 금액(굵게) + 차이 표기. 금액은 `formatKRWFull`. 옛 듀얼 막대(`swPct`/`cwPct`)는 없앤다.
- 막대 길이: 막대 한쪽 끝이 뜻하는 차이 = **화면에 보이는 카드들의 최대 차이 절대값과 50% 중 큰 값**(상세와 같은 규칙 — `src/lib/priceDiff.ts` 의 `BAR_MIN_SCALE_PCT` / `summarizePriceDiffs().barScalePct` 를 쓰고 50 을 화면에 다시 적지 마라). 차이가 모두 작으면 막대가 끝까지 차지 않는다. 포함 토글이 꺼진 카드도 기준에 넣는다(토글을 눌러도 다른 카드의 막대가 출렁이지 않게).
- 차이 표기 = `priceDiff` 의 label·kind (비쌈 주황 / 쌈 청록 / 비슷 회색). testID `compare-pair-<category>-diff` (옛 `-mult` 를 대신한다).
- **Hot 규칙 유지**: 아이콘 박스의 orange tint 는 지금처럼 `isHot(배수)` 로 정한다. `priceDiff` 가 "N.N배" 를 내는 조건과 같은 함수다 — 두 판정이 어긋나지 않는지 테스트로 고정한다.
- 제외된 카드의 흐림(`EXCLUDED_CARD_OPACITY`)·배지, 카드 탭 → 상세 이동, `onToggleInclude` 는 그대로.
- **도시끼리 모드에서 한쪽만 결측**: 그쪽 금액 `—`, 차이·막대 없음, 합계에서 양쪽 모두 제외(지금과 같다).
- 양쪽 모두 값이 없는 카드는 지금처럼 숨긴다.
- `DiffRow` 의 막대 그림을 `ComparePair` 안에 복사하지 말고 공유한다(막대 부분을 작은 컴포넌트로 꺼내거나 `DiffRow` 를 몸통으로 쓰는 방식 가운데 더 단순한 쪽). 식비·교통·월세 화면의 렌더는 바뀌지 않아야 한다.

#### 서울 0원 카드 — 금액만 (주인 결정, 2026-12-11)

서울 모드에서 학비·비자(세금은 데이터가 없어 숨겨짐)는 기준이 0원이라 퍼센트를 낼 수 없다. 이 카드는 **서울과 견주지 않고 금액만** 보여 준다:

```
 ┌────────────────────────────────────────────┐
 │ [아이콘] 학비   (제외됨)                     [토글] │
 │ 서울 기준 0원                        3,607,500원 │
 └────────────────────────────────────────────┘
```

- 왼쪽 "{기준} 0원" 금액 줄과 종전의 "신규" 글자를 **없앤다**. 그 자리(왼쪽~막대 자리)에 작은 회색 글자 **"서울 기준 0원"** 한 줄(문구 고정 — 이 경우는 서울 모드에서만 생긴다).
- 오른쪽에 대상 도시 금액만 굵게(`formatKRWFull`). 차이 표기·막대 없음(`compare-pair-<category>-diff` 를 그리지 않는다), 아이콘 박스 tint 없음.
- `priceDiff` 에 0 을 넣지 마라(throw). 막대 길이 기준(최대 차이)에도 넣지 않는다.
- 합계 계산·포함 토글·카드 탭 이동은 다른 카드와 같다(기준 0원 + 대상 금액이 합계에 그대로 들어간다 — 지금과 같다).
- 도시끼리 모드의 "한쪽만 결측"(`—`)과는 다른 경우다 — 섞지 마라. 결측은 값이 없는 것이고, 서울 0원은 정책상 0원이다.

### 4. 출처 줄

맨 아래 "출처 N개 · 갱신 04-30 / 출처 보기 →(비활성)" 을 `InfoBand`(tag "출처", `testID="compare-sources"`)로 옮긴다: 본문 "N개", 오른쪽 "11월 8일 갱신"(`formatMonthDay`, lastSync 없으면 "갱신일 ?"). 개수 계산은 지금과 같다. 비활성 "출처 보기 →" 글자는 없앤다(주인 결정, 2026-12-11) — 이유: 눌러도 아무 일이 없는 글자이고, 상세의 출처 띠도 `›` 를 두지 않는다(ADR-102). 기관 이름은 여기에 나열하지 않는다(6개 카테고리 × 두 도시라 띠가 길어진다 — 기관은 상세의 출처 띠가 보여 준다).

### 5. 테스트

- `src/components/__tests__/ComparePair.test.tsx`: 새 prop 기준으로 다시 쓴다 — 금액·차이 표기 3종·"N.N배" + 아이콘 tint, 막대 방향, 결측(`—`, 차이·막대 없음), 서울 0원("서울 기준 0원" + 금액만, 차이·막대·tint 없음, "신규" 글자 없음), 제외 배지·흐림, Switch 가 Pressable 의 형제인 구조, `onPress`·`onToggleInclude`.
- `app/compare/__tests__/[cityId].test.tsx`: 표기 단정(만원·`↑×`·부제)을 새 표기로 바꾼다. 계산·토글·이동·정규화·오류·즐겨찾기·최근 기록 케이스의 **뜻은 그대로**여야 한다 — 값이 달라지는 케이스가 생기면 구현이 틀린 것이다. 추가: 환율 띠(한 통화·두 통화·VND), 합계 카드(차이·금액 3줄·포함 목록·기준 합 0·포함 0개), 막대 기준(최대 차이 > 50% 면 그 카드가 끝, 모두 작으면 50% 기준), 출처 띠.
- `docs/TESTING.md` §9.17·§9.24 갱신.

### 6. Maestro

- `.maestro/flows/03-compare/multiplier-encoding.yaml`: `↑\d.*×` 단정을 새 차이 표기(`compare-pair-rent-diff` 의 `[+−]\d+%|\d\.\d배|비슷`)로 바꾼다. 파일 이름은 유지한다.
- `03-compare/open-and-hero.yaml` 에 `compare-rate` 확인을 더한다. 나머지 03 flow 는 testID(`compare-hero`, `compare-pair-*`, `compare-topbar*`)가 유지되므로 손대지 않아도 통과해야 한다.
- `maestro check-syntax` 통과. 실기 실행은 dev(Debug) 빌드가 떠 있을 때만(`.maestro/GOTCHAS.md` §7) — 아니면 summary 에 "실기 미검증". Debug 빌드를 새로 만들지 마라.
- `docs/TESTING.md` §18-A.3, `.maestro/PLAN.md` 갱신.

### 7. 문서

`docs/UI_GUIDE.md` 의 "Hero card"(orange variant)·"ComparePair" 절을 새 구성으로 고치고 "미구현 — step 4" 표기를 뗀다. 서울 0원 카드는 "금액만 + 서울 기준 0원" 으로 적는다. `CLAUDE.md` 의 Hot 규칙 문장("배수 텍스트 orange")은 뜻이 그대로이므로 고치지 않는다.

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npx jest app/compare src/components
npm test
maestro check-syntax .maestro/flows/03-compare/multiplier-encoding.yaml
maestro check-syntax .maestro/flows/03-compare/open-and-hero.yaml
grep -c "formatKRW(" "app/compare/[cityId].tsx"                 # 0 (만원 표기 없음)
grep -c "formatRateLabel\|formatShortDate\|computeBarPcts" "app/compare/[cityId].tsx"   # 0
grep -n "compare-rate\|compare-sources" "app/compare/[cityId].tsx"
git diff --stat -- "app/detail/" "app/(tabs)/" data/ src/store/ src/lib/priceDiff.ts   # 비어 있음
```

## 주인이 확인할 화면

- **홈 → 밴쿠버** (서울 vs 밴쿠버): 환율 띠, 남색 합계 카드("밴쿠버 합계는 서울보다 / +…% / 금액 3줄 / 포함한 항목"), 카드 6개 중 보이는 5개(세금은 숨김)의 금액·막대·차이. **식비 상세를 열어 나란히 비교**해 한 벌로 보이는지.
- 같은 화면에서 **월세 토글을 껐다 켜** 합계 카드 숫자·포함 목록이 바뀌는지, 다른 카드 막대가 흔들리지 않는지.
- **학비·비자 카드**: 왼쪽 작은 글자 "서울 기준 0원", 오른쪽 금액만. 퍼센트·막대·"신규" 가 없어야 한다.
- **홈 → 호치민**: 서울보다 싼 항목(청록 왼쪽 막대), 합계 "−…%", 환율 "1,000 VND".
- **비교 탭 → 밴쿠버 vs 토론토**: 기준이 밴쿠버, 별 없음, 대부분 "비슷"·작은 차이일 때 막대가 과장돼 보이지 않는지.
- 카드 하나를 눌러 상세로 가고 뒤로 돌아오기.

판단이 갈릴 수 있어 눈으로 봐 달라고 할 곳: 합계 카드 첫 줄 문구("합계는"), 비교 화면 식비 카드의 차이(월 추정 기준)와 식비 상세의 평균 차이가 서로 다른 숫자인 점.

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 합계 값·포함 토글·이동·`?base=` 정규화가 step 전과 같은 결과, Hot tint 가 `isHot` 으로 판정, 결측을 0원으로 표시하지 않음, 광고 footer 위치 불변, Switch 접근성 구조 불변, 토큰 외 색상값 없음, 상세 화면 무변경.
3. `phases/detail-compare-redesign/index.json` 의 step 4 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "ComparePair 의 새 prop 시그니처, 막대 그림을 DiffRow 와 공유한 방식, DiffSummaryCard 에 더한 prop, 서울 0원 카드 분기의 위치(파일·함수), 없앤/생긴 testID, HeroCard 가 아직 쓰이는 곳, Maestro 실기 실행 여부"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- 카테고리 값 계산(`getValue`, 식비 월 추정 휴리스틱, 월세 key 결정)을 바꾸지 마라. 이유: 이 step 은 표기만 바꾼다. 합계가 달라지면 홈·즐겨찾기 카드와 어긋난다.
- 서울 0원 카드에 위에 적힌 것("서울 기준 0원" + 금액) 밖의 문구·꼬리표를 더하지 마라. 이유: 주인이 정한 모양이다.
- Switch 를 탭 영역(Pressable) 안으로 넣지 마라. 이유: iOS 가 카드를 한 접근성 요소로 묶어 토글이 VoiceOver·Maestro 에서 사라진다(`.maestro/GOTCHAS.md` §5).
- `app/(tabs)/compare.tsx`(비교 탭 선택 화면)와 `app/detail/` 을 바꾸지 마라. 이유: 범위 밖 / 다른 step.
- 비교 화면에 광고를 더 넣거나 위치를 옮기지 마라. 이유: ADR-077.
- 홈·즐겨찾기(`FavCard`·`RecentRow`·`homeTotals`)를 바꾸지 마라. 이유: 범위 밖 — 만원·배수 표기 그대로다.
- `HeroCard` 파일을 지우지 마라. 이유: 학비·세금·비자 상세가 아직 쓴다(정리는 step 7).
