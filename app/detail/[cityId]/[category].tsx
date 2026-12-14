/**
 * Detail 화면 — 카테고리별 항목 단위 비교.
 *
 * design/README §4 + step1.md 구현. 페르소나 분기, Hot 규칙, 데이터 정책 모두 준수.
 *
 * Hot 판정은 isHot(mult) 단일 함수 (CLAUDE.md CRITICAL).
 *
 * 단일 선택 모드 (rent / tuition / tax):
 *   - rent: 인라인 행 탭으로 주거 형태 선택 (ADR-060)
 *   - tuition / tax: 화면 목록의 줄 탭으로 학교·연봉 선택 + 맨 아래 "직접 입력" 줄이
 *     바텀시트를 입력 모드로 연다 (ADR-061 + ADR-103 결정 7). 도시끼리 모드는 도시별
 *     선택 줄이 시트를 목록 모드로 연다.
 *
 * 기준 도시(왼쪽)는 query param `?base=<id>` 다 (ADR-089). 생략하거나 `seoul` 이면
 * **서울 모드** = 종전 동작과 완전히 동일. 서울이 아닌 기준 도시가 오면 도시끼리 모드:
 *   - 학비·세금은 **도시마다 선택 줄 1개** (`detail-picker-city-<도시 id>`). 줄을 누르면
 *     그 도시의 시트가 열리고, 값은 열마다 `choices[그 도시]` 로 따로 resolve 한다
 *     (한쪽 선택이 반대쪽 계산에 섞이면 비교가 거짓이 된다).
 *   - 비자는 양쪽 모두 실제 값 (서울 모드는 현행대로 왼쪽 0원).
 *   - 한쪽만 값이 없으면 그 값은 `—`, 배수 미표시, 합계에서 양쪽 모두 제외.
 *     0원으로 표시하지 않는다 ("무료" 로 오독됨 — CLAUDE.md 에러 삼킴 금지).
 *   - 출처는 도시별로 묶어 양쪽 모두 노출 (ADR-076 — 화면에 나온 값의 출처는 화면에).
 * 서울은 항상 왼쪽이다 — 서울이 대상으로 들어오면 서울 모드 주소로 정규화한다.
 *
 * **차이 목록 구성** (`DIFF_LIST_CATEGORIES` — 식비 ADR-102, 교통·월세 ADR-103): 환율 띠 →
 * 요약 카드 → 한 목록(기준선 막대) → 출처 띠. 금액은 전부 원 단위.
 * 아직 옮기지 않은 카테고리(비자)는 종전 구성 그대로다 (step 6).
 *
 * 그 가운데 **고르는 목록** (`PICK_LIST_CATEGORIES` — 월세): 목록 순서가 차이순이 아니라
 * 고정이고, 줄을 누르면 그 주거 형태가 선택되며(ADR-060), 요약 카드는 평균이 아니라
 * **고른 형태 하나**의 차이를 말한다.
 *
 * **금액 크기 목록 구성** (`AMOUNT_LIST_CATEGORIES` — 학비·세금의 **서울 기준 모드**,
 * ADR-103 결정 7): 서울 학비·세금이 정책상 0원이라 퍼센트의 기준이 없다. 서울과 견주지
 * 않고 그 도시 안에서 금액 크기만 보여 준다 — 환율 띠 → 금액 요약 카드 → 금액 크기 막대
 * 목록(`AmountRow`, 비싼 순서) → 출처 띠. 같은 두 카테고리라도 **도시끼리 모드**에서는
 * 양쪽에 실제 값이 있어 위 차이 목록을 쓴다.
 *
 * 하단 footer: AdBanner (ready 상태만, ADR-077)
 */

import * as React from 'react';

import { ActivityIndicator, Pressable, View } from 'react-native';

import { useLocalSearchParams, useRouter } from 'expo-router';

import { useShallow } from 'zustand/react/shallow';

import { AdBanner } from '@/components';
import { AmountRow } from '@/components/AmountRow';
import { AmountSummaryCard } from '@/components/cards/AmountSummaryCard';
import {
  DiffSummaryCard,
  type DiffSummaryCardProps,
} from '@/components/cards/DiffSummaryCard';
import { HeroCard } from '@/components/cards/HeroCard';
import { DiffRow } from '@/components/DiffRow';
import { ErrorView } from '@/components/ErrorView';
import { GroceryRow } from '@/components/GroceryRow';
import { RateBand } from '@/components/RateBand';
import { Screen } from '@/components/Screen';
import { SourceBand } from '@/components/SourceBand';
import { TaxChoiceSheet } from '@/components/TaxChoiceSheet';
import { TopBar } from '@/components/TopBar';
import { TuitionChoiceSheet } from '@/components/TuitionChoiceSheet';
import { Body, MonoLabel, Small, Tiny } from '@/components/typography/Text';
import {
  CATEGORY_LABEL,
  computeBarPcts,
  computeMultiplier,
  convertToKRW,
  fetchExchangeRates,
  formatKRW,
  formatKRWFull,
  formatMultiplier,
  formatShortDate,
  getCity,
  getLastSync,
  loadAllCities,
  summarizePriceDiffs,
  topicParticle,
} from '@/lib';
import {
  resolveRentChoice,
  resolveTaxChoice,
  resolveTuitionChoice,
  useRentChoiceStore,
  useTaxChoiceStore,
  useTuitionChoiceStore,
} from '@/store';
import type { RentChoice, TaxChoice, TuitionChoice } from '@/store';
import { colors } from '@/theme/tokens';
import type { CityCostData, ExchangeRates, SourceCategory } from '@/types/city';

/** 서울은 항상 기준(왼쪽)이다 (ADR-089). `?base=` 기본값이자 서울 모드 판정 기준. */
const SEOUL_ID = 'seoul';

/**
 * 도시끼리 모드에서 한쪽 값이 결측일 때의 표기. 0원으로 쓰지 않는다 — 서울이
 * 아닌 도시의 결측을 0원으로 보이면 "무료" 로 오독된다 (ADR-089).
 */
const MISSING_VALUE = '—';

/**
 * 도시끼리 모드의 학비·세금 비교 행 이름. 양쪽 항목 이름이 서로 달라 (UBC vs
 * 東京大学) 한 이름으로 묶을 수 없으므로 무엇의 금액인지만 적는다 (ADR-103).
 * 각 도시의 실제 선택 항목은 위 선택 줄에 적힌다.
 */
const PAIR_ROW_NAME = { tuition: '월 학비', tax: '월 세금' } as const;

const VALID_CATEGORIES = new Set<SourceCategory>([
  'rent',
  'food',
  'transport',
  'tuition',
  'tax',
  'visa',
]);

function isValidCategory(c: string | undefined): c is SourceCategory {
  return c !== undefined && VALID_CATEGORIES.has(c as SourceCategory);
}

/**
 * 차이 목록 구성(환율 띠 → 요약 카드 → 한 목록 → 출처 띠)을 **언제나** 쓰는 카테고리.
 * 식비가 ADR-102 로 먼저 옮겨왔고, ADR-103 이 범위를 넓혀 교통·월세가 더해졌다. 학비·
 * 세금은 **도시끼리 모드에서만** 이 구성이라 아래 `AMOUNT_LIST_CATEGORIES` 가 따로 있고,
 * 비자는 아직 옛 구성이라 어느 집합에도 없다 (step 6 에서 더한다).
 *
 * 이 구성을 쓰는 카테고리를 **같은 JSX** 가 그린다 — 트리를 복제하지 않는다. 그래서 목록·축의
 * testID 는 `detail-<카테고리>-list` / `-axis` 템플릿이고 리터럴(`detail-food-list`·
 * `detail-transport-list`·`detail-rent-list`·`detail-tuition-list`·`detail-tax-list`)은 이
 * 파일에 없다 — grep 으로 찾을 때 주의한다.
 */
const DIFF_LIST_CATEGORIES = new Set<SourceCategory>(['food', 'transport', 'rent']);

/**
 * 차이 목록 가운데 **고르는 목록** — 줄을 누르면 비교 기준이 바뀐다 (월세의 주거 형태,
 * ADR-060). 식비·교통과 달리 (1) 목록 순서가 고정이고 (2) 고른 줄에 표식이 붙고
 * (3) 요약 카드가 평균이 아니라 고른 줄 하나를 말한다 (ADR-103).
 */
const PICK_LIST_CATEGORIES = new Set<SourceCategory>(['rent']);

/**
 * **서울 기준 모드**에서 금액 크기 목록을 쓰는 카테고리 (ADR-103 결정 7) — 서울 학비·
 * 세금이 정책상 0원이라 퍼센트의 기준이 없다 (`priceDiff` 에 0 을 넣으면 throw).
 * 도시끼리 모드에서는 양쪽에 실제 값이 있으므로 차이 목록을 쓴다.
 */
const AMOUNT_LIST_CATEGORIES = new Set<SourceCategory>(['tuition', 'tax']);

type AmountCategory = 'tuition' | 'tax';

function isAmountCategory(c: SourceCategory): c is AmountCategory {
  return AMOUNT_LIST_CATEGORIES.has(c);
}

type Row = {
  key: string;
  emoji: string;
  name: string;
  /**
   * 기준 도시(왼쪽) 값 (KRW). `null` = 도시끼리 모드의 결측 → `—` 표기 + 배수
   * 미표시 (ADR-089). 서울 모드에서는 null 이 생기지 않는다 (서울 0원 정책은 숫자 0).
   */
  baseVal: number | null;
  /** 대상 도시(오른쪽) 값 (KRW). `null` 정책은 `baseVal` 과 동일. */
  cityVal: number | null;
};

/**
 * 도시끼리 모드의 도시별 선택 줄 (학비·세금) — ADR-089.
 */
type PickerCity = {
  /** 선택값 store 키 = 라우트 param 의 도시 id. */
  id: string;
  /** 줄 왼쪽 라벨 — 도시 한글명. */
  name: string;
  /** 현재 선택 항목 이름. `null` = 그 도시에 데이터가 없음. */
  choice: string | null;
};

type Section = {
  label: string;
  rows: Row[];
  emptyText?: string;
  /**
   * rent 인라인 단일 선택 — 사용자가 줄을 직접 탭해 주거 형태를 고른다 (ADR-060).
   */
  selectable?: boolean;
  /**
   * tuition / tax 시트 기반 단일 선택 — 행은 1개 (양쪽의 고른 값), 도시별 선택 줄이
   * 시트를 연다 (ADR-061). 서울 기준 모드는 섹션을 만들지 않으므로 (금액 크기 목록,
   * ADR-103 결정 7) 이 값이 채워진 섹션은 **도시끼리 모드에만** 있다.
   */
  pickerKind?: 'tuition' | 'tax';
  /**
   * ADR-089 — 도시끼리 모드의 도시별 선택 줄. 양쪽 모두 데이터가 없으면 빈 상태를
   * 한 번만 보여주므로 이 값도 비운다.
   */
  pickerCities?: PickerCity[];
};

/**
 * 도시끼리 모드의 추가 입력. `null` 이면 서울 모드 (종전 동작).
 */
type PairContext = {
  baseId: string;
  cityId: string;
  /** 기준 도시의 학비 선택값 — `choices[baseId]`. 대상 도시 값과 섞으면 비교가 거짓이 된다. */
  baseTuitionChoice: TuitionChoice | undefined;
  /** 기준 도시의 세금 선택값 — `choices[baseId]`. */
  baseTaxChoice: TaxChoice | undefined;
};


const FOOD_RESTAURANT_ROWS: { key: 'restaurantMeal' | 'cafe'; emoji: string; name: string }[] = [
  { key: 'restaurantMeal', emoji: '🍱', name: '식당 한 끼' },
  { key: 'cafe', emoji: '☕', name: '카페 음료' },
];

const FOOD_GROCERY_ROWS: { key: keyof CityCostData['food']['groceries']; emoji: string; name: string }[] = [
  { key: 'milk1L', emoji: '🥛', name: '우유 1L' },
  { key: 'eggs12', emoji: '🥚', name: '계란 12개' },
  { key: 'rice1kg', emoji: '🍚', name: '쌀 1kg' },
  { key: 'chicken1kg', emoji: '🍗', name: '닭고기 1kg' },
  { key: 'bread', emoji: '🍞', name: '식빵' },
  { key: 'onion1kg', emoji: '🧅', name: '양파 1kg' },
  { key: 'apple1kg', emoji: '🍎', name: '사과 1kg' },
  { key: 'ramen', emoji: '🍜', name: '라면' },
];

const RENT_ROWS: { key: keyof Pick<CityCostData['rent'], 'share' | 'studio' | 'oneBed' | 'twoBed'>; emoji: string; name: string }[] = [
  { key: 'share', emoji: '🛏️', name: '셰어하우스' },
  { key: 'studio', emoji: '🏠', name: '원룸·스튜디오' },
  { key: 'oneBed', emoji: '🏡', name: '1베드룸' },
  { key: 'twoBed', emoji: '🏘️', name: '2베드룸' },
];

const TRANSPORT_ROWS: { key: keyof CityCostData['transport']; emoji: string; name: string }[] = [
  { key: 'monthlyPass', emoji: '🎫', name: '대중교통 정기권' },
  { key: 'singleRide', emoji: '🚇', name: '1회권' },
  { key: 'taxiBase', emoji: '🚕', name: '택시 기본요금' },
];

/**
 * 한 행의 양쪽 값 (KRW). 반환 `null` = 행 자체 생략.
 *
 * - 서울 모드: 한쪽이라도 결측이면 행 생략 (현행 유지).
 * - 도시끼리 모드: 한쪽만 결측이면 그쪽을 `null` 로 남겨 `—` 로 표시한다 (ADR-089 —
 *   서울이 아닌 도시의 결측을 0원으로 꾸미지 않는다). 양쪽 결측은 행 생략.
 */
function rowValues(
  baseRaw: number | null | undefined,
  cityRaw: number | null | undefined,
  base: CityCostData,
  city: CityCostData,
  fx: ExchangeRates,
  isPair: boolean,
): Pick<Row, 'baseVal' | 'cityVal'> | null {
  const hasBase = baseRaw !== null && baseRaw !== undefined;
  const hasCity = cityRaw !== null && cityRaw !== undefined;
  if (isPair ? !hasBase && !hasCity : !hasBase || !hasCity) return null;
  return {
    baseVal:
      baseRaw !== null && baseRaw !== undefined
        ? convertToKRW(baseRaw, base.currency, fx)
        : null,
    cityVal:
      cityRaw !== null && cityRaw !== undefined
        ? convertToKRW(cityRaw, city.currency, fx)
        : null,
  };
}

/**
 * 차이 목록 구성의 금액 한 토막 — 원 단위 (ADR-103 결정 2). 결측(`null`)은 `—` 로
 * 적는다 (ADR-089 — 0원으로 꾸미지 않는다).
 */
function krwOrMissing(value: number | null | undefined): string {
  return value === null || value === undefined ? MISSING_VALUE : formatKRWFull(value);
}

/** 세금 행·선택 줄의 표시 이름 — `연봉 8,000만원 (직접 입력)`. */
function taxChoiceName(
  annualSalary: number,
  isCustom: boolean,
  currency: string,
  fx: ExchangeRates,
): string {
  const annualSalaryKRW = convertToKRW(annualSalary, currency, fx);
  return `연봉 ${formatKRW(annualSalaryKRW)}${isCustom ? ' (직접 입력)' : ''}`;
}

/**
 * 월 세금 (KRW). takeHomePctApprox 는 [0,1] 소수 (citySchema 검증 — 0.74 = 74%).
 * 세금 비율 = 1 - takeHome (PR #25 review 반영 — 이전 `/100` 은 명백한 버그).
 */
function monthlyTaxKRW(
  annualSalary: number,
  takeHomePctApprox: number,
  currency: string,
  fx: ExchangeRates,
): number {
  return convertToKRW((annualSalary / 12) * (1 - takeHomePctApprox), currency, fx);
}

/** 금액 크기 목록의 한 줄 (ADR-103 결정 7 — 서울 기준 모드의 학비·세금). */
type AmountItem = {
  /** 행 testID 꼬리 (`detail-row-<key>`) — 종전 서울 모드 행 key 규칙 그대로. */
  key: string;
  /** 줄 왼쪽 이름 — 학교 이름(데이터의 `school` 그대로) 또는 연봉 표기. */
  name: string;
  /** 월 환산 금액 (KRW). 연 금액은 ×12 다 (학비는 연 ÷ 12 의 역산, 세금은 월 세금 ×12). */
  monthly: number;
  /** 이 줄을 눌렀을 때 store 에 넣을 선택값 — 학비면 학교, 세금이면 연봉. */
  choice:
    | { kind: 'preset'; school: string }
    | { kind: 'preset'; annualSalary: number };
};

/** 서울 기준 모드의 학비·세금 화면이 그릴 것 전부 (ADR-103 결정 7). */
type AmountList = {
  /** 목록 머리 글자 — "학교별 월 환산 학비" / "연봉별 월 세금 (대략)". */
  heading: string;
  /** 머리 오른쪽 개수 — 데이터 항목이 없으면 `null` ("0곳" 을 적지 않는다). */
  count: string | null;
  /** 데이터 항목을 **월 환산 금액이 큰 순서**로. "직접 입력" 줄은 화면이 맨 아래에 따로 붙인다. */
  items: AmountItem[];
  /**
   * 지금 고른 값. `null` = 고를 것이 없음 (빈 상태). `key === null` 은 **직접 입력**
   * 이라 `items` 안에 짝이 없다는 뜻이다. `annual` 은 월 금액 ×12 가 아니라 **원 값에서
   * 바로** 환산한다 (반올림한 월 금액을 12배 하면 몇 원이 어긋난다).
   */
  picked: { key: string | null; name: string; monthly: number; annual: number } | null;
  /** 막대 길이의 기준 — 직접 입력 값까지 넣은 월 금액 최댓값. */
  maxMonthly: number;
  emptyText: string;
};

/**
 * 서울 기준 모드의 학비·세금 목록 (ADR-103 결정 7). 서울과 견주지 않으므로 기준 도시
 * 값·퍼센트·`priceDiff` 가 등장하지 않는다 — 그 도시 안의 금액 크기만 만든다.
 *
 * 순수 함수 — 선택값은 `resolveTuitionChoice`·`resolveTaxChoice` 단일 정책을 그대로 쓴다
 * (세금의 custom 은 entries 가 없으면 `null` — 시트의 silent fail 차단과 같은 규칙).
 */
function buildAmountList(
  category: AmountCategory,
  city: CityCostData,
  fx: ExchangeRates,
  tuitionChoice: TuitionChoice | undefined,
  taxChoice: TaxChoice | undefined,
): AmountList {
  if (category === 'tuition') {
    const entries = city.tuition ?? [];
    const resolved = resolveTuitionChoice(city.tuition, tuitionChoice);
    const items: AmountItem[] = entries
      .map((e) => ({
        key: `tuition-${e.school}`,
        name: e.school,
        monthly: convertToKRW(e.annual / 12, city.currency, fx),
        choice: { kind: 'preset' as const, school: e.school },
      }))
      .sort((a, b) => b.monthly - a.monthly);
    const picked =
      resolved === null
        ? null
        : {
            key: resolved.isCustom ? null : `tuition-${resolved.school}`,
            // resolved.school 은 custom 일 때 이미 '직접 입력' 문자열 (resolver 정책).
            name: resolved.school,
            monthly: convertToKRW(resolved.annual / 12, city.currency, fx),
            annual: convertToKRW(resolved.annual, city.currency, fx),
          };
    return {
      heading: '학교별 월 환산 학비',
      count: entries.length > 0 ? `${entries.length}곳` : null,
      items,
      picked,
      maxMonthly: Math.max(0, ...items.map((i) => i.monthly), picked?.monthly ?? 0),
      emptyText: '학비 데이터가 아직 준비되지 않았어요.',
    };
  }

  const entries = city.tax ?? [];
  const resolved = resolveTaxChoice(city.tax, taxChoice);
  const items: AmountItem[] = entries
    .map((e) => ({
      key: `tax-${e.annualSalary}`,
      name: taxChoiceName(e.annualSalary, false, city.currency, fx),
      monthly: monthlyTaxKRW(e.annualSalary, e.takeHomePctApprox, city.currency, fx),
      choice: { kind: 'preset' as const, annualSalary: e.annualSalary },
    }))
    .sort((a, b) => b.monthly - a.monthly);
  const picked =
    resolved === null
      ? null
      : {
          key: resolved.isCustom ? null : `tax-${resolved.annualSalary}`,
          name: taxChoiceName(
            resolved.annualSalary,
            resolved.isCustom,
            city.currency,
            fx,
          ),
          monthly: monthlyTaxKRW(
            resolved.annualSalary,
            resolved.takeHomePctApprox,
            city.currency,
            fx,
          ),
          annual: convertToKRW(
            resolved.annualSalary * (1 - resolved.takeHomePctApprox),
            city.currency,
            fx,
          ),
        };
  return {
    heading: '연봉별 월 세금 (대략)',
    count: entries.length > 0 ? `${entries.length}개` : null,
    items,
    picked,
    maxMonthly: Math.max(0, ...items.map((i) => i.monthly), picked?.monthly ?? 0),
    emptyText: '세금 데이터가 아직 준비되지 않았어요.',
  };
}

function buildSections(
  category: SourceCategory,
  base: CityCostData,
  city: CityCostData,
  fx: ExchangeRates,
  tuitionChoice: TuitionChoice | undefined,
  taxChoice: TaxChoice | undefined,
  pair: PairContext | null,
): Section[] {
  const isPair = pair !== null;

  if (category === 'food') {
    const restaurant: Row[] = FOOD_RESTAURANT_ROWS.map((r) => ({
      key: r.key,
      emoji: r.emoji,
      name: r.name,
      baseVal: convertToKRW(base.food[r.key], base.currency, fx),
      cityVal: convertToKRW(city.food[r.key], city.currency, fx),
    }));

    const grocery: Row[] = FOOD_GROCERY_ROWS.flatMap((r) => {
      const vals = rowValues(
        base.food.groceries[r.key],
        city.food.groceries[r.key],
        base,
        city,
        fx,
        isPair,
      );
      if (vals === null) return [];
      return [
        {
          key: String(r.key),
          emoji: r.emoji,
          name: r.name,
          ...vals,
        },
      ];
    });

    return [
      { label: '외식', rows: restaurant },
      { label: '식재료', rows: grocery },
    ];
  }

  if (category === 'rent') {
    const rows: Row[] = RENT_ROWS.flatMap((r) => {
      const vals = rowValues(base.rent[r.key], city.rent[r.key], base, city, fx, isPair);
      if (vals === null) return [];
      return [
        {
          key: r.key,
          emoji: r.emoji,
          name: r.name,
          ...vals,
        },
      ];
    });
    return [
      {
        label: '주거 형태',
        rows,
        emptyText: '주거 데이터가 아직 준비되지 않았어요.',
        selectable: true,
      },
    ];
  }

  if (category === 'transport') {
    const rows: Row[] = TRANSPORT_ROWS.map((r) => ({
      key: r.key,
      emoji: r.emoji,
      name: r.name,
      baseVal: convertToKRW(base.transport[r.key], base.currency, fx),
      cityVal: convertToKRW(city.transport[r.key], city.currency, fx),
    }));
    return [{ label: '교통 수단', rows }];
  }

  if (category === 'tuition') {
    // ADR-061 — 합산 비교는 의미 없어 사용자 선택 1개를 단일 출처로.
    const label = '학교 (월 환산)';
    const emptyText = '학비 데이터가 아직 준비되지 않았어요.';
    // 서울 기준 모드는 **금액 크기 목록**이라 섹션을 만들지 않는다 (ADR-103 결정 7 —
    // 서울이 0원이라 견주지 않는다). 화면이 `buildAmountList` 로 따로 그린다.
    if (pair === null) return [];
    const resolved = resolveTuitionChoice(city.tuition, tuitionChoice);

    // ADR-089 도시끼리 — 열마다 그 도시의 선택값으로 resolve.
    const resolvedBase = resolveTuitionChoice(base.tuition, pair.baseTuitionChoice);
    if (resolvedBase === null && resolved === null) {
      // 양쪽 모두 데이터 없음 → 빈 상태 1회 (선택 줄 없음 — 열어도 안내 문구뿐).
      return [{ label, rows: [], emptyText, pickerKind: 'tuition' }];
    }
    const basePick =
      resolvedBase === null
        ? null
        : {
            choice: resolvedBase.school,
            value: convertToKRW(resolvedBase.annual / 12, base.currency, fx),
          };
    const cityPick =
      resolved === null
        ? null
        : {
            choice: resolved.school,
            value: convertToKRW(resolved.annual / 12, city.currency, fx),
          };
    return [
      {
        label,
        rows: [
          {
            key: 'tuition-pair',
            emoji: '🎓',
            name: PAIR_ROW_NAME.tuition,
            baseVal: basePick?.value ?? null,
            cityVal: cityPick?.value ?? null,
          },
        ],
        pickerKind: 'tuition',
        pickerCities: [
          { id: pair.baseId, name: base.name.ko, choice: basePick?.choice ?? null },
          { id: pair.cityId, name: city.name.ko, choice: cityPick?.choice ?? null },
        ],
      },
    ];
  }

  if (category === 'tax') {
    // ADR-061 — 사용자 연봉 1개 선택. 서울 기준 모드는 학비와 같은 이유로 섹션이 없다
    // (금액 크기 목록 — ADR-103 결정 7).
    const label = '월 세금 (대략)';
    const emptyText = '세금 데이터가 아직 준비되지 않았어요.';
    if (pair === null) return [];
    const resolved = resolveTaxChoice(city.tax, taxChoice);

    // ADR-089 도시끼리 — 학비와 같은 구조 (코드 경로 공유). v1.0 실데이터는 21개
    // 도시 모두 tax 가 비어 있어 아래 분기는 fixture 로만 검증된다.
    const resolvedBase = resolveTaxChoice(base.tax, pair.baseTaxChoice);
    if (resolvedBase === null && resolved === null) {
      return [{ label, rows: [], emptyText, pickerKind: 'tax' }];
    }
    const basePick =
      resolvedBase === null
        ? null
        : {
            choice: taxChoiceName(
              resolvedBase.annualSalary,
              resolvedBase.isCustom,
              base.currency,
              fx,
            ),
            value: monthlyTaxKRW(
              resolvedBase.annualSalary,
              resolvedBase.takeHomePctApprox,
              base.currency,
              fx,
            ),
          };
    const cityPick =
      resolved === null
        ? null
        : {
            choice: taxChoiceName(
              resolved.annualSalary,
              resolved.isCustom,
              city.currency,
              fx,
            ),
            value: monthlyTaxKRW(
              resolved.annualSalary,
              resolved.takeHomePctApprox,
              city.currency,
              fx,
            ),
          };
    return [
      {
        label,
        rows: [
          {
            key: 'tax-pair',
            emoji: '💼',
            name: PAIR_ROW_NAME.tax,
            baseVal: basePick?.value ?? null,
            cityVal: cityPick?.value ?? null,
          },
        ],
        pickerKind: 'tax',
        pickerCities: [
          { id: pair.baseId, name: base.name.ko, choice: basePick?.choice ?? null },
          { id: pair.cityId, name: city.name.ko, choice: cityPick?.choice ?? null },
        ],
      },
    ];
  }

  // visa
  const visaEmptyText = '비자 데이터가 아직 준비되지 않았어요.';

  if (pair === null) {
    // 서울 모드 — 서울 비자 데이터 부재 정책 (baseVal=0) 현행 유지.
    const visa = city.visa;
    if (!visa) {
      return [
        {
          label: CATEGORY_LABEL.visa,
          rows: [],
          emptyText: visaEmptyText,
        },
      ];
    }
    const rows: Row[] = [];
    const fee = visa.studentApplicationFee ?? visa.workApplicationFee;
    if (fee !== undefined) {
      rows.push({
        key: 'visa-fee',
        emoji: '🛂',
        name: '비자 신청 수수료',
        baseVal: 0,
        cityVal: convertToKRW(fee, city.currency, fx),
      });
    }
    if (visa.settlementApprox !== undefined) {
      rows.push({
        key: 'visa-settle',
        emoji: '📦',
        name: '정착 비용 (대략)',
        baseVal: 0,
        cityVal: convertToKRW(visa.settlementApprox, city.currency, fx),
      });
    }
    return [
      {
        label: CATEGORY_LABEL.visa,
        rows,
        emptyText: visaEmptyText,
      },
    ];
  }

  // ADR-089 도시끼리 — 양쪽 모두 실제 값.
  const rows: Row[] = [];
  const feeVals = rowValues(
    base.visa ? base.visa.studentApplicationFee ?? base.visa.workApplicationFee : undefined,
    city.visa ? city.visa.studentApplicationFee ?? city.visa.workApplicationFee : undefined,
    base,
    city,
    fx,
    true,
  );
  if (feeVals !== null) {
    rows.push({
      key: 'visa-fee',
      emoji: '🛂',
      name: '비자 신청 수수료',
      ...feeVals,
    });
  }
  const settleVals = rowValues(
    base.visa?.settlementApprox,
    city.visa?.settlementApprox,
    base,
    city,
    fx,
    true,
  );
  if (settleVals !== null) {
    rows.push({
      key: 'visa-settle',
      emoji: '📦',
      name: '정착 비용 (대략)',
      ...settleVals,
    });
  }
  return [
    {
      label: CATEGORY_LABEL.visa,
      rows,
      emptyText: visaEmptyText,
    },
  ];
}

/**
 * 합계 모드 hero 값 — 한쪽만 결측인 행은 **양쪽 합계에서 모두** 제외한다 (ADR-089).
 * 결측을 0 으로 더하면 합계가 거짓이 된다. 서울 모드에서는 null 행이 생기지 않아
 * 종전과 같은 결과 (`counted` 도 행 수와 같다).
 */
function sumSections(sections: Section[]): {
  baseVal: number;
  cityVal: number;
  counted: number;
} {
  let baseVal = 0;
  let cityVal = 0;
  let counted = 0;
  for (const section of sections) {
    for (const row of section.rows) {
      if (row.baseVal === null || row.cityVal === null) continue;
      baseVal += row.baseVal;
      cityVal += row.cityVal;
      counted += 1;
    }
  }
  return { baseVal, cityVal, counted };
}

/**
 * 부제의 환율 한 토막 — `1 CAD = 980원`. 환율 결측은 `?` 로 가시화 (삼키지 않는다).
 * Compare 화면(`app/compare/[cityId].tsx`) 에 같은 함수가 있다 — 화면 로컬 표기
 * 규칙이라 lib 으로 올리지 않았다.
 *
 * 옛 구성 카테고리(`DIFF_LIST_CATEGORIES` 밖 — 월세·학비·세금·비자)의 제목 아래 부제
 * 전용이다. 새 구성의 환율 띠는 `RateBand` 가 `scaleRateUnit` 으로 1원 미만 통화의
 * 단위를 키운다 (ADR-102·ADR-103).
 */
function formatRateLabel(currency: string, fx: ExchangeRates): string {
  const rate = fx[currency];
  const rateDisplay = rate !== undefined ? Math.round(rate) : '?';
  return `1 ${currency} = ${rateDisplay}원`;
}

type DetailData = {
  /** 왼쪽 = 기준 도시. 서울 모드면 서울. */
  base: CityCostData;
  /** 오른쪽 = 대상 도시. */
  city: CityCostData;
  fx: ExchangeRates;
  lastSync: string | null;
};

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: DetailData };

export default function DetailScreen(): React.ReactElement {
  const { cityId, category, base } = useLocalSearchParams<{
    cityId: string;
    category: string;
    base?: string;
  }>();
  const router = useRouter();

  // ADR-089 — `?base=` 생략·빈 값 → 서울 모드 (종전 동작과 완전히 동일).
  const baseId = base !== undefined && base !== '' ? base : SEOUL_ID;
  const isCityPair = baseId !== SEOUL_ID;

  const [state, setState] = React.useState<DetailState>({ status: 'loading' });
  // ADR-060: rent — 전역 단일 선택. ADR-061: tuition/tax — 도시별 map.
  const { rentChoice, setRentChoice } = useRentChoiceStore(
    useShallow((s) => ({ rentChoice: s.rentChoice, setRentChoice: s.setRentChoice })),
  );
  const tuitionChoice = useTuitionChoiceStore((s) =>
    cityId ? s.choices[cityId] : undefined,
  );
  const taxChoice = useTaxChoiceStore((s) =>
    cityId ? s.choices[cityId] : undefined,
  );
  // ADR-103 결정 7 — 서울 기준 모드의 학비·세금은 화면 목록의 줄을 눌러 바로 고른다
  // (시트를 거치지 않는다). 선택은 시트와 같은 store 라 비교 화면이 곧바로 따라간다.
  const setTuitionChoice = useTuitionChoiceStore((s) => s.setTuitionChoice);
  const setTaxChoice = useTaxChoiceStore((s) => s.setTaxChoice);
  // ADR-089 — 기준 도시 열에는 기준 도시의 선택값을 쓴다. 서울 모드에서 서울은
  // 학비·세금 데이터가 없어 어느 선택값이든 null 로 떨어지므로 결과는 불변.
  const baseTuitionChoice = useTuitionChoiceStore((s) => s.choices[baseId]);
  const baseTaxChoice = useTaxChoiceStore((s) => s.choices[baseId]);

  // 시트 대상 도시 — tuition/tax 만. `null` = 닫힘. 도시끼리 모드는 선택 줄이 둘이라
  // boolean visibility 로는 "어느 도시의 시트" 를 표현할 수 없다 (ADR-089).
  // category 별로 1 시트만 사용 (Detail 은 한 카테고리 한 화면이라 동시 오픈 불가).
  const [sheetCityId, setSheetCityId] = React.useState<string | null>(null);

  // PR #25 7차 review — buildSections 는 카테고리·도시·환율·선택값에 의존하므로
  // 입력 동일 시 동일 결과 (순수). 외부 store 갱신으로 컴포넌트 리렌더가 일어나도
  // 의미 있는 입력 변화가 없으면 재계산 회피. ready 외 status 일 때는 빈 array
  // 반환 — 후속 코드는 ready 분기 안에서만 sections 사용.
  const sections = React.useMemo(() => {
    if (state.status !== 'ready') return [];
    if (!category || !isValidCategory(category)) return [];
    return buildSections(
      category as SourceCategory,
      state.data.base,
      state.data.city,
      state.data.fx,
      tuitionChoice,
      taxChoice,
      isCityPair && cityId
        ? { baseId, cityId, baseTuitionChoice, baseTaxChoice }
        : null,
    );
  }, [
    state,
    category,
    tuitionChoice,
    taxChoice,
    isCityPair,
    cityId,
    baseId,
    baseTuitionChoice,
    baseTaxChoice,
  ]);

  const handleBack = React.useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  // 서울이 대상(오른쪽)으로 들어온 주소는 서울 모드 주소로 정규화한다. 서울은
  // 학비·세금·비자가 정책상 0원이라 오른쪽에 두면 `0 ÷ 값` 배수가 되어
  // formatMultiplier·isHot 이 throw 한다 (ADR-089).
  const needsSeoulNormalize =
    cityId === SEOUL_ID && isCityPair && isValidCategory(category);

  React.useEffect(() => {
    if (!needsSeoulNormalize) return;
    router.replace(`/detail/${baseId}/${category}`);
    // router 는 expo-router 의 모듈 싱글턴이라 deps 에 넣을 필요가 없다 (테스트
    // mock 은 렌더마다 새 객체를 돌려줘 deps 에 넣으면 매 렌더 재실행된다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsSeoulNormalize, baseId, category]);

  React.useEffect(() => {
    if (!cityId || !category) {
      setState({ status: 'error', message: '잘못된 경로입니다' });
      return;
    }
    if (!isValidCategory(category)) {
      setState({ status: 'error', message: '알 수 없는 카테고리입니다' });
      return;
    }
    // 정규화 redirect 중 — loading 유지 (위 effect 가 화면을 교체한다).
    if (needsSeoulNormalize) return;
    if (baseId === cityId) {
      setState({ status: 'error', message: '같은 도시끼리는 비교할 수 없어요' });
      return;
    }

    let cancelled = false;

    async function load() {
      try {
        const [, fx, lastSync] = await Promise.all([
          loadAllCities(),
          fetchExchangeRates(),
          getLastSync(),
        ]);
        if (cancelled) return;

        const baseCity = getCity(baseId);
        const city = getCity(cityId as string);
        if (!baseCity) {
          setState({
            status: 'error',
            message:
              baseId === SEOUL_ID
                ? '서울 데이터를 찾을 수 없습니다'
                : '도시 데이터를 찾을 수 없습니다',
          });
          return;
        }
        if (!city) {
          setState({ status: 'error', message: '도시 데이터를 찾을 수 없습니다' });
          return;
        }
        setState({ status: 'ready', data: { base: baseCity, city, fx, lastSync } });
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : '데이터 로드 실패';
        setState({ status: 'error', message: msg });
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [cityId, category, baseId, needsSeoulNormalize]);

  if (state.status === 'loading') {
    return (
      <Screen testID="detail-screen-loading">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator
            size="large"
            color={colors.orange}
            accessibilityLabel="로딩 중"
          />
        </View>
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen testID="detail-screen-error">
        <ErrorView
          variant="screen"
          message={state.message}
          onRetry={handleBack}
          retryLabel="돌아가기"
        />
      </Screen>
    );
  }

  // category 는 isValidCategory 통과 후라 SourceCategory 로 단언 가능.
  // PR #25 7차 review — fx/city/lastSync 는 환율 표기 / 시트 props / 헤더 동기화에
  // 그대로 사용. baseCity 는 ADR-089 이후 제목·라벨·출처·시트에도 쓰인다.
  const cat = category as SourceCategory;
  const { base: baseCity, city, fx, lastSync } = state.data;

  // 단일 선택 섹션 (rent / 도시끼리 모드의 tuition·tax) — 요약 카드가 "고른 줄 1개" 를
  // 말한다. rent 는 줄 탭으로 고르고, 학비·세금은 도시별 선택 줄이 시트를 연다.
  const singlePickSection = sections.find((s) => s.selectable || s.pickerKind);

  const resolvedRentKey =
    singlePickSection?.selectable === true
      ? resolveRentChoice(city.rent, rentChoice)?.key
      : undefined;

  const selectedRow =
    singlePickSection !== undefined
      ? singlePickSection.selectable === true
        ? // rent: resolved key 로 row 매칭
          singlePickSection.rows.find((r) => r.key === resolvedRentKey) ??
          singlePickSection.rows[0]
        : // 도시끼리 모드의 tuition/tax: rows 가 항상 0 또는 1 개 (resolveX 결과)
          singlePickSection.rows[0]
      : undefined;

  // 합계 모드 — 도시끼리 모드에서 합산된 행이 하나도 없으면 (모든 행이 한쪽만
  // 결측) 양쪽 모두 `—`. 서울 모드는 종전대로 0 합계도 그대로 표시한다.
  // 옛 구성 트리에 남은 카테고리는 비자뿐이라 (학비·세금이 ADR-103 step 5 로 빠졌다)
  // 아래 hero 값은 **항상 합계**다 — 단일 선택 분기가 더는 이 트리에 오지 않는다.
  const totals = sumSections(sections);
  const hasSum = !isCityPair || totals.counted > 0;

  const baseHeroVal: number | null = hasSum ? totals.baseVal : null;
  const cityHeroVal: number | null = hasSum ? totals.cityVal : null;
  const totalMult: number | '신규' | null =
    baseHeroVal === null || cityHeroVal === null
      ? null
      : computeMultiplier(baseHeroVal, cityHeroVal);
  const { swPct, cwPct } = computeBarPcts(baseHeroVal ?? 0, cityHeroVal ?? 0);

  const syncDisplay = lastSync ? formatShortDate(lastSync) : '?';
  // 서울 모드 = 대상 도시 통화 1개 (현행 문자열 그대로).
  // 도시끼리 모드 = 두 도시 통화 모두. 같은 통화면 한 번만, KRW 는 생략 (ADR-089).
  const subtitleCurrencies = isCityPair
    ? [baseCity.currency, city.currency].filter(
        (c, i, arr) => c !== 'KRW' && arr.indexOf(c) === i,
      )
    : [city.currency];
  const subtitle = [
    ...subtitleCurrencies.map((c) => formatRateLabel(c, fx)),
    syncDisplay,
  ].join(' · ');

  const categoryLabel = CATEGORY_LABEL[cat];
  // 서울 기준 모드의 학비·세금 — 금액 크기 목록 (ADR-103 결정 7). 다른 화면에선 `null`.
  const amountList =
    !isCityPair && isAmountCategory(cat)
      ? buildAmountList(cat, city, fx, tuitionChoice, taxChoice)
      : null;
  // 도시끼리 모드의 학비·세금 — 차이 목록이되 목록이 한 줄(고른 항목)이고 그 위에
  // 도시별 선택 줄이 붙는다 (ADR-089).
  const isPairPick = isCityPair && isAmountCategory(cat);
  // ADR-102·ADR-103 — 차이순 한 목록. 묶음(식비의 외식·식재료)을 풀어 한 번에 정렬한다.
  const isDiffList = DIFF_LIST_CATEGORIES.has(cat) || isPairPick;
  // 월세는 고르는 목록 (ADR-060) — 아래에서 순서·요약 카드·줄 탭이 갈린다.
  const isPickList = PICK_LIST_CATEGORIES.has(cat);
  // 요약 카드가 평균이 아니라 **한 줄**을 말하는 화면 (월세의 고른 형태 / 학비·세금
  // 도시끼리의 고른 항목) — 개수 칩·최고/최저 줄 없이 금액 두 줄을 둔다 (ADR-103).
  const isRowSummary = isPickList || isPairPick;
  const diffRows = isDiffList ? sections.flatMap((s) => s.rows) : [];
  const diffSummary = summarizePriceDiffs(diffRows);
  // 고르는 목록의 순서는 **고정**이다 (주인 결정 — 익숙한 크기 순서가 찾기 쉽다).
  // `summarizePriceDiffs` 에서는 막대 기준(`barScalePct`)만 쓰고 정렬 결과는 버린다.
  const listItems = isPickList
    ? [...diffSummary.items].sort(
        (a, b) =>
          diffRows.findIndex((r) => r.key === a.key) -
          diffRows.findIndex((r) => r.key === b.key),
      )
    : diffSummary.items;
  // 고른 줄 — 월세는 `resolveRentChoice` (대상 도시 기준, ADR-060), 학비·세금 도시끼리는
  // 목록이 한 줄이라 그 줄이다.
  const selectedItem =
    isRowSummary && selectedRow !== undefined
      ? listItems.find((item) => item.key === selectedRow.key)
      : undefined;
  // 요약 카드의 큰 글자: 식비·교통은 평균, 월세·학비·세금은 고른 줄 하나의 차이 (ADR-103).
  const summaryDiff = isRowSummary ? selectedItem?.diff ?? null : diffSummary.average;
  // 고른 형태는 카테고리 라벨 앞 수식어 — 조사는 라벨("월세") 로 고르므로 흔들리지 않는다.
  // 학비·세금 도시끼리는 양쪽 항목 이름이 달라 (UBC vs 東京大学) 수식어를 붙이지 않는다.
  const summarySubject =
    isPickList && selectedRow !== undefined
      ? `${selectedRow.name} ${categoryLabel}`
      : categoryLabel;
  const summaryParts: Pick<
    DiffSummaryCardProps,
    'lead' | 'counts' | 'lines' | 'mostExpensive' | 'cheapest'
  > = isRowSummary
    ? {
        // 카드가 한 줄만 말하므로 "평균" 앞말·개수 칩·최고/최저 줄은 없다 (ADR-103).
        lines: [
          { label: baseCity.name.ko, value: krwOrMissing(selectedRow?.baseVal) },
          { label: city.name.ko, value: krwOrMissing(selectedRow?.cityVal) },
        ],
        mostExpensive: null,
        cheapest: null,
      }
    : {
        lead: '평균',
        counts: diffSummary.counts,
        mostExpensive: diffSummary.mostExpensive && {
          name: diffSummary.mostExpensive.name,
          label: diffSummary.mostExpensive.diff.label,
        },
        cheapest: diffSummary.cheapest && {
          name: diffSummary.cheapest.name,
          label: diffSummary.cheapest.diff.label,
        },
      };
  const categorySources = city.sources.filter((s) => s.category === cat);
  // 도시끼리 모드는 양쪽 값을 함께 보여주므로 출처도 도시별로 묶어 둘 다 (ADR-076).
  const baseCategorySources = baseCity.sources.filter((s) => s.category === cat);
  const sourceCount = isCityPair
    ? baseCategorySources.length + categorySources.length
    : categorySources.length;
  const citySourceGroup = { id: cityId as string, name: city.name.ko, sources: categorySources };
  const sourceGroups = [
    { id: baseId, name: baseCity.name.ko, sources: baseCategorySources },
    citySourceGroup,
  ];

  // 옛 구성 트리에 남은 카테고리는 비자뿐이라 (ADR-103 step 5) 단일 선택 캡션·푸터
  // 분기가 더는 오지 않는다 — hero 는 항상 합계다 (step 6 에서 이 트리째 바뀐다).
  const heroCaption = `${categoryLabel} 합계`;
  const heroFooter = '항목 단가 합';

  // 시트가 열릴 도시 — 선택값 store 키는 라우트 param 의 id 를 쓴다 (서울 모드와 동일).
  const sheetTarget =
    sheetCityId === null
      ? undefined
      : sheetCityId === cityId
        ? { id: sheetCityId, data: city }
        : sheetCityId === baseId
          ? { id: sheetCityId, data: baseCity }
          : undefined;

  // 서울 기준 모드에서 시트를 여는 길은 "직접 입력" 줄뿐이라 입력 모드로 바로 연다
  // (학교·연봉 고르기는 화면 목록이 맡는다 — ADR-103 결정 7). 도시끼리 모드는 선택 줄이
  // 시트를 열므로 종전대로 목록 모드다 (prop 을 넘기지 않는다).
  const sheetMode = amountList !== null ? ({ initialMode: 'custom' } as const) : {};

  // 시트는 두 트리(금액 크기 목록·차이 목록)가 함께 쓴다 — JSX 를 복제하지 않는다.
  const sheets = (
    <>
      {cat === 'tuition' && sheetTarget !== undefined ? (
        <TuitionChoiceSheet
          visible
          onDismiss={() => setSheetCityId(null)}
          cityId={sheetTarget.id}
          cityCurrency={sheetTarget.data.currency}
          cityTuition={sheetTarget.data.tuition}
          fx={fx}
          {...sheetMode}
          testID="detail-tuition-sheet"
        />
      ) : null}
      {cat === 'tax' && sheetTarget !== undefined ? (
        <TaxChoiceSheet
          visible
          onDismiss={() => setSheetCityId(null)}
          cityId={sheetTarget.id}
          cityCurrency={sheetTarget.data.currency}
          cityTax={sheetTarget.data.tax}
          fx={fx}
          {...sheetMode}
          testID="detail-tax-sheet"
        />
      ) : null}
    </>
  );

  /** 금액 크기 목록의 줄 탭 — 시트를 거치지 않고 바로 고른다 (ADR-103 결정 7). */
  const pickAmount = (choice: AmountItem['choice']): void => {
    if ('school' in choice) {
      setTuitionChoice(cityId as string, choice);
    } else {
      setTaxChoice(cityId as string, choice);
    }
  };

  const title = isCityPair
    ? `${categoryLabel} · ${baseCity.name.ko} vs ${city.name.ko}`
    : `${categoryLabel} · ${city.name.ko}`;

  // 서울 기준 모드의 학비·세금 — 금액 크기 목록 (ADR-103 결정 7). 서울 값이 0원이라
  // 퍼센트·기준선 막대·"서울 …원" 줄이 없다. 고른 값이 없으면 (데이터도 직접 입력도
  // 없음) 요약 카드에 할 말이 없어 빈 상태만 보여 준다.
  if (amountList !== null) {
    const picked = amountList.picked;
    // 직접 입력 줄은 금액 순서와 무관하게 **항상 맨 아래** (주인 결정 2026-12-11).
    const customPicked = picked !== null && picked.key === null;
    const barRatioOf = (monthly: number): number =>
      amountList.maxMonthly === 0 ? 0 : monthly / amountList.maxMonthly;

    return (
      <Screen scroll testID="detail-screen" footer={<AdBanner />}>
        <TopBar title={title} titleVariant="h3" onBack={handleBack} testID="detail-topbar" />

        <View className="px-screen-x mt-1">
          <RateBand
            currencies={subtitleCurrencies}
            fx={fx}
            lastSync={lastSync}
            testID="detail-rate"
          />
        </View>

        {picked !== null && (
          <View className="px-screen-x mt-3">
            <AmountSummaryCard
              caption={`${city.name.ko} ${categoryLabel} · ${picked.name}`}
              amount={`월 ${formatKRWFull(picked.monthly)}`}
              note={`연 ${formatKRWFull(picked.annual)} · 서울 기준은 0원으로 봅니다`}
              testID="detail-hero"
            />
          </View>
        )}

        <View className="px-screen-x mt-4" testID={`detail-${cat}-list`}>
          <View className="flex-row items-center justify-between mb-2">
            <MonoLabel>{amountList.heading}</MonoLabel>
            {amountList.count !== null && (
              <Tiny color="gray-2">{amountList.count}</Tiny>
            )}
          </View>
          {amountList.items.length === 0 && !customPicked ? (
            <View className="bg-light-2 rounded-card p-4 gap-2">
              <Small color="gray-2">{amountList.emptyText}</Small>
              <Pressable
                onPress={() => setSheetCityId(cityId ?? null)}
                accessibilityRole="button"
                className="self-start px-4 py-2 rounded-button bg-orange"
                testID={`detail-picker-empty-${cat}`}
              >
                <Body color="white" className="font-manrope-bold">
                  직접 입력
                </Body>
              </Pressable>
            </View>
          ) : (
            <View className="bg-white rounded-card border border-line overflow-hidden">
              {amountList.items.map((item) => (
                <AmountRow
                  key={item.key}
                  name={item.name}
                  amount={formatKRWFull(item.monthly)}
                  unit="월"
                  barRatio={barRatioOf(item.monthly)}
                  selected={item.key === picked?.key}
                  onPress={() => pickAmount(item.choice)}
                  testID={`detail-row-${item.key}`}
                />
              ))}
              {/* "직접 입력" — 고른 값이면 다른 줄과 같은 규칙으로 금액·막대를 그리고,
                  아니면 이름 + `›` 만. 누르면 시트가 입력 모드로 열린다. */}
              {customPicked && picked !== null ? (
                // 줄 이름은 고정 '직접 입력' 이다 — 세금의 `picked.name`
                // ("연봉 7500만원 (직접 입력)") 은 이름 열(88) 에 들어가지 않는다.
                // 어떤 값인지는 요약 카드 첫 줄이 말한다.
                <AmountRow
                  name="직접 입력"
                  amount={formatKRWFull(picked.monthly)}
                  unit="월"
                  barRatio={barRatioOf(picked.monthly)}
                  selected
                  onPress={() => setSheetCityId(cityId ?? null)}
                  isLast
                  testID={`detail-picker-change-${cat}`}
                />
              ) : (
                <Pressable
                  onPress={() => setSheetCityId(cityId ?? null)}
                  accessibilityRole="button"
                  accessibilityLabel="직접 입력"
                  className="flex-row items-center justify-between px-3 py-2.5"
                  testID={`detail-picker-change-${cat}`}
                >
                  <Small color="navy" className="font-manrope-bold">
                    직접 입력
                  </Small>
                  <Tiny color="gray">›</Tiny>
                </Pressable>
              )}
            </View>
          )}
        </View>

        <View className="px-screen-x mt-3">
          <SourceBand
            groups={[citySourceGroup]}
            showGroupNames={false}
            lastSync={lastSync}
            testID="detail-sources"
            rowTestID="detail-source"
          />
        </View>

        <View className="h-6" />

        {sheets}
      </Screen>
    );
  }

  if (isDiffList) {
    return (
      <Screen scroll testID="detail-screen" footer={<AdBanner />}>
        <TopBar title={title} titleVariant="h3" onBack={handleBack} testID="detail-topbar" />

        <View className="px-screen-x mt-1">
          <RateBand
            currencies={subtitleCurrencies}
            fx={fx}
            lastSync={lastSync}
            testID="detail-rate"
          />
        </View>

        <View className="px-screen-x mt-3">
          <DiffSummaryCard
            caption={`${city.name.ko} ${summarySubject}${topicParticle(categoryLabel)} ${
              baseCity.name.ko
            }${
              // "서울보다 평균 비슷" 은 어색하다 — 비슷할 때만 말을 바꾼다.
              summaryDiff?.kind === 'same' ? ' 대비' : '보다'
            }`}
            average={summaryDiff}
            {...summaryParts}
            testID="detail-hero"
          />
        </View>

        <View className="px-screen-x mt-4" testID={`detail-${cat}-list`}>
          <View className="flex-row items-center justify-between mb-2">
            {/* 한 줄을 말하는 화면은 차이순이 아니라 묶음 이름 — 월세는 + "눌러서 선택",
                학비·세금 도시끼리는 줄이 하나뿐이라 오른쪽에 적을 것이 없다 (ADR-103). */}
            <MonoLabel>
              {isRowSummary ? singlePickSection?.label ?? '' : '차이가 큰 순서'}
            </MonoLabel>
            {isPickList ? (
              <Tiny color="gray-2">눌러서 선택</Tiny>
            ) : isPairPick ? null : (
              <Tiny color="gray-2">{`${listItems.length} 항목`}</Tiny>
            )}
          </View>
          {/* ADR-089 도시끼리 모드의 학비·세금 — 도시마다 선택 줄 1개. 줄을 누르면 그
              도시의 선택 시트가 목록 모드로 열린다 (서울 모드는 화면 목록이 대신한다). */}
          {singlePickSection?.pickerCities !== undefined ? (
            <View className="bg-white rounded-card border border-line overflow-hidden mb-2">
              {singlePickSection.pickerCities.map((picker, idx, arr) => (
                <Pressable
                  key={picker.id}
                  onPress={() => setSheetCityId(picker.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${picker.name} ${
                    singlePickSection.pickerKind === 'tuition' ? '학교' : '연봉'
                  } 변경`}
                  className={`flex-row items-center px-3 py-2.5 gap-3 ${
                    idx === arr.length - 1 ? '' : 'border-b border-line'
                  }`}
                  testID={`detail-picker-city-${picker.id}`}
                >
                  <Small
                    color="gray-2"
                    numberOfLines={1}
                    className="shrink-0 font-manrope-bold"
                  >
                    {picker.name}
                  </Small>
                  <Small
                    color="navy"
                    numberOfLines={1}
                    className="flex-1 min-w-0 font-manrope-bold"
                  >
                    {picker.choice ?? '데이터 없음'}
                  </Small>
                  <Tiny color="gray" className="shrink-0">
                    바꾸기 ›
                  </Tiny>
                </Pressable>
              ))}
            </View>
          ) : null}
          {listItems.length === 0 ? (
            // 고르는 목록·학비·세금만 비어 있을 수 있다 (식비·교통은 필수 항목).
            // 직접 입력 버튼은 서울 기준 모드 전용이라 (어느 도시의 입력인지 모호해진다)
            // 여기엔 없다 — ADR-089.
            <View className="bg-light-2 rounded-card p-4">
              <Small color="gray-2">
                {singlePickSection?.emptyText ?? '데이터 준비 중'}
              </Small>
            </View>
          ) : (
            <>
              {/* 축 안내 — 두 글자가 DiffRow 의 기준선에서 만난다. 남는 폭을 반씩 나누므로
                  basis 는 DiffRow 의 바깥 열 + 간격 (이름 88 + 10, 가격 72 + 10) 이다. */}
              <View className="flex-row px-3 mb-1" testID={`detail-${cat}-axis`}>
                <View className="grow basis-[98px] items-end pr-1.5">
                  <Tiny numberOfLines={1}>{`← ${baseCity.name.ko}보다 쌈`}</Tiny>
                </View>
                <View className="grow basis-[82px] items-start pl-1.5">
                  <Tiny numberOfLines={1}>비쌈 →</Tiny>
                </View>
              </View>
              <View className="bg-white rounded-card border border-line overflow-hidden">
                {listItems.map((row, idx) => (
                  <DiffRow
                    key={row.key}
                    name={row.name}
                    baseLabel={`${baseCity.name.ko} ${krwOrMissing(row.baseVal)}`}
                    cityPrice={krwOrMissing(row.cityVal)}
                    diff={row.diff}
                    barRatio={
                      row.diff === null
                        ? 0
                        : Math.abs(row.diff.pct) / diffSummary.barScalePct
                    }
                    isLast={idx === listItems.length - 1}
                    {...(isPickList
                      ? {
                          // ADR-060 — 선택은 전역 단일 store (비교 화면·홈이 같이 읽는다).
                          onPress: () => setRentChoice(row.key as RentChoice),
                          selected: row.key === selectedRow?.key,
                        }
                      : {})}
                    testID={`detail-row-${row.key}`}
                  />
                ))}
              </View>
            </>
          )}
        </View>

        <View className="px-screen-x mt-3">
          {/* ADR-076 — 도시끼리 모드는 왼쪽 값도 실제 통계값이므로 양쪽 출처를 도시별로 묶어 노출. */}
          <SourceBand
            groups={isCityPair ? sourceGroups : [citySourceGroup]}
            showGroupNames={isCityPair}
            lastSync={lastSync}
            testID="detail-sources"
            rowTestID="detail-source"
          />
        </View>

        <View className="h-6" />

        {sheets}
      </Screen>
    );
  }

  return (
    <Screen scroll testID="detail-screen" footer={<AdBanner />}>
      <TopBar
        title={title}
        titleVariant="h3"
        subtitle={subtitle}
        onBack={handleBack}
        testID="detail-topbar"
      />

      <View className="px-screen-x mt-3">
        <HeroCard
          variant="navy"
          leftLabel={baseCity.name.ko}
          leftValue={baseHeroVal === null ? MISSING_VALUE : formatKRW(baseHeroVal)}
          centerMult={totalMult === null ? undefined : formatMultiplier(totalMult)}
          centerCaption={heroCaption}
          rightLabel={city.name.ko}
          rightValue={cityHeroVal === null ? MISSING_VALUE : formatKRW(cityHeroVal)}
          swPct={swPct}
          cwPct={cwPct}
          footer={heroFooter}
          testID="detail-hero"
        />
      </View>

      <View className="px-screen-x mt-4 gap-4">
        {sections.map((section) => (
          <View key={section.label} testID={`detail-section-${section.label}`}>
            <View className="flex-row items-center justify-between mb-2">
              <MonoLabel>{section.label}</MonoLabel>
              {section.rows.length > 0 && (
                <Tiny color="gray-2">{section.rows.length} 항목</Tiny>
              )}
            </View>
            {section.rows.length === 0 ? (
              <View className="bg-light-2 rounded-card p-4">
                <Small color="gray-2">{section.emptyText ?? '데이터 준비 중'}</Small>
              </View>
            ) : (
              <View className="bg-white rounded-card border border-line overflow-hidden">
                {section.rows.map((row, idx) => {
                  // ADR-089 — 한쪽만 결측이면 배수를 내지 않는다 (0 으로 꾸미지 않음).
                  const mult: number | '신규' | null =
                    row.baseVal === null || row.cityVal === null
                      ? null
                      : computeMultiplier(row.baseVal, row.cityVal);
                  return (
                    <GroceryRow
                      key={row.key}
                      name={row.name}
                      emoji={row.emoji}
                      seoulPrice={
                        row.baseVal === null ? MISSING_VALUE : formatKRW(row.baseVal)
                      }
                      cityPrice={
                        row.cityVal === null ? MISSING_VALUE : formatKRW(row.cityVal)
                      }
                      mult={mult}
                      isLast={idx === section.rows.length - 1}
                      testID={`detail-row-${row.key}`}
                    />
                  );
                })}
              </View>
            )}
          </View>
        ))}
      </View>

      <View
        className="px-screen-x mt-6 pt-4 border-t border-dashed border-line gap-2"
        testID="detail-sources"
      >
        <View className="flex-row items-center justify-between">
          <MonoLabel color="gray-2">출처 {sourceCount}개</MonoLabel>
          <Tiny color="gray-2">
            갱신 {lastSync ? formatShortDate(lastSync) : '?'}
          </Tiny>
        </View>
        {isCityPair ? (
          // ADR-076 — 왼쪽 값도 실제 통계값이므로 양쪽 출처를 도시별로 묶어 노출.
          sourceGroups.map((group) => (
            <View
              key={group.id}
              className="gap-1"
              testID={`detail-sources-city-${group.id}`}
            >
              <Tiny color="gray-2" className="font-manrope-bold">
                {group.name}
              </Tiny>
              {group.sources.length === 0 ? (
                <Small color="gray-2">출처 정보가 없어요</Small>
              ) : (
                group.sources.map((s, idx) => (
                  <Small
                    key={`${s.name}-${idx}`}
                    color="navy"
                    testID={`detail-source-${group.id}-${idx}`}
                  >
                    {s.name}
                  </Small>
                ))
              )}
            </View>
          ))
        ) : sourceCount === 0 ? (
          <Small color="gray-2">출처 정보가 없어요</Small>
        ) : (
          <View className="gap-1">
            {categorySources.map((s, idx) => (
              <Small
                key={`${s.name}-${idx}`}
                color="navy"
                testID={`detail-source-${idx}`}
              >
                {s.name}
              </Small>
            ))}
          </View>
        )}
      </View>

      <View className="h-6" />
    </Screen>
  );
}
