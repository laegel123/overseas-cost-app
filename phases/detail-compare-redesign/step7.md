# Step 7: cleanup-e2e

## 배경

이 phase(`detail-compare-redesign`)의 step 1~6 이 상세 5개(교통·월세·학비·세금·비자)와 비교 화면을 식비 상세(ADR-102)와 같은 표기(원 단위, 퍼센트 차이, 기준선 막대, 환율 띠·출처 띠)로 바꿨다. 그 과정에서 옛 구성의 부품과 lib 함수 가운데 쓰이지 않게 된 것이 남아 있다. 이 step 은 그것을 지우고, Maestro flow 와 문서를 마무리한다. **화면의 겉모습과 동작은 이 step 에서 바뀌지 않는다.**

## 읽어야 할 파일

- `CLAUDE.md`
- `phases/detail-compare-redesign/index.json` — step 1~6 의 summary 전부(각 step 이 남긴 "아직 남은 사용처", "실기 미검증" 표기)
- 이 phase 의 ADR (`docs/adr/103-*.md`)
- `app/detail/[cityId]/[category].tsx`, `app/compare/[cityId].tsx`
- `src/components/index.ts`, `src/lib/index.ts`, `src/lib/format.ts`
- `docs/TESTING.md` §9.17~§9.20, §9.24, §9.25, §18-A — 삭제된 모듈을 적는 방식은 §9.31·§9.33·§9.34("삭제됨 — ADR-NNN, phase step N") 를 따른다
- `.maestro/PLAN.md`, `.maestro/README.md`, `.maestro/GOTCHAS.md`, `.maestro/flows/07-visual-a11y/screenshots.yaml`

## 작업

### 1. 쓰이지 않게 된 코드 제거

아래 후보를 **하나씩 `grep` 으로 사용처를 확인한 뒤**, 테스트·문서 밖에 사용처가 없는 것만 지운다. 사용처가 남아 있으면 지우지 말고 summary 에 어디서 쓰는지 적는다.

- `src/components/GroceryRow.tsx` (+ 테스트·스냅샷, `src/components/index.ts` export)
- `src/components/cards/HeroCard.tsx` (+ 테스트·스냅샷, export, `src/theme/tokens.ts` 의 `HERO_FOOTER_OPACITY`·`HERO_SEOUL_BAR_OPACITY` 등 이 카드 전용 토큰)
- `src/lib/format.ts` 의 `computeBarPcts`, `formatShortDate` (+ 테스트, `src/lib/index.ts` export)
- 두 화면 파일 안의 남은 죽은 코드(`formatRateLabel`, 쓰이지 않는 import·타입 필드)

**지우지 않는 것**: `formatKRW`, `formatMultiplier`, `computeMultiplier`, `getMultColor`, `isHot` — 홈·즐겨찾기(`FavCard`·`RecentRow`·`homeTotals`)와 세금 선택 시트(`TaxChoiceSheet`)·연봉 이름(`taxChoiceName`)이 계속 쓴다(범위 밖 화면은 만원·배수 표기 그대로다). 학교 선택 시트(`TuitionChoiceSheet`)는 이미 원 단위(`formatKRWFull`)·이모지 타일 없음으로 바뀌었다(ADR-103 "결과" 절, 2026-12-14) — 되돌리지 마라. 데이터 없는 도시의 빈 상태에 `직접 입력` 버튼(`detail-picker-empty-<kind>`)이 없는 것, 도시끼리 모드에서 `데이터 없음` 선택 줄을 누를 수 없는 것도 같은 날 결정이라 그대로 둔다.

step 6 이 끝나지 않아 비자가 옛 구성으로 남아 있으면 `GroceryRow`·`HeroCard` 는 아직 쓰인다 — 지우지 않는다.

### 2. Maestro

- `.maestro/flows/` 전체에서 이 phase 로 없어진 testID·문구(`-mult`, `detail-section-`, `detail-hero-footer`, `↑…×` 정규식, "출처 보기", 만원 표기 단정)를 `grep` 으로 찾아 남은 것이 있으면 고친다. `07-visual-a11y/screenshots.yaml` 이 찍는 화면 목록에 새 구성 화면이 빠져 있으면 더한다.
- step 1~6 summary 에 "실기 미검증" 으로 남은 flow 목록을 `.maestro/PLAN.md` 에 모아 적는다.
- 모든 flow 가 `maestro check-syntax` 를 통과해야 한다.
- 시뮬레이터에 dev(Debug) 빌드가 떠 있으면 `maestro test .maestro/flows/03-compare .maestro/flows/05-detail` 을 실행하고 결과를 summary 에 적는다. Release 설치본이면(`.maestro/GOTCHAS.md` §7) 실행하지 말고 "실기 미검증 — /verify-e2e 필요" 로 적는다. **Debug 빌드를 새로 만들지 마라.**

### 3. 문서

- `docs/UI_GUIDE.md`: "미구현 — step N" 표기가 남아 있지 않게 한다. 옛 "Hero card"·"GroceryRow" 절은 부품을 지웠으면 "삭제됨 (ADR-103)" 로 줄이고, 편차표의 이 phase 행을 "구현 완료" 로 고친다. 홈·즐겨찾기는 만원·배수 표기가 남는다는 점을 한 줄 적는다.
- `docs/TESTING.md`: 지운 모듈의 인벤토리 절을 "삭제됨" 으로 바꾸고, §18-A.3 인벤토리가 실제 flow 파일 목록과 맞는지 확인한다.
- `docs/ARCHITECTURE.md`: 컴포넌트 트리에 `RateBand`·`SourceBand`·`AmountRow` 가 있고 지운 부품이 없는지 맞춘다.
- 이 phase 의 ADR: "결과" 절을 실제 산출물(신규·변경·삭제 파일, testID 변화)로 채우고, 결정 본문은 고치지 않는다.
- `CLAUDE.md`: 아키텍처 규칙에 한 줄 — 상세·비교 화면의 금액은 원 단위(`formatKRWFull`), 차이 표기는 `priceDiff` 단일 출처, 홈·즐겨찾기는 범위 밖(ADR-103). Hot 규칙 문장은 뜻이 그대로라 고치지 않는다.

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npm test
for f in .maestro/flows/*/*.yaml; do maestro check-syntax "$f" || exit 1; done
grep -rn "detail-section-\|detail-hero-footer\|-mult'" .maestro/flows | wc -l        # 0
grep -rn "formatRateLabel" app/ src/ | wc -l                                          # 0
grep -c "미구현 — step" docs/UI_GUIDE.md                                               # 0
git diff --stat -- data/ src/store/ src/lib/priceDiff.ts "app/(tabs)/"                # 비어 있음
```

`GroceryRow`·`HeroCard` 를 지웠다면 추가로:

```bash
grep -rn "GroceryRow\|HeroCard" app/ src/ | wc -l    # 0
```

## 주인이 확인할 화면

이 step 은 겉모습이 바뀌지 않는 것이 목표다. 한 바퀴 돌아본다:

- 홈 → 밴쿠버 비교 화면 → 월세·식비·교통·학비·비자 상세를 차례로 열고 닫기.
- 비교 탭 → 밴쿠버 vs 토론토 → 학비 상세.
- 홈·즐겨찾기 탭의 카드가 예전 표기(만원·배수) 그대로인지 — 범위 밖이라 바뀌면 안 된다.

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 화면 렌더 무변경(화면 테스트의 단정을 고치지 않고 통과), 지운 것마다 사용처 0 확인, 홈·즐겨찾기·설정·출처 화면 무변경, 문서와 코드가 어긋나지 않음.
3. `phases/detail-compare-redesign/index.json` 의 step 7 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "지운 파일·함수·토큰 목록, 지우지 못하고 남긴 것과 이유, 고친 Maestro flow, 실기 미검증 flow 목록"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- 화면의 겉모습·문구·testID 를 바꾸지 마라. 이유: step 2~6 에서 주인이 화면마다 확인을 마쳤다.
- 사용처를 확인하지 않고 지우지 마라. 이유: 홈·즐겨찾기·시트가 같은 lib 함수를 쓴다.
- 홈·즐겨찾기·설정·출처 화면과 `FavCard`·`RecentRow`·`homeTotals` 를 바꾸지 마라. 이유: 범위 밖이다.
- 화면 테스트(`app/detail/__tests__`, `app/compare/__tests__`)의 단정을 고치지 마라. 이유: "렌더 무변경" 의 증거다. 지운 부품의 테스트 파일은 함께 지운다.
- `data/cities/*.json` 을 고치지 마라. 이유: ADR-032.
