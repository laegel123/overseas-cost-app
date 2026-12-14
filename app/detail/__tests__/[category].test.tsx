/**
 * Detail 화면 테스트 — step1.md 요구사항.
 *
 * 카테고리별 섹션 / row 갯수 / ErrorView / snapshot 검증.
 * compare 테스트 패턴 재사용 (mock, fixture).
 */

import * as React from 'react';

import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import {
  fetchExchangeRates as mockFetchExchangeRates,
  getCity as mockGetCity,
  getLastSync as mockGetLastSync,
  loadAllCities as mockLoadAllCities,
} from '@/lib';
import { useAdsStore, useRentChoiceStore, useTaxChoiceStore, useTuitionChoiceStore } from '@/store';

import { seoulValid } from '../../../src/__fixtures__/cities/seoul-valid';
import { tokyoValid } from '../../../src/__fixtures__/cities/tokyo-valid';
import { vancouverValid } from '../../../src/__fixtures__/cities/vancouver-valid';
import DetailScreen from '../[cityId]/[category]';

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);

jest.mock('expo-router', () => ({
  useRouter: () => ({
    back: mockBack,
    replace: mockReplace,
    canGoBack: mockCanGoBack,
  }),
  useLocalSearchParams: jest.fn(),
}));

jest.mock('@/lib', () => {
  const actual = jest.requireActual('@/lib');
  return {
    ...actual,
    loadAllCities: jest.fn(),
    getCity: jest.fn(),
    fetchExchangeRates: jest.fn(),
    getLastSync: jest.fn(),
  };
});

const { useLocalSearchParams } = jest.requireMock('expo-router');

const defaultFx = { KRW: 1, CAD: 980, USD: 1380 };

function setupMocks(overrides?: {
  cityId?: string;
  category?: string;
  seoul?: typeof seoulValid | undefined;
  city?: typeof vancouverValid | undefined;
  fx?: typeof defaultFx;
  lastSync?: string | null;
}) {
  const opts = {
    cityId: 'vancouver',
    category: 'food',
    seoul: seoulValid,
    city: vancouverValid,
    fx: defaultFx,
    lastSync: '2026-04-30T10:00:00.000Z',
    ...overrides,
  };

  (useLocalSearchParams as jest.Mock).mockReturnValue({
    cityId: opts.cityId,
    category: opts.category,
  });
  (mockLoadAllCities as jest.Mock).mockResolvedValue({});
  (mockGetCity as jest.Mock).mockImplementation((id: string) => {
    if (id === 'seoul') return opts.seoul;
    if (id === opts.cityId) return opts.city;
    return undefined;
  });
  (mockFetchExchangeRates as jest.Mock).mockResolvedValue(opts.fx);
  (mockGetLastSync as jest.Mock).mockResolvedValue(opts.lastSync);
}

const flushPromises = () => new Promise((r) => setImmediate(r));

async function flush() {
  await act(async () => {
    await flushPromises();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack.mockReturnValue(true);
  jest.useRealTimers();
  // ADR-060 / ADR-061 — 단일 선택 store 들. 테스트 격리 위해 reset.
  useRentChoiceStore.getState().reset();
  useTuitionChoiceStore.getState().reset();
  useTaxChoiceStore.getState().reset();
});

afterEach(() => {
  jest.useFakeTimers();
});

describe('DetailScreen', () => {
  describe('카테고리 검증', () => {
    it('알 수 없는 카테고리 → ErrorView', async () => {
      setupMocks({ category: 'unknown-cat' });
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
    });

    it('cityId 누락 → ErrorView', async () => {
      setupMocks();
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        cityId: undefined,
        category: 'food',
      });
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
    });

    it('도시 데이터 없음 → ErrorView', async () => {
      setupMocks({ city: undefined });
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
    });

    it('loadAllCities reject → ErrorView', async () => {
      setupMocks();
      (mockLoadAllCities as jest.Mock).mockRejectedValue(new Error('network error'));
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
    });

    it('fetchExchangeRates reject → ErrorView (PR #17 review 이슈 3)', async () => {
      setupMocks();
      (mockFetchExchangeRates as jest.Mock).mockRejectedValue(new Error('fx error'));
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
    });

    it('getLastSync reject → ErrorView', async () => {
      setupMocks();
      (mockGetLastSync as jest.Mock).mockRejectedValue(new Error('sync error'));
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
    });
  });

  describe('food 카테고리 (ADR-102 — 차이순 한 목록)', () => {
    // fixture (CAD 980): 식당 10,400 → 21,560 (2.1배) · 계란 2,600 → 7,350 (2.8배) ·
    // 라면 900 → 2,352 (2.6배) · 쌀 +50% · 닭고기 +43% · 식빵 +26% · 양파 +18% ·
    // 우유 +4% (비슷) · 카페 −0% (비슷) · 사과 8,000 → 5,880 (−27%)
    async function renderFood(overrides?: Parameters<typeof setupMocks>[0]) {
      setupMocks({ category: 'food', ...overrides });
      render(<DetailScreen />);
      await flush();
    }

    it('외식·식재료 묶음 없이 한 목록에 10 항목', async () => {
      await renderFood();
      expect(screen.queryByTestId('detail-section-외식')).toBeNull();
      expect(screen.queryByTestId('detail-section-식재료')).toBeNull();
      const list = screen.getByTestId('detail-food-list');
      expect(within(list).getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)).toHaveLength(10);
      expect(within(list).queryByText('차이가 큰 순서')).toBeNull();
      expect(within(list).queryByText(/\d+ 항목/)).toBeNull();
    });

    it('차이가 큰 순서 (비싼 것부터) 로 정렬', async () => {
      await renderFood();
      const ids = within(screen.getByTestId('detail-food-list'))
        .getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)
        .map((node) => node.props.testID);
      expect(ids).toEqual([
        'detail-row-eggs12',
        'detail-row-ramen',
        'detail-row-restaurantMeal',
        'detail-row-rice1kg',
        'detail-row-chicken1kg',
        'detail-row-bread',
        'detail-row-onion1kg',
        'detail-row-milk1L',
        'detail-row-cafe',
        'detail-row-apple1kg',
      ]);
    });

    it('행 — "서울 10,400원" + 도시 가격 원 단위 (만원 표기 없음) + 2배 이상은 "N.N배"', async () => {
      await renderFood();
      const row = screen.getByTestId('detail-row-restaurantMeal');
      expect(within(row).getByText('서울 10,400원')).toBeTruthy();
      expect(within(row).getByText('21,560원')).toBeTruthy();
      expect(within(row).getByText('2.1배')).toBeTruthy();
      expect(within(screen.getByTestId('detail-screen')).queryByText(/만원/)).toBeNull();
    });

    it('차이 표기 — 퍼센트 / 비슷(±5% 안) / 싼 항목', async () => {
      await renderFood();
      expect(screen.getByTestId('detail-row-rice1kg-diff').props.children).toBe('+50%');
      expect(screen.getByTestId('detail-row-milk1L-diff').props.children).toBe('비슷');
      expect(screen.getByTestId('detail-row-cafe-diff').props.children).toBe('비슷');
      expect(screen.getByTestId('detail-row-apple1kg-diff').props.children).toBe('−27%');
    });

    it('막대 — 2배를 넘는 차이는 끝까지 (100%), 싼 항목은 파랑·비싼 항목은 주황', async () => {
      await renderFood();
      const top = screen.getByTestId('detail-row-eggs12-bar');
      expect(top.props.style).toMatchObject({ width: '100%' });
      expect(top.props.className).toContain('bg-orange');
      // 최대 182.7% 지만 막대 끝은 100% 가 상한 — 사과 −26.5% ÷ 100% = 26.5%
      const apple = screen.getByTestId('detail-row-apple1kg-bar');
      expect(apple.props.className).toContain('bg-blue');
      expect(parseFloat(apple.props.style.width)).toBeCloseTo(26.5, 1);
      expect(screen.getByTestId('detail-row-cafe-bar').props.className).toContain('bg-gray-2');
    });

    it('축 안내 — 화살표 아이콘 + "쌈" / "비쌈" + 화살표 아이콘 (기준 도시는 화면 읽기용 라벨에만)', async () => {
      await renderFood();
      const axis = screen.getByTestId('detail-food-axis');
      expect(within(axis).getByText('쌈')).toBeTruthy();
      expect(within(axis).getByText('비쌈')).toBeTruthy();
      // 화살표는 글자가 아니라 선 아이콘 — 화면 읽기에서는 건너뛴다
      for (const side of ['left', 'right']) {
        const arrow = within(axis).getByTestId(`${axis.props.testID}-arrow-${side}`);
        expect(arrow.props.accessible).toBe(false);
        expect(arrow.props.importantForAccessibility).toBe('no');
      }
      expect(within(axis).queryByText(/[←→]/)).toBeNull();
      // 기준 도시는 화면에 없고 화면 읽기용 라벨에만 남는다
      expect(within(axis).queryByText(/서울/)).toBeNull();
      expect(axis.props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 서울보다 쌈, 오른쪽이면 비쌈',
      );
    });

    it('이모지 타일 없음 + 행은 Pressable 아님', async () => {
      await renderFood();
      expect(screen.queryByTestId('detail-row-restaurantMeal-emoji-box')).toBeNull();
      expect(
        screen.getByTestId('detail-row-restaurantMeal').props.accessibilityRole,
      ).toBeUndefined();
    });

    it('요약 카드 — 문구 · 평균 · 가장 비싼/싼 항목, 개수 칩·단가 합계 없음', async () => {
      await renderFood();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 식비는 서울보다')).toBeTruthy();
      // 평균 = (107.3 + 182.7 + 161.3 + 49.7 + 42.9 + 26 + 17.6 + 4.1 − 0.3 − 26.5) ÷ 10
      expect(within(screen.getByTestId('detail-hero-average')).getByText('+56%')).toBeTruthy();
      // 개수 칩은 없앴다 (주인 결정 2026-12-14)
      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(within(hero).queryByText(/^(비쌈|비슷|쌈) \d+$/)).toBeNull();
      expect(within(hero).getByText('계란 12개 2.8배')).toBeTruthy();
      expect(within(hero).getByText('사과 1kg −27%')).toBeTruthy();
      expect(within(hero).queryByText('항목 단가 합')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();
    });

    it('제목 아래 부제(환율) 없음 — 환율은 띠로: "1 CAD = 980원" + "4월 30일 기준"', async () => {
      await renderFood();
      const topbar = screen.getByTestId('detail-topbar');
      expect(within(topbar).getByText('식비 · 밴쿠버')).toBeTruthy();
      expect(within(topbar).queryByText(/CAD/)).toBeNull();

      const rate = screen.getByTestId('detail-rate');
      expect(within(rate).getByText('환율')).toBeTruthy();
      expect(collectTexts(screen.toJSON()).join('')).toContain('1 CAD = 980원');
      // 원화 금액만 굵게
      expect(within(rate).getByText('980원').props.className).toContain('font-manrope-bold');
      expect(screen.getByTestId('detail-rate-date').props.children).toBe('4월 30일 기준');
    });

    it('환율 띠 — 1원 미만 통화는 단위를 키운다: "1,000 VND = 53원" (ADR-102)', async () => {
      // 동 단위 가격 — CAD fixture 값을 그대로 쓰면 원화 환산이 0원이 된다.
      const toDong = (cad: number) => cad * 20_000;
      const { food } = vancouverValid;
      await renderFood({
        city: {
          ...vancouverValid,
          currency: 'VND',
          food: {
            restaurantMeal: toDong(food.restaurantMeal),
            cafe: toDong(food.cafe),
            groceries: Object.fromEntries(
              Object.entries(food.groceries).map(([key, value]) => [key, toDong(value as number)]),
            ) as typeof food.groceries,
          },
        },
        fx: { ...defaultFx, VND: 0.053 } as typeof defaultFx,
      });
      expect(collectTexts(screen.toJSON()).join('')).toContain('1,000 VND = 53원');
      expect(within(screen.getByTestId('detail-rate')).getByText('53원')).toBeTruthy();
    });

    it('lastSync 없음 → 날짜 자리에 "?"', async () => {
      await renderFood({ lastSync: null });
      expect(screen.getByTestId('detail-rate-date').props.children).toBe('기준일 ?');
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('갱신일 ?');
    });
  });

  describe('rent 카테고리 (ADR-103 — 고르는 차이 목록)', () => {
    // fx CAD=980 · 서울 모드. 서울 35만/65만/120만/180만 vs 밴쿠버 93.1만/176.4만/
    // 225.4만/333.2만 → 셰어 166% (2.7배) · 원룸 171.4% (2.7배) · 1베드 +88% · 2베드 +85%.
    // 합산 hero 는 의미가 없어 (한 사람이 4 형태 동시 거주 X) 요약 카드가 **고른 형태
    // 하나**를 말한다. 기본 선택 = 'share' (ADR-060), 줄 탭으로 교체.
    async function renderRent(overrides?: Parameters<typeof setupMocks>[0]) {
      setupMocks({ category: 'rent', ...overrides });
      render(<DetailScreen />);
      await flush();
    }

    it('옛 구성(섹션 묶음·이모지 타일·배수·hero footer)은 없고 한 목록에 4 항목', async () => {
      await renderRent();
      expect(screen.queryByTestId('detail-section-주거 형태')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();
      expect(screen.queryByTestId('detail-row-share-mult')).toBeNull();
      expect(screen.queryByTestId('detail-row-share-emoji-box')).toBeNull();

      const list = screen.getByTestId('detail-rent-list');
      expect(within(list).getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)).toHaveLength(4);
      expect(within(list).getByText('주거 형태'.toUpperCase())).toBeTruthy();
      expect(within(list).getByText('눌러서 선택')).toBeTruthy();
      expect(within(list).queryByText('차이가 큰 순서'.toUpperCase())).toBeNull();
      // 월세 화면에 만원 표기가 남지 않는다 (ADR-103 결정 2).
      expect(within(screen.getByTestId('detail-screen')).queryByText(/만원/)).toBeNull();
    });

    it('순서는 차이순이 아니라 고정 — 셰어 → 원룸 → 1베드 → 2베드 (주인 결정)', async () => {
      await renderRent();
      const ids = within(screen.getByTestId('detail-rent-list'))
        .getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)
        .map((node) => node.props.testID);
      expect(ids).toEqual([
        'detail-row-share',
        'detail-row-studio',
        'detail-row-oneBed',
        'detail-row-twoBed',
      ]);
    });

    it('행 — "서울 350,000원" + 도시 금액 원 단위 + 차이 표기 · 막대', async () => {
      await renderRent();

      const share = screen.getByTestId('detail-row-share');
      expect(within(share).getByText('셰어하우스')).toBeTruthy();
      expect(within(share).getByText('서울 350,000원')).toBeTruthy();
      expect(within(share).getByText('931,000원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-share-diff').props.children).toBe('2.7배');

      expect(
        within(screen.getByTestId('detail-row-oneBed')).getByText('서울 1,200,000원'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-row-oneBed')).getByText('2,254,000원'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-row-oneBed-diff').props.children).toBe('+88%');
      expect(screen.getByTestId('detail-row-twoBed-diff').props.children).toBe('+85%');

      // 막대 — 막대 끝은 100% 가 상한이라 원룸(171.4%)·셰어(166%) 둘 다 끝까지 차고
      // 숫자로 구분한다. 1베드(87.84%)는 그 비율 (정렬은 안 하지만 기준은 식비와 같다).
      expect(screen.getByTestId('detail-row-studio-bar').props.style).toMatchObject({
        width: '100%',
      });
      expect(screen.getByTestId('detail-row-studio-bar').props.className).toContain(
        'bg-orange',
      );
      expect(
        parseFloat(screen.getByTestId('detail-row-share-bar').props.style.width),
      ).toBe(100);
      expect(
        parseFloat(screen.getByTestId('detail-row-oneBed-bar').props.style.width),
      ).toBeCloseTo(87.84, 1);
    });

    it('축 안내 — 화살표 아이콘 + "쌈" / "비쌈" + 화살표 아이콘 (기준 도시는 화면 읽기용 라벨에만)', async () => {
      await renderRent();
      const axis = screen.getByTestId('detail-rent-axis');
      expect(within(axis).getByText('쌈')).toBeTruthy();
      expect(within(axis).getByText('비쌈')).toBeTruthy();
      // 화살표는 글자가 아니라 선 아이콘 — 화면 읽기에서는 건너뛴다
      for (const side of ['left', 'right']) {
        const arrow = within(axis).getByTestId(`${axis.props.testID}-arrow-${side}`);
        expect(arrow.props.accessible).toBe(false);
        expect(arrow.props.importantForAccessibility).toBe('no');
      }
      expect(within(axis).queryByText(/[←→]/)).toBeNull();
      // 기준 도시는 화면에 없고 화면 읽기용 라벨에만 남는다
      expect(within(axis).queryByText(/서울/)).toBeNull();
      expect(axis.props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 서울보다 쌈, 오른쪽이면 비쌈',
      );
    });

    it('요약 카드 — 고른 형태 하나의 차이 + 두 금액, "평균"·개수 칩·최고/최저 없음', async () => {
      await renderRent();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 셰어하우스 월세는 서울보다')).toBeTruthy();
      const average = screen.getByTestId('detail-hero-average');
      expect(within(average).getByText('2.7배')).toBeTruthy();
      expect(within(average).queryByText('평균')).toBeNull();

      expect(within(screen.getByTestId('detail-hero-line-0')).getByText('서울')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-0')).getByText('350,000원'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-1')).getByText('밴쿠버'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-1')).getByText('931,000원'),
      ).toBeTruthy();

      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(screen.queryByTestId('detail-hero-most-expensive')).toBeNull();
      expect(screen.queryByTestId('detail-hero-cheapest')).toBeNull();
    });

    it('고른 줄 표식 — 배경 bg-selected + accessibilityState.selected, 체크 표시 없음 (ADR-107)', async () => {
      await renderRent();

      const share = screen.getByTestId('detail-row-share');
      expect(share.props.className).toContain('bg-selected');
      expect(share.props.accessibilityState).toEqual({ selected: true });
      expect(within(share).queryByText('✓')).toBeNull();

      for (const key of ['studio', 'oneBed', 'twoBed']) {
        const row = screen.getByTestId(`detail-row-${key}`);
        expect(row.props.className).not.toContain('bg-selected');
        expect(row.props.accessibilityState).toEqual({ selected: false });
      }
      // 행 전체를 주황으로 칠하지 않는다 — 주황 막대가 묻힌다 (ADR-103).
      expect(share.props.className).not.toContain('bg-orange');
    });

    it('1베드룸 줄 탭 → 요약 카드 문구·차이·금액이 oneBed 로 갱신 + 표식 이동', async () => {
      await renderRent();

      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-row-oneBed'));
      });

      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 1베드룸 월세는 서울보다')).toBeTruthy();
      expect(within(screen.getByTestId('detail-hero-average')).getByText('+88%')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-0')).getByText('1,200,000원'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-1')).getByText('2,254,000원'),
      ).toBeTruthy();

      expect(screen.getByTestId('detail-row-share').props.className).not.toContain('bg-selected');
      expect(screen.getByTestId('detail-row-oneBed').props.className).toContain('bg-selected');
      expect(screen.getByTestId('detail-row-share').props.accessibilityState).toEqual({
        selected: false,
      });
      expect(screen.getByTestId('detail-row-oneBed').props.accessibilityState).toEqual({
        selected: true,
      });
      // 목록 순서는 선택과 무관하게 고정이다.
      expect(
        within(screen.getByTestId('detail-rent-list'))
          .getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)
          .map((node) => node.props.testID)[0],
      ).toBe('detail-row-share');
    });

    // PR #24 review 이슈 1 — Detail 의 selectedRow fallback 이 resolveRentChoice
    // 정책 (share → studio → oneBed → twoBed) 을 따르는지. 단순 rows[0] fallback
    // 이면 RENT_ROWS 정의 순서가 달라질 때 silently 어긋날 수 있다.
    it('store=oneBed + city.oneBed=null → resolveRentChoice fallback 으로 share 선택', async () => {
      useRentChoiceStore.getState().setRentChoice('oneBed');
      await renderRent({
        city: { ...vancouverValid, rent: { ...vancouverValid.rent, oneBed: null } },
      });

      expect(
        within(screen.getByTestId('detail-hero')).getByText('밴쿠버 셰어하우스 월세는 서울보다'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-row-share').props.className).toContain('bg-selected');
      // oneBed 행은 cityVal null 로 rows 에서 제외 (서울 모드 — rowValues 정책)
      expect(screen.queryByTestId('detail-row-oneBed')).toBeNull();
    });

    it('store 에 oneBed 가 미리 박혀 있으면 oneBed 기준으로 mount (영속화 — ADR-060)', async () => {
      useRentChoiceStore.getState().setRentChoice('oneBed');
      await renderRent();

      expect(
        within(screen.getByTestId('detail-hero')).getByText('밴쿠버 1베드룸 월세는 서울보다'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-row-oneBed').props.className).toContain('bg-selected');
    });

    it('탭으로 바꾼 선택은 store 에 반영된다 (Compare 화면 연동의 단일 출처)', async () => {
      await renderRent();

      expect(useRentChoiceStore.getState().rentChoice).toBe('share');

      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-row-twoBed'));
      });

      expect(useRentChoiceStore.getState().rentChoice).toBe('twoBed');
    });

    it('rent 줄은 Pressable (accessibilityRole=button), food 줄은 일반 View', async () => {
      await renderRent();
      expect(screen.getByTestId('detail-row-share').props.accessibilityRole).toBe('button');
      screen.unmount();

      setupMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();
      expect(
        screen.getByTestId('detail-row-restaurantMeal').props.accessibilityRole,
      ).toBeUndefined();
    });

    it('제목 아래 부제 없음 — 환율은 띠로, 출처는 기관 이름 띠로', async () => {
      await renderRent();
      const topbar = screen.getByTestId('detail-topbar');
      expect(within(topbar).getByText('월세 · 밴쿠버')).toBeTruthy();
      expect(within(topbar).queryByText(/CAD/)).toBeNull();

      expect(collectTexts(screen.toJSON()).join('')).toContain('1 CAD = 980원');
      expect(screen.getByTestId('detail-rate-date').props.children).toBe('4월 30일 기준');
      // rent 출처 = vancouver fixture 의 'CMHC Rental Market Survey'. 호스트가
      // `AGENCY_BY_HOST` 에 없어 줄인 이름 경로로 표시된다 (실데이터 월세 출처 호스트는
      // 전부 표에 있다 — §9.3.3).
      expect(
        within(screen.getByTestId('detail-source-0')).getByText('CMHC Rental Market Survey'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });

    it('주거 데이터가 하나도 없으면 빈 상태 문구 (요약 카드는 `—`)', async () => {
      await renderRent({
        city: {
          ...vancouverValid,
          rent: { share: null, studio: null, oneBed: null, twoBed: null },
        },
      });

      expect(
        within(screen.getByTestId('detail-rent-list')).getByText(
          '주거 데이터가 아직 준비되지 않았어요.',
        ),
      ).toBeTruthy();
      expect(screen.queryByTestId('detail-row-share')).toBeNull();
      expect(screen.queryByTestId('detail-rent-axis')).toBeNull();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 월세는 서울보다')).toBeTruthy();
      expect(within(screen.getByTestId('detail-hero-average')).getByText('—')).toBeTruthy();
    });

    it('광고 footer 는 그대로 (ADR-077 — ready 화면)', async () => {
      useAdsStore.setState({ status: 'ready', canRequestAds: true });
      await renderRent();
      expect(screen.getByTestId('ad-banner')).toBeTruthy();
      await act(async () => {
        useAdsStore.getState().reset();
      });
    });
  });

  describe('transport 카테고리 (ADR-103 — 식비와 같은 차이 목록 구성)', () => {
    // fixture (CAD 980 · 서울 모드): 정기권 65,000 → 102,900 (+58%) ·
    // 1회권 1,400 → 3,087 (2.2배) · 택시 기본요금 4,800 → 3,430 (−29%)
    async function renderTransport(overrides?: Parameters<typeof setupMocks>[0]) {
      setupMocks({ category: 'transport', ...overrides });
      render(<DetailScreen />);
      await flush();
    }

    it('옛 구성(섹션 묶음·이모지 타일·배수)은 없고 한 목록에 3 항목', async () => {
      await renderTransport();
      expect(screen.queryByTestId('detail-section-교통 수단')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();
      expect(screen.queryByTestId('detail-row-monthlyPass-mult')).toBeNull();
      expect(screen.queryByTestId('detail-row-monthlyPass-emoji-box')).toBeNull();

      const list = screen.getByTestId('detail-transport-list');
      expect(within(list).getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)).toHaveLength(3);
      expect(within(list).queryByText('차이가 큰 순서')).toBeNull();
      expect(within(list).queryByText(/\d+ 항목/)).toBeNull();
      // 교통 화면에 만원 표기가 남지 않는다 (ADR-103 결정 2).
      expect(within(screen.getByTestId('detail-screen')).queryByText(/만원/)).toBeNull();
    });

    it('차이가 큰 순서 (비싼 것부터) 로 정렬', async () => {
      await renderTransport();
      const ids = within(screen.getByTestId('detail-transport-list'))
        .getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)
        .map((node) => node.props.testID);
      expect(ids).toEqual([
        'detail-row-singleRide',
        'detail-row-monthlyPass',
        'detail-row-taxiBase',
      ]);
    });

    it('행 — "서울 65,000원" + 도시 가격 원 단위 + 차이 표기 · 막대', async () => {
      await renderTransport();

      const pass = screen.getByTestId('detail-row-monthlyPass');
      expect(within(pass).getByText('서울 65,000원')).toBeTruthy();
      expect(within(pass).getByText('대중교통 정기권')).toBeTruthy();
      expect(within(pass).getByText('102,900원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-monthlyPass-diff').props.children).toBe('+58%');

      const single = screen.getByTestId('detail-row-singleRide');
      expect(within(single).getByText('서울 1,400원')).toBeTruthy();
      expect(within(single).getByText('3,087원')).toBeTruthy();
      // 2배 이상 → 배수 표기 (`isHot` 판정, ADR-102 결정 2)
      expect(screen.getByTestId('detail-row-singleRide-diff').props.children).toBe('2.2배');

      const taxi = screen.getByTestId('detail-row-taxiBase');
      expect(within(taxi).getByText('서울 4,800원')).toBeTruthy();
      expect(within(taxi).getByText('3,430원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-taxiBase-diff').props.children).toBe('−29%');

      // 막대 — 2배를 넘는 1회권(120.5%)은 끝까지 (막대 끝 상한 100% — 택시 −28.5% → 28.5%), 싼 항목은 파랑·비싼 항목은 주황
      const top = screen.getByTestId('detail-row-singleRide-bar');
      expect(top.props.style).toMatchObject({ width: '100%' });
      expect(top.props.className).toContain('bg-orange');
      const taxiBar = screen.getByTestId('detail-row-taxiBase-bar');
      expect(taxiBar.props.className).toContain('bg-blue');
      expect(parseFloat(taxiBar.props.style.width)).toBeCloseTo(28.5, 1);
    });

    it('축 안내 — 화살표 아이콘 + "쌈" / "비쌈" + 화살표 아이콘 (기준 도시는 화면 읽기용 라벨에만)', async () => {
      await renderTransport();
      const axis = screen.getByTestId('detail-transport-axis');
      expect(within(axis).getByText('쌈')).toBeTruthy();
      expect(within(axis).getByText('비쌈')).toBeTruthy();
      // 화살표는 글자가 아니라 선 아이콘 — 화면 읽기에서는 건너뛴다
      for (const side of ['left', 'right']) {
        const arrow = within(axis).getByTestId(`${axis.props.testID}-arrow-${side}`);
        expect(arrow.props.accessible).toBe(false);
        expect(arrow.props.importantForAccessibility).toBe('no');
      }
      expect(within(axis).queryByText(/[←→]/)).toBeNull();
      // 기준 도시는 화면에 없고 화면 읽기용 라벨에만 남는다
      expect(within(axis).queryByText(/서울/)).toBeNull();
      expect(axis.props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 서울보다 쌈, 오른쪽이면 비쌈',
      );
    });

    it('요약 카드 — "밴쿠버 교통은 서울보다" (조사 `은`) · 평균 · 가장 비싼/싼 항목, 개수 칩 없음', async () => {
      await renderTransport();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 교통은 서울보다')).toBeTruthy();
      // 평균 = (120.5 + 58.31 − 28.54) ÷ 3 = 50.09
      expect(within(screen.getByTestId('detail-hero-average')).getByText('+50%')).toBeTruthy();
      // 개수 칩은 없앴다 (주인 결정 2026-12-14)
      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(within(hero).queryByText(/^(비쌈|비슷|쌈) \d+$/)).toBeNull();
      expect(within(hero).getByText('1회권 2.2배')).toBeTruthy();
      expect(within(hero).getByText('택시 기본요금 −29%')).toBeTruthy();
    });

    it('제목 아래 부제 없음 — 환율은 띠로: "1 CAD = 980원" + "4월 30일 기준"', async () => {
      await renderTransport();
      const topbar = screen.getByTestId('detail-topbar');
      expect(within(topbar).getByText('교통 · 밴쿠버')).toBeTruthy();
      expect(within(topbar).queryByText(/CAD/)).toBeNull();

      const rate = screen.getByTestId('detail-rate');
      expect(within(rate).getByText('환율')).toBeTruthy();
      expect(collectTexts(screen.toJSON()).join('')).toContain('1 CAD = 980원');
      expect(screen.getByTestId('detail-rate-date').props.children).toBe('4월 30일 기준');
    });

    it('출처 띠 — 기관 한글 이름(굵게)·영문(옅게), "출처 N개" 헤더 없음', async () => {
      await renderTransport();
      const band = screen.getByTestId('detail-sources');
      expect(within(band).getByText('출처')).toBeTruthy();
      // transport 출처 = vancouver fixture 의 'TransLink' (translink.ca)
      expect(collectTexts(screen.toJSON()).join('')).toContain('트랜스링크 TransLink');
      expect(screen.getByTestId('detail-source-0').props.className).toContain(
        'font-manrope-bold',
      );
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
      expect(within(band).queryByText(/출처 \d+개/)).toBeNull();
      expect(within(band).queryByText(/›/)).toBeNull();
    });

    it('환율 띠 — 1원 미만 통화는 단위를 키운다: "1,000 VND = 53원"', async () => {
      // 동 단위 요금 — CAD fixture 값을 그대로 쓰면 원화 환산이 0원이 된다.
      const toDong = (cad: number) => cad * 20_000;
      const { transport } = vancouverValid;
      await renderTransport({
        city: {
          ...vancouverValid,
          currency: 'VND',
          transport: {
            monthlyPass: toDong(transport.monthlyPass),
            singleRide: toDong(transport.singleRide),
            taxiBase: toDong(transport.taxiBase),
          },
        },
        fx: { ...defaultFx, VND: 0.053 } as typeof defaultFx,
      });
      expect(collectTexts(screen.toJSON()).join('')).toContain('1,000 VND = 53원');
      expect(within(screen.getByTestId('detail-rate')).getByText('53원')).toBeTruthy();
    });

    it('광고 footer 는 그대로 (ADR-077 — ready 화면)', async () => {
      useAdsStore.setState({ status: 'ready', canRequestAds: true });
      await renderTransport();
      expect(screen.getByTestId('detail-screen')).toBeTruthy();
      expect(screen.getByTestId('ad-banner')).toBeTruthy();
      // 마운트된 상태에서 store 를 되돌리면 리렌더가 나므로 act 안에서 되돌린다
      // (다른 광고 describe 들은 afterEach 에서 되돌려 act 경고를 남긴다).
      await act(async () => {
        useAdsStore.getState().reset();
      });
    });
  });

  describe('tuition 카테고리 — 서울 기준 모드 (ADR-103 결정 7 — 금액 크기 목록)', () => {
    // fx CAD=980 · 밴쿠버 fixture: UBC 연 45,000 / SFU 연 35,000.
    // 1년 금액 = 연 × 980 → UBC 44,100,000원 · SFU 34,300,000원 (ADR-109 — 월 환산 아님).
    // 서울 학비는 정책상 0원이라 **서울과 견주지 않는다** — 퍼센트·기준선 막대 없음.
    async function renderTuition(overrides?: Parameters<typeof setupMocks>[0]) {
      setupMocks({ category: 'tuition', ...overrides });
      render(<DetailScreen />);
      await flush();
    }

    it('옛 구성(섹션 묶음·이모지 타일·배수·hero footer·변경 줄 문구)은 없다', async () => {
      await renderTuition();
      expect(screen.queryByTestId('detail-section-학교별 1년 학비')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();
      expect(screen.queryByTestId('detail-row-tuition-UBC-mult')).toBeNull();
      expect(screen.queryByTestId('detail-row-tuition-UBC-emoji-box')).toBeNull();
      expect(screen.queryByText(/학교 변경/)).toBeNull();
      // 학비 화면에 만원 표기가 남지 않는다 (ADR-103 결정 2).
      expect(within(screen.getByTestId('detail-screen')).queryByText(/만원/)).toBeNull();
    });

    it('요약 카드 — "{도시} 학비 · {고른 학교}" / "1년 …원" / 서울 안내만 (금액 되풀이 없음)', async () => {
      await renderTuition();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 학비 · UBC')).toBeTruthy();
      expect(screen.getByTestId('detail-hero-amount').props.children).toBe(
        '1년 44,100,000원',
      );
      expect(screen.getByTestId('detail-hero-note').props.children).toBe(
        '서울 기준은 0원으로 봅니다',
      );
    });

    it('퍼센트 차이·기준선 막대·"서울 …원" 줄이 없다 (서울 0원과는 견줄 수 없다)', async () => {
      await renderTuition();
      const list = screen.getByTestId('detail-tuition-list');
      expect(within(list).queryByText(/%/)).toBeNull();
      expect(screen.queryByTestId('detail-row-tuition-UBC-diff')).toBeNull();
      expect(screen.queryByTestId('detail-tuition-axis')).toBeNull();
      expect(
        within(screen.getByTestId('detail-screen')).queryByText(/서울 0원/),
      ).toBeNull();
      // 개수 칩·최고/최저 줄도 없다 (금액만 말하는 카드).
      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(screen.queryByTestId('detail-hero-average')).toBeNull();
    });

    it('목록 — 머리 "학교별 1년 학비" (개수 글자 "N곳" 없음), 금액이 큰 순서', async () => {
      await renderTuition();
      const list = screen.getByTestId('detail-tuition-list');
      expect(within(list).getByText('학교별 1년 학비'.toUpperCase())).toBeTruthy();
      expect(within(list).queryByText('2곳')).toBeNull();
      expect(
        within(list)
          .getAllByTestId(/^detail-row-tuition-[^-]+$/)
          .map((node) => node.props.testID),
      ).toEqual(['detail-row-tuition-UBC', 'detail-row-tuition-SFU']);
    });

    it('행 — 학교 이름 + 1년 금액 + 단위 "1년"', async () => {
      await renderTuition();
      const ubc = screen.getByTestId('detail-row-tuition-UBC');
      expect(within(ubc).getByText('UBC')).toBeTruthy();
      expect(within(ubc).getByText('44,100,000원')).toBeTruthy();
      expect(within(ubc).getByText('1년')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-row-tuition-SFU')).getByText('34,300,000원'),
      ).toBeTruthy();
    });

    it('막대 — 가장 비싼 학교가 가득 차고 나머지는 금액 비율 (남색, 주황·파랑 아님)', async () => {
      await renderTuition();
      const ubcBar = screen.getByTestId('detail-row-tuition-UBC-bar');
      expect(ubcBar.props.style).toMatchObject({ width: '100%' });
      expect(ubcBar.props.className).toContain('bg-apricot');
      expect(ubcBar.props.className).not.toContain('bg-orange');
      expect(ubcBar.props.className).not.toContain('bg-blue');
      // SFU = 35 / 45
      expect(
        parseFloat(screen.getByTestId('detail-row-tuition-SFU-bar').props.style.width),
      ).toBeCloseTo(77.78, 1);
    });

    it('고른 줄 표식 — 배경 bg-selected + accessibilityState.selected, "선택" 글자 없음 (ADR-107)', async () => {
      await renderTuition();
      const ubc = screen.getByTestId('detail-row-tuition-UBC');
      expect(ubc.props.className).toContain('bg-selected');
      expect(ubc.props.accessibilityState).toEqual({ selected: true });
      expect(within(ubc).queryByText('선택')).toBeNull();

      const sfu = screen.getByTestId('detail-row-tuition-SFU');
      expect(sfu.props.className).not.toContain('bg-selected');
      expect(sfu.props.accessibilityState).toEqual({ selected: false });
      expect(within(sfu).queryByText('선택')).toBeNull();
    });

    it('SFU 줄 탭 → store 갱신 + 요약 카드·표식이 SFU 로 (시트를 거치지 않는다)', async () => {
      await renderTuition();
      expect(screen.queryByTestId('detail-tuition-sheet-body')).toBeNull();

      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-row-tuition-SFU'));
      });

      expect(useTuitionChoiceStore.getState().choices['vancouver']).toEqual({
        kind: 'preset',
        school: 'SFU',
      });
      // 시트는 열리지 않는다 (줄 탭은 바로 선택).
      expect(screen.queryByTestId('detail-tuition-sheet-body')).toBeNull();

      expect(
        within(screen.getByTestId('detail-hero')).getByText('밴쿠버 학비 · SFU'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-hero-amount').props.children).toBe(
        '1년 34,300,000원',
      );
      expect(screen.getByTestId('detail-hero-note').props.children).toBe(
        '서울 기준은 0원으로 봅니다',
      );
      expect(screen.getByTestId('detail-row-tuition-SFU').props.className).toContain(
        'bg-selected',
      );
      expect(
        screen.getByTestId('detail-row-tuition-UBC').props.className,
      ).not.toContain('bg-selected');
      // 목록 순서는 선택과 무관하다 (금액 순서).
      expect(
        within(screen.getByTestId('detail-tuition-list'))
          .getAllByTestId(/^detail-row-tuition-[^-]+$/)
          .map((node) => node.props.testID)[0],
      ).toBe('detail-row-tuition-UBC');
    });

    it('store 에 SFU 가 미리 박혀 있으면 SFU 기준으로 mount (영속화 — ADR-061)', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'preset', school: 'SFU' });
      await renderTuition();
      expect(
        within(screen.getByTestId('detail-hero')).getByText('밴쿠버 학비 · SFU'),
      ).toBeTruthy();
    });

    describe('직접 입력 (주인 결정 2026-12-11)', () => {
      it('고른 값이 아니면 맨 아래 이름 + `›` 줄 (금액·막대 없음)', async () => {
        await renderTuition();
        const row = screen.getByTestId('detail-picker-change-tuition');
        expect(within(row).getByText('직접 입력')).toBeTruthy();
        expect(within(row).getByText('›')).toBeTruthy();
        expect(screen.queryByTestId('detail-picker-change-tuition-bar')).toBeNull();
      });

      it('줄 탭 → 시트가 **입력 모드**로 바로 열린다 (학교 목록을 거치지 않는다)', async () => {
        await renderTuition();
        await act(async () => {
          fireEvent.press(screen.getByTestId('detail-picker-change-tuition'));
        });
        expect(screen.getByTestId('detail-tuition-sheet-body')).toBeTruthy();
        expect(screen.getByTestId('detail-tuition-sheet-custom-input')).toBeTruthy();
        expect(screen.queryByTestId('detail-tuition-sheet-preset-UBC')).toBeNull();
      });

      it('직접 입력 값이 선택되면 그 줄이 고른 줄 + 금액·막대 + 요약 카드 갱신', async () => {
        await renderTuition();
        await act(async () => {
          useTuitionChoiceStore
            .getState()
            .setTuitionChoice('vancouver', { kind: 'custom', annual: 30000 });
        });

        const row = screen.getByTestId('detail-picker-change-tuition');
        expect(row.props.className).toContain('bg-selected');
        expect(row.props.accessibilityState).toEqual({ selected: true });
        expect(within(row).getByText('29,400,000원')).toBeTruthy();
        // 막대 기준(최댓값)에 직접 입력 값도 들어간다 — UBC 44,100,000 이 여전히 최대.
        expect(
          parseFloat(
            screen.getByTestId('detail-picker-change-tuition-bar').props.style.width,
          ),
        ).toBeCloseTo(66.67, 1);

        expect(
          within(screen.getByTestId('detail-hero')).getByText('밴쿠버 학비 · 직접 입력'),
        ).toBeTruthy();
        expect(screen.getByTestId('detail-hero-note').props.children).toBe(
          '서울 기준은 0원으로 봅니다',
        );
        // 학교 줄은 더 이상 고른 줄이 아니다.
        expect(
          screen.getByTestId('detail-row-tuition-UBC').props.className,
        ).not.toContain('bg-selected');
      });

      it('직접 입력 뒤 학교 줄을 누르면 preset 으로 돌아간다', async () => {
        await renderTuition();
        await act(async () => {
          useTuitionChoiceStore
            .getState()
            .setTuitionChoice('vancouver', { kind: 'custom', annual: 30000 });
        });
        await act(async () => {
          fireEvent.press(screen.getByTestId('detail-row-tuition-UBC'));
        });
        expect(useTuitionChoiceStore.getState().choices['vancouver']).toEqual({
          kind: 'preset',
          school: 'UBC',
        });
        expect(
          screen.getByTestId('detail-picker-change-tuition').props.className,
        ).not.toContain('bg-selected');
      });
    });

    describe('학비 데이터가 없는 도시', () => {
      const { tuition: _drop, ...vancouverNoTuition } = vancouverValid;

      it('빈 상태 문구만 — "직접 입력" 버튼 없음 (요약 카드 없음)', async () => {
        await renderTuition({ city: vancouverNoTuition as typeof vancouverValid });
        const list = screen.getByTestId('detail-tuition-list');
        expect(
          within(list).getByText('학비 데이터가 아직 준비되지 않았어요.'),
        ).toBeTruthy();
        // 데이터가 없으면 직접 입력도 계산할 수 없어 버튼을 두지 않는다 (ADR-103).
        expect(screen.queryByTestId('detail-picker-empty-tuition')).toBeNull();
        expect(within(list).queryByText('직접 입력')).toBeNull();
        expect(screen.queryByTestId('detail-hero')).toBeNull();
        expect(within(list).queryByText('2곳')).toBeNull();
      });

      it('직접 입력 값이 있으면 요약 카드 + "직접 입력" 줄 하나', async () => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('vancouver', { kind: 'custom', annual: 30000 });
        await renderTuition({ city: vancouverNoTuition as typeof vancouverValid });

        expect(
          within(screen.getByTestId('detail-hero')).getByText('밴쿠버 학비 · 직접 입력'),
        ).toBeTruthy();
        expect(screen.queryByTestId('detail-picker-empty-tuition')).toBeNull();
        const row = screen.getByTestId('detail-picker-change-tuition');
        expect(within(row).getByText('29,400,000원')).toBeTruthy();
        expect(
          screen.getByTestId('detail-picker-change-tuition-bar').props.style,
        ).toMatchObject({ width: '100%' });
      });
    });

    it('환율 띠 + 출처 띠 (제목 아래 부제 없음, 학비 출처는 줄인 이름)', async () => {
      await renderTuition();
      const topbar = screen.getByTestId('detail-topbar');
      expect(within(topbar).getByText('학비 · 밴쿠버')).toBeTruthy();
      expect(within(topbar).queryByText(/CAD/)).toBeNull();

      expect(collectTexts(screen.toJSON()).join('')).toContain('1 CAD = 980원');
      expect(screen.getByTestId('detail-rate-date').props.children).toBe('4월 30일 기준');
      // 학비 출처는 기관 표에 없다 (한 출처가 학교 여럿을 묶는다 — ADR-103) → 줄인 이름.
      expect(
        within(screen.getByTestId('detail-source-0')).getByText('UBC International Tuition'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });

    it('광고 footer 는 그대로 (ADR-077 — ready 화면)', async () => {
      useAdsStore.setState({ status: 'ready', canRequestAds: true });
      await renderTuition();
      expect(screen.getByTestId('ad-banner')).toBeTruthy();
      await act(async () => {
        useAdsStore.getState().reset();
      });
    });
  });

  describe('tax 카테고리 — 서울 기준 모드 (ADR-103 결정 7 — 학비와 같은 틀)', () => {
    // **v1.0 실데이터는 21개 도시 모두 tax 가 비어 있다** — 값이 있는 경로는 fixture
    // 전용이다. 밴쿠버 fixture tier: 60k@0.74 / 80k@0.70 / 100k@0.66 (CAD 980).
    // 월 세금 = 연봉 ÷ 12 × (1 − 실수령률) × 980 → 1,274,000 / 1,960,000 / 2,776,667.
    async function renderTax(overrides?: Parameters<typeof setupMocks>[0]) {
      setupMocks({ category: 'tax', ...overrides });
      render(<DetailScreen />);
      await flush();
    }

    it('실데이터 모양 (tax 없음) → 빈 상태 안내만 ("직접 입력" 버튼 없음), 띠는 그대로', async () => {
      const { tax: _drop, ...vancouverNoTax } = vancouverValid;
      await renderTax({ city: vancouverNoTax as typeof vancouverValid });

      expect(
        within(screen.getByTestId('detail-tax-list')).getByText(
          '세금 데이터가 아직 준비되지 않았어요.',
        ),
      ).toBeTruthy();
      // 눌러도 "지원되지 않아요" 로 끝나던 주황 버튼은 뺐다 (ADR-103, 주인 결정).
      expect(screen.queryByTestId('detail-picker-empty-tax')).toBeNull();
      expect(screen.queryByText('직접 입력')).toBeNull();
      expect(screen.queryByTestId('detail-hero')).toBeNull();
      // 환율 띠·출처 띠는 그린다 (세금 출처가 있는 도시).
      expect(screen.getByTestId('detail-rate')).toBeTruthy();
      expect(screen.getByTestId('detail-sources')).toBeTruthy();
    });

    it('옛 구성(섹션 묶음·배수·hero footer)은 없다', async () => {
      await renderTax();
      expect(screen.queryByTestId('detail-section-월 세금 (대략)')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();
      expect(screen.queryByTestId('detail-row-tax-60000-mult')).toBeNull();
      expect(screen.queryByText(/연봉 변경/)).toBeNull();
      expect(screen.queryByTestId('detail-tax-axis')).toBeNull();
    });

    it('요약 카드 — "{도시} 세금 · 연봉 …" / 월 세금 / 연 세금 + 서울 안내', async () => {
      await renderTax();
      const hero = screen.getByTestId('detail-hero');
      // 연봉 표기는 선택지의 **이름**이라 시트와 같은 만원 표기 그대로다 (주인 결정).
      expect(within(hero).getByText('밴쿠버 세금 · 연봉 5880만원')).toBeTruthy();
      expect(screen.getByTestId('detail-hero-amount').props.children).toBe(
        '월 1,274,000원',
      );
      expect(screen.getByTestId('detail-hero-note').props.children).toBe(
        '연 15,288,000원 · 서울 기준은 0원으로 봅니다',
      );
    });

    it('목록 — 머리 "연봉별 월 세금 (대략)" (개수 글자 "N개" 없음), 월 세금이 큰 순서', async () => {
      await renderTax();
      const list = screen.getByTestId('detail-tax-list');
      expect(
        within(list).getByText('연봉별 월 세금 (대략)'.toUpperCase()),
      ).toBeTruthy();
      expect(within(list).queryByText('3개')).toBeNull();
      expect(
        within(list)
          .getAllByTestId(/^detail-row-tax-\d+$/)
          .map((node) => node.props.testID),
      ).toEqual([
        'detail-row-tax-100000',
        'detail-row-tax-80000',
        'detail-row-tax-60000',
      ]);
      expect(
        within(screen.getByTestId('detail-row-tax-100000')).getByText('2,776,667원'),
      ).toBeTruthy();
      expect(
        screen.getByTestId('detail-row-tax-100000-bar').props.style,
      ).toMatchObject({ width: '100%' });
      expect(
        parseFloat(screen.getByTestId('detail-row-tax-60000-bar').props.style.width),
      ).toBeCloseTo(45.88, 1);
    });

    it('고른 줄은 기본 선택(첫 tier) — 금액 순서와 무관하게 표식이 붙는다', async () => {
      await renderTax();
      const picked = screen.getByTestId('detail-row-tax-60000');
      expect(picked.props.className).toContain('bg-selected');
      expect(picked.props.accessibilityState).toEqual({ selected: true });
      expect(
        screen.getByTestId('detail-row-tax-100000').props.className,
      ).not.toContain('bg-selected');
    });

    it('줄 탭 → setTaxChoice + 요약 카드 갱신 (시트를 거치지 않는다)', async () => {
      await renderTax();
      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-row-tax-80000'));
      });
      expect(useTaxChoiceStore.getState().choices['vancouver']).toEqual({
        kind: 'preset',
        annualSalary: 80000,
      });
      expect(screen.queryByTestId('detail-tax-sheet-body')).toBeNull();
      expect(
        within(screen.getByTestId('detail-hero')).getByText('밴쿠버 세금 · 연봉 7840만원'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-hero-amount').props.children).toBe(
        '월 1,960,000원',
      );
    });

    it('"직접 입력" 줄 → 시트가 입력 모드로 열리고, 값이 있으면 그 줄이 고른 줄', async () => {
      await renderTax();
      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-picker-change-tax'));
      });
      expect(screen.getByTestId('detail-tax-sheet-custom-input')).toBeTruthy();
      expect(screen.queryByTestId('detail-tax-sheet-preset-60000')).toBeNull();

      await act(async () => {
        useTaxChoiceStore
          .getState()
          .setTaxChoice('vancouver', { kind: 'custom', annualSalary: 75000 });
      });
      const row = screen.getByTestId('detail-picker-change-tax');
      expect(row.props.accessibilityState).toEqual({ selected: true });
      expect(within(row).getByText('1,592,500원')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero')).getByText(
          '밴쿠버 세금 · 연봉 7350만원 (직접 입력)',
        ),
      ).toBeTruthy();
    });
  });

  describe('visa 카테고리 — 서울 기준 모드 (ADR-103 결정 7 (가) — 학비와 같은 틀)', () => {
    // 서울에 비자 데이터가 없어 기준이 0원이다 — 서울과 견주지 않고 금액 크기만 본다
    // (옛 구성의 왼쪽 0원 + 배수 '신규' 는 없어졌다). 밴쿠버 fixture:
    // studentApplicationFee 150 / settlementApprox 1500 (CAD 980) → 147,000원 /
    // 1,470,000원, 합계 1,617,000원.
    async function renderVisa(overrides?: Parameters<typeof setupMocks>[0]) {
      setupMocks({ category: 'visa', ...overrides });
      render(<DetailScreen />);
      await flush();
    }

    it('옛 구성(섹션 묶음·이모지 타일·배수·"신규"·hero footer)은 없다', async () => {
      await renderVisa();
      expect(screen.queryByTestId('detail-section-비자/정착')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();
      expect(screen.queryByTestId('detail-row-visa-fee-mult')).toBeNull();
      expect(screen.queryByTestId('detail-row-visa-fee-emoji-box')).toBeNull();
      expect(screen.queryByText('신규')).toBeNull();
      // 비자 화면에 만원 표기가 남지 않는다 (ADR-103 결정 2).
      expect(within(screen.getByTestId('detail-screen')).queryByText(/만원/)).toBeNull();
    });

    it('요약 카드 — "{도시} 비자/정착 비용" / 두 항목 합계 / "한 번 드는 비용" 안내', async () => {
      await renderVisa();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버 비자/정착 비용')).toBeTruthy();
      // 합계 = 147,000 + 1,470,000. 한 번 드는 비용이라 "월" 을 붙이지 않는다.
      expect(screen.getByTestId('detail-hero-amount').props.children).toBe('1,617,000원');
      expect(screen.getByTestId('detail-hero-note').props.children).toBe(
        '한 번 드는 비용 · 서울 기준은 0원으로 봅니다',
      );
    });

    it('퍼센트 차이·기준선 막대·"서울 …원" 줄이 없다 (서울 0원과는 견줄 수 없다)', async () => {
      await renderVisa();
      const list = screen.getByTestId('detail-visa-list');
      expect(within(list).queryByText(/%/)).toBeNull();
      expect(screen.queryByTestId('detail-row-visa-fee-diff')).toBeNull();
      expect(screen.queryByTestId('detail-row-visa-settle-diff')).toBeNull();
      expect(screen.queryByTestId('detail-visa-axis')).toBeNull();
      expect(
        within(screen.getByTestId('detail-screen')).queryByText(/서울 0원/),
      ).toBeNull();
      // 개수 칩·최고/최저 줄도 없다 (금액만 말하는 카드).
      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(screen.queryByTestId('detail-hero-average')).toBeNull();
    });

    it('목록 — 머리 "항목별 비용" (개수 글자 없음), 금액이 큰 순서', async () => {
      await renderVisa();
      const list = screen.getByTestId('detail-visa-list');
      expect(within(list).getByText('항목별 비용')).toBeTruthy();
      expect(within(list).queryByText(/\d+ 항목/)).toBeNull();
      expect(
        within(list)
          .getAllByTestId(/^detail-row-visa-[a-z]+$/)
          .map((node) => node.props.testID),
      ).toEqual(['detail-row-visa-settle', 'detail-row-visa-fee']);
    });

    it('행 — 항목 이름 + 금액 + 단위 "1회"', async () => {
      await renderVisa();
      const settle = screen.getByTestId('detail-row-visa-settle');
      expect(within(settle).getByText('정착 비용 (대략)')).toBeTruthy();
      expect(within(settle).getByText('1,470,000원')).toBeTruthy();
      expect(within(settle).getByText('1회')).toBeTruthy();

      const fee = screen.getByTestId('detail-row-visa-fee');
      expect(within(fee).getByText('비자 신청 수수료')).toBeTruthy();
      expect(within(fee).getByText('147,000원')).toBeTruthy();
    });

    it('막대 — 큰 항목이 가득 차고 나머지는 금액 비율 (남색, 주황·파랑 아님)', async () => {
      await renderVisa();
      const settleBar = screen.getByTestId('detail-row-visa-settle-bar');
      expect(settleBar.props.style).toMatchObject({ width: '100%' });
      expect(settleBar.props.className).toContain('bg-apricot');
      expect(settleBar.props.className).not.toContain('bg-orange');
      expect(settleBar.props.className).not.toContain('bg-blue');
      // 수수료 = 147,000 / 1,470,000
      expect(
        parseFloat(screen.getByTestId('detail-row-visa-fee-bar').props.style.width),
      ).toBeCloseTo(10, 1);
    });

    it('고르는 동작이 없다 — 줄은 일반 View + 표식·직접 입력 없음', async () => {
      await renderVisa();
      const settle = screen.getByTestId('detail-row-visa-settle');
      expect(settle.props.accessibilityRole).toBeUndefined();
      expect(settle.props.accessibilityState).toBeUndefined();
      expect(settle.props.className).not.toContain('bg-selected');
      expect(within(settle).queryByText('선택')).toBeNull();
      expect(screen.queryByTestId('detail-picker-change-visa')).toBeNull();
      expect(screen.queryByTestId('detail-picker-empty-visa')).toBeNull();
    });

    it('한 항목만 있는 도시 — 있는 것만 그리고 합계도 그것만', async () => {
      await renderVisa({
        city: { ...vancouverValid, visa: { studentApplicationFee: 150 } },
      });
      expect(screen.getByTestId('detail-row-visa-fee')).toBeTruthy();
      expect(screen.queryByTestId('detail-row-visa-settle')).toBeNull();
      expect(screen.getByTestId('detail-hero-amount').props.children).toBe('147,000원');
      expect(
        within(screen.getByTestId('detail-visa-list')).queryByText(/\d+ 항목/),
      ).toBeNull();
      // 유일한 줄이 막대 기준이 된다.
      expect(screen.getByTestId('detail-row-visa-fee-bar').props.style).toMatchObject({
        width: '100%',
      });
    });

    it('비자 데이터 없는 도시 → 빈 상태 문구 (요약 카드·직접 입력 버튼 없음)', async () => {
      const { visa: _drop, ...vancouverNoVisa } = vancouverValid;
      await renderVisa({ city: vancouverNoVisa as typeof vancouverValid });

      const list = screen.getByTestId('detail-visa-list');
      expect(
        within(list).getByText('비자 데이터가 아직 준비되지 않았어요.'),
      ).toBeTruthy();
      expect(screen.queryByTestId('detail-hero')).toBeNull();
      expect(screen.queryByTestId('detail-picker-empty-visa')).toBeNull();
      expect(within(list).queryByText(/\d+ 항목/)).toBeNull();
      // 환율 띠·출처 띠는 그대로 그린다.
      expect(screen.getByTestId('detail-rate')).toBeTruthy();
      expect(screen.getByTestId('detail-sources')).toBeTruthy();
    });

    it('환율 띠 + 출처 띠 (제목 아래 부제 없음, 기관 이름은 "캐나다 이민부")', async () => {
      await renderVisa();
      const topbar = screen.getByTestId('detail-topbar');
      expect(within(topbar).getByText('비자/정착 · 밴쿠버')).toBeTruthy();
      expect(within(topbar).queryByText(/CAD/)).toBeNull();

      const texts = collectTexts(screen.toJSON()).join('');
      expect(texts).toContain('1 CAD = 980원');
      expect(texts).toContain('캐나다 이민부');
      expect(screen.getByTestId('detail-rate-date').props.children).toBe('4월 30일 기준');
      expect(within(screen.getByTestId('detail-source-0')).getByText(' IRCC')).toBeTruthy();
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });
  });

  describe('Hero / 출처', () => {
    it('요약 카드 mount', async () => {
      setupMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-hero')).toBeTruthy();
    });

    it('TopBar mount + 카테고리 라벨 포함', async () => {
      setupMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();
      expect(screen.getByTestId('detail-topbar')).toBeTruthy();
      // 식비 + 도시명 포함 검증 (TopBar title 텍스트)
      expect(screen.getByText(/식비.*밴쿠버/)).toBeTruthy();
    });

    it('food 출처 띠 (ADR-102): "출처" 태그 + 기관 한글 이름(굵게)·영문(옅게) 한 줄 + "M월 D일 갱신", 화살표 없음', async () => {
      setupMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();

      const band = screen.getByTestId('detail-sources');
      expect(within(band).getByText('출처')).toBeTruthy();
      // food 카테고리 → vancouver fixture 의 'Statistics Canada CPI' (statcan.gc.ca) 1개
      const source = screen.getByTestId('detail-source-0');
      expect(collectTexts(screen.toJSON()).join('')).toContain('캐나다 통계청 Statistics Canada');
      expect(source.props.className).toContain('font-manrope-bold');
      // 띠 폭을 넘는 이름은 자르지 않고 다음 줄로 넘긴다 (줄 수 제한 없음).
      expect(source.props.numberOfLines).toBeUndefined();
      expect(within(source).getByText(' Statistics Canada').props.className).toContain(
        'text-gray-2',
      );
      // 데이터의 출처 문자열(표 번호·추정치 안내 포함)은 띠에 내지 않는다.
      expect(within(band).queryByText(/CPI/)).toBeNull();
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
      // 출처를 눌러 여는 동작이 없으므로 › 도 없다.
      expect(within(band).queryByText(/›/)).toBeNull();
      expect(within(band).queryByText(/출처 \d+개/)).toBeNull();
    });

    it('food 출처 띠 — 긴 출처 문자열도 기관 이름만, 표에 없는 기관은 줄인 이름만', async () => {
      setupMocks({
        category: 'food',
        city: {
          ...vancouverValid,
          sources: [
            {
              category: 'food',
              name: 'Adapted from Statistics Canada, Table 18-10-0245-01 (주 평균 소매가 · 라면·외식·카페는 정적 추정치)',
              url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501',
              accessedAt: '2026-12-11',
            },
            {
              category: 'food',
              name: 'Unknown Bureau CPI + static estimates',
              url: 'https://example.org/',
              accessedAt: '2026-12-11',
            },
          ],
        },
      });
      render(<DetailScreen />);
      await flush();

      const texts = collectTexts(screen.toJSON()).join('|');
      expect(texts).toContain('캐나다 통계청');
      expect(texts).toContain('Unknown Bureau CPI');
      expect(texts).not.toContain('Table 18-10-0245-01');
      expect(texts).not.toContain('Adapted from');
      expect(texts).not.toContain('추정치');
      expect(texts).not.toContain('static estimates');
    });

    it('food 출처 0건 → 띠 안에 "출처 정보가 없어요"', async () => {
      setupMocks({ category: 'food', city: { ...vancouverValid, sources: [] } });
      render(<DetailScreen />);
      await flush();
      expect(
        within(screen.getByTestId('detail-sources')).getByText('출처 정보가 없어요'),
      ).toBeTruthy();
    });

    it('옛 구성의 출처 푸터("출처 N개" 헤더 + "갱신 MM-DD")는 어느 카테고리에도 없다', async () => {
      // step 6 으로 옛 구성 트리를 쓰는 카테고리가 사라졌다 — 마지막 본보기였던 비자도
      // 띠(`SourceBand`)를 쓴다.
      setupMocks({ category: 'visa' });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-sources')).toBeTruthy();
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
      expect(screen.queryByText(/갱신 \d{2}-\d{2}/)).toBeNull();
      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
    });

    it('제목 아래 환율 부제는 어느 카테고리에도 없다 (ADR-103 step 6 — 옛 구성 트리 소멸)', async () => {
      setupMocks({ category: 'visa' });
      render(<DetailScreen />);
      await flush();
      expect(
        within(screen.getByTestId('detail-topbar')).queryByText(/1 CAD = 980원/),
      ).toBeNull();
      expect(screen.getByTestId('detail-rate')).toBeTruthy();
    });

    it('출처 0건 카테고리(비자) → 띠 안에 "출처 정보가 없어요"', async () => {
      // sources 가 비어있는 도시로 override (vancouver fixture 에 모든 카테고리 source 존재).
      setupMocks({
        category: 'visa',
        city: { ...vancouverValid, sources: [] },
      });
      render(<DetailScreen />);
      await flush();
      expect(
        within(screen.getByTestId('detail-sources')).getByText('출처 정보가 없어요'),
      ).toBeTruthy();
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });
  });

  // ADR-077 — ready 상태 Screen 에만 footer 배선. AdBanner 는 mock 하지 않고 실제 컴포넌트 +
  // 전역 SDK mock 으로 렌더 (접힌 상태여도 testID 존재). 부재 케이스도 광고 store 를 ready 로
  // 주입해 "화면이 footer 를 안 붙였다" 만 검증한다.
  describe('광고 배너 (ADR-077)', () => {
    beforeEach(() => {
      useAdsStore.setState({ status: 'ready', canRequestAds: true });
    });

    afterEach(() => {
      useAdsStore.getState().reset();
    });

    it('ready 상태 → ad-banner 존재', async () => {
      setupMocks();
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen')).toBeTruthy();
      expect(screen.getByTestId('ad-banner')).toBeTruthy();
    });

    it('로딩 상태 → ad-banner 부재', async () => {
      setupMocks();
      (mockLoadAllCities as jest.Mock).mockReturnValue(new Promise(() => {}));
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen-loading')).toBeTruthy();
      expect(screen.queryByTestId('ad-banner')).toBeNull();
    });

    it('에러 상태 → ad-banner 부재', async () => {
      setupMocks({ city: undefined });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
      expect(screen.queryByTestId('ad-banner')).toBeNull();
    });

    it('광고 store idle → ready 화면에도 ad-banner 부재 (렌더 조건은 AdBanner 소유)', async () => {
      useAdsStore.getState().reset();
      setupMocks();
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen')).toBeTruthy();
      expect(screen.queryByTestId('ad-banner')).toBeNull();
    });
  });

  describe('핵심 contract (TESTING.md §6.3·§6.4 / PR #17 review 이슈 2)', () => {
    // 거대 트리 snapshot (이전 1226 라인) 대신 contract 단언 — pretty-format
    // ReactTestInstance fiber cyclic 직렬화 RangeError 회피. 시각 회귀 정밀
    // 검증은 v2 스크린샷 도구 (ADR-035) 후로 미룸.

    it('food — hero / 목록 / 출처 mount', async () => {
      setupMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-hero')).toBeTruthy();
      expect(screen.getByTestId('detail-food-list')).toBeTruthy();
      expect(screen.getByTestId('detail-row-restaurantMeal')).toBeTruthy();
      expect(screen.getByTestId('detail-row-milk1L')).toBeTruthy();
      expect(screen.getByTestId('detail-sources')).toBeTruthy();
    });

    it('visa — hero / 금액 크기 목록 (서울 기준 모드는 다른 골격)', async () => {
      setupMocks({ category: 'visa' });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-hero')).toBeTruthy();
      expect(screen.getByTestId('detail-visa-list')).toBeTruthy();
      expect(screen.getByTestId('detail-row-visa-fee')).toBeTruthy();
      expect(screen.getByTestId('detail-sources')).toBeTruthy();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 도시끼리 비교 (`?base=<id>`, ADR-089 / city-pair-compare step 3)
//
// 위 `describe('DetailScreen')` 의 케이스는 전부 서울 모드다 — 한 줄도 고치지
// 않고 통과해야 한다 ("서울 모드 무변경" 의 증거). 아래는 추가 케이스만 담는다.
// (식비 케이스는 ADR-102 로 화면 구성이 바뀌어 두 모드 모두 새 구성 기준이다.)
// ─────────────────────────────────────────────────────────────────────────────

/** JPY 환율 추가 — 도쿄 fixture 환산용. */
const pairFx = { ...defaultFx, JPY: 9 };

/** 양쪽 모두 세금 데이터가 없는 조합 (v1.0 실데이터 모양) — 빈 상태 검증용. */
const { tax: _vancouverTax, ...vancouverNoTax } = vancouverValid;

/** 학비 데이터가 없는 도쿄 — "한쪽만 결측" 조합 검증용. */
const { tuition: _tokyoTuition, ...tokyoNoTuition } = tokyoValid;

/** 세금 데이터가 있는 도쿄 — 데이터가 생겼을 때의 경로 (학비와 공유) 검증용. */
const tokyoWithTax: typeof tokyoValid = {
  ...tokyoValid,
  tax: [{ annualSalary: 5_000_000, takeHomePctApprox: 0.8 }],
};

function setupPairMocks(overrides?: {
  baseId?: string;
  cityId?: string;
  category?: string;
  base?: typeof vancouverValid | undefined;
  city?: typeof tokyoValid | undefined;
  fx?: typeof pairFx;
  lastSync?: string | null;
}) {
  const opts = {
    baseId: 'vancouver',
    cityId: 'tokyo',
    category: 'food',
    base: vancouverValid,
    city: tokyoValid,
    fx: pairFx,
    lastSync: '2026-04-30T10:00:00.000Z',
    ...overrides,
  };

  (useLocalSearchParams as jest.Mock).mockReturnValue({
    cityId: opts.cityId,
    category: opts.category,
    base: opts.baseId,
  });
  (mockLoadAllCities as jest.Mock).mockResolvedValue({});
  (mockGetCity as jest.Mock).mockImplementation((id: string) => {
    if (id === 'seoul') return seoulValid;
    if (id === opts.baseId) return opts.base;
    if (id === opts.cityId) return opts.city;
    return undefined;
  });
  (mockFetchExchangeRates as jest.Mock).mockResolvedValue(opts.fx);
  (mockGetLastSync as jest.Mock).mockResolvedValue(opts.lastSync);
}

/**
 * `render(...).toJSON()` 트리의 텍스트 노드를 순서대로 수집. 함수 prop (onPress 등)
 * 은 렌더마다 참조가 달라 트리 자체를 toEqual 로 비교할 수 없어, 사용자가 보는
 * 문자열만 뽑아 비교한다 (compare 테스트와 동일 헬퍼).
 */
function collectTexts(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap((child) => collectTexts(child));
  if (node !== null && typeof node === 'object') {
    return collectTexts((node as { children?: unknown }).children);
  }
  return [];
}

describe('DetailScreen — 도시끼리 모드 (`?base=`, ADR-089)', () => {
  describe('서울 모드 정규화', () => {
    it('`base` 생략과 `base=seoul` 이 같은 화면을 낸다', async () => {
      setupMocks({ category: 'food' });
      const first = render(<DetailScreen />);
      await flush();
      const withoutBase = collectTexts(first.toJSON());
      expect(withoutBase).toContain('밴쿠버 식비는 서울보다');
      first.unmount();

      setupMocks({ category: 'food' });
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        cityId: 'vancouver',
        category: 'food',
        base: 'seoul',
      });
      const second = render(<DetailScreen />);
      await flush();

      expect(collectTexts(second.toJSON())).toEqual(withoutBase);
    });

    it('cityId=seoul + base=tokyo → `/detail/tokyo/food` 로 replace (서울은 항상 기준)', async () => {
      setupPairMocks({ baseId: 'tokyo', cityId: 'seoul', base: tokyoValid });
      render(<DetailScreen />);
      await flush();

      expect(mockReplace).toHaveBeenCalledWith('/detail/tokyo/food');
      // 정규화 중에는 loading 유지 — 서울이 오른쪽인 화면을 그리지 않는다.
      expect(screen.getByTestId('detail-screen-loading')).toBeTruthy();
    });
  });

  describe('제목 · 환율 띠', () => {
    it('제목 = "{카테고리} · {기준} vs {대상}", hero 좌측 라벨 = 기준 도시 한글명', async () => {
      setupPairMocks({ category: 'rent' });
      render(<DetailScreen />);
      await flush();

      expect(
        within(screen.getByTestId('detail-topbar')).getByText('월세 · 밴쿠버 vs 도쿄'),
      ).toBeTruthy();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('밴쿠버')).toBeTruthy();
      expect(within(hero).getByText('도쿄')).toBeTruthy();
      expect(within(hero).queryByText('서울')).toBeNull();
    });

    // 제목 아래 부제(`1 CAD = 980원 · 04-30`)는 ADR-103 step 6 으로 사라졌다 — 두 통화
    // 표기와 "같으면 한 번만" 규칙은 아래 환율 띠 케이스가 그대로 이어받는다.
    it('food (ADR-102) — 제목은 그대로, 환율 띠에 두 통화 (기준 → 대상 순), 같으면 한 번만', async () => {
      setupPairMocks();
      const first = render(<DetailScreen />);
      await flush();

      const topbar = screen.getByTestId('detail-topbar');
      expect(within(topbar).getByText('식비 · 밴쿠버 vs 도쿄')).toBeTruthy();
      expect(within(topbar).queryByText(/CAD/)).toBeNull();
      expect(screen.getByTestId('detail-rate-CAD')).toBeTruthy();
      expect(screen.getByTestId('detail-rate-JPY')).toBeTruthy();
      expect(collectTexts(first.toJSON()).join('')).toContain('1 CAD = 980원1 JPY = 9원');
      first.unmount();

      setupPairMocks({ city: { ...tokyoValid, currency: 'CAD' } });
      render(<DetailScreen />);
      await flush();
      expect(screen.getAllByTestId(/^detail-rate-[A-Z]{3}$/)).toHaveLength(1);
    });
  });

  describe('식비 · 월세 · 교통 — 왼쪽 열이 기준 도시 값', () => {
    it('food 행 (ADR-102) — 밴쿠버 21,560원 → 도쿄 10,800원 (−50%), 문구·축도 기준 도시 이름', async () => {
      setupPairMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();

      const row = screen.getByTestId('detail-row-restaurantMeal');
      expect(within(row).getByText('밴쿠버 21,560원')).toBeTruthy();
      expect(within(row).getByText('10,800원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-restaurantMeal-diff').props.children).toBe('−50%');

      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('도쿄 식비는 밴쿠버보다')).toBeTruthy();
      expect(screen.getByTestId('detail-food-axis').props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈',
      );
      expect(within(screen.getByTestId('detail-screen')).queryByText(/서울/)).toBeNull();
    });

    it('food (ADR-102) — 한쪽만 결측인 행은 `—` + 차이·막대 없음 + 맨 뒤 + 평균 제외', async () => {
      // 라면은 스키마상 선택 항목 — 도쿄에서만 빠진 조합.
      const { ramen: _ramen, ...tokyoGroceries } = tokyoValid.food.groceries;
      setupPairMocks({
        category: 'food',
        city: { ...tokyoValid, food: { ...tokyoValid.food, groceries: tokyoGroceries } },
      });
      render(<DetailScreen />);
      await flush();

      const rows = within(screen.getByTestId('detail-food-list')).getAllByTestId(
        /^detail-row-[A-Za-z0-9]+$/,
      );
      expect(rows).toHaveLength(10);
      expect(rows[9]?.props.testID).toBe('detail-row-ramen');
      const ramen = screen.getByTestId('detail-row-ramen');
      expect(within(ramen).getByText('—')).toBeTruthy();
      expect(within(ramen).queryByText(/^0원$/)).toBeNull();
      expect(screen.queryByTestId('detail-row-ramen-diff')).toBeNull();
      expect(screen.queryByTestId('detail-row-ramen-bar')).toBeNull();
    });

    it('rent 행 (ADR-103) — 밴쿠버 931,000원 → 도쿄 585,000원 (−37%), 고정 순서 4행', async () => {
      setupPairMocks({ category: 'rent' });
      render(<DetailScreen />);
      await flush();

      const share = screen.getByTestId('detail-row-share');
      expect(within(share).getByText('밴쿠버 931,000원')).toBeTruthy();
      expect(within(share).getByText('585,000원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-share-diff').props.children).toBe('−37%');
      expect(screen.getByTestId('detail-row-studio-diff').props.children).toBe('−57%');

      // 순서는 차이순이 아니라 고정 (도시끼리 모드도 같다)
      expect(
        within(screen.getByTestId('detail-rent-list'))
          .getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)
          .map((node) => node.props.testID),
      ).toEqual([
        'detail-row-share',
        'detail-row-studio',
        'detail-row-oneBed',
        'detail-row-twoBed',
      ]);

      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('도쿄 셰어하우스 월세는 밴쿠버보다')).toBeTruthy();
      expect(within(screen.getByTestId('detail-hero-average')).getByText('−37%')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-0')).getByText('931,000원'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-1')).getByText('585,000원'),
      ).toBeTruthy();
      expect(screen.getByTestId('detail-rent-axis').props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈',
      );
      expect(within(screen.getByTestId('detail-screen')).queryByText(/서울/)).toBeNull();
    });

    it('rent (ADR-103) — 기준·대상을 맞바꾸면 차이가 뒤집힌다 (base=tokyo)', async () => {
      setupPairMocks({
        baseId: 'tokyo',
        cityId: 'vancouver',
        category: 'rent',
        base: tokyoValid,
        city: vancouverValid,
      });
      render(<DetailScreen />);
      await flush();

      const share = screen.getByTestId('detail-row-share');
      expect(within(share).getByText('도쿄 585,000원')).toBeTruthy();
      expect(within(share).getByText('931,000원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-share-diff').props.children).toBe('+59%');
    });

    it('rent (ADR-103) — 한쪽만 결측이면 `—` + 차이·막대 없음, 고른 줄이면 요약도 `—`', async () => {
      // 밴쿠버(기준)에만 셰어하우스가 없는 조합 — 선택은 대상 도시 기준이라 share 가
      // 그대로 고른 줄이 된다 (ADR-060 — resolveRentChoice(city.rent, …)).
      setupPairMocks({
        category: 'rent',
        base: { ...vancouverValid, rent: { ...vancouverValid.rent, share: null } },
      });
      render(<DetailScreen />);
      await flush();

      const share = screen.getByTestId('detail-row-share');
      expect(within(share).getByText('밴쿠버 —')).toBeTruthy();
      expect(within(share).getByText('585,000원')).toBeTruthy();
      expect(within(share).queryByText(/^0원$/)).toBeNull();
      expect(screen.queryByTestId('detail-row-share-diff')).toBeNull();
      expect(screen.queryByTestId('detail-row-share-bar')).toBeNull();

      // 고른 줄이 비교 불가 → 요약 카드의 큰 글자와 그쪽 금액 줄이 `—`
      expect(within(screen.getByTestId('detail-hero-average')).getByText('—')).toBeTruthy();
      expect(within(screen.getByTestId('detail-hero-line-0')).getByText('—')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-1')).getByText('585,000원'),
      ).toBeTruthy();
    });

    it('transport 행 (ADR-103) — 밴쿠버 102,900원 → 95,400원 (−7%), taxiBase 는 +31%', async () => {
      setupPairMocks({ category: 'transport' });
      render(<DetailScreen />);
      await flush();

      const pass = screen.getByTestId('detail-row-monthlyPass');
      expect(within(pass).getByText('밴쿠버 102,900원')).toBeTruthy();
      expect(within(pass).getByText('95,400원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-monthlyPass-diff').props.children).toBe('−7%');
      expect(screen.getByTestId('detail-row-taxiBase-diff').props.children).toBe('+31%');

      // 차이순 정렬도 기준 도시 기준 (택시만 비쌈 → 맨 위)
      const ids = within(screen.getByTestId('detail-transport-list'))
        .getAllByTestId(/^detail-row-[A-Za-z0-9]+$/)
        .map((node) => node.props.testID);
      expect(ids).toEqual([
        'detail-row-taxiBase',
        'detail-row-monthlyPass',
        'detail-row-singleRide',
      ]);

      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('도쿄 교통은 밴쿠버보다')).toBeTruthy();
      expect(screen.getByTestId('detail-transport-axis').props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈',
      );
      expect(within(screen.getByTestId('detail-screen')).queryByText(/서울/)).toBeNull();
    });

    it('transport (ADR-103) — 환율 띠에 두 통화, 출처 묶음 2개 (기관 이름)', async () => {
      setupPairMocks({ category: 'transport' });
      render(<DetailScreen />);
      await flush();

      expect(within(screen.getByTestId('detail-topbar')).queryByText(/CAD/)).toBeNull();
      expect(screen.getByTestId('detail-rate-CAD')).toBeTruthy();
      expect(screen.getByTestId('detail-rate-JPY')).toBeTruthy();

      const baseGroup = screen.getByTestId('detail-sources-city-vancouver');
      expect(within(baseGroup).getByText('밴쿠버')).toBeTruthy();
      expect(within(baseGroup).getByText(' TransLink')).toBeTruthy();
      const cityGroup = screen.getByTestId('detail-sources-city-tokyo');
      expect(within(cityGroup).getByText('도쿄')).toBeTruthy();
      expect(within(cityGroup).getByText(' Tokyo Metro · Osaka Metro')).toBeTruthy();
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });
  });

  describe('visa — 양쪽 모두 실제 값 (ADR-103 step 6 — 식비와 같은 차이 목록)', () => {
    // 밴쿠버(CAD 980) 147,000 / 1,470,000 vs 도쿄(JPY 9) 27,000 / 1,800,000
    // → 수수료 −82%, 정착 비용 +22%, 평균 −30%. 막대 끝 = 82%(최대 차이).
    it('요약 카드 — "{도시} 비자/정착은 {기준}보다" + 평균, 개수 칩·극값 줄은 없다', async () => {
      setupPairMocks({ category: 'visa' });
      render(<DetailScreen />);
      await flush();

      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('도쿄 비자/정착은 밴쿠버보다')).toBeTruthy();
      const average = screen.getByTestId('detail-hero-average');
      expect(within(average).getByText('평균')).toBeTruthy();
      expect(within(average).getByText('−30%')).toBeTruthy();
      // 개수 칩은 없앴다 (주인 결정 2026-12-14)
      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(within(hero).queryByText(/^(비쌈|비슷|쌈) \d+$/)).toBeNull();
      // 항목이 2개뿐이라 "가장 비싼/싼 항목" 줄은 바로 아래 목록과 같은 말이 된다
      // (ADR-103 결정 6).
      expect(screen.queryByTestId('detail-hero-most-expensive')).toBeNull();
      expect(screen.queryByTestId('detail-hero-cheapest')).toBeNull();
    });

    it('목록 2행 — 차이순 + 원 단위 금액 + 기준선 막대 (옛 배수·만원 없음)', async () => {
      setupPairMocks({ category: 'visa' });
      render(<DetailScreen />);
      await flush();

      const list = screen.getByTestId('detail-visa-list');
      expect(within(list).queryByText('차이가 큰 순서')).toBeNull();
      expect(within(list).queryByText(/\d+ 항목/)).toBeNull();
      expect(
        within(list)
          .getAllByTestId(/^detail-row-visa-[a-z]+$/)
          .map((node) => node.props.testID),
      ).toEqual(['detail-row-visa-settle', 'detail-row-visa-fee']);

      const fee = screen.getByTestId('detail-row-visa-fee');
      expect(within(fee).getByText('밴쿠버 147,000원')).toBeTruthy();
      expect(within(fee).getByText('27,000원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-visa-fee-diff').props.children).toBe('−82%');
      expect(screen.getByTestId('detail-row-visa-fee-bar').props.style).toMatchObject({
        width: '100%',
      });

      const settle = screen.getByTestId('detail-row-visa-settle');
      expect(within(settle).getByText('밴쿠버 1,470,000원')).toBeTruthy();
      expect(within(settle).getByText('1,800,000원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-visa-settle-diff').props.children).toBe(
        '+22%',
      );
      expect(
        parseFloat(screen.getByTestId('detail-row-visa-settle-bar').props.style.width),
      ).toBeCloseTo(27.5, 1);

      expect(screen.queryByTestId('detail-row-visa-fee-mult')).toBeNull();
      expect(screen.queryByTestId('detail-section-비자/정착')).toBeNull();
      expect(within(screen.getByTestId('detail-screen')).queryByText(/만원/)).toBeNull();
      expect(screen.getByTestId('detail-visa-axis').props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈',
      );
    });
  });

  describe('tuition — 도시별 선택 줄 (ADR-061 + ADR-089)', () => {
    it('선택 줄 2개 + 각 도시의 현재 선택 항목', async () => {
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      const basePicker = screen.getByTestId('detail-picker-city-vancouver');
      expect(within(basePicker).getByText('밴쿠버')).toBeTruthy();
      expect(within(basePicker).getByText('UBC')).toBeTruthy();
      const cityPicker = screen.getByTestId('detail-picker-city-tokyo');
      expect(within(cityPicker).getByText('도쿄')).toBeTruthy();
      expect(within(cityPicker).getByText('東京大学')).toBeTruthy();
      // 서울 모드 전용 UI 는 노출되지 않는다.
      expect(screen.queryByTestId('detail-picker-change-tuition')).toBeNull();
    });

    it('값 비교 행 1개 — 밴쿠버 44,100,000원 → 도쿄 4,822,200원 (−89%), 막대·축 안내', async () => {
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      const list = screen.getByTestId('detail-tuition-list');
      expect(
        within(list).getAllByTestId(/^detail-row-tuition-pair$/),
      ).toHaveLength(1);
      const row = screen.getByTestId('detail-row-tuition-pair');
      expect(within(row).getByText('1년 학비')).toBeTruthy();
      expect(within(row).getByText('밴쿠버 44,100,000원')).toBeTruthy();
      expect(within(row).getByText('4,822,200원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-tuition-pair-diff').props.children).toBe(
        '−89%',
      );
      // 막대 끝 = 그 화면의 최대 차이(89%)라 유일한 행이 끝까지 찬다 (ADR-103).
      expect(screen.getByTestId('detail-row-tuition-pair-bar').props.style).toMatchObject(
        { width: '100%' },
      );
      // 옛 구성 자취 없음
      expect(screen.queryByTestId('detail-row-tuition-pair-mult')).toBeNull();
      expect(screen.queryByTestId('detail-section-학교별 1년 학비')).toBeNull();
      expect(screen.queryByTestId('detail-hero-footer')).toBeNull();

      const axis = screen.getByTestId('detail-tuition-axis');
      expect(within(axis).getByText('쌈')).toBeTruthy();
      expect(within(axis).getByText('비쌈')).toBeTruthy();
      // 화살표는 글자가 아니라 선 아이콘 — 화면 읽기에서는 건너뛴다
      for (const side of ['left', 'right']) {
        const arrow = within(axis).getByTestId(`${axis.props.testID}-arrow-${side}`);
        expect(arrow.props.accessible).toBe(false);
        expect(arrow.props.importantForAccessibility).toBe('no');
      }
      expect(within(axis).queryByText(/[←→]/)).toBeNull();
      // 기준 도시는 화면에 없고 화면 읽기용 라벨에만 남는다
      expect(within(axis).queryByText(/밴쿠버/)).toBeNull();
      expect(axis.props.accessibilityLabel).toBe(
        '막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈',
      );
    });

    it('요약 카드 — "{도시} 학비는 {기준}보다" + 차이 + 금액 두 줄 (평균·칩 없음)', async () => {
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).getByText('도쿄 1년 학비는 밴쿠버보다')).toBeTruthy();
      const average = screen.getByTestId('detail-hero-average');
      expect(within(average).getByText('−89%')).toBeTruthy();
      expect(within(average).queryByText('평균')).toBeNull();

      expect(
        within(screen.getByTestId('detail-hero-line-0')).getByText('44,100,000원'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-1')).getByText('4,822,200원'),
      ).toBeTruthy();
      expect(screen.queryByTestId('detail-hero-chip-up')).toBeNull();
      expect(screen.queryByTestId('detail-hero-most-expensive')).toBeNull();
      // 목록 머리는 묶음 이름이고 오른쪽에 적을 것이 없다 (줄이 하나뿐).
      const list = screen.getByTestId('detail-tuition-list');
      expect(within(list).getByText('학교별 1년 학비'.toUpperCase())).toBeTruthy();
      expect(within(list).queryByText('1 항목')).toBeNull();
      expect(within(list).queryByText('눌러서 선택')).toBeNull();
    });

    it('환율 띠에 두 통화 + 출처 띠 도시별 묶음 2개 (제목 아래 부제 없음)', async () => {
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-rate-CAD')).toBeTruthy();
      expect(screen.getByTestId('detail-rate-JPY')).toBeTruthy();
      expect(within(screen.getByTestId('detail-topbar')).queryByText(/CAD/)).toBeNull();
      expect(screen.getByTestId('detail-sources-city-vancouver')).toBeTruthy();
      expect(screen.getByTestId('detail-sources-city-tokyo')).toBeTruthy();
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });

    it('기준 도시 줄 탭 → 그 도시(밴쿠버) 학교 목록 시트, 선택은 밴쿠버 store 에만 기록', async () => {
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      expect(screen.queryByTestId('detail-tuition-sheet-body')).toBeNull();
      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-picker-city-vancouver'));
      });

      expect(screen.getByTestId('detail-tuition-sheet-body')).toBeTruthy();
      // 밴쿠버 학교 목록 (UBC / SFU) — 도쿄 학교는 없어야 한다.
      expect(screen.getByTestId('detail-tuition-sheet-preset-UBC')).toBeTruthy();
      expect(screen.getByTestId('detail-tuition-sheet-preset-SFU')).toBeTruthy();
      expect(screen.queryByTestId('detail-tuition-sheet-preset-東京大学')).toBeNull();

      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-tuition-sheet-preset-SFU'));
      });

      expect(useTuitionChoiceStore.getState().choices['vancouver']).toEqual({
        kind: 'preset',
        school: 'SFU',
      });
      expect(useTuitionChoiceStore.getState().choices['tokyo']).toBeUndefined();
    });

    it('대상 도시 줄 탭 → 그 도시(도쿄) 학교 목록 시트', async () => {
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-picker-city-tokyo'));
      });

      expect(screen.getByTestId('detail-tuition-sheet-preset-東京大学')).toBeTruthy();
      expect(screen.getByTestId('detail-tuition-sheet-preset-早稲田大学')).toBeTruthy();
      expect(screen.queryByTestId('detail-tuition-sheet-preset-UBC')).toBeNull();
    });

    it('한쪽 선택을 바꿔도 반대쪽 값은 불변 (섞이면 비교가 거짓이 된다)', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'preset', school: 'SFU' });
      setupPairMocks({ category: 'tuition' });
      render(<DetailScreen />);
      await flush();

      // 기준 = SFU 34,300,000원 / 대상 = 東大 4,822,200원
      const row = screen.getByTestId('detail-row-tuition-pair');
      expect(within(row).getByText('밴쿠버 34,300,000원')).toBeTruthy();
      expect(within(row).getByText('4,822,200원')).toBeTruthy();

      await act(async () => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('tokyo', { kind: 'preset', school: '早稲田大学' });
      });

      // 대상만 13,500,000원 으로 갱신, 기준은 SFU 그대로
      const updated = screen.getByTestId('detail-row-tuition-pair');
      expect(within(updated).getByText('밴쿠버 34,300,000원')).toBeTruthy();
      expect(within(updated).getByText('13,500,000원')).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-picker-city-vancouver')).getByText('SFU'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-picker-city-tokyo')).getByText('早稲田大学'),
      ).toBeTruthy();
    });
  });

  describe('tax — 실데이터(양쪽 결측) 와 데이터가 생겼을 때', () => {
    it('양쪽 모두 tax 없음 (v1.0 실데이터) → 빈 상태 1회 + 선택 줄·직접 입력 없음', async () => {
      setupPairMocks({
        category: 'tax',
        base: vancouverNoTax as typeof vancouverValid,
      });
      render(<DetailScreen />);
      await flush();

      expect(
        screen.getAllByText('세금 데이터가 아직 준비되지 않았어요.'),
      ).toHaveLength(1);
      expect(screen.queryByTestId('detail-picker-city-vancouver')).toBeNull();
      expect(screen.queryByTestId('detail-picker-city-tokyo')).toBeNull();
      // 직접 입력은 서울 모드 전용 (세금은 entries 없으면 저장이 silent fail — ADR-089)
      expect(screen.queryByTestId('detail-picker-empty-tax')).toBeNull();
      // 요약 카드는 할 말이 없어 큰 글자가 `—` 고, 축 안내·비교 행도 없다 (ADR-103).
      expect(
        within(screen.getByTestId('detail-hero-average')).getByText('—'),
      ).toBeTruthy();
      expect(screen.queryByTestId('detail-tax-axis')).toBeNull();
      expect(screen.queryByTestId('detail-row-tax-pair')).toBeNull();
      expect(
        within(screen.getByTestId('detail-tax-list')).getByText(
          '월 세금 (대략)'.toUpperCase(),
        ),
      ).toBeTruthy();
    });

    it('양쪽 tax 데이터 있음 → 학비와 같은 구조 (선택 줄 2개 + 양쪽 값)', async () => {
      setupPairMocks({ category: 'tax', city: tokyoWithTax });
      render(<DetailScreen />);
      await flush();

      const basePicker = screen.getByTestId('detail-picker-city-vancouver');
      expect(within(basePicker).getByText('연봉 5880만원')).toBeTruthy();
      const cityPicker = screen.getByTestId('detail-picker-city-tokyo');
      expect(within(cityPicker).getByText('연봉 4500만원')).toBeTruthy();

      const row = screen.getByTestId('detail-row-tax-pair');
      expect(within(row).getByText('월 세금')).toBeTruthy();
      expect(within(row).getByText('밴쿠버 1,274,000원')).toBeTruthy();
      expect(within(row).getByText('750,000원')).toBeTruthy();
      expect(screen.getByTestId('detail-row-tax-pair-diff').props.children).toBe('−41%');
      expect(screen.queryByTestId('detail-row-tax-pair-mult')).toBeNull();
      // 조사는 라벨 '세금' 으로 고른다 (받침 있음 → '은').
      expect(
        within(screen.getByTestId('detail-hero')).getByText('도쿄 세금은 밴쿠버보다'),
      ).toBeTruthy();
    });

    it('양쪽 tax 데이터 있음 — 줄 탭 시 그 도시의 연봉 목록 시트', async () => {
      setupPairMocks({ category: 'tax', city: tokyoWithTax });
      render(<DetailScreen />);
      await flush();

      await act(async () => {
        fireEvent.press(screen.getByTestId('detail-picker-city-tokyo'));
      });

      expect(screen.getByTestId('detail-tax-sheet-body')).toBeTruthy();
      expect(screen.getByTestId('detail-tax-sheet-preset-5000000')).toBeTruthy();
      expect(screen.queryByTestId('detail-tax-sheet-preset-60000')).toBeNull();
    });
  });

  describe('결측 표기 (한쪽만 값 없음 — fixture 전용 조합)', () => {
    it('대상 도시에 학비 없음 → 그쪽 값 `—`, 배수 미표시, 0원 표기 금지', async () => {
      setupPairMocks({
        category: 'tuition',
        city: tokyoNoTuition as typeof tokyoValid,
      });
      render(<DetailScreen />);
      await flush();

      const row = screen.getByTestId('detail-row-tuition-pair');
      expect(within(row).getByText('밴쿠버 44,100,000원')).toBeTruthy();
      expect(within(row).getByText('—')).toBeTruthy();
      // 결측을 0원으로 꾸미지 않는다 (ADR-089) — `0원` 이라는 값 자체가 없다.
      expect(within(row).queryByText('0원')).toBeNull();
      expect(screen.queryByTestId('detail-row-tuition-pair-diff')).toBeNull();
      expect(screen.queryByTestId('detail-row-tuition-pair-bar')).toBeNull();

      // 요약 카드도 같은 규칙 — 큰 글자 `—` + 그쪽 금액 줄 `—`
      expect(
        within(screen.getByTestId('detail-hero-average')).getByText('—'),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-hero-line-0')).getByText('44,100,000원'),
      ).toBeTruthy();
      expect(within(screen.getByTestId('detail-hero-line-1')).getByText('—')).toBeTruthy();
      const hero = screen.getByTestId('detail-hero');
      expect(within(hero).queryByText(/×/)).toBeNull();
      expect(within(hero).queryByText('신규')).toBeNull();

      // 선택 줄은 양쪽 모두 유지 — 데이터 없는 쪽은 '데이터 없음'
      const noDataPicker = screen.getByTestId('detail-picker-city-tokyo');
      expect(within(noDataPicker).getByText('데이터 없음')).toBeTruthy();
      // 고를 것이 없는 쪽은 누를 수 없고 "바꾸기" 도 없다 (ADR-103, 주인 결정).
      expect(within(noDataPicker).queryByText('바꾸기 ›')).toBeNull();
      expect(noDataPicker.props.accessibilityState).toEqual({ disabled: true });
      expect(
        within(screen.getByTestId('detail-picker-city-vancouver')).getByText('바꾸기 ›'),
      ).toBeTruthy();
    });

    it('비자 — 기준 도시에 데이터 없음 → 두 행 모두 `—` + 차이·막대 없음, 요약 카드도 `—`', async () => {
      // 도쿄만 visa 보유 → 두 행 모두 한쪽 결측 → 비교 가능한 항목 0건
      const { visa: _drop, ...vancouverNoVisa } = vancouverValid;
      setupPairMocks({
        category: 'visa',
        base: vancouverNoVisa as typeof vancouverValid,
      });
      render(<DetailScreen />);
      await flush();

      const fee = screen.getByTestId('detail-row-visa-fee');
      expect(within(fee).getByText('밴쿠버 —')).toBeTruthy();
      expect(within(fee).getByText('27,000원')).toBeTruthy();
      // 결측을 0원으로 꾸미지 않는다 (ADR-089).
      expect(within(fee).queryByText('0원')).toBeNull();
      expect(screen.queryByTestId('detail-row-visa-fee-diff')).toBeNull();
      expect(screen.queryByTestId('detail-row-visa-fee-bar')).toBeNull();

      const hero = screen.getByTestId('detail-hero');
      expect(within(screen.getByTestId('detail-hero-average')).getByText('—')).toBeTruthy();
      expect(within(hero).queryByText(/×/)).toBeNull();
      expect(within(hero).queryByText('신규')).toBeNull();
    });

    it('비자 — 양쪽 모두 데이터 없음 → 빈 상태 1회 + 행·축 없음', async () => {
      const { visa: _dropBase, ...vancouverNoVisa } = vancouverValid;
      const { visa: _dropCity, ...tokyoNoVisa } = tokyoValid;
      setupPairMocks({
        category: 'visa',
        base: vancouverNoVisa as typeof vancouverValid,
        city: tokyoNoVisa as typeof tokyoValid,
      });
      render(<DetailScreen />);
      await flush();

      expect(
        screen.getAllByText('비자 데이터가 아직 준비되지 않았어요.'),
      ).toHaveLength(1);
      expect(screen.queryByTestId('detail-row-visa-fee')).toBeNull();
      expect(screen.queryByTestId('detail-visa-axis')).toBeNull();
      expect(within(screen.getByTestId('detail-hero-average')).getByText('—')).toBeTruthy();
    });
  });

  describe('출처 (ADR-076 — 양쪽 도시 묶음)', () => {
    it('두 도시의 출처 기관이 완전히 같으면 도시 이름 없이 한 번만 + 작은 차이는 막대가 짧다 (ADR-103)', async () => {
      // 같은 나라 두 도시 (밴쿠버 vs 토론토 모양) — 출처가 같고 월세 차이가 −13% 뿐.
      const torontoLike: typeof vancouverValid = {
        ...vancouverValid,
        id: 'toronto',
        name: { ko: '토론토', en: 'Toronto' },
        rent: { share: 826.5, studio: 1566, oneBed: 2001, twoBed: 2958, deposit: 1000 },
      };
      setupPairMocks({ category: 'rent', cityId: 'toronto', city: torontoLike });
      render(<DetailScreen />);
      await flush();

      expect(screen.queryByTestId('detail-sources-city-vancouver')).toBeNull();
      expect(screen.queryByTestId('detail-sources-city-toronto')).toBeNull();
      const band = screen.getByTestId('detail-sources');
      expect(within(band).queryByText('토론토')).toBeNull();
      expect(within(screen.getByTestId('detail-source-0')).getByText(/CMHC/)).toBeTruthy();
      expect(screen.queryByTestId('detail-source-1')).toBeNull();

      // 막대 끝 = max(최대 차이, 50%) — −13% 는 26% 길이.
      expect(screen.getByTestId('detail-row-share-diff').props.children).toBe('−13%');
      expect(
        parseFloat(screen.getByTestId('detail-row-share-bar').props.style.width),
      ).toBeCloseTo(26, 1);
    });

    it('visa 출처 띠 — 도시별 묶음 2개 + 기관 이름 (밴쿠버 IRCC / 도쿄 MOFA)', async () => {
      setupPairMocks({ category: 'visa' });
      render(<DetailScreen />);
      await flush();

      const baseGroup = screen.getByTestId('detail-sources-city-vancouver');
      expect(within(baseGroup).getByText('밴쿠버')).toBeTruthy();
      expect(within(baseGroup).getByText(' IRCC')).toBeTruthy();
      const cityGroup = screen.getByTestId('detail-sources-city-tokyo');
      expect(within(cityGroup).getByText('도쿄')).toBeTruthy();
      expect(within(cityGroup).getByText(' MOFA')).toBeTruthy();
      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
    });

    it('food 출처 띠 (ADR-102) — 도시별 묶음 2개 + "M월 D일 갱신"', async () => {
      setupPairMocks({ category: 'food' });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-sources-date').props.children).toBe('4월 30일 갱신');
      const baseGroup = screen.getByTestId('detail-sources-city-vancouver');
      expect(within(baseGroup).getByText('밴쿠버')).toBeTruthy();
      expect(within(baseGroup).getByText(' Statistics Canada')).toBeTruthy();
      const cityGroup = screen.getByTestId('detail-sources-city-tokyo');
      expect(within(cityGroup).getByText('도쿄')).toBeTruthy();
      expect(within(cityGroup).getByText(' Statistics Bureau of Japan')).toBeTruthy();
    });

    it('한쪽 도시에 그 카테고리 출처가 없으면 그 묶음만 "출처 정보가 없어요"', async () => {
      // tax 출처는 밴쿠버만 보유 (도쿄 fixture 에 tax 출처 없음). 세금도 ADR-103 step 5
      // 로 출처 띠를 쓰므로 "출처 N개" 헤더는 없고 기관 이름이 나온다.
      setupPairMocks({ category: 'tax', city: tokyoWithTax });
      render(<DetailScreen />);
      await flush();

      expect(screen.queryByText(/출처 \d+개/)).toBeNull();
      expect(
        within(screen.getByTestId('detail-source-vancouver-0')).getByText(/캐나다 이민부/),
      ).toBeTruthy();
      expect(
        within(screen.getByTestId('detail-sources-city-tokyo')).getByText(
          '출처 정보가 없어요',
        ),
      ).toBeTruthy();
    });
  });

  describe('에러 분기', () => {
    it('`base` 가 도시 목록에 없음 → ErrorView', async () => {
      setupPairMocks({ baseId: 'nowhere', base: undefined });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
      expect(screen.getByText('도시 데이터를 찾을 수 없습니다')).toBeTruthy();
    });

    it('`base === cityId` → ErrorView ("같은 도시끼리는 비교할 수 없어요")', async () => {
      setupPairMocks({ baseId: 'tokyo', cityId: 'tokyo', base: tokyoValid });
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen-error')).toBeTruthy();
      expect(screen.getByText('같은 도시끼리는 비교할 수 없어요')).toBeTruthy();
    });
  });

  // 광고 위치 정책은 서울 모드와 같다 (ADR-077 — ready 화면 footer).
  describe('광고 배너 (ADR-077)', () => {
    beforeEach(() => {
      useAdsStore.setState({ status: 'ready', canRequestAds: true });
    });

    afterEach(() => {
      useAdsStore.getState().reset();
    });

    it('ready 상태 → ad-banner 존재 (현행 유지)', async () => {
      setupPairMocks();
      render(<DetailScreen />);
      await flush();

      expect(screen.getByTestId('detail-screen')).toBeTruthy();
      expect(screen.getByTestId('ad-banner')).toBeTruthy();
    });
  });
});
