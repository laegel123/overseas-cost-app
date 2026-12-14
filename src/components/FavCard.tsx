/**
 * FavCard — Home 화면 즐겨찾기 가로 스크롤 카드.
 * design/README §2 + UI_GUIDE §FavCard.
 *
 * accent=true: 살구 bg (첫 카드, ADR-106), accent=false: white bg + border.
 * Hot 판정은 isHot(mult) 단일 함수 사용 (CLAUDE.md CRITICAL).
 */

import * as React from 'react';

import { Pressable, View } from 'react-native';

import { formatMultiplier, getMultColor, isHot } from '@/lib';
import {
  colors,
  FAV_CARD_LABEL_OPACITY,
  FAV_CARD_SUB_OPACITY,
} from '@/theme/tokens';

import { Icon } from './Icon';
import { H3, Tiny } from './typography/Text';

export type FavCardProps = {
  cityId: string;
  /** 도시 한글명 — 예: "밴쿠버" */
  cityName: string;
  /** 도시 영문명 — 예: "Vancouver" */
  cityNameEn: string;
  /** 국가 코드 — 예: "CA" */
  countryCode: string;
  /** 배수 — 도시 vs 서울. '신규' 는 서울에 없는 항목 (예: 비자비). */
  mult: number | '신규';
  /** true = 살구 bg (첫 카드), false = white bg */
  accent?: boolean;
  onPress?: (cityId: string) => void;
  testID?: string;
};

export function FavCard({
  cityId,
  cityName,
  cityNameEn,
  countryCode,
  mult,
  accent = false,
  onPress,
  testID,
}: FavCardProps): React.ReactElement {
  const hot = isHot(mult);
  const multText = formatMultiplier(mult);
  // 살구 바탕(accent)에서는 orange·gray-2 가 안 읽힌다 — 진한 주황 / 남색으로 바꾼다 (ADR-106).
  const accentMultColor = hot ? 'orange-deep' : 'navy';
  const multColor = accent ? accentMultColor : getMultColor(mult, hot);
  // 보조 글자: 흰 카드는 gray-2 + 투명도, 살구 카드는 투명도 없이 gray (대비 4.5:1).
  const subColor = accent ? 'gray' : 'gray-2';
  const subOpacity = accent ? 1 : FAV_CARD_SUB_OPACITY;
  const labelOpacity = accent ? 1 : FAV_CARD_LABEL_OPACITY;

  // 가로 스크롤 리스트에서 반복 렌더되므로 콜백 안정화 (PR #16 review 이슈 1).
  const handlePress = React.useCallback(() => {
    onPress?.(cityId);
  }, [onPress, cityId]);

  const card = (
    <View
      className={`min-w-[168px] p-4 rounded-card-lg ${
        accent ? 'bg-orange-soft' : 'bg-white border border-line'
      }`}
      testID={testID}
    >
      {/* 상단: 국가코드 + star */}
      <View className="flex-row items-center justify-between mb-2">
        <View
          className={`w-8 h-6 items-center justify-center rounded ${
            accent ? 'bg-white/60' : 'bg-light'
          }`}
          {...(testID !== undefined ? { testID: `${testID}-country-box` } : {})}
        >
          <Tiny
            color="navy"
            className="font-manrope-extrabold"
            numberOfLines={1}
          >
            {countryCode}
          </Tiny>
        </View>
        <Icon
          name="star"
          size={16}
          color={accent ? colors.orangeDeep : colors.orange}
          {...(testID !== undefined ? { testID: `${testID}-star` } : {})}
        />
      </View>

      {/* 도시명 */}
      <H3
        color="navy"
        numberOfLines={1}
        className="font-manrope-extrabold"
      >
        {cityName}
      </H3>

      {/* 영문명 */}
      <Tiny
        color={subColor}
        numberOfLines={1}
        style={{ opacity: subOpacity }}
        {...(testID !== undefined ? { testID: `${testID}-sub` } : {})}
      >
        {cityNameEn}
      </Tiny>

      {/* 배수 + vs 서울 */}
      <View className="mt-2 flex-row items-baseline gap-1">
        <H3
          color={multColor}
          className="text-2xl font-manrope-extrabold"
          numberOfLines={1}
          {...(testID !== undefined ? { testID: `${testID}-mult` } : {})}
        >
          {multText}
        </H3>
        <Tiny
          color={subColor}
          style={{ opacity: labelOpacity }}
          numberOfLines={1}
        >
          vs 서울
        </Tiny>
      </View>
    </View>
  );

  if (onPress !== undefined) {
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${cityName} 즐겨찾기 카드`}
      >
        {card}
      </Pressable>
    );
  }

  return card;
}
