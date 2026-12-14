/**
 * ComparePair — 비교 화면 항목 목록의 한 줄 (월세·식비·교통, ADR-108).
 *
 * 상세 목록의 한 행(`DiffRow`)과 **같은 그림**에 카테고리 아이콘이 붙는다:
 * 아이콘 박스 → 이름 + 기준 도시 금액 → 기준선 막대(`DiffBar`) → 대상 도시 금액(굵게) + 차이.
 * 금액은 전부 원 단위다 (`formatKRWFull` — 호출부가 만들어 넘긴다).
 *
 * 열 폭 (아이콘 32 / 이름 88 / 막대 flex / 금액 72, 간격 8) 은 비교 화면의 축 안내 줄
 * (`compare-axis` — `DiffAxis`) 과 맞물린다. 바꾸면 그쪽 양옆 빈 칸 `w-[…]` 도 함께 바꾼다.
 * 열 폭이 고정이라 금액 글자는 한 줄 + `adjustsFontSizeToFit` — 도시 이름이 길거나
 * (샌프란시스코) 금액이 커도 잘리지 않고 줄여서 들어간다.
 *
 * Hot 판정은 호출부가 `isHot(배수)` 로 정해 `hot` 으로 넘긴다 (CLAUDE.md CRITICAL —
 * 단일 함수). 줄은 아이콘 박스 tint 로만 그린다. 차이 표기의 "N.N배" 와 같은 판정이다.
 *
 * `diff=null` 은 한쪽 도시의 값이 결측인 경우 (ADR-089) — 차이 표기와 막대를 그리지
 * 않는다. 값 자리에는 호출부가 `—` 를 넘긴다 (0원으로 꾸미지 않는다).
 *
 * 포함/제외 토글·"제외됨" 배지·흐림 처리는 ADR-108 로 없앴다 (ADR-062 대체).
 */

import * as React from 'react';

import { Pressable, View } from 'react-native';

import { CATEGORY_ICON } from '@/lib';
import type { DiffKind } from '@/lib';
import { colors } from '@/theme/tokens';
import type { SourceCategory } from '@/types/city';

import { DiffBar, DIFF_TEXT_COLOR } from './DiffBar';
import { Icon } from './Icon';
import { H3, Small, Tiny } from './typography/Text';

export type ComparePairProps = {
  category: SourceCategory;
  /** 카테고리 라벨 — 예: "월세" */
  label: string;
  /** 기준 도시 금액 한 줄 — 예: "서울 776,667원" (결측이면 "밴쿠버 —"). */
  baseLabel: string;
  /** 대상 도시 이름 — 화면 읽기 라벨에만 쓴다 (화면에는 제목·요약 카드가 말한다). */
  cityName: string;
  /** 대상 도시 금액 — 예: "1,605,578원" (결측이면 "—") */
  cityValue: string;
  /** 차이 판정·표기 (`priceDiff` 결과). `null` = 비교 불가 → 차이·막대 없음. */
  diff: { kind: DiffKind; label: string } | null;
  /**
   * 막대 길이 — 한쪽(기준선 ~ 끝) 폭 대비 [0, 1]. 막대 끝이 뜻하는 차이는 호출부가
   * 정한다 (`summarizePriceDiffs` 의 `barScalePct` — ADR-103).
   */
  barRatio: number;
  /**
   * Hot (배수 ≥ 2.0×) — 아이콘 박스 orange tint. 판정은 호출부의 `isHot(배수)` 다
   * (CLAUDE.md CRITICAL — 단일 함수). 차이 표기가 "N.N배" 인 줄과 같은 조건.
   */
  hot?: boolean;
  /** 마지막 줄 — bottom border 없음 */
  isLast?: boolean;
  onPress: () => void;
  testID?: string;
};

export function ComparePair({
  category,
  label,
  baseLabel,
  cityName,
  cityValue,
  diff,
  barRatio,
  hot = false,
  isLast = false,
  onPress,
  testID,
}: ComparePairProps): React.ReactElement {
  const accessibilityLabel = [label, baseLabel, `${cityName} ${cityValue}`, diff?.label]
    .filter((part) => part !== undefined)
    .join(', ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className={`flex-row items-center px-3 py-3 gap-2 ${
        isLast ? '' : 'border-b border-line'
      }`}
      testID={testID}
    >
      <View
        className={`w-8 h-8 rounded-icon-sm items-center justify-center ${
          hot ? 'bg-orange-soft' : 'bg-light'
        }`}
        {...(testID !== undefined ? { testID: `${testID}-icon-box` } : {})}
      >
        <Icon name={CATEGORY_ICON[category]} size={18} color={hot ? colors.orange : colors.navy} />
      </View>

      <View className="w-[88px]">
        <H3 numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </H3>
        <Tiny numberOfLines={1} adjustsFontSizeToFit>
          {baseLabel}
        </Tiny>
      </View>

      <DiffBar
        kind={diff?.kind ?? null}
        ratio={barRatio}
        {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
      />

      <View className="w-[72px] items-end">
        <Small
          color="navy"
          numberOfLines={1}
          adjustsFontSizeToFit
          className="font-manrope-extrabold"
        >
          {cityValue}
        </Small>
        {diff !== null && (
          <Tiny
            color={DIFF_TEXT_COLOR[diff.kind]}
            numberOfLines={1}
            adjustsFontSizeToFit
            className="font-manrope-bold"
            {...(testID !== undefined ? { testID: `${testID}-diff` } : {})}
          >
            {diff.label}
          </Tiny>
        )}
      </View>
    </Pressable>
  );
}
