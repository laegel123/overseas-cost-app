/**
 * _common.mjs 테스트.
 * TESTING.md §9-A.1 공통 헬퍼 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  setupTestEnv,
  createTempCityFile,
  readTempCityFile,
  tempCityExists,
  getTestDataDir,
  VALID_CITY_FIXTURE,
} from './setup';
import {
  fetchWithRetry,
  readCity,
  writeCity,
  getCityPath,
  getDataDir,
  redactSecretsInUrl,
  redactSecretsInBody,
  redactErrorMessage,
  createCitySeed,
  hasLegacySourceName,
  isTotalFailure,
} from '../_common.mjs';
import type { RefreshError, RefreshResult } from './_test-types';

setupTestEnv();

describe('getDataDir', () => {
  it('DATA_DIR 환경변수 반환', () => {
    const result = getDataDir();
    expect(result).toBe(process.env.DATA_DIR);
  });
});

describe('getCityPath', () => {
  it('정상 id: 경로 반환', () => {
    const result = getCityPath('vancouver');
    expect(result).toContain('vancouver.json');
  });

  it('빈 문자열: throws InvalidCityIdError', () => {
    expect(() => getCityPath('')).toThrow('invalid city id');
  });

  it('숫자로 시작: throws', () => {
    expect(() => getCityPath('123city')).toThrow('invalid city id format');
  });

  it('대문자 포함: throws', () => {
    expect(() => getCityPath('Vancouver')).toThrow('invalid city id format');
  });

  it('특수문자 포함: throws', () => {
    expect(() => getCityPath('city_name')).toThrow('invalid city id format');
  });

  it('path traversal (..): throws', () => {
    expect(() => getCityPath('../etc/passwd')).toThrow('invalid city id format');
  });

  it('하이픈 허용: 정상', () => {
    const result = getCityPath('san-francisco');
    expect(result).toContain('san-francisco.json');
  });
});

describe('readCity', () => {
  it('정상 파일: 파싱 + 반환', async () => {
    createTempCityFile('test-city', VALID_CITY_FIXTURE);
    const result = await readCity('test-city');
    expect(result.id).toBe('test-city');
    expect(result.name.ko).toBe('테스트');
  });

  it('파일 부재: throws CityNotFoundError', async () => {
    await expect(readCity('nonexistent')).rejects.toMatchObject({
      code: 'CITY_NOT_FOUND',
    });
  });

  it('깨진 JSON: throws CityParseError', async () => {
    const dataDir = getTestDataDir();
    fs.writeFileSync(path.join(dataDir, 'broken.json'), '{ invalid json }');

    await expect(readCity('broken')).rejects.toMatchObject({
      code: 'CITY_PARSE_FAILED',
    });
  });

  it('스키마 위반: throws CitySchemaError', async () => {
    createTempCityFile('invalid', { id: 'invalid' });

    await expect(readCity('invalid')).rejects.toMatchObject({
      code: 'CITY_SCHEMA_INVALID',
    });
  });

  it('경로 traversal 시도: throws InvalidCityIdError', async () => {
    await expect(readCity('../../etc/passwd')).rejects.toMatchObject({
      code: 'INVALID_CITY_ID',
    });
  });
});

describe('writeCity', () => {
  it('새 파일 작성', async () => {
    const source = { category: 'rent', name: 'Test', url: 'https://example.com' };
    await writeCity('new-city', { ...VALID_CITY_FIXTURE, id: 'new-city' } as any, source);

    expect(tempCityExists('new-city')).toBe(true);
    const written = readTempCityFile('new-city');
    expect(written.id).toBe('new-city');
  });

  it('기존 파일 덮어쓰기', async () => {
    createTempCityFile('existing', VALID_CITY_FIXTURE as any);

    const updated = { ...VALID_CITY_FIXTURE, id: 'existing', rent: { ...VALID_CITY_FIXTURE.rent, oneBed: 1000000 } };
    const source = { category: 'rent', name: 'Updated', url: 'https://updated.com' };
    await writeCity('existing', updated as any, source);

    const written = readTempCityFile('existing') as any;
    expect(written.rent.oneBed).toBe(1000000);
  });

  it('lastUpdated 자동 갱신', async () => {
    const source = { category: 'rent', name: 'Test', url: 'https://example.com' };
    await writeCity('auto-date', { ...VALID_CITY_FIXTURE, id: 'auto-date' } as any, source);

    const written = readTempCityFile('auto-date');
    // UTC 기준 — setSystemTime '2026-04-28T00:00:00+09:00' = UTC '2026-04-27T15:00:00Z'.
    expect(written.lastUpdated).toBe('2026-04-27');
  });

  it('sources[] 추가 (새 source)', async () => {
    const existingData = { ...VALID_CITY_FIXTURE, id: 'sources-test' };
    createTempCityFile('sources-test', existingData as any);

    const newSource = { category: 'food', name: 'New Food Source', url: 'https://food.com' };
    await writeCity('sources-test', existingData as any, newSource);

    const written = readTempCityFile('sources-test') as any;
    expect(written.sources).toHaveLength(2);
    expect(written.sources[1].name).toBe('New Food Source');
  });

  it('같은 source 있으면 accessedAt 만 갱신', async () => {
    const existingData = { ...VALID_CITY_FIXTURE, id: 'same-source' };
    createTempCityFile('same-source', existingData as any);

    const sameSource = { category: 'rent', name: 'Test Source', url: 'https://example.com' };
    await writeCity('same-source', existingData as any, sameSource);

    const written = readTempCityFile('same-source') as any;
    expect(written.sources).toHaveLength(1);
    expect(written.sources[0].accessedAt).toBe('2026-04-27');
  });

  it('sources 배열 — 한 호출로 여러 카테고리 누적 (vn_gso·ae_fcsc 패턴)', async () => {
    const existingData = { ...VALID_CITY_FIXTURE, id: 'multi-source' };
    createTempCityFile('multi-source', existingData as any);

    const sources = [
      { category: 'rent', name: 'Rent Src', url: 'https://rent.example.com' },
      { category: 'food', name: 'Food Src', url: 'https://food.example.com' },
      { category: 'transport', name: 'Transit Src', url: 'https://transit.example.com' },
    ];
    await writeCity('multi-source', existingData as any, sources);

    const written = readTempCityFile('multi-source') as any;
    // 기존 1개 + 새 3개 = 4개. 연쇄 writeCity 호출 시 발생하던 누락 버그 회귀 차단.
    expect(written.sources).toHaveLength(4);
    expect(written.sources.map((s: { name: string }) => s.name)).toEqual(
      expect.arrayContaining(['Test Source', 'Rent Src', 'Food Src', 'Transit Src']),
    );
  });

  it('legacyNames: 같은 category 의 구 이름 항목 제거 + 새 이름 append', async () => {
    const existingData = {
      ...VALID_CITY_FIXTURE,
      id: 'legacy-rename',
      sources: [
        { category: 'tuition', name: 'Old English Name', url: 'https://old.com', accessedAt: '2026-04-01' },
      ],
    };
    createTempCityFile('legacy-rename', existingData as any);

    const renamed = {
      category: 'tuition',
      name: '새 한국어 출처명 (정적 추정치)',
      url: 'https://new.com',
      legacyNames: ['Old English Name'],
    };
    await writeCity('legacy-rename', existingData as any, renamed);

    const written = readTempCityFile('legacy-rename') as any;
    expect(written.sources).toHaveLength(1);
    expect(written.sources[0].name).toBe('새 한국어 출처명 (정적 추정치)');
  });

  it('legacyNames: 다른 category 이거나 목록에 없는 이름은 무변경', async () => {
    const existingData = {
      ...VALID_CITY_FIXTURE,
      id: 'legacy-scoped',
      sources: [
        // 같은 이름이지만 category 가 달라 제거 대상 아님.
        { category: 'food', name: 'Old English Name', url: 'https://food.com', accessedAt: '2026-04-01' },
        { category: 'tuition', name: 'Keep Me', url: 'https://keep.com', accessedAt: '2026-04-01' },
      ],
    };
    createTempCityFile('legacy-scoped', existingData as any);

    const renamed = {
      category: 'tuition',
      name: '새 이름',
      url: 'https://new.com',
      legacyNames: ['Old English Name'],
    };
    await writeCity('legacy-scoped', existingData as any, renamed);

    const written = readTempCityFile('legacy-scoped') as any;
    expect(written.sources.map((s: { name: string }) => s.name)).toEqual([
      'Old English Name',
      'Keep Me',
      '새 이름',
    ]);
  });

  it('legacyNames: 2회 연속 실행해도 결과 동일 (멱등)', async () => {
    const existingData = {
      ...VALID_CITY_FIXTURE,
      id: 'legacy-idempotent',
      sources: [
        { category: 'visa', name: 'Old Visa Name', url: 'https://old.com', accessedAt: '2026-04-01' },
      ],
    };
    createTempCityFile('legacy-idempotent', existingData as any);

    const renamed = {
      category: 'visa',
      name: '새 비자 출처명',
      url: 'https://new.com',
      legacyNames: ['Old Visa Name'],
    };
    await writeCity('legacy-idempotent', existingData as any, renamed);
    const first = readTempCityFile('legacy-idempotent') as any;
    await writeCity('legacy-idempotent', first, renamed);
    const second = readTempCityFile('legacy-idempotent') as any;

    expect(second.sources).toHaveLength(1);
    expect(second.sources).toEqual(first.sources);
  });

  it('legacyNames 미지정: 기존 upsert 동작 불변 (구 이름 잔존)', async () => {
    const existingData = {
      ...VALID_CITY_FIXTURE,
      id: 'no-legacy',
      sources: [
        { category: 'tuition', name: 'Old English Name', url: 'https://old.com', accessedAt: '2026-04-01' },
      ],
    };
    createTempCityFile('no-legacy', existingData as any);

    const renamed = { category: 'tuition', name: '새 이름', url: 'https://new.com' };
    await writeCity('no-legacy', existingData as any, renamed);

    const written = readTempCityFile('no-legacy') as any;
    expect(written.sources).toHaveLength(2);
  });

  it('legacyNames 는 데이터에 기록되지 않음 (4개 필드만)', async () => {
    const existingData = { ...VALID_CITY_FIXTURE, id: 'legacy-not-persisted' };
    createTempCityFile('legacy-not-persisted', existingData as any);

    const renamed = {
      category: 'tuition',
      name: '새 이름',
      url: 'https://new.com',
      legacyNames: ['Old English Name'],
    };
    await writeCity('legacy-not-persisted', existingData as any, renamed);

    const written = readTempCityFile('legacy-not-persisted') as any;
    const entry = written.sources.find((s: { category: string }) => s.category === 'tuition');
    expect(Object.keys(entry).sort()).toEqual(['accessedAt', 'category', 'name', 'url']);
  });

  it('accessedAt 고정: 출처에 접속일이 있으면 실행 날짜 대신 그 날짜를 쓴다 (ADR-111)', async () => {
    const existingData = { ...VALID_CITY_FIXTURE, id: 'fixed-accessed' };
    createTempCityFile('fixed-accessed', existingData as any);

    await writeCity('fixed-accessed', existingData as any, [
      { category: 'transport', name: '교통공사', url: 'https://agency.example' },
      { category: 'transport', name: '택시 근거 문서', url: 'https://city.example/doc', accessedAt: '2026-12-17' },
    ]);

    const written = readTempCityFile('fixed-accessed') as any;
    const today = new Date().toISOString().slice(0, 10);
    const agency = written.sources.find((s: { name: string }) => s.name === '교통공사');
    const taxi = written.sources.find((s: { name: string }) => s.name === '택시 근거 문서');
    expect(agency.accessedAt).toBe(today);
    expect(taxi).toEqual({
      category: 'transport',
      name: '택시 근거 문서',
      url: 'https://city.example/doc',
      accessedAt: '2026-12-17',
    });
  });

  it('스키마 위반 데이터: throws', async () => {
    const invalidData = { id: 'invalid' };
    const source = { category: 'rent', name: 'Test', url: 'https://example.com' };

    await expect(writeCity('invalid', invalidData as any, source)).rejects.toMatchObject({
      code: 'CITY_SCHEMA_INVALID',
    });
  });

  it('디렉터리 부재 시 자동 생성', async () => {
    const testDir = getTestDataDir();
    const subDir = path.join(testDir, 'subdir');
    process.env.DATA_DIR = subDir;

    const source = { category: 'rent', name: 'Test', url: 'https://example.com' };
    await writeCity('nested-city', { ...VALID_CITY_FIXTURE, id: 'nested-city' } as any, source);

    expect(fs.existsSync(path.join(subDir, 'nested-city.json'))).toBe(true);

    process.env.DATA_DIR = testDir;
  });
});

describe('hasLegacySourceName', () => {
  const source = {
    category: 'tuition',
    name: '새 이름',
    url: 'https://new.com',
    legacyNames: ['Old English Name'],
  };

  it('같은 category 에 구 이름 항목이 있으면 true', () => {
    const sources = [{ category: 'tuition', name: 'Old English Name', url: 'x', accessedAt: '2026-04-01' }];
    expect(hasLegacySourceName(sources as any, source)).toBe(true);
  });

  it('이미 새 이름으로 이전됐으면 false (멱등 — 재실행 시 write 안 함)', () => {
    const sources = [{ category: 'tuition', name: '새 이름', url: 'x', accessedAt: '2026-04-01' }];
    expect(hasLegacySourceName(sources as any, source)).toBe(false);
  });

  it('category 가 다르면 false', () => {
    const sources = [{ category: 'food', name: 'Old English Name', url: 'x', accessedAt: '2026-04-01' }];
    expect(hasLegacySourceName(sources as any, source)).toBe(false);
  });

  it('legacyNames 미지정 / sources undefined → false', () => {
    const noLegacy = { category: 'tuition', name: '새 이름', url: 'https://new.com' };
    expect(hasLegacySourceName([] as any, noLegacy)).toBe(false);
    expect(hasLegacySourceName(undefined, source)).toBe(false);
  });
});

describe('fetchWithRetry', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('첫 시도 성공: response 반환, 재시도 없음', async () => {
    const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const result = await fetchWithRetry('https://example.com');
    expect(result.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('method/headers/body 옵션을 fetch 로 forward (POST API 지원)', async () => {
    const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    await fetchWithRetry('https://example.com/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ x: 1 }),
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, init] = mockFetch.mock.calls[0]!;
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ x: 1 }),
    });
    // signal 은 내부에서 합성되므로 truthy
    expect((init as RequestInit).signal).toBeDefined();
  });

  it('4xx 응답: 재시도 없이 즉시 throw', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('not found', { status: 404 }));

    await expect(fetchWithRetry('https://example.com')).rejects.toMatchObject({
      code: 'FETCH_RETRY_EXHAUSTED',
      message: expect.stringContaining('404'),
    });
  });

  it('maxRetries=0 이면 첫 시도만', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('Fails'));

    await expect(fetchWithRetry('https://example.com', { maxRetries: 0 })).rejects.toMatchObject({
      code: 'FETCH_RETRY_EXHAUSTED',
    });
  });

  // 재시도/backoff 로직 회귀 테스트.
  it('5xx 응답 후 성공: 재시도 동작 (attempts 카운트)', async () => {
    let attempt = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async () => {
      attempt += 1;
      if (attempt < 3) return new Response('temporary', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const result = await fetchWithRetry('https://example.com', { maxRetries: 3 });
    expect(result.ok).toBe(true);
    expect(attempt).toBe(3);
  }, 30000);

  it('429 (Rate limit) 도 5xx 와 동일하게 재시도 (transient)', async () => {
    let attempt = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async () => {
      attempt += 1;
      if (attempt < 2) return new Response('rate limited', { status: 429 });
      return new Response('ok', { status: 200 });
    });

    await fetchWithRetry('https://example.com', { maxRetries: 3 });
    expect(attempt).toBe(2);
  }, 30000);

  it('네트워크 에러 → 모든 시도 실패 시 maxRetries+1 회 호출', async () => {
    let attempt = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async () => {
      attempt += 1;
      throw new Error('Network down');
    });

    await expect(
      fetchWithRetry('https://example.com', { maxRetries: 2 }),
    ).rejects.toMatchObject({ code: 'FETCH_RETRY_EXHAUSTED' });
    // maxRetries=2 → 3회 시도 (initial + 2 retries).
    expect(attempt).toBe(3);
  }, 30000);

  // undici 는 연결 단계 실패를 모두 `TypeError: fetch failed` 로 던지고 원인은 cause.code 에만 둔다.
  // 2026-12-23 kr_molit 실패는 이 코드가 없어 연결 타임아웃인지 DNS 실패인지 로그로 가를 수 없었다 (ADR-118).
  it('네트워크 에러의 cause.code 를 문구에 붙인다 — cause.message(접속 IP 포함) 는 넣지 않는다', async () => {
    const cause = Object.assign(
      new Error('Connect Timeout Error (attempted address: 10.0.0.1:443, timeout: 10000ms)'),
      { code: 'UND_ERR_CONNECT_TIMEOUT' },
    );
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause }));

    await expect(
      fetchWithRetry('https://example.com/api?serviceKey=SECRET-123', { maxRetries: 0 }),
    ).rejects.toMatchObject({
      code: 'FETCH_RETRY_EXHAUSTED',
      message:
        'fetch failed after 1 attempts: fetch failed (UND_ERR_CONNECT_TIMEOUT) https://example.com/api?serviceKey=***REDACTED***',
    });
  });

  it('cause.code 가 없는 네트워크 에러는 기존 문구 그대로', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(fetchWithRetry('https://example.com', { maxRetries: 0 })).rejects.toMatchObject({
      message: 'fetch failed after 1 attempts: fetch failed https://example.com/',
    });
  });
});

describe('redactSecretsInUrl', () => {
  it('serviceKey 마스킹', () => {
    expect(redactSecretsInUrl('https://api.example.com/path?serviceKey=abc123&LAWD=11000')).toBe(
      'https://api.example.com/path?serviceKey=***REDACTED***&LAWD=11000'
    );
  });

  it('apiKey / apikey / api_key 모두 마스킹 (case insensitive)', () => {
    expect(redactSecretsInUrl('https://x.com/?apikey=AAA')).toContain('***REDACTED***');
    expect(redactSecretsInUrl('https://x.com/?api_Key=AAA')).toContain('***REDACTED***');
    expect(redactSecretsInUrl('https://x.com/?ApiKey=AAA')).toContain('***REDACTED***');
  });

  it('민감하지 않은 파라미터는 유지', () => {
    expect(redactSecretsInUrl('https://x.com/?LAWD_CD=11680&numOfRows=100')).toBe(
      'https://x.com/?LAWD_CD=11680&numOfRows=100'
    );
  });

  it('잘못된 URL 은 원본 반환', () => {
    expect(redactSecretsInUrl('not a url')).toBe('not a url');
  });
});

describe('redactSecretsInBody', () => {
  // POST body 의 API 키 마스킹.
  it('registrationkey 마스킹 (us_bls 패턴)', () => {
    const body = JSON.stringify({ seriesid: ['APU0100709112'], registrationkey: 'secret-key-123', startyear: 2025 });
    expect(redactSecretsInBody(body)).toContain('"registrationkey":"***REDACTED***"');
    expect(redactSecretsInBody(body)).not.toContain('secret-key-123');
    expect(redactSecretsInBody(body)).toContain('"seriesid"');
  });

  it('apiKey / apikey / api_key 모두 마스킹 (case insensitive)', () => {
    expect(redactSecretsInBody('{"apikey":"AAA"}')).toContain('***REDACTED***');
    expect(redactSecretsInBody('{"api_Key":"AAA"}')).toContain('***REDACTED***');
    expect(redactSecretsInBody('{"ApiKey":"AAA"}')).toContain('***REDACTED***');
  });

  it('appId / token / serviceKey 마스킹 (다른 fetcher 패턴)', () => {
    expect(redactSecretsInBody('{"appId":"X"}')).toContain('***REDACTED***');
    expect(redactSecretsInBody('{"token":"Y"}')).toContain('***REDACTED***');
    expect(redactSecretsInBody('{"serviceKey":"Z"}')).toContain('***REDACTED***');
  });

  it('민감하지 않은 키는 유지', () => {
    const body = '{"seriesid":["A","B"],"startyear":2025,"endyear":2026}';
    expect(redactSecretsInBody(body)).toBe(body);
  });
});

describe('redactErrorMessage (URL + body 자동 마스킹)', () => {
  // 미래 회귀 차단: undici 에러 메시지에 request body 단편이 박혀 들어와도 secret 노출 X.
  // `fetchWithRetry` 가 모든 에러를 본 함수 거쳐 throw 하므로 caller 가 잊어도 안전.
  it('에러 메시지의 URL secret 마스킹', () => {
    const msg = 'fetch failed: https://api.example.com?serviceKey=ABC123';
    const out = redactErrorMessage(msg);
    expect(out).not.toContain('ABC123');
    expect(out).toContain('***REDACTED***');
  });

  it('에러 메시지에 박힌 JSON body secret 도 자동 마스킹 (us_bls registrationkey)', () => {
    const msg = 'fetch failed: body={"seriesid":["A"],"registrationkey":"secret-AAA"}';
    const out = redactErrorMessage(msg);
    expect(out).not.toContain('secret-AAA');
    expect(out).toContain('"registrationkey":"***REDACTED***"');
  });

  it('URL + body 가 동시에 박혀 있어도 양쪽 모두 마스킹', () => {
    const msg = 'POST https://api.example.com?token=URL_TOK body={"apikey":"BODY_SEC"}';
    const out = redactErrorMessage(msg);
    expect(out).not.toContain('URL_TOK');
    expect(out).not.toContain('BODY_SEC');
    expect((out.match(/\*\*\*REDACTED\*\*\*/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('민감하지 않은 메시지는 변형 X', () => {
    const msg = 'HTTP 500 internal server error';
    expect(redactErrorMessage(msg)).toBe(msg);
  });
});

describe('createCitySeed', () => {
  it('config 의 메타 + 0/null 초기 값 반환', () => {
    const seed = createCitySeed({
      id: 'seoul',
      name: { ko: '서울', en: 'Seoul' },
      country: 'KR',
      currency: 'KRW',
      region: 'asia',
    });
    expect(seed.id).toBe('seoul');
    expect(seed.region).toBe('asia');
    expect(seed.rent.share).toBeNull();
    expect(seed.food.restaurantMeal).toBe(0);
    expect(seed.transport.monthlyPass).toBe(0);
    expect(seed.sources).toEqual([]);
  });
});

describe('isTotalFailure (ADR-078)', () => {
  const base: RefreshResult = {
    source: 'ca_cmhc',
    cities: [],
    fields: [],
    changes: [],
    errors: [],
  };
  const noRentData = (cityId: string): RefreshError => ({
    cityId,
    reason: 'No rent data found in StatCan response',
  });

  it('갱신 0 + 에러 3건 → true (ca_cmhc 벡터 결함의 실제 형태)', () => {
    const result: RefreshResult = {
      ...base,
      errors: [noRentData('vancouver'), noRentData('toronto'), noRentData('montreal')],
    };
    expect(isTotalFailure(result)).toBe(true);
  });

  it('갱신 0 + 에러 0건 → false (평상시 무변동 — 모든 cron 이 빨간불이 되면 안 됨)', () => {
    expect(isTotalFailure(base)).toBe(false);
  });

  it('갱신 2 + 에러 1건 → false (부분 실패는 기존 정책대로 exit 0)', () => {
    const result: RefreshResult = {
      ...base,
      cities: ['vancouver', 'toronto'],
      errors: [noRentData('montreal')],
    };
    expect(isTotalFailure(result)).toBe(false);
  });

  it('갱신 0 + 에러 1건 → true (경계)', () => {
    expect(isTotalFailure({ ...base, errors: [noRentData('montreal')] })).toBe(true);
  });

  it('갱신 0 + 에러 0 + 경고 3건 → false (2026-09-21 ca_statcan 실패가 경고로 옮겨진 뒤의 모습)', () => {
    const result: RefreshResult = {
      ...base,
      warnings: [
        { cityId: 'vancouver', reason: 'StatCan API 실패, 정적값 사용' },
        { cityId: 'toronto', reason: 'StatCan API 실패, 정적값 사용' },
        { cityId: 'montreal', reason: 'StatCan API 실패, 정적값 사용' },
      ],
    };
    expect(isTotalFailure(result)).toBe(false);
  });

  it('갱신 0 + 에러 1 + 경고 2건 → true (경고가 진짜 실패를 가리지 않음)', () => {
    const result: RefreshResult = {
      ...base,
      errors: [noRentData('montreal')],
      warnings: [
        { cityId: 'vancouver', reason: 'StatCan API 실패, 정적값 사용' },
        { cityId: 'toronto', reason: 'StatCan API 실패, 정적값 사용' },
      ],
    };
    expect(isTotalFailure(result)).toBe(true);
  });

  it('warnings 필드 없음 (미이전 fetcher 의 기존 형태) → 기존 결과와 동일', () => {
    expect('warnings' in base).toBe(false);
    expect(isTotalFailure(base)).toBe(false);
    expect(isTotalFailure({ ...base, errors: [noRentData('montreal')] })).toBe(true);
  });

  it('undefined / null / {} / cities 가 배열이 아닌 값 → false (판정 불가를 실패로 단정 안 함)', () => {
    expect(isTotalFailure(undefined)).toBe(false);
    expect(isTotalFailure(null)).toBe(false);
    expect(isTotalFailure({} as unknown as RefreshResult)).toBe(false);
    expect(isTotalFailure({ ...base, cities: 'vancouver' as unknown as string[] })).toBe(false);
    expect(
      isTotalFailure({
        ...base,
        cities: ['vancouver'],
        errors: undefined as unknown as RefreshError[],
      }),
    ).toBe(false);
  });
});
