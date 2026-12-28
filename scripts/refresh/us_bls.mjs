/**
 * scripts/refresh/us_bls.mjs
 *
 * US BLS (Bureau of Labor Statistics) CPI → 11개 미국 도시 food 갱신.
 *
 * 출처: US BLS Average Retail Food Prices + CPI by Region
 * API: https://api.bls.gov/publicAPI/v2/timeseries/data/
 * API 키: `US_BLS_API_KEY` 필요.
 *
 * 방법: BLS Average Price (APU) 시리즈 4개 품목 (milk, eggs, chicken, bread) + 도시 보정계수 (ADR-059).
 * 지역 (Northeast, Midwest, South, West) 시리즈를 쓰되, 지역 값이 없는 품목은 미국 전체 평균 (area 0000) 시리즈를
 * 쓴다 (ADR-096). 나머지 품목 (rice, onion, apple, ramen) 과 외식·카페는 정적 추정치.
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage, createMissingApiKeyError } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const BLS_API_BASE = 'https://api.bls.gov/publicAPI/v2/timeseries/data/';

export const CITY_CONFIGS = {
  nyc: {
    id: 'nyc',
    name: { ko: '뉴욕', en: 'New York' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'northeast',
    adjustmentFactor: 1.15,
  },
  la: {
    id: 'la',
    name: { ko: '로스앤젤레스', en: 'Los Angeles' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'west',
    adjustmentFactor: 1.05,
  },
  sf: {
    id: 'sf',
    name: { ko: '샌프란시스코', en: 'San Francisco' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'west',
    adjustmentFactor: 1.25,
  },
  seattle: {
    id: 'seattle',
    name: { ko: '시애틀', en: 'Seattle' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'west',
    adjustmentFactor: 1.00,
  },
  boston: {
    id: 'boston',
    name: { ko: '보스턴', en: 'Boston' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'northeast',
    adjustmentFactor: 1.10,
  },
  // 텍사스 두 도시는 BLS South 권역 값을 같이 쓴다 — 대도시·소권역(West South Central) 식품 평균가
  // 시리즈가 없다. 보정계수 = BEA 2024 대도시 RPP(All items) ÷ 100 을 소수 둘째 자리로 반올림
  // (댈러스 CBSA 19100 = 102.879, 오스틴 CBSA 12420 = 98.120 — FRED RPPALL19100·RPPALL12420, 2026-12-17 확인).
  // 위 5개 도시 계수는 이 규칙으로 만든 값이 아니다 (ADR-111).
  dallas: {
    id: 'dallas',
    name: { ko: '댈러스', en: 'Dallas' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'south',
    adjustmentFactor: 1.03,
  },
  austin: {
    id: 'austin',
    name: { ko: '오스틴', en: 'Austin' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'south',
    adjustmentFactor: 0.98,
  },
  // 시카고는 BLS Midwest 권역 — 대도시(S23A)·소권역(East North Central 0230) 식품 평균가 시리즈가 없다.
  // 보정계수는 텍사스와 같은 규칙: BEA 2024 대도시 RPP(All items) ÷ 100 반올림 (CBSA 16980 = 103.505 —
  // BEA MARPP_MSA_2008_2025.csv, 2026-12-21 확인) → 1.04 (ADR-113).
  chicago: {
    id: 'chicago',
    name: { ko: '시카고', en: 'Chicago' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'midwest',
    adjustmentFactor: 1.04,
  },
  // 애틀랜타(조지아)는 텍사스와 같은 BLS South 권역 — 대도시(S35C)·소권역(South Atlantic 0350) 식품 평균가 시리즈가 없다.
  // 보정계수도 같은 규칙: BEA 2024 대도시 RPP(All items) ÷ 100 반올림 (CBSA 12060 = 100.047 — BEA
  // MARPP_MSA_2008_2025.csv, 2026-12-23 확인) → 1.00 (ADR-116). 정적 품목·외식·카페는 계수가 같은 시애틀과 값이 같다.
  atlanta: {
    id: 'atlanta',
    name: { ko: '애틀랜타', en: 'Atlanta' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'south',
    adjustmentFactor: 1.00,
  },
  // 워싱턴 DC 는 BLS South 권역(South Atlantic) — 대도시(S35A)·소권역(0350) 식품 평균가 시리즈가 없다.
  // 보정계수는 같은 규칙: BEA 2024 대도시 RPP(All items) ÷ 100 반올림 (CBSA 47900 = 108.811 — BEA
  // MARPP_MSA_2008_2025.csv, 2026-12-29 확인) → 1.09 (ADR-120).
  dc: {
    id: 'dc',
    name: { ko: '워싱턴 DC', en: 'Washington, D.C.' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'south',
    adjustmentFactor: 1.09,
  },
  // 샌디에이고는 BLS West 권역 — 대도시(S49E) 식품 평균가 시리즈가 없다. 보정계수도 같은 규칙 (CBSA 41740 = 111.998 —
  // 같은 파일, 2026-12-29 확인) → 1.12 (ADR-120). 같은 권역의 LA(1.05)·SF(1.25)·시애틀(1.00) 계수는 이 규칙으로 만든 값이 아니다.
  sandiego: {
    id: 'sandiego',
    name: { ko: '샌디에이고', en: 'San Diego' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    blsRegion: 'west',
    adjustmentFactor: 1.12,
  },
};

// 시리즈 ID = `APU` + 지역 4자리 (0000 미국 전체 / 0100 Northeast / 0200 Midwest / 0300 South / 0400 West) + 품목 코드 (ADR-096).
//  - 709112 "Milk, fresh, whole, fortified, per gal. (3.8 lit)"
//  - 708111 "Eggs, Grade A, Large, per doz."
//  - 702111 "Bread, white, pan, per lb."
//  - FF1101 "Chicken breast, boneless, per lb." — 통닭 (706111) 이 아니라 닭가슴살. 런던 (ONS
//    "Chicken - fillet or steak", ADR-094) 과 기준을 맞춘다.
//
// 지역 값이 없는 품목은 미국 전체 평균 시리즈를 쓴다 (도시 보정계수는 똑같이 곱한다):
//  - 달걀: `APU0100708111` 은 2026년 값이 없고 `APU0400708111` 은 존재하지 않는 시리즈 → 두 지역 모두 `APU0000708111`.
//  - Northeast 우유: `APU0100709112` 는 2026년 값이 없음 → `APU0000709112`.
// South 는 네 품목 모두 자체 시리즈가 있다 (달걀 `APU0300708111` 포함, 2026-11 값 확인 — ADR-111).
// Midwest 는 닭가슴살만 자체 시리즈를 쓴다 (2026-12-21 확인, ADR-113):
//  - 우유 `APU0200709112`·달걀 `APU0200708111` 은 2026년 값이 없다 → 미국 전체.
//  - 식빵 `APU0200702111` 은 2026-05 값 뒤로 끊겼다 → 미국 전체. `parseBlsResponse` 는 최신 달이 `"-"` 일 때만
//    대체를 알리고, 시리즈가 그냥 끊기면 옛 값을 경고 없이 쓰기 때문이다.
export const BLS_SERIES = {
  northeast: {
    milk1L: 'APU0000709112',
    eggs12: 'APU0000708111',
    bread: 'APU0100702111',
    chicken1kg: 'APU0100FF1101',
  },
  midwest: {
    milk1L: 'APU0000709112',
    eggs12: 'APU0000708111',
    bread: 'APU0000702111',
    chicken1kg: 'APU0200FF1101',
  },
  south: {
    milk1L: 'APU0300709112',
    eggs12: 'APU0300708111',
    bread: 'APU0300702111',
    chicken1kg: 'APU0300FF1101',
  },
  west: {
    milk1L: 'APU0400709112',
    eggs12: 'APU0000708111',
    bread: 'APU0400702111',
    chicken1kg: 'APU0400FF1101',
  },
};

// STATIC fallback 가격 — BLS API 가 부재하거나 sanity range 밖 응답 시 사용.
//
// **`chicken1kg = 10.00 USD/kg` (≈ $4.54/lb) 의 의도**:
//   통닭 (whole fryer/broiler, US 평균 $1.5~2.5/lb) 이 아니라 부위별 (boneless skinless breast,
//   drumstick 등) 시장가 mix 의 평균에 가까운 값이다. BLS 시리즈도 닭가슴살 (FF1101) 이라 기준이 같다 (ADR-096).
//   이유: 한국 사용자의 "치킨 1kg" 멘탈 모델이 통닭 한 마리가 아니라 부위별 구매 가격 평균에 더
//   가깝고, 비교 baseline 인 서울 (`seoul.json` chicken1kg = 12000 KRW ≈ $9/kg) 과 단위 일관성 유지.
//   ADR-059 의 "STATIC fallback 정책" 항목 (식재료 8종 중 일부 항목 static fallback) 에 부합.
//
// 정적 값은 모두 앱 필드 단위 (우유 1L / 달걀 12개 / 닭고기 1kg / 식빵 1lb 한 덩어리) 다.
// rice / onion / apple / ramen 은 BLS 시리즈 부재 → static 전용.
export const STATIC_GROCERIES = {
  milk1L: 1.20,
  eggs12: 4.50,
  rice1kg: 3.50,
  chicken1kg: 10.00,
  bread: 3.50,
  onion1kg: 2.80,
  apple1kg: 4.20,
  ramen: 1.50,
};

// BLS 품목 709112 = "Milk, fresh, whole, fortified, per gal. (3.8 lit)" — 1 gallon 가격이다.
// 1L 가격으로 환산하려면 1 US gallon 의 liter 값으로 나눈다. 과거 ½ gallon (1.8927L) 으로 나눠
// 값이 2배가 됐다 (ADR-096).
const GALLON_LITERS = 3.7854;

// 정확한 lb→kg 변환 계수 (NIST). 과거 2.2 로 반올림 사용했으나 일관성 위해 상수화 (PR #20
// review round 11). 0.5% 차이라 생활비 비교 정밀도에는 무영향이지만 단위 환산 의도 명시.
const LB_PER_KG = 2.2046;

// BLS API 가 반환하는 원시 값(보정계수 적용 전)의 plausible 범위. 범위 밖이면 시리즈가 의도와
// 다르거나 API 응답 이상으로 간주, STATIC fallback 사용 + region-level errors 기록.
//
// 배경: 과거 chicken1kg 시리즈가 ~$10/lb 를 반환해 도시 JSON 에 25.3 USD/kg (= $11.5/lb) 의
// 비현실적 값이 적재된 사례 (PR #20 review).
// silent fail 금지 정책상 발견 시 errors 에 명시 기록 후 정적 추정치로 대체한다.
//
// **단위 주의** (PR #20 round 7 review):
//  - 본 범위는 BLS API 의 **원시 응답값** (per lb / per dozen / per gallon) 단위.
//  - STATIC_GROCERIES.chicken1kg (10 USD/kg) 와 직접 비교 불가 — STATIC 은 이미 kg 단위이고,
//    validation 은 raw BLS value 통과 여부만 본다.
//
// 범위 근거 (ADR-096, 2025-01 ~ 2026-10 실제 값의 약 ½ ~ 2배):
//  - 우유 (per gallon): 미국 전체 4.00~4.32, West 4.07~4.85. ½ gallon 단위 값 (2 안팎) 이 들어오면 걸러진다.
//  - 닭가슴살 (per lb): Northeast 3.83~4.22, West 4.51~5.32. 옛 상한 5.0 은 통닭 기준이라 West 값을 걸러낸다.
export const BLS_VALUE_RANGES = {
  milk1L: { min: 2.5, max: 8.0 }, // USD per gallon (3.7854 L)
  eggs12: { min: 1.0, max: 8.0 }, // USD per dozen
  bread: { min: 1.0, max: 6.0 }, // USD per lb
  chicken1kg: { min: 2.0, max: 9.0 }, // USD per lb (boneless chicken breast)
};

// 외식·카페 가격은 BLS APU 시리즈가 아닌 static 사용.
// BLS CPI 의 "Food away from home" 카테고리는 도시별 absolute 가격이 아닌 인덱스 (2020=100) 만
// 제공해 cpiToPrice 변환식 적용 시 ca_statcan §5 와 동일한 base period 검증 부담이 큼. v1.0 에서는
// "1인 한 끼 평균" 직관에 가까운 STATIC 추정치 사용 — ADR-059 §1 의 STATIC fallback 정책 부합.
// 도시별 보정은 adjustmentFactor 가 1차 보정 (NYC=1.15 등). v1.x StatCan-style detailed CPI 도입 시 교체.
export const STATIC_FOOD = {
  restaurantMeal: 18.00,
  cafe: 5.50,
};

export const SOURCE = {
  category: 'food',
  name: 'US BLS CPI + 정적 추정치',
  url: 'https://www.bls.gov/cpi/',
  legacyNames: ['US BLS CPI + static estimates (ADR-059 adjustment)'],
};

/**
 * BLS API 응답 파싱. Results.series[].data[] 에서 시리즈마다 값이 있는 가장 최근 달을 고른다 (ADR-097).
 *
 * BLS 는 값이 없는 달을 `"-"` 로 준다 (예: 2025-10 정부 셧다운). 최신 달이 비어 있으면 같은 시리즈의
 * 직전 유효한 달 값을 쓰고, 그 사실을 `substitutions` 로 돌려준다 — refresh() 가 warnings 에 기록.
 * 유효한 값이 하나도 없는 시리즈는 `values` 에 넣지 않는다 (정적 추정치로 간다).
 *
 * 응답은 최신순으로 오지만 그 순서가 보장된다는 근거가 없어 `year` + `period` (`M01`~`M12`) 로 직접 정렬한다.
 *
 * @param {unknown} data
 * @param {string[]} seriesIds
 * @returns {{values: Map<string, number>, substitutions: Array<{seriesId: string, value: number, usedMonth: string, latestMonth: string}>}}
 */
export function parseBlsResponse(data, seriesIds) {
  const values = new Map();
  const substitutions = [];
  const result = { values, substitutions };

  if (!data || typeof data !== 'object') return result;
  if (data.status !== 'REQUEST_SUCCEEDED') return result;

  const series = data.Results?.series;
  if (!Array.isArray(series)) return result;

  // `2026M11` 꼴 — 연도 4자리 + 월 2자리라 문자열 비교가 곧 시간순이다.
  const monthKey = (point) => `${point?.year ?? ''}${point?.period ?? ''}`;
  const monthLabel = (point) => `${point?.year}-${String(point?.period).slice(1)}`;

  for (const s of series) {
    const seriesId = s.seriesID;
    if (!seriesIds.includes(seriesId)) continue;

    const dataPoints = s.data;
    if (!Array.isArray(dataPoints) || dataPoints.length === 0) continue;

    const newestFirst = [...dataPoints].sort((a, b) => monthKey(b).localeCompare(monthKey(a)));
    const usedPoint = newestFirst.find((point) => {
      const value = parseFloat(point?.value);
      return Number.isFinite(value) && value > 0;
    });
    if (!usedPoint) continue;

    const value = parseFloat(usedPoint.value);
    values.set(seriesId, value);
    if (usedPoint !== newestFirst[0]) {
      substitutions.push({
        seriesId,
        value,
        usedMonth: monthLabel(usedPoint),
        latestMonth: monthLabel(newestFirst[0]),
      });
    }
  }

  return result;
}

/**
 * BLS 시리즈 응답의 sanity range 검증. 범위 밖 값은 invalid 로 분리 — refresh() 가 errors 에
 * 기록 후 STATIC fallback. silent fail 금지 정책 (CLAUDE.md) 준수.
 *
 * @param {Map<string, number>} blsData parseBlsResponse 결과
 * @param {{milk1L: string, eggs12: string, bread: string, chicken1kg: string}} seriesIds
 * @returns {{valid: Map<string, number>, invalid: Array<{field: string, seriesId: string, value: number, range: {min: number, max: number}}>}}
 */
export function validateBlsValues(blsData, seriesIds) {
  const valid = new Map();
  const invalid = [];

  for (const [field, seriesId] of Object.entries(seriesIds)) {
    const value = blsData.get(seriesId);
    if (value === undefined) continue;

    const range = BLS_VALUE_RANGES[field];
    if (range && (value < range.min || value > range.max)) {
      invalid.push({ field, seriesId, value, range });
      continue;
    }

    valid.set(seriesId, value);
  }

  return { valid, invalid };
}

/**
 * BLS 시리즈 데이터 → groceries 매핑 + 도시 보정계수 적용.
 * @param {Map<string, number>} blsData
 * @param {{milk1L: string, eggs12: string, bread: string, chicken1kg: string}} seriesIds
 * @param {number} adjustmentFactor
 * @returns {{milk1L: number, eggs12: number, rice1kg: number, chicken1kg: number, bread: number, onion1kg: number, apple1kg: number, ramen: number}}
 */
export function mapToGroceries(blsData, seriesIds, adjustmentFactor) {
  const applyFactor = (val) => Math.round(val * adjustmentFactor * 100) / 100;

  const milk1L = blsData.get(seriesIds.milk1L);
  const eggs12 = blsData.get(seriesIds.eggs12);
  const bread = blsData.get(seriesIds.bread);
  const chicken1kg = blsData.get(seriesIds.chicken1kg);

  return {
    milk1L: milk1L ? applyFactor(milk1L / GALLON_LITERS) : applyFactor(STATIC_GROCERIES.milk1L),
    eggs12: eggs12 ? applyFactor(eggs12) : applyFactor(STATIC_GROCERIES.eggs12),
    // BLS APU 시리즈에 white rice 항목이 없어 (BLS 가 rice 를 별도 series 로 추적하지 않음)
    // 항상 static 추정치 사용. onion1kg / apple1kg / ramen 도 동일 사유로 static 전용.
    rice1kg: applyFactor(STATIC_GROCERIES.rice1kg),
    chicken1kg: chicken1kg ? applyFactor(chicken1kg * LB_PER_KG) : applyFactor(STATIC_GROCERIES.chicken1kg),
    // **단위 의도**: BLS APU0x00702111 = "Bread, white, pan, per lb" 의
    // 원시값을 lb→kg 변환 없이 그대로 사용. 미국 슈퍼마켓의 표준 식빵 한 덩어리가 약 1lb (454g) 라
    // "bread" 필드를 "한 덩어리 (loaf) 가격" 으로 해석하면 단위가 일관 — 서울 3500 KRW (약 500g 식빵
    // 한 덩어리 기준) 와도 비교 가능. milk1L (gal → L), chicken1kg (lb → kg) 처럼 변환 안 하는
    // 이유는 "1kg 빵" 이 한국·미국 모두 비현실적 단위라서. ADR-059 §4 의 "BLS APU 단위 보존" 항목
    // 참조. v1.x 에서 단위 표기 명시화 (`breadPerLoaf` 필드명 등) 검토.
    bread: bread ? applyFactor(bread) : applyFactor(STATIC_GROCERIES.bread),
    onion1kg: applyFactor(STATIC_GROCERIES.onion1kg),
    apple1kg: applyFactor(STATIC_GROCERIES.apple1kg),
    ramen: applyFactor(STATIC_GROCERIES.ramen),
  };
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * BLS → 11개 미국 도시 food 갱신.
 * @param {{dryRun?: boolean, cities?: string[], useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const changes = [];
  const fields = [];
  const updatedCities = [];

  const apiKey = process.env.US_BLS_API_KEY;
  if (!apiKey && !opts.useStatic) {
    throw createMissingApiKeyError('US_BLS_API_KEY environment variable is required');
  }

  const targetCities = opts.cities ?? Object.keys(CITY_CONFIGS);

  const regionData = new Map();

  if (!opts.useStatic && apiKey) {
    // 연도 경계 race 회피 — 두 번 호출 시 0:00:00 KST 1월 1일에 startyear > endyear 가능 (PR #20
    // review round 14). 본 변수로 한 번 평가.
    const currentYear = new Date().getUTCFullYear();
    for (const region of Object.keys(BLS_SERIES)) {
      const seriesIds = Object.values(BLS_SERIES[region]);
      try {
        // **보안 주의**: `registrationkey` 가 POST body 에 포함되므로 본 request body 를 로그에 dump
        // 하면 API 키가 노출된다. `fetchWithRetry::redactSecretsInUrl` 은 URL 만 마스킹 — body 미적용.
        // 디버깅 시 `console.log(JSON.stringify(...))` 추가 금지.
        const response = await fetchWithRetry(BLS_API_BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seriesid: seriesIds,
            registrationkey: apiKey,
            startyear: currentYear - 1,
            endyear: currentYear,
          }),
        });
        const data = await response.json();
        const { values, substitutions } = parseBlsResponse(data, seriesIds);
        for (const entry of substitutions) {
          warnings.push({
            cityId: `region:${region}`,
            reason: `BLS ${entry.seriesId} has no value for ${entry.latestMonth}; using ${entry.usedMonth} value ${entry.value}`,
          });
        }
        const { valid, invalid } = validateBlsValues(values, BLS_SERIES[region]);
        for (const entry of invalid) {
          warnings.push({
            cityId: `region:${region}`,
            reason: `BLS ${entry.seriesId} (${entry.field}) value ${entry.value} out of range [${entry.range.min}, ${entry.range.max}]; using static`,
          });
        }
        regionData.set(region, valid);
      } catch (err) {
        warnings.push({
          cityId: `region:${region}`,
          reason: `BLS API fetch failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
        });
        regionData.set(region, new Map());
      }
    }
  }

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    const blsData = regionData.get(config.blsRegion) ?? new Map();
    const seriesIds = BLS_SERIES[config.blsRegion];
    const newGroceries = mapToGroceries(blsData, seriesIds, config.adjustmentFactor);
    const newFood = {
      restaurantMeal: Math.round(STATIC_FOOD.restaurantMeal * config.adjustmentFactor * 100) / 100,
      cafe: Math.round(STATIC_FOOD.cafe * config.adjustmentFactor * 100) / 100,
      groceries: newGroceries,
    };

    let oldData;
    try {
      oldData = await readCity(cityId);
    } catch (err) {
      if (err?.code !== 'CITY_NOT_FOUND') {
        errors.push({
          cityId,
          reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ''))}`,
        });
      }
    }

    const oldFood = oldData?.food ?? {};
    const oldGroceries = oldFood.groceries ?? {};
    let hasChanges = false;

    for (const field of ['restaurantMeal', 'cafe']) {
      const oldVal = oldFood[field] ?? null;
      const newVal = newFood[field];

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `food.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        hasChanges = true;
      }
    }

    for (const [field, newVal] of Object.entries(newGroceries)) {
      const oldVal = oldGroceries[field] ?? null;

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `food.groceries.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        hasChanges = true;
      }
    }

    if (!opts.dryRun && hasChanges) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = {
        ...base,
        food: newFood,
      };

      try {
        await writeCity(cityId, updatedData, SOURCE);
        updatedCities.push(cityId);
      } catch (err) {
        errors.push({
          cityId,
          reason: `Write failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
        });
      }
    } else if (hasChanges) {
      updatedCities.push(cityId);
    }
  }

  return {
    source: 'us_bls',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
