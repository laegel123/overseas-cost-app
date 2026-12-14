/**
 * 학비 — 학교 선택 시트.
 *
 * 도시의 등록된 학교 목록 + 마지막 행 "직접 입력" → 입력 모드 전환.
 * 저장 시 useTuitionChoiceStore.setTuitionChoice 호출 + dismiss.
 *
 * Props 의 cityTuition 은 도시 데이터 그대로. resolved 선택값은 시각 강조용.
 */

import * as React from 'react';

import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useShallow } from 'zustand/react/shallow';

import { convertToKRW, formatKRW } from '@/lib';
import { resolveTuitionChoice, useTuitionChoiceStore } from '@/store';
import { colors } from '@/theme/tokens';
import type { CityCostData, ExchangeRates } from '@/types/city';

import { BottomSheet } from './BottomSheet';
import { Body, Small, Tiny } from './typography/Text';

export type TuitionChoiceSheetProps = {
  visible: boolean;
  onDismiss: () => void;
  cityId: string;
  cityCurrency: string;
  cityTuition: CityCostData['tuition'];
  fx: ExchangeRates;
  /**
   * 열릴 때의 모드 (ADR-103 step 5). 서울 기준 상세는 학교 고르기를 화면 목록이 맡고
   * 시트를 여는 길이 "직접 입력" 줄뿐이라 `'custom'` 을 넘겨 입력 모드로 바로 연다.
   * 넘기지 않으면 종전 동작 (저장된 custom 선택이 있으면 custom, 아니면 목록) —
   * 도시끼리 모드의 선택 줄은 넘기지 않는다. 학교 데이터가 없는 도시는 입력이
   * silent fail 이라 이 prop 과 무관하게 목록(안내) 모드다.
   */
  initialMode?: Mode;
  testID?: string;
};

type Mode = 'list' | 'custom';

export function TuitionChoiceSheet({
  visible,
  onDismiss,
  cityId,
  cityCurrency,
  cityTuition,
  fx,
  initialMode,
  testID,
}: TuitionChoiceSheetProps): React.ReactElement {
  const { choice, setChoice, clearChoice } = useTuitionChoiceStore(
    useShallow((s) => ({
      choice: s.choices[cityId],
      setChoice: s.setTuitionChoice,
      clearChoice: s.clearTuitionChoice,
    })),
  );

  const resolved = resolveTuitionChoice(cityTuition, choice);

  const entries = cityTuition ?? [];
  const hasEntries = entries.length > 0;

  // PR #25 7차 review — Compare TUITION_CONFIG 가 entries=0 도시에서 custom 을
  // null 처리하는 것과 sheet 동작 사이의 비대칭 (Detail 만 표시) 차단. seoul
  // 호출에도 같은 tuitionChoice 가 패스되어 custom 우회 시 서울 학비 0원 정책
  // 위배 위험이 있어 sheet 단계에서 차단 (TaxChoiceSheet 와 동일 패턴).
  // `initialMode` 가 오면 그것이 이긴다 (ADR-103 step 5 — 화면의 "직접 입력" 줄).
  // entries=0 차단은 그보다 앞선다.
  const openMode: Mode = !hasEntries
    ? 'list'
    : initialMode ?? (choice?.kind === 'custom' ? 'custom' : 'list');
  const [mode, setMode] = React.useState<Mode>(openMode);
  const [draft, setDraft] = React.useState<string>(
    choice?.kind === 'custom' ? String(choice.annual) : '',
  );

  React.useEffect(() => {
    if (!visible) return;
    setMode(openMode);
    setDraft(choice?.kind === 'custom' ? String(choice.annual) : '');
  }, [visible, choice, openMode]);

  const handlePickPreset = (school: string) => {
    setChoice(cityId, { kind: 'preset', school });
    onDismiss();
  };

  const handleSaveCustom = () => {
    const n = Number(draft);
    if (!Number.isFinite(n) || n <= 0) return;
    setChoice(cityId, { kind: 'custom', annual: n });
    onDismiss();
  };

  const handleClearCustom = () => {
    // entries 유무와 무관하게 항상 choice 제거 — entries 가 있으면
    // resolveTuitionChoice 가 entries[0] 로 fallback 하고, 없어도 store 에 stale
    // custom 이 남아 시트 재오픈 시 custom 모드 자동 진입하는 무한 loop 방지
    // (PR #25 2차 review).
    clearChoice(cityId);
    setMode('list');
  };

  // custom 모드 입력 유효성 — 렌더당 1회 평가 (PR #25 2차 review: IIFE 제거).
  const draftNum = Number(draft);
  const isValidDraft = Number.isFinite(draftNum) && draftNum > 0;

  return (
    <BottomSheet
      visible={visible}
      onDismiss={onDismiss}
      title={mode === 'custom' ? '학비 직접 입력' : '학교 선택'}
      {...(testID !== undefined ? { testID } : {})}
    >
      {mode === 'list' ? (
        <ScrollView
          className="max-h-[420px]"
          showsVerticalScrollIndicator={false}
        >
          {entries.map((e) => {
            const isSelected =
              resolved !== null && !resolved.isCustom && resolved.school === e.school;
            const monthlyKRW = convertToKRW(e.annual / 12, cityCurrency, fx);
            return (
              <Pressable
                key={e.school}
                onPress={() => handlePickPreset(e.school)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                className={`flex-row items-center gap-3 px-3 py-3 rounded-card ${
                  isSelected ? 'bg-orange' : ''
                }`}
                testID={
                  testID !== undefined ? `${testID}-preset-${e.school}` : undefined
                }
              >
                <View
                  className={`w-9 h-9 items-center justify-center rounded-[10px] ${
                    isSelected ? 'bg-white' : 'bg-orange-soft'
                  }`}
                >
                  <Text style={{ fontSize: 18 }}>🎓</Text>
                </View>
                <View className="flex-1 min-w-0">
                  <Body
                    color={isSelected ? 'white' : 'navy'}
                    numberOfLines={1}
                    className="font-manrope-bold"
                  >
                    {e.school}
                  </Body>
                  <Tiny color={isSelected ? 'white' : 'gray-2'} numberOfLines={1}>
                    연 {e.annual.toLocaleString()} {cityCurrency} · 월 {formatKRW(monthlyKRW)}
                  </Tiny>
                </View>
              </Pressable>
            );
          })}

          {/* PR #25 4차 review — entries 없으면 구분선만 홀로 렌더되어 어색함. */}
          {entries.length > 0 ? (
            <View
              className="border-t border-line my-2"
              testID={testID !== undefined ? `${testID}-divider` : undefined}
            />
          ) : null}

          {/*
            PR #25 7차 review — entries=0 도시에서 custom 진입 차단. Compare
            TUITION_CONFIG 가 entries 가드를 가지고 있어 (서울 학비 0원 정책
            보호) Detail 에서만 표시되는 비대칭이 발생. TaxChoiceSheet 와 동일
            패턴으로 안내 + stale clear 경로 제공.
          */}
          {entries.length === 0 ? (
            <View
              className="px-3 py-3 rounded-card bg-orange-tint"
              testID={
                testID !== undefined ? `${testID}-custom-disabled` : undefined
              }
            >
              <Tiny color="orange">
                이 도시는 학비 데이터가 없어 직접 입력이 지원되지 않아요.
              </Tiny>
              {choice !== undefined ? (
                <Pressable
                  onPress={() => clearChoice(cityId)}
                  accessibilityRole="button"
                  className="mt-2"
                  testID={
                    testID !== undefined ? `${testID}-clear-stale` : undefined
                  }
                >
                  <Tiny color="gray-2" className="underline">
                    저장된 직접 입력값 초기화
                  </Tiny>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setMode('custom');
                if (choice?.kind === 'custom') {
                  setDraft(String(choice.annual));
                } else {
                  setDraft('');
                }
              }}
              accessibilityRole="button"
              className={`flex-row items-center gap-3 px-3 py-3 rounded-card ${
                resolved !== null && resolved.isCustom ? 'bg-orange' : ''
              }`}
              testID={testID !== undefined ? `${testID}-custom-row` : undefined}
            >
              <View
                className={`w-9 h-9 items-center justify-center rounded-[10px] ${
                  resolved !== null && resolved.isCustom ? 'bg-white' : 'bg-light'
                }`}
              >
                <Text style={{ fontSize: 18 }}>✏️</Text>
              </View>
              <View className="flex-1 min-w-0">
                <Body
                  color={resolved !== null && resolved.isCustom ? 'white' : 'navy'}
                  className="font-manrope-bold"
                >
                  직접 입력
                </Body>
                <Tiny
                  color={resolved !== null && resolved.isCustom ? 'white' : 'gray-2'}
                >
                  {resolved !== null && resolved.isCustom
                    ? `연 ${resolved.annual.toLocaleString()} ${cityCurrency}`
                    : '연 학비를 직접 입력해요'}
                </Tiny>
              </View>
            </Pressable>
          )}
        </ScrollView>
      ) : (
        <View className="gap-4">
          <View className="gap-1">
            <Small color="navy" className="font-manrope-bold">
              연 학비 ({cityCurrency})
            </Small>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              keyboardType="numeric"
              placeholder="예: 12000"
              placeholderTextColor={colors.gray2}
              accessibilityLabel="연 학비"
              className="bg-light-2 rounded-card px-4 py-3 text-body text-navy"
              testID={testID !== undefined ? `${testID}-custom-input` : undefined}
            />
            <Tiny color="gray-2">
              0보다 큰 숫자를 입력하세요. 환율로 자동 환산됩니다.
            </Tiny>
          </View>

          <View className="flex-row gap-2">
            <Pressable
              onPress={() => setMode('list')}
              accessibilityRole="button"
              className="flex-1 items-center justify-center py-3 rounded-button bg-light"
              testID={testID !== undefined ? `${testID}-back` : undefined}
            >
              <Body color="navy" className="font-manrope-bold">
                ← 학교 목록
              </Body>
            </Pressable>
            <Pressable
              onPress={handleSaveCustom}
              accessibilityRole="button"
              accessibilityState={{ disabled: !isValidDraft }}
              className={`flex-1 items-center justify-center py-3 rounded-button ${
                isValidDraft ? 'bg-orange' : 'bg-orange-soft'
              }`}
              testID={testID !== undefined ? `${testID}-save` : undefined}
            >
              <Body color="white" className="font-manrope-bold">
                저장
              </Body>
            </Pressable>
          </View>

          {choice?.kind === 'custom' ? (
            <Pressable
              onPress={handleClearCustom}
              accessibilityRole="button"
              testID={testID !== undefined ? `${testID}-clear` : undefined}
            >
              <Tiny color="gray-2" className="text-center">
                초기화 (등록된 학교 첫 항목으로)
              </Tiny>
            </Pressable>
          ) : null}
        </View>
      )}
    </BottomSheet>
  );
}
