/**
 * scripts/refresh/us_census.mjs
 *
 * US Census ACS (American Community Survey) → 11개 미국 도시 rent 교차 검증용.
 *
 * 출처: US Census Bureau ACS 5-Year Estimates
 * API: https://api.census.gov/data/{ACS_YEAR}/acs/acs5 (현재 ACS_YEAR=2024)
 * API 키: `US_CENSUS_API_KEY` 필요.
 *
 * 방법: B25064 median gross rent by MSA.
 *
 * **결과 필드 — `rent.censusMedian` (cross-validation only)**:
 *   - HUD FMR(`us_hud.mjs`) 과 비교용 보조 데이터. **compare UI 에는 노출되지 않음**
 *     (`isCostKey` / `iterNumericFields` 가 추적 X — 비교 카드 항목은 share/studio/oneBed/twoBed 만).
 *   - `_outlier.mjs::iterNumericFields` 가 의도적으로 추적하지 않음 — outlier PR 트리거 X.
 *     운영자는 `auto-update` PR 의 diff 에서 censusMedian 가 HUD 결과와 크게 어긋나면 수동 검토.
 *   - 단독 rent 소스로는 미사용 — `us_hud.mjs` 가 권위, censusMedian 은 sanity check.
 *
 * 워크플로우: refresh-rent.yml 에서 us_hud 다음 step 으로 실행 (key 있을 때만).
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage, createMissingApiKeyError } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';

// ACS 5-Year Estimates 는 매년 12월~이듬해 1월에 새 dataset 이 공개된다 (예: 2024 dataset → 2026-01-29 공개).
// 본 상수는 운영자가 매년 1회 수동 갱신해야 한다 — Census API 가 미래 연도에 대해 redirect 가 아니라
// 4xx 를 반환하므로 자동 fallback 은 위험. 다음 dataset 이 공개되면 refresh 의 stale 점검이 오류로 알린다.
// CHANGELOG/AUTOMATION.md 의 "연 1회 ACS_YEAR 갱신" 항목 참조.
const ACS_YEAR = 2024;
const CENSUS_API_BASE = `https://api.census.gov/data/${ACS_YEAR}/acs/acs5`;

export const CITY_CONFIGS = {
  nyc: {
    id: 'nyc',
    name: { ko: '뉴욕', en: 'New York' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '35620',
  },
  la: {
    id: 'la',
    name: { ko: '로스앤젤레스', en: 'Los Angeles' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '31080',
  },
  sf: {
    id: 'sf',
    name: { ko: '샌프란시스코', en: 'San Francisco' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '41860',
  },
  seattle: {
    id: 'seattle',
    name: { ko: '시애틀', en: 'Seattle' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '42660',
  },
  boston: {
    id: 'boston',
    name: { ko: '보스턴', en: 'Boston' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '14460',
  },
  dallas: {
    id: 'dallas',
    name: { ko: '댈러스', en: 'Dallas' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    // Dallas-Fort Worth-Arlington MSA 전체 — Census 는 HUD 처럼 포트워스를 나누지 않는다 (교차 검증 전용, ADR-111).
    cbsaCode: '19100',
  },
  austin: {
    id: 'austin',
    name: { ko: '오스틴', en: 'Austin' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '12420',
  },
  chicago: {
    id: 'chicago',
    name: { ko: '시카고', en: 'Chicago' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    // Chicago-Naperville-Elgin, IL-IN MSA 전체 — HUD 가 나눈 교외 FMR 지역도 포함한다 (교차 검증 전용, ADR-113).
    cbsaCode: '16980',
  },
  atlanta: {
    id: 'atlanta',
    name: { ko: '애틀랜타', en: 'Atlanta' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    // Atlanta-Sandy Springs-Roswell, GA MSA 전체 — HUD 가 나눈 외곽 5개 카운티 FMR 지역도 포함한다 (교차 검증 전용, ADR-116).
    cbsaCode: '12060',
  },
  dc: {
    id: 'dc',
    name: { ko: '워싱턴 DC', en: 'Washington, D.C.' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    // Washington-Arlington-Alexandria, DC-VA-MD-WV MSA 전체 — HUD 가 나눈 외곽 4개 FMR 지역도 포함한다 (교차 검증 전용, ADR-120).
    cbsaCode: '47900',
  },
  sandiego: {
    id: 'sandiego',
    name: { ko: '샌디에이고', en: 'San Diego' },
    country: 'US',
    currency: 'USD',
    region: 'na',
    cbsaCode: '41740',
  },
};

export const SOURCE = {
  category: 'rent',
  name: 'US Census ACS 5-Year Median Gross Rent (cross-validation)',
  url: 'https://www.census.gov/programs-surveys/acs',
};

/**
 * Census ACS 응답 파싱. [[B25064_001E, NAME], [value, name], ...].
 * @param {unknown} data
 * @returns {number|null}
 */
export function parseCensusResponse(data) {
  if (!Array.isArray(data) || data.length < 2) return null;

  const valueRow = data[1];
  if (!Array.isArray(valueRow) || valueRow.length < 1) return null;

  const value = parseFloat(valueRow[0]);
  if (Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  return null;
}

/**
 * 해당 연도 ACS 5-Year dataset 이 Census API 에 공개됐는지 — 이 fetcher 가 조회하는 변수(B25064_001E)
 * 의 메타데이터를 키 없이 요청한다. 200 이면 true, 404 면 false (미공개 연도는 404).
 * 그 외 실패(네트워크·5xx·다른 4xx) 는 판정할 수 없으므로 fetchWithRetry 의 에러를 그대로 던진다.
 * @param {number} year
 * @returns {Promise<boolean>}
 */
async function isAcsDatasetPublished(year) {
  try {
    const response = await fetchWithRetry(
      `https://api.census.gov/data/${year}/acs/acs5/variables/B25064_001E.json`,
    );
    // 공개 여부만 필요 — body 미사용. undici keep-alive 연결 점유 방지.
    await response.body?.cancel().catch(() => {});
    return true;
  } catch (err) {
    // fetchWithRetry 는 404 를 재시도 없이 `HTTP 404 (client error, no retry) <url>` 로 던진다.
    if (err?.code === 'FETCH_RETRY_EXHAUSTED' && String(err.message).startsWith('HTTP 404 ')) {
      return false;
    }
    throw err;
  }
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * Census ACS → 11개 미국 도시 rent 교차 검증.
 * @param {{dryRun?: boolean, cities?: string[]}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const changes = [];
  const fields = [];
  const updatedCities = [];

  const apiKey = process.env.US_CENSUS_API_KEY;
  if (!apiKey) {
    throw createMissingApiKeyError('US_CENSUS_API_KEY environment variable is required');
  }

  // ACS_YEAR stale 점검 — 다음 dataset(ACS_YEAR + 1) 이 Census API 에 실제로 공개됐을 때만 오류.
  // 공개일은 해마다 다르다 (2019–2023: 2024-12-12, 2020–2024: 2026-01-29). 날짜로 추정하던 이전 점검은
  // 공개 전(2026-12-02)에 실패해 운영자가 할 수 있는 일이 없는 알림이 됐다.
  //   - 공개됨: console.warn (워크플로우 로그) + errors[] — 갱신 도시가 0 이면 exit 1. ACS_YEAR 를 올릴 시점.
  //   - 미공개: 아무것도 남기지 않고 ACS_YEAR 그대로 갱신.
  //   - 확인 불가 (네트워크·5xx·404 외 4xx): 보조 호출 실패라 warnings[] 만 — 종료 코드 영향 없음 (ADR-079).
  try {
    if (await isAcsDatasetPublished(ACS_YEAR + 1)) {
      const reason = `ACS_YEAR(${ACS_YEAR}) is stale — Census ACS 5-Year ${ACS_YEAR + 1} dataset 이 공개됨. us_census.mjs 의 ACS_YEAR 상수 갱신 필요 (AUTOMATION.md §10).`;
      console.warn(`::warning::${reason}`);
      errors.push({ cityId: 'all', reason });
    }
  } catch (err) {
    warnings.push({
      cityId: 'all',
      reason: `ACS ${ACS_YEAR + 1} dataset 공개 여부 확인 실패: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
    });
  }

  const targetCities = opts.cities ?? Object.keys(CITY_CONFIGS);

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    let medianRent;
    try {
      // Census API 는 GET-only — `key` 를 query param 외 다른 곳으로 옮길 수 없다 (ADR-032 공공 API 제약).
      // `fetchWithRetry` 가 던지는 에러는 `redactSecretsInUrl` 가 `key=...` 를 마스킹하므로 에러 로그 안전.
      // 단 `ACTIONS_STEP_DEBUG=true` (GitHub Actions debug 모드) 활성화 시 워크플로우 runner 가 fetch
      // 명령 자체를 stderr 에 dump 할 수 있어 URL 가 노출될 수 있다 — Census API 키는 무료·공공 키라
      // 위험도는 낮으나, 디버깅 시 의도적으로 활성화해야 한다는 점을 운영자가 인지해야 한다.
      const url = `${CENSUS_API_BASE}?get=B25064_001E,NAME&for=metropolitan%20statistical%20area/micropolitan%20statistical%20area:${config.cbsaCode}&key=${apiKey}`;
      const response = await fetchWithRetry(url);
      const data = await response.json();
      medianRent = parseCensusResponse(data);
    } catch (err) {
      errors.push({
        cityId,
        reason: `Census API fetch failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`,
      });
      continue;
    }

    if (medianRent === null) {
      errors.push({ cityId, reason: 'No median rent data found in Census response' });
      continue;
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

    const oldMedianRent = oldData?.rent?.censusMedian ?? null;
    let hasChanges = false;

    if (oldMedianRent !== medianRent) {
      fields.push('censusMedian');
      const pctChange = computePctChange(oldMedianRent, medianRent);
      changes.push({ cityId, field: 'rent.censusMedian', oldValue: oldMedianRent, newValue: medianRent, pctChange });
      hasChanges = true;
    }

    if (!opts.dryRun && hasChanges) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = {
        ...base,
        rent: { ...base.rent, censusMedian: medianRent },
      };

      try {
        await writeCity(cityId, updatedData, SOURCE);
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
    source: 'us_census',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
