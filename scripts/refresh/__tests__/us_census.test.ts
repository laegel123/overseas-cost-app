/**
 * us_census.mjs 테스트.
 * TESTING.md §9-A.3 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshUsCensus, {
  parseCensusResponse,
  CITY_CONFIGS,
  SOURCE,
} from '../us_census.mjs';
import { isTotalFailure } from '../_common.mjs';

let originalDataDir: string | undefined;
let originalApiKey: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-us-census-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  originalApiKey = process.env.US_CENSUS_API_KEY;
  process.env.DATA_DIR = path.join(testDir, 'cities');
  process.env.US_CENSUS_API_KEY = 'test-api-key';
});

afterEach(() => {
  if (testDir && testDir.includes('test-us-census-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  process.env.US_CENSUS_API_KEY = originalApiKey;
  jest.restoreAllMocks();
});

const VALID_CENSUS_RESPONSE = [
  ['B25064_001E', 'NAME'],
  ['1850', 'New York-Newark-Jersey City, NY-NJ-PA Metro Area'],
];

describe('parseCensusResponse', () => {
  it('정상 응답 파싱: 첫 번째 값 추출', () => {
    const result = parseCensusResponse(VALID_CENSUS_RESPONSE);
    expect(result).toBe(1850);
  });

  it('빈 배열: null 반환', () => {
    const result = parseCensusResponse([]);
    expect(result).toBeNull();
  });

  it('헤더만: null 반환', () => {
    const result = parseCensusResponse([['B25064_001E', 'NAME']]);
    expect(result).toBeNull();
  });

  it('null/undefined: null 반환', () => {
    expect(parseCensusResponse(null)).toBeNull();
    expect(parseCensusResponse(undefined)).toBeNull();
  });

  it('유효하지 않은 값: null 반환', () => {
    const data = [
      ['B25064_001E', 'NAME'],
      ['abc', 'Test Metro'],
    ];
    const result = parseCensusResponse(data);
    expect(result).toBeNull();
  });

  it('음수 값: null 반환', () => {
    const data = [
      ['B25064_001E', 'NAME'],
      ['-100', 'Test Metro'],
    ];
    const result = parseCensusResponse(data);
    expect(result).toBeNull();
  });
});

describe('constants', () => {
  it('CITY_CONFIGS: 11개 미국 도시', () => {
    expect(Object.keys(CITY_CONFIGS)).toHaveLength(11);
    expect(CITY_CONFIGS.dc).toBeDefined();
    expect(CITY_CONFIGS.sandiego).toBeDefined();
    expect(CITY_CONFIGS.atlanta).toBeDefined();
    expect(CITY_CONFIGS.chicago).toBeDefined();
    expect(CITY_CONFIGS.nyc).toBeDefined();
    expect(CITY_CONFIGS.la).toBeDefined();
    expect(CITY_CONFIGS.sf).toBeDefined();
    expect(CITY_CONFIGS.seattle).toBeDefined();
    expect(CITY_CONFIGS.boston).toBeDefined();
  });

  it('각 도시 설정에 cbsaCode 포함', () => {
    for (const [cityId, config] of Object.entries(CITY_CONFIGS)) {
      expect(config.id).toBe(cityId);
      expect(config.cbsaCode).toBeDefined();
      expect(config.cbsaCode).toMatch(/^\d{5}$/);
    }
  });

  it('댈러스 = Dallas-Fort Worth-Arlington 19100, 오스틴 = Austin-Round Rock-San Marcos 12420 (ADR-111)', () => {
    expect(CITY_CONFIGS.dallas.cbsaCode).toBe('19100');
    expect(CITY_CONFIGS.austin.cbsaCode).toBe('12420');
  });

  it('시카고 = Chicago-Naperville-Elgin, IL-IN 16980 (ADR-113)', () => {
    expect(CITY_CONFIGS.chicago.cbsaCode).toBe('16980');
  });

  it('애틀랜타 = Atlanta-Sandy Springs-Roswell, GA 12060 (ADR-116)', () => {
    expect(CITY_CONFIGS.atlanta.cbsaCode).toBe('12060');
  });

  it('워싱턴 DC = Washington-Arlington-Alexandria, DC-VA-MD-WV 47900, 샌디에이고 = San Diego-Chula Vista-Carlsbad, CA 41740 (ADR-120)', () => {
    expect(CITY_CONFIGS.dc.cbsaCode).toBe('47900');
    expect(CITY_CONFIGS.sandiego.cbsaCode).toBe('41740');
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('rent');
    expect(SOURCE.name).toContain('Census ACS');
    expect(SOURCE.url).toContain('census.gov');
  });
});

describe('refresh (integration)', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useRealTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('API 키 없음: throw MissingApiKeyError', async () => {
    delete process.env.US_CENSUS_API_KEY;

    await expect(refreshUsCensus({ dryRun: true })).rejects.toThrow('US_CENSUS_API_KEY');
  }, 30000);

  it('정상 응답: censusMedian 갱신', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => VALID_CENSUS_RESPONSE,
    });

    const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

    expect(result.source).toBe('us_census');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(result.changes[0]?.field).toBe('rent.censusMedian');
  }, 30000);

  it('오스틴 실제 응답 (ACS 2024, 2026-12-17 진단 실행 49992948502): censusMedian 1726 (ADR-111)', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        ['B25064_001E', 'NAME', 'metropolitan statistical area/micropolitan statistical area'],
        ['1726', 'Austin-Round Rock-San Marcos, TX Metro Area', '12420'],
      ],
    });

    const result = await refreshUsCensus({ dryRun: true, cities: ['austin'] });

    // 모든 요청이 200 이라 다음 연도 공개 점검이 'all' 오류를 남긴다 — 도시 오류만 본다.
    expect(result.errors.filter((e: { cityId: string }) => e.cityId === 'austin')).toEqual([]);
    expect(result.changes).toEqual([
      expect.objectContaining({ cityId: 'austin', field: 'rent.censusMedian', newValue: 1726 }),
    ]);
    const url = String(fetchSpy.mock.calls.find(([u]) => String(u).includes('/acs/acs5?'))?.[0]);
    expect(url).toContain('area:12420');
  }, 30000);

  // Census API 연도 운영 정책 회귀 차단.
  it('Census API URL 에 ACS 연도가 포함되며 미래 연도가 아니어야 함 (운영 정책)', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => VALID_CENSUS_RESPONSE,
    });

    await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

    expect(fetchSpy).toHaveBeenCalled();
    // 다음 연도 공개 여부 확인 호출(variables/...json)이 아니라 실제 데이터 조회 URL 을 본다.
    const calledUrl =
      fetchSpy.mock.calls.map((c) => String(c[0])).find((u) => u.includes('?get=')) ?? '';
    const match = calledUrl.match(/api\.census\.gov\/data\/(\d{4})\/acs\/acs5/);
    expect(match).not.toBeNull();

    const year = Number(match![1]);
    const currentYear = new Date().getFullYear();
    // ACS 5-Year 는 매년 12월 직전 연도 dataset 공개 — 운영자가 갱신 안 한 경우 currentYear-1
    // 도 허용. 미래 연도는 Census API 가 4xx 반환하므로 차단.
    expect(year).toBeGreaterThanOrEqual(2022);
    expect(year).toBeLessThanOrEqual(currentYear);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => VALID_CENSUS_RESPONSE,
    });

    await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

    const nycPath = path.join(testDir, 'cities', 'nyc.json');
    expect(fs.existsSync(nycPath)).toBe(false);
  }, 30000);

  it('API 오류: errors에 추가', async () => {
    fetchSpy.mockResolvedValue({
      ok: false,
      status: 500,
    });

    const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.cities).toHaveLength(0);
  }, 30000);

  it('빈 응답: errors 추가', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [],
    });

    const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

    expect(result.errors.length).toBeGreaterThan(0);
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => VALID_CENSUS_RESPONSE,
    });

    const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

    expect(result).toHaveProperty('source');
    expect(result).toHaveProperty('cities');
    expect(result).toHaveProperty('fields');
    expect(result).toHaveProperty('changes');
    expect(result).toHaveProperty('errors');
    expect(Array.isArray(result.cities)).toBe(true);
    expect(Array.isArray(result.fields)).toBe(true);
    expect(Array.isArray(result.changes)).toBe(true);
    expect(Array.isArray(result.errors)).toBe(true);
  }, 30000);

  // ACS_YEAR stale 점검 — 날짜가 아니라 다음 연도(ACS_YEAR + 1) dataset 이 Census API 에 실제로
  // 공개됐는지로 판정한다. 2026-12-02 Refresh Rent 가 미공개(404) 상태에서 실패한 회귀 차단.
  describe('ACS_YEAR stale 점검', () => {
    const PROBE_URL = /api\.census\.gov\/data\/(\d{4})\/acs\/acs5\/variables\/B25064_001E\.json$/;

    function mockCensus(probeResponse: () => unknown): void {
      fetchSpy.mockImplementation(async (input: unknown) => {
        if (PROBE_URL.test(String(input))) return probeResponse();
        return { ok: true, status: 200, json: async () => VALID_CENSUS_RESPONSE };
      });
    }

    // 값 변동이 없어 갱신 도시가 0 인 평상시 상태 — 이때 errors 가 있으면 _run.mjs 가 exit 1.
    // 같은 응답으로 한 번 실제 기록해 두어 다음 실행의 censusMedian 이 그대로가 되게 한다.
    async function seedUnchangedNyc(): Promise<void> {
      mockCensus(() => ({ ok: false, status: 404 }));
      await refreshUsCensus({ cities: ['nyc'] });
      fetchSpy.mockReset();
    }

    it('다음 연도 공개됨(200): stale 오류 기록 → 갱신 0 이면 전부 실패', async () => {
      await seedUnchangedNyc();
      mockCensus(() => ({ ok: true, status: 200 }));
      jest.spyOn(console, 'warn').mockImplementation(() => {});

      const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

      expect(result.errors).toEqual([
        { cityId: 'all', reason: expect.stringContaining('ACS_YEAR(') },
      ]);
      expect(result.cities).toEqual([]);
      expect(isTotalFailure(result)).toBe(true);
    }, 30000);

    it('다음 연도 미공개(404): 오류·경고 없이 ACS_YEAR 그대로 조회', async () => {
      await seedUnchangedNyc();
      mockCensus(() => ({ ok: false, status: 404 }));

      const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

      expect(result.errors).toEqual([]);
      expect(result.warnings ?? []).toEqual([]);
      expect(isTotalFailure(result)).toBe(false);

      // 확인 대상은 데이터 조회 연도의 다음 연도.
      const urls = fetchSpy.mock.calls.map((c) => String(c[0]));
      const probeYear = Number(urls.find((u) => PROBE_URL.test(u))?.match(PROBE_URL)?.[1]);
      const dataYear = Number(
        urls.find((u) => u.includes('?get='))?.match(/\/data\/(\d{4})\/acs\/acs5\?/)?.[1],
      );
      expect(probeYear).toBe(dataYear + 1);
    }, 30000);

    it('공개 여부 확인 불가(5xx): 실패시키지 않고 warnings 에만 기록', async () => {
      await seedUnchangedNyc();
      mockCensus(() => ({ ok: false, status: 503 }));

      const result = await refreshUsCensus({ dryRun: true, cities: ['nyc'] });

      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([
        { cityId: 'all', reason: expect.stringContaining('HTTP 503') },
      ]);
      expect(isTotalFailure(result)).toBe(false);
    }, 30000);
  });
});
