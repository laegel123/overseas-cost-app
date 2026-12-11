import { render, screen, within } from '@testing-library/react-native';

import { DiffSummaryCard, type DiffSummaryCardProps } from '../DiffSummaryCard';

const defaultProps: DiffSummaryCardProps = {
  caption: '밴쿠버 식비는 서울보다',
  average: { kind: 'up', label: '+24%' },
  counts: { up: 6, same: 3, down: 1 },
  mostExpensive: { name: '식당 한 끼', label: '2.1배' },
  cheapest: { name: '사과 1kg', label: '−46%' },
  testID: 'card',
};

function renderCard(overrides: Partial<DiffSummaryCardProps> = {}) {
  return render(<DiffSummaryCard {...defaultProps} {...overrides} />);
}

describe('DiffSummaryCard', () => {
  it('문구 + 평균 렌더', () => {
    renderCard();
    expect(screen.getByText('밴쿠버 식비는 서울보다')).toBeTruthy();
    const average = screen.getByTestId('card-average');
    expect(within(average).getByText('평균')).toBeTruthy();
    expect(within(average).getByText('+24%')).toBeTruthy();
  });

  describe('평균 색 (navy 배경 위)', () => {
    it('비쌈 → orange', () => {
      renderCard();
      expect(screen.getByText('+24%').props.className).toContain('text-orange');
    });

    it('쌈 → teal-light', () => {
      renderCard({ average: { kind: 'down', label: '−12%' } });
      expect(screen.getByText('−12%').props.className).toContain('text-teal-light');
    });

    it('비슷 → white', () => {
      renderCard({ average: { kind: 'same', label: '비슷' } });
      const average = screen.getByTestId('card-average');
      expect(within(average).getByText('비슷').props.className).toContain('text-white');
    });

    it('average=null → "—"', () => {
      renderCard({ average: null });
      expect(within(screen.getByTestId('card-average')).getByText('—')).toBeTruthy();
    });
  });

  it('비쌈·비슷·쌈 개수 칩', () => {
    renderCard();
    expect(within(screen.getByTestId('card-chip-up')).getByText('비쌈 6')).toBeTruthy();
    expect(within(screen.getByTestId('card-chip-same')).getByText('비슷 3')).toBeTruthy();
    expect(within(screen.getByTestId('card-chip-down')).getByText('쌈 1')).toBeTruthy();
  });

  it('가장 비싼 항목 · 가장 싼 항목 한 줄씩', () => {
    renderCard();
    const top = screen.getByTestId('card-most-expensive');
    expect(within(top).getByText('가장 비싼 항목')).toBeTruthy();
    expect(within(top).getByText('식당 한 끼 2.1배')).toBeTruthy();
    const bottom = screen.getByTestId('card-cheapest');
    expect(within(bottom).getByText('가장 싼 항목')).toBeTruthy();
    expect(within(bottom).getByText('사과 1kg −46%')).toBeTruthy();
  });

  it('싼 항목이 없으면 그 줄만 없음', () => {
    renderCard({ cheapest: null });
    expect(screen.getByTestId('card-most-expensive')).toBeTruthy();
    expect(screen.queryByTestId('card-cheapest')).toBeNull();
  });

  it('둘 다 없으면 두 줄 모두 없음', () => {
    renderCard({ mostExpensive: null, cheapest: null });
    expect(screen.queryByTestId('card-most-expensive')).toBeNull();
    expect(screen.queryByTestId('card-cheapest')).toBeNull();
  });

  it('남색 카드 (bg-navy)', () => {
    renderCard();
    expect(screen.getByTestId('card').props.className).toContain('bg-navy');
  });
});
