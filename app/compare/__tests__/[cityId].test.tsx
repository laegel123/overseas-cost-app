/**
 * Compare 화면 테스트 — step0.md 요구사항.
 *
 * 표기는 ADR-103 step 4 로 상세와 한 벌이 됐다 — 금액은 원 단위(`formatKRWFull`), 차이는
 * 퍼센트(`priceDiff`), 환율·출처는 띠다. 계산(합계·토글·이동·정규화) 의 뜻은 그대로여서
 * 아래 케이스의 **값이 달라지면 구현이 틀린 것**이다 (만원 → 원 단위 환산만 다르다).
 */

import * as React from 'react';

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import {
  loadAllCities as mockLoadAllCities,
  getCity as mockGetCity,
  fetchExchangeRates as mockFetchExchangeRates,
  getLastSync as mockGetLastSync,
} from '@/lib';
import { useAdsStore } from '@/store/ads';
import { useCategoryInclusionStore } from '@/store/categoryInclusion';
import { useFavoritesStore } from '@/store/favorites';
import { useRecentStore } from '@/store/recent';
import { useRentChoiceStore } from '@/store/rentChoice';
import { useTaxChoiceStore } from '@/store/taxChoice';
import { useTuitionChoiceStore } from '@/store/tuitionChoice';
import type { SourceCategory } from '@/types/city';

import { seoulValid } from '../../../src/__fixtures__/cities/seoul-valid';
import { tokyoValid } from '../../../src/__fixtures__/cities/tokyo-valid';
import { vancouverValid } from '../../../src/__fixtures__/cities/vancouver-valid';
import CompareScreen from '../[cityId]';


const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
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
  seoul?: typeof seoulValid | undefined;
  city?: typeof vancouverValid | undefined;
  fx?: typeof defaultFx;
  lastSync?: string | null;
}) {
  const opts = {
    cityId: 'vancouver',
    seoul: seoulValid,
    city: vancouverValid,
    fx: defaultFx,
    lastSync: '2026-04-30T10:00:00.000Z',
    ...overrides,
  };

  (useLocalSearchParams as jest.Mock).mockReturnValue({ cityId: opts.cityId });
  (mockLoadAllCities as jest.Mock).mockResolvedValue({});
  (mockGetCity as jest.Mock).mockImplementation((id: string) => {
    if (id === 'seoul') return opts.seoul;
    if (id === opts.cityId) return opts.city;
    return undefined;
  });
  (mockFetchExchangeRates as jest.Mock).mockResolvedValue(opts.fx);
  (mockGetLastSync as jest.Mock).mockResolvedValue(opts.lastSync);
}

function resetStores() {
  useFavoritesStore.getState().clear();
  useRecentStore.getState().clear();
  // ADR-060 — rent choice 도 영속 store. 테스트 격리.
  useRentChoiceStore.getState().reset();
  // ADR-061 — tuition/tax 도시별 단일 선택 store.
  useTuitionChoiceStore.getState().reset();
  useTaxChoiceStore.getState().reset();
  // ADR-062 — categoryInclusion 도시별 토글 store.
  useCategoryInclusionStore.getState().reset();
}

const flushPromises = () => new Promise((r) => setImmediate(r));

/** 합계 카드의 금액 줄 — 0 기준 합계 / 1 대상 합계 / 2 차이 (ADR-103). */
function heroLineValue(idx: number): string {
  const line = screen.getByTestId(`compare-hero-line-${idx}`);
  return String(within(line).getByText(/원$/).props.children);
}

/** 합계 카드의 큰 글자 (합계끼리의 차이, 비교 불가면 `—`). */
function heroDiffLabel(): string {
  const average = screen.getByTestId('compare-hero-average');
  return within(average)
    .getAllByText(/./)
    .map((node) => String(node.props.children))
    .join('');
}

/** 항목 카드의 차이 표기 — 서울 0원 카드·결측 카드는 `null`. */
function cardDiffLabel(category: string): string | null {
  const diff = screen.queryByTestId(`compare-pair-${category}-diff`);
  return diff === null ? null : String(diff.props.children);
}

describe('CompareScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetStores();
    jest.useRealTimers();
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('mock 함수가 호출되는지 확인', async () => {
    setupMocks();
    render(<CompareScreen />);

    await waitFor(() => {
      expect(mockLoadAllCities).toHaveBeenCalled();
      expect(mockFetchExchangeRates).toHaveBeenCalled();
      expect(mockGetLastSync).toHaveBeenCalled();
    }, { timeout: 3000 });

    expect(mockGetCity).toHaveBeenCalledWith('seoul');
    expect(mockGetCity).toHaveBeenCalledWith('vancouver');
  });

  describe('카테고리 카드 (통합 뷰 — 항상 6 카테고리, ADR-067)', () => {
    it('rent, food, transport, tuition, tax, visa 6개 모두 표시', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen')).toBeTruthy();
      expect(getByTestId('compare-pair-rent')).toBeTruthy();
      expect(getByTestId('compare-pair-food')).toBeTruthy();
      expect(getByTestId('compare-pair-transport')).toBeTruthy();
      expect(getByTestId('compare-pair-tuition')).toBeTruthy();
      expect(getByTestId('compare-pair-tax')).toBeTruthy();
      expect(getByTestId('compare-pair-visa')).toBeTruthy();
    });
  });

  describe('합계 카드 / ComparePair mount', () => {
    it('합계 카드(남색 DiffSummaryCard) 렌더', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-hero')).toBeTruthy();
    });

    it('ComparePair 각 카테고리별 1회 mount', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-pair-rent')).toBeTruthy();
      expect(getByTestId('compare-pair-food')).toBeTruthy();
      expect(getByTestId('compare-pair-transport')).toBeTruthy();
      expect(getByTestId('compare-pair-tax')).toBeTruthy();
      expect(getByTestId('compare-pair-visa')).toBeTruthy();
    });

    it('카드·합계에 도시명 (한글) 노출 — 국가코드 아님 (PR #17 review 이슈 1)', async () => {
      setupMocks();

      render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      // 화면 어디든 도시 한글명 "밴쿠버" 가 노출되어야 한다 (TopBar / HeroCard /
      // 카테고리 카드). 국가코드 'CA' 는 cLabel 자리에 들어가서는 안 됨.
      expect(screen.getAllByText('밴쿠버').length).toBeGreaterThan(0);
    });
  });

  describe('TopBar 인터랙션', () => {
    it('back 버튼 클릭 시 router.back() 호출', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-topbar')).toBeTruthy();

      const backButton = getByTestId('compare-topbar-back');
      fireEvent.press(backButton);

      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('star 버튼 클릭 시 즐겨찾기 토글', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-topbar')).toBeTruthy();
      expect(useFavoritesStore.getState().cityIds).toEqual([]);

      const starButton = getByTestId('compare-topbar-right');
      fireEvent.press(starButton);

      expect(useFavoritesStore.getState().cityIds).toContain('vancouver');
    });
  });

  describe('recent.push 호출', () => {
    it('마운트 + 데이터 로드 완료 시 recent.push(cityId) 호출', async () => {
      setupMocks();

      expect(useRecentStore.getState().cityIds).toEqual([]);

      render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(useRecentStore.getState().cityIds).toContain('vancouver');
    });
  });

  describe('에러 분기', () => {
    it('cityId 없음 → ErrorView', async () => {
      setupMocks({ cityId: '' });
      (useLocalSearchParams as jest.Mock).mockReturnValue({ cityId: undefined });

      const { getByTestId } = render(<CompareScreen />);

      await waitFor(() => {
        expect(getByTestId('compare-screen-error')).toBeTruthy();
      });
    });

    it('도시 데이터 없음 → ErrorView', async () => {
      setupMocks({ city: undefined });

      const { getByTestId, getByText } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
      expect(getByText('도시 데이터를 찾을 수 없습니다')).toBeTruthy();
    });

    it('서울 데이터 없음 → ErrorView', async () => {
      setupMocks({ seoul: undefined });

      const { getByTestId, getByText } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
      expect(getByText('서울 데이터를 찾을 수 없습니다')).toBeTruthy();
    });

    it('loadAllCities reject → ErrorView', async () => {
      setupMocks();
      (mockLoadAllCities as jest.Mock).mockRejectedValue(new Error('network error'));

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
    });

    it('fetchExchangeRates reject → ErrorView (PR #17 review 이슈 3)', async () => {
      setupMocks();
      (mockFetchExchangeRates as jest.Mock).mockRejectedValue(new Error('fx error'));

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
    });

    it('getLastSync reject → ErrorView', async () => {
      setupMocks();
      (mockGetLastSync as jest.Mock).mockRejectedValue(new Error('sync error'));

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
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

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen')).toBeTruthy();
      expect(getByTestId('ad-banner')).toBeTruthy();
    });

    it('로딩 상태 → ad-banner 부재', async () => {
      setupMocks();
      (mockLoadAllCities as jest.Mock).mockReturnValue(new Promise(() => {}));

      const { getByTestId, queryByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-loading')).toBeTruthy();
      expect(queryByTestId('ad-banner')).toBeNull();
    });

    it('에러 상태 → ad-banner 부재', async () => {
      setupMocks({ city: undefined });

      const { getByTestId, queryByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
      expect(queryByTestId('ad-banner')).toBeNull();
    });

    it('광고 store idle → ready 화면에도 ad-banner 부재 (렌더 조건은 AdBanner 소유)', async () => {
      useAdsStore.getState().reset();
      setupMocks();

      const { getByTestId, queryByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen')).toBeTruthy();
      expect(queryByTestId('ad-banner')).toBeNull();
    });
  });

  describe('핵심 contract (TESTING.md §6.3·§6.4 / PR #17 review 이슈 2)', () => {
    // 거대 트리 snapshot (이전 1281 라인) 대신 contract 단언 — pretty-format
    // 이 ReactTestInstance fiber 를 cyclic 직렬화 시도해 RangeError 발생하는
    // 문제도 회피. 시각 회귀 정밀 검증은 v2 시각 회귀 테스트 도구 (스크린샷)
    // 도입 후로 미룸 (ADR-035).

    it('vancouver — hero / 카테고리 카드 mount + 핵심 텍스트 노출', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      // hero 노드 존재 + variant 확인 (props.testID)
      expect(getByTestId('compare-hero')).toBeTruthy();

      // 핵심 카테고리 카드 노출 (통합 뷰 = 6 카드)
      expect(getByTestId('compare-pair-rent')).toBeTruthy();
      expect(getByTestId('compare-pair-food')).toBeTruthy();
      expect(getByTestId('compare-pair-transport')).toBeTruthy();
      expect(getByTestId('compare-pair-tax')).toBeTruthy();
      expect(getByTestId('compare-pair-visa')).toBeTruthy();

      // 도시명 노출 — TopBar / hero / 카테고리 카드 어느 곳이든
      expect(screen.getAllByText('밴쿠버').length).toBeGreaterThan(0);
    });

    it('hero — footer `포함한 항목의 단가 합` + 포함 카테고리 목록, `/월` 표기 없음 (ADR-075)', async () => {
      setupMocks();

      const { getByTestId } = render(<CompareScreen />);

      await act(async () => {
        await flushPromises();
      });

      // hero 합계는 카테고리별 항목 단가의 합이지 가계 월 지출 추정치가 아니다.
      // → footer 가 무엇을 더한 값인지 말하고, "월 생활비"·`/월` 로 읽히는 표기는 없다.
      const footer = within(getByTestId('compare-hero-footer'));
      expect(footer.getByText('포함한 항목의 단가 합 · 월세·식비·교통')).toBeTruthy();
      expect(screen.queryByText('평균 가정 기준')).toBeNull();
      expect(within(getByTestId('compare-hero')).queryAllByText(/\/월$/)).toHaveLength(0);
      expect(collectTexts(screen.toJSON()).join('')).not.toContain('월 생활비');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // ADR-103 step 4 — 상세와 한 벌이 된 표기. 계산은 위 케이스들이 지키고, 여기서는
  // 띠·합계 카드·막대 기준처럼 이 step 에서 새로 생긴 표기만 본다.
  // ───────────────────────────────────────────────────────────────────────────
  describe('환율 띠 (ADR-103 — 제목 아래 부제 없음)', () => {
    it('서울 모드 = 대상 도시 통화 한 줄 + 오른쪽 끝 기준일', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 제목 아래 부제(`1 CAD = 980원 · 04-30`) 는 없어졌다.
      expect(within(getByTestId('compare-topbar')).queryByText(/CAD/)).toBeNull();

      const rate = getByTestId('compare-rate');
      expect(within(rate).getByText('환율')).toBeTruthy();
      expect(collectTexts(screen.toJSON()).join('')).toContain('1 CAD = 980원');
      // 원화 금액만 굵게 (상세 환율 띠와 같은 부품)
      expect(within(rate).getByText('980원').props.className).toContain(
        'font-manrope-bold',
      );
      expect(getByTestId('compare-rate-date').props.children).toBe('4월 30일 기준');
      expect(screen.getAllByTestId(/^compare-rate-[A-Z]{3}$/)).toHaveLength(1);
    });

    it('1원 미만 통화는 기준 단위를 키운다 — "1,000 VND = 53원"', async () => {
      // 동 단위 가격 — CAD fixture 값을 그대로 쓰면 원화 환산이 0원이 된다.
      const toDong = (cad: number) => cad * 20_000;
      const { rent, food, transport } = vancouverValid;
      setupMocks({
        city: {
          ...vancouverValid,
          currency: 'VND',
          rent: { share: toDong(rent.share ?? 0), studio: null, oneBed: null, twoBed: null },
          food: {
            restaurantMeal: toDong(food.restaurantMeal),
            cafe: toDong(food.cafe),
            groceries: Object.fromEntries(
              Object.entries(food.groceries).map(([k, v]) => [k, toDong(v as number)]),
            ) as typeof food.groceries,
          },
          transport: {
            monthlyPass: toDong(transport.monthlyPass),
            singleRide: toDong(transport.singleRide),
            taxiBase: toDong(transport.taxiBase),
          },
        },
        fx: { ...defaultFx, VND: 0.053 } as typeof defaultFx,
      });
      render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(collectTexts(screen.toJSON()).join('')).toContain('1,000 VND = 53원');
    });

    it('lastSync 없음 → 띠의 날짜 자리에 "?"', async () => {
      setupMocks({ lastSync: null });
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-rate-date').props.children).toBe('기준일 ?');
      expect(getByTestId('compare-sources-date').props.children).toBe('갱신일 ?');
    });
  });

  describe('합계 카드 (남색 DiffSummaryCard — ADR-103)', () => {
    it('첫 줄 "{도시} 합계는 {기준}보다" + 큰 글자 = 합계끼리의 차이 (평균 아님)', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const hero = getByTestId('compare-hero');
      expect(within(hero).getByText('밴쿠버 합계는 서울보다')).toBeTruthy();
      // 823,200원 → 1,710,492원 = 2.1배 (isHot → "N.N배" 표기)
      expect(heroDiffLabel()).toBe('2.1배');
      // "평균" 앞말은 붙이지 않는다 — 평균이 아니라 합계끼리의 차이다.
      expect(within(hero).queryByText('평균')).toBeNull();
      // 개수 칩·가장 비싼/싼 항목 줄도 그리지 않는다.
      expect(screen.queryByTestId('compare-hero-chip-up')).toBeNull();
      expect(screen.queryByTestId('compare-hero-most-expensive')).toBeNull();
      expect(screen.queryByTestId('compare-hero-cheapest')).toBeNull();
    });

    it('금액 3줄 — 기준 합계 / 대상 합계 / 차이 (원 단위, 부호 포함)', async () => {
      setupMocks();
      render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // rent 350,000 + food 408,200 + transport 65,000 = 823,200
      expect(heroLineValue(0)).toBe('823,200원');
      // 931,000 + 676,592 + 102,900 = 1,710,492
      expect(heroLineValue(1)).toBe('1,710,492원');
      expect(heroLineValue(2)).toBe('+887,292원');
      expect(screen.queryByTestId('compare-hero-line-3')).toBeNull();
    });

    it('차이가 "비슷" 이면 첫 줄이 "{기준} 대비" 로 바뀐다', async () => {
      // 밴쿠버 값을 서울과 거의 같게 만들어 합계 차이를 ±5% 안으로 들인다.
      setupMocks({
        city: {
          ...vancouverValid,
          currency: 'KRW',
          rent: { ...vancouverValid.rent, share: 350_000 },
          food: { ...seoulValid.food },
          transport: { ...seoulValid.transport },
        },
      });
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(within(getByTestId('compare-hero')).getByText('밴쿠버 합계는 서울 대비')).toBeTruthy();
      expect(heroDiffLabel()).toBe('비슷');
    });

    it('포함된 항목이 하나도 없으면 큰 글자 `—` + 0원 두 줄 + "포함한 항목 없음"', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      act(() => {
        const set = useCategoryInclusionStore.getState().setInclusion;
        (['rent', 'food', 'transport', 'tuition', 'tax', 'visa'] as const).forEach((c) =>
          set('vancouver', c, false),
        );
      });

      expect(heroDiffLabel()).toBe('—');
      expect(heroLineValue(0)).toBe('0원');
      expect(heroLineValue(1)).toBe('0원');
      expect(heroLineValue(2)).toBe('0원');
      expect(within(getByTestId('compare-hero-footer')).getByText('포함한 항목 없음')).toBeTruthy();
    });
  });

  describe('막대 길이 기준 (ADR-103 — 최대 차이를 50~100% 로 자른 값)', () => {
    it('2배를 넘는 카드의 막대는 끝까지, 나머지는 100% 기준 비율대로', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 월세 +166% → 끝까지 (막대 끝 상한 100%). 식비 +65.7% 는 그대로 ≈ 65.7%.
      expect(getByTestId('compare-pair-rent-bar').props.style).toMatchObject({
        width: '100%',
      });
      const foodWidth = parseFloat(
        String(getByTestId('compare-pair-food-bar').props.style.width),
      );
      expect(foodWidth).toBeCloseTo(65.75, 1);
    });

    it('포함 토글을 꺼도 다른 카드의 막대가 출렁이지 않는다', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const before = String(getByTestId('compare-pair-food-bar').props.style.width);

      act(() => {
        useCategoryInclusionStore.getState().setInclusion('vancouver', 'rent', false);
      });

      // 월세(최대 차이) 를 합산에서 빼도 막대 기준은 그대로다.
      expect(String(getByTestId('compare-pair-food-bar').props.style.width)).toBe(before);
    });

    it('서울 0원 카드는 막대 기준에 넣지 않는다 (퍼센트가 없다)', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 학비(3,675,000원) 는 서울 0원이라 차이가 없다 — 있었다면 월세가 끝에 닿지 못한다.
      expect(screen.queryByTestId('compare-pair-tuition-bar')).toBeNull();
      expect(getByTestId('compare-pair-rent-bar').props.style).toMatchObject({
        width: '100%',
      });
    });
  });

  describe('Hot 규칙 — 아이콘 tint 와 "N.N배" 표기가 어긋나지 않는다 (CLAUDE.md)', () => {
    const ALL: SourceCategory[] = ['rent', 'food', 'transport', 'tuition', 'tax', 'visa'];

    it('화면의 모든 카드에서 tint ⇔ "N.N배" 가 일치', async () => {
      setupMocks();
      render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      let hotSeen = 0;
      let coolSeen = 0;
      for (const cat of ALL) {
        if (screen.queryByTestId(`compare-pair-${cat}`) === null) continue;
        const label = cardDiffLabel(cat);
        const iconClass = String(
          screen.getByTestId(`compare-pair-${cat}-icon-box`).props.className,
        );
        if (label !== null && /배$/.test(label)) {
          hotSeen += 1;
          expect(iconClass).toContain('bg-orange-soft');
        } else {
          coolSeen += 1;
          expect(iconClass).toContain('bg-light');
          expect(iconClass).not.toContain('bg-orange-soft');
        }
      }
      // 두 갈래를 모두 밟았는지 — 한쪽만 보고 통과하는 공허한 단정 방지.
      expect(hotSeen).toBeGreaterThan(0);
      expect(coolSeen).toBeGreaterThan(0);
    });
  });

  describe('서울 0원 카드 — 금액만 (ADR-103 결정 7)', () => {
    it('학비·세금·비자는 "서울 기준 0원" + 대상 금액만 (차이·막대·tint·"신규" 없음)', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const expected: [SourceCategory, string][] = [
        ['tuition', '3,675,000원'],
        ['tax', '1,274,000원'],
        ['visa', '1,617,000원'],
      ];
      for (const [cat, amount] of expected) {
        const card = within(getByTestId(`compare-pair-${cat}`));
        expect(card.getByText('서울 기준 0원')).toBeTruthy();
        expect(card.getByText(amount)).toBeTruthy();
        expect(card.queryByText('서울 0원')).toBeNull();
        expect(card.queryByText('신규')).toBeNull();
        expect(cardDiffLabel(cat)).toBeNull();
        expect(screen.queryByTestId(`compare-pair-${cat}-bar`)).toBeNull();
        expect(
          String(getByTestId(`compare-pair-${cat}-icon-box`).props.className),
        ).toContain('bg-light');
      }
    });

    it('합계·토글·이동은 다른 카드와 같다 (기준 0원 + 대상 금액이 합계에 그대로)', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(heroLineValue(1)).toBe('1,710,492원');

      await act(async () => {
        fireEvent(getByTestId('compare-pair-visa-toggle'), 'valueChange', true);
      });

      // 비자 1,617,000원 이 대상 합계에 더해진다 (기준은 0원 그대로).
      expect(heroLineValue(0)).toBe('823,200원');
      expect(heroLineValue(1)).toBe('3,327,492원');

      fireEvent.press(within(getByTestId('compare-pair-visa')).getByRole('button'));
      expect(mockPush).toHaveBeenCalledWith('/detail/vancouver/visa');
    });
  });

  describe('출처 띠 (ADR-103 — 점선 줄·비활성 "출처 보기 →" 없음)', () => {
    it('태그 "출처" + "N개" + 오른쪽 끝 갱신일, 기관 이름은 나열하지 않는다', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const band = within(getByTestId('compare-sources'));
      expect(band.getByText('출처')).toBeTruthy();
      expect(band.getByText('6개')).toBeTruthy();
      expect(getByTestId('compare-sources-date').props.children).toBe('4월 30일 갱신');

      // 눌러도 동작이 없던 글자는 없앴다 (주인 결정 2026-12-11).
      expect(screen.queryByText('출처 보기 →')).toBeNull();
      expect(screen.queryByLabelText('출처 보기 (준비 중)')).toBeNull();
      // 기관 이름은 상세의 출처 띠가 보여 준다 — 여기에는 없다.
      expect(collectTexts(screen.toJSON()).join('')).not.toContain('캐나다 통계청');
    });
  });

  describe('rent — useRentChoiceStore 연동 (ADR-060)', () => {
    // Detail 화면에서 사용자가 바꾼 주거 형태 선택이 Compare hero / 월세 카드
    // 에도 같은 기준으로 반영되어야 도시 간 비교가 일관됨. 본 테스트는 store
    // 가 Compare 의 단일 출처로 작동함을 검증.

    it("기본 'share' → 월세 카드 = 350,000원 / 931,000원 (vancouver fixture)", async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('서울 350,000원')).toBeTruthy();
      expect(within(rentCard).getByText('931,000원')).toBeTruthy();
    });

    it("store='oneBed' → 월세 카드 = 1,200,000원 / 2,254,000원 (Detail 의 변경이 Compare 에 반영)", async () => {
      useRentChoiceStore.getState().setRentChoice('oneBed');
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('서울 1,200,000원')).toBeTruthy();
      expect(within(rentCard).getByText('2,254,000원')).toBeTruthy();
    });

    it('도시에 선택 키 데이터 결측 → resolveRentChoice fallback (share → studio → oneBed → twoBed)', async () => {
      useRentChoiceStore.getState().setRentChoice('oneBed');
      // share/studio 는 있지만 oneBed 가 null 인 가상 도시 — fallback 으로 share 사용
      const cityWithNoOneBed = {
        ...vancouverValid,
        rent: { ...vancouverValid.rent, oneBed: null },
      };
      setupMocks({ city: cityWithNoOneBed });
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const rentCard = getByTestId('compare-pair-rent');
      // share 로 fallback — 931,000원
      expect(within(rentCard).getByText('931,000원')).toBeTruthy();
    });

    // PR #24 review 이슈 2 — 두 도시가 각각 fallback 하면 "서울 oneBed vs 도시
    // share" 같은 의미 없는 비교가 발생할 수 있다. city 기준 resolved key 를
    // 1 회 결정 후 양쪽에 같은 key 강제 적용하는지 회귀 검증.
    it('city.oneBed=null 이고 store=oneBed → 양쪽 모두 share 기준 (서울 oneBed 사용 안 함)', async () => {
      useRentChoiceStore.getState().setRentChoice('oneBed');
      const cityWithNoOneBed = {
        ...vancouverValid,
        rent: { ...vancouverValid.rent, oneBed: null },
      };
      setupMocks({ city: cityWithNoOneBed });
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const rentCard = getByTestId('compare-pair-rent');
      // 서울도 share 기준 (350,000원) — seoul.oneBed (1,200,000원) 가 노출되면 안 됨
      expect(within(rentCard).getByText('서울 350,000원')).toBeTruthy();
      expect(within(rentCard).getByText('931,000원')).toBeTruthy();
      expect(within(rentCard).queryByText('서울 1,200,000원')).toBeNull();
    });

    // PR #24 review 이슈 3 — 마운트된 상태에서 store 변경 → 화면 실시간 갱신.
    // 기존 테스트는 모두 "mount 전 store 설정 → mount" 패턴이라 reactive 동작이
    // 검증되지 않음.
    it('마운트된 상태에서 store rentChoice 변경 → Compare 월세 카드 실시간 갱신', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 초기: share 기준
      let rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('서울 350,000원')).toBeTruthy();
      expect(within(rentCard).getByText('931,000원')).toBeTruthy();

      // store 변경 (Detail 화면에서 탭한 것과 동일 효과)
      await act(async () => {
        useRentChoiceStore.getState().setRentChoice('oneBed');
      });

      rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('서울 1,200,000원')).toBeTruthy();
      expect(within(rentCard).getByText('2,254,000원')).toBeTruthy();
    });
  });

  describe('tuition / tax — useTuitionChoiceStore / useTaxChoiceStore 연동 (ADR-061)', () => {
    // Detail 화면에서 사용자가 바꾼 학교 / 연봉 선택이 Compare hero / 카드에도
    // 같은 기준으로 반영되어야 도시 간 비교가 일관됨.

    it('tuition: 미선택 → 첫 entry (UBC) 기준', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      // UBC annual 45000 CAD / 12 = 3750 CAD/월 = 3,675,000원 (FX 980)
      const tuitionCard = getByTestId('compare-pair-tuition');
      expect(within(tuitionCard).getByText('3,675,000원')).toBeTruthy();
    });

    it('tuition: store 에 SFU preset → SFU 기준 (35000/12*980 = 2,858,333원)', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'preset', school: 'SFU' });
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const tuitionCard = getByTestId('compare-pair-tuition');
      expect(within(tuitionCard).getByText('2,858,333원')).toBeTruthy();
    });

    it('tuition: custom 18000 CAD/year → 월 1500 CAD = 1,470,000원', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'custom', annual: 18000 });
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const tuitionCard = getByTestId('compare-pair-tuition');
      expect(within(tuitionCard).getByText('1,470,000원')).toBeTruthy();
    });

    it('tuition: 마운트된 상태에서 store 갱신 → 카드 실시간 갱신', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      // 초기 UBC
      let card = getByTestId('compare-pair-tuition');
      expect(within(card).getByText('3,675,000원')).toBeTruthy();
      // SFU 로 갱신
      await act(async () => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('vancouver', { kind: 'preset', school: 'SFU' });
      });
      card = getByTestId('compare-pair-tuition');
      expect(within(card).getByText('2,858,333원')).toBeTruthy();
    });

    // PR #25 3차 review — TUITION_CONFIG.getValue 가 seoul 도 동일 호출에 통과
    // 하므로, custom choice 가 적용되면 seoulVal 이 1500원 등 의도치 않은 값으로
    // 계산되는 버그 회귀 방지. seoul 정책상 학비 0원이라 카드는 **서울 0원 카드**다
    // (ADR-103 결정 7 — 옛 "신규" 글자를 대신한다).
    it('tuition: custom choice 적용 시에도 seoul 측은 null (0원 정책 유지) → 서울 0원 카드', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'custom', annual: 18000 });
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const card = getByTestId('compare-pair-tuition');
      // 도시 측은 custom 18000 / 12 * 980 = 1,470,000원
      expect(within(card).getByText('1,470,000원')).toBeTruthy();
      // 서울 측은 null → 견주지 않고 금액만 (visa 와 동일 패턴)
      expect(within(card).getByText('서울 기준 0원')).toBeTruthy();
      expect(within(card).queryByText('신규')).toBeNull();
      expect(cardDiffLabel('tuition')).toBeNull();
    });

    // PR #25 review — takeHomePctApprox 의 `/100` 버그 회귀 방지.
    // 60000 * (1 - 0.74) / 12 * 980 = 1,274,000원 = 127.4만원.
    it('tax: 미선택 → 첫 tier (60000, 0.74 takeHome) 월 세금 = 1,274,000원', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const taxCard = getByTestId('compare-pair-tax');
      expect(within(taxCard).getByText('1,274,000원')).toBeTruthy();
    });

    // 80000 * (1 - 0.7) / 12 * 980 = 1,960,000원.
    it('tax: store 80000 preset (0.7 takeHome) → 1,960,000원 (60000 tier 와 다른 값)', async () => {
      useTaxChoiceStore
        .getState()
        .setTaxChoice('vancouver', { kind: 'preset', annualSalary: 80000 });
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const taxCard = getByTestId('compare-pair-tax');
      expect(within(taxCard).getByText('1,960,000원')).toBeTruthy();
    });

    it('tax: custom 100000 CAD/year → 카드 mount + 다른 값으로 갱신', async () => {
      useTaxChoiceStore
        .getState()
        .setTaxChoice('vancouver', { kind: 'custom', annualSalary: 100000 });
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      expect(getByTestId('compare-pair-tax')).toBeTruthy();
    });

    // PR #25 7차 review — tax custom 시 takeHomePctApprox 차용 한계를 사용자에게
    // 가시화. preset 일 때는 일반 라벨, custom 일 때만 "(근사)" 표기.
    it('tax: custom 입력 시 라벨에 "(근사)" 표기', async () => {
      useTaxChoiceStore
        .getState()
        .setTaxChoice('vancouver', { kind: 'custom', annualSalary: 100000 });
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const taxCard = getByTestId('compare-pair-tax');
      expect(within(taxCard).getByText('세금 (근사)')).toBeTruthy();
    });

    it('tax: preset / 미선택 시 라벨은 "세금" (근사 표기 없음)', async () => {
      // 미선택 (default)
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const taxCard = getByTestId('compare-pair-tax');
      expect(within(taxCard).getByText('세금')).toBeTruthy();
      expect(within(taxCard).queryByText('세금 (근사)')).toBeNull();
    });
  });

  describe('inclusion (포함/제외 토글) — useCategoryInclusionStore 연동 (ADR-062, ADR-067)', () => {
    it('고정 default: rent/food/transport ON, tuition/tax/visa OFF — 토글/배지 시각 상태', async () => {
      setupMocks();
      const { getByTestId, queryByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // ON 카테고리 — 토글 value=true, 배지 미렌더
      ['rent', 'food', 'transport'].forEach((cat) => {
        const toggle = getByTestId(`compare-pair-${cat}-toggle`);
        expect(toggle.props.value).toBe(true);
        expect(queryByTestId(`compare-pair-${cat}-excluded-badge`)).toBeNull();
      });

      // OFF 카테고리 — 토글 value=false + "제외됨" 배지 (일회성/조건부)
      ['tuition', 'tax', 'visa'].forEach((cat) => {
        const toggle = getByTestId(`compare-pair-${cat}-toggle`);
        expect(toggle.props.value).toBe(false);
        expect(getByTestId(`compare-pair-${cat}-excluded-badge`)).toBeTruthy();
      });
    });

    it('default 합산 → visa OFF 상태로 hero 표시 + 토글 ON 시 hero 도시값 증가 (default 가 합산에 반영)', async () => {
      setupMocks();
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // before — visa OFF (default)
      const beforeRightValue = heroLineValue(1);
      expect(within(getByTestId('compare-hero-footer')).getByText(
        '포함한 항목의 단가 합 · 월세·식비·교통',
      )).toBeTruthy();

      // visa 토글 ON
      act(() => {
        useCategoryInclusionStore.getState().setInclusion('vancouver', 'visa', true);
      });

      // after — hero 도시값이 visa 비용만큼 증가 + footer 의 포함 목록에도 더해진다
      const afterRightValue = heroLineValue(1);
      expect(afterRightValue).not.toBe(beforeRightValue);
      expect(within(getByTestId('compare-hero-footer')).getByText(
        '포함한 항목의 단가 합 · 월세·식비·교통·비자/정착',
      )).toBeTruthy();

      // visa 카드 자체도 토글 ON + 배지 미렌더로 갱신.
      const visaToggle = getByTestId('compare-pair-visa-toggle');
      expect(visaToggle.props.value).toBe(true);
    });

    it('서울합=0 케이스 → 합계 카드 큰 글자 `—` (ADR-062 / ADR-103)', async () => {
      // 학비 + 비자만 ON, 나머지 OFF — 학비/비자는 서울 측 0원 카테고리.
      // → baseTotal === 0 → 차이를 낼 수 없다 (priceDiff 가 throw) → 큰 글자 `—`.
      setupMocks();
      render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      act(() => {
        const set = useCategoryInclusionStore.getState().setInclusion;
        set('vancouver', 'rent', false);
        set('vancouver', 'food', false);
        set('vancouver', 'transport', false);
        set('vancouver', 'tuition', true);
        set('vancouver', 'visa', true);
      });

      // 큰 글자는 `—`, 금액 줄은 그대로 (기준 0원 / 대상 금액 / 차이).
      expect(heroDiffLabel()).toBe('—');
      expect(heroLineValue(0)).toBe('0원');
      expect(heroLineValue(1)).toBe('5,292,000원');
      expect(heroLineValue(2)).toBe('+5,292,000원');

      // 다시 한 카드라도 서울 측 양수 카테고리 (rent) ON 하면 차이 표기 복구.
      act(() => {
        useCategoryInclusionStore.getState().setInclusion('vancouver', 'rent', true);
      });
      expect(heroDiffLabel()).toMatch(/^([+\u2212]\d+%|\d+\.\d배|비슷)$/);
    });

    it('store 사용자 토글 갱신 → ComparePair 시각 상태 즉시 갱신', async () => {
      setupMocks();
      const { getByTestId, queryByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // before — rent default ON
      expect(getByTestId('compare-pair-rent-toggle').props.value).toBe(true);
      expect(queryByTestId('compare-pair-rent-excluded-badge')).toBeNull();

      // 사용자가 rent OFF
      act(() => {
        useCategoryInclusionStore.getState().setInclusion('vancouver', 'rent', false);
      });

      expect(getByTestId('compare-pair-rent-toggle').props.value).toBe(false);
      expect(getByTestId('compare-pair-rent-excluded-badge')).toBeTruthy();
    });

    it('도시별 inclusion 독립 — vancouver 의 토글이 osaka 에 영향 없음', async () => {
      // vancouver 의 visa 만 강제 ON (사전 설정).
      useCategoryInclusionStore.getState().setInclusion('vancouver', 'visa', true);
      // osaka 화면 진입 — osaka 의 visa 는 고정 default (OFF).
      setupMocks({ cityId: 'osaka', city: vancouverValid });
      // 위에선 vancouver fixture 를 osaka id 로 주입 (시각 검증만 — 도시별 inclusion
      // 키 격리 보증).
      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // osaka 의 visa default 는 OFF (고정 default 정책) — vancouver 의 ON 토글에
      // 영향받지 않음.
      const visaToggle = getByTestId('compare-pair-visa-toggle');
      expect(visaToggle.props.value).toBe(false);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 도시끼리 비교 (`?base=<id>`, ADR-089 / city-pair-compare step 2)
//
// 위 `describe('CompareScreen')` 의 케이스는 전부 서울 모드다 — 한 줄도 고치지
// 않고 통과해야 한다 ("서울 모드 무변경" 의 증거). 아래는 추가 케이스만 담는다.
// ─────────────────────────────────────────────────────────────────────────────

/** JPY 환율 추가 — 도쿄 fixture 환산용. */
const pairFx = { ...defaultFx, JPY: 9 };

/** 양쪽 모두 세금 데이터가 없는 조합 (실데이터 모양) — 카드 숨김 검증용. */
const { tax: _vancouverTax, ...vancouverNoTax } = vancouverValid;

function setupPairMocks(overrides?: {
  baseId?: string;
  cityId?: string;
  base?: typeof vancouverValid | undefined;
  city?: typeof tokyoValid | undefined;
  fx?: typeof pairFx;
  lastSync?: string | null;
}) {
  const opts = {
    baseId: 'vancouver',
    cityId: 'tokyo',
    base: vancouverValid,
    city: tokyoValid,
    fx: pairFx,
    lastSync: '2026-04-30T10:00:00.000Z',
    ...overrides,
  };

  (useLocalSearchParams as jest.Mock).mockReturnValue({
    cityId: opts.cityId,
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
 * 문자열만 뽑아 비교한다.
 */
function collectTexts(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap((child) => collectTexts(child));
  if (node !== null && typeof node === 'object') {
    return collectTexts((node as { children?: unknown }).children);
  }
  return [];
}

describe('CompareScreen — 도시끼리 모드 (`?base=`, ADR-089)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetStores();
    jest.useRealTimers();
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  describe('서울 모드 정규화', () => {
    it('`base` 생략과 `base=seoul` 이 같은 화면을 낸다', async () => {
      setupMocks();
      const first = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });
      const withoutBase = collectTexts(first.toJSON());
      expect(withoutBase).toContain('서울 vs 밴쿠버');
      first.unmount();

      resetStores();
      setupMocks();
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        cityId: 'vancouver',
        base: 'seoul',
      });
      const second = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(collectTexts(second.toJSON())).toEqual(withoutBase);
    });

    it('`base=seoul` 도 즐겨찾기 별과 recent.push 를 유지 (서울 모드)', async () => {
      setupMocks();
      (useLocalSearchParams as jest.Mock).mockReturnValue({
        cityId: 'vancouver',
        base: 'seoul',
      });

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-topbar-right')).toBeTruthy();
      expect(useRecentStore.getState().cityIds).toContain('vancouver');
    });

    it('cityId=seoul + base=tokyo → `/compare/tokyo` 로 replace (서울은 항상 기준)', async () => {
      setupPairMocks({ baseId: 'tokyo', cityId: 'seoul', base: tokyoValid });

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(mockReplace).toHaveBeenCalledWith('/compare/tokyo');
      // 정규화 중에는 loading 유지 — 서울이 오른쪽인 화면을 그리지 않는다.
      expect(getByTestId('compare-screen-loading')).toBeTruthy();
    });
  });

  describe('제목 · 라벨 · 값 · 차이', () => {
    it('제목 = "기준 vs 대상", hero / 카드 왼쪽 금액 줄 = 기준 도시 한글명', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(within(getByTestId('compare-topbar')).getByText('밴쿠버 vs 도쿄')).toBeTruthy();
      const hero = getByTestId('compare-hero');
      expect(within(hero).getByText('도쿄 합계는 밴쿠버보다')).toBeTruthy();
      expect(within(getByTestId('compare-hero-line-0')).getByText('밴쿠버')).toBeTruthy();
      expect(within(getByTestId('compare-hero-line-1')).getByText('도쿄')).toBeTruthy();
      const rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('밴쿠버 931,000원')).toBeTruthy();
    });

    it('양쪽 실제 값 + 차이는 기준 대비 대상 (base=vancouver, city=tokyo)', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 월세: 밴쿠버 share 950 CAD = 931,000원 / 도쿄 share 65000 JPY = 585,000원 → −37%
      const rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('밴쿠버 931,000원')).toBeTruthy();
      expect(within(rentCard).getByText('585,000원')).toBeTruthy();
      expect(cardDiffLabel('rent')).toBe('\u221237%');

      // 교통: 102,900원 / 95,400원 → −7%
      const transportCard = getByTestId('compare-pair-transport');
      expect(within(transportCard).getByText('밴쿠버 102,900원')).toBeTruthy();
      expect(within(transportCard).getByText('95,400원')).toBeTruthy();
      expect(cardDiffLabel('transport')).toBe('\u22127%');

      // hero 합계 (기본 ON = rent/food/transport)
      expect(heroLineValue(0)).toBe('1,710,492원');
      expect(heroLineValue(1)).toBe('1,053,000원');
      expect(heroLineValue(2)).toBe('\u2212657,492원');
      expect(heroDiffLabel()).toBe('\u221238%');
    });

    it('기준·대상을 맞바꾸면 차이가 뒤집히고 Hot 판정도 따라온다 (base=tokyo, city=vancouver)', async () => {
      setupPairMocks({
        baseId: 'tokyo',
        cityId: 'vancouver',
        base: tokyoValid,
        city: vancouverValid,
      });

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const rentCard = getByTestId('compare-pair-rent');
      expect(within(rentCard).getByText('도쿄 585,000원')).toBeTruthy();
      expect(within(rentCard).getByText('931,000원')).toBeTruthy();
      expect(cardDiffLabel('rent')).toBe('+59%');
      expect(getByTestId('compare-pair-rent-icon-box').props.className).toContain('bg-light');

      // 학비: 도쿄 東京大学 401,850원 → 밴쿠버 UBC 3,675,000원 = 9.1배 → isHot
      const tuitionCard = getByTestId('compare-pair-tuition');
      expect(within(tuitionCard).getByText('도쿄 401,850원')).toBeTruthy();
      expect(within(tuitionCard).getByText('3,675,000원')).toBeTruthy();
      expect(cardDiffLabel('tuition')).toBe('9.1배');
      expect(getByTestId('compare-pair-tuition-icon-box').props.className).toContain(
        'bg-orange-soft',
      );
    });
  });

  describe('환율 띠 (ADR-103 — 제목 아래 부제 없음)', () => {
    it('두 도시 통화가 줄을 나눠 들어간다 (기준 → 대상 순)', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(within(getByTestId('compare-topbar')).queryByText(/CAD/)).toBeNull();
      expect(getByTestId('compare-rate-CAD')).toBeTruthy();
      expect(getByTestId('compare-rate-JPY')).toBeTruthy();
      expect(collectTexts(screen.toJSON()).join('')).toContain('1 CAD = 980원');
      expect(collectTexts(screen.toJSON()).join('')).toContain('1 JPY = 9원');
    });

    it('두 도시 통화가 같으면 한 줄만', async () => {
      setupPairMocks({ city: { ...tokyoValid, currency: 'CAD' } });

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-rate-CAD')).toBeTruthy();
      expect(screen.getAllByTestId(/^compare-rate-[A-Z]{3}$/)).toHaveLength(1);
    });
  });

  describe('막대 길이 기준 — 차이가 모두 작은 화면 (ADR-103)', () => {
    /** 밴쿠버와 월세만 +20% 다른 가상 도시 — 나머지 카테고리는 값이 같아 "비슷" 이다. */
    const torontoLike = {
      ...vancouverValid,
      id: 'toronto',
      name: { ko: '토론토', en: 'Toronto' },
      rent: { ...vancouverValid.rent, share: 1140 },
    };

    it('최대 차이가 50% 를 넘지 못하면 막대가 끝까지 차지 않는다', async () => {
      setupPairMocks({ cityId: 'toronto', city: torontoLike });

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 월세 +20% 가 이 화면의 최대 차이 → 막대 끝(50%) 의 5분의 2 만 찬다.
      expect(cardDiffLabel('rent')).toBe('+20%');
      const rentWidth = parseFloat(
        String(getByTestId('compare-pair-rent-bar').props.style.width),
      );
      expect(rentWidth).toBeCloseTo(40, 1);

      // 나머지는 "비슷" — 기준선 위 고정 폭 표시 (길이를 쓰지 않는다).
      expect(cardDiffLabel('food')).toBe('비슷');
      expect(getByTestId('compare-pair-food-bar').props.style).toBeUndefined();
    });
  });

  describe('학비 선택값 분리 (ADR-061 + ADR-089)', () => {
    it('두 도시에 서로 다른 선택을 넣으면 각자의 학교 값이 각 열에 나온다', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'preset', school: 'SFU' });
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('tokyo', { kind: 'preset', school: '早稲田大学' });
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const card = getByTestId('compare-pair-tuition');
      // 기준: SFU 35000 CAD / 12 * 980 = 2,858,333원
      expect(within(card).getByText('밴쿠버 2,858,333원')).toBeTruthy();
      // 대상: 早稲田 1,500,000 JPY / 12 * 9 = 1,125,000원
      expect(within(card).getByText('1,125,000원')).toBeTruthy();
      // 대상 선택값이 기준 열에 섞이면 UBC fallback (3,675,000원) 이 나온다 — 없어야 한다.
      expect(within(card).queryByText('밴쿠버 3,675,000원')).toBeNull();
    });

    it('한쪽 선택만 바꿔도 반대쪽 값은 불변', async () => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('vancouver', { kind: 'preset', school: 'SFU' });
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('tokyo', { kind: 'preset', school: '早稲田大学' });
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      await act(async () => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('tokyo', { kind: 'preset', school: '慶應義塾大学' });
      });

      const card = getByTestId('compare-pair-tuition');
      // 대상만 1,600,000 / 12 * 9 = 1,200,000원 으로 갱신
      expect(within(card).getByText('1,200,000원')).toBeTruthy();
      // 기준(밴쿠버 SFU) 은 그대로
      expect(within(card).getByText('밴쿠버 2,858,333원')).toBeTruthy();
    });
  });

  describe('포함 토글 저장 키 (`"<base>|<cityId>"`)', () => {
    it('도시끼리 모드 토글은 쌍 키로 저장되고 cityId 단독 키는 불변', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 학비는 고정 default OFF — 사용자가 켠다.
      const toggle = getByTestId('compare-pair-tuition-toggle');
      expect(toggle.props.value).toBe(false);
      await act(async () => {
        fireEvent(toggle, 'valueChange', true);
      });

      const { inclusions } = useCategoryInclusionStore.getState();
      expect(inclusions['vancouver|tokyo']).toEqual({ tuition: true });
      expect(inclusions['tokyo']).toBeUndefined();
      expect(inclusions['vancouver']).toBeUndefined();
      expect(getByTestId('compare-pair-tuition-toggle').props.value).toBe(true);
    });

    it('서울 모드 토글(cityId 단독 키) 은 도시끼리 화면에 영향 없음', async () => {
      // 서울 기준 화면에서 도쿄의 학비를 ON 해 둔다.
      useCategoryInclusionStore.getState().setInclusion('tokyo', 'tuition', true);
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      // 도시끼리 화면은 쌍 키를 보므로 고정 default (OFF) 그대로.
      expect(getByTestId('compare-pair-tuition-toggle').props.value).toBe(false);
    });
  });

  describe('결측 표기 (한쪽만 값 없음)', () => {
    it('없는 쪽은 `—`, 차이·막대 미표시, 0원 표기 금지 (세금: 밴쿠버 보유 / 도쿄 결측)', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const taxCard = getByTestId('compare-pair-tax');
      // 기준(밴쿠버) 60000 CAD tier → 1,274,000원
      expect(within(taxCard).getByText('밴쿠버 1,274,000원')).toBeTruthy();
      expect(within(taxCard).getByText('—')).toBeTruthy();
      expect(within(taxCard).queryByText('0원')).toBeNull();
      // 서울 0원 카드와 섞이지 않는다 — 결측은 값이 없는 것이다 (ADR-103 결정 7).
      expect(within(taxCard).queryByText('서울 기준 0원')).toBeNull();
      expect(cardDiffLabel('tax')).toBeNull();
      expect(within(taxCard).queryByTestId('compare-pair-tax-bar')).toBeNull();
    });

    it('포함 토글을 켜도 hero 합계는 양쪽 모두 제외 (결측 카테고리)', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(heroLineValue(0)).toBe('1,710,492원');
      expect(heroLineValue(1)).toBe('1,053,000원');

      await act(async () => {
        useCategoryInclusionStore
          .getState()
          .setInclusion('vancouver|tokyo', 'tax', true);
      });

      // 세금이 합산되면 기준 합이 2,984,492원 이 된다 — 결측 카테고리는 빠져야 한다.
      expect(heroLineValue(0)).toBe('1,710,492원');
      expect(heroLineValue(1)).toBe('1,053,000원');
      expect(getByTestId('compare-pair-tax-toggle').props.value).toBe(true);
      // 합계에 안 들어가므로 footer 의 포함 목록에도 적지 않는다.
      expect(within(getByTestId('compare-hero-footer')).getByText(
        '포함한 항목의 단가 합 · 월세·식비·교통',
      )).toBeTruthy();
    });

    it('양쪽 모두 값 없음 → 카드 숨김 (현행 유지)', async () => {
      setupPairMocks({ base: vancouverNoTax });

      const { queryByTestId, getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen')).toBeTruthy();
      expect(queryByTestId('compare-pair-tax')).toBeNull();
    });
  });

  describe('도시끼리 모드에서만 달라지는 것', () => {
    it('즐겨찾기 별 미렌더 + pushRecent 미호출', async () => {
      setupPairMocks();

      const { getByTestId, queryByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-topbar')).toBeTruthy();
      expect(queryByTestId('compare-topbar-right')).toBeNull();
      expect(useRecentStore.getState().cityIds).toEqual([]);
    });

    it('카드 탭 → `/detail/<대상>/<카테고리>?base=<기준>`', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      fireEvent.press(within(getByTestId('compare-pair-tuition')).getByRole('button'));

      expect(mockPush).toHaveBeenCalledWith('/detail/tokyo/tuition?base=vancouver');
    });

    it('출처 개수 = 두 도시 합 (밴쿠버 6 + 도쿄 5)', async () => {
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      const band = within(getByTestId('compare-sources'));
      expect(band.getByText('출처')).toBeTruthy();
      expect(band.getByText('11개')).toBeTruthy();
      expect(getByTestId('compare-sources-date').props.children).toBe('4월 30일 갱신');
    });

    it('세금 `(근사)` 는 어느 한쪽이라도 직접 입력이면 붙는다', async () => {
      // 기준 도시(밴쿠버) 만 custom — 대상(도쿄) 은 선택 없음.
      useTaxChoiceStore
        .getState()
        .setTaxChoice('vancouver', { kind: 'custom', annualSalary: 100000 });
      setupPairMocks();

      const { getByTestId } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(within(getByTestId('compare-pair-tax')).getByText('세금 (근사)')).toBeTruthy();
    });

    // 광고 위치 정책은 서울 모드와 같다 (ADR-077 — ready 화면 footer). 주입·복원은
    // 위 서울 모드 광고 describe 와 동일 패턴.
    describe('광고 배너 (ADR-077)', () => {
      beforeEach(() => {
        useAdsStore.setState({ status: 'ready', canRequestAds: true });
      });

      afterEach(() => {
        useAdsStore.getState().reset();
      });

      it('ready 상태 → ad-banner 존재 (현행 유지)', async () => {
        setupPairMocks();

        const { getByTestId } = render(<CompareScreen />);
        await act(async () => {
          await flushPromises();
        });

        expect(getByTestId('compare-screen')).toBeTruthy();
        expect(getByTestId('ad-banner')).toBeTruthy();
      });
    });
  });

  describe('에러 분기', () => {
    it('`base` 가 도시 목록에 없음 → ErrorView', async () => {
      setupPairMocks({ baseId: 'nowhere', base: undefined });

      const { getByTestId, getByText } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
      expect(getByText('도시 데이터를 찾을 수 없습니다')).toBeTruthy();
    });

    it('`base === cityId` → ErrorView ("같은 도시끼리는 비교할 수 없어요")', async () => {
      setupPairMocks({ baseId: 'tokyo', cityId: 'tokyo', base: tokyoValid });

      const { getByTestId, getByText } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
      expect(getByText('같은 도시끼리는 비교할 수 없어요')).toBeTruthy();
    });

    it('`/compare/seoul` (base 생략) 도 자기 비교 차단', async () => {
      setupMocks({ cityId: 'seoul' });
      (useLocalSearchParams as jest.Mock).mockReturnValue({ cityId: 'seoul' });

      const { getByTestId, getByText } = render(<CompareScreen />);
      await act(async () => {
        await flushPromises();
      });

      expect(getByTestId('compare-screen-error')).toBeTruthy();
      expect(getByText('같은 도시끼리는 비교할 수 없어요')).toBeTruthy();
    });
  });
});
