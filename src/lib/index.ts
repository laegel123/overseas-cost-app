/**
 * lib 모듈의 단일 진입점. Phase 3 에서 format/data/compare 추가.
 *
 * 주의: `__resetForTesting` (data) 와 `__resetInflightForTesting` (currency) 은
 * 의도적으로 본 인덱스에서 export 하지 않는다. 테스트가 모듈 스코프 inflight /
 * 메모리 맵을 강제 리셋하기 위한 escape hatch 라 프로덕션 import 경로
 * (`@/lib`) 에서 보이면 안 된다. 테스트는 직접 모듈에서 import:
 *   `import { __resetForTesting } from '@/lib/data';`
 * `__resetForTesting` (ads) 도 같은 이유로 제외 — `./ads` 는 Metro·jest·tsc 가 플랫폼 확장자(.native/.web)를 고른다.
 */
export * from './errors';
export type { AdsInitResult, AdsMode, AdsStatus } from './ads';
export {
  AD_UNIT_IDS,
  initializeAds,
  resolveAdsMode,
  resolveBannerUnitId,
  showPrivacyOptionsForm,
} from './ads';
export { CATEGORY_ICON, CATEGORY_LABEL, CATEGORY_ORDER } from './categoryMeta';
export { parseAllCitiesText, validateAllJson, validateCity } from './citySchema';
export { convertToKRW, fetchExchangeRates, FX_BASELINE_2026Q2, refreshFx } from './currency';
export { getAllCities, getCity, getLastSync, loadAllCities, refreshCache } from './data';
export {
  computeMultiplier,
  formatKRW,
  formatKRWFull,
  formatMonthDay,
  formatMultiplier,
  formatShortDate,
  getMultColor,
  isHot,
  scaleRateUnit,
} from './format';
export { computeCityTotal, multFromTotals } from './homeTotals';
export { computeVisaCost } from './visaCost';
export type { VisaCost } from './visaCost';
export { objectParticle, topicParticle } from './josa';
export type { DiffKind, PriceDiff, PriceDiffItem, PriceDiffSummary } from './priceDiff';
export { BAR_MAX_SCALE_PCT, BAR_MIN_SCALE_PCT, DIFF_SIMILAR_PCT, priceDiff, summarizePriceDiffs } from './priceDiff';
export type { PrivacyBlock, PrivacyPolicy, PrivacySection } from './privacyPolicy';
export { PRIVACY_POLICY } from './privacyPolicy';
export type { SourceAgency } from './sourceAgency';
export { resolveSourceAgencies, resolveSourceAgency } from './sourceAgency';
export type { CategorySourceGroup, CitySourceGroup } from './sources';
export { countUniqueSources, getCitySourceGroups, getCitySourcesByCategory } from './sources';
