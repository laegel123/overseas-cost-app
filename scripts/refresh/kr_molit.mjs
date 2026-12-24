/**
 * scripts/refresh/kr_molit.mjs
 *
 * 국토교통부 실거래가 공개시스템 → seoul.rent 갱신.
 *
 * API: https://apis.data.go.kr/1613000/RTMSDataSvcRHRent (전월세)
 * 공공데이터포털 키 필요: KR_DATA_API_KEY
 *
 * 방법: 서울특별시 25개 자치구 월세 계약의 환산 월세 (월세 + 보증금 × 전월세전환율 ÷ 12) 메디안
 *       → share/studio/oneBed/twoBed 매핑. 전환율은 DEPOSIT_CONVERSION_RATE (ADR-087).
 * 면적 기준: share (<= 10㎡), studio (11~30㎡), oneBed (31~50㎡), twoBed (51~80㎡)
 * 월세 계약이 MIN_SAMPLE_SIZE 건 미만인 구간은 갱신하지 않고 기존 값 유지 + warnings (ADR-088).
 * 매물 0건의 '자료 없음' warnings 는 25개 구가 모두 정상 응답했을 때만, 필수 태그가 없는 응답은 errors (ADR-118).
 * 응답 (공공데이터포털 기술문서): 정상 resultCode `000`, deposit·monthlyRent 는 만원 단위.
 */

import { fetchWithRetry, readCity, writeCity, createMissingApiKeyError, createCitySeed, redactErrorMessage} from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

const API_BASE = 'https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent';
const MANWON = 10000;

/**
 * 보증금 → 월세 환산에 쓰는 연 전월세전환율 (ADR-087).
 * 출처: 한국부동산원 전국주택가격동향조사 「지역별 전월세 전환율_연립/다세대」 서울, 2026년 9월 4.6%
 * (2026-11 공표, R-ONE 통계표 A_2024_00157). 표본(RTMSDataSvcRHRent)과 같은 서울 연립·다세대의
 * 시장 전환율이다. 갱신은 이 상수 + 테스트 + ADR-087 을 함께 고친다.
 */
export const DEPOSIT_CONVERSION_RATE = 0.046;

/**
 * 구간 메디안을 갱신에 쓰는 최소 월세 계약 수 (ADR-088). 네 구간에 같은 기준을 쓴다.
 * 못 미치는 구간은 갱신하지 않고 기존 값을 유지하며, 구간·표본 수를 warnings 에 남긴다.
 * 30건이면 순서통계량으로 메디안의 95% 구간을 10번째~21번째 값 사이로 좁힐 수 있다. 3건으로는
 * 95% 구간 자체를 만들 수 없다 (최소·최대 사이도 75%). 2026-10 실제 응답은 share 3건,
 * 나머지 구간 1,129~2,966건이라 어느 쪽도 30 근처가 아니다.
 */
export const MIN_SAMPLE_SIZE = 30;

export const SEOUL_DISTRICT_CODES = [
  '11110', '11140', '11170', '11200', '11215', '11230', '11260', '11290',
  '11305', '11320', '11350', '11380', '11410', '11440', '11470', '11500',
  '11530', '11545', '11560', '11590', '11620', '11650', '11680', '11710', '11740',
];

export const SOURCE = {
  category: 'rent',
  name: '국토교통부 실거래가 공개시스템',
  url: 'https://rt.molit.go.kr/',
};

/**
 * 면적(㎡) → 카테고리 매핑.
 * @param {number} area
 * @returns {'share' | 'studio' | 'oneBed' | 'twoBed' | null}
 */
export function areaToCategory(area) {
  if (area <= 10) return 'share';
  if (area <= 30) return 'studio';
  if (area <= 50) return 'oneBed';
  if (area <= 80) return 'twoBed';
  return null;
}

/**
 * XML 응답에서 매물 데이터 파싱. deposit·monthlyRent 는 만원 단위로 오므로 원으로 환산해 반환한다.
 * 월세 0 (전세) 은 제외. 보증금이 없는 item 은 환산할 수 없어 제외 (월세만 남기면 낮게 치우친다).
 * @param {string} xml
 * @returns {Array<{area: number, deposit: number, monthlyRent: number}>}
 */
export function parseRentXml(xml) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;

  while ((match = itemRegex.exec(xml)) !== null) {
    const itemXml = match[1];

    const areaMatch = /<excluUseAr>([\d.]+)<\/excluUseAr>/.exec(itemXml);
    const depositMatch = /<deposit>([\d,]+)<\/deposit>/.exec(itemXml);
    const rentMatch = /<monthlyRent>([\d,]+)<\/monthlyRent>/.exec(itemXml);

    if (areaMatch && depositMatch && rentMatch) {
      const area = parseFloat(areaMatch[1]);
      const deposit = parseInt(depositMatch[1].replace(/,/g, ''), 10) * MANWON;
      const monthlyRent = parseInt(rentMatch[1].replace(/,/g, ''), 10) * MANWON;

      if (Number.isFinite(area) && Number.isFinite(deposit) && Number.isFinite(monthlyRent) && monthlyRent > 0) {
        items.push({ area, deposit, monthlyRent });
      }
    }
  }

  return items;
}

/** 환산 월세에 꼭 필요한 item 태그. */
export const REQUIRED_ITEM_TAGS = ['excluUseAr', 'deposit', 'monthlyRent'];

/**
 * 응답에 `<item>` 이 있는데 필수 태그를 모두 갖춘 item 이 하나도 없는지 (ADR-118).
 * 태그 이름이 바뀌면 parseRentXml 이 0건을 돌려줘 '자료 없음' 과 구분되지 않는다. 전세(월세 0) item 은
 * 태그를 갖췄으므로 여기 걸리지 않는다.
 * @param {string} xml
 * @returns {boolean}
 */
export function hasItemsWithoutRequiredTags(xml) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  return items.length > 0 && !items.some((item) => REQUIRED_ITEM_TAGS.every((tag) => item.includes(`<${tag}>`)));
}

/**
 * 환산 월세 = 월세 + 보증금 × DEPOSIT_CONVERSION_RATE ÷ 12 (원, 반올림).
 * @param {{deposit: number, monthlyRent: number}} item
 * @returns {number}
 */
export function toConvertedRent({ deposit, monthlyRent }) {
  return Math.round(monthlyRent + (deposit * DEPOSIT_CONVERSION_RATE) / 12);
}

/**
 * 응답 코드 체크.
 * @param {string} xml
 * @returns {{ok: boolean, code: string, msg: string}}
 */
export function parseResultCode(xml) {
  const codeMatch = /<resultCode>([\w]+)<\/resultCode>/.exec(xml);
  const msgMatch = /<resultMsg>([^<]*)<\/resultMsg>/.exec(xml);

  const code = codeMatch?.[1] ?? 'UNKNOWN';
  const msg = msgMatch?.[1] ?? '';

  return { ok: code === '000', code, msg };
}

/**
 * 메디안 계산.
 * @param {number[]} values
 * @returns {number | null}
 */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return sorted[mid];
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * 국토부 실거래가 → seoul.rent 갱신.
 * @param {{dryRun?: boolean}} [opts]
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
  const allItems = [];
  // 국토부 실거래가는 통상 1~2개월 지연 공개 — 전달 기준으로 조회.
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const dealYm = `${prev.getFullYear()}${String(prev.getMonth() + 1).padStart(2, '0')}`;

  // 25개 자치구 병렬 fetch — concurrency 5 chunks (data.go.kr rate limit 보호 + GitHub Actions 6분 timeout 회피).
  const CONCURRENCY = 5;
  const NUM_OF_ROWS = 1000;
  const fetchOne = async (lawd) => {
    const items = [];
    try {
      // totalCount 가 numOfRows 를 넘는 자치구 (예: 송파구 월 1,300건+) 는 pageNo 를 올려 끝까지 받는다.
      for (let pageNo = 1; ; pageNo++) {
        const params = new URLSearchParams({
          serviceKey: apiKey,
          LAWD_CD: lawd,
          DEAL_YMD: dealYm,
          numOfRows: String(NUM_OF_ROWS),
          pageNo: String(pageNo),
        });
        const url = `${API_BASE}?${params}`;
        const response = await fetchWithRetry(url, { timeoutMs: 20000 });
        const xml = await response.text();

        const result = parseResultCode(xml);
        if (!result.ok) {
          // 기술문서 에러 코드: 30 등록되지 않은 서비스키, 31 기간 만료된 서비스키, 03 No Data.
          if (result.code === '30' || result.code === '31') {
            return { items: [], error: { reason: `API key invalid or expired: ${result.msg}` } };
          }
          if (result.code === '03') {
            // 1페이지면 매물 0건, 이후 페이지면 앞서 받은 페이지까지가 전부 — 둘 다 오류 아님.
            return { items };
          }
          return { items: [], error: { reason: `API error for ${lawd}: ${result.code} ${result.msg}` } };
        }
        if (hasItemsWithoutRequiredTags(xml)) {
          return {
            items: [],
            error: {
              reason: `Response items missing required tags (${REQUIRED_ITEM_TAGS.join(', ')}) for ${lawd} (page ${pageNo}) — response format changed?`,
            },
          };
        }
        items.push(...parseRentXml(xml));
        const totalCountMatch = /<totalCount>(\d+)<\/totalCount>/.exec(xml);
        if (!totalCountMatch) {
          // 기술문서상 필수 항목 — 없으면 다음 페이지가 있는지 알 수 없어 자치구 전체를 오류로 남긴다.
          return { items: [], error: { reason: `Missing totalCount for ${lawd} (page ${pageNo})` } };
        }
        if (pageNo * NUM_OF_ROWS >= Number(totalCountMatch[1])) return { items };
      }
    } catch (err) {
      return {
        items: [],
        error: { reason: `Fetch failed for district ${lawd}: ${redactErrorMessage(String(err?.message ?? 'unknown'))}` },
      };
    }
  };

  for (let i = 0; i < SEOUL_DISTRICT_CODES.length; i += CONCURRENCY) {
    const chunk = SEOUL_DISTRICT_CODES.slice(i, i + CONCURRENCY);
    const results = await Promise.all(chunk.map(fetchOne));
    for (const { items, error } of results) {
      if (error) errors.push({ cityId: 'seoul', ...error });
      allItems.push(...items);
    }
  }

  const byCategory = { share: [], studio: [], oneBed: [], twoBed: [] };
  for (const item of allItems) {
    const cat = areaToCategory(item.area);
    if (cat) {
      byCategory[cat].push(toConvertedRent(item));
    }
  }

  if (allItems.length === 0) {
    // NO_DATA — 1-2개월 지연 공개 특성상 일시적으로 발생 가능. 결과값(기존값)은 유효하므로
    // warnings 채널로 기록해 종료 코드에 영향을 주지 않는다 (ADR-079). 구 단위 fetch 실패는
    // 위쪽에서 errors 로 남아 있으므로 그 경우는 여전히 isTotalFailure 대상이다.
    // '자료 없음' 은 25개 구가 모두 정상 응답했을 때만이다 — 오류가 난 구가 있으면 매물 0건의 원인을
    // 알 수 없으므로 경고를 넣지 않는다 (2026-12-23 연결 실패 때 원인을 '공개 지연' 으로 오인하게 했다, ADR-118).
    if (errors.length === 0) {
      warnings.push({
        cityId: 'seoul',
        reason: `No rental data for ${dealYm} in all ${SEOUL_DISTRICT_CODES.length} districts (MOLIT publication lag, retry next cycle)`,
      });
    }
    return {
      source: 'kr_molit',
      cities: [],
      fields: [],
      changes: [],
      errors,
      warnings,
    };
  }

  let oldData;
  try {
    oldData = await readCity('seoul');
  } catch (err) {
    if (err?.code !== 'CITY_NOT_FOUND') {
      errors.push({ cityId: 'seoul', reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ""))}` });
    }
  }

  // 표본이 MIN_SAMPLE_SIZE 에 못 미치는 구간은 newRent 에 넣지 않는다 — 아래 write 에서 기존 값이 남는다.
  const newRent = {};
  for (const field of ['share', 'studio', 'oneBed', 'twoBed']) {
    const count = byCategory[field].length;
    if (count < MIN_SAMPLE_SIZE) {
      warnings.push({
        cityId: 'seoul',
        reason: `rent.${field}: only ${count} monthly-rent contracts for ${dealYm} (< MIN_SAMPLE_SIZE ${MIN_SAMPLE_SIZE}), keeping existing value`,
      });
      continue;
    }
    newRent[field] = median(byCategory[field]);
  }

  const changes = [];
  const fields = [];
  const oldRent = oldData?.rent ?? {};

  for (const field of Object.keys(newRent)) {
    const oldVal = oldRent[field] ?? null;
    const newVal = newRent[field];

    if (oldVal !== newVal) {
      fields.push(field);
      const pctChange = computePctChange(oldVal, newVal);
      changes.push({ cityId: 'seoul', field: `rent.${field}`, oldValue: oldVal, newValue: newVal, pctChange });
    }
  }

  if (!opts.dryRun && changes.length > 0) {
    const base = oldData ?? createCitySeed({ id: 'seoul', name: { ko: '서울', en: 'Seoul' }, country: 'KR', currency: 'KRW', region: 'asia' });
    const updatedData = { ...base, rent: { ...base.rent, ...newRent } };

    try {
      await writeCity('seoul', updatedData, SOURCE);
    } catch (err) {
      errors.push({ cityId: 'seoul', reason: `Write failed: ${redactErrorMessage(String(err?.message ?? "unknown"))}` });
    }
  }

  return {
    source: 'kr_molit',
    cities: changes.length > 0 ? ['seoul'] : [],
    fields,
    changes,
    errors,
    warnings,
  };
}

