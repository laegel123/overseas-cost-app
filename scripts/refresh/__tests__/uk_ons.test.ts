/**
 * uk_ons.mjs 테스트.
 * TESTING.md §9-A.6 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as zlib from 'node:zlib';

import refreshUkOns, {
  parsePiprLondonRent,
  mapToRent,
  CITY_CONFIGS,
  PIPR_DATASET_URI,
  PIPR_LONDON_AREA_CODE,
  PIPR_MAX_LAG_MONTHS,
  STATIC_GROCERIES,
  STATIC_FOOD,
  SOURCE_RENT,
  SOURCE_FOOD,
} from '../uk_ons.mjs';
import type { RefreshChange, RefreshError } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-uk-ons-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-uk-ons-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

// ─── ONS PIPR fixture ─────────────────────────────────────────────────────────
// 실제 응답을 줄여 옮겼다 (2026-12-07 조회). JSON 은 api.beta.ons.gov.uk/v1/data 응답의 필드 그대로,
// xlsx 는 `priceindexofprivaterentsukmonthlypricestatistics10.xlsx` (2026-11-18 판) 의 XML 형태 —
// 공유 문자열 셀(t="s"), 빈 셀(`<c .../>`), 열 위치(A·B·C·D·H·L·P), 시점(엑셀 날짜 일련번호),
// 머리글 행 위치(3행), 런던 지역 행(E12000007)·Westminster 자치구 행·영국 전체 행의 값을 원본대로 쓴다.

const PIPR_PATH = '/economy/inflationandpriceindices/datasets/priceindexofprivaterentsukmonthlypricestatistics';
const PIPR_LANDING_URL = `https://api.beta.ons.gov.uk/v1/data?uri=${PIPR_PATH}`;
const PIPR_EDITION_URL = `https://api.beta.ons.gov.uk/v1/data?uri=${PIPR_PATH}/18november2026`;
const PIPR_FILE_URL = `https://www.ons.gov.uk/file?uri=${PIPR_PATH}/18november2026/priceindexofprivaterentsukmonthlypricestatistics10.xlsx`;

// fixture 최신 월(2026-10) 기준 조회 시점 — 실제 판 공표(2026-11-18) 뒤.
const NOW = new Date('2026-12-07T00:00:00Z');

const PIPR_LANDING = {
  datasets: [{ uri: `${PIPR_PATH}/18november2026` }, { uri: `${PIPR_PATH}/21october2026` }],
  type: 'dataset_landing_page',
  uri: PIPR_PATH,
};

const PIPR_EDITION = {
  downloads: [{ file: 'priceindexofprivaterentsukmonthlypricestatistics10.xlsx' }],
  supplementaryFiles: [],
  versions: [],
  type: 'dataset',
  uri: `${PIPR_PATH}/18november2026`,
  description: { releaseDate: '2026-11-18T00:00:00.000Z', edition: '18 November 2026' },
};

const PIPR_STRINGS = [
  'Price Index of Private Rents, UK: monthly price statistics [note 1, 2, 3, 4, 5, 6, 7, 8]', // 0
  'Time period', // 1
  'Area code', // 2
  'Area name', // 3
  'Region or country name', // 4
  'Index', // 5
  'Rental price', // 6
  'Rental price one bed', // 7
  'Rental price two bed', // 8
  'K02000001', // 9
  'United Kingdom', // 10
  '[z]', // 11
  'E12000007', // 12
  'London', // 13
  'E09000033', // 14
  'Westminster', // 15
  '[x]', // 16
];

const S = (s: string): number => PIPR_STRINGS.indexOf(s);

/** 원본 데이터 행 형태. `'[x]'` 는 원본처럼 공유 문자열 셀로 넣는다. */
function piprRow(
  r: number,
  serial: number,
  code: string,
  name: string,
  region: string,
  prices: { all: number | '[x]'; oneBed: number | '[x]'; twoBed: number | '[x]' },
): string {
  const price = (col: string, v: number | '[x]') =>
    v === '[x]'
      ? `<c r="${col}${r}" s="43" t="s"><v>${S('[x]')}</v></c>`
      : `<c r="${col}${r}" s="43"><v>${v}</v></c>`;
  return (
    `<row r="${r}" spans="1:40" ht="15" x14ac:dyDescent="0.2">` +
    `<c r="A${r}" s="40"><v>${serial}</v></c>` +
    `<c r="B${r}" s="41" t="s"><v>${S(code)}</v></c>` +
    `<c r="C${r}" s="41" t="s"><v>${S(name)}</v></c>` +
    `<c r="D${r}" s="41" t="s"><v>${S(region)}</v></c>` +
    `<c r="E${r}" s="42"><v>128.39104599999999</v></c>` +
    price('H', prices.all) +
    price('L', prices.oneBed) +
    price('P', prices.twoBed) +
    `</row>`
  );
}

const PIPR_HEADER_ROW =
  `<row r="1" spans="1:40" ht="20.25" x14ac:dyDescent="0.3"><c r="A1" s="35" t="s"><v>${S(PIPR_STRINGS[0]!)}</v></c><c r="B1" s="50"/><c r="E1" s="47"/></row>` +
  `<row r="3" spans="1:40" ht="63.75" customHeight="1" x14ac:dyDescent="0.25">` +
  ['A:Time period', 'B:Area code', 'C:Area name', 'D:Region or country name', 'E:Index', 'H:Rental price', 'L:Rental price one bed', 'P:Rental price two bed']
    .map((pair) => {
      const [col, text] = pair.split(':') as [string, string];
      return `<c r="${col}3" s="10" t="s"><v>${S(text)}</v></c>`;
    })
    .join('') +
  `</row>`;

// 2026-08·09·10 = 엑셀 일련번호 46235·46266·46296. 런던 2026-10 원본값: 전체 2350, 1베드 1774, 2베드 2251.
const PIPR_ROWS = [
  piprRow(145, 46296, 'K02000001', 'United Kingdom', '[z]', { all: 1411, oneBed: 1145, twoBed: 1293 }),
  piprRow(1847, 46235, 'E12000007', 'London', '[z]', { all: 2332, oneBed: 1760, twoBed: 2232 }),
  piprRow(1848, 46266, 'E12000007', 'London', '[z]', { all: 2338, oneBed: 1764, twoBed: 2239 }),
  piprRow(1849, 46296, 'E12000007', 'London', '[z]', { all: 2350, oneBed: 1774, twoBed: 2251 }),
  piprRow(9001, 46296, 'E09000033', 'Westminster', 'London', { all: 3217, oneBed: 2563, twoBed: 3330 }),
];

function sheetXml(rows: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac">' +
    `<dimension ref="A1:AN50697"/><sheetData>${rows}</sheetData></worksheet>`
  );
}

function sharedStringsXml(strings: string[]): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">` +
    strings.map((s) => `<si><t>${s}</t></si>`).join('') +
    '</sst>'
  );
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    let c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** xlsx(=zip, deflate) 컨테이너를 만든다. 로컬 헤더·중앙 디렉터리·EOCD 를 표준대로 채운다. */
function buildZip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8');
    const data = zlib.deflateRawSync(raw);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBuf.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, nameBuf, data);
    central.push(entry, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(central.length / 2, 8);
  eocd.writeUInt16LE(central.length / 2, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBuf, eocd]);
}

/** 원본처럼 표지(sheet1)·표(sheet4) 두 시트 + 공유 문자열. */
function buildPiprXlsx(rows: string[] = PIPR_ROWS): Buffer {
  return buildZip({
    'xl/sharedStrings.xml': sharedStringsXml(PIPR_STRINGS),
    'xl/worksheets/sheet1.xml': sheetXml(`<row r="1"><c r="A1" s="1" t="s"><v>${S(PIPR_STRINGS[0]!)}</v></c></row>`),
    'xl/worksheets/sheet4.xml': sheetXml(PIPR_HEADER_ROW + rows.join('')),
  });
}

/** PIPR 세 단계 요청(목록 → 판 → 파일)을 URL 로 구분해 응답. 그 밖은 404. */
function mockOnsFetch(xlsx: Buffer = buildPiprXlsx()) {
  return async (input: string | URL | Request): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === PIPR_LANDING_URL) return new Response(JSON.stringify(PIPR_LANDING), { status: 200 });
    if (url === PIPR_EDITION_URL) return new Response(JSON.stringify(PIPR_EDITION), { status: 200 });
    if (url === PIPR_FILE_URL) return new Response(new Uint8Array(xlsx), { status: 200 });
    return new Response('not found', { status: 404 });
  };
}

// 2026-12-07 main 의 런던 데이터 — 식재료·외식 값은 어떤 실행에서도 바뀌지 않아야 한다.
const LONDON_FOOD = {
  restaurantMeal: 15,
  cafe: 4,
  groceries: { milk1L: 1.5, eggs12: 3.5, rice1kg: 2.2, chicken1kg: 6, bread: 1.4, onion1kg: 1.5, apple1kg: 2.8, ramen: 1.2 },
};
const LEGACY_RENT_NAME = 'ONS Private Rental Market Statistics';
const LEGACY_FOOD_NAME = 'ONS Consumer Price Inflation + static estimates';
const LONDON_DATA = {
  id: 'london',
  name: { ko: '런던', en: 'London' },
  country: 'GB',
  currency: 'GBP',
  region: 'eu',
  lastUpdated: '2026-09-16',
  rent: { share: 1105, studio: 1700, oneBed: 2100, twoBed: 2800 },
  food: LONDON_FOOD,
  transport: { monthlyPass: 165, singleRide: 2.8, taxiBase: 3.8 },
  sources: [
    { category: 'rent', name: LEGACY_RENT_NAME, url: 'https://www.ons.gov.uk/x', accessedAt: '2026-05-03' },
    { category: 'food', name: LEGACY_FOOD_NAME, url: 'https://www.ons.gov.uk/economy/inflationandpriceindices', accessedAt: '2026-05-03' },
  ],
};

describe('parsePiprLondonRent', () => {
  it('런던 지역(E12000007) 최신 월의 1베드·2베드 월세 (자치구·영국 전체 행 무시)', () => {
    expect(parsePiprLondonRent(buildPiprXlsx())).toEqual({ period: '2026-10', oneBed: 1774, twoBed: 2251 });
  });

  it('최신 월 값이 [x] 이면 그 항목만 null', () => {
    const rows = [
      ...PIPR_ROWS.slice(0, 3),
      piprRow(1849, 46296, 'E12000007', 'London', '[z]', { all: 2350, oneBed: '[x]', twoBed: 2251 }),
    ];
    expect(parsePiprLondonRent(buildPiprXlsx(rows))).toEqual({ period: '2026-10', oneBed: null, twoBed: 2251 });
  });

  it('런던 행이 없으면 throw', () => {
    expect(() => parsePiprLondonRent(buildPiprXlsx([PIPR_ROWS[0]!]))).toThrow(/E12000007/);
  });

  it('머리글(Rental price one bed 등)을 가진 시트가 없으면 throw', () => {
    const xlsx = buildZip({
      'xl/sharedStrings.xml': sharedStringsXml(PIPR_STRINGS),
      'xl/worksheets/sheet1.xml': sheetXml('<row r="1"><c r="A1" s="1" t="s"><v>0</v></c></row>'),
    });
    expect(() => parsePiprLondonRent(xlsx)).toThrow(/Rental price one bed/);
  });

  it('zip 이 아니면 throw', () => {
    expect(() => parsePiprLondonRent(Buffer.from('<html>not a spreadsheet</html>'))).toThrow(/zip/i);
  });
});

describe('mapToRent', () => {
  it('정상 매핑: share = studio × 0.65', () => {
    const onsData = new Map<string, number | null>([
      ['studio', 1700],
      ['oneBed', 2100],
      ['twoBed', 2800],
    ]);

    const result = mapToRent(onsData);

    expect(result.studio).toBe(1700);
    expect(result.oneBed).toBe(2100);
    expect(result.twoBed).toBe(2800);
    expect(result.share).toBe(Math.round(1700 * 0.65));
  });

  it('데이터 부재: null 반환', () => {
    const onsData = new Map<string, number | null>();

    const result = mapToRent(onsData);

    expect(result.studio).toBeNull();
    expect(result.oneBed).toBeNull();
    expect(result.twoBed).toBeNull();
    expect(result.share).toBeNull();
  });

  it('일부 데이터만 있는 경우', () => {
    const onsData = new Map<string, number | null>([['studio', 1500]]);

    const result = mapToRent(onsData);

    expect(result.studio).toBe(1500);
    expect(result.share).toBe(Math.round(1500 * 0.65));
    expect(result.oneBed).toBeNull();
    expect(result.twoBed).toBeNull();
  });
});

describe('constants', () => {
  it('CITY_CONFIGS: 런던만 포함', () => {
    expect(Object.keys(CITY_CONFIGS)).toHaveLength(1);
    expect(CITY_CONFIGS.london).toBeDefined();
  });

  it('런던 설정에 필수 필드 포함', () => {
    const london = CITY_CONFIGS.london;
    expect(london.id).toBe('london');
    expect(london.name.ko).toBe('런던');
    expect(london.name.en).toBe('London');
    expect(london.country).toBe('GB');
    expect(london.currency).toBe('GBP');
    expect(london.region).toBe('eu');
  });

  it('PIPR 데이터셋 경로·런던 지역 코드', () => {
    expect(PIPR_DATASET_URI).toBe(PIPR_PATH);
    expect(PIPR_LONDON_AREA_CODE).toBe('E12000007');
  });

  it('식재료·외식 정적 추정치 값', () => {
    expect({ ...STATIC_FOOD, groceries: STATIC_GROCERIES }).toEqual(LONDON_FOOD);
  });

  it('SOURCE_RENT 정의', () => {
    expect(SOURCE_RENT.category).toBe('rent');
    expect(SOURCE_RENT.name).toContain('ONS');
    expect(SOURCE_RENT.url).toContain('ons.gov.uk');
  });

  it('SOURCE_RENT: PIPR 데이터셋 + 구 출처명(Private Rental Market Statistics)은 legacyNames', () => {
    expect(SOURCE_RENT.name).toContain('Price Index of Private Rents');
    expect(SOURCE_RENT.url).toBe(`https://www.ons.gov.uk${PIPR_PATH}`);
    expect(SOURCE_RENT.legacyNames).toEqual(['ONS Private Rental Market Statistics']);
  });

  it('SOURCE_FOOD: 정적 추정치 표기, ONS 를 출처로 적지 않음, 구 출처명은 legacyNames', () => {
    expect(SOURCE_FOOD).toEqual({
      category: 'food',
      name: '런던 식재료·외식 물가 (정적 추정치)',
      url: 'https://www.london.gov.uk/',
      legacyNames: [LEGACY_FOOD_NAME],
    });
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
    const result = await refreshUkOns({ dryRun: true, useStatic: true });

    expect(result.source).toBe('uk_ons');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshUkOns({ dryRun: true, useStatic: true });

    const londonPath = path.join(testDir, 'cities', 'london.json');
    expect(fs.existsSync(londonPath)).toBe(false);
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshUkOns({ dryRun: true, useStatic: true });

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
      id: 'london',
      name: { ko: '런던', en: 'London' },
      country: 'GB',
      currency: 'GBP',
      region: 'eu',
      lastUpdated: '2026-04-01',
      rent: { share: 1000, studio: 1500, oneBed: 1800, twoBed: 2200 },
      food: { restaurantMeal: 14, cafe: 3.5, groceries: { milk1L: 1.4, eggs12: 3.2, rice1kg: 2.0, chicken1kg: 5.5, bread: 1.3 } },
      transport: { monthlyPass: 160, singleRide: 2.7, taxiBase: 3.6 },
      sources: [{ category: 'rent', name: 'ONS', url: 'https://ons.gov.uk/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'london.json'),
      JSON.stringify(existingData),
    );

    fetchSpy.mockImplementation(mockOnsFetch());

    const result = await refreshUkOns({ dryRun: true, now: NOW });

    expect(result.changes.length).toBeGreaterThan(0);
    const rentChange = result.changes.find((c: RefreshChange) => c.field.startsWith('rent.'));
    expect(rentChange).toBeDefined();
    expect(typeof rentChange?.pctChange).toBe('number');
  }, 30000);

  // 재현: 2026-12-04 run 47236268683 — 폐기된 api.ons.gov.uk/timeseries/{id}/data 가 404 → 월세 갱신 0건.
  it('PIPR: 런던 1베드·2베드 갱신, studio·share 는 기존 값 유지, 경고 없음', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    fs.writeFileSync(cityPath, JSON.stringify(LONDON_DATA));
    fetchSpy.mockImplementation(mockOnsFetch());

    const result = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    // PIPR 세 요청뿐 — 퇴역한 api.ons.gov.uk 는 부르지 않는다.
    const requested = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(requested).toEqual([PIPR_LANDING_URL, PIPR_EDITION_URL, PIPR_FILE_URL]);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent).toEqual({ share: 1105, studio: 1700, oneBed: 1774, twoBed: 2251 });
    const rentSources = saved.sources.filter((s: { category: string }) => s.category === 'rent');
    expect(rentSources.map((s: { name: string }) => s.name)).toEqual([SOURCE_RENT.name]);
    expect(saved.food).toEqual(LONDON_FOOD);
    const foodSources = saved.sources.filter((s: { category: string }) => s.category === 'food');
    expect(foodSources.map((s: { name: string }) => s.name)).toEqual([SOURCE_FOOD.name]);
  }, 30000);

  it('월세만 바뀌면 식품 출처의 accessedAt 은 그대로 (정적 추정치는 다시 조회한 값이 아니다)', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    const foodSource = { category: 'food', name: SOURCE_FOOD.name, url: SOURCE_FOOD.url, accessedAt: '2026-05-03' };
    fs.writeFileSync(cityPath, JSON.stringify({ ...LONDON_DATA, sources: [LONDON_DATA.sources[0], foodSource] }));
    fetchSpy.mockImplementation(mockOnsFetch());

    await refreshUkOns({ cities: ['london'], now: NOW });

    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent.oneBed).toBe(1774);
    expect(saved.sources.filter((s: { category: string }) => s.category === 'food')).toEqual([foodSource]);
  }, 30000);

  // ADR-070 — 값이 고정이라 값 변동만 보면 이름 이전이 일어나지 않는다. 월세 조회가 실패해도 이름은 이전하되,
  // PIPR 값을 받지 못했으므로 월세 출처는 건드리지 않는다.
  it('값 변동 0 + 구 식품 출처명 잔존: 식품 출처명만 이전하고 재실행은 no-op', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    fs.writeFileSync(cityPath, JSON.stringify(LONDON_DATA));
    fetchSpy.mockImplementation(async () => new Response('not found', { status: 404 }));

    const first = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(first.cities).toEqual(['london']);
    expect(first.changes).toEqual([]);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent).toEqual(LONDON_DATA.rent);
    expect(saved.food).toEqual(LONDON_FOOD);
    expect(saved.sources).toEqual([
      LONDON_DATA.sources[0],
      { category: 'food', name: SOURCE_FOOD.name, url: SOURCE_FOOD.url, accessedAt: expect.any(String) },
    ]);

    const second = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(second.cities).toEqual([]);
    expect(JSON.parse(fs.readFileSync(cityPath, 'utf8'))).toEqual(saved);
  }, 30000);

  it('PIPR 최신 월 값이 [x]: 그 항목은 기존 값 유지 + warnings', async () => {
    const rows = [piprRow(1849, 46296, 'E12000007', 'London', '[z]', { all: 2350, oneBed: 1774, twoBed: '[x]' })];
    fetchSpy.mockImplementation(mockOnsFetch(buildPiprXlsx(rows)));

    const result = await refreshUkOns({ dryRun: true, cities: ['london'], now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.changes.find((c: RefreshChange) => c.field === 'rent.oneBed')?.newValue).toBe(1774);
    expect(result.changes.some((c: RefreshChange) => c.field === 'rent.twoBed')).toBe(false);
    expect((result.warnings ?? []).some((w: { reason: string }) => w.reason.includes('twoBed'))).toBe(true);
  }, 30000);

  // 판 목록 순서가 바뀌어 옛 판을 읽거나 PIPR 갱신이 멈추면 최신 월이 뒤처진다 — 옛 값으로 되돌리지 않는다.
  it.each([
    ['2027-01 (3개월, 한도 안)', '2027-01-15T00:00:00Z', true],
    ['2027-02 (4개월, 한도 초과)', '2027-02-01T00:00:00Z', false],
  ])(`최신 월 2026-10 · 조회 %s: ${PIPR_MAX_LAG_MONTHS}개월 넘게 뒤처지면 월세 미갱신 + warnings`, async (_label, now, updated) => {
    fetchSpy.mockImplementation(mockOnsFetch());

    const result = await refreshUkOns({ dryRun: true, cities: ['london'], now: new Date(now) });

    expect(result.errors).toEqual([]);
    expect(result.changes.some((c: RefreshChange) => c.field === 'rent.oneBed')).toBe(updated);
    const staleWarning = (result.warnings ?? []).some((w: { reason: string }) => w.reason.includes('2026-10 is 4 months old'));
    expect(staleWarning).toBe(!updated);
  }, 30000);

  it('알 수 없는 도시: errors에 추가', async () => {
    const result = await refreshUkOns({ dryRun: true, useStatic: true, cities: ['unknown-city'] });

    expect(result.errors.some((e: RefreshError) => e.cityId === 'unknown-city')).toBe(true);
  }, 30000);

  // ADR-079 — rent fetch 실패가 exit 1 을 내지 않는다. 실패는 warnings 로 드러나고 errors 는 빈다.
  // 404 (client error, no retry) 로 모킹 — 네트워크 에러는 실 타이머 backoff 를 기다린다.
  it('ONS fetch 실패: 월세 warnings 1건 + errors 비어 있음', async () => {
    fetchSpy.mockImplementation(async () => new Response('not found', { status: 404 }));

    const result = await refreshUkOns({ dryRun: true, cities: ['london'] });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([{ cityId: 'london', reason: expect.stringContaining('ONS rent fetch failed') }]);
  }, 30000);

  it.each([
    ['조회 실패', { useStatic: false }],
    ['useStatic', { useStatic: true }],
  ])('%s: 기존 월세를 null 로 덮어쓰지 않는다', async (_label, opts) => {
    fetchSpy.mockImplementation(async () => new Response('not found', { status: 404 }));
    const rent = { share: 1105, studio: 1700, oneBed: 2100, twoBed: 2800 };
    const cityPath = path.join(testDir, 'cities', 'london.json');
    fs.writeFileSync(
      cityPath,
      JSON.stringify({
        id: 'london',
        name: { ko: '런던', en: 'London' },
        country: 'GB',
        currency: 'GBP',
        region: 'eu',
        lastUpdated: '2026-04-01',
        rent,
        food: { restaurantMeal: 14, cafe: 3.5, groceries: { milk1L: 9, eggs12: 3.2, rice1kg: 2.0, chicken1kg: 5.5, bread: 1.3 } },
        transport: { monthlyPass: 160, singleRide: 2.7, taxiBase: 3.6 },
        sources: [{ category: 'rent', name: 'ONS', url: 'https://ons.gov.uk/', accessedAt: '2026-04-01' }],
      }),
    );

    const result = await refreshUkOns({ ...opts, cities: ['london'] });

    expect(result.errors).toEqual([]);
    expect(result.cities).toContain('london'); // groceries 변동으로 실제 쓰기 경로를 탄다
    expect(result.changes.some((c: RefreshChange) => c.field.startsWith('rent.'))).toBe(false);
    expect(JSON.parse(fs.readFileSync(cityPath, 'utf8')).rent).toEqual(rent);
  }, 30000);
});
