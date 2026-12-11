/**
 * scripts/refresh/ca_ttc.mjs
 *
 * TTC (Toronto Transit Commission) 운임 정보 → toronto.transport 갱신.
 *
 * 출처: TTC fare 공식 페이지
 * URL: https://www.ttc.ca/Fares-and-passes
 * API 키 불필요 (공개 데이터).
 *
 * 방법: HTML fetch + parse (정적 fallback 포함).
 *  - singleRide = 요금표 `PRESTO card` 행의 Adult 요금 (현금가 아님).
 *  - monthlyPass = 월 요금 상한 = 상한 횟수 × singleRide (ADR-099). 성인 월 정기권은 2026-08-31 폐지됐고
 *    12개월 약정 정기권은 쓰지 않는다. 상한 횟수는 페이지 문구에서 읽는다.
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const TTC_FARE_URL = 'https://www.ttc.ca/Fares-and-passes';
const FETCH_TIMEOUT_MS = 15000;

export const STATIC_FARES = {
  singleRide: 3.3,
  monthlyPass: 155.1,
  taxiBase: 4.75,
};

export const SOURCE = {
  category: 'transport',
  name: 'TTC (Toronto Transit Commission)',
  url: 'https://www.ttc.ca/',
};

// 요금표의 `PRESTO card` 행 첫 칸 = Adult 요금.
const PRESTO_ADULT_PATTERN = />\s*PRESTO card\s*<\/td>\s*<td[^>]*>\s*\$(\d+(?:\.\d+)?)\s*</i;
// 월 상한 횟수 문구 — "the 47-fare cap", "reach 47 eligible TTC fares".
const FARE_CAP_PATTERN = /(\d+)-fare cap|reach (\d+) eligible TTC fares/gi;

/**
 * HTML 응답에서 운임 정보 파싱.
 *
 * `fareCap` 은 페이지의 상한 횟수 문구가 모두 같은 숫자일 때만 채운다 (서로 다르면 어느 쪽이 맞는지 알 수 없다).
 * `monthlyPass` 는 `singleRide` 와 `fareCap` 을 둘 다 읽었을 때만 계산한다.
 *
 * @param {string} html
 * @returns {{singleRide?: number, fareCap?: number, monthlyPass?: number}}
 */
export function parseFareHtml(html) {
  const fares = {};

  const singleRideMatch = PRESTO_ADULT_PATTERN.exec(html);
  if (singleRideMatch) {
    const value = parseFloat(singleRideMatch[1]);
    if (value > 1 && value < 10) {
      fares.singleRide = value;
    }
  }

  const caps = new Set();
  for (const match of html.matchAll(FARE_CAP_PATTERN)) {
    caps.add(parseInt(match[1] ?? match[2], 10));
  }
  if (caps.size === 1) {
    const [cap] = caps;
    if (cap >= 20 && cap <= 80) {
      fares.fareCap = cap;
    }
  }

  if (fares.singleRide !== undefined && fares.fareCap !== undefined) {
    fares.monthlyPass = Math.round(fares.fareCap * fares.singleRide * 100) / 100;
  }

  return fares;
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * TTC 운임 → toronto.transport 갱신.
 * @param {{dryRun?: boolean, useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const newTransport = { ...STATIC_FARES };
  const cityId = 'toronto';

  if (!opts.useStatic) {
    try {
      const response = await fetchWithRetry(TTC_FARE_URL, { timeoutMs: FETCH_TIMEOUT_MS });
      const html = await response.text();
      if (html && html.length > 0) {
        const parsed = parseFareHtml(html);
        // 둘 중 하나만 읽으면 monthlyPass(= 횟수 × singleRide)를 계산할 수 없으므로 둘 다 정적 값으로 둔다.
        if (parsed.singleRide !== undefined && parsed.monthlyPass !== undefined) {
          newTransport.singleRide = parsed.singleRide;
          newTransport.monthlyPass = parsed.monthlyPass;
        } else {
          warnings.push({
            cityId,
            reason: `TTC fare parse failed (singleRide=${parsed.singleRide ?? 'none'}, fareCap=${parsed.fareCap ?? 'none'}), using static fallback`,
          });
        }
      }
    } catch (err) {
      warnings.push({
        cityId,
        reason: `TTC fare fetch failed, using static fallback: ${redactErrorMessage(String(err?.message ?? "unknown"))}`,
      });
    }
  }

  let oldData;
  try {
    oldData = await readCity(cityId);
  } catch (err) {
    if (err?.code !== 'CITY_NOT_FOUND') {
      errors.push({ cityId, reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ""))}` });
    }
  }

  const changes = [];
  const fields = [];
  const oldTransport = oldData?.transport ?? {};

  for (const [field, newVal] of Object.entries(newTransport)) {
    const oldVal = oldTransport[field] ?? null;

    if (oldVal !== newVal) {
      fields.push(field);
      const pctChange = computePctChange(oldVal, newVal);
      changes.push({ cityId, field: `transport.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
    }
  }

  if (!opts.dryRun && changes.length > 0) {
    const base = oldData ?? createCitySeed({ id: 'toronto', name: { ko: '토론토', en: 'Toronto' }, country: 'CA', currency: 'CAD', region: 'na' });
    const updatedData = { ...base, transport: { ...base.transport, ...newTransport } };

    try {
      await writeCity(cityId, updatedData, SOURCE);
    } catch (err) {
      errors.push({ cityId, reason: `Write failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    }
  }

  return {
    source: 'ca_ttc',
    cities: changes.length > 0 ? [cityId] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}

