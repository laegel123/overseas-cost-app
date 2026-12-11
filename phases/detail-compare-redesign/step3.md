# Step 3: rent-detail

## 배경

월세 상세(`/detail/<도시>/rent`)는 아직 옛 구성이다: 환율 부제, 남색 hero("월세 · 원룸·스튜디오", 만원, `↑2.1×`), 이모지 타일 행 4개(셰어하우스·원룸·스튜디오·1베드룸·2베드룸). 행을 누르면 그 주거 형태가 선택되고(ADR-060 — 전역 단일 선택, `useRentChoiceStore`), hero 와 비교 화면의 월세 카드가 그 형태 기준으로 바뀐다.

이 step 은 월세 상세를 식비·교통과 같은 규칙(ADR-102 / 이 phase 의 ADR)으로 바꾸되 **선택 동작은 유지**한다. 식비·교통과 다른 점은 두 가지다:

1. 요약 카드는 "평균" 이 아니라 **고른 형태 하나의 차이**를 말한다.
2. 목록의 행은 누를 수 있고, 고른 줄이 표시된다.

다른 카테고리와 비교 화면은 이 step 에서 바꾸지 않는다.

## 읽어야 할 파일

- `CLAUDE.md`
- `docs/adr/060-*.md` (월세 단일 선택), `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`docs/adr/103-*.md`)
- `docs/UI_GUIDE.md` — "식비 상세 (ADR-102)", "상세·비교 공통 구성 (ADR-103)", 월세 상세 절
- `app/detail/[cityId]/[category].tsx` — 전체. 차이 목록 구성 트리(step 2 에서 식비·교통 공용이 됨), `buildSections` 의 rent 분기, `resolvedRentKey`·`selectedRow`
- `src/components/DiffRow.tsx`, `src/components/cards/DiffSummaryCard.tsx` (+ 테스트), `src/components/GroceryRow.tsx` (지금의 `selected`·`onPress` 처리 참고)
- `src/store/rentChoice.ts` — `resolveRentChoice`
- `src/lib/priceDiff.ts`, `src/lib/josa.ts`
- `app/detail/__tests__/[category].test.tsx` — 월세 케이스
- `.maestro/flows/05-detail/rent-inline-cycle.yaml`
- `docs/TESTING.md` §9.20.0a, §9.20.0c, §9.25

## 작업

### 1. 화면 구성

```
[환율 띠]  환율 | 1 CAD = 962원              11월 8일 기준

[요약 카드 — 남색]
 밴쿠버 원룸·스튜디오 월세는 서울보다
 2.1배
 서울 776,667원
 밴쿠버 1,605,578원

 주거 형태                              눌러서 선택
        ← 서울보다 쌈 | 비쌈 →
 ┌──────────────────────────────────────────────┐
 │ 셰어하우스     서울 350,000원   ━━━━  1,043,770원  2.9배 │
 │✓원룸·스튜디오  서울 776,667원   ━━━   1,605,578원  2.1배 │  ← 고른 줄
 │ 1베드룸        서울 848,333원   ━━━   1,740,258원  2.1배 │
 │ 2베드룸        서울 1,041,667원 ━━━   2,277,054원  2.2배 │
 └──────────────────────────────────────────────┘

[출처 띠]
```

(숫자는 예시)

- **환율 띠·출처 띠**: `RateBand`·`SourceBand`, 식비와 같다. 부제 없음.
- **요약 카드** (`detail-hero`):
  - 첫 줄 "{도시} {고른 형태} 월세는 {기준}보다" — 차이가 "비슷" 이면 "{기준} 대비".
  - 큰 글자는 **고른 형태의 차이**(`priceDiff` 의 label — "2.1배" / "+66%" / "−12%" / "비슷"). 앞에 "평균" 을 붙이지 않는다.
  - 그 아래 두 줄: "{기준} 776,667원", "{도시} 1,605,578원" (`formatKRWFull`).
  - 비쌈·비슷·쌈 개수 칩과 가장 비싼/싼 항목 줄은 그리지 않는다 — 카드가 한 형태만 말하므로.
  - `DiffSummaryCard` 를 이 모양까지 넓힌다. 제안: 큰 글자 앞말을 prop 으로(`lead?: string`, 기본 "평균", 월세는 넘기지 않음), `counts` 를 선택 prop 으로(없으면 칩 없음), 금액 줄 `lines?: { label: string; value: string }[]`. **기존 호출(식비·교통)의 렌더는 바뀌지 않아야 한다.** 시그니처는 제안이니 더 단순하면 바꾸고 summary 에 적는다.
- **목록** (`detail-rent-list`):
  - 4개 형태를 모두 `DiffRow` 로 — 기준 금액, 기준선 막대, 대상 금액, 차이.
  - **순서는 고정: 셰어하우스 → 원룸·스튜디오 → 1베드룸 → 2베드룸** (차이순 아님 — 주인 결정, 2026-12-11). 이유: 고르는 목록이라 익숙한 크기 순서가 찾기 쉽다. 머리 글자는 "주거 형태" + 오른쪽 "눌러서 선택"(식비의 "차이가 큰 순서" 자리).
  - 막대 길이는 4개 가운데 차이 절대값이 가장 큰 행이 끝에 닿게(식비와 같은 계산 — `summarizePriceDiffs` 의 `maxAbsPct` 를 쓰되 정렬 결과는 쓰지 않는다).
  - 축 안내 줄은 식비와 같다(`detail-rent-axis`).
  - 행을 누르면 `setRentChoice(key)` — 지금과 같은 store, 같은 동작. 고른 줄은 **색만으로 표시하지 않는다**: 배경 tint + 체크 표시(또는 왼쪽 굵은 선) 가운데 색이 아닌 표식 하나 이상, 그리고 `accessibilityState={{ selected: true }}`. 색은 토큰에서만 고른다. 막대의 주황·청록과 헷갈리지 않는 배경을 쓴다(옛 `GroceryRow` 처럼 행 전체를 주황으로 칠하지 마라 — 주황 막대가 묻힌다).
  - `DiffRow` 에 `onPress?: () => void`, `selected?: boolean` 을 더한다. 넘기지 않으면 지금 렌더와 같아야 한다(식비·교통 스냅샷·테스트 불변).
- 옛 hero footer "선택한 항목 기준 (탭으로 변경)" 은 목록 머리의 "눌러서 선택" 으로 대신한다.

### 2. 데이터 규칙 (지금 동작 유지)

- 고른 형태는 `resolveRentChoice(city.rent, rentChoice)` — **대상 도시 기준**으로 key 를 정한다(지금과 같다).
- 서울 모드: 한쪽이라도 값이 없는 형태는 행을 생략(지금과 같다 — `rowValues`).
- 도시끼리 모드: 한쪽만 없으면 `—`, 차이·막대 없음. 고른 형태가 그런 행이면 요약 카드의 큰 글자는 `—`, 금액 줄의 그쪽도 `—`.
- 행이 하나도 없으면 지금의 빈 상태 문구("주거 데이터가 아직 준비되지 않았어요.")를 보여 준다.
- 미국 도시의 `rent.censusMedian` 은 지금처럼 화면에 내지 않는다.

### 3. testID

- `detail-hero`, `detail-row-share`·`-studio`·`-oneBed`·`-twoBed` 유지. `-diff`·`-bar` 추가, `-mult` 없어짐.
- `detail-section-주거 형태` → `detail-rent-list` (Maestro flow 를 함께 고친다).

### 4. 테스트

- `src/components/__tests__/DiffRow.test.tsx`: `onPress` 호출, `selected` 표식·`accessibilityState`, prop 없을 때 기존 렌더 불변.
- `src/components/cards/__tests__/DiffSummaryCard.test.tsx`: 앞말 없음·칩 없음·금액 줄, 기존 호출 불변.
- `app/detail/__tests__/[category].test.tsx`: 월세의 옛 구성 케이스는 새 단정으로 바꾼다(다른 카테고리 케이스는 고치지 않는다). 추가: 고정 순서, 행 탭 → `setRentChoice` + 요약 카드 문구·금액 변경, 고른 줄 표식, 원 단위, 도시끼리 모드, 한쪽 결측, 빈 상태.
- `docs/TESTING.md` §9.20.0a·§9.20.0c·§9.25 갱신.

### 5. Maestro

`.maestro/flows/05-detail/rent-inline-cycle.yaml` 을 새 화면에 맞춘다: `detail-rent-list`, 행 탭 뒤 요약 카드 문구("1베드룸 월세는", "셰어하우스 월세는"). `maestro check-syntax` 통과. 실기 실행은 dev(Debug) 빌드가 떠 있을 때만 — Release 설치본이면(`.maestro/GOTCHAS.md` §7) 실행하지 말고 summary 에 "실기 미검증" 으로 적는다. Debug 빌드를 새로 만들지 마라.

### 6. 문서

`docs/UI_GUIDE.md` 월세 상세 절을 새 구성으로 고치고 "미구현 — step 3" 표기를 뗀다.

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npx jest app/detail src/components
npm test
maestro check-syntax .maestro/flows/05-detail/rent-inline-cycle.yaml
grep -n "detail-rent-list" "app/detail/[cityId]/[category].tsx" .maestro/flows/05-detail/rent-inline-cycle.yaml
git diff --stat -- app/compare/ data/ src/store/ src/lib/priceDiff.ts .maestro/flows/05-detail/category-food.yaml .maestro/flows/05-detail/category-transport.yaml   # 비어 있음
```

## 주인이 확인할 화면

- **밴쿠버 → 월세**: 요약 카드가 고른 형태 하나를 말하는지("밴쿠버 원룸·스튜디오 월세는 서울보다 / 2.1배 / 두 금액"), 4행이 모두 막대로 보이는지, 금액이 "1,605,578원" 꼴인지.
- 같은 화면에서 **다른 형태를 눌러** 요약 카드와 고른 줄 표시가 바뀌는지. 뒤로 가서 비교 화면의 월세 카드 값이 그 형태로 바뀌는지(비교 화면은 아직 옛 모양 — 값만 본다).
- **호치민 → 월세**: 큰 금액(수십만 원대)과 "1,000 VND" 환율 띠.
- **비교 탭 → 밴쿠버 vs 토론토 → 월세**: 기준 도시 이름, 출처 묶음 2개.
- **밴쿠버 → 식비·교통**: 그대로인지.

판단이 갈릴 수 있어 눈으로 봐 달라고 할 곳: 고른 줄의 표시 방식. (목록의 고정 순서는 주인이 정한 것이다.)

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 선택 동작·store 불변(ADR-060), 식비·교통 화면 불변, 학비·세금·비자 옛 구성 불변, 고른 줄이 색 외 표식을 가짐, 만원 표기가 월세 화면에 남지 않음, 토큰 외 색상값 없음.
3. `phases/detail-compare-redesign/index.json` 의 step 3 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "DiffRow·DiffSummaryCard 에 더한 prop 의 실제 시그니처, 고른 줄 표식 방식(어느 토큰), testID 변경, 바꾼 테스트 케이스 수, Maestro 실기 실행 여부"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- `src/store/rentChoice.ts` 와 선택 규칙을 바꾸지 마라. 이유: 비교 화면·홈이 같은 store 를 읽는다(ADR-060).
- 식비·교통 화면의 렌더를 바꾸지 마라. 이유: 이미 주인이 확인한 화면이다. `DiffRow`·`DiffSummaryCard` 에 더하는 prop 은 전부 선택 prop 이어야 한다.
- 학비·세금·비자·비교 화면을 바꾸지 마라. 이유: 화면 하나가 step 하나다.
- 새 색을 만들지 마라. 이유: 토큰 단일 출처(CLAUDE.md CRITICAL). 필요한 색이 토큰에 없으면 있는 토큰으로 풀고 summary 에 적는다.
- `data/cities/*.json` 을 고치지 마라. 이유: ADR-032.
