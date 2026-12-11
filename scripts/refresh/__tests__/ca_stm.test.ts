/**
 * ca_stm.mjs 테스트.
 * TESTING.md §9-A.4 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshCaStm, {
  parseFareHtml,
  STATIC_FARES,
  SOURCE,
} from '../ca_stm.mjs';
import type { RefreshChange } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-ca-stm-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-ca-stm-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

// 2026-12-11 artm.quebec/en/fare-schedule 구조를 본뜬 픽스처. 행마다 제목 칸 + 가격 칸(일반·할인…)이 있고,
// 팔지 않는 칸은 금액 대신 아이콘(svg)이다. 같은 페이지에 "All Modes AB"·"Weekly" 행이 섞여 있다.
function fareRow(title: string, prices: string[]): string {
  return `
<tr>
  <td class="content">
    <p class="title"><strong>${title}</strong></p>
    <p>Authorized on the STM’s 747 &#8211; YUL Aéroport Montréal-Trudeau / Centre-ville shuttle</p>
    <button class="grille-tarifs__dropdown-toggle unstyled">Supports compatibles <svg width="6" height="10"><path d="M5.784 5.495z"/></svg></button>
    <div class="grille-tarifs__dropdown-content"><p>Standard OPUS card</p></div>
  </td>
  ${prices.map((price) => `<td class="price">\n    ${price}                    </td>`).join('\n  ')}
  <td class="more-infos"><button class="grille-tarifs__dropdown-toggle unstyled">Plus d'informations</button></td>
</tr>`;
}

const NOT_SOLD = '<svg width="28" height="29"><path d="M21.7523 8.51746Z"/></svg>';

function buildFareHtml({ single = '$3.75', monthly = '$110.00' }: { single?: string; monthly?: string } = {}): string {
  return `
<html>
<body>
  <p>Fares in effect starting July 1, 2026</p>
  <table><tbody>
    ${fareRow('1-trip, All Modes AB', ['$5.00', '$3.50', '$3.50'])}
    ${fareRow('1-trip, All Modes A', [single, '$2.75', NOT_SOLD, '$2.75'])}
    ${fareRow('2-trip, All Modes A', ['$7.00', '$5.00', '$5.00'])}
    ${fareRow('Weekly, All Modes A', ['$33.25', '$20.00', '$20.00'])}
    ${fareRow('Monthly, All Modes AB', ['$170.00', '$102.00', '$102.00', '$102.00'])}
    ${fareRow('Monthly, All Modes A', [monthly, '$66.00', '$66.00', '$66.00'])}
    ${fareRow('4-month, All Modes', ['$416.00', '$250.00'])}
  </tbody></table>
</body>
</html>
`;
}

const VALID_FARE_HTML = buildFareHtml();

describe('parseFareHtml', () => {
  it('지금 페이지 구조: 1-trip All Modes A 3.75, Monthly All Modes A 일반 110', () => {
    const fares = parseFareHtml(VALID_FARE_HTML);
    expect(fares.singleRide).toBe(3.75);
    expect(fares.monthlyPass).toBe(110);
  });

  it('All Modes AB 행·할인 요금 칸은 잡지 않는다', () => {
    const fares = parseFareHtml(VALID_FARE_HTML);
    expect(fares.singleRide).not.toBe(5);
    expect(fares.monthlyPass).not.toBe(170);
    expect(fares.monthlyPass).not.toBe(66);
  });

  it('요금이 바뀌면 따라간다', () => {
    const fares = parseFareHtml(buildFareHtml({ single: '$4.00', monthly: '$113.50' }));
    expect(fares.singleRide).toBe(4);
    expect(fares.monthlyPass).toBe(113.5);
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseFareHtml('')).toEqual({});
  });

  it('일반 요금 칸이 금액이 아니면 옆 칸(할인 요금)으로 넘어가지 않는다', () => {
    const fares = parseFareHtml(buildFareHtml({ monthly: NOT_SOLD }));
    expect(fares.singleRide).toBe(3.75);
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('비정상적인 값 무시 (월정기권 > $200)', () => {
    const fares = parseFareHtml(buildFareHtml({ monthly: '$250.00' }));
    expect(fares.monthlyPass).toBeUndefined();
  });
});

describe('constants', () => {
  it('STATIC_FARES: 1회 3.75, 월 정기권 110, 택시 3.85', () => {
    expect(STATIC_FARES).toEqual({ singleRide: 3.75, monthlyPass: 110, taxiBase: 3.85 });
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('transport');
    expect(SOURCE.name).toContain('ARTM');
    expect(SOURCE.url).toBe('https://www.artm.quebec/en/fare-schedule/');
    expect(SOURCE.legacyNames).toEqual(['STM (Société de transport de Montréal)']);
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
    const result = await refreshCaStm({ dryRun: true, useStatic: true });

    expect(result.source).toBe('ca_stm');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('정상 HTML 응답: ARTM 요금표에서 읽은 값으로 갱신, warnings 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => buildFareHtml({ single: '$4.00', monthly: '$113.50' }),
    });

    const result = await refreshCaStm({ dryRun: true });

    expect(result.source).toBe('ca_stm');
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe('https://www.artm.quebec/en/fare-schedule/');
    expect(result.warnings).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(4);
    expect(byField['transport.monthlyPass']).toBe(113.5);
    expect(byField['transport.taxiBase']).toBe(STATIC_FARES.taxiBase);
  }, 30000);

  it('파싱 실패 (구조 변경): 정적 fallback + warnings, errors 는 비어 있음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '<html><body><p>1 trip: $9.00</p><p>Monthly pass: $94.00</p></body></html>',
    });

    const result = await refreshCaStm({ dryRun: true });

    expect((result.warnings ?? [])[0]?.reason).toContain('parse failed');
    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(STATIC_FARES.singleRide);
    expect(byField['transport.monthlyPass']).toBe(STATIC_FARES.monthlyPass);
  }, 30000);

  it('기존 STM 출처 항목은 ARTM 으로 바뀐다 (중복 없음)', async () => {
    const existingData = {
      id: 'montreal',
      name: { ko: '몬트리올', en: 'Montreal' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-05-02',
      rent: { share: 600, studio: 900, oneBed: 1100, twoBed: 1300 },
      food: { restaurantMeal: 20, cafe: 5, groceries: { milk1L: 3, eggs12: 4, rice1kg: 4, chicken1kg: 14, bread: 3 } },
      transport: { monthlyPass: 94, singleRide: 3.75, taxiBase: 3.85 },
      sources: [{ category: 'transport', name: 'STM (Société de transport de Montréal)', url: 'https://www.stm.info/', accessedAt: '2026-05-02' }],
    };
    const montrealPath = path.join(testDir, 'cities', 'montreal.json');
    fs.writeFileSync(montrealPath, JSON.stringify(existingData));
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => VALID_FARE_HTML });

    const result = await refreshCaStm();

    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({ field: 'transport.monthlyPass', oldValue: 94, newValue: 110 });
    const written = JSON.parse(fs.readFileSync(montrealPath, 'utf-8'));
    expect(written.transport).toEqual({ monthlyPass: 110, singleRide: 3.75, taxiBase: 3.85 });
    const transportSources = written.sources.filter((s: { category: string }) => s.category === 'transport');
    expect(transportSources).toHaveLength(1);
    expect(transportSources[0].name).toBe(SOURCE.name);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshCaStm({ dryRun: true, useStatic: true });

    const montrealPath = path.join(testDir, 'cities', 'montreal.json');
    expect(fs.existsSync(montrealPath)).toBe(false);
  }, 30000);

  it('fetch 실패: 정적 fallback + warnings (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshCaStm({ dryRun: true });

    expect((result.warnings ?? []).length).toBeGreaterThan(0);
    expect((result.warnings ?? [])[0]?.reason).toContain('static fallback');
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'montreal',
      name: { ko: '몬트리올', en: 'Montreal' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 900, studio: 1400, oneBed: 1700, twoBed: 2100 },
      food: { restaurantMeal: 1900, cafe: 500, groceries: { milk1L: 300, eggs12: 400, rice1kg: 330, chicken1kg: 1380, bread: 320 } },
      transport: { monthlyPass: 9000, singleRide: 350, taxiBase: 370 },
      sources: [{ category: 'transport', name: 'STM', url: 'https://stm.info/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'montreal.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshCaStm({ dryRun: true, useStatic: true });

    expect(result.changes.length).toBeGreaterThan(0);
    const monthlyChange = result.changes.find((c: RefreshChange) => c.field === 'transport.monthlyPass');
    expect(monthlyChange).toBeDefined();
    expect(typeof monthlyChange?.pctChange).toBe('number');
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshCaStm({ dryRun: true, useStatic: true });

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
