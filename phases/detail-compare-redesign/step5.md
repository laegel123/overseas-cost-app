# Step 5: tuition-tax-detail

## 배경

학비 상세(`/detail/<도시>/tuition`)와 세금 상세(`/detail/<도시>/tax`)는 아직 옛 구성이다: 환율 부제, 남색 hero(만원 + 배수), 이모지 타일 행 1개(고른 학교 / 연봉), "학교 변경 / 직접 입력 →" 줄, 점선 출처 푸터. 고르는 동작은 바텀시트다(ADR-061 — `TuitionChoiceSheet` / `TaxChoiceSheet`, 선택값은 도시별 store). 도시끼리 모드(ADR-089)에서는 도시마다 선택 줄이 하나씩 있고(`detail-picker-city-<도시 id>`) 값 비교 행은 1개다(`detail-row-tuition-pair` / `-tax-pair`).

식비·교통·월세 상세와 비교 화면은 이미 새 구성(ADR-102 / 이 phase 의 ADR)이다. 이 step 은 학비·세금 두 화면을 맞춘다.

두 모드의 구성이 다르다:

- **서울 기준 화면**(서울 모드): 서울 학비·세금은 정책상 0원이라 퍼센트 차이를 낼 수 없다. **주인이 정한 구성(2026-12-11)** — 서울과 견주지 않고 **그 도시의 학교끼리** 금액 크기를 보여 준다. 퍼센트 차이와 기준선 막대를 쓰지 않는다.
- **도시끼리 모드**: 두 도시의 고른 값을 식비 규칙(퍼센트 차이·기준선 막대)으로 비교한다.

데이터 사실(읽기 전용): 서울은 `tuition`·`tax` 가 비어 있다. 나머지 20개 도시는 `tuition` 이 2~3개 있다(예: 밴쿠버 UBC 45000 / SFU 32000 / BCIT 18000 CAD, 연 금액). **`tax` 는 21개 도시 모두 비어 있다** — 세금 상세는 실데이터로는 언제나 빈 상태이고, 값이 있는 경로는 fixture 로만 검증된다.

## 읽어야 할 파일

- `CLAUDE.md`
- `docs/adr/061-*.md`, `docs/adr/089-compare-tab-city-pair.md`, `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`docs/adr/103-*.md`)
- `docs/UI_GUIDE.md` — "상세·비교 공통 구성 (ADR-103)", 학비·세금 상세 절, "도시끼리 모드" 절
- `app/detail/[cityId]/[category].tsx` — 전체. 옛 구성 트리(이제 학비·세금·비자만 씀), `buildSections` 의 tuition·tax 분기, `pickerCities`, `sheetCityId`/`sheetTarget`, 시트 렌더부
- `src/components/TuitionChoiceSheet.tsx`, `src/components/TaxChoiceSheet.tsx` (+ 테스트) — 시트의 `mode`('list' | 'custom') 초기값이 어떻게 정해지는지
- `src/store/tuitionChoice.ts`, `src/store/taxChoice.ts` — `TuitionChoice` = `{kind:'preset', school}` | `{kind:'custom', annual}`, `resolveTuitionChoice`·`resolveTaxChoice`(`resolveTaxChoice` 는 entries 가 없으면 custom 이어도 null)
- `src/components/DiffRow.tsx`(열 폭·고른 줄 표식 — step 3 에서 `selected`·`onPress` 가 더해짐), `src/components/cards/DiffSummaryCard.tsx`, `src/components/RateBand.tsx`, `src/components/SourceBand.tsx`, `src/lib/priceDiff.ts`, `src/lib/sourceAgency.ts`
- `app/detail/__tests__/[category].test.tsx` — 학비·세금 케이스(서울 모드, 도시끼리)
- `.maestro/flows/05-detail/tuition-sheet.yaml`, `city-pair-tuition.yaml`, `tax-nodata.yaml`
- `docs/TESTING.md` §9.20.5, §9.20.6, §9.25

## 작업

### 1. 서울 기준 화면 — 학비 (주인 확정 구성)

```
 ‹   학비 · 밴쿠버

[환율 띠]  환율 | 1 CAD = 962원                12월 11일 기준

[요약 카드 — 남색]
 밴쿠버 학비 · UBC
 월 3,607,500원
 연 43,290,000원 · 서울 기준은 0원으로 봅니다

 학교별 월 환산 학비                              3곳
 ┌────────────────────────────────────────────┐
 │ UBC        ━━━━━━━━━━━━━━━━   3,607,500원  │  ← 고른 줄 (강조)
 │ 선택                                    월  │
 │ SFU        ━━━━━━━━━━━        2,565,333원  │
 │                                         월  │
 │ BCIT       ━━━━━━             1,443,000원  │
 │                                         월  │
 │ 직접 입력                              ›   │
 └────────────────────────────────────────────┘

[출처 띠]
```

(숫자는 예시)

- **환율 띠·출처 띠**: `RateBand`·`SourceBand`. 제목 아래 부제 없음. 학비 출처는 기관 표에 없어(step 1 — 출처 하나가 학교 여러 곳을 묶는다) 줄인 이름("UBC · SFU · BCIT 공식 국제학생 학비 페이지")이 영문 없이 나오는 것이 정상이다.
- **요약 카드** (`detail-hero`, 남색 — `DiffSummaryCard` 를 넓히거나, 모양이 너무 달라 prop 이 지저분해지면 같은 겉모습(배경·모서리·그림자·글자 크기)의 작은 카드 컴포넌트를 새로 만든다. 고른 쪽과 이유를 summary 에 적는다):
  - 첫 줄 "{도시} 학비 · {고른 학교}" — 직접 입력이면 "{도시} 학비 · 직접 입력".
  - 큰 글자 "월 3,607,500원" (연 금액 ÷ 12 를 원화로, `formatKRWFull`).
  - 작은 글자 "연 43,290,000원 · 서울 기준은 0원으로 봅니다".
  - 퍼센트·칩·극값 줄 없음.
- **목록** (`detail-tuition-list`):
  - 머리 "학교별 월 환산 학비" + 오른쪽 "{n}곳".
  - 그 도시의 `tuition` 항목 전부를 **월 환산 금액이 큰 순서**로.
  - 행: 왼쪽 학교 이름(고른 줄은 그 아래 작은 글자 "선택"), 가운데 **금액 크기 막대** — 왼쪽 끝에서 시작하고, 가장 비싼 학교가 가득 찬 길이, 나머지는 금액 비율. 오른쪽 금액(굵게, `formatKRWFull`) + 작은 글자 "월".
  - **기준선(가운데 세로선)·퍼센트·"서울 …원" 줄을 그리지 않는다.** 주황·청록(비쌈·쌈의 색)을 이 막대에 쓰지 마라 — 비교의 뜻이 없는 막대다. 남색 계열 토큰을 쓴다.
  - 고른 줄 강조: 월세 목록(step 3)의 고른 줄과 같은 표식(배경 + 색이 아닌 표식 + `accessibilityState.selected`) 에 "선택" 글자.
  - **줄을 누르면 그 학교가 선택된다** — `setTuitionChoice(cityId, { kind: 'preset', school })`. 시트를 거치지 않는다. 요약 카드와 비교 화면 학비 카드가 따라 바뀐다(같은 store).
  - 열 폭은 `DiffRow` 와 같은 값(이름 88 / 막대 flex / 금액 72 안팎)으로 맞춰 다른 상세 화면과 세로줄이 어긋나 보이지 않게 한다.
  - 새 행 컴포넌트 `src/components/AmountRow.tsx` 로 만든다(1파일 1컴포넌트). 제안 시그니처:

    ```ts
    export type AmountRowProps = {
      name: string;
      /** 금액 — 예: "3,607,500원" */
      amount: string;
      /** 금액 아래 작은 글자 — 예: "월" */
      unit: string;
      /** 막대 길이 [0, 1] — 화면에서 가장 큰 금액이 1 */
      barRatio: number;
      selected?: boolean;
      onPress?: () => void;
      isLast?: boolean;
      testID?: string;
    };
    ```

  - 행 testID: `detail-row-tuition-<school>` (지금 서울 모드 행의 key 규칙 `tuition-<school>` 과 같다), 막대 `-bar`.

#### 직접 입력과 기존 선택 시트 (주인 결정, 2026-12-11)

지금은 "학교 변경 / 직접 입력 →" 줄이 시트를 열고, 시트 안에 학교 목록 + "직접 입력" 행이 있다. 학교 고르기가 화면 목록으로 나오면 시트의 학교 목록은 서울 기준 화면에서 겹친다.

정해진 방식:

- 목록 맨 아래에 "직접 입력" 줄을 둔다(금액 순서와 무관하게 항상 맨 아래). testID 는 지금 시트를 여는 줄의 `detail-picker-change-tuition` 을 그대로 쓴다.
- 이 줄을 누르면 **기존 `TuitionChoiceSheet` 가 입력 모드로 바로 열린다.** 시트에 선택 prop 하나(`initialMode?: 'list' | 'custom'`)를 더하는 것까지 허용한다 — 넘기지 않으면 지금 동작과 같아야 한다(도시끼리 모드는 넘기지 않는다). 시트의 학교 목록·저장·지우기 동작은 고치지 않는다.
- 직접 입력 값이 선택돼 있으면: "직접 입력" 줄이 고른 줄로 강조되고, 금액("월 …원")과 금액 크기 막대를 다른 줄과 같은 규칙으로 그린다(막대 기준 최댓값에 직접 입력 값도 넣는다). 요약 카드 첫 줄은 "{도시} 학비 · 직접 입력". 학교 줄을 누르면 preset 으로 돌아간다(직접 입력 값은 store 규칙대로 덮어써진다 — 지금 시트에서 학교를 고를 때와 같다).
- 직접 입력 값이 없으면 "직접 입력" 줄은 이름 + `›` 만(막대·금액 없음).
- 도시에 학비 데이터가 없으면 지금의 빈 상태("학비 데이터가 아직 준비되지 않았어요." + "직접 입력" 버튼 `detail-picker-empty-tuition`)를 유지한다. 학비는 데이터가 없어도 직접 입력이 동작한다(`resolveTuitionChoice` 가 custom 을 통과시킨다) — 이때 화면은 요약 카드 + "직접 입력" 줄 하나가 된다.

### 2. 서울 기준 화면 — 세금 (같은 틀)

- 요약 카드: "{도시} 세금 · 연봉 8,000만원" / "월 1,733,000원" / "연 20,800,000원 · 서울 기준은 0원으로 봅니다". 연봉 표기는 지금의 `taxChoiceName`(만원 표기, "(직접 입력)" 꼬리) 그대로 — 이유: 값이 아니라 선택지의 이름이고 시트 안 표기와 같아야 한다.
- 목록 `detail-tax-list`: 머리 "연봉별 월 세금 (대략)" + "{n}개", 그 도시 `tax` 항목을 월 세금이 큰 순서로, 줄을 누르면 `setTaxChoice(cityId, { kind: 'preset', annualSalary })`. 행 testID `detail-row-tax-<annualSalary>`.
- "직접 입력" 줄: 학비와 같은 규칙(`detail-picker-change-tax`, `TaxChoiceSheet` 를 입력 모드로).
- **실데이터는 21개 도시 모두 `tax` 가 비어 있다.** 이때는 지금의 빈 상태("세금 데이터가 아직 준비되지 않았어요." + `detail-picker-empty-tax` 버튼 → 시트가 안내 문구만 보여 줌)를 그대로 둔다. 환율 띠와 출처 띠("출처 정보가 없어요")는 그린다. 값이 있는 경로는 fixture 로 검증한다.

### 3. 도시끼리 모드 — 식비 규칙

막대 길이는 다른 상세와 같은 규칙이다 — `summarizePriceDiffs().barScalePct`(화면의 최대 차이를 50~100% 로 자른 값, `src/lib/priceDiff.ts`)로 나눈다. 50·100 을 화면에 다시 적지 마라. 2배를 넘는 항목은 막대가 끝까지 차고 숫자로 구분한다.

```
[환율 띠]

[요약 카드 — 남색]
 토론토 학비는 밴쿠버보다
 +33%
 밴쿠버 3,607,500원
 토론토 4,810,000원

 학교 (월 환산)
 ┌──────────────────────────────┐
 │ 밴쿠버  UBC            바꾸기 › │   ← detail-picker-city-vancouver
 │ 토론토  U of Toronto   바꾸기 › │   ← detail-picker-city-toronto
 └──────────────────────────────┘
        ← 밴쿠버보다 쌈 | 비쌈 →
 ┌──────────────────────────────────────────────┐
 │ 선택 항목  밴쿠버 3,607,500원  ━━━  4,810,000원  +33% │   ← detail-row-tuition-pair
 └──────────────────────────────────────────────┘

[출처 띠 — 도시별 묶음 2개. 두 도시의 기관이 완전히 같으면 `SourceBand` 가 한 번만 적는다]
```

(숫자는 예시)

- 요약 카드: 첫 줄 "{도시} 학비는 {기준}보다" / "{도시} 세금은 {기준}보다"(조사 `topicParticle`, "비슷" 이면 "{기준} 대비"), 큰 글자 = 두 도시 고른 값의 `priceDiff` label("평균" 없음), 금액 두 줄. 칩·극값 줄 없음(월세 화면에서 쓴 `DiffSummaryCard` 모양과 같다).
- 도시별 선택 줄(`detail-picker-city-<도시 id>`)과 그 줄이 시트를 여는 동작은 **지금 그대로**. 시트는 목록 모드로 열린다(`initialMode` 를 넘기지 않는다).
- 값 비교 행은 `DiffRow` 1개: 이름 "선택 항목", testID `detail-row-tuition-pair` / `detail-row-tax-pair` 유지, `-diff`·`-bar` 추가(`-mult` 없어짐). 축 안내 줄을 그린다.
- 열마다 그 도시의 선택값으로 resolve 하는 규칙(`choices[base]` / `choices[cityId]`)은 그대로.
- 한쪽만 결측: 그쪽 `—`, 차이·막대 없음, 요약 카드 큰 글자 `—`. 양쪽 모두 결측: 지금의 빈 상태 1회(선택 줄·직접 입력 버튼 없음).
- 세금은 학비와 같은 코드 경로. 실데이터는 언제나 빈 상태다.

### 4. 비교 화면의 학비 카드

비교 화면 서울 모드의 학비 카드는 step 4 에서 이미 정해진 모양(왼쪽 작은 글자 "서울 기준 0원", 오른쪽 금액만)으로 구현됐다. 이 step 에서 비교 화면(`app/compare/`, `ComparePair`)은 건드리지 않는다.

### 5. 옛 구성 트리

이 step 뒤에 옛 구성 트리를 쓰는 카테고리는 비자 하나다. 비자의 렌더는 바뀌지 않아야 한다. 학비·세금 전용이던 옛 분기(`heroFooter` 의 선택 문구, `detail-picker-change-*` 를 그리던 옛 줄 등) 가운데 더 쓰이지 않는 것은 지운다. `GroceryRow.tsx`·`HeroCard.tsx` 파일은 지우지 않는다(비자가 아직 쓴다).

### 6. 테스트·Maestro·문서

- `src/components/__tests__/AmountRow.test.tsx` 신규: 이름·금액·단위, 막대 길이, `selected` 표식·`accessibilityState`, `onPress`.
- 시트에 `initialMode` 를 더했으면 `TuitionChoiceSheet.test.tsx`·`TaxChoiceSheet.test.tsx` 에 "넘기면 입력 모드로 열림 / 안 넘기면 기존 동작" 을 더한다. 기존 케이스는 고치지 않는다.
- `app/detail/__tests__/[category].test.tsx`: 학비·세금의 표기 단정을 새 구성으로 바꾼다(식비·교통·월세·비자 케이스는 고치지 않는다). 추가:
  - 서울 모드 학비: 요약 카드 3줄, 금액 큰 순서, 막대 비율(가장 비싼 줄 = 1), 줄 탭 → `setTuitionChoice` + 요약 카드 변경, 고른 줄 "선택", 직접 입력 줄 → 시트 입력 모드, 직접 입력 값 선택 상태, 데이터 없는 도시(빈 상태 / 직접 입력만 있는 상태), 퍼센트·`detail-…-diff` 가 **없음**.
  - 서울 모드 세금: 실데이터 형태(빈 상태), fixture(목록·줄 탭·직접 입력).
  - 도시끼리: 요약 카드·비교 행·도시별 선택 분리·한쪽 결측·양쪽 결측.
  - 출처 띠의 줄인 이름, 환율 띠.
- Maestro:
  - `tuition-sheet.yaml` — 화면 목록에서 SFU 줄을 눌러 요약 카드가 "학비 · SFU" 로 바뀌는 흐름 + "직접 입력" 줄 → 시트 입력 → 저장. 파일 이름은 유지한다.
  - `city-pair-tuition.yaml` — "학비 · 선택 항목" 단정을 새 요약 카드 문구로, `detail-row-tuition-pair-mult` 의 `↑1.3×`·`↑1.9×` 를 `detail-row-tuition-pair-diff` 의 `+33%`·`+88%` 로(UBC 45000 / SFU 32000 / U of T 60000 CAD — 두 도시 모두 CAD 라 환율과 무관. 구현 뒤 실제 표기를 계산해 맞춘다).
  - `tax-nodata.yaml` — 문구·testID 가 유지되므로 손대지 않아도 통과해야 한다.
  - `maestro check-syntax` 통과. 실기 실행은 dev(Debug) 빌드가 떠 있을 때만(`.maestro/GOTCHAS.md` §7) — 아니면 summary 에 "실기 미검증". Debug 빌드를 새로 만들지 마라.
- `docs/TESTING.md` 인벤토리에 `AmountRow` 항목 추가(**누락 = step 미완**), §9.25·§18-A.3 갱신. `docs/UI_GUIDE.md` 학비·세금·도시끼리 절을 새 구성으로 고치고 "미구현 — step 5" 표기를 뗀다. 이 phase 의 ADR 은 이미 이 구성을 결정으로 담고 있다 — 구현하며 달라진 세부(부품 이름, testID)만 "결과" 절에 더한다.

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npx jest app/detail src/components
npm test
maestro check-syntax .maestro/flows/05-detail/tuition-sheet.yaml
maestro check-syntax .maestro/flows/05-detail/city-pair-tuition.yaml
maestro check-syntax .maestro/flows/05-detail/tax-nodata.yaml
grep -n "detail-picker-city-\|detail-picker-change-\|detail-picker-empty-\|detail-tuition-list" "app/detail/[cityId]/[category].tsx"   # 네 가지 모두 있음
git diff --stat -- data/ src/store/ app/compare/ src/components/ComparePair.tsx src/lib/priceDiff.ts   # 비어 있음
```

## 주인이 확인할 화면

- **홈 → 밴쿠버 → 학비**: 시안 B안과 같은지 — 요약 카드 "밴쿠버 학비 · UBC / 월 …원 / 연 …원 · 서울 기준은 0원으로 봅니다", 학교 3곳이 비싼 순서, 막대가 왼쪽에서 시작하고 UBC 가 가득 참, 퍼센트·기준선 없음.
- 같은 화면에서 **SFU 줄을 눌러** 요약 카드와 강조가 바뀌는지. 뒤로 가서 비교 화면 학비 카드 금액이 SFU 로 바뀌는지(카드는 "서울 기준 0원" + 금액만).
- **"직접 입력" 줄**: 누르면 입력 시트가 바로 뜨는지, 금액을 저장하면 그 줄이 강조되고 금액·막대가 생기는지, 학교 줄을 누르면 되돌아가는지.
- **홈 → 도쿄 → 학비**: 긴 일본어 학교 이름(東京大学 등)이 좁은 이름 열에서 어떻게 보이는지.
- **비교 탭 → 밴쿠버 vs 토론토 → 학비**: 식비 규칙 — 요약 카드 차이, 도시별 선택 줄 2개, 비교 행 1개. 밴쿠버만 SFU 로 바꿔 차이가 바뀌고 토론토 선택은 그대로인지.
- **세금**: 비교 화면에 세금 카드가 없어 화면에서 들어갈 길이 없다. 주소로 연다: `xcrun simctl openurl booted "overseascost://detail/vancouver/tax"` (`.maestro/flows/05-detail/tax-nodata.yaml` 의 `openLink` 와 같은 주소). "세금 데이터가 아직 준비되지 않았어요" 빈 상태가 새 띠들과 어울리는지.
- 식비·교통·월세 상세: 그대로인지. 비자 상세: 옛 구성 그대로인지.

판단이 갈릴 수 있어 눈으로 봐 달라고 할 곳: 금액 크기 막대의 색. ("직접 입력" 줄의 방식과 학교 이름을 데이터의 `school` 그대로 쓰는 것은 주인이 정한 것이다.)

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 서울 기준 화면에 퍼센트·기준선 막대가 없음, 금액 막대에 주황·청록을 쓰지 않음, store 무수정, 시트는 선택 prop 하나 외 무수정, 도시별 선택값이 섞이지 않음, 결측을 0원으로 표시하지 않음(도시끼리), 식비·교통·월세 화면 불변, 비자·비교 화면 무변경, 광고 위치 불변.
3. `phases/detail-compare-redesign/index.json` 의 step 5 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "서울 기준 구성의 구현 방식(요약 카드를 넓혔는지 새로 만들었는지, AmountRow 시그니처, 막대 색 토큰), 직접 입력 처리(시트에 더한 prop), 도시끼리 구성, 지운 옛 구성 코드, 바꾼 Maestro flow 와 실기 실행 여부"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- 서울 기준 화면에 퍼센트 차이·기준선 막대·"서울 …원" 줄을 그리지 마라. 이유: 주인이 정한 구성이다(서울 0원과는 견줄 수 없다).
- 서울 0원을 `priceDiff` 에 넣지 마라. 이유: throw 한다.
- `src/store/` 를 수정하지 마라. 이유: 비교 화면·홈이 같은 store 를 읽는다.
- 두 선택 시트는 `initialMode` 선택 prop 외에 고치지 마라. 이유: 도시끼리 모드가 지금 동작 그대로 쓴다.
- 세금 데이터를 채우거나 `data/cities/*.json` 을 고치지 마라. 이유: ADR-032.
- 비교 화면과 비자 상세를 바꾸지 마라. 이유: 비교 화면은 step 4 에서 끝났고, 비자는 step 6 의 일이다.
- 기존 testID(`detail-picker-city-*`, `detail-picker-change-*`, `detail-picker-empty-*`, `detail-row-tuition-pair`, `detail-tuition-sheet*`, `detail-tax-sheet*`)를 바꾸지 마라. 이유: Maestro flow 3개가 의존한다.
- 식비·교통·월세 화면의 렌더를 바꾸지 마라. 이유: 이미 주인이 확인한 화면이다.
