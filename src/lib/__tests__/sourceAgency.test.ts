/**
 * docs/TESTING.md §9.3.3 — 출처 → 짧은 기관 이름 (ADR-102 → ADR-103).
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

  it('텍사스 교통 출처 — DART·CapMetro·오스틴시 택시 근거 문서 (ADR-111)', () => {
    expect(
      resolveSourceAgency({
        name: 'DART',
        url: 'https://www.dart.org/fare/general-fares-and-overview/fares/cost-calculator',
      }),
    ).toEqual({ ko: '댈러스 교통공사', en: 'DART' });
    expect(
      resolveSourceAgency({
        name: 'CapMetro',
        url: 'https://www.capmetro.org/fare/general-fares-overview/fares',
      }),
    ).toEqual({ ko: '오스틴 교통공사', en: 'CapMetro' });
    expect(
      resolveSourceAgency({
        name: 'City of Austin 택시 요금 비교표 — 2018년 요금 자율화 이전의 옛 시 자료 (추정치)',
        url: 'https://services.austintexas.gov/edims/document.cfm?id=134536',
      }),
    ).toEqual({ ko: '오스틴시', en: 'City of Austin' });
  });

  it('시카고 교통 출처 — CTA·시카고시 택시 근거 문서 (ADR-113)', () => {
    expect(resolveSourceAgency({ name: 'CTA', url: 'https://www.transitchicago.com/fares/' })).toEqual({
      ko: '시카고 교통공사',
      en: 'CTA',
    });
    expect(
      resolveSourceAgency({
        name: 'City of Chicago 택시 요금 안내 — 2026-07-01 시행 요금표 원문은 확인하지 못함 (추정치)',
        url: 'https://www.chicago.gov/city/en/depts/bacp/provdrs/vehic/svcs/ridesmartchicago.html',
      }),
    ).toEqual({ ko: '시카고시', en: 'City of Chicago' });
  });

  it('캘거리 교통 출처 — Calgary Transit·캘거리시 택시 근거 문서 (ADR-116)', () => {
    expect(
      resolveSourceAgency({ name: 'Calgary Transit', url: 'https://www.calgarytransit.com/fares---passes.html' }),
    ).toEqual({ ko: '캘거리 교통공사', en: 'Calgary Transit' });
    expect(
      resolveSourceAgency({
        name: 'City of Calgary 택시 미터 요금 안내 — 첫 120m 최대 규정요금',
        url: 'https://www.calgary.ca/taxis-ride-share/meter-rates.html',
      }),
    ).toEqual({ ko: '캘거리시', en: 'City of Calgary' });
  });

  it('애틀랜타 교통 출처 — MARTA·애틀랜타시(시의회) 택시 근거 문서 (ADR-116)', () => {
    expect(
      resolveSourceAgency({ name: 'MARTA', url: 'https://itsmarta.com/ride/how-to-pay/fares-and-transfers' }),
    ).toEqual({ ko: '애틀랜타 교통공사', en: 'MARTA' });
    expect(
      resolveSourceAgency({
        name: 'Atlanta City Council 택시 요금 인상 안내 (조례 23-O-1235, 2023-06) — 원문은 확인하지 못함 (추정치)',
        url: 'https://citycouncil.atlantaga.gov/Home/Components/News/News/3457/175',
      }),
    ).toEqual({ ko: '애틀랜타시', en: 'City of Atlanta' });
  });

  it('워싱턴 DC·샌디에이고 교통 출처 — WMATA·DC 차량영업국·MTS 택시 근거 문서 (ADR-120)', () => {
    expect(resolveSourceAgency({ name: 'WMATA', url: 'https://www.wmata.com/pay/pay-passes.html' })).toEqual({
      ko: '워싱턴 교통공사',
      en: 'WMATA',
    });
    expect(
      resolveSourceAgency({
        name: 'DC 차량영업국(DFHV) 택시 요금 안내 (2024-08-02 시행 요금)',
        url: 'https://dfhv.dc.gov/page/taxicab-fares',
      }),
    ).toEqual({ ko: '워싱턴 DC 정부', en: 'DC Government' });
    expect(resolveSourceAgency({ name: 'MTS', url: 'https://www.sdmts.com/fares/fare-chart' })).toEqual({
      ko: '샌디에이고 교통공사',
      en: 'MTS',
    });
    expect(
      resolveSourceAgency({
        name: 'MTS 2026 택시 최대 요금 공청회 공고 (일반 택시 flag drop)',
        url: 'https://www.sdmts.com/sites/default/files/2026-02/public-hearing-notice-2026-taxicab-maximum-rates-of-fare-2.pdf',
      }),
    ).toEqual({ ko: '샌디에이고 교통공사', en: 'MTS' });
  });

  it('도메인 끝이 우연히 같은 다른 호스트는 대응하지 않는다', () => {
    expect(resolveSourceAgency({ name: 'Fake', url: 'https://notbls.gov/' })).toEqual({
      ko: 'Fake',
      en: null,
    });
  });

  describe('겹치는 도메인 — 가장 구체적인(긴) 일치가 이긴다 (ADR-103)', () => {
    it.each([
      ['https://www.ons.gov.uk/economy/inflationandpriceindices', '영국 통계청'],
      ['https://tfl.gov.uk/fares/', '런던 교통공사'],
      ['https://www.gov.uk/government/publications/visa-regulations-revised-table', '영국 정부'],
    ])('%s → %s', (url, ko) => {
      expect(resolveSourceAgency({ name: 'x', url }).ko).toBe(ko);
    });

    it('표의 선언 순서에 기대지 않는다 — `gov.uk` 가 먼저 와도 결과가 같다', () => {
      // `AGENCY_BY_HOST` 는 `gov.uk` 를 `ons.gov.uk`·`tfl.gov.uk` 보다 뒤에 두지만,
      // 판정은 순서가 아니라 일치한 도메인의 길이로 한다.
      expect(resolveSourceAgency({ name: 'x', url: 'https://www.ons.gov.uk/' }).en).toBe(
        'Office for National Statistics',
      );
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

describe('실데이터 — 28개 도시의 식비 출처는 모두 표에 있다', () => {
  const EXPECTED: Record<string, string[]> = {
    seoul: ['한국소비자원', '통계청'],
    vancouver: ['캐나다 통계청'],
    toronto: ['캐나다 통계청'],
    montreal: ['캐나다 통계청'],
    calgary: ['캐나다 통계청'],
    nyc: ['미국 노동통계국'],
    la: ['미국 노동통계국'],
    sf: ['미국 노동통계국'],
    seattle: ['미국 노동통계국'],
    boston: ['미국 노동통계국'],
    dallas: ['미국 노동통계국'],
    austin: ['미국 노동통계국'],
    chicago: ['미국 노동통계국'],
    atlanta: ['미국 노동통계국'],
    dc: ['미국 노동통계국'],
    sandiego: ['미국 노동통계국'],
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

describe('실데이터 — 28개 도시의 월세·교통·비자 출처는 모두 표에 있다 (ADR-103)', () => {
  type Expected = { rent: string[]; transport: string[]; visa: string[] };

  // 서울 비자는 데이터에 출처가 없다 (한국 거주 기준 — 비자 비용이 0원, ADR-089).
  // 도쿄·오사카가 `tokyometro.jp`, 시드니·멜버른이 `transportnsw.info` 를 함께 쓰므로
  // 이름도 두 기관을 묶어 적는다 (ADR-103 — 도시 id 로 갈라 한 기관만 내지 않는다).
  const EXPECTED: Record<string, Expected> = {
    seoul: { rent: ['국토교통부'], transport: ['서울교통공사'], visa: [] },
    vancouver: { rent: ['캐나다 통계청'], transport: ['트랜스링크'], visa: ['캐나다 이민부'] },
    toronto: { rent: ['캐나다 통계청'], transport: ['토론토 교통공사'], visa: ['캐나다 이민부'] },
    montreal: {
      rent: ['캐나다 통계청'],
      transport: ['몬트리올 광역교통청'],
      visa: ['캐나다 이민부'],
    },
    // 캘거리 택시 기본요금은 시 택시 미터 요금 안내를 근거 문서로 따로 남긴다 (ADR-116).
    calgary: {
      rent: ['캐나다 통계청'],
      transport: ['캘거리 교통공사', '캘거리시'],
      visa: ['캐나다 이민부'],
    },
    nyc: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['뉴욕 교통공사'],
      visa: ['미국 국무부'],
    },
    la: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['LA 메트로'],
      visa: ['미국 국무부'],
    },
    sf: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['샌프란시스코 교통국'],
      visa: ['미국 국무부'],
    },
    seattle: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['킹카운티 메트로'],
      visa: ['미국 국무부'],
    },
    boston: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['보스턴 교통공사'],
      visa: ['미국 국무부'],
    },
    dallas: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['댈러스 교통공사'],
      visa: ['미국 국무부'],
    },
    // 오스틴 택시 기본요금은 시 요금 비교표(2018 자율화 이전 자료)를 따로 출처로 남긴다 (ADR-111).
    austin: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['오스틴 교통공사', '오스틴시'],
      visa: ['미국 국무부'],
    },
    // 시카고 택시 기본요금은 시 안내 페이지를 근거 문서(시 조례 값)로 따로 남긴다 (ADR-113·ADR-119).
    chicago: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['시카고 교통공사', '시카고시'],
      visa: ['미국 국무부'],
    },
    // 애틀랜타 택시 기본요금은 시의회 요금 인상 안내를 근거 문서(원문 미확인 추정치)로 따로 남긴다 (ADR-116).
    atlanta: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['애틀랜타 교통공사', '애틀랜타시'],
      visa: ['미국 국무부'],
    },
    // 워싱턴 DC 택시 기본요금은 DC 차량영업국(DFHV) 요금 안내를 근거 문서로 따로 남긴다 (ADR-120).
    dc: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['워싱턴 교통공사', '워싱턴 DC 정부'],
      visa: ['미국 국무부'],
    },
    // 샌디에이고 택시 기본요금 근거 문서도 MTS 것이라 기관은 하나로 묶인다 (ADR-120).
    sandiego: {
      rent: ['미국 주택도시개발부', '미국 인구조사국'],
      transport: ['샌디에이고 교통공사'],
      visa: ['미국 국무부'],
    },
    london: { rent: ['영국 통계청'], transport: ['런던 교통공사'], visa: ['영국 정부'] },
    berlin: {
      rent: ['독일 연방통계청'],
      transport: ['베를린 교통공사'],
      visa: ['독일 연방이주난민청'],
    },
    munich: {
      rent: ['독일 연방통계청'],
      transport: ['뮌헨 교통연합'],
      visa: ['독일 연방이주난민청'],
    },
    paris: { rent: ['프랑스 통계청'], transport: ['파리 교통공사'], visa: ['프랑스 비자청'] },
    amsterdam: {
      rent: ['네덜란드 통계청'],
      transport: ['암스테르담 교통공사'],
      visa: ['네덜란드 이민귀화청'],
    },
    tokyo: {
      rent: ['일본 총무성 통계국'],
      transport: ['도쿄메트로 · 오사카메트로'],
      visa: ['일본 외무성'],
    },
    osaka: {
      rent: ['일본 총무성 통계국'],
      transport: ['도쿄메트로 · 오사카메트로'],
      visa: ['일본 외무성'],
    },
    singapore: {
      rent: ['싱가포르 통계청'],
      transport: ['싱가포르 육상교통청'],
      visa: ['싱가포르 이민검문청'],
    },
    hochiminh: {
      rent: ['베트남 통계총국'],
      transport: ['호치민시'],
      visa: ['베트남 출입국관리국'],
    },
    sydney: {
      rent: ['호주 통계청'],
      transport: ['NSW 교통국 · 빅토리아 PTV'],
      visa: ['호주 내무부'],
    },
    melbourne: {
      rent: ['호주 통계청'],
      transport: ['NSW 교통국 · 빅토리아 PTV'],
      visa: ['호주 내무부'],
    },
    dubai: {
      rent: ['두바이 통계센터'],
      transport: ['두바이 도로교통청'],
      visa: ['UAE 정부 포털'],
    },
  };

  const cities = Object.values(seedJson.cities);

  it('기대 표가 시드의 모든 도시를 덮는다', () => {
    expect(cities.map((c) => c.id).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(cities.map((c) => [c.id, c] as const))('%s', (id, city) => {
    const expected = EXPECTED[id];
    expect(expected).toBeDefined();
    for (const category of ['rent', 'transport', 'visa'] as const) {
      const agencies = resolveSourceAgencies(city.sources.filter((s) => s.category === category));
      expect(agencies.map((a) => a.ko)).toEqual(expected?.[category]);
      // 표에 있는 기관만 영문 이름을 갖는다 — null 이면 줄인-이름 fallback 으로 빠진 것.
      for (const agency of agencies) expect(agency.en).not.toBeNull();
    }
  });
});

describe('실데이터 — 학비 출처는 표에 넣지 않는다 (ADR-103)', () => {
  // 한 출처가 학교 2~3곳을 묶어 가리키는데 URL 은 그중 한 곳뿐이라, 호스트로 찾으면
  // 한 학교만 출처인 것처럼 보인다. 줄인 이름 경로로 낸다.
  const tuitionSources = Object.values(seedJson.cities).flatMap((c) =>
    c.sources.filter((s) => s.category === 'tuition'),
  );

  it('학비 출처가 시드에 있다 (빈 배열을 통과시키지 않는다)', () => {
    expect(tuitionSources.length).toBeGreaterThan(0);
  });

  it.each(tuitionSources.map((s) => [s.url, s] as const))('%s', (_url, source) => {
    const agency = resolveSourceAgency(source);
    expect(agency.en).toBeNull();
    // 줄인 이름 — 괄호(라이선스·추정치 안내)가 남지 않는다.
    expect(agency.ko).not.toMatch(/[()]/);
    // 학교 이름만 — 꼬리말 "공식 국제학생 학비 페이지" 를 뗀다 (주인 결정: 짧은 기관 이름만).
    expect(agency.ko).not.toMatch(/페이지|공식/);
    expect(agency.ko.length).toBeGreaterThan(0);
  });
});
