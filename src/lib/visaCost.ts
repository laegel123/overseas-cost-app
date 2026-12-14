/**
 * 비자 신청 수수료 (KRW) — 비교·상세 화면이 함께 쓰는 단일 출처 (ADR-110).
 *
 * 비자 금액은 신청 수수료 하나다. 기기에 저장된 옛 도시 JSON 에 `settlementApprox`
 * (정착 비용 추정) 가 남아 있어도 읽지 않는다.
 */

import type { CityCostData, ExchangeRates } from '@/types/city';

import { convertToKRW } from './currency';

/** `studentApplicationFee ?? workApplicationFee`. 없으면 null (0원으로 표시하지 않는다). */
export function computeVisaFee(city: CityCostData, fx: ExchangeRates): number | null {
  const visa = city.visa;
  const feeRaw = visa ? visa.studentApplicationFee ?? visa.workApplicationFee : undefined;
  return feeRaw !== undefined ? convertToKRW(feeRaw, city.currency, fx) : null;
}
