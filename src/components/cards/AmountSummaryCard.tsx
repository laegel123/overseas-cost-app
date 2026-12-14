/**
 * AmountSummaryCard — 금액만 말하는 살구색 요약 카드 (ADR-103 결정 7, 색은 ADR-106).
 *
 * 기준 도시 값이 0원이라 퍼센트의 기준이 없는 화면(학비·세금의 서울 기준 상세)이 쓴다.
 * `DiffSummaryCard` 와 **겉모습은 같고**(배경·모서리·그림자·글자 크기) 할 말만 다르다 —
 * 차이·평균·개수 칩·극값 줄이 없고 큰 글자가 금액 하나다. 그 카드에 prop 을 더해
 * 모든 줄을 선택적으로 만드는 대신 작은 카드를 따로 뒀다 (차이를 말하는 카드와 금액만
 * 말하는 카드는 할 말이 다르다 — 한 부품에 섞으면 호출부마다 `null` 을 줄줄이 넘긴다).
 *
 * 금액 계산·문구는 호출부 책임 — 카드는 그리기만 한다.
 */

import * as React from 'react';

import { View } from 'react-native';

import { shadows } from '@/theme/tokens';

import { Display, Small } from '../typography/Text';

export type AmountSummaryCardProps = {
  /** 첫 줄 — 예: "밴쿠버 학비 · UBC" */
  caption: string;
  /** 큰 글자 — 예: "월 3,607,500원" */
  amount: string;
  /** 큰 글자 아래 작은 한 줄 — 예: "연 43,290,000원". 없으면 줄을 그리지 않는다 (학비). */
  note?: string;
  testID?: string;
};

export function AmountSummaryCard({
  caption,
  amount,
  note,
  testID,
}: AmountSummaryCardProps): React.ReactElement {
  return (
    <View style={shadows.card} className="rounded-hero p-4 bg-orange-soft" testID={testID}>
      <Small color="navy" className="opacity-75">
        {caption}
      </Small>
      <Display
        color="navy"
        numberOfLines={1}
        adjustsFontSizeToFit
        className="mt-0.5"
        {...(testID !== undefined ? { testID: `${testID}-amount` } : {})}
      >
        {amount}
      </Display>
      {note !== undefined && (
        <Small
          color="navy"
          className="opacity-75 mt-1"
          {...(testID !== undefined ? { testID: `${testID}-note` } : {})}
        >
          {note}
        </Small>
      )}
    </View>
  );
}
