/**
 * 비자 합계 — 비교 화면의 비자 카드와 상세 화면의 요약 카드가 **같은 금액**을 낸다.
 *
 * 종전에는 비교 화면이 현지 통화로 더한 뒤 환산하고 상세 화면이 항목마다 환산한 뒤 더해
 * 1원이 어긋났다 (밴쿠버 2,443,222원 vs 2,443,223원). 이제 둘 다 `computeVisaCost` 를 쓴다.
 * 번들 시드에서 비자 데이터가 있는 모든 도시를 두 화면에 실제로 그려 글자를 비교한다.
 */

import * as React from 'react';

import { act, render, screen, within } from '@testing-library/react-native';

import {
  fetchExchangeRates as mockFetchExchangeRates,
  getCity as mockGetCity,
  getLastSync as mockGetLastSync,
  loadAllCities as mockLoadAllCities,
} from '@/lib';
import { useCategoryInclusionStore } from '@/store/categoryInclusion';
import type { CityCostData, ExchangeRates } from '@/types/city';

import seedAll from '../../../data/seed/all.json';
import DetailScreen from '../../detail/[cityId]/[category]';
import CompareScreen from '../[cityId]';

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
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

// 실제 환율처럼 소수 자리가 있는 표 — 정수 환율로는 반올림 순서 차이가 드러나지 않는다.
const FRACTIONAL_FX: ExchangeRates = {
  KRW: 1,
  USD: 1378.4127,
  CAD: 921.9703,
  EUR: 1601.3391,
  GBP: 1843.7719,
  AUD: 912.6157,
  JPY: 9.2713,
  SGD: 1071.8843,
  VND: 0.0537,
  AED: 375.3379,
};

const CITIES = seedAll.cities as unknown as Record<string, CityCostData>;
const VISA_CITY_IDS = Object.keys(CITIES).filter((id) => CITIES[id]?.visa !== undefined);

const flushPromises = () => new Promise((r) => setImmediate(r));

async function flush() {
  await act(async () => {
    await flushPromises();
  });
}

function setupMocks(params: Record<string, string>) {
  (useLocalSearchParams as jest.Mock).mockReturnValue(params);
  (mockLoadAllCities as jest.Mock).mockResolvedValue({});
  (mockGetCity as jest.Mock).mockImplementation((id: string) => CITIES[id]);
  (mockFetchExchangeRates as jest.Mock).mockResolvedValue(FRACTIONAL_FX);
  (mockGetLastSync as jest.Mock).mockResolvedValue('2026-04-30T10:00:00.000Z');
}

/** 비교 화면(서울 기준)의 비자 카드 금액 — "서울 기준 0원" 줄은 뺀다. */
async function compareVisaAmount(cityId: string): Promise<string> {
  setupMocks({ cityId });
  const view = render(<CompareScreen />);
  await flush();
  const amounts = within(screen.getByTestId('compare-pair-visa'))
    .getAllByText(/^[\d,]+원$/)
    .map((node) => String(node.props.children));
  view.unmount();
  expect(amounts).toHaveLength(1);
  return amounts[0] as string;
}

/** 상세 화면(서울 기준)의 비자 요약 카드 금액과 항목 줄 금액. */
async function detailVisaAmounts(cityId: string): Promise<{ total: string; rows: number[] }> {
  setupMocks({ cityId, category: 'visa' });
  const view = render(<DetailScreen />);
  await flush();
  const total = String(screen.getByTestId('detail-hero-amount').props.children);
  const rows = within(screen.getByTestId('detail-visa-list'))
    .getAllByText(/^[\d,]+원$/)
    .map((node) => Number(String(node.props.children).replace(/[^\d]/g, '')));
  view.unmount();
  return { total, rows };
}

describe('비자 합계 — 비교 화면 = 상세 화면', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCategoryInclusionStore.getState().reset();
    jest.useRealTimers();
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('번들 시드에 비자 데이터가 있는 도시는 서울을 뺀 20개', () => {
    expect(VISA_CITY_IDS).toHaveLength(20);
    expect(VISA_CITY_IDS).not.toContain('seoul');
  });

  it.each(VISA_CITY_IDS)('%s — 두 화면의 비자 금액이 같고 상세의 항목 줄 합과도 같다', async (cityId) => {
    const compare = await compareVisaAmount(cityId);
    const detail = await detailVisaAmounts(cityId);
    expect(detail.total).toBe(compare);
    const rowSum = detail.rows.reduce((sum, n) => sum + n, 0);
    expect(`${rowSum.toLocaleString('en-US')}원`).toBe(detail.total);
  });

  it('밴쿠버 — 항목마다 반올림한 뒤 더한 값 (2,443,222원, 먼저 더하면 2,443,221원)', async () => {
    expect(await compareVisaAmount('vancouver')).toBe('2,443,222원');
    expect((await detailVisaAmounts('vancouver')).total).toBe('2,443,222원');
  });
});
