/**
 * scripts/refresh/us_transit.mjs
 *
 * 5개 미국 도시 교통 운임 → transport 갱신.
 *
 * 출처: 각 도시 공식 교통공사 페이지
 * - NYC: MTA (https://new.mta.info/fares)
 * - LA: LA Metro (https://www.metro.net/riding/fares/)
 * - SF: SFMTA (https://www.sfmta.com/fares) — 전용 파서 `parseSfmtaFareHtml` (ADR-100)
 * - Seattle: King County Metro (https://kingcounty.gov/en/dept/metro/fares-and-payment)
 * - Boston: MBTA (https://www.mbta.com/fares)
 *
 * API 키 불필요 (공개 데이터).
 * 방법: HTML fetch + parse (정적 fallback 포함).
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const FETCH_TIMEOUT_MS = 15000;

export const CITY_CONFIGS = {
  nyc: {
    id: 'nyc',
    name: { ko: '뉴욕', en: 'New York' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://new.mta.info/fares',
    agency: 'MTA',
    staticFares: {
      singleRide: 2.90,
      monthlyPass: 132.00,
      taxiBase: 3.00,
    },
  },
  la: {
    id: 'la',
    name: { ko: '로스앤젤레스', en: 'Los Angeles' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.metro.net/riding/fares/',
    agency: 'LA Metro',
    staticFares: {
      singleRide: 1.75,
      monthlyPass: 100.00,
      taxiBase: 4.10,
    },
  },
  sf: {
    id: 'sf',
    name: { ko: '샌프란시스코', en: 'San Francisco' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.sfmta.com/fares',
    agency: 'SFMTA',
    parse: parseSfmtaFareHtml,
    staticFares: {
      singleRide: 2.85,
      monthlyPass: 86.00,
      taxiBase: 3.50,
    },
  },
  seattle: {
    id: 'seattle',
    name: { ko: '시애틀', en: 'Seattle' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://kingcounty.gov/en/dept/metro/fares-and-payment',
    agency: 'King County Metro',
    staticFares: {
      singleRide: 2.75,
      monthlyPass: 99.00,
      taxiBase: 2.60,
    },
  },
  boston: {
    id: 'boston',
    name: { ko: '보스턴', en: 'Boston' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.mbta.com/fares',
    agency: 'MBTA',
    staticFares: {
      singleRide: 2.40,
      monthlyPass: 90.00,
      taxiBase: 2.60,
    },
  },
};

/**
 * HTML 응답에서 운임 정보 파싱.
 * @param {string} html
 * @param {string} agency
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
// 할인 요금 문구 — 일반 성인 요금으로 오인 금지 (SFMTA 의 Lifeline Pass $43 회귀).
const DISCOUNT_FARE_PATTERN = /lifeline|low[- ]income|limited income|reduced|senior|youth|student|disabled/i;

export function parseFareHtml(html, agency) {
  const fares = {};

  const singleRidePatterns = [
    /\$(\d+\.?\d*)\s*(?:per ride|single fare|one ride|base fare)/i,
    /(?:single|base|adult)\s*(?:fare|ride)[^$]*\$(\d+\.?\d*)/i,
    /\$(\d+\.?\d*)\s*(?:subway|bus|metro)\s*fare/i,
  ];

  for (const pattern of singleRidePatterns) {
    const match = pattern.exec(html);
    if (match) {
      const value = parseFloat(match[1]);
      if (value > 0.5 && value < 10) {
        fares.singleRide = value;
        break;
      }
    }
  }

  const monthlyPassPatterns = [
    /(?:monthly|30-day)\s*(?:pass|unlimited)[^$]*\$(\d+\.?\d*)/i,
    /\$(\d+\.?\d*)\s*(?:monthly|30-day)\s*(?:pass|unlimited)/i,
    /unlimited\s*(?:ride|metro)[^$]*\$(\d+\.?\d*)/i,
  ];

  for (const pattern of monthlyPassPatterns) {
    const match = pattern.exec(html);
    if (match && !DISCOUNT_FARE_PATTERN.test(match[0])) {
      const value = parseFloat(match[1]);
      if (value > 30 && value < 300) {
        fares.monthlyPass = value;
        break;
      }
    }
  }

  return fares;
}

// SFMTA 요금 페이지는 상품마다 <article> 하나다. 제목은 <h2>, 그 안에 결제 수단별로
// fare-title(결제 수단) · fare-price(금액) · fare-help(상품 설명) 묶음이 이어진다.
const SFMTA_ARTICLE_PATTERN = /<article\b[\s\S]*?<\/article>/gi;
const SFMTA_HEADING_PATTERN = /<h2[^>]*>([\s\S]*?)<\/h2>/i;
const SFMTA_FARE_TITLE_OPEN = '<span class="fare-title">';
const SFMTA_FARE_PRICE_PATTERN = /<span class="fare-price">\s*\$(\d+(?:\.\d+)?)\s*<\/span>/i;
const SFMTA_FARE_HELP_PATTERN = /<span class="fare-help">([^<]*)<\/span>/i;
const SFMTA_SINGLE_ADULT_HEADING = /^Single Ride\s*-\s*Adult\b/i;
const SFMTA_MONTHLY_ADULT_HEADING = /^Monthly\s*-\s*Adult\b/i;
// "M" Pass = Muni 전용 성인 월 정기권. "A" Pass(Muni + 시내 BART)는 다른 상품이다.
const SFMTA_M_PASS_PATTERN = /["“]M["”]\s*(?:Monthly\s*)?Pass/i;

/**
 * 제목이 `headingPattern` 에 맞는 상품(같은 제목이 여럿이면 모두)의 요금 묶음 목록.
 * @param {string} html
 * @param {RegExp} headingPattern
 * @returns {{title: string, price?: number, help: string}[]}
 */
function sfmtaFareItems(html, headingPattern) {
  const items = [];
  for (const [article] of html.matchAll(SFMTA_ARTICLE_PATTERN)) {
    const heading = SFMTA_HEADING_PATTERN.exec(article);
    if (!heading || !headingPattern.test(heading[1].replace(/<[^>]+>/g, '').trim())) continue;
    for (const chunk of article.split(SFMTA_FARE_TITLE_OPEN).slice(1)) {
      const price = SFMTA_FARE_PRICE_PATTERN.exec(chunk);
      items.push({
        title: chunk.slice(0, chunk.indexOf('<')),
        price: price ? parseFloat(price[1]) : undefined,
        help: (SFMTA_FARE_HELP_PATTERN.exec(chunk)?.[1] ?? '').replace(/&quot;|&ldquo;|&rdquo;/g, '"'),
      });
    }
  }
  return items;
}

/**
 * 묶음들의 금액이 모두 같은 하나의 값이면 그 값. 없거나 서로 다르면 undefined (어느 쪽이 맞는지 알 수 없다).
 * @param {{price?: number}[]} items
 * @returns {number | undefined}
 */
function sfmtaSinglePrice(items) {
  const prices = new Set(items.map((item) => item.price));
  return prices.size === 1 ? [...prices][0] : undefined;
}

/**
 * SFMTA 요금 페이지 파싱 (ADR-100).
 *  - singleRide = "Single Ride - Adult" 상품의 Clipper 요금 (현금가 아님).
 *  - monthlyPass = "Monthly - Adult" 상품의 "M" Pass 요금. 할인(Monthly - Discount)·Lifeline·"A" Pass 는 읽지 않는다.
 * 조건에 맞는 묶음의 금액이 하나로 정해질 때만 값을 채운다 (같은 상품이 중복 렌더링돼도 금액이 같으면 읽는다).
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseSfmtaFareHtml(html) {
  const fares = {};

  const single = sfmtaSinglePrice(
    sfmtaFareItems(html, SFMTA_SINGLE_ADULT_HEADING).filter((item) => /Clipper/i.test(item.title)),
  );
  if (single > 0.5 && single < 10) {
    fares.singleRide = single;
  }

  const monthly = sfmtaSinglePrice(
    sfmtaFareItems(html, SFMTA_MONTHLY_ADULT_HEADING).filter((item) => SFMTA_M_PASS_PATTERN.test(item.help)),
  );
  if (monthly > 30 && monthly < 300) {
    fares.monthlyPass = monthly;
  }

  return fares;
}

export const SOURCE = {
  category: 'transport',
  name: 'US Transit Agencies (MTA/LA Metro/SFMTA/King County Metro/MBTA)',
  url: 'https://www.transit.dot.gov/',
};

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * US Transit → 5개 미국 도시 transport 갱신.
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

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    const newTransport = { ...config.staticFares };

    if (!opts.useStatic) {
      try {
        const response = await fetchWithRetry(config.fareUrl, { timeoutMs: FETCH_TIMEOUT_MS });
        const html = await response.text();
        if (html && html.length > 0) {
          const parsed = config.parse ? config.parse(html) : parseFareHtml(html, config.agency);
          // dryRun 시 파싱 결과 노출 — 정규식이 "Save $2.90 with EasyPay" 같은 할인 문구를
          // false-positive 매칭하는 케이스 디버깅 용도.
          if (opts.dryRun) {
            console.log(
              `[us_transit] ${cityId} parsed: singleRide=${parsed.singleRide ?? 'null'} monthlyPass=${parsed.monthlyPass ?? 'null'} (static singleRide=${config.staticFares.singleRide}, monthlyPass=${config.staticFares.monthlyPass})`,
            );
          }
          if (parsed.singleRide) {
            newTransport.singleRide = parsed.singleRide;
          }
          if (parsed.monthlyPass) {
            newTransport.monthlyPass = parsed.monthlyPass;
          }
          // 전용 파서가 있는 도시는 페이지를 받고도 값을 못 읽으면 알린다 (그 필드는 정적 값).
          if (config.parse && (!parsed.singleRide || !parsed.monthlyPass)) {
            warnings.push({
              cityId,
              reason: `${config.agency} fare parse failed (singleRide=${parsed.singleRide ?? 'none'}, monthlyPass=${parsed.monthlyPass ?? 'none'}), using static fallback`,
            });
          }
        }
      } catch (err) {
        warnings.push({
          cityId,
          reason: `${config.agency} fare fetch failed, using static fallback: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
        });
      }
    }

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

    const oldTransport = oldData?.transport ?? {};
    let hasChanges = false;

    for (const [field, newVal] of Object.entries(newTransport)) {
      const oldVal = oldTransport[field] ?? null;

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `transport.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        hasChanges = true;
      }
    }

    if (!opts.dryRun && hasChanges) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = { ...base, transport: { ...base.transport, ...newTransport } };

      try {
        await writeCity(cityId, updatedData, {
          category: 'transport',
          name: config.agency,
          url: config.fareUrl,
        });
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
    source: 'us_transit',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
