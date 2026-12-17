/**
 * docs/TESTING.md §9.3.5 — computeVisaFee (비교·상세 화면의 비자 금액 단일 출처, ADR-110).
 */

import { vancouverValid } from '@/__fixtures__/cities/vancouver-valid';
import type { CityCostData, ExchangeRates } from '@/types/city';

import seedAll from '../../../data/seed/all.json';
import { computeVisaFee } from '../visaCost';

function withVisa(visa: CityCostData['visa']): CityCostData {
  const { visa: _omit, ...rest } = vancouverValid;
  return visa === undefined ? rest : { ...rest, visa };
}

describe('computeVisaFee', () => {
  it('신청 수수료를 원 단위로 환산한다', () => {
    // 150 × 921.9703 = 138,295.545 → 138,296
    expect(computeVisaFee(withVisa({ studentApplicationFee: 150 }), { CAD: 921.9703 })).toBe(
      138_296,
    );
  });

  it('수수료는 studentApplicationFee 우선, 없으면 workApplicationFee', () => {
    const fx: ExchangeRates = { CAD: 1000 };
    expect(
      computeVisaFee(withVisa({ studentApplicationFee: 150, workApplicationFee: 255 }), fx),
    ).toBe(150_000);
    expect(computeVisaFee(withVisa({ workApplicationFee: 255 }), fx)).toBe(255_000);
  });

  it('비자 데이터가 없거나 비어 있으면 null (0원으로 내지 않는다)', () => {
    expect(computeVisaFee(withVisa(undefined), { CAD: 1000 })).toBeNull();
    expect(computeVisaFee(withVisa({}), { CAD: 1000 })).toBeNull();
  });

  it('기기에 남은 옛 JSON 의 settlementApprox 는 더하지 않는다', () => {
    const legacy = { studentApplicationFee: 150, settlementApprox: 2500 };
    expect(computeVisaFee(withVisa(legacy), { CAD: 1000 })).toBe(150_000);
    // 정착 비용만 있던 도시는 수수료가 없는 도시다.
    const settleOnly = { settlementApprox: 2500 } as CityCostData['visa'];
    expect(computeVisaFee(withVisa(settleOnly), { CAD: 1000 })).toBeNull();
  });

  it('번들 시드의 서울을 뺀 모든 도시에 수수료가 있다', () => {
    const cities = Object.values(seedAll.cities) as unknown as CityCostData[];
    const withData = cities.filter((c) => c.visa !== undefined);
    expect(withData).toHaveLength(22);
    for (const city of withData) {
      expect(computeVisaFee(city, { [city.currency]: 1 })).toBeGreaterThan(0);
    }
  });
});
