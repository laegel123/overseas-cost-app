/**
 * docs/TESTING.md §9.20.0e — 출처 띠 공용 부품 (ADR-103).
 */

import { render, screen, within } from '@testing-library/react-native';

import { SourceBand, type SourceBandProps } from '../SourceBand';

const STATCAN = {
  name: 'Adapted from Statistics Canada, Table 18-10-0245-01 (주 평균 소매가 · 정적 추정치)',
  url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810024501',
};
const TRANSLINK = { name: 'TransLink', url: 'https://www.translink.ca/' };
const ESTAT = {
  name: 'e-Stat 住宅・土地統計調査 + static estimates',
  url: 'https://www.e-stat.go.jp/stat-search/files',
};

const defaultProps: SourceBandProps = {
  groups: [{ id: 'vancouver', name: '밴쿠버', sources: [STATCAN] }],
  showGroupNames: false,
  lastSync: '2026-11-08T00:00:00.000Z',
  testID: 'sources',
  rowTestID: 'source',
};

function renderBand(overrides: Partial<SourceBandProps> = {}) {
  return render(<SourceBand {...defaultProps} {...overrides} />);
}

describe('SourceBand', () => {
  it('묶음 1개 — 도시 이름 소제목 없이 기관 한글 이름(굵게) + 영문(옅게) 한 줄', () => {
    renderBand();
    const band = screen.getByTestId('sources');
    expect(within(band).getByText('출처')).toBeTruthy();
    expect(within(band).queryByText('밴쿠버')).toBeNull();

    const row = screen.getByTestId('source-0');
    expect(within(row).getByText(/^캐나다 통계청 Statistics Canada$/)).toBeTruthy();
    expect(row.props.className).toContain('font-manrope-bold');
    // 띠 폭을 넘는 이름은 `…` 로 자르지 않고 다음 줄로 넘긴다.
    expect(row.props.numberOfLines).toBeUndefined();
    expect(within(row).getByText(' Statistics Canada').props.className).toContain('text-gray-2');
    expect(screen.getByTestId('sources-date').props.children).toBe('11월 8일 갱신');
  });

  it('긴 출처 문자열은 내지 않는다 — 표 번호·머리말·추정치 안내 없음, `›` 없음', () => {
    renderBand();
    const band = screen.getByTestId('sources');
    expect(within(band).queryByText(/Table 18-10-0245-01/)).toBeNull();
    expect(within(band).queryByText(/Adapted from/)).toBeNull();
    expect(within(band).queryByText(/추정치/)).toBeNull();
    expect(within(band).queryByText(/›/)).toBeNull();
  });

  it('묶음 2개 + `showGroupNames` → 도시 이름 소제목 + 도시별 testID (ADR-076)', () => {
    renderBand({
      groups: [
        { id: 'vancouver', name: '밴쿠버', sources: [STATCAN, TRANSLINK] },
        { id: 'tokyo', name: '도쿄', sources: [ESTAT] },
      ],
      showGroupNames: true,
    });

    const vancouver = screen.getByTestId('sources-city-vancouver');
    expect(within(vancouver).getByText('밴쿠버')).toBeTruthy();
    expect(within(vancouver).getByText(/^캐나다 통계청/)).toBeTruthy();
    expect(within(vancouver).getByText(/^트랜스링크 TransLink$/)).toBeTruthy();
    expect(screen.getByTestId('source-vancouver-0')).toBeTruthy();
    expect(screen.getByTestId('source-vancouver-1')).toBeTruthy();

    const tokyo = screen.getByTestId('sources-city-tokyo');
    expect(within(tokyo).getByText('도쿄')).toBeTruthy();
    expect(within(tokyo).getByText(/^일본 총무성 통계국/)).toBeTruthy();
    expect(screen.getByTestId('source-tokyo-0')).toBeTruthy();
  });

  it('두 묶음의 기관이 완전히 같으면 → 도시 이름 없이 한 번만 (ADR-103)', () => {
    renderBand({
      groups: [
        { id: 'vancouver', name: '밴쿠버', sources: [STATCAN, TRANSLINK] },
        // 순서·표 번호가 달라도 기관이 같으면 같은 것으로 본다.
        { id: 'toronto', name: '토론토', sources: [TRANSLINK, { ...STATCAN, name: 'Statistics Canada' }] },
      ],
      showGroupNames: true,
    });
    const band = screen.getByTestId('sources');
    expect(within(band).queryByText('밴쿠버')).toBeNull();
    expect(within(band).queryByText('토론토')).toBeNull();
    expect(screen.queryByTestId('sources-city-vancouver')).toBeNull();
    expect(screen.queryByTestId('sources-city-toronto')).toBeNull();
    expect(within(band).getAllByText(/캐나다 통계청/)).toHaveLength(1);
    expect(screen.getByTestId('source-0')).toBeTruthy();
    expect(screen.getByTestId('source-1')).toBeTruthy();
    expect(screen.queryByTestId('source-2')).toBeNull();
  });

  it('기관이 일부만 겹치면 → 도시별 묶음 그대로', () => {
    renderBand({
      groups: [
        { id: 'vancouver', name: '밴쿠버', sources: [STATCAN, TRANSLINK] },
        { id: 'toronto', name: '토론토', sources: [STATCAN] },
      ],
      showGroupNames: true,
    });
    expect(screen.getByTestId('sources-city-vancouver')).toBeTruthy();
    expect(screen.getByTestId('sources-city-toronto')).toBeTruthy();
    expect(within(screen.getByTestId('sources')).getAllByText(/캐나다 통계청/)).toHaveLength(2);
  });

  it('두 묶음 모두 출처 0건 → 합치지 않고 도시별 안내', () => {
    renderBand({
      groups: [
        { id: 'vancouver', name: '밴쿠버', sources: [] },
        { id: 'toronto', name: '토론토', sources: [] },
      ],
      showGroupNames: true,
    });
    expect(screen.getAllByText('출처 정보가 없어요')).toHaveLength(2);
  });

  it('출처 0건 → 그 묶음만 "출처 정보가 없어요"', () => {
    renderBand({
      groups: [
        { id: 'vancouver', name: '밴쿠버', sources: [STATCAN] },
        { id: 'tokyo', name: '도쿄', sources: [] },
      ],
      showGroupNames: true,
    });
    expect(
      within(screen.getByTestId('sources-city-tokyo')).getByText('출처 정보가 없어요'),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('sources-city-vancouver')).queryByText('출처 정보가 없어요'),
    ).toBeNull();
  });

  it('묶음 1개 · 출처 0건 → 띠 안에 "출처 정보가 없어요"', () => {
    renderBand({ groups: [{ id: 'vancouver', name: '밴쿠버', sources: [] }] });
    expect(within(screen.getByTestId('sources')).getByText('출처 정보가 없어요')).toBeTruthy();
    expect(screen.queryByTestId('source-0')).toBeNull();
  });

  it('같은 기관을 가리키는 출처 2건 → 줄 1개 (중복 제거)', () => {
    renderBand({
      groups: [
        {
          id: 'vancouver',
          name: '밴쿠버',
          sources: [STATCAN, { name: 'Statistics Canada, Table 34-10-0133-01', url: STATCAN.url }],
        },
      ],
    });
    expect(screen.getByTestId('source-0')).toBeTruthy();
    expect(screen.queryByTestId('source-1')).toBeNull();
  });

  it('표에 없는 출처 → 줄인 이름만 (영문 없음)', () => {
    renderBand({
      groups: [
        {
          id: 'sydney',
          name: '시드니',
          sources: [
            {
              name: 'USyd · UNSW · Macquarie 공식 국제학생 학비 페이지 (정적 추정치)',
              url: 'https://www.sydney.edu.au/students/student-fees.html',
            },
          ],
        },
      ],
    });
    const row = screen.getByTestId('source-0');
    expect(
      within(row).getByText('USyd · UNSW · Macquarie'),
    ).toBeTruthy();
    expect(within(row).queryByText(/정적 추정치/)).toBeNull();
  });

  it('lastSync 없음 → "갱신일 ?"', () => {
    renderBand({ lastSync: null });
    expect(screen.getByTestId('sources-date').props.children).toBe('갱신일 ?');
  });

  it('testID·rowTestID 생략 → 하위 testID 도 없다', () => {
    render(
      <SourceBand
        groups={[{ id: 'vancouver', name: '밴쿠버', sources: [STATCAN] }]}
        showGroupNames={false}
        lastSync={null}
      />,
    );
    expect(screen.queryByTestId('sources')).toBeNull();
    expect(screen.queryByTestId('source-0')).toBeNull();
    expect(screen.getByText(/^캐나다 통계청/)).toBeTruthy();
    expect(screen.getByText('갱신일 ?')).toBeTruthy();
  });
});
