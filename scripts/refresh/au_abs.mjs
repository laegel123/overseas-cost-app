/**
 * scripts/refresh/au_abs.mjs
 *
 * 시드니/멜버른 rent + food — **정적 추정치** (ADR-114).
 *
 * ABS (Australian Bureau of Statistics) 는 품목 가격 수준이 아니라 CPI 지수만 낸다. 가격 칸에 쓸 값이
 * 없으므로 외부 호출을 하지 않는다. 값이 자동으로 갱신되지 않는다는 사실은 실행마다 warnings 로 남긴다.
 *
 * 방법:
 * - rent: 정적 주 단위 월세 × 4.33 (월 환산)
 * - food: 정적 추정치
 */

import { readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

export const CITY_CONFIGS = {
  sydney: {
    id: 'sydney',
    name: { ko: '시드니', en: 'Sydney' },
    country: 'AU',
    currency: 'AUD',
    region: 'oceania',
    absRegion: '1GSYD',
  },
  melbourne: {
    id: 'melbourne',
    name: { ko: '멜버른', en: 'Melbourne' },
    country: 'AU',
    currency: 'AUD',
    region: 'oceania',
    absRegion: '2GMEL',
  },
};

export const STATIC_RENT = {
  sydney: { share: 250, studio: 450, oneBed: 550, twoBed: 700 },
  melbourne: { share: 220, studio: 400, oneBed: 500, twoBed: 650 },
};

export const STATIC_GROCERIES = {
  milk1L: 2.50,
  eggs12: 6.50,
  bread: 3.80,
  chicken1kg: 12.00,
  rice1kg: 3.50,
  onion1kg: 2.80,
  apple1kg: 5.50,
  ramen: 2.00,
};

export const STATIC_FOOD = {
  restaurantMeal: 25.00,
  cafe: 5.50,
};

export const SOURCE_RENT = {
  category: 'rent',
  name: 'ABS Residential Property Price Indexes + static estimates',
  url: 'https://www.abs.gov.au/statistics/economy/price-indexes-and-inflation',
};

export const SOURCE_FOOD = {
  category: 'food',
  name: 'ABS Consumer Price Index + static estimates',
  url: 'https://www.abs.gov.au/statistics/economy/price-indexes-and-inflation/consumer-price-index-australia',
};

/**
 * 주간 임대료 → 월간 환산.
 * @param {number} weeklyRent
 * @returns {number}
 */
export function weeklyToMonthly(weeklyRent) {
  return Math.round(weeklyRent * 4.33);
}

/**
 * 정적 임대료 데이터 → rent 객체 매핑 (주간 → 월간 환산).
 * 정적 월세가 없는 도시는 다른 도시 값으로 채우지 않고 throw 한다 (ADR-114).
 * @param {string} cityId
 * @returns {{share: number, studio: number, oneBed: number, twoBed: number}}
 */
export function mapToRent(cityId) {
  const staticRent = STATIC_RENT[cityId];
  if (!staticRent) {
    throw new Error(`No static rent for city: ${cityId}`);
  }

  return {
    share: weeklyToMonthly(staticRent.share),
    studio: weeklyToMonthly(staticRent.studio),
    oneBed: weeklyToMonthly(staticRent.oneBed),
    twoBed: weeklyToMonthly(staticRent.twoBed),
  };
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * 시드니/멜버른 rent + food 를 정적 추정치로 맞춘다. 외부 호출이 없어 `useStatic` 은 받기만 하고 쓰지 않는다.
 * @param {{dryRun?: boolean, cities?: string[], useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  // 값은 유효하지만 자동으로 갱신되지 않는다 — 매 실행 알린다 (ADR-079, ADR-114).
  const warnings = [
    {
      cityId: 'all',
      reason: 'ABS publishes CPI indexes, not price levels — rent and food are static estimates (not auto-updated)',
    },
  ];
  const changes = [];
  const fields = [];
  const updatedCities = [];

  const targetCities = opts.cities ?? Object.keys(CITY_CONFIGS);

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    const newRent = mapToRent(cityId);
    const newGroceries = { ...STATIC_GROCERIES };
    const newFood = {
      restaurantMeal: STATIC_FOOD.restaurantMeal,
      cafe: STATIC_FOOD.cafe,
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

    const oldRent = oldData?.rent ?? {};
    const oldFood = oldData?.food ?? {};
    const oldGroceries = oldFood.groceries ?? {};
    let hasChanges = false;

    for (const field of ['share', 'studio', 'oneBed', 'twoBed']) {
      const oldVal = oldRent[field] ?? null;
      const newVal = newRent[field];

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `rent.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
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
        rent: newRent,
        food: newFood,
      };

      try {
        await writeCity(cityId, updatedData, [SOURCE_RENT, SOURCE_FOOD]);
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
    source: 'au_abs',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
