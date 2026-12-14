/**
 * docs/TESTING.md §9.3.2 — 가격 차이 표기 규칙 (ADR-102).
 */

import { InvalidNumberError } from '../errors';
import { BAR_MAX_SCALE_PCT, BAR_MIN_SCALE_PCT, priceDiff, summarizePriceDiffs } from '../priceDiff';

describe('priceDiff', () => {
  describe('비슷 — 반올림한 차이가 ±5% 안', () => {
    it.each([
      [10_000, 10_000],
      [10_000, 10_500], // +5%
      [10_000, 10_549], // +5.49% → 5
      [10_000, 9_500], // −5%
      [10_000, 9_451], // −5.49% → −5
    ])('%d → %d = 비슷', (base, city) => {
      expect(priceDiff(base, city)).toMatchObject({ kind: 'same', label: '비슷' });
    });

    it('+5.51% 는 반올림 6 → 비쌈 "+6%"', () => {
      expect(priceDiff(10_000, 10_551)).toMatchObject({ kind: 'up', label: '+6%' });
    });

    it('−5.51% 는 반올림 −6 → 쌈 "−6%"', () => {
      expect(priceDiff(10_000, 9_449)).toMatchObject({ kind: 'down', label: '−6%' });
    });
  });

  describe('퍼센트 표기', () => {
    it('비쌈 → "+66%"', () => {
      expect(priceDiff(2_600, 4_328)).toMatchObject({ kind: 'up', label: '+66%' });
    });

    it('쌈 → "−46%" (U+2212, 하이픈 아님)', () => {
      const diff = priceDiff(8_000, 4_328);
      expect(diff).toMatchObject({ kind: 'down', label: '−46%' });
      expect(diff.label.charCodeAt(0)).toBe(0x2212);
    });

    it('pct 는 반올림 전 원본', () => {
      expect(priceDiff(3_000, 4_000).pct).toBeCloseTo(33.333, 2);
    });
  });

  describe('2배 이상 → "N.N배" (isHot 과 같은 표시값 기준)', () => {
    it('1.94배 → "+94%"', () => {
      expect(priceDiff(10_000, 19_400).label).toBe('+94%');
    });

    it('1.95배 → 반올림 2.0 → "2.0배"', () => {
      expect(priceDiff(10_000, 19_500).label).toBe('2.0배');
    });

    it('정확히 2배 → "2.0배"', () => {
      expect(priceDiff(10_000, 20_000)).toMatchObject({ kind: 'up', label: '2.0배' });
    });

    it('2.1배 → "2.1배"', () => {
      expect(priceDiff(10_000, 21_000).label).toBe('2.1배');
    });
  });

  describe('잘못된 입력 → throw (0 으로 꾸미지 않는다)', () => {
    it.each([
      [0, 100],
      [100, 0],
      [-1, 100],
      [NaN, 100],
      [100, Infinity],
    ])('priceDiff(%d, %d)', (base, city) => {
      expect(() => priceDiff(base, city)).toThrow(InvalidNumberError);
    });
  });
});

describe('summarizePriceDiffs', () => {
  // 시안(밴쿠버 식비)의 예시 값.
  const rows = [
    { key: 'restaurantMeal', baseVal: 10_000, cityVal: 21_000 }, // 2.1배 (+110)
    { key: 'cafe', baseVal: 5_900, cityVal: 5_770 }, // 비슷 (−2.2)
    { key: 'milk', baseVal: 3_200, cityVal: 3_126 }, // 비슷 (−2.3)
    { key: 'eggs', baseVal: 2_600, cityVal: 4_328 }, // +66
    { key: 'rice', baseVal: 2_750, cityVal: 3_654 }, // +33
    { key: 'chicken', baseVal: 12_000, cityVal: 14_000 }, // +17
    { key: 'bread', baseVal: 3_500, cityVal: 3_366 }, // 비슷 (−3.8)
    { key: 'onion', baseVal: 2_500, cityVal: 2_693 }, // +8
    { key: 'apple', baseVal: 8_000, cityVal: 4_328 }, // −46
    { key: 'ramen', baseVal: 900, cityVal: 1_443 }, // +60
  ];

  it('차이가 큰 순서(비싼 것부터)로 정렬', () => {
    expect(summarizePriceDiffs(rows).items.map((i) => i.key)).toEqual([
      'restaurantMeal',
      'eggs',
      'ramen',
      'rice',
      'chicken',
      'onion',
      'cafe',
      'milk',
      'bread',
      'apple',
    ]);
  });

  it('평균 = 항목별 차이 퍼센트의 평균 → "+24%"', () => {
    const { average } = summarizePriceDiffs(rows);
    expect(average).toMatchObject({ kind: 'up', label: '+24%' });
    expect(average?.pct).toBeCloseTo(24.0, 0);
  });

  it('비쌈·비슷·쌈 개수', () => {
    expect(summarizePriceDiffs(rows).counts).toEqual({ up: 6, same: 3, down: 1 });
  });

  it('가장 비싼 항목 · 가장 싼 항목', () => {
    const s = summarizePriceDiffs(rows);
    expect(s.mostExpensive).toMatchObject({ key: 'restaurantMeal', diff: { label: '2.1배' } });
    expect(s.cheapest).toMatchObject({ key: 'apple', diff: { label: '−46%' } });
  });

  it('maxAbsPct = 가장 큰 차이의 절대값 (막대 끝 기준)', () => {
    expect(summarizePriceDiffs(rows).maxAbsPct).toBeCloseTo(110, 5);
  });

  it('싼 쪽 차이가 더 크면 그 절대값이 maxAbsPct', () => {
    const s = summarizePriceDiffs([
      { key: 'a', baseVal: 100, cityVal: 110 },
      { key: 'b', baseVal: 100, cityVal: 40 },
    ]);
    expect(s.maxAbsPct).toBeCloseTo(60, 5);
  });

  it('barScalePct — 최대 차이가 50~100% 면 최대 차이 그대로 (그 항목이 끝에 닿는다)', () => {
    const s = summarizePriceDiffs([
      { key: 'a', baseVal: 100, cityVal: 166 },
      { key: 'b', baseVal: 100, cityVal: 40 },
    ]);
    expect(s.barScalePct).toBeCloseTo(66, 5);
  });

  it('barScalePct — 최대 차이가 100% 를 넘으면 100 (2배 넘는 항목은 끝까지, 숫자로 구분)', () => {
    expect(summarizePriceDiffs(rows).maxAbsPct).toBeCloseTo(110, 5);
    expect(summarizePriceDiffs(rows).barScalePct).toBe(BAR_MAX_SCALE_PCT);
    expect(BAR_MAX_SCALE_PCT).toBe(100);
  });

  it('barScalePct — 차이가 모두 작으면 50 (막대가 끝까지 차지 않는다)', () => {
    const s = summarizePriceDiffs([
      { key: 'a', baseVal: 100, cityVal: 87 },
      { key: 'b', baseVal: 100, cityVal: 90 },
    ]);
    expect(s.maxAbsPct).toBeCloseTo(13, 5);
    expect(s.barScalePct).toBe(BAR_MIN_SCALE_PCT);
    expect(BAR_MIN_SCALE_PCT).toBe(50);
  });

  it('barScalePct — 비교할 항목이 없어도 50 (0 으로 나누지 않는다)', () => {
    expect(summarizePriceDiffs([]).barScalePct).toBe(50);
  });

  it('비싼 항목이 없으면 mostExpensive=null, 싼 항목이 없으면 cheapest=null', () => {
    const allSame = summarizePriceDiffs([{ key: 'a', baseVal: 100, cityVal: 102 }]);
    expect(allSame.mostExpensive).toBeNull();
    expect(allSame.cheapest).toBeNull();
    expect(allSame.average).toMatchObject({ kind: 'same', label: '비슷' });
  });

  it('평균이 2배 이상이면 "N.N배"', () => {
    const s = summarizePriceDiffs([
      { key: 'a', baseVal: 100, cityVal: 300 },
      { key: 'b', baseVal: 100, cityVal: 200 },
    ]);
    expect(s.average?.label).toBe('2.5배');
  });

  it('한쪽 결측 항목 — diff=null, 맨 뒤, 평균·개수·최댓값에서 제외 (ADR-089)', () => {
    const s = summarizePriceDiffs([
      { key: 'missing', baseVal: 100, cityVal: null },
      { key: 'a', baseVal: 100, cityVal: 150 },
    ]);
    expect(s.items.map((i) => i.key)).toEqual(['a', 'missing']);
    expect(s.items[1]?.diff).toBeNull();
    expect(s.counts).toEqual({ up: 1, same: 0, down: 0 });
    expect(s.average?.label).toBe('+50%');
    expect(s.maxAbsPct).toBeCloseTo(50, 5);
  });

  it('비교할 수 있는 항목이 없으면 average=null', () => {
    const s = summarizePriceDiffs([{ key: 'a', baseVal: null, cityVal: 100 }]);
    expect(s.average).toBeNull();
    expect(s.maxAbsPct).toBe(0);
    expect(summarizePriceDiffs([]).average).toBeNull();
  });

  it('입력 배열을 바꾸지 않는다', () => {
    const input = [
      { key: 'a', baseVal: 100, cityVal: 90 },
      { key: 'b', baseVal: 100, cityVal: 190 },
    ];
    summarizePriceDiffs(input);
    expect(input.map((i) => i.key)).toEqual(['a', 'b']);
  });
});
