/**
 * CompareExtraRow — 비교 화면 "기타 알아보기" 목록의 한 줄 (학비·세금·비자/정착, ADR-108).
 *
 * 합계에 더하지 않고 **금액만** 알려 주는 줄이다. 막대·퍼센트 차이가 없고, 누르면 상세로
 * 간다 (오른쪽 꺾쇠). 금액은 전부 원 단위다 (호출부가 만들어 넘긴다).
 *
 * 그림은 금액 개수로 갈린다:
 *   - **1개** (서울 기준 모드 — 대상 도시 금액만): 아이콘 → 이름 → 금액(굵게) + 그 아래
 *     기간(`unit` — "1년"·"1회"·"월") → 꺾쇠. 도시 이름은 적지 않는다 (제목이 말한다).
 *   - **2개** (도시끼리 모드): 금액이 두 줄이라 기간을 이름 **아래**로 옮기고, 오른쪽에
 *     줄마다 "도시 이름 + 금액" 을 오른쪽 정렬로 둔다. 좁은 화면·긴 도시 이름에서는
 *     도시 이름이 `…` 로 줄고 금액은 줄지 않는다. 값이 없는 도시는 `—` (0원으로 쓰지 않는다).
 *     두 도시의 차이는 상세가 말한다.
 */

import * as React from 'react';

import { Pressable, View } from 'react-native';

import { CATEGORY_ICON } from '@/lib';
import { colors } from '@/theme/tokens';
import type { SourceCategory } from '@/types/city';

import { Icon } from './Icon';
import { H3, Small, Tiny } from './typography/Text';

/** 값이 없는 도시의 금액 자리 (ADR-089 — 0원으로 쓰지 않는다). */
const MISSING_VALUE = '—';

export type CompareExtraAmount = {
  /** 도시 이름 — 예: "밴쿠버" */
  city: string;
  /** 금액 — 예: "41,488,680원". `null` = 그 도시에 값이 없음 → `—`. */
  value: string | null;
};

export type CompareExtraRowProps = {
  category: SourceCategory;
  /** 카테고리 라벨 — 예: "학비" */
  label: string;
  /** 금액의 기간 — "1년" / "1회" / "월" */
  unit: string;
  /** 금액 1개(서울 기준 모드) 또는 2개(도시끼리 모드 — 기준 도시, 대상 도시 순서). */
  amounts: readonly CompareExtraAmount[];
  /** 마지막 줄 — bottom border 없음 */
  isLast?: boolean;
  onPress: () => void;
  testID?: string;
};

export function CompareExtraRow({
  category,
  label,
  unit,
  amounts,
  isLast = false,
  onPress,
  testID,
}: CompareExtraRowProps): React.ReactElement {
  const single = amounts.length === 1 ? amounts[0] : undefined;
  const accessibilityLabel = [
    label,
    unit,
    ...amounts.map((a) => `${a.city} ${a.value ?? '값 없음'}`),
  ].join(', ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className={`flex-row items-center px-3 py-3 gap-2.5 ${
        isLast ? '' : 'border-b border-line'
      }`}
      testID={testID}
    >
      <View className="w-8 h-8 rounded-icon-sm items-center justify-center bg-light">
        <Icon name={CATEGORY_ICON[category]} size={18} color={colors.navy} />
      </View>

      <View className="shrink-0">
        <H3 numberOfLines={1}>{label}</H3>
        {single === undefined && <Tiny>{unit}</Tiny>}
      </View>

      {single !== undefined ? (
        <View className="flex-1 min-w-0 items-end">
          <Small
            color="navy"
            numberOfLines={1}
            adjustsFontSizeToFit
            className="font-manrope-extrabold"
            {...(testID !== undefined ? { testID: `${testID}-amount` } : {})}
          >
            {single.value ?? MISSING_VALUE}
          </Small>
          <Tiny>{unit}</Tiny>
        </View>
      ) : (
        <View className="flex-1 min-w-0 gap-0.5">
          {amounts.map((a, idx) => (
            <View key={a.city} className="flex-row items-baseline justify-end gap-1.5">
              <Tiny numberOfLines={1} className="shrink">
                {a.city}
              </Tiny>
              <Small
                color="navy"
                numberOfLines={1}
                className="shrink-0 font-manrope-extrabold"
                {...(testID !== undefined ? { testID: `${testID}-amount-${idx}` } : {})}
              >
                {a.value ?? MISSING_VALUE}
              </Small>
            </View>
          ))}
        </View>
      )}

      <Icon name="chev-right" size={16} color={colors.gray2} />
    </Pressable>
  );
}
