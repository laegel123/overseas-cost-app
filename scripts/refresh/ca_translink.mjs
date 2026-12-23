/**
 * scripts/refresh/ca_translink.mjs
 *
 * TransLink (Vancouver) 운임 정보 → vancouver.transport 갱신.
 *
 * 출처: TransLink 요금 공식 페이지 (Pricing and Fare Zones)
 * URL: https://www.translink.ca/transit-fares/pricing-and-fare-zones
 * API 키 불필요 (공개 데이터).
 *
 * 방법: HTML fetch + parse (정적 fallback 포함) — ADR-117.
 *  - singleRide = "Stored Value Adult Fares" 카드의 1-Zone 요금 (Compass Card 가격, 현금가 아님).
 *  - monthlyPass = "Adult Monthly Pass" 카드의 1-Zone 요금.
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const TRANSLINK_FARE_URL = 'https://www.translink.ca/transit-fares/pricing-and-fare-zones';
const FETCH_TIMEOUT_MS = 15000;

export const STATIC_FARES = {
  singleRide: 2.85,
  monthlyPass: 117.2,
  taxiBase: 3.95,
};

export const SOURCE = {
  category: 'transport',
  name: 'TransLink',
  url: 'https://www.translink.ca/',
};

/**
 * 요금 카드 `<h4>title</h4>` 아래 `<p>1-Zone: $X</p>` 의 금액을 읽는다.
 *
 * 제목은 `<h4>` 안 전체가 일치해야 하고(할인 카드 "Stored Value Concession Fares" 등을 잡지 않도록),
 * 다음 제목 전까지만 본다(카드가 없을 때 뒤 카드의 값을 잡지 않도록).
 *
 * @param {string} html HTML 주석을 걷어낸 페이지
 * @param {string} title
 * @returns {number | undefined}
 */
function parseOneZoneFare(html, title) {
  const card = new RegExp(`<h4>\\s*${title}\\s*</h4>([\\s\\S]*?)(?=<h[1-6][\\s>]|$)`, 'i').exec(html);
  if (!card) return undefined;
  const price = /<p>\s*1-Zone:\s*\$(\d+(?:\.\d+)?)\s*<\/p>/i.exec(card[1]);
  return price ? parseFloat(price[1]) : undefined;
}

/**
 * HTML 응답에서 운임 정보 파싱.
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseFareHtml(html) {
  const fares = {};
  // 카드마다 지난 인상 때의 요금표가 HTML 주석으로 남아 있다. 화면에 보이는 값만 읽는다.
  const visible = html.replace(/<!--[\s\S]*?-->/g, '');

  const singleRide = parseOneZoneFare(visible, 'Stored Value Adult Fares');
  // 단위 통화 (CAD) 기준 sanity check: 1~10 사이.
  if (singleRide !== undefined && singleRide > 1 && singleRide < 10) {
    fares.singleRide = singleRide;
  }

  const monthlyPass = parseOneZoneFare(visible, 'Adult Monthly Pass');
  // 단위 통화 (CAD) 기준 sanity check: 50~300 사이.
  if (monthlyPass !== undefined && monthlyPass > 50 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }

  return fares;
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * TransLink 운임 → vancouver.transport 갱신.
 * @param {{dryRun?: boolean, useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const newTransport = { ...STATIC_FARES };
  const cityId = 'vancouver';

  if (!opts.useStatic) {
    try {
      const response = await fetchWithRetry(TRANSLINK_FARE_URL, { timeoutMs: FETCH_TIMEOUT_MS });
      const html = await response.text();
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
          reason: `TransLink fare parse failed (singleRide=${parsed.singleRide ?? 'none'}, monthlyPass=${parsed.monthlyPass ?? 'none'}), using static fallback`,
        });
      }
    } catch (err) {
      warnings.push({
        cityId,
        reason: `TransLink fare fetch failed, using static fallback: ${redactErrorMessage(String(err?.message ?? "unknown"))}`,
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
    const base = oldData ?? createCitySeed({ id: 'vancouver', name: { ko: '밴쿠버', en: 'Vancouver' }, country: 'CA', currency: 'CAD', region: 'na' });
    const updatedData = { ...base, transport: { ...base.transport, ...newTransport } };

    try {
      await writeCity(cityId, updatedData, SOURCE);
    } catch (err) {
      errors.push({ cityId, reason: `Write failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    }
  }

  return {
    source: 'ca_translink',
    cities: changes.length > 0 ? [cityId] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}

