/**
 * 비자/정착 비용 (KRW) — 비교·상세 화면이 함께 쓰는 단일 출처.
 *
 * 합계는 **항목마다 원 단위로 반올림한 뒤 더한다** — 상세 화면의 항목 줄을 더하면
 * 합계가 되어야 하기 때문이다. 현지 통화로 먼저 더한 뒤 환산하면 1원이 어긋난다
 * (밴쿠버: 2,443,223원 vs 2,443,222원).
 */

import type { CityCostData, ExchangeRates } from '@/types/city';

import { convertToKRW } from './currency';

export type VisaCost = {
  /** 비자 신청 수수료 — `studentApplicationFee ?? workApplicationFee`. 없으면 null. */
  fee: number | null;
  /** 정착 비용 (대략). 없으면 null. */
  settle: number | null;
  /** 있는 항목의 합. 항목이 하나도 없으면 null (0원으로 표시하지 않는다). */
  total: number | null;
};

export function computeVisaCost(city: CityCostData, fx: ExchangeRates): VisaCost {
  const visa = city.visa;
  const feeRaw = visa ? visa.studentApplicationFee ?? visa.workApplicationFee : undefined;
  const settleRaw = visa?.settlementApprox;
  const fee = feeRaw !== undefined ? convertToKRW(feeRaw, city.currency, fx) : null;
  const settle = settleRaw !== undefined ? convertToKRW(settleRaw, city.currency, fx) : null;
  const total = fee === null && settle === null ? null : (fee ?? 0) + (settle ?? 0);
  return { fee, settle, total };
}
