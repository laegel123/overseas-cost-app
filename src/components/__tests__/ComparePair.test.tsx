import { fireEvent, render, screen, within } from '@testing-library/react-native';

import type { SourceCategory } from '@/types/city';

import { ComparePair, type ComparePairProps } from '../ComparePair';

const defaultProps: ComparePairProps = {
  category: 'rent',
  label: '월세',
  baseLabel: '서울 776,667원',
  cityName: '밴쿠버',
  cityValue: '1,605,578원',
  diff: { kind: 'up', label: '+66%' },
  barRatio: 0.6,
  onPress: jest.fn(),
  testID: 'compare-pair',
};

function renderPair(overrides: Partial<ComparePairProps> = {}) {
  return render(<ComparePair {...defaultProps} {...overrides} />);
}

describe('ComparePair — 비교 화면 항목 목록의 한 줄 (ADR-108)', () => {
  describe('금액 · 차이 표기 (ADR-103 — 원 단위 + 퍼센트 차이)', () => {
    it('이름 / 기준 금액 한 줄 / 대상 금액 / 차이 표기 렌더', () => {
      renderPair();
      const row = screen.getByTestId('compare-pair');
      expect(within(row).getByText('월세')).toBeTruthy();
      expect(within(row).getByText('서울 776,667원')).toBeTruthy();
      expect(within(row).getByText('1,605,578원')).toBeTruthy();
      expect(within(row).getByTestId('compare-pair-diff').props.children).toBe('+66%');
    });

    it.each([
      ['비쌈 → 주황 막대 + 주황 글자', { kind: 'up', label: '+66%' }, 'bg-orange', 'text-orange'],
      ['쌈 → 파랑 막대 + 파랑 글자', { kind: 'down', label: '−46%' }, 'bg-blue', 'text-blue'],
      ['비슷 → 회색 표시 + 회색 글자', { kind: 'same', label: '비슷' }, 'bg-gray-2', 'text-gray-2'],
    ] as const)('%s', (_name, diff, barClass, textClass) => {
      renderPair({ diff });
      expect(screen.getByTestId('compare-pair-bar').props.className).toContain(barClass);
      expect(screen.getByTestId('compare-pair-diff').props.className).toContain(textClass);
    });

    it('막대 길이 = barRatio (기준선 한쪽 폭 대비)', () => {
      renderPair({ barRatio: 0.35 });
      expect(screen.getByTestId('compare-pair-bar').props.style).toMatchObject({
        width: '35%',
      });
    });

    it('글자는 한 줄 + 폭에 맞춰 축소 — 긴 도시명·큰 금액을 잘라내지 않는다', () => {
      renderPair({
        baseLabel: '샌프란시스코 3,689,000원',
        cityValue: '12,345,678원',
        diff: { kind: 'up', label: '2.1배' },
      });
      for (const text of ['샌프란시스코 3,689,000원', '12,345,678원', '2.1배']) {
        const node = screen.getByText(text);
        expect(node.props.numberOfLines).toBe(1);
        expect(node.props.adjustsFontSizeToFit).toBe(true);
      }
    });
  });

  describe('Hot 규칙 — 아이콘 박스 tint (판정은 호출부의 isHot, CLAUDE.md)', () => {
    it('hot=true ("N.N배" 줄) → 아이콘 박스 orange tint', () => {
      renderPair({ diff: { kind: 'up', label: '2.1배' }, hot: true });
      const iconBox = screen.getByTestId('compare-pair-icon-box');
      expect(iconBox.props.className).toContain('bg-orange-soft');
      expect(iconBox.props.className).not.toContain('bg-light');
    });

    it('hot=false → tint 없음 (bg-light)', () => {
      renderPair({ hot: false });
      const iconBox = screen.getByTestId('compare-pair-icon-box');
      expect(iconBox.props.className).toContain('bg-light');
      expect(iconBox.props.className).not.toContain('bg-orange-soft');
    });

    it('hot 미지정 → tint 없음 (줄이 배수를 스스로 판정하지 않는다)', () => {
      renderPair({ diff: { kind: 'up', label: '2.1배' } });
      expect(screen.getByTestId('compare-pair-icon-box').props.className).toContain(
        'bg-light',
      );
    });
  });

  describe('결측 — 한쪽 도시 값 없음 (ADR-089)', () => {
    // 한쪽 값이 없으면 호출부가 값 자리에 `—`, `diff` 에 null 을 넘긴다.
    // 결측을 0 으로 바꿔 차이를 꾸미지 않는다 (CLAUDE.md 에러 삼킴 금지).
    it('diff=null → 차이 표기·막대 미렌더, 금액은 그대로', () => {
      renderPair({ diff: null, baseLabel: '밴쿠버 1,274,000원', cityValue: '—' });
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
      expect(screen.queryByTestId('compare-pair-bar')).toBeNull();
      expect(screen.getByText('밴쿠버 1,274,000원')).toBeTruthy();
      expect(screen.getByText('—')).toBeTruthy();
      expect(screen.queryByText('0원')).toBeNull();
    });
  });

  describe('카테고리 아이콘', () => {
    const categories: SourceCategory[] = ['rent', 'food', 'transport', 'tuition', 'tax', 'visa'];

    it.each(categories)('category=%s → 아이콘 박스 렌더', (category) => {
      renderPair({ category });
      expect(screen.getByTestId('compare-pair-icon-box')).toBeTruthy();
    });
  });

  describe('인터랙션 · 접근성', () => {
    it('줄 전체가 버튼 하나 — 누르면 onPress', () => {
      const onPress = jest.fn();
      renderPair({ onPress });
      const row = screen.getByTestId('compare-pair');
      expect(row.props.accessibilityRole).toBe('button');
      expect(screen.getAllByRole('button')).toHaveLength(1);
      fireEvent.press(row);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('화면 읽기 라벨 = 이름, 기준 도시 금액, 대상 도시 금액, 차이', () => {
      renderPair();
      expect(screen.getByTestId('compare-pair').props.accessibilityLabel).toBe(
        '월세, 서울 776,667원, 밴쿠버 1,605,578원, +66%',
      );
    });

    it('차이가 없으면(결측) 라벨에서 차이만 빠진다', () => {
      renderPair({ diff: null, cityValue: '—' });
      expect(screen.getByTestId('compare-pair').props.accessibilityLabel).toBe(
        '월세, 서울 776,667원, 밴쿠버 —',
      );
    });

    it('토글·"제외됨" 배지·흐림 처리가 없다 (ADR-108 — ADR-062 대체)', () => {
      renderPair();
      expect(screen.queryByRole('switch')).toBeNull();
      expect(screen.queryByText('제외됨')).toBeNull();
      expect(screen.getByTestId('compare-pair').props.style?.opacity).toBeUndefined();
    });
  });

  describe('줄 모양', () => {
    it('바깥 열은 고정 폭, 막대가 남는 폭을 흡수 → 세 줄의 기준선이 같은 x', () => {
      renderPair();
      const tree = JSON.stringify(screen.toJSON());
      expect(tree).toContain('"className":"w-[88px]"');
      expect(tree).toContain('"className":"w-[72px] items-end"');
    });

    it('마지막 줄이 아니면 아래 구분선, 마지막 줄이면 없음', () => {
      renderPair();
      expect(screen.getByTestId('compare-pair').props.className).toContain('border-b');
      renderPair({ isLast: true, testID: 'last' });
      expect(screen.getByTestId('last').props.className).not.toContain('border-b');
    });

    it('testID 미지정 시 하위 testID 도 없다', () => {
      const { testID: _, ...rest } = defaultProps;
      render(<ComparePair {...rest} />);
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
      expect(screen.queryByTestId('compare-pair-icon-box')).toBeNull();
    });
  });
});
