/**
 * scripts/refresh/ca_stm.mjs
 *
 * 몬트리올 대중교통 운임 → montreal.transport 갱신.
 *
 * 출처: ARTM (Autorité régionale de transport métropolitain) 요금표 — 몬트리올 권역 요금은 ARTM 이 정한다 (ADR-099).
 * URL: https://www.artm.quebec/en/fare-schedule/
 * API 키 불필요 (공개 데이터).
 *
 * 방법: HTML fetch + parse (정적 fallback 포함).
 *  - singleRide = "1-trip, All Modes A" 일반 요금.
 *  - monthlyPass = "Monthly, All Modes A" 일반 요금 (Zone A = 몬트리올 섬, STM 지하철·버스 포함).
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const ARTM_FARE_URL = 'https://www.artm.quebec/en/fare-schedule/';
const FETCH_TIMEOUT_MS = 15000;

export const STATIC_FARES = {
  singleRide: 3.75,
  monthlyPass: 110,
  taxiBase: 3.85,
};

export const SOURCE = {
  category: 'transport',
  name: 'ARTM (Autorité régionale de transport métropolitain)',
  url: 'https://www.artm.quebec/en/fare-schedule/',
  legacyNames: ['STM (Société de transport de Montréal)'],
};

/**
 * 요금표에서 `title` 행의 첫 가격 칸(일반 요금)을 읽는다.
 *
 * 제목은 `<strong>` 안 전체가 일치해야 한다 ("All Modes A" 가 "All Modes AB" 행을 잡지 않도록).
 * 첫 가격 칸이 금액이 아니면(판매하지 않는 칸은 아이콘) 다음 칸으로 넘어가지 않고 undefined.
 *
 * @param {string} html
 * @param {string} title
 * @returns {number | undefined}
 */
function parseRegularFare(html, title) {
  const row = new RegExp(
    `<strong>\\s*${title}\\s*</strong>[\\s\\S]*?<td class="price">([\\s\\S]*?)</td>`,
    'i',
  ).exec(html);
  if (!row) return undefined;
  const price = /^\s*\$(\d+(?:\.\d+)?)\s*$/.exec(row[1]);
  return price ? parseFloat(price[1]) : undefined;
}

/**
 * HTML 응답에서 운임 정보 파싱.
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseFareHtml(html) {
  const fares = {};

  const singleRide = parseRegularFare(html, '1-trip, All Modes A');
  if (singleRide !== undefined && singleRide > 1 && singleRide < 10) {
    fares.singleRide = singleRide;
  }

  const monthlyPass = parseRegularFare(html, 'Monthly, All Modes A');
  if (monthlyPass !== undefined && monthlyPass > 50 && monthlyPass < 200) {
    fares.monthlyPass = monthlyPass;
  }

  return fares;
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * ARTM 운임 → montreal.transport 갱신.
 * @param {{dryRun?: boolean, useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const newTransport = { ...STATIC_FARES };
  const cityId = 'montreal';

  if (!opts.useStatic) {
    try {
      const response = await fetchWithRetry(ARTM_FARE_URL, { timeoutMs: FETCH_TIMEOUT_MS });
      const html = await response.text();
      if (html && html.length > 0) {
        const parsed = parseFareHtml(html);
        if (parsed.singleRide) {
          newTransport.singleRide = parsed.singleRide;
        }
        if (parsed.monthlyPass) {
          newTransport.monthlyPass = parsed.monthlyPass;
        }
        if (!parsed.singleRide || !parsed.monthlyPass) {
          warnings.push({
            cityId,
            reason: `ARTM fare parse failed (singleRide=${parsed.singleRide ?? 'none'}, monthlyPass=${parsed.monthlyPass ?? 'none'}), using static fallback`,
          });
        }
      }
    } catch (err) {
      warnings.push({
        cityId,
        reason: `ARTM fare fetch failed, using static fallback: ${redactErrorMessage(String(err?.message ?? "unknown"))}`,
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
    const base = oldData ?? createCitySeed({ id: 'montreal', name: { ko: '몬트리올', en: 'Montreal' }, country: 'CA', currency: 'CAD', region: 'na' });
    const updatedData = { ...base, transport: { ...base.transport, ...newTransport } };

    try {
      await writeCity(cityId, updatedData, SOURCE);
    } catch (err) {
      errors.push({ cityId, reason: `Write failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    }
  }

  return {
    source: 'ca_stm',
    cities: changes.length > 0 ? [cityId] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}

