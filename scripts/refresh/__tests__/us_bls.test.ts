/**
 * us_bls.mjs 테스트.
 * TESTING.md §9-A.3 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshUsBls, {
  parseBlsResponse,
  validateBlsValues,
  mapToGroceries,
  CITY_CONFIGS,
  BLS_SERIES,
  BLS_VALUE_RANGES,
  STATIC_GROCERIES,
  STATIC_FOOD,
  SOURCE,
} from '../us_bls.mjs';
import type { RefreshChange, RefreshWarning } from './_test-types';

let originalDataDir: string | undefined;
let originalApiKey: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-us-bls-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  originalApiKey = process.env.US_BLS_API_KEY;
  process.env.DATA_DIR = path.join(testDir, 'cities');
  process.env.US_BLS_API_KEY = 'test-api-key';
});

afterEach(() => {
  if (testDir && testDir.includes('test-us-bls-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  process.env.US_BLS_API_KEY = originalApiKey;
  jest.restoreAllMocks();
});

const VALID_BLS_RESPONSE = {
  status: 'REQUEST_SUCCEEDED',
  Results: {
    series: [
      {
        seriesID: 'APU0000709112',
        data: [{ value: '4.50' }],
      },
      {
        seriesID: 'APU0000708111',
        data: [{ value: '3.80' }],
      },
      {
        seriesID: 'APU0100702111',
        data: [{ value: '3.20' }],
      },
      {
        seriesID: 'APU0100FF1101',
        data: [{ value: '4.00' }],
      },
    ],
  },
};

const EGGS = 'APU0000708111';

function blsResponse(points: Array<{ year: string; period: string; value: string }>, seriesID = EGGS) {
  return { status: 'REQUEST_SUCCEEDED', Results: { series: [{ seriesID, data: points }] } };
}

describe('parseBlsResponse', () => {
  it('정상 응답 파싱: seriesID → 값 매핑', () => {
    const seriesIds = ['APU0000709112', 'APU0000708111'];
    const result = parseBlsResponse(VALID_BLS_RESPONSE, seriesIds);

    expect(result.values.get('APU0000709112')).toBe(4.5);
    expect(result.values.get('APU0000708111')).toBe(3.8);
  });

  it('REQUEST_FAILED: 빈 Map 반환', () => {
    const data = { status: 'REQUEST_FAILED' };
    const result = parseBlsResponse(data, ['APU0000709112']);
    expect(result.values.size).toBe(0);
  });

  it('빈 객체: 빈 Map 반환', () => {
    const result = parseBlsResponse({}, []);
    expect(result.values.size).toBe(0);
  });

  it('null/undefined: 빈 Map 반환', () => {
    expect(parseBlsResponse(null, []).values.size).toBe(0);
    expect(parseBlsResponse(undefined, []).values.size).toBe(0);
  });

  it('요청하지 않은 seriesID 무시', () => {
    const seriesIds = ['APU0000709112'];
    const result = parseBlsResponse(VALID_BLS_RESPONSE, seriesIds);

    expect(result.values.has('APU0000709112')).toBe(true);
    expect(result.values.has('APU0000708111')).toBe(false);
  });

  it('최신 달에 값이 있으면 그 값을 쓰고 substitutions 는 비어 있음', () => {
    const data = blsResponse([
      { year: '2026', period: 'M11', value: '2.301' },
      { year: '2026', period: 'M10', value: '2.320' },
    ]);
    const result = parseBlsResponse(data, [EGGS]);

    expect(result.values.get(EGGS)).toBe(2.301);
    expect(result.substitutions).toEqual([]);
  });

  it('최신 달이 "-" 이면 직전 유효한 달 값을 쓰고 substitutions 에 남김 (ADR-097)', () => {
    const data = blsResponse([
      { year: '2025', period: 'M10', value: '-' },
      { year: '2025', period: 'M09', value: '3.488' },
      { year: '2025', period: 'M08', value: '3.587' },
    ]);
    const result = parseBlsResponse(data, [EGGS]);

    expect(result.values.get(EGGS)).toBe(3.488);
    expect(result.substitutions).toEqual([
      { seriesId: EGGS, value: 3.488, usedMonth: '2025-09', latestMonth: '2025-10' },
    ]);
  });

  it('빈 달이 연달아 있어도 그 앞의 유효한 달까지 거슬러 감 (연도 경계 포함)', () => {
    const data = blsResponse([
      { year: '2026', period: 'M02', value: '-' },
      { year: '2026', period: 'M01', value: '-' },
      { year: '2025', period: 'M12', value: '2.712' },
    ]);
    const result = parseBlsResponse(data, [EGGS]);

    expect(result.values.get(EGGS)).toBe(2.712);
    expect(result.substitutions[0]).toMatchObject({ usedMonth: '2025-12', latestMonth: '2026-02' });
  });

  it('모든 달이 비면 values 에 없음 → 정적 추정치로 감', () => {
    const data = blsResponse([
      { year: '2025', period: 'M10', value: '-' },
      { year: '2025', period: 'M09', value: '-' },
    ]);
    const result = parseBlsResponse(data, [EGGS]);

    expect(result.values.has(EGGS)).toBe(false);
    expect(result.substitutions).toEqual([]);
  });

  it('응답 순서에 기대지 않음: 오래된 달이 앞에 와도 가장 최근 달을 고름', () => {
    const data = blsResponse([
      { year: '2025', period: 'M12', value: '2.712' },
      { year: '2026', period: 'M01', value: '2.577' },
      { year: '2026', period: 'M11', value: '2.301' },
      { year: '2026', period: 'M02', value: '2.500' },
    ]);
    const result = parseBlsResponse(data, [EGGS]);

    expect(result.values.get(EGGS)).toBe(2.301);
    expect(result.substitutions).toEqual([]);
  });
});

describe('validateBlsValues', () => {
  it('범위 안 값: valid Map 에 포함', () => {
    const blsData = new Map([
      ['APU0000709112', 4.5], // milk in range [2.5, 8.0]
      ['APU0000708111', 3.8], // eggs in range [1.0, 8.0]
      ['APU0100702111', 3.2], // bread in range [1.0, 6.0]
      ['APU0100FF1101', 4.0], // chicken in range [2.0, 9.0]
    ]);
    const { valid, invalid } = validateBlsValues(blsData, BLS_SERIES.northeast);

    expect(valid.size).toBe(4);
    expect(invalid).toHaveLength(0);
  });

  it('chicken1kg 가 9.0 USD/lb 초과: invalid 분리 + STATIC fallback (PR #20 review 회귀 차단)', () => {
    // 과거 BLS API 가 ~$10/lb 를 반환해 nyc.json 에 25.3 USD/kg 가 적재된 사례 회귀 차단.
    const blsData = new Map([
      ['APU0100FF1101', 10.0], // chicken out of range
    ]);
    const { valid, invalid } = validateBlsValues(blsData, BLS_SERIES.northeast);

    expect(valid.size).toBe(0);
    expect(invalid).toHaveLength(1);
    expect(invalid[0]?.field).toBe('chicken1kg');
    expect(invalid[0]?.value).toBe(10.0);
    expect(invalid[0]?.range.max).toBe(9.0);
  });

  it('West 닭가슴살 실제 값 (2026-09 4.739, 2025 최고 5.324 USD/lb) 은 범위 안 (ADR-096)', () => {
    for (const value of [4.739, 5.324]) {
      const { valid, invalid } = validateBlsValues(new Map([['APU0400FF1101', value]]), BLS_SERIES.west);
      expect(valid.get('APU0400FF1101')).toBe(value);
      expect(invalid).toHaveLength(0);
    }
  });

  it('우유가 ½ gallon 단위 값 (2 USD 안팎) 이면 invalid — gallon 시리즈가 아니다 (ADR-096)', () => {
    const { valid, invalid } = validateBlsValues(new Map([['APU0400709112', 2.2]]), BLS_SERIES.west);

    expect(valid.size).toBe(0);
    expect(invalid[0]?.field).toBe('milk1L');
  });

  it('범위 미만 값도 invalid (음수·0 등 비정상 값)', () => {
    const blsData = new Map([
      ['APU0000709112', 0.5], // milk below min
    ]);
    const { valid, invalid } = validateBlsValues(blsData, BLS_SERIES.northeast);

    expect(valid.size).toBe(0);
    expect(invalid).toHaveLength(1);
    expect(invalid[0]?.field).toBe('milk1L');
  });

  it('Map 에 없는 시리즈는 valid 에서 제외 (parseBlsResponse 가 이미 걸러냄)', () => {
    const blsData = new Map();
    const { valid, invalid } = validateBlsValues(blsData, BLS_SERIES.northeast);

    expect(valid.size).toBe(0);
    expect(invalid).toHaveLength(0);
  });

  it('BLS_VALUE_RANGES: 4개 필드 모두 min/max 정의', () => {
    expect(BLS_VALUE_RANGES.milk1L).toEqual({ min: 2.5, max: 8.0 });
    expect(BLS_VALUE_RANGES.eggs12).toEqual({ min: 1.0, max: 8.0 });
    expect(BLS_VALUE_RANGES.bread).toEqual({ min: 1.0, max: 6.0 });
    expect(BLS_VALUE_RANGES.chicken1kg).toEqual({ min: 2.0, max: 9.0 });
  });
});

describe('mapToGroceries', () => {
  it('BLS 데이터 + 보정계수 적용 (milk 는 1 gallon → 1L 환산)', () => {
    const blsData = new Map([
      ['APU0000709112', 4.5],
      ['APU0000708111', 3.8],
      ['APU0100702111', 3.2],
      ['APU0100FF1101', 4.0],
    ]);
    const seriesIds = BLS_SERIES.northeast;
    const adjustmentFactor = 1.15;

    const result = mapToGroceries(blsData, seriesIds, adjustmentFactor);

    // BLS 709112 는 1 gallon (3.7854 L) 단위 — 1L 환산 후 보정. ½ gallon 으로 나누면 2.73 이 된다.
    expect(result.milk1L).toBe(1.37);
    expect(result.eggs12).toBeCloseTo(3.8 * 1.15, 1);
    expect(result.bread).toBeCloseTo(3.2 * 1.15, 1);
    // 닭가슴살 per lb → kg: 4.0 × 2.2046 × 1.15
    expect(result.chicken1kg).toBe(10.14);
    expect(result.rice1kg).toBeCloseTo(STATIC_GROCERIES.rice1kg * 1.15, 1);
  });

  it('2026-10 BLS 실제 값 → 5개 도시 값 (ADR-096 검증 표)', () => {
    // 원시 값: 우유 gallon (미국 전체 4.101 / West 4.546), 달걀 미국 전체 2.320,
    // 닭가슴살 lb (Northeast 3.977 / West 4.514), 식빵 lb (Northeast 1.921 / West 2.135).
    const raw = {
      northeast: new Map([
        ['APU0000709112', 4.101],
        ['APU0000708111', 2.32],
        ['APU0100702111', 1.921],
        ['APU0100FF1101', 3.977],
      ]),
      west: new Map([
        ['APU0400709112', 4.546],
        ['APU0000708111', 2.32],
        ['APU0400702111', 2.135],
        ['APU0400FF1101', 4.514],
      ]),
    };
    const expected = {
      nyc: { milk1L: 1.25, eggs12: 2.67, chicken1kg: 10.08, bread: 2.21 },
      boston: { milk1L: 1.19, eggs12: 2.55, chicken1kg: 9.64, bread: 2.11 },
      la: { milk1L: 1.26, eggs12: 2.44, chicken1kg: 10.45, bread: 2.24 },
      sf: { milk1L: 1.5, eggs12: 2.9, chicken1kg: 12.44, bread: 2.67 },
      seattle: { milk1L: 1.2, eggs12: 2.32, chicken1kg: 9.95, bread: 2.13 },
    };

    for (const [cityId, want] of Object.entries(expected)) {
      const config = CITY_CONFIGS[cityId as keyof typeof CITY_CONFIGS];
      const got = mapToGroceries(raw[config.blsRegion as 'northeast' | 'west'], BLS_SERIES[config.blsRegion as 'northeast' | 'west'], config.adjustmentFactor);
      expect({ milk1L: got.milk1L, eggs12: got.eggs12, chicken1kg: got.chicken1kg, bread: got.bread }).toEqual(want);
    }
  });

  it('2026-11 South 실제 값 → 댈러스·오스틴: 두 도시 차이는 보정계수뿐 (ADR-111)', () => {
    // BLS v1 공개 API 2026-12-17 조회: 우유 gallon 3.944, 달걀 doz 2.383, 식빵 lb 1.765, 닭가슴살 lb 3.919.
    const south = new Map([
      ['APU0300709112', 3.944],
      ['APU0300708111', 2.383],
      ['APU0300702111', 1.765],
      ['APU0300FF1101', 3.919],
    ]);
    const dallas = mapToGroceries(south, BLS_SERIES.south, CITY_CONFIGS.dallas.adjustmentFactor);
    const austin = mapToGroceries(south, BLS_SERIES.south, CITY_CONFIGS.austin.adjustmentFactor);

    expect(dallas).toMatchObject({ milk1L: 1.07, eggs12: 2.45, chicken1kg: 8.9, bread: 1.82 });
    expect(austin).toMatchObject({ milk1L: 1.02, eggs12: 2.34, chicken1kg: 8.47, bread: 1.73 });
    // 정적 품목은 시애틀(1.00) 과도 다르다 — 계수가 1.00 이 아니므로.
    expect(dallas.rice1kg).toBe(Math.round(STATIC_GROCERIES.rice1kg * 1.03 * 100) / 100);
    expect(austin.rice1kg).toBe(Math.round(STATIC_GROCERIES.rice1kg * 0.98 * 100) / 100);
  });

  it('2026-11 실제 값 → 시카고: 우유·달걀·식빵은 미국 전체, 닭가슴살은 Midwest × 1.04 (ADR-113)', () => {
    // BLS v1 공개 API 2026-12-21 조회: 우유 gallon 4.187, 달걀 doz 2.301, 식빵 lb 1.875 (미국 전체),
    // 닭가슴살 lb 3.851 (Midwest).
    const midwest = new Map([
      ['APU0000709112', 4.187],
      ['APU0000708111', 2.301],
      ['APU0000702111', 1.875],
      ['APU0200FF1101', 3.851],
    ]);
    const chicago = mapToGroceries(midwest, BLS_SERIES.midwest, CITY_CONFIGS.chicago.adjustmentFactor);

    expect(chicago).toEqual({
      milk1L: 1.15,
      eggs12: 2.39,
      rice1kg: 3.64,
      chicken1kg: 8.83,
      bread: 1.95,
      onion1kg: 2.91,
      apple1kg: 4.37,
      ramen: 1.56,
    });
  });

  it('2026-11 South 실제 값 → 애틀랜타: 텍사스와 같은 시리즈 × 1.00, 정적 품목은 시애틀(1.00)과 같다 (ADR-116)', () => {
    // BLS v1 공개 API 2026-12-23 조회 (조사 보고서): 2026-11 우유 gallon 3.944, 달걀 doz 2.383, 식빵 lb 1.765,
    // 닭가슴살 lb 3.919 — 2026-12-17 텍사스 테스트 값과 같다.
    const south = new Map([
      ['APU0300709112', 3.944],
      ['APU0300708111', 2.383],
      ['APU0300702111', 1.765],
      ['APU0300FF1101', 3.919],
    ]);
    const atlanta = mapToGroceries(south, BLS_SERIES.south, CITY_CONFIGS.atlanta.adjustmentFactor);
    const seattle = mapToGroceries(new Map(), BLS_SERIES.west, CITY_CONFIGS.seattle.adjustmentFactor);

    expect(atlanta).toMatchObject({ milk1L: 1.04, eggs12: 2.38, chicken1kg: 8.64, bread: 1.77 });
    for (const field of ['rice1kg', 'onion1kg', 'apple1kg', 'ramen'] as const) {
      expect(atlanta[field]).toBe(STATIC_GROCERIES[field]);
      expect(atlanta[field]).toBe(seattle[field]);
    }
  });

  it('BLS 실제 값 → 워싱턴 DC(South × 1.09)·샌디에이고(West × 1.12), 정적 품목은 정적 값 × 계수 (ADR-120)', () => {
    // BLS v2 공개 API 2026-12-29 조회 — South 2026-11: 우유 gallon 3.944, 달걀 doz 2.383, 식빵 lb 1.765, 닭가슴살 lb 3.919.
    // West: 우유 gallon 4.546 (2026-10 이 마지막 달), 식빵 lb 2.225, 닭가슴살 lb 4.416 (2026-11), 달걀은 미국 전체 doz 2.301.
    const south = new Map([
      ['APU0300709112', 3.944],
      ['APU0300708111', 2.383],
      ['APU0300702111', 1.765],
      ['APU0300FF1101', 3.919],
    ]);
    const west = new Map([
      ['APU0400709112', 4.546],
      ['APU0000708111', 2.301],
      ['APU0400702111', 2.225],
      ['APU0400FF1101', 4.416],
    ]);
    const dc = mapToGroceries(south, BLS_SERIES.south, CITY_CONFIGS.dc.adjustmentFactor);
    const sandiego = mapToGroceries(west, BLS_SERIES.west, CITY_CONFIGS.sandiego.adjustmentFactor);

    expect(dc).toEqual({
      milk1L: 1.14,
      eggs12: 2.6,
      rice1kg: 3.82,
      chicken1kg: 9.42,
      bread: 1.92,
      onion1kg: 3.05,
      apple1kg: 4.58,
      ramen: 1.64,
    });
    expect(sandiego).toEqual({
      milk1L: 1.35,
      eggs12: 2.58,
      rice1kg: 3.92,
      chicken1kg: 10.9,
      bread: 2.49,
      onion1kg: 3.14,
      apple1kg: 4.7,
      ramen: 1.68,
    });
  });

  it('BLS 데이터 부재: static fallback 사용 (milk 는 milk static 값)', () => {
    const blsData = new Map();
    const seriesIds = BLS_SERIES.northeast;
    const adjustmentFactor = 1.0;

    const result = mapToGroceries(blsData, seriesIds, adjustmentFactor);

    expect(result.milk1L).toBe(STATIC_GROCERIES.milk1L);
    expect(result.eggs12).toBe(STATIC_GROCERIES.eggs12);
    expect(result.chicken1kg).toBe(STATIC_GROCERIES.chicken1kg);
    expect(result.bread).toBe(STATIC_GROCERIES.bread);
    expect(result.rice1kg).toBe(STATIC_GROCERIES.rice1kg);
    expect(result.onion1kg).toBe(STATIC_GROCERIES.onion1kg);
    expect(result.apple1kg).toBe(STATIC_GROCERIES.apple1kg);
    expect(result.ramen).toBe(STATIC_GROCERIES.ramen);
  });

  it('도시별 보정계수 차이', () => {
    const blsData = new Map([['APU0000709112', 4.0]]);
    const seriesIds = BLS_SERIES.northeast;

    const nyc = mapToGroceries(blsData, seriesIds, 1.15);
    const boston = mapToGroceries(blsData, seriesIds, 1.10);

    expect(nyc.milk1L).toBeGreaterThan(boston.milk1L);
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
    expect(CITY_CONFIGS.dallas).toBeDefined();
    expect(CITY_CONFIGS.austin).toBeDefined();
  });

  it('각 도시 설정에 blsRegion + adjustmentFactor 포함', () => {
    for (const config of Object.values(CITY_CONFIGS)) {
      expect(['northeast', 'midwest', 'south', 'west']).toContain(config.blsRegion);
      expect(config.adjustmentFactor).toBeGreaterThan(0);
    }
  });

  it('ADR-059 보정계수 확인', () => {
    expect(CITY_CONFIGS.nyc.adjustmentFactor).toBe(1.15);
    expect(CITY_CONFIGS.sf.adjustmentFactor).toBe(1.25);
    expect(CITY_CONFIGS.la.adjustmentFactor).toBe(1.05);
    expect(CITY_CONFIGS.seattle.adjustmentFactor).toBe(1.00);
    expect(CITY_CONFIGS.boston.adjustmentFactor).toBe(1.10);
  });

  it('텍사스 보정계수 = BEA 2024 대도시 RPP ÷ 100 반올림 (댈러스 102.879, 오스틴 98.120 — ADR-111)', () => {
    expect(CITY_CONFIGS.dallas).toMatchObject({ blsRegion: 'south', adjustmentFactor: 1.03 });
    expect(CITY_CONFIGS.austin).toMatchObject({ blsRegion: 'south', adjustmentFactor: 0.98 });
    expect(CITY_CONFIGS.dallas.adjustmentFactor).toBe(Math.round(102.879) / 100);
    expect(CITY_CONFIGS.austin.adjustmentFactor).toBe(Math.round(98.12) / 100);
  });

  it('시카고 보정계수 = BEA 2024 대도시 RPP ÷ 100 반올림 (CBSA 16980 = 103.505 — ADR-113)', () => {
    expect(CITY_CONFIGS.chicago).toMatchObject({ blsRegion: 'midwest', adjustmentFactor: 1.04 });
    expect(CITY_CONFIGS.chicago.adjustmentFactor).toBe(Math.round(103.505) / 100);
  });

  it('애틀랜타 = South 권역, 보정계수 = BEA 2024 대도시 RPP ÷ 100 반올림 (CBSA 12060 = 100.047 — ADR-116)', () => {
    expect(CITY_CONFIGS.atlanta).toMatchObject({ blsRegion: 'south', adjustmentFactor: 1.0 });
    expect(CITY_CONFIGS.atlanta.adjustmentFactor).toBe(Math.round(100.047) / 100);
  });

  it('워싱턴 DC = South·샌디에이고 = West 권역, 보정계수 = BEA 2024 대도시 RPP ÷ 100 반올림 (CBSA 47900 = 108.811, 41740 = 111.998 — ADR-120)', () => {
    expect(CITY_CONFIGS.dc).toMatchObject({ blsRegion: 'south', adjustmentFactor: 1.09 });
    expect(CITY_CONFIGS.sandiego).toMatchObject({ blsRegion: 'west', adjustmentFactor: 1.12 });
    expect(CITY_CONFIGS.dc.adjustmentFactor).toBe(Math.round(108.811) / 100);
    expect(CITY_CONFIGS.sandiego.adjustmentFactor).toBe(Math.round(111.998) / 100);
  });

  it('BLS_SERIES: northeast + midwest + south + west 지역', () => {
    expect(BLS_SERIES.northeast).toBeDefined();
    expect(BLS_SERIES.midwest).toBeDefined();
    expect(BLS_SERIES.south).toBeDefined();
    expect(BLS_SERIES.west).toBeDefined();
    expect(BLS_SERIES.northeast.milk1L).toBeDefined();
    expect(BLS_SERIES.west.milk1L).toBeDefined();
  });

  it('BLS_SERIES: 닭가슴살 FF1101, 지역 값 없는 품목은 미국 전체 평균 (ADR-096)', () => {
    expect(BLS_SERIES).toEqual({
      northeast: {
        milk1L: 'APU0000709112',
        eggs12: 'APU0000708111',
        bread: 'APU0100702111',
        chicken1kg: 'APU0100FF1101',
      },
      // Midwest 는 닭가슴살만 자체 시리즈 — 우유·달걀은 2026년 값이 없고, 식빵은 2026-05 뒤로 끊겼다 (ADR-113).
      midwest: {
        milk1L: 'APU0000709112',
        eggs12: 'APU0000708111',
        bread: 'APU0000702111',
        chicken1kg: 'APU0200FF1101',
      },
      // South 는 네 품목 모두 자체 시리즈 (달걀 포함, ADR-111).
      south: {
        milk1L: 'APU0300709112',
        eggs12: 'APU0300708111',
        bread: 'APU0300702111',
        chicken1kg: 'APU0300FF1101',
      },
      west: {
        milk1L: 'APU0400709112',
        eggs12: 'APU0000708111',
        bread: 'APU0400702111',
        chicken1kg: 'APU0400FF1101',
      },
    });
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('food');
    expect(SOURCE.name).toContain('BLS CPI');
    expect(SOURCE.name).not.toContain('ADR-');
    expect(SOURCE.legacyNames).toContain('US BLS CPI + static estimates (ADR-059 adjustment)');
    expect(SOURCE.url).toContain('bls.gov');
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

  it('API 키 없음 + useStatic false: throw MissingApiKeyError', async () => {
    delete process.env.US_BLS_API_KEY;

    await expect(refreshUsBls({ dryRun: true })).rejects.toThrow('US_BLS_API_KEY');
  }, 30000);

  it('useStatic=true: API 키 없어도 정상 동작', async () => {
    delete process.env.US_BLS_API_KEY;

    const result = await refreshUsBls({ dryRun: true, useStatic: true, cities: ['nyc'] });

    expect(result.source).toBe('us_bls');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('정상 응답: food 필드 갱신', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => VALID_BLS_RESPONSE,
    });

    const result = await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    expect(result.source).toBe('us_bls');
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => VALID_BLS_RESPONSE,
    });

    await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    const nycPath = path.join(testDir, 'cities', 'nyc.json');
    expect(fs.existsSync(nycPath)).toBe(false);
  }, 30000);

  it('API 오류: 지역 경고 추가 + static fallback (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    expect((result.warnings ?? []).some((w: RefreshWarning) => w.cityId.startsWith('region:'))).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('chicken1kg 가 sanity 범위 밖: warnings 기록 + 결과는 STATIC×보정계수 (PR #20 회귀 차단)', async () => {
    // BLS API 가 의도와 다른 시리즈를 반환하는 시나리오 — chicken1kg 가 $10/lb 처럼 비정상이면
    // 원래 코드: 25.3 USD/kg 적재 (= 10 × 2.2 × 1.15). 수정 후: 11.5 USD/kg (= 10 × 1.15, STATIC 사용).
    const responseWithInvalidChicken = {
      status: 'REQUEST_SUCCEEDED',
      Results: {
        series: [
          { seriesID: 'APU0100FF1101', data: [{ value: '10.00' }] }, // out of [2.0, 9.0]
        ],
      },
    };
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => responseWithInvalidChicken,
    });

    const result = await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    expect(
      (result.warnings ?? []).some(
        (w: RefreshWarning) =>
          w.cityId.startsWith('region:') && w.reason.includes('chicken1kg') && w.reason.includes('out of range'),
      ),
    ).toBe(true);
    expect(result.errors).toEqual([]);

    const chickenChange = result.changes.find((c: RefreshChange) => c.field === 'food.groceries.chicken1kg');
    expect(chickenChange).toBeDefined();
    // STATIC_GROCERIES.chicken1kg(10.00) × adjustment(1.15) = 11.5 — 25.3 의 비정상 값 회귀 차단.
    expect(chickenChange?.newValue).toBeCloseTo(STATIC_GROCERIES.chicken1kg * 1.15, 2);
    expect(chickenChange?.newValue).toBeLessThan(20);
  }, 30000);

  it('최신 달이 "-": 직전 달 값 × 보정계수 + 어느 달 값을 썼는지 warnings (ADR-097)', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () =>
        blsResponse([
          { year: '2025', period: 'M10', value: '-' },
          { year: '2025', period: 'M09', value: '3.488' },
        ]),
    });

    const result = await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    const eggsChange = result.changes.find((c: RefreshChange) => c.field === 'food.groceries.eggs12');
    // 3.488 × 1.15 = 4.01. 정적 추정치로 떨어지면 4.50 × 1.15 = 5.18 (고치기 전 동작).
    expect(eggsChange?.newValue).toBe(4.01);
    expect(
      (result.warnings ?? []).some(
        (w: RefreshWarning) =>
          w.cityId === 'region:northeast' &&
          w.reason.includes(EGGS) &&
          w.reason.includes('no value for 2025-10') &&
          w.reason.includes('using 2025-09 value 3.488'),
      ),
    ).toBe(true);
    expect(result.errors).toEqual([]);
  }, 30000);

  it('모든 달이 "-": 정적 추정치 × 보정계수, 대체 warnings 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () =>
        blsResponse([
          { year: '2025', period: 'M10', value: '-' },
          { year: '2025', period: 'M09', value: '-' },
        ]),
    });

    const result = await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    const eggsChange = result.changes.find((c: RefreshChange) => c.field === 'food.groceries.eggs12');
    expect(eggsChange?.newValue).toBeCloseTo(STATIC_GROCERIES.eggs12 * 1.15, 2);
    expect((result.warnings ?? []).some((w: RefreshWarning) => w.reason.includes('no value for'))).toBe(false);
  }, 30000);

  it('직전 달 값도 BLS_VALUE_RANGES 검증을 받음: 범위 밖이면 정적 추정치 + 두 warnings', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () =>
        blsResponse([
          { year: '2025', period: 'M10', value: '-' },
          { year: '2025', period: 'M09', value: '9.5' }, // eggs12 범위 [1.0, 8.0] 밖
        ]),
    });

    const result = await refreshUsBls({ dryRun: true, cities: ['nyc'] });

    const eggsChange = result.changes.find((c: RefreshChange) => c.field === 'food.groceries.eggs12');
    expect(eggsChange?.newValue).toBeCloseTo(STATIC_GROCERIES.eggs12 * 1.15, 2);
    const reasons = (result.warnings ?? []).map((w: RefreshWarning) => w.reason);
    expect(reasons.some((r: string) => r.includes('using 2025-09 value 9.5'))).toBe(true);
    expect(reasons.some((r: string) => r.includes('eggs12') && r.includes('out of range'))).toBe(true);
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshUsBls({ dryRun: true, useStatic: true, cities: ['nyc'] });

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
});
