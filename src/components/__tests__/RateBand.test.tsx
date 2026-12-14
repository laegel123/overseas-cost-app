/**
 * docs/TESTING.md §9.20.0d — 환율 띠 공용 부품 (ADR-103).
 */

import { render, screen, within } from '@testing-library/react-native';

import { RateBand, type RateBandProps } from '../RateBand';

const defaultProps: RateBandProps = {
  currencies: ['CAD'],
  fx: { CAD: 962.4, JPY: 9.4, VND: 0.053 },
  lastSync: '2026-11-08T00:00:00.000Z',
  testID: 'rate',
};

function renderBand(overrides: Partial<RateBandProps> = {}) {
  return render(<RateBand {...defaultProps} {...overrides} />);
}

/** 중첩 Text 를 쪼개지 않고 한 줄로 읽는다 (`1 CAD = ` + `962원`). */
function allText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map((child) => allText(child)).join('');
  if (node !== null && typeof node === 'object') {
    return allText((node as { children?: unknown }).children);
  }
  return '';
}

describe('RateBand', () => {
  it('통화 1개 — "환율" 태그 + `1 CAD = 962원` + 오른쪽 "11월 8일 기준"', () => {
    renderBand();
    const band = screen.getByTestId('rate');
    expect(within(band).getByText('환율')).toBeTruthy();
    expect(allText(screen.toJSON())).toContain('1 CAD = 962원');
    expect(screen.getByTestId('rate-date').props.children).toBe('11월 8일 기준');
  });

  it('원화 금액만 굵게 — 색에만 의존하지 않는 강조', () => {
    renderBand();
    expect(within(screen.getByTestId('rate')).getByText('962원').props.className).toContain(
      'font-manrope-bold',
    );
  });

  it('통화 2개 — 줄을 나눠 호출부가 넘긴 순서대로 (도시끼리 모드)', () => {
    renderBand({ currencies: ['CAD', 'JPY'] });
    expect(screen.getByTestId('rate-CAD')).toBeTruthy();
    expect(screen.getByTestId('rate-JPY')).toBeTruthy();
    const text = allText(screen.toJSON());
    expect(text).toContain('1 CAD = 962원');
    expect(text).toContain('1 JPY = 9원');
    expect(text.indexOf('CAD')).toBeLessThan(text.indexOf('JPY'));
  });

  it('1원 미만 통화 → 기준 단위를 키운다 (`1,000 VND = 53원`)', () => {
    renderBand({ currencies: ['VND'] });
    expect(allText(screen.toJSON())).toContain('1,000 VND = 53원');
    expect(within(screen.getByTestId('rate')).getByText('53원')).toBeTruthy();
  });

  it('환율 결측 → `1 XXX = ?원` (삼키지 않고 가시화)', () => {
    renderBand({ currencies: ['XXX'] });
    expect(allText(screen.toJSON())).toContain('1 XXX = ?원');
  });

  it('lastSync 없음 → "기준일 ?"', () => {
    renderBand({ lastSync: null });
    expect(screen.getByTestId('rate-date').props.children).toBe('기준일 ?');
  });

  it('통화 0개 → 띠와 날짜만 (환율 줄 없음)', () => {
    renderBand({ currencies: [] });
    expect(screen.getByTestId('rate')).toBeTruthy();
    expect(screen.queryAllByTestId(/^rate-[A-Z]{3}$/)).toHaveLength(0);
    expect(screen.getByTestId('rate-date')).toBeTruthy();
  });

  it('testID 생략 → 하위 testID 도 없다', () => {
    render(<RateBand currencies={['CAD']} fx={defaultProps.fx} lastSync={null} />);
    expect(screen.queryByTestId('rate')).toBeNull();
    expect(screen.queryByTestId('rate-CAD')).toBeNull();
    expect(screen.getByText('기준일 ?')).toBeTruthy();
  });
});
