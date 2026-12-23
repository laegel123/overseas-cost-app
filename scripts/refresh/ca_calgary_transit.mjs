/**
 * scripts/refresh/ca_calgary_transit.mjs
 *
 * Calgary Transit 운임 정보 → calgary.transport 갱신 (ADR-116).
 *
 * 출처: Calgary Transit 요금 공식 페이지
 * URL: https://www.calgarytransit.com/fares---passes.html
 * API 키 불필요 (공개 데이터).
 *
 * 방법: HTML fetch + parse (정적 fallback 포함).
 *  - singleRide = 표 "Fares" 의 Adult 행 · "Cash Fares" 칸 (90분 유효). My Fare 앱·회수권도 1회 금액이 같다.
 *  - monthlyPass = 표 "Passes" 의 Adult 행 · "Monthly Pass" 칸 (1개월).
 *  - taxiBase = 정적 값. 캘거리시 택시 미터 요금 안내의 최대 규정요금(첫 120m)이고, 그 페이지를 고정 접속일
 *    출처로 따로 남긴다 (실행마다 다시 확인하지 않는다 — ADR-111 의 `accessedAt`).
 *
 * 칸마다 지금 요금이 굵은 글씨로, 예고된 인상 요금이 기울임 글씨 "($4.15 effective Jan 1, 2027)" 로 함께 있다.
 * 예고 문구는 읽지 않는다 — 인상 뒤 페이지가 바뀌면 그때의 굵은 금액을 읽는다.
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const CALGARY_TRANSIT_FARE_URL = 'https://www.calgarytransit.com/fares---passes.html';
const FETCH_TIMEOUT_MS = 15000;

const CITY_CONFIG = { id: 'calgary', name: { ko: '캘거리', en: 'Calgary' }, country: 'CA', currency: 'CAD', region: 'na' };

// 2026 요금 (2026-12-23 확인). 2027-01-01 부터 1회 $4.15 · 월 $131 로 오른다고 같은 페이지가 예고한다.
// 인상이 반영된 뒤에도 이 값이 그대로면 페이지를 못 읽은 실행이 옛 요금으로 되돌린다 (warnings + 자동 데이터 PR 의 변경으로 드러남).
// 인상이 데이터에 반영되면 이 값을 4.15 · 131 로 고친다 (ADR-116 결정 4).
export const STATIC_FARES = {
  singleRide: 4.0,
  monthlyPass: 126.0,
  // "The maximum regulated rate is $4.50 for the first 120 meters and $0.23 for each additional 120 meters …"
  // — 최대 규정요금이고 회사는 더 낮게 받을 수 있다 (댈러스의 최대 initial meter drop 과 같은 성격).
  taxiBase: 4.5,
};

export const SOURCE = {
  category: 'transport',
  name: 'Calgary Transit',
  url: CALGARY_TRANSIT_FARE_URL,
};

export const TAXI_SOURCE = {
  category: 'transport',
  name: 'City of Calgary 택시 미터 요금 안내 — 첫 120m 최대 규정요금',
  url: 'https://www.calgary.ca/taxis-ride-share/meter-rates.html',
  accessedAt: '2026-12-23',
};

const TABLE_PATTERN = /<table\b[\s\S]*?<\/table>/gi;
const CAPTION_PATTERN = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i;
const HEADER_CELL_PATTERN = /<th\b[^>]*>([\s\S]*?)<\/th>/gi;
const ROW_PATTERN = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const CELL_PATTERN = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
// 칸 안의 예고 문구 — 기울임 글씨, 또는 괄호 안 "effective …".
const NOTICE_ELEMENT_PATTERN = /<(i|em)\b[^>]*>[\s\S]*?<\/\1>/gi;
const NOTICE_TEXT_PATTERN = /\([^)]*\beffective\b[^)]*\)/gi;
const AMOUNT_PATTERN = /\$(\d+(?:\.\d+)?)/g;
const ADULT_LABEL = /^Adult(?:\s|$)/i;

/** 읽을 칸 — 표 제목 + 열 머리말. 머리말 끝의 "2026 rates" 는 해마다 바뀔 수 있어 앞부분만 본다. */
const TARGETS = {
  singleRide: { caption: /^Fares$/i, column: /^Cash Fares\b/i },
  monthlyPass: { caption: /^Passes$/i, column: /^Monthly Pass\b/i },
};

/**
 * HTML → 본문 글자. 주석·script·style 을 버리고 태그를 공백으로 바꾼다.
 * @param {string} html
 * @returns {string}
 */
function htmlToText(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 요금 칸 → 지금 요금. 예고 문구를 뺀 뒤 금액이 하나로 정해질 때만 값을 낸다.
 * @param {string} cell
 * @returns {number | undefined}
 */
function currentAmount(cell) {
  const text = htmlToText(cell.replace(NOTICE_ELEMENT_PATTERN, ' ')).replace(NOTICE_TEXT_PATTERN, ' ');
  const amounts = new Set([...text.matchAll(AMOUNT_PATTERN)].map((match) => parseFloat(match[1])));
  return amounts.size === 1 ? [...amounts][0] : undefined;
}

/**
 * Calgary Transit 요금 페이지 파싱.
 *
 * 표 제목이 정확히 "Fares"·"Passes" 인 표에서 Adult 행의 해당 칸만 읽는다 — Youth·Children 행, 회수권·Day Pass 칸,
 * "Special" 표(저소득·경로 정기권)는 읽지 않는다. 같은 칸이 여러 번 나오면 금액이 하나로 정해질 때만 채운다
 * (금액을 못 읽는 칸이 섞여도 정하지 않는다).
 *
 * @param {string} html
 * @returns {{singleRide?: number, monthlyPass?: number}}
 */
export function parseFareHtml(html) {
  const found = { singleRide: new Set(), monthlyPass: new Set() };

  for (const [table] of html.replace(/<!--[\s\S]*?-->/g, ' ').matchAll(TABLE_PATTERN)) {
    const caption = htmlToText(CAPTION_PATTERN.exec(table)?.[1] ?? '');
    const headers = [...table.matchAll(HEADER_CELL_PATTERN)].map(([, cell]) => htmlToText(cell));

    for (const [field, target] of Object.entries(TARGETS)) {
      if (!target.caption.test(caption)) continue;
      const column = headers.findIndex((header) => target.column.test(header));
      if (column < 0) continue;

      for (const [, row] of table.matchAll(ROW_PATTERN)) {
        const cells = [...row.matchAll(CELL_PATTERN)].map(([, cell]) => cell);
        if (cells.length <= column || !ADULT_LABEL.test(htmlToText(cells[0]))) continue;
        found[field].add(currentAmount(cells[column]));
      }
    }
  }

  const fares = {};
  const singleRide = found.singleRide.size === 1 ? [...found.singleRide][0] : undefined;
  if (singleRide > 1 && singleRide < 10) {
    fares.singleRide = singleRide;
  }
  const monthlyPass = found.monthlyPass.size === 1 ? [...found.monthlyPass][0] : undefined;
  if (monthlyPass > 30 && monthlyPass < 300) {
    fares.monthlyPass = monthlyPass;
  }
  return fares;
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * Calgary Transit 운임 → calgary.transport 갱신.
 * @param {{dryRun?: boolean, useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const newTransport = { ...STATIC_FARES };
  const cityId = 'calgary';

  if (!opts.useStatic) {
    try {
      const response = await fetchWithRetry(CALGARY_TRANSIT_FARE_URL, { timeoutMs: FETCH_TIMEOUT_MS });
      const parsed = parseFareHtml(await response.text());
      if (parsed.singleRide !== undefined) newTransport.singleRide = parsed.singleRide;
      if (parsed.monthlyPass !== undefined) newTransport.monthlyPass = parsed.monthlyPass;
      // 페이지를 받고도 못 읽은 필드는 정적 값이다 — 조용히 넘기지 않는다 (ADR-099).
      if (parsed.singleRide === undefined || parsed.monthlyPass === undefined) {
        warnings.push({
          cityId,
          reason: `Calgary Transit fare parse failed (singleRide=${parsed.singleRide ?? 'none'}, monthlyPass=${parsed.monthlyPass ?? 'none'}), using static fallback`,
        });
      }
    } catch (err) {
      warnings.push({
        cityId,
        reason: `Calgary Transit fare fetch failed, using static fallback: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
      });
    }
  }

  let oldData;
  try {
    oldData = await readCity(cityId);
  } catch (err) {
    if (err?.code !== 'CITY_NOT_FOUND') {
      errors.push({ cityId, reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ''))}` });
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
    const base = oldData ?? createCitySeed(CITY_CONFIG);
    const updatedData = { ...base, transport: { ...base.transport, ...newTransport } };

    try {
      await writeCity(cityId, updatedData, [SOURCE, TAXI_SOURCE]);
    } catch (err) {
      errors.push({ cityId, reason: `Write failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}` });
    }
  }

  return {
    source: 'ca_calgary_transit',
    cities: changes.length > 0 ? [cityId] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}
