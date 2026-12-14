/**
 * DiffRow — 차이 목록 구성 상세의 항목 행 (ADR-102 → ADR-103).
 *
 * 왼쪽: 항목 이름 + 기준 도시 가격 ("서울 10,000원")
 * 가운데: 기준 도시를 기준선으로 좌우로 뻗는 막대 — 비싸면 오른쪽 주황, 싸면 왼쪽
 *   파랑, 비슷하면 기준선 위 작은 회색 표시
 * 오른쪽: 대상 도시 가격(굵게) + 차이 표기 ("+66%" / "−46%" / "비슷" / "2.1배")
 *
 * 색에만 의존하지 않는다 — 막대 방향 + 부호·숫자 + 색 3중 인코딩.
 *
 * 열 폭 (이름 88 / 막대 flex / 가격 72, 간격 10) 은 상세의 축 안내 줄
 * (`detail-<카테고리>-axis`) 과 맞물린다 — 바꾸면 그쪽 양옆 빈 칸 `w-[…]` 도 함께 바꾼다.
 *
 * 열 폭이 고정이라 글자는 한 줄 + `adjustsFontSizeToFit` — 시스템 글꼴을 키우거나 기준
 * 도시 이름이 길어도 금액을 잘라내지 않고 줄여서 보여준다.
 *
 * `diff=null` 은 한쪽 값이 결측인 도시끼리 비교 (ADR-089) — 막대와 차이 표기를
 * 그리지 않는다. 값 자리에는 호출부가 `—` 를 넘긴다.
 *
 * `onPress`·`selected` 는 **고르는 목록** 전용이다 (월세 — 줄을 눌러 주거 형태를 고른다,
 * ADR-060·ADR-103). 넘기지 않으면 렌더가 종전과 같다 (식비·교통).
 */

import * as React from 'react';

import { Pressable, View } from 'react-native';

import type { DiffKind } from '@/lib';

import { DiffBar, DIFF_TEXT_COLOR } from './DiffBar';
import { Small, Tiny } from './typography/Text';
import type { TextColor } from './typography/Text';

/** 고른 줄(`bg-selected`) 위의 차이 글자색 — 같은 계열의 더 진한 색으로 대비 4.5:1 을 지킨다 (ADR-107). */
const SELECTED_DIFF_TEXT_COLOR: Record<DiffKind, TextColor> = {
  up: 'selected-orange',
  same: 'selected-gray',
  down: 'selected-blue',
};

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
  /** 줄 탭 핸들러 — 지정 시 Pressable 로 감싼다. 미지정 시 일반 View (종전 렌더). */
  onPress?: () => void;
  /**
   * 고르는 목록에서 고른 줄 (ADR-103 → ADR-107). 눈에 보이는 표식은 배경
   * (`bg-selected`) 하나이고 화면 읽기에는 `accessibilityState.selected` 가 전한다.
   * 막대의 주황·파랑과 섞이지 않는 중성 배경이라 막대가 묻히지 않는다. 진한 배경
   * 위에서 작은 글자가 흐려지지 않게 고른 줄만 글자색을 같은 계열의 더 진한 색으로 쓴다
   * (`gray-2` → `selected-gray`, `orange` → `selected-orange`, `blue` → `selected-blue`).
   */
  selected?: boolean;
  testID?: string;
};

export function DiffRow({
  name,
  baseLabel,
  cityPrice,
  diff,
  barRatio,
  isLast = false,
  onPress,
  selected = false,
  testID,
}: DiffRowProps): React.ReactElement {
  const rowClassName = `flex-row items-center px-3 py-2.5 gap-2.5 ${
    selected ? 'bg-selected ' : ''
  }${isLast ? '' : 'border-b border-line'}`;
  const accessibilityLabel = [name, baseLabel, cityPrice, diff?.label]
    .filter((part) => part !== undefined)
    .join(', ');

  const content = (
    <>
      <View className="w-[88px]">
        <Small color="navy" numberOfLines={1} adjustsFontSizeToFit className="font-manrope-bold">
          {name}
        </Small>
        <Tiny color={selected ? 'selected-gray' : 'gray-2'} numberOfLines={1} adjustsFontSizeToFit>
          {baseLabel}
        </Tiny>
      </View>

      {/* 막대 — 좌우 절반씩, 가운데가 기준 도시 가격 (비교 화면 카드와 같은 조각) */}
      <DiffBar
        kind={diff?.kind ?? null}
        ratio={barRatio}
        {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
      />

      <View className="w-[72px] items-end">
        <Small color="navy" numberOfLines={1} adjustsFontSizeToFit className="font-manrope-extrabold">
          {cityPrice}
        </Small>
        {diff !== null && (
          <Tiny
            color={selected ? SELECTED_DIFF_TEXT_COLOR[diff.kind] : DIFF_TEXT_COLOR[diff.kind]}
            numberOfLines={1} adjustsFontSizeToFit
            className="font-manrope-bold"
            {...(testID !== undefined ? { testID: `${testID}-diff` } : {})}
          >
            {diff.label}
          </Tiny>
        )}
      </View>
    </>
  );

  if (onPress !== undefined) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessible
        accessibilityLabel={accessibilityLabel}
        className={rowClassName}
        testID={testID}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View
      className={rowClassName}
      accessible
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {content}
    </View>
  );
}
