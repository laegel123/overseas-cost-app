# Step 6: visa-detail

## 배경

비자 상세(`/detail/<도시>/visa`)는 아직 옛 구성이다: 환율 부제, 남색 hero(만원 합계), 이모지 타일 행 2개("비자 신청 수수료", "정착 비용 (대략)"), 점선 출처 푸터. 식비·교통·월세·학비·세금 상세와 비교 화면은 이미 새 구성(ADR-102 / 이 phase 의 ADR)이다. 이 step 은 마지막 상세 화면을 맞춘다.

두 모드의 구성이 다르다:

- **서울 기준 화면**(서울 모드): 서울 데이터에 `visa` 가 없어 서울 값이 0원이다. 기준이 0원이면 퍼센트를 낼 수 없다. **주인이 정한 구성(2026-12-11) — 학비와 같은 틀**: 서울과 견주지 않고, 요약 카드에 수수료 + 정착 비용 합계, 아래에 두 항목을 금액 크기 막대로.
- **도시끼리 모드**: 식비와 같은 구성(퍼센트 차이·기준선 막대).

데이터 사실(읽기 전용 — `data/cities/*.json`): 서울은 `visa` 가 없다. 나머지 20개 도시는 `studentApplicationFee`·`workApplicationFee`·`settlementApprox` 가 모두 있다. 화면의 수수료 행은 `studentApplicationFee ?? workApplicationFee` 를 쓴다(지금과 같다).

## 읽어야 할 파일

- `CLAUDE.md`
- `docs/adr/089-compare-tab-city-pair.md`, `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`docs/adr/103-*.md` — 결정 7)
- `docs/UI_GUIDE.md` — "상세·비교 공통 구성 (ADR-103)", 비자 상세 절, "서울 0원 화면" 절
- `app/detail/[cityId]/[category].tsx` — 전체. 차이 목록 구성 트리(식비·교통·월세), 학비·세금의 서울 기준 트리(step 5 — 요약 카드 + `AmountRow` 목록), 옛 구성 트리(이제 비자만 씀), `buildSections` 의 visa 분기(서울 모드 / 도시끼리)
- `src/components/DiffRow.tsx`, `src/components/AmountRow.tsx`, `src/components/cards/DiffSummaryCard.tsx`(와 step 5 가 학비 요약 카드에 쓴 부품), `src/components/RateBand.tsx`, `src/components/SourceBand.tsx`
- `src/lib/priceDiff.ts` — `priceDiff` 는 기준이 0 이하면 throw 한다
- `app/detail/__tests__/[category].test.tsx` — 비자 케이스, step 5 가 쓴 학비 서울 모드 케이스(본보기)
- `.maestro/flows/05-detail/category-transport.yaml`(새 flow 의 본보기), `.maestro/GOTCHAS.md`
- `docs/TESTING.md` §9.25, §18-A.3

## 작업

### 1. 서울 기준 화면 — 학비와 같은 틀 (주인 확정 구성)

```
 ‹   비자/정착 · 밴쿠버

[환율 띠]  환율 | 1 CAD = 962원                12월 11일 기준

[요약 카드 — 남색]
 밴쿠버 비자/정착 비용
 2,549,300원
 한 번 드는 비용 · 서울 기준은 0원으로 봅니다

 항목별 비용                                    2 항목
 ┌────────────────────────────────────────────┐
 │ 정착 비용 (대략)   ━━━━━━━━━━━━━━  2,405,000원  │
 │                                        1회  │
 │ 비자 신청 수수료   ━                  144,300원  │
 │                                        1회  │
 └────────────────────────────────────────────┘

[출처 띠]
```

(숫자는 예시)

- **환율 띠·출처 띠**: `RateBand`·`SourceBand`. 제목 아래 부제 없음. 출처 띠에는 기관 이름이 나온다(밴쿠버 → "캐나다 이민부 IRCC").
- **요약 카드** (`detail-hero`) — step 5 가 학비 서울 기준 화면에 쓴 것과 **같은 부품**:
  - 첫 줄 "{도시} 비자/정착 비용".
  - 큰 글자 = 수수료 + 정착 비용의 **합계**(`formatKRWFull`). 한 번 드는 비용이라 "월" 을 붙이지 않는다.
  - 작은 글자 "한 번 드는 비용 · 서울 기준은 0원으로 봅니다".
  - 퍼센트·칩·극값 줄 없음.
- **목록** (`detail-visa-list`):
  - 머리 "항목별 비용" + 오른쪽 "{n} 항목".
  - 두 항목을 **금액 큰 순서**로, `AmountRow`(step 5 산출물) — 왼쪽에서 시작하는 금액 크기 막대, 가장 큰 항목이 가득 찬 길이. 오른쪽 금액 + 작은 글자 "1회".
  - **고르는 동작이 없다** — `onPress`·`selected` 를 넘기지 않는다.
  - 기준선·퍼센트·"서울 …원" 줄을 그리지 않는다. 주황·청록을 막대에 쓰지 않는다(학비와 같은 색).
  - 행 testID `detail-row-visa-fee`·`detail-row-visa-settle` 유지, 이름은 지금 문자열 그대로. 이모지 없음.
  - 값이 하나만 있으면(수수료 또는 정착 비용 하나가 없음) 있는 항목만 그리고 합계도 그것만.
- 대상 도시에 `visa` 가 없거나 두 값이 모두 없으면 지금의 빈 상태 문구("비자 데이터가 아직 준비되지 않았어요.")를 그대로 보여 준다.
- `priceDiff`·`summarizePriceDiffs` 에 서울 0원을 넣지 마라(throw).

### 2. 도시끼리 모드 — 식비와 같은 구성

- 환율 띠, 요약 카드, 목록, 출처 띠 — 식비·교통과 같은 트리에 비자를 태운다.
- 막대 길이는 다른 상세와 같은 규칙이다 — `summarizePriceDiffs().barScalePct`(화면의 최대 차이를 50~100% 로 자른 값, `src/lib/priceDiff.ts`)로 나눈다. 50·100 을 화면에 다시 적지 마라. 2배를 넘는 항목은 막대가 끝까지 차고 숫자로 구분한다.
- 요약 카드 첫 줄 "{도시} 비자/정착은 {기준}보다"(조사 `topicParticle`), "평균 …", 개수 칩. **"가장 비싼 항목 / 가장 싼 항목" 줄은 그리지 않는다** — 항목이 2개뿐이라 목록과 같은 말을 되풀이한다.
- 목록 2행(`DiffRow`): `detail-row-visa-fee`, `detail-row-visa-settle` (testID 유지, `-diff`·`-bar` 추가). testID `detail-visa-list`·`detail-visa-axis`. 금액 `formatKRWFull`.
- 한쪽만 결측인 행: `—`, 차이·막대 없음, 평균·개수에서 제외(지금의 `rowValues` 규칙 그대로).
- 양쪽 모두 없으면 지금의 빈 상태 문구.

### 3. 옛 구성 트리

이 step 이 끝나면 옛 구성 트리(`HeroCard` + `GroceryRow` + 점선 출처 푸터 + 부제)를 쓰는 카테고리가 없다. **화면 파일 안의** 죽은 코드(옛 JSX 분기, `formatRateLabel`, `subtitle`, `heroFooter`, `computeBarPcts`·`computeMultiplier` 호출, `Row.emoji` 등)를 지운다. 컴포넌트 파일(`GroceryRow.tsx`, `HeroCard.tsx`)과 lib 함수 삭제는 step 7 의 일이다 — 여기서는 지우지 않는다.

### 4. 비교 화면

비교 화면 서울 모드의 비자 카드는 step 4 에서 이미 정해진 모양("서울 기준 0원" + 금액만)으로 구현됐다. 이 step 에서 `app/compare/`·`ComparePair` 는 건드리지 않는다. 거기서 결함을 발견하면 고치지 말고 summary 에 보고한다.

### 5. 테스트·문서·Maestro

- `app/detail/__tests__/[category].test.tsx`: 비자의 옛 구성 케이스는 새 단정으로 바꾼다(다른 카테고리 케이스는 고치지 않는다). 추가:
  - 서울 모드: 요약 카드 3줄(합계 = 두 항목의 합), 금액 큰 순서, 막대 비율, "1회", 퍼센트·`detail-…-diff` 가 **없음**, 행이 눌리지 않음, 한 항목만 있는 fixture, 빈 상태.
  - 도시끼리: 요약·2행·극값 줄 없음·한쪽 결측·빈 상태.
  - 환율 띠·출처 띠("캐나다 이민부"), 원 단위.
- 신규 `.maestro/flows/05-detail/category-visa.yaml`(밴쿠버 → 비자 카드 → `detail-hero`, `detail-visa-list`, `detail-row-visa-fee`, `detail-rate`, `detail-sources`, "서울 기준은 0원으로 봅니다"). `maestro check-syntax` 통과. 실기 실행은 dev(Debug) 빌드가 떠 있을 때만(`.maestro/GOTCHAS.md` §7) — 아니면 summary 에 "실기 미검증". Debug 빌드를 새로 만들지 마라.
- `docs/TESTING.md` §9.25·§18-A.3, `docs/UI_GUIDE.md` 비자 상세 절("미구현 — step 6" 표기 떼기). ADR 은 이미 이 구성을 결정으로 담고 있다 — 구현하며 달라진 세부만 "결과" 절에 더한다.

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npx jest app/detail src/components
npm test
maestro check-syntax .maestro/flows/05-detail/category-visa.yaml
grep -n "detail-visa-list" "app/detail/[cityId]/[category].tsx"
grep -c "GroceryRow\|HeroCard" "app/detail/[cityId]/[category].tsx"    # 0 (옛 구성 트리 없음)
git diff --stat -- data/ src/store/ app/compare/ src/components/ComparePair.tsx src/lib/priceDiff.ts .maestro/flows/05-detail/category-food.yaml   # 비어 있음
```

## 주인이 확인할 화면

- **홈 → 밴쿠버 → 비자/정착**: 서울 기준 화면 — 요약 카드에 합계 금액과 "한 번 드는 비용 · 서울 기준은 0원으로 봅니다", 두 항목이 금액 큰 순서로 막대, 퍼센트·기준선 없음. 학비 화면과 나란히 놓고 한 벌로 보이는지.
- **홈 → 호치민 → 비자/정착**: 수수료가 1원 안팎으로 보인다. 데이터의 `studentApplicationFee` 가 25(VND)로 들어 있어서다(달러 값이 동 단위로 들어간 것으로 보인다) — 데이터 쪽 문제라 이 phase 에서 고치지 않는다. 화면이 깨지지 않는지만 본다.
- **비교 탭 → 밴쿠버 vs 도쿄 → 비자/정착**: 도시끼리 구성 — 평균, 2행 기준선 막대, 환율 두 줄, 출처 묶음 2개(두 도시의 기관이 완전히 같은 조합이면 한 번만).
- 식비·교통·월세·학비 상세와 비교 화면: 그대로인지.

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 서울 기준 화면에 퍼센트·기준선 막대가 없음, 결측을 0원으로 표시하지 않음(도시끼리), 식비·교통·월세·학비·세금 화면 불변, 비교 화면 무변경, 광고 위치 불변.
3. `phases/detail-compare-redesign/index.json` 의 step 6 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "서울 기준 구성의 구현 방식(어느 부품을 학비와 공유했는지), 도시끼리 구성, 화면 파일에서 지운 옛 구성 코드, 아직 남은 GroceryRow·HeroCard·lib 함수 사용처(step 7 용), 호치민 수수료 표시가 어떻게 보였는지, Maestro 실기 실행 여부"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- 서울 기준 화면에 퍼센트 차이·기준선 막대·"서울 …원" 줄을 그리지 마라. 이유: 주인이 정한 구성이다(서울 0원과는 견줄 수 없다).
- 서울 0원을 `priceDiff` 에 넣거나 0 으로 나눈 값을 꾸며 내지 마라. 이유: throw 하고, 꾸민 퍼센트는 거짓이다.
- 비교 화면을 바꾸지 마라. 이유: step 4 에서 끝났다.
- `data/cities/*.json` 을 고치지 마라(호치민 비자 수수료 포함). 이유: ADR-032 — 데이터는 `scripts/refresh/` 로만 고친다. 이상값은 summary 에 보고만 한다.
- 식비·교통·월세·학비·세금 화면의 렌더를 바꾸지 마라. 이유: 이미 주인이 확인한 화면이다.
- `GroceryRow.tsx`·`HeroCard.tsx` 파일을 지우지 마라. 이유: step 7 에서 사용처를 확인하고 지운다.
