# Step 2: transport-detail

## 배경

교통 상세(`/detail/<도시>/transport`)는 아직 옛 구성이다: 제목 아래 환율 부제, 남색 hero(만원 합계 + `↑1.9×`), 이모지 타일 행 3개(정기권·1회권·택시), 점선 출처 푸터. 이 step 은 교통 상세를 **식비 상세(ADR-102)와 같은 구성**으로 바꾼다. 교통은 식비와 구조가 같아(선택 없는 항목 목록) 식비 트리를 그대로 쓸 수 있는 첫 화면이다.

다른 카테고리(월세·학비·세금·비자)와 비교 화면은 이 step 에서 바꾸지 않는다. 식비 화면도 바꾸지 않는다.

## 읽어야 할 파일

- `CLAUDE.md`
- `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`docs/adr/103-*.md`)
- `docs/UI_GUIDE.md` — "식비 상세 (ADR-102)", "상세·비교 공통 구성 (ADR-103)"
- `app/detail/[cityId]/[category].tsx` — 전체. 특히 식비 트리(`if (isFood)` 블록)와 `buildSections` 의 transport 분기
- step 1 산출물: `src/components/RateBand.tsx`, `src/components/SourceBand.tsx`, `src/lib/josa.ts`, `src/lib/sourceAgency.ts`
- `src/components/DiffRow.tsx`, `src/components/cards/DiffSummaryCard.tsx`, `src/lib/priceDiff.ts`
- `app/detail/__tests__/[category].test.tsx` — 식비 describe(새 구성 테스트의 본보기)와 교통 관련 케이스
- `.maestro/flows/05-detail/category-food.yaml`, `.maestro/GOTCHAS.md`
- `docs/TESTING.md` §9.25, §18-A.3

## 작업

### 1. 식비 트리를 "차이 목록 구성" 으로 일반화하고 교통을 태운다

화면 파일의 `isFood` 분기를 "차이 목록 구성을 쓰는 카테고리인가" 로 넓힌다(식비 + 교통). 교통용 트리를 따로 복제하지 마라 — 같은 JSX 가 두 카테고리를 그린다.

교통 화면이 보여야 하는 것(식비와 같은 규칙):

- **환율 띠** (`RateBand`, `detail-rate`). 제목 아래 부제 없음.
- **요약 카드** (`DiffSummaryCard`, `detail-hero`): 첫 줄 "밴쿠버 교통은 서울보다"(조사는 `topicParticle`), 평균이 "비슷" 이면 "밴쿠버 교통은 서울 대비". "평균 +66%", 비쌈·비슷·쌈 개수 칩, 가장 비싼/싼 항목.
- **목록** (`DiffRow`): 3행(대중교통 정기권·1회권·택시 기본요금), 차이가 큰 순서, 기준선 막대, 금액은 `formatKRWFull`. 이모지 없음. 머리 "차이가 큰 순서 / 3 항목", 축 안내 "← 서울보다 쌈 / 비쌈 →".
- **출처 띠** (`SourceBand`, `detail-sources`).
- 도시끼리 모드(ADR-089): 기준 도시 이름, 환율 두 줄, 출처 묶음 2개 — 식비와 같다.
- 광고 footer 그대로.

testID:

- 식비의 `detail-food-list`·`detail-food-axis` 는 **그대로 유지**한다. 교통은 같은 규칙으로 `detail-transport-list`·`detail-transport-axis` (즉 `detail-<category>-list`).
- 행 `detail-row-monthlyPass`·`-singleRide`·`-taxiBase` 유지, `-diff`·`-bar` 가 생긴다. `-mult` 는 없어진다.
- 옛 `detail-section-교통 수단`, `detail-hero-footer`(교통) 는 없어진다.

행 이름은 지금 문자열("대중교통 정기권" 등)을 그대로 쓴다. `DiffRow` 의 이름 열은 폭 88 고정 + `adjustsFontSizeToFit` 이라 글자가 줄어들 수 있다 — 이름을 바꾸거나 열 폭을 바꾸지 마라(식비 축 안내와 맞물린 값이다). 보기 어색하면 summary 에 적는다.

### 2. 옛 구성 트리

교통이 빠져도 옛 트리는 월세·학비·세금·비자가 계속 쓴다. 이 4개의 렌더는 **바뀌지 않아야 한다.** `buildSections` 의 transport 분기에서 `emoji` 는 교통이 더 쓰지 않지만 `Row` 타입은 그대로 둔다(정리는 step 7).

### 3. 테스트

`app/detail/__tests__/[category].test.tsx`:

- 교통의 옛 구성 케이스(hero 만원 합계, `-mult`, 섹션 testID 등)는 새 구성 단정으로 **바꾼다**. 식비·월세·학비·세금·비자 케이스는 고치지 않는다.
- 추가: 요약 카드 첫 줄·평균, 3행 원 단위 금액, 차이순 정렬, `-diff`·`-bar`, 환율 띠(부제 없음), 출처 띠 기관 이름(밴쿠버 → "트랜스링크"), 도시끼리 모드(기준 도시 이름·환율 두 줄·출처 묶음 2개), 광고 footer.

`docs/TESTING.md` §9.25 를 갱신한다.

### 4. Maestro

- 신규 `.maestro/flows/05-detail/category-transport.yaml` — `category-food.yaml` 을 본보기로: 밴쿠버 비교 → 교통 카드 → `detail-hero`, `detail-transport-list`, `detail-row-monthlyPass`, `detail-rate`, `detail-sources` 확인, "평균" 문구.
- `docs/TESTING.md` §18-A.3 인벤토리에 행 추가, `.maestro/PLAN.md` 05 배치에 한 줄.
- `maestro check-syntax` 로 문법을 확인하고, 시뮬레이터에 dev(Debug) 빌드가 떠 있으면 flow 를 실행한다. 설치본이 Release 빌드라 Metro 를 무시하는 상태면(`.maestro/GOTCHAS.md` §7) 실행하지 말고 "실기 미검증" 이라고 summary 에 적는다. **Debug 빌드를 새로 만들지 마라.**

### 5. 문서

`docs/UI_GUIDE.md` 의 교통 상세 절을 새 구성으로 고치고 "미구현 — step 2" 표기를 뗀다.

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npx jest app/detail src/components
npm test
maestro check-syntax .maestro/flows/05-detail/category-transport.yaml
grep -c "detail-food-list" "app/detail/__tests__/[category].test.tsx"   # step 전과 같은 수 (식비 단정 유지)
git diff --stat -- app/compare/ data/ src/lib/priceDiff.ts .maestro/flows/05-detail/category-food.yaml   # 비어 있음
```

## 주인이 확인할 화면

- **밴쿠버 → 교통** (홈에서 밴쿠버 → 교통 카드): 새 구성. 요약 카드 "밴쿠버 교통은 서울보다 / 평균 …", 3행 막대, 금액 원 단위, 출처 "트랜스링크 TransLink".
- **호치민 → 교통**: 환율 띠 "1,000 VND = …원", 서울보다 싼 항목의 청록 막대.
- **비교 탭 → 밴쿠버 vs 토론토 → 교통**: 기준이 밴쿠버, 출처 묶음 2개. 두 도시 모두 CAD 라 환율 한 줄.
- **밴쿠버 → 식비**: 그대로인지.
- **밴쿠버 → 월세**: 옛 구성 그대로인지(아직 안 바뀜).

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 식비 화면 불변, 월세·학비·세금·비자 옛 구성 불변, 광고 위치 불변, 토큰 외 색상값 없음, 만원 표기(`formatKRW`)가 교통 화면에 남지 않음.
3. `phases/detail-compare-redesign/index.json` 의 step 2 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "차이 목록 구성 분기 방식(어느 상수·함수가 카테고리를 가르는지), testID 규칙, 바꾼 테스트 케이스 수, Maestro 실기 실행 여부, 행 이름이 좁은 열에서 어떻게 보였는지"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- 월세·학비·세금·비자·비교 화면을 바꾸지 마라. 이유: 화면 하나가 step 하나다.
- 식비 화면의 testID·문구·배치를 바꾸지 마라. 이유: 주인이 확정한 화면이다.
- `DiffRow` 의 열 폭을 바꾸지 마라. 이유: 식비 축 안내의 `basis-[…]` 값과 맞물려 있다.
- `src/lib/priceDiff.ts` 의 규칙(±5%, 2배)을 바꾸지 마라. 이유: 차이 표기 단일 출처다.
- `data/cities/*.json` 을 고치지 마라. 이유: ADR-032.
- `GroceryRow`·`HeroCard` 를 지우지 마라. 이유: 아직 4개 카테고리와 비교 화면이 쓴다.
