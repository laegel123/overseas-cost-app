/**
 * 출처 → 짧은 기관 이름 (ADR-102 → ADR-103). 상세 화면 출처 띠(`SourceBand`) 전용.
 *
 * 도시 JSON 의 `sources[].name` 은 라이선스 표기·표 번호·추정치 안내까지 담은 긴
 * 문자열이다 ("Adapted from Statistics Canada, Table 18-10-0245-01 (…)"). 띠에는
 * 기관 이름만 한 줄로 낸다. 전체 표기는 출처 화면(`/sources/[cityId]`)이 그대로
 * 보여주므로 여기서 줄여도 표기 의무는 남는다.
 *
 * 데이터는 자동 갱신 전용이라 (ADR-032) JSON 에 한글 이름 필드를 더하지 않고, 출처
 * **URL 의 호스트**로 기관을 찾는다 — `name` 문구는 fetcher 가 바뀔 때마다 달라지지만
 * 기관 도메인은 그대로다.
 */

import type { CitySource } from '@/types/city';

export type SourceAgency = {
  /** 짧은 한글 기관 이름 — 굵게. */
  ko: string;
  /** 영문 기관 이름 — 옆에 옅게. `null` = 대응하는 기관을 못 찾아 `ko` 만 낸다. */
  en: string | null;
};

/**
 * 호스트(또는 그 상위 도메인) → 기관. 새 출처가 생기면 여기에 한 줄 더한다.
 *
 * **학비 출처(대학 도메인)는 넣지 않는다** (ADR-103). 한 출처가 학교 2~3곳을 묶어
 * 가리키는데(데이터 이름 "UBC · SFU · BCIT 공식 국제학생 학비 페이지") URL 은 그중 한 곳뿐이라,
 * 호스트로 찾으면 한 학교만 출처인 것처럼 보인다. 학비는 아래 `shortenSourceName`
 * 경로로 나온다.
 *
 * 표에 쓰는 순서는 뜻이 없다 — 겹치는 도메인은 **가장 구체적인(긴) 일치**가 이긴다
 * (`gov.uk` 와 `ons.gov.uk`·`tfl.gov.uk`).
 */
const AGENCY_BY_HOST: Record<string, { ko: string; en: string }> = {
  // 식비·월세 — 통계 기관
  'statcan.gc.ca': { ko: '캐나다 통계청', en: 'Statistics Canada' },
  'bls.gov': { ko: '미국 노동통계국', en: 'Bureau of Labor Statistics' },
  'ons.gov.uk': { ko: '영국 통계청', en: 'Office for National Statistics' },
  'destatis.de': { ko: '독일 연방통계청', en: 'Destatis' },
  'insee.fr': { ko: '프랑스 통계청', en: 'INSEE' },
  'cbs.nl': { ko: '네덜란드 통계청', en: 'Statistics Netherlands' },
  'e-stat.go.jp': { ko: '일본 총무성 통계국', en: 'Statistics Bureau of Japan' },
  'singstat.gov.sg': { ko: '싱가포르 통계청', en: 'SingStat' },
  'gso.gov.vn': { ko: '베트남 통계총국', en: 'General Statistics Office' },
  'abs.gov.au': { ko: '호주 통계청', en: 'Australian Bureau of Statistics' },
  'fcsc.gov.ae': { ko: 'UAE 연방경쟁력통계센터', en: 'FCSC' },
  'price.go.kr': { ko: '한국소비자원', en: 'Korea Consumer Agency' },
  'kosis.kr': { ko: '통계청', en: 'KOSIS' },
  'census.gov': { ko: '미국 인구조사국', en: 'US Census Bureau' },
  'huduser.gov': { ko: '미국 주택도시개발부', en: 'HUD' },
  'molit.go.kr': { ko: '국토교통부', en: 'MOLIT' },
  'dsc.gov.ae': { ko: '두바이 통계센터', en: 'Dubai Statistics Centre' },
  // 교통 — 교통공사·교통청.
  // `tokyometro.jp`(도쿄·오사카)·`transportnsw.info`(시드니·멜버른)는 두 도시가 같은
  // 출처 URL 을 쓴다 (ADR-032 — 데이터는 손대지 않는다). 출처 레코드가 실제로 두 기관을
  // 묶어 가리키므로 이름도 두 기관을 함께 적는다 — 도시 id 로 갈라 한 기관만 내지 않는다
  // (어느 값이 어느 기관에서 왔는지는 데이터에 없다).
  'translink.ca': { ko: '트랜스링크', en: 'TransLink' },
  'ttc.ca': { ko: '토론토 교통공사', en: 'TTC' },
  'artm.quebec': { ko: '몬트리올 광역교통청', en: 'ARTM' },
  'calgarytransit.com': { ko: '캘거리 교통공사', en: 'Calgary Transit' },
  // 캘거리 택시 기본요금의 근거 문서 (시 택시 미터 요금 안내 — 최대 규정요금, ADR-116).
  'calgary.ca': { ko: '캘거리시', en: 'City of Calgary' },
  'mta.info': { ko: '뉴욕 교통공사', en: 'MTA' },
  'metro.net': { ko: 'LA 메트로', en: 'LA Metro' },
  'sfmta.com': { ko: '샌프란시스코 교통국', en: 'SFMTA' },
  'kingcounty.gov': { ko: '킹카운티 메트로', en: 'King County Metro' },
  'mbta.com': { ko: '보스턴 교통공사', en: 'MBTA' },
  'dart.org': { ko: '댈러스 교통공사', en: 'DART' },
  'capmetro.org': { ko: '오스틴 교통공사', en: 'CapMetro' },
  // 오스틴 택시 기본요금의 근거 문서 (시 요금 비교표 — 2018 자율화 이전 자료, ADR-111).
  'austintexas.gov': { ko: '오스틴시', en: 'City of Austin' },
  'transitchicago.com': { ko: '시카고 교통공사', en: 'CTA' },
  // 시카고 택시 기본요금의 근거 문서 (시 BACP 택시 요금 안내 — 시 조례 값, ADR-113·ADR-119).
  'chicago.gov': { ko: '시카고시', en: 'City of Chicago' },
  'itsmarta.com': { ko: '애틀랜타 교통공사', en: 'MARTA' },
  // 애틀랜타 택시 기본요금의 근거 문서 (시의회 요금 인상 안내 — 원문 미확인 추정치, ADR-116).
  'atlantaga.gov': { ko: '애틀랜타시', en: 'City of Atlanta' },
  'wmata.com': { ko: '워싱턴 교통공사', en: 'WMATA' },
  // 워싱턴 DC 택시 기본요금의 근거 문서 (DC 차량영업국 DFHV 요금 안내, ADR-120).
  'dc.gov': { ko: '워싱턴 DC 정부', en: 'DC Government' },
  // 샌디에이고 택시 기본요금도 MTS 가 정한다 (2026 최대 요금 공청회 공고 PDF, ADR-120).
  'sdmts.com': { ko: '샌디에이고 교통공사', en: 'MTS' },
  'tfl.gov.uk': { ko: '런던 교통공사', en: 'Transport for London' },
  'bvg.de': { ko: '베를린 교통공사', en: 'BVG' },
  'mvv-muenchen.de': { ko: '뮌헨 교통연합', en: 'MVV' },
  'ratp.fr': { ko: '파리 교통공사', en: 'RATP' },
  'gvb.nl': { ko: '암스테르담 교통공사', en: 'GVB' },
  'tokyometro.jp': { ko: '도쿄메트로 · 오사카메트로', en: 'Tokyo Metro · Osaka Metro' },
  'lta.gov.sg': { ko: '싱가포르 육상교통청', en: 'LTA' },
  'hochiminhcity.gov.vn': { ko: '호치민시', en: 'Ho Chi Minh City' },
  'transportnsw.info': { ko: 'NSW 교통국 · 빅토리아 PTV', en: 'Transport for NSW · PTV' },
  'rta.ae': { ko: '두바이 도로교통청', en: 'RTA' },
  'seoulmetro.co.kr': { ko: '서울교통공사', en: 'Seoul Metro' },
  // 비자 — 이민·외교 당국
  'canada.ca': { ko: '캐나다 이민부', en: 'IRCC' },
  'travel.state.gov': { ko: '미국 국무부', en: 'US Department of State' },
  'gov.uk': { ko: '영국 정부', en: 'GOV.UK' },
  'bamf.de': { ko: '독일 연방이주난민청', en: 'BAMF' },
  'france-visas.gouv.fr': { ko: '프랑스 비자청', en: 'France-Visas' },
  'ind.nl': { ko: '네덜란드 이민귀화청', en: 'IND' },
  'mofa.go.jp': { ko: '일본 외무성', en: 'MOFA' },
  'ica.gov.sg': { ko: '싱가포르 이민검문청', en: 'ICA' },
  'immigration.gov.vn': { ko: '베트남 출입국관리국', en: 'Vietnam Immigration' },
  'immi.homeaffairs.gov.au': { ko: '호주 내무부', en: 'Department of Home Affairs' },
  'u.ae': { ko: 'UAE 정부 포털', en: 'u.ae' },
};

/**
 * 기관을 못 찾았을 때의 짧은 이름 — 긴 출처 문자열을 그대로 내지 않는다.
 * "Adapted from " 머리말을 떼고, 괄호·쉼표·" + " 앞까지만 남긴다. 학비 출처의 꼬리말
 * " 공식 국제학생 학비 페이지" 도 뗀다 — 띠에는 학교 이름만 낸다("UBC · SFU · BCIT",
 * ADR-103). 데이터의 이름은 그대로다 (ADR-032) — 전체 표기는 출처 화면에 있다.
 */
function shortenSourceName(name: string): string {
  const trimmed = name.replace(/^Adapted from\s+/i, '');
  return (trimmed.split(/\s*\(|,|\s\+\s/)[0] ?? trimmed)
    .replace(/\s+공식 국제학생 학비 페이지$/, '')
    .trim();
}

/**
 * 출처 한 건의 기관. 표에 없으면 `{ ko: 줄인 출처 이름, en: null }`.
 *
 * 여러 도메인이 겹쳐 맞으면 **가장 구체적인(긴) 일치**가 이긴다 — `www.ons.gov.uk` 는
 * `gov.uk`(영국 정부)가 아니라 `ons.gov.uk`(영국 통계청)다. 표 순서에 기대지 않는다.
 */
export function resolveSourceAgency(source: Pick<CitySource, 'name' | 'url'>): SourceAgency {
  // RN 의 URL 은 hostname 을 구현하지 않아 (호출 시 throw) 정규식으로 호스트만 뽑는다.
  const host = /^https?:\/\/([^/:?#]+)/i.exec(source.url)?.[1]?.toLowerCase();
  if (host !== undefined) {
    let best: { domain: string; agency: { ko: string; en: string } } | undefined;
    for (const [domain, agency] of Object.entries(AGENCY_BY_HOST)) {
      if (host !== domain && !host.endsWith(`.${domain}`)) continue;
      if (best === undefined || domain.length > best.domain.length) best = { domain, agency };
    }
    if (best !== undefined) return best.agency;
  }
  return { ko: shortenSourceName(source.name), en: null };
}

/** 출처 목록 → 기관 목록. 같은 기관은 한 번만 (첫 등장 순서 유지). */
export function resolveSourceAgencies(
  sources: readonly Pick<CitySource, 'name' | 'url'>[],
): SourceAgency[] {
  const seen = new Set<string>();
  const agencies: SourceAgency[] = [];
  for (const source of sources) {
    const agency = resolveSourceAgency(source);
    if (seen.has(agency.ko)) continue;
    seen.add(agency.ko);
    agencies.push(agency);
  }
  return agencies;
}
