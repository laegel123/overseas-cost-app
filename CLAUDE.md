# 프로젝트: 해외 생활비 비교 앱 (overseas-cost-app)

서울 거주 한국인이 유학·취업 등 해외 이주 준비 시 **서울 vs 해외 도시**의 생활비를 항목별로 1:1 비교하는 모바일 앱. 비교 탭에서는 **해외 도시끼리**(예: 밴쿠버 vs 토론토) 직접 맞붙여 볼 수도 있다 (ADR-089). 출시 도시 27개 + 서울 (v1.0 의 20개 + 댈러스·오스틴 ADR-111 + 시카고 ADR-113 + 캘거리·애틀랜타 ADR-116 + 워싱턴 DC·샌디에이고 ADR-120). 사이드 프로젝트, 무료 인프라로 시작. 자세한 요구사항은 `docs/PRD.md` (단, 페르소나 관련 요구는 ADR-067 로 폐기 — 아래 참조).

## 기술 스택

- **React Native (Expo Managed Workflow)** + **Expo Router** (파일 기반 라우팅)
- **TypeScript** (strict mode)
- **NativeWind v4** (Tailwind for RN)
- **Zustand + AsyncStorage** (도메인별 영속화 스토어 — onboarding / favorites / recent / settings)
- 데이터: **GitHub raw JSON + 24h TTL 캐시 + 번들 시드 fallback**
- 환율: **open.er-api.com** (무료, API 키 불필요)
- 광고: **Google AdMob** (react-native-google-mobile-ads, UMP 동의 — ADR-077)
- 빌드·배포: **EAS Build + EAS Update**
- 테스트: **Jest + @testing-library/react-native**
- 폰트: Manrope, Mulish (Google Fonts) + Pretendard (한국어 fallback)

## 아키텍처 규칙

- **CRITICAL**: 모든 디자인 토큰(색·폰트·간격·라운드·shadow)은 `tailwind.config.js` + `src/theme/tokens.ts` 단일 출처에서만 정의한다. 컴포넌트에 매직 넘버 색상값을 직접 박지 않는다.
- **CRITICAL**: 외부 데이터(도시 JSON, 환율)는 반드시 `src/lib/data.ts` / `src/lib/currency.ts` 를 경유한다. 컴포넌트가 `fetch` 를 직접 호출하지 않는다.
- **CRITICAL**: 광고 SDK(`react-native-google-mobile-ads`)는 `src/lib/ads.native.ts` 와 `src/components/AdBanner.native.tsx` 만 import 한다 (ESLint 강제). 광고는 홈(`app/(tabs)/index.tsx`)·비교(`app/compare/[cityId].tsx`)·상세(`app/detail/[cityId]/[category].tsx`) **ready 상태**의 `Screen footer` 에만 둔다. 온보딩·설정·출처·개인정보 화면과 **비교 탭 선택 화면**(`app/(tabs)/compare.tsx` — 여기서 말하는 '비교' 가 아니다, ADR-089), loading·error 화면에 광고 금지. 개발·프리뷰 빌드는 `EXPO_PUBLIC_ADS_TEST=1` (테스트 광고 단위). 개인정보 처리방침 '광고' 섹션의 수집 항목이 SDK 실태와 어긋나면 안 된다 (ADR-077).
- **CRITICAL**: 데이터는 **공공 출처에서 자동으로** 만 갱신한다 (ADR-032). 정부 통계 API·공식 정부 페이지·공식 교통공사·공식 대학 페이지 외 출처 (Numbeo·Expatistan·Zillow·Kijiji·Yelp 등 상업 플랫폼) 사용 금지. 자동 fetch 는 `scripts/refresh/<source>.mjs` + GitHub Actions cron 으로만 (수동 큐레이션 금지).
- **CRITICAL**: 페르소나(유학생/취업자/모름) 개념은 **제거됨** (ADR-067). 모든 사용자가 통합 뷰(rent·food·transport·tuition·tax·visa 6 카테고리)를 본다. Compare 는 페르소나로 분기하지 않고, 온보딩은 페르소나 선택이 아니라 **도시 선택**이다. hero 합계는 **언제나 rent/food/transport 만** 더한다 — 포함 토글은 없다 (ADR-108). tuition/tax/visa 는 비교 화면 "기타 알아보기" 목록에 금액만 낸다. 새 코드는 페르소나를 되살리지 말 것. 이력: ADR-067(ADR-062 부분 supersede), `docs/plans/persona-removal-city-onboarding.md`.
- **CRITICAL**: 비교·상세 화면의 **기준 도시(왼쪽)는 query param `?base=<도시 id>`** 다 (ADR-089). 생략하거나 `seoul` 이면 서울 모드 = 종전 동작과 완전히 동일해야 한다 (기존 링크·테스트·Maestro flow 불변). **서울은 항상 왼쪽** — 서울을 대상(오른쪽)에 두면 `0 ÷ 값` 배수로 `formatMultiplier`·`isHot` 이 throw 하므로 그 조합을 만들지 않고 서울 모드 주소로 정규화한다. 비교 탭(`app/(tabs)/compare.tsx`)은 두 도시를 고르는 선택 화면이고 **광고를 넣지 않는다**. 도시끼리 모드에서는 학비·세금 선택값을 도시별로 따로 적용하고, 한쪽만 결측이면 `—` + 배수 없음 + hero 합계 제외(0원으로 표시 금지)다.
- **CRITICAL**: 상세·비교 화면의 금액은 **원 단위**(`formatKRWFull`)이고 차이 표기(퍼센트·`N.N배`·'비슷')·막대 기준은 `src/lib/priceDiff.ts` 단일 출처다 (ADR-103). 만원 표기(`formatKRW`)·배수(`↑1.9×`)는 이 두 화면에서 쓰지 않는다 — 홈·즐겨찾기(`FavCard`·`RecentRow`·`homeTotals`)와 세금 선택 창은 **범위 밖**이라 옛 표기 그대로다.
- **CRITICAL**: Hot 규칙 — 배수 ≥ 2.0× 면 `hot=true` (아이콘 박스 orange tint, 배수 텍스트 orange). 단일 함수 `isHot(mult)` 로 일관 판정.
- **CRITICAL**: TypeScript `strict` 모드 유지. `any` 사용 금지(불가피하면 ADR 추가). 외부 라이브러리 타입은 `unknown` + 타입 가드로 처리.
- **CRITICAL**: 에러는 삼키지 않는다. 네트워크·파싱·검증 실패는 명시적 에러 타입(`UnknownCurrencyError`, `CityParseError`, `CitySchemaError` 등)으로 throw 하고 화면 단에서 ErrorView 또는 inline 배지로 노출. silent fail 금지.
- 디렉터리 분리: 화면은 `app/` (Expo Router), 컴포넌트 `src/components/`, 스토어 `src/store/`, 라이브러리 `src/lib/`, 타입 `src/types/`, 테마 `src/theme/`, 시드 데이터 `data/seed/`, 도시 JSON `data/cities/`.
- 색상에만 의존하지 않는 정보 표기 (배수 `↑1.9×` 처럼 **화살표 + 숫자 + 색상** 3중 인코딩).
- 한국어 문구를 1차로 사용한다. 영어 fallback 은 도시 영문명·통화 코드처럼 본질적으로 영어인 경우에만.

## 네이밍·코드 스타일

- 컴포넌트: `PascalCase.tsx` (1파일 1컴포넌트 원칙)
- hook·util: `camelCase.ts` (`useFoo`, `formatKRW`)
- 타입: `PascalCase` (`CityCostData`)
- 상수: `SCREAMING_SNAKE_CASE` (`MAX_RECENT = 5`)
- 폴더: `camelCase` 또는 `kebab-case` 일관 (현재 `kebab-case` 채택)
- import 순서: 1) RN/Expo 표준 → 2) 외부 라이브러리 → 3) `src/` alias → 4) 상대 경로. ESLint 가 강제.

## 개발 프로세스

- **CRITICAL**: 새 lib·컴포넌트·화면 추가 시 같은 step 안에서 **테스트를 함께 작성**한다 (TDD 지향). 신규 모듈은 반드시 `docs/TESTING.md` §7 인벤토리에 항목을 추가. 인벤토리 누락 = step 미완.
- **CRITICAL**: 커밋 메시지는 conventional commits — `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`. 하네스가 자동 생성하는 메시지 (`feat(<phase>): step N — <name>`) 도 이 규칙을 따른다.
- **CRITICAL**: 새 외부 의존성·결정 사항은 `docs/adr/NNN-<slug>.md` 새 파일 추가 + `docs/ADR.md` 인덱스 행 추가 후 도입.
- 각 step (하네스 framework) 종료 시 `phases/<phase>/index.json` 의 해당 step status 를 `completed` / `error` / `blocked` 로 업데이트한다. 자세한 규칙은 `README.md` 와 `phases/improve-harness-dx/step{0,1}.md` 의 모범 사례 참고.
- 디자인 1차 출처는 `docs/design/README.md` 의 토큰·타이포·컴포넌트 명세. JSX hifi 파일들은 시각·구조 참고용이며 **웹 React 코드라 그대로 가져다 쓸 수 없다**(div/className → View/Text + NativeWind 포팅 필요).
- 데이터 추가/갱신은 `docs/DATA.md` 의 큐레이션 절차를 따른다. 출처 미기재 데이터 추가 금지.

## 명령어

```bash
npm install --legacy-peer-deps   # ADR-044: expo-router 6 의 react-server-dom-webpack peerOptional 충돌 회피
npm run dev         # Expo 개발 서버 — Expo Go 불가 (네이티브 모듈). `npx expo run:ios` dev build 필요
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm test            # Jest (--passWithNoTests 허용)
npm run build       # eas build — 요청 시에만 실행
```

하네스 명령:

```bash
python3 scripts/execute.py status                       # 전체 phase 현황
python3 scripts/execute.py run <phase>                  # phase 실행
python3 scripts/execute.py run <phase> --once           # pending step 1개만 실행 후 종료 (ADR-073)
python3 scripts/execute.py reset <phase> [--step N]     # 실패 step 리셋
python3 scripts/execute.py init <phase> --steps N --project overseas-cost-app
npm run test:harness                                    # 하네스 pytest — scripts/execute.py 수정 시 필수 (npm test 에 미포함)
```

## 문서 색인

- `docs/PRD.md` — 제품 요구사항 (단일 출처, 수정 금지)
- `docs/ARCHITECTURE.md` — 디렉터리 구조, 데이터 흐름, 라우팅·상태·hydration·에러 핸들링
- `docs/UI_GUIDE.md` — 디자인 토큰, 타이포, 컴포넌트 사양, 인터랙션, 시트·토스트·스플래시, 안티패턴
- `docs/TESTING.md` — 테스트 정책, 모킹 규약, **모듈별 전체 테스트 인벤토리**, 엣지 케이스, 수동 e2e
- `docs/DATA.md` — 도시 JSON 스키마, 출처 정책, 자동화 정책, 환율 fallback chain
- `docs/DATA_SOURCES.md` — **28개 도시 × 카테고리별 공공 출처 매핑** (자동화 actionable 가이드)
- `docs/AUTOMATION.md` — **GitHub Actions 인프라, scripts/refresh 명세, 워크플로우, secrets, 변동 검증, 알림**
- `docs/RELEASE.md` — 버전·브랜치·EAS·스토어 제출·개인정보·고객지원·재해복구·마케팅
- `docs/ADR.md` — ADR 인덱스 (개별 결정은 `docs/adr/NNN-*.md`, 신규 결정은 새 파일 + 인덱스 행)
- `docs/design/README.md` — 디자인 토큰·5개 화면 명세 (구현 시 1차 참조)
- `docs/design/hifi/*.jsx` — 화면별 hi-fi mock (참고용, RN 포팅 필요)
- `phases/` — 하네스 phase 디렉터리. 모범 예시는 `phases/improve-harness-dx/`
