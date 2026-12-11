/**
 * docs/TESTING.md §9.3.3 — 출처 → 짧은 기관 이름 (ADR-102).
 */

import seedJson from '../../../data/seed/all.json';
import { resolveSourceAgencies, resolveSourceAgency } from '../sourceAgency';

describe('resolveSourceAgency', () => {
  it('URL 호스트로 기관을 찾는다 — 긴 출처 문자열은 쓰지 않는다', () => {
    expect(
      resolveSourceAgency({
        name: 'Adapted from Statistics Canada, Table 18-10-0245-01 (주 평균 소매가 · 라면·외식·카페는 정적 추정치)',
        url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501',
      }),
    ).toEqual({ ko: '캐나다 통계청', en: 'Statistics Canada' });
  });

  it('하위 도메인·대문자·포트·http 도 같은 기관', () => {
    const expected = { ko: '미국 노동통계국', en: 'Bureau of Labor Statistics' };
    expect(resolveSourceAgency({ name: 'x', url: 'https://www.bls.gov/cpi/' })).toEqual(expected);
    expect(resolveSourceAgency({ name: 'x', url: 'http://API.BLS.GOV:443/v2' })).toEqual(expected);
    expect(resolveSourceAgency({ name: 'x', url: 'https://bls.gov' })).toEqual(expected);
  });

  it('도메인 끝이 우연히 같은 다른 호스트는 대응하지 않는다', () => {
    expect(resolveSourceAgency({ name: 'Fake', url: 'https://notbls.gov/' })).toEqual({
      ko: 'Fake',
      en: null,
    });
  });

  describe('표에 없는 출처 → 줄인 이름만 (en=null), 긴 문자열 그대로 내지 않음', () => {
    it.each([
      ['Adapted from Some Agency, Table 1 (설명)', 'Some Agency'],
      ['Some Agency CPI + static estimates', 'Some Agency CPI'],
      ['Some Agency (도시 단위 데이터 부재)', 'Some Agency'],
      ['Some Agency', 'Some Agency'],
    ])('%s → %s', (name, ko) => {
      expect(resolveSourceAgency({ name, url: 'https://example.org/data' })).toEqual({
        ko,
        en: null,
      });
    });

    it('URL 이 http(s) 가 아니어도 throw 하지 않는다', () => {
      expect(resolveSourceAgency({ name: 'Some Agency', url: 'not a url' })).toEqual({
        ko: 'Some Agency',
        en: null,
      });
    });
  });
});

describe('resolveSourceAgencies', () => {
  it('같은 기관은 한 번만, 첫 등장 순서 유지', () => {
    expect(
      resolveSourceAgencies([
        { name: '한국소비자원 참가격', url: 'https://www.price.go.kr/' },
        { name: '통계청 KOSIS 소비자물가지수', url: 'https://kosis.kr/' },
        { name: '참가격 (다른 표)', url: 'https://www.price.go.kr/other' },
      ]),
    ).toEqual([
      { ko: '한국소비자원', en: 'Korea Consumer Agency' },
      { ko: '통계청', en: 'KOSIS' },
    ]);
  });

  it('빈 목록 → 빈 목록', () => {
    expect(resolveSourceAgencies([])).toEqual([]);
  });
});

describe('실데이터 — 21개 도시의 식비 출처는 모두 표에 있다', () => {
  const EXPECTED: Record<string, string[]> = {
    seoul: ['한국소비자원', '통계청'],
    vancouver: ['캐나다 통계청'],
    toronto: ['캐나다 통계청'],
    montreal: ['캐나다 통계청'],
    nyc: ['미국 노동통계국'],
    la: ['미국 노동통계국'],
    sf: ['미국 노동통계국'],
    seattle: ['미국 노동통계국'],
    boston: ['미국 노동통계국'],
    london: ['영국 통계청'],
    berlin: ['독일 연방통계청'],
    munich: ['독일 연방통계청'],
    paris: ['프랑스 통계청'],
    amsterdam: ['네덜란드 통계청'],
    tokyo: ['일본 총무성 통계국'],
    osaka: ['일본 총무성 통계국'],
    singapore: ['싱가포르 통계청'],
    hochiminh: ['베트남 통계총국'],
    sydney: ['호주 통계청'],
    melbourne: ['호주 통계청'],
    dubai: ['UAE 연방경쟁력통계센터'],
  };

  const cities = Object.values(seedJson.cities);

  it('기대 표가 시드의 모든 도시를 덮는다', () => {
    expect(cities.map((c) => c.id).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(cities.map((c) => [c.id, c] as const))('%s', (id, city) => {
    const agencies = resolveSourceAgencies(city.sources.filter((s) => s.category === 'food'));
    expect(agencies.map((a) => a.ko)).toEqual(EXPECTED[id]);
    // 표에 있는 기관만 영문 이름을 갖는다 — null 이면 줄인-이름 fallback 으로 빠진 것.
    for (const agency of agencies) expect(agency.en).not.toBeNull();
  });
});
