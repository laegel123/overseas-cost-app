/**
 * scripts/refresh/kr_kosis.mjs
 *
 * 통계청 KOSIS 소비자물가지수 → seoul.food.restaurantMeal, seoul.food.cafe 갱신.
 *
 * API: https://kosis.kr/openapi/
 * KOSIS 공유서비스 인증키 필요: KOSIS_API_KEY (https://kosis.kr/openapi/ 에서 발급 — 공공데이터포털 키는
 * `err 11 유효하지 않은 인증KEY` 로 거부된다, ADR-090). 응답은 JSON 인데 content-type 이 `text/html` 로
 * 오고, 오류도 200 + `{"err": "...", "errMsg": "..."}` 로 온다.
 *
 * 통계표: 품목별 소비자물가지수(품목성질별: 2025=100) `DT_1M25112` — 분류1 `C` 도시별(서울 `T11`),
 * 분류2 `I` 품목별(외식 `F01`, 커피(외식) `F01K01134`), 항목 `T` 소비자물가지수. 공식 개발 가이드상
 * `objL1`·`itmId` 는 필수이고, 여러 코드는 `+` 로 잇는다 (쉼표는 err 21). 응답 행의 품목 코드는
 * `ITM_ID`(항목 = `T`) 가 아니라 `C2` 에, 품목 이름은 `C2_NM` 에 온다 (ADR-091). 새 표 행에는 `UNIT_NM` 이 없고
 * 기준년도는 항목 이름 `ITM_NM` 끝의 `(2025＝100)` 에 온다 (2026-12-22 실제 응답, ADR-115).
 *
 * 2025=100 개편(2026-12-18)으로 2020=100 표 `DT_1J22112` 는 삭제됐고, 같은 품목 코드가 다른 품목을 가리키게 됐다
 * (`F01K01133` 은 커피(외식) → 쌀국수). 그래서 `C2_NM` 이 기대 이름과 다르면 갱신하지 않는다 (ADR-115).
 *
 * 방법: 서울 최신 월 지수 × 2025 기준 가격 ÷ 100 + 정적 보정계수(1.0) (ADR-059, ADR-115).
 */

import { fetchWithRetry, readCity, writeCity, createMissingApiKeyError, createCitySeed, redactErrorMessage} from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const API_BASE = 'https://kosis.kr/openapi/Param/statisticsParameterData.do';

// 2025=100 개편 표 (ADR-115). 2020=100 표 DT_1J22112 는 2026-12-18 삭제돼 err 21 (해당 통계표가 존재하지 않습니다).
const TABLE_ID = 'DT_1M25112';
const ORG_ID = '101';
const SEOUL_REGION_CODE = 'T11'; // objL1 — 분류 C 도시별 '서울특별시'
const CPI_ITEM_ID = 'T'; // itmId — 항목 '소비자물가지수'

/** objL2 — 분류 I 품목별. */
export const ITEM_CODES = {
  restaurantMeal: 'F01', // 외식
  cafe: 'F01K01134', // 커피(외식)
};

/** 응답 `C2_NM` 이 이 이름과 다르면 코드가 다른 품목을 가리키는 것이다 — 갱신하지 않는다 (ADR-115). */
export const ITEM_NAMES = {
  restaurantMeal: '외식',
  cafe: '커피(외식)',
};

// BASE_PRICES 는 2025 가격이라 지수 단위가 2025=100 일 때만 맞다. 응답 ITM_NM 의 기준년도는 전각 '＝' 로 온다.
export const EXPECTED_UNIT = '2025=100';

// 최신 월이 이보다 오래되면 warnings — 표 갱신이 멈췄을 수 있다. 지수는 다음 달 초 공표돼 평소 1~2개월 차이.
// 2025=100 개편 때 KOSIS 는 기존 표를 갱신 중단이 아니라 삭제해 err 21 로 드러났다 (ADR-115).
export const MAX_LAG_MONTHS = 3;

// 2025 가격 = 2020 가격(외식 9,000·카페 5,500 — 근거 미확인, ADR-091) × 100 ÷ DT_1M25112 의 서울 2020 연평균 지수
// (외식 80.192·커피(외식) 90.299). 옛 2020=100 표로 계산하던 값이 이어진다 (ADR-115).
export const BASE_PRICES = {
  restaurantMeal: 11223,
  cafe: 6091,
};

// 향후 운영 데이터 수집 후 보정 가능성을 위한 placeholder. 1.0 = 보정 없음 (현재 = 무영향).
// 실제 보정 도입 시 ADR-059 에 출처 + 검증 방법 명시.
const CORRECTION_FACTOR = 1.0;

export const SOURCE = {
  category: 'food',
  name: '통계청 KOSIS 소비자물가지수',
  url: 'https://kosis.kr/',
};

/**
 * KOSIS JSON 응답에서 CPI 데이터 파싱. 품목 코드는 분류2 값 `C2`, 품목 이름은 `C2_NM`, 단위는 항목 이름 `ITM_NM`
 * (`소비자물가지수(2025＝100)`) 의 괄호 속 기준년도를 전각 '＝' → '=' 로 바꾼 값 (없으면 빈 문자열).
 * @param {unknown} data
 * @returns {Array<{itemCode: string, itemName: string, cpi: number, period: string, unit: string}>}
 */
export function parseCpiData(data) {
  const items = [];

  if (!Array.isArray(data)) return items;

  for (const row of data) {
    const itemCode = row?.C2;
    const itemName = String(row?.C2_NM ?? '');
    const cpi = parseFloat(row?.DT);
    const period = row?.PRD_DE;
    const unit = /\((\d{4}=100)\)/.exec(String(row?.ITM_NM ?? '').replace(/＝/g, '='))?.[1] ?? '';

    if (typeof itemCode === 'string' && Number.isFinite(cpi) && cpi > 0) {
      items.push({ itemCode, itemName, cpi, period: period ?? '', unit });
    }
  }

  return items;
}

/**
 * CPI 지수 → 실제 가격 변환.
 * 기준년도 2025 = 100 기준 (ADR-115).
 * @param {'restaurantMeal' | 'cafe'} field
 * @param {number} cpi
 * @returns {number}
 */
export function cpiToPrice(field, cpi) {
  const basePrice = BASE_PRICES[field];
  const adjustedPrice = (basePrice * cpi * CORRECTION_FACTOR) / 100;
  return Math.round(adjustedPrice / 100) * 100;
}

/**
 * 최신 기간 데이터 추출.
 * @param {Array<{itemCode: string, cpi: number, period: string}>} items
 * @returns {Map<string, {cpi: number, period: string}>}
 */
function getLatestCpiByItem(items) {
  const byItem = new Map();

  for (const item of items) {
    const existing = byItem.get(item.itemCode);
    // KOSIS period 형식 YYYYMM (예: '202611') — 숫자 비교로 명시 (사전순 의존 회피).
    const itemPeriodNum = parseInt(item.period, 10);
    const existingPeriodNum = existing ? parseInt(existing.period, 10) : -Infinity;
    if (Number.isFinite(itemPeriodNum) && itemPeriodNum > existingPeriodNum) {
      byItem.set(item.itemCode, { cpi: item.cpi, period: item.period });
    }
  }

  return byItem;
}

/**
 * YYYYMM 시점이 기준 시각의 달보다 몇 개월 앞인지.
 * @param {string} period
 * @param {Date} now
 * @returns {number}
 */
export function monthsBehind(period, now) {
  const year = parseInt(period.slice(0, 4), 10);
  const month = parseInt(period.slice(4, 6), 10);
  return now.getFullYear() * 12 + now.getMonth() + 1 - (year * 12 + month);
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * KOSIS CPI → seoul.food.restaurantMeal, cafe 갱신.
 * @param {{dryRun?: boolean, now?: Date}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const apiKey = process.env.KOSIS_API_KEY;
  if (!apiKey) {
    throw createMissingApiKeyError(
      'KOSIS_API_KEY is required. Register at https://kosis.kr/openapi/',
    );
  }

  const errors = [];
  const warnings = [];

  const now = opts.now ?? new Date();
  const endPeriod = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const startYear = now.getFullYear() - 1;
  const startPeriod = `${startYear}01`;

  const params = new URLSearchParams({
    method: 'getList',
    apiKey,
    orgId: ORG_ID,
    tblId: TABLE_ID,
    objL1: SEOUL_REGION_CODE,
    objL2: Object.values(ITEM_CODES).join('+'),
    itmId: CPI_ITEM_ID,
    prdSe: 'M',
    startPrdDe: startPeriod,
    endPrdDe: endPeriod,
    format: 'json',
    jsonVD: 'Y',
  });
  const url = `${API_BASE}?${params}`;

  let cpiItems;
  try {
    const response = await fetchWithRetry(url, { timeoutMs: 20000 });
    // content-type 은 JSON 이어도 text/html 로 오므로 보지 않고 본문을 JSON 으로 해석한다.
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      errors.push({ cityId: 'seoul', reason: `Unexpected response format (expected JSON): ${redactErrorMessage(text.slice(0, 200))}` });
      return { source: 'kr_kosis', cities: [], fields: [], changes: [], errors };
    }
    if (data && !Array.isArray(data) && typeof data === 'object' && 'err' in data) {
      errors.push({ cityId: 'seoul', reason: redactErrorMessage(`API error ${String(data.err)}: ${String(data.errMsg ?? '')}`) });
      return { source: 'kr_kosis', cities: [], fields: [], changes: [], errors };
    }
    cpiItems = parseCpiData(data);
  } catch (err) {
    errors.push({ cityId: 'seoul', reason: `Fetch failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    return { source: 'kr_kosis', cities: [], fields: [], changes: [], errors };
  }

  if (cpiItems.length === 0) {
    errors.push({ cityId: 'seoul', reason: 'No CPI data found' });
    return { source: 'kr_kosis', cities: [], fields: [], changes: [], errors };
  }

  const unexpectedUnits = [...new Set(cpiItems.map((item) => item.unit))].filter((unit) => unit !== EXPECTED_UNIT);
  if (unexpectedUnits.length > 0) {
    errors.push({ cityId: 'seoul', reason: `Unexpected CPI unit ${JSON.stringify(unexpectedUnits)} (expected ${EXPECTED_UNIT}) — BASE_PRICES 는 2025 가격이다 (ADR-115)` });
    return { source: 'kr_kosis', cities: [], fields: [], changes: [], errors, warnings };
  }

  const nameErrors = [];
  for (const [field, itemCode] of Object.entries(ITEM_CODES)) {
    const names = [...new Set(cpiItems.filter((item) => item.itemCode === itemCode).map((item) => item.itemName))];
    for (const name of names.filter((n) => n !== ITEM_NAMES[field])) {
      nameErrors.push({ cityId: 'seoul', reason: `Unexpected CPI item name for ${field} (${itemCode}): ${JSON.stringify(name)} (expected ${JSON.stringify(ITEM_NAMES[field])}) — 기준년도 개편으로 품목 코드가 바뀌었을 수 있다 (ADR-115)` });
    }
  }
  if (nameErrors.length > 0) {
    errors.push(...nameErrors);
    return { source: 'kr_kosis', cities: [], fields: [], changes: [], errors, warnings };
  }

  const latestCpi = getLatestCpiByItem(cpiItems);

  const newFood = {};
  for (const [field, itemCode] of Object.entries(ITEM_CODES)) {
    const latest = latestCpi.get(itemCode);
    if (latest) {
      newFood[field] = cpiToPrice(field, latest.cpi);
      if (monthsBehind(latest.period, now) > MAX_LAG_MONTHS) {
        warnings.push({ cityId: 'seoul', reason: `Latest CPI for ${field} (${itemCode}) is ${latest.period} — ${TABLE_ID} 갱신이 멈췄을 수 있다 (기준년도 개편, ADR-091)` });
      }
    } else {
      errors.push({ cityId: 'seoul', reason: `Missing CPI for ${field} (${itemCode})` });
    }
  }

  let oldData;
  try {
    oldData = await readCity('seoul');
  } catch (err) {
    if (err?.code !== 'CITY_NOT_FOUND') {
      errors.push({ cityId: 'seoul', reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ""))}` });
    }
  }

  const changes = [];
  const fields = [];
  const oldFood = oldData?.food ?? {};

  for (const [field, newVal] of Object.entries(newFood)) {
    const oldVal = oldFood[field] ?? null;

    if (oldVal !== newVal) {
      fields.push(field);
      const pctChange = computePctChange(oldVal, newVal);
      changes.push({ cityId: 'seoul', field: `food.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
    }
  }

  if (!opts.dryRun && changes.length > 0) {
    const base = oldData ?? createCitySeed({ id: 'seoul', name: { ko: '서울', en: 'Seoul' }, country: 'KR', currency: 'KRW', region: 'asia' });
    const updatedData = { ...base, food: { ...base.food, ...newFood } };

    try {
      await writeCity('seoul', updatedData, SOURCE);
    } catch (err) {
      errors.push({ cityId: 'seoul', reason: `Write failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    }
  }

  return {
    source: 'kr_kosis',
    cities: changes.length > 0 ? ['seoul'] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}

