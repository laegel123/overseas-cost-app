/**
 * us_transit.mjs 테스트.
 * TESTING.md §9-A.3 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshUsTransit, {
  parseFareHtml,
  parseSfmtaFareHtml,
  CITY_CONFIGS,
  SOURCE,
} from '../us_transit.mjs';
import type { RefreshChange } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-us-transit-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-us-transit-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

const VALID_FARE_HTML = `
<html>
<body>
  <h2>Fares</h2>
  <p>Base fare: $2.90 per ride</p>
  <p>30-Day Unlimited Pass: $132.00</p>
</body>
</html>
`;

// SFMTA 요금 페이지(https://www.sfmta.com/getting-around/muni/fares, 2026-12-11) 구조를 본뜬 픽스처.
// 상품마다 <article>, 그 안에 결제 수단별 fare-title · fare-price · fare-help 묶음.
type SfmtaFare = { title: string; price: string; help?: string };

function sfmtaArticle(heading: string, teaser: string, fares: SfmtaFare[]): string {
  const items = fares
    .map(
      (fare) => `
          <div class="field__item">  <div class="paragraph paragraph--type--fare paragraph--view-mode--full">
          <div lang="en" class="field--type-string field--name-field-fare-title">
    <div class="field__items">
          <div lang="en" class="notranslate field__item"><span class="fare-title">${fare.title}</span>
</div>
      </div>
</div><div lang="en" class="field--type-string field--name-field-fare-price">
    <div class="field__items">
          <div lang="en" class="notranslate field__item"><span class="fare-price">${fare.price}</span>
</div>
      </div>
</div>${
        fare.help === undefined
          ? ''
          : `<div lang="en" class="field--type-string field--name-field-help-text">
    <div class="field__items">
          <div lang="en" class="notranslate field__item"><span class="fare-help">${fare.help}</span>
</div>
      </div>
</div>`
      }
      </div>
</div>`,
    )
    .join('');
  return `
    <div class="views-row">
<article class="node--published node node--type-fares node--view-mode-grid clearfix">
  <span lang="en" class="notranslate title"><h2><a href="/fares/x" hreflang="en">${heading}</a></h2></span><div lang="en" class="field--type-string-long field--name-field-teaser-text">
    <div class="field__items">
          <div lang="en" class="notranslate field__item">${teaser}</div>
      </div>
</div><div lang="en" class="field--type-entity-reference-revisions field--name-field-fare">
    <div class="field__items">${items}
      </div>
</div>
</article>
  </div>`;
}

const SFMTA_SINGLE_ADULT = sfmtaArticle(
  'Single Ride - Adult (ages 19-64)',
  'Adult single ride fare on Muni vehicles, good for 120 minutes of travel',
  [
    { title: 'MuniMobile / Clipper® / Credit/Debit', price: '$2.85' },
    { title: 'Cash/Metro Ticket Machine', price: '$3.00' },
  ],
);
const SFMTA_MONTHLY_ADULT = sfmtaArticle(
  'Monthly - Adult (ages 19-64)',
  'Unlimited access to all Muni vehicles for a calendar month',
  [
    { title: 'Clipper®', price: '$86', help: '&quot;M&quot; Pass: Muni (includes Cable Car)' },
    { title: 'Clipper®', price: '$104', help: '&quot;A&quot; Pass: Muni (includes Cable Car) + BART within SF' },
  ],
);
const SFMTA_OTHER_PRODUCTS = [
  sfmtaArticle('Single Ride - Discount', 'Discounted single ride fares for seniors and people with disabilities', [
    { title: 'MuniMobile/Clipper®', price: '$1.40' },
    { title: 'Cash/Metro Ticket Machine', price: '$1.50' },
  ]),
  sfmtaArticle('Monthly - Discount', 'Discounted unlimited monthly pass for eligible riders', [
    { title: 'Clipper®', price: '$43.00' },
  ]),
  sfmtaArticle('Lifeline Pass', 'Monthly pass for qualified customers on a limited income', [
    { title: 'Lifeline ID Card', price: '$43.00' },
  ]),
  sfmtaArticle('Visitor Passports', 'Unlimited rides on Muni, Muni Metro, historic streetcars, and cable cars', [
    { title: 'MuniMobile / Clipper®', price: '$15.00', help: '1-Day' },
    { title: 'MuniMobile / Clipper®', price: '$47.00', help: '7-Day' },
  ]),
].join('');

function sfmtaPage(...articles: string[]): string {
  return `<html><body><h3><b>Fare Options</b></h3><div class="view-content">${articles.join('')}</div></body></html>`;
}

const SFMTA_FARE_HTML = sfmtaPage(SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT, SFMTA_OTHER_PRODUCTS);

describe('parseSfmtaFareHtml', () => {
  it('성인 "M" Pass 와 성인 Clipper 1회 요금을 읽는다', () => {
    expect(parseSfmtaFareHtml(SFMTA_FARE_HTML)).toEqual({ singleRide: 2.85, monthlyPass: 86 });
  });

  it('상품 순서가 바뀌어도 같은 값을 읽는다', () => {
    const html = sfmtaPage(SFMTA_OTHER_PRODUCTS, SFMTA_MONTHLY_ADULT, SFMTA_SINGLE_ADULT);
    expect(parseSfmtaFareHtml(html)).toEqual({ singleRide: 2.85, monthlyPass: 86 });
  });

  it('성인 상품이 없으면 할인·Lifeline·Visitor Passport 요금을 대신 읽지 않는다', () => {
    expect(parseSfmtaFareHtml(sfmtaPage(SFMTA_OTHER_PRODUCTS))).toEqual({});
  });

  it('"M" Pass 가 없으면 "A" Pass 를 월 정기권으로 읽지 않는다', () => {
    const onlyAPass = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
      { title: 'Clipper®', price: '$104', help: '&quot;A&quot; Pass: Muni (includes Cable Car) + BART within SF' },
    ]);
    expect(parseSfmtaFareHtml(sfmtaPage(SFMTA_SINGLE_ADULT, onlyAPass)).monthlyPass).toBeUndefined();
  });

  it('성인 1회 요금에 Clipper 요금이 없으면 현금가를 읽지 않는다', () => {
    const cashOnly = sfmtaArticle('Single Ride - Adult (ages 19-64)', 'Adult single ride fare', [
      { title: 'Cash/Metro Ticket Machine', price: '$3.00' },
    ]);
    expect(parseSfmtaFareHtml(sfmtaPage(cashOnly, SFMTA_MONTHLY_ADULT)).singleRide).toBeUndefined();
  });

  it('같은 상품이 두 번 렌더링돼도 금액이 같으면 읽는다', () => {
    const html = sfmtaPage(SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT, SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT);
    expect(parseSfmtaFareHtml(html)).toEqual({ singleRide: 2.85, monthlyPass: 86 });
  });

  it('같은 제목의 상품이 서로 다른 금액이면 읽지 않는다', () => {
    const otherMPass = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
      { title: 'Clipper®', price: '$90', help: '&quot;M&quot; Pass: Muni (includes Cable Car)' },
    ]);
    const html = sfmtaPage(SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT, otherMPass);
    expect(parseSfmtaFareHtml(html)).toEqual({ singleRide: 2.85 });
  });

  it('"M" Pass 의 따옴표가 둥근 따옴표여도 읽는다', () => {
    for (const help of ['&ldquo;M&rdquo; Pass: Muni', '“M” Monthly Pass']) {
      const article = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
        { title: 'Clipper®', price: '$86', help },
      ]);
      expect(parseSfmtaFareHtml(sfmtaPage(article)).monthlyPass).toBe(86);
    }
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    const odd = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
      { title: 'Clipper®', price: '$860', help: '&quot;M&quot; Pass: Muni (includes Cable Car)' },
    ]);
    expect(parseSfmtaFareHtml(sfmtaPage(odd)).monthlyPass).toBeUndefined();
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseSfmtaFareHtml('')).toEqual({});
  });
});

describe('parseFareHtml', () => {
  it('저소득층 정기권(Lifeline)을 일반 월 정기권으로 읽지 않는다', () => {
    const html = '<h3>Lifeline Pass</h3><p>Monthly pass for qualified customers on a limited income</p><b>$43.00</b>';
    expect(parseFareHtml(html, 'SFMTA').monthlyPass).toBeUndefined();
  });

  it('정상 HTML 파싱: 1회권 + 월정기권', () => {
    const fares = parseFareHtml(VALID_FARE_HTML, 'MTA');
    expect(fares.singleRide).toBe(2.9);
    expect(fares.monthlyPass).toBe(132);
  });

  it('빈 HTML: 빈 객체 반환', () => {
    const fares = parseFareHtml('', 'MTA');
    expect(fares.singleRide).toBeUndefined();
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('1회권만 있는 경우', () => {
    const html = '<p>Single fare: $2.75</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.singleRide).toBe(2.75);
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('월정기권만 있는 경우', () => {
    const html = '<p>Monthly Unlimited: $100.00</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.singleRide).toBeUndefined();
    expect(fares.monthlyPass).toBe(100);
  });

  it('비정상적인 값 무시 (1회권 > $10)', () => {
    const html = '<p>$15.00 per ride</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.singleRide).toBeUndefined();
  });

  it('비정상적인 값 무시 (월정기권 > $300)', () => {
    const html = '<p>Monthly Pass: $350.00</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('다양한 패턴 인식', () => {
    const html1 = '<p>Adult fare: $3.00</p>';
    const html2 = '<p>$2.50 subway fare</p>';
    const html3 = '<p>Unlimited ride monthly: $90.00</p>';

    expect(parseFareHtml(html1, 'MTA').singleRide).toBe(3);
    expect(parseFareHtml(html2, 'MTA').singleRide).toBe(2.5);
    expect(parseFareHtml(html3, 'MTA').monthlyPass).toBe(90);
  });
});

describe('constants', () => {
  it('CITY_CONFIGS: 5개 미국 도시', () => {
    expect(Object.keys(CITY_CONFIGS)).toHaveLength(5);
    expect(CITY_CONFIGS.nyc).toBeDefined();
    expect(CITY_CONFIGS.la).toBeDefined();
    expect(CITY_CONFIGS.sf).toBeDefined();
    expect(CITY_CONFIGS.seattle).toBeDefined();
    expect(CITY_CONFIGS.boston).toBeDefined();
  });

  it('각 도시 설정에 fareUrl + agency + staticFares 포함', () => {
    for (const config of Object.values(CITY_CONFIGS)) {
      expect(config.fareUrl).toBeDefined();
      expect(config.fareUrl).toMatch(/^https?:\/\//);
      expect(config.agency).toBeDefined();
      expect(config.staticFares).toBeDefined();
      expect(config.staticFares.singleRide).toBeGreaterThan(0);
      expect(config.staticFares.monthlyPass).toBeGreaterThan(0);
      expect(config.staticFares.taxiBase).toBeGreaterThan(0);
    }
  });

  it('도시별 교통 기관 정의', () => {
    expect(CITY_CONFIGS.nyc.agency).toBe('MTA');
    expect(CITY_CONFIGS.la.agency).toBe('LA Metro');
    expect(CITY_CONFIGS.sf.agency).toBe('SFMTA');
    expect(CITY_CONFIGS.seattle.agency).toBe('King County Metro');
    expect(CITY_CONFIGS.boston.agency).toBe('MBTA');
  });

  it('샌프란시스코 정적 값: 성인 "M" Pass 86, Clipper 1회 요금 2.85 (ADR-100)', () => {
    expect(CITY_CONFIGS.sf.staticFares).toEqual({ singleRide: 2.85, monthlyPass: 86, taxiBase: 3.5 });
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('transport');
    expect(SOURCE.name).toContain('MTA');
    expect(SOURCE.name).toContain('LA Metro');
    expect(SOURCE.name).toContain('SFMTA');
    expect(SOURCE.name).toContain('King County Metro');
    expect(SOURCE.name).toContain('MBTA');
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

  it('useStatic=true: 정적 데이터 사용', async () => {
    const result = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    expect(result.source).toBe('us_transit');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('정상 HTML 응답: 운임 파싱', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => VALID_FARE_HTML,
    });

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc'] });

    expect(result.source).toBe('us_transit');
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('샌프란시스코: SFMTA 페이지에서 성인 요금을 읽는다 (할인 정기권 43 아님)', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => SFMTA_FARE_HTML });

    const result = await refreshUsTransit({ dryRun: true, cities: ['sf'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.monthlyPass')).toBe(86);
    expect(newValue('transport.singleRide')).toBe(2.85);
    expect(result.warnings).toEqual([]);
  }, 30000);

  it('샌프란시스코: 페이지를 받았는데 값을 못 읽으면 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => sfmtaPage(SFMTA_OTHER_PRODUCTS) });

    const result = await refreshUsTransit({ dryRun: true, cities: ['sf'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.monthlyPass')).toBe(CITY_CONFIGS.sf.staticFares.monthlyPass);
    expect(newValue('transport.singleRide')).toBe(CITY_CONFIGS.sf.staticFares.singleRide);
    expect((result.warnings ?? [])[0]?.reason).toContain('SFMTA fare parse failed');
    expect(result.errors).toEqual([]);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    const nycPath = path.join(testDir, 'cities', 'nyc.json');
    expect(fs.existsSync(nycPath)).toBe(false);
  }, 30000);

  it('fetch 실패: 정적 fallback + warnings (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc'] });

    expect((result.warnings ?? []).length).toBeGreaterThan(0);
    expect((result.warnings ?? [])[0]?.reason).toContain('static fallback');
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('빈 HTML 응답: 정적 fallback 사용', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    });

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc'] });

    const singleRideChange = result.changes.find((c: RefreshChange) => c.field === 'transport.singleRide');
    expect(singleRideChange?.newValue).toBe(CITY_CONFIGS.nyc.staticFares.singleRide);
  }, 30000);

  it('5개 도시 모두 갱신', async () => {
    const result = await refreshUsTransit({ dryRun: true, useStatic: true });

    expect(result.cities).toHaveLength(5);
    expect(result.cities).toContain('nyc');
    expect(result.cities).toContain('la');
    expect(result.cities).toContain('sf');
    expect(result.cities).toContain('seattle');
    expect(result.cities).toContain('boston');
  }, 30000);

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'nyc',
      name: { ko: '뉴욕', en: 'New York' },
      country: 'US',
      currency: 'USD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 1300, studio: 2000, oneBed: 2500, twoBed: 3200 },
      food: { restaurantMeal: 20, cafe: 6, groceries: { milk1L: 4, eggs12: 4, rice1kg: 3.5, chicken1kg: 10, bread: 3.5 } },
      transport: { monthlyPass: 120, singleRide: 2.75, taxiBase: 2.50 },
      sources: [{ category: 'transport', name: 'MTA', url: 'https://mta.info/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'nyc.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    expect(result.changes.length).toBeGreaterThan(0);
    const monthlyChange = result.changes.find((c: RefreshChange) => c.field === 'transport.monthlyPass');
    expect(monthlyChange).toBeDefined();
    expect(typeof monthlyChange?.pctChange).toBe('number');
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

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
