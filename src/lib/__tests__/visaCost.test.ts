/**
 * docs/TESTING.md §9.3.2 — computeVisaCost (비교·상세 화면의 비자 합계 단일 출처).
 *
 * 합계는 항목마다 원 단위로 반올림한 뒤 더한다 — 상세 화면의 항목 줄 합 = 합계.
 */

import { vancouverValid } from '@/__fixtures__/cities/vancouver-valid';
import type { CityCostData, ExchangeRates } from '@/types/city';

import seedAll from '../../../data/seed/all.json';
import { convertToKRW } from '../currency';
import { computeVisaCost } from '../visaCost';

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

function withVisa(visa: CityCostData['visa']): CityCostData {
  const { visa: _omit, ...rest } = vancouverValid;
  return visa === undefined ? rest : { ...rest, visa };
}

describe('computeVisaCost', () => {
  it('항목마다 반올림한 뒤 더한다 — 더한 뒤 반올림한 값과 1원 다른 환율', () => {
    // 150 × 921.9703 = 138,295.545 → 138,296 / 2,500 × 921.9703 = 2,304,925.75 → 2,304,926
    // 합 2,443,222 (먼저 더하면 2,650 × 921.9703 = 2,443,221.295 → 2,443,221)
    const fx: ExchangeRates = { CAD: 921.9703 };
    const city = withVisa({ studentApplicationFee: 150, settlementApprox: 2500 });
    expect(computeVisaCost(city, fx)).toEqual({
      fee: 138_296,
      settle: 2_304_926,
      total: 2_443_222,
    });
    expect(convertToKRW(2650, 'CAD', fx)).toBe(2_443_221);
  });

  it('수수료는 studentApplicationFee 우선, 없으면 workApplicationFee', () => {
    const fx: ExchangeRates = { CAD: 1000 };
    expect(
      computeVisaCost(withVisa({ studentApplicationFee: 150, workApplicationFee: 255 }), fx).fee,
    ).toBe(150_000);
    expect(computeVisaCost(withVisa({ workApplicationFee: 255 }), fx).fee).toBe(255_000);
  });

  it('한 항목만 있으면 합계 = 그 항목 (없는 항목을 0원으로 내지 않는다)', () => {
    const fx: ExchangeRates = { CAD: 1000 };
    expect(computeVisaCost(withVisa({ settlementApprox: 2500 }), fx)).toEqual({
      fee: null,
      settle: 2_500_000,
      total: 2_500_000,
    });
    expect(computeVisaCost(withVisa({ studentApplicationFee: 150 }), fx)).toEqual({
      fee: 150_000,
      settle: null,
      total: 150_000,
    });
  });

  it('비자 데이터가 없거나 비어 있으면 전부 null', () => {
    const empty = { fee: null, settle: null, total: null };
    expect(computeVisaCost(withVisa(undefined), { CAD: 1000 })).toEqual(empty);
    expect(computeVisaCost(withVisa({}), { CAD: 1000 })).toEqual(empty);
  });

  it('번들 시드의 비자 데이터가 있는 모든 도시 — 합계 = 항목 합 (소수 환율)', () => {
    const cities = Object.values(seedAll.cities) as unknown as CityCostData[];
    const withData = cities.filter((c) => c.visa !== undefined);
    expect(withData.length).toBeGreaterThanOrEqual(20);
    for (const city of withData) {
      const cost = computeVisaCost(city, FRACTIONAL_FX);
      expect(cost.total).not.toBeNull();
      expect(cost.total).toBe((cost.fee ?? 0) + (cost.settle ?? 0));
    }
  });
});
