/**
 * scripts/refresh/ 공통 헬퍼.
 * Node 20 native ESM + native fetch.
 */

import { readFile, writeFile, mkdir, rename, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * DATA_DIR 환경 변수로 override 가능 (테스트용).
 * 기본값: 'data/cities'
 */
export function getDataDir() {
  return process.env.DATA_DIR ?? 'data/cities';
}

/**
 * 도시 파일 경로 반환. path traversal 차단.
 * @param {string} id
 * @returns {string}
 */
export function getCityPath(id) {
  if (typeof id !== 'string' || id.length === 0) {
    throw createInvalidCityIdError(`invalid city id: empty or non-string`);
  }
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw createInvalidCityIdError(`invalid city id format: ${id}`);
  }
  const dataDir = getDataDir();
  const filePath = join(dataDir, `${id}.json`);
  const resolved = resolve(filePath);
  const resolvedDataDir = resolve(dataDir);
  if (!resolved.startsWith(resolvedDataDir)) {
    throw createInvalidCityIdError(`path traversal attempt: ${id}`);
  }
  return filePath;
}

/**
 * @typedef {Object} RefreshChange 단일 numeric 필드 변경 — fetcher 가 produce.
 * @property {string} cityId
 * @property {string} field 점 표기 경로 (e.g. 'rent.studio', 'food.groceries.milk1L', 'tuition[0].annual')
 * @property {number | null} oldValue
 * @property {number | null} newValue
 * @property {number} pctChange 변동률 (0.05 = 5%, computePctChange 결과)
 */

/**
 * @typedef {Object} RefreshError 그 도시에 대해 **신뢰할 수 있는 값을 내지 못함** — 대체값(STATIC)
 * 없음, Unknown city, 기존 파일 읽기 실패, write 실패, 파싱 실패 후 대체 경로 없음 등.
 * `isTotalFailure` 판정 대상이므로 결과값이 유효한 경고는 `RefreshWarning` 으로 보낸다 (ADR-079).
 * @property {string} cityId
 * @property {string} reason
 */

/**
 * @typedef {Object} RefreshWarning 결과값은 유효하지만(정적값·기존값·실값) **출처 이상 또는 품질
 * 의심** — 도달성 확인 실패, 실 fetch 실패 후 STATIC 대체, 보조 호출 실패, 데이터 품질 의심 등.
 * 종료 코드에 영향 없고 `_run.mjs` 가 `::warning::` annotation 으로 노출한다 (ADR-079).
 * @property {string} cityId
 * @property {string} reason
 */

/**
 * @typedef {Object} RefreshResult 모든 fetcher 의 default export 반환 타입.
 * @property {string} source
 * @property {string[]} cities
 * @property {string[]} fields
 * @property {RefreshChange[]} changes
 * @property {RefreshError[]} errors
 * @property {RefreshWarning[]} [warnings] 선택 — 미이전 fetcher 가 계약 위반이 되지 않도록
 * optional 이다. `_run.mjs` 는 `result?.warnings ?? []` 로 읽는다.
 */

/**
 * refresh 결과가 "대상 전부 실패" 인지 판정한다.
 *
 * "일부 도시만 실패" 와 "대상 전부 실패" 를 구분하기 위한 순수 함수 — `_run.mjs` 가 종료 코드를
 * 가르는 데 쓴다. `ca_cmhc` 가 잘못된 StatCan 벡터로 3개 도시 **전부** 실패하면서도 errors 배열에만
 * 기록해 exit 0 으로 끝났고, 월 1회 cron 이 매번 초록불이라 결함이 수개월간 보이지 않았다 (ADR-078).
 *
 * `_run.mjs` 가 top-level await CLI 라 jest 로 import 할 수 없어 판정 로직만 여기로 분리했다.
 *
 * 에러가 0건이면 갱신 0건이어도 실패가 아니다 — 값 변동이 없어 `cities` 가 비는 것은 대부분
 * fetcher 의 평상시 정상 상태이고, 이를 실패로 보면 모든 refresh 워크플로우가 빨간불이 된다.
 *
 * `warnings` 는 판정 대상이 아니다 — 결과값이 유효한 경고이므로 갱신 0 + warnings 만 있으면
 * 전부 실패가 아니다 (ADR-079).
 *
 * @param {RefreshResult | null | undefined} result
 * @returns {boolean}
 */
export function isTotalFailure(result) {
  // 형태를 알 수 없는 결과는 판정 불가 — 실패로 단정하지 않는다.
  if (!result || !Array.isArray(result.cities) || !Array.isArray(result.errors)) {
    return false;
  }
  return result.cities.length === 0 && result.errors.length > 0;
}

const BACKOFF_BASE_MS = 1000;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_TIMEOUT_MS = 30000;

/**
 * exponential backoff retry (1s, 2s, 4s) 로 fetch.
 * 5xx → 재시도, 4xx → 즉시 throw.
 * `method`, `headers`, `body` 등 표준 RequestInit 옵션 모두 fetch 로 forward.
 * @param {string} url
 * @param {RequestInit & {maxRetries?: number, timeoutMs?: number}} [opts]
 * @returns {Promise<Response>}
 */
export async function fetchWithRetry(url, opts = {}) {
  const { maxRetries = DEFAULT_MAX_RETRIES, timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...fetchInit } =
    opts;
  // 에러 메시지에 노출되는 URL 은 항상 마스킹 (undici 가 message 에 원본 URL 포함 가능 — API 키 누출 방어).
  const safeUrl = redactSecretsInUrl(url);
  const sanitizeMsg = (msg) => (msg ? redactErrorMessage(String(msg)) : 'unknown error');

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    let cleanupSignal = () => {};

    try {
      let signal;
      if (externalSignal) {
        const combined = combineSignals(externalSignal, controller.signal);
        signal = combined.signal;
        cleanupSignal = combined.cleanup;
      } else {
        signal = controller.signal;
      }

      const response = await fetch(url, { ...fetchInit, signal });

      if (response.ok) {
        return response;
      }

      // 429 (Too Many Requests) 는 transient — backoff 로 재시도. 다른 4xx 는 즉시 throw.
      // TODO(v1.x): Retry-After 헤더 존중 — 현재는 1s/2s/4s 고정 backoff 만 사용.
      // data.go.kr / StatCan 등 공공 API 는 Retry-After 미제공이라 v1.0 영향 X.
      if (response.status === 429) {
        lastError = new Error(`HTTP 429`);
      } else if (response.status >= 400 && response.status < 500) {
        throw createFetchRetryExhaustedError(
          `HTTP ${response.status} (client error, no retry) ${safeUrl}`,
          attempt,
        );
      } else {
        lastError = new Error(`HTTP ${response.status}`);
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        if (externalSignal?.aborted) {
          throw createFetchTimeoutError(`request aborted by caller ${safeUrl}`);
        }
        throw createFetchTimeoutError(`request timed out after ${timeoutMs}ms ${safeUrl}`);
      }

      if (err?.code === 'FETCH_RETRY_EXHAUSTED' || err?.code === 'FETCH_TIMEOUT') {
        throw err;
      }

      lastError = err;
    } finally {
      // attempt 종료 시 timeout / externalSignal listener 정리 (성공 / 5xx / 네트워크 에러 모두).
      clearTimeout(timeoutId);
      cleanupSignal();
    }

    if (attempt < maxRetries) {
      const backoffMs = BACKOFF_BASE_MS * Math.pow(2, attempt);
      await sleep(backoffMs);
    }
  }

  // undici 는 연결 단계 실패를 모두 `fetch failed` 로 던지고 원인은 cause.code 에만 둔다
  // (UND_ERR_CONNECT_TIMEOUT·ENOTFOUND·ECONNRESET 등). 코드만 붙인다 — cause.message 는 접속 IP 를 담는다 (ADR-118).
  const causeCode = lastError?.cause?.code;
  const lastMessage = typeof causeCode === 'string' ? `${lastError?.message} (${causeCode})` : lastError?.message;
  throw createFetchRetryExhaustedError(
    `fetch failed after ${maxRetries + 1} attempts: ${sanitizeMsg(lastMessage)} ${safeUrl}`,
    maxRetries + 1,
  );
}

/**
 * 도시 JSON 읽기.
 * @param {string} id
 * @returns {Promise<import('../../src/types/city').CityCostData>}
 */
export async function readCity(id) {
  const filePath = getCityPath(id);

  let content;
  try {
    content = await readFile(filePath, 'utf-8');
  } catch (err) {
    if (err?.code === 'ENOENT') {
      throw createCityNotFoundError(`city file not found: ${id}`);
    }
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    throw createCityParseError(`invalid JSON in city file: ${id}`, err);
  }

  const validated = validateCityData(parsed, id);
  return validated;
}

/**
 * @typedef {Object} SourceDescriptor writeCity 에 넘기는 출처 디스크립터.
 * @property {string} category 'rent' | 'food' | 'transport' | 'tuition' | 'tax' | 'visa'
 * @property {string} name 표시용 출처명. 기관 고유명은 원어, 우리가 짓는 서술형 문구는 한국어 (ADR-070).
 * @property {string} url
 * @property {string[]} [legacyNames] 이 출처의 구 이름들. 같은 category 의 해당 이름 항목을 제거한 뒤
 *   현재 name 으로 upsert 한다 — 출처명 변경 시 구/신 항목이 중복 누적되는 것을 막는다 (ADR-070).
 *   데이터에는 기록되지 않는다.
 * @property {string} [accessedAt] 고정 접속일 (YYYY-MM-DD). 실행마다 다시 확인하지 않는 정적 값의 근거 문서에
 *   쓴다 — 사람이 문서를 확인한 날을 남기고, 실행 날짜로 덮어쓰지 않는다 (ADR-111). 없으면 실행 날짜.
 */

/**
 * 데이터에 이 출처의 구 이름(`legacyNames`) 항목이 남아 있는지 판정.
 *
 * fetcher 는 숫자 값이 바뀐 도시만 writeCity 로 쓰므로, 출처명만 바꾸면 값이 고정된
 * 정적 출처(universities·visas)에서는 이름 이전이 영원히 일어나지 않는다. fetcher 가
 * 본 함수로 "이전이 남았는가" 를 확인해 값 변동이 없어도 한 번은 쓰게 한다 (ADR-070).
 * 이전이 끝나면 false 를 반환하므로 이후 실행은 다시 no-op — 멱등.
 *
 * @param {import('../../src/types/city').CitySource[] | undefined} sources
 * @param {SourceDescriptor} source
 * @returns {boolean}
 */
export function hasLegacySourceName(sources, source) {
  const legacyNames = source.legacyNames ?? [];
  if (legacyNames.length === 0) return false;
  return (sources ?? []).some(
    (s) => s.category === source.category && legacyNames.includes(s.name),
  );
}

/**
 * 도시 JSON 쓰기 (atomic write).
 *
 * `source` 가 배열이면 한 번의 호출로 여러 카테고리 sources 를 누적 갱신.
 * 동일 파일에 writeCity 를 연쇄 호출하면 두 번째 이후의 호출이 디스크에 저장된
 * 첫 호출의 sources 를 덮어쓰므로 (in-memory data 만 바라보기 때문),
 * 단일 호출에서 배열을 넘기는 방식이 vn_gso·ae_fcsc 같은 복수 카테고리 fetcher 의 정답.
 *
 * @param {string} id
 * @param {import('../../src/types/city').CityCostData} data
 * @param {SourceDescriptor | SourceDescriptor[]} source
 * @returns {Promise<void>}
 */
export async function writeCity(id, data, source) {
  const filePath = getCityPath(id);
  const dir = dirname(filePath);

  await mkdir(dir, { recursive: true });

  // UTC 기준 — GitHub Actions 가 UTC 로 실행되므로 KST 와 9시간 차이로 인한 날짜 불일치 방지.
  const now = new Date().toISOString().slice(0, 10);
  const sourceList = Array.isArray(source) ? source : [source];
  let nextSources = data.sources;
  for (const s of sourceList) {
    nextSources = updateSources(nextSources, s, now);
  }
  const updatedData = {
    ...data,
    lastUpdated: now,
    sources: nextSources,
  };

  validateCityData(updatedData, id);

  // 동일 디렉터리 내 tmp 파일 — cross-device rename (EXDEV) 방어. 이름은 .tmp- prefix 로 readdir 필터링.
  const tmpPath = join(dir, `.tmp-${randomUUID()}.json`);
  const content = JSON.stringify(updatedData, null, 2) + '\n';

  await writeFile(tmpPath, content, 'utf-8');
  await rename(tmpPath, filePath);
}

/**
 * sources 배열 업데이트. 같은 category+name 이면 accessedAt 만 갱신.
 *
 * `newSource.legacyNames` 가 있으면 upsert 전에 같은 category 의 구 이름 항목을 제거한다.
 * updateSources 는 category+name 으로 항목을 식별하므로 이름만 바꾸면 구 항목이 남아
 * 도시마다 출처가 중복된다 (ADR-070).
 *
 * @param {import('../../src/types/city').CitySource[] | undefined} sources
 * @param {SourceDescriptor} newSource
 * @param {string} accessedAt
 * @returns {import('../../src/types/city').CitySource[]}
 */
function updateSources(sources, newSource, accessedAt) {
  const legacyNames = newSource.legacyNames ?? [];
  const existing = (sources ?? []).filter(
    (s) => !(s.category === newSource.category && legacyNames.includes(s.name)),
  );
  const idx = existing.findIndex(
    (s) => s.category === newSource.category && s.name === newSource.name,
  );

  const entry = {
    category: newSource.category,
    name: newSource.name,
    url: newSource.url,
    accessedAt: newSource.accessedAt ?? accessedAt,
  };

  if (idx >= 0) {
    const updated = [...existing];
    updated[idx] = entry;
    return updated;
  }

  return [...existing, entry];
}

/**
 * 도시 데이터 스키마 검증 — 구조·필수 필드만 (writeCity 진입 시점).
 *
 * 의도: refresh 스크립트가 실제 값을 쓰기 직전 단계 — 일부 필드는 0 / null 가능 (예: 환율 fetch
 * 실패 fallback 시점). 정확한 양수 검증은 빌드 시 `scripts/validate_cities.mjs` 에서 별도로 수행.
 * (writeCity = 부분 갱신 허용, validate_cities = 최종 production data 강검증)
 *
 * @param {unknown} data
 * @param {string} ctxId
 * @returns {import('../../src/types/city').CityCostData}
 */
export function validateCityData(data, ctxId) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw createCitySchemaError(`city data must be an object: ${ctxId}`);
  }

  const obj = data;

  const requiredStrings = ['id', 'country', 'currency', 'region', 'lastUpdated'];
  for (const key of requiredStrings) {
    if (typeof obj[key] !== 'string' || obj[key].length === 0) {
      throw createCitySchemaError(`${ctxId}.${key}: missing or invalid`);
    }
  }

  // build_data.mjs / validate_cities.mjs / getCityPath 와 동일한 id 포맷 검증.
  if (!/^[a-z][a-z0-9-]*$/.test(obj.id)) {
    throw createCitySchemaError(`${ctxId}.id: invalid format "${obj.id}"`);
  }
  // 잘못된 파일 (e.g. seoul.json 에 id: 'tokyo') 차단.
  if (obj.id !== ctxId) {
    throw createCitySchemaError(
      `${ctxId}.id: id field mismatch (expected "${ctxId}", got "${obj.id}")`,
    );
  }

  if (typeof obj.name !== 'object' || obj.name === null) {
    throw createCitySchemaError(`${ctxId}.name: missing or invalid`);
  }
  if (
    typeof obj.name.ko !== 'string' ||
    obj.name.ko.length === 0 ||
    typeof obj.name.en !== 'string' ||
    obj.name.en.length === 0
  ) {
    throw createCitySchemaError(`${ctxId}.name: ko and en required (non-empty)`);
  }

  for (const section of ['rent', 'food', 'transport']) {
    if (typeof obj[section] !== 'object' || obj[section] === null) {
      throw createCitySchemaError(`${ctxId}.${section}: missing or invalid`);
    }
  }

  if (!Array.isArray(obj.sources) || obj.sources.length === 0) {
    throw createCitySchemaError(`${ctxId}.sources: must be non-empty array`);
  }

  return data;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * StatCan WDS API 응답 파싱 — `getDataFromVectorsAndLatestNPeriods` 표준 응답.
 * vectorId → 최신 numeric value Map.
 * @param {unknown} data
 * @returns {Map<string, number>} key 형식: `v${vectorId}`
 */
export function parseStatCanResponse(data) {
  const result = new Map();
  if (!Array.isArray(data)) return result;
  for (const item of data) {
    const vectorId = item?.object?.vectorId?.toString();
    const dataPoints = item?.object?.vectorDataPoint;
    if (!vectorId || !Array.isArray(dataPoints)) continue;
    const latestPoint = dataPoints[dataPoints.length - 1];
    const value = parseFloat(latestPoint?.value);
    if (Number.isFinite(value) && value > 0) {
      result.set(`v${vectorId}`, value);
    }
  }
  return result;
}

/**
 * URL 의 민감한 쿼리 파라미터 (API key 류) 를 마스킹.
 * 로그·에러 메시지에 URL 노출 시 사용. fetch 호출 자체는 원본 URL 사용.
 * @param {string} url
 * @returns {string} 마스킹된 URL
 */
export function redactSecretsInUrl(url) {
  // jp_estat 의 appId, sg_data_gov 의 api_key 등 후속 step 출처도 포함.
  const SECRET_PARAMS = /^(serviceKey|api_?Key|apikey|key|token|access_?Token|registrationkey|app_?Id|app_?key)$/i;
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (SECRET_PARAMS.test(k)) u.searchParams.set(k, '***REDACTED***');
    }
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * JSON POST body 의 민감한 키 (registrationkey 등) 를 마스킹.
 *
 * `redactSecretsInUrl` 은 URL query 만 다루므로 `us_bls.mjs` 처럼 POST body 에 API 키를 보내는
 * fetcher 가 디버깅 중 body 를 로깅하면 키가 노출된다. 본 헬퍼는 (1) caller 가 명시적으로 body
 * 를 로깅할 때 직접 호출하거나, (2) `redactErrorMessage` 가 자동 적용해 fetch 에러에 body
 * 단편이 섞여 들어와도 안전 처리한다.
 *
 * 키 이름 정규식 매칭 — JSON 구조 파싱은 안 함 (depth 제한 없는 객체 안전 보장 어려움).
 *
 * @param {string} body JSON 직렬화된 문자열 또는 JSON 단편이 박힌 임의 문자열
 * @returns {string} 마스킹된 문자열
 */
export function redactSecretsInBody(body) {
  // SECRET_KEYS 는 redactSecretsInUrl 의 SECRET_PARAMS 와 동일 단어를 키 이름으로 가정.
  // JSON 의 key:value 쌍 ("key": "value") 매칭 — value 는 모든 quote 문자 허용.
  return body.replace(
    /"(serviceKey|api_?Key|apikey|key|token|access_?Token|registrationkey|app_?Id|app_?key)"\s*:\s*"[^"]*"/gi,
    '"$1":"***REDACTED***"',
  );
}

/**
 * 에러 메시지 안에 박혀 있는 URL 의 secret 쿼리 + body 단편의 secret JSON 키도 마스킹.
 * undici 등이 던지는 에러는 원본 URL 또는 request body 단편을 메시지에 포함할 수 있으므로
 * `fetchWithRetry` 가 에러를 throw 하기 전에 본 함수를 거쳐 누출 방지.
 * @param {string} message
 * @returns {string}
 */
export function redactErrorMessage(message) {
  const urlMasked = message.replace(/https?:\/\/[^\s'"]+/g, (m) => redactSecretsInUrl(m));
  return redactSecretsInBody(urlMasked);
}

/**
 * 두 AbortSignal 중 하나라도 abort 시 새 controller.signal 도 abort.
 * retry 루프에서 반복 호출되므로 listener 누적을 막기 위해 cleanup 함수도 반환.
 * @returns {{signal: AbortSignal, cleanup: () => void}}
 */
function combineSignals(signal1, signal2) {
  const controller = new AbortController();

  if (signal1.aborted || signal2.aborted) {
    controller.abort();
    return { signal: controller.signal, cleanup: () => {} };
  }

  // listener 정리는 cleanup 단일 경로 — abort 발화 시에도 호출자 finally 에서 cleanup 이 실행됨.
  // ({ once: true } 미사용 — 발화·미발화 양쪽 cleanup 통일 + removeEventListener idempotent.)
  const abort = () => controller.abort();
  signal1.addEventListener('abort', abort);
  signal2.addEventListener('abort', abort);

  const cleanup = () => {
    signal1.removeEventListener('abort', abort);
    signal2.removeEventListener('abort', abort);
  };

  return { signal: controller.signal, cleanup };
}

/**
 * 도시 seed 데이터 생성 — refresh 스크립트 초기화용 (도시 JSON 파일 부재 시).
 *
 * **반환된 객체는 의도적으로 invalid 상태**: `lastUpdated: ''` + `sources: []` 가
 * `validateCityData` 를 통과하지 못한다. 이는 caller (refresh 스크립트) 가
 * `writeCity` 호출 시 양쪽 필드를 채우도록 강제하는 안전망 역할.
 *
 * 정상 흐름: createCitySeed → caller 가 numeric 필드 채움 → writeCity 가 lastUpdated 갱신 +
 * updateSources 로 sources 추가 → validateCityData 통과 → 파일 저장.
 *
 * 외부 호출 금지 — refresh 스크립트 내부에서만 사용 (writeCity 의 updateSources 통과 후에만 valid).
 *
 * **placeholder 정책**:
 *  - `rent.*` 는 `null` — `iterNumericFields` 가 null 을 명시적으로 지원하고 fetcher 들이
 *    "데이터 부재" 와 "값 0" 을 구분해야 하기 때문 (예: us_hud 가 share 를 censusMedian 만
 *    있고 직접값 부재 시 null 유지).
 *  - `food.*` / `transport.*` 는 `0` — schema 가 양수 number 만 허용 (null 미허용) 이라 0 으로
 *    초기화. fetcher 후속 갱신 시 `classifyChange(0, value)` 가 'new' 를 반환해 PR 검토 강제
 *    (`detect_outliers::HAS_NEW`, _outlier.mjs:47).
 *
 * @param {{id: string, name: {ko: string, en: string}, country: string, currency: string, region: string}} config
 * @returns {import('../../src/types/city').CityCostData}
 * @internal
 */
export function createCitySeed(config) {
  return {
    id: config.id,
    name: config.name,
    country: config.country,
    currency: config.currency,
    region: config.region,
    lastUpdated: '',
    rent: { share: null, studio: null, oneBed: null, twoBed: null },
    food: {
      restaurantMeal: 0,
      cafe: 0,
      groceries: {
        milk1L: 0,
        eggs12: 0,
        rice1kg: 0,
        chicken1kg: 0,
        bread: 0,
      },
    },
    transport: { monthlyPass: 0, singleRide: 0, taxiBase: 0 },
    sources: [],
  };
}

function createFetchRetryExhaustedError(message, retryCount) {
  const err = new Error(message);
  err.name = 'FetchRetryExhaustedError';
  err.code = 'FETCH_RETRY_EXHAUSTED';
  err.retryCount = retryCount;
  return err;
}

function createFetchTimeoutError(message) {
  const err = new Error(message);
  err.name = 'FetchTimeoutError';
  err.code = 'FETCH_TIMEOUT';
  return err;
}

function createCityNotFoundError(message) {
  const err = new Error(message);
  err.name = 'CityNotFoundError';
  err.code = 'CITY_NOT_FOUND';
  return err;
}

function createCityParseError(message, cause) {
  const err = new Error(message);
  err.name = 'CityParseError';
  err.code = 'CITY_PARSE_FAILED';
  err.cause = cause;
  return err;
}

function createCitySchemaError(message) {
  const err = new Error(message);
  err.name = 'CitySchemaError';
  err.code = 'CITY_SCHEMA_INVALID';
  return err;
}

function createInvalidCityIdError(message) {
  const err = new Error(message);
  err.name = 'InvalidCityIdError';
  err.code = 'INVALID_CITY_ID';
  return err;
}

export function createMissingApiKeyError(message) {
  const err = new Error(message);
  err.name = 'MissingApiKeyError';
  err.code = 'MISSING_API_KEY';
  return err;
}
