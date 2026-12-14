/**
 * 조사 선택 (ADR-103) — 요약 카드 첫 줄 "{도시} {카테고리}{은/는} {기준}보다".
 *
 * ADR-102 의 식비 요약 카드는 받침 없는 "식비" 전용으로 `는` 을 박아 두었다. 범위가
 * 상세 5개·비교 화면으로 넓어지면 "월세는 / 교통은 / 학비는 / 세금은 / 비자/정착은" 이
 * 섞이므로 라벨별 조사를 한 자리에서 정한다.
 */

import { InvariantError } from './errors';

/** 한글 음절 영역 (U+AC00–U+D7A3). 음절 = 초성 19 × 중성 21 × 종성 28 순서로 배열된다. */
const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const JONGSEONG_COUNT = 28;

/**
 * 마지막 글자의 받침 유무로 '은' / '는' 을 고른다.
 *
 * @throws InvariantError 마지막 글자가 한글 음절이 아니면 (조용히 기본값을 돌려주지
 *   않는다 — 영문·숫자로 끝나는 말은 조사 규칙이 다르고, 넘긴 쪽의 실수다)
 */
export function topicParticle(word: string): '은' | '는' {
  const code = word.length === 0 ? undefined : word.charCodeAt(word.length - 1);
  if (code === undefined || code < HANGUL_BASE || code > HANGUL_LAST) {
    throw new InvariantError(`한글 음절로 끝나지 않는 낱말 — "${word}"`);
  }
  return (code - HANGUL_BASE) % JONGSEONG_COUNT === 0 ? '는' : '은';
}

/**
 * 마지막 글자의 받침 유무로 '을' / '를' 을 고른다.
 *
 * @throws InvariantError 마지막 글자가 한글 음절이 아니면 (`topicParticle` 과 같은 규칙)
 */
export function objectParticle(word: string): '을' | '를' {
  return topicParticle(word) === '는' ? '를' : '을';
}
