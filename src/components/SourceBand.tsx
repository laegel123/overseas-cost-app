/**
 * SourceBand — 출처 띠 (ADR-102 → ADR-103 공용 부품).
 *
 * 짧은 기관 이름(굵게) + 영문 이름(옅게) 한 줄 + 마지막 줄 "11월 8일 갱신". 이름이 띠 폭을
 * 넘으면 `…` 로 자르지 않고 다음 줄로 넘긴다 (학비의 학교 이름 나열). 표 번호·
 * 라이선스 머리말·추정치 안내는 내지 않는다 — 전체 표기는 출처 화면
 * (`/sources/[cityId]`) 에 그대로 있다. 출처를 눌러 여는 동작이 없으므로 `›` 도 없다.
 *
 * 묶음은 호출부가 만든다 — 서울 모드는 묶음 1개(도시 이름 소제목 없음), 도시끼리 모드는
 * 묶음 2개 + 도시 이름 소제목 (ADR-076·ADR-089). 소제목을 그릴지는 `showGroupNames` 다.
 * 단, 묶음들의 기관이 **완전히 같으면** 소제목 없이 한 번만 적는다 (ADR-103) — 같은 나라
 * 두 도시에서 같은 기관 목록이 두 번 나오지 않게. 일부만 겹치면 도시별로 적는다.
 *
 * 기관 이름 해석은 `resolveSourceAgencies` (`src/lib/sourceAgency.ts`) 책임 — 띠는
 * 그리기만 한다.
 */

import * as React from 'react';

import { View } from 'react-native';

import { formatMonthDay, resolveSourceAgencies } from '@/lib';
import type { CitySource } from '@/types/city';

import { InfoBand } from './InfoBand';
import { Small, Tiny } from './typography/Text';

export type SourceBandGroup = {
  /** 도시 id — 묶음 testID 에 쓴다. */
  id: string;
  /** 도시 한글 이름 — `showGroupNames` 일 때 소제목. */
  name: string;
  sources: readonly Pick<CitySource, 'name' | 'url'>[];
};

export type SourceBandProps = {
  /**
   * 서울 모드 = 묶음 1개(도시 이름 소제목 없음), 도시끼리 모드 = 묶음 2개(도시 이름 소제목).
   * 소제목을 그릴지는 `showGroupNames` 로 호출부가 정한다.
   */
  groups: readonly SourceBandGroup[];
  showGroupNames: boolean;
  /** ISO 시각. null 이면 "갱신일 ?" */
  lastSync: string | null;
  /** 띠 `<testID>` · 묶음 `<testID>-city-<도시 id>` · 날짜 `<testID>-date`. */
  testID?: string;
  /**
   * 기관 줄 testID 의 머리 — `<rowTestID>-<n>`, 묶음 이름을 그리면
   * `<rowTestID>-<도시 id>-<n>`. 띠(`detail-sources`)와 줄(`detail-source`)의
   * 기존 testID 가 단수/복수로 갈려 있어 따로 받는다.
   */
  rowTestID?: string;
};

/** 기관 줄 묶음. 출처가 없으면 안내 한 줄. */
function renderSources(
  sources: readonly Pick<CitySource, 'name' | 'url'>[],
  rowTestID: string | undefined,
): React.ReactNode {
  if (sources.length === 0) return <Small color="gray-2">출처 정보가 없어요</Small>;
  return resolveSourceAgencies(sources).map((agency, idx) => (
    <Small
      key={agency.ko}
      color="navy"
      className="font-manrope-bold"
      {...(rowTestID !== undefined ? { testID: `${rowTestID}-${idx}` } : {})}
    >
      {agency.ko}
      {agency.en !== null && <Small color="gray-2">{` ${agency.en}`}</Small>}
    </Small>
  ));
}

/** 모든 묶음의 기관(짧은 이름)이 같은 집합인가 — 출처가 없는 묶음이 있으면 합치지 않는다. */
function haveSameAgencies(groups: readonly SourceBandGroup[]): boolean {
  const keys = groups.map((g) =>
    resolveSourceAgencies(g.sources)
      .map((a) => a.ko)
      .sort()
      .join('\n'),
  );
  return keys.length > 1 && keys[0] !== '' && keys.every((k) => k === keys[0]);
}

export function SourceBand({
  groups,
  showGroupNames,
  lastSync,
  testID,
  rowTestID,
}: SourceBandProps): React.ReactElement {
  const [first] = groups;
  if (showGroupNames && first !== undefined && haveSameAgencies(groups)) {
    groups = [first];
    showGroupNames = false;
  }
  return (
    <InfoBand tag="출처" {...(testID !== undefined ? { testID } : {})}>
      {groups.map((group) =>
        showGroupNames ? (
          <View
            key={group.id}
            {...(testID !== undefined ? { testID: `${testID}-city-${group.id}` } : {})}
          >
            <Tiny color="gray-2" className="font-manrope-bold">
              {group.name}
            </Tiny>
            {renderSources(
              group.sources,
              rowTestID === undefined ? undefined : `${rowTestID}-${group.id}`,
            )}
          </View>
        ) : (
          <React.Fragment key={group.id}>
            {renderSources(group.sources, rowTestID)}
          </React.Fragment>
        ),
      )}
      <Tiny {...(testID !== undefined ? { testID: `${testID}-date` } : {})}>
        {lastSync ? `${formatMonthDay(lastSync)} 갱신` : '갱신일 ?'}
      </Tiny>
    </InfoBand>
  );
}
