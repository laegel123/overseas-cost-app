/**
 * scripts/refresh/uk_ons.mjs
 *
 * UK ONS (Office for National Statistics) → 런던 rent·식재료 갱신 + 정적 추정치 외식.
 *
 * - rent (ADR-092): ONS Price Index of Private Rents (PIPR) 월간 xlsx 의 런던 지역(E12000007) 최신 월
 *   "Rental price one bed"·"Rental price two bed" (£/월, 신규·기존 임대차 전체의 평균 월세).
 *   PIPR 은 studio(원룸)를 내지 않으므로 studio·share 는 기존 값을 유지한다.
 *   경로: api.beta.ons.gov.uk/v1/data (데이터셋 목록 → 최신 판) → www.ons.gov.uk/file (xlsx).
 * - food.groceries (ADR-094): ONS Shopping Prices Comparison Tool 의 품목 평균가 xlsx 최신 월 →
 *   ONS_GROCERY_ITEMS 6개 품목을 앱 단위로 환산. 런던이 아니라 영국 전체 평균이다. 쌀·라면은 정적 추정치.
 * - food.restaurantMeal·cafe (ADR-093): 조회하지 않는 정적 추정치.
 * 월세와 식재료는 따로 조회한다 — 한쪽이 실패해도 다른 쪽은 갱신한다.
 */

import { inflateRawSync } from 'node:zlib';

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage, hasLegacySourceName } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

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

/** ONS Shopping Prices Comparison Tool 의 내려받기 파일 — ONS 공식 GitHub 조직이 매월 중순 같은 주소에 덮어쓴다. */
const AVERAGE_PRICE_FILE_URL = 'https://github.com/onsdigital/cpi-items-actions/raw/main/datadownload.xlsx';
const AVERAGE_PRICE_COLUMNS = {
  date: 'INDEX_DATE',
  item: 'ID_DESC',
  weightSize: 'WEIGHT_SIZE',
  price: 'AVERAGE_PRICE',
};
// PIPR 과 같은 날 전월 자료가 나온다 (2026-11-18 갱신 = 2026-10). 더 뒤처지면 갱신이 멈춘 것이다.
export const AVERAGE_PRICE_MAX_LAG_MONTHS = 3;

/**
 * 앱 필드 → ONS 품목(ID_DESC). 품목은 DATA.md §11.3 기준으로 골랐다 (ADR-094).
 * 값 = 평균가 ÷ weightSize 의 수량 × targetQty (같은 단위: ml·g·개). 파일의 WEIGHT_SIZE 가 weightSize 와 다르면 쓰지 않는다.
 * 쌀(바스마티·자스민뿐)과 라면(파스타와 섞인 즉석면뿐)은 기준에 맞는 품목이 없어 정적 추정치로 둔다.
 *
 * @type {Record<string, {item: string, weightSize: string, targetQty: number}>}
 */
export const ONS_GROCERY_ITEMS = {
  milk1L: { item: "Milk - cow's (whole, fresh)", weightSize: '2272 ml', targetQty: 1000 },
  eggs12: { item: 'Eggs - free-range', weightSize: '12 pack', targetQty: 12 },
  chicken1kg: { item: 'Chicken - fillet or steak', weightSize: '1000 g', targetQty: 1000 },
  // 기준은 400~600g 1봉 — 가운데인 500g 으로 환산한다.
  bread: { item: 'Bread - sliced white', weightSize: '800 g', targetQty: 500 },
  onion1kg: { item: 'Onions', weightSize: '1000 g', targetQty: 1000 },
  apple1kg: { item: 'Apples - not cooking', weightSize: '1000 g', targetQty: 1000 },
};

export const CITY_CONFIGS = {
  london: {
    id: 'london',
    name: { ko: '런던', en: 'London' },
    country: 'GB',
    currency: 'GBP',
    region: 'eu',
  },
};

// 쌀·라면은 항상 이 값. 나머지는 도시 파일이 없는데 ONS 값도 없을 때만 쓴다.
export const STATIC_GROCERIES = {
  milk1L: 1.50,
  eggs12: 3.50,
  rice1kg: 2.20,
  chicken1kg: 6.00,
  bread: 1.40,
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

// ONS 평균가를 아직 한 번도 받지 못한 데이터의 출처 — 이름·URL 에 ONS 를 쓰지 않는다 (ADR-093).
export const SOURCE_FOOD_STATIC = {
  category: 'food',
  name: '런던 식재료·외식 물가 (정적 추정치)',
  url: 'https://www.london.gov.uk/',
  legacyNames: ['ONS Consumer Price Inflation + static estimates'],
};

export const SOURCE_FOOD = {
  category: 'food',
  name: 'ONS Shopping Prices Comparison Tool (영국 전체 평균 · 쌀·라면·외식·카페는 정적 추정치)',
  url: 'https://www.ons.gov.uk/economy/inflationandpriceindices/articles/shoppingpricescomparisontool/2023-05-03',
  legacyNames: [...SOURCE_FOOD_STATIC.legacyNames, SOURCE_FOOD_STATIC.name],
};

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
  if (eocd < 0) throw new Error('download is not a zip (xlsx) file');

  const entries = [];
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = buf.readUInt16LE(eocd + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('xlsx has a corrupt zip central directory');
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
  if (buf.readUInt32LE(p) !== 0x04034b50) throw new Error(`xlsx has a corrupt zip entry: ${entry.name}`);
  const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const data = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data.toString('utf8');
  if (entry.method === 8) return inflateRawSync(data).toString('utf8');
  throw new Error(`xlsx uses unsupported zip compression ${entry.method}: ${entry.name}`);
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

/**
 * 머리글(columns 의 값)을 모두 가진 첫 시트의 데이터 행. 머리글이 없는 시트(표지·주석)는 건너뛴다.
 * @param {Buffer} xlsx
 * @param {Record<string, string>} columns 결과 키 → 머리글 이름
 * @returns {Generator<Record<string, string | undefined>>}
 */
function* readXlsxTable(xlsx, columns) {
  const entries = listZipEntries(xlsx);
  const sharedStrings = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const strings = sharedStrings
    ? [...readZipText(xlsx, sharedStrings).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, si]) =>
        decodeXml([...si.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('')),
      )
    : [];
  for (const sheet of entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name))) {
    let columnByKey = null;
    for (const [, rowXml] of readZipText(xlsx, sheet).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = parseRowCells(rowXml, strings);
      if (columnByKey) {
        yield Object.fromEntries(columnByKey.map(([key, column]) => [key, cells[column]]));
        continue;
      }
      const columnByHeader = new Map(Object.entries(cells).map(([column, text]) => [text, column]));
      if (Object.values(columns).every((header) => columnByHeader.has(header))) {
        columnByKey = Object.entries(columns).map(([key, header]) => [key, columnByHeader.get(header)]);
      }
    }
    if (columnByKey) return;
  }
  throw new Error(`xlsx has no table with headers: ${Object.values(columns).join(', ')}`);
}

function toPrice(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * PIPR 월간 xlsx → 런던 지역(E12000007) 최신 월의 1베드·2베드 평균 월세 (£, 정수).
 * 값이 `[x]` (미제공) 이면 그 항목은 null.
 * @param {Buffer} xlsx
 * @returns {{period: string, oneBed: number | null, twoBed: number | null}}
 */
export function parsePiprLondonRent(xlsx) {
  let latest = null;
  for (const row of readXlsxTable(xlsx, PIPR_COLUMNS)) {
    if (row.areaCode !== PIPR_LONDON_AREA_CODE) continue;
    const serial = Number(row.period);
    if (Number.isFinite(serial) && (latest === null || serial > latest.serial)) {
      latest = { serial, oneBed: row.oneBed, twoBed: row.twoBed };
    }
  }
  if (!latest) throw new Error(`PIPR table has no London (${PIPR_LONDON_AREA_CODE}) row`);
  // Time period 는 엑셀 날짜 일련번호 (1899-12-30 기준 일수), 매월 1일.
  const period = new Date(Date.UTC(1899, 11, 30) + latest.serial * 86400000).toISOString().slice(0, 7);
  return { period, oneBed: toPrice(latest.oneBed), twoBed: toPrice(latest.twoBed) };
}

/**
 * 품목 평균가 xlsx → 최신 월의 ONS_GROCERY_ITEMS 값 (£, 앱 단위로 환산, 소수 둘째 자리).
 * 최신 월에 품목이나 평균가(`-`)가 없거나 용량이 예상과 다르면 그 필드는 prices 에서 빠지고 이유가 problems 에 남는다.
 * @param {Buffer} xlsx
 * @returns {{period: string, prices: Record<string, number>, problems: string[]}}
 */
export function parseOnsGroceries(xlsx) {
  let latestDate = '';
  let latestRows = new Map();
  for (const row of readXlsxTable(xlsx, AVERAGE_PRICE_COLUMNS)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date ?? '') || row.date < latestDate) continue;
    if (row.date > latestDate) {
      latestDate = row.date;
      latestRows = new Map();
    }
    latestRows.set(row.item, row);
  }
  if (!latestDate) throw new Error(`average price table has no row with a ${AVERAGE_PRICE_COLUMNS.date} date`);

  const period = latestDate.slice(0, 7);
  const prices = {};
  const problems = [];
  for (const [field, { item, weightSize, targetQty }] of Object.entries(ONS_GROCERY_ITEMS)) {
    const row = latestRows.get(item);
    const price = toPrice(row?.price);
    if (price === null) {
      problems.push(`${field}: no average price for "${item}" in ${period}`);
    } else if (row.weightSize !== weightSize) {
      problems.push(`${field}: "${item}" is priced per "${row.weightSize}" in ${period}, expected "${weightSize}"`);
    } else {
      prices[field] = Math.round((price / parseFloat(row.weightSize)) * targetQty * 100) / 100;
    }
  }
  return { period, prices, problems };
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
 * 품목 평균가 파일을 받아 식재료 값을 읽는다.
 * @returns {Promise<{period: string, prices: Record<string, number>, problems: string[]}>}
 */
async function fetchOnsGroceries() {
  const response = await fetchWithRetry(AVERAGE_PRICE_FILE_URL);
  return parseOnsGroceries(Buffer.from(await response.arrayBuffer()));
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
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * ONS → 런던 rent·식재료 갱신 + 정적 추정치 외식.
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
  let onsGroceries = {};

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

    try {
      const { period, prices, problems } = await fetchOnsGroceries();
      const lag = monthsBehind(period, opts.now ?? new Date());
      if (lag > AVERAGE_PRICE_MAX_LAG_MONTHS) {
        warnings.push({
          cityId: 'london',
          reason: `ONS average prices latest month ${period} is ${lag} months old (max ${AVERAGE_PRICE_MAX_LAG_MONTHS}) — groceries not updated`,
        });
      } else {
        onsGroceries = prices;
        for (const problem of problems) {
          warnings.push({ cityId: 'london', reason: `ONS average price not used — ${problem}` });
        }
      }
    } catch (err) {
      warnings.push({
        cityId: 'london',
        reason: `ONS grocery price fetch failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
      });
    }
  }

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    const mappedRent = mapToRent(rentData);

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
    // ONS 품목은 이번에 받지 못하면 기존 값을 유지한다 — 앞서 받은 ONS 값을 정적 추정치로 되돌리지 않는다 (ADR-094).
    const newGroceries = Object.fromEntries(
      Object.entries(STATIC_GROCERIES).map(([field, staticVal]) => [
        field,
        field in ONS_GROCERY_ITEMS ? (onsGroceries[field] ?? oldGroceries[field] ?? staticVal) : staticVal,
      ]),
    );
    const newFood = {
      restaurantMeal: STATIC_FOOD.restaurantMeal,
      cafe: STATIC_FOOD.cafe,
      groceries: newGroceries,
    };
    let rentChanged = false;
    let foodChanged = false;

    for (const field of ['share', 'studio', 'oneBed', 'twoBed']) {
      const oldVal = oldRent[field] ?? null;
      const newVal = newRent[field];

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `rent.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        rentChanged = true;
      }
    }

    for (const field of ['restaurantMeal', 'cafe']) {
      const oldVal = oldFood[field] ?? null;
      const newVal = newFood[field];

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `food.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        foodChanged = true;
      }
    }

    for (const [field, newVal] of Object.entries(newGroceries)) {
      const oldVal = oldGroceries[field] ?? null;

      if (oldVal !== newVal) {
        fields.push(field);
        const pctChange = computePctChange(oldVal, newVal);
        changes.push({ cityId, field: `food.groceries.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
        foodChanged = true;
      }
    }

    // ONS 이름은 ONS 값을 받은 뒤에만 쓴다 — 이번에 받았거나, 앞선 실행이 받아 이미 그 이름이 있을 때 (ADR-094).
    const hasOnsGroceries =
      Object.keys(onsGroceries).length > 0 || (oldData?.sources ?? []).some((s) => s.name === SOURCE_FOOD.name);
    const foodSource = hasOnsGroceries ? SOURCE_FOOD : SOURCE_FOOD_STATIC;

    // 바뀐 쪽 출처만 쓴다 — 월세 갱신이 식품 출처의 accessedAt 을 오늘로 바꾸거나, PIPR 조회가 실패한 실행이
    // 월세 출처를 PIPR 로 바꾸면 안 된다 (ADR-093). 식품은 값이 그대로여도 구 출처명이 남아 있으면 한 번 쓴다 (ADR-070).
    const sources = [];
    if (rentChanged) sources.push(SOURCE_RENT);
    if (foodChanged || hasLegacySourceName(oldData?.sources, foodSource)) sources.push(foodSource);

    if (!opts.dryRun && sources.length > 0) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = {
        ...base,
        rent: newRent,
        food: newFood,
      };

      try {
        await writeCity(cityId, updatedData, sources);
        updatedCities.push(cityId);
      } catch (err) {
        errors.push({
          cityId,
          reason: `Write failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
        });
      }
    } else if (sources.length > 0) {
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
