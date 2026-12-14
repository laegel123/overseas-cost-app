/**
 * ComparePair — Compare 화면 카테고리별 카드 (ADR-102 → ADR-103).
 *
 * 머리 줄: 아이콘 박스 + 카테고리 이름 (+ "제외됨" 배지) + 합산 포함 Switch.
 * 몸통: 식비 목록의 한 행과 **같은 그림** — 왼쪽 기준 도시 금액, 가운데 기준선 막대
 *   (`DiffBar` — `DiffRow` 와 공용), 오른쪽 대상 도시 금액(굵게) + 차이 표기.
 *   금액은 전부 원 단위이고 (`formatKRWFull`) 배수(`↑1.9×`) 와 듀얼 막대는 없다.
 *
 * Hot 판정은 호출부가 `isHot(배수)` 로 정해 `hot` 으로 넘긴다 (CLAUDE.md CRITICAL —
 * 단일 함수). 카드는 아이콘 박스 tint 로만 그린다. 차이 표기의 "N.N배" 와 같은 판정이다.
 *
 * `diff=null` 은 한쪽 도시의 값이 결측인 도시끼리 비교 (ADR-089) — 차이 표기와 막대를
 * 그리지 않는다. 값 자리에는 호출부가 `—` 를 넘긴다 (0원으로 꾸미지 않는다).
 *
 * `baseLabel=null` 은 **서울 0원 카드** (ADR-103 결정 7) — 서울 학비·비자는 정책상 0원
 * 이라 퍼센트의 기준이 없다. 서울과 견주지 않고 왼쪽에 "서울 기준 0원" 한 줄, 오른쪽에
 * 대상 도시 금액만 낸다 (차이·막대·tint 없음). 결측(`—`) 과는 다른 경우다 — 결측은 값이
 * 없는 것이고, 서울 0원은 정책상 0원이다.
 *
 * 포함/제외 토글 (ADR-062):
 *   사용자가 카드별 Switch 로 hero 합산에 포함할지 결정. 미포함 카드는 화면에서
 *   숨기지 않고 카드 전체 opacity + "제외됨" 배지 + 토글 OFF 색 = 3중 인코딩
 *   으로 표시.
 *
 * 접근성 구조 (e2e-defects step 2):
 *   시각 컨테이너(View, root testID) > 탭 영역(Pressable, 단일 button 요소) 과
 *   Switch 를 **형제**로 둔다. Switch 가 accessible Pressable 의 자손이면 iOS 가
 *   카드를 하나의 접근성 요소로 묶어 토글이 VoiceOver·E2E 트리에서 개별 요소로
 *   노출되지 않는다 (.maestro/GOTCHAS.md §5). Switch 는 헤더 우측 끝에 카드
 *   padding 과 같은 오프셋(top-3/right-3)으로 절대 배치한다.
 */

import * as React from 'react';

import { Pressable, Switch, View } from 'react-native';

import { CATEGORY_ICON } from '@/lib';
import type { DiffKind } from '@/lib';
import { colors, EXCLUDED_CARD_OPACITY } from '@/theme/tokens';
import type { SourceCategory } from '@/types/city';

import { DiffBar, DIFF_TEXT_COLOR } from './DiffBar';
import { Icon } from './Icon';
import { H3, Small, Tiny } from './typography/Text';

/**
 * 서울 0원 카드의 왼쪽 글자 (ADR-103 결정 7 — 주인 결정, 2026-12-11). 기준이 0원인
 * 카드는 서울 모드에서만 생기므로 문구를 고정한다.
 */
const BASE_ZERO_TEXT = '서울 기준 0원';

export type ComparePairProps = {
  category: SourceCategory;
  /** 카테고리 라벨 — 예: "월세" */
  label: string;
  /**
   * 왼쪽 기준 도시 금액 한 줄 — 예: "서울 776,667원" (결측이면 "밴쿠버 —").
   * `null` = 서울 0원 카드 → 기준과 견주지 않고 "서울 기준 0원" 만 낸다 (차이·막대 없음).
   */
  baseLabel: string | null;
  /** 오른쪽 대상 도시 금액 — 예: "1,605,578원" (결측이면 "—") */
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
   * (CLAUDE.md CRITICAL — 단일 함수). 차이 표기가 "N.N배" 인 카드와 같은 조건.
   */
  hot?: boolean;
  /**
   * 사용자가 hero 합산에 포함할지 여부 (ADR-062). 기본 true.
   * false 면 카드 전체 opacity 약화 + "제외됨" 배지.
   */
  included?: boolean;
  /**
   * 토글 변경 콜백 — 미지정 시 Switch 자체를 렌더링하지 않음 (구 호출처 호환).
   * 호출되면 next 가 다음 included 값.
   */
  onToggleInclude?: (next: boolean) => void;
  onPress?: () => void;
  testID?: string;
};

export function ComparePair({
  category,
  label,
  baseLabel,
  cityValue,
  diff,
  barRatio,
  hot = false,
  included = true,
  onToggleInclude,
  onPress,
  testID,
}: ComparePairProps): React.ReactElement {
  const iconName = CATEGORY_ICON[category];

  const handleToggle = React.useCallback(
    (next: boolean) => {
      onToggleInclude?.(next);
    },
    [onToggleInclude],
  );

  const hasToggle = onToggleInclude !== undefined;
  // 서울 0원 카드는 비교 자체를 하지 않는다 — 차이·막대를 그리지 않는다.
  const comparable = baseLabel !== null;

  const content = (
    <>
      {/* 헤더: 아이콘 박스 + 라벨 (+ "제외됨" 배지).
          Switch 는 이 Pressable 밖에 절대 배치되므로 (파일 상단 주석) 겹치지 않도록
          Switch 폭만큼 우측 여백을 둔다. iOS Switch 의 실측 폭은 63pt 다 (RN 문서상
          51pt 가 아니다 — maestro hierarchy 로 측정). right-3(12pt) 오프셋을 더하면
          75pt 를 비워야 하므로 pr-20(80px) 을 쓴다. pr-16(64px) 은 부족하다. */}
      <View
        className={`flex-row items-center mb-2 gap-2${hasToggle ? ' pr-20' : ''}`}
      >
        <View
          className={`w-8 h-8 rounded-icon-sm items-center justify-center shrink-0 ${
            hot ? 'bg-orange-soft' : 'bg-light'
          }`}
          {...(testID !== undefined ? { testID: `${testID}-icon-box` } : {})}
        >
          <Icon name={iconName} size={18} color={hot ? colors.orange : colors.navy} />
        </View>
        <H3 numberOfLines={1} className="shrink">
          {label}
        </H3>
        {!included && (
          <View
            className="bg-light rounded-full px-2 py-0.5 shrink-0"
            {...(testID !== undefined ? { testID: `${testID}-excluded-badge` } : {})}
          >
            <Tiny color="gray-2">제외됨</Tiny>
          </View>
        )}
      </View>

      {/* 몸통 — 상세 목록의 한 행과 같은 그림 (ADR-103).
          바깥 두 열은 고정 폭이라 카드 6개의 기준선이 같은 x 에서 만난다. 글자는 한 줄 +
          `adjustsFontSizeToFit` — 도시 이름이 길거나(샌프란시스코) 금액이 커도 잘리지 않고
          줄여서 들어간다. */}
      <View className="flex-row items-center gap-2.5">
        {comparable ? (
          <>
            <View className="w-[112px]">
              <Tiny numberOfLines={1} adjustsFontSizeToFit>
                {baseLabel}
              </Tiny>
            </View>
            <DiffBar
              kind={diff?.kind ?? null}
              ratio={barRatio}
              {...(testID !== undefined ? { testID: `${testID}-bar` } : {})}
            />
          </>
        ) : (
          // 서울 0원 카드 — 금액 줄·막대 자리에 안내 한 줄 (ADR-103 결정 7).
          <View className="flex-1 min-w-0">
            <Tiny numberOfLines={1} adjustsFontSizeToFit>
              {BASE_ZERO_TEXT}
            </Tiny>
          </View>
        )}

        <View className="w-[72px] items-end">
          <Small
            color="navy"
            numberOfLines={1}
            adjustsFontSizeToFit
            className="font-manrope-extrabold"
          >
            {cityValue}
          </Small>
          {comparable && diff !== null && (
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
      </View>
    </>
  );

  return (
    <View
      style={{ opacity: included ? 1 : EXCLUDED_CARD_OPACITY }}
      className="bg-white border border-line rounded-card"
      testID={testID}
    >
      {onPress !== undefined ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${label} 비교 카드`}
          className="p-3"
        >
          {content}
        </Pressable>
      ) : (
        <View className="p-3">{content}</View>
      )}

      {hasToggle && (
        <View className="absolute top-3 right-3">
          <Switch
            value={included}
            onValueChange={handleToggle}
            trackColor={{ false: colors.line, true: colors.orange }}
            thumbColor={colors.white}
            ios_backgroundColor={colors.line}
            accessibilityRole="switch"
            accessibilityLabel={`${label} 합산 포함`}
            accessibilityState={{ checked: included }}
            {...(testID !== undefined ? { testID: `${testID}-toggle` } : {})}
          />
        </View>
      )}
    </View>
  );
}
