/**
 * kr_kosis.mjs 테스트.
 * TESTING.md §9-A.3 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshKrKosis, {
  parseCpiData,
  cpiToPrice,
  monthsBehind,
  ITEM_CODES,
  BASE_PRICES,
  EXPECTED_UNIT,
  MAX_LAG_MONTHS,
  SOURCE,
} from '../kr_kosis.mjs';
import type { RefreshChange, RefreshError } from './_test-types';

let originalDataDir: string | undefined;
let originalApiKey: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-kr-kosis-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  originalApiKey = process.env.KOSIS_API_KEY;
  process.env.DATA_DIR = path.join(testDir, 'cities');
  process.env.KOSIS_API_KEY = 'test-api-key';
});

afterEach(() => {
  if (testDir && testDir.includes('test-kr-kosis-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  process.env.KOSIS_API_KEY = originalApiKey;
  jest.restoreAllMocks();
});

const NOW = new Date('2026-12-01T00:00:00Z');

// 2026-12-01 실제 KOSIS 응답 행 (DT_1J22112, objL1=T11, objL2=F01+F01K01133, itmId=T) 의 필드 일부.
// 품목 코드는 ITM_ID(항목 'T') 가 아니라 C2 에, 단위는 전각 '＝' 로 온다 (ADR-091).
function cpiRow(c2: string, dt: string, prdDe: string, unit = '2020＝100') {
  return {
    ORG_ID: '101',
    TBL_ID: 'DT_1J22112',
    C1: 'T11',
    C1_NM: '서울특별시',
    C2: c2,
    C2_NM: c2 === 'F01' ? '외식' : '커피(외식)',
    ITM_ID: 'T',
    ITM_NM: '소비자물가지수',
    UNIT_NM: unit,
    PRD_SE: 'M',
    PRD_DE: prdDe,
    DT: dt,
  };
}

const VALID_CPI_RESPONSE = [
  cpiRow('F01', '128.42', '202609'),
  cpiRow('F01', '128.68', '202610'),
  cpiRow('F01K01133', '111.87', '202609'),
  cpiRow('F01K01133', '111.87', '202610'),
];

describe('parseCpiData', () => {
  it('실제 응답 행: 품목 코드는 C2, 단위의 전각 ＝ 는 = 로', () => {
    const items = parseCpiData(VALID_CPI_RESPONSE);
    expect(items).toHaveLength(4);
    expect(items[1]).toEqual({ itemCode: 'F01', cpi: 128.68, period: '202610', unit: EXPECTED_UNIT });
  });

  it('빈 응답: 빈 배열', () => {
    expect(parseCpiData(null)).toEqual([]);
    expect(parseCpiData([])).toEqual([]);
    expect(parseCpiData({})).toEqual([]);
  });

  it('유효하지 않은 CPI 무시', () => {
    const data = [
      cpiRow('F01', 'abc', '202610'),
      cpiRow('F01K01133', '0', '202610'),
      cpiRow('F01', '-10', '202610'),
    ];
    const items = parseCpiData(data);
    expect(items).toHaveLength(0);
  });

  it('C2 없는 행 무시 (ITM_ID 는 품목 코드가 아니다)', () => {
    expect(parseCpiData([{ ITM_ID: 'T', DT: '128.68', PRD_DE: '202610', UNIT_NM: '2020＝100' }])).toEqual([]);
  });

  it('기간·단위 없는 데이터도 파싱', () => {
    const data = [{ C2: 'F01', DT: '110.0' }];
    const items = parseCpiData(data);
    expect(items[0]).toEqual({ itemCode: 'F01', cpi: 110.0, period: '', unit: '' });
  });
});

describe('monthsBehind', () => {
  it('같은 달 0, 전달 1, 연 경계', () => {
    expect(monthsBehind('202612', NOW)).toBe(0);
    expect(monthsBehind('202610', NOW)).toBe(2);
    expect(monthsBehind('202611', new Date('2027-01-15T00:00:00Z'))).toBe(2);
  });
});

describe('cpiToPrice', () => {
  it('restaurantMeal: 기준가 9000원 기준 변환', () => {
    const price = cpiToPrice('restaurantMeal', 100);
    expect(price).toBe(9000);
  });

  it('restaurantMeal: CPI 115 → 10400원 (반올림)', () => {
    const price = cpiToPrice('restaurantMeal', 115);
    expect(price).toBe(10400);
  });

  it('cafe: 기준가 5500원 기준 변환', () => {
    const price = cpiToPrice('cafe', 100);
    expect(price).toBe(5500);
  });

  it('cafe: CPI 108 → 5900원', () => {
    const price = cpiToPrice('cafe', 108);
    expect(price).toBe(5900);
  });

  it('100원 단위 반올림', () => {
    const price = cpiToPrice('restaurantMeal', 112.3);
    expect(price % 100).toBe(0);
  });
});

describe('constants', () => {
  it('ITEM_CODES: 외식 F01, 커피(외식) F01K01133 (DT_1J22112 품목별 분류)', () => {
    expect(ITEM_CODES.restaurantMeal).toBe('F01');
    expect(ITEM_CODES.cafe).toBe('F01K01133');
  });

  it('BASE_PRICES: 기준 가격 정의', () => {
    expect(BASE_PRICES.restaurantMeal).toBe(9000);
    expect(BASE_PRICES.cafe).toBe(5500);
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('food');
    expect(SOURCE.name).toContain('KOSIS');
    expect(SOURCE.url).toContain('kosis');
  });
});

describe('refresh (integration)', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  it('API 키 부재: MissingApiKeyError throw', async () => {
    delete process.env.KOSIS_API_KEY;

    await expect(refreshKrKosis()).rejects.toThrow('KOSIS_API_KEY');
  });

  it('요청: DT_1J22112 · objL1 서울 T11 · objL2 F01+F01K01133 · itmId T (2026-12-01 실제 응답으로 확인)', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    await refreshKrKosis({ dryRun: true, now: NOW });

    const url = new URL(String(fetchSpy.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe('https://kosis.kr/openapi/Param/statisticsParameterData.do');
    expect(url.searchParams.get('orgId')).toBe('101');
    expect(url.searchParams.get('tblId')).toBe('DT_1J22112');
    expect(url.searchParams.get('objL1')).toBe('T11');
    expect(url.searchParams.get('objL2')).toBe('F01+F01K01133');
    expect(url.searchParams.get('itmId')).toBe('T');
    expect(url.searchParams.get('prdSe')).toBe('M');
    expect(url.searchParams.get('startPrdDe')).toBe('202501');
    expect(url.searchParams.get('endPrdDe')).toBe('202612');
    expect(url.searchParams.get('apiKey')).toBe('test-api-key');
  });

  it('정상 응답: 최신 월 지수 × 2020 기준 가격 — 외식 11,600 · 카페 6,200, warnings 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    const result = await refreshKrKosis({ dryRun: true, now: NOW });

    expect(result.source).toBe('kr_kosis');
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.changes.map((c: RefreshChange) => [c.field, c.newValue])).toEqual([
      ['food.restaurantMeal', 11600],
      ['food.cafe', 6200],
    ]);
  });

  it('단위가 2020=100 이 아니면 (기준년도 개편): errors, 갱신 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify([cpiRow('F01', '101.2', '202612', '2025＝100'), cpiRow('F01K01133', '100.4', '202612', '2025＝100')]),
    });

    const result = await refreshKrKosis({ dryRun: true, now: NOW });

    expect(result.cities).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.reason).toContain('Unexpected CPI unit ["2025=100"] (expected 2020=100)');
  });

  it(`최신 월이 ${MAX_LAG_MONTHS}개월보다 오래되면 (표 갱신 중단 의심): 값은 갱신하고 warnings`, async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    // 최신 202610 → 2027-02 기준 4개월 전.
    const result = await refreshKrKosis({ dryRun: true, now: new Date('2027-02-15T00:00:00Z') });

    expect(result.errors).toEqual([]);
    expect(result.changes).toHaveLength(2);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings?.[0]?.reason).toContain('Latest CPI for restaurantMeal (F01) is 202610');
  });

  it('dryRun=true: 파일 미갱신', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    await refreshKrKosis({ dryRun: true });

    const seoulPath = path.join(testDir, 'cities', 'seoul.json');
    expect(fs.existsSync(seoulPath)).toBe(false);
  });

  it('최신 기간 데이터 사용', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    const result = await refreshKrKosis({ dryRun: true, now: NOW });

    const mealChange = result.changes.find((c: RefreshChange) => c.field === 'food.restaurantMeal');
    expect(mealChange?.newValue).toBe(cpiToPrice('restaurantMeal', 128.68));
  });

  it('빈 응답: errors 추가', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify([]),
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result.cities).toHaveLength(0);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('CPI 항목 누락: errors에 기록', async () => {
    const partialResponse = [cpiRow('F01', '128.68', '202610')];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(partialResponse),
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result.errors.some((e: RefreshError) => e.reason.includes('Missing CPI for cafe'))).toBe(true);
  });

  it('비-JSON 응답: errors 에 형식 오류 + 본문 앞부분', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => '<html>Error</html>',
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.reason).toBe('Unexpected response format (expected JSON): <html>Error</html>');
  });

  it('인증 오류 (실제 응답: 200 + text/html + JSON err 객체): errors 에 err·errMsg', async () => {
    // 2026-11-30 정기 실행에서 공공데이터포털 키로 받은 응답 그대로 (ADR-090).
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => '{"err":"11","errMsg":"유효하지 않은 인증KEY입니다."}',
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result.cities).toHaveLength(0);
    expect(result.errors).toEqual([
      { cityId: 'seoul', reason: 'API error 11: 유효하지 않은 인증KEY입니다.' },
    ]);
  });

  it('HTTP 4xx: errors에 추가', async () => {
    fetchSpy.mockResolvedValue({
      ok: false,
      status: 400,
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'seoul',
      name: { ko: '서울', en: 'Seoul' },
      country: 'KR',
      currency: 'KRW',
      region: 'asia',
      lastUpdated: '2026-04-01',
      rent: { share: 300000, studio: 600000, oneBed: 1000000, twoBed: 1500000 },
      food: {
        restaurantMeal: 9000,
        cafe: 5000,
        groceries: { milk1L: 3000, eggs12: 6000, rice1kg: 5000, chicken1kg: 15000, bread: 3500 },
      },
      transport: { monthlyPass: 65000, singleRide: 1400, taxiBase: 4800 },
      sources: [{ category: 'food', name: 'KOSIS', url: 'https://kosis.kr/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'seoul.json'),
      JSON.stringify(existingData),
    );

    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result.changes.length).toBeGreaterThan(0);
    const mealChange = result.changes.find((c: RefreshChange) => c.field === 'food.restaurantMeal');
    expect(mealChange).toBeDefined();
    expect(typeof mealChange?.pctChange).toBe('number');
  });

  it('반환 객체 구조: RefreshResult', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    const result = await refreshKrKosis({ dryRun: true });

    expect(result).toHaveProperty('source');
    expect(result).toHaveProperty('cities');
    expect(result).toHaveProperty('fields');
    expect(result).toHaveProperty('changes');
    expect(result).toHaveProperty('errors');
  });
});
