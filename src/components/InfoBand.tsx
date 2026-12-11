/**
 * InfoBand — 한 줄짜리 회색 안내 띠 (ADR-102). 식비 상세의 환율 띠·출처 띠.
 *
 * 왼쪽 흰 태그("환율"·"출처") + 본문 + 옵셔널 오른쪽 끝 요소. 본문 내용은 호출부가
 * 그린다 — 띠는 배치만 책임진다.
 */

import * as React from 'react';

import { View } from 'react-native';

import { Tiny } from './typography/Text';

export type InfoBandProps = {
  /** 왼쪽 태그 — 예: "환율", "출처" */
  tag: string;
  children: React.ReactNode;
  /** 오른쪽 끝 요소 — 예: "11월 8일 기준" */
  right?: React.ReactNode;
  testID?: string;
};

export function InfoBand({
  tag,
  children,
  right,
  testID,
}: InfoBandProps): React.ReactElement {
  return (
    <View
      className="flex-row items-center gap-2 bg-light rounded-btn px-2.5 py-2"
      testID={testID}
    >
      <View className="bg-white rounded-md px-1.5 py-0.5 shrink-0">
        <Tiny color="gray" className="font-manrope-bold">
          {tag}
        </Tiny>
      </View>
      <View className="flex-1 min-w-0">{children}</View>
      {right}
    </View>
  );
}
