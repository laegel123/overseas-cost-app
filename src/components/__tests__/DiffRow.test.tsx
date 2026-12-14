import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { DiffRow, type DiffRowProps } from '../DiffRow';

const defaultProps: DiffRowProps = {
  name: '식당 한 끼',
  baseLabel: '서울 10,000원',
  cityPrice: '21,000원',
  diff: { kind: 'up', label: '2.1배' },
  barRatio: 1,
  testID: 'row',
};

function renderRow(overrides: Partial<DiffRowProps> = {}) {
  return render(<DiffRow {...defaultProps} {...overrides} />);
}

describe('DiffRow', () => {
  it('이름 · 기준 도시 가격 · 대상 도시 가격 · 차이 표기 렌더', () => {
    renderRow();
    const row = screen.getByTestId('row');
    expect(within(row).getByText('식당 한 끼')).toBeTruthy();
    expect(within(row).getByText('서울 10,000원')).toBeTruthy();
    expect(within(row).getByText('21,000원')).toBeTruthy();
    expect(within(row).getByText('2.1배')).toBeTruthy();
  });

  describe('차이 방향 — 막대 색 + 글자 색', () => {
    it('비쌈 → 주황 막대 + 주황 글자', () => {
      renderRow({ diff: { kind: 'up', label: '+66%' } });
      expect(screen.getByTestId('row-bar').props.className).toContain('bg-orange');
      expect(screen.getByTestId('row-diff').props.className).toContain('text-orange');
    });

    it('쌈 → 파랑 막대 + 파랑 글자', () => {
      renderRow({ diff: { kind: 'down', label: '−46%' } });
      expect(screen.getByTestId('row-bar').props.className).toContain('bg-blue');
      expect(screen.getByTestId('row-diff').props.className).toContain('text-blue');
    });

    it('비슷 → 회색 표시 + 회색 글자', () => {
      renderRow({ diff: { kind: 'same', label: '비슷' } });
      expect(screen.getByTestId('row-bar').props.className).toContain('bg-gray-2');
      expect(screen.getByTestId('row-diff').props.className).toContain('text-gray-2');
    });
  });

  describe('막대 길이', () => {
    it('barRatio → 한쪽 폭 대비 퍼센트', () => {
      renderRow({ barRatio: 0.6 });
      expect(screen.getByTestId('row-bar').props.style).toMatchObject({ width: '60%' });
    });

    it('범위 밖 값은 [0, 1] 로 clamp', () => {
      renderRow({ barRatio: 1.4 });
      expect(screen.getByTestId('row-bar').props.style).toMatchObject({ width: '100%' });
    });

    it('비슷 → 고정 폭 표시 (barRatio 미사용)', () => {
      renderRow({ diff: { kind: 'same', label: '비슷' }, barRatio: 0.9 });
      const bar = screen.getByTestId('row-bar');
      expect(bar.props.className).toContain('w-1.5');
      expect(bar.props.style).toBeUndefined();
    });
  });

  it('diff=null (한쪽 결측, ADR-089) → 막대·차이 표기 없음, 가격은 그대로', () => {
    renderRow({ diff: null, cityPrice: '—' });
    expect(screen.queryByTestId('row-bar')).toBeNull();
    expect(screen.queryByTestId('row-diff')).toBeNull();
    expect(screen.getByText('—')).toBeTruthy();
  });

  it('접근성 라벨 — 이름·양쪽 가격·차이를 한 문장으로', () => {
    renderRow();
    expect(screen.getByTestId('row').props.accessibilityLabel).toBe(
      '식당 한 끼, 서울 10,000원, 21,000원, 2.1배',
    );
  });

  it('글자는 한 줄 + 폭에 맞춰 축소 — 금액을 잘라내지 않는다', () => {
    renderRow();
    for (const text of ['식당 한 끼', '서울 10,000원', '21,000원', '2.1배']) {
      const node = screen.getByText(text);
      expect(node.props.numberOfLines).toBe(1);
      expect(node.props.adjustsFontSizeToFit).toBe(true);
    }
  });

  it('isLast → bottom border 없음', () => {
    renderRow({ isLast: true });
    expect(screen.getByTestId('row').props.className).not.toContain('border-b');
  });

  it('isLast 미지정 → bottom border', () => {
    renderRow();
    expect(screen.getByTestId('row').props.className).toContain('border-b');
  });

  // ADR-103 — 고르는 목록(월세)만 쓰는 선택 prop. 넘기지 않으면 렌더가 종전과 같다.
  describe('고르는 목록 (onPress · selected)', () => {
    it('onPress 미지정 → 일반 View (Pressable 아님) + 선택 표식 없음', () => {
      renderRow();
      const row = screen.getByTestId('row');
      expect(row.props.accessibilityRole).toBeUndefined();
      expect(row.props.accessibilityState).toBeUndefined();
      expect(row.props.className).not.toContain('bg-selected');
    });

    it('onPress → Pressable (role=button) + 탭 시 호출', () => {
      const onPress = jest.fn();
      renderRow({ onPress });
      const row = screen.getByTestId('row');
      expect(row.props.accessibilityRole).toBe('button');
      fireEvent.press(row);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('selected → 배경 bg-selected + accessibilityState.selected, 체크 표시 없음 (ADR-107)', () => {
      renderRow({ onPress: jest.fn(), selected: true });
      const row = screen.getByTestId('row');
      expect(row.props.className).toContain('bg-selected');
      // 막대의 주황·파랑과 섞이지 않는 중성 배경 — 행 전체를 주황으로 칠하지 않는다.
      expect(row.props.className).not.toContain('bg-orange');
      expect(row.props.accessibilityState).toEqual({ selected: true });
      expect(within(row).queryByText('✓')).toBeNull();
      expect(within(row).getByText('식당 한 끼')).toBeTruthy();
      // 진한 배경 위 — 기준 도시 금액은 selected-gray, '비쌈' 글자는 selected-orange (대비 4.5:1 이상).
      const base = within(row).getByText('서울 10,000원');
      expect(base.props.className).toContain('text-selected-gray');
      expect(base.props.className).not.toContain('text-gray-2');
      expect(within(row).getByTestId('row-diff').props.className).toContain('text-selected-orange');
    });

    it('selected + 쌈/비슷 → selected-blue / selected-gray', () => {
      renderRow({ onPress: jest.fn(), selected: true, diff: { kind: 'down', label: '−46%' } });
      expect(screen.getByTestId('row-diff').props.className).toContain('text-selected-blue');
      renderRow({
        onPress: jest.fn(),
        selected: true,
        diff: { kind: 'same', label: '비슷' },
        testID: 'row2',
      });
      const same = screen.getByTestId('row2-diff');
      expect(same.props.className).toContain('text-selected-gray');
      expect(same.props.className).not.toContain('text-gray-2');
    });

    it('selected=false → 표식 없음 + accessibilityState.selected=false', () => {
      renderRow({ onPress: jest.fn() });
      const row = screen.getByTestId('row');
      expect(row.props.className).not.toContain('bg-selected');
      expect(row.props.accessibilityState).toEqual({ selected: false });
      expect(within(row).getByText('서울 10,000원').props.className).toContain('text-gray-2');
      expect(within(row).getByTestId('row-diff').props.className).toContain('text-orange');
      expect(within(row).getByTestId('row-diff').props.className).not.toContain('text-selected-orange');
    });

    it('접근성 라벨은 선택 여부와 무관하게 같다 (selected 는 state 로 전한다)', () => {
      renderRow({ onPress: jest.fn(), selected: true });
      expect(screen.getByTestId('row').props.accessibilityLabel).toBe(
        '식당 한 끼, 서울 10,000원, 21,000원, 2.1배',
      );
    });
  });
});
