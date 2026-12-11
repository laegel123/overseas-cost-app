/**
 * scripts/refresh/us_transit.mjs
 *
 * 5개 미국 도시 교통 운임 → transport 갱신.
 *
 * 출처: 각 도시 공식 교통공사 페이지
 * - NYC: MTA (https://www.mta.info/fares-tolls/subway-bus) — 전용 파서 `parseMtaFareHtml` (ADR-101)
 * - LA: LA Metro (https://www.metro.net/fares/fare-capping/) — 전용 파서 `parseLaMetroFareHtml` (ADR-101)
 * - SF: SFMTA (https://www.sfmta.com/fares) — 전용 파서 `parseSfmtaFareHtml` (ADR-100)
 * - Seattle: King County Metro (https://kingcounty.gov/en/dept/metro/fares-and-payment/prices)
 *   — 전용 파서 `parseKingCountyFareHtml` (ADR-101)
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
    fareUrl: 'https://www.mta.info/fares-tolls/subway-bus',
    agency: 'MTA',
    parse: parseMtaFareHtml,
    staticFares: {
      singleRide: 3.00,
      monthlyPass: 150.00,
      taxiBase: 3.00,
    },
  },
  la: {
    id: 'la',
    name: { ko: '로스앤젤레스', en: 'Los Angeles' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.metro.net/fares/fare-capping/',
    agency: 'LA Metro',
    parse: parseLaMetroFareHtml,
    staticFares: {
      singleRide: 1.75,
      monthlyPass: 77.14,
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
    fareUrl: 'https://kingcounty.gov/en/dept/metro/fares-and-payment/prices',
    agency: 'King County Metro',
    parse: parseKingCountyFareHtml,
    staticFares: {
      singleRide: 3.00,
      monthlyPass: 108.00,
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

const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;

/**
 * HTML → 본문 글자. 주석·script·style 을 버리고 태그를 공백으로 바꾼다.
 * @param {string} html
 * @returns {string}
 */
function htmlToText(html) {
  return html
    .replace(HTML_COMMENT_PATTERN, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * 패턴들이 잡은 금액(첫 캡처 그룹)이 모두 같은 하나의 값이면 그 값.
 * 하나도 못 잡았거나 서로 다르면 undefined (어느 쪽이 맞는지 알 수 없다).
 * @param {string} text
 * @param {RegExp[]} patterns — `g` 플래그 필수
 * @returns {number | undefined}
 */
function uniqueAmount(text, patterns) {
  const amounts = new Set();
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      amounts.add(parseFloat(match[1]));
    }
  }
  return amounts.size === 1 ? [...amounts][0] : undefined;
}

// 월 정기권도 월 상한도 없고 7일 요금 상한만 있는 도시의 `monthlyPass` 환산 (ADR-101).
const DAYS_PER_MONTH = 30;
const DAYS_PER_CAP_PERIOD = 7;

/**
 * 7일 요금 상한 → 30일 금액 (소수 둘째 자리 반올림).
 * @param {number} sevenDayCap
 * @returns {number}
 */
export function monthlyFromSevenDayCap(sevenDayCap) {
  return Math.round(((sevenDayCap * DAYS_PER_MONTH) / DAYS_PER_CAP_PERIOD) * 100) / 100;
}

/**
 * 1회 요금·7일 상한(각각 못 읽었으면 undefined) → fares. 범위를 벗어난 값은 버린다.
 * @param {number | undefined} singleRide
 * @param {number | undefined} sevenDayCap
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
function faresFromSevenDayCap(singleRide, sevenDayCap) {
  const fares = {};
  if (singleRide > 0.5 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthly = sevenDayCap === undefined ? undefined : monthlyFromSevenDayCap(sevenDayCap);
  if (monthly > 30 && monthly < 300) {
    fares.monthlyPass = monthly;
  }
  return fares;
}

const AMOUNT = String.raw`\$(\d+(?:\.\d+)?)`;

// MTA 지하철·버스 요금 페이지 문구 (2026-12-11).
//  "The fare is $3 for most riders on subways and local, limited, rush, and Select Bus Service buses."
//  "You won't spend more than $35 a week on subway and local bus fares, or $67 on subway, local bus, and express bus rides."
//  "... up to a cap of $35 in a 7-day period, ... If you ride express buses, you'll only pay $67 in a 7-day period ..."
const MTA_SINGLE_PATTERNS = [new RegExp(`The fare is ${AMOUNT} for most riders on subways`, 'gi')];
const MTA_SEVEN_DAY_CAP_PATTERNS = [
  new RegExp(`more than ${AMOUNT} a week on subway and local bus`, 'gi'),
  new RegExp(`cap of ${AMOUNT} in a 7-day period`, 'gi'),
];

/**
 * MTA 지하철·버스 요금 페이지 파싱 (ADR-101).
 *  - singleRide = 탭 결제 1회 요금 (급행버스·할인 요금 아님).
 *  - monthlyPass = 지하철·시내버스 7일 요금 상한 × 30/7. 급행버스 포함 상한($67)·할인 상한은 읽지 않는다.
 * 같은 값을 말하는 문구들의 금액이 하나로 정해질 때만 채운다.
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseMtaFareHtml(html) {
  const text = htmlToText(html);
  return faresFromSevenDayCap(
    uniqueAmount(text, MTA_SINGLE_PATTERNS),
    uniqueAmount(text, MTA_SEVEN_DAY_CAP_PATTERNS),
  );
}

// LA Metro 요금 상한 페이지 문구 (2026-12-11). 일반 요금 묶음만 "Regular Fare:" 로 시작한다.
//  "Regular Fare: Base fare $1.75 Never pay more than $5 a day and never more than $18 within seven days."
// 할인 묶음("Discount and Free Fares: ... never more than $5 within seven days")은 이 머리말이 없어 잡히지 않는다.
const LA_METRO_SINGLE_PATTERNS = [new RegExp(`Regular Fare:\\s*Base fare ${AMOUNT}`, 'gi')];
const LA_METRO_SEVEN_DAY_CAP_PATTERNS = [
  new RegExp(
    `Regular Fare:\\s*Base fare \\$\\d+(?:\\.\\d+)?\\s*Never pay more than \\$\\d+(?:\\.\\d+)? a day and never more than ${AMOUNT} within seven days`,
    'gi',
  ),
];

/**
 * LA Metro 요금 상한 페이지 파싱 (ADR-101).
 *  - singleRide = 일반 요금 기본 요금.
 *  - monthlyPass = 일반 요금 7일 상한 × 30/7. 1일 상한·할인 상한·EZ Transit Pass 는 읽지 않는다.
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseLaMetroFareHtml(html) {
  const text = htmlToText(html);
  return faresFromSevenDayCap(
    uniqueAmount(text, LA_METRO_SINGLE_PATTERNS),
    uniqueAmount(text, LA_METRO_SEVEN_DAY_CAP_PATTERNS),
  );
}

// King County Metro 요금 페이지 (2026-12-11). 요금 종류마다 `pricing-toggle pricing-block` 묶음 하나이고
// 이름은 <label>, 금액은 `pricing-block-price` 다. PugetPass 금액은 묶음이 아니라 아래 표에 있다
// (머리글 "Trip value" · "Pass total cost per month", 행마다 1회 요금 가치와 월 금액).
const KING_COUNTY_BLOCK_OPEN = 'class="pricing-toggle pricing-block"';
const KING_COUNTY_LABEL_PATTERN = /<label[^>]*>([\s\S]*?)<\/label>/i;
const KING_COUNTY_ADULT_LABEL = /^Adult fares\b/i;
const KING_COUNTY_SINGLE_RIDE_PATTERN = new RegExp(
  `Single ride\\s*<span class="pricing-block-price">\\s*${AMOUNT}\\s*</span>`,
  'i',
);
const KING_COUNTY_TABLE_PATTERN = /<table\b[\s\S]*?<\/table>/gi;
const KING_COUNTY_PUGETPASS_TABLE = /Trip value[\s\S]*Pass total cost per month/i;
const KING_COUNTY_ROW_PATTERN = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const KING_COUNTY_CELL_PATTERN = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
const KING_COUNTY_CELL_AMOUNT = new RegExp(`^${AMOUNT}$`);

/**
 * King County Metro 요금 페이지 파싱 (ADR-101).
 *  - singleRide = "Adult fares" 묶음의 Single ride 요금 (ORCA).
 *  - monthlyPass = PugetPass 표에서 1회 요금 가치가 singleRide 와 같은 행의 월 금액.
 * HTML 주석은 먼저 버린다 (주석 처리된 Vanpool Pass 묶음의 "$99" 회귀). 할인·청소년·ORCA LIFT 묶음은 읽지 않는다.
 * 금액이 하나로 정해질 때만 채우고, singleRide 를 못 읽으면 monthlyPass 도 정하지 않는다.
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseKingCountyFareHtml(html) {
  const fares = {};
  const visible = html.replace(HTML_COMMENT_PATTERN, ' ');

  const adultPrices = new Set();
  for (const block of visible.split(KING_COUNTY_BLOCK_OPEN).slice(1)) {
    const label = KING_COUNTY_LABEL_PATTERN.exec(block);
    if (!label || !KING_COUNTY_ADULT_LABEL.test(htmlToText(label[1]).trim())) continue;
    const price = KING_COUNTY_SINGLE_RIDE_PATTERN.exec(block);
    adultPrices.add(price ? parseFloat(price[1]) : undefined);
  }
  const single = adultPrices.size === 1 ? [...adultPrices][0] : undefined;
  if (!(single > 0.5 && single < 10)) {
    return fares;
  }
  fares.singleRide = single;

  const passPrices = new Set();
  for (const [table] of visible.matchAll(KING_COUNTY_TABLE_PATTERN)) {
    if (!KING_COUNTY_PUGETPASS_TABLE.test(htmlToText(table))) continue;
    for (const [, row] of table.matchAll(KING_COUNTY_ROW_PATTERN)) {
      const cells = [...row.matchAll(KING_COUNTY_CELL_PATTERN)].map(
        ([, cell]) => KING_COUNTY_CELL_AMOUNT.exec(htmlToText(cell).trim())?.[1],
      );
      if (cells.length === 2 && parseFloat(cells[0]) === single) {
        passPrices.add(cells[1] === undefined ? undefined : parseFloat(cells[1]));
      }
    }
  }
  const monthly = passPrices.size === 1 ? [...passPrices][0] : undefined;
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
        // 페이지를 받고도 값을 못 읽으면 알린다 (그 필드는 정적 값). 일반 파서를 쓰는 도시도 같다 (ADR-101).
        if (!parsed.singleRide || !parsed.monthlyPass) {
          warnings.push({
            cityId,
            reason: `${config.agency} fare parse failed (singleRide=${parsed.singleRide ?? 'none'}, monthlyPass=${parsed.monthlyPass ?? 'none'}), using static fallback`,
          });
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
