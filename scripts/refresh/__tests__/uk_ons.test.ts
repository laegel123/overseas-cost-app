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
  parseOnsGroceries,
  mapToRent,
  CITY_CONFIGS,
  PIPR_DATASET_URI,
  PIPR_LONDON_AREA_CODE,
  PIPR_MAX_LAG_MONTHS,
  AVERAGE_PRICE_MAX_LAG_MONTHS,
  STATIC_GROCERIES,
  STATIC_FOOD,
  SOURCE_RENT,
  SOURCE_FOOD,
  SOURCE_FOOD_STATIC,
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

// ─── ONS 품목 평균가 fixture ──────────────────────────────────────────────────
// 실제 `datadownload.xlsx` (2026-11-18 갱신, 2026-12-07 조회) 를 줄여 옮겼다 — 시트 순서(Metadata=sheet2,
// Average price=sheet3, Chained index=sheet4), 머리글 이름·열 위치, 모든 문자열이 공유 문자열(`&apos;` 이스케이프,
// xml:space="preserve")인 점, 값 없음은 문자열 `-`, 품목마다 최신 월이 먼저 오는 행 순서, 값을 원본대로 쓴다.

const AVERAGE_PRICE_URL = 'https://github.com/onsdigital/cpi-items-actions/raw/main/datadownload.xlsx';

/** [INDEX_DATE, ID_DESC, WEIGHT_SIZE, CONSUMPTION_SEGMENT_CODE, Category2, AVERAGE_PRICE] */
type AveragePriceRow = [string, string, string, string, string, number | '-'];

const AVERAGE_PRICE_ROWS: AveragePriceRow[] = [
  ['2026-10-01', 'Bread - sliced white', '800 g', 'CP0111301', 'Bakery', 1.35],
  ['2026-09-01', 'Bread - sliced white', '800 g', 'CP0111301', 'Bakery', 1.33],
  ['2026-10-01', "Milk - cow's (semi-skimmed, fresh)", '1136 ml', 'CP0114201', 'Dairy', 1.14],
  ['2026-10-01', "Milk - cow's (whole, fresh)", '2272 ml', 'CP0114101', 'Dairy', 1.85],
  ['2026-09-01', "Milk - cow's (whole, fresh)", '2272 ml', 'CP0114101', 'Dairy', 1.86],
  ['2026-10-01', 'Skimmed or semi-skimmed milk of cows, delivered', '', 'CP0114298', 'Dairy', '-'],
  ['2026-10-01', 'Eggs - free-range', '12 pack', 'CP0114801', 'Dairy', 3.96],
  ['2026-09-01', 'Eggs - free-range', '12 pack', 'CP0114801', 'Dairy', 3.95],
  ['2026-10-01', 'Apples - not cooking', '1000 g', 'CP0116301', 'Fresh fruit', 2.26],
  ['2026-10-01', 'Onions', '1000 g', 'CP0117402', 'Fresh vegetables', 1.15],
  ['2026-09-01', 'Onions', '1000 g', 'CP0117402', 'Fresh vegetables', 1.14],
  ['2026-10-01', 'Chicken - whole', '1000 g', 'CP0112204', 'Meat', 4.55],
  ['2026-10-01', 'Chicken - fillet or steak', '1000 g', 'CP0112204', 'Meat', 9.13],
  ['2026-09-01', 'Chicken - fillet or steak', '1000 g', 'CP0112204', 'Meat', 9.04],
  ['2026-10-01', 'Rice - basmati or jasmine', '750 g', 'CP0111101', 'Store cupboard', 1.89],
  ['2026-10-01', 'Pasta and noodles - instant pots or packets', '100 g', 'CP0111502', 'Store cupboard', 1.18],
];

const AVERAGE_PRICE_HEADERS = ['INDEX_DATE', 'ID_DESC', 'WEIGHT_SIZE', 'CONSUMPTION_SEGMENT_CODE', 'Category1', 'Category2', 'AVERAGE_PRICE'];

/** `columnOrder` 로 Average price 시트의 열 위치를 바꿀 수 있다. */
function buildAveragePriceXlsx(
  rows: AveragePriceRow[] = AVERAGE_PRICE_ROWS,
  headers: string[] = AVERAGE_PRICE_HEADERS,
  columnOrder: number[] = [0, 1, 2, 3, 4, 5, 6],
): Buffer {
  const strings: string[] = [];
  const cell = (ref: string, value: string | number): string => {
    if (typeof value === 'number') return `<c r="${ref}" s="13" t="n"><v>${value}</v></c>`;
    if (!strings.includes(value)) strings.push(value);
    return `<c r="${ref}" t="s"><v>${strings.indexOf(value)}</v></c>`;
  };
  const sheet = (table: (string | number)[][]): string =>
    sheetXml(
      table
        .map((cells, i) => `<row r="${i + 1}">${cells.map((v, c) => cell(`${'ABCDEFG'[c]}${i + 1}`, v)).join('')}</row>`)
        .join(''),
    );
  const sheets = {
    'xl/worksheets/sheet2.xml': sheet([
      ['ID_START', 'ID_DESC', 'WEIGHT_SIZE', 'CONSUMPTION_SEGMENT_CODE'],
      [202502, 'Eggs - free-range', '12 pack', 'CP0114801'],
    ]),
    'xl/worksheets/sheet3.xml': sheet(
      [headers, ...rows.map(([date, item, size, code, category2, price]) => [date, item, size, code, 'Groceries', category2, price])].map(
        (cells) => columnOrder.map((c) => cells[c]!),
      ),
    ),
    'xl/worksheets/sheet4.xml': sheet([
      [...AVERAGE_PRICE_HEADERS.slice(0, 6), 'INDEX_VALUE'],
      ['2026-10-01', 'Eggs - free-range', '12 pack', 'CP0114801', 'Groceries', 'Dairy', 141.928],
    ]),
  };
  const sst = sharedStringsXml(strings.map((s) => s.replace(/'/g, '&apos;'))).replace(/<t>/g, '<t xml:space="preserve">');
  return buildZip({ 'xl/sharedStrings.xml': sst, ...sheets });
}

/** 한 품목의 2026-10 행만 바꾼다. null 이면 그 품목의 2026-10 행을 뺀다. */
function withLatestRow(item: string, change: { size?: string; price?: number | '-' } | null): AveragePriceRow[] {
  return AVERAGE_PRICE_ROWS.flatMap((row): AveragePriceRow[] => {
    if (row[0] !== '2026-10-01' || row[1] !== item) return [row];
    if (change === null) return [];
    return [[row[0], row[1], change.size ?? row[2], row[3], row[4], change.price ?? row[5]]];
  });
}

/** PIPR 세 단계 요청(목록 → 판 → 파일)과 품목 평균가 파일을 URL 로 구분해 응답. null 이거나 그 밖의 URL 은 404. */
function mockOnsFetch(
  xlsx: Buffer | null = buildPiprXlsx(),
  averagePriceXlsx: Buffer | null = buildAveragePriceXlsx(),
) {
  return async (input: string | URL | Request): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === PIPR_LANDING_URL) return new Response(JSON.stringify(PIPR_LANDING), { status: 200 });
    if (url === PIPR_EDITION_URL) return new Response(JSON.stringify(PIPR_EDITION), { status: 200 });
    if (url === PIPR_FILE_URL && xlsx) return new Response(new Uint8Array(xlsx), { status: 200 });
    if (url === AVERAGE_PRICE_URL && averagePriceXlsx) return new Response(new Uint8Array(averagePriceXlsx), { status: 200 });
    return new Response('not found', { status: 404 });
  };
}

// 2026-12-07 main 의 런던 데이터. 외식·카페와 쌀·라면은 어떤 실행에서도 바뀌지 않아야 한다.
const LONDON_FOOD = {
  restaurantMeal: 15,
  cafe: 4,
  groceries: { milk1L: 1.5, eggs12: 3.5, rice1kg: 2.2, chicken1kg: 6, bread: 1.4, onion1kg: 1.5, apple1kg: 2.8, ramen: 1.2 },
};
// 2026-10 ONS 평균가를 앱 단위로 환산한 값 — 우유 1.85 ÷ 2272ml × 1L, 식빵 1.35 ÷ 800g × 500g, 나머지는 그대로.
const ONS_GROCERIES = { milk1L: 0.81, eggs12: 3.96, chicken1kg: 9.13, bread: 0.84, onion1kg: 1.15, apple1kg: 2.26 };
const LONDON_FOOD_ONS = { ...LONDON_FOOD, groceries: { ...LONDON_FOOD.groceries, ...ONS_GROCERIES } };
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

describe('parseOnsGroceries', () => {
  it('최신 월 평균가를 앱 단위로 환산 (전지유 2272ml → 1L, 식빵 800g → 500g, 나머지는 같은 단위)', () => {
    expect(parseOnsGroceries(buildAveragePriceXlsx())).toEqual({ period: '2026-10', prices: ONS_GROCERIES, problems: [] });
  });

  it('행 순서와 무관하게 가장 늦은 월을 쓴다', () => {
    expect(parseOnsGroceries(buildAveragePriceXlsx([...AVERAGE_PRICE_ROWS].reverse())).prices).toEqual(ONS_GROCERIES);
  });

  it.each([
    ['최신 월에 품목 없음', 'Eggs - free-range', null, 'eggs12', /Eggs - free-range/],
    ['평균가 없음(-)', 'Onions', { price: '-' as const }, 'onion1kg', /Onions/],
    ['용량 변경', "Milk - cow's (whole, fresh)", { size: '1136 ml' }, 'milk1L', /1136 ml.*2272 ml/],
    ['단위 변경', 'Chicken - fillet or steak', { size: '1 kg' }, 'chicken1kg', /1 kg.*1000 g/],
  ])('%s: 그 품목만 빠지고 problems 에 남는다', (_label, item, change, field, reason) => {
    const { [field as keyof typeof ONS_GROCERIES]: _omitted, ...others } = ONS_GROCERIES;

    const result = parseOnsGroceries(buildAveragePriceXlsx(withLatestRow(item, change)));

    expect(result.prices).toEqual(others);
    expect(result.problems).toEqual([expect.stringMatching(reason)]);
    expect(result.problems[0]).toContain(field);
  });

  it('열은 위치가 아니라 머리글 이름으로 찾는다', () => {
    const xlsx = buildAveragePriceXlsx(AVERAGE_PRICE_ROWS, AVERAGE_PRICE_HEADERS, [6, 3, 2, 0, 5, 1, 4]);
    expect(parseOnsGroceries(xlsx).prices).toEqual(ONS_GROCERIES);
  });

  it('AVERAGE_PRICE 머리글을 가진 표가 없으면 throw', () => {
    const renamed = AVERAGE_PRICE_HEADERS.map((h) => (h === 'AVERAGE_PRICE' ? 'PRICE' : h));
    expect(() => parseOnsGroceries(buildAveragePriceXlsx(AVERAGE_PRICE_ROWS, renamed))).toThrow(/AVERAGE_PRICE/);
  });

  it('날짜를 읽을 수 있는 행이 없거나 zip 이 아니면 throw', () => {
    expect(() => parseOnsGroceries(buildAveragePriceXlsx([]))).toThrow(/INDEX_DATE/);
    expect(() => parseOnsGroceries(Buffer.from('<html>not a spreadsheet</html>'))).toThrow(/zip/i);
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

  it('SOURCE_FOOD: ONS 영국 전체 평균 + 정적 추정치로 남는 항목 표기, 구 출처명 둘 다 legacyNames', () => {
    expect(SOURCE_FOOD).toEqual({
      category: 'food',
      name: 'ONS Shopping Prices Comparison Tool (영국 전체 평균 · 쌀·라면·외식·카페는 정적 추정치)',
      url: 'https://www.ons.gov.uk/economy/inflationandpriceindices/articles/shoppingpricescomparisontool/2023-05-03',
      legacyNames: [LEGACY_FOOD_NAME, SOURCE_FOOD_STATIC.name],
    });
  });

  it('SOURCE_FOOD_STATIC: ONS 값을 받은 적이 없을 때의 이름 — ONS 를 출처로 적지 않음', () => {
    expect(SOURCE_FOOD_STATIC).toEqual({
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
    // PIPR 세 요청 + 품목 평균가 한 요청뿐 — 퇴역한 api.ons.gov.uk 는 부르지 않는다.
    const requested = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(requested).toEqual([PIPR_LANDING_URL, PIPR_EDITION_URL, PIPR_FILE_URL, AVERAGE_PRICE_URL]);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent).toEqual({ share: 1105, studio: 1700, oneBed: 1774, twoBed: 2251 });
    const rentSources = saved.sources.filter((s: { category: string }) => s.category === 'rent');
    expect(rentSources.map((s: { name: string }) => s.name)).toEqual([SOURCE_RENT.name]);
  }, 30000);

  it.each([
    ['PR #100 이전 이름', [LEGACY_FOOD_NAME]],
    ['정적 추정치 이름', [SOURCE_FOOD_STATIC.name]],
    ['두 이름이 모두 있음', [LEGACY_FOOD_NAME, SOURCE_FOOD_STATIC.name]],
  ])('ONS 평균가: 6개 품목 갱신, 쌀·라면·외식·카페 유지, 식품 출처는 새 이름 하나 (기존: %s)', async (_label, names) => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    const foodSources = names.map((name) => ({ category: 'food', name, url: 'https://example.gov.uk/', accessedAt: '2026-05-03' }));
    fs.writeFileSync(cityPath, JSON.stringify({ ...LONDON_DATA, sources: [LONDON_DATA.sources[0], ...foodSources] }));
    fetchSpy.mockImplementation(mockOnsFetch());

    const result = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    const changed = result.changes.filter((c: RefreshChange) => c.field.startsWith('food.')).map((c: RefreshChange) => c.field);
    expect(changed.sort()).toEqual(Object.keys(ONS_GROCERIES).map((f) => `food.groceries.${f}`).sort());
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.food).toEqual(LONDON_FOOD_ONS);
    expect(saved.sources.filter((s: { category: string }) => s.category === 'food')).toEqual([
      { category: 'food', name: SOURCE_FOOD.name, url: SOURCE_FOOD.url, accessedAt: expect.any(String) },
    ]);
  }, 30000);

  it('월세 조회가 실패해도 식재료는 갱신하고 월세 값·출처는 그대로', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    fs.writeFileSync(cityPath, JSON.stringify(LONDON_DATA));
    fetchSpy.mockImplementation(mockOnsFetch(null));

    const result = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([{ cityId: 'london', reason: expect.stringContaining('ONS rent fetch failed') }]);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent).toEqual(LONDON_DATA.rent);
    expect(saved.food).toEqual(LONDON_FOOD_ONS);
    expect(saved.sources.map((s: { name: string }) => s.name)).toEqual([LEGACY_RENT_NAME, SOURCE_FOOD.name]);
  }, 30000);

  // 한 번 받은 ONS 값은 정적 추정치로 되돌리지 않고, 출처도 ONS 이름·접속일을 유지한다.
  it('식재료 조회가 실패해도 월세는 갱신하고, 앞서 받은 ONS 식재료 값·출처는 그대로', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    const foodSource = { category: 'food', name: SOURCE_FOOD.name, url: SOURCE_FOOD.url, accessedAt: '2026-12-01' };
    fs.writeFileSync(
      cityPath,
      JSON.stringify({ ...LONDON_DATA, food: LONDON_FOOD_ONS, sources: [LONDON_DATA.sources[0], foodSource] }),
    );
    fetchSpy.mockImplementation(mockOnsFetch(buildPiprXlsx(), null));

    const result = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([{ cityId: 'london', reason: expect.stringContaining('ONS grocery price fetch failed') }]);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent.oneBed).toBe(1774);
    expect(saved.food).toEqual(LONDON_FOOD_ONS);
    expect(saved.sources.filter((s: { category: string }) => s.category === 'food')).toEqual([foodSource]);
  }, 30000);

  it('품목 하나의 용량이 바뀌면 그 품목만 기존 값 유지 + warnings, 나머지는 갱신', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    fs.writeFileSync(cityPath, JSON.stringify(LONDON_DATA));
    const xlsx = buildAveragePriceXlsx(withLatestRow('Bread - sliced white', { size: '400 g' }));
    fetchSpy.mockImplementation(mockOnsFetch(buildPiprXlsx(), xlsx));

    const result = await refreshUkOns({ cities: ['london'], now: NOW });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([{ cityId: 'london', reason: expect.stringMatching(/bread.*400 g.*800 g/) }]);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.food.groceries).toEqual({ ...LONDON_FOOD_ONS.groceries, bread: 1.4 });
  }, 30000);

  it('월세만 바뀌면 식품 출처의 accessedAt 은 그대로 (식품 값이 바뀌지 않았다)', async () => {
    const cityPath = path.join(testDir, 'cities', 'london.json');
    const foodSource = { category: 'food', name: SOURCE_FOOD.name, url: SOURCE_FOOD.url, accessedAt: '2026-05-03' };
    fs.writeFileSync(
      cityPath,
      JSON.stringify({ ...LONDON_DATA, food: LONDON_FOOD_ONS, sources: [LONDON_DATA.sources[0], foodSource] }),
    );
    fetchSpy.mockImplementation(mockOnsFetch());

    await refreshUkOns({ cities: ['london'], now: NOW });

    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent.oneBed).toBe(1774);
    expect(saved.sources.filter((s: { category: string }) => s.category === 'food')).toEqual([foodSource]);
  }, 30000);

  // ADR-070 — 값 변동만 보면 이름 이전이 일어나지 않는다. ONS 값을 한 번도 받지 못했으면 정적 추정치 이름으로
  // 이전하고 (ADR-093), PIPR 값을 받지 못했으므로 월세 출처는 건드리지 않는다.
  it('조회 전부 실패 + 구 식품 출처명 잔존: 정적 추정치 이름으로 이전하고 재실행은 no-op', async () => {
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
      { category: 'food', name: SOURCE_FOOD_STATIC.name, url: SOURCE_FOOD_STATIC.url, accessedAt: expect.any(String) },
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

  it.each([
    ['2027-01 (3개월, 한도 안)', '2027-01-15T00:00:00Z', true],
    ['2027-02 (4개월, 한도 초과)', '2027-02-01T00:00:00Z', false],
  ])(`최신 월 2026-10 · 조회 %s: ${AVERAGE_PRICE_MAX_LAG_MONTHS}개월 넘게 뒤처지면 식재료 미갱신 + warnings`, async (_label, now, updated) => {
    fs.writeFileSync(path.join(testDir, 'cities', 'london.json'), JSON.stringify(LONDON_DATA));
    fetchSpy.mockImplementation(mockOnsFetch());

    const result = await refreshUkOns({ dryRun: true, cities: ['london'], now: new Date(now) });

    expect(result.errors).toEqual([]);
    expect(result.changes.filter((c: RefreshChange) => c.field.startsWith('food.'))).toHaveLength(updated ? 6 : 0);
    const staleWarning = (result.warnings ?? []).some((w: { reason: string }) =>
      /average prices latest month 2026-10 is 4 months old/.test(w.reason),
    );
    expect(staleWarning).toBe(!updated);
  }, 30000);

  it('알 수 없는 도시: errors에 추가', async () => {
    const result = await refreshUkOns({ dryRun: true, useStatic: true, cities: ['unknown-city'] });

    expect(result.errors.some((e: RefreshError) => e.cityId === 'unknown-city')).toBe(true);
  }, 30000);

  // ADR-079 — 조회 실패가 exit 1 을 내지 않는다. 실패는 warnings 로 드러나고 errors 는 빈다.
  // 404 (client error, no retry) 로 모킹 — 네트워크 에러는 실 타이머 backoff 를 기다린다.
  it('ONS fetch 실패: 월세·식재료 warnings 1건씩 + errors 비어 있음', async () => {
    fetchSpy.mockImplementation(async () => new Response('not found', { status: 404 }));

    const result = await refreshUkOns({ dryRun: true, cities: ['london'] });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      { cityId: 'london', reason: expect.stringContaining('ONS rent fetch failed') },
      { cityId: 'london', reason: expect.stringContaining('ONS grocery price fetch failed') },
    ]);
  }, 30000);

  it.each([
    ['조회 실패', { useStatic: false }],
    ['useStatic', { useStatic: true }],
  ])('%s: 기존 월세를 null 로, 기존 식재료를 정적 추정치로 덮어쓰지 않는다', async (_label, opts) => {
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
    expect(result.cities).toContain('london'); // 외식 정적 추정치 변동으로 실제 쓰기 경로를 탄다
    expect(result.changes.some((c: RefreshChange) => c.field.startsWith('rent.'))).toBe(false);
    const saved = JSON.parse(fs.readFileSync(cityPath, 'utf8'));
    expect(saved.rent).toEqual(rent);
    expect(saved.food.groceries).toMatchObject({ milk1L: 9, eggs12: 3.2, chicken1kg: 5.5, bread: 1.3 });
  }, 30000);
});
