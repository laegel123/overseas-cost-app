# Step 6: visa-detail

## 주인 결정 (실행 전 확인 — 필수)

비자 상세의 **서울 기준 화면**은 서울 값이 0원이다(서울 데이터에 `visa` 가 없다). 기준이 0원이면 퍼센트 차이를 낼 수 없다. 학비·세금의 서울 기준 화면은 주인이 정했지만(step 5 — 그 도시 학교끼리, 금액 크기 막대) **비자는 아직 정해지지 않았다.** 비교 화면 서울 모드의 "서울 0원" 카드(학비·비자)도 아직 정해지지 않았다.

```
결정: (미정)
비교 화면 카드 결정: (미정)
```

**첫 줄이 "(미정)" 인 채로 이 step 이 실행됐다면 아무것도 고치지 말고** `phases/detail-compare-redesign/index.json` 의 step 6 을 `"status": "blocked"`, `"blocked_reason": "서울 0원 화면(비자) 주인 결정 대기 — step6.md 의 '주인 결정' 절이 미정"` 으로 적고 즉시 멈춘다.

결정이 적혀 있으면 그 내용이 아래 "서울 모드" 절보다 우선한다. 둘째 줄(비교 화면 카드)이 미정이면 비교 화면은 건드리지 않고 상세만 구현한다(blocked 아님).

검토 중인 안 — 비자 상세:

- **안 A — 학비와 같은 틀 (추천)**: 서울과 견주지 않고 금액만. 요약 카드 "{도시} 비자/정착 비용" / 큰 글자 = 수수료 + 정착 비용의 합(원 단위) / 작은 글자 "한 번 드는 비용 · 서울 기준은 0원으로 봅니다". 목록은 두 항목(비자 신청 수수료, 정착 비용)을 금액 큰 순서로, 금액 크기 막대(`AmountRow` — step 5 산출물), 단위 글자는 "1회". 고르는 동작은 없다. 퍼센트·기준선 막대 없음.
- **안 B — 종전 뜻 유지**: "서울 0원" + 대상 금액 + "신규", 막대 없음.
- **안 C — 서울 값을 실제 데이터로**: 데이터 작업이 따로 필요해 이 phase 에서 구현할 수 없다. 이 안이면 서울 모드는 옛 구성 그대로 두고 도시끼리 모드만 구현한다.

검토 중인 안 — 비교 화면의 서울 0원 카드(학비·비자):

- **안 가 — 금액만 (추천)**: 왼쪽 "{기준} 0원" 줄과 "신규" 를 없애고, 오른쪽 금액만 굵게. 가운데 막대 자리는 비우고 작은 회색 글자 "서울 기준 0원". 아이콘 tint 없음.
- **안 나 — 지금 임시 모양 유지**: "{기준} 0원 … 신규".

## 배경

비자 상세(`/detail/<도시>/visa`)는 아직 옛 구성이다: 환율 부제, 남색 hero(만원 합계), 이모지 타일 행 2개("비자 신청 수수료", "정착 비용 (대략)"), 점선 출처 푸터. 식비·교통·월세·학비·세금 상세와 비교 화면은 이미 새 구성(ADR-102 / 이 phase 의 ADR)이다. 이 step 은 마지막 상세 화면을 맞춘다.

데이터 사실(읽기 전용 — `data/cities/*.json`): 서울은 `visa` 가 없다. 나머지 20개 도시는 `studentApplicationFee`·`workApplicationFee`·`settlementApprox` 가 모두 있다. 화면의 수수료 행은 `studentApplicationFee ?? workApplicationFee` 를 쓴다(지금과 같다).

## 읽어야 할 파일

- `CLAUDE.md`
- `docs/adr/089-compare-tab-city-pair.md`, `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`docs/adr/103-*.md` — "미정" 절, step 5 가 적은 학비·세금 결정)
- `docs/UI_GUIDE.md` — "상세·비교 공통 구성 (ADR-103)", 비자 상세 절
- `app/detail/[cityId]/[category].tsx` — 전체. 차이 목록 구성 트리(식비·교통·월세), 학비·세금의 서울 기준 트리(step 5), 옛 구성 트리(이제 비자만 씀), `buildSections` 의 visa 분기(서울 모드 / 도시끼리)
- `src/components/DiffRow.tsx`, `src/components/AmountRow.tsx`, `src/components/cards/DiffSummaryCard.tsx`, `src/components/RateBand.tsx`, `src/components/SourceBand.tsx`
- `src/lib/priceDiff.ts` — `priceDiff` 는 기준이 0 이하면 throw 한다
- `app/compare/[cityId].tsx`, `src/components/ComparePair.tsx` — step 4 의 "서울 0원 임시 분기"(주석 "주인 결정 대기")
- `app/detail/__tests__/[category].test.tsx` — 비자 케이스
- `docs/TESTING.md` §9.17, §9.24, §9.25

## 작업

### 1. 도시끼리 모드 (결정과 무관 — 식비와 같은 구성)

- 환율 띠, 요약 카드, 목록, 출처 띠 — 식비·교통과 같은 트리에 비자를 태운다.
- 요약 카드 첫 줄 "{도시} 비자/정착은 {기준}보다"(조사 `topicParticle`), "평균 …", 개수 칩. **"가장 비싼 항목 / 가장 싼 항목" 줄은 그리지 않는다** — 항목이 2개뿐이라 목록과 같은 말을 되풀이한다.
- 목록 2행: `detail-row-visa-fee`, `detail-row-visa-settle` (testID 유지, `-diff`·`-bar` 추가). 이름은 지금 문자열 그대로. 이모지 없음. 금액 `formatKRWFull`. testID `detail-visa-list`·`detail-visa-axis`.
- 한쪽만 결측인 행: `—`, 차이·막대 없음, 평균·개수에서 제외(지금의 `rowValues` 규칙 그대로).
- 양쪽 모두 없으면 지금의 빈 상태 문구("비자 데이터가 아직 준비되지 않았어요.")를 그대로 보여 준다.

### 2. 서울 모드 — 위 "주인 결정" 첫 줄에 적힌 안대로

- 어느 안이든: 환율 띠·출처 띠·원 단위·이모지 없음. `priceDiff`·`summarizePriceDiffs` 에 서울 0원을 넣지 마라(throw). 대상 도시에 `visa` 가 없으면 지금의 빈 상태 문구.
- 안 A: 위 설명대로. 요약 카드는 step 5 가 학비에 쓴 것과 같은 부품. 행 testID 는 `detail-row-visa-fee`·`detail-row-visa-settle` 유지.
- 안 B: 금액 두 개("서울 0원", 대상 금액) + "신규", 막대 없음.
- 안 C: 서울 모드는 옛 구성 그대로 두고 summary 에 그렇게 적는다.

### 3. 비교 화면의 서울 0원 카드 — "비교 화면 카드 결정" 줄에 적힌 안대로

- 미정이면 `app/compare/`·`ComparePair` 를 건드리지 않는다.
- 결정이 있으면 step 4 가 남긴 임시 분기(주석 "주인 결정 대기")를 그 안으로 바꾸고 주석을 정리한다. 학비·비자 카드 모두에 적용한다. 합계 계산·포함 토글은 바꾸지 않는다.

### 4. 옛 구성 트리

이 step 이 끝나면(안 C 가 아니면) 옛 구성 트리(`HeroCard` + `GroceryRow` + 점선 출처 푸터 + 부제)를 쓰는 카테고리가 없다. **화면 파일 안의** 죽은 코드(옛 JSX 분기, `formatRateLabel`, `subtitle`, `heroFooter`, `computeBarPcts`·`computeMultiplier` 호출, `Row.emoji` 등)를 지운다. 컴포넌트 파일(`GroceryRow.tsx`, `HeroCard.tsx`)과 lib 함수 삭제는 step 7 의 일이다 — 여기서는 지우지 않는다.

### 5. 테스트·문서·Maestro

- `app/detail/__tests__/[category].test.tsx`: 비자의 옛 구성 케이스는 새 단정으로 바꾼다(다른 카테고리 케이스는 고치지 않는다). 추가: 도시끼리(요약·2행·극값 줄 없음·한쪽 결측·빈 상태), 서울 모드(결정된 안), 환율 띠·출처 띠("캐나다 이민부"), 원 단위.
- 비교 화면을 고쳤으면 `app/compare/__tests__/[cityId].test.tsx`·`ComparePair.test.tsx` 의 해당 단정을 맞춘다.
- 신규 `.maestro/flows/05-detail/category-visa.yaml`(밴쿠버 → 비자 카드 → `detail-hero`, `detail-row-visa-fee`, `detail-rate`, `detail-sources`). `maestro check-syntax` 통과. 실기 실행은 dev(Debug) 빌드가 떠 있을 때만(`.maestro/GOTCHAS.md` §7) — 아니면 summary 에 "실기 미검증". Debug 빌드를 새로 만들지 마라.
- `docs/TESTING.md` §9.25·§18-A.3, `docs/UI_GUIDE.md` 비자 상세 절("미구현 — step 6" 표기 떼기), 이 phase 의 ADR "미정" 절을 결정 내용으로 바꾼다(남은 미정이 있으면 그것만 남긴다).

## Acceptance Criteria

```bash
grep -c "^결정: (미정)" phases/detail-compare-redesign/step6.md   # 0 이어야 진행 (1 이면 blocked 처리 후 중단)
npm run typecheck
npm run lint
npx jest app/detail app/compare src/components
npm test
maestro check-syntax .maestro/flows/05-detail/category-visa.yaml
git diff --stat -- data/ src/store/ src/lib/priceDiff.ts .maestro/flows/05-detail/category-food.yaml   # 비어 있음
```

## 주인이 확인할 화면

- **홈 → 밴쿠버 → 비자/정착**: 서울 기준 화면 — 결정한 안대로 보이는지.
- **홈 → 호치민 → 비자/정착**: 수수료가 1원 안팎으로 보인다. 데이터의 `studentApplicationFee` 가 25(VND)로 들어 있어서다(달러 값이 동 단위로 들어간 것으로 보인다) — 데이터 쪽 문제라 이 phase 에서 고치지 않는다. 화면이 깨지지 않는지만 본다.
- **비교 탭 → 밴쿠버 vs 도쿄 → 비자/정착**: 도시끼리 구성 — 평균, 2행 막대, 환율 두 줄, 출처 묶음 2개.
- **홈 → 밴쿠버** 비교 화면의 학비·비자 카드: 카드 결정이 있었으면 그 모양, 없었으면 임시 모양 그대로.
- 식비·교통·월세·학비 상세: 그대로인지.

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 결정에 적히지 않은 모양을 만들지 않았는가, 결측을 0원으로 표시하지 않았는가(도시끼리), 식비·교통·월세·학비·세금 화면 불변, 광고 위치 불변.
3. `phases/detail-compare-redesign/index.json` 의 step 6 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "적용한 결정(상세 안, 비교 카드 안 또는 미정), 서울 모드 구현 방식, 비교 화면 변경 여부, 화면 파일에서 지운 옛 구성 코드, 아직 남은 GroceryRow·HeroCard·lib 함수 사용처(step 7 용), Maestro 실기 실행 여부"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 결정 미정 또는 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- "주인 결정" 첫 줄이 미정인데 구현을 시작하지 마라. 이유: 서울 0원 화면은 주인이 정한다.
- 서울 0원을 `priceDiff` 에 넣거나 0 으로 나눈 값을 꾸며 내지 마라. 이유: throw 하고, 꾸민 퍼센트는 거짓이다.
- "비교 화면 카드 결정" 이 미정인데 비교 화면을 바꾸지 마라. 이유: 주인이 정하지 않았다.
- `data/cities/*.json` 을 고치지 마라(호치민 비자 수수료 포함). 이유: ADR-032 — 데이터는 `scripts/refresh/` 로만 고친다. 이상값은 summary 에 보고만 한다.
- 식비·교통·월세·학비·세금 화면의 렌더를 바꾸지 마라. 이유: 이미 주인이 확인한 화면이다.
- `GroceryRow.tsx`·`HeroCard.tsx` 파일을 지우지 마라. 이유: step 7 에서 사용처를 확인하고 지운다.
