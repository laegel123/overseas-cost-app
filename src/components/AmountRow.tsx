/**
 * AmountRow — 금액 크기 목록의 한 줄 (ADR-103 결정 7).
 *
 * 기준 도시 값이 0원이라 퍼센트의 기준이 없는 화면(학비·세금의 서울 기준 상세)이 쓴다.
 * 비교가 아니라 **금액 크기**만 말하므로 기준선(가운데 세로선)·부호·퍼센트가 없고,
 * 막대는 왼쪽 끝에서 시작해 화면에서 가장 큰 금액이 가득 찬 길이가 된다.
 *
 * 막대 색은 진한 살구(`bg-apricot`, ADR-106)다 — 주황·파랑은 "기준보다 비쌈/쌈" 의 뜻이라
 * (`DiffBar`) 비교가 없는 막대에 쓰면 거짓말이 된다. 트랙은 `bg-line` 이고, 고른 줄에서는
 * 배경(`bg-selected`)과 밝기가 가까워 흰색(`bg-white`)으로 바꿔 "가득 찬 길이" 가 읽히게 한다.
 *
 * 열 폭(이름 88 / 막대 flex / 금액 72, 간격 10)은 `DiffRow` 와 같은 값이다 — 상세 화면
 * 끼리 세로줄이 어긋나 보이지 않게. 이름은 다른 줄과 같은 글자 크기로 두고, 열 폭을
 * 넘으면 낱말 사이에서 줄을 나눈다 (줄이지 않는다 — "American University in Dubai" 가
 * 옆 줄의 절반 크기로 나오던 것, 주인 결정 2026-12-14). 금액은 한 줄 + 줄이기 그대로다.
 *
 * `selected` 의 눈에 보이는 표식은 배경(`bg-selected`) 하나다 (ADR-107 — `DiffRow` 의 고른
 * 줄과 같은 규칙). 화면 읽기에는 `accessibilityState.selected` 가 전한다. 줄 높이는 고른
 * 줄과 아닌 줄이 같다.
 */

import * as React from 'react';

import { Pressable, View } from 'react-native';

import { Small, Tiny } from './typography/Text';

export type AmountRowProps = {
  name: string;
  /** 금액 — 예: "3,607,500원" */
  amount: string;
  /** 금액 아래 작은 글자 — 예: "월" */
  unit: string;
  /** 막대 길이 [0, 1] — 화면에서 가장 큰 금액이 1 */
  barRatio: number;
  selected?: boolean;
  onPress?: () => void;
  isLast?: boolean;
  testID?: string;
};

export function AmountRow({
  name,
  amount,
  unit,
  barRatio,
  selected = false,
  onPress,
  isLast = false,
  testID,
}: AmountRowProps): React.ReactElement {
  const barWidth = `${Math.max(0, Math.min(1, barRatio)) * 100}%` as const;
  const rowClassName = `flex-row items-center px-3 py-2.5 gap-2.5 ${
    selected ? 'bg-selected ' : ''
  }${isLast ? '' : 'border-b border-line'}`;
  // 선택 여부는 `accessibilityState` 가 전한다 (라벨에 섞지 않는다 — `DiffRow` 와 같은 규칙).
  const accessibilityLabel = `${name}, ${unit} ${amount}`;

  const content = (
    <>
      <View className="w-[88px]">
        {/* 줄 수를 묶지 않는다 — 긴 학교 이름은 글자를 줄이지 않고 낱말 사이에서 줄을 나눈다. */}
        <Small color="navy" className="font-manrope-bold">
          {name}
        </Small>
      </View>

      {/* 금액 크기 막대 — 왼쪽 끝에서 시작한다 (기준선이 없다). */}
      <View
        className={`flex-1 h-2.5 rounded-sm overflow-hidden ${selected ? 'bg-white' : 'bg-line'}`}
      >
        <View
          className="h-full rounded-sm bg-apricot"
          style={{ width: barWidth }}
          {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
        />
      </View>

      <View className="w-[72px] items-end">
        <Small
          color="navy"
          numberOfLines={1}
          adjustsFontSizeToFit
          className="font-manrope-extrabold"
        >
          {amount}
        </Small>
        <Tiny color={selected ? 'selected-gray' : 'gray-2'}>{unit}</Tiny>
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
