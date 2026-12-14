/**
 * Settings 화면 — 데이터 최신화 카드 + 사용 통계 + 메뉴.
 *
 * design/README.md §5 (Settings) 구현. 페르소나 개념 제거 (ADR-067) — 기존 페르소나
 * 배지 대신 데이터 최신화 카드로 교체.
 * - Data refresh card: navy 히어로 시각 + 마지막 동기화 시각 + 새로고침 버튼
 * - Stat cards: 즐겨찾기 / 최근 본 / 도시 DB count
 * - Menu list: MenuRow 4개 (출처 / 피드백 / 개인정보 / 앱 정보 dim) + 조건부 1개(광고 개인정보 설정,
 *   EEA 등 `privacyOptionsRequired` 만 — TCF 동의 철회 진입점, ADR-077)
 * - Footer: Made with ♥ in Seoul · 2026
 *
 * 출처·개인정보 메뉴는 앱 내부 화면(`/sources`, `/privacy`)으로 push 한다 (ADR-071 —
 * 기존 GitHub 마크다운 / GitHub Pages 외부 링크 대체). 앱 밖으로 나가는 것은 피드백
 * mailto 뿐이며 Linking.openURL 경유. 데이터 새로고침은 refreshCache (내부에서 refreshFx 포함).
 */

import * as React from 'react';

import { Alert, Pressable, View } from 'react-native';

// eslint-disable-next-line import/no-named-as-default
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';

import { Icon } from '@/components/Icon';
import { MenuRow } from '@/components/MenuRow';
import { Screen, TAB_SCREEN_EDGES } from '@/components/Screen';
import { H1, H3, Tiny } from '@/components/typography/Text';
import {
  countUniqueSources,
  formatShortDate,
  getAllCities,
  refreshCache,
  showPrivacyOptionsForm,
} from '@/lib';
import { openURL } from '@/lib/linking';
import { useAdsStore } from '@/store';
import { useFavoritesStore } from '@/store/favorites';
import { useRecentStore } from '@/store/recent';
import { useSettingsStore } from '@/store/settings';
import { colors } from '@/theme/tokens';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
const FEEDBACK_EMAIL = 'laegel1@gmail.com';

type RefreshState = 'idle' | 'loading' | 'error';

export default function SettingsScreen(): React.ReactElement {
  const router = useRouter();
  const favoriteIds = useFavoritesStore((s) => s.cityIds);
  const recentIds = useRecentStore((s) => s.cityIds);
  const lastSync = useSettingsStore((s) => s.lastSync);
  const updateLastSync = useSettingsStore((s) => s.updateLastSync);
  const privacyOptionsRequired = useAdsStore((s) => s.privacyOptionsRequired);

  const [refreshState, setRefreshState] = React.useState<RefreshState>('idle');

  // refreshCache 성공 시 외부 (data.ts citiesInMemory) 상태가 갱신되며 lastSync 도
  // 같은 흐름에서 갱신된다. ESLint 의 exhaustive-deps 는 외부 모듈 상태를 모르므로
  // lastSync 를 dep 으로 명시하고 경고를 의도적으로 무시.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const citiesCount = React.useMemo(() => Object.keys(getAllCities()).length, [lastSync]);

  // 출처 수도 같은 외부 상태(citiesInMemory)에서 나오는 런타임 실측값이라 citiesCount 와
  // 동일한 방식으로 lastSync 에 물린다 (ADR-071 결정 2 — 출처 유형 총수 큐레이션 상수 대체).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sourceCount = React.useMemo(() => countUniqueSources(), [lastSync]);

  const handleRefresh = React.useCallback(async () => {
    setRefreshState('loading');
    const result = await refreshCache();
    if (result.ok) {
      updateLastSync(result.lastSync);
      setRefreshState('idle');
    } else {
      setRefreshState('error');
    }
  }, [updateLastSync]);

  const safeOpenURL = React.useCallback(async (url: string, failMessage: string) => {
    try {
      await openURL(url);
    } catch {
      Alert.alert('링크 열기 실패', failMessage);
    }
  }, []);

  const handleDataSources = React.useCallback(() => {
    router.push('/sources');
  }, [router]);

  const handleFeedback = React.useCallback(() => {
    const subject = encodeURIComponent('살까말까 피드백');
    void safeOpenURL(
      `mailto:${FEEDBACK_EMAIL}?subject=${subject}`,
      '이메일 앱을 찾을 수 없습니다.',
    );
  }, [safeOpenURL]);

  const handlePrivacy = React.useCallback(() => {
    router.push('/privacy');
  }, [router]);

  const handleAdsPrivacy = React.useCallback(async () => {
    try {
      await showPrivacyOptionsForm();
    } catch {
      Alert.alert('알림', '광고 설정 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }, []);

  const formatLastSync = React.useCallback((): string => {
    if (refreshState === 'loading') return '갱신 중...';
    if (refreshState === 'error') return '갱신 실패';
    // 신규 설치 — 한 번도 동기화하지 않음 (번들 시드 사용 중).
    if (lastSync === null) return '동기화 전';
    // formatShortDate 재사용 — UTC 기준 (lastSync 가 UTC ISO 문자열이라 표시도 동일).
    try {
      return formatShortDate(lastSync);
    } catch {
      return '동기화 전';
    }
  }, [refreshState, lastSync]);

  return (
    <Screen scroll edges={TAB_SCREEN_EDGES} testID="settings-screen">
      {/* Header */}
      <View className="flex-row items-center justify-between pt-2 pb-4">
        <H1>설정</H1>
        {/* 더 보기 메뉴는 v1.x — 현재는 시각 stub. button role 미부여 (스크린 리더 혼동 방지). */}
        <View
          className="w-9 h-9 rounded-icon-sm items-center justify-center bg-light"
          accessible={false}
          importantForAccessibility="no"
          testID="settings-more-btn"
        >
          <Icon name="more" size={22} color={colors.gray2} />
        </View>
      </View>

      {/* Data Refresh Card — 마지막 동기화 시각 + 새로고침 (ADR-067) */}
      <View
        className="bg-orange-soft rounded-hero-lg p-hero-pad mb-4"
        testID="data-refresh-card"
      >
        <View className="flex-row items-center gap-3">
          <View className="w-14 h-14 rounded-hero-icon bg-orange items-center justify-center">
            <Icon
              name="refresh"
              size={28}
              color={colors.white}
              testID="data-refresh-icon"
            />
          </View>
          <View className="flex-1">
            <H3 color="navy" testID="data-refresh-title">
              데이터 최신화
            </H3>
            <Tiny color="navy" className="opacity-70" testID="data-refresh-last-sync">
              {formatLastSync()}
            </Tiny>
          </View>
          <Pressable
            onPress={handleRefresh}
            disabled={refreshState === 'loading'}
            className="px-3 py-1.5 rounded-btn bg-white/60 border border-navy/15"
            accessibilityRole="button"
            accessibilityLabel="데이터 새로고침"
            testID="data-refresh-btn"
          >
            <Tiny color="navy">새로고침</Tiny>
          </Pressable>
        </View>
      </View>

      {/* Stat Cards */}
      <View className="flex-row gap-2 mb-4" testID="stat-cards">
        <StatCard value={favoriteIds.length} label="즐겨찾기" testID="stat-favorites" />
        <StatCard value={recentIds.length} label="최근 본" testID="stat-recent" />
        <StatCard value={citiesCount} label="도시 DB" testID="stat-cities" />
      </View>

      {/* Menu List */}
      <View className="rounded-card-lg overflow-hidden bg-white border border-line mb-4">
        <MenuRow
          icon="book"
          label="데이터 출처 보기"
          rightText={`${sourceCount}개`}
          onPress={handleDataSources}
          testID="menu-sources"
        />
        <MenuRow
          icon="mail"
          label="피드백 보내기"
          onPress={handleFeedback}
          testID="menu-feedback"
        />
        <MenuRow
          icon="shield"
          label="개인정보 처리방침"
          onPress={handlePrivacy}
          testID="menu-privacy"
        />
        {privacyOptionsRequired && (
          <MenuRow
            icon="shield"
            label="광고 개인정보 설정"
            onPress={handleAdsPrivacy}
            testID="menu-ads-privacy"
          />
        )}
        <MenuRow
          icon="info"
          label="앱 정보"
          rightText={`v${APP_VERSION}`}
          variant="dim"
          isLast
          showChevron={false}
          testID="menu-app-info"
        />
      </View>

      {/* Footer */}
      <View className="items-center py-4">
        <Tiny testID="footer-text">Made with ♥ in Seoul · 2026</Tiny>
      </View>
    </Screen>
  );
}

type StatCardProps = {
  value: number;
  label: string;
  testID?: string;
};

function StatCard({ value, label, testID }: StatCardProps) {
  const valueTestID = testID !== undefined ? `${testID}-value` : undefined;
  return (
    <View
      className="flex-1 items-center py-card-pad rounded-card bg-white border border-line"
      testID={testID}
    >
      <H1 color="orange" {...(valueTestID !== undefined ? { testID: valueTestID } : {})}>
        {value}
      </H1>
      <Tiny>{label}</Tiny>
    </View>
  );
}
