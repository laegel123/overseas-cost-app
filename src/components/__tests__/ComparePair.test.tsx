import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { ComparePair, type ComparePairProps } from '../ComparePair';

const defaultProps: ComparePairProps = {
  category: 'rent',
  label: '월세',
  baseLabel: '서울 776,667원',
  cityValue: '1,605,578원',
  diff: { kind: 'up', label: '+66%' },
  barRatio: 0.6,
  testID: 'compare-pair',
};

function renderPair(overrides: Partial<ComparePairProps> = {}) {
  return render(<ComparePair {...defaultProps} {...overrides} />);
}

describe('ComparePair', () => {
  describe('금액 · 차이 표기 (ADR-103 — 원 단위 + 퍼센트 차이)', () => {
    it('기준 금액 한 줄 / 대상 금액 / 차이 표기 렌더', () => {
      renderPair();
      const card = screen.getByTestId('compare-pair');
      expect(within(card).getByText('월세')).toBeTruthy();
      expect(within(card).getByText('서울 776,667원')).toBeTruthy();
      expect(within(card).getByText('1,605,578원')).toBeTruthy();
      expect(within(card).getByTestId('compare-pair-diff').props.children).toBe('+66%');
    });

    it('비쌈 → 주황 막대 + 주황 글자', () => {
      renderPair({ diff: { kind: 'up', label: '+66%' } });
      expect(screen.getByTestId('compare-pair-bar').props.className).toContain(
        'bg-orange',
      );
      expect(screen.getByTestId('compare-pair-diff').props.className).toContain(
        'text-orange',
      );
    });

    it('쌈 → 청록 막대 + 청록 글자', () => {
      renderPair({ diff: { kind: 'down', label: '−46%' } });
      expect(screen.getByTestId('compare-pair-bar').props.className).toContain('bg-teal');
      expect(screen.getByTestId('compare-pair-diff').props.className).toContain(
        'text-teal',
      );
    });

    it('비슷 → 회색 표시 + 회색 글자', () => {
      renderPair({ diff: { kind: 'same', label: '비슷' } });
      expect(screen.getByTestId('compare-pair-bar').props.className).toContain(
        'bg-gray-2',
      );
      expect(screen.getByTestId('compare-pair-diff').props.className).toContain(
        'text-gray-2',
      );
    });

    it('막대 길이 = barRatio (기준선 한쪽 폭 대비)', () => {
      renderPair({ barRatio: 0.35 });
      expect(screen.getByTestId('compare-pair-bar').props.style).toMatchObject({
        width: '35%',
      });
    });

    it('막대 방향 — 비쌈은 기준선 오른쪽, 쌈은 왼쪽 (DiffRow 와 같은 조각)', () => {
      renderPair({ diff: { kind: 'up', label: '2.1배' } });
      expect(barColumn().props.className).toContain('items-start');

      renderPair({ diff: { kind: 'down', label: '−46%' } });
      expect(barColumn().props.className).toContain('items-end');
    });

    it('만원 표기·배수(`↑1.9×`) 는 쓰지 않는다 — 옛 `-mult` testID 없음', () => {
      renderPair();
      expect(screen.queryByTestId('compare-pair-mult')).toBeNull();
      expect(screen.queryByTestId('compare-pair-bar-seoul')).toBeNull();
      expect(screen.queryByTestId('compare-pair-bar-city')).toBeNull();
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
    it('hot=true ("N.N배" 카드) → 아이콘 박스 orange tint', () => {
      renderPair({ diff: { kind: 'up', label: '2.1배' }, hot: true });
      const iconBox = screen.getByTestId('compare-pair-icon-box');
      expect(iconBox.props.className).toContain('bg-orange-soft');
      expect(iconBox.props.className).not.toContain('bg-light');
    });

    it('hot=false → tint 없음 (bg-light)', () => {
      renderPair({ diff: { kind: 'up', label: '+66%' }, hot: false });
      const iconBox = screen.getByTestId('compare-pair-icon-box');
      expect(iconBox.props.className).toContain('bg-light');
      expect(iconBox.props.className).not.toContain('bg-orange-soft');
    });

    it('hot 미지정 → tint 없음 (카드가 배수를 스스로 판정하지 않는다)', () => {
      renderPair({ diff: { kind: 'up', label: '2.1배' } });
      expect(screen.getByTestId('compare-pair-icon-box').props.className).toContain(
        'bg-light',
      );
    });
  });

  describe('결측 — 한쪽 도시 값 없음 (ADR-089)', () => {
    // 도시끼리 비교에서 한쪽 값이 없으면 호출부가 값 자리에 `—`, `diff` 에 null 을 넘긴다.
    // 결측을 0 으로 바꿔 차이를 꾸미지 않는다 (CLAUDE.md 에러 삼킴 금지).

    it('diff=null → 차이 표기·막대 미렌더, 금액은 그대로', () => {
      renderPair({ diff: null, baseLabel: '밴쿠버 1,274,000원', cityValue: '—' });
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
      expect(screen.queryByTestId('compare-pair-bar')).toBeNull();
      expect(screen.getByText('밴쿠버 1,274,000원')).toBeTruthy();
      expect(screen.getByText('—')).toBeTruthy();
      expect(screen.queryByText('0원')).toBeNull();
    });

    it('기준 쪽 결측도 같은 모양 (`—` 는 기준 금액 줄 안에)', () => {
      renderPair({ diff: null, baseLabel: '밴쿠버 —', cityValue: '1,827,000원' });
      expect(screen.getByText('밴쿠버 —')).toBeTruthy();
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
    });

    it('diff=null + 토글 → Switch·"제외됨" 배지는 그대로 렌더', () => {
      renderPair({
        diff: null,
        cityValue: '—',
        included: false,
        onToggleInclude: jest.fn(),
      });
      expect(screen.getByTestId('compare-pair-toggle').props.value).toBe(false);
      expect(screen.getByTestId('compare-pair-excluded-badge')).toBeTruthy();
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
    });
  });

  describe('서울 0원 카드 — 금액만 (ADR-103 결정 7)', () => {
    // 서울 학비·비자는 정책상 0원이라 퍼센트의 기준이 없다. 서울과 견주지 않는다.

    it('baseLabel=null → 왼쪽 "서울 기준 0원" + 오른쪽 금액만', () => {
      renderPair({
        category: 'tuition',
        label: '학비',
        baseLabel: null,
        cityValue: '3,607,500원',
        diff: null,
      });
      expect(screen.getByText('서울 기준 0원')).toBeTruthy();
      expect(screen.getByText('3,607,500원')).toBeTruthy();
    });

    it('차이 표기·막대·아이콘 tint 없음, 옛 "신규" 글자도 없음', () => {
      renderPair({
        category: 'visa',
        label: '비자/정착',
        baseLabel: null,
        cityValue: '1,617,000원',
        diff: null,
      });
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
      expect(screen.queryByTestId('compare-pair-bar')).toBeNull();
      expect(screen.getByTestId('compare-pair-icon-box').props.className).toContain(
        'bg-light',
      );
      expect(screen.queryByText('신규')).toBeNull();
      expect(screen.queryByText('서울 0원')).toBeNull();
    });

    it('차이를 함께 넘겨도 그리지 않는다 (기준이 0원이면 비교하지 않는다)', () => {
      renderPair({ baseLabel: null, diff: { kind: 'up', label: '2.1배' }, hot: true });
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
      expect(screen.queryByTestId('compare-pair-bar')).toBeNull();
    });

    it('토글·탭은 다른 카드와 같다', () => {
      const onPress = jest.fn();
      const onToggleInclude = jest.fn();
      renderPair({ baseLabel: null, diff: null, onPress, onToggleInclude });
      fireEvent.press(screen.getByRole('button'));
      expect(onPress).toHaveBeenCalledTimes(1);
      fireEvent(screen.getByTestId('compare-pair-toggle'), 'valueChange', false);
      expect(onToggleInclude).toHaveBeenCalledWith(false);
    });
  });

  describe('Icon 매핑', () => {
    const categories: ComparePairProps['category'][] = [
      'rent',
      'food',
      'transport',
      'tuition',
      'tax',
      'visa',
    ];

    it.each(categories)('category=%s → 아이콘 박스 렌더', (category) => {
      renderPair({ category });
      expect(screen.getByTestId('compare-pair-icon-box')).toBeTruthy();
    });
  });

  describe('인터랙션', () => {
    it('onPress 정의 시 탭 동작', () => {
      const onPress = jest.fn();
      renderPair({ onPress });
      // root testID 는 시각 컨테이너, 탭 영역은 그 안의 단일 button 요소
      // (e2e-defects step 2 — 불변식 B).
      fireEvent.press(screen.getByRole('button'));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('onPress 미정의 시 비-탭 카드', () => {
      const { onPress: _, ...propsWithoutOnPress } = defaultProps;
      render(<ComparePair {...propsWithoutOnPress} />);
      const card = screen.getByTestId('compare-pair');
      expect(card.props.accessibilityRole).not.toBe('button');
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('onPress 정의 시 accessibilityLabel 에 카테고리 라벨 포함 (PR #16 review 이슈 2)', () => {
      renderPair({ onPress: jest.fn(), label: '월세' });
      const button = screen.getByRole('button');
      expect(button.props.accessibilityLabel).toBe('월세 비교 카드');
    });
  });

  describe('testID 전파', () => {
    it('testID 미지정 시 testID 속성 없음', () => {
      const { testID: _, ...propsWithoutTestID } = defaultProps;
      render(<ComparePair {...propsWithoutTestID} />);
      expect(screen.queryByTestId('compare-pair')).toBeNull();
      expect(screen.queryByTestId('compare-pair-diff')).toBeNull();
    });
  });

  describe('inclusion 토글 (ADR-062)', () => {
    it('included 기본 true + onToggleInclude 미지정 → 토글 미렌더, opacity 1, 배지 없음', () => {
      renderPair();
      expect(screen.queryByTestId('compare-pair-toggle')).toBeNull();
      expect(screen.queryByTestId('compare-pair-excluded-badge')).toBeNull();
      const card = screen.getByTestId('compare-pair');
      expect(card.props.style).toMatchObject({ opacity: 1 });
    });

    it('onToggleInclude 정의 + included=true → 토글 렌더 ON, 배지 미렌더, opacity 1', () => {
      renderPair({ included: true, onToggleInclude: jest.fn() });
      const toggle = screen.getByTestId('compare-pair-toggle');
      expect(toggle.props.value).toBe(true);
      expect(screen.queryByTestId('compare-pair-excluded-badge')).toBeNull();
      const card = screen.getByTestId('compare-pair');
      expect(card.props.style).toMatchObject({ opacity: 1 });
    });

    it('onToggleInclude 정의 + included=false → 토글 OFF + "제외됨" 배지 + opacity 약화', () => {
      renderPair({ included: false, onToggleInclude: jest.fn() });
      const toggle = screen.getByTestId('compare-pair-toggle');
      expect(toggle.props.value).toBe(false);
      const badge = screen.getByTestId('compare-pair-excluded-badge');
      expect(badge).toBeTruthy();
      const card = screen.getByTestId('compare-pair');
      // EXCLUDED_CARD_OPACITY = 0.55 — 색상에만 의존하지 않는 정보 표기 정책
      // (CLAUDE.md) — opacity + 배지 + 토글 OFF 색 = 3중 인코딩.
      expect(card.props.style).toMatchObject({ opacity: 0.55 });
    });

    it('토글 탭 → onToggleInclude(next) 호출', () => {
      const onToggleInclude = jest.fn();
      renderPair({ included: true, onToggleInclude });
      const toggle = screen.getByTestId('compare-pair-toggle');
      fireEvent(toggle, 'valueChange', false);
      expect(onToggleInclude).toHaveBeenCalledTimes(1);
      expect(onToggleInclude).toHaveBeenCalledWith(false);
    });

    it('토글 탭 OFF → ON 도 동일하게 onToggleInclude(true) 호출', () => {
      const onToggleInclude = jest.fn();
      renderPair({ included: false, onToggleInclude });
      const toggle = screen.getByTestId('compare-pair-toggle');
      fireEvent(toggle, 'valueChange', true);
      expect(onToggleInclude).toHaveBeenCalledWith(true);
    });

    it('토글 a11y — role=switch + label "${label} 합산 포함"', () => {
      renderPair({ label: '학비', onToggleInclude: jest.fn() });
      const toggle = screen.getByTestId('compare-pair-toggle');
      expect(toggle.props.accessibilityRole).toBe('switch');
      expect(toggle.props.accessibilityLabel).toBe('학비 합산 포함');
    });

    it('included=false + onToggleInclude 미지정 → 배지/opacity 적용은 되지만 토글 자체는 미렌더', () => {
      // 호출부에서 included 만 넘기고 토글 핸들러를 빼는 케이스 (현 시점 호출 패턴엔
      // 없지만 컴포넌트 레벨 정책 — included prop 만으로도 시각 상태는 표현 가능).
      renderPair({ included: false });
      expect(screen.queryByTestId('compare-pair-toggle')).toBeNull();
      const badge = screen.getByTestId('compare-pair-excluded-badge');
      expect(badge).toBeTruthy();
      const card = screen.getByTestId('compare-pair');
      expect(card.props.style).toMatchObject({ opacity: 0.55 });
    });
  });

  describe('토글 접근성 구조 (e2e-defects step 2)', () => {
    it('included=true → accessibilityState.checked=true', () => {
      renderPair({ included: true, onToggleInclude: jest.fn() });
      const toggle = screen.getByTestId('compare-pair-toggle');
      expect(toggle.props.accessibilityState).toMatchObject({ checked: true });
    });

    it('included=false → accessibilityState.checked=false', () => {
      renderPair({ included: false, onToggleInclude: jest.fn() });
      const toggle = screen.getByTestId('compare-pair-toggle');
      expect(toggle.props.accessibilityState).toMatchObject({ checked: false });
    });

    it('불변식 A — 토글 조상 중 accessible 컨테이너·button 역할 없음 (iOS 접근성 트리에서 개별 요소로 노출)', () => {
      renderPair({ onPress: jest.fn(), onToggleInclude: jest.fn() });
      const chain = ancestorsOf('compare-pair-toggle');
      // 컴포넌트 루트까지 실제로 올라갔는지 확인 (체인이 비어 단정이 무의미해지는 것 방지)
      expect(chain.length).toBeGreaterThan(0);
      chain.forEach((node) => {
        expect(node.props.accessible).not.toBe(true);
        expect(node.props.accessibilityRole).not.toBe('button');
      });
    });

    it('불변식 B — 탭 영역은 단일 button 요소 (라벨 "${label} 비교 카드"), 토글 조작은 onPress 를 부르지 않음', () => {
      const onPress = jest.fn();
      const onToggleInclude = jest.fn();
      renderPair({ label: '월세', included: true, onPress, onToggleInclude });

      const buttons = screen.getAllByRole('button');
      expect(buttons).toHaveLength(1);
      expect(buttons[0].props.accessibilityLabel).toBe('월세 비교 카드');
      fireEvent.press(buttons[0]);
      expect(onPress).toHaveBeenCalledTimes(1);

      fireEvent(screen.getByTestId('compare-pair-toggle'), 'valueChange', false);
      expect(onToggleInclude).toHaveBeenCalledWith(false);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('불변식 B — onPress 미지정 시 button 요소 없이도 토글은 렌더', () => {
      const { onPress: _, ...propsWithoutOnPress } = defaultProps;
      render(<ComparePair {...propsWithoutOnPress} onToggleInclude={jest.fn()} />);
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.getByTestId('compare-pair-toggle')).toBeTruthy();
    });

    it('불변식 C·D — root testID = 시각 컨테이너(카드 border/radius + opacity), 탭 영역이 카드 padding(p-3) 을 가짐', () => {
      renderPair({ onPress: jest.fn(), onToggleInclude: jest.fn() });
      const card = screen.getByTestId('compare-pair');
      expect(card.props.className).toContain('rounded-card');
      expect(card.props.className).toContain('border-line');
      expect(card.props.style).toMatchObject({ opacity: 1 });
      expect(screen.getByRole('button').props.className).toContain('p-3');
    });

    // 여백 값은 iOS Switch 실측 폭 63pt + right-3(12pt) = 75pt 를 덮어야 한다.
    // 옛 판본은 배수 텍스트에 mr-14(56px) 를 줘 16pt 부족해 글자가 가려졌다 (실측 회귀).
    // ADR-103 으로 배수 텍스트가 없어진 뒤에도 머리 줄(라벨·배지) 이 Switch 밑으로
    // 들어가면 안 되므로 같은 폭을 머리 줄 오른쪽 padding 으로 남긴다.
    it('불변식 C — 토글이 있으면 머리 줄 오른쪽에 Switch 폭만큼 여백 (pr-20 = 80px ≥ 75pt)', () => {
      renderPair({ onToggleInclude: jest.fn() });
      expect(headerClassName()).toContain('pr-20');
    });

    it('불변식 C — 여백이 Switch 를 덮기에 부족한 pr-14 로 되돌아가지 않는다', () => {
      renderPair({ onToggleInclude: jest.fn() });
      expect(headerClassName()).not.toContain('pr-14');
    });

    it('불변식 C — 토글이 없으면 여백도 없음', () => {
      renderPair();
      expect(headerClassName()).not.toContain('pr-20');
    });
  });

  describe('몸통 레이아웃 (카드끼리 기준선 정렬)', () => {
    it('바깥 두 열은 고정 폭, 막대가 남는 폭을 흡수 → 카드 6개의 기준선이 같은 x', () => {
      renderPair();
      const base = hostAncestorsOf(screen.getByText('서울 776,667원'))[0];
      const value = hostAncestorsOf(screen.getByText('1,605,578원'))[0];
      expect(base.props.className).toBe('w-[112px]');
      expect(value.props.className).toBe('w-[72px] items-end');
      expect(barRoot().props.className).toContain('flex-1');
    });

    it('서울 0원 카드는 막대 자리까지 글자가 쓴다 (flex-1)', () => {
      renderPair({ baseLabel: null, diff: null });
      const zero = hostAncestorsOf(screen.getByText('서울 기준 0원'))[0];
      expect(zero.props.className).toContain('flex-1');
    });
  });
});

type Node = ReturnType<typeof screen.getByText>;

/** testID 요소의 조상 체인을 루트까지 배열로 수집. */
function ancestorsOf(testID: string): Node[] {
  const chain: Node[] = [];
  let node = screen.getByTestId(testID).parent;
  while (node !== null) {
    chain.push(node);
    node = node.parent;
  }
  return chain;
}

/** host(View/Text) 조상만 루트까지 수집 — composite 래퍼는 건너뛴다. */
function hostAncestorsOf(node: Node): Node[] {
  const chain: Node[] = [];
  let current = node.parent;
  while (current !== null) {
    if (typeof current.type === 'string') chain.push(current);
    current = current.parent;
  }
  return chain;
}

/** 머리 줄 (아이콘 박스가 들어 있는 행) 의 className. */
function headerClassName(): string {
  return String(hostAncestorsOf(screen.getByTestId('compare-pair-icon-box'))[0].props.className);
}

/** 막대가 들어 있는 반쪽 칸 (기준선 왼쪽 `items-end` / 오른쪽 `items-start`). */
function barColumn(): Node {
  return hostAncestorsOf(screen.getByTestId('compare-pair-bar'))[0];
}

/** `DiffBar` 의 루트 — 몸통에서 남는 폭을 흡수하는 칸. */
function barRoot(): Node {
  return hostAncestorsOf(screen.getByTestId('compare-pair-bar'))[1];
}
