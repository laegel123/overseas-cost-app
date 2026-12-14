/**
 * DiffBar — 기준선 막대 (ADR-102 → ADR-103 공용 조각).
 *
 * 가운데 세로선이 기준 도시 가격이고, 대상 도시가 비싸면 오른쪽으로 주황 막대가, 싸면
 * 왼쪽으로 청록 막대가 뻗는다. 비슷하면 기준선 위에 작은 회색 표시만 둔다 (막대 길이를
 * 쓰지 않는다 — ±5% 안의 차이는 길이로 말할 것이 없다).
 *
 * 상세의 항목 행(`DiffRow`) 과 비교 화면의 항목 카드(`ComparePair`) 가 **같은 그림**을
 * 쓰도록 꺼낸 조각이다 — 두 곳에 같은 JSX 를 복사하지 않는다 (ADR-103 step 4).
 *
 * `kind=null` 은 한쪽 값이 결측이라 비교할 수 없는 경우 (ADR-089) — 기준선만 그리고
 * 막대는 그리지 않는다. 결측을 0 으로 바꿔 막대를 꾸미지 않는다.
 */

import * as React from 'react';

import { View } from 'react-native';

import type { DiffKind } from '@/lib';

import type { TextColor } from './typography/Text';

/** 차이 표기 글자색 — 막대 색(`bg-orange`/`bg-teal`/`bg-gray-2`) 과 짝이다. */
export const DIFF_TEXT_COLOR: Record<DiffKind, TextColor> = {
  up: 'orange',
  same: 'gray-2',
  down: 'teal',
};

export type DiffBarProps = {
  /** 차이 방향. `null` = 비교 불가 → 막대 없음. */
  kind: DiffKind | null;
  /**
   * 막대 길이 — 한쪽(기준선 ~ 끝) 폭 대비 [0, 1]. 화면의 막대 끝이 뜻하는 차이는
   * 호출부가 정한다 (`summarizePriceDiffs` 의 `barScalePct` — ADR-103).
   * `kind='same'` 이면 쓰지 않는다 (고정 폭 표시).
   */
  ratio: number;
  /** 막대 자체의 testID — 호출부가 `<행 testID>-bar` 를 넘긴다. */
  testID?: string;
};

export function DiffBar({ kind, ratio, testID }: DiffBarProps): React.ReactElement {
  const barWidth = `${Math.max(0, Math.min(1, ratio)) * 100}%` as const;

  return (
    <View className="flex-1 flex-row items-center h-5">
      <View className="flex-1 items-end">
        {kind === 'down' && (
          <View
            className="h-2.5 rounded-sm bg-teal"
            style={{ width: barWidth }}
            {...(testID !== undefined ? { testID } : {})}
          />
        )}
      </View>
      <View className="w-px h-full bg-gray-2 opacity-50" />
      <View className="flex-1 items-start">
        {kind === 'up' && (
          <View
            className="h-2.5 rounded-sm bg-orange"
            style={{ width: barWidth }}
            {...(testID !== undefined ? { testID } : {})}
          />
        )}
      </View>
      {kind === 'same' && (
        <View
          className="absolute inset-0 items-center justify-center"
          pointerEvents="none"
        >
          <View
            className="w-1.5 h-2.5 rounded-sm bg-gray-2"
            {...(testID !== undefined ? { testID } : {})}
          />
        </View>
      )}
    </View>
  );
}
