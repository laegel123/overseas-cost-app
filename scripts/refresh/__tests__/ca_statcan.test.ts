/**
 * ca_statcan.mjs 테스트.
 * TESTING.md §9-A.4 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import { isTotalFailure } from '../_common.mjs';
import refreshCaStatcan, {
  toAppPrice,
  parseAveragePrices,
  AVERAGE_PRICE_ITEMS,
  AVERAGE_PRICE_VECTORS,
  CITY_CONFIGS,
  STATIC_PRICES,
  SOURCE,
  SOURCE_STATIC,
} from '../ca_statcan.mjs';
import type { RefreshChange, RefreshWarning } from './_test-types';

type CityId = keyof typeof AVERAGE_PRICE_VECTORS;
type Field = keyof typeof AVERAGE_PRICE_ITEMS;
type Point = { refPer: string; value: number | null };

const CITY_IDS: CityId[] = ['vancouver', 'toronto', 'montreal', 'calgary'];

// 표 18-10-0245 의 2026-10 실제 값 (2026-12-11 WDS 응답, CAD — 앨버타는 2026-12-23 WDS 응답, ADR-116).
const RAW_2026_10: Record<CityId, Record<Field, number>> = {
  vancouver: { milk1L: 3.2, eggs12: 5.78, rice1kg: 8.89, chicken1kg: 17.41, bread: 3.95, onion1kg: 5.15, apple1kg: 4.42 },
  toronto: { milk1L: 3.94, eggs12: 4.83, rice1kg: 9.01, chicken1kg: 12.93, bread: 3.28, onion1kg: 4.54, apple1kg: 4.25 },
  montreal: { milk1L: 2.87, eggs12: 4.06, rice1kg: 10.67, chicken1kg: 13.99, bread: 3.97, onion1kg: 3.17, apple1kg: 4.37 },
  calgary: { milk1L: 3.25, eggs12: 5.24, rice1kg: 9.18, chicken1kg: 16.32, bread: 3.75, onion1kg: 5.1, apple1kg: 4.5 },
};

// 위 값을 앱 단위로 환산한 기대값.
const EXPECTED_2026_10: Record<CityId, Record<Field, number>> = {
  vancouver: { milk1L: 3.2, eggs12: 5.78, rice1kg: 4.45, chicken1kg: 17.41, bread: 2.93, onion1kg: 3.79, apple1kg: 4.42 },
  toronto: { milk1L: 3.94, eggs12: 4.83, rice1kg: 4.51, chicken1kg: 12.93, bread: 2.43, onion1kg: 3.34, apple1kg: 4.25 },
  montreal: { milk1L: 2.87, eggs12: 4.06, rice1kg: 5.34, chicken1kg: 13.99, bread: 2.94, onion1kg: 2.33, apple1kg: 4.37 },
  calgary: { milk1L: 3.25, eggs12: 5.24, rice1kg: 4.59, chicken1kg: 16.32, bread: 2.78, onion1kg: 3.75, apple1kg: 4.5 },
};

function vectorEntry(vectorId: number, points: Point[]) {
  return {
    status: 'SUCCESS',
    object: {
      responseStatusCode: 0,
      productId: 18100245,
      vectorId,
      vectorDataPoint: points.map((p) => ({ ...p, decimals: 2, frequencyCode: 6 })),
    },
  };
}

/**
 * 실제 응답 형식의 fixture. 실제 응답처럼 요청 순서가 아니라 vector ID 오름차순으로 돌려준다.
 * `overrides` 로 특정 vector 의 data point 를 바꾸거나 (`null` 이면 응답에서 뺀다) 할 수 있다.
 */
function buildResponse(overrides: Record<number, Point[] | null> = {}) {
  const entries = [];
  for (const cityId of CITY_IDS) {
    for (const [field, vectorId] of Object.entries(AVERAGE_PRICE_VECTORS[cityId]) as [Field, number][]) {
      const override = overrides[vectorId];
      if (override === null) continue;
      const points = override ?? [
        { refPer: '2026-08-01', value: 1 },
        { refPer: '2026-09-01', value: 1 },
        { refPer: '2026-10-01', value: RAW_2026_10[cityId][field] },
      ];
      entries.push(vectorEntry(vectorId, points));
    }
  }
  return entries.sort((a, b) => a.object.vectorId - b.object.vectorId);
}

function mockFetchJson(fetchSpy: jest.SpyInstance, body: unknown) {
  fetchSpy.mockResolvedValue({ ok: true, status: 200, json: async () => body } as unknown as Response);
}

function writeCityFile(
  dir: string,
  cityId: CityId,
  groceries: Record<string, number>,
  sourceName = SOURCE_STATIC.name,
) {
  const prices = STATIC_PRICES[cityId];
  fs.writeFileSync(
    path.join(dir, 'cities', `${cityId}.json`),
    JSON.stringify({
      id: cityId,
      name: CITY_CONFIGS[cityId].name,
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-09-01',
      rent: { share: 1000, studio: 1500, oneBed: 1800, twoBed: 2200 },
      food: { restaurantMeal: prices.restaurantMeal, cafe: prices.cafe, groceries: { ...groceries, ramen: prices.ramen } },
      transport: { monthlyPass: 100, singleRide: 3, taxiBase: 4 },
      sources: [{ category: 'food', name: sourceName, url: 'https://www150.statcan.gc.ca/', accessedAt: '2026-09-01' }],
    }),
  );
}

function staticGroceries(cityId: CityId): Record<string, number> {
  const { restaurantMeal: _meal, cafe: _cafe, ramen: _ramen, ...groceries } = STATIC_PRICES[cityId];
  return groceries;
}

function readCityFile(dir: string, cityId: CityId) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'cities', `${cityId}.json`), 'utf-8'));
}

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-ca-statcan-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-ca-statcan-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

describe('toAppPrice', () => {
  it('환산 없는 품목: 값 그대로', () => {
    expect(toAppPrice(3.2, AVERAGE_PRICE_ITEMS.milk1L)).toBe(3.2);
    expect(toAppPrice(17.41, AVERAGE_PRICE_ITEMS.chicken1kg)).toBe(17.41);
  });

  it('쌀: 2kg 값 ÷ 2 — 반에 걸리는 값은 올린다 (8.89 → 4.45, 9.01 → 4.51, 10.67 → 5.34)', () => {
    expect(toAppPrice(8.89, AVERAGE_PRICE_ITEMS.rice1kg)).toBe(4.45);
    expect(toAppPrice(9.01, AVERAGE_PRICE_ITEMS.rice1kg)).toBe(4.51);
    expect(toAppPrice(10.67, AVERAGE_PRICE_ITEMS.rice1kg)).toBe(5.34);
  });

  it('쌀: 부동소수로 바로 계산하면 내려가는 값도 올린다 (Ontario 2026-08 의 9.29 → 4.65)', () => {
    // 9.29 / 2 * 100 = 464.49999999999994 → Math.round 가 464 를 낸다.
    expect(Math.round((9.29 / 2) * 100) / 100).toBe(4.64);
    expect(toAppPrice(9.29, AVERAGE_PRICE_ITEMS.rice1kg)).toBe(4.65);
  });

  it('식빵: 675g 값 × 500/675', () => {
    expect(toAppPrice(3.95, AVERAGE_PRICE_ITEMS.bread)).toBe(2.93);
    expect(toAppPrice(6.75, AVERAGE_PRICE_ITEMS.bread)).toBe(5);
  });

  it('양파: 1.36kg 값 ÷ 1.36', () => {
    expect(toAppPrice(5.15, AVERAGE_PRICE_ITEMS.onion1kg)).toBe(3.79);
    expect(toAppPrice(1.36, AVERAGE_PRICE_ITEMS.onion1kg)).toBe(1);
  });
});

describe('parseAveragePrices', () => {
  it('2026-10 실제 값 → 세 도시 기대값 (응답 순서가 요청 순서와 달라도 vector ID 로 맞춘다)', () => {
    const { prices, problems } = parseAveragePrices(buildResponse(), CITY_IDS);

    expect(prices).toEqual(EXPECTED_2026_10);
    expect(problems).toEqual([]);
  });

  it('응답을 뒤집어도 결과가 같다', () => {
    const { prices } = parseAveragePrices(buildResponse().reverse(), CITY_IDS);

    expect(prices).toEqual(EXPECTED_2026_10);
  });

  it('data point 순서가 뒤섞여도 refPer 가 가장 늦은 달을 쓴다', () => {
    const vectorId = AVERAGE_PRICE_VECTORS.toronto.eggs12;
    const { prices, problems } = parseAveragePrices(
      buildResponse({
        [vectorId]: [
          { refPer: '2026-10-01', value: 4.83 },
          { refPer: '2026-08-01', value: 5 },
          { refPer: '2026-09-01', value: 5.02 },
        ],
      }),
      ['toronto'],
    );

    expect(prices.toronto?.eggs12).toBe(4.83);
    expect(problems).toEqual([]);
  });

  it('대상 도시만 돌려준다', () => {
    const { prices } = parseAveragePrices(buildResponse(), ['montreal']);

    expect(Object.keys(prices)).toEqual(['montreal']);
  });

  it('최신 달 값이 비어 있으면 직전 유효한 달 값을 쓰고 problems 에 남긴다 (ADR-097 방식)', () => {
    const vectorId = AVERAGE_PRICE_VECTORS.vancouver.milk1L;
    const { prices, problems } = parseAveragePrices(
      buildResponse({
        [vectorId]: [
          { refPer: '2026-08-01', value: 3.1 },
          { refPer: '2026-09-01', value: 3.19 },
          { refPer: '2026-10-01', value: null },
        ],
      }),
      ['vancouver'],
    );

    expect(prices.vancouver?.milk1L).toBe(3.19);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.cityId).toBe('vancouver');
    expect(problems[0]?.reason).toContain('no value for 2026-10; using 2026-09 value 3.19');
  });

  it('유효한 값이 하나도 없는 시리즈: 그 필드만 빠지고 problems', () => {
    const vectorId = AVERAGE_PRICE_VECTORS.vancouver.apple1kg;
    const { prices, problems } = parseAveragePrices(
      buildResponse({
        [vectorId]: [
          { refPer: '2026-09-01', value: null },
          { refPer: '2026-10-01', value: 0 },
        ],
      }),
      ['vancouver'],
    );

    expect(prices.vancouver?.apple1kg).toBeUndefined();
    expect(prices.vancouver?.milk1L).toBe(3.2);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.reason).toContain('apple1kg');
    expect(problems[0]?.reason).toContain('no value in the latest 2 months');
  });

  it('응답에 없는 vector: 그 필드만 빠지고 problems', () => {
    const vectorId = AVERAGE_PRICE_VECTORS.montreal.bread;
    const { prices, problems } = parseAveragePrices(buildResponse({ [vectorId]: null }), CITY_IDS);

    expect(prices.montreal?.bread).toBeUndefined();
    expect(prices.montreal?.milk1L).toBe(2.87);
    expect(problems).toEqual([
      { cityId: 'montreal', reason: expect.stringContaining(`no data for bread (vector ${vectorId}`) },
    ]);
  });

  it('status 가 SUCCESS 가 아닌 항목은 쓰지 않는다', () => {
    const response = buildResponse();
    const vectorId = AVERAGE_PRICE_VECTORS.toronto.milk1L;
    const failed = response.find((entry) => entry.object.vectorId === vectorId);
    if (failed) failed.status = 'FAILED';

    const { prices, problems } = parseAveragePrices(response, ['toronto']);

    expect(prices.toronto?.milk1L).toBeUndefined();
    expect(problems).toHaveLength(1);
  });

  it('범위 밖 값: 그 필드만 빠지고 problems', () => {
    // 우유 자리에 닭고기 값(17.41)이 들어온 경우.
    const vectorId = AVERAGE_PRICE_VECTORS.vancouver.milk1L;
    const { prices, problems } = parseAveragePrices(
      buildResponse({ [vectorId]: [{ refPer: '2026-10-01', value: 17.41 }] }),
      ['vancouver'],
    );

    expect(prices.vancouver?.milk1L).toBeUndefined();
    expect(problems).toHaveLength(1);
    expect(problems[0]?.reason).toContain('value 17.41 out of range [1.4, 8]');
  });

  it('배열이 아닌 응답: throw', () => {
    expect(() => parseAveragePrices({ message: 'maintenance' }, CITY_IDS)).toThrow('not an array');
    expect(() => parseAveragePrices(null, CITY_IDS)).toThrow('not an array');
  });
});

describe('constants', () => {
  it('CITY_CONFIGS: 4개 도시와 주 — 캘거리는 앨버타 (ADR-116)', () => {
    expect(Object.keys(CITY_CONFIGS)).toEqual(CITY_IDS);
    expect(CITY_CONFIGS.vancouver.province).toBe('British Columbia');
    expect(CITY_CONFIGS.toronto.province).toBe('Ontario');
    expect(CITY_CONFIGS.montreal.province).toBe('Quebec');
    expect(CITY_CONFIGS.calgary.province).toBe('Alberta');
  });

  it('AVERAGE_PRICE_VECTORS: 도시마다 7개 품목, 28개 모두 고유', () => {
    const all: number[] = [];
    for (const cityId of CITY_IDS) {
      expect(Object.keys(AVERAGE_PRICE_VECTORS[cityId]).sort()).toEqual(Object.keys(AVERAGE_PRICE_ITEMS).sort());
      all.push(...Object.values(AVERAGE_PRICE_VECTORS[cityId]));
    }
    expect(new Set(all).size).toBe(28);
  });

  it('AVERAGE_PRICE_VECTORS: getSeriesInfoFromVector 로 확인한 값과 일치 (ADR-098)', () => {
    expect(AVERAGE_PRICE_VECTORS).toEqual({
      vancouver: { milk1L: 1159447347, eggs12: 1159447354, rice1kg: 1458870267, chicken1kg: 1159447342, bread: 1353834695, onion1kg: 1159447369, apple1kg: 1159447355 },
      toronto: { milk1L: 1159447187, eggs12: 1159447194, rice1kg: 1458870135, chicken1kg: 1159447182, bread: 1353834547, onion1kg: 1159447209, apple1kg: 1159447195 },
      montreal: { milk1L: 1159447147, eggs12: 1159447154, rice1kg: 1458870102, chicken1kg: 1159447142, bread: 1353834510, onion1kg: 1159447169, apple1kg: 1159447155 },
      // 앨버타 — 2026-12-23 getSeriesInfoFromCubePidCoord 로 좌표마다 지역·품목명 확인 (ADR-116).
      calgary: { milk1L: 1159447307, eggs12: 1159447314, rice1kg: 1458870234, chicken1kg: 1159447302, bread: 1353834658, onion1kg: 1159447329, apple1kg: 1159447315 },
    });
  });

  it('STATIC_PRICES: 캘거리 라면·외식·카페는 토론토와 같은 정적 추정치 (ADR-116)', () => {
    expect(STATIC_PRICES.calgary).toEqual(STATIC_PRICES.toronto);
    expect(STATIC_PRICES.calgary).toMatchObject({ ramen: 1.4, restaurantMeal: 21, cafe: 5.8 });
  });

  it('STATIC_PRICES: 도시마다 10개 값', () => {
    for (const cityId of CITY_IDS) {
      const prices = STATIC_PRICES[cityId];
      expect(Object.keys(prices)).toHaveLength(10);
      for (const value of Object.values(prices)) expect(value).toBeGreaterThan(0);
    }
  });

  it('SOURCE: 표 이름·주 평균·정적 추정치 항목을 밝히고 구 이름을 legacyNames 로 지운다', () => {
    expect(SOURCE.category).toBe('food');
    expect(SOURCE.name).toContain('Table 18-10-0245-01');
    expect(SOURCE.name).toContain('주 평균');
    expect(SOURCE.name).toContain('라면·외식·카페는 정적 추정치');
    expect(SOURCE.name).not.toContain('ADR-');
    expect(SOURCE.url).toContain('pid=1810024501');
    expect(SOURCE.legacyNames).toEqual(
      expect.arrayContaining([SOURCE_STATIC.name, 'Statistics Canada CPI', 'Statistics Canada CPI (static fallback, ADR-059)']),
    );
  });

  it('SOURCE_STATIC 출처명에 내부 참조가 없고 구 이름을 legacyNames 로 이전', () => {
    expect(SOURCE_STATIC.name).not.toContain('ADR-');
    expect(SOURCE_STATIC.legacyNames).toContain('Statistics Canada CPI (static fallback, ADR-059)');
  });
});

describe('refresh (integration)', () => {
  let fetchSpy: jest.SpyInstance;

  // fetchWithRetry 의 setTimeout backoff 가 fake timers 에서 hang — real timers 사용 (ca_cmhc 동일 패턴).
  beforeEach(() => {
    jest.useRealTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('한 번의 POST 로 대상 도시의 vector 를 모두 요청한다', async () => {
    mockFetchJson(fetchSpy, buildResponse());

    await refreshCaStatcan({ dryRun: true });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('getDataFromVectorsAndLatestNPeriods');
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body)) as { vectorId: number; latestN: number }[];
    expect(body).toHaveLength(28);
    expect(body.map((b) => b.vectorId)).toContain(AVERAGE_PRICE_VECTORS.montreal.rice1kg);
    expect(body.every((b) => b.latestN === 3)).toBe(true);
  }, 30000);

  it('정상 응답: 7개 품목은 StatCan 값, 라면·외식·카페는 정적 추정치, 출처는 표 이름', async () => {
    for (const cityId of CITY_IDS) writeCityFile(testDir, cityId, staticGroceries(cityId));
    mockFetchJson(fetchSpy, buildResponse());

    const result = await refreshCaStatcan();

    expect(result.source).toBe('ca_statcan');
    expect(result.cities).toEqual(CITY_IDS);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    for (const cityId of CITY_IDS) {
      const city = readCityFile(testDir, cityId);
      expect(city.food.groceries).toEqual({ ...EXPECTED_2026_10[cityId], ramen: STATIC_PRICES[cityId].ramen });
      expect(city.food.restaurantMeal).toBe(STATIC_PRICES[cityId].restaurantMeal);
      expect(city.food.cafe).toBe(STATIC_PRICES[cityId].cafe);
      const foodSources = city.sources.filter((s: { category: string }) => s.category === 'food');
      expect(foodSources.map((s: { name: string }) => s.name)).toEqual([SOURCE.name]);
    }
    // 라면·외식·카페는 값이 그대로라 changes 에 없다.
    const changedFields = new Set(result.changes.map((c: RefreshChange) => c.field));
    expect(changedFields.has('food.groceries.ramen')).toBe(false);
    expect(changedFields.has('food.restaurantMeal')).toBe(false);
    expect(changedFields.has('food.groceries.rice1kg')).toBe(true);
  }, 30000);

  it('같은 응답으로 다시 실행하면 아무것도 쓰지 않는다', async () => {
    for (const cityId of CITY_IDS) writeCityFile(testDir, cityId, staticGroceries(cityId));
    mockFetchJson(fetchSpy, buildResponse());

    await refreshCaStatcan();
    const second = await refreshCaStatcan();

    expect(second.cities).toEqual([]);
    expect(second.changes).toEqual([]);
  }, 30000);

  it('도시 파일이 없으면 seed 에서 새로 만든다', async () => {
    mockFetchJson(fetchSpy, buildResponse());

    const result = await refreshCaStatcan({ cities: ['toronto'] });

    expect(result.cities).toEqual(['toronto']);
    expect(readCityFile(testDir, 'toronto').food.groceries.milk1L).toBe(3.94);
    expect(fs.existsSync(path.join(testDir, 'cities', 'vancouver.json'))).toBe(false);
  }, 30000);

  it('dryRun=true: 파일 미갱신, changes 는 계산', async () => {
    mockFetchJson(fetchSpy, buildResponse());

    const result = await refreshCaStatcan({ dryRun: true });

    expect(result.cities).toEqual(CITY_IDS);
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(testDir, 'cities', 'vancouver.json'))).toBe(false);
  }, 30000);

  it('useStatic=true: StatCan 을 호출하지 않고 기존 값을 유지', async () => {
    writeCityFile(testDir, 'vancouver', EXPECTED_2026_10.vancouver, SOURCE.name);

    const result = await refreshCaStatcan({ useStatic: true, cities: ['vancouver'] });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.cities).toEqual([]);
    expect(result.warnings).toEqual([]);
  }, 30000);

  // 2026-09-21 Refresh Prices (run 35621047217) 회귀 차단 — 조회 실패는 결과값이 유효하므로(기존 값 유지)
  // warnings 다. errors 에 넣으면 갱신 0 일 때 isTotalFailure 가 exit 1 을 낸다 (ADR-079).
  it('조회 실패: 기존 값 유지 + warnings 1건, errors 는 비어 있고 isTotalFailure false', async () => {
    for (const cityId of CITY_IDS) writeCityFile(testDir, cityId, EXPECTED_2026_10[cityId], SOURCE.name);
    const before = readCityFile(testDir, 'vancouver');
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshCaStatcan();

    expect(result.cities).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect((result.warnings ?? [])[0]?.reason).toContain('fetch failed');
    expect(isTotalFailure(result)).toBe(false);
    expect(readCityFile(testDir, 'vancouver')).toEqual(before);
  }, 30000);

  it('점검 시간대 응답 (HTTP 409): 기존 값 유지 + warnings', async () => {
    writeCityFile(testDir, 'vancouver', EXPECTED_2026_10.vancouver, SOURCE.name);
    fetchSpy.mockResolvedValue({ ok: false, status: 409, statusText: 'Conflict' } as unknown as Response);

    const result = await refreshCaStatcan({ cities: ['vancouver'] });

    expect(result.cities).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
  }, 30000);

  it('조회 실패 + 도시 파일 없음: 정적 추정치로 만들고 출처는 정적 추정치 이름', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshCaStatcan({ cities: ['montreal'] });

    expect(result.cities).toEqual(['montreal']);
    const city = readCityFile(testDir, 'montreal');
    expect(city.food.groceries.milk1L).toBe(STATIC_PRICES.montreal.milk1L);
    expect(city.sources.map((s: { name: string }) => s.name)).toEqual([SOURCE_STATIC.name]);
  }, 30000);

  it('한 품목만 못 받음: 그 품목은 기존 값 유지, 나머지는 갱신 + warnings 1건', async () => {
    writeCityFile(testDir, 'vancouver', { ...staticGroceries('vancouver'), onion1kg: 3.5 });
    mockFetchJson(
      fetchSpy,
      buildResponse({ [AVERAGE_PRICE_VECTORS.vancouver.onion1kg]: [{ refPer: '2026-10-01', value: null }] }),
    );

    const result = await refreshCaStatcan({ cities: ['vancouver'] });

    expect(result.cities).toEqual(['vancouver']);
    expect(result.errors).toEqual([]);
    expect((result.warnings ?? []).map((w: RefreshWarning) => w.cityId)).toEqual(['vancouver']);
    const groceries = readCityFile(testDir, 'vancouver').food.groceries;
    expect(groceries.onion1kg).toBe(3.5);
    expect(groceries.milk1L).toBe(3.2);
  }, 30000);

  it('최신 달이 빈 품목: 직전 달 값으로 갱신 + warnings', async () => {
    writeCityFile(testDir, 'toronto', staticGroceries('toronto'));
    mockFetchJson(
      fetchSpy,
      buildResponse({
        [AVERAGE_PRICE_VECTORS.toronto.chicken1kg]: [
          { refPer: '2026-09-01', value: 13.58 },
          { refPer: '2026-10-01', value: null },
        ],
      }),
    );

    const result = await refreshCaStatcan({ cities: ['toronto'] });

    expect(readCityFile(testDir, 'toronto').food.groceries.chicken1kg).toBe(13.58);
    expect(result.warnings).toHaveLength(1);
    expect((result.warnings ?? [])[0]?.reason).toContain('using 2026-09 value 13.58');
  }, 30000);

  it('값 변동 0 + 구 출처명 잔존: 이름만 옮기고 재실행은 no-op (ADR-070)', async () => {
    writeCityFile(testDir, 'vancouver', EXPECTED_2026_10.vancouver, SOURCE_STATIC.name);
    mockFetchJson(fetchSpy, buildResponse());

    const first = await refreshCaStatcan({ cities: ['vancouver'] });
    const second = await refreshCaStatcan({ cities: ['vancouver'] });

    expect(first.changes).toEqual([]);
    expect(first.cities).toEqual(['vancouver']);
    expect(readCityFile(testDir, 'vancouver').sources.map((s: { name: string }) => s.name)).toEqual([SOURCE.name]);
    expect(second.cities).toEqual([]);
  }, 30000);

  it('모르는 도시: errors', async () => {
    mockFetchJson(fetchSpy, buildResponse());

    const result = await refreshCaStatcan({ dryRun: true, cities: ['edmonton'] });

    expect(result.errors).toEqual([{ cityId: 'edmonton', reason: 'Unknown city: edmonton' }]);
  }, 30000);
});
