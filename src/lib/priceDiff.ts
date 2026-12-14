/**
 * 가격 차이 표기 — 식비 상세 화면 (ADR-102).
 *
 * 기준 도시(왼쪽) 대비 대상 도시 가격이 몇 % 비싼지/싼지를 한 규칙으로 판정한다.
 * 화면·컴포넌트는 여기서 만든 `kind`·`label` 을 그리기만 한다.
 *
 *   - 반올림한 차이가 ±5% 안 → `'same'`, "비슷"
 *   - 비쌈 → `'up'`, "+66%". 배수가 2배 이상(`isHot`)이면 "2.1배"
 *   - 쌈 → `'down'`, "−46%" (U+2212)
 *
 * 판정은 **화면에 보이는 반올림 값** 기준이다 (`isHot` 과 같은 원칙) — "+5%" 인데
 * 색이 주황인 식의 표시·판정 불일치를 만들지 않는다.
 */

import { InvalidNumberError } from './errors';
import { isHot } from './format';

/** 반올림한 차이의 절대값이 이 값 이하면 "비슷". */
export const DIFF_SIMILAR_PCT = 5;

/**
 * 막대 한쪽 끝이 뜻하는 차이의 최솟값 (ADR-103). 화면의 차이가 모두 작으면(예: −13%)
 * 막대가 끝까지 차지 않게 한다 — 작은 차이가 큰 차이처럼 보이지 않도록.
 */
export const BAR_MIN_SCALE_PCT = 50;

/**
 * 막대 한쪽 끝이 뜻하는 차이의 최댓값 (ADR-103). +100%(2배)를 넘는 항목은 막대를 끝까지
 * 채우고 숫자("2.1배"·"2.9배")로 구분한다 — 한 항목이 크게 튀어도 나머지 막대가
 * 눌리지 않도록.
 */
export const BAR_MAX_SCALE_PCT = 100;

export type DiffKind = 'up' | 'same' | 'down';

export type PriceDiff = {
  /** 차이 퍼센트 원본 (반올림 전) — `(대상 ÷ 기준 − 1) × 100`. 정렬·평균·막대 길이에 쓴다. */
  pct: number;
  kind: DiffKind;
  /** 표시 문자열 — "+66%" / "−46%" / "비슷" / "2.1배". */
  label: string;
};

/**
 * 차이 퍼센트(원본) → 판정 + 표시 문자열.
 *
 * @throws InvalidNumberError `pct` 가 유한하지 않거나 −100 이하(대상 가격 ≤ 0)일 때.
 */
function diffFromPct(pct: number): PriceDiff {
  if (!Number.isFinite(pct) || pct <= -100) {
    throw new InvalidNumberError(`invalid price diff — ${String(pct)}`);
  }
  // 절대값을 반올림한다 — Math.round(-26.5) 는 -26 이라 ±가 비대칭이 된다.
  const rounded = Math.round(Math.abs(pct));
  if (rounded <= DIFF_SIMILAR_PCT) {
    return { pct, kind: 'same', label: '비슷' };
  }
  if (pct < 0) {
    return { pct, kind: 'down', label: `−${rounded}%` };
  }
  const mult = 1 + pct / 100;
  if (isHot(mult)) {
    return { pct, kind: 'up', label: `${(Math.round(mult * 10) / 10).toFixed(1)}배` };
  }
  return { pct, kind: 'up', label: `+${rounded}%` };
}

/**
 * 두 가격(KRW)의 차이.
 *
 * @throws InvalidNumberError 가격이 유한한 양수가 아닐 때 (도시 스키마가 양수를
 *   보장한다 — 여기 도달하면 호출부 버그라 0 으로 꾸미지 않는다).
 */
export function priceDiff(baseVal: number, cityVal: number): PriceDiff {
  if (!Number.isFinite(baseVal) || !Number.isFinite(cityVal) || baseVal <= 0 || cityVal <= 0) {
    throw new InvalidNumberError(
      `priceDiff: prices must be positive — base=${String(baseVal)}, city=${String(cityVal)}`,
    );
  }
  return diffFromPct((cityVal / baseVal - 1) * 100);
}

export type PriceDiffItem<T> = T & {
  /** `null` = 한쪽 값이 결측이라 비교할 수 없음 (ADR-089 — 도시끼리 모드). */
  diff: PriceDiff | null;
};

export type PriceDiffSummary<T> = {
  /** 차이가 큰 순서 (비싼 것부터). 비교할 수 없는 항목은 원래 순서대로 맨 뒤. */
  items: PriceDiffItem<T>[];
  /** 항목별 차이 퍼센트의 평균. 비교할 수 있는 항목이 없으면 `null`. */
  average: PriceDiff | null;
  counts: Record<DiffKind, number>;
  /** 가장 비싼 항목 — `'up'` 인 항목이 하나도 없으면 `null`. */
  mostExpensive: (T & { diff: PriceDiff }) | null;
  /** 가장 싼 항목 — `'down'` 인 항목이 하나도 없으면 `null`. */
  cheapest: (T & { diff: PriceDiff }) | null;
  /** 차이 절대값의 최댓값. */
  maxAbsPct: number;
  /**
   * 막대 한쪽 끝이 뜻하는 차이 — `maxAbsPct` 를 [`BAR_MIN_SCALE_PCT`, `BAR_MAX_SCALE_PCT`]
   * 로 자른 값. 막대 길이는 `|pct| ÷ barScalePct` 를 1 로 자른 값(`DiffBar` 가 자른다).
   */
  barScalePct: number;
};

/**
 * 항목 목록 → 정렬 + 요약. 한쪽이라도 `null` 인 항목은 평균·개수·최댓값에서 뺀다
 * (결측을 0 으로 더하면 평균이 거짓이 된다 — ADR-089).
 */
export function summarizePriceDiffs<
  T extends { baseVal: number | null; cityVal: number | null },
>(rows: readonly T[]): PriceDiffSummary<T> {
  const compared: (T & { diff: PriceDiff })[] = [];
  const missing: PriceDiffItem<T>[] = [];
  for (const row of rows) {
    if (row.baseVal === null || row.cityVal === null) {
      missing.push({ ...row, diff: null });
    } else {
      compared.push({ ...row, diff: priceDiff(row.baseVal, row.cityVal) });
    }
  }
  // Array.prototype.sort 는 안정 정렬 — 차이가 같으면 입력 순서를 유지한다.
  compared.sort((a, b) => b.diff.pct - a.diff.pct);

  const counts: Record<DiffKind, number> = { up: 0, same: 0, down: 0 };
  let sum = 0;
  let maxAbsPct = 0;
  for (const item of compared) {
    counts[item.diff.kind] += 1;
    sum += item.diff.pct;
    maxAbsPct = Math.max(maxAbsPct, Math.abs(item.diff.pct));
  }

  const first = compared[0];
  const last = compared[compared.length - 1];
  return {
    items: [...compared, ...missing],
    average: compared.length === 0 ? null : diffFromPct(sum / compared.length),
    counts,
    mostExpensive: first !== undefined && first.diff.kind === 'up' ? first : null,
    cheapest: last !== undefined && last.diff.kind === 'down' ? last : null,
    maxAbsPct,
    barScalePct: Math.min(Math.max(maxAbsPct, BAR_MIN_SCALE_PCT), BAR_MAX_SCALE_PCT),
  };
}
