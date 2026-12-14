/**
 * AmountSummaryCard — 금액만 말하는 남색 요약 카드 (ADR-103 결정 7).
 *
 * `DiffSummaryCard` 와 겉모습은 같고 (배경·모서리·그림자·글자 크기) 차이·평균·개수 칩·
 * 극값 줄이 없다. 화면 배선은 §9.25.
 */

import { render, screen, within } from '@testing-library/react-native';

import {
  AmountSummaryCard,
  type AmountSummaryCardProps,
} from '../AmountSummaryCard';

const defaultProps: AmountSummaryCardProps = {
  caption: '밴쿠버 학비 · UBC',
  amount: '월 3,607,500원',
  note: '연 43,290,000원',
  testID: 'card',
};

function renderCard(overrides: Partial<AmountSummaryCardProps> = {}) {
  return render(<AmountSummaryCard {...defaultProps} {...overrides} />);
}

describe('AmountSummaryCard', () => {
  it('문구 · 큰 금액 · 작은 한 줄 렌더', () => {
    renderCard();
    const card = screen.getByTestId('card');
    expect(within(card).getByText('밴쿠버 학비 · UBC')).toBeTruthy();
    expect(screen.getByTestId('card-amount').props.children).toBe('월 3,607,500원');
    expect(screen.getByTestId('card-note').props.children).toBe('연 43,290,000원');
  });

  it('note 가 없으면 작은 줄을 그리지 않는다 (빈 줄·여백 없음)', () => {
    render(
      <AmountSummaryCard caption="밴쿠버 학비 · UBC" amount="1년 43,290,000원" testID="card" />,
    );
    expect(screen.queryByTestId('card-note')).toBeNull();
    expect(screen.getByTestId('card-amount').props.children).toBe('1년 43,290,000원');
  });

  it('살구색 카드 (DiffSummaryCard 와 같은 겉모습, ADR-106)', () => {
    renderCard();
    const card = screen.getByTestId('card');
    expect(card.props.className).toContain('bg-orange-soft');
    expect(card.props.className).toContain('rounded-hero');
  });

  it('큰 금액은 남색 글자 한 줄 — 길어도 잘리지 않고 줄어든다', () => {
    renderCard({ amount: '월 12,345,678원' });
    const amount = screen.getByTestId('card-amount');
    expect(amount.props.className).toContain('text-navy');
    expect(amount.props.numberOfLines).toBe(1);
    expect(amount.props.adjustsFontSizeToFit).toBe(true);
  });

  it('차이·평균·개수 칩·극값 줄이 없다 (금액만 말하는 카드)', () => {
    renderCard();
    const card = screen.getByTestId('card');
    expect(within(card).queryByText(/%/)).toBeNull();
    expect(within(card).queryByText('평균')).toBeNull();
    expect(screen.queryByTestId('card-chip-up')).toBeNull();
    expect(screen.queryByTestId('card-most-expensive')).toBeNull();
    expect(screen.queryByTestId('card-average')).toBeNull();
  });

  it('testID 미지정 → 하위 testID 없음', () => {
    const { testID: _drop, ...rest } = defaultProps;
    render(<AmountSummaryCard {...rest} />);
    expect(screen.queryByTestId('card-amount')).toBeNull();
    expect(screen.getByText('월 3,607,500원')).toBeTruthy();
  });
});
