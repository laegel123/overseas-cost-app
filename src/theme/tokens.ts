import { Platform } from 'react-native';

/**
 * 단일 출처: tailwind.config.js. 본 파일은 NativeWind 클래스로 표현하기 어려운
 * 동적 값 (gradient, shadow Platform.select, 폰트 weight 매핑) 만 노출한다.
 *
 * 색 hex 가 필요한 경우 반드시 본 파일의 export 를 사용하라 — 컴포넌트에 hex 직접 박지 마라.
 * tailwind.config.js 의 colors 와 1:1 일치해야 한다 (변경 시 양쪽 동시 수정 + ADR).
 */

export const colors = {
  orange: '#FC6011',
  orangeSoft: '#FFE9DC',
  orangeTint: '#FFF4ED',
  yellow: '#FFC107',
  teal: '#0B7566',
  tealLight: '#3CC4AE',
  navy: '#11263C',
  navy2: '#1d3a55',
  gray: '#52616B',
  gray2: '#8A98A0',
  light: '#F0F5F9',
  light2: '#F7FAFC',
  white: '#FFFFFF',
  line: '#E4ECF2',
} as const;

export type ColorToken = keyof typeof colors;

export const gradients = {
  navyPersonaCard: { start: colors.navy, end: colors.navy2 } as const,
} as const;

/**
 * iOS 는 shadow*, Android 는 elevation 을 쓴다. 본 export 는 양쪽 모두 한 객체로 반환.
 * 컴포넌트는 `style={shadows.card}` 형태로 직접 적용.
 */
export const shadows = {
  card: Platform.select({
    ios: {
      shadowColor: colors.navy,
      shadowOpacity: 0.06,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 8 },
    },
    android: { elevation: 2 },
    default: {},
  }),
  deep: Platform.select({
    ios: {
      shadowColor: colors.navy,
      shadowOpacity: 0.1,
      shadowRadius: 50,
      shadowOffset: { width: 0, height: 20 },
    },
    android: { elevation: 6 },
    default: {},
  }),
  orangeCta: Platform.select({
    ios: {
      shadowColor: colors.orange,
      shadowOpacity: 0.25,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
    },
    android: { elevation: 4 },
    default: {},
  }),
  orangeHero: Platform.select({
    ios: {
      shadowColor: colors.orange,
      shadowOpacity: 0.25,
      shadowRadius: 32,
      shadowOffset: { width: 0, height: 12 },
    },
    android: { elevation: 8 },
    default: {},
  }),
  navyCard: Platform.select({
    ios: {
      shadowColor: colors.navy,
      shadowOpacity: 0.18,
      shadowRadius: 32,
      shadowOffset: { width: 0, height: 12 },
    },
    android: { elevation: 6 },
    default: {},
  }),
} as const;

/**
 * Manrope / Mulish weight → React Native fontWeight 매핑.
 * NativeWind className 으로 fontFamily 만 지정하고 weight 는 inline style 로 설정할 때 사용.
 */
export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
} as const;
export type FontWeight = (typeof fontWeight)[keyof typeof fontWeight];

/**
 * Hot 판정 임계값 — CLAUDE.md CRITICAL.
 * isHot(mult) 함수는 src/lib/format.ts 에서 본 상수를 import 한다 (Phase 3).
 */
export const HOT_MULTIPLIER_THRESHOLD = 2.0;

/**
 * HeroCard 의 서울 막대 (좌측) 투명도 — variant 별로 다름.
 *   - orange (Compare hero, design §3): 흰 segment 0.5 / 1.0 대비
 *   - navy   (Detail hero,  design §4): 흰 트랙 0.15 / 도시 막대 orange fill
 */
export const HERO_SEOUL_BAR_OPACITY = {
  orange: 0.5,
  navy: 0.15,
} as const;

/**
 * HeroCard 의 footer 투명도 (design/README §3) — `평균 가정 기준 · ❓ 자세히`
 * 가 본문보다 약하게 강조되도록 0.7.
 */
export const HERO_FOOTER_OPACITY = 0.7;

/**
 * FavCard 의 부제목 (영문 도시명) 투명도 — design/README §2.
 * 본문 (도시 한글명) 보다 약하게 강조 (0.7). PR #16 review 이슈 2.
 */
export const FAV_CARD_SUB_OPACITY = 0.7;

/**
 * FavCard 의 보조 라벨 ("vs 서울") 투명도 — design/README §2.
 * 배수 본문보다 더 약하게 강조 (0.6). 부제목보다 더 작은 보조 정보라 한 단계 낮춤.
 */
export const FAV_CARD_LABEL_OPACITY = 0.6;

/**
 * ComparePair 의 제외 상태 카드 투명도 (ADR-062) — 사용자가 토글 OFF 한 카드는
 * "한눈에 보는 물가 비교" 합산에서 빠지지만 화면에서 숨기지 않고 약하게 표시. 색상에만
 * 의존하지 않도록 opacity + "제외됨" 배지 + 토글 OFF 색상 = 3중 인코딩.
 */
export const EXCLUDED_CARD_OPACITY = 0.55;

/**
 * `#RRGGBB` hex 를 `rgba(r, g, b, a)` 문자열로 변환. RN StyleSheet 가 alpha
 * 합성 유틸을 제공하지 않아 토큰 간 종속성 (alpha-prefixed color) 을 단일
 * 출처에서 파생하기 위함. PR #25 7차 review.
 *
 * 입력 형식은 `#` + 6 hex chars 만 허용 (단축 `#RGB` 미지원). 잘못된 입력은
 * 즉시 throw 해 토큰 정의 단계에서 발견되도록 한다 (silent fail 금지).
 */
export function hexToRgba(hex: string, alpha: number): string {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    throw new Error(`hexToRgba: invalid hex format "${hex}" (expected "#RRGGBB")`);
  }
  if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
    throw new Error(`hexToRgba: invalid alpha ${alpha} (expected 0..1)`);
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * BottomSheet backdrop 색상 — `colors.navy` 에 0.4 alpha 적용. NativeWind
 * className 으로 alpha 표현이 어려워 inline style 로 적용. `hexToRgba` 헬퍼
 * 로 `colors.navy` 에서 파생해 단일 출처를 유지한다 (PR #25 7차 review).
 * ADR-061 (시트 컴포넌트 도입).
 */
export const SHEET_BACKDROP_COLOR = hexToRgba(colors.navy, 0.4);

/**
 * RN fontFamily raw 이름 — `useFonts` / `assets/fonts` / tailwind config 의
 * fontFamily alias 와 1:1 일치. NativeWind className 으로 처리할 수 없는
 * inline style override 시 본 상수만 사용 (매직 스트링 방지).
 */
export const FONT_FAMILY_RAW = {
  manrope: 'Manrope',
  manropeMedium: 'Manrope-Medium',
  manropeSemiBold: 'Manrope-SemiBold',
  manropeBold: 'Manrope-Bold',
  manropeExtraBold: 'Manrope-ExtraBold',
  mulish: 'Mulish',
  pretendard: 'Pretendard',
} as const;
