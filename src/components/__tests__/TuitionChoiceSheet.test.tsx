/**
 * docs/TESTING.md §9.20.5 — TuitionChoiceSheet (ADR-061).
 *
 * 도시 학교 목록 렌더 / preset 탭 시 store 갱신 + dismiss / 직접 입력 모드 전환 /
 * custom 저장 / 0 이하 입력 무시.
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import { useTuitionChoiceStore } from '@/store';
import type { CityCostData, ExchangeRates } from '@/types/city';

import { TuitionChoiceSheet } from '../TuitionChoiceSheet';

const tuition: NonNullable<CityCostData['tuition']> = [
  { school: 'Sorbonne', level: 'undergrad', annual: 3800 },
  { school: 'Sciences Po', level: 'undergrad', annual: 14500 },
];

const fx: ExchangeRates = { KRW: 1, EUR: 1500 };

beforeEach(() => {
  useTuitionChoiceStore.getState().reset();
});

function renderSheet(overrides?: { onDismiss?: jest.Mock }) {
  const onDismiss = overrides?.onDismiss ?? jest.fn();
  render(
    <TuitionChoiceSheet
      visible
      onDismiss={onDismiss}
      cityId="paris"
      cityCurrency="EUR"
      cityTuition={tuition}
      fx={fx}
      testID="sheet"
    />,
  );
  return { onDismiss };
}

describe('TuitionChoiceSheet', () => {
  it('학교 목록 렌더 + 직접 입력 행', () => {
    renderSheet();
    expect(screen.getByTestId('sheet-preset-Sorbonne')).toBeTruthy();
    expect(screen.getByTestId('sheet-preset-Sciences Po')).toBeTruthy();
    expect(screen.getByTestId('sheet-custom-row')).toBeTruthy();
  });

  it('금액은 원 단위 (만원 표기 없음) + 이모지 타일 없음 (ADR-103)', () => {
    renderSheet();
    // ADR-109 — 1년 금액: 3,800 EUR × 1500 = 5,700,000원 (월 환산 아님)
    expect(screen.getByText('1년 3,800 EUR · 5,700,000원')).toBeTruthy();
    expect(screen.getByText('1년 14,500 EUR · 21,750,000원')).toBeTruthy();
    expect(screen.queryByText(/월 /)).toBeNull();
    expect(screen.queryByText(/만원/)).toBeNull();
    expect(screen.queryByText('🎓')).toBeNull();
    expect(screen.queryByText('✏️')).toBeNull();
  });

  it('직접 입력 값이 있으면 그 줄에도 1년 현지 금액 + 원화 금액 (ADR-109)', () => {
    useTuitionChoiceStore.getState().setTuitionChoice('paris', { kind: 'custom', annual: 9000 });
    // 직접 입력 값이 있으면 창이 입력 칸으로 열린다 — 목록을 보려고 `initialMode` 를 준다.
    render(
      <TuitionChoiceSheet
        visible
        onDismiss={jest.fn()}
        cityId="paris"
        cityCurrency="EUR"
        cityTuition={tuition}
        fx={fx}
        initialMode="list"
        testID="sheet"
      />,
    );
    // 9,000 EUR × 1500 = 13,500,000원
    expect(
      within(screen.getByTestId('sheet-custom-row')).getByText('1년 9,000 EUR · 13,500,000원'),
    ).toBeTruthy();
  });

  it('preset 탭 → store 갱신 + onDismiss 호출', () => {
    const { onDismiss } = renderSheet();
    fireEvent.press(screen.getByTestId('sheet-preset-Sciences Po'));
    expect(useTuitionChoiceStore.getState().choices.paris).toEqual({
      kind: 'preset',
      school: 'Sciences Po',
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('직접 입력 행 탭 → custom 모드로 전환 (input 표시)', () => {
    renderSheet();
    fireEvent.press(screen.getByTestId('sheet-custom-row'));
    expect(screen.getByTestId('sheet-custom-input')).toBeTruthy();
    expect(screen.getByTestId('sheet-save')).toBeTruthy();
    expect(screen.getByTestId('sheet-back')).toBeTruthy();
  });

  it('custom 저장 → store 에 custom kind + onDismiss', () => {
    const { onDismiss } = renderSheet();
    fireEvent.press(screen.getByTestId('sheet-custom-row'));
    fireEvent.changeText(screen.getByTestId('sheet-custom-input'), '9000');
    fireEvent.press(screen.getByTestId('sheet-save'));
    expect(useTuitionChoiceStore.getState().choices.paris).toEqual({
      kind: 'custom',
      annual: 9000,
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('0 이하 입력 → save 무시 (store 변경 없음)', () => {
    const { onDismiss } = renderSheet();
    fireEvent.press(screen.getByTestId('sheet-custom-row'));
    fireEvent.changeText(screen.getByTestId('sheet-custom-input'), '0');
    fireEvent.press(screen.getByTestId('sheet-save'));
    expect(useTuitionChoiceStore.getState().choices.paris).toBeUndefined();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('빈 입력 → save 무시', () => {
    renderSheet();
    fireEvent.press(screen.getByTestId('sheet-custom-row'));
    fireEvent.changeText(screen.getByTestId('sheet-custom-input'), '');
    fireEvent.press(screen.getByTestId('sheet-save'));
    expect(useTuitionChoiceStore.getState().choices.paris).toBeUndefined();
  });

  it('숫자 아닌 입력 → save 무시', () => {
    renderSheet();
    fireEvent.press(screen.getByTestId('sheet-custom-row'));
    fireEvent.changeText(screen.getByTestId('sheet-custom-input'), 'abc');
    fireEvent.press(screen.getByTestId('sheet-save'));
    expect(useTuitionChoiceStore.getState().choices.paris).toBeUndefined();
  });

  it('← 학교 목록 탭 → list 모드로 복귀', () => {
    renderSheet();
    fireEvent.press(screen.getByTestId('sheet-custom-row'));
    expect(screen.getByTestId('sheet-custom-input')).toBeTruthy();
    fireEvent.press(screen.getByTestId('sheet-back'));
    expect(screen.queryByTestId('sheet-custom-input')).toBeNull();
    expect(screen.getByTestId('sheet-preset-Sorbonne')).toBeTruthy();
  });

  it('현재 선택이 preset 일 때 — 해당 행 배경 bg-selected + accessibilityState.selected (ADR-107)', () => {
    act(() => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('paris', { kind: 'preset', school: 'Sciences Po' });
    });
    renderSheet();
    const sciencesPo = screen.getByTestId('sheet-preset-Sciences Po');
    expect(sciencesPo.props.className).toContain('bg-selected');
    expect(sciencesPo.props.className).not.toContain('bg-orange');
    expect(sciencesPo.props.accessibilityState).toEqual({ selected: true });
    const sorbonne = screen.getByTestId('sheet-preset-Sorbonne');
    expect(sorbonne.props.className).not.toContain('bg-selected');
    expect(sorbonne.props.accessibilityState).toEqual({ selected: false });
    expect(screen.getByTestId('sheet-custom-row').props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it('현재 선택이 custom 일 때 — 직접 입력 행 selected 강조 + 모드 = custom', () => {
    act(() => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('paris', { kind: 'custom', annual: 9000 });
    });
    renderSheet();
    // 시트가 처음부터 custom 모드로 진입 (effect 가 visible 변경 시 동기화).
    expect(screen.getByTestId('sheet-custom-input')).toBeTruthy();
  });

  it('초기화 버튼 → store 에서 도시 entry 제거 + list 모드 복귀', () => {
    act(() => {
      useTuitionChoiceStore
        .getState()
        .setTuitionChoice('paris', { kind: 'custom', annual: 9000 });
    });
    renderSheet();
    fireEvent.press(screen.getByTestId('sheet-clear'));
    expect(useTuitionChoiceStore.getState().choices.paris).toBeUndefined();
    expect(screen.queryByTestId('sheet-custom-input')).toBeNull();
  });

  // PR #25 7차 review — entries=0 도시는 Compare TUITION_CONFIG 가 null 처리
  // (서울 학비 0원 정책 보호) 하므로 sheet 단계에서 custom 진입 자체를 차단.
  // TaxChoiceSheet 와 동일한 안내 + clear-stale 패턴 적용.
  it('cityTuition undefined → custom 행 미렌더 + 안내 문구 노출', () => {
    render(
      <TuitionChoiceSheet
        visible
        onDismiss={jest.fn()}
        cityId="paris"
        cityCurrency="EUR"
        cityTuition={undefined}
        fx={fx}
        testID="sheet"
      />,
    );
    expect(screen.queryByTestId('sheet-preset-Sorbonne')).toBeNull();
    expect(screen.queryByTestId('sheet-custom-row')).toBeNull();
    expect(screen.getByTestId('sheet-custom-disabled')).toBeTruthy();
    expect(
      screen.getByText('이 도시는 학비 데이터가 없어 직접 입력이 지원되지 않아요.'),
    ).toBeTruthy();
  });

  it('cityTuition 부재 → 구분선 미렌더', () => {
    render(
      <TuitionChoiceSheet
        visible
        onDismiss={jest.fn()}
        cityId="paris"
        cityCurrency="EUR"
        cityTuition={undefined}
        fx={fx}
        testID="sheet"
      />,
    );
    expect(screen.queryByTestId('sheet-divider')).toBeNull();
  });

  it('cityTuition entries 존재 → 구분선 렌더', () => {
    renderSheet();
    expect(screen.getByTestId('sheet-divider')).toBeTruthy();
  });

  describe('entries=0 + stale custom (PR #25 7차 review)', () => {
    it('stale custom 이 있어도 list 모드 + 안내 섹션 진입 (custom 모드 차단)', () => {
      act(() => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('ghostCity', { kind: 'custom', annual: 9000 });
      });
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="ghostCity"
          cityCurrency="EUR"
          cityTuition={undefined}
          fx={fx}
          testID="sheet"
        />,
      );
      expect(screen.queryByTestId('sheet-custom-input')).toBeNull();
      expect(screen.getByTestId('sheet-custom-disabled')).toBeTruthy();
      expect(screen.getByTestId('sheet-clear-stale')).toBeTruthy();
    });

    it('clear-stale 버튼 → store 에서 도시 entry 제거', () => {
      act(() => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('ghostCity', { kind: 'custom', annual: 9000 });
      });
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="ghostCity"
          cityCurrency="EUR"
          cityTuition={undefined}
          fx={fx}
          testID="sheet"
        />,
      );
      fireEvent.press(screen.getByTestId('sheet-clear-stale'));
      expect(useTuitionChoiceStore.getState().choices.ghostCity).toBeUndefined();
    });

    it('choice 미존재 + entries=0 → clear-stale 버튼 미렌더', () => {
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="ghostCity"
          cityCurrency="EUR"
          cityTuition={undefined}
          fx={fx}
          testID="sheet"
        />,
      );
      expect(screen.queryByTestId('sheet-clear-stale')).toBeNull();
    });
  });
  // ADR-103 step 5 — 서울 기준 상세의 "직접 입력" 줄이 시트를 입력 모드로 바로 연다
  // (학교 고르기는 화면 목록이 맡는다). 넘기지 않으면 종전 동작 그대로여야 한다.
  describe('initialMode (ADR-103 step 5)', () => {
    it("'custom' → 저장된 선택이 없어도 입력 모드로 열린다", () => {
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="paris"
          cityCurrency="EUR"
          cityTuition={tuition}
          fx={fx}
          initialMode="custom"
          testID="sheet"
        />,
      );
      expect(screen.getByTestId('sheet-custom-input')).toBeTruthy();
      expect(screen.queryByTestId('sheet-preset-Sorbonne')).toBeNull();
    });

    it("'custom' 으로 열려도 ← 학교 목록 으로 돌아갈 수 있다", () => {
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="paris"
          cityCurrency="EUR"
          cityTuition={tuition}
          fx={fx}
          initialMode="custom"
          testID="sheet"
        />,
      );
      fireEvent.press(screen.getByTestId('sheet-back'));
      expect(screen.getByTestId('sheet-preset-Sorbonne')).toBeTruthy();
    });

    it("'custom' 으로 연 창에서 초기화 → 목록으로 돌아간다 (입력 칸에 남지 않는다)", () => {
      act(() => {
        useTuitionChoiceStore
          .getState()
          .setTuitionChoice('paris', { kind: 'custom', annual: 9000 });
      });
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="paris"
          cityCurrency="EUR"
          cityTuition={tuition}
          fx={fx}
          initialMode="custom"
          testID="sheet"
        />,
      );
      fireEvent.press(screen.getByTestId('sheet-clear'));
      expect(useTuitionChoiceStore.getState().choices.paris).toBeUndefined();
      expect(screen.queryByTestId('sheet-custom-input')).toBeNull();
      expect(screen.getByTestId('sheet-preset-Sorbonne')).toBeTruthy();
    });

    it('미지정 → 종전 동작 (preset 선택이면 목록 모드)', () => {
      renderSheet();
      expect(screen.queryByTestId('sheet-custom-input')).toBeNull();
      expect(screen.getByTestId('sheet-preset-Sorbonne')).toBeTruthy();
    });

    it("entries=0 차단이 'custom' 보다 앞선다 (저장이 silent fail 이 되지 않게)", () => {
      render(
        <TuitionChoiceSheet
          visible
          onDismiss={jest.fn()}
          cityId="ghostCity"
          cityCurrency="EUR"
          cityTuition={undefined}
          fx={fx}
          initialMode="custom"
          testID="sheet"
        />,
      );
      expect(screen.queryByTestId('sheet-custom-input')).toBeNull();
      expect(screen.getByTestId('sheet-custom-disabled')).toBeTruthy();
    });
  });
});
