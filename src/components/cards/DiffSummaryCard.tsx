/**
 * DiffSummaryCard — 식비 상세의 남색 요약 카드 (ADR-102).
 *
 * "{도시} 식비는 서울보다" / "평균 +24%" / 비쌈·비슷·쌈 개수 칩 / 가장 비싼 항목과
 * 가장 싼 항목. 단가 합계는 보여주지 않는다 — 우유 1L 와 식당 한 끼를 더한 값은
 * 장바구니가 아니라서 읽을 수 있는 숫자가 아니다.
 *
 * 계산은 `summarizePriceDiffs` (`src/lib/priceDiff.ts`) 책임 — 카드는 그리기만 한다.
 */

import * as React from 'react';

import { View } from 'react-native';

import type { DiffKind } from '@/lib';
import { shadows } from '@/theme/tokens';

import { Display, Small, type TextColor } from '../typography/Text';

type DiffLabel = { kind: DiffKind; label: string };

export type DiffSummaryCardProps = {
  /** 첫 줄 — 예: "밴쿠버 식비는 서울보다" */
  caption: string;
  /** 항목별 차이의 평균. `null` = 비교할 수 있는 항목이 없음 → `—`. */
  average: DiffLabel | null;
  counts: Record<DiffKind, number>;
  /** 가장 비싼 항목. `null` 이면 그 줄을 그리지 않는다. */
  mostExpensive: { name: string; label: string } | null;
  /** 가장 싼 항목. `null` 이면 그 줄을 그리지 않는다. */
  cheapest: { name: string; label: string } | null;
  testID?: string;
};

/** navy 배경 위 색 — 청록은 밝은 톤(`teal-light`)을 쓴다. */
const AVERAGE_COLOR: Record<DiffKind, TextColor> = {
  up: 'orange',
  same: 'white',
  down: 'teal-light',
};

const CHIPS: { kind: DiffKind; label: string; dotClass: string }[] = [
  { kind: 'up', label: '비쌈', dotClass: 'bg-orange' },
  { kind: 'same', label: '비슷', dotClass: 'bg-gray-2' },
  { kind: 'down', label: '쌈', dotClass: 'bg-teal-light' },
];

export function DiffSummaryCard({
  caption,
  average,
  counts,
  mostExpensive,
  cheapest,
  testID,
}: DiffSummaryCardProps): React.ReactElement {
  const extremes = [
    { key: 'most-expensive', title: '가장 비싼 항목', item: mostExpensive },
    { key: 'cheapest', title: '가장 싼 항목', item: cheapest },
  ].flatMap((e) => (e.item === null ? [] : [{ ...e, item: e.item }]));

  return (
    <View
      style={shadows.navyCard}
      className="rounded-hero p-4 bg-navy"
      testID={testID}
    >
      <Small color="white" className="opacity-75">
        {caption}
      </Small>
      <View
        className="flex-row items-baseline gap-2 mt-0.5"
        {...(testID !== undefined ? { testID: `${testID}-average` } : {})}
      >
        <Display color="white">평균</Display>
        <Display color={average === null ? 'white' : AVERAGE_COLOR[average.kind]}>
          {average === null ? '—' : average.label}
        </Display>
      </View>

      <View className="flex-row flex-wrap gap-1.5 mt-2.5">
        {CHIPS.map((chip) => (
          <View
            key={chip.kind}
            className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-chip bg-white/10"
            {...(testID !== undefined ? { testID: `${testID}-chip-${chip.kind}` } : {})}
          >
            <View className={`w-1.5 h-1.5 rounded-chip ${chip.dotClass}`} />
            <Small color="white">{`${chip.label} ${counts[chip.kind]}`}</Small>
          </View>
        ))}
      </View>

      {extremes.length > 0 && (
        <View className="mt-3 pt-2.5 border-t border-white/15 gap-1">
          {extremes.map((e) => (
            <View
              key={e.key}
              className="flex-row gap-1.5"
              {...(testID !== undefined ? { testID: `${testID}-${e.key}` } : {})}
            >
              <Small color="white" className="opacity-75">
                {e.title}
              </Small>
              <Small color="white" numberOfLines={1} className="flex-1 font-manrope-bold">
                {`${e.item.name} ${e.item.label}`}
              </Small>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
