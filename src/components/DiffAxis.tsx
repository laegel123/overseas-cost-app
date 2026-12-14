/**
 * DiffAxis — 기준선 막대 목록 위의 축 안내 줄 ('← 쌈' · '비쌈 →').
 *
 * 막대 열과 같은 폭에 '← 쌈'(왼쪽 끝)·'비쌈 →'(오른쪽 끝)을 둔다. 글자 위치·화살표·색이
 * 아래 막대(`DiffBar`)가 뻗는 방향·색과 같다. 화살표는 글꼴 글자가 아니라 선 아이콘이고
 * 화면 읽기에서는 읽히지 않는다 (라벨이 대신 말한다). 기준 도시 이름은 화면에 쓰지 않고
 * (요약 카드가 이미 말한다) 화면 읽기용 라벨에만 남긴다.
 *
 * 상세의 차이 목록(`DiffRow`)과 비교 화면의 항목 목록(`ComparePair`)이 함께 쓴다 (ADR-108).
 * 양옆 빈 칸의 폭은 목록 줄의 바깥 열 + 간격이라 호출부가 넘긴다 — 줄의 열 폭을 바꾸면
 * 그 호출부의 `leftClassName`·`rightClassName` 도 함께 바꾼다.
 */

import * as React from 'react';

import { View } from 'react-native';

import { colors } from '@/theme/tokens';

import { Icon } from './Icon';
import { Tiny } from './typography/Text';

/**
 * 축 안내 화살표 — 촉이 작고 몸통이 긴 모양 (Icon arrow-left·arrow-right). 11px 글자 옆에서
 * 굵은 글자와 무게가 맞는 크기·선 굵기다. 몸통이 가로로만 길어 2.4 가 얇아 보이지 않는 최소다.
 */
const AXIS_ARROW_SIZE = 14;
const AXIS_ARROW_STROKE = 2.4;

export type DiffAxisProps = {
  /** 기준 도시 이름 — 화면 읽기 라벨에만 쓴다. */
  baseName: string;
  /** 막대 열 왼쪽 빈 칸의 폭 클래스 — 예: `w-[98px]` (이름 열 88 + 간격 10). */
  leftClassName: string;
  /** 막대 열 오른쪽 빈 칸의 폭 클래스 — 예: `w-[82px]` (가격 열 72 + 간격 10). */
  rightClassName: string;
  testID?: string;
};

export function DiffAxis({
  baseName,
  leftClassName,
  rightClassName,
  testID,
}: DiffAxisProps): React.ReactElement {
  return (
    <View className="flex-row items-center px-3 mb-1.5">
      <View
        className="flex-1 flex-row items-center"
        accessible
        accessibilityLabel={`막대가 왼쪽이면 ${baseName}보다 쌈, 오른쪽이면 비쌈`}
        testID={testID}
      >
        <View className={leftClassName} />
        {/* -mx-px: 아이콘 상자 안쪽 여백(14 × 2/24 ≈ 1)만큼 밀어 화살촉이 막대 끝에 닿게 한다.
            -translate-y-px: 한글 글자가 줄 가운데보다 조금 위에 앉아, 화살표를 1 올려 맞춘다. */}
        <View className="flex-1 flex-row items-center justify-between -mx-px">
          <View className="flex-row items-center gap-[3px]">
            <View className="-translate-y-px">
              <Icon
                name="arrow-left"
                size={AXIS_ARROW_SIZE}
                strokeWidth={AXIS_ARROW_STROKE}
                color={colors.blue}
                {...(testID !== undefined ? { testID: `${testID}-arrow-left` } : {})}
              />
            </View>
            <Tiny color="blue" className="font-manrope-bold">
              쌈
            </Tiny>
          </View>
          <View className="flex-row items-center gap-[3px]">
            <Tiny color="orange" className="font-manrope-bold">
              비쌈
            </Tiny>
            <View className="-translate-y-px">
              <Icon
                name="arrow-right"
                size={AXIS_ARROW_SIZE}
                strokeWidth={AXIS_ARROW_STROKE}
                color={colors.orange}
                {...(testID !== undefined ? { testID: `${testID}-arrow-right` } : {})}
              />
            </View>
          </View>
        </View>
      </View>
      <View className={rightClassName} />
    </View>
  );
}
