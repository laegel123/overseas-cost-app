/**
 * DiffRow — 차이 목록 구성 상세의 항목 행 (ADR-102 → ADR-103).
 *
 * 왼쪽: 항목 이름 + 기준 도시 가격 ("서울 10,000원")
 * 가운데: 기준 도시를 기준선으로 좌우로 뻗는 막대 — 비싸면 오른쪽 주황, 싸면 왼쪽
 *   청록, 비슷하면 기준선 위 작은 회색 표시
 * 오른쪽: 대상 도시 가격(굵게) + 차이 표기 ("+66%" / "−46%" / "비슷" / "2.1배")
 *
 * 색에만 의존하지 않는다 — 막대 방향 + 부호·숫자 + 색 3중 인코딩.
 *
 * 열 폭 (이름 88 / 막대 flex / 가격 72, 간격 10) 은 상세의 축 안내 줄
 * (`detail-<카테고리>-axis`) 과 맞물린다 — 바꾸면 그쪽 `basis-[…]` 도 함께 바꾼다.
 *
 * 열 폭이 고정이라 글자는 한 줄 + `adjustsFontSizeToFit` — 시스템 글꼴을 키우거나 기준
 * 도시 이름이 길어도 금액을 잘라내지 않고 줄여서 보여준다.
 *
 * `diff=null` 은 한쪽 값이 결측인 도시끼리 비교 (ADR-089) — 막대와 차이 표기를
 * 그리지 않는다. 값 자리에는 호출부가 `—` 를 넘긴다.
 */

import * as React from 'react';

import { View } from 'react-native';

import type { DiffKind } from '@/lib';

import { Small, Tiny, type TextColor } from './typography/Text';

export type DiffRowProps = {
  /** 항목 이름 — 예: "식당 한 끼" */
  name: string;
  /** 기준 도시 가격 한 줄 — 예: "서울 10,000원" */
  baseLabel: string;
  /** 대상 도시 가격 — 예: "21,000원" */
  cityPrice: string;
  /** 차이 판정·표기 (`priceDiff` 결과). `null` = 비교 불가. */
  diff: { kind: DiffKind; label: string } | null;
  /**
   * 막대 길이 — 한쪽(기준선 ~ 끝) 폭 대비 [0, 1]. 화면에서 차이가 가장 큰 항목이 1.
   * `kind='same'` 이면 쓰지 않는다 (고정 폭 표시).
   */
  barRatio: number;
  /** 마지막 행 — bottom border 없음 */
  isLast?: boolean;
  testID?: string;
};

const DIFF_COLOR: Record<DiffKind, TextColor> = {
  up: 'orange',
  same: 'gray-2',
  down: 'teal',
};

export function DiffRow({
  name,
  baseLabel,
  cityPrice,
  diff,
  barRatio,
  isLast = false,
  testID,
}: DiffRowProps): React.ReactElement {
  const barWidth = `${Math.max(0, Math.min(1, barRatio)) * 100}%` as const;

  return (
    <View
      className={`flex-row items-center px-3 py-2.5 gap-2.5 ${
        isLast ? '' : 'border-b border-line'
      }`}
      accessible
      accessibilityLabel={[name, baseLabel, cityPrice, diff?.label]
        .filter((part) => part !== undefined)
        .join(', ')}
      testID={testID}
    >
      <View className="w-[88px]">
        <Small color="navy" numberOfLines={1} adjustsFontSizeToFit className="font-manrope-bold">
          {name}
        </Small>
        <Tiny numberOfLines={1} adjustsFontSizeToFit>
          {baseLabel}
        </Tiny>
      </View>

      {/* 막대 — 좌우 절반씩, 가운데가 기준 도시 가격 */}
      <View className="flex-1 flex-row items-center h-5">
        <View className="flex-1 items-end">
          {diff?.kind === 'down' && (
            <View
              className="h-2.5 rounded-sm bg-teal"
              style={{ width: barWidth }}
              {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
            />
          )}
        </View>
        <View className="w-px h-full bg-gray-2 opacity-50" />
        <View className="flex-1 items-start">
          {diff?.kind === 'up' && (
            <View
              className="h-2.5 rounded-sm bg-orange"
              style={{ width: barWidth }}
              {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
            />
          )}
        </View>
        {diff?.kind === 'same' && (
          <View
            className="absolute inset-0 items-center justify-center"
            pointerEvents="none"
          >
            <View
              className="w-1.5 h-2.5 rounded-sm bg-gray-2"
              {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
            />
          </View>
        )}
      </View>

      <View className="w-[72px] items-end">
        <Small color="navy" numberOfLines={1} adjustsFontSizeToFit className="font-manrope-extrabold">
          {cityPrice}
        </Small>
        {diff !== null && (
          <Tiny
            color={DIFF_COLOR[diff.kind]}
            numberOfLines={1} adjustsFontSizeToFit
            className="font-manrope-bold"
            {...(testID !== undefined ? { testID: `${testID}-diff` } : {})}
          >
            {diff.label}
          </Tiny>
        )}
      </View>
    </View>
  );
}
