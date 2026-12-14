/**
 * DiffSummaryCard — 상세·비교 화면의 남색 요약 카드 (ADR-102 → ADR-103).
 *
 * 식비·교통: "{도시} 식비는 서울보다" / "평균 +24%" / 비쌈·비슷·쌈 개수 칩 / 가장 비싼
 * 항목과 가장 싼 항목. 단가 합계는 보여주지 않는다 — 우유 1L 와 식당 한 끼를 더한 값은
 * 장바구니가 아니라서 읽을 수 있는 숫자가 아니다.
 *
 * 월세: 카드가 **고른 형태 하나**를 말한다 (ADR-103) — 앞말(`lead`)과 개수 칩을 넘기지
 * 않고, 큰 글자 아래 두 도시의 금액을 `lines` 로 둔다.
 *
 * 비교 화면의 합계 카드: 큰 글자가 합계끼리의 차이고(앞말 없음), `lines` 는 금액 3줄
 * (기준 합계·대상 합계·차이), 맨 아래 `footer` 줄이 무엇을 더한 값인지 말한다 (ADR-103
 * step 4 — "포함한 항목의 단가 합 · 월세·식비·교통").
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
  /**
   * 큰 글자 앞말 — 식비·교통은 `'평균'`. 한 항목만 말하는 카드(월세)는 넘기지 않는다
   * ("평균 2.1배" 는 거짓이 된다).
   */
  lead?: string;
  /** 큰 글자 — 항목별 차이의 평균 또는 한 항목의 차이. `null` = 비교 불가 → `—`. */
  average: DiffLabel | null;
  /** 비쌈·비슷·쌈 개수 칩. 넘기지 않으면 칩을 그리지 않는다 (월세). */
  counts?: Record<DiffKind, number>;
  /**
   * 큰 글자 아래 금액 줄 — 월세의 "{기준} 776,667원" / "{도시} 1,605,578원".
   * 넘기지 않으면 그리지 않는다 (식비·교통 — 단가 합계는 읽을 수 없는 숫자다).
   */
  lines?: readonly { label: string; value: string }[];
  /** 가장 비싼 항목. `null` 이면 그 줄을 그리지 않는다. */
  mostExpensive: { name: string; label: string } | null;
  /** 가장 싼 항목. `null` 이면 그 줄을 그리지 않는다. */
  cheapest: { name: string; label: string } | null;
  /**
   * 맨 아래 한 줄 — 비교 화면 합계 카드의 "포함한 항목의 단가 합 · 월세·식비·교통".
   * 넘기지 않으면 그리지 않는다 (상세의 요약 카드).
   */
  footer?: string;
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
  lead,
  average,
  counts,
  lines,
  mostExpensive,
  cheapest,
  footer,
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
        {lead !== undefined && <Display color="white">{lead}</Display>}
        <Display color={average === null ? 'white' : AVERAGE_COLOR[average.kind]}>
          {average === null ? '—' : average.label}
        </Display>
      </View>

      {lines !== undefined && (
        <View className="mt-1.5 gap-0.5">
          {lines.map((line, idx) => (
            <View
              key={line.label}
              className="flex-row gap-1.5"
              {...(testID !== undefined ? { testID: `${testID}-line-${idx}` } : {})}
            >
              <Small color="white" className="opacity-75">
                {line.label}
              </Small>
              <Small color="white" numberOfLines={1} className="flex-1 font-manrope-bold">
                {line.value}
              </Small>
            </View>
          ))}
        </View>
      )}

      {counts !== undefined && (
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
      )}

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

      {footer !== undefined && (
        <View
          className="mt-3 pt-2.5 border-t border-white/15"
          {...(testID !== undefined ? { testID: `${testID}-footer` } : {})}
        >
          <Small color="white" className="opacity-75">
            {footer}
          </Small>
        </View>
      )}
    </View>
  );
}
