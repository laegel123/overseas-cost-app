/**
 * RateBand — 환율 띠 (ADR-102 → ADR-103 공용 부품).
 *
 * `1 CAD = **962원**` + 오른쪽 끝 "11월 8일 기준". 1원 미만 통화는 기준 단위를 키운다
 * (`scaleRateUnit` — `1,000 VND = 53원`). 원화 쪽만 굵게 그린다.
 *
 * 띠 자체의 배치는 `InfoBand` 책임 — 여기는 환율 문구만 만든다.
 *
 * 표시할 통화는 **호출부가 정한다** (순서·중복 제거·KRW 제외). 상세 화면은 서울 모드면
 * 대상 도시 통화 1개, 도시끼리 모드면 두 도시 통화를 넘긴다 (ADR-089).
 */

import * as React from 'react';

import { formatMonthDay, scaleRateUnit } from '@/lib';
import type { ExchangeRates } from '@/types/city';

import { InfoBand } from './InfoBand';
import { Small, Tiny } from './typography/Text';

export type RateBandProps = {
  /** 표시할 통화 — 호출부가 순서·중복·KRW 제외를 정해 넘긴다. */
  currencies: readonly string[];
  fx: ExchangeRates;
  /** ISO 시각. null 이면 "기준일 ?" */
  lastSync: string | null;
  /** 띠 `<testID>` · 통화 줄 `<testID>-<통화>` · 날짜 `<testID>-date`. */
  testID?: string;
};

/**
 * 환율 한 줄의 두 토막 — `1,000 VND` / `53원`. 환율 결측은 `?` 로 가시화한다
 * (삼키지 않는다 — CLAUDE.md).
 */
function formatRate(currency: string, fx: ExchangeRates): { unit: string; krw: string } {
  const rate = fx[currency];
  if (rate === undefined) return { unit: `1 ${currency}`, krw: '?원' };
  const scaled = scaleRateUnit(rate);
  return {
    unit: `${scaled.unit.toLocaleString('ko-KR')} ${currency}`,
    krw: `${scaled.krw.toLocaleString('ko-KR')}원`,
  };
}

export function RateBand({
  currencies,
  fx,
  lastSync,
  testID,
}: RateBandProps): React.ReactElement {
  return (
    <InfoBand
      tag="환율"
      right={
        <Tiny {...(testID !== undefined ? { testID: `${testID}-date` } : {})}>
          {lastSync ? `${formatMonthDay(lastSync)} 기준` : '기준일 ?'}
        </Tiny>
      }
      {...(testID !== undefined ? { testID } : {})}
    >
      {currencies.map((currency) => {
        const rate = formatRate(currency, fx);
        return (
          <Small
            key={currency}
            color="gray"
            {...(testID !== undefined ? { testID: `${testID}-${currency}` } : {})}
          >
            {`${rate.unit} = `}
            <Small color="navy" className="font-manrope-bold">
              {rate.krw}
            </Small>
          </Small>
        );
      })}
    </InfoBand>
  );
}
