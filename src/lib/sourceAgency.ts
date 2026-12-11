/**
 * 출처 → 짧은 기관 이름 (ADR-102). 식비 상세의 출처 띠 전용.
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

/** 호스트(또는 그 상위 도메인) → 기관. 새 식비 출처가 생기면 여기에 한 줄 더한다. */
const AGENCY_BY_HOST: Record<string, { ko: string; en: string }> = {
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
};

/**
 * 기관을 못 찾았을 때의 짧은 이름 — 긴 출처 문자열을 그대로 내지 않는다.
 * "Adapted from " 머리말을 떼고, 괄호·쉼표·" + " 앞까지만 남긴다.
 */
function shortenSourceName(name: string): string {
  const trimmed = name.replace(/^Adapted from\s+/i, '');
  return (trimmed.split(/\s*\(|,|\s\+\s/)[0] ?? trimmed).trim();
}

/** 출처 한 건의 기관. 표에 없으면 `{ ko: 줄인 출처 이름, en: null }`. */
export function resolveSourceAgency(source: Pick<CitySource, 'name' | 'url'>): SourceAgency {
  // RN 의 URL 은 hostname 을 구현하지 않아 (호출 시 throw) 정규식으로 호스트만 뽑는다.
  const host = /^https?:\/\/([^/:?#]+)/i.exec(source.url)?.[1]?.toLowerCase();
  if (host !== undefined) {
    for (const [domain, agency] of Object.entries(AGENCY_BY_HOST)) {
      if (host === domain || host.endsWith(`.${domain}`)) return agency;
    }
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
