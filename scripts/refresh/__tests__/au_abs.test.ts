/**
 * au_abs.mjs 테스트.
 * TESTING.md §9-A.8 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshAuAbs, {
  mapToRent,
  weeklyToMonthly,
  CITY_CONFIGS,
  STATIC_RENT,
  STATIC_GROCERIES,
  STATIC_FOOD,
  SOURCE_RENT,
  SOURCE_FOOD,
} from '../au_abs.mjs';
import type { RefreshChange, RefreshError } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-au-abs-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-au-abs-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

describe('weeklyToMonthly', () => {
  it('주간 임대료 → 월간 환산 (× 4.33)', () => {
    expect(weeklyToMonthly(250)).toBe(Math.round(250 * 4.33));
    expect(weeklyToMonthly(450)).toBe(Math.round(450 * 4.33));
  });

  it('정수 반올림', () => {
    const result = weeklyToMonthly(100);
    expect(Number.isInteger(result)).toBe(true);
  });
});

describe('mapToRent', () => {
  it('시드니: 주간 → 월간 환산된 임대료', () => {
    const result = mapToRent('sydney');

    expect(result.share).toBe(weeklyToMonthly(STATIC_RENT.sydney.share));
    expect(result.studio).toBe(weeklyToMonthly(STATIC_RENT.sydney.studio));
    expect(result.oneBed).toBe(weeklyToMonthly(STATIC_RENT.sydney.oneBed));
    expect(result.twoBed).toBe(weeklyToMonthly(STATIC_RENT.sydney.twoBed));
  });

  it('멜버른: 주간 → 월간 환산된 임대료', () => {
    const result = mapToRent('melbourne');

    expect(result.share).toBe(weeklyToMonthly(STATIC_RENT.melbourne.share));
    expect(result.studio).toBe(weeklyToMonthly(STATIC_RENT.melbourne.studio));
  });

  it('정적 월세가 없는 도시: 시드니 값으로 채우지 않고 throw', () => {
    expect(() => mapToRent('brisbane')).toThrow(/brisbane/);
  });
});

describe('STATIC_GROCERIES', () => {
  // ADR-114 — 예전 CPI 자리(우유·계란·식빵·닭고기)의 기본값을 정적값으로 옮겼다. 값은 같아야 한다.
  it('8개 품목, 예전 기본값 그대로', () => {
    expect(STATIC_GROCERIES).toEqual({
      milk1L: 2.5,
      eggs12: 6.5,
      bread: 3.8,
      chicken1kg: 12,
      rice1kg: 3.5,
      onion1kg: 2.8,
      apple1kg: 5.5,
      ramen: 2,
    });
  });
});

describe('constants', () => {
  it('CITY_CONFIGS: 시드니/멜버른 포함', () => {
    expect(Object.keys(CITY_CONFIGS)).toHaveLength(2);
    expect(CITY_CONFIGS.sydney).toBeDefined();
    expect(CITY_CONFIGS.melbourne).toBeDefined();
  });

  it('시드니 설정에 필수 필드 포함', () => {
    const sydney = CITY_CONFIGS.sydney;
    expect(sydney.id).toBe('sydney');
    expect(sydney.name.ko).toBe('시드니');
    expect(sydney.name.en).toBe('Sydney');
    expect(sydney.country).toBe('AU');
    expect(sydney.currency).toBe('AUD');
    expect(sydney.region).toBe('oceania');
  });

  it('멜버른 설정에 필수 필드 포함', () => {
    const melbourne = CITY_CONFIGS.melbourne;
    expect(melbourne.id).toBe('melbourne');
    expect(melbourne.name.ko).toBe('멜버른');
    expect(melbourne.name.en).toBe('Melbourne');
  });

  it('SOURCE_RENT 정의', () => {
    expect(SOURCE_RENT.category).toBe('rent');
    expect(SOURCE_RENT.name).toContain('ABS');
    expect(SOURCE_RENT.url).toContain('abs.gov.au');
  });

  it('SOURCE_FOOD 정의', () => {
    expect(SOURCE_FOOD.category).toBe('food');
    expect(SOURCE_FOOD.name).toContain('ABS');
    expect(SOURCE_FOOD.url).toContain('abs.gov.au');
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

  it('useStatic=true: API 호출 없이 정상 동작', async () => {
    const result = await refreshAuAbs({ dryRun: true, useStatic: true });

    expect(result.source).toBe('au_abs');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshAuAbs({ dryRun: true, useStatic: true });

    const sydneyPath = path.join(testDir, 'cities', 'sydney.json');
    expect(fs.existsSync(sydneyPath)).toBe(false);
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshAuAbs({ dryRun: true, useStatic: true });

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

  it('시드니/멜버른 모두 처리', async () => {
    const result = await refreshAuAbs({ dryRun: true, useStatic: true });

    const sydneyChanges = result.changes.filter((c: RefreshChange) => c.cityId === 'sydney');
    const melbourneChanges = result.changes.filter((c: RefreshChange) => c.cityId === 'melbourne');

    expect(sydneyChanges.length).toBeGreaterThan(0);
    expect(melbourneChanges.length).toBeGreaterThan(0);
  }, 30000);

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'sydney',
      name: { ko: '시드니', en: 'Sydney' },
      country: 'AU',
      currency: 'AUD',
      region: 'oceania',
      lastUpdated: '2026-04-01',
      rent: { share: 1000, studio: 1500, oneBed: 1800, twoBed: 2200 },
      food: { restaurantMeal: 20, cafe: 4.5, groceries: { milk1L: 2.0, eggs12: 5.0, rice1kg: 3.0, chicken1kg: 10.0, bread: 3.0 } },
      transport: { monthlyPass: 180, singleRide: 3.5, taxiBase: 3.2 },
      sources: [{ category: 'rent', name: 'ABS', url: 'https://abs.gov.au/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'sydney.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshAuAbs({ dryRun: true, useStatic: true, cities: ['sydney'] });

    expect(result.changes.length).toBeGreaterThan(0);
    const rentChange = result.changes.find((c: RefreshChange) => c.field.startsWith('rent.'));
    expect(rentChange).toBeDefined();
    expect(typeof rentChange?.pctChange).toBe('number');
  }, 30000);

  it('알 수 없는 도시: errors에 추가', async () => {
    const result = await refreshAuAbs({ dryRun: true, useStatic: true, cities: ['unknown-city'] });

    expect(result.errors.some((e: RefreshError) => e.cityId === 'unknown-city')).toBe(true);
  }, 30000);

  // ADR-114 — ABS 는 가격 수준이 아니라 지수만 낸다. 예전에는 없는 호스트를 불러 실패를 삼키고
  // 정적값을 조용히 썼다. 부를 API 가 없으므로 부르지 않고, 값이 정적 추정치라는 사실을 매 실행
  // warnings 로 남긴다 (silent fail 금지). 404 모킹은 예전 코드에서 이 테스트가 빨리 실패하게 하려는 것.
  it('ABS 를 부르지 않고, 월세·식비가 정적 추정치임을 warnings 에 남긴다', async () => {
    fetchSpy.mockImplementation(async () => new Response('not found', { status: 404 }));

    const result = await refreshAuAbs({ dryRun: true, cities: ['sydney'] });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([{ cityId: 'all', reason: expect.stringContaining('static') }]);
  }, 30000);

  // 브리즈번처럼 CITY_CONFIGS 에만 도시를 더하면 예전에는 시드니 월세가 그 도시 JSON 에 조용히 들어갔다.
  it('CITY_CONFIGS 에만 있고 STATIC_RENT 가 없는 도시: 시드니 월세를 쓰지 않고 실패', async () => {
    fetchSpy.mockImplementation(async () => new Response('not found', { status: 404 }));
    const configs = CITY_CONFIGS as Record<string, (typeof CITY_CONFIGS)['sydney']>;
    configs.brisbane = { ...CITY_CONFIGS.sydney, id: 'brisbane', name: { ko: '브리즈번', en: 'Brisbane' } };

    try {
      await expect(refreshAuAbs({ cities: ['brisbane'] })).rejects.toThrow(/brisbane/);
      expect(fs.existsSync(path.join(testDir, 'cities', 'brisbane.json'))).toBe(false);
    } finally {
      delete configs.brisbane;
    }
  }, 30000);
});
