# Architecture Decision Records

해외 생활비 비교 앱의 비가역적 결정·트레이드오프를 기록한다. 각 결정은 `docs/adr/NNN-<slug>.md` 파일 1개로 관리하며, 본 문서는 전체 인덱스다.

**새 결정**: 다음 번호로 `docs/adr/NNN-<slug>.md` 새 파일을 만들고 아래 표에 1행 추가한다. 기존 ADR 을 뒤집을 때는 새 ADR 본문에 "Supersedes ADR-X" 를, 뒤집힌 ADR 상태 줄에 "Superseded by ADR-N" 을 명시한다.

## 철학

- **MVP 속도 > 완성도.** v1.0 은 "핵심 결정에 답을 주는 도구" 면 충분. 부가 기능은 v1.x 이후.
- **무료 인프라 우선.** 사이드 프로젝트라 운영비를 0 에 가깝게 유지한다. 출시 결정 후에만 결제(Apple/Google 개발자 계정).
- **외부 의존성 최소화.** 추가는 ADR 로 정당화. 제거는 가볍게.
- **데이터 정직성.** 추정치는 추정치라 명시하고, 출처를 숨기지 않는다.
- **단일 출처(Single Source of Truth)**: PRD → 기능, design/README → 시각, ADR → 비가역적 기술 결정.

## 인덱스

| ADR | 제목 | 상태 | 요약 |
|-----|------|------|------|
| [001](adr/001-mobile-first.md) | 모바일 앱 우선 (PWA·웹 보류) | Active | iOS·Android 네이티브 우선, 웹/PWA v2+ |
| [002](adr/002-react-native-expo.md) | React Native + Expo (Managed Workflow) 채택 | Active | Expo Managed + Expo Router 파일 기반 |
| [003](adr/003-nativewind-v4.md) | NativeWind v4 로 스타일링 | Active | Tailwind 클래스, 동적 토큰만 tokens.ts |
| [004](adr/004-zustand-asyncstorage.md) | Zustand + AsyncStorage (도메인별 스토어) | Active | 도메인 분리 스토어 + persist 미들웨어 |
| [005](adr/005-data-source-public.md) | 데이터 소스 — 수동 큐레이션 + 공공 데이터 | Active | Numbeo/Expatistan 직접 복제 금지 |
| [006](adr/006-fx-api-erapi.md) | 환율 API — open.er-api.com | Active | 무료 환율, 키 불필요, 일 1회 캐시 |
| [007](adr/007-target-korean-only.md) | v1.0 타겟 사용자 = 한국인 1국적 한정 | Active | 본국=서울, 다국적 v2+ |
| [008](adr/008-single-compare-mode.md) | 비교 모드 = 단일 (서울 vs 도시) | Active | 예산 시뮬레이터 보류 |
| [009](adr/009-no-accounts.md) | 사용자 계정·로그인 없음 | Active | 모든 데이터 AsyncStorage 로컬 |
| [010](adr/010-report-defer-v11.md) | 항목별 신고 기능 v1.1 로 미룸 | Active | v1.0 일반 피드백 이메일만 |
| [011](adr/011-no-analytics-v1.md) | 분석·추적 도구 v1.0 도입 안 함 | Superseded by ADR-077 (광고 부분) | GA·Amplitude·Sentry 0건 — 분석·오류 추적 미도입은 유효 |
| [012](adr/012-hifi-web-reference.md) | 디자인 hifi = 웹 React 레퍼런스 (RN 포팅) | Active | div→View, className→NativeWind |
| [013](adr/013-test-policy-jest-rntl.md) | 테스트 정책 — Jest + RNTL | Active | 표준 모킹, 신규 모듈 인벤토리 필수 |
| [014](adr/014-error-handling-typed.md) | 에러 핸들링 — 결정적 에러 타입 + no silent fail | Active | 명시적 throw, ErrorView 노출 |
| [015](adr/015-a11y-wcag-aa.md) | 접근성 최소 기준 — WCAG AA + VoiceOver | Active | 색 대비 + 다이나믹 타입 + a11y 라벨 |
| [016](adr/016-defer-darkmode-i18n.md) | 다크모드·다국어·푸시·딥링크 v1.0 미지원 | Active | userInterfaceStyle: light 강제 |
| [017](adr/017-perf-budget.md) | 성능 예산 — 콜드스타트 ≤3s / 번들 ≤5MB | Active | iPhone 12/Pixel 6 기준 |
| [018](adr/018-data-license-defer.md) | 데이터 라이선스 결정 보류 | Active | M6 출시 직전 확정 |
| [019](adr/019-versioning-semver.md) | 버전 전략 — SemVer + runtimeVersion 분리 | Active | 데이터 스키마 변경 시 bump |
| [020](adr/020-branch-strategy.md) | 브랜치 전략 — main + feat-<phase> | Active | 1인 운영, self-review |
| [021](adr/021-support-email-only.md) | 고객 지원 채널 — v1.0 이메일 단일 | Active | 인앱 신고 v1.1 (ADR-010) |
| [022](adr/022-schema-migration-key.md) | 스키마 마이그레이션 — AsyncStorage 키 v suffix | Active | 스키마 변경 시 새 키 + 구 키 정리 |
| [023](adr/023-update-eas-first.md) | 앱 업데이트 — EAS Update 우선 | Active | JS-only OTA, 네이티브만 스토어 심사 |
| [024](adr/024-logging-policy.md) | 로깅 정책 — prod console.log 제거 | Active | ESLint + Babel 자동 제거 |
| [025](adr/025-data-disclaimer.md) | 데이터 책임 한계 고지 | Active | 푸터·설정·스토어·이용약관 명시 |
| [026](adr/026-fx-fallback-chain.md) | 환율 fallback chain | Active | open.er-api → ECB → 한국은행 하드코딩 |
| [027](adr/027-data-definition-std.md) | 데이터 정의 표준 (메디안·시내·국제학생) | Active | 모든 도시 동일 기준 (DATA.md §11) |
| [028](adr/028-manual-curation.md) | 데이터 수집 = 100% 수동 큐레이션 | Superseded by ADR-032 | (폐기) v1.0 100% 수동 |
| [029](adr/029-hosting-fallback.md) | 데이터 호스팅 fallback — GitHub Raw + jsDelivr | Active | primary 실패 시 CDN 자동 시도 |
| [030](adr/030-data-sources-doc.md) | 도시별 데이터 출처 매핑 단일 문서 | Active | DATA_SOURCES.md 단일 출처 |
| [031](adr/031-fetch-single-batch.md) | 도시 데이터 fetch — 단일 batch 파일 (all.json) | Active | 21개 도시 1회 fetch |
| [032](adr/032-data-automation-public.md) | 데이터 수집 = 공공 출처 100% 자동화 | Active | GitHub Actions cron, 수동 금지 |
| [033](adr/033-auto-change-verify.md) | 자동 변경 검증 — 변동 폭 기반 PR/commit 분기 | Active | <5% commit, ≥30% outlier PR |
| [034](adr/034-i18n-prep.md) | i18n 준비 — 노출 한국어 단일 출처 | Active | strings.ko.ts + errors.ko.ts |
| [035](adr/035-visual-regression.md) | 시각 회귀 — 스냅샷 1차 방어 | Active | RNTL snapshot, Percy v2+ |
| [036](adr/036-error-msg-korean.md) | 에러 메시지 한국어 표준 | Active | errors.ko.ts 카탈로그, 존댓말 60자 |
| [037](adr/037-share-defer.md) | 공유 기능 — v1.0 미지원 | Active | v1.x Share.share 도입 검토 |
| [038](adr/038-city-picker-defer.md) | 도시 picker — quick-switch 미도입 | Active | back→홈→다른 도시 경로 |
| [039](adr/039-operator-absence.md) | 운영자 부재 시 절차 — 자동화 + 휴면 | Active | outlier PR 정체 시 stale 알림 |
| [040](adr/040-scale-infra-v2.md) | 사용자 1M+ 확장 시 인프라 전환 | Active | v1.0 무료, 1M+ 시 CDN 전환 검토 |
| [041](adr/041-bottom-tab-routing.md) | 하단 탭 동작 — 즐겨찾기·비교 라우팅 단축 | Superseded (ADR-084 · ADR-089) | 즐겨찾기 탭은 ADR-084, 비교 탭은 ADR-089 로 대체 |
| [042](adr/042-unit-1kg.md) | 사과·양파 단위 — 1kg 통일 | Active | 디자인 "1개"→데이터 1kg 유지 |
| [043](adr/043-worklets-stub.md) | react-native-worklets 빈 plugin stub | Superseded by ADR-044 | (폐기) SDK 52 우회책 |
| [044](adr/044-expo-sdk-54-upgrade.md) | Expo SDK 52 → 54 업그레이드 | Active | React 19 / RN 0.81 / Router 6 |
| [045](adr/045-seed-fixture.md) | v1.0 시드 = schema-pass fixture | Superseded (ADR-074) | 시드는 실데이터 21개 전량으로 전환 |
| [046](adr/046-fx-fallback-v1.md) | 환율 fallback v1.0 (1차+3차, 2차 ECB 보류) | Active | ECB 파싱 복잡 → v1.x 검토 |
| [047](adr/047-fx-baseline-quarterly.md) | FX_BASELINE 분기 갱신 정책 | Active | 분기 1회 한국은행 기준 갱신 |
| [048](adr/048-partial-schema-fail.md) | 부분 schema 실패 정책 (도시 제외 + warn) | Active | 개별 도시 실패 시 제외, 전체 X |
| [049](adr/049-seed-partial-availability.md) | 시드 fallback 부분 가용성 (서울+밴쿠버) | Active | 네트워크 실패 시 시드 2도시 |
| [050](adr/050-zustand-v4-persist.md) | zustand v4 채택 + persist 미들웨어 표준 | Active | v5 미채택, persist API 안정 |
| [051](adr/051-hydration-boundary.md) | hydration 합성 = 단일 boundary 함수 | Active | waitForAllStoresHydrated 패턴 |
| [052](adr/052-persist-parse-fail.md) | persist JSON.parse 실패 → hydration 미완 (defer) | Active | 타임아웃 시 부분 렌더 허용 |
| [053](adr/053-dev-web-bundling.md) | 개발용 web 번들링 활성화 | Active | Storybook·시각 검증용 web 빌드 |
| [054](adr/054-icons-lucide.md) | 아이콘 = lucide-react-native | Active | 22 아이콘, react-native-svg 의존 |
| [055](adr/055-safe-area-context.md) | SafeAreaView = safe-area-context 만 | Active | RN 표준 SafeAreaView 미사용 |
| [056](adr/056-home-mult-approx.md) | Home 카드 배수 = 단순화 총비용 근사값 | Active | Compare 정밀값과 별도, 근사 허용 |
| [057](adr/057-radius-token-split.md) | borderRadius 토큰 분화 (button/btn) | Active | 위계별 radius 토큰 분리 |
| [058](adr/058-persona-card-tokens.md) | PersonaCard 전용 토큰 | Active | (페르소나 제거로 실질 폐기) |
| [059](adr/059-automation-estimation.md) | 데이터 자동화 추정·보정 결정 | Active | CPI→실가 보정계수, 정적 관리, 미국 BLS 우유 단위·닭고기 품목은 ADR-096 이 정정 |
| [060](adr/060-rent-category-store.md) | 월세 카테고리 — 단일 선택 + 전역 store | Active | useRentChoiceStore 전역값 |
| [061](adr/061-tuition-tax-category.md) | 학비·세금 카테고리 — 도시별 선택 + 직접입력 | Active | 도시별 map + 직접입력 시트 (학비 금액 표기는 ADR-109 — 1년 금액) |
| [062](adr/062-inclusion-toggle.md) | Compare 카테고리 포함/제외 토글 | Superseded (ADR-108) | 토글·저장소 제거 — 합계는 언제나 월세·식비·교통 |
| [063](adr/063-eas-build-android.md) | EAS Build 출시 전략 — Android 단독 v1.0 | Active | iOS v1.1+, Android 우선 출시 |
| [064](adr/064-eas-update-track.md) | EAS Update 도입 + 비공개 테스트 트랙 | Active | Closed testing 14일 게이트 |
| [065](adr/065-source-count-privacy.md) | 출처 유형 총수 단일 출처화 + 개인정보 링크 | Superseded (ADR-071) | 실측 카운트 + 인앱 화면으로 전환 |
| [066](adr/066-maestro-e2e.md) | Maestro 기반 E2E | Active | iOS 시뮬레이터 + YAML 플로우 |
| [067](adr/067-persona-removal.md) | 페르소나 개념 제거 + 온보딩 도시 선택 | Active | 통합 6카테고리 뷰, 온보딩=도시 선택 |
| [068](adr/068-adr-doc-split.md) | ADR 문서 구조 = 인덱스 + 파일당 1 ADR 분할 | Active | 번호=주소, 새 ADR=새 파일 |
| [069](adr/069-harness-doc-pull.md) | 하네스 가드레일 push → pull 전환 | Active | 색인만 주입, 본문은 step 이 Read |
| [070](adr/070-source-name-language.md) | 출처명 표기 언어 정책 + `legacyNames` 이름 이전 | Active | 서술형 출처명 한국어, 고유명 원어 |
| [071](adr/071-in-app-policy-pages.md) | 정책 페이지 인앱 내재화 + 출처 카운트 실측 (Supersedes ADR-065) | Active | /sources·/privacy 자체 화면, 출처 URL 도시별 실제화 |
| [072](adr/072-privacy-policy-source.md) | 개인정보 처리방침 본문 단일 출처 = `src/lib/privacyPolicy.ts` | Active | HTML·MD 는 생성물, 드리프트 테스트 강제 |
| [073](adr/073-harness-single-step-mode.md) | 하네스 단일 step 실행 모드 `run --once` | Active | step 경계에서만 멈춤, 재시도 3회 유지 |
| [074](adr/074-refresh-data-regression.md) | 강제 새로고침 데이터 퇴행 방지 + 시드 = 실데이터 전량 | Active | 캐시 선삭제 제거, 시드 21개 (ADR-045 supersede) |
| [075](adr/075-hero-basket-sum-wording.md) | Compare hero 문구 정정 — `평균 가정 기준`/`/월` 폐기 | Active | 합계는 항목 단가 합, Detail 과 동일 footer |
| [076](adr/076-source-attribution-compliance.md) | 출처 표기 의무 보완 — ER-API 링크 · TfL 출처명 정정 · CMHC → StatCan | Active | 표기 의무 3건 해소, 출처명은 `legacyNames` 로 이전 |
| [077](adr/077-admob-banner-ads.md) | Google AdMob 하단 배너 도입 (Supersedes ADR-011 광고 부분) | Active | 홈·비교·상세 ready 만, UMP+ATT, lib 경유 단일 지점, 16.3.4 고정 |
| [078](adr/078-ca-rent-statcan-vectors.md) | 캐나다 3도시 rent 벡터 재매핑 — 표 34-10-0133-01 `Apartment 6+` | Active | 구 벡터는 ARCHIVED 노동생산성 표, 도입 이래 무동작 |
| [079](adr/079-refresh-warnings-channel.md) | refresh 경고 채널 분리 — `warnings` 를 `errors` 에서 떼어냄 | Active | 판정(ADR-078) 불변, 선택 필드, `::warning::` 노출 |
| [080](adr/080-eas-ios-image-pin-sdk54.md) | EAS iOS 빌드 이미지 `sdk-54`(Xcode 26.0) 고정 | Active | Xcode 27 SDK 빌드는 UIScene 미채택 시 iOS 27 실행 크래시, SDK 57+ 업그레이드 전까지 |
| [081](adr/081-eas-remote-app-version.md) | 빌드 번호 EAS 원격 관리 + production 자동 증가 | Active | `appVersionSource: remote`, 사용자 버전은 app.json 유지 |
| [082](adr/082-ca-statcan-live-cpi-disabled.md) | `ca_statcan` 실시간 CPI 임시 비활성 (ADR-032 예외) | Superseded by ADR-098 | vector 전부 오류·지수×현재가 공식 오류, 재구현 전까지 정적값 고정 |
| [083](adr/083-favorite-star-yellow-fill.md) | 즐겨찾기 별 — 배경 강조 대신 아이콘 yellow 채움 | Active | `yellow` 토큰 추가, `Icon` `fill` prop, TopBar accent='star' 배경은 `bg-light` 유지 |
| [084](adr/084-favorites-tab-list-screen.md) | 즐겨찾기 탭 — 라우팅 단축 대신 목록 화면 | Active | ADR-041 부분 대체(비교 탭 단축은 ADR-089 가 대체), `RecentRow` 재사용, 빈 상태는 화면 내 CTA, 광고 없음 |
| [085](adr/085-refresh-rent-hud-token-cron.md) | refresh-rent — `us_hud` Bearer 토큰 인증 + 실행 시각 14:00 UTC | Active | `US_HUD_API_KEY` 없으면 skip + 경고, cron `0 14 1 * *` 로 StatCan WDS 점검 구간 회피 |
| [086](adr/086-us-hud-hmfa-entity-ids.md) | `us_hud` — 도시 중심 HMFA 코드 + Small Area FMR 의 `MSA level` 행 | Active | MSA 코드는 404, `listMetroAreas` 확인값 사용, `basicdata` 배열이면 `MSA level` 행만, 연도 미지정 |
| [087](adr/087-kr-molit-deposit-conversion.md) | 서울 월세 = 보증금 환산 월세 메디안 (전환율 4.6%) | Active | 월세 + 보증금 × 4.6% ÷ 12, 한국부동산원 서울 연립·다세대 2026-09, 상수로 고정 |
| [088](adr/088-kr-molit-min-sample-size.md) | 서울 월세 — 월세 계약 30건 미만 면적 구간은 기존 값 유지 | Active | `MIN_SAMPLE_SIZE = 30`, 네 구간 같은 기준, 건너뛴 구간·표본 수는 warnings, 2026-10 share 3건 |
| [089](adr/089-compare-tab-city-pair.md) | 비교 탭 = 두 도시 선택 화면, 기준 도시는 `?base=` (Supersedes ADR-041 비교 탭) | Active | 서울은 항상 기준(왼쪽), 선택 화면 광고 없음, 포함 토글 키 `"<base>\|<cityId>"`(ADR-108 로 토글 제거) |
| [090](adr/090-kr-prices-kca-kosis-endpoints.md) | 서울 물가 — 참가격은 생필품 가격 정보 API(B551919), KOSIS 는 전용 키 `KOSIS_API_KEY` | Active | `kr_kca` 대표 상품 × 서울 대형마트 판매가 메디안 (apple1kg·eggs12·chicken1kg 제외), `kr_kosis` 키 없으면 skip, KOSIS 통계표 코드·`objL1` 은 ADR-091 에서 확정 |
| [091](adr/091-kr-kosis-seoul-dining-cpi-table.md) | 서울 외식·카페 — KOSIS 품목별 소비자물가지수 `DT_1J22112` 의 서울 외식·커피(외식) 지수 | Active | `objL1=T11`·`objL2=F01+F01K01133`·`itmId=T`, 품목 코드는 `C2`, 단위 2020=100 아니면 errors, 최신 월 3개월 초과면 warnings, 기준 가격 근거 미확인, 표·코드·단위·기준 가격은 ADR-115 가 대체 |
| [092](adr/092-uk-ons-pipr-london-rent.md) | 런던 월세 — ONS PIPR 월간 xlsx 의 런던 지역 1·2베드 평균 월세 | Active | v0 API(`api.ons.gov.uk`) 2024-11 퇴역·기존 CDID 는 지수·담배·위스키, `v1/data` → 최신 판 xlsx, `E12000007`, studio·share 기존 값 유지, 최신 월 3개월 초과 지연이면 미갱신, 식재료(결정 7)는 ADR-093 이 대체 |
| [093](adr/093-london-food-static-estimates.md) | 런던 식재료·외식 — ONS 조회를 없애고 정적 추정치로 표기 (Supersedes ADR-092 결정 7) | Active | 퇴역 API 호출 4건 제거, 값 무변경, 출처명 `런던 식재료·외식 물가 (정적 추정치)`, 바뀐 쪽 출처만 기록해 `accessedAt` 유지, 식재료 6개·출처명은 ADR-094 가 대체 |
| [094](adr/094-london-groceries-ons-average-prices.md) | 런던 식재료 — ONS 품목 평균가에서 6개 품목을 매월 받는다 (Supersedes ADR-093 일부) | Active | DATA.md §11.3 기준 품목(전지유·가슴살·식빵 500g 환산, 달걀은 free-range 예외), 쌀·라면·외식·카페는 정적, 영국 전체 평균, 용량이 다르면 기존 값 유지 + warnings |
| [095](adr/095-auto-pr-keeps-generated-at.md) | 자동 데이터 PR 은 `generatedAt`·`fxBaseDate` 를 바꾸지 않는다 | Active | PR 분기에서만 `build_data.mjs --keep-generated-at` 재빌드(HEAD 값 유지), main 직접 커밋은 종전대로 새 시각, 앱은 두 값을 표시·신선도 판단에 쓰지 않음 |
| [096](adr/096-us-bls-series-and-units.md) | 미국 식재료 BLS 시리즈·단위 — 우유는 gallon, 닭고기는 가슴살, 지역 값이 없으면 미국 전체 평균 | Active | 709112 는 per gallon(÷ 3.7854), 닭가슴살 `FF1101`, 달걀·Northeast 우유는 area `0000`, 범위 우유 2.5~8.0·닭 2.0~9.0, 실행 중 대체 로직 없음, 식빵·정적 추정치·보정계수 무변경 |
| [097](adr/097-us-bls-latest-valid-month.md) | 미국 식재료 BLS — 최신 달 값이 비어 있으면 같은 시리즈의 직전 유효한 달 값을 쓴다 | Active | `data[]` 를 `year`+`period` 로 정렬해 유한한 양수 값이 있는 가장 최근 달 선택, 맨 앞이 아니면 warnings 에 시리즈·연월 기록, 전부 비면 정적 추정치, `BLS_VALUE_RANGES` 검증 동일 적용, 오래된 값 거르는 기준 없음 |
| [098](adr/098-ca-statcan-average-retail-prices.md) | 캐나다 식재료 — StatCan 표 18-10-0245 의 주별 평균 소매가 7개 품목을 받는다 (Supersedes ADR-082) | Active | 밴쿠버 = BC·토론토 = Ontario·몬트리올 = Quebec 주 평균을 보정 없이 사용, 쌀 ÷ 2·식빵 × 500/675·양파 ÷ 1.36, 라면·외식·카페는 정적, 못 받으면 기존 값 유지 + warnings, CPI 경로 삭제, refresh-prices cron `30 14 * * 1` |
| [099](adr/099-ca-transit-fare-cap-and-artm.md) | 토론토 `monthlyPass` 는 TTC 월 요금 상한, 몬트리올 교통 요금은 ARTM 요금표 | Active | 토론토 = 상한 횟수(페이지에서 읽음, 지금 47) × PRESTO 성인 1회 3.30 = 155.10, 현금가·12개월 약정 정기권 미사용, 몬트리올 = ARTM "Monthly / 1-trip, All Modes A" 일반 요금 110·3.75, 파싱 실패도 정적 값 + warnings, 출처명 STM → ARTM |
| [100](adr/100-sf-transit-adult-m-pass.md) | 샌프란시스코 `monthlyPass` 는 SFMTA 성인 "M" Pass, `singleRide` 는 성인 Clipper 요금 | Active | 전용 파서 `parseSfmtaFareHtml` — "Monthly - Adult" 의 "M" Pass 86, "Single Ride - Adult" 의 Clipper 요금 2.85, 할인·Lifeline·"A" Pass·현금가 미사용, 파싱 실패는 정적 값 + warnings |
| [101](adr/101-us-transit-seven-day-cap.md) | 뉴욕·LA `monthlyPass` 는 7일 요금 상한 × 30/7, 시애틀은 성인 요금 가치의 Monthly PugetPass | Active | 전용 파서 3개 — 뉴욕 3.00·150.00(상한 35), LA 1.75·77.14(상한 18), 시애틀 3.00·108.00, 급행·할인 상한·EZ Transit Pass·주석 속 Vanpool 미사용, 일반 파서 도시(보스턴)도 파싱 실패 시 warnings, MTA 403 은 우회하지 않고 정적 값 + warnings |
| [102](adr/102-food-detail-diff-list.md) | 식비 상세는 차이순 한 목록 — 퍼센트 차이·기준선 막대·원 단위, `teal` 토큰 추가 | Active | 식비만 구성 변경(나머지 5개 카테고리 불변), ±5% 안 "비슷"·2배 이상 "N.N배"(`isHot`)·평균 = 항목별 차이의 산술 평균, 막대는 최대 차이가 끝에 닿게, 금액 전부 원 단위, 환율·출처는 회색 띠(출처는 URL 호스트로 찾은 짧은 기관 이름만, 환율은 1원 미만 통화의 단위를 키움), 출처 `›` 없음, 도시끼리 모드 동일 구성 |
| [103](adr/103-detail-compare-diff-design.md) | 상세 5개·비교 화면을 식비 규칙(퍼센트 차이·원 단위·띠)에 맞춘다 (ADR-102 범위 확장) | Active | 범위 = 월세·교통·학비·세금·비자 상세 + 비교 화면(홈·즐겨찾기·설정·출처는 제외), `formatKRWFull` 원 단위, 차이·막대는 `priceDiff` 그대로, 이모지 타일·환율 부제 제거 후 환율·출처 띠, 월세는 고른 형태 1개 기준 요약 + 4형태 막대, 학비·세금 서울 기준은 서울과 견주지 않고 금액 크기 막대, 비자 서울 기준도 같은 틀(합계 + 두 항목 금액 크기 막대), 비교 화면 서울 0원 카드(학비·비자)는 금액만 + "서울 기준 0원", 월세 목록 고정 순서, 비교 화면 합계 카드 남색·출처 줄은 띠, 막대 끝 = 최대 차이를 50~100% 로 자른 값(2배 넘는 항목은 끝까지), 도시끼리 출처 기관이 같으면 한 번만 |
| [104](adr/104-visa-total-round-then-sum.md) | 비자 합계는 항목마다 원 단위로 반올림한 뒤 더한다 — 비교·상세 화면 단일 함수 | Superseded (ADR-110) | `src/lib/visaCost.ts` 의 `computeVisaCost` 를 비교 화면 비자 카드와 상세 화면 요약·항목 줄이 함께 쓴다, 상세의 항목 줄 합 = 합계, 비교 화면 비자 금액이 종전보다 최대 1원 달라질 수 있다(전체 합계는 비자를 포함했을 때만), 홈·즐겨찾기 배수는 비자를 더하지 않아 불변 |
| [105](adr/105-vn-visa-fee-usd-to-vnd.md) | 베트남 비자 수수료는 달러 고시 금액을 고정 기준 환율로 동(VND)으로 환산해 둔다 | Active | 호치민 수수료 "1원" 결함 — 등록부의 25·50 은 USD 였다, `VN_USD_TO_VND = 26000` 으로 650,000·1,300,000 VND, 비자 종류(단수·복수 90일 이하)는 그대로, 등록부 금액 원화 1만원 하한 테스트, 정착 비용·출처 주소는 불변 |
| [106](adr/106-apricot-base-color.md) | 강조 카드의 바탕을 남색에서 연한 살구색으로, "쌈" 색을 청록에서 파랑으로 바꾼다 — `orange-deep`·`apricot`·`blue` 토큰 | Active | 요약 카드·홈 즐겨찾기 첫 카드·설정 데이터 최신화 카드 바탕 = `orange-soft`, 카드 안 글자 남색, 살구 바탕 위 비쌈 = `orange-deep` `#BF3F0A`(4.56:1), 쌈 = 앱 전체 `blue` `#1B63D8`(흰 바탕 5.49:1·살구 4.69:1, `teal` 삭제), 권역 버튼 선택 = 주황 + 흰 글자, 금액 크기 막대 = `apricot` `#F5A97A`, `teal-light`·`navy-2`·`gradients`·`shadows.navyCard` 삭제 → 요약 카드는 `shadows.card`, 글자색 남색·비쌈 주황·스위치·광고는 불변 |
| [107](adr/107-selected-row-background-only.md) | 목록에서 고른 줄은 연한 파랑 배경 하나로 표시한다 — `selected` 토큰, `✓`·"선택" 글자 제거 | Active | 월세·학비·세금 상세 목록과 학교·연봉·도시 선택 창의 고른 줄 = `bg-selected`(`#C2DAFB`) + `accessibilityState.selected`, 고른 줄에서만 작은 글자 `gray-2`→`selected-gray` `#4A5963`(5.07:1)·`orange`→`selected-orange` `#A83406`(4.66:1)·`blue`→`selected-blue` `#124AA8`(5.72:1)·트랙 `bg-white`, 선택 창의 주황 줄 대체(ADR-106 결정 6 일부) |
| [108](adr/108-compare-groups-no-toggle.md) | 비교 화면은 월세·식비·교통 한 목록 + "기타 알아보기" — 포함 토글 제거 (Supersedes ADR-062) | Active | 합계 = 언제나 월세 + 식비 + 교통, 요약 카드 맨 아래 `월세·식비·교통을 더한 금액`(더한 항목만), 세 항목은 한 목록(아이콘·기준 금액·기준선 막대·차이) + 축 안내 줄, 학비·세금·비자는 금액 + 기간 + 꺾쇠만(막대·차이·"서울 기준 0원" 없음), 도시끼리는 두 도시 금액을 이름과 함께, `useCategoryInclusionStore` 삭제·옛 `categoryInclusion:v1` 은 고아 키로 둠 |
| [109](adr/109-tuition-annual-total.md) | 학비는 월 환산이 아니라 1년 금액으로 적는다 (앱 전체) | Active | 상세·비교·학교 선택 창 모두 `1년 …원`, 연 학비를 바로 원으로 환산(월 반올림 × 12 금지), 세금·월세·교통의 월 표기는 그대로 |
| [110](adr/110-visa-fee-only.md) | 비자는 신청 수수료만 보여 준다 — 정착 비용(`settlementApprox`) 삭제 (Supersedes ADR-104) | Active | 이름 "비자/정착" → "비자", 금액 = `studentApplicationFee ?? workApplicationFee` 하나(`computeVisaFee`), 서울 기준 상세는 요약 카드만(목록 없음), 도시끼리는 수수료 한 줄, 등록부·타입·스키마·검증·이상값 검사·도시 JSON 에서 `settlementApprox` 삭제, 옛 JSON 의 값은 읽지 않고 버림, 출시된 1.1.0·1.1.1 은 필드가 없어도 수수료만 표시 |
| [111](adr/111-texas-cities-dallas-austin.md) | 댈러스·오스틴을 추가한다 — 텍사스 식비 보정계수(BEA RPP)와 교통 기준 | Active | 출시 도시 23개(서울 + 22), HUD 댈러스 HMFA `METRO19100M19100`(포트워스 제외)·오스틴 MSA `METRO12420M12420`, BLS South 권역(`APU0300…`) + 계수 = BEA 2024 대도시 RPP ÷ 100(댈러스 1.03·오스틴 0.98 — 기존 5개 도시 계수는 이 규칙이 아니며 바꾸지 않음), 교통은 대중교통만(DART Local Monthly Pass $126·1회 = 3-Hour Pass $3 정적, CapMetro Local $1.25·월 상한 $41.25 → 2027-01-10 인상 뒤 수동 `refresh-transit`), 택시 댈러스 $3.00(시 조례 최대값)·오스틴 $2.50(2018 자율화 이전 시 자료, 추정치, 출처 별도·고정 접속일 — `SourceDescriptor.accessedAt`), 학비 UT Dallas $40,164·SMU $71,816·UT Austin $42,554(범위 하한), 데이터는 fetcher 실행으로만, "차 필요" 표시는 다음 앱 버전 |
| [112](adr/112-data-pr-retry-script.md) | 자동 데이터 PR 은 재시도하는 스크립트(`scripts/open_data_pr.sh`)로 연다 — `create-pull-request` 액션 제거 | Active | 6개 `refresh-*.yml` 의 `Create PR for …` step, push → 열린 PR 조회 → 생성 → 라벨을 최대 3번(30초·60초 대기), 이미 push 된 브랜치·열린 PR 재사용, 모두 실패하면 exit 1, 액션을 다시 부르면 push 된 브랜치를 base 로 덮어쓰고 PR 없이 성공하므로 재시도에 쓸 수 없음 |
| [113](adr/113-chicago.md) | 시카고를 추가한다 — BLS Midwest 시리즈 구성, CTA 요금 기준, 택시 추정치 | Active | 출시 도시 24개(서울 + 23), HUD HMFA `METRO16980M16980`(Cook 등 6개 카운티, 교외 FMR 지역 제외)·Census CBSA 16980, BLS Midwest 는 닭가슴살 `APU0200FF1101` 만 권역이고 우유·달걀·식빵은 미국 전체(Midwest 식빵 2026-05 뒤 끊김, 주인 결정) + 계수 1.04(BEA 2024 RPP 103.505, ADR-111 규칙), CTA 전용 파서 `parseCtaFareHtml` — 1회 'L' $2.50(버스 아님)·30-Day CTA/Pace Pass $75, 택시 $3.25 는 2026 요금표 PDF 403 이라 추정치(시 안내 페이지를 출처로, 고정 접속일 — 추정치 표기는 ADR-119 가 대체), 학비 UIC $35,596·UChicago $78,675(분기 수업료 + fees × 3), 비자 미국 등록부, 브리즈번은 보류 |
| [114](adr/114-au-visa-fee-and-abs-static.md) | 호주 학생비자 수수료를 AUD 2,500 으로 고치고, `au_abs` 는 ABS 를 부르지 않는 정적 fetcher 로 둔다 | Active | `VISA_REGISTRY.AU.studentApplicationFee` 710 → 2500(내무부 subclass 500 "From AUD2,500.00", 2026-12-21 확인), 워홀 417 450 은 페이지가 금액을 스크립트로 그려 미확인·그대로, `au_abs` 는 없는 호스트(`api.data.abs.gov.au`) 호출·삼킨 예외·지수를 가격으로 읽던 코드를 없애고 정적값 유지 + 실행마다 "정적 추정치" warnings 1건, `mapToRent` 는 `STATIC_RENT` 에 없는 도시면 throw(시드니 값 대입 제거), 출처명·URL 은 그대로 |
| [115](adr/115-kr-kosis-cpi-2025-rebase.md) | 서울 외식·카페 — KOSIS 2025=100 개편 표 `DT_1M25112` 로 옮기고 응답 품목 이름을 확인한다 (Supersedes ADR-091 결정 1·4, 결정 3 의 기준 가격) | Active | 2026-12-18 `DT_1J22112` 삭제(err 21), 커피(외식) `F01K01134`(`F01K01133` 은 쌀국수), 단위 2025=100 은 `ITM_NM` 에서 읽음(새 표에 `UNIT_NM` 없음), `BASE_PRICES` 11,223·6,091(2020 가격 ÷ 새 표 서울 2020 연평균 80.192·90.299), `C2_NM` 이 외식·커피(외식)가 아니면 errors + 갱신 없음 |
| [116](adr/116-calgary-atlanta.md) | 캘거리·애틀랜타를 추가한다 — Calgary Transit 모듈, MARTA 파서, 정적값·추정치 기준 | Active | 출시 도시 26개(서울 + 25), 캘거리 월세 StatCan 34-10-0133-01 Calgary CMA(`v3824422`·`v3824610`·`v3824798`)·식재료 18-10-0245-01 Alberta 주 평균 + 라면·외식·카페는 토론토 정적값(1.4·21·5.8, 주인 결정), 새 모듈 `ca_calgary_transit.mjs` — Adult 현금 1회 4.00·Monthly Pass 126, 기울임·"effective" 예고 금액(2027-01-01 인상 4.15·131)은 읽지 않고 인상 뒤 페이지면 새 값, 택시 4.50(시 미터 요금 안내 최대 규정요금, 고정 접속일), 애틀랜타 HUD HMFA `METRO12060M12060`(외곽 5개 카운티 제외)·Census CBSA 12060·BLS South + 계수 1.00(BEA 2024 RPP 100.047), MARTA 전용 파서 `parseMartaFareHtml` — Standard fare 2.50·30-Day Pass 95, 택시 3.50 은 조례 원문 403 이라 추정치, 학비 UCalgary 32,148(수업료 + 일반 수수료, 보험·기부금 제외)·MRU 26,710·Georgia Tech 37,326·Emory 71,448, 비자 캐나다·미국 등록부 |
| [117](adr/117-ca-translink-pricing-page.md) | 밴쿠버 교통 요금은 TransLink 요금 페이지의 Compass Stored Value·성인 월 정기권 1-Zone 요금을 읽는다 | Active | 받는 주소 `/transit-fares`(금액 없는 안내 허브) → `/transit-fares/pricing-and-fare-zones`, `singleRide` = "Stored Value Adult Fares" 1-Zone 2.85(현금·비접촉 3.50·할인 2.30 미사용), `monthlyPass` = "Adult Monthly Pass" 1-Zone 117.20, HTML 주석 속 지난 요금표는 읽지 않음, 받았는데 못 읽으면 정적 값 + warnings(빈 본문 포함), `STATIC_FARES` 2.85·117.2, 출처명·URL 그대로 |
| [118](adr/118-kr-molit-no-data-warning-and-cause-code.md) | 서울 월세 — '자료 없음' 경고는 25개 구가 모두 정상 응답일 때만, 필수 태그 없는 응답은 errors, 연결 실패는 원인 코드를 남긴다 | Active | 2026-12-23 run 51214147710 은 러너 연결 실패(요청당 49초, 같은 시각 다른 러너는 정상)인데 '공개 지연' 경고가 함께 떠 오인, 오류 난 구가 있으면 경고 없이 errors 만, `<item>` 은 있는데 `excluUseAr`·`deposit`·`monthlyRent` 를 갖춘 item 이 없으면 errors(전세는 해당 없음), 경고 문구에 조회 달·구 수, `fetchWithRetry` 가 `err.cause.code`(`UND_ERR_CONNECT_TIMEOUT` 등)를 문구에 붙임(`cause.message` 제외), 연결 실패는 errors 유지 + 다른 러너에서 재실행(AUTOMATION §7.6), 자동 재실행·조기 중단·이전 달 fallback 기각 |
| [119](adr/119-us-work-visa-fee-and-chicago-taxi-ordinance.md) | 미국 취업 비자 수수료는 H·L·O·P·Q·R 청원 기반 금액(205), 시카고 택시 기본요금은 시 조례로 확인한 값으로 표기한다 | Active | 22 CFR 22.1 Item 21(eCFR 2026-12-22 현행본) — (a) 청원 없는 비이민 비자(F·M·J 포함) 185·(b) H·L·O·P·Q·R 205, 2023-06-17 시행, 190 은 2023-06-16 까지의 (b) 값, 미국 9개 도시 `workApplicationFee` 190→205(화면은 학생 값을 써서 불변), Visa Integrity Fee(P.L. 119-21 §100007, 징수 시작 공식 미확인)·SEVIS·H-1B 납부금은 신청 수수료가 아니라 넣지 않음, 시카고 `taxiBase` 3.25 = 시 조례 9-112-600(a) 첫 1/9마일(조례 SO2025-0019931 은 거리·시간 요금만 인상, 2026-07-01 시행, 러시아워 2.50·야간 1.00 미포함), `taxiSource` 이름에서 추정치 제거·접속일 2026-12-28, `us_transit` 에 `legacyNames` 이름 이전 트리거(값 변동 없어도 한 번 쓰고 재실행 no-op) |
| [120](adr/120-dc-sandiego.md) | 워싱턴 DC·샌디에이고를 추가한다 — WMATA·MTS 파서, 맨체스터는 보류 | Active | 출시 도시 28개(서울 + 27), 워싱턴 DC HUD HMFA `METRO47900M47900`(외곽 4개 FMR 지역 제외)·Census CBSA 47900·BLS South + 계수 1.09(BEA 2024 RPP 108.811), 샌디에이고 HUD `METRO41740M41740`·Census CBSA 41740·BLS West + 계수 1.12(RPP 111.998), WMATA 전용 파서 `parseWmataFareHtml` — 시내버스 Full fare 2.25·월 패스 범위 "$72.00 - $216.00" 의 가장 낮은 값 72, 택시 4.00 = DFHV 첫 1/8마일(2024-08-02 시행), MTS 전용 파서 `parseMtsFareHtml` — MTS Bus Adult 3·Regional Adult Month Pass Standard 85(Premium 125 미사용), 택시 4.00 = MTS 2026 최대 요금 공고 flag drop(POS 4.20 미사용, `sdmts.com/taxi` 403), 학비 Georgetown 74,731·GWU 72,440·UC San Diego 57,322·University of San Diego 65,199(보험 제외), 비자 미국 등록부, 맨체스터는 TfGM·Bee Network·Metrolink 가 AWS WAF 검사·GMCA 403 이라 교통 실측 불가 + 외식이 런던 복사라 보류 |
