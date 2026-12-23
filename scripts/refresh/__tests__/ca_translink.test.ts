/**
 * ca_translink.mjs 테스트.
 * TESTING.md §9-A.4 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshCaTranslink, {
  parseFareHtml,
  STATIC_FARES,
  SOURCE,
} from '../ca_translink.mjs';
import type { RefreshChange } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-ca-translink-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-ca-translink-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

// 2026-12-23 translink.ca/transit-fares/pricing-and-fare-zones 의 요금 카드 마크업을 본뜬 픽스처. 카드마다 제목(h4)
// 아래에 `1-Zone: $X` 문단이 있고, 그 앞 HTML 주석에 지난 인상 때의 요금표("Current Fares / July 1 Fares")가 남아 있다.
// 예전 파서는 이 페이지에서 "Adult Fares" 안내 카드 뒤 첫 금액인 현금가 3.50 을 1회 요금으로 잡았다.
function fareCard(title: string, rows: [string, string][]): string {
  const commented = rows
    .map(([zone, price]) => `
        <tr>
            <td>${zone}</td>
            <td>${price}</td>
            <td><em>${price}</em></td>
        </tr>`)
    .join('');
  const visible = rows.map(([zone, price]) => `<p>${zone}: ${price}</p>`).join('\n');
  return `
<article data-infocard-name="${title}" class="InfoCard storyCardCTAPromoInfoCardTheme layoutItemContent">
  <div role="presentation" class="Background">
  </div>
  <header class="Header"><h4>${title}</h4></header>
  <section class="ImageMain"></section>
  <section class="CopyMain">
    <!-- <div style="overflow-x: auto; width: 100%;">
<table>
    <thead>
        <tr>
            <th>Zone</th>
            <th>Current Fares</th>
            <th>July 1 Fares</th>
        </tr>
    </thead>
    <tbody>${commented}
    </tbody>
</table>
</div>
-->
${visible}
  </section>
  <div class="CTALinkContainer "><a role="button" href="/home" ></a> </div>
</article>`;
}

function buildFareHtml({ storedValueAdult = '$2.85', monthlyAdult = '$117.20' }: { storedValueAdult?: string; monthlyAdult?: string } = {}): string {
  return `
<html>
<body>
  <article data-infocard-name="Adult Fares" class="InfoCard largeIconContentCTAInfoCardTheme layoutItemContent">
    <header class="Header"><h3>Adult Fares</h3></header>
    <section class="CopyMain">
      <p>Adult fares are our standard fares that are applicable for most individuals aged 19 to 64.</p>
    </section>
  </article>
  <article data-infocard-name="Concession Fares" class="InfoCard largeIconContentCTAInfoCardTheme layoutItemContent">
    <header class="Header"><h3>Concession Fares</h3></header>
    <section class="CopyMain">
      <p>Concession fares are discounted fares available for the following customers:</p>
    </section>
  </article>
  <header class="Header"><h3>Cash Fares</h3></header>
  <section class="CopyMain"><p>You may purchase a Compass Ticket at cash rate from Compass Vending Machines.</p></section>
  ${fareCard('Adult Cash Fares', [['1-Zone', '$3.50'], ['2-Zone', '$5.10'], ['3-Zone', '$6.70']])}
  ${fareCard('Concession Cash Fares', [['1-Zone', '$2.30'], ['2-Zone', '$3.40'], ['3-Zone', '$4.60']])}
  <header class="Header"><h3>Stored Value (Compass Card)</h3></header>
  <section class="CopyMain"><p>You may load $5 or more on your Compass Card as Stored Value.</p></section>
  ${fareCard('Stored Value Adult Fares', [['1-Zone', storedValueAdult], ['2-Zone', '$4.20'], ['3-Zone', '$5.40']])}
  ${fareCard('Stored Value Concession Fares', [['1-Zone', '$2.30'], ['2-Zone', '$3.40'], ['3-Zone', '$4.60']])}
  <header class="Header"><h3>Monthly Pass (Compass Card)</h3></header>
  ${fareCard('Adult Monthly Pass', [['1-Zone', monthlyAdult], ['2-Zone', '$156.70'], ['3-Zone', '$211.65']])}
  ${fareCard('Concession Monthly Pass', [['All Zones', '$66.95']])}
  <header class="Header"><h3>DayPass (Compass Card/Ticket)</h3></header>
  ${fareCard('Adult DayPass', [['All Zones', '$12.55']])}
  ${fareCard('Contactless Payment Fares', [['1-Zone', '$3.50'], ['2-Zone', '$5.10'], ['3-Zone', '$6.70']])}
</body>
</html>
`;
}

// 2026-12-23 translink.ca/transit-fares (안내 허브) 처럼 금액이 하나도 없는 페이지. 예전 파서가 받던 주소다.
const HUB_HTML = `
<html>
<body>
  <h1>Fares</h1>
  <article data-infocard-name="Pricing and Fare Zones" class="InfoCard indexLinkInfoCardTheme layoutItemContent">
    <header class="Header"><h4>Pricing and Fare Zones</h4></header>
    <section class="CopyMain">
      <p>Learn how much a single trip costs, as well as all about fare zones, prices, and concession fares. </p>
    </section>
    <a role="button" href="/transit-fares/pricing-and-fare-zones">Pricing and Fare Zones</a>
  </article>
  <article data-infocard-name="Compass Card " class="InfoCard indexLinkInfoCardTheme layoutItemContent">
    <header class="Header"><h4>Compass Card </h4></header>
    <section class="CopyMain">
      <p>Learn more about fares and transit passes, concession fares, and available payment methods for Compass Card.</p>
    </section>
  </article>
</body>
</html>
`;

describe('parseFareHtml', () => {
  it('지금 요금 페이지: Compass Stored Value 성인 1-Zone 2.85, 성인 월 정기권 1-Zone 117.20', () => {
    expect(parseFareHtml(buildFareHtml())).toEqual({ singleRide: 2.85, monthlyPass: 117.2 });
  });

  it('현금가 3.50·할인 요금 2.30·2-Zone 요금·할인 정기권 66.95 는 쓰지 않는다', () => {
    const fares = parseFareHtml(buildFareHtml());
    expect(fares.singleRide).not.toBe(3.5);
    expect(fares.singleRide).not.toBe(2.3);
    expect(fares.monthlyPass).not.toBe(156.7);
    expect(fares.monthlyPass).not.toBe(66.95);
  });

  it('요금이 바뀌면 따라간다', () => {
    const fares = parseFareHtml(buildFareHtml({ storedValueAdult: '$2.95', monthlyAdult: '$121.00' }));
    expect(fares).toEqual({ singleRide: 2.95, monthlyPass: 121 });
  });

  it('HTML 주석 속 값은 읽지 않는다', () => {
    const html = buildFareHtml().replace(
      '<p>1-Zone: $2.85</p>',
      '<!-- <p>1-Zone: $2.70</p> -->\n<p>1-Zone: $2.85</p>',
    );
    expect(parseFareHtml(html).singleRide).toBe(2.85);
  });

  it('Stored Value 성인 카드가 없으면 현금·비접촉 요금으로 넘어가지 않는다', () => {
    const html = buildFareHtml().replace('<h4>Stored Value Adult Fares</h4>', '<h4>Stored Value Fares</h4>');
    const fares = parseFareHtml(html);
    expect(fares.singleRide).toBeUndefined();
    expect(fares.monthlyPass).toBe(117.2);
  });

  it('금액 없는 안내 허브 페이지: 빈 객체', () => {
    expect(parseFareHtml(HUB_HTML)).toEqual({});
  });

  it('빈 HTML: 빈 객체', () => {
    expect(parseFareHtml('')).toEqual({});
  });

  it('비정상적인 값 무시 (1회권 > $10, 월 정기권 > $300)', () => {
    expect(parseFareHtml(buildFareHtml({ storedValueAdult: '$12.00', monthlyAdult: '$350.00' }))).toEqual({});
  });
});

describe('constants', () => {
  it('STATIC_FARES: Compass Stored Value 1-Zone 2.85, 성인 월 정기권 1-Zone 117.20, 택시 3.95', () => {
    expect(STATIC_FARES).toEqual({ singleRide: 2.85, monthlyPass: 117.2, taxiBase: 3.95 });
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('transport');
    expect(SOURCE.name).toBe('TransLink');
    expect(SOURCE.url).toContain('translink');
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
    const result = await refreshCaTranslink({ dryRun: true, useStatic: true });

    expect(result.source).toBe('ca_translink');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('요금 페이지를 받아 읽은 값으로 갱신, warnings 없음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => buildFareHtml({ storedValueAdult: '$2.95', monthlyAdult: '$121.00' }),
    });

    const result = await refreshCaTranslink({ dryRun: true });

    expect(fetchSpy.mock.calls[0]?.[0]).toBe('https://www.translink.ca/transit-fares/pricing-and-fare-zones');
    expect(result.source).toBe('ca_translink');
    expect(result.warnings).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(2.95);
    expect(byField['transport.monthlyPass']).toBe(121);
    expect(byField['transport.taxiBase']).toBe(STATIC_FARES.taxiBase);
  }, 30000);

  it('금액 없는 페이지: 정적 fallback + warnings, errors 는 비어 있음', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => HUB_HTML,
    });

    const result = await refreshCaTranslink({ dryRun: true });

    expect(result.warnings).toHaveLength(1);
    expect((result.warnings ?? [])[0]?.reason).toContain('parse failed');
    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(STATIC_FARES.singleRide);
    expect(byField['transport.monthlyPass']).toBe(STATIC_FARES.monthlyPass);
  }, 30000);

  it('한쪽만 읽으면 읽은 값은 쓰고 나머지는 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => buildFareHtml({ storedValueAdult: '$2.95', monthlyAdult: '$350.00' }),
    });

    const result = await refreshCaTranslink({ dryRun: true });

    expect((result.warnings ?? [])[0]?.reason).toContain('monthlyPass=none');
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.singleRide']).toBe(2.95);
    expect(byField['transport.monthlyPass']).toBe(STATIC_FARES.monthlyPass);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshCaTranslink({ dryRun: true, useStatic: true });

    const vancouverPath = path.join(testDir, 'cities', 'vancouver.json');
    expect(fs.existsSync(vancouverPath)).toBe(false);
  }, 30000);

  it('fetch 실패: 정적 fallback + warnings (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshCaTranslink({ dryRun: true });

    expect((result.warnings ?? []).length).toBeGreaterThan(0);
    expect((result.warnings ?? [])[0]?.reason).toContain('static fallback');
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('빈 HTML 응답: 정적 fallback + warnings', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    });

    const result = await refreshCaTranslink({ dryRun: true });

    expect((result.warnings ?? [])[0]?.reason).toContain('parse failed');
    const singleRideChange = result.changes.find((c: RefreshChange) => c.field === 'transport.singleRide');
    expect(singleRideChange?.newValue).toBe(STATIC_FARES.singleRide);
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
      transport: { monthlyPass: 9500, singleRide: 300, taxiBase: 380 },
      sources: [{ category: 'transport', name: 'TransLink', url: 'https://translink.ca/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'vancouver.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshCaTranslink({ dryRun: true, useStatic: true });

    expect(result.changes.length).toBeGreaterThan(0);
    const monthlyChange = result.changes.find((c: RefreshChange) => c.field === 'transport.monthlyPass');
    expect(monthlyChange).toBeDefined();
    expect(typeof monthlyChange?.pctChange).toBe('number');
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshCaTranslink({ dryRun: true, useStatic: true });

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
