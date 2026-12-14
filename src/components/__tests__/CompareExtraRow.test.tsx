import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { CompareExtraRow, type CompareExtraRowProps } from '../CompareExtraRow';

const single: CompareExtraRowProps = {
  category: 'tuition',
  label: '학비',
  unit: '1년',
  amounts: [{ city: '뉴욕', value: '86,145,312원' }],
  onPress: jest.fn(),
  testID: 'extra',
};

const pair: CompareExtraRowProps = {
  ...single,
  amounts: [
    { city: '밴쿠버', value: '41,488,680원' },
    { city: '두바이', value: '29,000,000원' },
  ],
};

type Node = ReturnType<typeof screen.getByText>;

/** 가장 가까운 host 조상 (글자를 감싼 열). */
function columnOf(node: Node): Node | null {
  let cur = node.parent;
  while (cur !== null && typeof cur.type !== 'string') cur = cur.parent;
  return cur;
}

/** 두 글자가 같은 열 안에 있는가 — 노드를 그대로 `toBe` 에 넣으면 실패 시 직렬화가 멈춘다. */
function sameColumn(a: Node, b: Node): boolean {
  return columnOf(a) === columnOf(b);
}

describe('CompareExtraRow — 비교 화면 "기타 알아보기" 줄 (ADR-108)', () => {
  describe('금액 1개 (서울 기준 모드)', () => {
    it('이름 + 금액 + 금액 아래 기간, 도시 이름은 적지 않는다', () => {
      render(<CompareExtraRow {...single} />);
      const row = screen.getByTestId('extra');
      expect(within(row).getByText('학비')).toBeTruthy();
      expect(screen.getByTestId('extra-amount').props.children).toBe('86,145,312원');
      expect(within(row).getByText('1년')).toBeTruthy();
      expect(within(row).queryByText('뉴욕')).toBeNull();
      // 기간은 금액과 같은 열(오른쪽)에 있다 — 이름 열에는 없다.
      expect(sameColumn(within(row).getByText('1년'), screen.getByTestId('extra-amount'))).toBe(true);
      expect(sameColumn(within(row).getByText('1년'), within(row).getByText('학비'))).toBe(false);
    });

    it('화면 읽기 라벨 = 이름, 기간, 도시 + 금액', () => {
      render(<CompareExtraRow {...single} />);
      expect(screen.getByTestId('extra').props.accessibilityLabel).toBe(
        '학비, 1년, 뉴욕 86,145,312원',
      );
    });
  });

  describe('금액 2개 (도시끼리 모드)', () => {
    it('줄마다 도시 이름 + 금액 (기준 → 대상 순), 기간은 이름 아래', () => {
      render(<CompareExtraRow {...pair} />);
      const row = screen.getByTestId('extra');
      expect(within(row).getByText('밴쿠버')).toBeTruthy();
      expect(within(row).getByText('두바이')).toBeTruthy();
      expect(screen.getByTestId('extra-amount-0').props.children).toBe('41,488,680원');
      expect(screen.getByTestId('extra-amount-1').props.children).toBe('29,000,000원');
      expect(within(row).getAllByText('1년')).toHaveLength(1);
      expect(sameColumn(within(row).getByText('1년'), within(row).getByText('학비'))).toBe(true);
    });

    it('좁은 화면 — 도시 이름이 줄고(`…`) 금액은 줄지 않는다', () => {
      render(
        <CompareExtraRow
          {...pair}
          amounts={[
            { city: '샌프란시스코', value: '86,145,312원' },
            { city: '로스앤젤레스', value: '71,000,000원' },
          ]}
        />,
      );
      const name = screen.getByText('샌프란시스코');
      expect(name.props.numberOfLines).toBe(1);
      expect(name.props.className).toContain('shrink');
      const amount = screen.getByTestId('extra-amount-0');
      expect(amount.props.numberOfLines).toBe(1);
      expect(amount.props.className).toContain('shrink-0');
      expect(amount.props.adjustsFontSizeToFit).toBeUndefined();
    });

    it('값이 없는 도시는 `—` (0원으로 쓰지 않는다), 화면 읽기에는 "값 없음"', () => {
      render(
        <CompareExtraRow
          {...pair}
          amounts={[
            { city: '밴쿠버', value: '41,488,680원' },
            { city: '도쿄', value: null },
          ]}
        />,
      );
      expect(screen.getByTestId('extra-amount-1').props.children).toBe('—');
      expect(screen.queryByText('0원')).toBeNull();
      expect(screen.getByTestId('extra').props.accessibilityLabel).toBe(
        '학비, 1년, 밴쿠버 41,488,680원, 도쿄 값 없음',
      );
    });
  });

  it('줄 전체가 버튼 하나 — 누르면 onPress, 막대·차이·스위치는 없다', () => {
    const onPress = jest.fn();
    render(<CompareExtraRow {...single} onPress={onPress} />);
    const row = screen.getByTestId('extra');
    expect(row.props.accessibilityRole).toBe('button');
    fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('extra-bar')).toBeNull();
    expect(screen.queryByTestId('extra-diff')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('마지막 줄이 아니면 아래 구분선, 마지막 줄이면 없음', () => {
    render(<CompareExtraRow {...single} />);
    expect(screen.getByTestId('extra').props.className).toContain('border-b');
    render(<CompareExtraRow {...single} isLast testID="last" />);
    expect(screen.getByTestId('last').props.className).not.toContain('border-b');
  });

  it('testID 미지정 시 금액 testID 도 없다 (두 모양 모두)', () => {
    const { testID: _a, ...singleRest } = single;
    const { testID: _b, ...pairRest } = pair;
    render(<CompareExtraRow {...singleRest} />);
    expect(screen.getByText('86,145,312원')).toBeTruthy();
    render(<CompareExtraRow {...pairRest} />);
    expect(screen.getByText('41,488,680원')).toBeTruthy();
    expect(screen.queryByTestId('extra-amount')).toBeNull();
    expect(screen.queryByTestId('extra-amount-0')).toBeNull();
  });
});
