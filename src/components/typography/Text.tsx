/**
 * 타이포 컴포넌트 8 variant — design/README.md §Typography 의 type scale.
 *
 * 단일 base + variant 매핑. 모든 spec 값 (fontFamily / size / color / line-height /
 * letter-spacing) 은 tailwind.config.js 토큰만 사용 — 매직 hex / 매직 px 금지
 * (CLAUDE.md CRITICAL).
 *
 * Public API: Display / H1 / H2 / H3 / Body / Small / Tiny / MonoLabel.
 * RN core `Text` 와 충돌 회피하려고 명명을 분리 — caller 는 본 모듈에서 import.
 */

import * as React from 'react';

import { Text as RNText, type StyleProp, type TextStyle } from 'react-native';

// kebab-case 는 의도적 — Tailwind class suffix (`text-gray-2`) 와 1:1 대응.
// `tokens.ts` 의 `ColorToken` (camelCase, `gray2`) 과 의도적으로 다름:
//   - TextColor: 컴포넌트 prop 사용자가 className 과 멘탈 모델 통일
//   - ColorToken: tokens.ts 의 JS 키 (camelCase 가 JS 관용)
// `Text` 가 내부에서 `text-${color}` 클래스로 변환 — drift 가 있으면 빌드 실패.
export type TextColor =
  | 'navy'
  | 'gray'
  | 'gray-2'
  | 'white'
  | 'orange'
  | 'orange-deep'
  | 'blue'
  | 'selected-gray'
  | 'selected-orange'
  | 'selected-blue';

export type TextProps = {
  children: React.ReactNode;
  color?: TextColor;
  numberOfLines?: number;
  /**
   * 폭이 고정된 칸에서 글자가 넘치면 잘라내는 대신 줄인다 (`numberOfLines` 와 함께 쓴다).
   * 시스템 글꼴을 키워도 금액이 `21,5…` 로 잘리지 않게 한다 (ADR-102). 웹은 무시.
   */
  adjustsFontSizeToFit?: boolean;
  style?: StyleProp<TextStyle>;
  className?: string;
  accessibilityRole?: 'header' | 'text';
  testID?: string;
};

type Variant =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'body'
  | 'small'
  | 'tiny'
  | 'mono-label';

type VariantConfig = {
  /** tailwind className: font-family + size (size 는 line-height·letter-spacing 포함) */
  className: string;
  /** 기본 색상 — color prop 으로 override */
  defaultColor: TextColor;
  /** heading 류는 a11y role default 'header' */
  defaultRole: 'header' | 'text';
  /** MonoLabel 만 uppercase 자동 변환 */
  uppercase?: boolean;
};

const COLOR_CLASS: Record<TextColor, string> = {
  navy: 'text-navy',
  gray: 'text-gray',
  'gray-2': 'text-gray-2',
  white: 'text-white',
  orange: 'text-orange',
  'orange-deep': 'text-orange-deep',
  blue: 'text-blue',
  'selected-gray': 'text-selected-gray',
  'selected-orange': 'text-selected-orange',
  'selected-blue': 'text-selected-blue',
};

const VARIANT_CONFIG: Record<Variant, VariantConfig> = {
  display: {
    className: 'font-manrope-extrabold text-display',
    defaultColor: 'navy',
    defaultRole: 'header',
  },
  h1: {
    className: 'font-manrope-extrabold text-h1',
    defaultColor: 'navy',
    defaultRole: 'header',
  },
  h2: {
    className: 'font-manrope-bold text-h2',
    defaultColor: 'navy',
    defaultRole: 'header',
  },
  h3: {
    className: 'font-manrope-bold text-h3',
    defaultColor: 'navy',
    defaultRole: 'header',
  },
  body: {
    className: 'font-mulish text-body',
    defaultColor: 'navy',
    defaultRole: 'text',
  },
  small: {
    className: 'font-mulish text-small',
    defaultColor: 'gray',
    defaultRole: 'text',
  },
  tiny: {
    className: 'font-mulish text-tiny',
    defaultColor: 'gray-2',
    defaultRole: 'text',
  },
  'mono-label': {
    className: 'font-manrope-semibold text-mono-label',
    defaultColor: 'gray-2',
    defaultRole: 'text',
    uppercase: true,
  },
};

// React DevTools 에 export 이름 ('Display', 'H1', 'MonoLabel') 그대로 노출하기
// 위해 variant key → PascalCase 매핑.
const VARIANT_DISPLAY_NAME: Record<Variant, string> = {
  display: 'Display',
  h1: 'H1',
  h2: 'H2',
  h3: 'H3',
  body: 'Body',
  small: 'Small',
  tiny: 'Tiny',
  'mono-label': 'MonoLabel',
};

function makeVariant(variant: Variant) {
  function VariantComponent({
    children,
    color,
    numberOfLines,
    adjustsFontSizeToFit,
    style,
    className,
    accessibilityRole,
    testID,
  }: TextProps): React.ReactElement {
    const config = VARIANT_CONFIG[variant];
    const colorClass = COLOR_CLASS[color ?? config.defaultColor];
    const role = accessibilityRole ?? config.defaultRole;
    const composedClassName = [config.className, colorClass, className]
      .filter(Boolean)
      .join(' ');

    const content = config.uppercase && typeof children === 'string'
      ? children.toUpperCase()
      : children;

    return (
      <RNText
        className={composedClassName}
        accessibilityRole={role}
        numberOfLines={numberOfLines}
        {...(adjustsFontSizeToFit !== undefined ? { adjustsFontSizeToFit } : {})}
        // iOS 기본 줄바꿈은 한글을 음절 단위로 끊는다 ("비/교해") — 어절 단위로 고정. Android 는 무시.
        lineBreakStrategyIOS="hangul-word"
        style={style}
        testID={testID}
      >
        {content}
      </RNText>
    );
  }
  // React DevTools 에 export 이름 그대로 노출 (`Display` / `H1` / `MonoLabel`).
  VariantComponent.displayName = VARIANT_DISPLAY_NAME[variant];
  return VariantComponent;
}

export const Display = makeVariant('display');
export const H1 = makeVariant('h1');
export const H2 = makeVariant('h2');
export const H3 = makeVariant('h3');
export const Body = makeVariant('body');
export const Small = makeVariant('small');
export const Tiny = makeVariant('tiny');
export const MonoLabel = makeVariant('mono-label');
