import { render, screen } from '@testing-library/react-native';

import { DiffAxis } from '../DiffAxis';

describe('DiffAxis — 기준선 막대 목록의 축 안내 줄', () => {
  it("'쌈'(파랑, 왼쪽 화살표) · '비쌈'(주황, 오른쪽 화살표)", () => {
    render(
      <DiffAxis baseName="서울" leftClassName="w-[98px]" rightClassName="w-[82px]" testID="axis" />,
    );
    expect(screen.getByText('쌈').props.className).toContain('text-blue');
    expect(screen.getByText('비쌈').props.className).toContain('text-orange');
    expect(screen.getByTestId('axis-arrow-left')).toBeTruthy();
    expect(screen.getByTestId('axis-arrow-right')).toBeTruthy();
  });

  it('기준 도시 이름은 화면 읽기 라벨에만 있다', () => {
    render(
      <DiffAxis baseName="밴쿠버" leftClassName="w-[98px]" rightClassName="w-[82px]" testID="axis" />,
    );
    const axis = screen.getByTestId('axis');
    expect(axis.props.accessible).toBe(true);
    expect(axis.props.accessibilityLabel).toBe('막대가 왼쪽이면 밴쿠버보다 쌈, 오른쪽이면 비쌈');
    expect(screen.queryByText(/밴쿠버/)).toBeNull();
  });

  it('양옆 빈 칸의 폭은 호출부가 정한다 (목록 줄의 바깥 열 + 간격)', () => {
    render(
      <DiffAxis baseName="서울" leftClassName="w-[136px]" rightClassName="w-[80px]" testID="axis" />,
    );
    const tree = JSON.stringify(screen.toJSON());
    expect(tree).toContain('w-[136px]');
    expect(tree).toContain('w-[80px]');
  });

  it('testID 미지정 시 화살표 testID 도 없다', () => {
    render(<DiffAxis baseName="서울" leftClassName="w-[98px]" rightClassName="w-[82px]" />);
    expect(screen.queryByTestId('axis-arrow-left')).toBeNull();
    expect(screen.getByText('쌈')).toBeTruthy();
  });
});
