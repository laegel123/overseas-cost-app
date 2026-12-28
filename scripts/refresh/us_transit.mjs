/**
 * scripts/refresh/us_transit.mjs
 *
 * 11개 미국 도시 교통 운임 → transport 갱신.
 *
 * 출처: 각 도시 공식 교통공사 페이지
 * - NYC: MTA (https://www.mta.info/fares-tolls/subway-bus) — 전용 파서 `parseMtaFareHtml` (ADR-101)
 * - LA: LA Metro (https://www.metro.net/fares/fare-capping/) — 전용 파서 `parseLaMetroFareHtml` (ADR-101)
 * - SF: SFMTA (https://www.sfmta.com/fares) — 전용 파서 `parseSfmtaFareHtml` (ADR-100)
 * - Seattle: King County Metro (https://kingcounty.gov/en/dept/metro/fares-and-payment/prices)
 *   — 전용 파서 `parseKingCountyFareHtml` (ADR-101)
 * - Boston: MBTA (https://www.mbta.com/fares)
 * - Dallas: DART (https://www.dart.org/fare/general-fares-and-overview/fares/cost-calculator)
 *   — 전용 파서 `parseDartFareHtml`, 월 정기권만 읽는다 (ADR-111)
 * - Austin: CapMetro (https://www.capmetro.org/fare/general-fares-overview/fares)
 *   — 전용 파서 `parseCapMetroFareHtml` (ADR-111)
 * - Chicago: CTA (https://www.transitchicago.com/fares/) — 전용 파서 `parseCtaFareHtml` (ADR-113)
 * - Atlanta: MARTA (https://itsmarta.com/ride/how-to-pay/fares-and-transfers) — 전용 파서 `parseMartaFareHtml` (ADR-116)
 * - Washington, D.C.: WMATA (https://www.wmata.com/pay/pay-passes.html) — 전용 파서 `parseWmataFareHtml` (ADR-120)
 * - San Diego: MTS (https://www.sdmts.com/fares/fare-chart) — 전용 파서 `parseMtsFareHtml` (ADR-120)
 *
 * API 키 불필요 (공개 데이터).
 * 방법: HTML fetch + parse (정적 fallback 포함).
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage, hasLegacySourceName } from './_common.mjs';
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
  // 텍사스 두 도시 (ADR-111). 교통은 대중교통 요금만 — 차량비는 넣지 않는다.
  // 택시 기본요금은 다른 도시처럼 교통공사 페이지에 없는 정적 값이다. 오스틴은 현재 공식 요금이 없어
  // 추정치를 쓰므로 그 근거 문서를 `taxiSource` 로 따로 남긴다 — `accessedAt` 은 사람이 문서를 확인한
  // 날로 고정한다 (실행마다 다시 확인하지 않는다).
  dallas: {
    id: 'dallas',
    name: { ko: '댈러스', en: 'Dallas' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.dart.org/fare/general-fares-and-overview/fares/cost-calculator',
    agency: 'DART',
    parse: parseDartFareHtml,
    // DART 는 2025-03-01 요금 개편으로 1회권을 없앴다. 가장 싼 1회 이용 상품인 3-Hour Pass($3, 성인
    // Local)를 singleRide 로 쓴다 — 요금 페이지에 금액이 없어(Angular 렌더) 정적 값만 쓴다
    // (DART Daily 2025 요금 개편 안내, 2026-12-17 확인).
    staticFields: ['singleRide'],
    staticFares: {
      singleRide: 3.00,
      monthlyPass: 126.00,
      // Dallas City Code 47A-2.4.8(f)(1)(A) — 택시 최대 initial meter drop $3.00 (조례 32467, 2023-06-14 통과,
      // https://files.amlegal.com/pdffiles/Dallas/32467.pdf, 2026-12-17 확인). 그 뒤 조례 32704(2024-04-10)는
      // DFW 공항 요금만 바꿨다.
      taxiBase: 3.00,
    },
  },
  austin: {
    id: 'austin',
    name: { ko: '오스틴', en: 'Austin' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.capmetro.org/fare/general-fares-overview/fares',
    agency: 'CapMetro',
    parse: parseCapMetroFareHtml,
    // Local 요금 — 1회 $1.25, 월 상한(Per Calendar Month, Umo 앱·충전식 카드) $41.25 (2026-12-17 확인).
    // 2027-01-10 부터 $1.50 / $49.50 으로 오른다 (CapMetro Fare Increase 페이지). 요금 페이지가 바뀌면 파서가 새 값을 읽는다.
    staticFares: {
      singleRide: 1.25,
      monthlyPass: 41.25,
      // 오스틴은 2018-06 택시 요금을 자율화해 시가 정한 현재 요금이 없다. 자율화 이전 시 비교표(날짜 없음,
      // 약 2010년 기준)의 drop charge $2.50 을 추정치로 쓴다 (ADR-111).
      taxiBase: 2.50,
    },
    taxiSource: {
      category: 'transport',
      name: 'City of Austin 택시 요금 비교표 — 2018년 요금 자율화 이전의 옛 시 자료 (추정치)',
      url: 'https://services.austintexas.gov/edims/document.cfm?id=134536',
      accessedAt: '2026-12-17',
    },
  },
  // 시카고 (ADR-113). 1회 = 'L' 전철 요금(버스는 $2.25), 월 = 30-Day CTA/Pace Pass — CTA 요금표
  // "Fare chart effective February 20, 2023" (2026-12-21 확인). NITA 2027 예산서: 2027-06-01 전에는 요금을 올리지 않는다.
  chicago: {
    id: 'chicago',
    name: { ko: '시카고', en: 'Chicago' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.transitchicago.com/fares/',
    agency: 'CTA',
    parse: parseCtaFareHtml,
    staticFares: {
      singleRide: 2.50,
      monthlyPass: 75.00,
      // 택시 flag pull(첫 1/9마일) $3.25 — 시 조례 9-112-600(a). 2026-04-15 통과한 조례 SO2025-0019931 은 거리·시간
      // 요금만 올리고(2026-07-01 시행) 이 값은 그대로 뒀다 (시 의회 사무처 eLMS 의 통과본, 2026-12-28 확인). 같은 조례가
      // 새로 넣은 러시아워 $2.50·야간 $1.00 은 넣지 않는다 (다른 도시처럼 기본요금만). 근거 문서를 `taxiSource` 로 남긴다 (ADR-119).
      taxiBase: 3.25,
    },
    taxiSource: {
      category: 'transport',
      name: 'City of Chicago 택시 요금 안내 — 시 조례 9-112-600 (2026-07-01 시행 요금)',
      url: 'https://www.chicago.gov/city/en/depts/bacp/provdrs/vehic/svcs/ridesmartchicago.html',
      accessedAt: '2026-12-28',
      // ADR-113 때 이름(원문 미확인 추정치) — 값이 그대로여도 한 번 써서 이 항목을 지운다 (ADR-070).
      legacyNames: ['City of Chicago 택시 요금 안내 — 2026-07-01 시행 요금표 원문은 확인하지 못함 (추정치)'],
    },
  },
  // 애틀랜타 (ADR-116). 1회 = Standard fare(철도·버스·Rapid·Reach 공통, 3시간 안 4회 환승 포함), 월 = 30-Day Pass —
  // 2026-03-28 Breeze 새 요금 체계의 요금 페이지 (2026-12-23 확인).
  atlanta: {
    id: 'atlanta',
    name: { ko: '애틀랜타', en: 'Atlanta' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://itsmarta.com/ride/how-to-pay/fares-and-transfers',
    agency: 'MARTA',
    parse: parseMartaFareHtml,
    staticFares: {
      singleRide: 2.50,
      monthlyPass: 95.00,
      // 택시 첫 1/8마일 $3.50 — 추정치. 2023-06 시의회가 통과시킨 조례 23-O-1235(Chapter 162 개정)의 요금을 보도로만
      // 확인했다. 시의회 안내·Municode·APD 페이지가 자동 요청을 403 으로 막아 원문을 열지 못했다. 최소 요금 $10 은
      // 넣지 않는다 (다른 도시처럼 기본요금만). 근거 문서를 `taxiSource` 로 남긴다.
      taxiBase: 3.50,
    },
    taxiSource: {
      category: 'transport',
      name: 'Atlanta City Council 택시 요금 인상 안내 (조례 23-O-1235, 2023-06) — 원문은 확인하지 못함 (추정치)',
      url: 'https://citycouncil.atlantaga.gov/Home/Components/News/News/3457/175',
      accessedAt: '2026-12-23',
    },
  },
  // 워싱턴 DC (ADR-120). 1회 = Metro Bus 성인 요금(철도 최저 요금과 같다 — 철도는 거리별 $2.25~$6.75),
  // 월 = Monthly Unlimited Pass 의 가장 낮은 단계 — WMATA 패스 페이지 (2026-12-29 확인).
  dc: {
    id: 'dc',
    name: { ko: '워싱턴 DC', en: 'Washington, D.C.' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.wmata.com/pay/pay-passes.html',
    agency: 'WMATA',
    parse: parseWmataFareHtml,
    staticFares: {
      singleRide: 2.25,
      monthlyPass: 72.00,
      // 택시 첫 1/8마일 $4.00 — DC 차량영업국(DFHV) 택시 요금 안내 "District of Columbia taxi rates effective at midnight
      // on August 2, 2024" (2026-12-29 확인). 승객 할증 $0.50·유류 할증 $1.00 은 넣지 않는다 (다른 도시처럼 기본요금만).
      taxiBase: 4.00,
    },
    taxiSource: {
      category: 'transport',
      name: 'DC 차량영업국(DFHV) 택시 요금 안내 (2024-08-02 시행 요금)',
      url: 'https://dfhv.dc.gov/page/taxicab-fares',
      accessedAt: '2026-12-29',
    },
  },
  // 샌디에이고 (ADR-120). 1회 = MTS Bus 성인 요금(트롤리·Rapid 도 같다, 2시간 환승 포함), 월 = Regional Adult Month Pass 의
  // Standard Price — MTS 요금표 (2026-12-29 확인). Premium Price(급행·농촌 노선 포함)는 읽지 않는다.
  sandiego: {
    id: 'sandiego',
    name: { ko: '샌디에이고', en: 'San Diego' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    fareUrl: 'https://www.sdmts.com/fares/fare-chart',
    agency: 'MTS',
    parse: parseMtsFareHtml,
    staticFares: {
      singleRide: 3.00,
      monthlyPass: 85.00,
      // 택시 flag drop $4.00 — MTS 가 정하는 2026 택시 최대 요금(MTS 정책 34). 2026-02-27 공청회 공고의 표 값이다
      // (2026-12-29 확인). 최대 요금이라 2025 요금(3.80)을 계속 받는 차도 있고, 카드 단말기(POS) 차는 6% 더 받을 수 있다(4.20).
      // MTS 택시 안내 페이지(https://www.sdmts.com/taxi)는 이 망에서 403 이라 공고 PDF 를 근거로 남긴다.
      taxiBase: 4.00,
    },
    taxiSource: {
      category: 'transport',
      name: 'MTS 2026 택시 최대 요금 공청회 공고 (일반 택시 flag drop)',
      url: 'https://www.sdmts.com/sites/default/files/2026-02/public-hearing-notice-2026-taxicab-maximum-rates-of-fare-2.pdf',
      accessedAt: '2026-12-29',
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

// DART 비용 계산기 페이지 (2026-12-17). 요금 메인 페이지는 Angular 렌더라 금액이 HTML 에 없고, 이 페이지는 있다.
//  "Cost of a DART Local Monthly Pass: $126.00"
//  "A $126 Local Monthly Pass includes all DART buses, DART Rail, GoLink and service on the Trinity Railway Express ..."
// Regional Monthly Pass($192)·Regional Annual Pass($1,920)는 "Local" 이 아니라 잡히지 않는다.
const DART_MONTHLY_PATTERNS = [
  new RegExp(`Cost of a DART Local Monthly Pass:\\s*${AMOUNT}`, 'gi'),
  new RegExp(`A ${AMOUNT} Local Monthly Pass includes`, 'gi'),
];

/**
 * DART 비용 계산기 페이지 파싱 (ADR-111).
 *  - monthlyPass = Local Monthly Pass. Regional 상품은 읽지 않는다.
 *  - singleRide 는 이 페이지에 없다 (3-Hour Pass 는 정적 값 — CITY_CONFIGS.dallas.staticFields).
 * 두 문구의 금액이 하나로 정해질 때만 채운다.
 *
 * @param {string} html
 * @returns {{monthlyPass?: number}}
 */
export function parseDartFareHtml(html) {
  const fares = {};
  const monthly = uniqueAmount(htmlToText(html), DART_MONTHLY_PATTERNS);
  if (monthly > 30 && monthly < 300) {
    fares.monthlyPass = monthly;
  }
  return fares;
}

// CapMetro 요금 페이지 (2026-12-17). 요금 종류마다 <h3> 제목 뒤에 "Time Frame | Price" 표가 하나 온다.
//  <h3>Local Fares</h3> … <tr><td>Single Ride </td><td>$1.25</td></tr> … <tr><td>Per Calendar Month</td><td>$41.25</td></tr>
// 제목이 정확히 "Local Fares" 인 묶음만 읽는다 — "Reduced Local Fares"·"Equifare Local Fares"·"Commuter Fares" 제외.
const CAPMETRO_HEADING_PATTERN = /^([\s\S]*?)<\/h3>/i;
const CAPMETRO_LOCAL_HEADING = /^Local Fares$/i;
const CAPMETRO_ROW_PATTERN = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const CAPMETRO_CELL_PATTERN = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
const CAPMETRO_CELL_AMOUNT = new RegExp(`^${AMOUNT}$`);

/**
 * CapMetro 요금 페이지 파싱 (ADR-111).
 *  - singleRide = "Local Fares" 표의 "Single Ride".
 *  - monthlyPass = 같은 표의 "Per Calendar Month" (월 요금 상한 — Umo 앱·충전식 카드).
 * 할인(Reduced·Equifare)·Commuter·Pickup Ride 는 읽지 않는다. 같은 칸이 여러 번 나오면 금액이 하나로 정해질 때만 채운다.
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseCapMetroFareHtml(html) {
  const fares = {};
  const visible = html.replace(HTML_COMMENT_PATTERN, ' ');
  const single = new Set();
  const monthly = new Set();

  for (const section of visible.split(/<h3\b[^>]*>/i).slice(1)) {
    const heading = CAPMETRO_HEADING_PATTERN.exec(section);
    if (!heading || !CAPMETRO_LOCAL_HEADING.test(htmlToText(heading[1]).trim())) continue;
    for (const [, row] of section.matchAll(CAPMETRO_ROW_PATTERN)) {
      const cells = [...row.matchAll(CAPMETRO_CELL_PATTERN)].map(([, cell]) => htmlToText(cell).trim());
      if (cells.length !== 2) continue;
      const amount = CAPMETRO_CELL_AMOUNT.exec(cells[1])?.[1];
      // 금액을 못 읽은 행도 넣는다 — 같은 표에 읽을 수 없는 행이 섞이면 값을 정하지 않는다 (정적 값 + 경고).
      const value = amount === undefined ? undefined : parseFloat(amount);
      if (/^Single Ride$/i.test(cells[0])) single.add(value);
      if (/^Per Calendar Month$/i.test(cells[0])) monthly.add(value);
    }
  }

  const singleRide = single.size === 1 ? [...single][0] : undefined;
  if (singleRide > 0.5 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthlyPass = monthly.size === 1 ? [...monthly][0] : undefined;
  if (monthlyPass > 30 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }
  return fares;
}

// CTA 요금 페이지 (2026-12-21). 요금표(`<table class="styled">`)의 행마다 첫 칸이 요금 이름, 둘째 칸이 Full(일반) 요금이다.
//  <tr><td><strong>&#39;L&#39; train fare</strong></td><td><strong>$2.50</strong> *</td><td>…Reduced…</td><td>…Student…</td></tr>
//  <tr><td><strong>30-Day CTA/Pace Pass</strong></td><td><b>75</b></td><td><strong>$35 ** </strong></td><td>&nbsp;</td></tr>
// 금액에는 `$` 가 없을 수 있고 각주 표시 `*` 가 붙을 수 있다. 첫 칸 글자가 정확히 그 이름인 행만 읽는다 —
// "'L' train fare from O'Hare"($5, 같은 칸에 설명 글이 있다)·"Bus fare"($2.25)·1-Day·7-Day Pass 와 Reduced 칸은 읽지 않는다.
const CTA_ROW_PATTERN = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const CTA_CELL_PATTERN = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
const CTA_APOSTROPHE_PATTERN = /&#0*39;|&apos;|&rsquo;|&lsquo;|[‘’]/g;
const CTA_CELL_AMOUNT = /^\$?(\d+(?:\.\d+)?)\s*\**$/;
const CTA_SINGLE_LABEL = /^'L' train fare$/i;
const CTA_MONTHLY_LABEL = /^30-Day CTA\/Pace Pass$/i;

/**
 * CTA 요금 페이지 파싱 (ADR-113).
 *  - singleRide = "'L' train fare" 행의 Full 요금 (버스 요금 아님).
 *  - monthlyPass = "30-Day CTA/Pace Pass" 행의 Full 요금.
 * 같은 이름의 행이 여러 번 나오면 금액이 하나로 정해질 때만 채운다 (금액을 못 읽는 행이 섞여도 정하지 않는다).
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseCtaFareHtml(html) {
  const fares = {};
  const visible = html.replace(HTML_COMMENT_PATTERN, ' ');
  const single = new Set();
  const monthly = new Set();

  for (const [, row] of visible.matchAll(CTA_ROW_PATTERN)) {
    const cells = [...row.matchAll(CTA_CELL_PATTERN)].map(([, cell]) =>
      htmlToText(cell).replace(CTA_APOSTROPHE_PATTERN, "'").trim(),
    );
    if (cells.length < 2) continue;
    const amount = CTA_CELL_AMOUNT.exec(cells[1])?.[1];
    const value = amount === undefined ? undefined : parseFloat(amount);
    if (CTA_SINGLE_LABEL.test(cells[0])) single.add(value);
    if (CTA_MONTHLY_LABEL.test(cells[0])) monthly.add(value);
  }

  const singleRide = single.size === 1 ? [...single][0] : undefined;
  if (singleRide > 0.5 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthlyPass = monthly.size === 1 ? [...monthly][0] : undefined;
  if (monthlyPass > 30 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }
  return fares;
}

// MARTA 요금 페이지 (2026-12-23). 요금 타일마다 `<h3>이름</h3><span class="_cost_…">금액</span>` 이다. 클래스 이름은
// 빌드 해시(`_cost_14pyw_31`)라 기대지 않는다. 같은 이름이 직렬화된 JSON(`<script>`) 안에도 나오지만 그쪽은 태그가 없다.
//  <h3 …>Standard fare</h3><span …>$2.50</span>  …  <h3 …>30-Day Pass</h3><span …>$95</span>
// 이름이 정확히 같은 타일만 읽는다 — "Reduced fare"($1)·스트리트카 "Regular fare"($1)·"7-Day Pass"·
// "Streetcar 1-Day (24-hr) Pass" 는 읽지 않는다.
// 이름 칸은 다른 <h3> 를 넘지 않는다 — 구역 제목("Rail, Bus, Rapid, and MARTA Reach") 바로 뒤의 첫 타일 이름이 제목과 붙지 않게.
const MARTA_TILE_PATTERN = /<h3\b[^>]*>((?:(?!<h3\b)[\s\S])*?)<\/h3>\s*<span\b[^>]*>([\s\S]*?)<\/span>/gi;
const MARTA_TILE_AMOUNT = new RegExp(`^${AMOUNT}$`);
const MARTA_SINGLE_LABEL = /^Standard fare$/i;
const MARTA_MONTHLY_LABEL = /^30-Day Pass$/i;

/**
 * MARTA 요금 페이지 파싱 (ADR-116).
 *  - singleRide = "Standard fare" 타일 (철도·버스·Rapid·Reach 공통).
 *  - monthlyPass = "30-Day Pass" 타일.
 * 같은 이름의 타일이 여러 번 나오면 금액이 하나로 정해질 때만 채운다 (금액을 못 읽는 타일이 섞여도 정하지 않는다).
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseMartaFareHtml(html) {
  const fares = {};
  const visible = html.replace(HTML_COMMENT_PATTERN, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  const single = new Set();
  const monthly = new Set();

  for (const [, label, cost] of visible.matchAll(MARTA_TILE_PATTERN)) {
    const name = htmlToText(label).trim();
    const amount = MARTA_TILE_AMOUNT.exec(htmlToText(cost).trim())?.[1];
    const value = amount === undefined ? undefined : parseFloat(amount);
    if (MARTA_SINGLE_LABEL.test(name)) single.add(value);
    if (MARTA_MONTHLY_LABEL.test(name)) monthly.add(value);
  }

  const singleRide = single.size === 1 ? [...single][0] : undefined;
  if (singleRide > 0.5 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthlyPass = monthly.size === 1 ? [...monthly][0] : undefined;
  if (monthlyPass > 30 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }
  return fares;
}

// WMATA 패스 페이지 (2026-12-29). 사이트 머리의 요금 카드와 패스 표 두 곳에서 읽는다.
//  요금 카드: <span class="cmp-metro-fare-card__box-title">Local bus, one-way …</span>
//             <p class="cmp-metro-fare-card__box-desc">Full fare <span class="cmp-metro-fare-card__price">$2.25</span></p>
//  패스 표:   <span class="cmp-fare-table__fare-type">Monthly Metro Rail and Metro Bus Pass</span>
//             <span class="cmp-fare-table__fare-cost">$72.00 - $216.00</span>
// 월 패스는 1회 요금 단계마다 값이 다르다(32회분). 범위의 가장 낮은 값 = 1회 $2.25 단계다 — 시애틀 PugetPass 에서
// 1회 요금과 같은 단계를 고른 것과 같은 기준이다. 할인(Senior / Reduced)·철도 거리 요금·7-Day·Short Trip Pass 는 읽지 않는다.
const WMATA_FARE_CARD_BOX_OPEN = 'class="cmp-metro-fare-card__box"';
const WMATA_FARE_CARD_TITLE_PATTERN = /<span class="cmp-metro-fare-card__box-title">([\s\S]*?)<\/span>/i;
const WMATA_FARE_CARD_DESC_PATTERN = /<p class="cmp-metro-fare-card__box-desc">([\s\S]*?)<span class="cmp-metro-fare-card__price">([\s\S]*?)<\/span>/gi;
const WMATA_BUS_CARD_TITLE = /^Local bus, one-way$/i;
const WMATA_FULL_FARE_LABEL = /^Full fare$/i;
const WMATA_PASS_ROW_PATTERN =
  /<span class="cmp-fare-table__fare-type">([\s\S]*?)<\/span>\s*<span class="cmp-fare-table__fare-cost">([\s\S]*?)<\/span>/gi;
const WMATA_MONTHLY_PASS_NAME = /^Monthly Metro Rail and Metro Bus Pass$/i;
const WMATA_SINGLE_AMOUNT = new RegExp(`^${AMOUNT}$`);
// "$72.00 - $216.00" (단계별 범위) 또는 "$72.00" (단계가 하나뿐일 때).
const WMATA_PASS_COST = /^\$(\d+(?:\.\d+)?)(?:\s*-\s*\$\d+(?:\.\d+)?)?$/;

/**
 * WMATA 패스 페이지 파싱 (ADR-120).
 *  - singleRide = 요금 카드 "Local bus, one-way" 의 Full fare (Metro Bus, 철도 최저 요금과 같다).
 *  - monthlyPass = 패스 표 "Monthly Metro Rail and Metro Bus Pass" 범위의 가장 낮은 값.
 * 같은 칸이 여러 번 나오면 금액이 하나로 정해질 때만 채운다 (금액을 못 읽는 칸이 섞여도 정하지 않는다).
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseWmataFareHtml(html) {
  const fares = {};
  const visible = html.replace(HTML_COMMENT_PATTERN, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  const single = new Set();
  const monthly = new Set();

  for (const box of visible.split(WMATA_FARE_CARD_BOX_OPEN).slice(1)) {
    const title = WMATA_FARE_CARD_TITLE_PATTERN.exec(box);
    if (!title || !WMATA_BUS_CARD_TITLE.test(htmlToText(title[1]).trim())) continue;
    for (const [, label, price] of box.matchAll(WMATA_FARE_CARD_DESC_PATTERN)) {
      if (!WMATA_FULL_FARE_LABEL.test(htmlToText(label).trim())) continue;
      const amount = WMATA_SINGLE_AMOUNT.exec(htmlToText(price).trim())?.[1];
      single.add(amount === undefined ? undefined : parseFloat(amount));
    }
  }

  for (const [, name, cost] of visible.matchAll(WMATA_PASS_ROW_PATTERN)) {
    if (!WMATA_MONTHLY_PASS_NAME.test(htmlToText(name).trim())) continue;
    const amount = WMATA_PASS_COST.exec(htmlToText(cost).trim())?.[1];
    monthly.add(amount === undefined ? undefined : parseFloat(amount));
  }

  const singleRide = single.size === 1 ? [...single][0] : undefined;
  if (singleRide > 0.5 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthlyPass = monthly.size === 1 ? [...monthly][0] : undefined;
  if (monthlyPass > 30 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }
  return fares;
}

// MTS 요금표 페이지 (2026-12-29). 표 두 개 — 행마다 첫 칸이 이름, 둘째 칸이 금액이다. 둘째 칸 앞의 이름표 span
// ("Adult Fare: "·"Standard Price:")은 모바일에서만 보이는 머리말이다.
//  <tr><td><span><svg …/></span><p><strong>MTS Bus</strong></p></td><td><span …>Adult Fare: </span>$3</td><td>…PRONTO LIFE…</td><td>…Reduced…</td></tr>
//  <tr><td>Regional Adult Month Pass¹</td><td><span …>Standard Price:</span> $85</td><td><span …>Premium Price:</span> $125</td></tr>
// 첫 칸 글자가 정확히 그 이름인 행만 읽는다 — PRONTO LIFE·Reduced 칸, Rapid Express/Premium·Rural·COASTER 행,
// Premium Price 칸은 읽지 않는다.
const MTS_ROW_PATTERN = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const MTS_CELL_PATTERN = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
const MTS_FOOTNOTE_PATTERN = /[¹²³]|<sup\b[\s\S]*?<\/sup>/g;
const MTS_SINGLE_LABEL = /^MTS Bus$/i;
const MTS_MONTHLY_LABEL = /^Regional Adult Month Pass$/i;
const MTS_SINGLE_AMOUNT = new RegExp(`^(?:Adult Fare:\\s*)?${AMOUNT}$`, 'i');
const MTS_MONTHLY_AMOUNT = new RegExp(`^(?:Standard Price:\\s*)?${AMOUNT}$`, 'i');

/**
 * MTS 요금표 페이지 파싱 (ADR-120).
 *  - singleRide = "MTS Bus" 행의 Adult 칸 (PRONTO 1회, 2시간 환승 포함 — 트롤리·Rapid 도 같은 요금).
 *  - monthlyPass = "Regional Adult Month Pass" 행의 Standard Price 칸.
 * 같은 이름의 행이 여러 번 나오면 금액이 하나로 정해질 때만 채운다 (금액을 못 읽는 행이 섞여도 정하지 않는다).
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseMtsFareHtml(html) {
  const fares = {};
  const visible = html.replace(HTML_COMMENT_PATTERN, ' ').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ');
  const single = new Set();
  const monthly = new Set();

  for (const [, row] of visible.matchAll(MTS_ROW_PATTERN)) {
    const cells = [...row.matchAll(MTS_CELL_PATTERN)].map(([, cell]) =>
      htmlToText(cell.replace(MTS_FOOTNOTE_PATTERN, '')).trim(),
    );
    if (cells.length < 2) continue;
    if (MTS_SINGLE_LABEL.test(cells[0])) {
      const amount = MTS_SINGLE_AMOUNT.exec(cells[1])?.[1];
      single.add(amount === undefined ? undefined : parseFloat(amount));
    }
    if (MTS_MONTHLY_LABEL.test(cells[0])) {
      const amount = MTS_MONTHLY_AMOUNT.exec(cells[1])?.[1];
      monthly.add(amount === undefined ? undefined : parseFloat(amount));
    }
  }

  const singleRide = single.size === 1 ? [...single][0] : undefined;
  if (singleRide > 0.5 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthlyPass = monthly.size === 1 ? [...monthly][0] : undefined;
  if (monthlyPass > 30 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }
  return fares;
}

export const SOURCE = {
  category: 'transport',
  name: 'US Transit Agencies (MTA/LA Metro/SFMTA/King County Metro/MBTA/DART/CapMetro/CTA/MARTA/WMATA/MTS)',
  url: 'https://www.transit.dot.gov/',
};

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * US Transit → 11개 미국 도시 transport 갱신.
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
        // 페이지에 원래 없는 필드(`staticFields`)는 따지지 않는다 (ADR-111).
        const expectedFields = ['singleRide', 'monthlyPass'].filter((f) => !config.staticFields?.includes(f));
        if (expectedFields.some((f) => !parsed[f])) {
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

    // 값 변동이 없어도 택시 근거 문서의 구 이름이 남아 있으면 한 번은 써서 이름을 이전한다 (ADR-070).
    const needsSourceRename = config.taxiSource ? hasLegacySourceName(oldData?.sources, config.taxiSource) : false;

    if (!opts.dryRun && (hasChanges || needsSourceRename)) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = { ...base, transport: { ...base.transport, ...newTransport } };

      try {
        const agencySource = { category: 'transport', name: config.agency, url: config.fareUrl };
        await writeCity(cityId, updatedData, config.taxiSource ? [agencySource, config.taxiSource] : agencySource);
        updatedCities.push(cityId);
      } catch (err) {
        errors.push({
          cityId,
          reason: `Write failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
        });
      }
    } else if (hasChanges || needsSourceRename) {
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
