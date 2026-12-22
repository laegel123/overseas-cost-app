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
  ITEM_NAMES,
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

const NOW = new Date('2026-12-22T00:00:00Z');

// DT_1M25112 품목별 분류 이름 — 2025=100 개편으로 F01K01133 은 쌀국수가 됐고 커피(외식)는 F01K01134 다 (ADR-115).
const C2_NAMES: Record<string, string> = { F01: '외식', F01K01133: '쌀국수', F01K01134: '커피(외식)' };

// 2026-12-22 실제 KOSIS 응답 행 (DT_1M25112, objL1=T11, objL2=F01+F01K01134, itmId=T) 의 필드 일부 (ADR-115).
// 품목 코드는 ITM_ID(항목 'T') 가 아니라 C2 에, 이름은 C2_NM 에 온다. 새 표 행에는 UNIT_NM 이 없고 기준년도는
// 항목 이름 ITM_NM 끝에 전각 '＝' 로 온다.
function cpiRow(c2: string, dt: string, prdDe: string, unit = '2025＝100', name = C2_NAMES[c2]) {
  return {
    ORG_ID: '101',
    TBL_ID: 'DT_1M25112',
    C1: 'T11',
    C1_NM: '서울특별시',
    C2: c2,
    C2_NM: name,
    ITM_ID: 'T',
    ITM_NM: `소비자물가지수(${unit})`,
    PRD_SE: 'M',
    PRD_DE: prdDe,
    DT: dt,
  };
}

const VALID_CPI_RESPONSE = [
  cpiRow('F01', '103.29', '202610'),
  cpiRow('F01', '103.47', '202611'),
  cpiRow('F01K01134', '101.1', '202610'),
  cpiRow('F01K01134', '101.1', '202611'),
];

describe('parseCpiData', () => {
  it('실제 응답 행: 품목 코드는 C2, 품목 이름은 C2_NM, 단위는 ITM_NM 의 (2025＝100) 을 = 로', () => {
    const items = parseCpiData(VALID_CPI_RESPONSE);
    expect(items).toHaveLength(4);
    expect(items[1]).toEqual({ itemCode: 'F01', itemName: '외식', cpi: 103.47, period: '202611', unit: EXPECTED_UNIT });
  });

  it('빈 응답: 빈 배열', () => {
    expect(parseCpiData(null)).toEqual([]);
    expect(parseCpiData([])).toEqual([]);
    expect(parseCpiData({})).toEqual([]);
  });

  it('유효하지 않은 CPI 무시', () => {
    const data = [
      cpiRow('F01', 'abc', '202610'),
      cpiRow('F01K01134', '0', '202610'),
      cpiRow('F01', '-10', '202610'),
    ];
    const items = parseCpiData(data);
    expect(items).toHaveLength(0);
  });

  it('C2 없는 행 무시 (ITM_ID 는 품목 코드가 아니다)', () => {
    expect(parseCpiData([{ ITM_ID: 'T', ITM_NM: '소비자물가지수(2025＝100)', DT: '103.47', PRD_DE: '202611' }])).toEqual([]);
  });

  it('UNIT_NM 은 보지 않는다 — 옛 표 형식(ITM_NM 소비자물가지수, UNIT_NM 2020＝100)이면 단위는 빈 문자열', () => {
    const items = parseCpiData([{ C2: 'F01', C2_NM: '외식', ITM_NM: '소비자물가지수', UNIT_NM: '2020＝100', DT: '128.68', PRD_DE: '202610' }]);
    expect(items[0]?.unit).toBe('');
  });

  it('기간·단위·이름 없는 데이터도 파싱 (이름 검사는 refresh 가 한다)', () => {
    const data = [{ C2: 'F01', DT: '110.0' }];
    const items = parseCpiData(data);
    expect(items[0]).toEqual({ itemCode: 'F01', itemName: '', cpi: 110.0, period: '', unit: '' });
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
  it('2025 기준 가격 × 지수 ÷ 100 — 2026-11 서울 외식 103.47 → 11,600 · 커피(외식) 101.10 → 6,200', () => {
    expect(cpiToPrice('restaurantMeal', 103.47)).toBe(11600);
    expect(cpiToPrice('cafe', 101.1)).toBe(6200);
  });

  it('새 표의 서울 2020 연평균 지수를 넣으면 옛 2020 기준 가격 — 외식 80.192 → 9,000 · 커피(외식) 90.299 → 5,500', () => {
    expect(cpiToPrice('restaurantMeal', 80.192)).toBe(9000);
    expect(cpiToPrice('cafe', 90.299)).toBe(5500);
  });

  it('지수 100 (2025 연평균) → 2025 기준 가격의 100원 반올림', () => {
    expect(cpiToPrice('restaurantMeal', 100)).toBe(11200);
    expect(cpiToPrice('cafe', 100)).toBe(6100);
  });

  it('100원 단위 반올림', () => {
    const price = cpiToPrice('restaurantMeal', 112.3);
    expect(price % 100).toBe(0);
  });
});

describe('constants', () => {
  it('ITEM_CODES: 외식 F01, 커피(외식) F01K01134 (DT_1M25112 품목별 분류 — F01K01133 은 쌀국수)', () => {
    expect(ITEM_CODES.restaurantMeal).toBe('F01');
    expect(ITEM_CODES.cafe).toBe('F01K01134');
  });

  it('ITEM_NAMES: 응답 C2_NM 이 이 이름이어야 한다', () => {
    expect(ITEM_NAMES.restaurantMeal).toBe('외식');
    expect(ITEM_NAMES.cafe).toBe('커피(외식)');
  });

  it('BASE_PRICES: 2025 기준 가격 (2020 가격 9,000·5,500 을 새 표의 서울 2020 연평균 지수로 환산)', () => {
    expect(BASE_PRICES.restaurantMeal).toBe(11223);
    expect(BASE_PRICES.cafe).toBe(6091);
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

  it('요청: DT_1M25112 · objL1 서울 T11 · objL2 F01+F01K01134 · itmId T', async () => {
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
    expect(url.searchParams.get('tblId')).toBe('DT_1M25112');
    expect(url.searchParams.get('objL1')).toBe('T11');
    expect(url.searchParams.get('objL2')).toBe('F01+F01K01134');
    expect(url.searchParams.get('itmId')).toBe('T');
    expect(url.searchParams.get('prdSe')).toBe('M');
    expect(url.searchParams.get('startPrdDe')).toBe('202501');
    expect(url.searchParams.get('endPrdDe')).toBe('202612');
    expect(url.searchParams.get('apiKey')).toBe('test-api-key');
  });

  it('정상 응답: 최신 월 지수 × 2025 기준 가격 — 외식 11,600 · 카페 6,200, warnings 없음', async () => {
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

  it('단위가 2025=100 이 아니면 (옛 2020=100 표 응답): errors, 갱신 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify([cpiRow('F01', '128.68', '202610', '2020＝100'), cpiRow('F01K01134', '111.87', '202610', '2020＝100')]),
    });

    const result = await refreshKrKosis({ dryRun: true, now: NOW });

    expect(result.cities).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.reason).toContain('Unexpected CPI unit ["2020=100"] (expected 2025=100)');
  });

  it('품목 이름이 다르면 (코드가 다른 품목을 가리킴 — 예: 쌀국수): errors, 갱신 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify([cpiRow('F01', '103.47', '202611'), cpiRow('F01K01134', '102.62', '202611', '2025＝100', '쌀국수')]),
    });

    const result = await refreshKrKosis({ dryRun: true, now: NOW });

    expect(result.cities).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.errors).toEqual([
      { cityId: 'seoul', reason: 'Unexpected CPI item name for cafe (F01K01134): "쌀국수" (expected "커피(외식)") — 기준년도 개편으로 품목 코드가 바뀌었을 수 있다 (ADR-115)' },
    ]);
  });

  it('품목 이름(C2_NM)이 없으면: errors, 갱신 없음', async () => {
    const rows = VALID_CPI_RESPONSE.map(({ C2_NM: _name, ...row }) => row);
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(rows),
    });

    const result = await refreshKrKosis({ dryRun: true, now: NOW });

    expect(result.changes).toEqual([]);
    expect(result.errors.map((e: RefreshError) => e.reason)).toEqual([
      'Unexpected CPI item name for restaurantMeal (F01): "" (expected "외식") — 기준년도 개편으로 품목 코드가 바뀌었을 수 있다 (ADR-115)',
      'Unexpected CPI item name for cafe (F01K01134): "" (expected "커피(외식)") — 기준년도 개편으로 품목 코드가 바뀌었을 수 있다 (ADR-115)',
    ]);
  });

  it(`최신 월이 ${MAX_LAG_MONTHS}개월보다 오래되면 (표 갱신 중단 의심): 값은 갱신하고 warnings`, async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html;charset=UTF-8']]),
      text: async () => JSON.stringify(VALID_CPI_RESPONSE),
    });

    // 최신 202611 → 2027-03 기준 4개월 전.
    const result = await refreshKrKosis({ dryRun: true, now: new Date('2027-03-15T00:00:00Z') });

    expect(result.errors).toEqual([]);
    expect(result.changes).toHaveLength(2);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings?.[0]?.reason).toContain('Latest CPI for restaurantMeal (F01) is 202611');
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
    expect(mealChange?.newValue).toBe(cpiToPrice('restaurantMeal', 103.47));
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
    const partialResponse = [cpiRow('F01', '103.47', '202611')];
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
