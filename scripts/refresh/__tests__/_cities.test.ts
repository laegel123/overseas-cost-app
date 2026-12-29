/**
 * _cities.mjs 테스트.
 * TESTING.md §9-A.1 인벤토리 (visas/universities CITY_CONFIGS 단일 출처).
 */

import { OVERSEAS_CITY_CONFIGS } from '../_cities.mjs';
import { CITY_CONFIGS as VISA_CITY_CONFIGS } from '../visas.mjs';
import { CITY_CONFIGS as UNI_CITY_CONFIGS } from '../universities.mjs';

describe('OVERSEAS_CITY_CONFIGS', () => {
  it('27개 도시 (서울 제외 — v1.0 의 20개 + 댈러스·오스틴 ADR-111 + 시카고 ADR-113 + 캘거리·애틀랜타 ADR-116 + 워싱턴 DC·샌디에이고 ADR-120) 포함', () => {
    expect(Object.keys(OVERSEAS_CITY_CONFIGS)).toHaveLength(27);
  });

  it('워싱턴 DC·샌디에이고: 미국·달러·북미, 한글 이름 "워싱턴 DC" 는 워싱턴주(시애틀)와 구분한다 (ADR-120)', () => {
    expect(OVERSEAS_CITY_CONFIGS.dc).toEqual({
      id: 'dc',
      name: { ko: '워싱턴 DC', en: 'Washington, D.C.' },
      country: 'US',
      currency: 'USD',
      region: 'na',
    });
    expect(OVERSEAS_CITY_CONFIGS.sandiego).toEqual({
      id: 'sandiego',
      name: { ko: '샌디에이고', en: 'San Diego' },
      country: 'US',
      currency: 'USD',
      region: 'na',
    });
  });

  it('캘거리: 캐나다·캐나다 달러·북미, 애틀랜타: 미국·달러·북미 (ADR-116)', () => {
    expect(OVERSEAS_CITY_CONFIGS.calgary).toEqual({
      id: 'calgary',
      name: { ko: '캘거리', en: 'Calgary' },
      country: 'CA',
      currency: 'CAD',
      region: 'na',
    });
    expect(OVERSEAS_CITY_CONFIGS.atlanta).toEqual({
      id: 'atlanta',
      name: { ko: '애틀랜타', en: 'Atlanta' },
      country: 'US',
      currency: 'USD',
      region: 'na',
    });
  });

  it('시카고: 미국·달러·북미 (ADR-113)', () => {
    expect(OVERSEAS_CITY_CONFIGS.chicago).toEqual({
      id: 'chicago',
      name: { ko: '시카고', en: 'Chicago' },
      country: 'US',
      currency: 'USD',
      region: 'na',
    });
  });

  it('댈러스·오스틴: 미국·달러·북미, 한글 이름은 외교부 표기 "댈러스" (ADR-111)', () => {
    expect(OVERSEAS_CITY_CONFIGS.dallas).toEqual({
      id: 'dallas',
      name: { ko: '댈러스', en: 'Dallas' },
      country: 'US',
      currency: 'USD',
      region: 'na',
    });
    expect(OVERSEAS_CITY_CONFIGS.austin).toEqual({
      id: 'austin',
      name: { ko: '오스틴', en: 'Austin' },
      country: 'US',
      currency: 'USD',
      region: 'na',
    });
  });

  it('각 도시에 id / name / country / currency / region 필수 필드', () => {
    for (const [cityId, config] of Object.entries(OVERSEAS_CITY_CONFIGS)) {
      expect(config.id).toBe(cityId);
      expect(config.name.ko).toBeTruthy();
      expect(config.name.en).toBeTruthy();
      expect(config.country).toBeTruthy();
      expect(config.currency).toBeTruthy();
      expect(['na', 'eu', 'asia', 'oceania', 'me']).toContain(config.region);
    }
  });

  it('서울(seoul) 은 포함되지 않음 — 본 모듈은 해외 도시 전용 (서울은 비교 baseline)', () => {
    expect(OVERSEAS_CITY_CONFIGS).not.toHaveProperty('seoul');
  });

  // 회귀 차단 — visas / universities 가 본 모듈을 재사용함을 보장. 하나만 직접 정의하고
  // 다른 한쪽이 동기화 누락하는 과거 패턴 회귀 차단.
  it('visas.mjs 의 CITY_CONFIGS 와 동일 reference (단일 출처)', () => {
    expect(VISA_CITY_CONFIGS).toBe(OVERSEAS_CITY_CONFIGS);
  });

  it('universities.mjs 의 CITY_CONFIGS 와 동일 reference (단일 출처)', () => {
    expect(UNI_CITY_CONFIGS).toBe(OVERSEAS_CITY_CONFIGS);
  });
});
