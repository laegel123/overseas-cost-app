/**
 * 도메인 컴포넌트의 단일 진입점.
 */

export { Icon, ICON_NAMES } from './Icon';
export type { IconName, IconProps } from './Icon';

export { Screen } from './Screen';
export type { ScreenEdge, ScreenPadding, ScreenProps } from './Screen';

export { TopBar } from './TopBar';
export type { TopBarProps, TopBarTitleVariant } from './TopBar';

export { BottomTabBar } from './BottomTabBar';
export type { BottomTabBarProps, Tab } from './BottomTabBar';

export { MenuRow } from './MenuRow';
export type { MenuRowProps, MenuRowVariant } from './MenuRow';

export { RegionPill } from './RegionPill';
export type { RegionPillProps } from './RegionPill';

export { DiffSummaryCard } from './cards/DiffSummaryCard';
export type { DiffSummaryCardProps } from './cards/DiffSummaryCard';

export { AmountSummaryCard } from './cards/AmountSummaryCard';
export type { AmountSummaryCardProps } from './cards/AmountSummaryCard';

export { DiffAxis } from './DiffAxis';
export type { DiffAxisProps } from './DiffAxis';

export { DiffRow } from './DiffRow';
export type { DiffRowProps } from './DiffRow';

export { AmountRow } from './AmountRow';
export type { AmountRowProps } from './AmountRow';

export { DiffBar, DIFF_TEXT_COLOR } from './DiffBar';
export type { DiffBarProps } from './DiffBar';

export { InfoBand } from './InfoBand';
export type { InfoBandProps } from './InfoBand';

export { RateBand } from './RateBand';
export type { RateBandProps } from './RateBand';

export { SourceBand } from './SourceBand';
export type { SourceBandGroup, SourceBandProps } from './SourceBand';

export { ComparePair } from './ComparePair';
export type { ComparePairProps } from './ComparePair';

export { CompareExtraRow } from './CompareExtraRow';
export type { CompareExtraAmount, CompareExtraRowProps } from './CompareExtraRow';

export { FavCard } from './FavCard';
export type { FavCardProps } from './FavCard';

export { RecentRow } from './RecentRow';
export type { RecentRowProps } from './RecentRow';

export { ErrorBoundary } from './ErrorBoundary';
export { ErrorView } from './ErrorView';
export type { ErrorViewProps, ErrorViewVariant } from './ErrorView';

export { BottomSheet } from './BottomSheet';
export type { BottomSheetProps } from './BottomSheet';

export { TuitionChoiceSheet } from './TuitionChoiceSheet';
export type { TuitionChoiceSheetProps } from './TuitionChoiceSheet';

export { TaxChoiceSheet } from './TaxChoiceSheet';
export type { TaxChoiceSheetProps } from './TaxChoiceSheet';

// `./AdBanner` — Metro·jest·tsc 가 플랫폼 확장자(.native/.web)를 고른다.
export { AdBanner } from './AdBanner';
export type { AdBannerProps } from './AdBanner';

export {
  Body,
  Display,
  H1,
  H2,
  H3,
  MonoLabel,
  Small,
  Tiny,
} from './typography/Text';
export type { TextColor, TextProps } from './typography/Text';
