/**
 * DiffBar — 기준선 막대 공용 조각 (ADR-103 step 4).
 *
 * 상세의 항목 행(`DiffRow`) 과 비교 화면의 항목 카드(`ComparePair`) 가 같은 그림을 쓰는지는
 * 각 컴포넌트 테스트가 함께 지킨다 (§9.20.0a·§9.17). 여기서는 막대 자체의 방향·길이만.
 */

import { render, screen } from '@testing-library/react-native';

import { DiffBar, DIFF_TEXT_COLOR, type DiffBarProps } from '../DiffBar';

const defaultProps: DiffBarProps = { kind: 'up', ratio: 1, testID: 'bar' };

function renderBar(overrides: Partial<DiffBarProps> = {}) {
  return render(<DiffBar {...defaultProps} {...overrides} />);
}

/** 막대가 들어 있는 칸 (기준선 왼쪽/오른쪽) — host(View) 조상만 거슬러 올라간다. */
function barColumn() {
  let node = screen.getByTestId('bar').parent;
  while (node !== null && typeof node.type !== 'string') node = node.parent;
  return node;
}

describe('DiffBar', () => {
  describe('방향 — 기준선 기준 좌우', () => {
    it('비쌈 → 기준선 오른쪽 칸에 주황 막대', () => {
      renderBar({ kind: 'up' });
      const bar = screen.getByTestId('bar');
      expect(bar.props.className).toContain('bg-orange');
      expect(barColumn()?.props.className).toContain('items-start');
    });

    it('쌈 → 기준선 왼쪽 칸에 청록 막대', () => {
      renderBar({ kind: 'down' });
      const bar = screen.getByTestId('bar');
      expect(bar.props.className).toContain('bg-teal');
      expect(barColumn()?.props.className).toContain('items-end');
    });

    it('비슷 → 기준선 위 고정 폭 회색 표시 (길이 미사용)', () => {
      renderBar({ kind: 'same', ratio: 0.9 });
      const bar = screen.getByTestId('bar');
      expect(bar.props.className).toContain('bg-gray-2');
      expect(bar.props.className).toContain('w-1.5');
      expect(bar.props.style).toBeUndefined();
    });

    it('kind=null (한쪽 결측, ADR-089) → 막대 없음 (기준선만)', () => {
      renderBar({ kind: null });
      expect(screen.queryByTestId('bar')).toBeNull();
    });
  });

  describe('길이', () => {
    it('ratio → 한쪽 폭 대비 퍼센트', () => {
      renderBar({ ratio: 0.6 });
      expect(screen.getByTestId('bar').props.style).toMatchObject({ width: '60%' });
    });

    it('범위 밖 값은 [0, 1] 로 clamp', () => {
      renderBar({ ratio: 1.4 });
      expect(screen.getByTestId('bar').props.style).toMatchObject({ width: '100%' });
      renderBar({ ratio: -0.3 });
      expect(screen.getByTestId('bar').props.style).toMatchObject({ width: '0%' });
    });
  });

  it('testID 미지정 → 막대에 testID 없음', () => {
    const { testID: _, ...rest } = defaultProps;
    render(<DiffBar {...rest} />);
    expect(screen.queryByTestId('bar')).toBeNull();
  });

  it('차이 글자색은 막대 색과 짝 — up 주황 / same 회색 / down 청록', () => {
    expect(DIFF_TEXT_COLOR).toEqual({ up: 'orange', same: 'gray-2', down: 'teal' });
  });
});
