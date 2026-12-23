/**
 * scripts/refresh/ca_statcan.mjs
 *
 * Statistics Canada 월별 품목 평균 소매가 → vancouver/toronto/montreal/calgary 식재료 갱신 (ADR-098).
 *
 * 출처: Statistics Canada, Table 18-10-0245-01 "Monthly average retail prices for selected products"
 * API: StatCan WDS `getDataFromVectorsAndLatestNPeriods` (POST). API 키 불필요.
 *
 * - food.groceries 7개 품목 (AVERAGE_PRICE_ITEMS): 도시가 속한 주(province)의 평균가를 앱 단위로 환산해
 *   그대로 쓴다. 도시 값이 아니라 주 평균이고, 도시 보정계수는 곱하지 않는다.
 * - 라면·외식·카페: 이 표에 없어 조회하지 않는 정적 추정치.
 *
 * StatCan WDS 는 미 동부 00:00~08:30 에 데이터를 주지 않을 수 있다 (ADR-085). 그 시간에 실행되면
 * 조회가 실패하고 기존 값을 유지한다.
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage, hasLegacySourceName } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const STATCAN_WDS_URL = 'https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods';

// 최신 달 값이 비어 있을 때 직전 유효한 달을 쓰려고 몇 달 치를 함께 받는다 (ADR-097 방식).
const LATEST_PERIODS = 3;

export const CITY_CONFIGS = {
  vancouver: {
    id: 'vancouver',
    name: { ko: '밴쿠버', en: 'Vancouver' },
    country: 'CA',
    currency: 'CAD',
    region: 'na',
    province: 'British Columbia',
  },
  toronto: {
    id: 'toronto',
    name: { ko: '토론토', en: 'Toronto' },
    country: 'CA',
    currency: 'CAD',
    region: 'na',
    province: 'Ontario',
  },
  montreal: {
    id: 'montreal',
    name: { ko: '몬트리올', en: 'Montreal' },
    country: 'CA',
    currency: 'CAD',
    region: 'na',
    province: 'Quebec',
  },
  // 캘거리 = 앨버타 주 평균 (에드먼턴 등 포함, 도시 값이 아니다 — ADR-116).
  calgary: {
    id: 'calgary',
    name: { ko: '캘거리', en: 'Calgary' },
    country: 'CA',
    currency: 'CAD',
    region: 'na',
    province: 'Alberta',
  },
};

/**
 * 앱 필드 → 표 18-10-0245 품목. 앱 값 = 평균가 × multiply ÷ divide (소수 둘째 자리 반올림).
 *
 * `range` 는 StatCan 원시 값 (환산 전, CAD) 의 허용 범위다 — 2024-11 ~ 2026-10 세 주 실제 값의
 * 약 ½ ~ 2배. 범위 밖이면 vector 가 다른 품목을 가리키게 됐거나 응답이 이상한 것으로 보고 쓰지 않는다.
 */
export const AVERAGE_PRICE_ITEMS = {
  milk1L: { product: 'Milk, 1 litre', multiply: 1, divide: 1, range: { min: 1.4, max: 8 } }, // 실제 2.79~3.97
  eggs12: { product: 'Eggs, 1 dozen', multiply: 1, divide: 1, range: { min: 2, max: 12 } }, // 실제 3.98~5.78
  // 2kg 한 봉지 값 → 1kg.
  rice1kg: { product: 'White rice, 2 kilograms', multiply: 1, divide: 2, range: { min: 3.8, max: 23 } }, // 실제 7.58~11.40
  chicken1kg: { product: 'Chicken breasts, per kilogram', multiply: 1, divide: 1, range: { min: 5.5, max: 37 } }, // 실제 11.19~18.65
  // 675g 한 봉지 값 → 500g (DATA.md §11.3 기준 400~600g 의 가운데, 런던과 같은 환산 — ADR-094).
  bread: { product: 'White bread, 675 grams', multiply: 500, divide: 675, range: { min: 1.5, max: 8.5 } }, // 실제 3.01~4.17
  // 1.36kg (3lb) 한 망 값 → 1kg.
  onion1kg: { product: 'Onions, 1.36 kilograms', multiply: 100, divide: 136, range: { min: 1.4, max: 11 } }, // 실제 2.81~5.42
  apple1kg: { product: 'Apples, per kilogram', multiply: 1, divide: 1, range: { min: 2, max: 14 } }, // 실제 4.17~6.87
};

// 표 18-10-0245 의 vector ID (주 × 품목). 2026-12-11 `getSeriesInfoFromVector` 로 21개 모두
// 지역·품목명을 확인했다 (ADR-098).
export const AVERAGE_PRICE_VECTORS = {
  vancouver: {
    milk1L: 1159447347,
    eggs12: 1159447354,
    rice1kg: 1458870267,
    chicken1kg: 1159447342,
    bread: 1353834695,
    onion1kg: 1159447369,
    apple1kg: 1159447355,
  },
  toronto: {
    milk1L: 1159447187,
    eggs12: 1159447194,
    rice1kg: 1458870135,
    chicken1kg: 1159447182,
    bread: 1353834547,
    onion1kg: 1159447209,
    apple1kg: 1159447195,
  },
  montreal: {
    milk1L: 1159447147,
    eggs12: 1159447154,
    rice1kg: 1458870102,
    chicken1kg: 1159447142,
    bread: 1353834510,
    onion1kg: 1159447169,
    apple1kg: 1159447155,
  },
  // 앨버타 (geo 9). 2026-12-23 `getSeriesInfoFromCubePidCoord` 로 7개 모두 지역·품목명을 확인했다 (ADR-116).
  calgary: {
    milk1L: 1159447307,
    eggs12: 1159447314,
    rice1kg: 1458870234,
    chicken1kg: 1159447302,
    bread: 1353834658,
    onion1kg: 1159447329,
    apple1kg: 1159447315,
  },
};

// 라면·외식·카페는 항상 이 값. 나머지 7개 품목은 도시 파일이 없는데 StatCan 값도 없을 때만 쓴다.
export const STATIC_PRICES = {
  vancouver: {
    milk1L: 3.25,
    eggs12: 4.5,
    rice1kg: 3.8,
    chicken1kg: 15,
    bread: 3.5,
    onion1kg: 2.8,
    apple1kg: 4.5,
    ramen: 1.5,
    restaurantMeal: 22,
    cafe: 6,
  },
  toronto: {
    milk1L: 3.2,
    eggs12: 4.4,
    rice1kg: 3.6,
    chicken1kg: 14.5,
    bread: 3.4,
    onion1kg: 2.6,
    apple1kg: 4.3,
    ramen: 1.4,
    restaurantMeal: 21,
    cafe: 5.8,
  },
  montreal: {
    milk1L: 3.1,
    eggs12: 4.2,
    rice1kg: 3.5,
    chicken1kg: 14,
    bread: 3.3,
    onion1kg: 2.5,
    apple1kg: 4,
    ramen: 1.3,
    restaurantMeal: 19,
    cafe: 5.5,
  },
  // 라면·외식·카페는 공공 가격 출처가 없어 토론토와 같은 정적 추정치를 쓴다 (주인 결정, ADR-116).
  // 나머지 7개는 StatCan 값을 한 번도 받지 못했을 때만 쓰는 값이라 역시 토론토 값을 둔다.
  calgary: {
    milk1L: 3.2,
    eggs12: 4.4,
    rice1kg: 3.6,
    chicken1kg: 14.5,
    bread: 3.4,
    onion1kg: 2.6,
    apple1kg: 4.3,
    ramen: 1.4,
    restaurantMeal: 21,
    cafe: 5.8,
  },
};

// StatCan 평균가를 아직 한 번도 받지 못한 데이터의 출처 (전부 정적 추정치).
export const SOURCE_STATIC = {
  category: 'food',
  name: 'Statistics Canada CPI (정적 추정치)',
  url: 'https://www150.statcan.gc.ca/',
  legacyNames: ['Statistics Canada CPI (static fallback, ADR-059)'],
};

export const SOURCE = {
  category: 'food',
  name: 'Adapted from Statistics Canada, Table 18-10-0245-01 (주 평균 소매가 · 라면·외식·카페는 정적 추정치)',
  url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501',
  legacyNames: [...SOURCE_STATIC.legacyNames, SOURCE_STATIC.name, 'Statistics Canada CPI'],
};

/**
 * StatCan 평균가 (CAD) → 앱 단위 값, 소수 둘째 자리 반올림.
 * 평균가는 소수 둘째 자리까지 나오므로 센트 정수로 바꿔 계산한다 — 9.29 ÷ 2 처럼 정확히 반(4.645)에
 * 걸리는 값이 부동소수 오차 (9.29 / 2 * 100 = 464.49999999999994) 로 내려가지 (4.64) 않고 올라간다 (4.65).
 * @param {number} price
 * @param {{multiply: number, divide: number}} item
 * @returns {number}
 */
export function toAppPrice(price, item) {
  return Math.round((Math.round(price * 100) * item.multiply) / item.divide) / 100;
}

/**
 * `getDataFromVectorsAndLatestNPeriods` 응답 → 도시별 식재료 값 (앱 단위).
 *
 * - 응답의 순서는 요청 순서와 다르다. `vectorId` 로 맞춘다.
 * - 시리즈마다 값이 있는 가장 최근 달을 쓴다. 최신 달 값이 비어 있으면 직전 유효한 달 값을 쓰고
 *   그 사실을 problems 에 남긴다 (ADR-097 방식).
 * - 응답에 없는 vector, 유효한 값이 없는 시리즈, 범위 밖 값은 prices 에서 빠지고 이유가 problems 에 남는다.
 *
 * @param {unknown} data
 * @param {string[]} cityIds
 * @returns {{prices: Record<string, Record<string, number>>, problems: Array<{cityId: string, reason: string}>}}
 */
export function parseAveragePrices(data, cityIds) {
  if (!Array.isArray(data)) throw new Error('StatCan response is not an array');

  const pointsByVector = new Map();
  for (const entry of data) {
    const vectorId = entry?.object?.vectorId;
    const points = entry?.object?.vectorDataPoint;
    if (entry?.status === 'SUCCESS' && Array.isArray(points)) pointsByVector.set(vectorId, points);
  }

  const prices = {};
  const problems = [];
  for (const cityId of cityIds) {
    const vectors = AVERAGE_PRICE_VECTORS[cityId];
    if (!vectors) continue;
    prices[cityId] = {};

    for (const [field, vectorId] of Object.entries(vectors)) {
      const item = AVERAGE_PRICE_ITEMS[field];
      const label = `${field} (vector ${vectorId}, "${item.product}")`;
      // refPer 는 `2026-10-01` 꼴이라 문자열 비교가 곧 시간순이다.
      const newestFirst = [...(pointsByVector.get(vectorId) ?? [])].sort((a, b) =>
        String(b?.refPer ?? '').localeCompare(String(a?.refPer ?? '')),
      );
      const usedPoint = newestFirst.find((point) => typeof point?.value === 'number' && point.value > 0);

      if (newestFirst.length === 0) {
        problems.push({ cityId, reason: `StatCan response has no data for ${label} — not updated` });
        continue;
      }
      if (!usedPoint) {
        problems.push({ cityId, reason: `StatCan ${label} has no value in the latest ${newestFirst.length} months — not updated` });
        continue;
      }
      if (usedPoint.value < item.range.min || usedPoint.value > item.range.max) {
        problems.push({
          cityId,
          reason: `StatCan ${label} value ${usedPoint.value} out of range [${item.range.min}, ${item.range.max}] — not updated`,
        });
        continue;
      }
      if (usedPoint !== newestFirst[0]) {
        problems.push({
          cityId,
          reason: `StatCan ${label} has no value for ${String(newestFirst[0]?.refPer).slice(0, 7)}; using ${String(usedPoint.refPer).slice(0, 7)} value ${usedPoint.value}`,
        });
      }
      prices[cityId][field] = toAppPrice(usedPoint.value, item);
    }
  }

  return { prices, problems };
}

/**
 * 대상 도시의 vector 를 한 번에 조회한다.
 * @param {string[]} cityIds
 * @returns {Promise<{prices: Record<string, Record<string, number>>, problems: Array<{cityId: string, reason: string}>}>}
 */
async function fetchAveragePrices(cityIds) {
  const vectorIds = cityIds.flatMap((cityId) => Object.values(AVERAGE_PRICE_VECTORS[cityId] ?? {}));
  const response = await fetchWithRetry(STATCAN_WDS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(vectorIds.map((vectorId) => ({ vectorId, latestN: LATEST_PERIODS }))),
  });
  return parseAveragePrices(await response.json(), cityIds);
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * StatCan 평균 소매가 → 4개 캐나다 도시 식재료 갱신 + 정적 추정치 라면·외식·카페.
 * @param {{dryRun?: boolean, cities?: string[], useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const changes = [];
  const fields = [];
  const updatedCities = [];

  const targetCities = opts.cities ?? Object.keys(CITY_CONFIGS);

  let fetchedPrices = {};
  if (!opts.useStatic) {
    try {
      const { prices, problems } = await fetchAveragePrices(targetCities);
      fetchedPrices = prices;
      warnings.push(...problems);
    } catch (err) {
      warnings.push({
        cityId: 'all',
        reason: `StatCan average price fetch failed — groceries not updated: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
      });
    }
  }

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    const staticPrices = STATIC_PRICES[cityId];
    if (!config || !staticPrices) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    let oldData;
    try {
      oldData = await readCity(cityId);
    } catch (err) {
      if (err?.code !== 'CITY_NOT_FOUND') {
        errors.push({ cityId, reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ''))}` });
      }
    }

    const oldFood = oldData?.food ?? {};
    const oldGroceries = oldFood.groceries ?? {};
    const cityPrices = fetchedPrices[cityId] ?? {};
    // StatCan 품목은 이번에 받지 못하면 기존 값을 유지한다 — 앞서 받은 값을 정적 추정치로 되돌리지 않는다.
    const newFood = {
      restaurantMeal: staticPrices.restaurantMeal,
      cafe: staticPrices.cafe,
      groceries: {
        ...Object.fromEntries(
          Object.keys(AVERAGE_PRICE_ITEMS).map((field) => [
            field,
            cityPrices[field] ?? oldGroceries[field] ?? staticPrices[field],
          ]),
        ),
        ramen: staticPrices.ramen,
      },
    };

    let hasChanges = false;

    for (const [field, newVal] of Object.entries(newFood.groceries)) {
      const oldVal = oldGroceries[field] ?? null;
      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `food.groceries.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        hasChanges = true;
      }
    }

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

    // 표 이름은 StatCan 값을 받은 뒤에만 쓴다 — 이번에 받았거나, 앞선 실행이 받아 이미 그 이름이 있을 때.
    const hasStatCanPrices =
      Object.keys(cityPrices).length > 0 || (oldData?.sources ?? []).some((s) => s.name === SOURCE.name);
    const source = hasStatCanPrices ? SOURCE : SOURCE_STATIC;
    // 값이 그대로여도 구 출처명이 남아 있으면 한 번 쓴다 (ADR-070).
    const shouldWrite = hasChanges || hasLegacySourceName(oldData?.sources, source);

    if (!opts.dryRun && shouldWrite) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = { ...base, food: newFood };

      try {
        await writeCity(cityId, updatedData, source);
        updatedCities.push(cityId);
      } catch (err) {
        errors.push({ cityId, reason: `Write failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}` });
      }
    } else if (shouldWrite) {
      updatedCities.push(cityId);
    }
  }

  return {
    source: 'ca_statcan',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
