/**
 * visas.mjs 테스트.
 * TESTING.md §9-A.9 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshVisas, {
  VISA_REGISTRY,
  VN_USD_TO_VND,
  CITY_TO_COUNTRY,
  CITY_CONFIGS,
  buildSource,
  getVisaForCity,
  fetchVisaFees,
} from '../visas.mjs';
import type { RefreshChange, RefreshWarning } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-visas-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-visas-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

type VisaRegistryEntry = {
  name: string;
  url: string;
  studentApplicationFee: number;
  workApplicationFee: number;
};

describe('VISA_REGISTRY', () => {
  it('11개 국가 모두 포함', () => {
    expect(Object.keys(VISA_REGISTRY)).toHaveLength(11);
  });

  it('각 국가에 비자 fee 필수 필드 포함', () => {
    for (const [, registry] of Object.entries(VISA_REGISTRY) as [string, VisaRegistryEntry][]) {
      expect(registry.name.length).toBeGreaterThan(0);
      expect(registry.url).toMatch(/^https?:\/\//);
      expect(typeof registry.studentApplicationFee).toBe('number');
      expect(registry.studentApplicationFee).toBeGreaterThan(0);
      expect(typeof registry.workApplicationFee).toBe('number');
      expect(registry.workApplicationFee).toBeGreaterThan(0);
    }
  });

  // 정착 비용 추정은 내역도 공식 출처도 없어 없앴다 (ADR-110).
  it('등록부에 settlementApprox 가 없다', () => {
    for (const registry of Object.values(VISA_REGISTRY)) {
      expect(registry).not.toHaveProperty('settlementApprox');
    }
  });

  // 호치민 수수료가 달러 금액(25) 그대로 동 단위에 들어가 화면에 "1원" 으로 나온 결함의 회귀 방지 (ADR-105).
  it('모든 금액이 도시 통화 기준 — 원으로 바꿔 1만원 이상 (통화 단위 혼동 차단)', () => {
    const fx = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../../data/static/fx_fallback.json'), 'utf-8'),
    ) as { rates: Record<string, number> };
    const MIN_KRW = 10000;
    const violations: string[] = [];

    for (const [cityId, countryCode] of Object.entries(CITY_TO_COUNTRY) as [string, string][]) {
      const currency = (CITY_CONFIGS as Record<string, { currency: string }>)[cityId]?.currency;
      const rate = currency === undefined ? undefined : fx.rates[currency];
      const registry = (VISA_REGISTRY as Record<string, VisaRegistryEntry>)[countryCode];
      if (rate === undefined || registry === undefined) {
        throw new Error(`${cityId}: 환율(${currency}) 또는 registry(${countryCode}) 없음`);
      }
      for (const field of ['studentApplicationFee', 'workApplicationFee'] as const) {
        const krw = registry[field] * rate;
        if (krw < MIN_KRW) {
          violations.push(`${cityId} visa.${field} = ${registry[field]} ${currency} ≈ ${Math.round(krw)}원`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('베트남: 달러로 고시된 수수료(25·50 USD)를 동으로 환산해 저장 (ADR-105)', () => {
    const vn = VISA_REGISTRY.VN;
    expect(VN_USD_TO_VND).toBeGreaterThan(20000);
    expect(VN_USD_TO_VND).toBeLessThan(35000);
    expect(vn.studentApplicationFee).toBe(25 * VN_USD_TO_VND);
    expect(vn.workApplicationFee).toBe(50 * VN_USD_TO_VND);
  });

  it('미국: 22 CFR 22.1 Item 21 — 학생(F·M·J, 청원 없는 비자) 185 · 취업(H·L·O·P·Q·R 청원 기반) 205 (ADR-119)', () => {
    expect(VISA_REGISTRY.US.studentApplicationFee).toBe(185);
    expect(VISA_REGISTRY.US.workApplicationFee).toBe(205);
  });
});

describe('CITY_TO_COUNTRY', () => {
  it('27개 도시 모두 매핑', () => {
    expect(Object.keys(CITY_TO_COUNTRY)).toHaveLength(27);
  });

  it('각 도시가 유효한 국가 코드로 매핑', () => {
    for (const [, countryCode] of Object.entries(CITY_TO_COUNTRY)) {
      expect((VISA_REGISTRY as any)[countryCode]).toBeDefined();
    }
  });

  it('댈러스·오스틴은 미국 등록부를 그대로 쓴다 (ADR-111)', () => {
    expect(CITY_TO_COUNTRY.dallas).toBe('US');
    expect(CITY_TO_COUNTRY.austin).toBe('US');
  });

  it('시카고도 미국 등록부를 그대로 쓴다 (ADR-113)', () => {
    expect(CITY_TO_COUNTRY.chicago).toBe('US');
  });

  it('캘거리는 캐나다, 애틀랜타는 미국 등록부를 그대로 쓴다 (ADR-116)', () => {
    expect(CITY_TO_COUNTRY.calgary).toBe('CA');
    expect(CITY_TO_COUNTRY.atlanta).toBe('US');
  });

  it('워싱턴 DC·샌디에이고도 미국 등록부를 그대로 쓴다 (ADR-120)', () => {
    expect(CITY_TO_COUNTRY.dc).toBe('US');
    expect(CITY_TO_COUNTRY.sandiego).toBe('US');
  });
});

describe('CITY_CONFIGS', () => {
  it('27개 도시 설정', () => {
    expect(Object.keys(CITY_CONFIGS)).toHaveLength(27);
  });

  it('각 도시 필수 필드 포함', () => {
    for (const [cityId, config] of Object.entries(CITY_CONFIGS)) {
      expect(config.id).toBe(cityId);
      expect(config.name.ko).toBeDefined();
      expect(config.name.en).toBeDefined();
      expect(config.country).toBeDefined();
      expect(config.currency).toBeDefined();
      expect(config.region).toBeDefined();
    }
  });
});

describe('buildSource', () => {
  it('visa 카테고리', () => {
    expect(buildSource('vancouver').category).toBe('visa');
  });

  it('url = 해당 도시 국가 registry 의 실제 정부 페이지 (ADR-071)', () => {
    expect(buildSource('vancouver').url).toBe(VISA_REGISTRY.CA.url);
    expect(buildSource('tokyo').url).toBe(VISA_REGISTRY.JP.url);
  });

  it('url 이 우리 저장소(github.com) 를 가리키지 않음 — 27개 도시 전부 (ADR-071)', () => {
    for (const cityId of Object.keys(CITY_TO_COUNTRY)) {
      expect(buildSource(cityId).url).not.toContain('github.com');
    }
  });

  it('출처명은 기관 고유명 + 한국어 서술 + "정적 추정치" 마커 (ADR-070, AUTOMATION.md §8)', () => {
    expect(buildSource('vancouver').name).toBe(
      '캐나다 이민·난민·시민권부(IRCC) 공식 비자 수수료 페이지 (정적 추정치)',
    );
    expect(buildSource('tokyo').name).toBe('일본 외무성 공식 비자 수수료 페이지 (정적 추정치)');
  });

  it('출처명이 도시별로 다름 + 모든 도시가 마커 유지', () => {
    for (const cityId of Object.keys(CITY_TO_COUNTRY)) {
      const { name } = buildSource(cityId);
      expect(name).toContain('비자');
      expect(name).toContain('정적 추정치');
    }
    expect(buildSource('vancouver').name).not.toBe(buildSource('tokyo').name);
  });

  it('같은 국가 도시는 동일 출처 (도쿄 = 오사카)', () => {
    expect(buildSource('tokyo')).toEqual(buildSource('osaka'));
  });

  it('legacyNames 에 구 한국어명·구 영문명 둘 다 포함 (데이터 중복 방지)', () => {
    const { legacyNames } = buildSource('vancouver');
    expect(legacyNames).toContain('각국 정부 공식 비자 수수료 페이지 (정적 추정치)');
    expect(legacyNames).toContain('Government visa fee pages (static estimates)');
  });

  it('registry 미등록 도시: 명시적 throw (silent fallback 금지)', () => {
    expect(() => buildSource('unknown-city')).toThrow(/No visa registry entry/);
  });
});

describe('fetchVisaFees', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useRealTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('정상 응답: visa 객체 반환', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '<html>visa page</html>',
    });

    const result = await fetchVisaFees('CA');

    expect(result.visa).toBeDefined();
    expect((result.visa as any).studentApplicationFee).toBe(VISA_REGISTRY.CA.studentApplicationFee);
    expect((result.visa as any).workApplicationFee).toBe(VISA_REGISTRY.CA.workApplicationFee);
    expect(result.visa).not.toHaveProperty('settlementApprox');
    expect(result.fetchedFromPage).toBe(true);
  }, 30000);

  it('fetch 실패: static fallback 사용', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await fetchVisaFees('CA');

    expect(result.visa).toBeDefined();
    expect(result.fetchedFromPage).toBe(false);
  }, 30000);

  it('알 수 없는 국가: error 반환', async () => {
    const result = await fetchVisaFees('XX');

    expect(result.visa).toBeNull();
    expect(result.error).toContain('Unknown country');
  }, 30000);
});

describe('getVisaForCity', () => {
  it('정상 도시: visa 객체 반환', async () => {
    const result = await getVisaForCity('vancouver', { useStatic: true });

    expect(result.visa).toBeDefined();
    expect((result.visa as any).studentApplicationFee).toBe(VISA_REGISTRY.CA.studentApplicationFee);
    expect((result.visa as any).workApplicationFee).toBe(VISA_REGISTRY.CA.workApplicationFee);
    expect(result.visa).not.toHaveProperty('settlementApprox');
  });

  it('알 수 없는 도시: null + 에러', async () => {
    const result = await getVisaForCity('unknown-city', { useStatic: true });

    expect(result.visa).toBeNull();
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('미국 도시들: 동일한 비자 fee', async () => {
    const nycResult = await getVisaForCity('nyc', { useStatic: true });
    const laResult = await getVisaForCity('la', { useStatic: true });
    const sfResult = await getVisaForCity('sf', { useStatic: true });

    expect((nycResult.visa as any).studentApplicationFee).toBe((laResult.visa as any).studentApplicationFee);
    expect((laResult.visa as any).studentApplicationFee).toBe((sfResult.visa as any).studentApplicationFee);
  });

  it('일본 도시: JPY 단위 수수료', async () => {
    const result = await getVisaForCity('tokyo', { useStatic: true });

    expect((result.visa as any).studentApplicationFee).toBeGreaterThanOrEqual(1000);
  });

  it('호치민: VND 단위 수수료', async () => {
    const result = await getVisaForCity('hochiminh', { useStatic: true });

    expect((result.visa as any).studentApplicationFee).toBeGreaterThan(100000);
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

  it('dryRun=true + useStatic=true: 파일 미갱신', async () => {
    const result = await refreshVisas({ dryRun: true, useStatic: true });

    expect(result.source).toBe('visas');
    expect(result.changes.length).toBeGreaterThan(0);

    const vancouverPath = path.join(testDir, 'cities', 'vancouver.json');
    expect(fs.existsSync(vancouverPath)).toBe(false);
  }, 30000);

  it('특정 도시만 갱신', async () => {
    const result = await refreshVisas({ dryRun: true, useStatic: true, cities: ['vancouver'] });

    const vancouverChanges = result.changes.filter((c: RefreshChange) => c.cityId === 'vancouver');
    const torontoChanges = result.changes.filter((c: RefreshChange) => c.cityId === 'toronto');

    expect(vancouverChanges.length).toBeGreaterThan(0);
    expect(torontoChanges.length).toBe(0);
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshVisas({ dryRun: true, useStatic: true });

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

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'vancouver',
      name: { ko: '밴쿠버', en: 'Vancouver' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 1000, studio: 1500, oneBed: 1800, twoBed: 2200 },
      food: { restaurantMeal: 2000, cafe: 500, groceries: { milk1L: 300, eggs12: 400, rice1kg: 350, chicken1kg: 1400, bread: 350 } },
      transport: { monthlyPass: 10000, singleRide: 300, taxiBase: 400 },
      visa: {
        studentApplicationFee: 100,
        workApplicationFee: 200,
      },
      sources: [{ category: 'rent', name: 'CMHC', url: 'https://cmhc.ca/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'vancouver.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshVisas({ dryRun: true, useStatic: true, cities: ['vancouver'] });

    expect(result.changes.length).toBeGreaterThan(0);
    const visaChange = result.changes.find((c: RefreshChange) => c.field.includes('visa'));
    expect(visaChange).toBeDefined();
    expect(typeof visaChange?.pctChange).toBe('number');
  }, 30000);

  it('값 변동 0 + 구 출처명 잔존: 이름만 이전 (ADR-070) — 재실행은 no-op', async () => {
    const cityPath = path.join(testDir, 'cities', 'vancouver.json');
    const ca = VISA_REGISTRY.CA;
    const existingData = {
      id: 'vancouver',
      name: { ko: '밴쿠버', en: 'Vancouver' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 1000, studio: 1500, oneBed: 1800, twoBed: 2200 },
      food: { restaurantMeal: 2000, cafe: 500, groceries: { milk1L: 300, eggs12: 400, rice1kg: 350, chicken1kg: 1400, bread: 350 } },
      transport: { monthlyPass: 10000, singleRide: 300, taxiBase: 400 },
      // registry 와 동일한 값 → 숫자 변동 0.
      visa: {
        studentApplicationFee: ca.studentApplicationFee,
        workApplicationFee: ca.workApplicationFee,
      },
      // 이전 상태: 구 한국어 출처명 + 우리 저장소를 가리키던 url.
      sources: [
        {
          category: 'visa',
          name: '각국 정부 공식 비자 수수료 페이지 (정적 추정치)',
          url: 'https://github.com/laegel123/overseas-cost-app/blob/main/docs/DATA_SOURCES.md',
          accessedAt: '2026-04-01',
        },
      ],
    };
    fs.writeFileSync(cityPath, JSON.stringify(existingData));

    const first = await refreshVisas({ useStatic: true, cities: ['vancouver'] });
    expect(first.changes).toHaveLength(0);
    expect(first.cities).toContain('vancouver');

    const written = JSON.parse(fs.readFileSync(cityPath, 'utf-8'));
    const visaSources = written.sources.filter((s: { category: string }) => s.category === 'visa');
    expect(visaSources).toHaveLength(1);
    expect(visaSources[0].name).toBe(buildSource('vancouver').name);
    expect(visaSources[0].url).toBe(buildSource('vancouver').url);
    expect(written.visa).toEqual(existingData.visa);

    // 이전 완료 후 재실행 = 쓸 이유 없음.
    const second = await refreshVisas({ useStatic: true, cities: ['vancouver'] });
    expect(second.cities).not.toContain('vancouver');
  }, 30000);

  it('수수료 변동 0 + 옛 settlementApprox 잔존: 그 필드만 지운다 (ADR-110) — 재실행은 no-op', async () => {
    const cityPath = path.join(testDir, 'cities', 'vancouver.json');
    const ca = VISA_REGISTRY.CA;
    const source = buildSource('vancouver');
    const existingData = {
      id: 'vancouver',
      name: { ko: '밴쿠버', en: 'Vancouver' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 1000, studio: 1500, oneBed: 1800, twoBed: 2200 },
      food: { restaurantMeal: 2000, cafe: 500, groceries: { milk1L: 300, eggs12: 400, rice1kg: 350, chicken1kg: 1400, bread: 350 } },
      transport: { monthlyPass: 10000, singleRide: 300, taxiBase: 400 },
      visa: {
        studentApplicationFee: ca.studentApplicationFee,
        workApplicationFee: ca.workApplicationFee,
        settlementApprox: 2500,
      },
      sources: [{ category: 'visa', name: source.name, url: source.url, accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(cityPath, JSON.stringify(existingData));

    const first = await refreshVisas({ useStatic: true, cities: ['vancouver'] });
    expect(first.changes).toEqual([
      { cityId: 'vancouver', field: 'visa.settlementApprox', oldValue: 2500, newValue: null, pctChange: -100 },
    ]);
    expect(first.cities).toEqual(['vancouver']);

    const written = JSON.parse(fs.readFileSync(cityPath, 'utf-8'));
    expect(written.visa).toEqual({
      studentApplicationFee: ca.studentApplicationFee,
      workApplicationFee: ca.workApplicationFee,
    });
    // visa 밖의 값은 그대로다.
    expect(written.rent).toEqual(existingData.rent);
    expect(written.food).toEqual(existingData.food);
    expect(written.transport).toEqual(existingData.transport);

    const second = await refreshVisas({ useStatic: true, cities: ['vancouver'] });
    expect(second.changes).toHaveLength(0);
    expect(second.cities).not.toContain('vancouver');
  }, 30000);

  it('알 수 없는 도시: errors에 추가', async () => {
    const result = await refreshVisas({ dryRun: true, useStatic: true, cities: ['unknown-city'] });

    expect(result.errors.length).toBeGreaterThan(0);
  }, 30000);

  it('페이지 fetch 실패: warnings 에 기록 + errors 미추가 + static fallback (v1.0 reachability check 정책)', async () => {
    // v1.0 에서는 HTML 파싱 미구현 — fetchedFromPage:false 든 true 든 동일 static 값 반환.
    // 정부 사이트 봇 차단으로 reachability 가 자주 실패하므로 errors 가 아니라 warnings 로 기록 (ADR-079).
    fetchSpy.mockRejectedValue(new Error('Network error'));
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});

    const result = await refreshVisas({ dryRun: true, cities: ['vancouver'] });

    expect(result.errors).toEqual([]);
    expect((result.warnings ?? []).some((w: RefreshWarning) => w.reason.includes('page unreachable'))).toBe(
      true,
    );
    expect(result.changes.length).toBeGreaterThan(0);
    infoSpy.mockRestore();
  }, 30000);

  it('통화별 비자 fee 확인', async () => {
    const result = await refreshVisas({ dryRun: true, useStatic: true });

    const jpChanges = result.changes.filter((c: RefreshChange) => c.cityId === 'tokyo' || c.cityId === 'osaka');
    const vnChanges = result.changes.filter((c: RefreshChange) => c.cityId === 'hochiminh');

    for (const change of jpChanges) {
      if (change.field === 'visa.studentApplicationFee') {
        expect(change.newValue).toBeGreaterThanOrEqual(1000);
      }
    }

    for (const change of vnChanges) {
      if (change.field === 'visa.studentApplicationFee') {
        expect(change.newValue).toBeGreaterThan(100000);
      }
    }
  }, 30000);
});
