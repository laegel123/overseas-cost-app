/**
 * docs/TESTING.md §9.20.4 — BottomSheet (ADR-061).
 *
 * RN Modal 기반. visible=false 면 children 미렌더, true 면 mount + backdrop 탭으로
 * dismiss + onRequestClose 핸들링 (Android 백버튼).
 */

import { Text, View } from 'react-native';

import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { BottomSheet } from '../BottomSheet';

describe('BottomSheet', () => {
  it('visible=false → children 미렌더', () => {
    render(
      <BottomSheet
        visible={false}
        onDismiss={() => undefined}
        title="테스트 시트"
        testID="sheet"
      >
        <Text testID="sheet-content">내용</Text>
      </BottomSheet>,
    );
    expect(screen.queryByTestId('sheet-content')).toBeNull();
  });

  it('visible=true → title + children 렌더', () => {
    render(
      <BottomSheet
        visible
        onDismiss={() => undefined}
        title="테스트 시트"
        testID="sheet"
      >
        <View testID="sheet-content" />
      </BottomSheet>,
    );
    expect(screen.getByText('테스트 시트')).toBeTruthy();
    expect(screen.getByTestId('sheet-content')).toBeTruthy();
  });

  it('backdrop 탭 → onDismiss 호출', () => {
    const onDismiss = jest.fn();
    render(
      <BottomSheet visible onDismiss={onDismiss} title="시트" testID="sheet">
        <View testID="sheet-content" />
      </BottomSheet>,
    );
    fireEvent.press(screen.getByTestId('sheet-backdrop'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  // PR #25 2차 review — 시트 body 탭은 backdrop 으로 전파되어 dismiss 되면
  // 안 됨. body 는 backdrop 의 자식이 아니라 형제라 탭이 backdrop 에 닿지 않는다.
  it('시트 body 탭 → onDismiss 미호출', () => {
    const onDismiss = jest.fn();
    render(
      <BottomSheet visible onDismiss={onDismiss} title="시트" testID="sheet">
        <View testID="sheet-content" />
      </BottomSheet>,
    );
    fireEvent.press(screen.getByTestId('sheet-body'));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  // iOS 는 접근성 요소(backdrop = button)의 자손을 접근성 트리에 내지 않는다 —
  // body 가 backdrop 안에 있으면 시트 안 제목·줄·버튼이 VoiceOver·Maestro 에
  // 잡히지 않는다. backdrop 은 자식이 없어야 하고 body 는 그 밖에 있어야 한다.
  it('body 는 backdrop 의 자손이 아니다 (접근성 트리 노출)', () => {
    render(
      <BottomSheet visible onDismiss={() => undefined} title="시트" testID="sheet">
        <View testID="sheet-content" />
      </BottomSheet>,
    );
    const backdrop = screen.getByTestId('sheet-backdrop');
    expect(within(backdrop).queryByTestId('sheet-body')).toBeNull();
    expect(screen.getByTestId('sheet-body')).toBeTruthy();
  });

  // accessibilityViewIsModal 을 body 에 두면 iOS 가 backdrop('시트 닫기')까지
  // 접근성 트리에서 뺀다 — backdrop 과 body 를 함께 감싸는 조상에 있어야 한다.
  it('accessibilityViewIsModal 은 backdrop·body 공통 조상에 있다', () => {
    render(
      <BottomSheet visible onDismiss={() => undefined} title="시트" testID="sheet">
        <View testID="sheet-content" />
      </BottomSheet>,
    );
    const hasModalAncestor = (testID: string): boolean => {
      let node = screen.getByTestId(testID).parent;
      while (node !== null) {
        if (node.props.accessibilityViewIsModal === true) return true;
        node = node.parent;
      }
      return false;
    };
    expect(hasModalAncestor('sheet-backdrop')).toBe(true);
    expect(hasModalAncestor('sheet-body')).toBe(true);
    expect(screen.getByTestId('sheet-body').props.accessibilityViewIsModal).toBeUndefined();
  });
});
