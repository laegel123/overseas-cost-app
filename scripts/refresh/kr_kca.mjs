/**
 * scripts/refresh/kr_kca.mjs
 *
 * 한국소비자원 참가격 → seoul.food.groceries 갱신.
 *
 * API: 공공데이터포털 「한국소비자원_생필품 가격 정보_GW」 https://www.data.go.kr/data/15158701/openapi.do
 *   `https://apis.data.go.kr/B551919/ProductPriceInfoService` — 응답은 XML 인데 content-type 은
 *   `text/html` 로 온다. 정상 여부는 본문의 `resultCode` (`00`) 로 판정한다.
 * 공공데이터포털 키 필요: KR_DATA_API_KEY (활용신청 자동승인)
 *
 * 방법 (ADR-090): 필드별 대표 상품(PRODUCTS)의 최근 조사일(매주 금요일) 판매가 중 서울 대형마트 것만 모아
 * (판매가 ÷ 용량) 메디안 × 기준 용량. 갱신하지 않는 필드 (기존 값 유지):
 *   - apple1kg — 참가격 상품 목록에 신선 과일이 없다.
 *   - eggs12·chicken1kg — 참가격에 CJ 1등급 브랜드란, 토종닭·동물복지 백숙만 있어 대표성이 없다 (2026-12-01 결정).
 */

import { fetchWithRetry, readCity, writeCity, createMissingApiKeyError, redactErrorMessage} from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const API_BASE = 'https://apis.data.go.kr/B551919/ProductPriceInfoService';

export const SOURCE = {
  category: 'food',
  name: '한국소비자원 참가격',
  url: 'https://www.price.go.kr/',
};

// 기준정보 조회(getStandardInfoSvc.do) 코드 — classCode=AR 의 '서울특별시', classCode=BU 의 '대형마트'.
// 판매점의 entpAreaCode 는 시·도 단위다 (구 단위는 areaDetailCode). 2026-11 주소가 서울인 154곳 모두 이 값.
export const SEOUL_AREA_CODE = '020100000';
export const LARGE_MART_TYPE_CODE = 'LM';

// 조사일 자료는 약 1주 뒤에 공개된다 (2026-11-20 조사분 입력 2026-11-27). 가장 최근 금요일부터 거슬러 찾는다.
export const MAX_WEEKS_BACK = 4;

// 잘린 응답의 최대 요청 횟수 (첫 요청 포함) 와 다시 요청하기 전 대기.
export const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

/**
 * 필드별 대표 상품 — 상품정보 조회(getProductInfoSvc.do) 의 goodId 와 상품 1개의 용량(qty).
 * qty 와 targetQty 는 필드마다 같은 단위다 (ml·개·g·봉). 값 = (판매가 ÷ qty) 의 메디안 × targetQty.
 * 2026-11 상품 목록 기준 (ADR-090). 상품이 단종되면 그 상품만 빠지고, 필드가 통째로 비면 errors/warnings 로 드러난다.
 *
 * @type {Record<string, {targetQty: number, goods: Array<{id: string, qty: number}>}>}
 */
export const PRODUCTS = {
  // 우유 소분류(030203005) 중 4개 브랜드 일반 흰우유
  milk1L: {
    targetQty: 1000,
    goods: [
      { id: '224', qty: 1000 }, // 서울우유 흰우유(1L)
      { id: '1258', qty: 900 }, // 매일우유 오리지널(900ml)
      { id: '1388', qty: 900 }, // 남양유업 맛있는우유GT(900ml)
      { id: '1389', qty: 900 }, // 파스퇴르우유 후레쉬(900ml)
    ],
  },
  // 쌀(백미) 소분류(030205015) 전체
  rice1kg: {
    targetQty: 1000,
    goods: [
      { id: '1785', qty: 10000 }, // 햇살드리 수향미(10kg)
      { id: '1782', qty: 4000 }, // 임금님표 이천쌀(4kg)
      { id: '1783', qty: 4000 }, // 대왕님표 여주 진상미(4kg)
      { id: '1784', qty: 10000 }, // 김천 금물쌀(10kg)
      { id: '1739', qty: 10000 }, // 당찬진미 특등급(10kg)
      { id: '1569', qty: 10000 }, // 대왕님표 여주 진상미(10kg)
      { id: '1568', qty: 10000 }, // 임금님표 이천쌀 특등급(10kg)
      { id: '1570', qty: 10000 }, // 바른고을 의성진쌀(10kg)
      { id: '1571', qty: 10000 }, // 당진 해나루쌀 특등급(10kg)
      { id: '1572', qty: 10000 }, // 철원 오대쌀(10kg)
    ],
  },
  // 빵 소분류(030201001) 중 식빵 — 1봉 가격
  bread: {
    targetQty: 1,
    goods: [
      { id: '1341', qty: 1 }, // 탕종숙식빵(420g)
      { id: '1603', qty: 1 }, // 촉촉한 우유식빵(330g)
    ],
  },
  // 양파 소분류(030102002) — 상품 용량이 '1망' 이라 상품명의 1.5kg 을 쓴다
  onion1kg: {
    targetQty: 1000,
    goods: [{ id: '295', qty: 1500 }], // 양파(껍질 있는 망포장, 1.5kg)
  },
  // 라면 소분류(030201011) 중 신라면
  ramen: {
    targetQty: 1,
    goods: [{ id: '553', qty: 5 }], // 신라면(5개입)
  },
};

export const REQUIRED_FIELDS = ['milk1L', 'rice1kg', 'bread'];

/**
 * XML 에서 `<tag>…</tag>` 레코드를 {자식 태그: 텍스트} 객체 배열로 파싱.
 * @param {string} xml
 * @param {string} tag
 * @returns {Array<Record<string, string>>}
 */
export function parseRecords(xml, tag) {
  const escaped = tag.replace(/\./g, '\\.');
  const recordRegex = new RegExp(`<${escaped}>([\\s\\S]*?)</${escaped}>`, 'g');
  const records = [];
  for (const match of xml.matchAll(recordRegex)) {
    const record = {};
    for (const field of match[1].matchAll(/<(\w+)>([^<]*)<\/\1>/g)) {
      record[field[1]] = field[2].trim();
    }
    records.push(record);
  }
  return records;
}

/**
 * 응답 코드 추출. 정상 = `00`. 오류 예: `01` 올바른 조사일자가 아닙니다, `02` classCode 값이 정확하지 않습니다.
 * @param {string} xml
 * @returns {{code: string | null, msg: string}}
 */
export function parseResultCode(xml) {
  const code = /<resultCode>(\w+)<\/resultCode>/.exec(xml)?.[1] ?? null;
  const msg = /<resultMsg>([^<]*)<\/resultMsg>/.exec(xml)?.[1] ?? '';
  return { code, msg };
}

/**
 * now 이전(당일 포함) 금요일부터 1주씩 거슬러 count 개의 조사일 (YYYYMMDD, UTC 기준).
 * @param {Date} now
 * @param {number} count
 * @returns {string[]}
 */
export function recentFridays(now, count) {
  const daysSinceFriday = (now.getUTCDay() - 5 + 7) % 7;
  const days = [];
  for (let week = 0; week < count; week++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceFriday - week * 7));
    days.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`);
  }
  return days;
}

/**
 * 메디안.
 * @param {number[]} values
 * @returns {number | null}
 */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * 판매점 목록에서 서울 대형마트 entpId 집합.
 * @param {string} xml getStoreInfoSvc.do 응답
 * @returns {Set<string>}
 */
export function parseSeoulMartIds(xml) {
  const ids = new Set();
  for (const store of parseRecords(xml, 'iros.openapi.service.vo.entpInfoVO')) {
    if (store.entpAreaCode === SEOUL_AREA_CODE && store.entpTypeCode === LARGE_MART_TYPE_CODE && store.entpId) {
      ids.add(store.entpId);
    }
  }
  return ids;
}

/**
 * 상품 가격 응답에서 지정 판매점의 판매가만 추출.
 * @param {string} xml getProductPriceInfoSvc 응답
 * @param {Set<string>} storeIds
 * @returns {number[]}
 */
export function parseStorePrices(xml, storeIds) {
  const prices = [];
  for (const row of parseRecords(xml, 'iros.openapi.service.vo.goodPriceVO')) {
    const price = Number(row.goodPrice);
    if (storeIds.has(row.entpId) && Number.isFinite(price) && price > 0) prices.push(price);
  }
  return prices;
}

/**
 * 상품별 서울 대형마트 판매가 → 필드별 값.
 * @param {Map<string, number[]>} pricesByGood goodId → 판매가 배열
 * @returns {Record<string, number>} 판매가가 하나도 없는 필드는 빠진다
 */
export function computeGroceries(pricesByGood) {
  const values = {};
  for (const [field, { targetQty, goods }] of Object.entries(PRODUCTS)) {
    const unitPrices = goods.flatMap(({ id, qty }) => (pricesByGood.get(id) ?? []).map((p) => p / qty));
    const m = median(unitPrices);
    if (m !== null) values[field] = Math.round(m * targetQty);
  }
  return values;
}

/**
 * XML 요청 1건. resultCode 가 `00` 이 아니면 throw (본문의 코드·메시지 포함).
 *
 * resultCode 는 본문 맨 끝에 온다 — 없으면 잘린 응답이라 다시 요청한다. HTTP 200 + 정상 종료로 잘려 오면
 * (run 46577034648) 본문 읽기도 오류 없이 끝나므로 fetchWithRetry 의 재시도에 걸리지 않는다 (ADR-090).
 * @param {string} url
 * @returns {Promise<string>}
 */
async function fetchXml(url) {
  let failure;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    const response = await fetchWithRetry(url, { timeoutMs: 20000 });
    let xml;
    try {
      xml = await response.text();
    } catch (err) {
      failure = `Response body read failed: ${err?.message ?? 'unknown'}`;
      continue;
    }
    const { code, msg } = parseResultCode(xml);
    if (code === '00') return xml;
    if (code !== null) throw new Error(`API error ${code}: ${msg}`);
    const excerpt = xml.length > 400 ? `${xml.slice(0, 200)} … ${xml.slice(-200)}` : xml;
    failure = `Unexpected response (no resultCode, ${xml.length} chars): ${excerpt}`;
  }
  throw new Error(`${failure} (${MAX_ATTEMPTS} attempts)`);
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * 한국소비자원 참가격 → seoul.food.groceries 갱신.
 * @param {{dryRun?: boolean, now?: Date}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const apiKey = process.env.KR_DATA_API_KEY;
  if (!apiKey) {
    throw createMissingApiKeyError(
      'KR_DATA_API_KEY is required. Register at https://www.data.go.kr',
    );
  }

  const errors = [];
  const warnings = [];
  const fail = (reason) => {
    errors.push({ cityId: 'seoul', reason });
    return { source: 'kr_kca', cities: [], fields: [], changes: [], errors, warnings };
  };
  const query = (params) => new URLSearchParams({ serviceKey: apiKey, ...params }).toString();
  // 오퍼레이션 이름은 공식 명세 그대로 — 판매점·상품·기준정보는 `.do` 가 붙고 가격 조회만 붙지 않는다.
  const priceUrl = (goodId, day) => `${API_BASE}/getProductPriceInfoSvc?${query({ goodInspectDay: day, goodId })}`;

  let martIds;
  try {
    martIds = parseSeoulMartIds(await fetchXml(`${API_BASE}/getStoreInfoSvc.do?${query({})}`));
  } catch (err) {
    return fail(`Store list fetch failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`);
  }
  if (martIds.size === 0) {
    return fail(`No Seoul large-mart stores (entpAreaCode ${SEOUL_AREA_CODE}, entpTypeCode ${LARGE_MART_TYPE_CODE})`);
  }

  // 필드별 첫 상품을 차례로 시도해 서울 대형마트 판매가가 있는 가장 최근 조사일을 찾는다 — 상품 하나가
  // 단종돼도 조사일을 못 찾는 일이 없도록. 공개 전 조사일은 resultCode 00 + 빈 결과로 온다 (01 은 날짜
  // 형식 오류라 거슬러 올라가지 않고 실패시킨다).
  const allGoods = Object.values(PRODUCTS).flatMap((p) => p.goods);
  const probes = Object.values(PRODUCTS).map((p) => p.goods[0]);
  const days = recentFridays(opts.now ?? new Date(), MAX_WEEKS_BACK);
  const pricesByGood = new Map();
  let surveyDay;
  let probeId;
  try {
    for (const day of days) {
      for (const probe of probes) {
        probeId = probe.id;
        const prices = parseStorePrices(await fetchXml(priceUrl(probe.id, day)), martIds);
        if (prices.length > 0) {
          surveyDay = day;
          pricesByGood.set(probe.id, prices);
          break;
        }
      }
      if (surveyDay) break;
    }
  } catch (err) {
    return fail(`Price fetch failed (goodId ${probeId}): ${redactErrorMessage(String(err?.message ?? 'unknown'))}`);
  }
  if (!surveyDay) {
    return fail(`No Seoul large-mart price for goodIds ${probes.map((p) => p.id).join(', ')} on survey days ${days.join(', ')}`);
  }

  for (const { id } of allGoods) {
    if (pricesByGood.has(id)) continue;
    try {
      pricesByGood.set(id, parseStorePrices(await fetchXml(priceUrl(id, surveyDay)), martIds));
    } catch (err) {
      // 상품 1개 실패는 그 상품만 빠진다 — 필드가 통째로 비면 아래에서 errors/warnings 로 남는다.
      warnings.push({ cityId: 'seoul', reason: `Price fetch failed for goodId ${id} (${surveyDay}): ${redactErrorMessage(String(err?.message ?? 'unknown'))}` });
    }
  }

  const newGroceries = computeGroceries(pricesByGood);

  const missingFields = Object.keys(PRODUCTS).filter((f) => !(f in newGroceries));
  for (const field of missingFields) {
    const reason = `No Seoul large-mart price for ${field} on ${surveyDay}`;
    if (REQUIRED_FIELDS.includes(field)) {
      errors.push({ cityId: 'seoul', reason: `Missing required field: ${field} — ${reason}` });
    } else {
      warnings.push({ cityId: 'seoul', reason: `${reason}, keeping existing value` });
    }
  }

  let oldData;
  try {
    oldData = await readCity('seoul');
  } catch (err) {
    if (err?.code !== 'CITY_NOT_FOUND') {
      errors.push({ cityId: 'seoul', reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ""))}` });
    } else {
      errors.push({ cityId: 'seoul', reason: 'seoul.json not found — kr_kca does not provide eggs12, chicken1kg, apple1kg, so it does not create the file' });
    }
  }

  // 기존 파일이 없으면 쓰지 않는다 — kr_kca 가 채우지 않는 eggs12·chicken1kg 가 createCitySeed 의 0
  // placeholder 로 저장되어 validate_cities 가 차단한다 (ADR-090).
  if (!oldData) {
    return { source: 'kr_kca', cities: [], fields: [], changes: [], errors, warnings };
  }

  const changes = [];
  const fields = [];
  const oldGroceries = oldData.food?.groceries ?? {};

  for (const [field, newVal] of Object.entries(newGroceries)) {
    const oldVal = oldGroceries[field] ?? null;

    if (oldVal !== newVal) {
      fields.push(field);
      const pctChange = computePctChange(oldVal, newVal);
      changes.push({ cityId: 'seoul', field: `food.groceries.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
    }
  }

  if (!opts.dryRun && changes.length > 0) {
    const baseFood = oldData.food ?? { restaurantMeal: 0, cafe: 0, groceries: {} };
    const updatedData = {
      ...oldData,
      food: { ...baseFood, groceries: { ...baseFood.groceries, ...newGroceries } },
    };

    try {
      await writeCity('seoul', updatedData, SOURCE);
    } catch (err) {
      errors.push({ cityId: 'seoul', reason: `Write failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    }
  }

  return {
    source: 'kr_kca',
    cities: changes.length > 0 ? ['seoul'] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}
