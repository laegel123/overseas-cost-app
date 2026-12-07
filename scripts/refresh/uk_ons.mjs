/**
 * scripts/refresh/uk_ons.mjs
 *
 * UK ONS (Office for National Statistics) → 런던 rent + food 갱신.
 *
 * - rent (ADR-092): ONS Price Index of Private Rents (PIPR) 월간 xlsx 의 런던 지역(E12000007) 최신 월
 *   "Rental price one bed"·"Rental price two bed" (£/월, 신규·기존 임대차 전체의 평균 월세).
 *   PIPR 은 studio(원룸)를 내지 않으므로 studio·share 는 기존 값을 유지한다.
 *   경로: api.beta.ons.gov.uk/v1/data (데이터셋 목록 → 최신 판) → www.ons.gov.uk/file (xlsx).
 * - food: `ONS_CPI_SERIES` 는 미해결 — 아래 상수 주석 참고. 조회는 실패하고 값은 정적 fallback 이다.
 */

import { inflateRawSync } from 'node:zlib';

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

// 폐기된 v0 API — 2024-11-25 퇴역, 모든 경로가 404 (ADR-092). food 조회만 아직 이 주소를 쓴다.
const ONS_API_BASE = 'https://api.ons.gov.uk';
const ONS_V1_DATA_URL = 'https://api.beta.ons.gov.uk/v1/data?uri=';
const ONS_FILE_URL = 'https://www.ons.gov.uk/file?uri=';

/** PIPR 월간 데이터셋 (Price Index of Private Rents, UK: monthly price statistics). */
export const PIPR_DATASET_URI =
  '/economy/inflationandpriceindices/datasets/priceindexofprivaterentsukmonthlypricestatistics';
/** PIPR 의 런던 지역(Greater London) GSS 코드. 같은 시트의 자치구 행(E09…)과 구분한다. */
export const PIPR_LONDON_AREA_CODE = 'E12000007';
const PIPR_COLUMNS = {
  period: 'Time period',
  areaCode: 'Area code',
  oneBed: 'Rental price one bed',
  twoBed: 'Rental price two bed',
};
// 약 18MB xlsx — 기본 30s 보다 여유를 둔다.
const PIPR_FILE_TIMEOUT_MS = 120000;
// PIPR 은 매월 중순 전월 자료를 낸다 (2026-11-18 판 = 2026-10). 최신 월이 이보다 더 뒤처지면 판 순서가 바뀌어
// 옛 판을 읽었거나 갱신이 멈춘 것이다 — 옛 값으로 되돌리지 않도록 기존 월세를 유지하고 warnings (ADR-092).
export const PIPR_MAX_LAG_MONTHS = 3;

export const CITY_CONFIGS = {
  london: {
    id: 'london',
    name: { ko: '런던', en: 'London' },
    country: 'GB',
    currency: 'GBP',
    region: 'eu',
  },
};

// 미해결 (ADR-092): 이 CDID 들은 품목 가격이 아니다 — D7BT 는 CPI 전 품목 지수, D7BU 는 식품·비주류 음료
// 지수, D7BV 는 주류·담배 지수, D7BW 는 의류·신발 지수 (모두 2015=100). 주소만 고치면 지수가 파운드
// 금액으로 들어가므로 고치지 않았다. ONS 는 품목 평균가(RPI average prices)를 2025-01 에 멈췄다.
export const ONS_CPI_SERIES = {
  milk1L: 'D7BT',
  eggs12: 'D7BU',
  bread: 'D7BV',
  chicken1kg: 'D7BW',
};

export const STATIC_GROCERIES = {
  rice1kg: 2.20,
  onion1kg: 1.50,
  apple1kg: 2.80,
  ramen: 1.20,
};

export const STATIC_FOOD = {
  restaurantMeal: 15.00,
  cafe: 4.00,
};

export const SOURCE_RENT = {
  category: 'rent',
  name: 'ONS Price Index of Private Rents (1·2베드 평균 월세 · studio·share 는 정적 추정치)',
  url: `https://www.ons.gov.uk${PIPR_DATASET_URI}`,
  legacyNames: ['ONS Private Rental Market Statistics'],
};

export const SOURCE_FOOD = {
  category: 'food',
  name: 'ONS Consumer Price Inflation + static estimates',
  url: 'https://www.ons.gov.uk/economy/inflationandpriceindices',
};

/**
 * ONS API 응답 파싱. 최신 observation value 추출.
 * @param {unknown} data
 * @returns {number | null}
 */
export function parseOnsValue(data) {
  if (!data || typeof data !== 'object') return null;

  const observations = data.observations;
  if (!Array.isArray(observations) || observations.length === 0) return null;

  const latest = observations[observations.length - 1];
  const value = parseFloat(latest?.observation);
  if (Number.isFinite(value) && value > 0) {
    return value;
  }
  return null;
}

/**
 * ONS 시리즈 데이터 fetch.
 * @param {string} seriesId
 * @returns {Promise<number | null>}
 */
async function fetchOnsSeries(seriesId) {
  const url = `${ONS_API_BASE}/timeseries/${seriesId}/data`;
  const response = await fetchWithRetry(url);
  const data = await response.json();
  return parseOnsValue(data);
}

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, entity) => {
    if (entity[0] !== '#') return XML_ENTITIES[entity] ?? match;
    const hex = entity[1] === 'x' || entity[1] === 'X';
    return String.fromCodePoint(parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10));
  });
}

/**
 * zip(xlsx) 중앙 디렉터리 목록. 로컬 헤더의 크기 필드는 0 일 수 있어 중앙 디렉터리 값을 쓴다.
 * @param {Buffer} buf
 * @returns {{name: string, method: number, compressedSize: number, offset: number}[]}
 */
function listZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('PIPR download is not a zip (xlsx) file');

  const entries = [];
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = buf.readUInt16LE(eocd + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('PIPR xlsx has a corrupt zip central directory');
    const nameLength = buf.readUInt16LE(p + 28);
    entries.push({
      name: buf.toString('utf8', p + 46, p + 46 + nameLength),
      method: buf.readUInt16LE(p + 10),
      compressedSize: buf.readUInt32LE(p + 20),
      offset: buf.readUInt32LE(p + 42),
    });
    p += 46 + nameLength + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return entries;
}

/**
 * @param {Buffer} buf
 * @param {{name: string, method: number, compressedSize: number, offset: number}} entry
 * @returns {string}
 */
function readZipText(buf, entry) {
  const p = entry.offset;
  if (buf.readUInt32LE(p) !== 0x04034b50) throw new Error(`PIPR xlsx has a corrupt zip entry: ${entry.name}`);
  const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const data = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data.toString('utf8');
  if (entry.method === 8) return inflateRawSync(data).toString('utf8');
  throw new Error(`PIPR xlsx uses unsupported zip compression ${entry.method}: ${entry.name}`);
}

/**
 * 한 행의 셀 값 (열 문자 → 문자열). 공유 문자열(t="s")은 풀어 쓴다.
 * @param {string} rowXml
 * @param {string[]} strings
 * @returns {Record<string, string>}
 */
function parseRowCells(rowXml, strings) {
  const cells = {};
  for (const [, attrs, inner = ''] of rowXml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const column = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
    if (!column) continue;
    const type = /\bt="(\w+)"/.exec(attrs)?.[1];
    if (type === 'inlineStr') {
      cells[column] = decodeXml([...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
      continue;
    }
    const value = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
    if (value === undefined) continue;
    cells[column] = type === 's' ? (strings[Number(value)] ?? '') : decodeXml(value);
  }
  return cells;
}

function toMonthlyPrice(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * PIPR 표 시트에서 런던 지역 최신 월의 1·2베드 월세. 머리글이 없는 시트(표지·주석)는 null.
 * @param {string} xml
 * @param {string[]} strings
 * @returns {{period: string, oneBed: number | null, twoBed: number | null} | null}
 */
function findPiprLondonLatest(xml, strings) {
  let columns = null;
  let latest = null;
  for (const [, rowXml] of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = parseRowCells(rowXml, strings);
    if (!columns) {
      const columnByHeader = new Map(Object.entries(cells).map(([column, text]) => [text, column]));
      if (Object.values(PIPR_COLUMNS).every((header) => columnByHeader.has(header))) {
        columns = Object.fromEntries(
          Object.entries(PIPR_COLUMNS).map(([key, header]) => [key, columnByHeader.get(header)]),
        );
      }
      continue;
    }
    if (cells[columns.areaCode] !== PIPR_LONDON_AREA_CODE) continue;
    const serial = Number(cells[columns.period]);
    if (Number.isFinite(serial) && (latest === null || serial > latest.serial)) {
      latest = { serial, oneBed: cells[columns.oneBed], twoBed: cells[columns.twoBed] };
    }
  }
  if (!columns) return null;
  if (!latest) throw new Error(`PIPR table has no London (${PIPR_LONDON_AREA_CODE}) row`);
  // Time period 는 엑셀 날짜 일련번호 (1899-12-30 기준 일수), 매월 1일.
  const period = new Date(Date.UTC(1899, 11, 30) + latest.serial * 86400000).toISOString().slice(0, 7);
  return { period, oneBed: toMonthlyPrice(latest.oneBed), twoBed: toMonthlyPrice(latest.twoBed) };
}

/**
 * PIPR 월간 xlsx → 런던 지역(E12000007) 최신 월의 1베드·2베드 평균 월세 (£, 정수).
 * 값이 `[x]` (미제공) 이면 그 항목은 null.
 * @param {Buffer} xlsx
 * @returns {{period: string, oneBed: number | null, twoBed: number | null}}
 */
export function parsePiprLondonRent(xlsx) {
  const entries = listZipEntries(xlsx);
  const sharedStrings = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const strings = sharedStrings
    ? [...readZipText(xlsx, sharedStrings).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, si]) =>
        decodeXml([...si.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('')),
      )
    : [];
  for (const sheet of entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name))) {
    const result = findPiprLondonLatest(readZipText(xlsx, sheet), strings);
    if (result) return result;
  }
  throw new Error(`PIPR xlsx has no table with headers: ${Object.values(PIPR_COLUMNS).join(', ')}`);
}

/**
 * `YYYY-MM` 이 `now` 의 달보다 몇 개월 앞인지.
 * @param {string} period
 * @param {Date} now
 * @returns {number}
 */
function monthsBehind(period, now) {
  const [year, month] = period.split('-').map(Number);
  return now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 - (year * 12 + month);
}

/**
 * PIPR 최신 판의 xlsx 를 받아 런던 월세를 읽는다.
 * @returns {Promise<{period: string, oneBed: number | null, twoBed: number | null}>}
 */
async function fetchPiprLondonRent() {
  const landing = await (await fetchWithRetry(`${ONS_V1_DATA_URL}${PIPR_DATASET_URI}`)).json();
  // 판(edition)은 최신순으로 나열된다 (2026-12-07 확인: 18november2026, 21october2026, …).
  const editionUri = landing?.datasets?.[0]?.uri;
  if (typeof editionUri !== 'string') throw new Error('PIPR dataset lists no edition');

  const edition = await (await fetchWithRetry(`${ONS_V1_DATA_URL}${editionUri}`)).json();
  const file = (edition?.downloads ?? []).map((d) => d?.file).find((f) => typeof f === 'string' && f.endsWith('.xlsx'));
  if (!file) throw new Error(`PIPR edition has no xlsx download: ${editionUri}`);

  const response = await fetchWithRetry(`${ONS_FILE_URL}${editionUri}/${file}`, { timeoutMs: PIPR_FILE_TIMEOUT_MS });
  return parsePiprLondonRent(Buffer.from(await response.arrayBuffer()));
}

/**
 * ONS rent 데이터 → rent 객체 매핑.
 * @param {Map<string, number | null>} onsData
 * @returns {{share: number | null, studio: number | null, oneBed: number | null, twoBed: number | null}}
 */
export function mapToRent(onsData) {
  const studio = onsData.get('studio') ?? null;
  const oneBed = onsData.get('oneBed') ?? null;
  const twoBed = onsData.get('twoBed') ?? null;

  const share = studio !== null ? Math.round(studio * 0.65) : null;

  return { share, studio, oneBed, twoBed };
}

/**
 * ONS CPI 데이터 → groceries 매핑.
 * @param {Map<string, number | null>} cpiData
 * @returns {{milk1L: number, eggs12: number, rice1kg: number, chicken1kg: number, bread: number, onion1kg: number, apple1kg: number, ramen: number}}
 */
export function mapToGroceries(cpiData) {
  return {
    milk1L: cpiData.get('milk1L') ?? 1.50,
    eggs12: cpiData.get('eggs12') ?? 3.50,
    bread: cpiData.get('bread') ?? 1.40,
    chicken1kg: cpiData.get('chicken1kg') ?? 6.00,
    rice1kg: STATIC_GROCERIES.rice1kg,
    onion1kg: STATIC_GROCERIES.onion1kg,
    apple1kg: STATIC_GROCERIES.apple1kg,
    ramen: STATIC_GROCERIES.ramen,
  };
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * ONS → 런던 rent + food 갱신.
 * @param {{dryRun?: boolean, cities?: string[], useStatic?: boolean, now?: Date}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const changes = [];
  const fields = [];
  const updatedCities = [];

  const targetCities = opts.cities ?? Object.keys(CITY_CONFIGS);

  const rentData = new Map();
  const cpiData = new Map();

  if (!opts.useStatic) {
    try {
      const pipr = await fetchPiprLondonRent();
      const lag = monthsBehind(pipr.period, opts.now ?? new Date());
      if (lag > PIPR_MAX_LAG_MONTHS) {
        warnings.push({
          cityId: 'london',
          reason: `ONS PIPR latest month ${pipr.period} is ${lag} months old (max ${PIPR_MAX_LAG_MONTHS}) — rent not updated`,
        });
      } else {
        for (const field of ['oneBed', 'twoBed']) {
          if (pipr[field] !== null) {
            rentData.set(field, pipr[field]);
          } else {
            warnings.push({ cityId: 'london', reason: `ONS rent response has no usable value for ${field} (PIPR ${pipr.period})` });
          }
        }
      }
    } catch (err) {
      warnings.push({
        cityId: 'london',
        reason: `ONS rent fetch failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
      });
    }

    for (const [field, seriesId] of Object.entries(ONS_CPI_SERIES)) {
      try {
        const value = await fetchOnsSeries(seriesId);
        if (value !== null) {
          cpiData.set(field, value);
        }
      } catch (err) {
        warnings.push({
          cityId: 'london',
          reason: `ONS CPI fetch failed for ${field}: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
        });
      }
    }
  }

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    const mappedRent = mapToRent(rentData);
    const newGroceries = mapToGroceries(cpiData);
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
    // ONS 조회 실패·부재 필드(null) 가 기존 월세를 지우면 안 된다 — 2026-11-08 런던 4개 값 소실 회귀.
    const newRent = {
      share: mappedRent.share ?? oldRent.share ?? null,
      studio: mappedRent.studio ?? oldRent.studio ?? null,
      oneBed: mappedRent.oneBed ?? oldRent.oneBed ?? null,
      twoBed: mappedRent.twoBed ?? oldRent.twoBed ?? null,
    };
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
    source: 'uk_ons',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
