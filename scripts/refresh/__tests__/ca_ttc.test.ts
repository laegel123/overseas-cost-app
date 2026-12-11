/**
 * ca_ttc.mjs 테스트.
 * TESTING.md §9-A.4 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshCaTtc, {
  parseFareHtml,
  STATIC_FARES,
  SOURCE,
} from '../ca_ttc.mjs';
import type { RefreshChange } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-ca-ttc-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-ca-ttc-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

// 2026-12-11 ttc.ca/Fares-and-passes 구조를 본뜬 픽스처: 요금표(현금·직불/신용·PRESTO 행) + 월 상한 문구 +
// 12개월 약정 정기권 표. 예전 파서는 여기서 현금가 3.35 와 12개월 정기권 143 을 잡았다.
function buildFareHtml({ presto = '$3.30', cap = 47, capInFaq = cap }: { presto?: string; cap?: number; capInFaq?: number } = {}): string {
  return `
<html>
<body>
  <p>Tap the same way every time, and once you reach the ${cap}-fare cap, the rest of your trips in that calendar month are free.</p>
  <p>Monthly fare capping applies to eligible TTC fares paid with a PRESTO card, Interac&reg; Debit card or credit card.</p>
  <table style="border-collapse: collapse; width: 700px;">
    <tbody>
      <tr>
        <th style="padding: 8px; text-align: left;">Fare payment option</th>
        <th style="padding: 8px;">Adult</th>
        <th style="padding: 8px;">Youth (13-19)</th>
        <th style="padding: 8px;">Senior (65+)</th>
      </tr>
      <tr>
        <td style="padding: 8px;">Cash</td>
        <td style="padding: 8px;">$3.35</td>
        <td style="padding: 8px;">$2.40</td>
        <td style="padding: 8px;">$2.30</td>
      </tr>
      <tr>
        <td style="padding: 8px;">Interac&reg; Debit/credit card</td>
        <td style="padding: 8px;">$3.30</td>
        <td style="padding: 8px;">$3.30*</td>
        <td style="padding: 8px;">$3.30*</td>
      </tr>
      <tr>
        <td style="padding: 8px;">PRESTO card</td>
        <td style="padding: 8px;">${presto}</td>
        <td style="padding: 8px;">$2.35</td>
        <td style="padding: 8px;">$2.25</td>
      </tr>
    </tbody>
  </table>
  <p>Tap the same payment method every time. Once you reach ${capInFaq} eligible TTC fares in a calendar month, the rest of your TTC trips that month are free.</p>
  <h2>Monthly and 12-Month passes</h2>
  <p>Most TTC Monthly and 12-Month passes were discontinued on August 31, 2026.</p>
  <table>
    <tbody>
      <tr><th>Fare Type</th><th>Monthly Pass</th><th>12 Month Pass</th></tr>
      <tr><td>Adult</td><td>Not available</td><td>$143.00</td></tr>
      <tr><td>Post-secondary student</td><td>$128.15</td><td>Not available</td></tr>
    </tbody>
  </table>
</body>
</html>
`;
}

const VALID_FARE_HTML = buildFareHtml();

describe('parseFareHtml', () => {
  it('지금 페이지 구조: PRESTO 성인 1회 3.30, 월 상한 47회 × 3.30 = 155.10', () => {
    const fares = parseFareHtml(VALID_FARE_HTML);
    expect(fares.singleRide).toBe(3.3);
    expect(fares.fareCap).toBe(47);
    expect(fares.monthlyPass).toBe(155.1);
  });

  it('현금가 3.35 와 12개월 약정 정기권 143 은 쓰지 않는다', () => {
    const fares = parseFareHtml(VALID_FARE_HTML);
    expect(fares.singleRide).not.toBe(3.35);
    expect(fares.monthlyPass).not.toBe(143);
  });

  it('상한 횟수가 40회로 바뀌면 monthlyPass 가 따라간다 (40 × 3.30 = 132)', () => {
    const fares = parseFareHtml(buildFareHtml({ cap: 40 }));
    expect(fares.fareCap).toBe(40);
    expect(fares.monthlyPass).toBe(132);
  });

  it('1회 요금이 바뀌면 monthlyPass 가 따라가고 소수 둘째 자리로 반올림한다 (47 × 3.35 = 157.45)', () => {
    const fares = parseFareHtml(buildFareHtml({ presto: '$3.35' }));
    expect(fares.singleRide).toBe(3.35);
    expect(fares.monthlyPass).toBe(157.45);
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseFareHtml('')).toEqual({});
  });

  it('상한 문구가 없으면 singleRide 만 있고 monthlyPass 는 없다', () => {
    const html = '<table><tr><td>PRESTO card</td><td>$3.30</td></tr></table>';
    const fares = parseFareHtml(html);
    expect(fares.singleRide).toBe(3.3);
    expect(fares.fareCap).toBeUndefined();
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('상한 횟수 문구가 서로 다르면 fareCap·monthlyPass 를 정하지 않는다', () => {
    const fares = parseFareHtml(buildFareHtml({ cap: 47, capInFaq: 40 }));
    expect(fares.fareCap).toBeUndefined();
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('비정상적인 값 무시 (1회권 > $10, 상한 횟수 범위 밖)', () => {
    expect(parseFareHtml(buildFareHtml({ presto: '$12.00' })).singleRide).toBeUndefined();
    expect(parseFareHtml(buildFareHtml({ cap: 470 })).fareCap).toBeUndefined();
  });
});

describe('constants', () => {
  it('STATIC_FARES: PRESTO 1회 3.30, 월 상한 155.10, 택시 4.75', () => {
    expect(STATIC_FARES).toEqual({ singleRide: 3.3, monthlyPass: 155.1, taxiBase: 4.75 });
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('transport');
    expect(SOURCE.name).toContain('TTC');
    expect(SOURCE.url).toContain('ttc');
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

  it('useStatic=true: 정적 데이터 사용', async () => {
    const result = await refreshCaTtc({ dryRun: true, useStatic: true });

    expect(result.source).toBe('ca_ttc');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('정상 HTML 응답: 페이지에서 읽은 값으로 갱신, warnings 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => buildFareHtml({ cap: 40 }),
    });

    const result = await refreshCaTtc({ dryRun: true });

    expect(result.source).toBe('ca_ttc');
    expect(result.warnings).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(3.3);
    expect(byField['transport.monthlyPass']).toBe(132);
    expect(byField['transport.taxiBase']).toBe(STATIC_FARES.taxiBase);
  }, 30000);

  it('파싱 실패 (구조 변경): 정적 fallback + warnings, errors 는 비어 있음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '<html><body><p>Adult Cash Fare: $9.99</p><p>Monthly Pass: $143.00</p></body></html>',
    });

    const result = await refreshCaTtc({ dryRun: true });

    expect((result.warnings ?? [])[0]?.reason).toContain('parse failed');
    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(STATIC_FARES.singleRide);
    expect(byField['transport.monthlyPass']).toBe(STATIC_FARES.monthlyPass);
  }, 30000);

  it('1회 요금만 읽고 상한 횟수를 못 읽으면 둘 다 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '<table><tr><td>PRESTO card</td><td>$3.60</td></tr></table>',
    });

    const result = await refreshCaTtc({ dryRun: true });

    expect((result.warnings ?? [])[0]?.reason).toContain('parse failed');
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(STATIC_FARES.singleRide);
    expect(byField['transport.monthlyPass']).toBe(STATIC_FARES.monthlyPass);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshCaTtc({ dryRun: true, useStatic: true });

    const torontoPath = path.join(testDir, 'cities', 'toronto.json');
    expect(fs.existsSync(torontoPath)).toBe(false);
  }, 30000);

  it('fetch 실패: 정적 fallback + warnings (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshCaTtc({ dryRun: true });

    expect((result.warnings ?? []).length).toBeGreaterThan(0);
    expect((result.warnings ?? [])[0]?.reason).toContain('static fallback');
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'toronto',
      name: { ko: '토론토', en: 'Toronto' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 1200, studio: 1800, oneBed: 2200, twoBed: 2800 },
      food: { restaurantMeal: 2100, cafe: 550, groceries: { milk1L: 310, eggs12: 420, rice1kg: 340, chicken1kg: 1420, bread: 340 } },
      transport: { monthlyPass: 15000, singleRide: 340, taxiBase: 450 },
      sources: [{ category: 'transport', name: 'TTC', url: 'https://ttc.ca/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'toronto.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshCaTtc({ dryRun: true, useStatic: true });

    expect(result.changes.length).toBeGreaterThan(0);
    const monthlyChange = result.changes.find((c: RefreshChange) => c.field === 'transport.monthlyPass');
    expect(monthlyChange).toBeDefined();
    expect(typeof monthlyChange?.pctChange).toBe('number');
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshCaTtc({ dryRun: true, useStatic: true });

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
