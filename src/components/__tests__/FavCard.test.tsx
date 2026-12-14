import { fireEvent, render, screen } from '@testing-library/react-native';

import { FavCard, type FavCardProps } from '../FavCard';

const defaultProps: FavCardProps = {
  cityId: 'vancouver',
  cityName: '밴쿠버',
  cityNameEn: 'Vancouver',
  countryCode: 'CA',
  mult: 1.9,
  testID: 'fav-card',
};

function renderCard(overrides: Partial<FavCardProps> = {}) {
  return render(<FavCard {...defaultProps} {...overrides} />);
}

describe('FavCard', () => {
  describe('accent variant', () => {
    it('accent=true: bg-orange-soft (첫 카드 스타일, ADR-106)', () => {
      renderCard({ accent: true });
      const card = screen.getByTestId('fav-card');
      expect(card.props.className).toContain('bg-orange-soft');
      expect(card.props.className).not.toContain('bg-white');
    });

    it('accent=false: bg-white + border-line (기본)', () => {
      renderCard({ accent: false });
      const card = screen.getByTestId('fav-card');
      expect(card.props.className).toContain('bg-white');
      expect(card.props.className).toContain('border-line');
    });

    it('accent 미지정 → false (white bg)', () => {
      renderCard({});
      const card = screen.getByTestId('fav-card');
      expect(card.props.className).toContain('bg-white');
    });
  });

  describe('Hot 규칙 (경계값) — 표시값 (rounded) 기반', () => {
    it('mult=1.94 → not hot (반올림 1.9, navy mult)', () => {
      renderCard({ mult: 1.94 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↑1.9×');
      expect(mult.props.className).toContain('text-navy');
    });

    it('mult=1.99 → hot (반올림 2.0, orange mult — PR #16 review 이슈 1)', () => {
      renderCard({ mult: 1.99 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↑2.0×');
      expect(mult.props.className).toContain('text-orange');
    });

    it('mult=2.0 → hot (orange mult)', () => {
      renderCard({ mult: 2.0 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↑2.0×');
      expect(mult.props.className).toContain('text-orange');
    });

    it('mult=2.3 → hot (orange mult)', () => {
      renderCard({ mult: 2.3 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↑2.3×');
    });

    it('mult=0.8 → cool (↓0.8×)', () => {
      renderCard({ mult: 0.8 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↓0.8×');
    });

    it('mult=1.0 → 동일 (1.0×, gray-2)', () => {
      renderCard({ mult: 1.0 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('1.0×');
    });
  });

  describe('accent + hot 조합', () => {
    it('accent=true + hot=true → mult orange-deep (살구 바탕 대비 4.5:1, ADR-106)', () => {
      renderCard({ accent: true, mult: 2.5 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↑2.5×');
      expect(mult.props.className).toContain('text-orange-deep');
    });

    it('accent=true + not hot → mult navy', () => {
      renderCard({ accent: true, mult: 1.5 });
      const mult = screen.getByTestId('fav-card-mult');
      expect(mult.props.children).toBe('↑1.5×');
      expect(mult.props.className).toContain('text-navy');
    });

    it('accent=true + 서울보다 쌈 → mult navy (gray-2 는 살구 바탕에서 안 보인다)', () => {
      renderCard({ accent: true, mult: 0.8 });
      expect(screen.getByTestId('fav-card-mult').props.className).toContain('text-navy');
    });

    it('accent=true → 영문명은 투명도 없이 gray', () => {
      renderCard({ accent: true });
      const sub = screen.getByTestId('fav-card-sub');
      expect(sub.props.className).toMatch(/text-gray(\s|$)/);
      expect(sub.props.style).toEqual(expect.objectContaining({ opacity: 1 }));
    });
  });

  describe('텍스트 렌더링', () => {
    it('도시명 / 영문명 / 국가코드 표시', () => {
      renderCard();
      expect(screen.getByText('밴쿠버')).toBeTruthy();
      expect(screen.getByText('Vancouver')).toBeTruthy();
      expect(screen.getByText('CA')).toBeTruthy();
    });

    it('영문명 sub opacity 0.7', () => {
      renderCard();
      const sub = screen.getByTestId('fav-card-sub');
      expect(sub.props.style).toEqual(
        expect.objectContaining({ opacity: 0.7 }),
      );
    });

    it('국가코드 박스 렌더', () => {
      renderCard();
      const countryBox = screen.getByTestId('fav-card-country-box');
      expect(countryBox).toBeTruthy();
    });

    it('star 아이콘 렌더', () => {
      renderCard();
      const star = screen.getByTestId('fav-card-star');
      expect(star).toBeTruthy();
    });
  });

  describe('인터랙션', () => {
    it('onPress 정의 시 탭 → cityId 전달', () => {
      const onPress = jest.fn();
      renderCard({ onPress });
      const card = screen.getByTestId('fav-card');
      fireEvent.press(card);
      expect(onPress).toHaveBeenCalledWith('vancouver');
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('onPress 미정의 시 비-탭 카드', () => {
      const { onPress: _, ...propsWithoutOnPress } = defaultProps;
      render(<FavCard {...propsWithoutOnPress} />);
      const card = screen.getByTestId('fav-card');
      expect(card.props.accessibilityRole).not.toBe('button');
    });

    it('onPress 정의 시 accessibilityLabel 에 도시명 포함 (PR #16 review 이슈 4)', () => {
      renderCard({ onPress: jest.fn(), cityName: '밴쿠버' });
      const button = screen.getByRole('button');
      expect(button.props.accessibilityLabel).toBe('밴쿠버 즐겨찾기 카드');
    });
  });

  describe('testID 전파', () => {
    it('testID 미지정 시 testID 속성 없음', () => {
      const { testID: _, ...propsWithoutTestID } = defaultProps;
      render(<FavCard {...propsWithoutTestID} />);
      expect(screen.queryByTestId('fav-card')).toBeNull();
    });
  });
});
