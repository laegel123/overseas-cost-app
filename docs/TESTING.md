# 테스트 전략

해외 생활비 비교 앱의 테스트 정책·도구·전체 인벤토리·모킹 규약·통합 시나리오·접근성·성능·엣지 케이스. 모든 step 의 Acceptance Criteria 가 본 문서의 정의를 따른다. 신규 모듈 추가 시 §9 인벤토리에 항목을 함께 추가한다(누락 = step 미완).

---

## 1. 철학

- **AC = 테스트.** 하네스의 step 별 Acceptance Criteria 는 실제 테스트 명령(`npm test -- ...`)이다. 통과하지 않으면 step 미완료.
- **TDD 지향.** 새 lib·컴포넌트 추가 시 테스트를 먼저(또는 동시에) 작성. 단순 wrapper·constants 는 예외.
- **테스트는 문서다.** 의도가 모호하면 주석 대신 표현력 있는 테스트로 남긴다.
- **빠른 피드백.** 전체 suite < 10s 목표. 느린 테스트는 분리하거나 `slow` 태그.
- **결정적.** 시간·랜덤·네트워크 의존 테스트는 모두 모킹. flaky 0건 유지.
- **회귀 방지.** 버그 fix 시 재현 테스트를 먼저 추가하고 fix 가 그 테스트를 통과시키도록 한다.
- **계약 우선.** 함수 시그니처·컴포넌트 prop 의 _의미_ 를 테스트로 고정 (구현 변경에 흔들리지 않게).
- **다층 검증.** unit (lib) → component (RNTL) → integration (screen + 스토어 + lib mocks) → 수동 e2e. 한 층이 잡지 못한 버그는 다음 층이 잡는다.

---

## 2. 도구

| 도구                                                              | 용도                                     | 비고                                                                 |
| ----------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| Jest 29+                                                          | 테스트 러너                              | `jest-expo` preset 사용                                              |
| @testing-library/react-native v12+                                | 컴포넌트 렌더 + 인터랙션                 | `getByText`, `getByTestId`, `getByA11yLabel`, `fireEvent`, `waitFor` |
| jest-expo                                                         | Expo 환경 mock + transformIgnorePatterns | preset 그대로                                                        |
| @react-native-async-storage/async-storage/jest/async-storage-mock | AsyncStorage 모킹                        | jest.setup.js 에서 자동                                              |
| react-native-svg-mock                                             | SVG 컴포넌트 모킹                        | jest.setup.js                                                        |
| react-test-renderer                                               | snapshot 백엔드                          | jest 와 동일 버전                                                    |
| `jest.useFakeTimers` + `jest.setSystemTime`                       | 시간 모킹                                | 모든 시간 의존 테스트 필수                                           |
| `jest.spyOn(global, 'fetch')`                                     | 네트워크 모킹                            | per-test mockImplementationOnce                                      |
| (선택) `fast-check`                                               | property-based 테스트                    | 포맷·계산 함수에 한정                                                |
| 자체 mock                                                         | expo-router, expo-font, Linking          | jest.setup.js                                                        |

`jest.config.js` 현재 설정 (data-layer phase 시점):

```js
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/.expo/', '/dist/'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|nativewind|react-native-css-interop))',
  ],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    // 다음은 후속 phase 의 책임 — 해당 phase 에서 활성화:
    //   'app/**/*.{ts,tsx}'  : app-shell phase (placeholder routes from bootstrap)
    //   'src/store/**'        : stores phase (zustand 영속화)
    //   'src/components/**'   : components phase (UI primitives)
    '!**/*.d.ts',
    '!**/index.ts',
    '!**/__fixtures__/**',
    '!**/__tests__/**',
    '!**/__test-utils__/**',
    // type-only / const-only 모듈 — 런타임 실행 0 이 정상
    '!src/types/**',
    '!src/theme/**',
  ],
  coverageThreshold: {
    'src/lib/**': { statements: 100, branches: 95, lines: 100, functions: 100 },
    // src/store/**, src/components/**, app/** threshold 는 해당 phase 에서 재활성화.
    // global threshold 는 lib 만 측정 대상이라 의미 없어 제거 (lib threshold 로 충분).
  },
};
```

> **threshold 활성화 로드맵:** 각 후속 phase 진입 시 본 표 갱신. `src/store/**` 100/90/100/100, `src/components/**` 85/75/85/85, `app/**` 75/65/75/75 가 도입 목표 (PRD 의 화면 수 기준).

---

## 3. 파일 위치·네이밍 규약

- **컴포넌트·화면**: 같은 폴더에 co-located. 예: `Icon.tsx` ↔ `Icon.test.tsx`.
- **라이브러리**: 같은 폴더의 `__tests__/`. 예: `src/lib/__tests__/format.test.ts`.
- **스토어**: `src/store/__tests__/`.
- **공용 fixture**: `src/__fixtures__/`.
- **공용 헬퍼**: `src/__test-utils__/`.
- **통합 테스트**: `__integration__/` 루트 폴더 또는 `app/__tests__/`.
- **스냅샷**: `__snapshots__/` 자동 생성, 커밋 포함.

테스트 파일명 패턴:

- 단위: `<Module>.test.ts(x)`
- 통합: `<Flow>.integration.test.tsx`
- 시각 회귀(스냅샷 위주): `<Component>.snapshot.test.tsx`

---

## 4. 커버리지 목표

| 레이어             | statements | branches | functions | 코멘트                    |
| ------------------ | ---------- | -------- | --------- | ------------------------- |
| `src/lib/*`        | **100%**   | 95%      | 100%      | 결정적 로직 — 빈틈 없음   |
| `src/store/*`      | **100%**   | 90%      | 100%      | 영속화 round-trip 필수    |
| `src/components/*` | 85%        | 75%      | 85%       | snapshot + 핵심 prop 변형 |
| `app/*` (화면)     | 75%        | 65%      | 75%       | 통합 smoke + 골든 흐름    |
| 전체               | 85%        | 80%      | 85%       | —                         |

`npm test -- --coverage` 로 임계 검증. 임계 미만이면 step 실패.

미커버 라인은 반드시 사유 코멘트:

```ts
/* istanbul ignore next: defensive — 발생 불가 */
throw new InvariantError('unreachable');
```

---

## 5. 모킹 전략

### 5.1 전역 mock (`jest.setup.js`)

```js
import 'react-native-gesture-handler/jestSetup';

// AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// expo-font (모든 폰트 즉시 로딩 완료로 처리)
jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
  loadAsync: jest.fn(() => Promise.resolve()),
  isLoaded: jest.fn(() => true),
}));

// expo-router (Stack/Tabs 가 children 렌더 + Screen subcomponent 양립 형태)
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  Link: ({ children }) => children,
  Stack: Object.assign(({ children }) => children, { Screen: () => null }),
  Tabs: Object.assign(({ children }) => children, { Screen: () => null }),
  Slot: ({ children }) => children,
  Redirect: () => null,
}));

// react-native-svg
jest.mock('react-native-svg', () => require('react-native-svg-mock'));

// expo-splash-screen
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
  hideAsync: jest.fn(() => Promise.resolve()),
}));

// react-native-google-mobile-ads — 광고 SDK (ADR-077). default 는 `mobileAds()` 호출 형태를 흉내 낸다.
// initialize 는 호출 순서 검증용으로 factory 밖 변수 (jest 호이스팅 규칙상 `mock` 접두 필수).
const mockMobileAdsInitialize = jest.fn(async () => []);
jest.mock('react-native-google-mobile-ads', () => ({
  __esModule: true,
  default: () => ({ initialize: mockMobileAdsInitialize }),
  AdsConsent: {
    gatherConsent: jest.fn(async () => ({ status: 'NOT_REQUIRED', canRequestAds: true })),
    getConsentInfo: jest.fn(async () => ({
      canRequestAds: true,
      privacyOptionsRequirementStatus: 'NOT_REQUIRED',
    })),
    showPrivacyOptionsForm: jest.fn(async () => undefined),
    reset: jest.fn(),
  },
  // 테스트가 mock.calls[0][0].onAdLoaded() 로 로드/실패를 시뮬레이션. NativeWind 제약으로 JSX 미사용
  BannerAd: jest.fn(() => null),
  BannerAdSize: { ANCHORED_ADAPTIVE_BANNER: 'ANCHORED_ADAPTIVE_BANNER' },
  TestIds: { ADAPTIVE_BANNER: 'ca-app-pub-3940256099942544/2435281174' },
}));

// react-native Linking
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  openURL: jest.fn(() => Promise.resolve(true)),
  canOpenURL: jest.fn(() => Promise.resolve(true)),
}));

// silenceTimers warning
jest.useFakeTimers();
```

### 5.2 시간

```ts
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-04-28T00:00:00+09:00'));
});
afterEach(() => jest.useRealTimers());
```

24h 캐시 만료 검증:

```ts
jest.setSystemTime(new Date('2026-04-28T00:00:00+09:00'));
await fetchCity('vancouver'); // miss → fetch → cache
jest.setSystemTime(new Date('2026-04-28T23:59:59+09:00')); // 23h 59m 후
await fetchCity('vancouver'); // 여전히 hit
jest.setSystemTime(new Date('2026-04-29T00:00:01+09:00')); // 24h 1s 후
await fetchCity('vancouver'); // 만료 → refetch
```

### 5.3 네트워크 (`fetch`)

전역 mock 대신 **테스트별** `jest.spyOn(global, 'fetch')` + `mockImplementationOnce`. 응답 shape 는 fixture 로 분리.

```ts
const fxFixture = { rates: { CAD: 980, USD: 1340, EUR: 1450 }, time_last_update_unix: 1745798400 };

it('FX fetch 성공', async () => {
  const spy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => fxFixture,
  } as any);

  const rates = await fetchExchangeRates();
  expect(rates).toEqual(fxFixture.rates);
  expect(spy).toHaveBeenCalledTimes(1);
});
```

### 5.4 도시 데이터

`src/__fixtures__/` 에 **유효한 최소 City JSON** 빌더 정의 (§7 참조).

### 5.5 Zustand 스토어

각 테스트 직전 초기화:

```ts
beforeEach(async () => {
  await useOnboardingStore.persist.clearStorage();
  useOnboardingStore.setState({ onboarded: false }, true);
});
```

각 store 테스트 파일 상단에 동일 패턴.

### 5.6 react-native 컴포넌트

기본은 jest-expo preset 처리. `Animated`, `Linking`, `SafeAreaView` 는 위 전역 mock 으로 보강. `Platform.OS` 는 `jest.doMock('react-native/Libraries/Utilities/Platform', () => ({ OS: 'ios', ... }))` 로 케이스별 변경.

---

## 6. 스냅샷 정책

### 6.1 사용처

- 단순 시각 컴포넌트(typography, Icon, RegionPill) — 의도되지 않은 변경 감지
- 복잡 컴포넌트(ComparePair 등) — 핵심 variant 별 1개씩
- 화면(screens) — 전체 트리 snapshot 대신 핵심 영역만 (`getByTestId('hero')` → `toMatchSnapshot()`)

### 6.2 인라인 vs 파일

- **인라인 스냅샷** (`toMatchInlineSnapshot()`): 짧은 문자열·숫자 결과. 코드와 같이 본다.
- **파일 스냅샷** (`toMatchSnapshot()`): 컴포넌트 트리. `__snapshots__/<file>.snap` 자동 생성.

### 6.3 갱신 규칙

- 스냅샷은 **의도된 디자인 변경시에만** 갱신: `npm test -- -u`.
- 갱신 시 PR 설명에 "어떤 의도로 어떤 변경인지" 명시 필수.
- 한 PR 에서 50개 이상 스냅샷 동시 갱신은 의심 — 디자인 토큰 변경 등 의도 확인.
- CI 도입 후: 스냅샷 갱신은 별도 커밋 (`chore(test): update snapshots after design tokens v2`).

### 6.4 안티패턴

- 스냅샷에 비결정적 값 포함 금지 (date, random id) → 항상 모킹
- 스냅샷이 100라인 넘으면 컴포넌트 분해 검토
- 매번 깨지는 스냅샷 (inline 객체 prop) → 컴포넌트가 prop 정규화하도록 수정

### 6.5 시각 회귀 정책

스냅샷이 시각 회귀의 1차 방어선. 정책:

- 스냅샷 갱신은 **의도된 디자인 변경 PR 에서만** 수행
- 갱신 시 PR 설명에 **"어떤 토큰/컴포넌트가 왜 변경되는지"** 명시 필수
- 한 PR 에서 50개+ 스냅샷 동시 갱신은 **의심** — 토큰 변경 등 의도 확인. 50 미만이면 그대로 PR
- 토큰 v1 → v2 변경 같은 광역 변경: 별도 PR 분리 + ADR
- CI 도입 후: 스냅샷 갱신은 별도 commit (`chore(test): update snapshots — token v2`)
- 스크린샷 기반 시각 회귀 (Percy/Chromatic 등): v1.0 미도입 (비용·복잡도). v2 검토.

### 6.6 스냅샷 가독성

- inline 스타일 객체는 NativeWind 클래스로 정규화 (스냅샷에 noisy 객체 안 보이게)
- testID 와 a11yLabel 만으로 스냅샷이 의미 있게 읽혀야 함
- 큰 트리는 핵심 영역만 (`getByTestId('hero').toMatchSnapshot()`)

---

## 7. 테스트 fixture 와 빌더

### 7.1 디렉터리 구조

```
src/__fixtures__/
├── cities/
│   ├── seoul-valid.ts         # CityCostData (정상 케이스, schema-pass)
│   ├── vancouver-valid.ts     # CityCostData (full-shape, tuition/tax/visa 채움)
│   ├── tokyo-valid.ts         # JPY (소수 없는 통화), tax 없음 — 도시끼리 비교용 2번째 비-서울 도시
│   ├── (향후 추가) invalid-*.ts     # 스키마 위반 — 검증 테스트용 (현재는 인라인)
│   └── (향후 추가) empty-*.ts       # 필드 결측 (graceful degradation)
├── seed-roundtrip.test.ts     # data/seed/all.json drift 방지
└── (향후 추가) fx.ts          # 환율 응답
```

> **명명 규칙:** `<id>-<flavor>.ts` (`seoul-valid`, `tokyo-invalid-currency` 등). v1.0 도입 단계에서는 valid 케이스만 파일로, invalid 케이스는 테스트 인라인.

### 7.2 빌더 패턴

```ts
// src/__fixtures__/cities/builder.ts
export const buildCity = (overrides?: DeepPartial<CityCostData>): CityCostData => ({
  id: 'vancouver',
  name: { ko: '밴쿠버', en: 'Vancouver' },
  country: 'CA',
  currency: 'CAD',
  region: 'na',
  lastUpdated: '2026-04-01',
  rent: { share: 950, studio: 1800, oneBed: 2300, twoBed: 3400 },
  food: {
    restaurantMeal: 22,
    cafe: 6,
    groceries: { milk1L: 3.4, eggs12: 7.5, rice1kg: 4.2, chicken1kg: 17.5, ramen: 2.4 },
  },
  transport: { monthlyPass: 105, singleRide: 3.15, taxiBase: 3.5 },
  sources: [
    { category: 'rent', name: 'Kijiji 평균', url: 'https://...', accessedAt: '2026-04-01' },
  ],
  ...deepMerge(overrides ?? {}),
});
```

테스트에서:

```ts
const city = buildCity({ rent: { oneBed: 999 } }); // override 만 변경
```

### 7.2.1 다른 카테고리 상세 화면 fixture

UI_GUIDE.md §카테고리별 상세 화면 사양 의 5개 카테고리에 대응하는 fixture:

- `food.fixture.ts` — 외식 + 식재료 8종
- `rent.fixture.ts` — 4 행 (셰어/원룸/1베드/2베드) + 보증금
- `transport.fixture.ts` — 정기권/1회권/택시
- `tuition.fixture.ts` — 도시별 대학 3~5개
- `tax.fixture.ts` — 연봉대 3개
- `visa.fixture.ts` — 비자 종류별

### 7.3 fixture 카탈로그

- [x] schema 통과 도시 객체 빌더 — `src/__fixtures__/cities/{seoul-valid, vancouver-valid}.ts`. citySchema 테스트 + 통합 smoke 에서 사용.
- [x] `src/__fixtures__/cities/tokyo-valid.ts` — JPY(소수 없는 통화) 도시. 값·모양은 실데이터(`data/cities/tokyo.json`) 를 따른다: `tuition` 3개 + `visa` 보유, **`tax` 없음**. 밴쿠버 fixture 는 tax 를 갖고 있어 두 fixture 를 맞붙이면 도시끼리 비교의 "한쪽만 결측" 조합이 그대로 재현된다 (ADR-089, §9.24 참조).
- [x] `data/seed/all.json` — 시드 = **실 도시 데이터 28개 전량** (ADR-074, ADR-045 supersede — 댈러스·오스틴 ADR-111, 시카고 ADR-113, 캘거리·애틀랜타 ADR-116, 워싱턴 DC·샌디에이고 ADR-120). `scripts/build_data.mjs` 가 `data/all.json` 과 같은 내용으로 함께 쓴다. 네트워크 실패 시에도 도시 수가 퇴행하지 않는다.
- [x] `src/__fixtures__/seed-roundtrip.test.ts` — 시드 round-trip + 28개 계약 + `시드 == data/all.json` drift 검증 (ADR-074).
- [ ] 정상 도시 (서울, 밴쿠버, 도쿄)
- [ ] JPY 통화 (도쿄) — 소수점 없는 통화 검증
- [ ] VND 통화 (호치민) — 큰 수 검증
- [ ] 학비 있음 (밴쿠버 UBC)
- [ ] 학비 없음 (호치민 — 학비 카드 미표시)
- [ ] 세금 있음 (밴쿠버, 토론토)
- [ ] 세금 없음 (대부분)
- [ ] visa 있음
- [ ] visa 없음 (특수 케이스)
- [ ] 필드 결측 (rent.share === null) — fallback 검증
- [ ] 스키마 위반 (currency 누락) — validateCity throws
- [ ] 매우 큰 값 (월세 1억 KRW)
- [ ] 0 값 (식비 0원 — 비정상)
- [ ] 미래 lastUpdated → 정책 결정 (warn vs accept)
- [ ] 매우 오래된 lastUpdated (1년 이상) → warn

---

## 8. 테스트 헬퍼

### 8.1 `renderWithProviders`

```ts
// src/__test-utils__/render.tsx
export function renderWithProviders(
  ui: ReactElement,
  options?: { initialOnboarded?: boolean; initialFavorites?: string[] }
) {
  if (options?.initialOnboarded !== undefined) {
    useOnboardingStore.setState({ onboarded: options.initialOnboarded });
  }
  if (options?.initialFavorites) {
    useFavoritesStore.setState({ cityIds: options.initialFavorites });
  }
  return render(<SafeAreaProvider>{ui}</SafeAreaProvider>);
}
```

### 8.2 `mockRouter`

```ts
// src/__test-utils__/router.ts
export const mockRouter = () => {
  const push = jest.fn();
  const replace = jest.fn();
  const back = jest.fn();
  jest.mocked(useRouter).mockReturnValue({ push, replace, back } as any);
  return { push, replace, back };
};
```

### 8.3 `flushPromises`

```ts
export const flushPromises = () => new Promise((r) => setImmediate(r));
```

### 8.4 `mockFetchSequence`

`src/__test-utils__/mockFetchSequence.ts` — fetch 시퀀스 큐잉 헬퍼. 각 호출은 한 번만 사용된다.

```ts
export type FetchResponseSpec =
  | { ok: true; status: number; body: object | string }
  | { ok: false; status: number; body?: object | string }
  | { error: 'timeout' | 'network' };

export function mockFetchSequence(responses: FetchResponseSpec[]): jest.SpyInstance;
```

응답 종류:

- `{ ok: true, status, body }` — 정상 응답. body 가 객체면 자동 직렬화, 문자열은 그대로.
- `{ ok: false, status }` — HTTP 에러 (status 만, body 선택).
- `{ error: 'timeout' }` — `AbortError` 시뮬레이션 (currency.ts / data.ts 의 timeout 분기 검증).
- `{ error: 'network' }` — `TypeError('Network request failed')` 시뮬레이션 (DNS·offline).

사용 예:

```ts
mockFetchSequence([
  { ok: true, status: 200, body: { result: 'success', rates: { KRW: 1380 } } },
  { error: 'timeout' },                    // 두 번째 호출은 타임아웃
  { ok: false, status: 500 },              // 세 번째는 5xx
]);
```

### 8.5 `expectCardLabel(component, label)` 등 도메인 헬퍼

```ts
// 예: 비교 카드의 핵심 4가지(서울값/도시값/배수/차액) 검증
export function expectComparePair(
  rendered,
  expected: { mult: string; sw: number; cw: number; hot?: boolean },
) {
  expect(rendered.getByTestId('mult')).toHaveTextContent(expected.mult);
  // ... (구체적 구현)
}
```

---

## 9. 전체 테스트 인벤토리 (모듈별)

각 모듈의 **모든 테스트 케이스** 를 빠짐없이 나열. 누락 발견 시 본 문서를 먼저 갱신하고 테스트를 추가한다.

### 9.0 `src/__test-utils__/` Bootstrap Sanity

#### `sanity.test.ts`

- [x] `colors.orange === '#FC6011'`
- [x] `HOT_MULTIPLIER_THRESHOLD === 2.0`

#### `rntl-import.test.ts`

- [x] RNTL `render` function importable

### 9.1 `src/lib/format.ts`

#### `formatKRW(value: number): string`

**정상 입력 (천 단위 미만, 콤마):**

- [ ] `0` → `"0원"`
- [ ] `1` → `"1원"`
- [ ] `999` → `"999원"`
- [ ] `1_000` → `"1,000원"`
- [ ] `9_999` → `"9,999원"`

**만 단위 (1자리 소수, 반올림):**

- [ ] `10_000` → `"1만원"` (정수 만)
- [ ] `12_000` → `"1.2만원"`
- [ ] `12_499` → `"1.2만원"` (반내림)
- [ ] `12_500` → `"1.3만원"` (반올림)
- [ ] `12_999` → `"1.3만원"`
- [ ] `100_000` → `"10만원"` (10만 정수)
- [ ] `123_456` → `"12.3만원"`
- [ ] `999_999` → `"100만원"` (반올림 경계)
- [ ] `1_000_000` → `"100만원"`
- [ ] `1_750_000` → `"175만원"`
- [ ] `9_999_999` → `"1000만원"` 또는 `"1,000만원"` (정책 결정)

**억 단위 (확장):**

- [ ] `100_000_000` → `"1억원"` (지원 시) 또는 `"10000만원"` (지원 안 할 시)
- [ ] `123_456_789` → `"1.2억원"` (지원 시)

**음수:**

- [ ] `-1` → `"-1원"`
- [ ] `-12_000` → `"-1.2만원"`
- [ ] `-100_000_000` → `"-1억원"`

**부동소수점·특수:**

- [ ] `1234.5` → `Math.round` 후 처리 → `"1,235원"`
- [ ] `0.5` → `"1원"` (반올림)
- [ ] `-0` → `"0원"` (negative zero 정규화)
- [ ] `NaN` → throws `InvalidNumberError`
- [ ] `Infinity` → throws
- [ ] `-Infinity` → throws
- [ ] `undefined` → throws (TypeScript 차단해도 런타임 방어)
- [ ] `null` → throws

**경계 stress:**

- [ ] `Number.MAX_SAFE_INTEGER` → 합리적 출력 또는 throws
- [ ] `Number.MIN_SAFE_INTEGER` → 동일

#### `formatCurrency(value: number, currency: string): string`

(만약 detail 화면에서 도시 통화 노출 시 필요)

- [ ] `(1800, 'CAD')` → `"$1,800"` (또는 `"CA$1,800"`)
- [ ] `(120000, 'JPY')` → `"¥120,000"` (소수 없음)
- [ ] `(1500, 'EUR')` → `"€1,500"`
- [ ] `(50, 'AUD')` → `"$50"` 또는 `"A$50"`
- [ ] `(2000000, 'VND')` → `"₫2,000,000"` (소수 없음, 큰 수)
- [ ] `(100, 'KRW')` → `"100원"` (KRW 는 소수 없음)
- [ ] 미지의 통화 `(100, 'XYZ')` → throws `UnknownCurrencyError`
- [ ] 음수 → 통화별 부호 위치 (`-$50` 또는 `($50)`)
- [ ] NaN → throws

#### `formatMultiplier(mult: number | '신규'): string`

- [x] `1.0` → `"1.0×"` (화살표 없음)
- [x] `1.04` → `"1.0×"` (반내림)
- [x] `1.05` → `"↑1.1×"` (반올림)
- [x] `1.5` → `"↑1.5×"`
- [x] `1.94` → `"↑1.9×"` (반내림 1자리)
- [x] `1.95` → `"↑2.0×"` (반올림 → hot 경계 진입)
- [x] `2.0` → `"↑2.0×"` (hot 경계)
- [x] `2.01` → `"↑2.0×"` (반내림)
- [x] `9.99` → `"↑10.0×"` (반올림)
- [x] `10.0` → `"↑10.0×"`
- [x] `0.95` → `"↓1.0×"` (반올림)
- [x] `0.94` → `"↓0.9×"` (반내림)
- [x] `0.5` → `"↓0.5×"`
- [x] `0.05` → `"↓0.1×"`
- [x] `'신규'` → `"신규"`
- [x] `0` → throws `InvalidMultiplierError` (배수 0 의미 없음)
- [x] 음수 → throws
- [x] `NaN` → throws
- [x] `Infinity` → throws

#### `formatDate(d: Date | string | number): string`

- [ ] Date 객체 (KST) → `"2026-04-28"`
- [ ] ISO 문자열 (`"2026-04-28T00:00:00+09:00"`) → `"2026-04-28"`
- [ ] ISO 문자열 (UTC) (`"2026-04-27T15:00:00Z"`) → `"2026-04-28"` (KST 변환)
- [ ] Unix epoch milliseconds → `"2026-04-28"`
- [ ] 잘못된 문자열 (`"2026/04/28"`) → throws 또는 정규화 (정책 결정)
- [ ] 미래 날짜 → 정상
- [ ] 매우 과거 (1900-01-01) → 정상
- [ ] `null`/`undefined` → throws

#### `formatShortDate(d: Date | string): string` (Compare 헤더 `04-27`)

UTC 기반 (PR #17 review 이슈 6) — `lastSync` 가 UTC ISO 라 사용자 표시도 UTC 통일.

- [x] `"2026-04-27T00:00:00Z"` → `"04-27"` (UTC 자정 직후)
- [x] `"2026-04-27T23:59:00Z"` → `"04-27"` (UTC 23:59, 로컬 TZ 영향 X)
- [x] `"2026-04-28T00:00:00Z"` → `"04-28"` (UTC 다음 일자)
- [x] `Date` 객체도 동일 (UTC 추출)
- [x] `2026-12-31T15:00:00Z` → `"12-31"` (다른 자릿수)
- [x] 잘못된 입력 → throws `InvalidNumberError`

#### `formatRelativeDate(d: Date, now: Date): string` (선택 — "3일 전")

- [ ] 오늘 → `"오늘"`
- [ ] 어제 → `"어제"`
- [ ] 7일 전 → `"7일 전"`
- [ ] 30일 전 → `"한 달 전"`
- [ ] 90일 전 → `"3개월 전"`

#### `isHot(mult: number | '신규'): boolean`

판정 기준은 표시값 (소수 첫자리 반올림). `formatMultiplier` 와 일관성 보장 (PR #16 review 이슈 1).

- [x] `1.94` → `false` (반올림 1.9, cool)
- [x] `1.95` → `true` (반올림 2.0, formatMultiplier 와 일관)
- [x] `1.99` → `true` (반올림 2.0)
- [x] `2.0` → `true` (hot 경계 정확값)
- [x] `2.04` → `true` (반올림 2.0)
- [x] `2.05` → `true` (반올림 2.1)
- [x] `5.0` → `true`
- [x] `10.0` → `true`
- [x] `1.0` → `false`
- [x] `0.5` → `false`
- [x] `0.01` → `false` (매우 작은 양수)
- [x] `'신규'` → `false` (신규는 hot 아님)
- [x] `0` → throws
- [x] 음수 → throws
- [x] `NaN` → throws
- [x] `Infinity` → throws
- [x] `-Infinity` → throws

#### `getMultColor(mult: number | '신규', hot: boolean): 'orange' | 'navy' | 'gray-2'`

`ComparePair` / `FavCard` / `RecentRow` 공통 색상 정책. 상세·비교 화면의 차이 표기는 이 헬퍼가 아니라 `priceDiff` + `DIFF_TEXT_COLOR` 를 쓴다 (ADR-103).

- [x] hot=true + mult=0.5 → `'orange'`
- [x] hot=true + mult=1.0 → `'orange'`
- [x] hot=true + mult='신규' → `'orange'` (override 우선)
- [x] hot=false + '신규' → `'navy'`
- [x] hot=false + 0.5 → `'gray-2'` (cool)
- [x] hot=false + 0.94 → `'gray-2'` (반올림 0.9)
- [x] hot=false + 0.95 → `'gray-2'` (반올림 1.0)
- [x] hot=false + 1.0 → `'gray-2'` (동일)
- [x] hot=false + 1.04 → `'gray-2'` (반올림 1.0)
- [x] hot=false + 1.05 → `'navy'` (반올림 1.1, mid)
- [x] hot=false + 1.5 → `'navy'`
- [x] hot=false + 1.94 → `'navy'` (반올림 1.9, hot 미만)

**에러 케이스 — silent fallback 금지 (PR #16 review 이슈 3):**

- [x] mult=0 → throws `InvalidMultiplierError` (hot=true / hot=false 모두)
- [x] mult=음수 → throws
- [x] mult=NaN → throws (hot=false 시 silent navy 반환 차단)
- [x] mult=Infinity → throws
- [x] mult=-Infinity → throws

#### `computeMultiplier(seoulVal: number, cityVal: number): number | '신규'`

PR #17 review 이슈 2 — 이전 compare 화면 로컬 정의가 Infinity 반환해 후속 `formatMultiplier(Infinity)` / `isHot(Infinity)` throw 로 화면 crash. lib 으로 추출 + `'신규'` 반환으로 통일 (compare / detail 공유).

- [x] 정상: `(100, 200)` → `2`, `(200, 100)` → `0.5`, `(150, 150)` → `1`
- [x] `seoulVal=0 + cityVal>0` → `'신규'` (Infinity silent 차단)
- [x] `seoulVal=0 + cityVal=0` → `1` (둘 다 0 = 동일)
- [x] `formatMultiplier` / `isHot` 와 합성 가능 (Infinity throw 회피)

#### `computeBarPcts` (삭제됨 — ADR-103, detail-compare-redesign step 7)

듀얼 막대(서울 : 도시)의 폭 비율 헬퍼. 유일한 호출처였던 `HeroCard`·`ComparePair` 의 듀얼 막대가
기준선 막대(`DiffBar` — §9.20.0f) 로 바뀌어 호출처가 0 이 되었고, 테스트 5건과 `@/lib` export 를 함께 지웠다.

#### Snapshot · Property-based

- [ ] formatKRW: `forall n: integer in [-1e9, 1e9], formatKRW(n) is non-empty string`
- [ ] formatMultiplier: `forall m: float in [0.01, 100], formatMultiplier(m) ∈ /(↑|↓)?\d+\.\d×/`
- [ ] formatDate: `forall d: Date, formatDate(d) matches /\d{4}-\d{2}-\d{2}/`

### 9.2 `src/lib/currency.ts`

#### `convertToKRW(value, currency, fxTable)`

**정상:**

- [ ] `(100, 'CAD', { CAD: 980 })` → `98_000`
- [ ] `(0, 'CAD', { CAD: 980 })` → `0`
- [ ] `(1, 'KRW', {})` → `1` (KRW pass-through)
- [ ] `(1500, 'EUR', { EUR: 1450 })` → `2_175_000`
- [ ] `(120000, 'JPY', { JPY: 9.0 })` → `1_080_000` (작은 환율)
- [ ] `(2000000, 'VND', { VND: 0.054 })` → `108_000` (큰 수, 작은 환율)

**소수 정밀도:**

- [ ] `(1.5, 'CAD', { CAD: 980 })` → `1_470` (반올림 정수)
- [ ] `(1.234, 'CAD', { CAD: 980.5 })` → 정확한 정수 반올림
- [ ] 매우 작은 환율 (`0.0001`) × 매우 큰 값 → 0 또는 정수 반올림

**에러:**

- [ ] 미지의 통화: `(100, 'XYZ', { CAD: 980 })` → throws `UnknownCurrencyError` with `code: "UNKNOWN_CURRENCY"`
- [ ] fxTable 비어 있음 + 비-KRW: throws
- [ ] 음수 금액: throws `InvalidAmountError` (음수 금액 미허용)
- [ ] `NaN` 금액: throws
- [ ] `Infinity` 금액: throws
- [ ] 통화 코드 lowercase (`'cad'`): 정규화 후 처리 또는 throws (정책)
- [ ] 통화 코드 trailing space (`'CAD '`): 정규화 또는 throws

#### `fetchExchangeRates(opts?: { bypassCache?: boolean })` — open.er-api.com

> **v1.0 fallback policy** (ADR-046): 1차 (open.er-api) → 캐시 (stale 포함) → 3차 baseline (`FX_BASELINE_<YYYY>Q<n>` 코드 내 const). 2차 ECB 는 v1.x deferred. 본 함수는 호출자에게 throw 하지 않는다 — 항상 ExchangeRates 반환. 호출자는 `meta:fxLastSync` 메타키로 staleness 별도 판단.

**캐시 hit/miss:**

- [ ] cache hit (24h 이내): 네트워크 호출 없음, 캐시 반환
- [ ] cache miss → fetch 호출, AsyncStorage 에 `fx:v1` 저장, 결과 반환
- [ ] cache 만료(24h + 1s): refetch
- [ ] 23h 59m: 여전히 hit
- [ ] 24h 정확: 만료(경계 정책: `<` strict)
- [ ] `bypassCache: true` → 캐시 무시 + fetch
- [ ] `refreshFx()` === `bypassCache: true` alias

**HTTP:**

- [ ] HTTP 200 정상 shape: 통과 (USD base → KRW base 변환)
- [ ] HTTP 200 응답 빈 body: 내부 `FxParseError` → fallback
- [ ] HTTP 200 비-JSON (HTML): 내부 `FxParseError` → fallback
- [ ] HTTP 200 shape 불일치 (rates 없음 / not object / 배열): 내부 `FxParseError` → fallback
- [ ] HTTP 200 `result !== 'success'`: 내부 `FxParseError` → fallback
- [ ] HTTP 200 `rates.KRW` 누락 또는 0 / 음수: 내부 `FxParseError` → fallback
- [ ] HTTP 200 KRW 외 유효 통화 0개: 내부 `FxParseError` → fallback
- [ ] HTTP 200 비-ISO 4217 코드 (소문자, 숫자) 또는 비-number rate: 결과에서 제외 (다른 통화는 통과)
- [ ] HTTP 301/302 redirect: fetch 가 자동 추적
- [ ] HTTP 404 / 500: 내부 `FxFetchError` → fallback
- [ ] response.text() 자체가 throw: 내부 `FxParseError` → fallback

**네트워크:**

- [ ] DNS 실패 / TypeError: 내부 `FxFetchError` → fallback (캐시 또는 baseline)
- [ ] timeout (10s, AbortController): 내부 `FxTimeoutError` → fallback
- [ ] 캐시 stale (>24h) + fetch 실패: stale 캐시 반환, `meta:fxLastSync` 갱신 X
- [ ] 캐시 없음 + fetch 실패: `FX_BASELINE_<YYYY>Q<n>` **사본** 반환 (mutate-safe), 캐시 / lastSync 갱신 X

**Baseline (3차 fallback):**

- [ ] cold-start (캐시 없음 + 1차 실패) → baseline 반환
- [ ] baseline 은 사본 — 호출자가 mutate 해도 다음 호출 영향 없음
- [ ] baseline 분기 갱신 정책 (ADR-047): const 이름 + 값 + 테스트 동시 갱신

**동시성:**

- [ ] 동일 시점 `fetchExchangeRates()` 2회 호출: fetch 1회만 (in-flight dedup), 동일 Promise 반환 (ref equality)
- [ ] 첫 호출 완료 후 inflight 해제 — 두 번째 호출은 cache hit
- [ ] 실패 fallback 후에도 inflight 정리 — 다음 호출이 정상 동작

**손상된 캐시 자동 정리 (`fx:v1`):**

- [ ] 잘못된 JSON → 자동 삭제 + miss 처리
- [ ] shape 위반 (`rates` 누락 / 비-객체 / 빈 객체 / 음수 환율): 자동 삭제
- [ ] cache 가 JSON-parseable primitive (예: `"42"`): 자동 삭제
- [ ] `AsyncStorage.getItem` 자체가 throw: null 처리 (silent)
- [ ] `AsyncStorage.removeItem` reject 도 best-effort (catch swallow) — 다음 fetch 정상 진행

### 9.3 `src/lib/compare.ts`

#### `computeCategoryComparison(category, seoul, city, fx)`

**카테고리 매트릭스 (per persona × city × category):**

각 항목은 (persona × category × city) 의 의미 있는 조합 검증.

**rent:**

- [ ] `(seoul.rent.oneBed=700_000, vancouver.rent.oneBed=2300 CAD, fx={CAD:980})` → `multiplier ≈ 3.22`, `cityValueKRW=2_254_000`
- [ ] 페르소나=student → `share` 사용
- [ ] 페르소나=worker → `oneBed` 사용
- [ ] `seoul.rent.share === null` → fallback 정책 (e.g., studio 사용 또는 throws)

**food:**

- [ ] 자취 70/외식 30 평균
- [ ] 자취 50/외식 50 평균
- [ ] groceries 결측 → 외식만으로 계산
- [ ] restaurantMeal === 0 → throws (비정상 데이터)

**transport:**

- [ ] 정기권 비교 단순
- [ ] monthlyPass 결측 → singleRide × 30 fallback (정책)

**tuition:**

- [ ] 도시별 첫 학교 학사 학비 기준
- [ ] tuition 배열 비어 있음 → `null` multiplier (서울 기준 학비 가정 없음)
- [ ] level 매칭 없음 → throws

**tax:**

- [ ] 연봉 6만 단위 takeHomePctApprox 비교
- [ ] tax 배열 비어 있음 → `null` (워커 페르소나 시 hide)

**visa (서울 미존재):**

- [ ] `seoul.visa === undefined`, `city.visa === { studentApplicationFee: 150 }` → `isNew=true`, `multiplier=null`
- [ ] city.visa 도 undefined → 카드 미표시 (return undefined)

**FX 에러 전파:**

- [ ] fx 결측: `UnknownCurrencyError` 그대로 throw
- [ ] fx 결측이지만 KRW (서울만): KRW pass-through

#### `computeMonthlyTotal(persona, seoul, city, fx)` — PRD 부록 C 정확 일치

**유학생 (`student`):**

- [ ] 월 합계 = `share rent + (자취 70% + 외식 30%) food + monthlyPass transport`
- [ ] 학비는 합계 미포함, `tuitionAnnual` 별도 필드로 반환
- [ ] 의료·세금·통신비 미포함
- [ ] 결과 단위 KRW
- [ ] seoul vs vancouver 양쪽 동일 가정 적용

**취업자 (`worker`):**

- [ ] 월 합계 = `oneBed rent + (자취 50% + 외식 50%) food + monthlyPass transport`
- [ ] 의료비 미포함 (v1.0)
- [ ] 학비 미포함
- [ ] 세금은 비용이 아니라 수입 차감 항목 → 합계 미반영

**unknown:**

- [ ] 두 페르소나 결과를 모두 반환 (객체 `{ student: ..., worker: ... }`) 또는 합집합 정책 (결정 필요)
- [ ] 화면은 `student` 가정 디폴트 표시 + 토글 제공

**엣지:**

- [ ] city.rent.share === null + persona=student → fallback 정책 (studio 사용? throw?)
- [ ] city.transport.monthlyPass 결측 → 0 또는 throw 정책
- [ ] 환율 결측 → throws
- [ ] seoul 데이터에 monthlyPass 없음 → 기본값 (5.5만) 또는 throw

#### `getCardListForPersona(persona): Category[]`

- [ ] `student` → `['rent', 'food', 'transport', 'tuition', 'visa']` (정확한 순서, 5개)
- [ ] `worker` → `['rent', 'food', 'transport', 'tax', 'visa']` (5개)
- [ ] `unknown` → `['rent', 'food', 'transport', 'tuition', 'tax', 'visa']` (합집합 6개, 순서 명시)
- [ ] 잘못된 persona → TypeScript 차단, 런타임은 throws

### 9.3.2 `src/lib/priceDiff.ts` (ADR-102 — 식비 상세 차이 표기)

#### `priceDiff(baseVal, cityVal): PriceDiff`

- [x] 반올림한 차이가 ±5% 안 → `'same'` "비슷" (0 / +5% / +5.49% / −5% / −5.49%)
- [x] +5.51% → "+6%" (`'up'`), −5.51% → "−6%" (`'down'`)
- [x] 비쌈 "+66%", 쌈 "−46%" (부호 U+2212)
- [x] `pct` 는 반올림 전 원본
- [x] 2배 이상 → "N.N배" — 1.94배 "+94%" / 1.95배 "2.0배" / 2배 "2.0배" / 2.1배 "2.1배" (`isHot` 과 같은 기준)
- [x] 가격이 0·음수·NaN·Infinity → `InvalidNumberError`

#### `summarizePriceDiffs(rows): PriceDiffSummary`

- [x] 차이가 큰 순서(비싼 것부터) 정렬
- [x] 평균 = 항목별 차이 퍼센트의 평균 (시안 값 → "+24%"), 평균이 2배 이상이면 "N.N배"
- [x] 가장 비싼 항목 / 가장 싼 항목 — 해당 방향 항목이 없으면 `null`
- [x] `maxAbsPct` — 비싼 쪽·싼 쪽 중 절대값이 큰 쪽
- [x] `barScalePct` (막대 끝, ADR-103) — 최대 차이가 50~100% 면 최대 차이, 100% 초과면 100(`BAR_MAX_SCALE_PCT`), 모두 작으면 50(`BAR_MIN_SCALE_PCT`), 항목이 없어도 50
- [x] 한쪽 결측 항목 — `diff=null`, 맨 뒤, 평균·최댓값 제외 (ADR-089)
- [x] 비교할 항목이 없으면 `average=null`, `maxAbsPct=0`
- [x] 입력 배열 불변

#### `formatKRWFull` / `formatMonthDay` (`src/lib/format.ts`, ADR-102)

- [x] `formatKRWFull` — 만원 이상도 원 단위 ("21,560원"), 소수 반올림, NaN/Infinity → throw
- [x] `formatMonthDay` — "11월 8일" (앞자리 0 없음), UTC 기준, Date 객체, 잘못된 입력 → throw

#### `scaleRateUnit(rate)` (`src/lib/format.ts`, ADR-102)

- [x] 1원 이상 통화는 1단위 그대로 (CAD·USD·JPY 9.4·정확히 1)
- [x] 1원 미만 → 두 자리가 될 때까지 10배씩 (VND 0.053 → 1,000 / 53)
- [x] 경계값 (0.999 / 0.5 / 0.95 / 0.094 / 0.1 / 0.00012)
- [x] 0·음수·NaN·Infinity → throw

### 9.3.3 `src/lib/sourceAgency.ts` (ADR-102 → ADR-103 — 상세 출처 띠의 기관 이름)

- [x] URL 호스트로 기관을 찾는다 (긴 출처 문자열 미사용)
- [x] 하위 도메인·대문자·포트·http 동일, 끝만 같은 다른 호스트는 미대응
- [x] 표에 없는 출처 → 줄인 이름만 (`en=null`), http(s) 가 아닌 URL 도 throw 없음
- [x] `resolveSourceAgencies` — 같은 기관 한 번만, 순서 유지, 빈 목록
- [x] **실데이터 28개 도시의 식비 출처가 모두 표에 있다** (도시별 기대 이름 고정)
- [x] 겹치는 도메인은 **가장 구체적인(긴) 일치**가 이긴다 — `www.ons.gov.uk` 영국 통계청 /
      `tfl.gov.uk` 런던 교통공사 / `www.gov.uk` 영국 정부, 표 선언 순서 무관 (ADR-103)
- [x] **실데이터 28개 도시의 월세·교통·비자 출처가 모두 표에 있다** (도시별 기대 이름 고정,
      `en` 이 null 이 아님 — 서울 비자는 출처 자체가 없다)
- [x] 텍사스 교통 출처 — `dart.org` 댈러스 교통공사, `capmetro.org` 오스틴 교통공사, `austintexas.gov` 오스틴시(택시 근거 문서) (ADR-111)
- [x] 시카고 교통 출처 — `transitchicago.com` 시카고 교통공사, `chicago.gov` 시카고시(택시 근거 문서, 시 조례 값) (ADR-113, ADR-119)
- [x] 캘거리·애틀랜타 교통 출처 — `calgarytransit.com` 캘거리 교통공사, `calgary.ca` 캘거리시(택시 근거 문서), `itsmarta.com` 애틀랜타 교통공사, `atlantaga.gov` 애틀랜타시(택시 근거 문서, 추정치) (ADR-116)
- [x] 워싱턴 DC·샌디에이고 교통 출처 — `wmata.com` 워싱턴 교통공사, `dc.gov` 워싱턴 DC 정부(택시 근거 문서 — DFHV 요금 안내), `sdmts.com` 샌디에이고 교통공사(요금표·택시 최대 요금 공고 PDF 가 같은 기관이라 한 번만) (ADR-120)
- [x] **학비 출처는 표에 없다** — 모든 대학 출처가 `en=null` + 줄인 이름에 괄호·꼬리말("공식 국제학생 학비 페이지") 없음 — 학교 이름만 (ADR-103)

### 9.3.4 `src/lib/josa.ts` (ADR-103 — 요약 카드 첫 줄의 조사)

`topicParticle(word)` — 마지막 글자의 받침 유무로 '은'/'는'.

- [x] 6개 카테고리 라벨 — 월세·식비·학비·비자 `는` / 교통·세금 `은`
- [x] `CATEGORY_LABEL` 전체가 둘 중 하나를 돌려준다 (라벨이 늘어도 빠뜨리지 않는다)
- [x] 받침 있는/없는 낱말 (합계·서울·도쿄·파리·암스테르담·몬트리올)
- [x] 한글 음절로 끝나지 않으면 `InvariantError` — 빈 문자열·영문·숫자·한글+영문·자모·이모지

`objectParticle(word)` — '을'/'를' (ADR-108 — 비교 화면 합계 카드의 `…을 더한 금액`).

- [x] 교통 `을` / 식비·월세 `를` / 가운뎃점으로 이은 말(`월세·식비·교통`)은 마지막 글자로 `을`
- [x] 한글 음절로 끝나지 않으면 `InvariantError`

### 9.3.1 `src/lib/homeTotals.ts` (ADR-056, persona-removal step 3)

Home 화면 (`app/(tabs)/index.tsx`) 에서 추출한 단순화 총비용/배수 계산 순수 함수.
온보딩 도시 선택 화면과 공유하는 단일 출처. Compare 의 카테고리별 정밀 계산과
의도적으로 다른 근사값 (ADR-056).

#### `computeCityTotal(city, fx): number`

- [x] 밴쿠버 (CAD) — rent share + food(외식 20일 + groceries 4종 4회) + monthlyPass 합산
- [x] 서울 (KRW) — pass-through 합산 (fx 무관)
- [x] groceries 는 milk/eggs/rice/chicken 4종만 — ramen·bread·onion·apple 제외
- [x] rent 는 `share ?? studio ?? oneBed` 순 fallback
- [x] rent 전부 null → 0 fallback (food + transport 만)

#### `multFromTotals(city, seoulTotal, fx): number | '신규'`

- [x] 도시 총비용 / 서울 총비용 배수 (`computeMultiplier` 위임)
- [x] 서울 총비용 0 + 도시 총비용 > 0 → `'신규'`

### 9.3.5 `src/lib/visaCost.ts` (ADR-110 — 비자 금액 단일 출처)

`computeVisaFee(city, fx): number | null` — 비교 화면의 비자 줄과 상세 화면이 함께 쓰는 순수 함수. 비자 금액은
신청 수수료 하나다 (ADR-104 의 `computeVisaCost` 합계를 대체).

- [x] 신청 수수료를 원 단위로 환산 (150 CAD × 921.9703 → 138,296)
- [x] 수수료는 `studentApplicationFee` 우선, 없으면 `workApplicationFee`
- [x] 비자 데이터가 없거나 빈 객체 → `null` (0원으로 내지 않는다)
- [x] 기기에 남은 옛 JSON 의 `settlementApprox` 는 더하지 않는다 (정착 비용만 있던 도시 = 수수료 없음 → `null`)
- [x] 번들 시드의 서울을 뺀 27개 도시 모두 수수료가 있다

#### 두 화면 일치 — `app/compare/__tests__/visaParity.test.tsx`

번들 시드(`data/seed/all.json`)에서 비자 데이터가 있는 도시를 소수 환율로 **두 화면에 실제로 그려** 글자를 비교한다.

- [x] 번들 시드에 비자 데이터가 있는 도시는 서울을 뺀 27개
- [x] 도시 27개 각각 — 비교 화면 비자 줄 금액 = 상세 화면 요약 카드 금액
- [x] 밴쿠버 — 신청 수수료 150 CAD 만 (138,296원)

### 9.4 `src/lib/data.ts` (단일 batch fetch)

ADR-031 에 따라 28개 도시(서울 + 27) 는 단일 `all.json` 으로 fetch.

#### `loadAllCities(options?)`

**캐시:**

- [ ] cache hit (24h 이내): 네트워크 호출 없음, 즉시 반환
- [ ] cache miss → primary URL fetch → 저장 → 반환
- [ ] cache 만료 (>24h) → refetch
- [ ] `options.bypassCache=true`: 캐시 무시 (수동 새로고침)
- [ ] 캐시 키: `data:all:v1` 정확히
- [ ] 캐시에 timestamp 동시 저장 (TTL 검증용)
- [ ] 23h 59m: 여전히 hit
- [ ] 24h 정확: 만료 (경계 정책 명시)

**HTTP (primary GitHub Raw):**

- [ ] 200 + 정상 JSON: schemaVersion 검증 → cities 28개 모두 validateCity 통과 → 반환
- [ ] 200 + schemaVersion 미일치: throws `DataSchemaVersionError`
- [ ] 200 + cities 일부 누락 (예: 21개만): warn + 있는 도시만 반환
- [ ] 200 + 깨진 JSON: throws `DataParseError` → backup 시도
- [ ] 200 + 빈 body: throws → backup
- [ ] 200 + HTML (프록시): throws → backup
- [ ] 200 + 한 도시 스키마 위반: 해당 도시만 제외 + 나머지 반환 + warn
- [ ] 200 + 추가 필드 (스키마 외): 통과 + 무시
- [ ] 404: throws → backup
- [ ] 500: throws → backup
- [ ] 301/302: fetch 자동 추적

**Fallback chain:**

- [ ] primary 실패 → backup (jsDelivr) 시도
- [ ] backup 성공: 정상 동작, 캐시 저장
- [ ] backup 실패: 시드 (`assets/data/seed/all.json`) 사용 + 경고 플래그
- [ ] 시드 손상 (assets bundling 문제): throws `CitiesUnavailableError`

**네트워크:**

- [ ] DNS 실패 (primary) → backup 시도
- [ ] DNS 실패 (둘 다) → 시드
- [ ] timeout (10s, primary) → backup
- [ ] timeout (둘 다) → 시드

**동시성:**

- [ ] 동시 호출 2회: fetch 1회만 (in-flight dedup, 같은 Promise 반환)
- [ ] 첫 호출 진행 중 두 번째 호출: dedup
- [ ] 첫 호출 완료 후 두 번째: 캐시 hit

#### `getCity(id: string): CityCostData | undefined`

- [ ] loadAllCities 후 호출: 메모리 맵에서 즉시 반환
- [ ] 존재하는 도시 id: 데이터 반환
- [ ] 존재하지 않는 도시 id: undefined
- [ ] loadAllCities 호출 전: undefined (또는 throws — 정책 결정)
- [ ] 동기 함수 (Promise 아님)

#### `getAllCities(): CitiesMap`

- [ ] loadAllCities 후 호출: 메모리 맵 즉시 반환
- [ ] 호출 전: 빈 객체 또는 throws (정책)
- [ ] 동기 함수

#### `getLastSync(): Promise<string | null>` (app-shell phase step 4)

`meta:lastSync` 메타키 즉시 read. 캐시 새로고침 트리거 안 함. 부트로더가
`useSettingsStore.lastSync` 단방향 sync 에 사용 (DATA.md §269).

- [x] 메타키 존재 → ISO string 반환
- [x] 메타키 없음 → null 반환
- [x] saveCacheEntry 가 갱신한 메타키와 round-trip 일치

#### `validateCity(json): CityCostData` — 개별 도시 스키마 검증

(§14 에서 상세 매트릭스)

- [ ] 필수 필드 검증
- [ ] 타입 검증
- [ ] 값 sanity 검증
- [ ] 통과 시 정규화된 객체 반환
- [ ] 실패 시 throws `CitySchemaError` (어느 필드가 문제인지 메시지)

#### `validateAllJson(input: unknown): AllCitiesData` — 배치 파일 검증

- [ ] schemaVersion === 1 (다른 값 시 throws `CitySchemaError`)
- [ ] cities 가 객체
- [ ] cities 의 키 ≥ 1
- [ ] cities 의 모든 값이 validateCity 통과 (실패 시 어느 도시·어느 필드인지 메시지 포함)
- [ ] generatedAt 이 ISO datetime, fxBaseDate 가 ISO date
- [ ] 미지의 추가 필드 통과 + 무시
- [ ] 실패 시 throws `CitySchemaError` (스키마 위반) — JSON.parse 실패는 `parseAllCitiesText` 가 `CityParseError` throw

#### `parseAllCitiesText(text: string): AllCitiesData`

- [ ] 정상 JSON + 정상 schema → 통과
- [ ] 깨진 JSON / 빈 문자열 / HTML 응답 → throws `CityParseError`
- [ ] JSON.parse 성공 + schema 위반 → throws `CitySchemaError` (parse 가 아닌 schema 단계)
- [ ] `CityParseError.cause` 에 원본 SyntaxError 보존

#### `refreshCache()`

- [x] `bypassCache: true` 로 loadAllCities 호출 — stale 캐시를 무시하고 새 데이터로 교체
- [ ] `fx:v1` 도 갱신
- [ ] `useSettingsStore.lastSync` 업데이트
- [x] 결과 객체 반환 (`{ ok: true, lastSync: ISO }`)
- [x] 실패 시 (`{ ok: false, reason: string }`)
- [ ] 사용자 토스트 메시지에 사용

**ADR-074 회귀 방어 (데이터 퇴행 금지)** — 구버전은 캐시를 선삭제한 뒤 시드로 fallback 해
`ok: true` 를 반환했고, 그 결과 도시 21개가 2개로 무너졌다:

- [x] 네트워크 전멸 → `ok: false` (시드로 성공을 위장하지 않는다)
- [x] 실패해도 기존 도시 맵 보존 — `citiesInMemory` 가 시드로 덮이지 않는다
- [x] 실패해도 기존 캐시(`data:all:v1`) 보존 — 다음 콜드스타트가 복원한다
- [x] `loadAllCities({ allowSeedFallback: false })` → 시드로 덮지 않고 원 에러 throw

#### `migrateCacheV1ToV2(stored): CitiesMap | null` (스키마 변경 시)

- [ ] v1 캐시를 v2 형식으로 변환
- [ ] 변환 불가 → null (캐시 무시 + 재요청)
- [ ] 새 필드 기본값 채움
- [ ] 마이그레이션 후 새 키 (`data:all:v2`) 에 저장 + 구 키 삭제

#### `validateCity(json): CityCostData` — 스키마 검증

**필수 필드 결측:**

- [ ] `id` 누락 → throws
- [ ] `name.ko` 누락 → throws
- [ ] `name.en` 누락 → throws
- [ ] `country` 누락 → throws
- [ ] `currency` 누락 → throws
- [ ] `lastUpdated` 누락 → throws
- [ ] `rent` 누락 → throws
- [ ] `food` 누락 → throws
- [ ] `transport` 누락 → throws
- [ ] `sources` 누락 → throws
- [ ] `region` 누락 → throws

**타입 위반:**

- [ ] `currency` 가 number → throws
- [ ] `rent.oneBed` 이 string → throws
- [ ] `rent.share` 이 음수 → throws
- [ ] `lastUpdated` 가 잘못된 형식 (`2026/04/01`) → throws
- [ ] `country` 가 ISO 3166-1 alpha-2 아님 (`KOR`) → throws (또는 정규화)
- [ ] `currency` 가 ISO 4217 아님 (`KRW2`) → throws

**선택 필드:**

- [ ] `tuition` 없음 → 통과
- [ ] `tax` 없음 → 통과
- [ ] `visa` 없음 → 통과
- [ ] `tuition` 있지만 빈 배열: 통과 (학비 카드 미표시)

**값 sanity:**

- [ ] `lastUpdated` 미래 날짜: warn 또는 reject (정책)
- [ ] `lastUpdated` 1년 이상 과거: warn
- [ ] `rent.oneBed` 매우 크거나 작은 값: 통과 (정책으로 분기 갱신 시 30% 변동 검증은 별도 스크립트)

#### `migrateCacheV1ToV2(stored): CityCostData | null` (스키마 변경 시)

- [ ] v1 캐시를 v2 형식으로 변환
- [ ] 변환 불가 → null (캐시 무시)
- [ ] 새 필드 기본값 채움
- [ ] 마이그레이션 후 새 키 (`city:<id>:v2`) 에 저장 + 구 키 삭제

### 9.4.1 `__integration__/dataLayer.integration.test.ts` (data-layer phase step 4)

시드 fallback 경로 + 환율 변환 round-trip 을 모듈 경계 너머 검증. 실 네트워크 의존 없음.

- [x] 네트워크 실패 → 시드 fallback (28개 전량) → 메모리 맵 갱신 → `getCity('vancouver')` / `getAllCities()` 즉시 반환
- [ ] 서울 KRW pass-through (`convertToKRW(amount, 'KRW', {})` === amount)
- [ ] 밴쿠버 CAD → KRW 변환 (`fetchExchangeRates({ bypassCache: true })` 가 fetch 실패 시 hardcoded baseline 반환 → `convertToKRW` 가 정수 KRW)
- [x] `refreshCache()`: 네트워크 전멸 → `ok: false` + 기존 도시 맵 보존 (ADR-074)
- [x] `refreshCache()` 실패가 캐시를 지우지 않는다 (ADR-074)
- [x] `getAllCities()` 가 loadAllCities 호출 전 빈 객체, 후 시드 도시 **28개** 반환

### 9.4.2 `src/store/hydration.ts` (waitForAllStoresHydrated, stores phase step 4)

4 store 의 `persist.hasHydrated()` 가 모두 true 가 될 때까지 대기하는 boundary
helper. app-shell phase 의 부트로더가 useFonts + 4 store hydration 을 Promise.all
로 합성한다 (ARCHITECTURE.md §부팅·hydration 순서). store 추가 시 본 함수의
`Promise.all` 인자에 한 줄 추가 (ADR-051).

- [x] 모든 store 가 이미 hydrated → 즉시 resolve
- [x] 한 store 만 미완 → 그 store 의 `onFinishHydration` 콜백 발화 후 resolve
- [x] 4 store 모두 미완 → 4개 모두 완료 후에야 resolve (3 완료 시점은 pending)
- [x] resolve 후 등록 unsubscribe 호출 (콜백 누수 방지)
- [x] 스키마 위반 캐시 → onRehydrateStorage fallback 후 hasHydrated=true → 정상 resolve
- [x] (ADR-052 mitigation) JSON.parse 실패 캐시로 hasHydrated 가 false 로 남는 latent
      hang 은 `waitForStoresOrTimeout` 의 timeout guard 로 회복 (app-shell step 1).

### 9.4.3 `src/store/hydration.ts` — `waitForStoresOrTimeout` (app-shell phase step 1)

ADR-052 강제 요구사항 — hydration race + timeout fallback. 미완 store 만
INITIAL_STATE 강제 (정상 hydrated store 는 보존). dev 빌드 콘솔 warn.

- [x] `DEFAULT_HYDRATION_TIMEOUT_MS` 상수 ADR-052 의 3~5초 범위 내
- [x] 모든 store hydrated → `'ok'` 반환, setState fallback 호출 없음
- [x] 한 store 만 미완 + timeout → `'timeout'`, 그 store 만 `setState(INITIAL)`
- [x] 4 store 모두 미완 + timeout → 4 store 모두 `setState(INITIAL)`
- [x] timeout 시 정상 hydrated store 는 보존 (조합 변경: favorites/settings 만 미완)
- [x] timeout 만료 시 dev `console.warn` 1회 + 'ADR-052' 문구 포함
- [x] 정상 완료가 timeout 보다 먼저 → `'ok'`, setState 호출 없음 + warn 없음
- [x] 인자 미제공 시 default 5000ms 적용

### 9.5 `src/store/persona.ts` (삭제됨 — ADR-067, persona-removal step 7)

페르소나 개념 제거로 store 삭제. `onboarded` 플래그는 `src/store/onboarding.ts` (§9.8.5) 로 이전.

### 9.6 `src/store/favorites.ts`

**기본:**

- [x] 초기 상태: `cityIds: []`
- [x] `add('vancouver')` → `['vancouver']`
- [x] `add('vancouver')` 두 번: 중복 제거, 길이 1 유지
- [x] `add('toronto')` → `['vancouver', 'toronto']` (추가 순서)
- [x] `remove('vancouver')` → `['toronto']`
- [x] `remove('nonexistent')` → 에러 없이 무시
- [x] `has('toronto')` → `true`
- [x] `has('paris')` → `false`
- [x] `clear()` → `[]`

**상한·정책:**

- [x] 50개 도달: 51번째 add → 거부 + 결과 반환 (`{ ok: false, reason: 'limit' }`)
- [x] 49 + add 1 → 50, OK
- [x] 50 + remove 1 + add 1 → 50, OK

**Bulk:**

- [x] `addMany(['v', 't'])` → 순서 보존, 중복 제거
- [x] `addMany([...])` 가 limit 위반 → atomic 거부 (부분 추가 X), 기존 state 유지
- [x] `removeMany(['v'])` → 일부만 제거 가능
- [x] `toggle('v')` 두 번 → 빈 배열로 복귀

**Persist:**

- [x] add → reload → 같은 배열
- [x] remove → reload → 갱신 반영

**마이그레이션 (deferred):**

- [ ] (v2 도입 시 추가) v1 → v2: migrate 함수 spy + 새 필드 기본값 검증

### 9.7 `src/store/recent.ts`

- [x] 초기 상태: `cityIds: []`
- [x] `push('vancouver')` → `['vancouver']`
- [x] `push('toronto')` → `['toronto', 'vancouver']` (최신이 앞)
- [x] 같은 도시 push (`vancouver` 다시): `['vancouver', 'toronto']` (최신 위치, 중복 제거)
- [x] 5개 push 후 6번째: 마지막 evict
- [x] 정확히 5개일 때: max 유지
- [x] `clear()` → 빈 배열
- [x] persist round-trip

**마이그레이션 (deferred):**

- [ ] (v2 도입 시 추가) v1 → v2: migrate 함수 spy + 새 필드 기본값 검증

### 9.8 `src/store/settings.ts`

시그니처: `updateLastSync(date: Date | string | null): void` — Date 는 `toISOString()`,
string 은 `new Date(string).toISOString()` 정규화, null 은 clear. 잘못된 입력 (NaN
Date) 은 silent 무시 (lib 가 아닌 reactive 표시용 store 라 throw 안 함, ADR-014).

- [x] 초기: `lastSync: null`
- [x] `updateLastSync(Date)` → ISO 문자열로 저장
- [x] `updateLastSync(string)` → `new Date(string).toISOString()` 정규화 결과 저장
- [x] `updateLastSync(string)` 비-UTC ISO → UTC 정규화 (예: `+09:00` → `Z`)
- [x] `updateLastSync(null)` → clear (`lastSync: null`)
- [x] 잘못된 string (`'not-a-date'`) → silent 무시, 기존값 유지
- [x] 잘못된 Date (`new Date('garbage')`) → silent 무시, 기존값 유지
- [x] `reset()` → 초기 상태 복귀
- [x] persist key 정확히 `settings:v1`
- [x] partialize: 액션 미영속화, lastSync 만 저장
- [x] persist round-trip (rehydrate 후 같은 값)
- [x] hydration 후 null 이 아닌 값 (저장돼 있던 값 복원)
- [x] 손상 캐시 (잘못된 JSON) → 초기 상태 fallback + INITIAL 직렬화로 정리
- [x] 손상 캐시 (lastSync 가 number) → 초기 상태 fallback
- [x] 손상 캐시 (lastSync 가 객체) → 초기 상태 fallback

**마이그레이션 (deferred):**

- [ ] (v2 도입 시 추가) v1 → v2: migrate 함수 spy + 새 필드 기본값 검증

### 9.8.1 `src/store/rentChoice.ts` (ADR-060)

월세 카테고리는 4 주거 형태 (share/studio/oneBed/twoBed) 합산이 의미 없어
(한 사람이 동시 거주 X) 사용자가 비교 기준으로 선택한 한 가지 형태를 단일
출처로 두는 store. Detail 화면에서 바꾼 선택이 Compare hero / 월세 카드에도
즉시 반영되도록 양 화면이 동일 store 구독.

**기본 동작:**

- [x] 초기 상태 `{ rentChoice: 'share' }`
- [x] `setRentChoice(...)` 4 literal 모두 반영 (share/studio/oneBed/twoBed)
- [x] `reset()` → 초기 상태 복귀

**영속화:**

- [x] persist key 정확히 `rentChoice:v1`
- [x] partialize: 액션 미영속화, rentChoice 만 저장
- [x] round-trip: storage 에 박힌 v1 entry → rehydrate 후 메모리 반영

**손상 캐시 / 알 수 없는 literal — INITIAL fallback (silent fail 금지):**

- [x] 잘못된 JSON → INITIAL
- [x] 알 수 없는 rentChoice literal (e.g., `'penthouse'`) → INITIAL
- [x] rentChoice 누락 → INITIAL
- [x] rentChoice 가 number 등 잘못된 타입 → INITIAL

**`RENT_CHOICE_FALLBACK_ORDER`:**

- [x] 순서 고정: `share` → `studio` → `oneBed` → `twoBed`

**`resolveRentChoice` (순수 함수 — Compare/Detail 단일 fallback 정책):**

- [x] 선택값이 있으면 그대로 반환 `{ key, value }`
- [x] 선택값이 null → fallback 순서로 첫 non-null
- [x] 선택값 + 일부 fallback 도 null → 다음 fallback 으로 진행
- [x] 모든 키가 null → null 반환 (호출자 분기)
- [x] 선택 키 자체는 fallback 순회에서 skip (중복 검사 방지)

**Hydration:**

- [x] `waitForAllStoresHydrated` 가 본 store 도 동시 await (`hydration.ts` 5 store)

**마이그레이션 (deferred):**

- [ ] (v2 도입 시 추가) v1 → v2: migrate 함수 spy + 새 필드 기본값 검증

### 9.8.2 `src/store/tuitionChoice.ts` (ADR-061)

학비 카테고리 단일 선택 + 직접 입력 store. 도시별 map (`Record<cityId, choice>`) —
도시별 학교 라인업이 다르므로 각 도시 선택값을 독립적으로 보존. preset (school
이름) 또는 custom (사용자 입력 연 학비). Detail 시트에서 바꾼 선택이 Compare
hero / 학비 카드에도 즉시 반영.

**기본 동작:**

- [x] 초기 상태 `{ choices: {} }` (도시별 미선택)
- [x] `setTuitionChoice(cityId, { kind: 'preset', school })` 도시별 entry
- [x] `setTuitionChoice(cityId, { kind: 'custom', annual })` custom entry
- [x] 도시별 선택은 독립 — paris / london 동시 보존
- [x] `clearTuitionChoice(cityId)` 그 도시만 제거 (다른 도시 선택 보존)
- [x] `clearTuitionChoice` 미존재 cityId → state 변경 없음 (no-op, 객체 동일성 유지)
- [x] `reset()` 모든 도시 선택 제거

**영속화:**

- [x] persist key 정확히 `tuitionChoice:v1`
- [x] partialize: 액션 미영속, choices 만 저장
- [x] round-trip: storage v1 entry → rehydrate 후 메모리 반영

**손상 캐시 — INITIAL fallback (silent fail 금지):**

- [x] 잘못된 JSON → INITIAL
- [x] choices 누락 → INITIAL
- [x] 알 수 없는 kind → INITIAL
- [x] preset 의 school 누락 → INITIAL
- [x] custom 의 annual 음수/0 → INITIAL
- [x] custom 의 annual NaN/string → INITIAL

**`resolveTuitionChoice` (순수 함수):**

- [x] choice 미지정 + entries 있음 → entries[0] fallback
- [x] preset 매칭 성공 → 그 entry 반환
- [x] preset 매칭 실패 (학교 사라짐) → entries[0] fallback
- [x] custom → entries 무시하고 `{ school: '직접 입력', annual, isCustom: true }`
- [x] entries 부재 + preset → null
- [x] entries 부재 + custom → custom 그대로 (사용자 입력 우선)
- [x] entries 부재 + choice 미지정 → null

**Hydration:**

- [x] `waitForAllStoresHydrated` 가 본 store 도 동시 await (7 store)
- [x] `forceInitialOnUnhydratedStores` 가 본 store 도 INITIAL 적용 분기 cover

### 9.8.3 `src/store/taxChoice.ts` (ADR-061)

세금 카테고리 단일 선택 + 직접 입력 store. 도시별 map. preset (annualSalary
매칭) 또는 custom (사용자 입력 annualSalary). custom 의 takeHomePctApprox 는 도시
첫 preset 의 값을 차용 — 단순화 정책 (세율은 도시별 평균값 사용).

**기본 동작:**

- [x] 초기 상태 `{ choices: {} }`
- [x] `setTaxChoice(cityId, preset)` / `setTaxChoice(cityId, custom)` 갱신
- [x] 도시별 독립
- [x] `clearTaxChoice` 미존재 cityId → no-op
- [x] `reset()` 전체 제거

**영속화:**

- [x] persist key 정확히 `taxChoice:v1`
- [x] partialize: 액션 미영속, choices 만
- [x] round-trip

**손상 캐시 — INITIAL fallback:**

- [x] 잘못된 JSON → INITIAL
- [x] 알 수 없는 kind → INITIAL
- [x] annualSalary 음수 → INITIAL

**`resolveTaxChoice` (순수 함수):**

- [x] choice 미지정 + entries → entries[0] fallback
- [x] preset 매칭 성공
- [x] preset 매칭 실패 → entries[0] fallback
- [x] custom → 사용자 annualSalary + 도시 첫 preset 의 takeHomePct
- [x] custom + entries 부재 → null (takeHomePct 차용 불가)
- [x] entries 부재 + 미지정 → null

**Hydration:**

- [x] `waitForAllStoresHydrated` 동시 await + forceInitial 적용 cover

### 9.8.4 `src/store/categoryInclusion.ts` (삭제됨 — ADR-108)

포함/제외 토글 store 는 ADR-108 로 없어졌다 (`src/store/categoryInclusion.ts` 와 테스트 파일 삭제 —
`getDefaultInclusion`·`resolveInclusion`·`useCategoryInclusionStore` 포함). 비교 화면의 합계는 언제나
월세·식비·교통이고, 기기에 남는 옛 `categoryInclusion:v1` 값을 읽지 않는다는 것은 화면 테스트가 고정한다 (§9.24).

### 9.8.5 `src/store/onboarding.ts` (ADR-067)

온보딩 완료 플래그 store — 페르소나 제거(ADR-067)로 persona store 에서 이전한
`onboarded` 를 단일 목적 store 로 분리. `settings.ts` 형틀 미러 (단일 boolean
필드 + persist + INITIAL fallback). persona store 삭제는 step 7 담당이라 본
step 시점엔 persona/onboarding 두 store 가 공존.

**기본 동작:**

- [x] 초기 상태 `{ onboarded: false }`
- [x] `setOnboarded(true)` → state 변경
- [x] `setOnboarded(false)` → state 변경
- [x] `reset()` → 초기 상태 복귀

**영속화:**

- [x] persist key 정확히 `onboarding:v1`
- [x] partialize: 액션 미영속화, onboarded 만 저장
- [x] round-trip: storage v1 entry → rehydrate 후 메모리 반영

**손상 캐시 — INITIAL fallback (silent fail 금지, CLAUDE.md CRITICAL):**

- [x] 잘못된 JSON → INITIAL + INITIAL 직렬화로 정리
- [x] onboarded 가 boolean 아님 → INITIAL + 정리
- [x] onboarded 누락 → INITIAL

**Hydration race:**

- [x] `hasHydrated()` 가 rehydrate 후 true
- [x] hydration 진행 중 read 는 직전 setState 결과를 일관 반영
- [x] `onFinishHydration` 콜백이 완료 후 1회 호출

**마이그레이션 (deferred):**

- [x] v1 entry → migrate 함수 미진입 (version 일치)
- [x] 미래 v0 entry → migrate stub 통과 (v2 도입 시 실 변환 검증으로 확장)

**Hydration boundary (step 2 wiring):**

- [ ] (step 2) `waitForAllStoresHydrated` 가 본 store 도 동시 await + forceInitial 적용 cover

### 9.8.6 `src/store/comparePair.ts` (city-pair-compare phase step 0)

비교 탭(도시끼리 비교)에서 마지막으로 고른 두 도시를 기억하는 store — 왼쪽
`baseId`(기준) / 오른쪽 `cityId`(대상), 미선택은 `null`. 칸을 고를 때마다 저장.
store 는 도시 id 의 존재 여부도 `baseId === cityId` 도 검증하지 않는다 (존재
검증·같은 도시 방지는 선택 화면 책임, `src/lib/data.ts` 의존 금지).

**기본 동작:**

- [x] 초기 상태 `{ baseId: null, cityId: null }`
- [x] `setBase('vancouver')` → baseId 만 변경
- [x] `setCity('toronto')` → cityId 만 변경
- [x] 두 칸 모두 채우면 둘 다 보관
- [x] 같은 칸 재선택 → 마지막 값으로 교체
- [x] 도시 목록에 없는 id 도 그대로 보관 (존재 검증은 화면 책임)
- [x] 두 칸에 같은 도시도 허용 (같은 도시 방지는 화면 규칙)

**영속화:**

- [x] persist key 정확히 `comparePair:v1`
- [x] partialize: 액션 미영속화, baseId/cityId 만 저장
- [x] round-trip: 저장된 v1 entry → rehydrate 후 두 칸 복원
- [x] 한 칸만 고른 상태 (`cityId: null`) 도 round-trip

**손상 캐시 — INITIAL fallback, 부분 복구 금지 (silent fail 금지, CLAUDE.md CRITICAL):**

- [x] 잘못된 JSON → INITIAL + INITIAL 직렬화로 정리
- [x] 저장된 state 가 객체 아님 → INITIAL
- [x] baseId 가 `string | null` 아님 (number) → **두 칸 모두** 초기화 (살아남은 반대편 칸도 버린다)
- [x] cityId 가 `string | null` 아님 (객체) → 두 칸 모두 초기화
- [x] 필드 누락 → 그 칸은 미선택 (`null`) 으로 복원 (merge 가 INITIAL 로 채움 — 타입 위반 아님)

**Hydration:**

- [x] `hasHydrated()` 가 rehydrate 후 true
- [x] `waitForAllStoresHydrated` 대기 목록 포함 + timeout 시 forceInitial 적용 — §9.4.2 / §9.4.3

**마이그레이션 (deferred):**

- [x] v0 entry → migrate stub 통과 + 메모리 반영
- [ ] (v2 도입 시 추가) v1 → v2: migrate 함수 spy + 새 필드 기본값 검증

### 9.9 `src/components/typography/Text.tsx` (components phase step 0)

8 variant — Display / H1 / H2 / H3 / Body / Small / Tiny / MonoLabel. 단일 base
+ variant 매핑. fontFamily / fontSize / color / line-height / letter-spacing 모두
tailwind.config.js 토큰 — 매직 hex / px 금지 (CLAUDE.md CRITICAL).

- [x] children 렌더 (영어 / 한글 / 한글+이모지 / 숫자) — 8 variant × 4 = 32 case
- [x] 정확한 fontFamily class 적용 (font-manrope-extrabold 등 8 variant)
- [x] 정확한 fontSize class 적용 (text-display 등)
- [x] 정확한 color 토큰 — 5 색상 (navy / gray / gray-2 / white / orange) override
- [x] line-height / letter-spacing 은 tailwind config 의 fontSize tuple 에 통합 (text-display 가 line-height + letter-spacing 포함)
- [x] uppercase 변환 (MonoLabel) — 영문 / 한국어 / 숫자 케이스 분기
- [x] `numberOfLines={1}` / `={2}` / 미제공 (3 case) passthrough
- [x] `style` prop passthrough
- [x] `testID` passthrough
- [x] `className` prop composed (추가 클래스 결합)
- [x] `accessibilityRole` (heading 류 default 'header', body/small/tiny default 'text', override 가능)
- [x] `displayName` — 8 variant 모두 export 이름과 일치 (`Display` / `H1` / `H2` / `H3` / `Body` / `Small` / `Tiny` / `MonoLabel`) — React DevTools 가독성
- [x] 한국어 어절 단위 줄바꿈 — 8 variant 모두 `lineBreakStrategyIOS="hangul-word"` (RN 기본값은 iOS 에서 음절 단위로 끊음)
- [ ] 매우 긴 텍스트: `numberOfLines` 없을 때 wrap 됨 (RN Text 기본 — 검증 불요)
- [ ] snapshot per component (TESTING.md §6 안티패턴 — 핵심 텍스트 검증으로 대체)

### 9.10 `src/components/Icon.tsx` (components phase step 1)

design/README.md §Assets 의 25 아이콘 카탈로그 단일 진입점. lucide-react-native
(ADR-054) 정적 매핑. 사용처는 IconName 만 알면 됨 — lucide 컴포넌트 직접
import 금지.

**전체:**

- [x] 28 IconName (`home, compare, star, settings, search, back, more, house, fork, bus, passport, graduation, briefcase, globe, chev-right, chev-down, info, refresh, mail, shield, book, user, plus, filter, up, close, arrow-left, arrow-right`) 각각 렌더
- [x] ICON_NAMES 배열은 28개 + 중복 없음
- [ ] 잘못된 name (TypeScript 차단) — 런타임 도달 불가, 테스트 불요
- [ ] snapshot per icon (TESTING.md §6 안티패턴 — props 검증으로 대체)

**Props:**

- [x] `size` 기본 22 → wrapper width/height 22, 커스텀 32 적용 검증
- [x] `color` / `strokeWidth` prop 전달 시 crash 없음 (lucide 내부 색상 / stroke 적용은 라이브러리 책임 — 테스트 환경에서 SVG props 검증 어려움)
- [x] `color` 타입은 `tokens.colors` literal union 만 허용 (매직 hex 차단)
- [x] `testID` 전달
- [x] `accessibilityLabel` 전달 / 미제공 모두 검증
- [x] **iOS / Android 크로스플랫폼 a11y** — `accessibilityLabel` 있을 때: `accessible=true` (iOS VoiceOver 노출) + `importantForAccessibility='yes'` (Android TalkBack 노출) + `accessibilityRole='image'`
- [x] **데코레이티브 아이콘** — `accessibilityLabel` 없을 때: `accessible=false` (iOS skip) + `importantForAccessibility='no'` (Android skip) + role 미설정

**Stroke 정합성:**

- [ ] 모든 line-style 아이콘: viewBox 24×24 (lucide-react-native 라이브러리 보증)
- [ ] 모든 SVG path 가 stroke 속성 사용 (lucide 책임)
- [ ] `more` 는 lucide 의 `MoreHorizontal` (line dots) — design/README §9.10 의 "fill circle 3개" 와 시각 차이 minor. ADR-054 명시.

### 9.11 `src/components/Screen.tsx` (components phase step 2)

SafeAreaView wrap + 배경 + horizontal padding + 선택적 ScrollView. testID 는
inner View / ScrollView 에 부여 (jest 의 SafeAreaView mock 이 passthrough 라
chrome 클래스 검증은 inner 노드 기준).

- [x] 자식 렌더
- [x] SafeAreaView 적용 (default edges `['top', 'bottom']`, prop 으로 override) — 탭 화면은 `TAB_SCREEN_EDGES`(`['top']`) 사용 (§9.26·§9.29)
- [x] 배경색 토큰 + flex-1 (SafeAreaView 의 className)
- [x] `scroll=true`: ScrollView wrap + `contentContainerStyle.flexGrow=1`
- [x] `scroll=false` (default): 일반 View
- [x] `padding` 토큰 4 case (none / screen-x / screen-x-tight / screen-x-loose)
- [x] `scroll=true + padding=none`: ScrollView className 미설정
- [x] `scroll=true + padding=screen-x`: ScrollView className 에 padding
- [x] `testID` 전달 (inner View / ScrollView)
- [ ] iOS notch / iPhone SE: SafeAreaView 라이브러리 책임 — 본 컴포넌트는 prop 위임

**`footer` 슬롯 (§9.45 — ADR-077 / admob-banner-ads step 3):** 광고를 모르는 순수 레이아웃 슬롯. SafeAreaView mock 이 children passthrough 라 `UNSAFE_getByType(SafeAreaView).children` 순서로 배치 검증.

- [x] `scroll=true` + `footer` → footer 렌더, ScrollView 안에 없음(`within(sv)` null), SafeAreaView 자식 `[ScrollView, footer]` (마지막)
- [x] `scroll=false` + `footer` → footer 렌더, inner View 안에 없음, SafeAreaView 자식 `[inner View, footer]` (마지막)
- [x] `footer` 미지정 (`scroll` true/false) → SafeAreaView 자식 1개 — 래퍼 View 추가 없음, 기존 구조·스냅샷 무변경
- [x] `padding="screen-x"` + `footer` (`scroll` true/false) → padding 은 ScrollView / inner View 에만, footer 의 부모(SafeAreaView) className 에 `px-` 없음 (폭 전체)

### 9.12 `src/components/TopBar.tsx` (components phase step 2)

**Prop 조합 매트릭스 (8개):**

- [x] title 만
- [x] title + back
- [x] title + right
- [x] title + back + right
- [x] title + subtitle
- [x] title + subtitle + back
- [x] title + subtitle + right
- [x] title + subtitle + back + right (full)

**Title variant:**

- [x] `titleVariant` 기본 'h2' (18px Manrope 800) — Home / Settings / Detail
- [x] `titleVariant='h3'` (14px Manrope 700) — Compare 화면 사양

**개별 동작:**

- [x] back 버튼 탭 → onBack 호출
- [x] back 버튼 시각: 36×36, `bg-light` (디자인 토큰)
- [x] right accent='star' → 배경 `bg-light` 유지, 아이콘 stroke·fill = `colors.yellow` (ADR-083)
- [x] right accent='default' → `bg-light`
- [x] right 버튼 탭 → onRightPress 호출
- [x] **`rightIcon` + `onRightPress` 둘 다 있어야 버튼 렌더** — 한쪽만 주면 silent no-op 회피 차원에서 버튼 미렌더 (rightIcon-only / onRightPress-only 두 케이스 모두 검증)
- [x] title 긴 문자열: `numberOfLines=1`
- [x] subtitle 11px Tiny: `numberOfLines=1`
- [x] back 버튼 a11y — `role='button'` + label `'뒤로가기'`
- [x] right 버튼 a11y — `role='button'` + label (default `'우측 메뉴'`, `rightIconAccessibilityLabel` prop 으로 override 가능)
- [x] testID 미제공 시 정상 렌더 + label 로 조회 가능

### 9.13 `src/components/BottomTabBar.tsx` (components phase step 2)

- [x] 4개 탭(홈/비교/즐겨찾기/설정) 한국어 라벨 렌더
- [x] active 탭 (4 케이스 매트릭스) — `accessibilityState.selected=true`
- [x] inactive 탭 — `accessibilityState.selected=false`
- [x] 4 탭 클릭 → onSelect(tab) 호출 (각 탭별 검증)
- [x] active 탭 라벨 → `text-orange`, inactive → `text-gray-2`
- [x] safe area bottom padding (iPhone X+ mock 14px)
- [x] iPhone SE (bottom inset 0) — paddingBottom: 0
- [x] 탭 a11y — `role='button'` + accessibilityLabel (한국어)
- [x] testID 미제공 시 정상 렌더 + label 로 조회 가능
- [ ] 탭 변경 시 햅틱 피드백 — v1.0 미스코프 (별도 ADR)
- [ ] 라벨 폰트는 design/README "Mulish 600" 이지만 Mulish-SemiBold 에셋 부재로 Mulish Regular 로 대체. v1.x 에셋 추가 시 갱신.

### 9.14 `src/components/cards/HeroCard.tsx` (삭제됨 — ADR-103, detail-compare-redesign step 7)

Compare(orange) / Detail(navy) hero card. 듀얼 progress bar + 가운데 배수 + footer. 비교 화면 합계 카드가
`DiffSummaryCard`(§9.20.0c, step 4) 로, 마지막 호출처였던 비자 상세가 `AmountSummaryCard`(§9.20.0h, step 6)
로 옮겨가 호출처가 0 이 되어 컴포넌트·테스트·스냅샷과 전용 토큰(`HERO_SEOUL_BAR_OPACITY`·`HERO_FOOTER_OPACITY`)을
모두 지웠다. 막대 정규화 케이스는 `DiffBar` 의 `barRatio` 클램프(§9.20.0f) 가 잇는다.

### 9.15 `src/components/MenuRow.tsx` (components phase step 3)

설정 화면 메뉴 행. 3 variant (default / hot / dim) + isLast border 제어 +
disabled + showChevron + rightText. design/README §5 (Settings).

- [x] default variant — bg-light icon box + navy label + chevron
- [x] hot variant — orange-soft icon bg + label navy 유지 (icon 만 강조)
- [x] dim variant — label gray-2
- [x] rightText 있을 때 → 우측 Tiny 렌더
- [x] rightText 없을 때 → 미렌더
- [x] rightText 긴 경우 → numberOfLines={1}
- [x] isLast=true → bottom border 미적용
- [x] isLast 미지정 (default false) → border-b border-line 적용
- [x] disabled=true → opacity-50 + accessibilityState.disabled + onPress 미호출. Pressable `disabled` prop 도 전달 (Android ripple / iOS pressed opacity 차단 — RN 내부 처리라 RNTL host node 로 surface 안 됨, 사용자 관점 동작으로만 검증)
- [x] disabled=false → onPress 호출
- [x] showChevron=true (default) → chev-right 렌더 (testID `${testID}-chevron`)
- [x] showChevron=false → chevron 미렌더 (dim 류)
- [x] a11y — accessibilityRole='button' + accessibilityLabel = label prop

### 9.16 `src/components/RegionPill.tsx` (components phase step 3)

홈 권역 필터 chip. design/README §3.

- [x] active=true → bg-orange + white label + accessibilityState.selected=true (ADR-106)
- [x] active=false → bg-white + border-line + navy label + selected=false
- [x] count 있을 때 → `"북미 (8)"` 형식
- [x] count 없을 때 → 라벨만
- [x] count=0 → 명시적으로 `"(0)"` 표기 (정보 보존)
- [x] 긴 region 이름 → numberOfLines={1}
- [x] 탭 → onSelect 호출
- [x] hit slop 44×44 — `{ top: 8, bottom: 8, left: 8, right: 8 }` (padding + slop ≥ 44)
- [x] a11y — accessibilityRole='button' + accessibilityLabel = displayLabel (count 포함)
- [x] snapshot — active / inactive 각 1 케이스 (TESTING.md §6.1 — 단순 시각 컴포넌트)

### 9.17 `src/components/ComparePair.tsx` (ADR-108 — 비교 화면 항목 목록의 줄)

> ADR-108 로 **카드에서 목록의 줄이 됐다** — 머리 줄(이름·"제외됨" 배지·합산 포함 Switch)과 몸통이 한 줄로
> 합쳐졌고, 토글·배지·흐림 처리·서울 0원 카드(`baseLabel=null`)가 없어졌다. 월세·식비·교통만 이 줄을 쓴다
> (학비·세금·비자는 §9.17.1). Hot 판정은 호출부가 `isHot(배수)` 로 정해 `hot` 으로 넘긴다 (표기 `N.N배` 와의
> 일관성은 화면 테스트가 고정 — §9.24). 없어진 testID: `-toggle`·`-excluded-badge`.

**금액 · 차이 표기 (원 단위 + 퍼센트 — ADR-103):**

- [x] 이름 / 기준 금액 한 줄(`서울 776,667원`) / 대상 금액 / 차이 표기(`<testID>-diff`) 렌더
- [x] 비쌈 → 주황 막대(`<testID>-bar`) + 주황 글자 / 쌈 → 파랑 / 비슷 → 회색
- [x] 막대 길이 = `barRatio` (기준선 한쪽 폭 대비)
- [x] 글자는 한 줄 + `adjustsFontSizeToFit` — 긴 도시명(샌프란시스코)·큰 금액을 잘라내지 않는다

**Hot 규칙 (판정은 호출부의 `isHot` — CLAUDE.md):**

- [x] `hot=true` → 아이콘 박스 `bg-orange-soft` / `hot=false`·미지정 → `bg-light`

**결측 (ADR-089):**

- [x] `diff=null` → 차이 표기·막대 미렌더, 금액(`—` 포함)은 그대로, `0원` 없음

**인터랙션 · 접근성:**

- [x] 줄 전체가 `button` 요소 **1개** — press → `onPress`
- [x] `accessibilityLabel` = `이름, 기준 도시 금액, 대상 도시 금액, 차이` (`월세, 서울 776,667원, 밴쿠버 1,605,578원, +66%`)
- [x] 차이가 없으면(결측) 라벨에서 차이만 빠진다
- [x] `switch` 요소·"제외됨" 글자·opacity 없음 (ADR-062 대체)

**줄 모양:**

- [x] 바깥 열 고정 폭(`w-[88px]` / `w-[72px] items-end`) → 세 줄의 기준선이 같은 x
- [x] 마지막 줄이 아니면 `border-b`, `isLast` 면 없음
- [x] category 6종 아이콘 박스 렌더 / testID 미지정 시 하위 testID 없음

### 9.17.1 `src/components/CompareExtraRow.tsx` (ADR-108 — "기타 알아보기" 줄)

학비·세금·비자 — 합계에 더하지 않고 금액만 낸다.

- [x] 금액 1개(서울 기준 모드): 이름 + 금액(`<testID>-amount`) + **금액 아래** 기간 글자, 도시 이름은 줄에 없다
- [x] 금액 1개: `accessibilityLabel` = `학비, 1년, 뉴욕 86,145,312원` (이름, 기간, 도시 + 금액)
- [x] 금액 2개(도시끼리 모드): 줄마다 도시 이름 + 금액(`-amount-0`·`-amount-1`, 기준 → 대상 순), 기간 글자는 이름 **아래** 한 번
- [x] 좁은 화면 — 도시 이름은 한 줄 + `shrink`(…), 금액은 `shrink-0` 이고 `adjustsFontSizeToFit` 없음
- [x] 값이 없는 도시 → `—` (`0원` 없음), 화면 읽기 라벨은 `값 없음`
- [x] 줄 전체가 `button` 1개 — press → `onPress`. 막대(`-bar`)·차이(`-diff`)·`switch` 없음
- [x] 마지막 줄이 아니면 `border-b`, `isLast` 면 없음 / testID 미지정 시 금액 testID 없음 (두 모양 모두)

### 9.17.2 `src/components/DiffAxis.tsx` (ADR-108 — 축 안내 줄 공용 부품)

상세의 차이 목록 위에 있던 축 안내 줄을 꺼낸 부품. 상세(`detail-<카테고리>-axis`)와 비교 화면(`compare-axis`)이 함께 쓴다.

- [x] `쌈`(파랑, `<testID>-arrow-left`) · `비쌈`(주황, `<testID>-arrow-right`)
- [x] 기준 도시 이름은 화면에 없고 `accessibilityLabel`(`막대가 왼쪽이면 {기준}보다 쌈, 오른쪽이면 비쌈`)에만 있다
- [x] 양옆 빈 칸의 폭은 호출부가 넘긴 클래스 그대로 (`leftClassName`·`rightClassName`)
- [x] testID 미지정 시 화살표 testID 없음

### 9.18 `src/components/FavCard.tsx`

**accent variant:**

- [x] accent=true: bg-orange-soft (첫 카드, ADR-106) — hot 배수 orange-deep, 그 외 배수 navy, 영문명은 투명도 없이 gray
- [x] accent=false: bg-white + border-line (기본)
- [x] accent 미지정 → false

**Hot 규칙 (경계값) — 표시값 (rounded) 기반:**

- [x] mult=1.94 → not hot (반올림 1.9, navy mult)
- [x] mult=1.99 → hot (반올림 2.0, orange — PR #16 review 이슈 1)
- [x] mult=2.0 → hot (orange mult)
- [x] mult=2.3 → hot
- [x] mult=0.8 → cool (↓0.8×)
- [x] mult=1.0 → 동일 (1.0×, gray-2)

**accent + hot 조합:**

- [x] accent=true + hot=true → mult orange
- [x] accent=true + not hot → mult white

**텍스트:**

- [x] 도시명 / 영문명 / 국가코드 표시
- [x] 영문명 sub opacity `FAV_CARD_SUB_OPACITY` (0.7) — tokens 참조 (PR #16 review 이슈 2)
- [x] 국가코드 박스 렌더
- [x] star 아이콘 렌더

**인터랙션:**

- [x] onPress 정의 → cityId 전달
- [x] onPress 미정의 → 비-탭
- [x] onPress 정의 시 `accessibilityLabel = "${cityName} 즐겨찾기 카드"` (PR #16 review 이슈 4)

**기타:**

- [x] testID 전파 (미지정 시 속성 없음)

### 9.19 `src/components/RecentRow.tsx`

**Hot 규칙 (경계값) — 표시값 (rounded) 기반:**

- [x] mult=1.94 → not hot (반올림 1.9, navy)
- [x] mult=1.99 → hot (반올림 2.0, orange — PR #16 review 이슈 1)
- [x] mult=2.0 → hot (orange)
- [x] mult=2.3 → hot
- [x] mult=0.8 → cool (↓0.8×, gray-2)
- [x] mult=1.0 → 동일 (1.0×, gray-2)
- [x] mult=0.5 → cool

**isLast border:**

- [x] isLast=false → border-b 표시
- [x] isLast=true → border-b 없음
- [x] isLast 미지정 → false

**텍스트:**

- [x] 도시명 / 영문명 / 국가코드 표시
- [x] 국가코드 박스 36×36 렌더
- [x] mult 포매팅 (↑/↓ 화살표)

**chevron 색상 (PR #16 review 이슈 5):**

- [x] hot 시 chevron `colors.orange`
- [x] not hot 시 chevron `colors.gray2`

**인터랙션:**

- [x] onPress 정의 → cityId 전달
- [x] onPress 미정의 → 비-탭
- [x] onPress 정의 시 `accessibilityLabel = "${cityName} 최근 본 도시"` (PR #16 review 이슈 4)

**기타:**

- [x] testID 전파 (미지정 시 속성 없음)

### 9.20 `src/components/GroceryRow.tsx` (삭제됨 — ADR-103, detail-compare-redesign step 7)

Detail 항목 행 (36×36 이모지 박스 + 품목명 + `1.2만 → 2.2만` + 우측 배수). 범위 안 상세 6개가
`DiffRow`(§9.20.0a — 식비 ADR-102 · 교통 step 2 · 월세 step 3)·`AmountRow`(§9.20.0g — 학비·세금 step 5 ·
비자 step 6) 로 모두 옮겨가 호출처가 0 이 되어 컴포넌트와 테스트를 지웠다. Hot 경계값(표시값 기반 반올림)
케이스는 §9.1 `isHot` 과 `DiffRow`·`ComparePair` 쪽에 남아 있다.

### 9.20.0a `src/components/DiffRow.tsx` (ADR-102 → ADR-103)

> 막대 그림은 ADR-103 step 4 에서 `DiffBar` (§9.20.0f) 로 꺼내 비교 화면 카드와 **공유**한다 —
> 행의 렌더(아래 케이스 전부)는 그대로다.

- [x] 이름 · 기준 도시 가격 · 대상 도시 가격 · 차이 표기 렌더
- [x] 비쌈 → 주황 막대 + 주황 글자 / 쌈 → 파랑 / 비슷 → 회색 고정 폭 표시
- [x] `barRatio` → 한쪽 폭 대비 퍼센트, 범위 밖 clamp, 비슷이면 미사용
- [x] `diff=null` → 막대·차이 표기 없음
- [x] 접근성 라벨 (이름·양쪽 가격·차이)
- [x] 글자는 한 줄 + `adjustsFontSizeToFit` (금액을 잘라내지 않는다)
- [x] `isLast` bottom border

**고르는 목록 prop (ADR-103 step 3 — 월세 전용, 둘 다 선택 prop):**

- [x] `onPress` 미지정 → 일반 View (role·state 없음) + 선택 표식 없음 = 종전 렌더 (식비·교통 불변)
- [x] `onPress` → Pressable (`accessibilityRole='button'`) + 탭 시 호출
- [x] `selected` → 배경 `bg-selected` + `accessibilityState.selected`, `✓` 없음 (ADR-107, 행 전체 `bg-orange` 아님) + 기준 도시 금액 `text-selected-gray`·"비쌈" 글자 `text-selected-orange`
- [x] `selected` + 쌈 → `text-selected-blue` / 비슷 → `text-selected-gray`
- [x] `selected=false` → 표식 없음 + `accessibilityState.selected=false`
- [x] 접근성 라벨은 선택 여부와 무관 (선택은 state 로 전한다)
- [x] `testID` 생략 → 체크 표시에도 testID 없음

### 9.20.0b `src/components/InfoBand.tsx` (ADR-102)

- [x] 태그 + 본문 렌더
- [x] `right` 요소 렌더
- [x] 회색 띠 배경 (bg-light)

### 9.20.0c `src/components/cards/DiffSummaryCard.tsx` (ADR-102 → ADR-103)

- [x] 문구 + 앞말(`lead='평균'`) + 큰 글자 렌더
- [x] 큰 글자 색 — 비쌈 orange-deep / 쌈 blue / 비슷 navy (ADR-106), `average=null` → "—"
- [x] 비쌈·비슷·쌈 개수 칩은 그리지 않는다 (2026-12-14 에 없앰)
- [x] 가장 비싼 항목 · 가장 싼 항목 — `null` 이면 그 줄 없음
- [x] 살구색 카드 (bg-orange-soft, ADR-106)
- [x] `lines` 미지정 → 금액 줄 없음 (식비·교통 — 단가 합계를 내지 않는다)

**한 항목만 말하는 카드 (ADR-103 step 3 — 월세. `lead` 미지정 + `lines`):**

- [x] 앞말 없음 — 큰 글자가 차이 하나뿐
- [x] 금액 줄 2개 (`<testID>-line-<n>`) — 라벨 + 금액
- [x] 가장 비싼·싼 항목 줄 없음
- [x] `average=null` → 큰 글자 `—`, 금액 줄은 그대로 (`—` 포함)
- [x] `testID` 생략 → 금액 줄에도 testID 없음

**맨 아래 한 줄 `footer` (ADR-103 step 4 — 비교 화면 합계 카드):** 화면 배선은 §9.24.

- [x] `footer` 미지정 → 그 줄 없음 (상세 요약 카드 렌더 불변)
- [x] `footer` 지정 → 구분선 아래 한 줄 (`<testID>-footer`)

### 9.20.0f `src/components/DiffBar.tsx` (ADR-103 step 4 — 기준선 막대 공용 조각)

상세의 항목 행(`DiffRow`)과 비교 화면의 항목 줄(`ComparePair`)이 같은 막대를 쓰도록 꺼낸 조각.
두 곳에 같은 JSX 를 복사하지 않는다. 막대 끝이 뜻하는 차이(`barScalePct`)는 호출부 몫이고,
여기는 방향·길이만 그린다. 차이 글자색 표(`DIFF_TEXT_COLOR`)도 같은 파일에 둔다 (막대 색과 짝).

- [x] 비쌈 → 기준선 **오른쪽** 칸에 주황 막대 / 쌈 → **왼쪽** 칸에 파랑 막대
- [x] 비슷 → 기준선 위 고정 폭 회색 표시 (길이 미사용 — `style` 없음)
- [x] `kind=null` (한쪽 결측, ADR-089) → 막대 없음 (기준선만)
- [x] `ratio` → 한쪽 폭 대비 퍼센트, 범위 밖 값은 [0, 1] 로 clamp
- [x] `testID` 미지정 → 막대에 testID 없음
- [x] `DIFF_TEXT_COLOR` = { up: orange, same: gray-2, down: blue }

### 9.20.0g `src/components/AmountRow.tsx` (ADR-103 step 5 — 금액 크기 목록 행)

서울 기준 모드의 학비·세금은 서울이 0원이라 퍼센트 차이를 낼 수 없다 (ADR-103 결정 7).
그래서 기준선 막대(`DiffBar`) 대신 **왼쪽 끝에서 시작해 그 화면의 최대 금액이 가득 차는**
막대 하나만 그린다. 열 폭은 `DiffRow` 와 같다 (이름 88 / 막대 flex / 금액 72).
testID — 행 `<testID>` / 막대 `<testID>-bar`.

- [x] 이름 · 금액 · 단위(금액 아래 작은 글자) 렌더
- [x] 접근성 라벨 = 이름 + 단위 + 금액
- [x] 이름은 `adjustsFontSizeToFit`·`numberOfLines` 없음 (긴 학교 이름은 줄이지 않고 줄을 나눈다), 금액은 한 줄 + `adjustsFontSizeToFit`
- [x] `barRatio` → 한쪽 폭 대비 퍼센트, 색은 **진한 살구**(`bg-apricot`, ADR-106) — 주황·파랑 아님
- [x] `barRatio=1` (최대 금액) → 가득 찬 길이
- [x] 범위 밖 값은 [0, 1] 로 clamp
- [x] 기준선(가운데 세로선)·퍼센트 표기가 없다 (`DiffRow` 와 다른 점)
- [x] `selected` → 배경 `bg-selected` + `accessibilityState.selected`, "선택" 글자 없음 (ADR-107) + 트랙 `bg-white`·단위 글자 `text-selected-gray` (아닌 줄은 `bg-line`·`text-gray-2`)
- [x] `selected=false` → 표식 없음 + `accessibilityState.selected=false`
- [x] 접근성 라벨은 선택 여부와 무관 (선택은 state 로 전한다)
- [x] `onPress` → Pressable (`accessibilityRole='button'`) + 탭 시 호출
- [x] `onPress` 미지정 → 일반 View (role·state 없음)
- [x] `isLast` → bottom border 없음
- [x] `testID` 생략 → 막대에도 testID 없음

### 9.20.0h `src/components/cards/AmountSummaryCard.tsx` (ADR-103 step 5 — 금액만 말하는 요약 카드)

`DiffSummaryCard` 와 **겉모습은 같고 할 말이 다른** 카드. 차이를 말하는 카드에 `lead`·
`mostExpensive`·`cheapest`·`diff` 를 전부 `null` 로 넘기는 호출을 만들지 않으려고
따로 두었다 (ADR-103 결과). testID — 카드 `<testID>` / 큰 글자 `<testID>-amount` /
작은 줄 `<testID>-note`.

- [x] 문구(`caption`) · 큰 금액(`amount`) · 작은 한 줄(`note`) 렌더
- [x] `note` 가 없으면 작은 줄을 그리지 않는다 (`<testID>-note` 부재 — 학비 요약 카드)
- [x] 살구색 카드 (bg-orange-soft — `DiffSummaryCard` 와 같은 겉모습, ADR-106)
- [x] 큰 금액은 흰 글자 한 줄 + `adjustsFontSizeToFit` (금액을 잘라내지 않는다)
- [x] 차이·평균·개수 칩·극값 줄이 없다 (금액만 말하는 카드)
- [x] `testID` 미지정 → 하위 testID 없음

### 9.20.0d `src/components/RateBand.tsx` (ADR-103 — 환율 띠 공용 부품)

식비 상세(ADR-102)의 환율 띠를 상세·비교 공용 부품으로 꺼낸 것. 표시할 통화는 호출부가
정한다 (순서·중복 제거·KRW 제외). testID — 띠 `<testID>` / 통화 줄 `<testID>-<통화>` /
날짜 `<testID>-date`.

- [x] 통화 1개 — "환율" 태그 + `1 CAD = 962원` + 오른쪽 "11월 8일 기준"
- [x] 원화 금액만 굵게
- [x] 통화 2개 — 호출부가 넘긴 순서대로 줄을 나눈다 (도시끼리 모드)
- [x] 1원 미만 통화 → 기준 단위 확대 (`1,000 VND = 53원`, `scaleRateUnit`)
- [x] 환율 결측 → `1 XXX = ?원` (삼키지 않는다)
- [x] `lastSync=null` → "기준일 ?"
- [x] 통화 0개 → 띠와 날짜만
- [x] `testID` 생략 → 하위 testID 없음

### 9.20.0e `src/components/SourceBand.tsx` (ADR-103 — 출처 띠 공용 부품)

식비 상세(ADR-102)의 출처 띠 + 기관 줄 렌더를 공용 부품으로 꺼낸 것. 묶음은 호출부가
만든다 — 서울 모드 1개(소제목 없음) / 도시끼리 모드 2개(도시 이름 소제목, ADR-076).
testID — 띠 `<testID>` / 묶음 `<testID>-city-<도시 id>` / 날짜 `<testID>-date` /
기관 줄 `<rowTestID>-<n>` (묶음 이름을 그리면 `<rowTestID>-<도시 id>-<n>`).

- [x] 묶음 1개 — 소제목 없이 기관 한글 이름(굵게) + 영문(옅게) 한 줄 + "11월 8일 갱신", 줄 수 제한 없음 (`numberOfLines` 없음 — 띠 폭을 넘으면 `…` 없이 다음 줄)
- [x] 긴 출처 문자열 미사용 — 표 번호·머리말·추정치 안내 없음, `›` 없음
- [x] 묶음 2개 + `showGroupNames` → 도시 이름 소제목 + 도시별 testID
- [x] 두 묶음의 기관이 완전히 같음 → 도시 이름 없이 한 번만 / 일부만 겹침 → 도시별 묶음 / 둘 다 0건 → 합치지 않음 (ADR-103)
- [x] 출처 0건 → 그 묶음만 "출처 정보가 없어요" / 묶음 1개면 띠 안에 안내
- [x] 같은 기관을 가리키는 출처 2건 → 줄 1개 (중복 제거)
- [x] 표에 없는 출처 → 줄인 이름만 (영문 없음)
- [x] `lastSync=null` → "갱신일 ?"
- [x] `testID`·`rowTestID` 생략 → 하위 testID 없음

### 9.20.1 `src/components/ErrorView.tsx` (app-shell phase step 3)

UI_GUIDE §빈/에러/로딩 상태 의 에러 표시. 3 variant — fatal (전체 화면) /
inline (한 줄 배지) / screen (화면 단위). 색상 + ⚠ prefix + 텍스트 3중
인코딩 (CLAUDE.md). detail 은 `__DEV__` 한정 노출.

- [x] fatal — message + ⚠ prefix + 기본 retryLabel "다시 시작"
- [x] fatal — onRetry 미제공 시 CTA 미렌더
- [x] fatal — onRetry 콜백 발화
- [x] fatal — DEV 빌드에서 detail 표시
- [x] inline — 한 줄 배지 + 기본 retryLabel "다시 시도"
- [x] inline — onRetry 미제공 시 CTA 미렌더
- [x] inline — detail 무시 (한 줄 배지에 추가 정보 X)
- [x] screen — 비-fatal 레이아웃 + 기본 retryLabel "다시 시도"
- [x] retryLabel 명시 → default 무시
- [x] onRetry / detail 모두 미제공 → 메시지만 렌더

### 9.20.2 `src/components/ErrorBoundary.tsx` (app-shell phase step 3)

ARCHITECTURE.md §에러 핸들링 §3계층 의 app 계층. RootLayout 의 자식 트리
throw → `<ErrorView fatal />` + "다시 시작" CTA. AppError vs 외부 Error
메시지 분기. component-level reset (native restart 미지원).

- [x] 자식 throw 없음 → children 렌더
- [x] 자식 throw → ErrorView fatal 표시 + 기본 메시지
- [x] AppError throw → "앱에서 오류" 분기 + DEV detail 에 code 표시
- [x] reset → 자식 다시 mount (에러 멎으면 정상 렌더)
- [x] onError 콜백 — error + componentStack 정보 전달

### 9.20.4 `src/components/BottomSheet.tsx` (ADR-061)

RN Modal 기반 바텀시트 — top corners radius 22, white bg, navy text. 외부 영역
탭으로 dismiss + Android 백버튼 (onRequestClose). KeyboardAvoidingView 로 입력
포함 시트의 키보드 가림 회피.

- [x] visible=false → children 미렌더
- [x] visible=true → title + children 렌더
- [x] backdrop 탭 → onDismiss 호출 1회
- [x] 시트 body 탭 → onDismiss 미호출
- [x] body 는 backdrop 의 자손이 아니다 — backdrop(button)이 body 를 감싸면 iOS 접근성 트리에 시트 안 요소가 안 잡힌다 (2026-12-14)
- [x] `accessibilityViewIsModal` 은 backdrop·body 공통 조상에 있다 — body 에 두면 backdrop('시트 닫기')이 트리에서 빠진다

### 9.20.5 `src/components/TuitionChoiceSheet.tsx` (ADR-061)

학교 선택 시트. 도시의 등록된 학교 목록 + 직접 입력 행 + 입력 모드 전환.
useTuitionChoiceStore 와 양방향 — 선택값에 따라 시트 진입 모드와 강조 결정.

**list 모드:**

- [x] 학교 목록 + 직접 입력 행 렌더
- [x] 금액 줄은 1년 금액 (`1년 3,800 EUR · 5,700,000원`, 월 환산 없음 — ADR-109), 직접 입력 값이 있으면 그 줄도 `1년 9,000 EUR · 13,500,000원` — "만원" 없음, 이모지 타일(🎓·✏️) 없음 (ADR-103, 주인 결정 2026-12-14)
- [x] preset 탭 → store 갱신 + onDismiss 호출
- [x] 현재 선택이 preset 인 학교 → `bg-selected` + `accessibilityState.selected` (`bg-orange` 아님, ADR-107), 나머지 줄·"직접 입력" 줄은 `selected: false`

**custom 모드:**

- [x] 직접 입력 행 탭 → custom 모드 (input + save + back 버튼)
- [x] custom 저장 → store 에 custom kind + onDismiss
- [x] 0 / 음수 / 비숫자 / 빈 입력 → save 무시 (no-op)
- [x] ← 학교 목록 탭 → list 모드 복귀
- [x] 현재 선택이 custom → 시트가 처음부터 custom 모드로 진입
- [x] 초기화 버튼 → store 에서 도시 entry 제거 + list 모드 복귀

**도시 데이터 결측:**

- [x] cityTuition undefined → custom 행 미렌더 + 안내 문구 노출 (PR #25 7차 review)
- [x] cityTuition 부재 → 구분선 미렌더 (PR #25 7차 review)
- [x] cityTuition entries 존재 → 구분선 렌더 (PR #25 7차 review)
- [x] entries=0 + stale custom → list 모드 + 안내 섹션 진입 (custom 모드 차단) (PR #25 7차 review)
- [x] entries=0 + stale custom → clear-stale 버튼 → store 도시 entry 제거 (PR #25 7차 review)
- [x] entries=0 + choice 미존재 → clear-stale 버튼 미렌더 (PR #25 7차 review)

**`initialMode` (ADR-103 step 5 — 서울 기준 상세의 "직접 입력" 줄):** 학교 고르기는 화면
목록(§9.20.0g)이 맡고, 시트는 입력 모드로 바로 연다. 도시끼리 모드는 넘기지 않는다.

- [x] `'custom'` → 저장된 선택이 없어도 입력 모드로 열린다
- [x] `'custom'` 으로 열려도 `← 학교 목록` 으로 돌아갈 수 있다
- [x] `'custom'` 으로 연 창에서 초기화 → 목록으로 돌아간다 (모드는 열릴 때만 정한다 — choice 가 바뀔 때마다 다시 정하면 입력 칸에 남는다)
- [x] 미지정 → 종전 동작 (preset 선택이면 목록 모드)
- [x] entries=0 차단이 `'custom'` 보다 앞선다 (저장이 silent fail 이 되지 않게)

### 9.20.6 `src/components/TaxChoiceSheet.tsx` (ADR-061)

연봉 기준 선택 시트. tuition sheet 와 구조 동일 — 연봉 tier 목록 + 직접 입력.

- [x] tier 목록 + 직접 입력 행 렌더
- [x] 현재 선택 tier → `bg-selected` + `accessibilityState.selected` (`bg-orange` 아님, ADR-107), 나머지 줄·"직접 입력" 줄은 `selected: false`
- [x] preset 탭 → store 갱신 + dismiss
- [x] custom 저장 → store 에 custom kind
- [x] 0 / 음수 입력 → save 무시
- [x] 현재 선택이 custom → 시트가 custom 모드로 시작
- [x] 초기화 → 도시 entry 제거 + list 복귀
- [x] cityTax 부재 → custom 행 미렌더 + 안내 문구 노출 (PR #25 3차 review)
- [x] cityTax 부재 → 구분선 미렌더 (PR #25 5차 review)
- [x] cityTax entries 존재 → 구분선 렌더 (PR #25 5차 review)
- [x] entries=0 + stale custom → list 모드 + 안내 섹션 진입 (custom 모드 차단) (PR #25 6차 review)
- [x] entries=0 + stale custom → clear-stale 버튼 → store 도시 entry 제거 (PR #25 6차 review)
- [x] entries=0 + choice 미존재 → clear-stale 버튼 미렌더 (PR #25 6차 review)

**`initialMode` (ADR-103 step 5):** tuition sheet 와 같은 규칙 (§9.20.5).

- [x] `'custom'` → 저장된 선택이 없어도 입력 모드로 열린다
- [x] `'custom'` 으로 연 창에서 초기화 → 목록으로 돌아간다 (모드는 열릴 때만 정한다 — choice 가 바뀔 때마다 다시 정하면 입력 칸에 남는다)
- [x] 미지정 → 종전 동작 (목록 모드)
- [x] entries=0 차단이 `'custom'` 보다 앞선다

### 9.20.3 `src/store/lastSyncBridge.ts` (app-shell phase step 4)

`meta:lastSync` (data layer) → `useSettingsStore.lastSync` 단방향 동기화.
data layer 가 source of truth (DATA.md §269). 부트로더가 hydration 완료
후 1회 호출. 비차단 best-effort — bridge 실패는 부팅 흐름 차단 안 함.

- [x] meta = ISO string, store = null → store 갱신
- [x] meta = null, store = ISO string → store null 로 갱신 (data 가 source)
- [x] meta === store → no-op (불필요한 setState 방지)
- [x] meta != store → store 가 새 값으로 갱신

### 9.21 `app/_layout.tsx` (루트 레이아웃)

- [x] 폰트 로딩 + 모든 스토어 hydration 완료 전: SplashScreen 유지 (app-shell step 0)
- [x] 모두 완료 후: `SplashScreen.hideAsync()` 호출 1회 (app-shell step 0)
- [x] onboarding.onboarded=false → `/onboarding` redirect (app-shell step 2, store 이전 persona-removal step 2)
- [x] onboarding.onboarded=true + 초기 onboarding segment → `/(tabs)` redirect (app-shell step 2)
- [x] 무한 redirect 방지: 이미 대상 segment 면 no-op (app-shell step 2)
- [x] bootReady=false 동안 router.replace 호출 0회 (app-shell step 2)
- [x] timeout fallback (INITIAL onboarded=false) → /onboarding 자연 redirect (app-shell step 2)
- [x] 에러 boundary: 자식 트리 throw → ErrorView (fatal) (app-shell step 3)
- [ ] 백그라운드 → 포그라운드 복귀: stale 데이터 갱신 트리거
- [x] hydration race: 4개 store 모두 완료 보장 후 렌더 (app-shell step 0 — `waitForAllStoresHydrated` 합성)
- [x] 폰트 로드 실패: graceful fallback (시스템 폰트) (app-shell step 0)
- [x] hydration timeout (5s) → INITIAL_STATE fallback + warn (app-shell step 1, ADR-052)
- [x] unmount race: cancelled 플래그로 setState after unmount 방지 (app-shell step 0)
- [x] meta:lastSync → useSettingsStore.lastSync 단방향 sync (app-shell step 4)
- [x] bridge 실패 → 부팅 흐름 차단 안 함 + dev 콘솔 로그 (app-shell step 4)

**광고 동의·초기화 트리거 (§9.46 — ADR-077 / admob-banner-ads step 5):** `@/store` mock 에 `useAdsStore` (셀렉터가 매 렌더 같은 `begin`/`settle` jest.fn 참조를 받음), `@/lib` 는 `requireActual` spread + `initializeAds` 만 mock.

- [x] `bootReady && onboarded=true` → `begin` 1회 → `initializeAds` 1회 (`invocationCallOrder` 로 순서) → pending 동안 `settle` 0회 + `hideAsync` 는 이미 호출(비차단) → resolve 후 `settle` 이 결과 객체 그대로 1회
- [x] `onboarded=false` (bootReady 진입 상태) → `begin`·`initializeAds` 0회 — 온보딩 화면 위 프롬프트 없음
- [x] `bootReady=false` (hydration pending) 동안 `begin`·`initializeAds` 0회
- [x] `onboarded` false → true 전이 (`rerender`, 도시 선택 완료) 시점에 `initializeAds` 1회 + `settle` 호출

> `.then(settleAds)` 에 `.catch` 를 붙이지 않는다 — `initializeAds` 는 reject 하지 않는 계약 (§9.42) 이며, 계약이 깨지면 unhandled rejection 으로 드러나야 한다. `waitForStoresOrTimeout` 대기 목록은 무변경 (ads store 비영속·비차단, §9.43).

### 9.21.1 `app/(tabs)/_layout.tsx` (하단 탭 레이아웃 — BottomTabBar 어댑터)

BottomTabBar(제어형, §9.13)를 expo-router Tabs 의 `tabBar` prop 에 어댑터로 연결.
§125 스펙(active=orange / inactive=gray-2, icon 22px, label 10px Mulish)은
BottomTabBar 단일 출처 — `_layout` 에 중복 구현하지 않는다. 탭 동작 정책은 §9.27.3.

wiring 계약: `onSelect(tab)` → 대상 route 로 `tabPress` emit → screen `listeners` 가
`preventDefault` 시 기본 `navigate` 억제(`event.defaultPrevented`), 아니면 navigate.
ADR-089 이후 네 탭 모두 listener 가 없어 항상 기본 navigate 로 끝나지만, emit 계약은
그대로 mock 으로 재현해 검증한다.

- [x] route name ↔ Tab 매핑 — index 스크린 active → 홈 탭 `selected` 파생
- [x] settings 스크린 active → 설정 탭 `selected`
- [x] 비focus 탭 선택 → `navigation.navigate(<routeName>)` (home=`index` / settings)
- [x] 이미 focus 된 탭 재선택 → navigate no-op (중복 push 방지)
- [x] compare 선택 → 기본 `navigate('compare')` — redirect·Alert 없음 (ADR-089)
- [x] compare 스크린에 `tabPress` listener 부재 (navigate 1회 호출로 증명 — redirect 제거 회귀 방지)
- [x] favorites 선택 → 기본 `navigate('favorites')` (ADR-084)

### 9.22 `app/onboarding.tsx` — placeholder spec (deprecated)

screens phase step 4 에서 본 화면이 실제 구현됐고 테스트 인벤토리도 **§9.30** 으로 이전됐다.
본 절의 placeholder 항목은 §9.30 으로 흡수 (back 버튼·SplashScreen 은 `app/_layout.tsx` 측 책임으로 §9.21 / app-shell phase 에서 다룸).

→ **§9.30 참조.**

### 9.23 `app/(tabs)/index.tsx` (홈) — placeholder spec (deprecated)

screens phase step 2 에서 본 화면이 실제 구현됐고 테스트 인벤토리도 **§9.26** 으로 이전됐다.
검색 기능 (debounce·한글/영문 매칭) 은 v1.0 에서 stub 으로만 노출되며 (PRD 결정), 실제 구현은 v1.x 후속 phase 에서 다룬다.

→ **§9.26 참조.**

### 9.24 `app/compare/[cityId].tsx` (비교 — 메인 화면)

> **ADR-103 step 4 — 표기가 상세와 한 벌이 됐다.** 금액은 원 단위(`formatKRWFull`), 차이는 퍼센트
> (`priceDiff`), 환율·출처는 띠(`compare-rate`·`compare-sources`), 합계 카드는 살구색 `DiffSummaryCard`
> (`compare-hero`) 다. **ADR-108 로 구성이 바뀌었다** — 포함 토글이 없어져 합계는 언제나 월세·식비·교통이고, 항목 카드
> 6개 대신 항목 목록(월세·식비·교통) + "기타 알아보기" 목록(학비·세금·비자)이다. 이동·정규화·즐겨찾기·최근의 뜻은 그대로라, 아래 케이스의 값이
> 달라지면 구현이 틀린 것이다 — 만원 → 원 단위 환산만 다르다. 없어진 표기: 제목 아래 환율 부제,
> 주황 hero 카드(step 7 에서 `HeroCard` 파일째 삭제 — §9.14), 카드의 `-mult`·듀얼 막대, 점선 출처 줄의 비활성 `출처 보기 →`.

**라우팅:**

- [x] 정상 cityId: 데이터 로드 + 표시 (screens step 0)
- [x] 잘못된 cityId: ErrorView + 돌아가기 CTA (screens step 0)
- [x] 서울 데이터 없음: ErrorView (screens step 0)
- [x] cityId 가 'seoul': 자기 비교 차단 — `base === cityId` 오류 화면 (city-pair-compare step 2; `/compare/seoul` 로 가는 진입 경로는 앱 안에 없다)

**데이터 로드:**

- [x] loadAllCities reject: ErrorView (screens step 0)
- [ ] 캐시 hit: 즉시 표시
- [ ] 캐시 miss: skeleton → fetch → 표시
- [ ] fetch 실패: 시드 fallback + inline 배지

**환율 띠 (ADR-103 step 4 — 제목 아래 부제 없음):**

- [x] 서울 모드 = 대상 도시 통화 한 줄 (`compare-rate-CAD`, `1 CAD = 980원` — 원화만 굵게) + 오른쪽 끝 `4월 30일 기준` (`compare-rate-date`), TopBar 에 통화 문구 없음
- [x] 1원 미만 통화는 기준 단위를 키운다 — `1,000 VND = 53원` (`scaleRateUnit`, §9.20.0d)
- [x] `lastSync=null` → 띠 날짜가 `기준일 ?` / 출처 띠는 `갱신일 ?`
- [ ] FX stale (>24h): 경고 배지 추가
- [ ] FX 결측: "?" 표기 (`RateBand` 단위 테스트는 §9.20.0d)

**합계 카드 (`compare-hero` — 살구색 `DiffSummaryCard`, ADR-103 step 4):**

- [x] 카드 mount (screens step 0 의 주황 hero mount 를 대신한다)
- [x] 첫 줄 `{도시} 합계는 {기준}보다` + 큰 글자 = **합계끼리의 차이**(`2.1배`) — 앞말 `평균` 없음, 개수 칩·가장 비싼/싼 항목 줄 없음
- [x] 차이가 "비슷" 이면 첫 줄이 `{기준} 대비` 로 바뀐다
- [x] 금액 3줄 (`compare-hero-line-0/1/2`) — 기준 합계 `823,200원` / 대상 합계 `1,710,492원` / 차이 `+887,292원` (4번째 줄 없음)
- [x] footer (`compare-hero-footer`) = `월세·식비·교통을 더한 금액` + 화면 어디에도 `/월`·`월 생활비`·`포함한 항목` 없음 — `평균 가정 기준` 폐기 (ADR-075·ADR-108)
- [x] 더할 수 있는 항목이 하나도 없으면(스키마상 생기지 않는 값을 넣은 fixture) 큰 글자 `—` + 0원 세 줄 + footer `더한 항목 없음`

**합계 = 월세 + 식비 + 교통 (ADR-108):**

- [x] 합계 두 줄이 항목 목록 세 줄의 금액 합과 같다 (`823,200원` / `1,710,492원` / `+887,292원`) — 학비·세금·비자는 더하지 않는다
- [x] 전에 토글 값을 저장해 둔 기기(`AsyncStorage` 의 `categoryInclusion:v1` — 월세·식비 OFF, 학비·비자 ON)에서도 같은 합계·footer
- [ ] ❓ 탭: 가정값 시트 열림

**줄 (통합 뷰 — 항상 6 카테고리, ADR-067):**

> 줄 라벨은 `CategoryConfig` 가 아니라 `src/lib/categoryMeta.ts` 의 `CATEGORY_LABEL[category]` 에서 온다 (ADR-071, in-app-policy-pages step 1). 라벨 문자열 자체의 고정은 §9.36, 본 절은 화면 배선 (`세금 (근사)` 파생 포함) 만 검증.

- [x] rent/food/transport/tuition/tax/visa 6개 모두 표시 — 페르소나 분기 제거 (persona-removal step 4)
- [x] `compare-pair-<카테고리>` 각 1회 mount (persona-removal step 4)

**항목 목록 (`compare-main-list` — 월세·식비·교통, ADR-108. 줄 사양은 §9.17):**

- [x] 세 줄이 한 목록 안에 순서대로(rent → food → transport) + 목록 위 축 안내 줄(`compare-axis`, `쌈`·`비쌈`, 라벨에 기준 도시)
- [x] 줄 = 이름 + 기준 금액 `서울 350,000원` + 대상 금액 `931,000원` + 차이 `2.7배`, 화면 읽기 라벨 `월세, 서울 350,000원, 밴쿠버 931,000원, 2.7배`
- [x] 토글(`-toggle`)·"제외됨" 배지·흐림 처리(opacity)·`switch` 요소 없음 (6개 줄 모두)
- [x] 막대 기준 — 2배를 넘는 줄(월세 +166%)은 끝까지(`100%`), 식비 +65.7% 는 100% 기준 그대로(≈ 65.7%)
- [x] 막대 기준은 **세 줄로만** 정한다 — 학비·세금·비자 줄에는 막대(`-bar`)·차이(`-diff`)가 없다
- [x] 차이가 모두 작은 화면(최대 +20%)은 막대가 끝까지 차지 않는다 (50% 기준 → 40%), "비슷" 은 고정 폭

**Hot 줄 (CLAUDE.md CRITICAL — `isHot` 단일 함수):**

- [x] 항목 목록의 모든 줄에서 아이콘 tint ⇔ 차이 표기 `N.N배` 가 일치 (두 갈래를 모두 밟았는지도 함께 단정)

**기타 알아보기 (`compare-extra-list` — 학비·세금·비자, ADR-108. 줄 사양은 §9.17.1):**

- [x] 제목 `기타 알아보기` + 세 줄(tuition → tax → visa): 대상 도시 금액(`-amount`) + 기간(`1년`·`월`·`1회`), 도시 이름은 줄에 없고 화면 읽기 라벨(`학비, 1년, 밴쿠버 44,100,000원`)에 있다
- [x] 화면 어디에도 `서울 기준 0원`·`서울 0원`·`신규` 글자 없음
- [x] 줄 탭 → `/detail/vancouver/visa`·`/detail/vancouver/tuition`
- [x] 대상 도시에 값이 없는 항목은 줄을 그리지 않는다 (세금 데이터 없음 → `compare-pair-tax` 부재)
- [x] 나올 줄이 하나도 없으면 제목·목록(`compare-extra-list`)도 없다
- [x] VISA_CONFIG fee — `studentApplicationFee ?? workApplicationFee` fallback 고정 (persona 분기 폐기, ADR-067). 모든 사용자가 동일 비자 수수료 표시. (원 이슈: PR #17 review round 3 이슈 4 — 페르소나 정밀화는 ADR-067 로 무효화.)

**즐겨찾기:**

- [x] ⭐ 탭: store add/remove + 시각 토글 (screens step 0)
- [ ] 즐겨찾기 후 뒤로 → 홈: 카드 표시 반영

**TopBar:**

- [x] back 버튼 클릭 시 router.back() 호출 (screens step 0)

**최근 본 도시:**

- [x] 마운트 + 데이터 로드 완료 시 recent.push(cityId) 호출 (screens step 0)

**카드 탭 → 상세:**

- [ ] food 카드 탭: `/detail/<cityId>/food` 이동
- [ ] rent 카드 탭: `/detail/<cityId>/rent` (Phase 7 이후)
- [ ] visa 카드 탭: 상세 또는 정보 표시

**출처 띠 (`compare-sources` — ADR-103 step 4, 옛 점선 푸터):**

- [x] 태그 `출처` + 본문 `6개` + 오른쪽 끝 `4월 30일 갱신` (`compare-sources-date`, `formatMonthDay`)
- [x] 비활성 `출처 보기 →` 글자·버튼 없음 (눌러도 동작이 없어 없앴다 — 주인 결정 2026-12-11)
- [x] 기관 이름은 나열하지 않는다 (6 카테고리 × 두 도시라 띠가 길어진다 — 기관은 상세의 출처 띠)

**스트레스:**

- [ ] 카드 빠른 연타: 첫 탭만 navigation
- [ ] 카드 width 일관

**스냅샷 / 시각 회귀:**

- [x] 핵심 contract (합계 카드 + 6 카테고리 줄 mount + 도시명 노출) — 통합 뷰 1 케이스 (persona-removal step 4). 전체 트리 snapshot 은 §6.3·§6.4 위반 + ReactTestInstance fiber cyclic 직렬화 RangeError 발생 (PR #17 review 이슈 2) — 정밀 시각 회귀는 v2 스크린샷 도구 (ADR-035).

**에러 분기 (Promise.all 모두 catch):**

- [x] loadAllCities reject → ErrorView (screens step 0)
- [x] fetchExchangeRates reject → ErrorView (PR #17 review 이슈 3)
- [x] getLastSync reject → ErrorView (PR #17 review 이슈 3)

**rent — useRentChoiceStore 연동 (ADR-060):**

- [x] 기본 'share' → 월세 카드 = `서울 350,000원` / `931,000원` (vancouver fixture)
- [x] store='oneBed' → 월세 카드 = `서울 1,200,000원` / `2,254,000원` (Detail 의 변경이 Compare 에 반영)
- [x] 도시에 선택 키 결측 → `resolveRentChoice` fallback (share → studio → oneBed → twoBed)
- [x] city.oneBed=null + store=oneBed → 양쪽 모두 share 기준 (서울 oneBed 사용 안 함, PR #24 review 이슈 2)
- [x] 마운트된 상태에서 store rentChoice 변경 → Compare 월세 카드 실시간 갱신 (PR #24 review 이슈 3)

**tuition / tax — useTuitionChoiceStore / useTaxChoiceStore 연동 (ADR-061):**

- [x] tuition 미선택 → 첫 entry (UBC) 기준 카드 (vancouver fixture, `44,100,000원`)
- [x] tuition store SFU preset → SFU 기준 (`34,300,000원`)
- [x] tuition custom 18000 CAD/year → `17,640,000원` (1년 금액, ADR-109)
- [x] tuition 마운트 후 store 갱신 → 카드 실시간 갱신
- [x] tuition custom 적용 시에도 서울 값은 화면에 나오지 않는다 (0원 정책 — 줄에 `서울` 글자·차이 없음)
- [x] tax 미선택 → 첫 tier (60000) 기준 카드 `1,274,000원`
- [x] tax store 80000 preset → `1,960,000원` (다른 tier 기준)
- [x] tax custom 100000 CAD/year → 카드 mount

**광고 배너 (ADR-077 / admob-banner-ads step 5):** `AdBanner` 는 mock 하지 않고 실제 컴포넌트 + §5.1 전역 SDK mock. 부재 케이스도 `useAdsStore.setState({ status: 'ready', canRequestAds: true })` 주입 상태에서 검증 (화면이 footer 를 안 붙였음을 확인), `afterEach` 에서 `reset()`.

- [x] ready 상태 (`compare-screen`) → `ad-banner` 존재 (접힌 상태여도 testID 있음)
- [x] loading 상태 (`compare-screen-loading`) → `ad-banner` 부재
- [x] error 상태 (`compare-screen-error`) → `ad-banner` 부재
- [x] 광고 store `idle` → ready 화면에도 `ad-banner` 부재 (렌더 조건은 `AdBanner` 소유, §9.44)

**도시끼리 모드 (`?base=<id>`, ADR-089 / city-pair-compare step 2):**

> 기준 도시(왼쪽)는 query param `base` 다. 생략·`seoul` 이면 **서울 모드** = 위 모든 케이스가 한 줄도 고치지 않고 통과해야 한다 ("서울 모드 무변경" 의 증거). 두 번째 비-서울 도시는 `src/__fixtures__/cities/tokyo-valid.ts` (JPY, tax 없음 — §7.3). 환율은 `{ KRW: 1, CAD: 980, USD: 1380, JPY: 9 }`.

서울 모드 정규화:

- [x] `base` 생략 과 `base=seoul` 이 같은 화면을 낸다 (렌더 트리의 텍스트 노드 전량 비교 — 함수 prop 참조 차이 회피)
- [x] `base=seoul` 도 즐겨찾기 별 + `recent.push` 유지
- [x] `cityId=seoul` + `base=tokyo` → `router.replace('/compare/tokyo')` + 정규화 중 loading 유지 (서울이 오른쪽인 화면을 그리지 않는다 — `0 ÷ 값` 배수 throw 회피)

제목·라벨·값·배수:

- [x] 제목 `"밴쿠버 vs 도쿄"`, 합계 카드 첫 줄 `도쿄 합계는 밴쿠버보다` + 금액 줄 라벨 / 줄의 기준 금액 = 기준 도시 한글명 (`밴쿠버 931,000원`)
- [x] 양쪽 실제 값 + 차이는 기준 대비 대상 — 월세 `밴쿠버 931,000원` / `585,000원` → `−37%`, 교통 `102,900원` / `95,400원` → `−7%`, 합계 `1,710,492원` / `1,053,000원` / 차이 `−657,492원` + 큰 글자 `−38%` (음수는 U+2212)
- [x] 기준·대상 맞바꾸면 차이 반전 (월세 `+59%`·식비 `+82%`, 둘 다 2배 미만이라 tint 없음) + 줄·축 안내의 화면 읽기 라벨이 기준 도시(도쿄)를 말한다
- [x] 막대 기준 — 차이가 모두 작은 화면(월세만 +20%, 나머지 "비슷")은 막대가 끝까지 차지 않는다 (50% 기준 → 40%)

환율 띠 (ADR-103 step 4 — 제목 아래 부제 없음):

- [x] 두 도시 통화가 줄을 나눠 들어간다 (기준 → 대상 순): `compare-rate-CAD` + `compare-rate-JPY`, TopBar 에 통화 문구 없음
- [x] 두 도시 통화가 같으면 한 줄만 (`compare-rate-*` 1개)

학비·세금 선택값 분리 (**이 phase 의 핵심 실패 조건**):

- [x] 밴쿠버=SFU / 도쿄=早稲田 → 학비 줄의 `-amount-0` = `34,300,000원` / `-amount-1` = `13,500,000원`. 대상 선택값이 기준 줄에 섞였을 때 나오는 UBC fallback (`44,100,000원`) 부재
- [x] 대상(도쿄) 선택만 慶應 으로 바꿔도 기준(밴쿠버 SFU `34,300,000원`) 불변 → 대상만 `14,400,000원` 으로 갱신
- [x] 세금 `(근사)` 는 **어느 한쪽이라도** `kind='custom'` 이면 붙는다 (기준 도시만 custom 인 케이스)

기타 알아보기 (ADR-108 — 두 도시 금액을 도시 이름과 함께):

- [x] 학비 줄: `밴쿠버`·`도쿄` 이름 + `44,100,000원`·`4,822,200원`(기준 → 대상), 기간 `1년`, 라벨 `학비, 1년, 밴쿠버 44,100,000원, 도쿄 4,822,200원`, 막대·차이 없음, 금액에 `adjustsFontSizeToFit` 없음

결측 표기 (한쪽만 값 없음 — 실데이터로는 발생하지 않는 조합, fixture 로만 검증):

- [x] 기타 줄 — 세금 (밴쿠버 보유 / 도쿄 결측) → 없는 쪽 `—`, **`0원` 표기 없음** (0원은 "무료" 로 오독됨), 라벨 `세금, 월, 밴쿠버 1,274,000원, 도쿄 값 없음`
- [x] 항목 목록 — 대상 도시에 주거 데이터가 없으면 월세 줄이 없고 합계(`779,492원` / `468,000원`)·footer(`식비·교통을 더한 금액`)는 식비·교통만
- [x] 항목 목록 — 기준 도시에만 그 주거 형태가 없으면 기준 금액 `밴쿠버 —`, 차이·막대 없음, 합계에서 양쪽 모두 제외 + footer 는 더한 항목만
- [x] 양쪽 모두 값 없음 → 줄 숨김 (현행 유지)

도시끼리 모드에서만 달라지는 것:

- [x] 즐겨찾기 별(`compare-topbar-right`) 미렌더 (어느 도시의 별인지 모호)
- [x] `pushRecent` 미호출 (홈의 최근 목록은 서울 모드로 열린다)
- [x] 카드 탭 → `/detail/tokyo/tuition?base=vancouver`
- [x] 출처 개수 = 두 도시 합 (출처 띠 본문 `11개` + `4월 30일 갱신` — 밴쿠버 6 + 도쿄 5)
- [x] 광고 footer 는 현행 유지 (ready 화면 `ad-banner` 존재, ADR-077)

에러 분기:

- [x] `base` 가 도시 목록에 없음 → ErrorView `"도시 데이터를 찾을 수 없습니다"`
- [x] `base === cityId` → ErrorView `"같은 도시끼리는 비교할 수 없어요"`
- [x] `/compare/seoul` (base 생략) 도 같은 오류 화면

### 9.24.1 `src/lib/search.ts` (홈 검색)

ARCHITECTURE.md §검색 알고리즘 정확 검증.

#### 입력 정규화

- [ ] `'  vancouver  '` → `'vancouver'` (trim)
- [ ] `'Vancouver'` → `'vancouver'` (lowercase 영문)
- [ ] `'밴쿠버'` (NFC) → `'밴쿠버'` (NFC 그대로)
- [ ] `'밴쿠버'` (NFD) → `'밴쿠버'` (NFC 정규화)
- [ ] `''` → 빈 문자열 (전체 표시 신호)

#### 매칭 단계

- [ ] `'vancouver'` 정확 일치 → score 100
- [ ] `'Vancouver'` (case insensitive) → score 100
- [ ] `'밴쿠버'` 정확 → score 100
- [ ] `'van'` prefix → vancouver score 80
- [ ] `'밴'` prefix → vancouver score 80
- [ ] `'sf'` 별칭 → san-francisco-bay score 60
- [ ] `'베이'` 별칭 → san-francisco-bay
- [ ] `'cou'` substring → vancouver score 40
- [ ] `'쿠버'` substring → 밴쿠버
- [ ] `'xyz'` 매칭 0건 → 빈 배열

#### 정렬

- [ ] 정확 일치 + prefix + substring 동시: 정확 → prefix → substring 순
- [ ] 동점일 때 region 순 (na > eu > oceania > asia > me)
- [ ] 동점 + 같은 region: 한글 가나다순

#### 한글 자모 처리

- [ ] `'ㅂ'` (자음) → 매칭 안 함 (빈 결과)
- [ ] `'ㅂㅏ'` (자음+모음) → 매칭 안 함
- [ ] `'밴'` 완성형 → 매칭

#### 별칭 사전

- [ ] `'sf'` → san-francisco-bay
- [ ] `'la'` → los-angeles
- [ ] `'nyc'` → new-york
- [ ] `'도꾜'` (오타) → tokyo
- [ ] 정의되지 않은 별칭: alias 매칭 skip, 일반 매칭

#### Debounce·UI 통합 (§9.23 와 연계)

- [ ] 입력 후 300ms 안에 추가 입력: 매칭 1회만 실행
- [ ] 입력 0자: 전체 도시 반환
- [ ] 입력 1자 (영문): prefix 만
- [ ] 입력 2자+: prefix → substring

### 9.24.2 페르소나 변경 영향 (state effects) — 무효 (deprecated, ADR-067)

페르소나 개념이 제거되어(ADR-067, persona-removal) 페르소나 변경이라는 상태 전이
자체가 사라졌다. 본 절의 검증 항목은 전부 무효. 모든 사용자는 통합 뷰(6 카테고리)를
보며, Compare 는 페르소나로 분기하지 않는다. → §9.8.4(고정 default) / §9.24(통합 뷰) 참조.

### 9.25 `app/detail/[cityId]/[category].tsx` (상세)

screens phase step 1 구현 — v1.0 1차 타겟 food + 다른 카테고리는 동일 골격 + 데이터 있는 항목만 렌더. 페르소나 분기는 v1.x 미루고 raw 카테고리 데이터를 균등 노출.

> TopBar / hero 캡션의 카테고리 라벨(과 visa 섹션 라벨)은 `src/lib/categoryMeta.ts` 의 `CATEGORY_LABEL` 에서 온다 (ADR-071, in-app-policy-pages step 1). 라벨 문자열 자체의 고정은 §9.36.

**food 카테고리 (v1.0 우선):**

> ADR-102 로 식비가, ADR-103 step 2·3 으로 교통·월세가, step 5 로 학비·세금이, step 6 으로 비자가 새 구성으로 바뀌었다
> (환율 띠 → 요약 카드 → 목록 → 출처 띠). **옛 구성(합계 hero·섹션 묶음·`↑2.1×` 배수·이모지 타일·"출처 N개" 헤더·제목
> 아래 환율 부제)을 쓰는 카테고리는 더 이상 없다** — 화면이 가진 구성은 둘뿐이고, **서울 기준 모드에서 금액 크기 목록**을
> 쓰는 카테고리는 `AMOUNT_LIST_CATEGORIES`(학비·세금·비자)가, 그 밖의 **차이 목록** 가운데 고르는 목록은
> `PICK_LIST_CATEGORIES`(월세)가 단일 출처다 (`isDiffList = !isAmountList`).

- [x] 외식·식재료 묶음 없이 한 목록에 10 항목 (`detail-food-list`), 목록 제목 "차이가 큰 순서"·개수 글자 "N 항목" 없음
- [x] 차이가 큰 순서(비싼 것부터) 정렬
- [x] 행 — "서울 10,400원" + 도시 가격 원 단위, 화면 어디에도 "만원" 없음, 2배 이상은 "2.1배"
- [x] 차이 표기 — "+50%" / "비슷" / "−27%"
- [x] 막대 — 2배를 넘는 차이는 100%(막대 끝 상한), 사과 −26.5% → 26.5%, 싼 항목 파랑·비싼 항목 주황·비슷 회색
- [x] 축 안내 화살표 아이콘 + "쌈" / "비쌈" + 화살표 아이콘 (화살표는 `Icon` `arrow-left`·`arrow-right` — 촉이 작고 몸통이 긴 선 아이콘이고 화면 읽기에서 건너뜀, 글자 화살표 `←`·`→` 없음, 기준 도시 없음, 라벨 "막대가 왼쪽이면 서울보다 쌈, 오른쪽이면 비쌈")
- [x] 이모지 타일 없음 + 행은 Pressable 아님
- [x] 요약 카드 — 문구·평균·가장 비싼/싼 항목, 개수 칩·"항목 단가 합" 없음
- [x] 제목 아래 부제 없음, 환율 띠 "1 CAD = 980원"(원화만 굵게) + "4월 30일 기준"
- [x] `lastSync` 없음 → "기준일 ?" / "갱신일 ?"
- [x] 출처 띠: "출처" 태그 + 기관 한글 이름(굵게)·영문(옅게) 한 줄 + "4월 30일 갱신", `›`·"출처 N개" 없음
- [x] 출처 띠: 긴 출처 문자열도 기관 이름만 (표 번호·"Adapted from"·추정치 문구 없음), 표에 없는 기관은 줄인 이름
- [x] 환율 띠: 1원 미만 통화는 "1,000 VND = 53원"
- [x] 출처 0건 → 띠 안에 "출처 정보가 없어요"
- [x] 옛 구성의 출처 푸터("출처 N개" 헤더 + "갱신 MM-DD")·제목 아래 환율 부제는 **어느 카테고리에도 없다** (ADR-103 step 6 — 마지막 본보기였던 비자도 띠로 옮겨갔다)
- [x] 도시끼리 모드: 환율 띠에 두 통화(같으면 한 번), "도쿄 식비는 밴쿠버보다", 축 안내 라벨 "막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈", 행 "밴쿠버 21,560원", 출처 묶음 2개
- [x] 도시끼리 모드: 한쪽만 결측인 항목은 `—` + 차이·막대 없음 + 맨 뒤 + 개수 제외
- [ ] "출처 보기" 링크: 외부 브라우저 열림 (v1.x)

**rent 카테고리 (ADR-103 step 3 — 식비·교통과 같은 JSX + **고르는 목록**. 합산은 의미가 없어 요약 카드가 "고른 형태 하나" 를 말한다, ADR-060):**

- [x] 옛 구성 없음: `detail-section-주거 형태`·`detail-hero-footer`·`detail-row-<key>-mult`·이모지 박스 부재
- [x] 한 목록에 4 항목 (`detail-rent-list`), 머리 "주거 형태" + "눌러서 선택" ("차이가 큰 순서" 아님), 화면 어디에도 "만원" 없음
- [x] 순서는 차이순이 아니라 **고정** — 셰어하우스 → 원룸·스튜디오 → 1베드룸 → 2베드룸 (주인 결정 2026-12-11), 선택을 바꿔도 불변
- [x] 행 — "서울 350,000원" + "931,000원" / "2.7배", 1베드룸 "+88%", 2베드룸 "+85%"
- [x] 막대 — 2배를 넘는 원룸·셰어 100%(주황), 1베드 87.84% (막대 끝 상한 100%) (`barScalePct` 기준, 정렬 결과는 미사용)
- [x] 축 안내 화살표 아이콘 + "쌈" / "비쌈" + 화살표 아이콘 (화살표는 `Icon` `arrow-left`·`arrow-right` — 촉이 작고 몸통이 긴 선 아이콘이고 화면 읽기에서 건너뜀, 글자 화살표 `←`·`→` 없음, 기준 도시 없음, 라벨 "막대가 왼쪽이면 서울보다 쌈, 오른쪽이면 비쌈") (`detail-rent-axis`)
- [x] 요약 카드 — "밴쿠버 셰어하우스 월세는 서울보다" + 큰 글자 "2.7배" (앞말 "평균" 없음) + 금액 2줄(`detail-hero-line-0`·`-1`), 개수 칩·가장 비싼/싼 항목 줄 없음
- [x] 고른 줄 표식 = 배경 `bg-selected` + `accessibilityState.selected`, `✓` 없음 (ADR-107, `bg-orange` 아님)
- [x] 다른 줄(oneBed) 탭 → 요약 카드 문구·차이·금액 갱신 + 표식 이동 (목록 순서는 불변)
- [x] rent 줄은 Pressable (accessibilityRole='button'), food 줄은 일반 View
- [x] 기본 선택 = 'share' (셰어하우스) / store 에 oneBed 가 미리 박혀 있으면 oneBed 기준으로 mount (영속화)
- [x] 탭으로 바꾼 선택은 useRentChoiceStore 에 반영된다 (Compare 화면 연동의 단일 출처)
- [x] store=oneBed + city.oneBed=null → resolveRentChoice fallback 으로 share 선택 (PR #24 review 이슈 1 — Compare 와 동일 정책), oneBed 줄은 생략
- [x] 제목 아래 부제 없음, 환율 띠 "1 CAD = 980원" + "4월 30일 기준", 출처 띠 + "4월 30일 갱신" ("출처 N개" 없음). fixture 의 CMHC URL 은 `AGENCY_BY_HOST` 에 없어 줄인 이름 경로 (실데이터 월세 호스트는 전부 표에 있다 — §9.3.3)
- [x] 4 형태 모두 결측 → 목록 자리에 "주거 데이터가 아직 준비되지 않았어요." + 축 안내 없음 + 요약 카드 큰 글자 `—`
- [x] 광고 footer 는 ready 화면에 그대로 (ADR-077)
- [x] 도시끼리 모드: 행 "밴쿠버 931,000원" → "585,000원" / "−37%", 고정 순서, "도쿄 셰어하우스 월세는 밴쿠버보다", 축 안내 라벨 "막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈", 기준·대상 맞바꾸면 "+59%"
- [x] 도시끼리 모드 · 두 도시의 출처 기관이 같고 차이가 −13% 뿐: 출처 띠에 도시 이름 묶음 없이 한 번(`detail-source-0`), 막대 26% (ADR-103)
- [x] 도시끼리 모드: 한쪽만 결측이면 `—` + 차이·막대 없음, 그 줄이 고른 줄이면 요약 카드 큰 글자·그쪽 금액 줄도 `—`
- [ ] 섹션 2 "정착 비용" 보증금 행 (v1.x)
- [x] 보증금 데이터는 화면에 내지 않는다 (미국 `rent.censusMedian` 도 동일)
- [ ] 페르소나 기반 default 선택 (학생: share, 직장인: studio 등) — v1.x 페르소나 분기 후속

**고르는 목록이 아닌 카테고리:**

- [x] food — 고른 줄 강조(`bg-selected`) 미적용 + 행 일반 View (`PICK_LIST_CATEGORIES` 밖)

**transport 카테고리 (ADR-103 step 2 — 식비와 같은 차이 목록 구성, 같은 JSX):**

- [x] 옛 구성 없음: `detail-section-교통 수단`·`detail-hero-footer`·`detail-row-<key>-mult`·이모지 박스 부재
- [x] 한 목록에 3 항목 (`detail-transport-list`), 목록 제목 "차이가 큰 순서"·개수 글자 "N 항목" 없음, 화면 어디에도 "만원" 없음
- [x] 차이가 큰 순서 정렬 — 1회권 → 정기권 → 택시 기본요금
- [x] 행 — "서울 65,000원" + "102,900원" / "+58%", 1회권은 2배 이상이라 "2.2배", 택시 "−29%"
- [x] 막대 — 1회권 100%(주황), 택시 28.5%(파랑, 막대 끝 상한 100%)
- [x] 축 안내 화살표 아이콘 + "쌈" / "비쌈" + 화살표 아이콘 (화살표는 `Icon` `arrow-left`·`arrow-right` — 촉이 작고 몸통이 긴 선 아이콘이고 화면 읽기에서 건너뜀, 글자 화살표 `←`·`→` 없음, 기준 도시 없음, 라벨 "막대가 왼쪽이면 서울보다 쌈, 오른쪽이면 비쌈") (`detail-transport-axis`)
- [x] 요약 카드 — "밴쿠버 교통은 서울보다" (`topicParticle('교통')` = `은`), 평균 "+50%", 개수 칩 없음, 가장 비싼 "1회권 2.2배" / 가장 싼 "택시 기본요금 −29%"
- [x] 제목 아래 부제 없음, 환율 띠 "1 CAD = 980원" + "4월 30일 기준"
- [x] 출처 띠 — "트랜스링크 TransLink"(`detail-source-0` 굵게) + "4월 30일 갱신", "출처 N개"·`›` 없음
- [x] 환율 띠: 1원 미만 통화는 "1,000 VND = 53원"
- [x] 광고 footer 는 ready 화면에 그대로 (ADR-077)
- [x] 도시끼리 모드: 행 "밴쿠버 102,900원" → "95,400원" / "−7%", 택시 "+31%", 정렬은 택시 → 정기권 → 1회권, "도쿄 교통은 밴쿠버보다", 축 안내 라벨 "막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈", 환율 띠 두 통화, 출처 묶음 2개("트랜스링크"/"도쿄메트로 · 오사카메트로")
- [ ] 페르소나=worker 시 섹션 3 "차량 운영" (v1.x)

**tuition 카테고리 — 서울 기준 모드 (ADR-103 결정 7 / step 5 — 금액 크기 목록):**

> 서울 학비가 정책상 0원이라 **서울과 견주지 않는다** (퍼센트를 낼 수 없다 — `priceDiff` 가 throw). 화면은
> 환율 띠 → `AmountSummaryCard` → `AmountRow` 목록(비싼 순서) → 출처 띠다. 고르기는 **화면 목록의 줄 탭**이고
> (시트를 거치지 않는다) 시트는 맨 아래 "직접 입력" 줄이 입력 모드로 연다 (§9.20.5 `initialMode`).
> 서울 모드의 **도시끼리 모드 짝**은 아래 §도시끼리 모드 — 거기선 양쪽에 값이 있어 차이 목록을 쓴다.

- [x] 옛 구성 없음: `detail-section-학교 (월 환산)`·이모지 타일·`detail-row-…-mult`·`detail-hero-footer`·"학교 변경 / 직접 입력 →" 문구 부재
- [x] 요약 카드 — "밴쿠버 학비 · UBC" + 큰 글자 "1년 44,100,000원" + 작은 줄 없음 (`detail-hero-note` 부재 — 금액 되풀이·서울 기준 안내 없음, ADR-109)
- [x] 퍼센트 차이·기준선 막대·"서울 …원" 줄이 없다 (`detail-row-…-diff`·`detail-tuition-axis` 부재, 화면에 `%` 없음)
- [x] 목록 (`detail-tuition-list`) — 머리 "학교별 1년 학비" (개수 글자 "N곳" 없음), 줄은 **1년 금액이 큰 순서**
- [x] 행 — 학교 이름(데이터의 `school` 그대로) + 1년 금액(`formatKRWFull`, 연 학비를 바로 환산 — SFU 34,300,000원) + 단위 "1년"
- [x] 막대 — 가장 비싼 학교가 100%, 나머지는 금액 비율, 색은 **진한 살구**(`bg-apricot` — 주황·파랑 아님)
- [x] 고른 줄 표식 = 배경 `bg-selected` + `accessibilityState.selected`, "선택" 글자 없음 (ADR-107)
- [x] 다른 학교(SFU) 줄 탭 → `useTuitionChoiceStore` 갱신 + 요약 카드 문구·금액·표식 이동 (시트가 열리지 않는다)
- [x] store 에 SFU 가 미리 박혀 있으면 SFU 기준으로 mount (영속화 — ADR-061)
- [x] 미선택 → 첫 entry fallback (vancouver 의 UBC — `resolveTuitionChoice` 정책)
- [x] 환율 띠 + 출처 띠 (제목 아래 부제 없음, 학비 출처는 기관 표에 없어 **줄인 이름**·영문 없음 — §9.3.3)
- [x] 광고 footer 는 ready 화면에 그대로 (ADR-077)

직접 입력 (주인 결정 2026-12-11 — 목록 맨 아래 줄, testID 는 종전 `detail-picker-change-tuition` 유지):

- [x] 고른 값이 아니면 이름 + `›` 만 (금액·막대 없음) + **항상 맨 아래** (금액 순서와 무관)
- [x] 줄 탭 → 시트가 **입력 모드**로 열린다 (`detail-tuition-sheet-preset-UBC` 부재 = 학교 목록을 거치지 않는다)
- [x] 직접 입력 값이 선택되면 그 줄이 고른 줄 + 금액·막대(막대 기준 최댓값에 직접 입력 값도 들어간다) + 요약 카드 "… · 직접 입력"
- [x] 직접 입력 뒤 학교 줄을 누르면 preset 으로 돌아간다 (store 규칙대로 덮어쓰기)

학비 데이터가 없는 도시:

- [x] 빈 상태 "학비 데이터가 아직 준비되지 않았어요." 안내만 — `직접 입력` 버튼(`detail-picker-empty-tuition`) 없음 (눌러도 쓸 수 없던 버튼 — ADR-103, 2026-12-14), 요약 카드 없음 (할 말이 없다)
- [x] 데이터가 없어도 직접 입력 값이 있으면 요약 카드 + "직접 입력" 줄 하나 (`resolveTuitionChoice` 가 custom 을 통과시킨다)

**tax 카테고리 — 서울 기준 모드 (ADR-103 step 5 — 학비와 같은 틀·같은 코드 경로):**

> **실데이터는 28개 도시 모두 `tax` 가 비어 있다** (ADR-089) — 값이 있는 경로는 fixture 로만 검증된다.

- [x] 실데이터 모양 (tax 없음) → 빈 상태 "세금 데이터가 아직 준비되지 않았어요." 안내만 — 주황 `직접 입력` 버튼(`detail-picker-empty-tax`) 없음 (주인 결정 2026-12-14) + 환율 띠·출처 띠는 그대로
- [x] 옛 구성 없음: `detail-section-월 세금 (대략)`·`detail-row-…-mult`·`detail-hero-footer` 부재
- [x] 요약 카드 — "밴쿠버 세금 · 연봉 5880만원" + "월 1,274,000원" + "연 15,288,000원" (연봉 표기는 `taxChoiceName` 의 만원 표기 그대로 — 값이 아니라 **선택지의 이름**이라 시트 안 표기와 같아야 한다)
- [x] 목록 (`detail-tax-list`) — 머리 "연봉별 월 세금 (대략)" (개수 글자 "N개" 없음), **월 세금이 큰 순서**, 행 testID `detail-row-tax-<연봉>`
- [x] 고른 줄은 기본 선택(첫 tier) — 금액 순서와 무관하게 표식이 붙는다
- [x] 줄 탭 → `setTaxChoice(cityId, {kind:'preset', annualSalary})` + 요약 카드 갱신 (시트를 거치지 않는다)
- [x] "직접 입력" 줄 (`detail-picker-change-tax`) → 시트가 입력 모드로 열리고, 값이 있으면 그 줄이 고른 줄 + "(직접 입력)" 꼬리가 요약 카드에
- [ ] 페르소나=student 시 진입 차단 (v1.x)

**visa 카테고리 — 서울 기준 모드 (ADR-110 — 신청 수수료만):**

> 서울에 비자 데이터가 없어 기준이 0원이다 — **서울과 견주지 않는다** (`priceDiff` 가 throw). 화면은 환율 띠 →
> `AmountSummaryCard`(신청 수수료) → 출처 띠다. **목록이 없다** (항목이 하나라 같은 금액을 되풀이하게 된다).
> 밴쿠버 fixture: 수수료 150 (CAD 980) → 147,000원.

- [x] 옛 구성 없음: `detail-section-비자/정착`·이모지 타일·`detail-row-…-mult`·배수 `'신규'`·`detail-hero-footer` 부재, 화면에 "만원" 없음
- [x] 요약 카드 — "밴쿠버 비자 신청 수수료" + 큰 글자 "147,000원"("월" 을 붙이지 않는다) + 작은 줄 "한 번 드는 비용"
- [x] 목록 없음 — `detail-visa-list`·`detail-row-visa-fee`·`-settle` 부재, "항목별 비용"·"정착" 글자 없음, 금액 글자는 화면에 한 번
- [x] 퍼센트 차이·기준선 막대·"서울 …원" 줄·고르는 동작이 없다 (`detail-visa-axis`·개수 칩·`detail-hero-average`·`detail-picker-change-visa`·`detail-picker-empty-visa` 부재)
- [x] 학생 수수료가 없으면 취업 수수료 (255 CAD → 249,900원)
- [x] 기기에 남은 옛 JSON 의 `settlementApprox` 는 금액에 더하지 않는다 (147,000원, 1,617,000원 아님)
- [x] 비자 데이터 없음 / visa 가 빈 객체 → 빈 상태 문구(`detail-visa-list`, 머리 글자 없음) + 요약 카드·`0원`·직접 입력 버튼 없음 + 환율 띠·출처 띠 유지
- [x] 환율 띠 + 출처 띠 (제목 아래 부제 없음, 기관 이름 "캐나다 이민부 IRCC", "출처 N개" 없음)
- [ ] 정부 페이지 링크 (v1.x)

> **실데이터 이상값 (ADR-032 — 이 phase 에서 고치지 않는다):** 호치민 `studentApplicationFee` 가 25 VND 로 들어 있어
> 화면에 **1원**으로 나온다 (달러 값이 동 단위로 들어간 것으로 보인다). 화면은 깨지지 않고 막대만 0 에 가깝다 —
> 데이터 쪽 문제라 `scripts/refresh/` 로만 고칠 수 있다.

**잘못된 입력:**

- [x] 알 수 없는 category → ErrorView + [돌아가기]
- [x] cityId 누락 → ErrorView
- [x] 도시 데이터 없음 → ErrorView
- [ ] 페르소나 mismatch 안내 (v1.x)

**기타:**

- [x] 요약 카드 mount (`detail-hero`)
- [x] TopBar mount + 카테고리 라벨 포함 (`{category} · {city.ko}`)
- [x] back 버튼 → router.back / replace('/')
- [x] 핵심 contract (요약 카드 + 목록 mount) — food(차이 목록) / visa(금액 크기 목록) 2 케이스. 전체 트리 snapshot 은 §6.3·§6.4 위반 + ReactTestInstance fiber cyclic 직렬화 RangeError 발생 (PR #17 review 이슈 2) — 정밀 시각 회귀는 v2 스크린샷 도구 (ADR-035).
- [ ] iOS swipe-back, Compare 스크롤 위치 보존 (수동 e2e — Phase 7)

**광고 배너 (ADR-077 / admob-banner-ads step 5):** §9.24 광고 배너 블록과 같은 방식 (실제 `AdBanner` + 전역 SDK mock, 부재 케이스도 광고 store ready 주입).

- [x] ready 상태 (`detail-screen`) → `ad-banner` 존재
- [x] loading 상태 (`detail-screen-loading`) → `ad-banner` 부재
- [x] error 상태 (`detail-screen-error`) → `ad-banner` 부재
- [x] 광고 store `idle` → ready 화면에도 `ad-banner` 부재

**도시끼리 모드 (`?base=<id>`, ADR-089 / city-pair-compare step 3):**

> 기준 도시(왼쪽)는 query param `base` 다. 생략·`seoul` 이면 **서울 모드** = 위 모든 케이스가 한 줄도 고치지 않고 통과해야 한다 ("서울 모드 무변경" 의 증거). 두 번째 비-서울 도시는 `src/__fixtures__/cities/tokyo-valid.ts` (JPY, tuition 3개·visa 보유, **tax 없음** — §7.3). 환율은 `{ KRW: 1, CAD: 980, USD: 1380, JPY: 9 }`.

서울 모드 정규화:

- [x] `base` 생략과 `base=seoul` 이 같은 화면을 낸다 (렌더 트리의 텍스트 노드 전량 비교 — 함수 prop 참조 차이 회피)
- [x] `cityId=seoul` + `base=tokyo` → `router.replace('/detail/tokyo/food')` + 정규화 중 loading 유지 (서울이 오른쪽인 화면을 그리지 않는다)

제목·환율 띠:

- [x] 제목 `"식비 · 밴쿠버 vs 도쿄"` (서울 모드는 현행 `"{카테고리} · {대상}"`), 요약 카드 금액 줄 라벨 = 기준 도시 한글명 ('서울' 부재)
- [x] 제목 아래 부제는 **없다** — 두 통화(`detail-rate-CAD`/`-JPY`)와 "같으면 한 번만" 규칙은 환율 띠가 받는다 (ADR-103 step 6 으로 마지막 부제 카테고리였던 비자가 띠로 옮겨갔다)

식비·월세·교통 — 왼쪽 열이 기준 도시 값:

- [x] food `detail-row-restaurantMeal` = `2.2만원 → 1.1만원` / `↓0.5×`, hero 합계 7.5만원 / 4.3만원 `↓0.6×`
- [x] rent 기본 선택(share) → hero 93.1만원 / 58.5만원 `↓0.6×`
- [x] 기준·대상을 맞바꾸면 배수 반전 (share `↑1.6×`)
- [x] transport `monthlyPass` 10.3만원 / 9.5만원, `taxiBase` `↑1.3×`

visa — 양쪽 모두 실제 값 (ADR-110 — 신청 수수료 한 줄. 서울 모드의 요약 카드만 있는 화면과 구성이 **다르다**):

- [x] 요약 카드 — `"도쿄 비자는 밴쿠버보다"`(조사는 `topicParticle('비자')` = `는`) + `−82%`("평균" 앞말 없음) + 두 도시 금액 줄(`밴쿠버 147,000원` / `도쿄 27,000원`), 개수 칩·"가장 비싼/싼 항목" 줄 없음
- [x] 목록 (`detail-visa-list`) — 1행 `detail-row-visa-fee`: "비자 신청 수수료" + `밴쿠버 147,000원` → `27,000원` / `−82%` (막대 100%) + 축 안내 `detail-visa-axis`. 줄은 누를 수 없고 도시별 선택 줄·"눌러서 선택"·"정착"·"만원"·옛 `-mult` 없음
- [x] 기기에 남은 옛 JSON 의 `settlementApprox` → `detail-row-visa-settle` 없음 + 차이는 수수료만(`−82%`)
- [x] 기준 도시에 비자 없음 → 수수료 줄 `밴쿠버 —` + 차이(`-diff`)·막대(`-bar`) 없음 + 요약 카드 큰 글자 `—`·금액 줄 `—` / `27,000원` (`0원`·배수·`신규` 표기 없음)
- [x] 양쪽 모두 비자 없음 → 빈 상태 "비자 데이터가 아직 준비되지 않았어요." **1회** + 행·축 안내 없음 + 요약 카드 `—`

학비·세금 도시별 선택 줄 (**이 step 의 핵심 실패 조건** — 한쪽 선택이 반대쪽 계산에 섞이면 실패). ADR-103 step 5 로 표기가 원 단위·퍼센트가 됐고 (서울 기준 모드와 달리 양쪽에 값이 있어 **차이 목록 구성**이다) 선택 줄 자체는 종전 그대로다:

- [x] 선택 줄 2개 — `detail-picker-city-vancouver` / `detail-picker-city-tokyo` 에 각 도시 한글명 + 현재 선택 항목 (UBC / 東京大学). 서울 기준 모드 전용 "직접 입력" 줄(`detail-picker-change-tuition`) 은 미렌더
- [x] 값 비교 행 1개 `detail-row-tuition-pair` (이름 "1년 학비", 세금은 `detail-row-tax-pair` "월 세금") = `밴쿠버 44,100,000원` → `4,822,200원` / `−89%` + 막대 100% (유일한 행이라 그 화면의 최대 차이) + 축 안내 `detail-tuition-axis`. 옛 `-mult`·`detail-section-학교 (월 환산)`·`detail-hero-footer` 부재
- [x] 요약 카드 — `"도쿄 1년 학비는 밴쿠버보다"` + 큰 글자 `−89%` (앞말 "평균" 없음) + 금액 두 줄(`detail-hero-line-0`·`-1`), 개수 칩·극값 줄 없음. 목록 머리는 묶음 이름(`학교별 1년 학비`) 이고 오른쪽에 "N 항목"·"눌러서 선택" 모두 없다 (줄이 하나뿐)
- [x] 환율 띠에 두 통화(`detail-rate-CAD`/`-JPY`) + 제목 아래 부제 없음 + 출처 띠 도시별 묶음 2개 ("출처 N개" 없음)
- [x] 기준 도시 줄 탭 → **그 도시** 학교 목록 시트 (`detail-tuition-sheet-preset-UBC` / `-SFU` 존재, 도쿄 학교 부재) + 시트 선택이 `choices['vancouver']` 에만 기록 (`choices['tokyo']` 는 undefined). 시트는 **목록 모드** (`initialMode` 를 넘기지 않는다 — §9.20.5)
- [x] 대상 도시 줄 탭 → 도쿄 학교 목록 시트 (`-preset-東京大学` / `-早稲田大学`, UBC 부재)
- [x] 대상(도쿄) 선택만 早稲田 로 바꿔도 기준(밴쿠버 SFU `34,300,000원`) 불변 → 대상만 `13,500,000원` 으로 갱신
- [x] tax 양쪽 결측 (v1.0 실데이터 모양) → 빈 상태 **1회** (`세금 데이터가 아직 준비되지 않았어요.` 1개) + 선택 줄 없음 + `detail-picker-empty-tax` 없음 (entries 없으면 직접 입력이 silent fail — ADR-089) + 요약 카드 큰 글자 `—` + 축 안내·비교 행 없음
- [x] tax 양쪽 데이터 있음 (fixture) → 학비와 같은 구조: 선택 줄 `연봉 5880만원` / `연봉 4500만원`, `detail-row-tax-pair` = `밴쿠버 1,274,000원` → `750,000원` / `−41%`, 요약 카드 `"도쿄 세금은 밴쿠버보다"` (조사는 라벨 `세금` → `은`), 줄 탭 시 그 도시의 연봉 목록 (`detail-tax-sheet-preset-5000000`, 밴쿠버 tier 부재)

결측 표기 (한쪽만 값 없음 — 실데이터로는 발생하지 않는 조합, fixture 로만 검증):

- [x] 대상 도시에 학비 없음 → 행 `밴쿠버 44,100,000원` + `—`, 차이(`-diff`)·막대(`-bar`) 미표시, **`0원` 표기 없음**, 요약 카드도 큰 글자 `—` + 그쪽 금액 줄 `—` (배수·`신규` 아님)
- [x] 결측 쪽 선택 줄은 유지하고 `데이터 없음` 표기 — 그 줄은 누를 수 없고(`accessibilityState.disabled`) `바꾸기 ›` 없음, 데이터 있는 쪽 줄은 `바꾸기 ›` 그대로 (ADR-103, 주인 결정 2026-12-14)
- [x] 비자 — 한쪽만 결측인 행은 `—` + 차이·막대 없음 + 평균에서 제외 (위 visa 블록)

출처 — 도시별 묶음 (ADR-076, 화면에 나온 값의 출처는 화면에):

- [x] 묶음 2개 (`detail-sources-city-vancouver` / `-tokyo`) 에 도시명 소제목 + 그 도시 기관 이름 (visa: `캐나다 이민부 IRCC` / `일본 외무성 MOFA`). step 6 으로 모든 카테고리가 띠를 쓰므로 "출처 N개" 헤더는 없다
- [x] 한쪽 도시에 그 카테고리 출처가 없으면 그 묶음만 `출처 정보가 없어요` (tax: 밴쿠버 1 + 도쿄 0). 세금도 step 5 로 출처 **띠**를 쓰므로 "출처 N개" 헤더는 없고 기관 이름(`detail-source-vancouver-0`)이 나온다

에러 분기 / 광고:

- [x] `base` 가 도시 목록에 없음 → ErrorView `"도시 데이터를 찾을 수 없습니다"`
- [x] `base === cityId` → ErrorView `"같은 도시끼리는 비교할 수 없어요"`
- [x] 광고 footer 는 현행 유지 (ready 화면 `ad-banner` 존재, ADR-077)

### 9.26.1 `app/(tabs)/favorites.tsx` (즐겨찾기 탭 — 목록 화면, ADR-084)

- [x] 로딩 중 → `favorites-screen-loading` 스피너
- [x] 즐겨찾기 0개 → `favorites-empty` + CTA, CTA 탭 → `router.navigate('/')`
- [x] 즐겨찾기 여러 개 → 스토어 순서대로 `favorites-row-<id>` 전부 표시
- [x] 행 탭 → `router.push('/compare/<id>')`
- [x] 데이터에 없는 도시 id · `seoul` 은 목록에서 제외
- [x] 서울 데이터 없음 → `favorites-screen-error`
- [x] 로드 실패 → 에러 메시지 + "다시 시도" → 재로드 후 ready
- [x] 광고 footer 없음 (ADR-077)

### 9.26.2 `app/(tabs)/compare.tsx` (비교 탭 — 두 도시 선택 화면, ADR-089)

로드 패턴은 §9.26.1 과 동일(타이머 역전 + `setImmediate` flush). 환율은 이 화면이 읽지
않으므로 `fetchExchangeRates` 를 mock 하지 않는다.

- [x] 로딩 중 → `compare-tab-screen-loading` 스피너
- [x] 로드 실패 → `compare-tab-screen-error` + `ErrorView`(screen) 메시지, "다시 시도" → 재로드 후 ready
- [x] 초기 상태 → 두 칸 모두 `도시 선택`, `compare-tab-submit` 이 `accessibilityState.disabled`
- [x] 칸 탭 → 도시 목록 시트에 `compare-tab-option-<id>` 전부(서울 포함) 한글 가나다순
- [x] 도시 선택 → `useComparePairStore` 반영 + 시트 닫힘 (base·city 칸 각각)
- [x] 그 칸에 든 도시 줄 → `bg-selected` + `accessibilityState.selected` (`bg-orange` 아님, ADR-107), 나머지는 `selected: false`
- [x] 반대편 칸에 든 도시는 `disabled` — 눌러도 store 가 바뀌지 않음, 나머지는 `disabled: false`
- [x] 저장된 id 가 도시 목록에 없으면 그 칸은 빈 칸 + submit 비활성 (store 값은 유지)
- [x] 두 칸 모두 유효 → submit 활성
- [x] 도시끼리 → `router.push('/compare/<대상>?base=<기준>')`
- [x] 왼쪽이 서울 → `router.push('/compare/<대상>')` (`?base` 없음)
- [x] 오른쪽이 서울 → `router.push('/compare/<왼쪽>')` (서울은 항상 기준)
- [x] 비활성 submit 탭 → push 없음
- [x] 광고 footer 없음 (ADR-077 — 선택 화면은 광고 대상이 아니다)

### 9.26 `app/(tabs)/index.tsx` (홈)

screens phase step 2 구현 — 재방문 사용자가 빠르게 즐겨찾기 도시로 진입하거나 새 도시를 검색.

**로딩:**

- [x] 로딩 중 스피너 표시 (screens step 2)

**기본 UI:**

- [x] 인사 "안녕하세요 👋" + "어디 가시나요?" 표시 (screens step 2)
- [x] 검색바 + TextInput 표시 (필터 아이콘 제거, 한글/영어 검색)
- [x] 아바타 버튼 표시 (screens step 2)

**도시 검색 (PRD F2 "도시 검색"):**

- [x] 검색 input 비어있을 때 즐겨찾기/최근/권역 섹션 노출
- [x] 한글 입력 시 부분 일치 결과만 노출 + 다른 섹션은 숨김
- [x] 영어 입력 (대소문자 무시) 부분 일치
- [x] 검색 결과 0건 — 빈 상태 메시지 ("검색 결과가 없어요")
- [x] 검색 결과 행 탭 → `/compare/{cityId}` push
- [x] 서울은 검색 결과에서 제외 (비교 대상 아님)
- [x] clear 버튼 → query 초기화 + 원래 섹션 복귀
- [x] 공백만 입력 시 검색하지 않음 (원래 섹션 유지)

**즐겨찾기 섹션:**

- [x] 즐겨찾기 0건: 빈 상태 메시지 표시 (screens step 2)
- [x] 즐겨찾기 N건: FavCard 가로 스크롤 (screens step 2)
- [x] 첫 FavCard accent=true (navy bg) (screens step 2)
- [x] FavCard 탭 → `/compare/{cityId}` push (screens step 2)
- [ ] 즐겨찾기 변경 시 실시간 갱신 (스토어 reactive)

**최근 본 도시 섹션:**

- [x] 최근 0건: 빈 상태 메시지 표시 (screens step 2)
- [x] 최근 N건: RecentRow 세로 리스트 (screens step 2)
- [x] 마지막 RecentRow isLast=true (border 없음) — Home integration (PR #18 review round 3)
- [x] RecentRow 탭 → `/compare/{cityId}` push (screens step 2)

**권역 필터:**

- [x] RegionPill 6개 렌더링 (전체/북미/유럽/아시아/오세아니아/중동) (screens step 2)
- [x] 기본 active = 전체 (screens step 2)
- [x] 권역 탭 시 active 토글 (screens step 2)
- [x] 전체 선택 시 모든 해외 도시 노출 (서울 제외, 가나다 순)
- [x] 권역 선택 시 해당 권역 도시만 노출
- [x] 권역 도시 행 탭 → `/compare/{cityId}` push

**설정 진입:**

- [x] 아바타 탭 → `/settings` navigate (push 아님 — 탭 stack 누적 회피, PR #18 review round 8)

**에러 상태:**

- [x] 서울 데이터 없음: 에러 메시지 표시 (screens step 2)
- [x] 다시 시도 버튼 → loading 상태로 전환 후 재로드 (PR #18 review round 6)
- [ ] 네트워크 오류: ErrorView 패턴 (Compare 화면처럼)

**스냅샷:**

- [x] 즐겨찾기 첫 카드 (accent navy) + 권역 pill 컨테이너 — testID 부분 트리만 (PR #18 review round 6, §6.6 100라인 정책)

**광고 배너 (ADR-077 / admob-banner-ads step 5):** §9.24 광고 배너 블록과 같은 방식 (실제 `AdBanner` + 전역 SDK mock, 부재 케이스도 광고 store ready 주입). 홈은 Tabs 안이라 배너가 `BottomTabBar` 바로 위 — 간격 없음, 구분은 `AdBanner` 의 `border-t`.

- [x] ready 상태 (`home-screen`) → `ad-banner` 존재
- [x] loading 상태 (`home-screen-loading`) → `ad-banner` 부재
- [x] error 상태 (`home-screen-error`) → `ad-banner` 부재
- [x] 광고 store `idle` → ready 화면에도 `ad-banner` 부재

**하단 inset (BottomTabBar 중복 회피):** 하단 inset 은 `BottomTabBar` 가 적용하므로 `Screen` 은 `TAB_SCREEN_EDGES`(`['top']`). 전역 `SafeAreaView` mock 이 edges 를 버리므로 `UNSAFE_getByType(Screen).props.edges` 로 검증.

- [x] ready·loading·error 3상태 모두 `Screen` edges = `['top']` (배너와 탭바 사이 흰 띠 회귀 방지)

### 9.26b `src/lib/errors.ts` — 에러 클래스 카탈로그

ARCHITECTURE.md §에러 타입 카탈로그의 16개 클래스 각각:

- [ ] `instanceof AppError === true`
- [ ] `instanceof Error === true`
- [ ] `code` 필드가 정확한 문자열
- [ ] `message` 가 인자로 전달한 값
- [ ] `cause` 가 옵션으로 전달되며 보존
- [ ] `name` 이 클래스 이름과 일치 (예: `'UnknownCurrencyError'`)
- [ ] toString 또는 stack 에 `code` 포함 (디버깅성)
- [ ] JSON 직렬화 시 `code` + `message` 포함 (로깅 시 정보 손실 X)

테스트 매트릭스 (16개 × 위 8개 = 128 케이스 — 헬퍼 함수로 표현):

```ts
const errorCases: Array<[new (msg: string) => AppError, string]> = [
  [InvalidNumberError, 'INVALID_NUMBER'],
  [UnknownCurrencyError, 'UNKNOWN_CURRENCY'],
  [FxFetchError, 'FX_FETCH_FAILED'],
  // ... 16개
];

describe.each(errorCases)('%s', (Ctor, expectedCode) => {
  it('code 가 일치', () => {
    expect(new Ctor('test').code).toBe(expectedCode);
  });
  it('AppError 상속', () => {
    expect(new Ctor('test')).toBeInstanceOf(AppError);
  });
  it('cause 보존', () => {
    const cause = new Error('underlying');
    expect(new Ctor('test', cause).cause).toBe(cause);
  });
});
```

### 9.27 `src/theme/tokens.ts` — 디자인 토큰

- [ ] 모든 색 토큰 export 존재 (orange, navy, gray, light, line 등)
- [ ] 색 hex 형식 정확 (`#FC6011` 6자리)
- [ ] 모든 shadow 토큰 존재 (5개)
- [ ] gradient 토큰 (settings persona card)
- [ ] type scale 존재 (display, h1, h2, h3, body, small, tiny, mono-label)
- [ ] tailwind.config.js 의 colors 와 1:1 일치 (자동 검증 — `expect(tokens.orange).toBe(tailwindConfig.theme.colors.orange.DEFAULT)`)

**hexToRgba / SHEET_BACKDROP_COLOR (PR #25 7차 review):**

- [x] hexToRgba 정상 입력 → rgba 문자열
- [x] hexToRgba 대소문자 혼용 hex 허용
- [x] hexToRgba 잘못된 hex 형식 → throw (단축 #RGB / 비-hex char / 길이 오류 모두)
- [x] hexToRgba alpha 범위 외 (음수/1초과/NaN/Infinity) → throw
- [x] SHEET_BACKDROP_COLOR = hexToRgba(colors.navy, 0.4) 파생
- [x] SHEET_BACKDROP_COLOR = 'rgba(17, 38, 60, 0.4)' (현재 navy 기준)

#### WCAG AA 대비 검증

```ts
import { getContrastRatio } from '__test-utils__/wcag';

it('navy on white 대비 ≥ 4.5 (본문)', () => {
  expect(getContrastRatio(tokens.navy, tokens.white)).toBeGreaterThanOrEqual(4.5);
});
it('white on orange 대비 ≥ 4.5 (orange hero)', () => {
  expect(getContrastRatio(tokens.white, tokens.orange)).toBeGreaterThanOrEqual(4.5);
});
it('gray-2 on white 대비 ≥ 3.0 (큰 텍스트만 허용)', () => {
  expect(getContrastRatio(tokens['gray-2'], tokens.white)).toBeGreaterThanOrEqual(3.0);
});
```

대비 표 (색·배경 조합 — 모두 검증):

| 텍스트 | 배경        | 최소 대비        | 용도                       |
| ------ | ----------- | ---------------- | -------------------------- |
| navy   | white       | 4.5              | 본문                       |
| navy   | light       | 4.5              | 검색바 텍스트              |
| navy   | orange-tint | 4.5              | 페르소나 카드              |
| white  | orange      | 4.5              | hero CTA, 활성 칩          |
| white  | navy        | 4.5              | hero detail, 페르소나 카드 |
| gray   | white       | 4.5              | 보조 텍스트                |
| gray-2 | white       | 3.0 (large only) | 캡션 — 큰 글씨에만         |
| orange | white       | 3.0 (large)      | 강조 숫자 — 18px+ 만       |

### 9.27.1 `src/i18n/errors.ko.ts` — 에러 메시지 한국어 표준

UI_GUIDE.md §에러 메시지 한국어 표준 카탈로그 검증.

- [ ] 15개 에러 코드 모두 매핑 존재
- [ ] 모든 메시지 60자 이내
- [ ] 모든 메시지 존댓말 (`해요·세요`)
- [ ] 기술 용어 검출 (HTTP·JSON·timeout 같은 단어): 검출 시 fail
- [ ] 사용자가 다음 액션 명시 (`다시 시도해 주세요` 같은 패턴)
- [ ] (사용자 노출 안 함) 코드는 빈 문자열 또는 표기

### 9.27.1b Cross-cutting 컴포넌트

#### `src/components/PersonaTag.tsx`

- [ ] persona='student' → "🎓 유학생" 표시
- [ ] persona='worker' → "💼 취업자" 표시
- [ ] persona='unknown' → "🤔 모름" 표시
- [ ] 탭 → 페르소나 변경 시트 열림 (Sheet B)
- [ ] 11px tiny gray-2 스타일
- [ ] TopBar subtitle 위치

#### `src/components/OfflineBadge.tsx`

- [ ] online: 미표시
- [ ] offline: "🟡 오프라인 모드 · 시드 데이터 사용"
- [ ] 데이터 갱신 실패 (network OK 인데 fetch 실패): orange-tint + "데이터 갱신 실패 · 다시 시도"
- [ ] 환율 stale (>24h): light bg + "환율 데이터 오래됨 · 마지막 갱신 MM-DD"
- [ ] [재시도 →] 탭 → refreshCache() 호출
- [ ] safe area 바로 아래 위치 (모든 화면 공통)

#### `src/components/FreshnessBadge.tsx`

- [ ] 분기 표기: lastUpdated="2026-04-01" → "Q2 2026 데이터"
- [ ] 1주 이내: gray
- [ ] 1~4주 이내: gray-2
- [ ] 4주+: orange (갱신 권유 신호)
- [ ] 출처 카운트 동시 표시 ("출처 12개")
- [ ] "출처 보기 →" 탭 → Sheet C 열림

#### `src/lib/network.ts` (`useNetworkStatus`)

- [ ] NetInfo mocked: isConnected=true → isOnline=true
- [ ] isConnected=false → isOnline=false
- [ ] isInternetReachable=false 인데 isConnected=true → isOnline=false (둘 다 true 일 때만 online)
- [ ] subscriber 등록 후 cleanup
- [ ] 여러 컴포넌트가 동일 훅 사용: 1회 구독 (메모이제이션)

### 9.27.2 `src/i18n/strings.ko.ts` — UI 텍스트 한국어

빈 상태 CTA·시트 본문·토스트 텍스트 등 사용자 노출 한국어가 한 파일에 모임 (i18n prep, ADR-034).

- [ ] 모든 export 가 const 문자열 또는 함수
- [ ] 컴포넌트가 인라인 한국어 대신 strings.ko 의 식별자 사용 (검증: 컴포넌트 코드 grep)
- [ ] 모든 식별자 한국어 일관 (존댓말)

#### 디자인 mock vs strings.ko 자동 검증

- [ ] `docs/design/hifi/onboarding.jsx` 의 한국어 텍스트가 strings.ko 에 존재
- [ ] `home.jsx` "안녕하세요 👋", "어디 가시나요?", "도시 검색 · 한글/영어" 등 매핑
- [ ] `compare.jsx` "한 달 예상 총비용", "평균 가정 기준 · ❓ 자세히" 매핑
- [ ] `detail.jsx` "월 예상 식비 (혼합)", "자취 70% + 외식 30% 가정", 섹션 라벨 매핑
- [ ] `settings.jsx` 메뉴 5개 라벨 + "Made with ♥ in Seoul · 2026" 매핑
- [ ] 자동 검증 스크립트: `scripts/validate_strings.mjs` — 디자인 JSX 에서 한국어 추출 + strings.ko 의 값과 비교

### 9.27.3 하단 탭 동작 정책 (ARCHITECTURE.md §하단 탭)

> 어댑터 wiring(route↔Tab 매핑, `tabPress` emit 계약, focus 시 navigate 억제) 테스트는 §9.21.1.
> 아래는 정책 명세다. ADR-041 의 redirect·`Alert` 는 즐겨찾기 탭이 ADR-084, 비교 탭이
> ADR-089 로 대체되면서 모두 사라졌다 — 네 탭 전부 일반 탭 화면이다.

- [ ] 홈 탭 → `/(tabs)/index`
- [x] 비교 탭 → `/(tabs)/compare` 선택 화면 (두 칸 선택 → `?base=` 또는 서울 모드 주소) — §9.26.2
- [x] 즐겨찾기 탭 → `/(tabs)/favorites` 목록 화면 (행 탭 → `/compare/<id>`, 0개 → 화면 내 빈 상태) — §9.26.1
- [ ] 설정 탭 → `/(tabs)/settings`

### 9.28 환경변수 / 설정

- [ ] `EXPO_PUBLIC_DATA_BASE_URL` 미정의 → 기본값 사용 (production GitHub raw URL)
- [ ] `EXPO_PUBLIC_DATA_BASE_URL` 정의 → 우선 사용
- [ ] 잘못된 URL → fetch 시 에러 → 시드 fallback
- [ ] app.json 의 `version` 필드 → settings 화면 "앱 정보" 에 표시
- [ ] app.json 의 `runtimeVersion` 일치 검증 (EAS Update 호환)

### 9.29 `app/(tabs)/settings.tsx` (설정 — 화면)

screens phase step 3 구현 — 사용 통계 + 메뉴. 페르소나 배지는 **데이터 최신화 카드로 교체** (ADR-067, persona-removal step 6). 새로고침은 카드(`data-refresh-btn`)로 승격되며 기존 `menu-refresh` MenuRow 제거 (메뉴 5→4).

**데이터 최신화 카드 (ADR-067):**

- [x] `data-refresh-card` + `data-refresh-btn` 렌더 + "데이터 최신화" 라벨 (persona-removal step 6)
- [x] 새로고침 버튼 탭 → refreshCache 호출 (persona-removal step 6)
- [x] 성공 → lastSync 갱신 (persona-removal step 6)
- [x] 실패 → "갱신 실패" 텍스트 표시 (persona-removal step 6)
- [x] 로딩 상태 — "갱신 중..." 텍스트 + 버튼 disabled (persona-removal step 6)
- [x] null lastSync → "동기화 전" 표시 (persona-removal step 6)
- [x] 날짜 lastSync → formatShortDate (UTC) 표시 (persona-removal step 6)

**통계 카드:**

- [x] 0건: 즐겨찾기/최근 본/도시 DB 모두 0 표시 (screens step 3)
- [x] N건: 정확한 카운트 표시 (screens step 3)

**메뉴 리스트:**

- [x] 4개 메뉴 모두 렌더링 (출처/피드백/개인정보/앱 정보) — `menu-refresh` 는 카드로 승격되어 제거 (persona-removal step 6)
- [x] 앱 정보 rightText = v1.0.0 (expo-constants expoConfig.version) (screens step 3)
- [x] 출처 rightText = `countUniqueSources()` 런타임 실측값 — 하드코딩 `12개` 미표시 (ADR-071, in-app-policy-pages step 7; 출처 유형 총수 큐레이션 상수 대체)
- [x] 출처 rightText — 데이터 갱신(`lastSync` 변경) 후 새 실측값 반영 (`useMemo([lastSync])`, in-app-policy-pages step 7)

**인앱 라우팅 (ADR-071):**

- [x] 데이터 출처 보기 → `router.push('/sources')` + `openURL` 미호출 (in-app-policy-pages step 7; 기존 GitHub DATA_SOURCES.md 외부 링크 대체)
- [x] 개인정보 처리방침 → `router.push('/privacy')` + `openURL` 미호출 (in-app-policy-pages step 7; 기존 GitHub Pages `privacy-policy.html` 외부 링크 대체)

**외부 링크:**

- [x] 피드백 보내기 → mailto:laegel1@gmail.com 호출 + `router.push` 미호출 — 인앱 전환 후에도 유지 (ADR-021) (screens step 3, in-app-policy-pages step 7 회귀 가드)

**광고 개인정보 설정 (ADR-077 / admob-banner-ads step 6):** `@/lib` mock 에 `showPrivacyOptionsForm: jest.fn()` 추가, `useAdsStore.setState({ privacyOptionsRequired })` 로 주입 (`resetStores` 에서 `reset()`). 메뉴 순서는 `getAllByRole('button')` 의 `menu-*` testID 트리 순서로 검증.

- [x] `privacyOptionsRequired=false` (기본, 한국 등) → `menu-ads-privacy` 부재 + 메뉴 순서 4개 그대로 (sources·feedback·privacy·app-info) — 기존 "4개 메뉴" 테스트·data-refresh-card 스냅샷 무변경
- [x] `privacyOptionsRequired=true` (EEA·영국·스위스) → `menu-ads-privacy` 존재 + 라벨 "광고 개인정보 설정" + `menu-privacy` 와 `menu-app-info` 사이 순서
- [x] `privacyOptionsRequired` false·true 양쪽 → `menu-app-info` 가 여전히 마지막 행 (`border-b` 없음)
- [x] `menu-ads-privacy` 탭 → `showPrivacyOptionsForm` 1회 + `Alert` 미호출
- [x] `showPrivacyOptionsForm` reject → `Alert.alert('알림', '광고 설정 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.')` 1회 (silent fail 아님)

**하단 inset:**

- [x] `Screen` edges = `['top']` (`TAB_SCREEN_EDGES` — 하단 inset 은 `BottomTabBar` 가 적용, §9.26 과 동일)

**Footer:**

- [x] "Made with ♥ in Seoul · 2026" 텍스트 표시 (screens step 3)

**스냅샷:**

- [x] data-refresh-card 부분 트리 — testID 만 (persona-removal step 6, §6.6 100라인 정책)

### 9.30 `app/onboarding.tsx` (온보딩 — 도시 선택)

persona-removal step 5 재작성 (ADR-067) — 설치 직후 1회 **도시 선택** 화면.
도시를 고르면 즐겨찾기에 담고 서울 vs 그 도시 Compare 로 바로 이동한다.
(옛 페르소나 3카드 선택 화면 대체.)

**로딩 상태:**

- [x] 데이터 로드 중 `onboarding-screen-loading` 스피너 표시 (persona-removal step 5)

**데이터 로드 완료 — hero + 리스트:**

- [x] hero 인사말 "안녕하세요" + "어디로 떠나시나요?" 표시 (persona-removal step 5)
- [x] 설명 "서울 기준으로 해외 도시 생활비를 비교해 드려요." 표시 (persona-removal step 5)
- [x] 리스트 라벨 "도시를 골라보세요" 표시 (persona-removal step 5)
- [x] 도시 리스트 렌더 `onboarding-city-{id}` (persona-removal step 5)
- [x] **서울 제외** — `onboarding-city-seoul` 미렌더 (persona-removal step 5)

**권역 필터:**

- [x] `onboarding-region-pills` 6개 (all/na/eu/asia/oceania/me) 렌더 (persona-removal step 5)
- [x] 기본 active = 전체(`onboarding-region-all`) (persona-removal step 5)
- [x] 권역 선택 시 해당 권역 도시만 노출 (예: eu → london 만) (persona-removal step 5)

**도시 선택 흐름:**

- [x] 도시 탭 → `add(cityId)` + `setOnboarded(true)` + `router.replace('/compare/{id}')` (persona-removal step 5)
- [x] 순서 보장 — add → setOnboarded → replace (persona-removal step 5)
- [x] `pushRecent` 미호출 — Compare 가 마운트 시 자체 실행 (중복 방지, persona-removal step 5)

**연타 방어:**

- [x] 같은 도시 빠른 연타 → 첫 탭만 실행 (isNavigatingRef 가드) (persona-removal step 5)
- [x] 서로 다른 도시 연타 → 첫 탭만 실행 (persona-removal step 5)

**에러 상태:**

- [x] 서울 데이터 없음 → `onboarding-screen-error` + "서울 데이터를 찾을 수 없습니다" (persona-removal step 5)
- [x] 다시 시도 버튼(`onboarding-retry-btn`) → loading 전환 후 재로드 (persona-removal step 5)

### 9.31 `src/lib/persona.ts` (삭제됨 — ADR-067, persona-removal step 7)

페르소나 라벨·아이콘 매핑 모듈. 페르소나 개념 제거로 삭제.

### 9.32 `src/lib/linking.ts` — Linking wrapper

screens phase step 3 에 추가된 thin wrapper. `jest.mock('@/lib/linking')` 으로 단독 mock 가능 (TESTING.md §5 의 react-native Linking 직접 mock 회피).

- [x] openURL 호출 시 Linking.openURL 로 위임 (PR #18 review round 5)
- [x] mailto: scheme 도 변형 없이 그대로 전달 (PR #18 review round 5)

### 9.33 `src/lib/dataSources.ts` (삭제됨 — ADR-071, in-app-policy-pages step 7)

출처 유형 총수(12) 큐레이션 상수 + `docs/DATA_SOURCES.md` 머신 마커 드리프트 가드 (ADR-065). 출처 카운트가 런타임 실측(`countUniqueSources()`, §9.37)으로 바뀌면서 상수·마커·드리프트 테스트를 모두 삭제. 설정 화면 rightText 검증은 §9.29 로 이전.

### 9.34 `src/components/PersonaCard.tsx` (삭제됨 — ADR-067, persona-removal step 7)

Onboarding 페르소나 선택 카드. 온보딩 도시 선택 전환으로 삭제.

### 9.35 `src/__test-utils__/snapshotByTestId.ts` — 부분 트리 스냅샷 헬퍼

§6.6 "스냅샷 100라인 정책" 준수용. `render(...).toJSON()` 결과에서 `testID` 일치 서브트리만 추출. 화면 전체 대신 핵심 영역만 캡처해 시각 회귀 검출 + 가독성 양립.

- [x] 단일 testID 매칭 시 해당 서브트리 반환 (간접 검증 — 본 헬퍼 사용 테스트 다수 pass)
- [x] testID 못 찾으면 throw (간접 검증)

### 9.36 `src/lib/categoryMeta.ts` — 카테고리 라벨·아이콘·순서 단일 출처

ADR-071 / in-app-policy-pages step 1. 라벨은 `app/detail/[cityId]/[category].tsx` 와 `app/compare/[cityId].tsx` 에, 아이콘은 `src/components/ComparePair.tsx` 에 각각 흩어져 있던 것을 한 곳으로 모았다. 출처 화면(`app/sources/*`)이 같은 값을 세 번째 소비처로 쓴다. 값 변경은 Compare·Detail·출처 화면에 동시 파급되므로 본 인벤토리가 문자열을 고정한다.

**`CATEGORY_LABEL`:**

- [x] 6 카테고리 (`SourceCategory` 전수) 를 빠짐없이 갖는다 — 키 집합 일치
- [x] rent=`월세` / food=`식비` / transport=`교통` / tuition=`학비` / tax=`세금` / visa=`비자` 각각 일치 (6건)

**`CATEGORY_ICON`:**

- [x] 6 카테고리를 빠짐없이 갖는다 — 키 집합 일치
- [x] rent=`house` / food=`fork` / transport=`bus` / tuition=`graduation` / tax=`briefcase` / visa=`passport` 각각 일치 (6건)
- [x] 모든 값이 `ICON_NAMES` (§Icon 카탈로그) 에 존재하는 유효한 아이콘 이름 — 오타 시 런타임에서야 드러나는 결함 차단

**`CATEGORY_ORDER`:**

- [x] Compare 카드 순서 (`COMPARE_CATEGORIES`) 와 동일 — rent → food → transport → tuition → tax → visa
- [x] 6 카테고리를 중복 없이 전부 담는다 (Set 크기 + 정렬 비교)

> `IconName` 은 **타입 전용** import (`import type`). lib → components 런타임 의존 금지 — 이 방향이 깨지면 lib 테스트가 RN 컴포넌트 트리를 끌어온다.

### 9.37 `src/lib/sources.ts` — 출처 집계 (`/sources` 화면용)

ADR-071 / in-app-policy-pages step 2. `data.ts` 메모리 맵에서 출처 목록의 표시 순서·카운트·카테고리 그룹을 만든다. 화면(step 3·4)은 계산하지 않고 결과를 그리기만 한다. `data.ts` 는 mock (`jest.mock('../data')`) — 이 모듈의 책임은 fetch 가 아니라 정렬·중복 제거·그룹핑이다. **실데이터 카운트는 단언하지 않는다** — cron 이 도시 JSON 을 갱신하면 곧바로 drift 나는 테스트가 되고, 그게 ADR-071 결정 2 가 걷어낸 패턴이다.

**`getCitySourceGroups`:**

- [x] 서울이 항상 첫 번째 — 맵의 **마지막** 항목으로 들어와도 고정 (comparator 의 `b === seoul` 분기)
- [x] 서울이 맵의 **첫** 항목이어도 첫 번째 (comparator 의 `a === seoul` 분기)
- [x] 권역 순서 `na → eu → asia → oceania → me` — 홈 `REGIONS` 순서와 동일 (권역 섞인 fixture)
- [x] 같은 권역 안에서는 `name.ko` 가나다순 (`localeCompare('ko')`) — 뉴욕 < 밴쿠버
- [x] 서울 고정 + 권역 + 가나다 복합 정렬 (7개 도시 전체 순서)
- [x] `count` = 해당 도시 `sources[]` 길이 (서울 4 / 밴쿠버 6) — 도시 안에서는 중복 제거 없음
- [x] 출처 0개 도시는 결과에서 제외
- [x] 데이터 미로드 (빈 맵) → 빈 배열 (**에러 아님** — 부팅 중/시드 fallback 정상 상태)

**`countUniqueSources`:**

- [x] 서로 다른 도시가 같은 `(name, url)` 을 쓰면 1개 (실데이터에 20개 도시가 공유하는 출처가 있다)
- [x] 이름이 같고 url 이 다르면 2개
- [x] url 이 같고 이름이 다르면 2개 — **키는 `(name, url)` 쌍이지 url 단독이 아니다** (실측: unique url 72 vs unique (name,url) 75)
- [x] 중복이 없으면 전체 엔트리 수와 일치 (서울 4 + 밴쿠버 6 = 10)
- [x] 데이터 미로드 (빈 맵) → `0` (에러 아님)

**`getCitySourcesByCategory`:**

- [x] `CATEGORY_ORDER` 순서로 그룹 반환 (rent → food → transport → tuition → tax → visa)
- [x] 원본 `sources[]` 가 역순이어도 그룹 순서는 `CATEGORY_ORDER` 를 따른다
- [x] 출처 0개 카테고리는 그룹 자체가 없다 — 서울은 rent/food/transport 3개 그룹만 (`tax` 는 v1.0 전 도시 0개)
- [x] 한 카테고리에 출처 2개 (서울 food) → 둘 다 **원본 등장 순서**로 포함
- [x] 원본 `CitySource` 를 가공 없이 그대로 넘긴다 (이름 축약·도메인 추출은 화면 책임)
- [x] 존재하지 않는 `cityId` → `CityNotFoundError` throw + `code === 'CITY_NOT_FOUND'` (빈 배열로 삼키지 않음 — §20 규약)
- [x] 출처가 0개인 **존재하는** 도시 → 빈 배열. "미존재" 와 구분된다

> 커버리지: `sources.ts` 100/100/100/100 (`src/lib/**` 임계치 statements 100 / branches 95 / lines 100 / functions 100).

### 9.38 `app/sources/index.tsx` — 데이터 출처 목록 화면 (`/sources`)

ADR-071 / in-app-policy-pages step 3. 설정의 "데이터 출처 보기" 외부 링크를 대체하는 앱 내 화면 (배선 교체는 step 7 — 이 시점에는 테스트로만 도달한다). 정렬·집계는 §9.37 `sources.ts` 가 끝냈고, **본 화면은 재정렬하지 않는다** — 그래서 lib 은 mock (`jest.mock('@/lib')`) 으로 순서를 고정하고, 화면이 그 순서를 그대로 그리는지만 본다. `expo-router` 는 `useRouter` 만 mock.

**목록 렌더:**

- [x] `getCitySourceGroups()` 가 준 순서 그대로 렌더 — `source-city-{seoul, newyork, vancouver}` (서울이 첫 행)
- [x] 각 행에 도시 한국어 이름 + 출처 수가 `N개` 형식으로 표시 (4개 / 5개 / 6개)
- [x] 마지막 행만 bottom border 없음 (`MenuRow` 의 `isLast` 관례)

**네비게이션:**

- [x] 행 탭 → `router.push('/sources/<cityId>')` — 정확한 경로 1회 (step 4 화면 대상)
- [x] TopBar back 탭 → `router.back()` 1회

**헤더:**

- [x] 부제에 `countUniqueSources()` 실측값이 `출처 N개` 로 표시 (ADR-071 결정 2 — 하드코딩 상수 아님)

**빈 상태:**

- [x] 도시 0개 → `sources-empty` 표시 + `sources-city-list` 미렌더 + 크래시 없음. 헤더는 유지 (silent 빈 화면 금지)

**접근성:**

- [x] 각 행이 `accessibilityRole="button"`
- [x] `accessibilityLabel` 이 행 의미를 담는다 — `서울 출처 4개 보기`

**환율 출처 푸터 (ADR-076 결정 1 — ER-API 약관 필수 표기):**

`Linking` 은 `@/lib/linking` wrapper 만 mock (§5 — RN `Linking` 직접 import 금지).

- [x] `sources-footer` + 안내 문구 `환율은 아래 서비스의 무료 API 로 매일 갱신됩니다.` 렌더
- [x] `fx-attribution-link` 텍스트가 `Rates By Exchange Rate API` 와 **exact match** (번역·`→` 덧붙임이면 실패)
- [x] 링크 탭 → `openURL('https://www.exchangerate-api.com')` 1회
- [x] `openURL` reject → `Alert('링크 열기 실패', '브라우저를 열 수 없습니다.')` (silent fail 아님)
- [x] 도시 0개(빈 상태)에서도 `fx-attribution-link` 존재 — 1차 소스는 언제나 ER-API
- [x] 링크가 `accessibilityRole="link"` + `accessibilityLabel="Exchange Rate API 페이지 열기"`

> 권역 그룹 헤더는 없다 (평평한 목록). 화면 이동은 `presentation: 'modal'` 이 아니라 일반 Stack push — UI_GUIDE §Sheet C 명세와의 의도된 편차 (ADR-071 결정 3).

---

### 9.39 `app/sources/[cityId].tsx` — 도시별 출처 화면 (`/sources/[cityId]`)

ADR-071 / in-app-policy-pages step 4. §9.38 목록에서 도시를 탭하면 push 되는 2단계 드릴다운 (설정 배선은 step 7 — 이 시점에는 테스트로만 도달한다). 카테고리 그룹핑·`CATEGORY_ORDER` 정렬·빈 그룹 제외는 §9.37 `getCitySourcesByCategory` 가 끝냈으므로 lib 은 mock (`jest.mock('@/lib')`) 으로 고정하고, **화면이 받은 그대로 그리는지**만 본다. `Linking` 은 `@/lib/linking` wrapper 만 mock (§5 — RN `Linking` 직접 import 금지). fixture 는 실데이터 모양: 서울 = rent 1 / food **2** / transport 1, 도쿄 = food 1 / tuition 1(장문 이름).

**그룹 렌더:**

- [x] `getCitySourcesByCategory()` 가 준 순서 그대로 — `source-group-{rent, food, transport}`
- [x] 각 그룹에 `CATEGORY_LABEL` 라벨 (월세·식비·교통) + `CATEGORY_ICON` 아이콘 (`source-icon-{category}`)
- [x] 한 카테고리에 출처 2개 (서울 food) → `source-item-food-0` / `source-item-food-1` 둘 다 렌더
- [x] `tax` 그룹 미렌더 — v1.0 출처 0개라 lib 이 빈 그룹을 주지 않는다 (화면 분기 없음)

**출처 카드:**

- [x] 출처 이름·`접속일 YYYY-MM-DD` 를 원문 그대로 표시 (번역·축약 없음 — ADR-070). 같은 접속일 3건은 3건 모두 표시
- [x] 긴 출처명(`東京大学 · … 공식 국제학생 학비 페이지 (정적 추정치)`)에 `numberOfLines` 미적용 — 말줄임 금지 (UI_GUIDE §디자인 원칙 5)

**외부 링크:**

- [x] "페이지 열기 →" 탭 → `openURL(<해당 출처의 정확한 url>)` 1회
- [x] `openURL` reject → `Alert.alert('링크 열기 실패', '브라우저를 열 수 없습니다.')` (silent fail 금지 — settings 의 `safeOpenURL` 과 동일 패턴)

**헤더 / 푸터:**

- [x] TopBar 에 도시 한국어명 + `출처 N개` (그룹 합산 실측 = 서울 4개)
- [x] `source-city-footer` 자동 갱신 정책 안내 렌더. 첫 줄은 `위 공공 출처의 자료를 바탕으로 합니다.` — 정적 값·추정치도 있어 "모든 데이터 자동 갱신" 이라고 쓰지 않는다. 둘째 줄 `환율은 매일, 식비는 매주, 월세는 매월, 교통은 분기마다 갱신돼요.` — 값이 실제로 자동으로 바뀌는 항목만 적는다 (학비·비자는 `--useStatic` 정적 값이라 뺐다)
- [x] back 탭 → `router.back()` 1회

**에러:**

- [x] 미존재 cityId → `getCitySourcesByCategory` 가 `CityNotFoundError` throw → `source-city-error` (ErrorView) 렌더, `source-city-screen` 미렌더, 크래시 없음
- [x] ErrorView "돌아가기" 탭 → `router.back()`
- [x] `cityId` 파라미터 없음 → ErrorView + lib 미호출

---

### 9.40 `src/lib/privacyPolicy.ts` — 개인정보 처리방침 본문 단일 출처

ADR-072 / in-app-policy-pages step 5. 본문 정본(`privacyPolicy.json`)에 타입을 입혀 노출하는 상수 모듈. TS 는 JSON 을 **타입 단언**으로 받으므로 컴파일러가 형태를 검증하지 않는다 — 런타임 불변조건을 본 인벤토리가 지킨다. 렌더 결과 ↔ 생성 문서 일치는 §9-A.11 `gen_privacy_docs.mjs` 담당.

- [x] 섹션이 8개다 — 제목 목록을 순서까지 단언 (수집·저장 / 외부 서비스 / 광고 / 분석·추적 / 정확성 고지 / 보호책임자 / 변경 / 문의)
- [x] `광고` 섹션에 `Google LLC` 포함 — 국외이전 고지 회귀 방지 (ADR-077)
- [x] `광고` 섹션에 `IDFA` 와 `광고 ID` 포함 — 수집 항목 고지 회귀 방지
- [x] `lead` 가 구 무수집 문구(`본 앱은 사용자 개인정보를 수집하지 않습니다.`)와 다르고 `광고 SDK` 를 포함한다 — "`수집하지 않습니다.` 로 끝나지 않음" 으로 판정하지 않는다 (정본 lead 도 한정어 뒤에 그 문자열로 끝난다)
- [x] 모든 섹션에 비어 있지 않은 `title` 과 최소 1개 `block`
- [x] `title` 에 섹션 번호(`1.` …)를 하드코딩하지 않는다 — 번호는 렌더 시점에 붙는다
- [x] 모든 block 이 알려진 `kind` 이고 필수 필드를 갖는다 (`paragraph.text` / `list.items` / `email.label`+`email`)
- [x] **본문 어디에도 `페르소나` / `유학생` / `취업자` 문자열이 없다** (ADR-067 회귀 방지 — 이 phase 의 핵심 가드)
- [x] `updatedAt` 이 `YYYY-MM-DD` 형식
- [x] 모든 `email` 블록의 주소가 `operatorEmail` 과 일치 (연락처 이원화 방지)
- [x] `appName` / `lead` 비어 있지 않음, `operatorEmail` 에 `@` 포함

> 저장 항목 서술은 `src/store/*.ts` 의 persist 설정 + `src/lib/{data,currency}.ts` 캐시와 일치해야 한다 (법적 문서). 코드로 강제할 수 없는 부분이라 store 를 추가·제거할 때 본문을 함께 점검한다.

---

### 9.41 `app/privacy.tsx` — 개인정보 처리방침 화면 (`/privacy`)

ADR-071·ADR-072 / in-app-policy-pages step 6. 설정의 "개인정보 처리방침 → GitHub Pages HTML" 외부 링크를 대체하는 앱 내 화면 (배선 교체는 step 7 — 이 시점에는 테스트로만 도달한다). 본문은 §9.40 정본(`PRIVACY_POLICY`)이 단일 출처라 화면은 **렌더만** 한다. `Linking` 은 `@/lib/linking` wrapper 만 mock (§5), `expo-router` 는 `useRouter` 만 mock.

**본문 렌더 (실제 정본 기준):**

- [x] 리드 문단(`privacy-lead`)에 `PRIVACY_POLICY.lead` 가 표시
- [x] 섹션 8개가 `privacy-section-0` … `privacy-section-7` 순서로 렌더
- [x] 제목에 `1.` ~ `8.` 번호가 순서대로 붙는다 — 번호는 정본 `title` 에 없고 화면이 붙인다
- [x] `list` 블록 항목 17개 전량 렌더 + 불릿 마커 17개 (개수 단언)
- [x] `paragraph` 블록도 전문 그대로 렌더
- [x] 본문 텍스트에 `numberOfLines` 미적용 — 법적 고지라 말줄임·"더 보기" 접기 금지
- [x] 헤더 부제에 `마지막 갱신 <updatedAt>` 표시

**이메일 링크 (탭 가능한 유일한 요소):**

- [x] `email` 블록 탭 → `openURL('mailto:<operatorEmail>')` 1회 (`privacy-email-<섹션 인덱스>`, 정본 기준 5·7)
- [x] `accessibilityRole="button"` + `<label> 이메일 보내기` a11y 라벨
- [x] `openURL` reject → `Alert.alert('링크 열기 실패', '이메일 앱을 찾을 수 없습니다.')` (silent fail 금지)

**하드코딩 가드 (ADR-072 — 이 화면의 핵심 단언):**

- [x] `@/lib` 배럴의 `PRIVACY_POLICY` 를 가짜 정본으로 갈아끼우면 리드·섹션 제목·문단·목록·연락처 라벨·`updatedAt` 이 전부 가짜 값을 따라가고, 실제 정본 문장은 화면에서 사라진다
- [x] 가짜 정본의 이메일 주소로 `mailto:` 가 열린다 (주소도 하드코딩 아님)

**네비게이션:**

- [x] TopBar back 탭 → `router.back()` 1회

> mock 기법 주석: jest 는 `jest.mock` 팩토리 결과의 프로퍼티를 **값으로 복사**하므로 getter 로 `PRIVACY_POLICY` 를 교체할 수 없다. 정본의 얕은 복사본 객체 하나를 노출하고 테스트가 `Object.assign` 으로 그 내용을 갈아끼운다 (화면이 렌더 시점에 필드를 읽으므로 반영된다).
>
> 환율 API 주소 등 이메일 외의 본문 문자열은 링크로 만들지 않는다 (사실 명시일 뿐 실행할 동선이 아님 — ADR-071). 화면 이동은 `presentation: 'modal'` 이 아니라 일반 Stack push (ADR-071 결정 3).

---

### 9.42 `src/lib/ads.native.ts` — 광고 SDK 경유 단일 지점

ADR-077 / admob-banner-ads step 1. 컴포넌트·화면은 `react-native-google-mobile-ads` 를 직접 import 하지 않고 이 모듈을 거친다 (ESLint `no-restricted-imports`). SDK 는 §5.1 전역 mock — 테스트도 SDK 를 import 하지 않고 `jest.requireMock` 으로 mock 함수에 접근한다. 타입·`AD_UNIT_IDS`·`resolveAdsMode`·placeholder 판정은 SDK 미참조 `src/lib/adsConfig.ts` 에 두고 native/web 이 공유한다 (본 §와 §9.42-w 가 함께 커버). 파일: `src/lib/__tests__/ads.test.ts` (`../ads` → jest-expo 가 `.native` 로 해석).

**`resolveAdsMode`:**

- [x] env `'1'` → `test` (dev=false 여도)
- [x] env 없음 + dev=true → `test`
- [x] env 없음 + dev=false → `production`
- [x] env `'0'` + dev=false → `production`

**`resolveBannerUnitId`:**

- [x] `test` → `TestIds.ADAPTIVE_BANNER` (ios·android)
- [x] `production` + placeholder (`jest.replaceProperty(AD_UNIT_IDS, …)` 주입, ios·android) → `AdsConfigError` throw + `code === 'ADS_CONFIG'`
- [x] `production` + 실제 형식 (`jest.replaceProperty(AD_UNIT_IDS, …)` 주입) → 그대로 반환

**운영 광고 ID 정합성 (app.json App ID ↔ `AD_UNIT_IDS`):** 샘플 ID 재유입·App ID/광고 단위 혼동을 CI 로 차단 (PR #50 리뷰 제안).

- [x] ios·android — App ID `ca-app-pub-<16>~<10>`, 광고 단위 `ca-app-pub-<16>/<10>` 형식
- [x] ios·android — Google 샘플 퍼블리셔(`3940256099942544`) 아님 + 광고 단위와 App ID 의 퍼블리셔 일치

**`initializeAds`:**

- [x] 호출 순서 `gatherConsent → initialize → getConsentInfo` (`mock.invocationCallOrder`) + `ready` 결과
- [x] `gatherConsent` 를 인자 없이 호출 — 비맞춤형 강제 옵션 없음 (UMP 동의를 SDK 가 직접 읽는다)
- [x] `gatherConsent` reject 여도 `initialize`·`getConsentInfo` 호출 + 결과 `error` 에 담김 + status `ready`
- [x] Error 가 아닌 reject 값 → `Error` 로 감싸 `error` 에 담김
- [x] `initialize` reject → `disabled` + error (`getConsentInfo` 미호출)
- [x] `getConsentInfo` reject → `disabled` + error
- [x] `AdsConfigError` (`__DEV__=false` + placeholder) → SDK 3종 **미호출** + `disabled` + 콘솔 로그 없음 (운영 빌드는 결과 `error` 로만 노출)
- [x] `__DEV__=false` + 실제 단위 ID → SDK 호출 + `ready`
- [x] `privacyOptionsRequirementStatus: 'REQUIRED'` → `privacyOptionsRequired: true`
- [x] 동시 2회 호출 → 같은 Promise + SDK 1회 + 같은 결과 객체 (멱등)
- [x] 완료 후 재호출 → SDK 추가 호출 0 + 캐시 결과 (실패 결과도 캐시 — 재시도 없음)
- [x] `__resetForTesting` 후 재실행 → SDK 재호출
- [x] `__DEV__` 에서 error 있으면 `console.error('[ads] …', error)` 1회 — 재호출 시 추가 로그 없음 / error 없으면 미호출
- [x] `Platform.OS = 'windows'` → `disabled` + `AdsConfigError` + SDK 미호출

**`showPrivacyOptionsForm`:**

- [x] `AdsConsent.showPrivacyOptionsForm` 1회 위임 + `void` resolve (SDK 반환값 버림)
- [x] reject 는 그대로 전파

> `initializeAds` 는 throw 하지 않는다 — 광고 실패는 부팅을 막지 않고 `disabled` + `error` 로 노출한다 (silent fail 아님, ErrorView 없음). `__resetForTesting` 은 배럴(`@/lib`)에서 export 하지 않는다.
>
> 커버리지: `ads.native.ts`·`adsConfig.ts` 100/100/100/100 (`src/lib/**` 임계치 statements 100 / branches 95 / lines 100 / functions 100).

### 9.42-w `src/lib/ads.web.ts` — 웹 빌드 광고 no-op

ADR-077 / admob-banner-ads step 1. 파일: `src/lib/__tests__/ads.web.test.ts`. jest-expo 는 `../ads` 를 `.native` 로 해석하므로 `jest.isolateModules` 안에서 `require('../ads.web')` 로 직접 로드하고, **같은 격리 레지스트리**의 `jest.requireMock('react-native-google-mobile-ads')` 를 함께 꺼낸다 (웹 모듈이 SDK 를 끌어왔다면 같은 인스턴스라 호출이 잡힌다).

- [x] `initializeAds` → `{ status: 'disabled', canRequestAds: false, privacyOptionsRequired: false, error: null }` 즉시 resolve
- [x] `showPrivacyOptionsForm` → no-op resolve
- [x] `resolveAdsMode` 는 native 와 동일 로직
- [x] `resolveBannerUnitId('test', …)` → 문자열 상수 `'ca-app-pub-3940256099942544/2435281174'` (SDK `TestIds` 미참조)
- [x] `resolveBannerUnitId('production', …)` + placeholder (`jest.replaceProperty` 주입) → `code === 'ADS_CONFIG'` (격리 레지스트리라 `instanceof` 대신 `code`·`name`)
- [x] `AD_UNIT_IDS` 는 실제 광고 단위 → `resolveBannerUnitId('production', …)` 가 그대로 반환
- [x] 모든 export 호출 후 SDK mock 함수 6종 (`initialize` + `AdsConsent` 4종 + `BannerAd`) 호출 0회

> `ads.web.ts` 는 `ads.native.ts` 도 SDK 도 import 하지 않는다 — 한쪽이 다른 쪽을 import 하면 웹 번들에 네이티브 모듈이 끌려온다. 커버리지 100/100/100/100.

### 9.43 `src/store/ads.ts` — 광고 초기화 상태 (비영속)

ADR-077 / admob-banner-ads step 2. 파일: `src/store/__tests__/ads.test.ts`. 기존 8개 store 와 달리 persist 미들웨어·AsyncStorage 를 쓰지 않고 `waitForAllStoresHydrated` 에도 참여하지 않는다 (영속 데이터 없음, 광고 초기화는 부팅 비차단). 타입 `AdsStatus`·`AdsInitResult` 는 `@/lib` 에서 재사용. 각 테스트 전 `reset()`.

**기본 동작:**

- [x] 초기 상태 = `INITIAL_STATE` (`{ status: 'idle', canRequestAds: false, privacyOptionsRequired: false }`)
- [x] `begin()` → `status: 'initializing'`, `canRequestAds`·`privacyOptionsRequired` 불변
- [x] `settle({ status: 'ready', canRequestAds: true, privacyOptionsRequired: true, error: null })` → 세 필드 반영
- [x] `settle({ status: 'disabled', …, error: new Error('x') })` → `disabled`, `error` 는 store 에 담기지 않음
- [x] `reset()` → `INITIAL_STATE` 복귀

**비영속:**

- [x] 액션(`begin`·`settle`·`reset`) 호출 후 `AsyncStorage.setItem` mock 호출 0회
- [x] `useAdsStore.persist` 가 `undefined`

> 본 store 는 throw 하지 않는다. 에러 노출은 lib (`initializeAds` 의 `__DEV__` console.error) 책임이고 화면은 `status` 만 본다. 커버리지 100/100/100/100 (`src/store/**` 임계치 100/90/100/100).

### 9.44 `src/components/AdBanner.native.tsx` / `AdBanner.web.tsx` — 하단 배너

ADR-077 / admob-banner-ads step 4. 파일: `src/components/__tests__/AdBanner.test.tsx` (`../AdBanner` → jest-expo 가 `.native` 로 해석, 웹 파일은 `jest.isolateModules` + 경로 직접 require). SDK 는 §5.1 전역 mock — 테스트도 SDK 를 import 하지 않고 `jest.requireMock` 으로 `BannerAd` mock 에 접근한다 (`jest.fn(() => null)`). props 는 `mock.calls` 로 검사하고 `onAdLoaded` / `onAdFailedToLoad` 를 `act()` 안에서 직접 호출해 로드·실패를 시뮬레이션한다. 각 테스트 전 `useAdsStore.getState().reset()`.

**렌더 조건 (모두 `BannerAd` 미호출 확인):**

- [x] `status: 'idle'` (초기) → null
- [x] `status: 'ready'` + `canRequestAds: false` → null
- [x] `status: 'disabled'` → null
- [x] `Platform.OS = 'web'` (`jest.replaceProperty`) → ready + canRequestAds 여도 null

**ready + canRequestAds:**

- [x] `BannerAd` 1회 마운트 + `unitId === TestIds.ADAPTIVE_BANNER` (테스트 환경은 `__DEV__` → test 모드) + `size === 'ANCHORED_ADAPTIVE_BANNER'`
- [x] 로드 전 컨테이너 `h-0 overflow-hidden` → `onAdLoaded()` 후 `h-0` 없음 + `border-t border-line`
- [x] `onAdFailedToLoad(new Error('no fill'))` → 다시 `h-0` + `__DEV__` console.error 1회 (`jest.spyOn`)
- [x] 로드 실패 후에도 `BannerAd` 마운트 유지 (SDK 자동 재시도 보존 — 언마운트 회귀 방지)
- [x] a11y — 컨테이너 `accessibilityLabel="광고"` + `accessibilityRole="none"` (SDK 뷰가 자체 라벨을 가짐)
- [x] `testID` 기본값 `ad-banner` + prop override

**웹 (`AdBanner.web.tsx`):**

- [x] 항상 null + SDK mock 미호출 (네이티브 모듈 미참조)

> 로드 전·실패 시 높이 0 이 계약이다 — placeholder 높이를 예약하지 않는 대신 로드 후 1회 레이아웃 시프트를 수용한다 (ADR-077). 펼친 높이는 SDK 가 기기 폭에 맞춰 계산하므로 컴포넌트에 px 가 없다. 배너를 화면에 배선하는 쪽 테스트는 §9.45 (`Screen.footer`) 와 화면별 기존 §.

---

## 9-A. 자동화 스크립트 (scripts/refresh/_ + scripts/build/_)

ADR-032 / AUTOMATION.md 의 자동화 인프라에 대응하는 테스트 인벤토리. 모든 fetch 는 모킹 (`jest.spyOn(global, 'fetch')`), 시간은 `jest.setSystemTime`, 파일 시스템은 `tmp` 디렉터리 또는 `memfs` 모킹.

### 9-A.0 테스트 환경

```ts
// scripts/refresh/__tests__/setup.ts
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-04-28T00:00:00+09:00'));
  // tmp data dir 생성 + 시드 city 파일 복사
  process.env.DATA_DIR = path.join(os.tmpdir(), `test-${Date.now()}`);
  fs.cpSync('src/__fixtures__/cities', `${process.env.DATA_DIR}/cities`, { recursive: true });
});
afterEach(() => {
  fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
  jest.useRealTimers();
  jest.restoreAllMocks();
});
```

### 9-A.1 `scripts/refresh/_common.mjs` 공통 헬퍼

#### `getCityPath(id): string`

- [x] 정상 id: 경로 반환
- [x] 빈 문자열: throws `InvalidCityIdError`
- [x] 숫자로 시작: throws
- [x] 대문자 포함: throws
- [x] 특수문자 포함: throws
- [x] path traversal (..): throws
- [x] 하이픈 허용: 정상

#### `fetchWithRetry(url, opts?)`

- [x] 첫 시도 성공: response 반환, 재시도 없음
- [x] 5xx 후 성공: 재시도 후 반환 (PR #20 review round 18)
- [x] 5xx 응답: 재시도 트리거 (PR #20 review round 18)
- [x] 429 (rate limit): 5xx 와 동일하게 재시도 (PR #20 review round 18)
- [x] 네트워크 에러 모두 실패: maxRetries+1 회 호출 후 throws `FetchRetryExhaustedError` (PR #20 review round 18)
- [x] 네트워크 에러의 `cause.code` (`UND_ERR_CONNECT_TIMEOUT` 등) 를 문구에 붙임 — `cause.message`(접속 IP)·URL 키는 안 나옴, cause 없으면 종전 문구 (ADR-118)
- [x] 4xx 응답: 재시도 없이 즉시 throw
- [x] 사용자 정의 retry 횟수 (`opts.maxRetries=0`) 적용
- [x] method/headers/body 옵션 forward (POST API 지원)
- [ ] timeout 30s 초과: throws `FetchTimeoutError` (실 타이머 의존, manual)
- [ ] backoff 1s/2s/4s 정밀 측정 (실 타이머 의존, manual)
- [ ] AbortSignal 전달 시 취소 가능 (manual)

#### `redactSecretsInBody(body)`

- [x] `registrationkey` 마스킹 (us_bls POST body 패턴)
- [x] `apiKey` / `apikey` / `api_key` 모두 마스킹 (case insensitive)
- [x] `appId` / `token` / `serviceKey` 등 다른 fetcher 키 패턴
- [x] 민감하지 않은 키 (`seriesid`, `startyear` 등) 는 유지

#### `redactErrorMessage(message)` — URL + body 자동 마스킹

- [x] 에러 메시지의 URL secret 마스킹 (undici 가 throw 한 message 의 URL 보호)
- [x] 에러 메시지에 박힌 JSON body secret 도 자동 마스킹 (us_bls registrationkey 등 — 미래 회귀 차단)
- [x] URL + body 가 동시에 박혀 있어도 양쪽 모두 마스킹
- [x] 민감하지 않은 메시지는 변형 X

#### `readCity(id): Promise<CityCostData>`

- [x] 정상 파일: 파싱 + 반환
- [x] 파일 부재: throws `CityNotFoundError`
- [x] 깨진 JSON: throws `CityParseError`
- [x] 스키마 위반: throws `CitySchemaError`
- [x] 경로 traversal 시도 (`../../etc/passwd`): throws `InvalidCityIdError`

#### `writeCity(id, data, source | source[]): Promise<void>`

- [x] 새 파일 작성
- [x] 기존 파일 덮어쓰기
- [x] `lastUpdated` 자동 갱신 (현재 시각)
- [x] `sources[]` 에 (category, name, url, accessedAt) 추가 (기존 유지)
- [x] 같은 source 가 이미 있으면 accessedAt 만 갱신
- [x] source 에 `accessedAt` 이 있으면 실행 날짜 대신 그 날짜를 쓴다 — 정적 값 근거 문서의 확인일 고정 (ADR-111)
- [x] sources 배열 — 한 호출로 여러 카테고리 누적 (vn_gso·ae_fcsc 연쇄 호출 회귀 차단)
- [x] `legacyNames`: 같은 category 의 구 이름 항목 제거 + 새 이름 append (ADR-070)
- [x] `legacyNames`: 다른 category 이거나 목록에 없는 이름은 무변경
- [x] `legacyNames`: 2회 연속 실행해도 결과 동일 (멱등)
- [x] `legacyNames` 미지정: 기존 upsert 동작 불변 (구 이름 잔존)
- [x] `legacyNames` 는 데이터에 기록되지 않음 (category/name/url/accessedAt 4필드만)
- [x] 스키마 위반 데이터 입력 시 throws (write 실패)
- [ ] atomic write (임시 파일 → rename) — 부분 쓰기 방지 (구현 완료, 테스트는 파일시스템 검증 어려움)
- [x] 디렉터리 부재 시 자동 생성

#### `hasLegacySourceName(sources, source): boolean` (ADR-070)

- [x] 같은 category 에 구 이름 항목이 있으면 true
- [x] 이미 새 이름으로 이전됐으면 false (멱등 — 재실행 시 write 안 함)
- [x] category 가 다르면 false
- [x] `legacyNames` 미지정 / `sources` undefined → false

#### `isTotalFailure(result): boolean` (ADR-078)

"대상 전부 실패" 판정 — `_run.mjs` 가 종료 코드를 가르는 데 쓰는 순수 함수. `_run.mjs` 는 top-level await CLI 라 jest 로 import 할 수 없어 판정 로직만 `_common.mjs` 로 분리했다.

- [x] 갱신 0 + 에러 3건 → `true` (ca_cmhc 벡터 결함의 실제 형태)
- [x] 갱신 0 + 에러 0건 → `false` (평상시 무변동 — 실패로 보면 refresh cron 이 전부 빨간불)
- [x] 갱신 2 + 에러 1건 → `false` (부분 실패는 기존 정책대로 exit 0)
- [x] 갱신 0 + 에러 1건 → `true` (경계)
- [x] 갱신 0 + 에러 0 + **경고 3건** → `false` (2026-09-21 `ca_statcan` 실패가 경고로 옮겨진 뒤의 모습 — ADR-079)
- [x] 갱신 0 + 에러 1 + **경고 2건** → `true` (경고가 진짜 실패를 가리지 않음 — ADR-079)
- [x] `warnings` 필드 없음 (미이전 fetcher 의 기존 형태) → 기존 결과와 동일 (선택 필드 회귀 차단 — ADR-079)
- [x] `undefined` / `null` / `{}` / `cities`·`errors` 가 배열이 아닌 값 → `false` (판정 불가를 실패로 단정하지 않음)

#### `classifyChange(oldVal, newVal)` (in `_outlier.mjs`)

- [x] `(null, null)` → `'commit'`
- [x] `(null, 100)` → `'new'` (신규 항목)
- [x] `(100, null)` → `'pr-removed'` (제거)
- [x] `(100, 100)` → `'commit'` (변동 0)
- [x] `(100, 104)` → `'commit'` (4% 변동)
- [x] `(100, 104.99)` → `'commit'` (4.99%)
- [x] `(100, 105)` → `'pr-update'` (정확히 5%)
- [x] `(100, 105.01)` → `'pr-update'`
- [x] `(100, 129.99)` → `'pr-update'` (29.99%)
- [x] `(100, 130)` → `'pr-outlier'` (정확히 30%)
- [x] `(100, 130.01)` → `'pr-outlier'`
- [x] `(100, 200)` → `'pr-outlier'` (100% 변동)
- [x] `(100, 0)` → `'pr-outlier'` (0 으로 변동, 100%)
- [x] `(100, 96)` → `'commit'` (-4%)
- [x] `(100, 95)` → `'pr-update'` (-5%)
- [x] `(100, 70)` → `'pr-outlier'` (-30%)
- [x] `(0, 100)` → `'new'` (0 도 null 처럼 처리할지 정책 명시: **0 은 정상 값, new 아님**, division by zero 회피)
- [x] `(0, 0)` → `'commit'`
- [x] 음수 입력 → throws (cost 데이터에 음수 미허용)
- [x] `NaN` 입력 → throws

#### `iterNumericFields(oldData, newData)` (in `_outlier.mjs`)

- [x] `rent.censusMedian` 추적하지 않음 — cross-validation 보조 필드 (PR #20 review round 8)
- [x] `rent.deposit`, `tax.*` 추적하지 않음 — fetcher 가 채우지 않거나 변동 알림이 의미 없는 필드

#### `_cities.mjs` `OVERSEAS_CITY_CONFIGS` (PR #20 review round 10)

- [x] 27개 해외 도시 (서울 제외) — id / name / country / currency / region 필수 필드
- [x] 댈러스·오스틴 — 미국·USD·`na`, 한글 이름 "댈러스"(외교부 표기)·"오스틴" (ADR-111)
- [x] 시카고 — 미국·USD·`na`, 한글 이름 "시카고" (ADR-113)
- [x] 캘거리 — 캐나다·CAD·`na`, 애틀랜타 — 미국·USD·`na` (ADR-116)
- [x] 워싱턴 DC(`dc`, 한글 이름 "워싱턴 DC")·샌디에이고(`sandiego`) — 미국·USD·`na` (ADR-120)
- [x] visas.mjs / universities.mjs 의 `CITY_CONFIGS` 가 본 모듈과 동일 reference (단일 출처 회귀 차단)
- [x] 서울(seoul) 비포함 — 본 모듈은 해외 도시 전용

#### `diffCities(oldData, newData): ChangeRecord[]` (in `_diff.mjs`)

- [x] 변경 없음: 빈 배열
- [x] 단일 필드 변경: 1 record
- [x] 다중 필드 변경: 다 record (각 필드별)
- [x] 신규 필드 (oldData 에 없음): record with oldValue=null
- [x] 제거된 필드: record with newValue=null
- [x] 중첩 필드 (`food.groceries.milk1L`): dot-path 로 표현
- [x] 배열 변경 (`tuition[]`): 각 원소별 record
- [x] 메타 필드 (`lastUpdated`, `sources`): 변경 추적 제외 (값만)

#### `loadFixture(name)`, `mockFetch(spec)` 등 테스트 헬퍼

- [ ] 가용성·일관성 self-test (후속 step 에서 구현)

### 9-A.2 출처별 fetch 스크립트 — 표준 패턴

각 `scripts/refresh/<source>.mjs` 에 공통 적용. 32개 스크립트 × 아래 항목 = ~250 케이스.

#### 표준 케이스 (모든 스크립트)

- [ ] **표준 인터페이스**: `default export async function refresh(): Promise<RefreshResult>`
- [ ] **정상 fetch + transform**: API 응답 fixture → 우리 스키마로 변환 후 cities 파일 갱신
- [ ] **반환 객체**: `{ source, cities[], fields[], changes[], errors[], warnings?[] }` 정확 — `warnings` 는 선택 필드이고, 결과값이 유효한 경고는 `errors` 가 아니라 `warnings` 에 들어간다 (ADR-079 분류 규칙)
- [ ] **변동 없음** (oldVal === newVal): changes 배열 비어 있음
- [ ] **변동 있음**: changes 에 `{ cityId, field, oldValue, newValue, pctChange }` 정확
- [ ] **HTTP 4xx**: 재시도 없이 errors 에 추가, 다른 도시는 계속
- [ ] **HTTP 5xx**: retry 후 실패시 errors 에 추가
- [ ] **응답 빈 body**: errors 에 추가 + log
- [ ] **응답 비-JSON (HTML)**: errors 에 추가
- [ ] **응답 shape 변경** (필드 누락): errors 에 추가, 다른 도시 영향 없음
- [ ] **부분 도시 누락** (API 응답에서 일부 도시 결측): 결측 도시 errors, 나머지 정상
- [ ] **API 키 부재** (env 변수 미설정): throws `MissingApiKeyError` (해당 source 만 실패, 워크플로우는 계속)
- [ ] **timeout**: errors 에 추가
- [ ] **네트워크 차단**: 동일

### 9-A.3 출처별 — 한국 (4 scripts)

#### `kr_molit.mjs` (국토부 실거래가)

- [x] 정상 응답: 서울 25개 자치구 평균 → share/studio/oneBed/twoBed 매핑
- [x] 매물 면적 기반 카테고리 매핑 정확 (10㎡ 이하 = share, 11~30㎡ = studio 등)
- [x] 응답에 매물 0건 (공개 지연): warnings + 기존값 유지, errors 는 비어 있음 · reason 에 `WARN:` 접두어 없음 (ADR-079)
- [x] 자치구별 데이터 일부 결측: 가용 자치구 평균
- [x] XML 응답 파싱 (공공데이터포털 기술문서 응답 예제 형식 — 정상 resultCode `000`/`OK`)
- [x] deposit·monthlyRent 만원 단위 → 원 환산, 월세 0 (전세) 제외, 보증금 0 은 포함, 보증금 태그 누락 item 제외
- [x] 환산 월세 = 월세 + 보증금 × `DEPOSIT_CONVERSION_RATE`(4.6%, ADR-087) ÷ 12 — 구간 메디안은 환산 월세로 계산
- [x] 보증금이 큰 반전세가 섞임: 월세만의 메디안이 아니라 환산 월세 메디안 (재현 테스트)
- [x] share 월세 계약 3건 (2026-10 실제 응답 규모): share 는 기존 값 유지 + warnings (구간·표본 수), 나머지 구간만 갱신 (재현 테스트, ADR-088)
- [x] 구간별 `MIN_SAMPLE_SIZE`(30) - 1 건: 네 구간 각각 그 구간만 기존 값 유지 + warnings — 네 구간 같은 기준
- [x] seoul.json 없음 + share 표본 부족: share 는 시드 placeholder `null` 유지 (값을 만들지 않음), 나머지 구간만 채워 write
- [x] 네 구간 모두 `MIN_SAMPLE_SIZE` 미만: 파일 미갱신 + 구간별 warnings 4건, errors 없음 → `isTotalFailure` false (exit 0)
- [x] 네 구간 모두 정확히 `MIN_SAMPLE_SIZE` 건: 전부 갱신, warnings 없음 (경계값)
- [x] totalCount 가 numOfRows(1000) 초과: pageNo 를 올려 다음 페이지까지 집계
- [x] 정상 응답에 totalCount 누락: 잘림 여부를 알 수 없으므로 errors (silent fail 금지)
- [x] 결과 코드 03 (No Data): errors 아님 — 매물 0건과 같이 warnings
- [x] '자료 없음' 경고는 25개 구가 모두 정상 응답일 때만 — 문구에 조회 달(전월)·구 수 (`No rental data for 202611 in all 25 districts …`). 전세만 있는 응답도 형식 변경이 아니라 자료 없음 (ADR-118)
- [x] 오류 난 구가 있으면 '자료 없음' 경고 없이 errors 만: 25개 구 연결 실패 (2026-12-23 run 51214147710 재현, fake timers 로 재시도 대기 통과)·1개 구 HTTP 400 + 나머지 03·전 구 HTTP 4xx → `isTotalFailure` true (ADR-118)
- [x] 정상 응답(000·totalCount>0)인데 `excluUseAr`·`deposit`·`monthlyRent` 를 갖춘 item 이 없음 (태그 이름 변경): 구마다 errors (형식 변경 의심), warnings 없음 → exit 1. `hasItemsWithoutRequiredTags` 단위 테스트 — 태그를 갖춘 item 이 하나라도 있으면 false (ADR-118)
- [x] API 키 미등록·만료 (200 with resultCode 30·31 in body): errors

#### `kr_kca.mjs` (한국소비자원 참가격)

- [x] 요청 주소: `B551919/ProductPriceInfoService` (판매점 목록 `getStoreInfoSvc.do`, 가격 `getProductPriceInfoSvc`) + `serviceKey`·`goodInspectDay`·`goodId` (ADR-090)
- [x] XML 응답 파싱 (실제 응답 형식 — content-type `text/html`, 레코드 태그 `iros.openapi.service.vo.*`), resultCode `00`/`01` 추출
- [x] 판매점 필터: 서울(`020100000`) + 대형마트(`LM`) 만 — 서울 슈퍼마켓·인천 대형마트 판매가 제외
- [x] 조사일: 가장 최근 금요일부터 1주씩 (금요일 당일·월·연 경계), 직전 금요일이 빈 결과면 그 전 금요일. 필드별 첫 상품을 차례로 시도 — 첫 상품(224) 단종에도 조사일을 찾고 우유는 남은 상품으로
- [x] 5개 필드 (apple1kg — 신선 과일 상품 없음, eggs12·chicken1kg — 브랜드·특수 상품뿐이라 대표성 없음, 셋 다 제외) = 대표 상품 (판매가 ÷ 용량) 메디안 × 기준 용량, 상품 ID 중복 없음, 계란·닭고기 상품은 요청하지 않음
- [x] 기존 파일: groceries 만 병합 저장, apple1kg·eggs12·chicken1kg·restaurantMeal·cafe 는 기존 값 유지
- [x] 최근 4주 조사일 모두 빈 결과·서울 대형마트 없음·resultCode 오류(다시 요청하지 않음)·HTTP 4xx: errors (본문 코드·메시지, 키 미노출)
- [x] 잘린 응답 (resultCode 앞에서 끊김)·본문 읽기 중 연결 끊김: 다시 요청해 정상 갱신. 3번 모두 실패: errors (본문 길이·앞부분·끝부분 — 짧은 본문은 전체, 또는 끊김 원인)
- [x] 필수 필드(milk1L·rice1kg·bread) 판매가 없음: errors + 나머지 필드 갱신 / 비필수 필드: warnings + 기존 값 유지 / 상품 1개 요청 실패: 그 상품만 빠지고 warnings
- [x] seoul.json 없음: write 차단 + errors (eggs12·chicken1kg·apple1kg 를 채울 수 없어 0 placeholder 가 남으므로)

#### `kr_kosis.mjs` (통계청 외식·교통 CPI)

- [x] 외식 CPI 추출 → restaurantMeal 변환 (정적 보정계수 적용)
- [x] 카페·음료 CPI → cafe 변환
- [x] CPI 시계열 응답: 최신 월 사용
- [x] 요청: `DT_1M25112` · `objL1=T11` (서울) · `objL2=F01+F01K01134` (외식·커피(외식)) · `itmId=T` — 2026-12-22 실제 응답으로 확인 (ADR-115, 옛 `DT_1J22112` 는 삭제)
- [x] 실제 응답 행 형태: 품목 코드는 `C2` (`ITM_ID` 는 항목 `T`), 품목 이름은 `C2_NM`, 단위는 `ITM_NM` `소비자물가지수(2025＝100)` 의 괄호 속 기준년도 (전각 `＝` 정규화, `UNIT_NM` 은 보지 않음 — 새 표에 없다), `C2` 없는 행 무시
- [x] 최신 월 지수 × 2025 기준 가격(11,223·6,091) — 2026-11 서울 외식 103.47 → 11,600 · 커피(외식) 101.1 → 6,200. 새 표의 서울 2020 연평균(80.192·90.299)을 넣으면 옛 기준 가격 9,000·5,500
- [x] 단위가 2025=100 이 아니면 (옛 2020=100 표 형식 포함): errors + 갱신 없음
- [x] 품목 이름(`C2_NM`)이 외식·커피(외식)가 아니거나 없으면 (예: `F01K01133` 쌀국수처럼 코드가 다른 품목을 가리킴): errors + 두 값 모두 갱신 없음 (ADR-115)
- [x] 최신 월이 `MAX_LAG_MONTHS`(3)개월보다 오래되면 (표 갱신 중단 의심): 값은 갱신 + warnings. `monthsBehind` 연 경계
- [x] 키는 `KOSIS_API_KEY` (공공데이터포털 키 아님), 없으면 MissingApiKeyError — 워크플로는 skip + 경고 (integration.test.ts)
- [x] content-type `text/html` 인 JSON 본문 파싱 (실제 응답 형식)
- [x] 인증 오류 실제 응답 (200 + `{"err":"11","errMsg":"유효하지 않은 인증KEY입니다."}`): errors 에 err·errMsg
- [x] 비-JSON 응답: errors 에 형식 오류 + 본문 앞부분

#### `kr_seoul_metro.mjs` (서울교통공사)

- [x] 정기권·1회권·택시 기본요금 fetch
- [x] HTML 페이지 fetch + parse (table 또는 JSON-LD)
- [x] 페이지 구조 변경 (selector 실패)·fetch 실패·HTTP 4xx: warnings + 정적값 유지, errors 는 비어 있음 (ADR-079)

### 9-A.4 출처별 — 캐나다 (6 scripts)

#### `ca_cmhc.mjs`

- [x] StatCan WDS API 응답 파싱 (CMHC 데이터 활용)
- [x] Vancouver/Toronto/Montreal/Calgary CMA 평균 임대료 추출
- [x] 캘거리 = CMA 벡터 v3824422·v3824610·v3824798, 캘거리만 대상 refresh → 2026 조사값 1367·1576·1923, share 889, 요청 벡터는 캘거리 3개뿐 (ADR-116)
- [x] # bedrooms 별 매핑 (Bachelor → studio, 1BR → oneBed, 2BR → twoBed, share → studio × 0.65 추정)
- [x] 4개 도시 동시 갱신 지원
- [x] `SOURCE.name` / `SOURCE.url` 이 StatCan 표 34-10-0133-01 인용 형식과 정확 일치 (ADR-076)
- [x] `SOURCE.url` 이 `cmhc-schl.gc.ca` 미포함 (상업 파생물 금지 포털 약관 회피) + `SOURCE.name` 에 `ADR-` 미포함
- [x] `SOURCE.legacyNames` 에 구 출처명 포함 (데이터 중복 방지)
- [x] 값 변동 0 + 구 출처명 잔존: 이름·URL 만 이전 후 재실행은 no-op (ADR-070, ADR-076)
- [x] `CITY_CONFIGS` 벡터 12개가 표 34-10-0133-01 `Apartment 6+` 벡터와 정확 일치 (ADR-078)
- [x] 폐기 벡터 접두사 `v1114266` (ARCHIVED 노동생산성 표) 이 `CITY_CONFIGS` 에 부재 — 회귀 차단
- [x] 벡터 12개 전부 고유 — 도시·unit 간 중복 매핑 없음

#### `ca_statcan.mjs` (StatCan WDS API — 표 18-10-0245 월별 평균 소매가, ADR-098)

- [x] `toAppPrice`: 환산 없는 품목은 그대로, 쌀 2kg ÷ 2, 식빵 675g × 500/675, 양파 1.36kg ÷ 1.36 — 소수 둘째 자리
- [x] `toAppPrice`: 정확히 반에 걸리는 값은 올린다 (8.89 → 4.45, 9.01 → 4.51, 10.67 → 5.34). 부동소수로 바로 계산하면 내려가는 9.29 ÷ 2 도 4.65
- [x] `parseAveragePrices`: 2026-10 실제 값 → 네 도시 28개 기대값 (fixture 는 실제 응답 형식, vector ID 오름차순 — 앨버타 값은 2026-12-23 응답, ADR-116)
- [x] `parseAveragePrices`: 응답 순서·data point 순서와 무관 — vector ID 로 맞추고 `refPer` 가 가장 늦은 달을 쓴다
- [x] `parseAveragePrices`: 최신 달 값이 비어 있으면 직전 유효한 달 값 + problems 에 연월 기록 (ADR-097 방식)
- [x] `parseAveragePrices`: 유효한 값이 없는 시리즈 / 응답에 없는 vector / `status` 가 SUCCESS 가 아닌 항목 / 범위 밖 값 → 그 필드만 빠지고 problems
- [x] `parseAveragePrices`: 배열이 아닌 응답 → throw
- [x] `AVERAGE_PRICE_VECTORS`: 도시마다 7개 품목, 28개 고유, `getSeriesInfoFromVector` 확인값과 정확 일치 (앨버타 7개는 `getSeriesInfoFromCubePidCoord` 로 지역·품목명 확인, ADR-116)
- [x] `CITY_CONFIGS`: 밴쿠버 = British Columbia, 토론토 = Ontario, 몬트리올 = Quebec, 캘거리 = Alberta (ADR-116)
- [x] `STATIC_PRICES`: 캘거리 라면·외식·카페 = 토론토 정적 추정치 1.4·21·5.8 (ADR-116)
- [x] `SOURCE`: 표 이름·주 평균·정적 추정치 항목 표기, 내부 참조(`ADR-`) 없음, 구 이름 3개 `legacyNames` 등록
- [x] refresh: POST 1회로 대상 도시 vector 28개 요청 (`latestN: 3`)
- [x] refresh: 7개 품목은 StatCan 값, 라면·외식·카페는 정적 추정치 (changes 에 없음), 식품 출처는 표 이름 하나만 남음
- [x] refresh: 같은 응답으로 재실행 → no-op / 도시 파일 없음 → seed 에서 생성 / `dryRun` → 파일 미갱신
- [x] refresh: `useStatic` → StatCan 미호출, 기존 값 유지
- [x] refresh: 조회 실패 (네트워크·HTTP 409) → 기존 값 유지 + warnings 1건, errors 는 비어 있고 `isTotalFailure` false — 2026-09-21 Refresh Prices exit 1 회귀 차단 (ADR-079)
- [x] refresh: 조회 실패 + 도시 파일 없음 → 정적 추정치로 생성, 출처는 `SOURCE_STATIC`
- [x] refresh: 한 품목만 못 받음 → 그 품목은 기존 값 유지, 나머지 갱신 + warnings 1건
- [x] refresh: 값 변동 0 + 구 출처명 잔존 → 이름만 이전 후 재실행은 no-op (ADR-070)
- [x] refresh: 모르는 도시 → errors

#### `ca_translink.mjs`, `ca_ttc.mjs`, `ca_stm.mjs`

- [x] 각 공식 fare page HTML fetch + parse
- [x] 1-zone monthly pass / single ride / taxi 추출
- [x] 페이지 구조 변경 시 정적 fallback (graceful fail)
- [x] fetch 실패: 정적 fallback + warnings, errors 는 비어 있음 (ADR-079)
- [x] `ca_ttc`: 지금 페이지 구조 픽스처 → PRESTO 성인 1회 3.30, 월 상한 47 × 3.30 = 155.10 (현금가 3.35·12개월 정기권 143 미사용, ADR-099)
- [x] `ca_ttc`: 상한 횟수·1회 요금이 바뀌면 `monthlyPass` 가 따라감 (40회 → 132), 상한 문구 숫자가 서로 다르면 미정
- [x] `ca_ttc`: 파싱 실패·한쪽만 읽음 → 두 필드 모두 정적 값 + warnings
- [x] `ca_stm`: ARTM 요금표 픽스처 → "1-trip / Monthly, All Modes A" 일반 요금 3.75·110 (AB 행·할인 칸 미사용, ADR-099)
- [x] `ca_stm`: 일반 요금 칸이 금액이 아니면 옆 칸으로 넘어가지 않음, 파싱 실패 → 정적 값 + warnings
- [x] `ca_stm`: 출처명 STM → ARTM 이전 (`legacyNames`, 교통 출처 중복 없음)
- [x] `ca_translink`: 요금 페이지(`pricing-and-fare-zones`) 구조 픽스처 → "Stored Value Adult Fares"·"Adult Monthly Pass" 1-Zone 2.85·117.20 (현금 3.50·할인 2.30·2-Zone·할인 정기권 미사용, ADR-117)
- [x] `ca_translink`: HTML 주석 속 값 미사용, 카드 제목이 없으면 다른 카드로 넘어가지 않음, 받는 주소는 요금 페이지
- [x] `ca_translink`: 금액 없는 안내 허브 페이지·빈 본문 → 정적 값 + warnings, 한쪽만 읽음 → 읽은 값 + warnings
- [x] `STATIC_FARES`: 토론토 155.1·3.3·4.75, 몬트리올 110·3.75·3.85, 밴쿠버 117.2·2.85·3.95

#### `ca_calgary_transit.mjs` (ADR-116)

- [x] `parseFareHtml`: 제목이 정확히 "Fares"·"Passes" 인 표의 `Cash Fares`·`Monthly Pass` 열, 첫 칸이 "Adult" 인 행 → 지금 요금 4.00·126.00 — 기울임 예고 금액(2027-01-01 인상 4.15·131)은 읽지 않는다
- [x] `parseFareHtml`: 인상 뒤 페이지(예고 문구 없음)면 새 금액 4.15·131.00, 예고 문구가 기울임 글씨가 아니어도 괄호 안 "effective" 금액은 읽지 않는다
- [x] `parseFareHtml`: Youth·회수권·Day Pass·Special 표 금액으로 대신하지 않음, 표 제목·열 머리말이 다르면 미정, 칸에 금액이 둘 이상 남으면 미정
- [x] `parseFareHtml`: 같은 칸이 다른 금액으로 두 번이면 미정·같은 금액이면 읽음, 못 읽는 칸·범위 밖(1–10·30–300)·주석 처리된 표·빈 HTML
- [x] 정적 값 4.00·126.00·택시 4.50(시 미터 요금 안내의 첫 120m 최대 규정요금) + 교통 출처 = Calgary Transit 요금 페이지 + 택시 근거(`calgary.ca`, 접속일 고정)
- [x] refresh: `useStatic` 은 fetch 없음 / 페이지 값으로 갱신·warnings 없음 / 인상 뒤 페이지면 changes / 한 필드만 못 읽으면 그 필드만 정적 값 + warnings / fetch 실패는 정적 값 + warnings, errors 비어 있음 / `dryRun` / 새 도시 파일 생성 / 값이 그대로면 no-op

### 9-A.5 출처별 — 미국 (4 scripts)

#### `us_hud.mjs`

- [x] 출처명에 내부 참조(`ADR-`) 없음 + 구 이름 `legacyNames` 등록
- [x] HUD FMR API 응답 파싱 (`parseHudResponse`) — fixture 는 실제 응답 형식 (FY2027, 값은 숫자)
- [x] HMFA entityId 매핑 (NYC, LA, SF, Seattle, Boston — `listMetroAreas` 확인값, MSA 코드는 404, ADR-086)
- [x] 댈러스 = Dallas HMFA `METRO19100M19100`(포트워스 `METRO19100MM2800` 제외), 오스틴 = MSA `METRO12420M12420` (ADR-111)
- [x] 댈러스(Small Area FMR)·오스틴(일반) 실제 응답 fixture (FY2027, 2026-12-17 진단 실행) → 지역 전체 값, share = studio × 0.65 (ADR-111)
- [x] 시카고 = Chicago-Joliet-Naperville HMFA `METRO16980M16980`, Small Area FMR 응답의 "MSA level" 행(브랜치 refresh-rent 실행 50945416339 의 API 응답 값 1678·1780·2011) → share 1091 (ADR-113)
- [x] 애틀랜타 = Atlanta-Sandy Springs-Roswell HMFA `METRO12060M12060` — 같은 MSA 의 외곽 5개 카운티 FMR 지역(Butts·Haralson·Lumpkin·Meriwether·Morgan) 제외. 브랜치 refresh-rent 실행 51214147710 의 API 응답 값 1554·1619·1762 → share 1010 (ADR-116)
- [x] 워싱턴 DC = HMFA `METRO47900M47900` — 같은 MSA 의 외곽 4개 FMR 지역(Jefferson WV·Warren VA·Culpeper VA·Rappahannock VA) 제외, 샌디에이고 = MSA `METRO41740M41740` (HUD ArcGIS FMR 레이어로 확인, ADR-120)
- [x] Small Area FMR 지역 (LA·시애틀): `basicdata` 배열에서 `zip_code: "MSA level"` 행 사용 — 순서 무관, 행 없으면 null (ADR-086)
- [x] # bedrooms 매핑 (Efficiency → studio, One-Bedroom → oneBed, Two-Bedroom → twoBed)
- [x] share = studio × 0.65 추정 (ADR-059)
- [x] `mapToRent` 변환
- [x] `CITY_CONFIGS` 11개 도시 정의
- [x] `SOURCE` 정의 (HUD Fair Market Rents)
- [x] `refresh` 함수: dryRun, cities 옵션
- [x] RefreshResult 반환 구조
- [x] `US_HUD_API_KEY` 환경변수 필수 — 없으면 fetch 전에 MissingApiKeyError (ADR-085)
- [x] `Authorization: Bearer <US_HUD_API_KEY>` 헤더 전송 (ADR-085)
- [x] HTTP 401: 재시도 없이 errors 기록, 에러 메시지에 토큰 미노출

#### `us_census.mjs`

- [x] ACS B25064 (median rent) fetch
- [x] 11-city CBSA 코드 매핑 (35620, 31080, 41860, 42660, 14460, 19100, 12420, 16980, 12060, 47900, 41740 — 댈러스 19100 은 포트워스 포함 ADR-111, 시카고 16980 은 인디애나 포함 ADR-113, 애틀랜타 12060 은 HUD 가 나눈 외곽 5개 카운티 포함 ADR-116, 워싱턴 DC 47900 은 HUD 가 나눈 외곽 4개 FMR 지역 포함 ADR-120)
- [x] 오스틴 실제 응답 (ACS 2024) → censusMedian 1726 (ADR-111)
- [x] `parseCensusResponse` 파싱
- [x] `US_CENSUS_API_KEY` 환경변수 필수 (MissingApiKeyError)
- [x] censusMedian 필드로 교차 검증용 저장
- [x] ACS_YEAR 상수 — fetch URL 의 연도가 미래 연도가 아님 (운영 정책 회귀, PR #20 review round 8)
- [x] ACS_YEAR stale 점검 — 다음 연도(`ACS_YEAR + 1`) 변수 메타데이터 200(공개됨): errors 기록, 갱신 0 이면 전부 실패
- [x] ACS_YEAR stale 점검 — 404(미공개): errors·warnings 없음, 확인 대상 연도 = 데이터 조회 연도 + 1
- [x] ACS_YEAR stale 점검 — 5xx 등 확인 불가: warnings 만, 전부 실패 아님 (ADR-079)

#### `us_bls.mjs`

- [x] 출처명에 내부 참조(`ADR-`) 없음 + 구 이름 `legacyNames` 등록
- [x] `US_BLS_API_KEY` 환경변수 필수 (또는 useStatic=true)
- [x] Series ID 별 fetch (milk, eggs, bread, chicken)
- [x] `BLS_SERIES` — 닭가슴살 `FF1101`, 달걀(두 지역)·Northeast 우유는 미국 전체 평균 `APU0000…` (ADR-096)
- [x] `mapToGroceries` 우유 1 gallon(3.7854L) → 1L 환산 — ½ gallon 으로 나누면 실패 (ADR-096)
- [x] `mapToGroceries` 2026-10 BLS 실제 값 → 5개 도시 milk·eggs·chicken·bread 기대값 (ADR-096 검증 표)
- [x] `mapToGroceries` 2026-11 South 실제 값 → 댈러스·오스틴 기대값 — 두 도시 차이는 보정계수뿐 (ADR-111)
- [x] `mapToGroceries` 2026-11 실제 값 → 시카고 기대값 (우유·달걀·식빵 미국 전체, 닭가슴살 Midwest, × 1.04) (ADR-113)
- [x] `mapToGroceries` 2026-11 South 실제 값 → 애틀랜타 기대값 1.04·2.38·8.64·1.77 (텍사스와 같은 시리즈 × 1.00), 정적 품목은 시애틀(1.00)과 같다 (ADR-116)
- [x] `mapToGroceries` BLS 실제 값 → 워싱턴 DC(South × 1.09)·샌디에이고(West × 1.12) 기대값 — South 는 2026-11, West 우유는 마지막 유효 달 2026-10 (ADR-120)
- [x] `validateBlsValues` West 닭가슴살 실제 값(4.739·5.324 USD/lb) 통과, 우유 ½ gallon 단위 값(2.2)은 invalid (ADR-096)
- [x] Region 별 데이터 (Northeast, Midwest, South, West — BLS_SERIES). South 는 달걀·우유도 권역 시리즈 `APU0300…` (ADR-111). Midwest 는 닭가슴살만 `APU0200FF1101`, 우유·달걀·식빵은 미국 전체 — Midwest 식빵은 2026-05 뒤로 끊겼다 (ADR-113)
- [x] 도시별 보정계수 ADR-059 (NYC=1.15, SF=1.25, LA=1.05, Seattle=1.00, Boston=1.10)
- [x] 텍사스 보정계수 = BEA 2024 대도시 RPP ÷ 100 반올림 (Dallas=1.03, Austin=0.98, ADR-111)
- [x] 시카고 보정계수 = 같은 규칙 (BEA 2024 RPP 103.505 → Chicago=1.04, ADR-113)
- [x] 애틀랜타 = South 권역, 보정계수 = 같은 규칙 (BEA 2024 RPP 100.047 → Atlanta=1.00, ADR-116)
- [x] 워싱턴 DC = South 권역(BEA 2024 RPP 108.811 → 1.09), 샌디에이고 = West 권역(111.998 → 1.12) — 같은 규칙 (ADR-120)
- [x] `parseBlsResponse` 응답 파싱
- [x] `parseBlsResponse` 최신 달에 값이 있으면 그 값, `substitutions` 비어 있음 (ADR-097)
- [x] `parseBlsResponse` 최신 달이 `"-"` 이면 직전 유효한 달 값 + `substitutions` (연달아 빈 달·연도 경계 포함) (ADR-097)
- [x] `parseBlsResponse` 모든 달이 비면 값 없음 → 정적 추정치 (ADR-097)
- [x] `parseBlsResponse` 응답 순서에 기대지 않음 — 오래된 달이 앞에 와도 가장 최근 달 (ADR-097)
- [x] refresh: 최신 달이 `"-"` → 직전 달 값 × 보정계수 + 시리즈·연월을 적은 region-level warnings (ADR-097)
- [x] refresh: 모든 달이 `"-"` → 정적 추정치 × 보정계수, 대체 warnings 없음 (ADR-097)
- [x] refresh: 직전 달 값도 `BLS_VALUE_RANGES` 검증 — 범위 밖이면 정적 추정치 + 대체·범위 warnings 둘 다 (ADR-097)
- [x] `mapToGroceries` + STATIC_GROCERIES/STATIC_FOOD fallback
- [x] useStatic 옵션으로 API 키 없이 정적 데이터 사용
- [x] `validateBlsValues` sanity range 검증 (BLS_VALUE_RANGES) — 범위 안 값 valid Map 통과 (PR #20 review round 7)
- [x] `validateBlsValues` chicken1kg > 9 USD/lb 거부 (과거 ~$10/lb → 25.3 USD/kg 회귀 차단)
- [x] `validateBlsValues` 음수·0 등 min 미만도 invalid 처리
- [x] refresh: chicken1kg 범위 밖 응답 시 region-level warnings 기록 + STATIC×보정계수 결과 (ADR-079)
- [x] refresh: API 오류 시 region-level warnings + static fallback, errors 는 비어 있음 (ADR-079)

#### `us_transit.mjs`

- [x] 저소득층 정기권(Lifeline)을 일반 월 정기권으로 읽지 않음
- [x] `parseSfmtaFareHtml`: 지금 SFMTA 페이지 구조 픽스처 → 성인 "M" Pass 86, 성인 Clipper 1회 요금 2.85 (상품 순서 무관, ADR-100)
- [x] `parseSfmtaFareHtml`: 성인 상품이 없으면 할인·Lifeline(43)·Visitor Passport 미사용, "M" Pass 없으면 "A" Pass(104) 미사용, Clipper 요금 없으면 현금가 미사용, 범위 밖 금액 무시
- [x] `parseSfmtaFareHtml`: 같은 상품 중복 렌더링은 금액이 같으면 읽고 다르면 미정, `"M" Pass` 둥근 따옴표(`&ldquo;`·`“”`) 허용
- [x] 샌프란시스코 refresh: 페이지에서 86·2.85, 값을 못 읽으면 정적 값(86·2.85) + warnings
- [x] `monthlyFromSevenDayCap`: 7일 상한 × 30/7 소수 둘째 자리 반올림 (35 → 150, 18 → 77.14, ADR-101)
- [x] `parseMtaFareHtml`: MTA 페이지 발췌 → 3·150, 급행 포함 상한(67)·할인 상한(17.50)·Single-Ride 티켓(3.50) 미사용, 상한 문구 금액이 서로 다르면 미정, 범위 밖 금액 무시, 차단 페이지는 빈 객체
- [x] `parseLaMetroFareHtml`: LA Metro 상한 페이지 발췌 → 1.75·77.14, 일반 요금 묶음이 없으면 할인 상한(5·6)·EZ Transit Pass(110) 미사용, 1일 상한 미사용, 묶음 금액이 서로 다르면 미정
- [x] `parseKingCountyFareHtml`: King County Metro 페이지 발췌 → 3·108, 주석 속 Vanpool Pass(99) 미사용, 성인 요금이 바뀌면 그 요금 가치 행, 성인 묶음이 없으면 할인·ORCA LIFT·Access 미사용, 행이 없거나 금액이 서로 다르거나 칸이 2개가 아니면 미정
- [x] 뉴욕·LA·시애틀 refresh: 페이지 발췌에서 3·150 / 1.75·77.14 / 3·108, 문구 불일치·범위 밖이면 정적 값 + warnings, MTA 403 은 정적 값 + warnings
- [x] 일반 파서 도시(보스턴) refresh: 페이지를 받았는데 값을 못 읽으면 정적 값 + warnings (빈 응답 포함, ADR-101)
- [x] `parseCapMetroFareHtml`: 제목이 정확히 "Local Fares" 인 표에서 1회 1.25·월 상한 41.25, 인상 뒤 표(1.50·49.50)면 새 값, Commuter·Reduced·Equifare 미사용, 표가 다른 금액으로 두 번이면 미정·같은 금액이면 읽음, 금액을 못 읽는 같은 이름 행이 섞이면 그 값은 미정, 범위 밖·빈 HTML (ADR-111)
- [x] `parseDartFareHtml`: 비용 계산기 페이지 두 문구에서 Local Monthly Pass 126 — Regional 192·1,920·휘발유 2.679 미사용, singleRide 미사용, 두 문구 금액이 다르면 미정·한 문구만 남아도 읽음, 범위 밖·Angular 껍데기 페이지는 빈 객체 (ADR-111)
- [x] 댈러스·오스틴 정적 값 — 대중교통 요금만(차량비 없음), 택시 3.00(시 조례)·2.50(옛 시 자료) (ADR-111)
- [x] 댈러스·오스틴 refresh: 페이지에서 읽고, 댈러스 1회(3-Hour Pass)는 `staticFields` 라 정적 값이어도 warnings 없음 / 댈러스 월 정기권을 못 읽으면 정적 값 + warnings / 오스틴 인상 뒤 페이지면 changes (ADR-111)
- [x] 오스틴 교통 출처 = CapMetro + 택시 근거 문서(`austintexas.gov`, 접속일 고정), 댈러스 교통 출처 = DART 하나 (ADR-111)
- [x] `parseCtaFareHtml`: CTA 요금표에서 첫 칸이 정확히 "'L' train fare"·"30-Day CTA/Pace Pass" 인 행의 Full 칸 → 2.50·75 — 버스 2.25·O'Hare 5·1-Day 5·Reduced 35·Ventra Ticket 미사용, `$`·각주 `*` 유무 무관, 인상 뒤 값(2.75·85)이면 새 값, 같은 이름 행이 다른 금액으로 두 번이면 미정·같은 금액이면 읽음, 못 읽는 칸·범위 밖·주석 행·빈 HTML, 일반 파서는 이 페이지를 못 읽음 (ADR-113)
- [x] 시카고 정적 값 2.50·75·택시 3.25(시 조례 9-112-600) + refresh: 페이지에서 읽고 warnings 없음 / 월 정기권을 못 읽으면 정적 값 + warnings / 교통 출처 = CTA + 택시 근거 문서(`chicago.gov`, 접속일 고정, `legacyNames` 는 데이터에 기록 안 함) (ADR-113, ADR-119)
- [x] 시카고 값 변동 0 + 택시 근거 문서의 구 이름(추정치) 잔존: dryRun 은 대상에 잡되 파일 미갱신, 실행은 한 번 써서 구 항목 제거·새 이름 추가(교통 값·changes 불변), 재실행은 no-op (ADR-070, ADR-119)
- [x] `parseMartaFareHtml`: 요금 타일(`<h3>` 이름 + 바로 뒤 `<span>` 금액)에서 이름이 정확히 "Standard fare"·"30-Day Pass" 인 타일 → 2.50·95 — Reduced 1·스트리트카 1·7-Day 23.75·대학 할인 68.50 미사용, 구역 제목 바로 뒤 첫 타일도 읽음, 바뀐 요금이면 새 값, script 안 직렬화 데이터·주석 타일 미사용, 같은 이름 타일이 다른 금액으로 두 번이면 미정·같은 금액이면 읽음, 못 읽는 타일·범위 밖·빈 HTML, 일반 파서는 이 페이지의 1회 요금을 못 읽음 (ADR-116)
- [x] 애틀랜타 정적 값 2.50·95·택시 3.50(추정치 — 시 조례 원문 미확인) + refresh: 페이지에서 읽고 warnings 없음 / 1회 요금을 못 읽으면 정적 값 + warnings / 교통 출처 = MARTA + 택시 근거 문서(`atlantaga.gov` 시의회 안내, 접속일 고정) (ADR-116)
- [x] `parseWmataFareHtml`: 요금 카드 "Local bus, one-way" 의 Full fare 2.25, 표 행 "Monthly Metro Rail and Metro Bus Pass" 의 `$72.00 - $216.00` 에서 가장 낮은 단계 72 — 철도 거리 요금(`$2.25-$6.75`)·할인·7-Day 미사용, 버스 카드가 없으면 미정, 이름이 정확히 같은 행만, 바뀐 요금이면 새 값, 같은 칸이 다른 금액으로 두 번이면 미정·같은 금액이면 읽음, 못 읽는 칸·범위 밖·주석·script·빈 HTML, 일반 파서는 이 페이지의 월 패스를 못 읽음 (ADR-120)
- [x] `parseMtsFareHtml`: 요금표 행 "MTS Bus" 의 Adult 3, "Regional Adult Month Pass" 의 Standard 85 — PRONTO LIFE·Reduced·Premium(125)·급행·트롤리 행으로 대신하지 않음, 아이콘 svg 글자·각주 표시 무시, 바뀐 요금이면 새 값, 같은 이름 행이 다른 금액으로 두 번이면 미정·같은 금액이면 읽음, 못 읽는 칸·범위 밖·주석 행·빈 HTML, 일반 파서는 이 페이지의 월 정기권을 못 읽음 (ADR-120)
- [x] 워싱턴 DC 정적 값 2.25·72·택시 4.00(DFHV 첫 1/8마일), 샌디에이고 3·85·택시 4.00(MTS 2026 최대 요금 flag drop) + refresh: 페이지에서 읽고 warnings 없음 / 월 정기권을 못 읽으면 정적 값 + warnings / 교통 출처 = WMATA·MTS + 택시 근거 문서(`dfhv.dc.gov` 요금 안내·`sdmts.com` 공고 PDF, 접속일 고정) (ADR-120)
- [x] MTA, LA Metro, SFMTA, King County Metro, MBTA, DART, CapMetro, CTA, MARTA, WMATA, MTS 11개 fare 페이지
- [x] `parseFareHtml` HTML 파싱 (singleRide, monthlyPass 패턴 매칭)
- [x] 각 도시별 staticFares fallback
- [x] useStatic 옵션으로 fetch 없이 정적 데이터 사용
- [x] 도시별 SOURCE (agency 이름 + fareUrl)
- [x] fetch 실패: 정적 fallback + warnings, errors 는 비어 있음 (ADR-079)

### 9-A.6 출처별 — 영국 (2 scripts)

#### `uk_ons.mjs`

- [x] 조회 실패·useStatic 시 기존 월세를 null 로, 기존 식재료를 정적 추정치로 덮어쓰지 않음 + 조회 실패는 warnings
- [x] PIPR (ADR-092): `v1/data` 데이터셋 → 최신 판 → xlsx 세 요청, 런던 1베드·2베드 갱신 + studio·share 기존 값 유지 + 경고 0건 (run 47236268683 404 재현)
- [x] PIPR: 구 출처명 `ONS Private Rental Market Statistics` 는 `legacyNames` 로 제거
- [x] parsePiprLondonRent: 런던 지역(E12000007) 최신 월만 — 자치구(E09…)·영국 전체 행 무시 (fixture = 2026-11-18 판 XML 형태·값)
- [x] parsePiprLondonRent: 최신 월 `[x]` → 그 항목 null (refresh 는 기존 값 유지 + warnings)
- [x] parsePiprLondonRent: 런던 행 없음 / 머리글 시트 없음 / zip 아님 → throw (refresh 는 warnings)
- [x] PIPR 최신 월이 `PIPR_MAX_LAG_MONTHS`(3)개월 넘게 뒤처지면 월세 미갱신 + warnings (3개월은 갱신, 4개월은 미갱신)
- [x] 요청은 PIPR 세 건 + 품목 평균가 한 건뿐 — 퇴역한 `api.ons.gov.uk` 호출 없음 (ADR-093)
- [x] parseOnsGroceries (ADR-094): 최신 월 평균가 환산 — 전지유 2272ml → 1L, 식빵 800g → 500g, 나머지 4개는 그대로 (fixture = 2026-11-18 파일의 XML 형태·값). 행 순서·열 위치와 무관
- [x] parseOnsGroceries: 최신 월에 품목 없음 / 평균가 `-` / 용량 변경 / 단위 변경 → 그 품목만 빠지고 이유 기록
- [x] parseOnsGroceries: `AVERAGE_PRICE` 머리글 표 없음 / 날짜 행 없음 / zip 아님 → throw (refresh 는 warnings)
- [x] 식재료: 6개 품목 갱신, 쌀·라면·외식·카페 값 유지, 구 출처명 (PR #100 이전·정적 추정치·둘 다)이 새 이름 하나로 정리
- [x] 식재료: 용량이 바뀐 품목만 기존 값 유지 + warnings, 나머지는 갱신
- [x] 식재료 최신 월이 `AVERAGE_PRICE_MAX_LAG_MONTHS`(3)개월 넘게 뒤처지면 미갱신 + warnings (3개월은 갱신, 4개월은 미갱신)
- [x] 실패 분리: 월세 실패 → 식재료만 갱신 (월세 값·출처 유지) / 식재료 실패 → 월세만 갱신 (앞서 받은 ONS 값·출처·`accessedAt` 유지)
- [x] 식품 출처: `SOURCE_FOOD`(ONS·영국 전체 평균·정적 항목 표기)·`SOURCE_FOOD_STATIC`(ONS 미포함) 이름·URL·`legacyNames` 정확 일치
- [x] 식품 출처: 월세만 바뀌면 `accessedAt` 유지
- [x] 식품 출처: 조회 전부 실패 + 구 출처명 잔존 → 정적 추정치 이름으로 이전 (월세 출처 유지), 재실행은 no-op
- [x] mapToRent: share = studio × 0.65
- [x] useStatic 옵션으로 fetch 없이 정적 데이터 사용
- [x] refresh: ONS fetch 실패 → 월세·식재료 warnings 1건씩, errors 는 비어 있음 (ADR-079)

#### `uk_tfl.mjs`

- [x] TfL Unified API (Zone 1-2 monthly/single)
- [x] taxiBase 별도 (black cab 정적)
- [x] checkTflApiStatus: API connectivity 확인
- [x] refresh: TfL API 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)
- [x] getTransportFares: static 값 반환
- [x] useStatic 옵션으로 fetch 없이 정적 데이터 사용
- [x] `SOURCE.name` / `SOURCE.url` 이 운임 안내 페이지 + "정적 추정치" 마커와 정확 일치 (ADR-070, ADR-076)
- [x] `SOURCE.name` 에 `API` 미포함 — Unified API 는 운임 데이터 출처가 아니다 (ADR-076)
- [x] `SOURCE.legacyNames` 에 구 영문명 포함 (데이터 중복 방지)
- [x] 값 변동 0 + 구 출처명 잔존: 이름만 이전 후 재실행은 no-op (ADR-070, ADR-076)

### 9-A.7 출처별 — 유럽 (6 scripts)

#### `de_destatis.mjs`

- [x] 뮌헨 설정 보정계수로 `STATIC_RENT.munich` 유지 (이중 보정 회귀 방지)
- [x] GENESIS API XML 응답 파싱
- [x] Berlin / Munich Bundesland 매핑
- [x] 임차료 + CPI
- [x] parseGenesisXml: wert 태그 추출 (독일 소수점 콤마 지원)
- [x] getRentForCity: 도시별 보정계수 적용
- [x] getGroceriesForCity: 도시별 보정계수 적용
- [x] refresh: GENESIS API 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)
- [x] useStatic 옵션으로 fetch 없이 정적 데이터 사용

#### `de_transit.mjs`

- [x] BVG (베를린) / MVV (뮌헨) fare page fetch
- [x] getTransportForCity: 도시별 요금 반환
- [x] checkBvgFarePage / checkMvvFarePage: connectivity 확인
- [x] refresh: BVG/MVV 페이지 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)
- [x] useStatic 옵션으로 fetch 없이 정적 데이터 사용

#### `fr_insee.mjs`

- [x] parseInseeValue: INSEE JSON 응답 파싱 (observations / OBS_VALUE)
- [x] getRentData: 파리 정적 rent 데이터 반환
- [x] getGroceriesData: 파리 정적 groceries 데이터 반환
- [x] checkInseeApiStatus: INSEE API connectivity 확인
- [x] CITY_CONFIGS: 파리만 포함 (id, name, country, currency, region)
- [x] SOURCE_RENT / SOURCE_FOOD: insee.fr URL 명시
- [x] refresh: useStatic=true 시 API 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: API 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `fr_ratp.mjs`

- [x] getTransportData: 파리 정적 transport 데이터 반환 (Navigo, t+ ticket, taxi)
- [x] checkRatpFarePage: RATP fare page connectivity 확인
- [x] CITY_CONFIGS: 파리만 포함 (transitOperator=RATP, fareUrl)
- [x] SOURCE: ratp.fr URL 명시
- [x] refresh: useStatic=true 시 fetch 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: 페이지 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `nl_cbs.mjs`

- [x] parseCbsValue: CBS OData JSON 응답 파싱 (value / d.results / Waarde)
- [x] getRentData: 암스테르담 정적 rent 데이터 반환
- [x] getGroceriesData: 암스테르담 정적 groceries 데이터 반환
- [x] checkCbsApiStatus: CBS API connectivity 확인
- [x] CITY_CONFIGS: 암스테르담만 포함 (id, name, country, currency, region)
- [x] SOURCE_RENT / SOURCE_FOOD: cbs.nl URL 명시
- [x] refresh: useStatic=true 시 API 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: API 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `nl_gvb.mjs`

- [x] getTransportData: 암스테르담 정적 transport 데이터 반환 (GVB 월정액, 1-hour ticket, taxi)
- [x] checkGvbFarePage: GVB fare page connectivity 확인
- [x] CITY_CONFIGS: 암스테르담만 포함 (transitOperator=GVB, fareUrl)
- [x] SOURCE: gvb.nl URL 명시
- [x] refresh: useStatic=true 시 fetch 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: 페이지 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

### 9-A.8 출처별 — 호주·아시아·UAE (8 scripts)

#### `au_abs.mjs`, `au_transit.mjs`

- [x] au_abs: ABS 를 부르지 않는 정적 월세·식비 (ABS 는 지수만 냄, ADR-114)
- [x] Sydney/Melbourne 분리
- [x] 주 단위 → 월 환산 (× 4.33)
- [x] Transport NSW + PTV fare
- [x] weeklyToMonthly: 주간→월간 환산 (× 4.33)
- [x] mapToRent: 도시별 정적 임대료 매핑
- [x] mapToRent: 정적 월세가 없는 도시 → 시드니 값으로 채우지 않고 throw (ADR-114)
- [x] STATIC_GROCERIES: 8개 품목, 예전 CPI 자리(우유·계란·식빵·닭고기) 기본값 그대로 (ADR-114)
- [x] getTransportFares: 도시별 정적 요금
- [x] refresh: dryRun/useStatic 옵션
- [x] refresh: 기존 데이터 대비 changes 계산
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: API 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)
- [x] au_abs refresh: fetch 를 부르지 않고 "정적 추정치" warnings 1건(`all`), errors 는 비어 있음 (ADR-114)
- [x] au_abs refresh: `CITY_CONFIGS` 에만 있고 `STATIC_RENT` 가 없는 도시 → reject, 도시 JSON 을 쓰지 않음 (ADR-114)

#### `jp_estat.mjs`, `jp_transit.mjs`

- [x] e-Stat API (`JP_ESTAT_APP_ID` 필요)
- [x] 東京都 23区 + 大阪府 분리
- [x] 도쿄메트로 + 大阪Metro fare
- [x] parseEstatValue: 정상/빈/null 응답 파싱
- [x] mapToRent: 도시별 정적 임대료 (JPY)
- [x] mapToGroceries: 정적 식재료 가격
- [x] getTransportFares: 도시별 정적 요금
- [x] refresh: dryRun/useStatic 옵션
- [x] refresh: JP_ESTAT_APP_ID 미설정 시 errors에 추가
- [x] refresh: e-Stat API 무응답 → warnings + static 유지, errors 는 비어 있음 (ADR-079)
- [x] refresh: 기존 데이터 대비 changes 계산
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: API 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)
- [x] `fetchEstatData` fetch 실패 시 `console.warn` 으로 예외 노출 (silent fail 금지, PR #20 review round 8)
- [x] v1.0 계약 — e-Stat API sample 응답이 도시 JSON 의 rent/food 값에 미반영 (응답 단위 검증 v1.x)

#### `sg_singstat.mjs`

- [x] parseSingStatValue: 마지막 row value 파싱
- [x] parseSingStatValue: 빈/null/undefined → null 반환
- [x] mapToRent: 정적 임대료 (SGD 단위)
- [x] mapToGroceries: 정적 식재료 가격
- [x] CITY_CONFIGS: 싱가포르 포함 (id, name, country, currency, region)
- [x] STATIC_FOOD: restaurantMeal / cafe 만 (hawkerMeal 은 dead field 로 제거, PR #20 review round 13)
- [x] SOURCE_RENT / SOURCE_FOOD: singstat.gov.sg URL 명시
- [x] refresh: useStatic=true 시 API 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: SG_DATA_GOV_KEY 미설정 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `sg_lta.mjs`

- [x] getTransportFares: 정적 요금 (SGD 단위)
- [x] checkLtaFarePage: LTA fare page connectivity 확인
- [x] CITY_CONFIGS: 싱가포르 포함 (transitOperator=LTA, fareUrl)
- [x] SOURCE: lta.gov.sg URL 명시
- [x] refresh: useStatic=true 시 fetch 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: 페이지 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `vn_gso.mjs`

- [x] mapToRent: 정적 임대료 (VND 단위, 큰 수)
- [x] mapToGroceries: 정적 식재료 가격 (VND 단위)
- [x] getTransportFares: 정적 요금 (VND 단위)
- [x] checkGsoStatus: GSO site connectivity 확인
- [x] CITY_CONFIGS: 호치민 포함 (id=hochiminh, country=VN, currency=VND)
- [x] SOURCE_RENT / SOURCE_FOOD: "estimated" 마커 포함 (도시 단위 데이터 부재)
- [x] SOURCE_TRANSPORT: 정적 추정 명시
- [x] refresh: rent + food + transport 모두 처리
- [x] refresh: GSO 도시 단위 데이터 부재는 errors 가 아니라 SOURCE_*.name 의 estimated 마커로만 표기
- [x] refresh: GSO 사이트 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)
- [x] refresh: useStatic=true 시 정상 동작
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가

#### `ae_fcsc.mjs`

- [x] mapToRent: 정적 임대료 (AED 단위)
- [x] mapToGroceries: 정적 식재료 가격 (AED 단위)
- [x] checkDscStatus: DSC site connectivity 확인
- [x] checkFcscStatus: FCSC site connectivity 확인
- [x] CITY_CONFIGS: 두바이 포함 (id, name, country=AE, currency=AED, region=me)
- [x] SOURCE_RENT: DSC + RERA 명시
- [x] SOURCE_FOOD: FCSC 명시
- [x] refresh: rent + food 처리
- [x] refresh: useStatic=true 시 정상 동작
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: DSC/FCSC 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `ae_rta.mjs`

- [x] getTransportFares: 정적 요금 (AED 단위)
- [x] checkRtaFarePage: RTA fare page connectivity 확인
- [x] CITY_CONFIGS: 두바이 포함 (transitOperator=RTA, fareUrl)
- [x] SOURCE: rta.ae URL 명시
- [x] refresh: useStatic=true 시 fetch 호출 없이 정적 데이터 사용
- [x] refresh: dryRun=true 시 파일 미갱신
- [x] refresh: 기존 데이터 대비 changes 계산 + pctChange
- [x] refresh: 알 수 없는 도시 → errors에 추가
- [x] refresh: 페이지 불가 → static fallback + warnings에 추가 (errors 는 비어 있음, ADR-079)

#### `eu_eurostat.mjs`

- [x] parseEurostatResponse: JSON-stat 응답 → country→value Map
- [x] parseEurostatResponse: 빈/null/undefined → 빈 Map 반환
- [x] EU_COUNTRIES: DE/FR/NL 3개국
- [x] EU_CITIES: 국가별 도시 매핑 (berlin, munich, paris, amsterdam)
- [x] EUROSTAT_DATASETS: HICP + HPI 정의
- [x] SOURCE: ec.europa.eu URL 명시, category 가 validate_cities.mjs::validCategories 에 포함 (PR #20 review round 23)
- [x] refresh: RefreshResult 구조 반환
- [x] refresh: Eurostat 불가 시 errors에 추가
- [x] refresh: 정상 응답 시 EU 도시들 포함
- [x] refresh: 일부 국가 데이터 부재 시 해당 국가만 errors에 추가

### 9-A.9 출처별 — 학비·비자 (2 scripts)

#### `universities.mjs`

- [x] 도시별 대학 매핑 (registry from DATA_SOURCES.md)
- [x] 각 대학 공식 international tuition 페이지 fetch (reachability check 만)
- [x] `staticAnnual` 항상 반환 — fetch 실패 시 graceful fallback
- [x] 댈러스(UT Dallas 40164·SMU 71816)·오스틴(UT Austin 42554) — 공식 페이지에서 확인한 2026-27 학부 비거주 금액 (ADR-111)
- [x] 시카고(UIC 35596·UChicago 78675 = 분기 수업료 + 분기 fees × 3) — 공식 페이지에서 확인한 2026-27 학부 국제학생 금액 (ADR-113)
- [x] 캘거리(UCalgary 32148 = 수업료 + 일반 수수료, 보험·기부금 제외 · Mount Royal 26710 = 학교가 적은 합계)·애틀랜타(Georgia Tech 37326 · Emory 71448 = 수업료 + 필수 수수료) — 공식 페이지에서 확인한 2026-27 학부 국제학생 금액 (ADR-116)
- [x] 워싱턴 DC(Georgetown 74731 · GWU 72440)·샌디에이고(UC San Diego 57322 = 분기 수업료·수수료 × 3 · University of San Diego 65199) — 공식 페이지에서 확인한 2026-27 학부 국제학생 금액, 학생 보험은 제외 (ADR-120)
- [x] 페이지 fetch 실패: `{cityId, reason}` warnings + static, errors 는 비어 있음 (ADR-079)
- [x] `getTuitionForCity` 알 수 없는 도시: errors 에 `{cityId, reason}` 객체 (문자열 아님)
- [x] 워크플로우에서 `--useStatic` 강제 (refresh-tuition.yml, PR #20 review round 7)
- [x] `buildSource(cityId).category` = 'tuition'
- [x] `buildSource(cityId).url` = 해당 도시 registry 첫 대학의 실제 페이지 (밴쿠버·도쿄) (ADR-071)
- [x] `buildSource(cityId).url` 이 `github.com` 미포함 — 27개 도시 전부 (ADR-071)
- [x] `buildSource(cityId).name` 한국어 + 도시별 대학명 나열 + "정적 추정치" 마커 (ADR-070, AUTOMATION.md §8)
- [x] `buildSource` 출처명이 도시별로 다름 (밴쿠버 ≠ 도쿄) + 전 도시 마커 유지
- [x] `buildSource(cityId).legacyNames` 에 구 한국어명·구 영문명 둘 다 포함 (데이터 중복 방지)
- [x] `buildSource` registry 미등록 도시 id: 명시적 throw (silent fallback 금지)
- [x] 값 변동 0 + 구 출처명 잔존: 이름·URL 만 이전 후 재실행은 no-op (ADR-070, ADR-071)
- [ ] HTML parse — 페이지 구조별 selector (v1.x — 미구현, 현재 all-static)
- [ ] 학비 단위 (per credit vs per year vs per semester) 정규화 → annual (v1.x — 미구현)
- [ ] 페이지 구조 변경 시 selector 실패 → errors + 기존값 유지 (v1.x — selector 미도입)
- [ ] 학비 페이지 redirect 처리 (v1.x — 미구현)
- [ ] 다국어 페이지 (영어 default) (v1.x — 미구현)
- [ ] 등록비만 있는 대학 (독일·프랑스 일부): annual = 등록비 × 2 (v1.x — 미구현)

#### `visas.mjs`

- [x] 도시별 비자 페이지 매핑 (`VISA_REGISTRY`)
- [x] 댈러스·오스틴 → `US` 등록부 재사용 (ADR-111)
- [x] 시카고 → `US` 등록부 재사용 (ADR-113)
- [x] 캘거리 → `CA`, 애틀랜타 → `US` 등록부 재사용 (ADR-116)
- [x] 워싱턴 DC·샌디에이고 → `US` 등록부 재사용 (ADR-120)
- [x] 정부 페이지 reachability check (HTML 파싱 미구현, static 항상 반환)
- [x] 등록부에 `settlementApprox` 없음 (ADR-110) + 수수료 변동 0 이어도 도시 JSON 에 남은 옛 `settlementApprox` 는 변경(`newValue: null`)으로 잡아 지운다 — visa 밖의 값 불변, 재실행은 no-op
- [x] 페이지 변경 시 graceful fail — fetchedFromPage:false 면 warnings 에 기록, errors 미추가 (ADR-079)
- [x] 워크플로우에서 `--useStatic` 강제 (refresh-visa.yml, PR #20 review round 7)
- [x] `VISA_REGISTRY[code].name` 기관 표기 non-empty (11개국)
- [x] `buildSource(cityId).category` = 'visa'
- [x] `buildSource(cityId).url` = `VISA_REGISTRY[CITY_TO_COUNTRY[cityId]].url` (밴쿠버·도쿄) (ADR-071)
- [x] `buildSource(cityId).url` 이 `github.com` 미포함 — 27개 도시 전부 (ADR-071)
- [x] `buildSource(cityId).name` 한국어 + 기관 고유명 + "정적 추정치" 마커 (ADR-070, AUTOMATION.md §8)
- [x] `buildSource` 출처명이 도시별로 다름 (밴쿠버 ≠ 도쿄) + 같은 국가는 동일 (도쿄 = 오사카)
- [x] `buildSource(cityId).legacyNames` 에 구 한국어명·구 영문명 둘 다 포함 (데이터 중복 방지)
- [x] `buildSource` registry 미등록 도시 id: 명시적 throw (silent fallback 금지)
- [x] 값 변동 0 + 구 출처명 잔존: 이름·URL 만 이전 후 재실행은 no-op (ADR-070, ADR-071)
- [x] 등록부 금액 하한 — 27개 도시 × 3필드를 `fx_fallback.json` 환율로 원으로 바꿔 1만원 이상 (통화 단위 혼동 차단, ADR-105)
- [x] 베트남 수수료 = 25·50 USD × `VN_USD_TO_VND` (달러 고시 금액을 동으로 환산, ADR-105)
- [x] 미국 수수료 = 학생 185(22 CFR 22.1 Item 21(a), F·M·J 포함)·취업 205(Item 21(b) H·L·O·P·Q·R) (ADR-119)
- [ ] 정부 페이지 fetch + parse (v1.x — HTML 파싱 미구현, 현재 all-static)
- [ ] 통화별 처리 (USD vs CAD vs EUR vs JPY 등) — registry 단위 매핑 (v1.x — 동적 파싱 미구현)

### 9-A.10 출처별 — 환율 백업 (1 script)

#### `fx_backup.mjs`

**parseEcbXml(xml):**

- [x] 정상 XML 파싱: EUR base rates 추출 (EUR=1 포함)
- [x] 빈 XML: `{ EUR: 1 }` 만 반환
- [x] 유효하지 않은 rate 무시 (non-numeric)
- [x] rate=0 무시
- [x] 음수 rate 무시

**convertToKrwBase(eurRates):**

- [x] EUR base → KRW base 변환 (1 X = N KRW)
- [x] KRW 누락 시 throws (cannot convert)
- [x] KRW=0 시 throws
- [x] 여러 통화 동시 변환
- [x] 비정상 rate (NaN, 음수) 필터링

**refresh(opts):**

- [x] ECB fetch 성공 → `data/static/fx_fallback.json` 갱신 (schemaVersion=1, baseCurrency=KRW, asOf, rates)
- [x] dryRun=true: 파일 미갱신
- [ ] ECB fetch 실패 → 에러 반환 (retries exhausted) — fetchWithRetry 내부 테스트로 커버
- [x] ECB 빈 응답 → 에러 반환
- [x] ECB 응답에 KRW 누락 → 에러 반환
- [x] 기존 fx_fallback.json 대비 changes 계산 (pctChange 포함)
- [x] TARGET_CURRENCIES 외 통화 필터링 (XYZ 등 비표준 제외)

**constants:**

- [x] ECB_DAILY_URL = `https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`
- [x] TARGET_CURRENCIES 9개 통화 (USD, CAD, EUR, GBP, AUD, JPY, SGD, VND, AED)

**API 키 요구 사항 (코멘트):**

- ECB: 불필요 (공개 XML)
- 한국은행 ECOS API: 인증키 필요 (https://ecos.bok.or.kr/api) — 본 스크립트 미사용

### 9-A.11 빌드·검증 스크립트

#### `scripts/build_data.mjs`

- [ ] 28개 city JSON (seoul.json 포함) 모두 읽음
- [ ] 각각 `validateCity` 통과 검증
- [ ] `data/all.json` 생성 (schemaVersion=1, generatedAt, fxBaseDate, cities map)
- [ ] `data/seed/all.json` 동시 생성 (동일 내용)
- [ ] gzip 압축 미리 생성 (`data/all.json.gz`) — 옵션
- [ ] 도시 파일 누락 시 throws `MissingCityError`
- [ ] 스키마 위반 도시 있으면 throws + 어느 도시인지 명시
- [ ] 빈 cities 디렉터리: throws
- [ ] all.json 크기 < 200KB raw (size budget)
- [ ] 동일 입력 → 동일 출력 (deterministic, sources sort)
- [x] 플래그 없음 — `generatedAt`·`fxBaseDate` 를 빌드 시각으로 새로 씀 — `scripts/__tests__/build_data.test.ts`
- [x] `--keep-generated-at` — HEAD 의 `generatedAt`·`fxBaseDate` 유지, 도시 변경만 반영, `all.json` 과 시드 동일, diff 에 두 줄 없음 (ADR-095)
- [x] `--keep-generated-at` — HEAD 에 `data/all.json` 없으면 exit 1

#### `scripts/validate_cities.mjs`

- [ ] 28개 city 모두 검증
- [ ] 각 city 의 schema 통과
- [ ] cross-field consistency (currency vs country)
- [ ] 직전 분기 대비 ±30% 이상 변동: warn (block 아님) — 분리되어 `detect_outliers.mjs` 가 담당.
- [ ] sources 배열 비어 있음: throws
- [ ] lastUpdated 미래 날짜: warn
- [ ] lastUpdated 1년+ 과거: warn
- [ ] exit code 0 (성공) / 1 (오류) / 2 (warning only)

#### `scripts/detect_outliers.mjs`

워킹트리 ↔ HEAD 비교 → `_outlier.classifyChange` 호출 → ≥30% 변동 발견 시 `$GITHUB_OUTPUT` 에 `HAS_OUTLIERS=true` 출력. 워크플로우의 outlier PR 분기 트리거.

- [x] `iterNumericFields` — rent / food / transport 평탄화
- [x] `iterNumericFields` — food.groceries 키 합집합 순회 (old/new 양쪽)
- [x] `iterNumericFields` — tuition[i].annual 인덱스별 비교, 길이 차이 처리
- [x] `iterNumericFields` — visa.* 필드 (양쪽 undefined 면 skip)
- [x] `iterNumericFields` — null 값은 그대로 null 로 yield
- [ ] CLI 실행: HEAD 부재(첫 commit) 시 outliers=0, exit 0
- [ ] `GITHUB_OUTPUT` 미설정 환경에서도 stdout summary 만 출력하고 종료

#### `scripts/open_data_pr.sh`

자동 데이터 PR 생성 + 일시 오류 재시도 (ADR-112) — `scripts/__tests__/open_data_pr.test.ts`. 실제 git(임시 bare 원격)으로 돌리고 `gh`·`sleep` 과 실패하는 `git push` 만 가짜로 대신한다.

- [x] 첫 시도 성공 — 데이터 파일 3개만 담은 커밋 하나, PR 하나, 라벨, 대기 없음
- [x] push·PR 조회·PR 생성·라벨이 한 번 실패 — 30초 뒤 재시도로 PR 하나
- [x] PR 은 만들어졌는데 응답이 깨짐 — 재시도가 열린 PR 을 찾아 쓰고 중복 PR 없음
- [x] 두 번 실패 — 30초·60초 대기 뒤 세 번째 시도로 성공
- [x] 세 번 모두 실패 — `::error::` + exit 1, 수집한 값은 브랜치에 남음
- [x] 같은 실행의 Re-run (브랜치·PR 이 이미 있음) — 브랜치를 새 커밋으로 바꾸고 기존 PR 유지
- [x] 바뀐 데이터 없음 — 빈 PR 없이 실패

#### `scripts/gen_privacy_docs.mjs`

ADR-072 / in-app-policy-pages step 5. 정본 `src/lib/privacyPolicy.json` → `docs/privacy-policy.html` (스토어 등록 URL) + `docs/PRIVACY.md`. `renderHtml` / `renderMarkdown` 은 파일 시스템을 건드리지 않는 순수 함수라 드리프트 테스트가 그대로 import 한다 (`import.meta` 미사용 — babel-preset-expo 가 트랜스폼하지 않아 jest import 가 깨진다. CLI 진입은 `process.argv[1]` 로 판별).

**드리프트 가드 (CI 강제):**

- [x] `renderHtml(PRIVACY_POLICY)` 가 `docs/privacy-policy.html` 전문과 **정확히 일치**
- [x] `renderMarkdown(PRIVACY_POLICY)` 가 `docs/PRIVACY.md` 전문과 **정확히 일치**
- [x] 불일치 시 실패 메시지에 `npm run gen:privacy` 재생성 안내가 담긴다 (jest diff 는 유지)

**렌더 규칙 (최소 fixture — 정본이 바뀌어도 흔들리지 않는다):**

- [x] 섹션 번호를 `1.` 부터 순서대로 붙인다 (HTML `<h2>` / Markdown `##`)
- [x] `email` 블록 → HTML `<a href="mailto:…">`, Markdown `[주소](mailto:주소)`
- [x] `paragraph` → `<p>`, `list` → `<ul><li>`
- [x] 두 출력 모두 "직접 편집 금지 + `npm run gen:privacy`" 표시와 `마지막 갱신: <updatedAt>` 을 담고 **개행 하나로 끝난다** (diff 안정성)
- [x] 배포된 `<style>` 블록 유지 (`--accent: #fc6011`, `max-width: 720px`) — 리디자인 금지

**HTML escape (PR #44 리뷰 지적 반영):**

- [x] 큰따옴표를 `&quot;` 로 escape 해 `content="…"` / `<title>` 속성값이 조기 종료되지 않는다
- [x] `href="mailto:…"` 의 주소와 라벨도 동일하게 escape 된다

> `escapeHtml` 은 요소 내용뿐 아니라 **큰따옴표 속성값 안에서도 재사용**된다. `&`/`<`/`>` 만 처리하던 초기 판본은 정본에 인용부호가 들어오는 순간 속성이 끊겨 마크업이 깨졌다. 현재 정본에는 `"` 가 없어 생성물은 무변경이지만, 방어는 fixture 로 고정해 둔다.

> 파일 쓰기(`generate()`)는 테스트하지 않는다 — 순수 함수 2개가 전문 일치로 검증되면 남는 것은 `writeFile` 호출뿐이고, 실제 쓰기 결과는 위 드리프트 단언이 커밋된 파일로 확인한다.

### 9-A.12 정적 데이터 파일

#### `data/static/tax_brackets.json`

- [ ] 모든 도시·국가 단신 brackets 존재
- [ ] brackets 단조 증가 (income brackets sorted)
- [ ] 세율 0~1 범위
- [ ] takeHomePctApprox 계산 함수가 정확히 작동
- [ ] schemaVersion 정확

#### `data/fx_fallback.json`

- [ ] 28개 도시 통화 모두 포함
- [ ] KRW base 환산값 양수
- [ ] generatedAt 형식
- [ ] 분기 갱신 일자 매칭

#### `data/static/correction_factors.json`

- [ ] CPI → 외식 1끼 가격 변환 보정계수
- [ ] 도시별 매핑 (예: 도쿄=1.0, 오사카=0.9)
- [ ] 모든 도시 cover

### 9-A.13 워크플로우 YAML 검증

#### `actionlint` 실행 — **수동 검증 (CI 미설치)**

actionlint 가 CI 워크플로우로 자동화되어 있지 않다 — 본 항목들은 운영자가 로컬에서 brew/standalone 으로 1회 검증하고 통과한 결과. 회귀 자동 차단 안 됨, v1.x 별도 phase 에서 actionlint job 추가 검토.

- [ ] `.github/workflows/refresh-fx.yml` syntax valid (수동 검증 통과, CI 회귀 안 됨)
- [ ] `refresh-prices.yml`, `refresh-rent.yml`, `refresh-transit.yml`, `refresh-tuition.yml`, `refresh-visa.yml` 모두 valid (수동 검증)
- [x] cron schedule 표현 정확 (`0 18 * * 1` 등) — `integration.test.ts` 가 검증
- [x] secrets 참조 (`${{ secrets.KR_DATA_API_KEY }}`) 모두 존재 (deny-list 없음)
- [x] 액션은 모두 commit SHA 로 고정 + 버전 코멘트 — `integration.test.ts`

#### Workflow logic 단위 테스트

- [x] outlier 라벨 분기 (PR 생성 vs 직접 commit)
- [x] 환경변수 export (`HAS_OUTLIERS=true`) 정확
- [x] v1.0 useStatic 정책 — visas / universities / jp_estat 호출은 `--useStatic` 동반 (PR #20 review round 7)
- [x] push retry 의 `git pull --rebase` 실패는 `::warning` 으로 노출, silent `|| true` 금지 (PR #20 review round 8)
- [x] push retry 루프 시작에 `git rebase --abort` 가 있어 in-progress 상태 정리 (PR #20 review round 9)
- [x] `refresh-rent.yml` 의 sg_singstat 호출은 `--useStatic` 강제 — round 9 의 SG_DATA_GOV_KEY env wire 는 round 13 에서 제거 (sg_singstat 가 jp_estat 와 동일 패턴으로 v1.0 STATIC 모드)
- [x] HAS_NEW 가 `Create PR for updates` OR 조건 + `Auto commit and push` AND 조건 양쪽에 반영 (PR #20 review round 11)
- [x] `_run.mjs` 를 run 하는 모든 step 은 `id: <module>` + `continue-on-error: true` 로 격리 — fetcher 1개 exit 1 이 뒤 fetcher·build·PR 을 skip 시키지 않음 (ADR-079, refresh-warnings step 3)
- [x] 각 워크플로우의 마지막 step 은 `Fail if any fetcher failed` (`if: always()`) 게이트이고 그 워크플로우의 fetcher step id **전부**의 `steps.<id>.outcome` 을 참조 — 새 fetcher step 추가 시 게이트 누락 차단 (ADR-079)
- [x] build_data / validate_cities / detect_outliers step 에는 `continue-on-error` 없음 — 스키마 위반 fail-fast 유지 (ADR-079)
- [x] `Keep generatedAt for PR` step (`build_data.mjs --keep-generated-at`) 이 6개 워크플로 모두 `detect_outliers` 뒤·`open_data_pr.sh` 앞에 있고, `if` 가 PR 을 여는 세 조건(`HAS_OUTLIERS`·`HAS_UPDATES`·`HAS_NEW`)의 OR — main 직접 커밋 경로는 타지 않음 (ADR-095)
- [x] `Create PR for outliers`·`Create PR for updates` 는 6개 워크플로 모두 `open_data_pr.sh` 로 열고 브랜치·라벨·제목·본문을 넘김, `continue-on-error` 없음, `create-pull-request` 액션 재도입 차단 (ADR-112)
- [x] `refresh-rent.yml` 의 us_hud 는 `US_HUD_API_KEY` 가 있을 때만 실행하고, 없으면 skip 안내 step 이 `::warning::` 을 남긴다 — 키 등록 전에도 게이트 빨간불 없음 (AUTOMATION.md §4.5c, ADR-085)
- [x] `refresh-prices.yml` 의 kr_kosis 는 `KOSIS_API_KEY` 가 있을 때만 실행하고, 없으면 skip 안내 step 이 `::warning::` 을 남긴다 — 공공데이터포털 키(`KR_DATA_API_KEY`)로는 실행하지 않음 (ADR-090)

### 9-A.14 `_registry.mjs` (도시 ↔ 출처 매핑)

DATA_SOURCES.md 부록 A 의 코드화. registry 가 사실상 단일 출처.

- [ ] 모든 28개 도시(서울 포함) cover
- [x] 시카고 = `us_hud`·`us_census`·`us_bls`·`us_cta`·`universities`·`visas` (ADR-113)
- [x] 캘거리 = `ca_cmhc`·`ca_statcan`·`ca_calgary_transit`·`universities`·`visas`, 애틀랜타 = `us_hud`·`us_census`·`us_bls`·`us_marta`·`universities`·`visas` (ADR-116)
- [x] 워싱턴 DC = `us_hud`·`us_census`·`us_bls`·`us_wmata`·`universities`·`visas`, 샌디에이고 = `us_hud`·`us_census`·`us_bls`·`us_mts`·`universities`·`visas`, `ALL_CITIES` 28개 (ADR-120)
- [ ] 각 도시 × 6 카테고리 매핑 존재 (없으면 `null` 명시)
- [ ] 매핑된 스크립트 이름이 실제 존재 (refresh dir 의 파일과 매칭)
- [ ] DATA_SOURCES.md 부록 A 와 정합성 (테스트로 자동 검증)

### 9-A.15 통합·E2E 테스트

#### 풀 파이프라인 시뮬레이션

- [x] 모든 fetch mock → refresh-prices 워크플로우 시뮬레이션 → cities/\*.json 갱신 → all.json 빌드 → 결과 비교
- [x] 일부 source 실패 → 다른 source 영향 없음 + 워크플로우 partial success
- [x] 모든 source 실패 → 워크플로우 fail (exit code 1)
- [x] outlier 발생 → PR 생성 (mock peter-evans action) + 라벨 정확
- [x] PR 안 만들어지는 케이스 (변동 <5%) → 직접 commit

#### 실제 API smoke test (선택, manual)

- [ ] 운영자가 분기 1회 실제 모든 API 한 번씩 호출 → 응답 shape 변경 감지
- [ ] CI 에는 포함하지 않음 (실 API 의존, flaky 위험)

### 9-A.16 시간·환경 의존 테스트

- [x] transit·tuition·visa 3개 워크플로우 cron hour = 9 (UTC 09:00 = KST 18:00), refresh-rent 는 `0 14` (UTC 14:00 = KST 23:00 — StatCan WDS 점검 시간대 회피, ADR-085), refresh-prices 는 `30 14` (UTC 14:30 = KST 23:30 — 같은 이유, ADR-098). round 21 회귀 차단 — `cron hour 가 18 이 되어선 안 됨` 단언 (`integration.test.ts`).
- [x] 6개 refresh 워크플로우 `jobs.refresh.timeout-minutes` 가 합리적 범위(5~60) 안에 설정. GitHub Actions 기본값 360분 hang 회귀 차단 — round 24 (`integration.test.ts`).
- [ ] 워크플로우 실행 시각 (UTC 09:00 = KST 18:00) 가정 → fetch URL 의 날짜 파라미터 정확 (수동 검증)
- [ ] 시즌성 — 학비는 1월·8월 갱신 시 새 학년 데이터 (이전 학년 무시) (v1.x HTML 파싱 도입 후)
- [ ] 분기 boundary (3월 31일 vs 4월 1일) — generatedAt 이 분기 시작 후 첫 갱신 기준 정확
- [ ] timezone: KST 가정 vs UTC GitHub Actions runner 간 변환 (round 21 cron 버그가 본 항목에서 검출됐어야 함 — 자동 검증 추가는 v1.x)

### 9-A.17 보안·악의적 입력

- [ ] API 응답에 path traversal 시도 (`../../etc/passwd`): writeCity 가 reject
- [ ] API 응답에 XSS payload (`<script>`): JSON 인코딩 후 저장 — 사용자 노출 X
- [ ] API 응답 매우 큰 (>10MB): timeout/메모리 보호
- [ ] API 응답 무한 nested object: depth 제한
- [ ] 통화 코드 SQL injection (없음 — DB 안 씀, 정규식 검증)

### 9-A.18 멱등성·idempotency

- [x] 동일 시각에 같은 워크플로우 두 번 실행: 결과 동일 (changes 빈 배열)
- [x] cities/\*.json 변경 없음 → all.json 변경 없음 → git commit no-op
- [ ] PR 이미 열려 있음 (이전 outlier) → 새 PR 만들지 않고 기존 update

### 9-A.19 성능

- [ ] 한 워크플로우 실행 < 5분 (GitHub Actions 무료 분 기준)
- [ ] refresh-prices 32 source 병렬 실행 시 네트워크 처리량
- [ ] all.json 빌드 < 5초

---

- [ ] 페르소나 카드: 현재 페르소나 표시 (navy gradient)
- [ ] 변경 버튼 → 페르소나 변경 시트 (3 옵션)
- [ ] 시트에서 선택 → 페르소나 갱신 + 토스트 + 시트 닫힘
- [ ] 통계 3카드: 즐겨찾기 N · 최근 M · 도시 DB 20
- [ ] 통계 reactive: 즐겨찾기 추가 시 N 갱신
- [ ] 메뉴 5행 렌더
- [ ] "데이터 새로고침" 탭: refreshCache() 호출 + lastSync 업데이트 + 성공 토스트
- [ ] 새로고침 중 네트워크 실패: 에러 토스트
- [ ] "데이터 출처 보기" 탭: 출처 화면 또는 외부 링크
- [ ] "피드백 보내기" 탭: Linking.openURL('mailto:...') 호출
- [ ] mailto 실패 (이메일 클라이언트 없음): 클립보드 복사 fallback (옵션)
- [ ] "개인정보 처리방침" 탭: 정책 페이지 또는 외부 링크
- [ ] "앱 정보" 탭: dim 스타일, 버전 표시 (`v1.0.0`) — `app.json` 에서 읽음
- [ ] 푸터: "Made with ♥ in Seoul · 2026"

---

## 10. 통합·흐름 테스트 (Integration / Flow)

전체 화면 + 스토어 + 모킹된 lib 로 사용자 시나리오 검증.

### 10.1 첫 실행 흐름

```ts
it('첫 실행: 온보딩 → 유학생 선택 → 홈 이동', async () => {
  await renderWithProviders(<RootApp />);
  await waitFor(() => screen.getByText('어떤 분이신가요?'));
  fireEvent.press(screen.getByA11yLabel('유학생 모드 선택'));
  await waitFor(() => screen.getByText('어디 가시나요?'));
  expect(usePersonaStore.getState().persona).toBe('student');
  expect(usePersonaStore.getState().onboarded).toBe(true);
});
```

### 10.2 골든 패스

- [ ] 온보딩 → 유학생 → 홈 → "밴쿠버" 검색 → 비교 → 식비 카드 탭 → 상세 → 즐겨찾기 → 홈 복귀

### 10.3 페르소나 전환

- [ ] 처음 unknown → 홈 → 비교(밴쿠버) → 학비+세금 모두 표시 → 설정 → student 변경 → 비교 재진입 → 학비만 표시

### 10.4 오프라인 진입

- [ ] 네트워크 차단 → 앱 실행 → 시드 데이터로 동작 → "데이터 갱신 실패" 배지

### 10.5 오프라인 → 온라인 복귀

- [ ] 비행기 모드에서 시작 → 홈 → 토론토 비교 (시드 없으면 ErrorView) → 비행기 모드 해제 → 새로고침 → 데이터 표시

### 10.6 즐겨찾기 영속

- [ ] 밴쿠버 즐겨찾기 → 앱 강제 종료 → 재실행 → 즐겨찾기 유지

### 10.7 환율 stale

- [ ] FX 캐시 24h+ stale → 비교 화면 진입 → 경고 배지 표시 → 새로고침 → 배지 제거

### 10.8 데이터 새로고침

- [ ] 설정 → 새로고침 → lastSync 업데이트 → 토스트 → 비교 화면 재진입 시 새 데이터

### 10.9 에러 복구

- [ ] 비교 화면 데이터 fetch 실패 → ErrorView → 다시 시도 → 성공

### 10.10 빠른 네비게이션

- [ ] 홈 → 비교 → 상세 → 뒤로 → 비교 → 뒤로 → 홈: 백 스택 정상

### 10.11 자동화 → 클라이언트 end-to-end

- [ ] 모킹된 fetch 로 refresh 실행 → cities/\*.json 갱신 → all.json 빌드 → 앱이 새 데이터 표시
- [ ] 환율 backup 갱신 → fx_fallback.json → 앱 (FX API 실패 시) 사용
- [ ] outlier PR 생성 → merge → 다음 사용자 fetch 시 반영

---

## 11. 접근성 테스트 (Accessibility)

### 11.1 자동 테스트 (RNTL)

```ts
it('비교 화면 모든 카드에 a11y label', () => {
  renderWithProviders(<CompareScreen cityId="vancouver" />);
  const cards = screen.getAllByA11yRole('button');
  cards.forEach((card) => {
    expect(card.props.accessibilityLabel).toBeTruthy();
    expect(card.props.accessibilityLabel.length).toBeGreaterThan(5);
  });
});
```

- [ ] 모든 탭 가능 요소: `accessibilityRole` 정의
- [ ] 모든 카드: `accessibilityLabel` 한 문장으로 정보 요약
- [ ] 헤더: `accessibilityRole="header"`
- [ ] 이미지·이모지 only 요소: `accessibilityLabel` 명시
- [ ] 비활성 요소: `accessibilityState={{ disabled: true }}`

### 11.2 라벨 형식 검증

- [ ] FavCard: `"밴쿠버, 서울 대비 1.9배 비쌈"` 형식
- [x] ComparePair: `"월세, 서울 1,041,667원, 뉴욕 3,937,504원, 3.8배"` (ADR-108 — §9.17)
- [ ] ~~GroceryRow~~ / ~~HeroCard~~ — 부품이 삭제됐다 (ADR-103 step 7, §9.14·§9.20). 지금 대상은 `DiffRow`·`AmountRow`·`DiffSummaryCard` 다
- [ ] MenuRow: `"데이터 새로고침, 마지막 갱신 2026-04-01"`

### 11.3 색상 독립성

- [ ] 배수 정보가 색 외에도 화살표(↑/↓) + 숫자로 인코딩되는지 (text 검사)
- [ ] hot 표시가 색뿐 아니라 아이콘 박스 모양으로 구분되는지

### 11.4 다이나믹 타입

- [ ] `Settings > Display > Text Size` 최대일 때 5화면 모두 깨지지 않음 (수동)
- [ ] `maxFontSizeMultiplier` 가 hero 카드에 1.4 로 제한 (자동 검증)

### 11.5 VoiceOver 시나리오 (수동 e2e §18 와 연동)

- [ ] 홈 → 즐겨찾기 카드 → 도시명·배수 읽힘
- [ ] 비교 → 모든 카드 순서대로 읽힘
- [ ] 카테고리 카드 활성화 (double-tap) → 상세 진입

---

## 12. 성능 테스트

자동 측정은 어렵지만 회귀 방지를 위한 기준 마련.

### 12.1 렌더 시간 (RNTL `act` + performance.now)

- [ ] HomeScreen 첫 렌더 < 100ms (시뮬레이터)
- [ ] CompareScreen 카드 5개 렌더 < 150ms
- [ ] FavCard × 20 가로 스크롤: 60fps 유지 (수동)

### 12.2 번들 크기

- [ ] `npx expo export --platform ios` → `dist/` 디렉터리 < 5MB gzipped
- [ ] 폰트 자산 합 < 1MB (subset 적용 시)

### 12.3 콜드스타트 (수동, 시뮬레이터)

- [ ] iPhone 12 sim: 앱 첫 실행 → 온보딩 표시 < 3초
- [ ] iPhone 12 sim: 앱 (온보딩 완료 후) 재실행 → 홈 표시 < 2초
- [ ] Pixel 6 emulator: 동일 기준

### 12.4 메모리

- [ ] 5화면 한 사이클 후 메모리 leak 없음 (Xcode Instruments 또는 수동)
- [ ] 28개 도시 fetch 후 메모리 < 100MB

---

## 13. 네트워크 조건 테스트

### 13.1 fetchCity / fetchExchangeRates 공통

- [ ] HTTP 200 정상
- [ ] HTTP 200 빈 body → throws Parse
- [ ] HTTP 200 비-JSON (HTML 응답): throws Parse
- [ ] HTTP 200 + 응답 너무 큼 (>1MB): 정상 처리 또는 truncate 정책
- [ ] HTTP 304 Not Modified: 캐시 사용
- [ ] HTTP 301 Redirect: fetch 자동 추적
- [ ] HTTP 401: throws (인증 필요 — 우리는 인증 없으므로 비정상)
- [ ] HTTP 403: throws
- [ ] HTTP 404: throws
- [ ] HTTP 408 Request Timeout: throws + 재시도 정책
- [ ] HTTP 429 Too Many Requests: throws + 재시도 with backoff
- [ ] HTTP 500: throws → fallback
- [ ] HTTP 502 Bad Gateway: 동일
- [ ] HTTP 503 Service Unavailable: 동일
- [ ] HTTP 504 Gateway Timeout: 동일

### 13.2 네트워크 레벨

- [ ] DNS 실패 (`getaddrinfo ENOTFOUND`): throws Fetch
- [ ] 연결 거부 (`ECONNREFUSED`): throws
- [ ] timeout (10초 초과): throws Timeout
- [ ] SSL 인증서 에러: throws
- [ ] 응답 도중 연결 끊김: throws

### 13.3 재시도 정책

- [ ] 5xx: 재시도 1회 (1초 후) → 최종 실패시 throws
- [ ] 4xx (클라이언트 에러): 재시도 안 함
- [ ] 네트워크 에러: 재시도 1회

---

## 14. 데이터 검증 매트릭스

### 14.1 도시 JSON 정합성 (validateCity)

각 필드 × 각 위반 유형 매트릭스:

| 필드                | 결측   | 잘못된 타입 | 잘못된 값                        |
| ------------------- | ------ | ----------- | -------------------------------- |
| id                  | throws | throws      | empty string → throws            |
| name.ko             | throws | throws      | empty → throws                   |
| name.en             | throws | throws      | empty → throws                   |
| country             | throws | throws      | invalid ISO → throws             |
| currency            | throws | throws      | invalid ISO 4217 → throws        |
| region              | throws | throws      | invalid enum → throws            |
| lastUpdated         | throws | throws      | bad format → throws, 미래 → warn |
| rent                | throws | throws      | 모든 필드 null → warn            |
| rent.share          | OK     | throws      | 음수 → throws                    |
| rent.studio         | OK     | throws      | 음수 → throws                    |
| rent.oneBed         | OK     | throws      | 음수 → throws                    |
| food                | throws | throws      | groceries 빈 객체 → warn         |
| food.restaurantMeal | throws | throws      | 0 → warn (이상치)                |
| transport           | throws | throws      | monthlyPass 결측 → warn          |
| tuition             | OK     | throws      | 빈 배열 OK                       |
| tax                 | OK     | throws      | 빈 배열 OK                       |
| visa                | OK     | throws      | 빈 객체 → 카드 미표시            |
| sources             | throws | throws      | 빈 배열 → throws (출처 필수)     |

### 14.2 cross-field 일관성

- [ ] currency 가 country 와 일치 (CA → CAD, US → USD 등)
- [ ] sources 의 카테고리가 실제 데이터와 매칭
- [ ] tuition 학교의 country 가 도시 country 와 일치

### 14.3 각 도시별 fixture 검증

- [ ] 28개 (서울 + 27) JSON 모두 validateCity 통과
- [ ] 분기 갱신 시 직전 분기 대비 변동 ≤ 30% (별도 스크립트)

---

## 15. Property-based / Fuzz 테스트

`fast-check` 라이브러리 사용 (선택).

### 15.1 format

- [ ] `forall n: integer in [-1e10, 1e10], formatKRW(n)` 는 0을 throw 하지 않으며 string 반환
- [ ] `forall m: float in [0.01, 100], formatMultiplier(m)` 는 `↑` 또는 `↓` 또는 `1.0` 으로 시작
- [ ] `formatKRW(formatKRWInverse(formatKRW(n)))` round-trip (역함수가 있다면)

### 15.2 currency

- [ ] `forall (v, c): convertToKRW(v, c, fx) >= 0` (음수 금액 throws 외)
- [ ] `forall (v, c1, c2): convertToKRW(convertFromKRW(v, c1), c2)` 일관 (간접 환율)

### 15.3 compare

- [ ] `forall persona, city: getCardListForPersona(persona)` 는 항상 일관된 길이 (5 또는 6)
- [ ] `computeMonthlyTotal(student, ...) ≤ computeMonthlyTotal(worker, ...) + ε` 같은 invariant (해당되면)

---

## 16. 정책 결정 (테스트로 강제)

### 16.1 즐겨찾기 상한

- 정책: **50개**, 51번째 add → 거부 + 토스트 안내
- 테스트 케이스 §9.6 필수

### 16.2 최근 본 도시

- 정책: max 5, FIFO, dedup (재진입 시 최신 위치)
- 테스트 §9.7

### 16.3 학비 계산 기준

- 정책: 도시별 첫 등록 학교 (배열 인덱스 0) 의 학사 학비
- 학사 없으면 첫 학교 첫 level
- 테스트 §9.3

### 16.4 환율 stale 임계

- 정책: 24h 초과 시 캐시 사용 + 경고 배지. 7일 초과 시 비교값 계산 보류
- 테스트 §9.2 / §10.7

### 16.5 통화 코드 정규화

- 정책: 입력 시 `.toUpperCase().trim()`. lowercase / trailing space 정상 처리
- 테스트 §9.2

### 16.6 막대 폭 클램프 (`DiffBar`)

- 정책: `barRatio` 를 [0, 1] 로 클램프 (옛 `HeroCard` 듀얼 막대의 "합 ≠ 1 이면 정규화" 는 ADR-103 step 7 로 삭제)
- 테스트 §9.20.0f

### 16.7 캐시 우선순위 (data.ts)

- 정책: 캐시 → 시드 → 네트워크 → 에러
- 단, 사용자 수동 새로고침 시: 네트워크 → 캐시 → 시드 → 에러 (반대 순)
- 테스트 §9.4

---

## 17. 엣지 케이스 체크리스트

각 화면·기능에서 의식적으로 검증:

### 17.1 네트워크

- [ ] 오프라인 진입 → 시드 사용
- [ ] 진입 후 오프라인 전환 → stale 캐시 + 경고
- [ ] 느린 네트워크 (3G) → skeleton 길게 표시
- [ ] 5xx 응답 → 시드 fallback
- [ ] timeout → 시드 fallback

### 17.2 데이터

- [ ] 모든 카테고리 동일 값 → 막대 폭 일관 (둘 다 100%)
- [ ] city.rent 모든 필드 null → 카드 미표시 또는 "데이터 없음"
- [ ] city.tuition 빈 배열 → 학비 카드 미표시 (페르소나=student)
- [ ] visa 데이터 없음 → visa 카드 미표시
- [ ] city 데이터 필드 누락 → 스키마 검증 fail

### 17.3 환율

- [ ] FX 결측 → "?" 표기, 앱 동작 유지
- [ ] FX 값 0 → throws InvalidFx
- [ ] FX 값 음수 → throws

### 17.4 사용자 입력

- [ ] 검색 빈 문자열 → 전체 표시
- [ ] 검색 공백만 → 전체 표시
- [ ] 검색 특수문자 → escape 처리, 결과 0
- [ ] 검색 매우 긴 입력 (1000자) → throttle / 안정 동작
- [ ] 검색 한글+영문 혼합 → 부분 매칭

### 17.5 상태

- [ ] 페르소나 mid-session 변경 → Compare 카드 즉시 갱신
- [ ] 즐겨찾기 add 직후 뒤로 → 홈 카운트 갱신
- [ ] 빠른 연타 (즐겨찾기 ⭐ × 10): debounce 또는 idempotent 결과

### 17.6 디바이스·환경

- [ ] iPhone SE (작은 화면): 5화면 모두 squeeze 없이
- [ ] iPad: 폰 레이아웃 유지 (확장 미지원 v1.0)
- [ ] iOS 15 (최저 지원): 정상
- [ ] Android API 26 (최저): 정상
- [ ] 다크 모드 시도 (시스템): 라이트 강제 (ADR-016)
- [ ] 시스템 언어 영어: 한국어 UI 유지 (한국어 강제)

### 17.7 시간

- [ ] DST 전환: 영향 없음 (KST 단일)
- [ ] 자정 경계: 캐시 TTL 정확
- [ ] 연말 → 연초: 날짜 표시 정확

### 17.8 한국어 처리

- [ ] 한국어 + 영문 혼합 ("Vancouver 밴쿠버"): 검색 매칭
- [ ] 한국어 + 이모지: 표시 정상
- [ ] 한자 (없음 정책)
- [ ] 자모 분리 (검색 시 "ㅁ" 입력): 정책 (정상 무시)

### 17.9 매우 긴/큰 값

- [ ] 도시명 매우 김 ("샌프란시스코 베이"): 줄임
- [ ] 가격 매우 큼 (월세 1억+): formatKRW 정상
- [ ] 배수 매우 큼 (10×): formatMultiplier `"↑10.0×"`
- [ ] 매우 작음 (0.05×): `"↓0.1×"` (반올림)

### 17.10 Race conditions

자동·수동 액션 동시 발생 시:

- [ ] 즐겨찾기 토글 + 페르소나 변경 동시: 두 변경 모두 반영, store 일관성 유지
- [ ] 페르소나 변경 + Compare 화면 진입 동시: 새 페르소나 카드 구성 (mid-session reactive)
- [ ] 데이터 새로고침 진행 중 사용자 다시 새로고침 탭: 첫 번째 fetch 완료까지 대기 (in-flight dedup)
- [ ] 백그라운드 fetch + 사용자 수동 새로고침 동시: 둘 다 안전, 결과 일관
- [ ] 검색 입력 중 빠르게 다른 도시 탭: navigation 안 됨 (debounce)
- [ ] 즐겨찾기 0 → 1 → 0 빠른 토글 (3회): 최종 상태 정확
- [ ] AsyncStorage 동시 쓰기 (페르소나 + 즐겨찾기 동시 store update): 둘 다 영속화
- [ ] 오프라인 → 온라인 전환 직후 사용자 새로고침: 자동 fetch + 사용자 fetch 합류

### 17.11 장기 세션 (long-running)

- [ ] 1시간 사용 시뮬레이션 (Maestro/Detox 또는 수동): 메모리 누수 < 50MB 증가
- [ ] 모든 28개 도시 한 번씩 비교 → 메모리 OK
- [ ] 페르소나 변경 100회: store 누수 없음
- [ ] 즐겨찾기 add/remove 1000회: AsyncStorage 일관성

### 17.12 기종별 매트릭스 (수동 e2e)

베타 단계에서 검증할 기종 매트릭스:

| 기종                    | OS         | 화면  | 검증 항목                                         |
| ----------------------- | ---------- | ----- | ------------------------------------------------- |
| iPhone SE (3rd)         | iOS 17     | 4.7"  | 작은 화면 squeeze 없음, hero 카드 한 줄 유지      |
| iPhone 12               | iOS 17     | 6.1"  | 표준                                              |
| iPhone 16 Pro Max       | iOS 18     | 6.9"  | dynamic island 안 가림                            |
| iPad (10th gen)         | iPadOS 17  | 10.9" | 폰 레이아웃 유지 (확장 X), safe area              |
| Pixel 6                 | Android 14 | 6.4"  | 표준 안드로이드                                   |
| Pixel 9 Pro Fold        | Android 15 | 폴드  | 폴드 시 폰 레이아웃, 펼침 시 폰 레이아웃 (확장 X) |
| Galaxy S24              | Android 14 | 6.2"  | 삼성 OneUI                                        |
| Galaxy S22 (lower spec) | Android 13 | 6.1"  | 저사양 디바이스 콜드스타트 ≤4초                   |

각 기종에서 §18 골든패스 + 음의 흐름 + 접근성 검증.

### 17.13 자동화 엣지 케이스

- [ ] API 응답 한 도시 결측: 다른 도시는 정상, 결측 도시 errors 추가
- [ ] API 응답 shape 변경: 해당 source 실패, 다른 source 영향 없음
- [ ] API 키 만료 (200 with error message in body): 인식 + errors
- [ ] 정기 갱신 시점 직전 직후 PR 생성 충돌: peter-evans action 자동 처리
- [ ] 워크플로우 실패 후 재실행: 재시도 가능, 멱등
- [ ] outlier PR 미머지 상태에서 다음 분기 갱신: 동일 PR update 또는 새 PR (정책 §9-A.18)
- [ ] HTTP 검증서 만료 (정부 사이트 일부): fetch 실패 → fallback
- [ ] 정부 페이지 일시 다운 (점검): 재시도 후 errors

### 17.14a Cold start (cities/\*.json 비어있음)

- [ ] 첫 사용자 첫 실행: AsyncStorage 비어있음 → 1차 fetch 시도 → 실패 → 시드 사용 → OfflineBadge 표시
- [ ] 자동화 1회 도는 후 진입: cities/\*.json 채워짐 → fetch 성공 → 시드 무시
- [ ] 시드도 비어있음 (빌드 사고): ErrorView fatal "데이터를 불러올 수 없어요" + [재시도] (이론 케이스, EAS Build 가 검증)
- [ ] M6 출시 전 시드 검증: assets/data/seed/all.json 28개 도시 모두 포함

### 17.14b 디자인 mock 텍스트 vs strings.ko 일치

- [ ] `scripts/validate_strings.mjs` 실행 시 mismatch 0
- [ ] 디자인 변경 시 strings.ko 도 함께 갱신 (PR 자동 검증)

### 17.14 인디케이터 표시 정확성

- [ ] 오프라인 진입: OfflineBadge 즉시 표시
- [ ] 오프라인 → 온라인 복귀: OfflineBadge 사라짐 + 자동 fetch 트리거
- [ ] 환율 stale (>24h): inline 배지 표시
- [ ] 데이터 갱신 실패 후 재시도 성공: 배지 사라짐
- [ ] 페르소나 변경: PersonaTag 즉시 갱신
- [ ] 데이터 갱신 후 FreshnessBadge 분기 표기 갱신

---

## 18. 수동 e2e 체크리스트

자동화 어려운 시나리오. Phase 7 step2 / 출시 전 베타 단계에서 시뮬레이터·실기기로 검증.

### 18.1 골든 패스

- [ ] 첫 실행: 온보딩 → 유학생 선택 → 홈
- [ ] 홈에서 "밴쿠버" 검색 → 비교 화면 진입
- [ ] Compare: 환율 표시 / 5 카드 / 출처
- [ ] 식비 카드 탭 → 상세 → 식재료 8개
- [ ] 뒤로 → Compare → ⭐ 추가
- [ ] 홈: 즐겨찾기 카드 표시
- [ ] 설정 → "취업자" 변경 → 비교 재진입 → 카드 구성 변경

### 18.2 음의 흐름

- [ ] 비행기 모드: 시드로 동작
- [ ] 비행기 모드 → 정상: 데이터 stale 갱신
- [ ] 앱 강제 종료 → 재실행: 즐겨찾기·페르소나 유지
- [ ] iPhone SE: 모든 화면 squeeze 없이
- [ ] iPad: 폰 레이아웃
- [ ] 다크 모드: 라이트 강제

### 18.3 접근성

- [ ] VoiceOver 켠 채 5화면 탐색 가능
- [ ] VoiceOver 켠 채 시트(`BottomSheet` — 비교 탭 도시 목록·학비 선택) 안의 제목·줄·버튼을 차례로 읽고 '시트 닫기' 로 닫을 수 있다 (2026-12-14 backdrop 형제 구조 — 접근성 트리로만 확인했다. Android TalkBack·세금 선택 창은 미확인)
- [ ] 모든 카드 라벨 의미 있음
- [ ] 다이나믹 타입 최대 모든 화면 가독
- [ ] 색맹 시뮬레이터: 배수 정보 손실 없음

### 18.4 한국어

- [ ] 모든 폰트가 한국어 자모 정상 렌더
- [ ] 만/천 단위 포매팅 정확
- [ ] 도시·국가명 한국어 우선

### 18.5 인터랙션

- [ ] 카드 탭 micro-interaction (scale-down 100ms)
- [ ] 가로 스크롤 감속 자연스러움
- [ ] 토스트 2.5s dismiss
- [ ] 시트 swipe-to-dismiss

### 18.6 데이터

- [ ] 5개 도시(밴쿠버·도쿄·베를린·뉴욕·호치민) 비교 시각 일관
- [ ] 각 도시 각 카테고리 hot 규칙 정확
- [ ] 출처 링크 외부 브라우저 열림

### 18.7 출처·개인정보 화면 (ADR-071)

인앱 화면 3종(`/sources`, `/sources/[cityId]`, `/privacy`). 진입점은 설정 메뉴뿐 — Compare "출처 보기 →" 는 v1.0 비활성이다.

- [ ] 설정 "데이터 출처 보기" 우측 수가 실제 보유 데이터를 반영 (번들 시드만이면 10개 → 새로고침 후 증가)
- [ ] 탭 → `/sources` 진입: 서울이 맨 위, 이후 북미→유럽→아시아→오세아니아→중동, 권역 안은 가나다 순
- [ ] 도시 행 탭 → `/sources/[cityId]`: 카테고리 그룹 헤더(아이콘 + 라벨)가 월세→식비→교통→학비→비자 순. 출처가 없는 그룹은 아예 렌더 안 됨 — 세금(tax)은 전 도시, 서울은 학비·비자도 없음
- [ ] 긴 출처명이 말줄임 없이 여러 줄로 전부 보임 (ADR-070 원문 유지)
- [ ] "페이지 열기 →" 탭 → 외부 브라우저가 **해당 기관 공식 페이지**로 열림 (github.com 아님 — ADR-071 결정 4)
- [ ] `/sources` 하단 `Rates By Exchange Rate API` 탭 → exchangerate-api.com 이 외부 브라우저로 열림 (ADR-076 필수 표기)
- [ ] 상단 ← / iOS swipe-back: 도시별 출처 → 출처 목록 → 설정 순으로 복귀 (모달 swipe-down dismiss 아님)
- [ ] 비행기 모드에서도 두 출처 화면이 정상 렌더 (외부 링크만 실패 → "링크 열기 실패" Alert)
- [ ] 설정 "개인정보 처리방침" 탭 → **앱을 벗어나지 않고** `/privacy` 화면이 열림
- [ ] `/privacy`: 섹션 번호 1.~8. 순서대로, 부제 `마지막 갱신 YYYY-MM-DD` 가 `docs/privacy-policy.html` 라이브 페이지와 동일
- [ ] `/privacy` 이메일 블록 탭 → 메일 앱 컴포저 (실패 시 "링크 열기 실패" Alert). 그 외 본문은 탭 반응 없음
- [ ] `/privacy` 본문에 "페르소나 / 유학생 / 취업자" 문구가 없음 (ADR-067 · ADR-072)

### 18.8 출시 전 (M6)

- [ ] 5명 이상 베타 테스터 24h 사용 후 크래시 0
- [ ] TestFlight / Internal Play 설치 정상
- [ ] 스토어 메타데이터 + 스크린샷 + 개인정보 처리방침 URL 동작
- [ ] 심사 거절 사유 (RELEASE.md §6) 모두 검증

### 18.9 광고·동의 흐름 (ADR-077)

Maestro 로 자동화하지 않는다 (§18-A.1). dev build(테스트 광고 단위) 기준. ATT·GDPR 폼은 AdMob 콘솔에 실제 App ID 와 IDFA 설명·GDPR 메시지가 게시돼 있어야 뜬다 — 샘플 App ID 빌드에서는 (1)·(2) 의 폼이 나오지 않는다.

- [ ] (1) iOS 첫 실행(앱 삭제 후 재설치) → 도시 선택 → Compare 에서 IDFA 설명 메시지 → ATT 시스템 알림 순서. 온보딩 화면 위에서는 아무 프롬프트도 뜨지 않음. 허용·거부 각각 하단 배너 표시
- [ ] (2) EEA 지역 시뮬레이션: `src/lib/ads.native.ts` 의 `AdsConsent.gatherConsent()` 에 `{ debugGeography: AdsConsentDebugGeography.EEA, testDeviceIdentifiers: [...] }` 를 **로컬에서만 임시로** 넘긴다 (옵션 타입은 `AdsConsent.requestInfoUpdate` 와 같은 `AdsConsentInfoOptions`. 코드에 dev 전용 경로는 없다 — 커밋 금지). GDPR 동의 폼 표시 + 설정 "광고 개인정보 설정"(`menu-ads-privacy`) 메뉴 노출 → 탭 시 개인정보 옵션 폼 열림
- [ ] (3) 비행기 모드: 홈·비교·상세의 배너 슬롯 높이 0 (레이아웃이 광고 도입 전과 동일), 앱 동작 정상
- [ ] (4) 온보딩·설정·출처(`/sources`, `/sources/[cityId]`)·개인정보(`/privacy`) 화면에 배너 없음
- [ ] (5) 홈·비교·상세의 로딩(skeleton)·에러(ErrorView) 화면에 배너 없음

### 18.10 도시끼리 비교 (ADR-089)

자동 flow(`03-compare/city-pair*`, `05-detail/city-pair-tuition`, `04-favorites-recent/tabs-compare-*`)가 경로는 덮는다. 아래는 색·레이아웃·실데이터 조합처럼 flow 가 못 보는 것.

- [ ] 비교 탭 → 두 칸 선택 → "비교하기" → `A vs B` 비교 화면. hero 왼쪽 라벨·카드 왼쪽 라벨·제목이 **모두 기준 도시**(서울 하드코딩 잔존 없음)
- [ ] 부제가 두 도시 통화를 다 보여준다 (`1 CAD = …원 · 1 JPY = …원 · MM-DD`). 통화가 같으면 한 번만, KRW 는 생략, **한 줄에 들어간다**(iPhone SE 포함)
- [ ] 카드 탭 → 상세. 학비 상세에 **도시별 선택 줄 2개** → 한쪽만 학교를 바꾸면 그 열의 값·배수만 바뀐다 (반대쪽 값 불변). 선택은 서울 모드 화면에도 그대로 반영된다 (도시별 store 공유)
- [ ] 상세 하단 출처가 **도시별 2묶음**으로 모두 보인다 (ADR-076 — 화면에 나온 값의 출처는 화면에 있어야 한다)
- [ ] 도시끼리 비교 화면의 "기타 알아보기" 줄에 두 도시 금액이 도시 이름과 함께 나오고, 긴 도시 이름(샌프란시스코)에서도 금액이 잘리지 않는다 (ADR-108)
- [ ] 도시끼리 모드에 즐겨찾기 별이 없고, 홈 "최근 본 도시"에 도시끼리 쌍이 쌓이지 않는다
- [ ] 서울을 **오른쪽** 칸에 넣어도 `서울 vs <도시>` (서울 모드)로 열린다. 칸의 좌우 순서는 고른 그대로
- [ ] 비교 탭 선택 화면에 **광고 배너가 없다** (ADR-089 — 광고는 `/compare/[cityId]` 쪽)
- [ ] 서울 모드 회귀: 홈 검색·즐겨찾기 탭·온보딩으로 들어간 `서울 vs X` 비교·상세의 값·문구·배치가 ADR-089 이전과 동일
- [ ] 한쪽만 결측인 조합은 현재 실데이터로 발생하지 않는다 (Jest fixture 전용 — §9.24 / §9.25). 자동 갱신으로 구멍이 생기면 `—` + 배수 없음 + hero 합계 제외를 눈으로 확인

---

## 18-A. 자동 E2E (Maestro)

시뮬레이터에서 앱을 실제 구동하는 end-to-end 층. dev build(`expo run:ios`) + Maestro 로 번들 ID launch, 플로우 YAML 구동. **러너 설정·전제**는 `.maestro/README.md`, **배치별 실행 런북·문서-구현 격차**는 `.maestro/PLAN.md`. 도입 근거 ADR-066.

### 18-A.1 정책

- **앵커·리터럴 단일 출처 = 실제 구현 코드**(PRD/UI_GUIDE 스펙 아님). 스펙과 구현이 갈리는 항목은 구현 기준으로 검증하고 격차는 PLAN.md 로 추적.
- **결정성:** 실시간 환율 의존 값(정확한 배수·KRW)은 단정 금지 — 방향(↑/↓)·정규식 패턴·testID 구조만 검증. 도시는 번들 시드(`data/seed/all.json` — ADR-074 이후 전량, 지금 28개) 보장 도시 중 `seoul`/`vancouver` 우선. **예외:** 두 도시의 통화가 같으면 KRW 환산이 약분돼 배수가 환율과 무관해진다 — 밴쿠버·토론토(둘 다 CAD)의 학비 배수는 리터럴로 단정한다 (`city-pair-tuition`).
- **독립성:** 각 flow 는 `launchApp: clearState` 로 시작해 독립. 온보딩·Compare 진입은 `common/` 서브플로우(runFlow 전용, 워크스페이스 글롭 제외) 재사용.
- **자동 검증 밖(한계):** 색 토큰/그림자/애니메이션/햅틱/폰트 → §18(수동) + `07-visual-a11y` screenshot 수동 리뷰로 보완. `tax` 카테고리는 데이터 부재로 no-data 경로만 검증 가능.
- **광고는 E2E 단언 대상 아님** — 테스트 광고도 네트워크 의존이라 비결정적. `ad-banner` testID 는 존재 확인용으로만. 동의 폼(ATT·GDPR)은 수동 체크 (§18.9). Maestro `launchApp` 기본 permissions 가 추적 권한을 미리 허용해 ATT 는 flow 안에서 구조적으로 뜨지 않는다 (ADR-077).

### 18-A.2 재사용 서브플로우 (`.maestro/common/`)

- [x] `onboard.yaml` — clearState 런치 → 온보딩 → `PERSONA` env 선택 → 홈 (runFlow 전용)
- [x] `open-vancouver-compare.yaml` — 홈 검색으로 밴쿠버 Compare 진입 (runFlow 전용)
- [x] `open-vancouver-toronto-compare.yaml` — 비교 탭 선택 화면에서 밴쿠버·토론토를 골라 **도시끼리** Compare 진입 (ADR-089, runFlow 전용 · 전제 = `compare-tab-screen`)

### 18-A.3 인벤토리 (배치별)

각 flow 는 저작 완료(작성), 검증은 다른 세션에서 하나씩 수행 → 통과 시 `[x]`.

> **2026-12-14 실기 일괄 실행** — 03-compare 6개·05-detail 8개 전부 통과, 04 의 `tabs-compare-*` 2개와
> `07-visual-a11y/screenshots` 11컷도 통과. ADR-103 step 7 때 도시 목록 시트(`compare-tab-picker-body`)에서 막히던
> `city-pair`·`city-pair-seoul-normalize`·`city-pair-tuition` 은 flow 가 아니라 `BottomSheet` 의 접근성 결함
> (backdrop 이 본체를 자식으로 감쌈)이 원인이었고 같은 날 고쳤다 — `.maestro/PLAN.md §1-A`.

**smoke** (`.maestro/smoke.yaml`)

- [x] 런치 → 온보딩 → 도시 선택(밴쿠버) → Compare 직행 (파이프라인 sanity, persona-removal step 8)

**01-onboarding**

- [x] `city-select` — 도시 선택 온보딩 → Compare 진입 + 즐겨찾기 반영 (persona-removal step 8; 옛 persona-student/worker/unknown/change 대체)
- [x] `onboarding-once` — clearState 없이 재실행 시 온보딩 skip (onboarded 영속)

**02-home**

- [x] `search-hangul` — '밴쿠버' 검색 → 결과 → Compare 진입 (검색 후 hideKeyboard 필요)
- [x] `search-english-and-clear` — 'van'(name.en) 매칭 + clear 로 리셋 (hideKeyboard 필요)
- [x] `search-empty` — 무매칭 → '검색 결과가 없어요'
- [x] `region-filter` — 북미/유럽/전체 pill 로 밴쿠버 노출/미노출 토글 (전체는 scrollUntilVisible)
- [x] `empty-states` — 즐겨찾기/최근 빈 상태 문구 (다중 라인 → DOTALL 정규식)

**03-compare**

- [x] `open-and-hero` — Compare 환율 띠(`compare-rate`, ADR-103 step 4) + 합계 카드 + 통합 6 카테고리 카드 (persona-removal step 8 / step 4 에서 실기 재통과)
- [x] `unified-categories` — 통합 뷰 6 카테고리 모두 표시 (persona-removal step 8; 옛 persona-card-diff 대체)
- [x] `multiplier-encoding` — 차이 표기 3중 인코딩(접근성). ADR-103 step 4 로 단정 대상이 hero 의 `↑\d.*×` 에서 **월세 카드의 차이 표기**(`compare-pair-rent-diff` = `[+−]\d+%|\d\.\d배|비슷`)로 바뀌었다 — 파일 이름은 유지. 카드 Pressable 의 `accessibilityLabel` 이 자식 텍스트를 가릴까 염려했으나 실기에서 `-diff` 는 트리에 노출된다(GOTCHAS §5 와 다른 사례)
- [x] `back-nav` — 상단바 뒤로가기 → 홈
- [x] `city-pair` — 비교 탭에서 두 도시 선택 → `/compare/toronto?base=vancouver` (제목 `밴쿠버 vs 토론토`, 별 없음, tax 카드 숨김, 뒤로 가면 두 칸 유지) — ADR-089
- [x] `city-pair-seoul-normalize` — 서울을 **오른쪽** 칸에 넣어도 서울 모드(`/compare/tokyo`)로 열림(`서울 vs 도쿄` + 별 복귀), 칸의 좌우 순서는 고른 그대로 — ADR-089

**04-favorites-recent**

- [x] `favorite-toggle` — ⭐ 추가/제거 → 홈 즐겨찾기 카드 반영 (복귀 후 검색어 clear 필요)
- [x] `recent-tracking` — Compare 진입 → 최근 본 목록 + 설정 통계 (복귀 후 검색어 clear 필요)
- [x] `tabs-compare-empty` — 비교 탭 선택 화면의 빈 상태: 두 칸 빈 칸 + `비교하기` 비활성(탭해도 전환 없음) + 옛 Alert 미표시 (ADR-089 로 `tabs-empty-alert` 대체 · 탭 라벨은 `'비교'`)
- [x] `favorites-tab-list` — 즐겨찾기 탭 → 목록 → 행 탭 → Compare (ADR-084)
- [x] `tabs-compare-select` — 최근 본 도시가 있어도 비교 탭은 redirect 하지 않고 선택 화면 (ADR-089 로 `tabs-populated-redirect` 대체 · redirect 부활 회귀 가드)

**05-detail**

- [x] `category-food` — 식비 상세: 외식/식재료 섹션 + 출처 + 뒤로
- [x] `category-transport` — 교통 상세 (ADR-103 step 2): Compare 교통 카드 → `detail-hero` + "평균" + `detail-rate` + `detail-transport-list` + `detail-row-monthlyPass` + `detail-sources` → 뒤로 Compare 복귀 (step 3 에서 실기 통과)
- [x] `rent-inline-cycle` — 월세 상세 (ADR-103 step 3): `detail-rent-list` → 줄 탭으로 주거형태 단일 선택, 요약 카드 문구 반영(`.*1베드룸 월세는.*` → `.*셰어하우스 월세는.*`, ADR-060). Maestro 텍스트 단정은 전체 매칭이라 앞뒤 `.*` 필요
- [x] `tuition-sheet` — 학비 서울 기준 상세 (ADR-103 step 5): `detail-tuition-list` → **학교 줄 탭으로 바로 선택**(`detail-row-tuition-SFU` → 요약 카드 `.*학비 · SFU.*`, 시트 안 열림) → 맨 아래 "직접 입력" 줄(`detail-picker-change-tuition`) → 시트가 **입력 모드**(`학비 직접 입력`, 학교 목록 부재) → 저장 → `.*학비 · 직접 입력.*` (ADR-061 의 시트 preset 경로는 §9.20.5 Jest 가 맡는다. 파일 이름은 PLAN.md 배치 인덱스 때문에 유지)
- [x] `tax-nodata` — deep link 진입 → 세금 데이터 없음 안내 문구 + **`직접 입력` 버튼(`detail-picker-empty-tax`)·글자 부재** 검증 (딥링크 의존). 2026-12-14 에 버튼을 없애면서 시트 오픈 단정을 부재 단정으로 바꿨다 (ADR-103)
- [x] `category-visa` — 비자 상세 (ADR-110 — 신청 수수료만): Compare 비자 줄(화면 밖이라 scrollUntilVisible) → `detail-hero` + `밴쿠버 비자 신청 수수료` + `한 번 드는 비용` + `detail-rate` + 목록 없음(`detail-visa-list` notVisible) + `detail-sources` → 뒤로 Compare 복귀
- [x] `sources` — 상세 하단 출처 띠 (`detail-source-0` + `M월 D일 갱신`). ADR-102 로 '출처 N개' 헤더가 없어졌고 step 6 으로 그 표기를 쓰는 카테고리가 하나도 남지 않았다
- [x] `city-pair-tuition` — 도시끼리 학비 상세: 요약 카드 `.*학비는 밴쿠버보다.*` + `detail-tuition-list`, 도시별 선택 줄 2개, 밴쿠버만 SFU 로 변경 → 차이 `+33%`→`+88%` (`detail-row-tuition-pair-diff`, ADR-103 step 5 로 `-mult` 배수 `↑1.3×`/`↑1.9×` 에서 바뀌었다), 토론토 시트엔 토론토 학교만 (ADR-089 · 두 도시 모두 CAD 라 차이가 환율 무관)

**06-settings**

- [x] `overview` — 데이터 최신화 카드/통계/메뉴 4종/푸터 (persona-removal step 8; 버전 'v1.0.0' rightText 는 접근성 미노출 → menu-app-info 로 검증)
- [x] `data-refresh` — 새로고침 → '갱신 실패' 미노출(네트워크 의존)
- [x] `external-links` — 설정에 남은 **유일한 외부 링크**인 `menu-feedback`(mailto) 이탈/복귀. ADR-071 로 `menu-privacy`·`menu-sources` 가 인앱 push 로 바뀌면서, `menu-privacy` 를 탭하고 `launchApp` → 홈을 단정하던 이전 판본은 통과하면서도 아무것도 검증하지 않는 false-green 이 되어 재작성했다(2026-09-07 검증 세션). 인앱 화면 검증은 08-sources-privacy 담당

**07-visual-a11y**

- [x] `screenshots` — 온보딩/홈/Compare/상세/시트/설정 + 출처 목록/도시별 출처/처리방침 **11컷** 캡처(시각 수동 리뷰; takeScreenshot 직후 탭은 조건부 재탭 가드). 08~10 컷은 ADR-071 신규 화면 — 도시는 밴쿠버를 골라 학비·비자 출처가 렌더되는지 함께 본다. **11 컷(`11-detail-rent`)은 ADR-103 step 7 신규** — 상세의 세 모양 가운데 '고르는 목록'(줄 탭 선택 + 진한 배경 표식, ADR-107 로 `✓` 없음)이 스크린샷에 빠져 있었다(차이 목록 = 04 식비, 금액 크기 목록 = 05 학비)

**08-sources-privacy** (ADR-071 신규 화면)

- [x] `sources-drilldown` — 설정 → `/sources` → `/sources/seoul` 2단계 드릴다운. 그룹·아이콘·출처 카드·갱신 주기 푸터 + **back 으로 목록 → 설정 단계별 복귀**(일반 Stack push 임을 검증 — modal 이면 목록을 건너뛰고 설정으로 떨어진다). 앵커 도시를 서울로 고정: 서울의 rent/food/transport 구성은 번들 시드와 원격 전량 데이터가 동일한 반면, 밴쿠버는 시드에만 `tax` 출처가 있어 그룹 존재 여부가 데이터 출처에 따라 갈린다
- [x] `privacy-page` — 설정 → `/privacy`. 섹션 8개·화면이 부여하는 번호(1.~8.)·`privacy-email-7`·`마지막 갱신 \d{4}-\d{2}-\d{2}`. **정본 문구를 flow 에 복사하지 않는다** — 방침 개정마다 flow 가 깨지고 그건 이 화면의 검증 대상이 아니다. 이메일 블록은 존재만 확인하고 탭하지 않는다(mailto 외부 전환이 후속 flow 를 오염시킴)

---

## 19. CI 고려사항

v1.0: 로컬 `npm test` 만. 매 step 의 AC 가 검증.

v1.x 도입 시 (별도 ADR 필요):

- 매 PR: `lint + typecheck + test + coverage` 필수 통과
- 매 main push: 추가로 EAS preview build (선택)
- 커버리지 임계 미만 → PR 차단
- 스냅샷 갱신은 별도 커밋 강제

---

## 20. 테스트 네이밍·구조 규약

```ts
describe('formatKRW', () => {
  describe('정상 케이스', () => {
    it('1만원 미만은 콤마 구분으로 표시', () => {
      expect(formatKRW(1234)).toBe('1,234원');
    });
  });
  describe('만 단위', () => {
    it('정수 만: "1만원"', () => {
      expect(formatKRW(10_000)).toBe('1만원');
    });
    it('소수 만: "1.2만원" (1자리 반올림)', () => {
      expect(formatKRW(12_499)).toBe('1.2만원');
    });
  });
  describe('에러 케이스', () => {
    it('NaN 입력 시 throws', () => {
      expect(() => formatKRW(NaN)).toThrow(InvalidNumberError);
    });
  });
});
```

규칙:

- `describe` 는 한국어 허용
- 테스트명은 **입력 → 기대 결과** 형식
- 한 `it` 당 하나의 의미적 assertion 그룹
- 에러 테스트는 항상 `toThrow(<ErrorClass>)` 까지 검증 (메시지만 검증 X)
- 중첩 depth 3 이상 금지 (가독성)
- 비동기는 `async/await` 일관 (.then 금지)

---

## 21. 본 문서 갱신

새 모듈·화면·정책 추가 시 본 문서의 §9 인벤토리에 항목을 함께 추가한다. PR/step 리뷰 시 "TESTING.md 인벤토리에 추가됐는가" 를 체크리스트로 확인. 누락 = step 미완료 (CLAUDE.md CRITICAL 로 박힘).

테스트가 깨질 때:

1. 의도된 변경인지 먼저 판별
2. 의도면 인벤토리·기대값 동시 갱신
3. 의도 아니면 (회귀): 코드 수정 + 추가 테스트로 보강

테스트는 살아있는 명세다. 실제 코드보다 먼저, 그리고 더 자주 갱신된다.
