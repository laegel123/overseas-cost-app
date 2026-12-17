# UI 디자인 가이드

해외 생활비 비교 앱의 시각·인터랙션 단일 출처. 픽셀 수준 명세는 `docs/design/README.md` 와 `docs/design/hifi/*.jsx` 를 1차 참조하고, 본 문서는 그 명세를 코드로 옮길 때의 규칙·우선순위·금지 사항을 정리한다.

## v1.0 구현 현황 · 스펙 편차

> **본 문서의 일부 명세는 v1.0 빌드에 미구현이거나 다르게 구현돼 있다.** 아래 표가 현재 빌드 기준 정본이며, 본문 각 섹션과 상충하면 **이 표(및 각 섹션의 `⚠ v1.0 현황` 주석)를 우선**한다. 미구현 항목은 로드맵 의도 보존을 위해 삭제하지 않고 표기만 유지한다 (ADR-066, "스펙을 구현에 맞춰 하향" 결정).
>
> `docs/PRD.md` 는 수정 금지(단일 출처)라, PRD 기반 편차(의료 카테고리·세금 해피패스·배수 "배" 표기)도 본 표에 함께 기록한다. 근거는 실제 구현 코드(E2E 인벤토리 `docs/TESTING.md §18-A`, 배치 런북 `.maestro/PLAN.md §3`).

| 영역 | 문서 명세 | v1.0 실제 구현 | 근거 |
| --- | --- | --- | --- |
| 토스트 | success/error/info 하단 토스트 (§토스트) | 토스트 없음. 화면 피드백은 설정 새로고침 rightText 상태뿐 (탭 redirect `Alert` 는 ADR-089 로 제거) | `app/(tabs)/settings.tsx` |
| 페르소나 변경 | Sheet B (라디오 + 취소/변경) (§Sheet B) | 시트 아님 — `persona-change-btn` → `setOnboarded(false)` → `/onboarding` 재진입 | `settings.tsx`, `onboarding.tsx` |
| 가정값 ❓ 시트 | Compare hero ❓ → Sheet A | 합계 카드(`compare-hero` — `DiffSummaryCard`)에 ❓ 없음. 맨 아래 footer 가 실제로 더한 항목만 적는다 — `월세·식비·교통을 더한 금액` (합계 뜻은 ADR-075 단가 합 그대로, 문구는 ADR-108) | `compare/[cityId].tsx` |
| 출처 보기 모달 | 전체화면 Sheet C (`presentation: 'modal'`) | 설정 → `/sources` → `/sources/[cityId]` **2단계 일반 push 화면** (modal 아님, ADR-071 결정 3). 비교·상세에는 출처 화면으로 가는 링크가 없다 — 비교는 출처 띠(`compare-sources`, `N개` + 갱신일), 상세는 기관 이름 출처 띠(`detail-sources` — `SourceBand`). 비활성 `출처 보기 →` 글자는 ADR-103 으로 없앴다 | `app/sources/index.tsx`, `app/sources/[cityId].tsx`, `compare/[cityId].tsx`, `detail/…/[category].tsx` |
| 개인정보 처리방침 진입 | 설정 메뉴 → **외부 링크** (GitHub Pages HTML) | 설정 → `/privacy` **인앱 화면**. 본문은 정본 `src/lib/privacyPolicy.ts` 를 렌더 (ADR-071·ADR-072). 스토어 등록용 공개 URL 은 그대로 유지 | `app/privacy.tsx`, `app/(tabs)/settings.tsx` |
| 설정 "데이터 출처 보기" 우측 수 | `"12개"` (출처 **유형** 총수 상수) | 런타임 실측 unique `(name, url)` 출처 수 — 전량 로드 시 75개, 번들 시드만 있으면 10개 (ADR-071 결정 2) | `app/(tabs)/settings.tsx`, `src/lib/sources.ts` |
| PersonaTag | subtitle `🎓 유학생 · 환율 · 기준일` | subtitle 자체가 없다 — 환율은 제목 아래 **띠**(`compare-rate`·`detail-rate`)로 가고 페르소나는 폐기(ADR-067·ADR-103) | `compare/[cityId].tsx` |
| Offline/Freshness 배지 | 오프라인·신선도 inline 배지 | 미구현 (배지 없음) | 화면 코드 전반 |
| 페르소나 mismatch 가드 | worker→tuition 등 진입 차단 뷰 | 가드 없음 — Detail 은 페르소나 무관 렌더 | `detail/…/[category].tsx` |
| 의료 카테고리 (worker) | 취업자 카드에 의료 포함 (PRD §6) | 의료 없음. worker = 월세/식비/교통/세금/비자 | `compare/[cityId].tsx` |
| 세금 해피패스 | 연봉대별 실수령 카드/상세 (§tax) | 21개 도시 모두 tax 데이터 없음 → 카드 숨김·상세 no-data | `data/all.json` |
| rent 상세 | student=share / worker=oneBed 고정 | 행 탭으로 4형태 순환 단일 선택 (ADR-060) | `detail/…/[category].tsx` |
| tuition/tax 상세 | 목록 정적 표시 | 선택 시트(preset + 직접 입력) 단일 선택 (ADR-061) | `TuitionChoiceSheet.tsx`, `TaxChoiceSheet.tsx` |
| Detail hero 라벨 | "월 임차료 (메디안)"·"연간 학비 (국제학생)" 등 | navy hero 가 없어졌다 (ADR-103 step 7). 그 자리는 살구색 요약 카드의 첫 줄 — 차이 목록은 `{도시} 식비는 {기준}보다`(`DiffSummaryCard`), 서울 기준 학비·세금·비자는 `{도시} 학비 · {고른 학교}`·`{도시} 비자 신청 수수료` 등(`AmountSummaryCard`). §상세·비교 공통 구성 | `detail/…/[category].tsx` |
| Compare hero 라벨 | "한눈에 보는 물가 비교" + "❓ 자세히" | 주황 HeroCard 가 없어졌다 (ADR-103 step 4·7). 살구색 합계 카드(`DiffSummaryCard`) 첫 줄 `{도시} 합계는 {기준}보다` + footer `월세·식비·교통을 더한 금액` (ADR-108). §비교 화면 | `compare/[cityId].tsx` |
| 홈 빈 즐겨찾기 | "관심 있는 도시를 골라보세요" | "아직 즐겨찾기가 없어요.\n도시를 탭해 ⭐ 추가해보세요" | `(tabs)/index.tsx` |
| 비교 도시끼리 모드 | (디자인 없음 — 서울 vs X 전제) | `?base=<id>` 면 제목(`{기준} vs {대상}`)·합계 카드(`{대상} 합계는 {기준}보다`, 금액 줄)·항목 줄의 왼쪽 금액 라벨이 **기준 도시** 한글명. 환율 띠(`compare-rate`)는 두 도시 통화를 기준→대상 순으로 한 줄씩(`1 CAD = 980원` / `1 JPY = 9원`, 같은 통화면 한 번, KRW 생략). TopBar 즐겨찾기 별 **없음**, 최근 목록에 쌓이지 않음, 줄 탭은 `?base=` 를 물고 상세로, 출처 띠(`compare-sources`) 개수는 양쪽 합, "기타 알아보기" 줄은 두 도시 금액을 도시 이름과 함께(ADR-108 — 포함 토글 없음), 한쪽 결측은 `—` + 차이·막대 없음 + 합계에서 양쪽 모두 제외, 합계 카드 footer 에도 그 항목을 적지 않는다 (ADR-089·ADR-108) | `compare/[cityId].tsx` |
| 상세 도시끼리 모드 | (디자인 없음 — 서울 vs X 전제) | `?base=<id>` 면 왼쪽이 기준 도시. 학비·세금은 도시마다 선택 줄 1개(`detail-picker-city-<id>`, `바꾸기 ›`), 출처는 도시별 2묶음, 한쪽 결측은 `—` (ADR-089) | `detail/…/[category].tsx` |
| 비교 탭 | (디자인 없음 — 원래 라우팅 단축) | 선택 화면 — H1 `도시끼리 비교` + 좌/우 선택 칸(`기준 도시` / `비교 도시`, 비면 `도시 선택`) + `vs` + `비교하기` 버튼. 칸 탭 → 도시 목록 `BottomSheet`(21개, 한글 가나다순, 반대편 칸 도시는 비활성). 광고 없음 (ADR-089) | `(tabs)/compare.tsx` |
| 즐겨찾기 탭 | (디자인 없음) | 목록 화면 — H1 `즐겨찾기` + `RecentRow` 세로 목록, 0개면 "아직 즐겨찾기가 없어요.\n비교 화면에서 ⭐ 를 눌러 추가해보세요" + `도시 둘러보기` CTA (ADR-084) | `(tabs)/favorites.tsx` |
| 홈 최근 0개 | 섹션 미표시 | "최근 본 도시가 없어요" 빈 상태 표시 | `(tabs)/index.tsx` |
| 홈 검색 0건 | "'○○'에 해당하는 도시가 없어요…" | "검색 결과가 없어요" | `(tabs)/index.tsx` |
| 홈 "전체 보기" | 즐겨찾기 우측 "전체 보기" (시각만) | 미구현 (렌더 안 함) | `(tabs)/index.tsx` |
| 검색 debounce | 300ms debounce | debounce 없음 (입력 즉시 필터) | `(tabs)/index.tsx` |
| 설정 unknown 라벨 | "미선택" | "아직 모름 모드" (`PERSONA_LABEL.unknown`) | `src/lib/persona.ts` |
| 배수 단위 | PRD 산문 "↑1.9배" | 화면 표기 "↑1.9×" (구현 = UI_GUIDE) | `src/lib/format.ts` |
| 광고 배너 | 디자인 원본 없음 | 홈·비교·상세 하단 anchored adaptive 배너, 로드 전 0 높이, 탭바 인접 border-t (ADR-077) | `AdBanner.native.tsx`, `Screen.tsx` footer |
| 상세 5개(월세·교통·학비·세금·비자)·비교 화면 표기 | 원 단위 금액 + 퍼센트 차이 + 환율·출처 띠 (§상세·비교 공통 구성, ADR-103) | **구현 완료** — 교통(step 2)·월세(step 3)·학비·세금(step 5)·비자(step 6) 상세와 **비교 화면(step 4)** 이 모두 새 구성이고, step 7 에서 옛 부품(`HeroCard`·`GroceryRow`)·`computeBarPcts`·hero 전용 토큰까지 지웠다. 옛 구성(만원 표기·배수 `↑1.9×`·이모지 타일·제목 아래 환율 부제·"출처 N개" 푸터)을 쓰는 화면은 없다 | `detail/…/[category].tsx` (`AMOUNT_LIST_CATEGORIES`), `compare/[cityId].tsx`, `phases/detail-compare-redesign/` |
| 홈·즐겨찾기 카드 표기 | — | **범위 밖이라 옛 표기 그대로다** (ADR-103): `FavCard`·`RecentRow` 와 홈 합계(`homeTotals`)·세금 선택 시트는 **만원 표기(`formatKRW`)와 배수(`↑1.9×`·`getMultColor`)** 를 계속 쓴다. 원 단위·퍼센트는 상세·비교 화면만의 규칙이다 | `(tabs)/index.tsx`, `FavCard.tsx`, `RecentRow.tsx`, `TaxChoiceSheet.tsx` |

## 디자인 원칙

1. **도구다, 마케팅 사이트가 아니다.** 매일 쓰는 가계부처럼 정보 위계가 명확하고, 장식이 적어야 한다. 데이터를 가리는 모든 요소는 제거.
2. **한국 사용자가 1차.** 한국어 단위(만/천), 한국식 가격 감각(예: 셰어 vs 원룸), 한국어 폰트 가독성을 영어보다 우선한다.
3. **숫자 → 인사이트.** 모든 카드의 결론은 한 줄(배수 + 차액). 사용자가 30초 안에 "이 도시는 1.9배 비싸다" 를 체감해야 한다.
4. **색상에만 의존하지 않는다.** 배수는 항상 화살표(↑/↓) + 숫자 + 색 3중. 색맹·색약 사용자도 동일한 정보를 얻는다.
5. **출처를 숨기지 않는다.** 모든 비교 화면 푸터에 출처 + 갱신일을 노출. "출처 보기" 링크는 항상 도달 가능.

## AI 슬롭 안티패턴 — 하지 마라

| 금지 사항                                        | 이유                                                            |
| ------------------------------------------------ | --------------------------------------------------------------- |
| backdrop-filter: blur() / glass morphism         | AI 템플릿의 가장 흔한 징후. RN 에서도 BlurView 남발 금지.       |
| gradient text (배경 그라데이션 텍스트)           | AI SaaS 랜딩 1번 특징. 본문에 절대 사용 금지.                   |
| "Powered by AI" 배지·문구                        | 기능이 아니라 장식. 사용자에게 가치 없음.                       |
| box-shadow 글로우 애니메이션                     | 네온 글로우 = AI 슬롭. shadow 는 토큰화된 정적 값만.            |
| 보라/인디고 브랜드 색상                          | "AI = 보라색" 클리셰. 우리 팔레트는 orange + navy.              |
| 모든 카드에 동일한 rounded-3xl                   | 라운드는 위계별 다르다 (chip 999, button 14, card 18, hero 22). |
| 배경 gradient orb (blur-3xl 원형)                | 모든 AI 랜딩에 있는 장식. 본 앱에는 등장 안 함.                 |
| 무의미한 마이크로 인터랙션 (spinning, breathing) | 인터랙션은 사용자 액션의 피드백일 때만. 자기 목적 금지.         |

## 색상 토큰

`docs/design/README.md` §Design Tokens 와 1:1 일치. 변경 시 ADR 필요.

```
--orange:        #FC6011   /* primary CTA, hot threshold */
--orange-deep:   #BF3F0A   /* 살구(orange-soft) 바탕 위 '비쌈' 글자·별 (ADR-106, 대비 4.56:1) */
--orange-soft:   #FFE9DC   /* hot icon container bg, 강조 카드 바탕 (ADR-106) */
--orange-tint:   #FFF4ED   /* primary persona card bg */
--apricot:       #F5A97A   /* 금액 크기 막대 (ADR-106) */
--yellow:        #FFC107   /* favorite star fill (ADR-083) */
--blue:          #1B63D8   /* 기준 도시보다 쌈 — 글자·막대 (ADR-102, 색은 ADR-106 — 청록에서 파랑으로) */
--navy:          #11263C   /* primary text (바탕으로 쓰지 않는다 — ADR-106) */
--gray:          #52616B   /* secondary text */
--gray-2:        #8A98A0   /* tertiary text, captions, inactive icons */
--light:         #F0F5F9   /* light surface (search bar, icon container) */
--light-2:       #F7FAFC   /* alt light surface */
--selected:      #C2DAFB   /* 목록에서 고른 줄의 바탕 — 연한 파랑 (ADR-107) */
--selected-gray:   #4A5963 /* 고른 줄 위 작은 회색 글자 (ADR-107, 대비 5.07:1) */
--selected-orange: #A83406 /* 고른 줄 위 '비쌈' 글자 (ADR-107, 대비 4.66:1) */
--selected-blue:   #124AA8 /* 고른 줄 위 '쌈' 글자 (ADR-107, 대비 5.72:1) */
--white:         #FFFFFF
--line:          #E4ECF2   /* card borders, dividers */
```

### 시맨틱 매핑

| 의미                   | 토큰   |
| ---------------------- | ------ |
| 비쌈(hot) / 강조 / CTA | orange |
| 본문 텍스트            | navy   |
| 보조 텍스트            | gray   |
| 캡션·비활성            | gray-2 |
| 카드 표면              | white  |
| 강조 카드 표면 (ADR-106) | orange-soft (글자 navy, 비쌈 orange-deep, 쌈 blue) |
| 입력·검색 표면         | light  |
| 분리선·외곽선          | line   |

**금지**: 순수 검정(`#000`)·순수 흰색만으로 본문 구성 금지. 토큰 외 임의 hex 금지.

## 그림자 토큰

```
--shadow-card:        0 8px 24px  rgba(17,38,60,0.06)
--shadow-deep:        0 20px 50px rgba(17,38,60,0.10)
--shadow-orange-cta:  0 6px 16px  rgba(252,96,17,0.25)
--shadow-orange-hero: 0 12px 32px rgba(252,96,17,0.25)
```

살구 요약 카드는 `--shadow-card` 를 쓴다 (`--shadow-navy-card` 는 ADR-106 으로 삭제).

RN 에서는 `Platform.select` 로 iOS shadow / Android elevation 모두 처리하되 토큰 값은 동일.

## 타이포그래피

폰트: **Manrope**(헤더·숫자), **Mulish**(본문), **Pretendard**(한국어 fallback).

| 스타일     | 사양                                          | 컴포넌트      |
| ---------- | --------------------------------------------- | ------------- |
| display    | Manrope 800 / 30 / 1.1 / -0.02em              | `<Display>`   |
| h1         | Manrope 800 / 24 / -0.02em                    | `<H1>`        |
| h2         | Manrope 700 / 18 / -0.01em                    | `<H2>`        |
| h3         | Manrope 700 / 14                              | `<H3>`        |
| body       | Mulish 400 / 14 / 1.4                         | `<Body>`      |
| small      | Mulish 400 / 12 / gray                        | `<Small>`     |
| tiny       | Mulish 400 / 11 / gray-2                      | `<Tiny>`      |
| mono-label | Manrope 600 / 10 / uppercase / 0.1em / gray-2 | `<MonoLabel>` |

**금지**: Text 컴포넌트에 inline `fontFamily` 직접 지정 금지. 항상 위 8개 컴포넌트 중 하나 사용.

한국어 fallback 자동 적용: 폰트 패밀리 정의에 `Manrope, Pretendard, "Apple SD Gothic Neo", system-ui` 식 fallback chain 포함.

## 간격·라운드

```
section gap (vertical):    14~18px
phone padding (horizontal): 16~22px
card internal padding:     12~18px

border-radius
  chip / pill:    999
  button:         14
  card / icon-md: 16~18
  hero card:      20~22
  small icon:     10~12
```

## 컴포넌트 사양

### Hero card (삭제됨 — ADR-103, detail-compare-redesign step 7)

오렌지(Compare) / 네이비(Detail) 두 variant 의 hero 카드. 듀얼 막대 + 가운데 배수 + footer 구성이었다.
비교 화면 합계 카드가 `DiffSummaryCard`(step 4) 로, 마지막 호출처였던 비자 상세가
`AmountSummaryCard`(step 6) 로 옮겨가 호출처가 0 이 되어 `src/components/cards/HeroCard.tsx` 와
전용 토큰(`HERO_SEOUL_BAR_OPACITY`·`HERO_FOOTER_OPACITY`)을 지웠다.
지금 사양은 §상세·비교 공통 구성 의 §비교 화면 · §요약 카드 다.

### ComparePair · CompareExtraRow (Compare 목록의 줄 — ADR-108)

> **ADR-108 로 교체됐다** — 항목 카드 6개·합산 포함 스위치·"제외됨" 배지·흐림 처리가 사라지고, 월세·식비·교통은 한 목록의 줄(`ComparePair`), 학비·세금·비자은 "기타 알아보기" 목록의 줄(`CompareExtraRow`)이 됐다. 아래는 지금 빌드의 사실이다.

```
                       ← 쌈        비쌈 →
┌────────────────────────────────────────────┐
│ [아이콘] 월세                 ┃━━━━  3,937,504원 │
│         서울 1,041,667원      ┃          3.8배 │
├────────────────────────────────────────────┤
│ [아이콘] 식비  …                              │
└────────────────────────────────────────────┘
기타 알아보기
┌────────────────────────────────────────────┐
│ [아이콘] 학비                    7,178,776원  › │
│                                        월     │
└────────────────────────────────────────────┘
```

**ComparePair (월세·식비·교통)**

- 목록 카드: radius 16, white bg, 1px line border, 줄 사이 1px line. 줄 padding 12, 열 간격 8.
- **열**: 32×32 아이콘 박스(hot 시 `#FFE9DC` + orange icon, 정상은 `#F0F5F9` + navy icon) / 이름(14 Manrope 700) + 그 아래 `{기준} 776,667원`(Tiny, 고정 폭 88) / 기준선 막대(`DiffBar` — `DiffRow` 와 **같은 조각**, 비쌈 오른쪽 orange·쌈 왼쪽 blue·비슷 기준선 위 회색) / 대상 도시 금액(Small 800, 고정 폭 72) + 차이 표기(`+66%`/`−46%`/`비슷`/`2.1배`). 금액은 전부 `formatKRWFull`.
  바깥 열이 고정 폭이라 **세 줄의 기준선이 같은 x 에서 만난다**. 글자는 한 줄 + `adjustsFontSizeToFit` — 긴 도시명(샌프란시스코)·큰 금액도 잘리지 않고 줄어서 들어간다.
- **축 안내 줄** (`compare-axis` — `DiffAxis`): 목록 위, 막대 열과 같은 폭에 `← 쌈`·`비쌈 →`. 상세의 축 안내 줄과 같은 부품이고 양옆 빈 칸만 다르다(`w-[136px]`·`w-[80px]` = 아이콘 32 + 8 + 이름 88 + 8, 금액 72 + 8).
- **막대 끝이 뜻하는 차이** = **이 세 줄의** 최대 차이를 50~100% 로 자른 값(`summarizePriceDiffs` 의 `barScalePct` — 2배를 넘는 줄은 끝까지 차고 숫자로 구분). 학비·세금·비자는 기준에 넣지 않는다.
- **Hot rule**: 아이콘 박스 tint 는 호출부의 `isHot(배수)` 판정(`hot` prop)이다. 차이 표기가 `N.N배` 인 줄과 **같은 조건**이라 둘이 어긋나지 않는다 (화면 테스트가 고정).
- **결측**(한쪽만 값 없음): 그쪽 금액 `—`, 차이 표기·막대 없음, 합계에서 양쪽 모두 제외. 0원으로 표시하지 않는다.
- **접근성**: 줄 = 하나의 `button` 요소 — 탭하면 Detail 진입. `accessibilityLabel` = `이름, 기준 도시 금액, 대상 도시 금액, 차이` (예: `월세, 서울 1,041,667원, 뉴욕 3,937,504원, 3.8배`).

**CompareExtraRow (학비·세금·비자 — "기타 알아보기")**

- 합계에 더하지 않고 **금액만** 낸다. 막대·퍼센트 차이·아이콘 tint·"서울 기준 0원" 글자가 없다. 오른쪽 끝 꺾쇠(`chev-right` 16, gray-2), 누르면 Detail.
- **서울 기준 모드**(금액 1개): 아이콘 / 이름 / 오른쪽 정렬 금액(Small 800) + 그 아래 기간 글자(Tiny — 학비 `1년`(ADR-109), 세금 `월`, 비자 `1회`) / 꺾쇠. 도시 이름은 줄에 적지 않는다.
- **도시끼리 모드**(금액 2개): 기간 글자를 이름 **아래**로 옮기고, 오른쪽에 줄마다 `도시 이름(Tiny) + 금액(Small 800)` 을 오른쪽 정렬(기준 → 대상 순). 좁은 화면·긴 도시 이름에서는 **도시 이름이 `…` 로 줄고 금액은 줄지 않는다**. 값이 없는 도시는 `—`.
- 값이 없는 항목은 줄을 그리지 않는다(서울 모드: 대상 도시에 값 없음 / 도시끼리: 양쪽 모두 없음). 줄이 하나도 없으면 "기타 알아보기" 제목도 없다.
- **접근성**: 줄 = 하나의 `button`. `accessibilityLabel` = `이름, 기간, 도시 금액…` (예: `비자, 1회, 뉴욕 255,006원` / `학비, 1년, 밴쿠버 16,595,472원, 도쿄 값 없음`).

### GroceryRow (삭제됨 — ADR-103, detail-compare-redesign step 7)

36×36 이모지 박스 + 품목명 + `1.2만 → 2.2만` + 우측 배수로 된 Detail 항목 행이었다.
범위 안 상세 6개가 `DiffRow`(식비 ADR-102 · 교통 step 2 · 월세 step 3)·`AmountRow`(학비·세금 step 5 ·
비자 step 6) 로 모두 옮겨가 호출처가 0 이 되어 `src/components/GroceryRow.tsx` 를 지웠다.

### 식비 상세 (ADR-102)

위에서 아래로: 제목(부제 없음) → 환율 띠 → 요약 카드 → 차이순 목록 → 출처 띠. 금액은 전부 원 단위.
아래 부품은 교통·월세 상세와 **공용**이다 (ADR-103 step 2·3 — 같은 JSX).

- **InfoBand** — `bg-light` 띠, 왼쪽 흰 태그("환율"·"출처"). 환율: `1 CAD = ` + 원화 금액만 굵게, 오른쪽 끝 "11월 8일 기준".
  1원 미만 통화는 단위를 키운다(`1,000 VND = 53원`). 출처: 짧은 기관 이름 한 줄("**캐나다 통계청** Statistics Canada" —
  한글 굵게 + 영문 옅게, 넘치면 말줄임) + 아래 줄 "11월 8일 갱신". 표 번호·추정치 안내는 내지 않는다. `›` 없음(여는 동작 없음).
- **DiffSummaryCard** — 살구색(`bg-orange-soft`, 글자 navy — ADR-106). "{도시} 식비는 {기준}보다" / "평균 +24%" (비쌈 orange-deep·쌈 blue·비슷 navy) /
  가장 비싼 항목·가장 싼 항목 (비쌈·비슷·쌈 개수 칩은 2026-12-14 에 없앴다). 선택 prop 으로 앞말(`lead`)·금액 줄(`lines`)·
  맨 아래 한 줄(`footer`)을 넣고 뺀다 — 월세 상세와 비교 화면 합계 카드가 쓴다.
- **DiffRow** — 이름 + "{기준} 10,000원" / 기준선 막대(비쌈 오른쪽 orange, 쌈 왼쪽 blue, 비슷 회색 표시) / 도시 가격 굵게 + 차이.
  막대 끝 = 화면의 최대 차이를 50~100% 로 자른 값(차이가 모두 작으면 막대가 끝까지 차지 않고, 2배를 넘는 항목은 모두 끝까지 차며 숫자로 구분 — ADR-103). 목록 위 축 안내 — 막대 열 폭에 맞춰 왼쪽 끝 "← 쌈"(파랑), 오른쪽 끝 "비쌈 →"(주황). 화살표는 글꼴 글자(`←`·`→`)가 아니라 선 아이콘이다 — `Icon` `arrow-left`·`arrow-right`(촉이 작고 몸통이 긴 모양 — 주인이 후보 넷 중에서 골랐다), 크기 14, 선 굵기 2.4, 글자와 같은 색, 글자와 간격 3. 아이콘 상자 안쪽 여백만큼 줄을 양옆으로 1 밀어 화살촉을 막대 열 끝에 맞추고, 한글 글자가 줄 가운데보다 위에 앉아 화살표를 1 올려 세로 가운데를 맞춘다. 글꼴 화살표는 얇고 촉이 작고 글자 높이와 어긋나 보여 2026-12-14 에 바꿨다. 아이콘은 꾸밈이라 화면 읽기에서 건너뛴다. 기준 도시 이름은 화면에 쓰지 않고 화면 읽기용 라벨("막대가 왼쪽이면 {기준}보다 쌈, 오른쪽이면 비쌈")에만 둔다. 차이순 목록(식비·교통)과 도시끼리 비자는 **목록 제목이 없고**("차이가 큰 순서" 글자는 2026-12-14 에 없앴다 — 정렬은 그대로) 항목 개수 "N 항목"도 적지 않는다(축 안내 줄 오른쪽에 있었으나 2026-12-14 에 없앴다. 금액 열 위 칸은 비워 두어 축 안내가 막대 열에 맞은 채로 있다).
- **차이 표기** — `+66%` / `−46%` / ±5% 안 "비슷" / 2배 이상 "2.1배" (`src/lib/priceDiff.ts`).

### 상세·비교 공통 구성 (ADR-103)

> 위 §식비 상세 의 규칙을 **월세·교통·학비·세금·비자 상세 + 비교 화면**(`app/compare/[cityId].tsx`)으로 넓힌 사양.
> 홈·즐겨찾기·설정·출처·개인정보 화면은 **범위 밖** — 만원 표기(`formatKRW`)·배수(`↑1.9×`) 그대로다. 금액을 내지 않는
> 비교 탭(`app/(tabs)/compare.tsx`)은 해당 없다. 화면당 step 하나로 바꿨고 **step 6 으로 범위 안 6개 화면이 모두 새 구성이다**
> (교통 step 2 · 월세 step 3 · 비교 화면 step 4 · 학비·세금 step 5 · 비자 step 6).
> 상세 화면이 가진 구성은 **둘**뿐이다 — **금액 크기 목록**(서울 값이 0원이라 견줄 수 없는 화면: 학비·세금·비자의 **서울 기준 모드**)은
> 화면 파일의 `AMOUNT_LIST_CATEGORIES` 가 단일 출처이고, **나머지 전부가 차이 목록**이다 (`isDiffList = !isAmountList`).
> 차이 목록 가운데 **고르는 목록**(줄을 눌러 비교 기준을 바꾸는 화면)은 `PICK_LIST_CATEGORIES` 가 단일 출처다 (월세).

**공통 규칙** (범위 안 모든 화면)

- **금액은 전부 원 단위** — `formatKRWFull` ("1,850,000원"). 월세·학비처럼 큰 금액도 줄이지 않는다. 범위 안에서
  `formatKRW`(만원 표기)를 쓰지 않는다.
- **차이 표기** — `src/lib/priceDiff.ts` 단일 출처. `+66%`(주황) / `−46%`(파랑, U+2212) / 반올림 ±5% 안은 "비슷"(회색) /
  2배 이상은 `2.1배`(`isHot` 판정). 막대 방향 + 부호·숫자 + 색 3중 표기이고, 새 규칙을 만들지 않는다.
- **띠** — 제목 아래 환율 부제를 없애고 `InfoBand` 로 옮긴다. 환율 띠는 `1 CAD = **962원**` + 오른쪽 끝 "11월 8일 기준",
  1원 미만 통화는 기준 단위를 키운다(`scaleRateUnit` — `1,000 VND = 53원`). **환율 띠는 범위 안 모든 화면**(비교 화면
  포함)이 쓴다. **출처 띠는 상세 5개**만 — 짧은 기관 이름 한 줄(`src/lib/sourceAgency.ts`, 띠 폭을 넘으면 `…` 로 자르지 않고 다음 줄로 넘긴다 — 학비의 학교 이름 나열) + "11월 8일 갱신", 표 번호·
  라이선스 머리말·추정치 안내는 내지 않고 `›` 도 없다. 비교 화면의 점선 출처 줄은 `출처 | N개 · 11월 8일 갱신` 띠로 바꾸고
  비활성 `출처 보기 →` 글자는 없앤다(기관 이름은 나열하지 않는다).
- **이모지 타일 없음** — 36×36 이모지 박스(`GroceryRow`)를 쓰지 않는다.
- **도시끼리 모드 (`?base=<id>`, ADR-089)** 도 같은 구성. "서울" 자리에 기준 도시 한글명, 환율 띠에 두 통화가 줄을 나눠,
  출처 띠는 도시별 묶음 2개(`detail-sources-city-<도시 id>`) — 두 도시의 기관이 완전히 같으면 도시 이름 없이 한 번만
  (서울 모드와 같은 모양, `detail-source-<n>`). **한쪽만 결측이면 `—` + 차이·막대 없음 + 평균·합계에서
  제외**하고 0원으로 표시하지 않는다.
- **조사(은/는)** — 요약 카드 첫 줄의 조사는 카테고리 라벨의 받침으로 고른다: `교통`·`세금` → **은**,
  `월세`·`식비`·`학비`·`비자` → **는**. ADR-102 는 받침 없는 "식비" 전용으로 `는` 을 박아 두었으므로, 넓힐 때 라벨별 조사를
  한 자리에서 정한다(`CATEGORY_LABEL` 과 같은 자리). 평균이 "비슷" 이면 `{기준} 대비` 로 바꾸는 규칙은 식비와 같다.

#### 🚇 transport (교통) 상세

식비와 **같은 JSX** 가 그린다 (차이 목록 구성을 쓰는 카테고리를 한 트리가 그리고, 복제하지 않는다): 제목(부제 없음) → 환율 띠 → `DiffSummaryCard`(평균 차이) → 차이순 한 목록(`DiffRow`, 기준선 막대) → 출처 띠 → 광고 footer.

- 목록은 3행(대중교통 정기권 / 1회권 / 택시 기본요금)이고 묶음 라벨이 없다. 행 이름은 `TRANSPORT_ROWS` 의 문자열 그대로이고
  `DiffRow` 의 이름 열(88 고정 + `adjustsFontSizeToFit`)에서 긴 이름("대중교통 정기권")은 글자가 줄어 들어간다.
- 요약 카드 첫 줄은 `{도시} 교통은 {기준}보다` (조사는 `topicParticle` — `교통`은 받침이 있어 `은`), "가장 비싼 항목·가장 싼
  항목" 줄은 식비와 같은 조건(`'up'`·`'down'` 항목이 있을 때만).
- testID: `detail-transport-list` / `detail-transport-axis` (즉 `detail-<카테고리>-list`), 행은 `detail-row-monthlyPass`·
  `-singleRide`·`-taxiBase` + `-diff`·`-bar`. 옛 `detail-section-교통 수단`·`detail-hero-footer`·`-mult` 는 없어졌다.

#### 🏠 rent (월세) 상세

식비·교통과 **같은 JSX** 가 그린다 (차이 목록 구성). 다른 점은 **고르는 목록**(`PICK_LIST_CATEGORIES`)
이라는 것뿐이다 — 눌러서 주거 형태를 고르는 동작(ADR-060 — 전역 단일 선택 `useRentChoiceStore`, 결측은 `resolveRentChoice`
fallback, 선택 기준은 **대상 도시**)을 그대로 유지한다.

- **요약 카드는 "평균" 이 아니라 고른 형태 하나의 차이**다 — 한 사람이 4형태를 동시에 거주하지 않는다(ADR-060).
  첫 줄은 `{도시} 셰어하우스 월세는 {기준}보다`(고른 형태를 `월세` 앞 수식어로 둬 조사가 흔들리지 않게 한다 — `topicParticle` 은
  라벨 `월세` 로 고른다), 큰 글자는 그 형태의 차이(`2.1배`·`+66%`, 앞말 `평균` 없음 = `DiffSummaryCard` 의 `lead` 미지정),
  그 아래 두 도시의 금액 두 줄(`{기준} 776,667원` / `{도시} 1,605,578원` — `lines`). "가장 비싼/싼 항목" 줄(`null`)은
  그리지 않는다.
- **목록은 4개 형태를 모두** 기준선 막대로 보여 주고(셰어하우스 / 원룸·스튜디오 / 1베드룸 / 2베드룸), **고른 줄을 표시**한다.
  줄을 누르면 그 형태가 선택된다(종전의 행 탭 순환 자리). **순서는 고정**(셰어하우스 → 2베드룸, 차이순 아님 — 주인 결정),
  막대 기준은 공통 규칙 그대로(막대 끝 = 4개의 최대 차이를 50~100% 로 자른 값 — `summarizePriceDiffs` 의 `barScalePct`).
- 목록 머리는 `주거 형태` + 오른쪽 `눌러서 선택` (식비·교통은 목록 머리가 없다).
- **고른 줄 표식은 배경 하나다 (ADR-107)** — `bg-selected`(`#C2DAFB`, 연한 파랑). 이름 앞 `✓` 는 없고 이름은 다른 줄과 같은
  위치에서 시작한다. 화면 읽기에는 `accessibilityState.selected` 가 전한다(필수). 진한 배경 위에서 작은 글자가
  흐려지지 않게(4.5:1 이상) 고른 줄만 기준 도시 금액·"비슷" `gray-2` → `selected-gray`, "비쌈" 글자 `orange` →
  `selected-orange`, "쌈" 글자 `blue` → `selected-blue` 다. 막대 색과 기준선은 그대로다.
  행 전체를 주황(`bg-orange`, 옛 `GroceryRow` 의 selected)으로 칠하지 않는다 — 주황 막대가 묻힌다.
  **같은 규칙이 앱의 "하나를 고르는 목록" 전부에 적용된다** — 학비·세금 상세 목록, 학교·연봉 선택 창, 비교 탭의
  도시 선택 창(선택 창의 고른 줄은 `bg-selected` + 남색 글자 + 보조 글자 `selected-gray`, "직접 입력" 줄도
  `accessibilityState.selected` 를 갖는다). 권역 버튼·하단 탭·도시 칸·스위치·별은 대상이 아니다.
- 데이터 규칙은 종전 그대로: 서울 모드는 한쪽이라도 값이 없는 형태의 줄을 생략하고, 도시끼리 모드는 `—` + 차이·막대 없음
  (고른 형태가 그런 줄이면 요약 카드의 큰 글자와 그쪽 금액 줄도 `—`). 줄이 하나도 없으면 "주거 데이터가 아직 준비되지
  않았어요." 빈 상태. 미국 도시의 `rent.censusMedian` 은 화면에 내지 않는다.
- testID: `detail-rent-list` / `detail-rent-axis`, 줄은 `detail-row-share`·`-studio`·`-oneBed`·`-twoBed` + `-diff`·`-bar`,
  요약 카드 금액 줄은 `detail-hero-line-0`·`-1` (`-check` 는 ADR-107 로 없어졌다). 옛 `detail-section-주거 형태`·`detail-hero-footer`·`-mult` 는 없어졌다.

#### 비교 화면 (`app/compare/[cityId].tsx`)

위에서 아래로: 제목(부제 없음) → 환율 띠 → 살구색 합계 카드 → 축 안내 줄 + 항목 목록(월세·식비·교통) → "기타 알아보기" 목록(학비·세금·비자) → 출처 띠 → 광고 footer (ADR-108).

- **환율 띠** (`compare-rate`) — 공통 규칙 그대로. 서울 모드는 대상 도시 통화 한 줄, 도시끼리 모드는 두 통화가 줄을 나눈다.
- **합계 카드** (`compare-hero`) 는 **살구색** `DiffSummaryCard`(주인 결정 2026-12-11 — 주황 `HeroCard` 를 쓰지 않는다, 바탕색은 ADR-106):
  첫 줄 `{도시} 합계는 {기준}보다`(차이가 "비슷" 이면 `{기준} 대비`), 큰 글자는 **합계끼리의 차이**(앞말 `평균` 없음 —
  평균이 아니다), 금액 3줄(`compare-hero-line-0/1/2` — 기준 합계 / 대상 합계 / 차이, 음수는 U+2212), 구분선 아래
  `compare-hero-footer` 에 `월세·식비·교통을 더한 금액`(ADR-108 — 실제로 더한 항목만 적는다. 도시끼리 모드에서 한쪽 결측으로 빠진 항목이 있으면 `식비·교통을 더한 금액`). 개수 칩과 가장 비싼/싼 항목 줄은 그리지 않는다.
  - **합계는 언제나 월세 + 식비 + 교통**이다 (ADR-108 — 포함 토글 없음, 전에 토글을 바꿔 둔 기기도 같다).
    더할 수 있는 항목이 하나도 없으면(데이터상 생기지 않는다) 큰 글자가 `—`, 금액 0원, footer `더한 항목 없음`.
  - 합계의 뜻은 ADR-075 그대로 — 항목의 **단가 합**이다. "월 생활비"·`/월` 처럼 월 지출로 읽히는 말을 쓰지 않는다.
- **항목 목록** (`compare-main-list` — 줄 `compare-pair-rent`·`-food`·`-transport`) 과 **"기타 알아보기"**
  (`compare-extra-list` — 줄 `compare-pair-tuition`·`-tax`·`-visa`) 사양은 §ComparePair · CompareExtraRow.
  막대 기준은 항목 목록 세 줄의 최대 차이를 50~100% 로 자른 값이다.
- **출처 띠** (`compare-sources`) — `출처 | N개` + 오른쪽 끝 `11월 8일 갱신`. 점선 줄과 눌러도 동작이 없던
  `출처 보기 →` 글자는 없앴다(주인 결정 2026-12-11). **기관 이름은 나열하지 않는다** — 6개 카테고리 × 두 도시라
  띠가 길어진다(기관은 상세의 출처 띠가 보여 준다). 개수 계산은 종전 그대로(도시끼리 모드는 양쪽 합).
- **그대로 두는 것**: 줄을 눌러 `?base=` 를 물고 상세로 가는 이동, 카테고리 값 계산(`getValue`), 즐겨찾기 별·최근 기록,
  광고 footer(ADR-077).
- **없앤 것 (ADR-108)**: 포함/제외 토글(Switch + "제외됨" 배지 + opacity — ADR-062), 서울 0원 카드의 "서울 기준 0원" 글자.
- 비교 화면의 식비 카드는 "월 추정"(외식 20일 + 장보기 4회 휴리스틱)이라 식비 상세의 "평균 차이" 와 숫자가 다르다 —
  계산은 이 phase 에서 바꾸지 않았다 (ADR-103 알려진 한계, ADR-075 가 남긴 v1.x 과제).

#### 🎓 tuition (학비) · 💼 tax (세금) 상세

두 모드의 구성이 **다르다** — 서울 학비·세금이 정책상 0원이라 서울 기준 모드에서는 퍼센트의 기준이 없기 때문이다.
갈림은 화면 파일의 `AMOUNT_LIST_CATEGORIES`(`tuition`·`tax`) 한 곳이고, 서울 모드만 그 분기를 탄다.

- **서울 기준 모드 — 서울과 견주지 않는다** (주인 결정, 2026-12-11). 제목(부제 없음) → 환율 띠(`detail-rate`) →
  살구색 **`AmountSummaryCard`**(`detail-hero`) → 금액 크기 목록(**`AmountRow`**, `detail-tuition-list`/`detail-tax-list`)
  → 출처 띠(`detail-sources`) → 광고 footer. **퍼센트 차이·기준선 막대·축 안내 줄·"서울 …원" 줄이 없다**
  (`detail-row-…-diff`·`detail-<카테고리>-axis` 가 생기지 않는다).
  - **요약 카드**: 첫 줄 `{도시} 학비 · {고른 학교}`(직접 입력이면 `… · 직접 입력`, 세금은 `… 세금 · 연봉 8,000만원`),
    큰 글자 `1년 43,290,000원`(`detail-hero-amount` — 학비는 1년 금액, ADR-109. 세금은 `월 …원` + 작은 줄
    `연 …원`, `detail-hero-note`). 학비는 작은 줄이 없다 — 금액을 되풀이하지 않고, `서울 기준은 0원으로 봅니다`
    안내는 2026-12-14 에 학비·세금·비자 모두에서 없앴다 (줄을 그리지 않아 빈 여백도 없다). 차이·평균·개수 칩·극값 줄은 없다. 고른 값이 하나도 없으면(데이터도 직접 입력도 없음)
    카드 자체를 그리지 않는다 — 할 말이 없다.
  - **목록**: 머리는 `학교별 1년 학비`(세금은 `연봉별 월 세금 (대략)`)뿐이다 — 오른쪽 개수 글자 `{n}곳`·`{n}개` 는 2026-12-14 에 없앴다. 줄은
    **금액이 큰 순서**다 (학비는 1년 금액, 세금은 월 금액). 막대는 **금액 크기** — 왼쪽 끝에서 시작하고 그 화면의 **최대 금액이 가득 찬 길이**이며
    (`barRatio = 금액 ÷ 최대 금액`, 직접 입력 값도 기준에 넣는다) 색은 **진한 살구**(`bg-apricot`, 트랙 `bg-line` — ADR-106)다.
    주황·파랑은 "기준보다 비쌈/쌈" 의 뜻이라(§DiffRow) 비교가 없는 막대에 쓰지 않는다. 오른쪽은 금액(굵게,
    `formatKRWFull`) + 그 아래 작은 글자(학비 `1년`, 세금 `월`). 열 폭(이름 88 / 막대 flex / 금액 72)은 `DiffRow` 와 같다.
    **이름은 글자를 줄이지 않는다** (주인 결정, 2026-12-14) — 다른 줄과 같은 크기로 두고, 열 폭을 넘으면 낱말 사이에서
    줄을 나눈다(`University of` / `Toronto`). 줄 수는 묶지 않는다 — 88 에서 두 줄로 안 되는 이름은 20개 도시 가운데
    `American University in Dubai` 하나고 세 줄이 된다. 막대·금액은 줄의 세로 가운데에 놓인다. 금액은 종전대로 한 줄 + `adjustsFontSizeToFit`.
  - **고른 줄 표식**(ADR-107): 배경 `bg-selected` + `accessibilityState.selected`. 이름 아래 "선택" 글자는 없고
    고른 줄과 아닌 줄의 높이가 같다. 고른 줄에서는 트랙이 `bg-white`, 금액 아래 `월` 이 `selected-gray` 다 (`line` 트랙은
    `selected` 배경과 밝기가 가까워 흐려진다).
  - **줄 탭 = 바로 선택**: `setTuitionChoice(cityId, {kind:'preset', school})`(세금은 `setTaxChoice` + `annualSalary`).
    **시트를 거치지 않는다.** 선택값은 시트와 같은 store 라 요약 카드와 비교 화면 학비 카드가 곧바로 따라 바뀐다.
  - **직접 입력**(주인 결정): 목록 **맨 아래**(금액 순서와 무관) `직접 입력` 줄 — testID 는 종전 변경 줄의
    `detail-picker-change-tuition`/`-tax` 그대로다. 누르면 기존 선택 시트가 **입력 모드**로 바로 열린다
    (`TuitionChoiceSheet`/`TaxChoiceSheet` 의 `initialMode='custom'`). 직접 입력 값이 고른 값이면 그 줄이 고른 줄이 되고
    금액·막대를 다른 줄과 같은 규칙으로 그린다(줄 이름은 고정 `직접 입력` — 세금의 `연봉 7350만원 (직접 입력)` 은 이름
    열에 들어가지 않고 요약 카드 첫 줄이 말한다). 값이 없으면 이름 + `›` 만. 학교 줄을 누르면 preset 으로 돌아간다.
  - **데이터 없는 도시**: 안내 한 줄뿐 — `학비 데이터가 아직 준비되지 않았어요.` / `세금 데이터가 아직 준비되지
    않았어요.` **`직접 입력` 버튼은 없다**(주인 결정 2026-12-14 — 학교·세율 목록이 없으면 직접 입력도 계산할 수 없어
    눌러도 쓸 수 없는 버튼이었다. 옛 `detail-picker-empty-tuition`/`-tax` 는 없어졌다). 환율 띠·출처 띠는 그린다.
    예전에 저장된 직접 입력 값이 남아 있으면 화면은 요약 카드 + `직접 입력` 줄 하나가 된다.
  - **학교 선택 창**(`TuitionChoiceSheet`): 금액 줄은 1년 금액 `1년 49,000 CAD · 48,020,000원`(ADR-109 — 월 환산 없음. 직접 입력 줄도 값이 있으면 같은 모양), 이모지 타일 없음
    (주인 결정 2026-12-14). **세금 선택 창**(`TaxChoiceSheet`)은 종전 그대로라 만원 표기·이모지 타일이 남아 있다
    (주인이 답하지 않은 범위).
  - 학교 이름은 데이터의 `school` 그대로다(주인 결정). 학비 출처는 기관 표에 없어(한 출처가 학교 2~3곳을 묶는다)
    줄인 이름(학교 이름만 — `UBC · SFU · BCIT`)이 영문 없이 나오는 것이 정상이다 — §출처 띠.
- **도시끼리 모드 — 공통 규칙 그대로**(식비와 같은 JSX). 두 도시의 고른 값을 `priceDiff` 로 비교한다.
  - 요약 카드는 `DiffSummaryCard`(월세와 같은 모양): 첫 줄 `{도시} 1년 학비는 {기준}보다`(세금은 `{도시} 세금은 …`, 조사는 `topicParticle`), 큰 글자는
    두 고른 값의 차이(앞말 `평균` 없음), 금액 두 줄(`detail-hero-line-0`·`-1`). 개수 칩·극값 줄 없음. 양쪽 항목 이름이
    달라(UBC vs 東京大学) 카테고리 라벨 앞에 수식어를 붙이지 않는다.
  - 목록 머리는 섹션 라벨(`학교별 1년 학비` / `월 세금 (대략)`)이고 줄이 하나뿐이라 오른쪽에 적을 것이 없다("N 항목"·
    "눌러서 선택" 모두 없다). 그 아래 **도시별 선택 줄**(`detail-picker-city-<도시 id>` + `바꾸기 ›`, ADR-089 — 줄 구성·
    동작은 종전 그대로, 시트는 **목록 모드**로 열린다) → 축 안내 → 값 비교 행 1개(`DiffRow`, 이름 `1년 학비` / `월 세금`,
    `detail-row-tuition-pair`/`detail-row-tax-pair` + `-diff`·`-bar`).
  - 한쪽만 결측이면 그쪽 `—` + 차이·막대 없음 + 요약 카드 큰 글자도 `—`(0원으로 적지 않는다). 양쪽 모두 결측이면
    빈 상태 1회 + 선택 줄·직접 입력 버튼 없음(어느 도시의 입력인지 모호하다 — ADR-089). 한쪽만 결측일 때 그 도시의
    선택 줄(`데이터 없음`)은 누를 수 없고 `바꾸기 ›` 도 없다(고를 것이 없다 — 주인 결정 2026-12-14).
- 없어진 옛 testID: `detail-section-학교 \(월 환산\)`·`detail-section-월 세금 (대략)`·`detail-row-…-mult`·
  `detail-hero-footer`(학비·세금)·이모지 타일.
- 세금은 21개 도시 모두 데이터가 비어 있어(ADR-089) 실데이터로는 **서울 모드 빈 상태**만 보이고, 값이 있는 경로는
  fixture 로만 검증된다.

#### 📋 visa (비자) 상세

**신청 수수료 하나만** 보여 준다 (ADR-110 — 정착 비용은 없앴다). 학비·세금과 같이 **두 모드의 구성이 다르다**
(서울에 비자 데이터가 없어 서울 기준 모드에서는 퍼센트의 기준이 0원이다). 갈림은 화면 파일의
`AMOUNT_LIST_CATEGORIES` 한 곳이고, 서울 모드만 그 분기를 탄다. 금액은 `computeVisaFee`
(`studentApplicationFee ?? workApplicationFee`) 단일 출처다 — 비교 화면의 비자 줄과 같은 값.

- **서울 기준 모드 — 요약 카드만.** 제목(부제 없음) → 환율 띠(`detail-rate`) → 살구색
  **`AmountSummaryCard`**(`detail-hero`) → 출처 띠 → 광고 footer. **목록이 없다** — 항목이 하나라 같은 금액을
  되풀이하게 된다 (`detail-visa-list`·`detail-row-visa-fee` 가 생기지 않는다). 퍼센트 차이·기준선 막대·축 안내 줄·
  "서울 …원" 줄·고르는 동작도 없다.
  - **요약 카드**: 첫 줄 `{도시} 비자 신청 수수료`, 큰 글자 = 수수료(`detail-hero-amount`, 한 번 드는 비용이라
    `월` 을 붙이지 않는다), 작은 줄 `한 번 드는 비용`(`detail-hero-note`).
  - **수수료가 없는 도시**: 요약 카드 없이 빈 상태 상자(`detail-visa-list`) — `비자 데이터가 아직 준비되지 않았어요.`
    (목록 머리·직접 입력 버튼 없음, 0원으로 쓰지 않는다). 환율 띠·출처 띠는 그린다.
- **도시끼리 모드 — 수수료 한 줄** (학비의 도시끼리 화면과 같은 틀, 선택 줄만 없다). 요약 카드는
  `DiffSummaryCard` — 첫 줄 `{도시} 비자는 {기준}보다`, 큰 글자 = 수수료 차이("평균" 앞말 없음), 아래 두 줄 = 두 도시
  금액(`detail-hero-line-0`·`-1`). 목록은 `detail-visa-list` + 축 안내 `detail-visa-axis` + 1행
  (`DiffRow`, `detail-row-visa-fee` — 이름 `비자 신청 수수료`, `-diff`·`-bar`). 목록 제목·도시별 선택 줄은 없고 줄은
  누를 수 없다. 한쪽 결측(`—` + 차이·막대 없음)·양쪽 결측(빈 상태 안내)은 종전 동작 그대로.
- 없어진 옛 testID: `detail-row-visa-settle`·`detail-section-비자/정착`·`detail-row-visa-…-mult`·
  `detail-hero-footer`(비자)·이모지 타일. 서울 모드의 배수 `신규` 표기도 없어졌다.

#### 서울 0원 화면 (ADR-103 결정 7 — 주인 결정, 2026-12-11)

서울 값이 0원이면 `priceDiff` 가 throw 한다(0 으로 나눔). 서울과 견주지 않고 **금액만** 보여 준다.

- **학비·세금의 서울 기준 상세** (**구현됨 — step 5**) — `AmountSummaryCard`(금액) + `AmountRow` 금액 크기 막대 목록.
  퍼센트 차이·기준선 막대 없음(위 §🎓 tuition (학비) · 💼 tax (세금) 상세).
- **비자의 서울 기준 상세** — `AmountSummaryCard` 하나(신청 수수료 + `한 번 드는 비용`)뿐이고 목록이 없다
  (ADR-110, 위 §📋 visa (비자) 상세).
- **비교 화면 서울 기준 모드의 학비·세금·비자** — ADR-108 로 "기타 알아보기" 목록의 줄이 됐다: 대상 도시 금액 + 기간
  글자 + 꺾쇠만. "서울 기준 0원" 글자·차이·막대·아이콘 tint 없음, **합계와 막대 길이 기준에 넣지 않는다.**
  도시끼리 모드의 "한쪽만 결측"(`—`)과는 다른 경우다 — 결측은 값이 없는 것이고, 서울 0원은 정책상 0원이다.

### Screen (화면 chrome wrapper)

- `Screen.footer`: ScrollView 밖·SafeArea 안 하단 고정 슬롯, 폭 전체, 광고 배너용 (ADR-077).

## 카테고리별 상세 화면 사양

> ⚠ **아래는 디자인 원안이고 더 이상 지금 빌드가 아니다** — 범위 안 상세 6개가 ADR-103 으로 모두 교체됐다
> (식비 ADR-102 · 교통 step 2 · 월세 step 3 · 학비·세금 step 5 · 비자 step 6). 지금 빌드의 사양은
> §상세·비교 공통 구성 (ADR-103) 이 정본이다.

> ⚠ **v1.0 현황:** 아래 hero 라벨·섹션·행 구성은 구현과 다르다. Detail hero 는 카테고리 전용 라벨 대신 `{카테고리} · {선택 항목}` 캡션을 쓰고, rent 는 행 탭 순환(ADR-060), tuition/tax 는 시트 단일 선택(ADR-061)이며, **페르소나 전용 진입 가드는 없다**. tax 는 데이터 부재로 no-data 경로만. (전체 편차: 상단 §v1.0 구현 현황)

식비(food) 외 5개 카테고리. 모두 동일 골격: navy hero(카테고리 합계) → 섹션 라벨 → 항목 행 → 출처. 섹션·행 구성만 카테고리별로 다름.

### 🏠 rent (월세) 상세

> ⚠ **교체 완료 (ADR-103 step 3)** — 지금 빌드는 §상세·비교 공통 구성 의 §🏠 rent (월세) 상세 다. 아래는 디자인 원안 기록이다.

- **navy hero**: 라벨 "월 임차료 (메디안)", 좌·우값은 페르소나 매핑 (student=share, worker=oneBed). 가운데 배수.
- **섹션 1**: "주거 형태" — 4행 (RentRow): 셰어 / 원룸·스튜디오 / 1베드룸 / 2베드룸. 각 행: 36×36 아이콘 박스(`house`) + "셰어" 13px M700 + "70만 → 180만" 11px tiny + 우측 배수.
- **섹션 2**: "정착 비용" (옵션) — 보증금·디포짓 1행. 데이터 있을 때만.
- **출처**: footer 동일 패턴.

### 🚇 transport (교통) 상세

> ⚠ **교체 완료 (ADR-103 step 2)** — 지금 빌드는 §상세·비교 공통 구성 의 §🚇 transport (교통) 상세 다. 아래는 디자인 원안 기록이다.

- **navy hero**: 라벨 "월 교통비 (정기권)". 페르소나 무관.
- **섹션 1**: "정기권·1회권" — 2행: 월정기권 / 1회권.
- **섹션 2**: "택시" — 1행: 기본요금. (도시별 기본요금만, 거리 요금 미포함)
- **취업자 페르소나만**: 섹션 3 "차량 운영" — 보험·연료 추정 (있을 때).
- **출처**: footer.

### 🎓 tuition (학비) 상세 — 유학생 전용

> ⚠ **교체 완료 (ADR-103 step 5)** — 지금 빌드는 §상세·비교 공통 구성 의 §🎓 tuition (학비) · 💼 tax (세금) 상세 다. 아래는 디자인 원안 기록이다.

- **navy hero**: 라벨 "연간 학비 (국제학생)". 가운데 배수는 "vs 서울 0원" 의미 없음 → "신규" 표기.
- **섹션 1**: "주요 대학" — 도시별 대학 3~5개 행 (TuitionRow): 36×36 `graduation` 아이콘 + 학교명 13px M700 + "학사 / Arts" 11px tiny + 우측 연간 학비 13px M800.
- **섹션 2**: "학위 단계" (해당 대학) — 학사 / 석사 / 어학연수 3행 (선택).
- **출처**: 각 대학 공식 페이지 링크 노출.

### 💼 tax (세금/실수령) 상세 — 취업자 전용

> ⚠ **교체 완료 (ADR-103 step 5)** — 위 §🎓 tuition (학비) 상세 와 같다. 아래는 디자인 원안 기록이다.

- **navy hero**: 라벨 "연봉 8만 기준 실수령". 좌·우는 KRW 환산 실수령액. 배수는 양국 takeHome 비교.
- **섹션 1**: "연봉대별 실수령" — 6만 / 8만 / 10만 (현지통화 + KRW) 3행 (TaxRow).
- **섹션 2**: "세금 구성" — 소득세·사회보험·지방세 3행 비율 (옵션).
- **고지**: "단신 기준 추정 · 실제는 공제·가족 등으로 변동" 11px tiny gray-2.
- **출처**: 각국 정부 calculator·brackets 출처.

### 📋 visa (비자/정착) 상세 — 1회성

> ⚠ **교체 완료 (ADR-103 step 6 · ADR-110)** — 지금 빌드는 §상세·비교 공통 구성 의 §📋 visa (비자) 상세 다 (신청 수수료만, 정착 비용 없음). 아래는 디자인 원안 기록이다.

- **navy hero**: 라벨 "정착 1회성 비용". 가운데 배수 "신규" (서울 미존재).
- **섹션 1**: "비자 종류별 신청비" — 학생·워홀·취업·영주 (해당) 행 (VisaRow).
- **섹션 2**: "정착 부대비용" — 건강검진·항공권·기타 추정 행.
- **고지**: "비자 정책은 변경 빈도 높음 · 정부 페이지 확인 필수" 11px tiny gray-2 + "정부 페이지 보기 →" 링크.

### 도시끼리 모드 (`?base=<id>`, ADR-089)

기준 도시(왼쪽)가 서울이 아닐 때의 상세 화면. 골격은 그대로고 아래만 달라진다 (`base` 생략·`seoul` = 서울 모드 = 위 사양 그대로).

- **TopBar**: 제목 `{카테고리} · {기준} vs {대상}`, 부제는 두 도시 환율 `1 CAD = 980원 · 1 JPY = 9원 · 04-30` (같은 통화면 한 번, KRW 생략).
- **요약 카드**: 살구색 `DiffSummaryCard` 다 (ADR-103 — navy hero 는 step 7 로 지워졌다). 첫 줄(예: `{도시} 식비는 {기준}보다`)의 `{기준}` 자리에 기준 도시 한글명. (학비·세금의 caption `{카테고리} · 선택 항목` + footer `도시별 선택 항목 기준 (바꾸기로 변경)` 은 ADR-103 step 5 로 없어졌다.)
- **학비·세금 — 도시별 선택 줄**: 섹션 라벨 아래에 흰 카드 1장, 그 안에 도시마다 한 줄 (`detail-picker-city-<도시 id>`). 줄 구성은 `도시명(gray-2 bold, shrink-0)` + `현재 선택 항목(navy bold, flex-1 1줄)` + `바꾸기 ›(tiny gray)`, 행 높이는 `px-3 py-2.5` + 마지막 줄 제외 `border-b`. 줄을 누르면 **그 도시의** 선택 시트가 열린다 (`accessibilityLabel="{도시명} 학교 변경"` / `"… 연봉 변경"`). 데이터가 없는 도시는 `데이터 없음` 으로 적고 줄은 유지하되 누를 수 없고 `바꾸기 ›` 를 내지 않는다 (ADR-103, 2026-12-14). 서울 모드 전용 UI (`detail-picker-change-<kind>` — ADR-103 step 5 로 "직접 입력" 줄이 됐다, 빈 상태의 `직접 입력` 버튼) 는 이 모드에서 렌더하지 않고, 값 비교 행도 탭 대상이 아니다 (어느 도시의 시트인지 모호). step 5 뒤 이 선택 줄은 `detail-<카테고리>-list` 안 목록 머리 아래에 있다 (옛 `detail-section-…` 묶음이 없어졌다).
- **결측**: 한쪽 도시만 값이 없으면 그 값은 `—`, 배수는 미표시, hero 합계에서 그 행을 양쪽 모두 제외한다. **0원으로 표시하지 않는다** (서울의 0원 정책은 서울 모드 전용).
- **출처**: 도시명 소제목(tiny gray-2 bold) + 그 도시의 출처 목록을 **두 묶음** 으로 (`detail-sources-city-<도시 id>`), 헤더의 개수는 합. 출처가 없는 묶음은 `출처 정보가 없어요`.
- **광고**: 현행과 동일 (ready 화면 footer, ADR-077).

### 카테고리 공통 구성요소

#### `RentRow` / `TuitionRow` / `TaxRow` / `VisaRow` (도메인 행)

- 모두 `MenuRow` 와 같은 골격에서 우측 표기만 다름:
  - RentRow: `"70만 → 180만 ↑2.6×"`
  - TuitionRow: `"-- → 4,500만/년"` (서울 N/A)
  - TaxRow: `"실수령 0.78 → 0.74"`
  - VisaRow: `"-- → 15만 (1회)"`
- `padding 10×0`, `border-bottom 1px #E4ECF2` (마지막 제외).

## 시트 콘텐츠 사양

> ⚠ **v1.0 현황:** Sheet A(가정 ❓)·Sheet B(페르소나 변경)·Sheet C(출처 모달)는 **시트 형태로는 미구현**이다. 페르소나 변경은 온보딩 재진입, 출처는 Compare 비활성·Detail 인라인 + **설정 → `/sources` 인앱 화면**(모달 아닌 일반 push, ADR-071). 실제 존재하는 시트는 Detail 의 **학비/연봉 선택 시트**(`TuitionChoiceSheet`/`TaxChoiceSheet`) 뿐이다. (상단 §v1.0 구현 현황)

ARCHITECTURE.md 의 라우팅 디테일 + UI_GUIDE.md §시트·모달 의 골격을 정확한 텍스트로.

### Sheet A — "한 달 예상 총비용" 가정값 (Compare hero ❓ 탭)

```
┌────────────────────────────────┐
│ 한 달 예상 총비용 가정          │
│                                  │
│ 🎓 유학생 모드 (현재):           │
│   • 셰어 1실 월세                │
│   • 자취 70% + 외식 30% 식비     │
│   • 월정기권 교통비              │
│                                  │
│   학비는 합계에 미포함           │
│   (아래 별도 라인 참고)          │
│                                  │
│ 제외 항목:                       │
│   통신비 · 의류 · 여가           │
│   1회성(비자·정착·디포짓)        │
│   의료비(v1.0)                   │
│                                  │
│ 환율 기준일: 2026-04-27          │
│ 데이터 갱신: 2026-04-01          │
│                                  │
│            [닫기]                │
└────────────────────────────────┘
```

- bottom sheet, top corners radius 22, white bg, navy text
- 페르소나에 따라 첫 섹션만 변경 (취업자: "1인 원룸 / 자취50+외식50 / 월정기권")
- swipe-down 또는 외부 영역 탭 → dismiss
- "닫기" 버튼 (orange, full-width) — 명시적 닫기

### Sheet B — 페르소나 변경 (설정 "변경" 탭)

```
┌────────────────────────────────┐
│ 페르소나 변경                    │
│                                  │
│ ⦿ 🎓 유학생  (현재)              │
│ ○ 💼 취업자                      │
│ ○ 🤔 아직 모름                   │
│                                  │
│ 변경하면 비교 화면 카드 구성이   │
│ 바뀝니다. 즐겨찾기는 유지됩니다. │
│                                  │
│        [취소]    [변경]          │
└────────────────────────────────┘
```

- bottom sheet, 라디오 그룹
- 선택 후 "변경" 탭 → store 갱신 + dismiss + 토스트 "페르소나가 (취업자)로 변경되었어요"
- "취소" → dismiss (아무 변경 없음)
- 선택만 즉시 적용하지 않음 (실수 방지)

### Sheet C — 출처 보기 (Compare/Detail "출처 보기 →" 탭)

> ⚠ **v1.0 현황:** modal 이 아니라 **일반 push 2단계 화면**으로 구현됐다 — `/sources`(도시 목록) → `/sources/[cityId]`(카테고리 그룹). 진입점은 **설정 메뉴뿐**이다 (Compare "출처 보기 →" 는 비활성 유지, Detail 은 인라인 목록 유지 — ADR-071 결정 3). 아래 목업의 **카테고리 그룹핑 · 출처 카드(이름/접속일) · "페이지 열기 →" · 자동화 안내 푸터는 원안대로 구현**됐고(푸터는 `📊 자동화 정책 안내` 제목 없이 tiny 2줄), 헤더의 출처 수는 고정 `12개` 가 아니라 런타임 실측값이다. 실제 문구는 §문구 카탈로그 §출처 화면. (상단 §v1.0 구현 현황)

```
┌────────────────────────────────┐
│ ←   데이터 출처 (12개)           │
│                                  │
│ 🏠 월세                          │
│   • Statistics Canada CMHC       │
│     접속일: 2026-04-01           │
│     [페이지 열기 →]               │
│                                  │
│ 🍴 식비                          │
│   • Statistics Canada CPI        │
│     접속일: 2026-04-01           │
│     [페이지 열기 →]               │
│                                  │
│ 🎓 학비                          │
│   • UBC International Tuition    │
│     접속일: 2026-04-01           │
│     [페이지 열기 →]               │
│                                  │
│ ... (도시별 sources 배열)        │
│                                  │
│ 📊 자동화 정책 안내               │
│ 위 공공 출처의 자료를 바탕으로   │
│ 합니다.                          │
└────────────────────────────────┘
```

- full-screen modal (presentation: 'modal')
- 카테고리별 그룹핑 + 출처 카드 리스트
- "페이지 열기 →" 탭 → `Linking.openURL(url)` (외부 브라우저)
- 좌상단 ← 또는 swipe-down → dismiss

## 인터랙션 정확 명세

### Card press 애니메이션

```
press in:
  duration:  100ms
  easing:    ease-out
  transform: scale(0.98)
  opacity:   0.9 (선택)

press out:
  duration:  150ms
  easing:    ease-in-out
  transform: scale(1.0)
  opacity:   1.0
```

- React Native: `Pressable` 의 `style={({pressed}) => ...}` + `Animated.timing` 또는 `react-native-reanimated`
- 햅틱: 기본 호출 안 함 (저전력 디바이스 배려). 즐겨찾기 토글만 light haptic (선택, v1.1).

### 스크롤·제스처

- 화면 간: 기본 RN stack 전환 (push from right). iOS swipe-back 활성.
- 가로 스크롤 (홈 즐겨찾기): 자연스러운 deceleration, snap 없음.
- pull-to-refresh: **v1.0 미지원** (정책: 설정에서 명시적 새로고침만)
- 시트: swipe-down (≥30% 거리 또는 ≥1000px/s 속도) 또는 외부 영역 탭으로 dismiss.

### 키보드 (검색바)

- focus: 검색바 활성 시 keyboard 자동 등장
- return key: "검색" (`returnKeyType="search"`)
- return 탭: keyboard dismiss + 결과 유지 (별도 액션 없음)
- 외부 영역 탭: keyboard dismiss + 결과 유지
- ScrollView 와 키보드 충돌: `KeyboardAvoidingView` 또는 `keyboardShouldPersistTaps="handled"`

### 검색 매칭 알고리즘

상세는 ARCHITECTURE.md §검색 알고리즘. UI 측면:

- debounce: **300ms** (입력 종료 후 300ms 뒤 매칭)
- 빈 입력: 전체 도시 표시
- 매칭 0건: "검색 결과 없음 · '도쿄', '밴쿠버' 등으로 검색해 보세요" 안내
- 결과 정렬: prefix 매칭 우선, 그 다음 substring 매칭

> ⚠ **v1.0 현황:** 구현엔 **debounce 가 없다**(입력 즉시 필터). 0건 문구는 **"검색 결과가 없어요"**, 결과 정렬은 도시명 가나다순. (상단 §v1.0 구현 현황)

## 빈 상태 CTA 텍스트 정확

> ⚠ **v1.0 현황:** 아래 표의 여러 문구·동작이 구현과 다르다 — 홈 빈 즐겨찾기/최근/검색 0건 문구가 상이하고, **페르소나 mismatch 가드 행(worker→tuition 등)은 미구현**, 새로고침 성공/실패는 **토스트가 아니라** rightText 상태 변화다. 실제 문구는 상단 §v1.0 구현 현황.

| 화면·상태                                                    | 안내 + CTA                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 홈 — 즐겨찾기 0개                                            | "관심 있는 도시를 골라보세요" + 권역 그리드 노출                                             |
| 홈 — 최근 본 0개                                             | (섹션 미표시, 빈 상태 표기 안 함)                                                            |
| 홈 — 검색 결과 0건                                           | "'\_\_'에 해당하는 도시가 없어요\n다른 이름으로 검색해 보세요"                               |
| Compare — 데이터 로드 실패                                   | "데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." + [다시 시도]                      |
| Detail — 카테고리 데이터 부재                                | "이 카테고리는 아직 준비 중이에요" + [돌아가기]                                              |
| Detail — 잘못된 카테고리                                     | "찾을 수 없는 카테고리예요" + [돌아가기]                                                     |
| Detail — 페르소나 mismatch (예: worker 가 tuition 직접 진입) | "이 카테고리는 유학생 모드에서만 볼 수 있어요" + [페르소나 변경] (Sheet B 열림) + [돌아가기] |
| Detail — 페르소나 mismatch (student 가 tax 직접 진입)        | "이 카테고리는 취업자 모드에서만 볼 수 있어요" + 동일 CTA                                    |
| 설정 — 데이터 새로고침 실패                                  | 토스트 "데이터를 갱신할 수 없어요" + dev 콘솔 에러                                           |
| 설정 — 데이터 새로고침 성공                                  | 토스트 "최신 데이터로 업데이트했어요"                                                        |

## UI 텍스트 한국어 표준 (디자인 검증된 정확 텍스트)

> ⚠ **v1.0 현황:** 온보딩/설정 대부분은 일치하나 다음이 구현과 다르다 — 홈 `emptyFavorites`/`emptySearch`/`favoritesViewAll`, Compare `compareHeroLabel`/`compareHeroFooter`(❓), 설정 `personaModeUnknown`("미선택"→"아직 모름 모드"). 실제 문구는 상단 §v1.0 구현 현황.

`src/i18n/strings.ko.ts` 에 박제하여 컴포넌트는 키 참조. 디자인 mock 의 실제 텍스트와 자동 검증 (TESTING.md §9.27.2).

### 온보딩 (`onboarding.jsx`)

```ts
greeting1: '안녕하세요',
greeting2: '어디로 떠나시나요?',
intro: '서울 기준으로 해외 도시의 생활비를\n본인 페르소나에 맞게 비교해 드려요.',
personaQuestion: '어떤 분이신가요?',
personaStudentTitle: '유학생',
personaStudentSub: '학비 · 셰어 · 식비 중심',
personaWorkerTitle: '취업자',
personaWorkerSub: '실수령 · 1인 원룸 · 의료',
personaUnknownTitle: '아직 모르겠어요',
personaUnknownSub: '둘 다 보여드릴게요',
onboardingFooter: '설정에서 언제든 변경할 수 있어요',
```

### 홈 (`home.jsx`)

```ts
homeGreeting: '안녕하세요 👋',
homeTitle: '어디 가시나요?',
searchPlaceholder: '도시 검색 · 한글/영어',
favoritesSection: '즐겨찾기',
favoritesViewAll: '전체 보기',  // v1.0: 시각만
recentSection: '최근 본 도시',
regionSection: '권역별 탐색',
regionsKr: { na: '북미', eu: '유럽', asia: '아시아', oceania: '오세아니아', me: '중동' },
emptyFavorites: '관심 있는 도시를 골라보세요',
emptySearch: (q: string) => `'${q}'에 해당하는 도시가 없어요\n다른 이름으로 검색해 보세요`,
```

### Compare/Detail (`compare.jsx`, `detail.jsx`)

```ts
compareHeroLabel: '한눈에 보는 물가 비교',
compareHeroFooter: '평균 가정 기준 · ❓ 자세히',
compareSourcesFooter: (n: number, date: string) => `출처 ${n}개 · 갱신 ${date}`,
compareSourcesLink: '출처 보기 →',
detailFoodHero: '월 예상 식비 (혼합)',
detailFoodAssumption: '자취 70% + 외식 30% 가정',
sectionDining: '외식',
sectionGroceries: '식재료',
itemCount: (n: number) => `${n} 항목`,
```

### 설정 (`settings.jsx`)

```ts
settingsTitle: '설정',
personaModeStudent: '유학생 모드',
personaModeWorker: '취업자 모드',
personaModeUnknown: '미선택',
personaSubStudent: '서울에서 출발 · 학비 중심',
personaSubWorker: '서울에서 출발 · 실수령 중심',
personaSubUnknown: '둘 다 보여드려요',
personaChange: '변경',
statFavorites: '즐겨찾기',
statRecent: '최근 본',
statCityDb: '도시 DB',
menuRefresh: '데이터 새로고침',
menuSources: '데이터 출처 보기',
menuFeedback: '피드백 보내기',
menuPrivacy: '개인정보 처리방침',
menuAdsPrivacy: '광고 개인정보 설정',   // 조건부 — privacyOptionsRequired 일 때만 (ADR-077)
menuAppInfo: '앱 정보',
settingsFooter: 'Made with ♥ in Seoul · 2026',
```

- `광고 개인정보 설정`(`menu-ads-privacy`) 은 UMP 가 개인정보 옵션을 요구하는 사용자(EEA·영국·스위스)에게만 보인다 — TCF 동의 철회 진입점 (ADR-077). 한국 사용자에게는 렌더되지 않는다.
- 광고 설정 폼(`showPrivacyOptionsForm`) 실패 시 네이티브 `Alert('알림', '광고 설정 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.')`.

### 출처 화면 (`app/sources/index.tsx`, `app/sources/[cityId].tsx`)

ADR-071 로 추가된 화면이라 디자인 mock 이 없다. 아래는 **구현에서 옮겨 적은 실제 문구**이며 (i18n 파일이 아니라 화면 파일 인라인), 화면이 바뀌면 이 목록도 함께 고친다.

```ts
// /sources — 도시 목록
sourcesTitle: '데이터 출처',
sourcesSubtitle: (n: number) => `출처 ${n}개`,          // n = 런타임 실측 unique 출처 수
sourcesCityCount: (n: number) => `${n}개`,               // 행 우측 보조 텍스트
sourcesCityA11y: (city: string, n: number) => `${city} 출처 ${n}개 보기`,
sourcesEmpty: '출처 정보를 불러오지 못했어요.\n설정에서 데이터를 새로고침해 주세요',
sourcesFxNote: '환율은 아래 서비스의 무료 API 로 매일 갱신됩니다.',
sourcesFxLink: 'Rates By Exchange Rate API',  // 원문 고정 — 번역·변형 금지 (ADR-076)
sourcesFxLinkA11y: 'Exchange Rate API 페이지 열기',

// /sources/[cityId] — 도시별 출처
sourceCityTitle: (cityKo: string) => cityKo,             // 도시 한국어명 (영문명 미표기)
sourceCitySubtitle: (n: number) => `출처 ${n}개`,
sourceCityGroupLabel: CATEGORY_LABEL,                     // 월세 / 식비 / 교통 / 학비 / 세금 / 비자
sourceCityAccessed: (date: string) => `접속일 ${date}`,
sourceCityOpen: '페이지 열기 →',
sourceCityOpenA11y: (name: string) => `${name} 페이지 열기`,
sourceCityFooter1: '위 공공 출처의 자료를 바탕으로 합니다.',
sourceCityFooter2: '환율은 매일, 식비는 매주, 월세는 매월, 교통·학비·비자는 분기마다 갱신돼요.',
sourceCityNotFound: '출처 정보를 찾을 수 없어요',        // ErrorView, 버튼 '돌아가기'
```

- 출처명(`source.name`)은 **가공하지 않는다** — 원어 고유명 유지(ADR-070), `numberOfLines` 없이 줄바꿈으로 전부 노출(§디자인 원칙 5).
- 외부 링크 실패 시 네이티브 `Alert('링크 열기 실패', '브라우저를 열 수 없습니다.')`.
- `/sources` 푸터의 `Rates By Exchange Rate API` 는 환율 1차 출처 open.er-api.com 의 무료 endpoint 약관이 요구하는 **필수 표기**다 (ADR-076). 문구는 원문 그대로 두고 번역하거나 `→` 를 덧붙이지 않으며, 도시 목록이 비어 있어도 항상 노출한다. 링크 스타일은 "페이지 열기 →" 와 동일 (`Small color="orange" font-manrope-bold`).

### 개인정보 처리방침 화면 (`app/privacy.tsx`)

**본문 문구는 이 문서가 아니라 `src/lib/privacyPolicy.json` 이 정본**이다 (ADR-072). 화면·`docs/privacy-policy.html`·`docs/PRIVACY.md` 가 같은 정본을 각자 렌더하므로, 아래에는 화면이 만들어 붙이는 chrome 문구만 적는다.

```ts
privacyTitle: '개인정보 처리방침',
privacySubtitle: (d: string) => `마지막 갱신 ${d}`,       // d = PRIVACY_POLICY.updatedAt
privacySectionHeading: (i: number, t: string) => `${i}. ${t}`,  // 번호는 렌더 시점 부여
privacyEmailA11y: (label: string) => `${label} 이메일 보내기`,
```

- 리드 문장·섹션 제목·본문 단락/목록/이메일은 전부 `PRIVACY_POLICY` 에서 온다. **화면에 문장을 하드코딩하지 않는다.**
- 이메일 블록 실패 시 네이티브 `Alert('링크 열기 실패', '이메일 앱을 찾을 수 없습니다.')`.

### 디자인 vs 데이터 정의 차이 처리

디자인 mock 의 일부 항목 표기가 데이터 정의와 다른 경우:

| 항목 | 디자인 mock                | 데이터 정의    | 통일 정책                                                                                                                                                              |
| ---- | -------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 사과 | `사과 1개` (1.5천 → 1.8천) | `apple1kg` 1kg | **데이터는 1kg, 표시는 도시 관습** (한국 슈퍼는 1개 단위 흔함). UI 표시는 strings.ko 의 `groceryLabels.apple` 로 분리. v1.0 은 1kg 단위로 통일 (디자인 mock 수정 권장) |
| 양파 | (디자인 mock 누락)         | `onion1kg`     | UI 표시 시 1kg, 디자인 mock 양파 추가 권장                                                                                                                             |

데이터·UI 일관성을 위해 모든 식재료는 1kg/1L/1봉 단위 (`docs/DATA.md` §11.3 표준).

## 에러 메시지 한국어 표준 카탈로그

ADR-014·ADR-036 에 따라 사용자에게 보일 모든 에러 메시지를 카탈로그화. `src/i18n/errors.ko.ts` 단일 출처.

| 에러 코드                | 한국어 메시지                                              | 노출 위치                 |
| ------------------------ | ---------------------------------------------------------- | ------------------------- |
| `INVALID_NUMBER`         | (사용자 노출 안 함, dev only)                              | 콘솔                      |
| `INVALID_MULTIPLIER`     | "?"                                                        | UI 표기                   |
| `INVALID_AMOUNT`         | "?"                                                        | UI 표기                   |
| `UNKNOWN_CURRENCY`       | "환율 정보 없음"                                           | inline 배지               |
| `FX_FETCH_FAILED`        | "환율 정보를 가져오지 못했어요"                            | 토스트 / 배지             |
| `FX_PARSE_FAILED`        | 동일                                                       | 동일                      |
| `FX_TIMEOUT`             | "환율 서버 응답이 늦어요"                                  | 배지                      |
| `CITY_PARSE_FAILED`      | "도시 데이터를 읽을 수 없어요"                             | ErrorView                 |
| `CITY_SCHEMA_INVALID`    | 동일                                                       | ErrorView                 |
| `CITY_NOT_FOUND`         | "이 도시 데이터를 찾을 수 없어요"                          | ErrorView + [돌아가기]    |
| `CITY_FETCH_FAILED`      | "데이터를 불러오지 못했어요"                               | inline 배지 + [다시 시도] |
| `CITY_TIMEOUT`           | "응답이 늦어요. 다시 시도해 주세요"                        | 동일                      |
| `ALL_CITIES_UNAVAILABLE` | "데이터를 불러올 수 없어요\n네트워크 연결을 확인해 주세요" | 전체 ErrorView            |
| `FAVORITES_LIMIT`        | "즐겨찾기는 최대 50개까지 추가할 수 있어요"                | 토스트                    |
| `INVARIANT`              | "예기치 못한 문제가 생겼어요\n앱을 다시 실행해 주세요"     | ErrorBoundary fatal       |
| (코드 없음 — `showPrivacyOptionsForm` reject) | "광고 설정 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요." | 설정 네이티브 `Alert` (제목 "알림") |

규칙:

- 모든 메시지 **존댓말** + **친근한 톤** ("했어요·해 주세요").
- 60자 이내 (한 줄 또는 두 줄).
- 기술 용어 금지 (HTTP/JSON/timeout 같은 단어 X).
- 사용자가 다음에 할 액션 명시 ("다시 시도해 주세요").
- 다국어 대비: `src/i18n/errors.<locale>.ts` 구조로 분리 (v1.0 은 ko 만).

## 공유 기능 (v1.x)

v1.0 미지원 결정 (ADR-037). 향후 도입 시 디자인 준비:

- **위치**: Compare 화면 헤더 우측 (⭐ 옆 또는 more)
- **동작**: 표준 OS share intent (`Share.share()`)
- **공유 콘텐츠**: 텍스트 ("서울 vs 밴쿠버: 한 달 175만 vs 340만 (1.9배). 자세히: <앱 링크>")
- **이미지 공유 (v2)**: Compare 화면 캡쳐 이미지

## 다크 모드 향후 대응 (v1.x prep)

v1.0 라이트 강제 (ADR-016) 이지만 향후 다크 도입 마찰을 줄이기 위해:

- 색 토큰을 시맨틱 alias 로 한 번 더 추상화 가능 (`bg.primary` → 라이트=`white`, 다크=`navy`)
- 현재는 토큰 직접 사용 (`white`, `navy`)
- 다크 도입 시 alias 레이어 추가 + ADR

## i18n 향후 대응 (v3+ prep)

v1.0 한국어 강제 (ADR-016). 향후 마찰 줄이기 위해:

- 사용자 노출 한국어 문구는 가능한 한 `src/i18n/strings.ko.ts` 한 파일에 모음
- 컴포넌트 안 인라인 한국어 허용 (마이크로카피 분산은 비용 큼)
- 다국어 도입 시: `i18n-js` 또는 `react-intl` 등 도입 + ADR
- 에러 메시지는 §에러 메시지 한국어 표준 에 따라 이미 분리 (가장 분리 수익 높은 영역)

### FavCard (홈 가로 즐겨찾기)

- min-width 168, padding 16, radius 20.
- 첫 번째 카드는 `accent` (살구 `#FFE9DC` bg, navy text — ADR-106. hot 배수·별은 `orange-deep`, 영문명·"vs 서울"은 `gray`, 국가 코드 칩은 `bg-white/60`). 나머지는 white + 1px line.
- 상단: 국가코드 박스(32×24, 11px Manrope 800) + ⭐
- ⭐ 색: **accent 카드는 orange (#FC6011)**, 일반 카드는 gray-2 (#8A98A0) — `home.jsx:13` 검증
- 도시명 16 Manrope 800, 영문 sub 11px opacity 0.7
- 배수 24 Manrope 800 orange + `vs 서울` 11px opacity 0.6
- 헤더 위 별도 섹션: ⭐ 아이콘(14px orange) + "즐겨찾기" h2 16px + 우측 "전체 보기" tiny (v1.0: 시각만, 클릭 시 동작 없음 — v2 검토)

### Detail 카드 그룹화 (`detail.jsx:62, 73`)

> ⚠ 식비 상세는 ADR-102 로 외식·식재료 묶음이 없어졌다 (위 §식비 상세). 아래는 hi-fi 원안 기록이다.

- 외식·식재료 섹션 각각 **단일 card 그룹** 으로 묶음 (`borderRadius: 16`, padding `2px 14px`)
- GroceryRow 들이 하나의 카드 안에서 bottom border 로 구분 (마지막 행 제외)
- 섹션 라벨 (`외식` / `식재료`) 은 카드 외부 위에 별도 (mono-label 10px uppercase gray-2)
- 우측 항목 수 ("2 항목" / "8 항목") 도 카드 외부

### 설정 메뉴 정확 매핑 (`settings.jsx:46-50`)

> ⚠ **v1.0 현황:** 출처·개인정보 두 행은 외부 링크가 아니라 **앱 내부 화면으로 push** 한다 (ADR-071). 앱 밖으로 나가는 메뉴는 피드백 `mailto` 뿐. 출처 행의 우측 수는 큐레이션 상수가 아니라 로드된 도시 데이터의 unique `(name, url)` 출처 수다.

| 행                | 아이콘  | 아이콘 색     | 배경                  | 우측 텍스트             | 비고      |
| ----------------- | ------- | ------------- | --------------------- | ----------------------- | --------- |
| 데이터 새로고침   | refresh | #FC6011       | #FFE9DC (orange-soft) | "2026-04-01" (lastSync) | hot 강조  |
| 데이터 출처 보기  | book    | #11263C       | #F0F5F9               | "N개" (런타임 실측 출처 수) | 인앱 화면 `/sources` |
| 피드백 보내기     | mail    | #11263C       | #F0F5F9               | (없음)                  | mailto    |
| 개인정보 처리방침 | shield  | #11263C       | #F0F5F9               | (없음)                  | 인앱 화면 `/privacy` |
| 광고 개인정보 설정 (`menu-ads-privacy`) | shield | #11263C | #F0F5F9 | (없음) | 조건부 — EEA·영국·스위스 사용자만, TCF 동의 철회 진입점 — ADR-077. 탭 → `showPrivacyOptionsForm`, 실패 시 `Alert` |
| 앱 정보           | info    | #8A98A0 (dim) | #F0F5F9               | "v1.0.0"                | dim 라벨  |

### RegionPill (홈 권역 필터)

- chip padding 8×14, 12px, label + count(opacity 0.6).
- active = orange fill / white text (ADR-106). inactive = white + line border.
- radius 999.

### MenuRow (설정 메뉴 행)

- padding 14, gap 12, 1px bottom border (마지막 행 제외).
- 36×36 아이콘 박스 + 13 Manrope 700 라벨 + 11px tiny 우측 보조 + chevron.
- "데이터 새로고침" 첫 행은 hot=orange. "앱 정보" 마지막은 dim gray-2.

### 출처·처리방침 화면 (ADR-071 신규, 디자인 mock 없음)

세 화면 모두 탭 바 없는 일반 Stack push 이고, `Screen scroll` + `TopBar`(back ←) 골격에 기존 토큰만 쓴다. 새 토큰·새 공용 컴포넌트를 만들지 않았다.

**`/sources` — 도시 목록** (`sources-screen`)

- TopBar: title `데이터 출처` (h2) + subtitle `출처 N개`.
- 목록은 **단일 카드 그룹** (`rounded-card-lg`, white bg, 1px line border, overflow hidden) 안에 도시 행을 쌓는다.
- 도시 행: `MenuRow` 시각 규격(padding 14, gap 12, 마지막 행만 bottom border 없음)을 따르되 **36×36 아이콘 박스는 없다**. 좌측 도시 한국어명(body navy, 1줄) + 우측 `N개`(tiny gray-2) + chevron.
- **권역 그룹 헤더 없음** — 평평한 목록이고 권역은 정렬 순서(서울 고정 → 북미→유럽→아시아→오세아니아→중동 → 권역 내 가나다)로만 드러난다. 도시 영문명도 표기하지 않는다.
- 목록이 0개면 카드 대신 빈 상태 텍스트(`sources-empty`) — 헤더는 그대로 유지한다(silent 빈 화면 금지).

**`/sources/[cityId]` — 도시별 출처** (`source-city-screen`)

- TopBar: title 도시 한국어명 + subtitle `출처 N개`(그룹 합산).
- 카테고리 그룹: 16px 아이콘(gray-2, `CATEGORY_ICON`) + `MonoLabel` 라벨 → 그 아래 출처 카드 세로 스택. **출처 0개 카테고리는 그룹째 렌더하지 않는다** (v1.0 `tax`).
- 출처 카드: white bg, `rounded-card`, 1px line border, padding 14. 이름(body navy, **말줄임 없음**) / `접속일 YYYY-MM-DD`(tiny) / `페이지 열기 →`(small orange bold, 좌측 정렬 버튼).
- 하단 푸터: 1px **dashed** top border + tiny 2줄 (자동 갱신 안내 · 카테고리별 주기). 주기 문구의 출처는 `docs/AUTOMATION.md` §9.
- 존재하지 않는 `cityId` → 전체화면 `ErrorView`(`variant='screen'`) + `돌아가기` 버튼.

**`/privacy` — 개인정보 처리방침** (`privacy-screen`)

- TopBar: title `개인정보 처리방침` + subtitle `마지막 갱신 YYYY-MM-DD`.
- 리드 문장: `rounded-card` light bg 블록 안에 body navy 굵게 (`PRIVACY_POLICY.lead`).
- 섹션: `H3` 제목(`N. 제목`) + 본문 블록 — `paragraph`(body gray) / `list`(`•` gray-2 + body gray, 항목 간 gap 8) / `email`(light bg 카드, 라벨 small gray + 주소 body orange bold, **유일한 탭 가능 요소**).
- 법적 고지라 **본문을 자르지 않는다** — `numberOfLines` 도 "더 보기" 접기도 없다.

## 인터랙션·동작 규칙

- **Card tap**: ~100ms scale-down (`transform: [{ scale: 0.98 }]` 또는 `translateY(1)`). 단순 토글·버튼은 제외.
- **Chevron 행**: chevron 이 있으면 무조건 탭 가능 → push.
- **숫자 표기**: 한국어 단위 (만 / 천). 만원 단위에서만 소수 1자리 (예: `1.2만`). 천원 단위는 정수.
- **배수 표기**: `↑1.9×` (소수 1자리, × 기호). 1.0× 미만은 `↓0.9×`. 신규 항목은 `'신규'` 문자열.
- **환율**: Compare 화면 상단에 `1 CAD = 980원 · 04-27` 형태로 항상 노출. 24h 이내 갱신.
- **데이터 갱신일**: 비교 화면·설정 화면에 `갱신 2026-04-01` 형태. 설정에서 수동 새로고침 후 토스트로 결과 알림.
- **Hot threshold**: 배수 ≥ 2.0× → hot 처리. 단일 함수 `isHot(mult)` 만 사용 (컴포넌트가 직접 비교 금지).

## 화면 상시 표시 요소 (Cross-cutting indicators)

### 페르소나 태그 (PersonaTag)

> ⚠ **v1.0 현황:** PersonaTag 미구현(페르소나 자체가 폐기 — ADR-067). Compare/Detail 의 제목 아래 **subtitle 은 없다** — 환율은 ADR-103 으로 띠(`InfoBand`)가 됐다 (§상세·비교 공통 구성). subtitle 탭(Sheet B) 동작도 없다. (상단 §v1.0 구현 현황)

비교·상세 화면에서 사용자가 현재 페르소나를 항상 인식하도록 헤더에 작은 태그 노출.

```
┌──────────────────────────────────┐
│ ←   서울 vs 밴쿠버 🇨🇦       [⭐] │
│     🎓 유학생 · 1 CAD = 980원·04-27│  ← 페르소나 + 환율 + 기준일
└──────────────────────────────────┘
```

- 위치: TopBar subtitle 첫 요소
- 형식: `<icon> <페르소나명> · <환율> · <기준일>`
- 페르소나 아이콘: 🎓 유학생 / 💼 취업자 / 🤔 모름
- 색: gray-2 (11px tiny)
- 탭: 페르소나 변경 시트 (Sheet B) 즉시 열림 — 빠른 전환 경로

### 네트워크 상태 인디케이터 (OfflineBadge)

> ⚠ **v1.0 현황:** OfflineBadge 미구현. 오프라인 시 시드 fallback 은 동작하나(에러 삼키지 않음) 상단 배지 노출은 없다. (상단 §v1.0 구현 현황)

오프라인이거나 데이터 갱신 실패 시 화면 상단(safe area 바로 아래)에 inline 배지 표시.

```
┌──────────────────────────────────┐
│ 🟡 오프라인 모드 · 시드 데이터 사용 │  ← inline 배지 (light bg)
├──────────────────────────────────┤
│ ←   서울 vs 밴쿠버 🇨🇦       [⭐] │
└──────────────────────────────────┘
```

상태 매트릭스:

| 상태              | 배지                | 색                           | 텍스트                                      |
| ----------------- | ------------------- | ---------------------------- | ------------------------------------------- |
| 정상              | 미표시              | —                            | —                                           |
| 데이터 갱신 실패  | inline              | orange-tint bg + orange text | "데이터 갱신 실패 · 다시 시도" + [재시도 →] |
| 오프라인          | inline              | light bg + gray              | "🟡 오프라인 모드 · 시드 데이터 사용"       |
| 환율 stale (>24h) | inline (Compare 만) | light bg + gray-2            | "환율 데이터 오래됨 · 마지막 갱신 04-26"    |

- React Native: `@react-native-community/netinfo` 로 오프라인 감지
- inline 배지는 모든 화면 (Onboarding 제외) 공통

### 데이터 신선도 배지 (FreshnessBadge)

> ⚠ **v1.0 현황:** FreshnessBadge 미구현. 푸터는 텍스트만 — Compare `출처 N개 · 갱신 YYYY-MM-DD`, Detail `출처 N개`. 분기(Q1~Q4) 색 강조 없음. (상단 §v1.0 구현 현황)

Compare/Detail 푸터에 데이터 신선도 시각 강조.

```
┌──────────────────────────────────┐
│ ──────────────────────────────── │
│ 📊 Q2 2026 데이터 · 출처 12개      │  ← 신선도 + 출처
│ 출처 보기 →                       │
└──────────────────────────────────┘
```

- 분기 표기: `Q1·Q2·Q3·Q4 YYYY` (한국식)
- 1주 이내: 일반 gray
- 1~4주 이내: gray-2
- 4주+: orange (갱신 권유 시그널)

## 빈/에러/로딩 상태 (전반)

- **빈 상태 (Empty)**: 즐겨찾기·최근 본 도시가 0개일 때. 아이콘 96×96 light bg + 한 줄 안내 + 1차 CTA(예: "관심 도시 골라보기").
- **에러 (ErrorView)**: 네트워크 실패 시 시드 데이터로 fallback + 상단 inline 배지(`데이터 갱신 실패 · 다시 시도`). 화면 전체 차단 금지.
- **로딩 (Skeleton)**: 첫 로드 시 카드 모양만 light bg 로 placeholder. 시머·스피너 금지(우리 팔레트 외 색).

### 화면별 상태 매트릭스

| 화면   | 정상                   | 빈                                            | 로딩                  | 에러                                         |
| ------ | ---------------------- | --------------------------------------------- | --------------------- | -------------------------------------------- |
| 온보딩 | 3 카드                 | —                                             | 폰트 로딩 splash      | rare (스토어 hydration 실패 → 초기화 재시도) |
| 홈     | 즐겨찾기 + 최근        | "관심 도시 골라보기" CTA + 권역 그리드        | 카드 skeleton         | inline 배지 (시드 fallback)                  |
| 비교 탭 | 선택 칸 2개 + 비교하기 | (해당 없음 — 칸이 비면 `도시 선택`)           | 스피너                | `ErrorView`(screen) + 다시 시도              |
| 비교   | hero + 카드들 + 출처   | (해당 없음)                                   | hero+카드 skeleton    | 카드 영역에 ErrorView + 다시 시도            |
| 상세   | hero + 섹션 + 출처     | 해당 카테고리 데이터 결측 시 "데이터 준비 중" | 섹션 skeleton         | ErrorView                                    |
| 설정   | 페르소나 + 통계 + 메뉴 | 통계는 항상 0 가능                            | hydration 동안 splash | rare                                         |

## 시트·모달

> ⚠ **v1.0 현황:** 이 절의 세 시트는 미구현/상이(§시트 콘텐츠 사양 주석·상단 편차표 참조). 특히 "페르소나 변경 시트: 선택 즉시 적용 + 자동 닫기"는 사실과 다르다 — 실제는 **온보딩 화면 재진입**. 실제 존재 시트는 Detail 학비/연봉 선택 시트뿐.

- **❓ 가정값 시트** (Compare hero 우측 ❓ 탭): bottom sheet, 라운드 22 top corners, navy text on white. 평균 가정 본문 + 닫기 버튼.
- **페르소나 변경 시트** (설정 "변경" 탭): 3개 옵션 라디오, 선택 즉시 적용 + 자동 닫기 + 토스트.
- **출처 보기**: full-screen modal (Stack.Screen `presentation: 'modal'`). 출처 카드 리스트(이름·URL·접근일).
  - ⚠ **v1.0 현황:** modal 미사용. 설정 메뉴에서 `/sources` → `/sources/[cityId]` 로 **일반 Stack push** 하며, 이탈은 상단 ← / iOS swipe-back 이다 (ADR-071 결정 3).
- 모든 시트는 swipe-to-dismiss + 명시적 닫기 버튼 둘 다 제공.

## 토스트

> ⚠ **v1.0 현황:** 토스트 컴포넌트 미구현. 명시된 사용처 중 실제 화면 피드백은 새로고침 rightText 상태('갱신 중…'/'갱신 실패'/갱신일) 뿐이다. 비교 탭 진입 시의 네이티브 `Alert` 는 ADR-089 로 없어졌다 (탭이 선택 화면이 되어 안내할 것이 없다). 즐겨찾기/페르소나 변경 토스트는 없다. (상단 §v1.0 구현 현황)

- 위치: 화면 상단 (status bar 아래) 또는 하단 (탭 바 위) — 일관 정책: **하단** (사용자 손가락 가까움).
- 타입: `success` (orange), `error` (navy + 빨강 텍스트 미사용 — 우리 팔레트 안에서 dim navy), `info` (light bg).
- 기간: 2.5s 자동 dismiss. 탭으로 즉시 dismiss 가능.
- 사용처: 데이터 새로고침 결과, 즐겨찾기 add/remove, 페르소나 변경 결과, 신고 전송 (v1.1).
- 금지: 성공/완료에 stack 쌓이는 토스트 (도배 방지: 같은 메시지 2회 연속 → 1개만 표시).

## 스플래시 / 앱 아이콘

- 스플래시: `assets/splash.png` — `#FC6011` 배경 + 흰색 "살까말까?" 워드마크(중앙). app.json splash `backgroundColor` 도 `#FC6011`. orange/white 토큰으로만 구성, gradient 금지.
- 앱 아이콘: `#FC6011` 정사각 1024×1024, 가운데 흰색 "살까말까?" 워드마크. iOS round corner 처리는 시스템에 위임.
- 다크 모드 변형: v1.0 미지원 (시스템에서 라이트 강제 — `app.json` userInterfaceStyle: "light").

## 접근성

- **다이나믹 타입**: 시스템 글자 크기 반영 (`allowFontScaling` 기본 true 유지). 다만 hero 카드의 squeeze 방지 위해 `maxFontSizeMultiplier={1.4}` 등 상한 둘 수 있음.
- **VoiceOver / TalkBack**: 모든 카드는 `accessibilityLabel` 으로 도시·항목·배수·차액을 한 문장으로. 예: "밴쿠버 월세, 서울 70만원 대비 180만원으로 약 2.6배."
- **터치 타겟**: 최소 44×44 (iOS HIG). 작아 보이는 chevron 행도 패딩으로 보장.
- **색 대비**: 본문(navy on white) WCAG AA 통과. 배수 색 단독으로 정보 전달 금지(앞서 명시).
- **광고 배너**: 컨테이너 `accessibilityLabel="광고"` + `accessibilityRole="none"` — SDK 배너 뷰가 자체 라벨을 가진다 (ADR-077).

## 모션

- 허용: fade-in (200ms), slide-up (250ms ease-out), card press scale (100ms).
- 금지: 이외 모든 자동 재생 애니메이션. 특히 무한 반복 모션, 글로우, 호흡, 회전.

## 아이콘

- 22개 SVG (목록은 `docs/design/README.md` §Assets 참조). 단일 `<Icon name="..." />` 컴포넌트로 통일.
- stroke 1.8~2.2px (상세 축 안내 화살표만 2.4 — 몸통이 긴 모양이라 주인이 고른 굵기), viewBox 24×24, 라이브러리(lucide / heroicons) 도입 금지(디자인 1:1 매칭이 우선).

## 변경 시

토큰·타이포·인터랙션 룰 변경은 디자인 의도가 바뀌는 일이다. 다음 절차로:

1. `docs/design/README.md` 와 정합성 확인 (그쪽이 1차 출처)
2. 변경이 의도적이면 `docs/adr/NNN-<slug>.md` 새 파일 + `docs/ADR.md` 인덱스 행 추가 + 본 문서 갱신
3. 영향받는 컴포넌트 테스트 동시 갱신 (snapshot)
