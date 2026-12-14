/**
 * docs/TESTING.md §9.3.4 — 조사 은/는 (ADR-103).
 */

import { CATEGORY_LABEL } from '../categoryMeta';
import { InvariantError } from '../errors';
import { objectParticle, topicParticle } from '../josa';

describe('topicParticle', () => {
  it.each([
    ['월세', '는'],
    ['식비', '는'],
    ['교통', '은'],
    ['학비', '는'],
    ['세금', '은'],
    ['비자/정착', '은'],
  ])('카테고리 라벨 %s → %s', (label, particle) => {
    expect(topicParticle(label)).toBe(particle);
  });

  it('6개 카테고리 라벨을 모두 덮는다', () => {
    for (const label of Object.values(CATEGORY_LABEL)) {
      expect(['은', '는']).toContain(topicParticle(label));
    }
  });

  it.each([
    ['받침 있음 — 밴쿠버 합계', '합계', '는'],
    ['받침 있음 — 서울', '서울', '은'],
    ['받침 없음 — 도쿄', '도쿄', '는'],
    ['받침 없음 — 파리', '파리', '는'],
    ['받침 있음 — 암스테르담', '암스테르담', '은'],
    ['받침 있음 (ㄹ) — 몬트리올', '몬트리올', '은'],
  ])('%s', (_label, word, particle) => {
    expect(topicParticle(word)).toBe(particle);
  });

  it.each([
    ['빈 문자열', ''],
    ['영문', 'rent'],
    ['숫자', '2026'],
    ['한글 뒤 영문', '월세 rent'],
    ['자모 (음절 아님)', 'ㄱ'],
    ['이모지', '월세🏠'],
  ])('한글 음절로 끝나지 않으면 throw — %s', (_label, word) => {
    expect(() => topicParticle(word)).toThrow(InvariantError);
  });
});

describe('objectParticle — 을/를', () => {
  it.each([
    ['받침 있음 — 교통', '교통', '을'],
    ['받침 없음 — 식비', '식비', '를'],
    ['받침 없음 — 월세', '월세', '를'],
    ['가운뎃점으로 이은 말은 마지막 글자로 — 월세·식비·교통', '월세·식비·교통', '을'],
  ])('%s', (_label, word, particle) => {
    expect(objectParticle(word)).toBe(particle);
  });

  it('한글 음절로 끝나지 않으면 throw', () => {
    expect(() => objectParticle('')).toThrow(InvariantError);
    expect(() => objectParticle('rent')).toThrow(InvariantError);
  });
});
