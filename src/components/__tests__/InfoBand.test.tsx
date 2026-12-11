import { Text } from 'react-native';

import { render, screen, within } from '@testing-library/react-native';

import { InfoBand } from '../InfoBand';

describe('InfoBand', () => {
  it('태그 + 본문 렌더', () => {
    render(
      <InfoBand tag="환율" testID="band">
        <Text>1 CAD = 962원</Text>
      </InfoBand>,
    );
    const band = screen.getByTestId('band');
    expect(within(band).getByText('환율')).toBeTruthy();
    expect(within(band).getByText('1 CAD = 962원')).toBeTruthy();
  });

  it('right 요소 렌더', () => {
    render(
      <InfoBand tag="환율" right={<Text>11월 8일 기준</Text>} testID="band">
        <Text>본문</Text>
      </InfoBand>,
    );
    expect(within(screen.getByTestId('band')).getByText('11월 8일 기준')).toBeTruthy();
  });

  it('회색 띠 배경 (bg-light)', () => {
    render(
      <InfoBand tag="출처" testID="band">
        <Text>본문</Text>
      </InfoBand>,
    );
    expect(screen.getByTestId('band').props.className).toContain('bg-light');
  });
});
