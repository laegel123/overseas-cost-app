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
 * 화면이 가진 구성은 **둘**뿐이다 (ADR-102 → ADR-103 — step 6 으로 옛 구성 트리가 없어졌다).
 *
 * **금액 크기 목록 구성** (`AMOUNT_LIST_CATEGORIES` — 학비·세금·비자의 **서울 기준 모드**,
 * ADR-103 결정 7): 서울의 학비·세금·비자가 정책상 0원이라 퍼센트의 기준이 없다. 서울과
 * 견주지 않고 그 도시 안에서 금액 크기만 보여 준다 — 환율 띠 → 금액 요약 카드
 * (`AmountSummaryCard`) → 금액 크기 막대 목록(`AmountRow`, 비싼 순서) → 출처 띠.
 *
 * **차이 목록 구성** (나머지 전부 — 식비·교통·월세, 그리고 **도시끼리 모드의 6개 카테고리**):
 * 환율 띠 → 요약 카드 → 한 목록(기준선 막대) → 출처 띠. 금액은 전부 원 단위.
 *
 * 그 가운데 **고르는 목록** (`PICK_LIST_CATEGORIES` — 월세): 목록 순서가 차이순이 아니라
 * 고정이고, 줄을 누르면 그 주거 형태가 선택되며(ADR-060), 요약 카드는 평균이 아니라
 * **고른 형태 하나**의 차이를 말한다.
 *
 * 목록·축의 testID 는 `detail-<카테고리>-list` / `-axis` 템플릿이라 리터럴이 이 파일에
 * 없다 — 생기는 값은 `detail-food-list`·`detail-transport-list`·`detail-rent-list`·
 * `detail-tuition-list`·`detail-tax-list`·`detail-visa-list` 다 (grep 주의).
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
import { DiffRow } from '@/components/DiffRow';
import { ErrorView } from '@/components/ErrorView';
import { Icon } from '@/components/Icon';
import { RateBand } from '@/components/RateBand';
import { Screen } from '@/components/Screen';
import { SourceBand } from '@/components/SourceBand';
import { TaxChoiceSheet } from '@/components/TaxChoiceSheet';
import { TopBar } from '@/components/TopBar';
import { TuitionChoiceSheet } from '@/components/TuitionChoiceSheet';
import { MonoLabel, Small, Tiny } from '@/components/typography/Text';
import {
  CATEGORY_LABEL,
  computeVisaCost,
  convertToKRW,
  fetchExchangeRates,
  formatKRW,
  formatKRWFull,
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

/** 비자 두 항목의 줄 이름 — 서울 기준 모드(금액 크기 목록)와 도시끼리 모드가 함께 쓴다. */
const VISA_ROW_NAME = { fee: '비자 신청 수수료', settle: '정착 비용 (대략)' } as const;

/** 대상 도시에 비자 데이터가 없을 때의 빈 상태 문구 (두 모드 공통). */
const VISA_EMPTY_TEXT = '비자 데이터가 아직 준비되지 않았어요.';

/**
 * 금액 요약 카드의 꼬리말 (ADR-103 결정 7) — 서울과 견주지 않는다는 안내. 서울 값이
 * 0원이면 퍼센트의 기준이 없어 차이를 내지 않으므로, 그 사실을 화면에 적는다.
 */
const SEOUL_ZERO_NOTE = '서울 기준은 0원으로 봅니다';

/**
 * 축 안내 화살표 — 촉이 작고 몸통이 긴 모양 (Icon arrow-left·arrow-right). 11px 글자 옆에서
 * 굵은 글자와 무게가 맞는 크기·선 굵기다. 몸통이 가로로만 길어 2.4 가 얇아 보이지 않는 최소다.
 */
const AXIS_ARROW_SIZE = 14;
const AXIS_ARROW_STROKE = 2.4;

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
 * **서울 기준 모드**에서 금액 크기 목록을 쓰는 카테고리 (ADR-103 결정 7) — 서울의 학비·
 * 세금·비자가 정책상 0원이라 퍼센트의 기준이 없다 (`priceDiff` 에 0 을 넣으면 throw).
 * 도시끼리 모드에서는 양쪽에 실제 값이 있으므로 차이 목록을 쓴다.
 *
 * **나머지는 전부 차이 목록이다** (`isDiffList = !isAmountList`) — step 6 으로 옛 구성
 * 트리가 없어져 화면이 가진 구성은 둘뿐이라 "차이 목록 카테고리" 집합이 따로 없다.
 * 그 구성을 쓰는 카테고리를 **같은 JSX** 가 그린다 (트리를 복제하지 않는다).
 */
const AMOUNT_LIST_CATEGORIES = new Set<SourceCategory>(['tuition', 'tax', 'visa']);

type AmountCategory = 'tuition' | 'tax' | 'visa';

function isAmountCategory(c: SourceCategory): c is AmountCategory {
  return AMOUNT_LIST_CATEGORIES.has(c);
}

/**
 * 차이 목록 가운데 **고르는 목록** — 줄을 누르면 비교 기준이 바뀐다 (월세의 주거 형태,
 * ADR-060). 식비·교통과 달리 (1) 목록 순서가 고정이고 (2) 고른 줄에 표식이 붙고
 * (3) 요약 카드가 평균이 아니라 고른 줄 하나를 말한다 (ADR-103).
 */
const PICK_LIST_CATEGORIES = new Set<SourceCategory>(['rent']);

/**
 * 도시끼리 모드에서 **도시별 선택 줄 + 한 줄 요약**인 카테고리 (ADR-061 + ADR-089).
 * 같은 도시끼리 모드라도 비자는 양쪽 항목이 2개씩 다 있어 식비와 똑같은 평균 요약을 쓴다.
 */
const PAIR_PICK_CATEGORIES = new Set<SourceCategory>(['tuition', 'tax']);

/**
 * 요약 카드의 "가장 비싼 항목 / 가장 싼 항목" 줄을 그리지 않는 카테고리 (ADR-103 결정 6) —
 * 비자는 항목이 2개(신청 수수료·정착 비용)뿐이라 두 줄이 바로 아래 목록과 같은 말을
 * 되풀이한다.
 */
const EXTREMES_HIDDEN_CATEGORIES = new Set<SourceCategory>(['visa']);

type Row = {
  key: string;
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


const FOOD_RESTAURANT_ROWS: { key: 'restaurantMeal' | 'cafe'; name: string }[] = [
  { key: 'restaurantMeal', name: '식당 한 끼' },
  { key: 'cafe', name: '카페 음료' },
];

const FOOD_GROCERY_ROWS: { key: keyof CityCostData['food']['groceries']; name: string }[] = [
  { key: 'milk1L', name: '우유 1L' },
  { key: 'eggs12', name: '계란 12개' },
  { key: 'rice1kg', name: '쌀 1kg' },
  { key: 'chicken1kg', name: '닭고기 1kg' },
  { key: 'bread', name: '식빵' },
  { key: 'onion1kg', name: '양파 1kg' },
  { key: 'apple1kg', name: '사과 1kg' },
  { key: 'ramen', name: '라면' },
];

const RENT_ROWS: { key: keyof Pick<CityCostData['rent'], 'share' | 'studio' | 'oneBed' | 'twoBed'>; name: string }[] = [
  { key: 'share', name: '셰어하우스' },
  { key: 'studio', name: '원룸·스튜디오' },
  { key: 'oneBed', name: '1베드룸' },
  { key: 'twoBed', name: '2베드룸' },
];

const TRANSPORT_ROWS: { key: keyof CityCostData['transport']; name: string }[] = [
  { key: 'monthlyPass', name: '대중교통 정기권' },
  { key: 'singleRide', name: '1회권' },
  { key: 'taxiBase', name: '택시 기본요금' },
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

/** 금액 크기 목록의 줄 탭이 store 에 넣는 선택값 — 학비면 학교, 세금이면 연봉. */
type AmountChoice =
  | { kind: 'preset'; school: string }
  | { kind: 'preset'; annualSalary: number };

/** 금액 크기 목록의 한 줄 (ADR-103 결정 7 — 서울 기준 모드의 학비·세금·비자). */
type AmountItem = {
  /** 행 testID 꼬리 (`detail-row-<key>`) — 종전 서울 모드 행 key 규칙 그대로. */
  key: string;
  /** 줄 왼쪽 이름 — 학교 이름(데이터의 `school` 그대로)·연봉 표기·비자 항목 이름. */
  name: string;
  /** 금액 (KRW). 학비·세금은 월 환산, 비자는 한 번 드는 값이다. */
  amount: number;
  /**
   * 이 줄을 눌렀을 때의 선택값. **고르는 목록만** 가진다 — 비자는 고르는 동작이 없어
   * 비우고, 그러면 화면이 줄을 `Pressable` 로 감싸지 않는다 (ADR-103 결정 7 (가)).
   */
  choice?: AmountChoice;
};

/** 서울 기준 모드의 금액 크기 화면이 그릴 것 전부 (ADR-103 결정 7). */
type AmountList = {
  /** 목록 머리 글자 — "학교별 월 환산 학비" / "연봉별 월 세금 (대략)" / "항목별 비용". */
  heading: string;
  /** 머리 오른쪽 개수 ("3곳"·"4개") — 그릴 항목이 없으면 `null` ("0곳" 을 적지 않는다). 비자는 항상 `null`. */
  count: string | null;
  /** 금액 아래 작은 글자 — "월" / "1회" (비자는 한 번 드는 비용이라 "월" 이 거짓이 된다). */
  unit: string;
  /** 줄을 **금액이 큰 순서**로. "직접 입력" 줄은 화면이 맨 아래에 따로 붙인다. */
  items: AmountItem[];
  /**
   * 요약 카드 세 줄. `null` = 할 말이 없음 (빈 상태) → 카드를 그리지 않는다.
   * 학비·세금은 고른 값 하나를, 비자는 두 항목의 **합계**를 말한다.
   */
  summary: { caption: string; amount: string; note: string } | null;
  /**
   * 고른 줄의 key. `null` = 고른 줄이 `items` 안에 없다 — 직접 입력이 고른 값이거나
   * (아래 `custom`), 고르는 목록이 아니거나(비자), 고를 것이 없는 경우다.
   */
  pickedKey: string | null;
  /**
   * 목록 맨 아래 "직접 입력" 줄 — 고르는 목록만 가진다 (`null` = 줄도 빈 상태 버튼도 없다).
   * `amount` 가 숫자면 그 값이 고른 값이라 다른 줄과 같은 규칙으로 금액·막대를 그린다.
   */
  custom: { amount: number | null } | null;
  /** 막대 길이의 기준 — 직접 입력 값까지 넣은 금액 최댓값. */
  maxAmount: number;
  emptyText: string;
};

/**
 * 서울 기준 모드의 학비·세금·비자 목록 (ADR-103 결정 7). 서울과 견주지 않으므로 기준 도시
 * 값·퍼센트·`priceDiff` 가 등장하지 않는다 — 그 도시 안의 금액 크기만 만든다.
 *
 * 순수 함수 — 선택값은 `resolveTuitionChoice`·`resolveTaxChoice` 단일 정책을 그대로 쓴다
 * (세금의 custom 은 entries 가 없으면 `null` — 시트의 silent fail 차단과 같은 규칙).
 * 비자는 고를 것이 없어 선택값을 보지 않고, 요약 카드가 두 항목의 합계를 말한다.
 */
function buildAmountList(
  category: AmountCategory,
  city: CityCostData,
  fx: ExchangeRates,
  tuitionChoice: TuitionChoice | undefined,
  taxChoice: TaxChoice | undefined,
): AmountList {
  const categoryLabel = CATEGORY_LABEL[category];

  if (category === 'tuition') {
    const entries = city.tuition ?? [];
    const resolved = resolveTuitionChoice(city.tuition, tuitionChoice);
    const items: AmountItem[] = entries
      .map((e) => ({
        key: `tuition-${e.school}`,
        name: e.school,
        amount: convertToKRW(e.annual / 12, city.currency, fx),
        choice: { kind: 'preset' as const, school: e.school },
      }))
      .sort((a, b) => b.amount - a.amount);
    // `annual` 은 월 금액 ×12 가 아니라 **원 값에서 바로** 환산한다 (반올림한 월 금액을
    // 12배 하면 몇 원이 어긋난다).
    const picked =
      resolved === null
        ? null
        : {
            key: resolved.isCustom ? null : `tuition-${resolved.school}`,
            isCustom: resolved.isCustom,
            // resolved.school 은 custom 일 때 이미 '직접 입력' 문자열 (resolver 정책).
            name: resolved.school,
            monthly: convertToKRW(resolved.annual / 12, city.currency, fx),
            annual: convertToKRW(resolved.annual, city.currency, fx),
          };
    return {
      heading: '학교별 월 환산 학비',
      count: entries.length > 0 ? `${entries.length}곳` : null,
      unit: '월',
      items,
      summary:
        picked === null
          ? null
          : {
              caption: `${city.name.ko} ${categoryLabel} · ${picked.name}`,
              amount: `월 ${formatKRWFull(picked.monthly)}`,
              note: `연 ${formatKRWFull(picked.annual)} · ${SEOUL_ZERO_NOTE}`,
            },
      pickedKey: picked?.key ?? null,
      custom: { amount: picked !== null && picked.isCustom ? picked.monthly : null },
      maxAmount: Math.max(0, ...items.map((i) => i.amount), picked?.monthly ?? 0),
      emptyText: '학비 데이터가 아직 준비되지 않았어요.',
    };
  }

  if (category === 'tax') {
    const entries = city.tax ?? [];
    const resolved = resolveTaxChoice(city.tax, taxChoice);
    const items: AmountItem[] = entries
      .map((e) => ({
        key: `tax-${e.annualSalary}`,
        name: taxChoiceName(e.annualSalary, false, city.currency, fx),
        amount: monthlyTaxKRW(e.annualSalary, e.takeHomePctApprox, city.currency, fx),
        choice: { kind: 'preset' as const, annualSalary: e.annualSalary },
      }))
      .sort((a, b) => b.amount - a.amount);
    const picked =
      resolved === null
        ? null
        : {
            key: resolved.isCustom ? null : `tax-${resolved.annualSalary}`,
            isCustom: resolved.isCustom,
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
      unit: '월',
      items,
      summary:
        picked === null
          ? null
          : {
              caption: `${city.name.ko} ${categoryLabel} · ${picked.name}`,
              amount: `월 ${formatKRWFull(picked.monthly)}`,
              note: `연 ${formatKRWFull(picked.annual)} · ${SEOUL_ZERO_NOTE}`,
            },
      pickedKey: picked?.key ?? null,
      custom: { amount: picked !== null && picked.isCustom ? picked.monthly : null },
      maxAmount: Math.max(0, ...items.map((i) => i.amount), picked?.monthly ?? 0),
      emptyText: '세금 데이터가 아직 준비되지 않았어요.',
    };
  }

  // visa — 고르는 동작이 없다 (ADR-103 결정 7 (가)). 수수료 행은 서울 모드와 같은 규칙
  // (`studentApplicationFee ?? workApplicationFee`) 이고, 한쪽만 있으면 있는 것만 그린다.
  const cost = computeVisaCost(city, fx);
  const items: AmountItem[] = [];
  if (cost.fee !== null) {
    items.push({ key: 'visa-fee', name: VISA_ROW_NAME.fee, amount: cost.fee });
  }
  if (cost.settle !== null) {
    items.push({ key: 'visa-settle', name: VISA_ROW_NAME.settle, amount: cost.settle });
  }
  items.sort((a, b) => b.amount - a.amount);
  // 합계는 **그린 줄만** 더한다 — 없는 항목을 0원으로 더하지 않는다. 비교 화면의 비자
  // 카드와 같은 값이다 (`computeVisaCost` 단일 출처).
  const total = cost.total ?? 0;
  return {
    heading: '항목별 비용',
    count: null,
    unit: '1회',
    items,
    summary:
      items.length === 0
        ? null
        : {
            caption: `${city.name.ko} ${categoryLabel} 비용`,
            // 한 번 드는 비용이라 "월" 을 붙이지 않는다 (ADR-103 결정 7 (가)).
            amount: formatKRWFull(total),
            note: `한 번 드는 비용 · ${SEOUL_ZERO_NOTE}`,
          },
    pickedKey: null,
    custom: null,
    maxAmount: Math.max(0, ...items.map((i) => i.amount)),
    emptyText: VISA_EMPTY_TEXT,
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

  // visa — 서울 기준 모드는 **금액 크기 목록**이라 섹션을 만들지 않는다 (ADR-103 결정 7 (가) —
  // 서울에 비자 데이터가 없어 기준이 0원이다). 화면이 `buildAmountList` 로 따로 그린다.
  if (pair === null) return [];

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
      name: VISA_ROW_NAME.fee,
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
      name: VISA_ROW_NAME.settle,
      ...settleVals,
    });
  }
  return [
    {
      label: CATEGORY_LABEL.visa,
      rows,
      emptyText: VISA_EMPTY_TEXT,
    },
  ];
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

  // 서울 모드 = 대상 도시 통화 1개. 도시끼리 모드 = 두 도시 통화 모두 (같은 통화면
  // 한 번만, KRW 는 생략 — ADR-089). 환율 띠(`RateBand`)의 입력이다.
  const rateCurrencies = isCityPair
    ? [baseCity.currency, city.currency].filter(
        (c, i, arr) => c !== 'KRW' && arr.indexOf(c) === i,
      )
    : [city.currency];

  const categoryLabel = CATEGORY_LABEL[cat];
  // 서울 기준 모드의 학비·세금·비자 — 금액 크기 목록 (ADR-103 결정 7). 그 밖엔 `null`.
  const amountList =
    !isCityPair && isAmountCategory(cat)
      ? buildAmountList(cat, city, fx, tuitionChoice, taxChoice)
      : null;
  // 도시끼리 모드의 학비·세금 — 차이 목록이되 목록이 한 줄(고른 항목)이고 그 위에
  // 도시별 선택 줄이 붙는다 (ADR-089). 비자는 양쪽에 두 항목이 다 있어 해당 없다.
  const isPairPick = isCityPair && PAIR_PICK_CATEGORIES.has(cat);
  // 월세는 고르는 목록 (ADR-060) — 아래에서 순서·요약 카드·줄 탭이 갈린다.
  const isPickList = PICK_LIST_CATEGORIES.has(cat);
  // 요약 카드가 평균이 아니라 **한 줄**을 말하는 화면 (월세의 고른 형태 / 학비·세금
  // 도시끼리의 고른 항목) — 최고/최저 줄 없이 금액 두 줄을 둔다 (ADR-103).
  const isRowSummary = isPickList || isPairPick;
  // ADR-102·ADR-103 — 차이순 한 목록. 묶음(식비의 외식·식재료)을 풀어 한 번에 정렬한다.
  // 금액 크기 목록 화면은 `buildSections` 가 빈 배열을 돌려주므로 여기도 비어 있다
  // (서울 0원을 `priceDiff` 에 넣지 않는다 — throw 한다).
  const diffRows = sections.flatMap((s) => s.rows);
  // 목록이 비었을 때의 문구는 섹션이 들고 있다 (월세·학비·세금·비자). 도시끼리 모드의
  // 비자는 단일 선택 섹션이 아니므로 `singlePickSection` 이 아니라 섹션에서 집는다.
  const listEmptyText =
    sections.find((s) => s.emptyText !== undefined)?.emptyText ?? '데이터 준비 중';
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
  // 비자는 항목이 2개뿐이라 극값 두 줄이 아래 목록과 같은 말이 된다 (ADR-103 결정 6).
  const hideExtremes = EXTREMES_HIDDEN_CATEGORIES.has(cat);
  const summaryParts: Pick<
    DiffSummaryCardProps,
    'lead' | 'lines' | 'mostExpensive' | 'cheapest'
  > = isRowSummary
    ? {
        // 카드가 한 줄만 말하므로 "평균" 앞말·최고/최저 줄은 없다 (ADR-103).
        lines: [
          { label: baseCity.name.ko, value: krwOrMissing(selectedRow?.baseVal) },
          { label: city.name.ko, value: krwOrMissing(selectedRow?.cityVal) },
        ],
        mostExpensive: null,
        cheapest: null,
      }
    : {
        lead: '평균',
        mostExpensive:
          hideExtremes || diffSummary.mostExpensive === null
            ? null
            : {
                name: diffSummary.mostExpensive.name,
                label: diffSummary.mostExpensive.diff.label,
              },
        cheapest:
          hideExtremes || diffSummary.cheapest === null
            ? null
            : {
                name: diffSummary.cheapest.name,
                label: diffSummary.cheapest.diff.label,
              },
      };
  const categorySources = city.sources.filter((s) => s.category === cat);
  // 도시끼리 모드는 양쪽 값을 함께 보여주므로 출처도 도시별로 묶어 둘 다 (ADR-076).
  const baseCategorySources = baseCity.sources.filter((s) => s.category === cat);
  const citySourceGroup = { id: cityId as string, name: city.name.ko, sources: categorySources };
  const sourceGroups = [
    { id: baseId, name: baseCity.name.ko, sources: baseCategorySources },
    citySourceGroup,
  ];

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
  const pickAmount = (choice: AmountChoice): void => {
    if ('school' in choice) {
      setTuitionChoice(cityId as string, choice);
    } else {
      setTaxChoice(cityId as string, choice);
    }
  };

  const title = isCityPair
    ? `${categoryLabel} · ${baseCity.name.ko} vs ${city.name.ko}`
    : `${categoryLabel} · ${city.name.ko}`;

  // 서울 기준 모드의 학비·세금·비자 — 금액 크기 목록 (ADR-103 결정 7). 서울 값이 0원이라
  // 퍼센트·기준선 막대·"서울 …원" 줄이 없다. 할 말이 없으면 (학비·세금은 데이터도 직접
  // 입력도 없을 때, 비자는 두 값 모두 없을 때) 요약 카드 없이 빈 상태만 보여 준다.
  if (amountList !== null) {
    // 직접 입력 줄(학비·세금)은 금액 순서와 무관하게 **항상 맨 아래** (주인 결정
    // 2026-12-11). 비자는 `custom` 이 `null` 이라 그 줄도 빈 상태 버튼도 없다.
    const { custom } = amountList;
    const customAmount = custom?.amount ?? null;
    const barRatioOf = (amount: number): number =>
      amountList.maxAmount === 0 ? 0 : amount / amountList.maxAmount;

    return (
      <Screen scroll testID="detail-screen" footer={<AdBanner />}>
        <TopBar title={title} titleVariant="h3" onBack={handleBack} testID="detail-topbar" />

        <View className="px-screen-x mt-1">
          <RateBand
            currencies={rateCurrencies}
            fx={fx}
            lastSync={lastSync}
            testID="detail-rate"
          />
        </View>

        {amountList.summary !== null && (
          <View className="px-screen-x mt-3">
            <AmountSummaryCard {...amountList.summary} testID="detail-hero" />
          </View>
        )}

        <View className="px-screen-x mt-4" testID={`detail-${cat}-list`}>
          <View className="flex-row items-center justify-between mb-2">
            <MonoLabel>{amountList.heading}</MonoLabel>
            {amountList.count !== null && (
              <Tiny color="gray-2">{amountList.count}</Tiny>
            )}
          </View>
          {amountList.items.length === 0 && customAmount === null ? (
            // 안내만 둔다 — 데이터가 없는 도시는 직접 입력도 계산할 수 없어 (시트가
            // "지원되지 않아요" 로 끝난다) 버튼을 두지 않는다 (ADR-103, 주인 결정).
            <View className="bg-light-2 rounded-card p-4">
              <Small color="gray-2">{amountList.emptyText}</Small>
            </View>
          ) : (
            <View className="bg-white rounded-card border border-line overflow-hidden">
              {amountList.items.map((item, idx) => {
                // 고를 수 있는 줄만 Pressable 이 된다 — 비자는 `choice` 가 없어 일반 View 다.
                const choice = item.choice;
                return (
                  <AmountRow
                    key={item.key}
                    name={item.name}
                    amount={formatKRWFull(item.amount)}
                    unit={amountList.unit}
                    barRatio={barRatioOf(item.amount)}
                    {...(choice !== undefined
                      ? {
                          selected: item.key === amountList.pickedKey,
                          onPress: () => pickAmount(choice),
                        }
                      : {})}
                    isLast={custom === null && idx === amountList.items.length - 1}
                    testID={`detail-row-${item.key}`}
                  />
                );
              })}
              {/* "직접 입력" (학비·세금) — 고른 값이면 다른 줄과 같은 규칙으로 금액·막대를
                  그리고, 아니면 이름 + `›` 만. 누르면 시트가 입력 모드로 열린다. */}
              {custom !== null &&
                (customAmount !== null ? (
                  // 줄 이름은 고정 '직접 입력' 이다 — 세금의 선택 이름
                  // ("연봉 7500만원 (직접 입력)") 은 이름 열(88) 에 들어가지 않는다.
                  // 어떤 값인지는 요약 카드 첫 줄이 말한다.
                  <AmountRow
                    name="직접 입력"
                    amount={formatKRWFull(customAmount)}
                    unit={amountList.unit}
                    barRatio={barRatioOf(customAmount)}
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
                ))}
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

  return (
    <Screen scroll testID="detail-screen" footer={<AdBanner />}>
      <TopBar title={title} titleVariant="h3" onBack={handleBack} testID="detail-topbar" />

      <View className="px-screen-x mt-1">
        <RateBand
          currencies={rateCurrencies}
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
        {/* 목록 제목은 한 줄을 말하는 화면에만 있다 (묶음 이름) — 월세는 + "눌러서 선택",
            학비·세금 도시끼리는 줄이 하나뿐이라 오른쪽에 적을 것이 없다 (ADR-103).
            차이순 목록(식비·교통·도시끼리 비자)은 제목 없이 축 안내 줄이 머리 노릇을 하고
            항목 개수도 그 줄 오른쪽에 적는다. */}
        {isRowSummary ? (
          <View className="flex-row items-center justify-between mb-2">
            <MonoLabel>{singlePickSection?.label ?? ''}</MonoLabel>
            {isPickList ? <Tiny color="gray-2">눌러서 선택</Tiny> : null}
          </View>
        ) : null}
        {/* ADR-089 도시끼리 모드의 학비·세금 — 도시마다 선택 줄 1개. 줄을 누르면 그
            도시의 선택 시트가 목록 모드로 열린다 (서울 모드는 화면 목록이 대신한다). */}
        {singlePickSection?.pickerCities !== undefined ? (
          <View className="bg-white rounded-card border border-line overflow-hidden mb-2">
            {singlePickSection.pickerCities.map((picker, idx, arr) => (
              <Pressable
                key={picker.id}
                onPress={() => setSheetCityId(picker.id)}
                // 데이터가 없는 도시는 고를 것이 없다 — 누를 수 없게 하고 "바꾸기" 도
                // 내지 않는다 (ADR-103, 주인 결정: 눌러도 쓸 수 없는 것은 뺀다).
                disabled={picker.choice === null}
                accessibilityRole="button"
                accessibilityState={{ disabled: picker.choice === null }}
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
                {picker.choice !== null && (
                  <Tiny color="gray" className="shrink-0">
                    바꾸기 ›
                  </Tiny>
                )}
              </Pressable>
            ))}
          </View>
        ) : null}
        {listItems.length === 0 ? (
          // 월세·학비·세금·비자만 비어 있을 수 있다 (식비·교통은 필수 항목).
          // 직접 입력 버튼은 서울 기준 모드 전용이라 (어느 도시의 입력인지 모호해진다)
          // 여기엔 없다 — ADR-089.
          <View className="bg-light-2 rounded-card p-4">
            <Small color="gray-2">{listEmptyText}</Small>
          </View>
        ) : (
          <>
            {/* 축 안내 — 막대 열과 같은 폭에 '← 쌈'(왼쪽 끝)·'비쌈 →'(오른쪽 끝)을 둔다.
                화살표는 글꼴 글자가 아니라 선 아이콘(Icon arrow-left·arrow-right)이고 화면
                읽기에서는 읽히지 않는다 (라벨이 대신 말한다).
                글자 위치·화살표·색이 아래 막대가 뻗는 방향·색과 같다. 양옆 칸은 DiffRow 의
                바깥 열 + 간격 (이름 88 + 10, 가격 72 + 10) 이고 비어 있다 (항목 개수 "N 항목"
                은 2026-12-14 에 없앴다). 기준 도시 이름은 화면에 쓰지 않고 (요약
                카드가 이미 말한다) 화면 읽기용 라벨에만 남긴다. */}
            <View className="flex-row items-center px-3 mb-1.5">
              <View
                className="flex-1 flex-row items-center"
                accessible
                accessibilityLabel={`막대가 왼쪽이면 ${baseCity.name.ko}보다 쌈, 오른쪽이면 비쌈`}
                testID={`detail-${cat}-axis`}
              >
                <View className="w-[98px]" />
                {/* -mx-px: 아이콘 상자 안쪽 여백(14 × 2/24 ≈ 1)만큼 밀어 화살촉이 막대 끝에 닿게 한다.
                    -translate-y-px: 한글 글자가 줄 가운데보다 조금 위에 앉아, 화살표를 1 올려 맞춘다. */}
                <View className="flex-1 flex-row items-center justify-between -mx-px">
                  <View className="flex-row items-center gap-[3px]">
                    <View className="-translate-y-px">
                      <Icon
                        name="arrow-left"
                        size={AXIS_ARROW_SIZE}
                        strokeWidth={AXIS_ARROW_STROKE}
                        color={colors.blue}
                        testID={`detail-${cat}-axis-arrow-left`}
                      />
                    </View>
                    <Tiny color="blue" className="font-manrope-bold">
                      쌈
                    </Tiny>
                  </View>
                  <View className="flex-row items-center gap-[3px]">
                    <Tiny color="orange" className="font-manrope-bold">
                      비쌈
                    </Tiny>
                    <View className="-translate-y-px">
                      <Icon
                        name="arrow-right"
                        size={AXIS_ARROW_SIZE}
                        strokeWidth={AXIS_ARROW_STROKE}
                        color={colors.orange}
                        testID={`detail-${cat}-axis-arrow-right`}
                      />
                    </View>
                  </View>
                </View>
              </View>
              <View className="w-[82px]" />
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
