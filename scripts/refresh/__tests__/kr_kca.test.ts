/**
 * kr_kca.mjs 테스트.
 * TESTING.md §9-A.3 인벤토리. 응답 형식은 2026-11-30 실제 응답(B551919 ProductPriceInfoService) 기준 (ADR-090).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshKrKca, {
  parseRecords,
  parseResultCode,
  parseSeoulMartIds,
  parseStorePrices,
  recentFridays,
  median,
  computeGroceries,
  PRODUCTS,
  REQUIRED_FIELDS,
  SEOUL_AREA_CODE,
  LARGE_MART_TYPE_CODE,
  MAX_WEEKS_BACK,
  MAX_ATTEMPTS,
  SOURCE,
} from '../kr_kca.mjs';
import type { RefreshChange, RefreshError } from './_test-types';

let originalDataDir: string | undefined;
let originalApiKey: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-kr-kca-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  originalApiKey = process.env.KR_DATA_API_KEY;
  process.env.DATA_DIR = path.join(testDir, 'cities');
  process.env.KR_DATA_API_KEY = 'test-api-key';
});

afterEach(() => {
  if (testDir && testDir.includes('test-kr-kca-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  process.env.KR_DATA_API_KEY = originalApiKey;
  jest.restoreAllMocks();
});

const ok = (result: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><response>\n  ${result}\n  <resultCode>00</resultCode>\n  <resultMsg>ok</resultMsg>\n</response>`;

const store = (id: string, area: string, type: string): string =>
  `<iros.openapi.service.vo.entpInfoVO>
      <entpId>${id}</entpId>
      <entpName>매장${id}</entpName>
      <entpTypeCode>${type}</entpTypeCode>
      <entpAreaCode>${area}</entpAreaCode>
      <areaDetailCode>${area.slice(0, 5)}1000</areaDetailCode>
    </iros.openapi.service.vo.entpInfoVO>`;

const priceRow = (goodId: string, entpId: string, price: number, day = '20261120'): string =>
  `<iros.openapi.service.vo.goodPriceVO>
      <goodInspectDay>${day}</goodInspectDay>
      <entpId>${entpId}</entpId>
      <goodId>${goodId}</goodId>
      <goodPrice>${price}</goodPrice>
      <inputDttm>2026-11-27 13:22:30</inputDttm>
    </iros.openapi.service.vo.goodPriceVO>`;

// 서울 대형마트 2곳(1·2) + 서울 슈퍼마켓(3) + 인천 대형마트(4).
const STORES_XML = ok(
  `<result>${[
    store('1', SEOUL_AREA_CODE, 'LM'),
    store('2', SEOUL_AREA_CODE, 'LM'),
    store('3', SEOUL_AREA_CODE, 'SM'),
    store('4', '020700000', 'LM'),
  ].join('')}</result>`,
);
const EMPTY_PRICE_XML = ok('<result/>');

/** 상품별 서울 대형마트 판매가 (매장 1·2 같은 값) — 비서울·비대형마트 매장에는 터무니없는 값을 둬서 필터를 검증. */
const PRICES: Record<string, number> = {
  '224': 2970, '1258': 2880, '1388': 2900, '1389': 2950,
  '1785': 38900, '1782': 17900, '1783': 17900, '1784': 36900, '1739': 32900,
  '1569': 39900, '1568': 41900, '1570': 35900, '1571': 37900, '1572': 39900,
  '1341': 3980, '1603': 3480,
  '295': 4980,
  '553': 4480,
};

function priceXml(goodId: string): string {
  const price = PRICES[goodId];
  if (price === undefined) return EMPTY_PRICE_XML;
  return ok(
    `<result>${[
      priceRow(goodId, '1', price),
      priceRow(goodId, '2', price),
      priceRow(goodId, '3', price * 10),
      priceRow(goodId, '4', price * 10),
    ].join('')}</result>`,
  );
}

type Route = (url: URL) => string | undefined;

/** URL 로 응답을 고르는 fetch mock. 실제 API 처럼 content-type 은 text/html. */
function mockFetch(fetchSpy: jest.SpyInstance, route: Route): void {
  fetchSpy.mockImplementation(async (input: string) => {
    const url = new URL(input);
    const body = route(url);
    if (body === undefined) throw new Error(`unexpected request ${url.pathname}`);
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html; charset=UTF-8']]),
      text: async () => body,
    };
  });
}

/** 다음 요청 1건만 주어진 본문으로 응답 (그 뒤는 mockFetch 의 경로). */
function mockResponseOnce(fetchSpy: jest.SpyInstance, text: () => Promise<string>): void {
  fetchSpy.mockImplementationOnce(async () => ({ ok: true, status: 200, headers: new Map(), text }));
}

function storeListCalls(fetchSpy: jest.SpyInstance): number {
  return fetchSpy.mock.calls.filter(([u]) => new URL(u as string).pathname.endsWith('/getStoreInfoSvc.do')).length;
}

/** 기본 경로: 판매점 목록 + 20261120 조사분만 공개 (20261127 은 아직 빈 결과). */
const defaultRoute: Route = (url) => {
  if (url.pathname.endsWith('/getStoreInfoSvc.do')) return STORES_XML;
  if (url.pathname.endsWith('/getProductPriceInfoSvc')) {
    if (url.searchParams.get('goodInspectDay') !== '20261120') return EMPTY_PRICE_XML;
    return priceXml(url.searchParams.get('goodId') ?? '');
  }
  return undefined;
};

// 2026-12-01 (화) — 직전 금요일 2026-11-27, 그 전 2026-11-20.
const NOW = new Date('2026-12-01T00:00:00Z');

const EXPECTED = {
  milk1L: 3211, // 단위가격 [2.97, 3.2, 3.2222, 3.2778] ×2 의 메디안 (3.2 + 3.2222) / 2 × 1000
  rice1kg: 3940, // 10kg 8개 + 4kg 2개(4.475) → 정렬 5·6번째 (3.89 + 3.99) / 2 × 1000
  bread: 3730, // [3980, 3480] ×2 → 3730
  onion1kg: 3320, // 4980 ÷ 1500 × 1000
  ramen: 896, // 4480 ÷ 5
};

describe('parseRecords / parseResultCode', () => {
  it('레코드 태그(점 포함)의 자식 필드를 객체로 파싱', () => {
    const records = parseRecords(STORES_XML, 'iros.openapi.service.vo.entpInfoVO');
    expect(records).toHaveLength(4);
    expect(records[0]).toMatchObject({ entpId: '1', entpTypeCode: 'LM', entpAreaCode: SEOUL_AREA_CODE });
  });

  it('빈 결과 (<result/>): 빈 배열', () => {
    expect(parseRecords(EMPTY_PRICE_XML, 'iros.openapi.service.vo.goodPriceVO')).toEqual([]);
  });

  it('resultCode·resultMsg 추출 — 정상 00, 조사일 오류 01', () => {
    expect(parseResultCode(STORES_XML)).toEqual({ code: '00', msg: 'ok' });
    const bad = '<?xml version="1.0" encoding="UTF-8"?><response>\n  <resultCode>01</resultCode>\n  <resultMsg>올바른 조사일자가 아닙니다.</resultMsg>\n</response>';
    expect(parseResultCode(bad)).toEqual({ code: '01', msg: '올바른 조사일자가 아닙니다.' });
  });

  it('resultCode 없음: code null', () => {
    expect(parseResultCode('<html>error</html>')).toEqual({ code: null, msg: '' });
  });
});

describe('parseSeoulMartIds / parseStorePrices', () => {
  it('서울(020100000) + 대형마트(LM) 만', () => {
    expect([...parseSeoulMartIds(STORES_XML)].sort()).toEqual(['1', '2']);
  });

  it('지정 판매점의 양수 판매가만', () => {
    const xml = ok(
      `<result>${[
        priceRow('224', '1', 2970),
        priceRow('224', '2', 0),
        priceRow('224', '4', 3500),
      ].join('')}</result>`,
    );
    expect(parseStorePrices(xml, new Set(['1', '2']))).toEqual([2970]);
  });
});

describe('recentFridays', () => {
  it('화요일: 직전 금요일부터 1주씩', () => {
    expect(recentFridays(NOW, 3)).toEqual(['20261127', '20261120', '20261113']);
  });

  it('금요일 당일은 그날부터', () => {
    expect(recentFridays(new Date('2026-11-27T12:00:00Z'), 2)).toEqual(['20261127', '20261120']);
  });

  it('월·연 경계', () => {
    expect(recentFridays(new Date('2027-01-04T09:00:00Z'), 2)).toEqual(['20270101', '20261225']);
  });
});

describe('median / computeGroceries', () => {
  it('메디안: 홀수·짝수·빈 배열', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('상품별 판매가 → 단위가격 메디안 × 기준 용량', () => {
    const pricesByGood = new Map(Object.entries(PRICES).map(([id, p]) => [id, [p, p]]));
    expect(computeGroceries(pricesByGood)).toEqual(EXPECTED);
  });

  it('판매가가 없는 필드는 빠진다', () => {
    expect(computeGroceries(new Map([['224', [2970]]]))).toEqual({ milk1L: 2970 });
  });
});

describe('constants', () => {
  it('PRODUCTS: apple1kg·eggs12·chicken1kg 를 뺀 5개 필드 (신선 과일 없음 / 브랜드·특수 상품뿐)', () => {
    expect(Object.keys(PRODUCTS).sort()).toEqual(['bread', 'milk1L', 'onion1kg', 'ramen', 'rice1kg']);
    for (const f of ['apple1kg', 'eggs12', 'chicken1kg']) expect(PRODUCTS).not.toHaveProperty(f);
  });

  it('PRODUCTS: 상품 ID 중복 없음, 용량·기준 용량 양수', () => {
    const ids = Object.values(PRODUCTS).flatMap((p) => p.goods.map((g) => g.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const { targetQty, goods } of Object.values(PRODUCTS)) {
      expect(targetQty).toBeGreaterThan(0);
      for (const g of goods) expect(g.qty).toBeGreaterThan(0);
    }
  });

  it('필수 필드는 모두 PRODUCTS 에 있음', () => {
    expect(REQUIRED_FIELDS).toEqual(['milk1L', 'rice1kg', 'bread']);
    for (const f of REQUIRED_FIELDS) expect(PRODUCTS).toHaveProperty(f);
  });

  it('서울·대형마트 코드, 조사일 탐색 범위', () => {
    expect(SEOUL_AREA_CODE).toBe('020100000');
    expect(LARGE_MART_TYPE_CODE).toBe('LM');
    expect(MAX_WEEKS_BACK).toBe(4);
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('food');
    expect(SOURCE.name).toBe('한국소비자원 참가격');
    expect(SOURCE.url).toContain('price.go.kr');
  });
});

const EXISTING_SEOUL = {
  id: 'seoul',
  name: { ko: '서울', en: 'Seoul' },
  country: 'KR',
  currency: 'KRW',
  region: 'asia',
  lastUpdated: '2026-04-01',
  rent: { share: 300000, studio: 600000, oneBed: 1000000, twoBed: 1500000 },
  food: {
    restaurantMeal: 10400,
    cafe: 5900,
    groceries: { milk1L: 3200, eggs12: 2600, rice1kg: 2750, chicken1kg: 12000, bread: 3500, onion1kg: 2500, apple1kg: 8000, ramen: 900 },
  },
  transport: { monthlyPass: 65000, singleRide: 1400, taxiBase: 4800 },
  sources: [{ category: 'food', name: '한국소비자원 참가격', url: 'https://www.price.go.kr/', accessedAt: '2026-05-02' }],
};

function writeExistingSeoul(): string {
  const seoulPath = path.join(testDir, 'cities', 'seoul.json');
  fs.writeFileSync(seoulPath, JSON.stringify(EXISTING_SEOUL));
  return seoulPath;
}

describe('refresh (integration)', () => {
  let fetchSpy: jest.SpyInstance;

  let seoulPath: string;

  // 재시도 대기(setTimeout)가 fake timers 에서 hang — real timers 사용 (ca_cmhc 동일 패턴).
  beforeEach(() => {
    jest.useRealTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
    seoulPath = writeExistingSeoul();
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('API 키 부재: MissingApiKeyError throw', async () => {
    delete process.env.KR_DATA_API_KEY;

    await expect(refreshKrKca()).rejects.toThrow('KR_DATA_API_KEY');
  });

  it('요청 주소: B551919 ProductPriceInfoService, serviceKey·조사일·상품 ID', async () => {
    mockFetch(fetchSpy, defaultRoute);

    await refreshKrKca({ dryRun: true, now: NOW });

    const urls = fetchSpy.mock.calls.map(([u]) => new URL(u as string));
    for (const u of urls) {
      expect(u.origin + u.pathname).toMatch(/^https:\/\/apis\.data\.go\.kr\/B551919\/ProductPriceInfoService\//);
      expect(u.searchParams.get('serviceKey')).toBe('test-api-key');
    }
    expect(urls[0]?.pathname).toMatch(/\/getStoreInfoSvc\.do$/);
    // 직전 금요일은 필드별 첫 상품 5개가 모두 빈 결과 → 그 전 금요일에 첫 상품(224)부터 자료 있음.
    const probeIds = Object.values(PRODUCTS).map((p) => p.goods[0]?.id);
    const priceCalls = urls.slice(1);
    expect(priceCalls.slice(0, probeIds.length).map((u) => [u.searchParams.get('goodInspectDay'), u.searchParams.get('goodId')]))
      .toEqual(probeIds.map((id) => ['20261127', id]));
    const rest = priceCalls.slice(probeIds.length);
    expect(rest.every((u) => u.searchParams.get('goodInspectDay') === '20261120')).toBe(true);
    const allIds = Object.values(PRODUCTS).flatMap((p) => p.goods.map((g) => g.id));
    expect(rest.map((u) => u.searchParams.get('goodId')).sort()).toEqual([...allIds].sort());
    // 계란·닭고기 상품은 요청하지 않는다 (ADR-090).
    for (const id of ['1075', '1598', '144', '1626']) expect(allIds).not.toContain(id);
  });

  it('정상 응답: 가장 최근 자료 조사일의 서울 대형마트 판매가로 5개 필드 갱신', async () => {
    mockFetch(fetchSpy, defaultRoute);

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.source).toBe('kr_kca');
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.cities).toEqual(['seoul']);
    const byField = Object.fromEntries(
      result.changes.map((c: RefreshChange) => [c.field.replace('food.groceries.', ''), c.newValue]),
    );
    expect(byField).toEqual(EXPECTED);
  });

  it('기존 파일: groceries 만 병합 저장, apple1kg·eggs12·chicken1kg 는 기존 값 유지', async () => {
    mockFetch(fetchSpy, defaultRoute);

    const result = await refreshKrKca({ now: NOW });

    expect(result.errors).toEqual([]);
    const milk = result.changes.find((c: RefreshChange) => c.field === 'food.groceries.milk1L');
    expect(milk).toMatchObject({ oldValue: 3200, newValue: EXPECTED.milk1L });
    expect(typeof milk?.pctChange).toBe('number');
    expect(result.fields).not.toContain('eggs12');
    expect(result.fields).not.toContain('chicken1kg');
    const saved = JSON.parse(fs.readFileSync(seoulPath, 'utf-8'));
    expect(saved.food).toEqual({
      restaurantMeal: 10400,
      cafe: 5900,
      groceries: { ...EXPECTED, eggs12: 2600, chicken1kg: 12000, apple1kg: 8000 },
    });
  });

  it('dryRun=true: 파일 미갱신', async () => {
    const before = fs.readFileSync(seoulPath, 'utf-8');
    mockFetch(fetchSpy, defaultRoute);

    await refreshKrKca({ dryRun: true, now: NOW });

    expect(fs.readFileSync(seoulPath, 'utf-8')).toBe(before);
  });

  it(`최근 ${MAX_WEEKS_BACK}주 조사일 모두 빈 결과: errors (조사일 목록 포함)`, async () => {
    mockFetch(fetchSpy, (url) =>
      url.pathname.endsWith('/getStoreInfoSvc.do') ? STORES_XML : EMPTY_PRICE_XML,
    );

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.cities).toHaveLength(0);
    expect(result.errors).toEqual([
      {
        cityId: 'seoul',
        reason: 'No Seoul large-mart price for goodIds 224, 1785, 1341, 295, 553 on survey days 20261127, 20261120, 20261113, 20261106',
      },
    ]);
  });

  it('첫 probe 상품(224) 단종: 다음 필드 첫 상품으로 조사일을 찾고, 우유는 나머지 3개 상품으로', async () => {
    mockFetch(fetchSpy, (url) => (url.searchParams.get('goodId') === '224' ? EMPTY_PRICE_XML : defaultRoute(url)));

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(
      result.changes.map((c: RefreshChange) => [c.field.replace('food.groceries.', ''), c.newValue]),
    );
    // 우유 [3.2, 3.2222, 3.2778] ×2 → 정렬 3·4번째 3.2222 × 1000
    expect(byField).toEqual({ ...EXPECTED, milk1L: 3222 });
  });

  it('판매점 목록에 서울 대형마트 없음: errors', async () => {
    mockFetch(fetchSpy, (url) =>
      url.pathname.endsWith('/getStoreInfoSvc.do') ? ok(`<result>${store('4', '020700000', 'LM')}</result>`) : undefined,
    );

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors[0]?.reason).toContain('No Seoul large-mart stores');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('resultCode 오류 (본문 코드·메시지를 errors 에)', async () => {
    mockFetch(fetchSpy, (url) =>
      url.pathname.endsWith('/getStoreInfoSvc.do')
        ? STORES_XML
        : '<?xml version="1.0" encoding="UTF-8"?><response>\n  <resultCode>01</resultCode>\n  <resultMsg>올바른 조사일자가 아닙니다.</resultMsg>\n</response>',
    );

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([
      { cityId: 'seoul', reason: 'Price fetch failed (goodId 224): API error 01: 올바른 조사일자가 아닙니다.' },
    ]);
    // 오류 코드를 받은 응답은 다시 요청하지 않는다 — 판매점 목록 1회 + 가격 1회.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('잘린 응답 (resultCode 앞에서 끊김): 다시 요청해 정상 갱신', async () => {
    mockFetch(fetchSpy, defaultRoute);
    mockResponseOnce(fetchSpy, async () => STORES_XML.slice(0, STORES_XML.indexOf('<entpId>2</entpId>')));

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(
      result.changes.map((c: RefreshChange) => [c.field.replace('food.groceries.', ''), c.newValue]),
    );
    expect(byField).toEqual(EXPECTED);
    expect(storeListCalls(fetchSpy)).toBe(2);
  });

  it('본문을 읽는 중 연결 끊김 (undici terminated): 다시 요청해 정상 갱신', async () => {
    mockFetch(fetchSpy, defaultRoute);
    mockResponseOnce(fetchSpy, async () => {
      throw new TypeError('terminated');
    });

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.cities).toEqual(['seoul']);
    expect(storeListCalls(fetchSpy)).toBe(2);
  });

  it(`${MAX_ATTEMPTS}번 모두 본문 읽기 실패: errors 에 원인`, async () => {
    mockFetch(fetchSpy, defaultRoute);
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      mockResponseOnce(fetchSpy, async () => {
        throw new TypeError('terminated');
      });
    }

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([
      { cityId: 'seoul', reason: `Store list fetch failed: Response body read failed: terminated (${MAX_ATTEMPTS} attempts)` },
    ]);
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it(`${MAX_ATTEMPTS}번 모두 resultCode 없음 (긴 본문): errors 에 길이·앞부분·끝부분`, async () => {
    const body = `<response>${'가'.repeat(1000)}<entpName>이마트`;
    mockFetch(fetchSpy, () => body);

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([
      {
        cityId: 'seoul',
        reason: `Store list fetch failed: Unexpected response (no resultCode, ${body.length} chars): ${body.slice(0, 200)} … ${body.slice(-200)} (${MAX_ATTEMPTS} attempts)`,
      },
    ]);
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it('resultCode 없음 (짧은 본문): errors 에 본문 전체', async () => {
    mockFetch(fetchSpy, () => '<html>Service Unavailable</html>');

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([
      {
        cityId: 'seoul',
        reason: `Store list fetch failed: Unexpected response (no resultCode, 32 chars): <html>Service Unavailable</html> (${MAX_ATTEMPTS} attempts)`,
      },
    ]);
  });

  it('HTTP 4xx (GW 인증 오류): errors, 키는 가려짐', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 403 });

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.reason).toContain('HTTP 403');
    expect(result.errors[0]?.reason).not.toContain('test-api-key');
  });

  it('필수 필드 상품 전부 판매가 없음: errors + 나머지 필드는 갱신', async () => {
    mockFetch(fetchSpy, (url) => {
      const id = url.searchParams.get('goodId');
      if (id === '1341' || id === '1603') return EMPTY_PRICE_XML;
      return defaultRoute(url);
    });

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors.some((e: RefreshError) => e.reason.startsWith('Missing required field: bread'))).toBe(true);
    expect(result.cities).toEqual(['seoul']);
    expect(result.changes.some((c: RefreshChange) => c.field === 'food.groceries.bread')).toBe(false);
  });

  it('비필수 필드 판매가 없음: warnings (기존 값 유지), errors 없음', async () => {
    mockFetch(fetchSpy, (url) => (url.searchParams.get('goodId') === '295' ? EMPTY_PRICE_XML : defaultRoute(url)));

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      { cityId: 'seoul', reason: 'No Seoul large-mart price for onion1kg on 20261120, keeping existing value' },
    ]);
  });

  it('상품 1개 요청 실패: 그 상품만 빠지고 warnings', async () => {
    mockFetch(fetchSpy, (url) => {
      if (url.searchParams.get('goodId') === '1258') {
        return '<?xml version="1.0" encoding="UTF-8"?><response>\n  <resultCode>99</resultCode>\n  <resultMsg>system error</resultMsg>\n</response>';
      }
      return defaultRoute(url);
    });

    const result = await refreshKrKca({ dryRun: true, now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      { cityId: 'seoul', reason: 'Price fetch failed for goodId 1258 (20261120): API error 99: system error' },
    ]);
    // 남은 3개 우유 상품 [2.97, 3.2222, 3.2778] ×2 → 메디안 3.2222 × 1000
    const milk = result.changes.find((c: RefreshChange) => c.field === 'food.groceries.milk1L');
    expect(milk?.newValue).toBe(3222);
  });

  it('seoul.json 없음: eggs12·chicken1kg 를 채울 수 없으므로 write 차단 + errors', async () => {
    fs.rmSync(seoulPath);
    mockFetch(fetchSpy, defaultRoute);

    const result = await refreshKrKca({ now: NOW });

    expect(result.cities).toHaveLength(0);
    expect(result.errors).toEqual([
      { cityId: 'seoul', reason: 'seoul.json not found — kr_kca does not provide eggs12, chicken1kg, apple1kg, so it does not create the file' },
    ]);
    expect(fs.existsSync(seoulPath)).toBe(false);
  });
});
