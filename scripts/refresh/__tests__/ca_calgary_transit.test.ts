/**
 * ca_calgary_transit.mjs 테스트.
 * TESTING.md §9-A.4 인벤토리 (ADR-116).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshCaCalgaryTransit, {
  parseFareHtml,
  STATIC_FARES,
  SOURCE,
  TAXI_SOURCE,
} from '../ca_calgary_transit.mjs';
import type { RefreshChange } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-ca-calgary-transit-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-ca-calgary-transit-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

/** 요금 칸 — 굵은 지금 요금 + (있으면) 기울임 예고 문구. 실제 페이지와 같은 꼴. */
function cell(label: string, current: string, notice: string | null = null): string {
  return `<td class="text-center">
    <span class="table-label">${label}: </span>
    <p><b>${current}</b></p>${notice ? `<p><span><i>(${notice})</i></span></p>` : ''}
  </td>`;
}

/** 표 하나. 첫 칸은 행 이름(굵은 글씨 + 나이 설명), 나머지는 요금 칸. */
function table(caption: string, headers: string[], rows: Array<{ name: string; ages: string; cells: string[] }>): string {
  return `<table class="cui bordered striped heading-large normal-view">
    <caption>${caption}</caption>
    <thead><tr><th scope="col"></th>${headers.map((h) => `<th class='text-left' scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows
      .map((r) => `<tr><td><p><b>${r.name}</b></p><p>${r.ages}</p></td>${r.cells.join('')}</tr>`)
      .join('')}</tbody>
  </table>`;
}

const CASH_HEADER = 'Cash Fares (One time use, valid for 90 min) 2026 rates';
const TICKETS_HEADER = 'Tickets (Cash fares bought in books of 10) 2026 rates';
const DAY_HEADER = 'Day Pass (Valid until the end of service that day)';
const MONTHLY_HEADER = 'Monthly Pass (Valid for 1 calendar month)';

// calgarytransit.com/fares---passes.html (2026-12-23) 구조를 본뜬 픽스처. 칸마다 2026 요금이 굵은 글씨, 2027-01-01
// 인상 요금이 기울임 글씨로 함께 있다. Youth·Children 행, 회수권·Day Pass 칸, "Special" 표(저소득·경로)는 읽지 않는다.
// 예고 문구 `null` = 그 칸에 예고 문구가 없다 (인상 뒤 페이지).
function buildFareHtml({
  adultCash = '$4.00',
  adultCashNotice = '$4.15 effective Jan 1, 2027',
  adultMonthly = '$126.00',
  adultMonthlyNotice = '$131.00 effective Jan 1, 2027',
  cashHeader = CASH_HEADER,
}: {
  adultCash?: string;
  adultCashNotice?: string | null;
  adultMonthly?: string;
  adultMonthlyNotice?: string | null;
  cashHeader?: string;
} = {}): string {
  const fares = table('Fares', [cashHeader, TICKETS_HEADER], [
    {
      name: 'Adult',
      ages: 'Ages 18 and older',
      cells: [cell(cashHeader, adultCash, adultCashNotice), cell(TICKETS_HEADER, '$40.00', '$41.50 effective Jan 1, 2027')],
    },
    {
      name: 'Youth',
      ages: 'Ages 13-17 *',
      cells: [cell(cashHeader, '$2.65', '$2.75 effective Jan 1, 2027'), cell(TICKETS_HEADER, '$26.50', '$27.50 effective Jan 1, 2027')],
    },
    { name: 'Children', ages: 'Ages 12 and under', cells: [cell(cashHeader, 'Free'), cell(TICKETS_HEADER, 'Free')] },
  ]);
  const passes = table('Passes', [DAY_HEADER, MONTHLY_HEADER], [
    {
      name: 'Adult',
      ages: 'Ages 18 and older',
      cells: [cell(DAY_HEADER, '$12.65', '$13.50 effective Jan 1, 2027'), cell(MONTHLY_HEADER, adultMonthly, adultMonthlyNotice)],
    },
    {
      name: 'Youth',
      ages: 'Ages 13-17&nbsp;',
      cells: [cell(DAY_HEADER, '$9.25', '$9.60 effective Jan 1, 2027'), cell(MONTHLY_HEADER, '$92.00', '$96.00 effective Sept 2027')],
    },
  ]);
  const special = table('Special', [''], [
    { name: 'Weekend Group Day Pass', ages: 'Only available on Saturdays and Sundays.', cells: [cell('', '$18.00', '$18.50 effective Jan 1, 2027')] },
    { name: 'Regular Seniors Annual Transit Pass', ages: 'Ages 65 and older.', cells: [cell('', '$169.00', '$176.00 effective Jan 1, 2027')] },
  ]);
  return `<html><body><h1>Fares &amp; passes</h1>${fares}${passes}${special}</body></html>`;
}

describe('parseFareHtml', () => {
  it('지금 요금: Adult 1회 4.00·월 정기권 126.00 — 기울임 예고 금액(4.15·131)은 읽지 않는다', () => {
    expect(parseFareHtml(buildFareHtml())).toEqual({ singleRide: 4, monthlyPass: 126 });
  });

  it('인상 뒤 페이지 (예고 문구 없음): 새 굵은 금액 4.15·131.00 을 읽는다', () => {
    const html = buildFareHtml({
      adultCash: '$4.15',
      adultCashNotice: null,
      adultMonthly: '$131.00',
      adultMonthlyNotice: null,
      cashHeader: 'Cash Fares (One time use, valid for 120 min) 2027 rates',
    });
    expect(parseFareHtml(html)).toEqual({ singleRide: 4.15, monthlyPass: 131 });
  });

  it('예고 문구가 기울임 글씨가 아니어도 괄호 안 "effective" 금액은 읽지 않는다', () => {
    const html = buildFareHtml().replace('<p><span><i>($4.15 effective Jan 1, 2027)</i></span></p>', '<p>($4.15 effective Jan 1, 2027)</p>');
    expect(parseFareHtml(html)).toEqual({ singleRide: 4, monthlyPass: 126 });
  });

  it('Youth·회수권·Day Pass·Special 표 금액으로 대신하지 않는다 — Adult 행이 없으면 값을 정하지 않는다', () => {
    const html = buildFareHtml().replace(/<b>Adult<\/b>/g, '<b>Adults</b>');
    expect(parseFareHtml(html)).toEqual({});
  });

  it('표 제목·열 머리말이 다르면 읽지 않는다', () => {
    expect(parseFareHtml(buildFareHtml().replace('<caption>Fares</caption>', '<caption>Fares 2027</caption>'))).toEqual({
      monthlyPass: 126,
    });
    expect(parseFareHtml(buildFareHtml({ cashHeader: 'Single fare' }))).toEqual({ monthlyPass: 126 });
  });

  it('칸에 금액이 둘 이상 남으면(예고 문구 꼴이 바뀜) 그 값은 정하지 않는다', () => {
    const html = buildFareHtml().replace('<p><span><i>($4.15 effective Jan 1, 2027)</i></span></p>', '<p>Jan 1, 2027: $4.15</p>');
    expect(parseFareHtml(html)).toEqual({ monthlyPass: 126 });
  });

  it('같은 칸이 서로 다른 금액으로 두 번 나오면 읽지 않고, 같은 금액이면 읽는다', () => {
    expect(parseFareHtml(buildFareHtml() + buildFareHtml({ adultCash: '$4.15', adultMonthly: '$131.00' }))).toEqual({});
    expect(parseFareHtml(buildFareHtml() + buildFareHtml())).toEqual({ singleRide: 4, monthlyPass: 126 });
  });

  it('금액을 못 읽는 칸·범위 밖 금액이면 그 값은 정하지 않는다', () => {
    expect(parseFareHtml(buildFareHtml({ adultCash: 'Free', adultMonthly: '$1,260.00' }))).toEqual({});
    expect(parseFareHtml(buildFareHtml({ adultCash: '$0.50', adultMonthly: '$12.65' }))).toEqual({});
  });

  it('주석 처리된 표는 읽지 않는다', () => {
    const commented = `<!-- ${table('Fares', [CASH_HEADER], [{ name: 'Adult', ages: '', cells: [cell(CASH_HEADER, '$3.80')] }])} -->`;
    expect(parseFareHtml(commented + buildFareHtml())).toEqual({ singleRide: 4, monthlyPass: 126 });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseFareHtml('')).toEqual({});
  });
});

describe('constants', () => {
  it('정적 값: 2026 요금 1회 4.00·월 126.00, 택시 4.50 (첫 120m 최대 규정요금)', () => {
    expect(STATIC_FARES).toEqual({ singleRide: 4, monthlyPass: 126, taxiBase: 4.5 });
  });

  it('출처: Calgary Transit 요금 페이지 + 택시 근거(시 미터 요금 안내, 접속일 고정)', () => {
    expect(SOURCE).toEqual({
      category: 'transport',
      name: 'Calgary Transit',
      url: 'https://www.calgarytransit.com/fares---passes.html',
    });
    expect(TAXI_SOURCE).toEqual({
      category: 'transport',
      name: 'City of Calgary 택시 미터 요금 안내 — 첫 120m 최대 규정요금',
      url: 'https://www.calgary.ca/taxis-ride-share/meter-rates.html',
      accessedAt: '2026-12-23',
    });
  });
});

describe('refresh (integration)', () => {
  let fetchSpy: jest.SpyInstance;

  // fetchWithRetry 의 setTimeout backoff 가 fake timers 에서 hang — real timers 사용 (ca_ttc 동일 패턴).
  beforeEach(() => {
    jest.useRealTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('useStatic=true: 정적 데이터 사용, fetch 안 함', async () => {
    const result = await refreshCaCalgaryTransit({ dryRun: true, useStatic: true });

    expect(result.source).toBe('ca_calgary_transit');
    expect(result.cities).toEqual(['calgary']);
    expect(result.changes.length).toBe(3);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('정상 HTML 응답: 페이지에서 읽은 값으로 갱신, warnings 없음', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => buildFareHtml() });

    const result = await refreshCaCalgaryTransit({ dryRun: true });

    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField).toEqual({ 'transport.singleRide': 4, 'transport.monthlyPass': 126, 'transport.taxiBase': 4.5 });
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe('https://www.calgarytransit.com/fares---passes.html');
  }, 30000);

  it('인상 뒤 페이지: 새 요금으로 갱신 (기존 2026 값 대비 changes)', async () => {
    await refreshCaCalgaryTransit({ useStatic: true });
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        buildFareHtml({ adultCash: '$4.15', adultCashNotice: null, adultMonthly: '$131.00', adultMonthlyNotice: null }),
    });

    const result = await refreshCaCalgaryTransit({ dryRun: true });

    expect(result.warnings).toEqual([]);
    expect(result.changes).toEqual([
      expect.objectContaining({ field: 'transport.singleRide', oldValue: 4, newValue: 4.15 }),
      expect.objectContaining({ field: 'transport.monthlyPass', oldValue: 126, newValue: 131 }),
    ]);
  }, 30000);

  it('한 필드만 못 읽으면 그 필드는 정적 값 + warnings, errors 는 비어 있음', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => buildFareHtml({ adultMonthly: 'Sold out' }) });

    const result = await refreshCaCalgaryTransit({ dryRun: true });

    expect((result.warnings ?? []).map((w: { reason: string }) => w.reason)).toEqual([
      'Calgary Transit fare parse failed (singleRide=4, monthlyPass=none), using static fallback',
    ]);
    expect(result.errors).toEqual([]);
    const byField = Object.fromEntries(result.changes.map((c: RefreshChange) => [c.field, c.newValue]));
    expect(byField['transport.monthlyPass']).toBe(STATIC_FARES.monthlyPass);
  }, 30000);

  it('fetch 실패: 정적 fallback + warnings (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshCaCalgaryTransit({ dryRun: true });

    expect((result.warnings ?? [])[0]?.reason).toContain('Calgary Transit fare fetch failed, using static fallback');
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBe(3);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshCaCalgaryTransit({ dryRun: true, useStatic: true });

    expect(fs.existsSync(path.join(testDir, 'cities', 'calgary.json'))).toBe(false);
  }, 30000);

  it('쓰기: 새 도시 파일 + 교통 출처 2개 (요금 페이지는 실행 날짜, 택시 근거는 고정 접속일)', async () => {
    const result = await refreshCaCalgaryTransit({ useStatic: true });

    expect(result.cities).toEqual(['calgary']);
    const written = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'calgary.json'), 'utf-8'));
    const today = new Date().toISOString().slice(0, 10);
    expect(written).toMatchObject({ id: 'calgary', name: { ko: '캘거리', en: 'Calgary' }, country: 'CA', currency: 'CAD', region: 'na' });
    expect(written.transport).toEqual({ singleRide: 4, monthlyPass: 126, taxiBase: 4.5 });
    expect(written.sources).toEqual([
      { ...SOURCE, accessedAt: today },
      { ...TAXI_SOURCE },
    ]);
  }, 30000);

  it('값이 그대로면 쓰지 않는다 (changes 0, cities 빈 배열)', async () => {
    await refreshCaCalgaryTransit({ useStatic: true });

    const result = await refreshCaCalgaryTransit({ useStatic: true });

    expect(result.changes).toEqual([]);
    expect(result.cities).toEqual([]);
  }, 30000);
});
