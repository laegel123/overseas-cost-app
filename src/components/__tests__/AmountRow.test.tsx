/**
 * AmountRow — 금액 크기 목록의 한 줄 (ADR-103 결정 7).
 *
 * 비교가 없는 막대라 기준선·부호·퍼센트가 없고 주황·파랑도 쓰지 않는다. 화면 배선
 * (학비·세금의 서울 기준 상세) 은 §9.25.
 */

import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { AmountRow, type AmountRowProps } from '../AmountRow';

const defaultProps: AmountRowProps = {
  name: 'UBC',
  amount: '3,607,500원',
  unit: '월',
  barRatio: 1,
  testID: 'row',
};

function renderRow(overrides: Partial<AmountRowProps> = {}) {
  return render(<AmountRow {...defaultProps} {...overrides} />);
}

/** 막대를 담은 트랙 — 막대 노드의 host(View) 조상 가운데 `flex-1` 을 가진 첫 칸. */
function barTrack() {
  let node = screen.getByTestId('row-bar').parent;
  while (node !== null && !String(node.props.className ?? '').includes('flex-1')) {
    node = node.parent;
  }
  return node;
}

describe('AmountRow', () => {
  it('이름 · 금액 · 단위 렌더', () => {
    renderRow();
    const row = screen.getByTestId('row');
    expect(within(row).getByText('UBC')).toBeTruthy();
    expect(within(row).getByText('3,607,500원')).toBeTruthy();
    expect(within(row).getByText('월')).toBeTruthy();
  });

  it('접근성 라벨 = 이름 + 단위 + 금액', () => {
    renderRow();
    expect(screen.getByTestId('row').props.accessibilityLabel).toBe(
      'UBC, 월 3,607,500원',
    );
  });

  it('이름은 줄이지도 자르지도 않는다 — 길면 줄을 나눈다 (금액은 한 줄 + 줄이기)', () => {
    renderRow({ name: 'American University in Dubai' });
    const name = screen.getByText('American University in Dubai');
    expect(name.props.adjustsFontSizeToFit).toBeUndefined();
    expect(name.props.numberOfLines).toBeUndefined();
    const amount = screen.getByText('3,607,500원');
    expect(amount.props.adjustsFontSizeToFit).toBe(true);
    expect(amount.props.numberOfLines).toBe(1);
  });

  describe('막대', () => {
    it('ratio → 폭 퍼센트, 색은 남색 계열 (주황·파랑 아님)', () => {
      renderRow({ barRatio: 0.4 });
      const bar = screen.getByTestId('row-bar');
      expect(bar.props.style).toMatchObject({ width: '40%' });
      expect(bar.props.className).toContain('bg-apricot');
      expect(bar.props.className).not.toContain('bg-orange');
      expect(bar.props.className).not.toContain('bg-blue');
    });

    it('가장 큰 금액(ratio=1) 은 가득 찬 길이', () => {
      renderRow({ barRatio: 1 });
      expect(screen.getByTestId('row-bar').props.style).toMatchObject({ width: '100%' });
    });

    it('범위 밖 값은 [0, 1] 로 clamp', () => {
      renderRow({ barRatio: 1.7 });
      expect(screen.getByTestId('row-bar').props.style).toMatchObject({ width: '100%' });
      renderRow({ barRatio: -0.2 });
      expect(screen.getByTestId('row-bar').props.style).toMatchObject({ width: '0%' });
    });

    it('기준선(가운데 세로선)·퍼센트 표기가 없다', () => {
      renderRow();
      const row = screen.getByTestId('row');
      expect(within(row).queryByText(/%/)).toBeNull();
      // 막대는 트랙 하나를 왼쪽 끝에서 채운다 — `DiffBar` 처럼 좌우 칸으로 나누거나
      // 가운데 세로선을 그리지 않는다.
      expect(barTrack()?.props.className).toContain('bg-line');
      expect(barTrack()?.props.className).toContain('flex-1');
    });
  });

  describe('고른 줄 (ADR-107 — 배경 + accessibilityState.selected)', () => {
    it('selected → 배경 bg-selected + accessibilityState.selected, "선택" 글자 없음', () => {
      renderRow({ selected: true, onPress: jest.fn() });
      const row = screen.getByTestId('row');
      expect(row.props.className).toContain('bg-selected');
      expect(within(row).queryByText('선택')).toBeNull();
      expect(row.props.accessibilityState).toEqual({ selected: true });
      // 진한 배경 위 — 트랙은 흰색, 단위 글자는 selected-gray (대비).
      expect(barTrack()?.props.className).toContain('bg-white');
      expect(within(row).getByText('월').props.className).toContain('text-selected-gray');
      expect(within(row).getByText('월').props.className).not.toContain('text-gray-2');
      // 행 전체를 주황으로 칠하지 않는다 (ADR-103).
      expect(row.props.className).not.toContain('bg-orange');
    });

    it('selected=false → 표식 없음 + accessibilityState.selected=false', () => {
      renderRow({ onPress: jest.fn() });
      const row = screen.getByTestId('row');
      expect(row.props.className).not.toContain('bg-selected');
      expect(within(row).queryByText('선택')).toBeNull();
      expect(row.props.accessibilityState).toEqual({ selected: false });
      expect(barTrack()?.props.className).toContain('bg-line');
      expect(within(row).getByText('월').props.className).toContain('text-gray-2');
    });

    it('접근성 라벨은 선택 여부와 무관 (선택은 state 로 전한다)', () => {
      renderRow({ selected: true });
      expect(screen.getByTestId('row').props.accessibilityLabel).toBe(
        'UBC, 월 3,607,500원',
      );
    });
  });

  describe('탭', () => {
    it('onPress → Pressable (accessibilityRole=button) + 탭 시 호출', () => {
      const onPress = jest.fn();
      renderRow({ onPress });
      const row = screen.getByTestId('row');
      expect(row.props.accessibilityRole).toBe('button');
      fireEvent.press(row);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('onPress 미지정 → 일반 View (role·state 없음)', () => {
      renderRow();
      const row = screen.getByTestId('row');
      expect(row.props.accessibilityRole).toBeUndefined();
      expect(row.props.accessibilityState).toBeUndefined();
    });
  });

  it('isLast → bottom border 없음', () => {
    renderRow({ isLast: true });
    expect(screen.getByTestId('row').props.className).not.toContain('border-b');
    renderRow();
    expect(screen.getByTestId('row').props.className).toContain('border-b');
  });

  it('testID 미지정 → 막대에도 testID 없음', () => {
    const { testID: _drop, ...rest } = defaultProps;
    render(<AmountRow {...rest} />);
    expect(screen.queryByTestId('row-bar')).toBeNull();
    expect(screen.getByText('UBC')).toBeTruthy();
  });
});
