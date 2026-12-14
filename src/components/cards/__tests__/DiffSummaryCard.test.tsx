import { render, screen, within } from '@testing-library/react-native';

import { DiffSummaryCard, type DiffSummaryCardProps } from '../DiffSummaryCard';

const defaultProps: DiffSummaryCardProps = {
  caption: '밴쿠버 식비는 서울보다',
  lead: '평균',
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

  it('금액 줄 (lines) 미지정 → 그리지 않는다 (식비·교통 — 단가 합계 없음)', () => {
    renderCard();
    expect(screen.queryByTestId('card-line-0')).toBeNull();
  });

  // ADR-103 — 월세 요약 카드: 한 형태만 말하므로 앞말("평균")·개수 칩이 없고
  // 큰 글자 아래 두 도시의 금액 줄이 붙는다.
  describe('한 항목만 말하는 카드 (월세)', () => {
    const pickProps: DiffSummaryCardProps = {
      caption: '밴쿠버 원룸·스튜디오 월세는 서울보다',
      average: { kind: 'up', label: '2.1배' },
      lines: [
        { label: '서울', value: '776,667원' },
        { label: '밴쿠버', value: '1,605,578원' },
      ],
      mostExpensive: null,
      cheapest: null,
      testID: 'card',
    };

    it('앞말 없음 — 큰 글자가 차이 하나뿐', () => {
      render(<DiffSummaryCard {...pickProps} />);
      const average = screen.getByTestId('card-average');
      expect(within(average).getByText('2.1배')).toBeTruthy();
      expect(within(average).queryByText('평균')).toBeNull();
    });

    it('금액 줄 2개 — 라벨 + 금액', () => {
      render(<DiffSummaryCard {...pickProps} />);
      const first = screen.getByTestId('card-line-0');
      expect(within(first).getByText('서울')).toBeTruthy();
      expect(within(first).getByText('776,667원')).toBeTruthy();
      const second = screen.getByTestId('card-line-1');
      expect(within(second).getByText('밴쿠버')).toBeTruthy();
      expect(within(second).getByText('1,605,578원')).toBeTruthy();
    });

    it('개수 칩 없음 (counts 미지정)', () => {
      render(<DiffSummaryCard {...pickProps} />);
      expect(screen.queryByTestId('card-chip-up')).toBeNull();
      expect(screen.queryByTestId('card-chip-same')).toBeNull();
      expect(screen.queryByTestId('card-chip-down')).toBeNull();
    });

    it('가장 비싼/싼 항목 줄 없음', () => {
      render(<DiffSummaryCard {...pickProps} />);
      expect(screen.queryByTestId('card-most-expensive')).toBeNull();
      expect(screen.queryByTestId('card-cheapest')).toBeNull();
    });

    it('비교 불가(average=null) → 큰 글자 `—` + 금액 줄은 그대로', () => {
      render(
        <DiffSummaryCard
          {...pickProps}
          average={null}
          lines={[
            { label: '밴쿠버', value: '—' },
            { label: '도쿄', value: '585,000원' },
          ]}
        />,
      );
      expect(within(screen.getByTestId('card-average')).getByText('—')).toBeTruthy();
      expect(within(screen.getByTestId('card-line-0')).getByText('—')).toBeTruthy();
    });

    it('testID 생략 → 금액 줄에도 testID 없음', () => {
      const { testID: _omit, ...noTestID } = pickProps;
      render(<DiffSummaryCard {...noTestID} />);
      expect(screen.queryByTestId('card-line-0')).toBeNull();
      expect(screen.getByText('776,667원')).toBeTruthy();
    });
  });

  // ADR-103 step 4 — 비교 화면 합계 카드의 맨 아래 한 줄 ("포함한 항목의 단가 합 · …").
  describe('맨 아래 한 줄 (footer)', () => {
    it('미지정 → 그 줄 없음 (상세 요약 카드 렌더 불변)', () => {
      render(<DiffSummaryCard {...defaultProps} />);
      expect(screen.queryByTestId('card-footer')).toBeNull();
    });

    it('지정 → 구분선 아래 한 줄', () => {
      render(
        <DiffSummaryCard {...defaultProps} footer="포함한 항목의 단가 합 · 월세·식비·교통" />,
      );
      const footer = screen.getByTestId('card-footer');
      expect(within(footer).getByText('포함한 항목의 단가 합 · 월세·식비·교통')).toBeTruthy();
      expect(footer.props.className).toContain('border-t');
    });

    it('testID 생략 → footer 줄에도 testID 없음', () => {
      const { testID: _omit, ...noTestID } = defaultProps;
      render(<DiffSummaryCard {...noTestID} footer="포함한 항목 없음" />);
      expect(screen.queryByTestId('card-footer')).toBeNull();
      expect(screen.getByText('포함한 항목 없음')).toBeTruthy();
    });
  });
});
