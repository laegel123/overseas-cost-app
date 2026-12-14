# E2E 검증 계획 (Maestro) — 배치별 런북

이 문서는 **다른 세션에서 하나씩 검증**하기 위한 운영 가이드다. 플로우 저작은 완료됐고,
여기서는 "어떤 순서로 · 무엇을 전제로 · 무엇을 관찰하고 · 무엇을 조심할지"를 배치 단위로 정리한다.

- 정식 인벤토리(체크리스트): `docs/TESTING.md §18-A`
- 러너/빌드 전제: `.maestro/README.md`
- 도입 근거: `docs/adr/066-maestro-e2e.md`
- `maestro-debugger` 에이전트에 넘길 때 `ad-banner` 가 요소 트리에 추가됐음을 프롬프트에 명시 — 홈·비교·상세 ready 화면 하단, 광고 로드 전에는 높이 0 으로 접혀 있다 (ADR-077).

---

## 0. 검증 전 1회 준비

```bash
# dev build 설치 (최초 1회, ios/ 생성 — 수 분)
npx expo run:ios --device "iPhone 17 Pro"
# Metro 유지 (debug 빌드는 JS 를 Metro 에서 로드) — 별도 터미널
npm run dev
```

> 이미 이 세션에서 dev build 설치 + Metro 기동은 완료된 상태다. 새 세션이라면 위 2단계를 먼저.

> ⚠ **설치된 것이 Release 빌드면 flow 는 옛 코드를 검증한다.** Release 빌드는 번들 내장
> `main.jsbundle` 로 떠서 Metro 를 무시하는데 `npm run e2e:check` 는 이를 통과시킨다
> (GOTCHAS §7 의 false-green). `ls "$(xcrun simctl get_app_container <UDID>
> com.laegel.overseascostapp)/main.jsbundle"` 가 파일을 찾으면 **Debug 빌드를 다시 깔아야**
> 한다. 2026-11-27 city-pair-compare step 4 가 이 상태라 신규 flow 를 실기 검증하지 못했다
> (스토어 1.1.0 Release 빌드가 깔려 있었다).

## 실행 방법 (배치 단위)

```bash
npm run e2e:smoke                         # 스모크만 (파이프라인 확인)
maestro test .maestro/flows/01-onboarding # 배치 하나
maestro test .maestro/flows/03-compare/unified-categories.yaml  # 단일 flow
maestro test --include-tags compare       # 태그로 선택
npm run e2e                               # 전체 (smoke + flows/**)
```

권장: **스모크 → 01 → 02 → … → 07 순서**로 하나씩. 앞 배치(온보딩·홈)가 통과해야 뒤 배치의
전제(홈 진입·검색)가 성립한다.

---

## 1. 배치별 검증 포인트 · 리스크

### 00 smoke — ✅ 이미 통과
파이프라인(Maestro↔dev build↔Metro) sanity. 실패 시 이후 전부 무의미하니 항상 먼저.

### 01-onboarding
- **관찰(ADR-067):** 온보딩은 **도시 선택**이다. `city-select` — 도시 탭 → 서울 vs 그 도시 Compare 직행 + 즐겨찾기 반영. `onboarding-once` — 1회 통과 후 재실행 시 온보딩 skip(`onboarding:v1` 영속).
- **리스크:** 도시 선택 온보딩은 **즐겨찾기를 반드시 1건 남긴다** → 즐겨찾기·최근의 '빈 상태' 전제 플로우(empty-states / favorite-toggle 말미)와 근본적으로 양립 불가. onboard.yaml 공통 전제는 밴쿠버(시드 보장)로 고정 — 별도 로컬 검증 세션에서 빈-상태 플로우 재작성 필요(아래 §3). (옛 `tabs-empty-alert` 도 이 목록이었다 — ADR-089 로 `tabs-compare-empty` 가 되면서 빈 상태 판정이 즐겨찾기·최근과 무관한 `comparePair:v1` store 로 옮겨가 충돌이 사라졌다.)
- **ATT 관찰(ADR-077, admob-banner-ads step 5):** 도시 선택 → Compare 도착 후에도 ATT 다이얼로그 **미표시**. 원인은 샘플 App ID(IDFA 메시지 없음)만이 아니다 — Maestro `launchApp` 기본 permissions(all allow)가 실행 시각에 시뮬레이터 TCC.db 에 `kTCCServiceUserTracking` 허용을 미리 기록하므로 **Maestro 실행에서는 IDFA 메시지 게시 여부와 무관하게 ATT 가 구조적으로 뜨지 않는다.** 그래서 `common/onboard.yaml` 에 ATT `optional: true` 탭을 넣지 않았다. 실 App ID + IDFA 메시지 게시 후라도 `launchApp` 에 추적 권한을 허용하지 않는 `permissions` 를 지정하는 flow 를 만들 때에만 ATT 가 뜰 수 있으니, 그때 optional 탭을 추가한다. ATT 실제 노출 확인은 `docs/TESTING.md §18.9` 수동.

### 02-home
- **관찰:** 한글/영문 검색, 빈 결과, 검색어 clear, 권역 필터, 빈 상태 문구.
- **리스크:** 검색·필터는 밴쿠버(시드 보장)로만 단정. 다른 도시는 네트워크 의존이라 assert 대상에서 제외함.
- **리스크(광고, ADR-077):** 하단 배너(로드 시 높이 발생)로 스크롤 거리가 달라질 수 있음. 스크린샷에 'Test Ad' 라벨은 정상(dev 빌드).

### 03-compare
- **관찰(ADR-067):** hero, **통합 6 카테고리**(페르소나 분기 없음 — `unified-categories`: 학비·비자 항상 노출, tax 는 데이터 부재로 숨김), 차이 3중 인코딩, 뒤로가기.
- **관찰(ADR-089, 신규 2개):** `city-pair` — 비교 탭에서 밴쿠버·토론토를 골라 `/compare/toronto?base=vancouver` 진입(제목 `밴쿠버 vs 토론토`, 즐겨찾기 별 없음, tax 카드 숨김, 뒤로 가면 두 칸 유지). `city-pair-seoul-normalize` — 서울을 **오른쪽** 칸에 넣어도 `/compare/tokyo` (서울 모드)로 열려 제목이 `서울 vs 도쿄` 이고 별이 다시 생긴다. 칸의 좌우 순서는 사용자가 고른 그대로 남는다.
- **관찰(ADR-103 step 4):** 비교 화면 표기가 상세와 한 벌이 됐다 — 제목 아래 환율 부제 대신 **환율 띠**(`compare-rate`, `open-and-hero` 에서 단정), 주황 합계 카드 대신 **남색 합계 카드**(testID `compare-hero` 유지), 항목 카드의 배수 대신 **퍼센트 차이**(`compare-pair-<카테고리>-diff`). 카드·토글 testID 는 그대로라 나머지 03 flow 는 손대지 않았다.
- **관찰(ADR-108):** 포함 토글이 없어지고 월세·식비·교통은 한 목록(`compare-main-list` + 축 안내 `compare-axis`), 학비·비자는 "기타 알아보기"(`compare-extra-list`)의 줄이 됐다. 줄 testID(`compare-pair-<카테고리>`)는 그대로라 03·05·07 flow 의 탭·단정은 유효하고, `open-and-hero`·`city-pair` 에 두 목록과 축 안내 단정을 더했다. 학비·비자 줄에는 `-diff`·`-bar` 가 없다.
- **리스크:** `multiplier-encoding` 은 옛 정규식 `↑\d.*×`(hero 배수) 를 쓸 수 없다 — 배수 표기가 없어졌다. 대신 월세 카드의 차이 표기(`compare-pair-rent-diff`)에 `[+−]\d+%|\d\.\d배|비슷` 을 건다. 세 모양 중 어느 쪽이 나올지는 실시간 환율·데이터에 달렸고(서울<밴쿠버라 방향은 고정), **환율 로드 완료 후**라야 카드가 렌더된다(로딩 넘어갈 시간 필요, Maestro 기본 대기로 흡수). 카드 Pressable 의 `accessibilityLabel`('월세 비교 카드')이 자식 텍스트를 가릴 수 있으나(GOTCHAS §5) `-diff` 는 실기에서 트리에 노출됐다(2026-12-14 검증).
- **리스크(도시끼리):** 도시 목록 시트는 21행 × `max-h-[420px]` 이라 가나다순 10번째 이후(토론토 18·서울 13)는 화면 밖이다 → `scrollUntilVisible` 필수(이미 보이면 즉시 통과). 시트 오픈 단정은 `compare-tab-picker-body`(접두사 전개 — GOTCHAS §3).
- **리스크(광고, ADR-077):** 하단 배너(로드 시 높이 발생)로 스크롤 거리가 달라질 수 있음. 스크린샷에 'Test Ad' 라벨은 정상(dev 빌드). 비교 탭 선택 화면에는 배너가 없다(ADR-089).

### 04-favorites-recent
- **관찰:** ⭐ 토글 → 홈 카드, 최근 누적, 즐겨찾기 탭 목록 → Compare (ADR-084).
- **관찰(ADR-089, 비교 탭 redirect 제거):** `tabs-compare-empty`(옛 `tabs-empty-alert`) — 비교 탭 → 선택 화면, 두 칸이 비어 `비교하기` 비활성(탭해도 화면 전환 없음) + 옛 Alert 미표시. `tabs-compare-select`(옛 `tabs-populated-redirect`) — **최근 본 도시가 있어도** redirect 하지 않고 선택 화면이 뜬다(`compare-screen`·`서울 vs 밴쿠버` 미표시). 단축이 되살아나는 회귀를 지키는 가드다.
- **리스크:** 탭 바는 라벨 텍스트로 탭한다 — 커스텀 `BottomTabBar` 는 `accessibilityLabel` = 라벨('비교'/'즐겨찾기')만 주고 testID 를 주지 않으며, Expo Router 기본 탭바의 `'비교, tab, N of M'` 형식이 **아니다**(admob step 9 에서 옛 `'비교, tab.*'` 매칭이 실패한 원인). 선택 화면의 `도시끼리 비교`·`비교하기` 는 전체 매칭(GOTCHAS §1)이 아니라 `'비교'` 와 충돌하지 않지만, 탭은 홈에서만 누른다.

### 05-detail
- **관찰:** 식비 상세, 월세 인라인 선택(요약 카드 반영), 학비 줄 선택 + 직접 입력 시트, 세금 no-data, 비자 상세, 출처.
- **관찰(ADR-103 step 2, 신규 1개):** `category-transport` — 교통 상세가 식비와 같은 차이 목록 구성인지. 요약 카드가 만원 합계가 아니라 "평균" 차이(`detail-hero` + 텍스트 `평균`), 환율 띠(`detail-rate`), 차이순 목록(`detail-transport-list` + `detail-row-monthlyPass`), 출처 띠(`detail-sources`). 교통은 Compare 카드 3번째라 탭 전에 `scrollUntilVisible` 이 필요하다(식비는 2번째라 바로 보인다).
- **관찰(ADR-103 step 3·5·6):** `rent-inline-cycle` 은 섹션이 아니라 `detail-rent-list` + 요약 카드 문구로, `tuition-sheet` 는 시트 preset 이 아니라 **학교 줄 탭**(`detail-row-tuition-<학교>`) + 맨 아래 '직접 입력' 줄로 재작성됐다. `category-visa`(신규)는 서울 0원이라 퍼센트가 없는 **금액 요약 카드**를 본다(`밴쿠버 비자 신청 수수료` + `한 번 드는 비용`, 목록은 ADR-110 으로 없어졌다. 비자는 Compare 화면 아래쪽이라 `scrollUntilVisible` 필요).
- **관찰(ADR-089, 신규 1개):** `city-pair-tuition` — 도시끼리 학비 상세. 도시마다 선택 줄 1개(`detail-picker-city-vancouver` / `-toronto`), 서울 모드의 `detail-picker-change-tuition` 줄은 없음, hero caption 은 `학비 · 선택 항목`. 밴쿠버만 SFU 로 바꿔도 토론토 선택값은 그대로다(시트에 토론토 학교만 뜨고 SFU 는 없다).
- **리스크(도시끼리 학비):** 선택 줄에 적힌 학교명은 Pressable 의 `accessibilityLabel`('밴쿠버 학교 변경')에 가려 접근성 트리에 없다(GOTCHAS §5 — VoiceOver 로도 현재 선택을 읽을 수 없는 접근성 갭). 그래서 선택 반영은 **차이 텍스트**(`detail-row-tuition-pair-diff` — ADR-103 step 5 로 배수 `-mult` 에서 바뀌었다)로 검증한다. 밴쿠버·토론토가 모두 CAD 라 KRW 환산이 약분돼 차이가 환율과 무관한 것이 전제다 — `+33%`(UBC 45,000 vs U of T 60,000) → `+88%`(SFU 32,000 vs 60,000). 학비 데이터가 갱신되면 두 리터럴도 갱신 필요.
- **리스크(중요):**
  - `tax-nodata` 는 **deep link**(`overseascost://detail/vancouver/tax`)에 의존한다. tax 카드가 어디에도 안 떠(데이터 전무) UI 로는 도달 불가하기 때문. dev client 에서 openLink 라우팅이 앱 내부로 이어지지 않으면(런처 가로채기) 이 flow 는 **'데이터 추가 전 검증 보류'**로 처리하고 TESTING §18-A 에 사유 기록.
  - ~~섹션 testID 에 한글 라벨 사용(`detail-section-외식` 등)~~ — ADR-103 step 6 으로 `detail-section-*` 이 전부 없어졌다. 지금 상세의 앵커는 `detail-<카테고리>-list` / `detail-row-<키>` 다. 한글 testID 는 시트(`detail-tuition-sheet-preset-<학교>`)에만 남아 있다.
  - 학교 preset testID 는 `detail-tuition-sheet-preset-UBC/SFU/BCIT`(data/all.json 밴쿠버 기준). 데이터 갱신으로 학교명이 바뀌면 이 리터럴도 갱신 필요.
- **리스크(광고, ADR-077):** 하단 배너(로드 시 높이 발생)로 스크롤 거리가 달라질 수 있음. 스크린샷에 'Test Ad' 라벨은 정상(dev 빌드).

### 06-settings
- **관찰:** 화면 구성, 데이터 새로고침, 외부 링크 이탈/복귀.
- **리스크:** `data-refresh` 는 네트워크 의존 — 성공값 대신 '갱신 실패' 미노출로 검증. `external-links` 는 **실제 메일 컴포저가 자동 검증 밖**(수동 관찰). 핸들러 동작 + 앱 복귀만 자동.
- **ADR-071 파급(2026-09-07):** `menu-sources`·`menu-privacy` 가 외부 링크에서 **인앱 화면 push** 로 바뀌었다. 설정에서 앱 밖으로 나가는 메뉴는 `menu-feedback`(mailto) 하나뿐이라 `external-links` 를 그 대상으로 재작성했다. 이전 판본은 `menu-privacy` 탭 후 `launchApp` → 홈을 단정했는데, 인앱 push 로 바뀐 뒤에도 `launchApp` 이 콜드스타트로 홈에 착지시켜 **통과하면서 아무것도 검증하지 않는 false-green** 이었다. 인앱 화면 검증은 08 배치가 담당.

### 07-visual-a11y
- **관찰:** 화면 스크린샷(온보딩/홈/Compare/상세×3/시트/설정/출처×2/처리방침). Hot tint·색·레이아웃·그림자 등 **색/픽셀은 사람이 눈으로 리뷰**.
- **산출물:** `.maestro/.artifacts/` 에 `01-onboarding.png` … `11-detail-rent.png` (11컷). 리뷰 후 UI_GUIDE 대비 시각 회귀 판단.
- **고침(2026-12-14):** `source-city-topbar-back` 뒤에 §8 재탭 가드가 없어 `sources-screen` 단정이 떨어졌다(09 컷 직후의 첫 탭 — 탭은 COMPLETED 인데 내비게이션이 유실). 같은 파일의 다른 세 탭과 같은 `runFlow: when visible` 가드를 붙여 해결.
- **관찰(ADR-103 step 7):** 상세의 세 모양을 모두 담는다 — 차이 목록(`04-detail-food`) · 고르는 목록(`11-detail-rent`, 신규) · 금액 크기 목록(`05-detail-tuition`). 월세는 Compare 첫 카드라 스크롤 없이 탭할 수 있고 Hot tint 확인 컷이기도 하다.
- **리스크(광고, ADR-077):** 하단 배너(로드 시 높이 발생)로 스크롤 거리가 달라질 수 있음. 스크린샷에 'Test Ad' 라벨은 정상(dev 빌드).
- 08~10 컷은 ADR-071 신규 화면(출처 목록/도시별 출처/처리방침). 도시는 **밴쿠버** — 학비·비자 출처가 있어 도시별 공공 출처가 실제로 렌더되는지 함께 본다.

### 08-sources-privacy (ADR-071 신규 화면)
- **관찰:** 설정 → `/sources` → `/sources/[cityId]` 2단계 드릴다운, 설정 → `/privacy`.
- **리스크:** 앵커 도시 선택이 데이터 소스에 민감하다. 밴쿠버는 **번들 시드에만 `tax` 출처가 있고** 원격 전량 데이터에는 21개 도시 모두 `tax` 가 0건이라, 밴쿠버를 앵커로 쓰면 `source-group-tax` 존재 여부가 갈려 flaky 해진다 → `sources-drilldown` 은 **서울** 고정. 처리방침은 정본(`src/lib/privacyPolicy.json`) 개정에 flow 가 끌려가지 않도록 문구 리터럴 대신 구조(섹션 수·번호·블록 testID)와 날짜 **형식**만 단정한다.

---

## 1-A. 도시 목록 시트에서 막히던 flow — 해결 (2026-12-14)

아래 6개(서브플로우 1 + flow 5)는 ADR-089 때부터 실기 통과 기록이 없었고 전부 비교 탭 선택 화면의 도시 목록
시트에서 `compare-tab-picker-body is visible` 단정으로 떨어졌다 (main 에서도 실패).

| flow | 비고 |
| --- | --- |
| `common/open-vancouver-toronto-compare.yaml` | 아래 두 flow 가 `runFlow` 한다 |
| `03-compare/city-pair.yaml` | ADR-089 |
| `05-detail/city-pair-tuition.yaml` | ADR-089 + ADR-103 step 5 |
| `03-compare/city-pair-seoul-normalize.yaml` | ADR-089 |
| `04-favorites-recent/tabs-compare-empty.yaml` | ADR-089 (시트를 열지 않는 flow — 실기 기록만 없었다) |
| `04-favorites-recent/tabs-compare-select.yaml` | ADR-089 (위와 같다) |

- **원인은 flow 가 아니라 앱의 접근성 결함이었다.** `BottomSheet` 의 backdrop `Pressable`(`accessibilityRole="button"`)
  이 시트 본체를 **자식으로 감싸고** 있었고, iOS 는 접근성 요소의 자손을 접근성 트리에 내지 않는다 — 시트가 다
  올라온 뒤에는 트리에 `…-backdrop` 하나만 남아 `…-body` 와 줄이 Maestro 에도 VoiceOver 에도 잡히지 않았다
  (`maestro hierarchy` 로 실기 확인). `tuition-sheet` 가 그동안 통과한 것은 단정이 시트가 올라오는 도중에 걸렸기 때문이다.
- **고친 것** (`src/components/BottomSheet.tsx`): backdrop 을 본체의 **형제**로 뺐다(화면 전체 `absoluteFill`, 그 위에
  본체). `accessibilityViewIsModal` 은 본체가 아니라 둘을 함께 감싸는 래퍼에 둔다 — 본체에 두면 iOS 가 backdrop
  ('시트 닫기')까지 트리에서 뺀다(이것도 실기에서 확인). flow 의 단정은 하나도 바꾸지 않았다.
- **실기 결과 (2026-12-14, iPhone 17 Pro · iOS 26.5 · Debug 빌드):** 위 6개 포함 03-compare 6개·05-detail 8개 전부
  통과, `04` 의 `tabs-compare-*` 2개와 `07-visual-a11y/screenshots`(backdrop 을 id 로 탭해 닫는다)도 통과.
  창 안(제목)을 눌러도 닫히지 않고 배경을 누르면 닫히는 것, 직접 입력 창이 키보드 위로 올라오는 것도 확인했다.
  세금 선택 창은 실데이터가 없어(21개 도시 전부) 실기에서 열 수 없다 — 같은 `BottomSheet` 라 단위 테스트로만 덮는다.
- (기록) 03·05 flow 11개(`back-nav`·`multiplier-encoding`·`open-and-hero`·`unified-categories` + `category-food`·
  `category-transport`·`category-visa`·`rent-inline-cycle`·`sources`·`tax-nodata`·`tuition-sheet`)는 2026-12-14
  step 7 에서 실기 재통과했다. `07-visual-a11y/screenshots` 도 11컷 전부 통과.
- **한 배치를 길게 돌리면 앱이 한 번씩 죽는다.** 2026-12-14 배치 실행에서 `category-food` 가
  `Application … is not running`(launchApp 직후)으로, 뒤따른 `tax-nodata` 가 `home-screen` 단정으로 떨어졌는데
  둘만 다시 돌리니 바로 통과했다. 상세 화면과 무관한 **런타임 flake** 다 — 배치가 통째로 실패하면 떨어진
  flow 만 따로 한 번 더 돌려 보고 판단한다.

---

## 2. 수동 관찰 항목 (Maestro 자동 밖)

아래는 flow 로 커버 불가 → 검증 세션에서 시뮬레이터/실기로 눈 확인:

- 배수/hot 카드의 **orange/navy 색** 구분 (인코딩의 '색' 축; 화살표+숫자 축은 자동 검증됨)
- 카드 press micro-interaction(scale), 가로 스크롤 감속, 시트 swipe-to-dismiss 자연스러움
- 스플래시(네이티브, 콜드 스타트 시 짧게 — 타이밍상 자동 캡처 어려움)
- 외부 링크 목적지(개인정보 HTML / GitHub 출처 / mailto 컴포저) 실제 오픈
- 오프라인/비행기 모드 fallback(시드 데이터 동작) — Maestro 네트워크 토글 미지원 → `docs/TESTING.md §18.2` 수동 항목과 연계
- 광고·동의 흐름 (ADR-077) — 상세 체크리스트는 `docs/TESTING.md §18.9`: (1) iOS 첫 실행 → 도시 선택 → Compare 에서 IDFA 설명 → ATT 순서, 허용/거부 각각 배너 (2) EEA 디버그 지역으로 GDPR 폼 + 설정 `menu-ads-privacy` 노출 (3) 비행기 모드에서 배너 슬롯 0 높이 (4) 온보딩·설정·출처·개인정보 화면에 배너 없음 (5) 로딩·에러 화면에 배너 없음

---

## 3. 문서-구현 격차 (E2E 저작 중 발견)

flow 는 **실제 구현 기준**으로 작성했다. 아래는 PRD/UI_GUIDE 스펙에는 있으나 현재 빌드에
**미구현이거나 다른** 항목 — 스펙 갱신 또는 구현으로 후속 정합 필요(별도 작업, 본 E2E 범위 밖):

> **ADR-067(페르소나 제거):** 페르소나 개념 자체가 삭제됐다. 온보딩=도시 선택, Compare=통합
> 6 카테고리, 설정=데이터 최신화 카드. 아래 페르소나 관련 행은 "폐기"로 갱신. 다만 도시 선택
> 온보딩은 즐겨찾기를 1건 남겨 **빈-상태 전제 플로우(empty-states / favorite-toggle 말미)와
> 양립 불가** → 별도 로컬 검증 세션에서 재작성 필요(신규 격차). 옛 `tabs-empty-alert` 도 이
> 목록이었으나 ADR-089 로 `tabs-compare-empty` 가 되면서 빠졌다 — 비교 탭의 빈 상태는
> 즐겨찾기·최근이 아니라 별도 store(`comparePair:v1`)로 판정한다.
>
> **ADR-089(비교 탭 = 두 도시 선택 화면):** PRD 의 "비교 탭 = 마지막으로 본 비교 도시로 이동"
> (ADR-041 의 라우팅 단축) 은 폐기됐다. PRD 는 수정 금지라 격차가 남으며, 정본 기록은
> ADR-089 다. flow 는 구현 기준(선택 화면 + `?base=`)으로 검증한다.

| 스펙(PRD/UI_GUIDE) | 현재 구현 | E2E 처리 |
| --- | --- | --- |
| 토스트(즐겨찾기/새로고침) | 토스트 컴포넌트 없음. 탭 redirect 안내 `Alert` 도 ADR-089 로 제거 → 화면 피드백은 설정 새로고침 rightText 뿐 | 상태 변화로 검증, 토스트 assert 안 함 |
| 비교 탭 = 마지막 비교 도시로 이동(PRD) | 비교 탭 = 두 도시 선택 화면 (ADR-089) | 선택 화면 기준으로 검증 (`city-pair*`, `tabs-compare-*`) |
| 페르소나 개념 전반(ADR-067로 폐기) | 온보딩=도시 선택 · Compare=통합 6 카테고리 · 설정=데이터 최신화 카드 | 도시 선택/통합 카테고리로 검증 |
| hero ❓ '가정' 시트(Sheet A) | Compare hero 에 ❓ 없음(footer '항목 단가 합'만, ADR-075) | 미검증(구현 없음) |
| '출처 보기' 모달(Sheet C) | 모달 없음. 상세·비교 모두 화면 하단 **출처 띠**(ADR-102 → ADR-103 step 4 — Compare 의 비활성 '출처 보기 →' 줄도 없어졌다) | 출처 띠(`detail-sources` / `compare-sources`)로 검증 |
| 의료 카테고리 | 코드에 의료 카테고리 없음 | 미검증 |
| 세금/실수령 해피패스 | tax 데이터 전무(21개 도시 모두) → 카드 숨김 | no-data 경로만(deep link) |
| 오프라인/신선도 배지 | 화면에 배지 미구현 | 미검증 |
| 빈 상태/검색 문구 리터럴 | 문서와 다른 실제 문구 사용 | 구현 문구로 assert |
| 빈-상태 전제 플로우(신규) | 도시 선택 온보딩이 즐겨찾기 1건 강제 → 빈 상태 도달 불가 | 로컬 검증 세션에서 재작성 |

> 이 표는 "테스트가 약하다"가 아니라 **"구현이 스펙보다 단순하다"**는 사실의 기록이다.
> 정합 방향(스펙을 구현에 맞춰 내릴지, 구현을 스펙까지 올릴지)은 제품 결정 사항.
