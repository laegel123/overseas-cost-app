# Step 1: shared-parts

## 배경

식비 상세(ADR-102)의 환율 띠·출처 띠는 `app/detail/[cityId]/[category].tsx` 의 식비 트리 안에 JSX 로 박혀 있고, 출처 기관 표(`src/lib/sourceAgency.ts`)는 식비 출처 13개 도메인만 안다. 뒤 step 들이 교통·월세·비자·학비·세금 상세와 비교 화면에서 같은 띠를 쓰려면 먼저 부품으로 꺼내야 한다.

이 step 은 **부품을 꺼내고 넓히기만 한다.** 화면 구성은 바꾸지 않는다 — 식비 화면의 겉모습·testID·동작은 그대로여야 하고, 나머지 화면은 옛 구성 그대로여야 한다.

## 읽어야 할 파일

- `CLAUDE.md` — CRITICAL: 토큰 단일 출처, strict TS, 에러 삼킴 금지, 테스트 동반·`docs/TESTING.md` 인벤토리
- `docs/adr/102-food-detail-diff-list.md`, 이 phase 의 ADR (`ls docs/adr | tail -2` — step 0 산출물)
- `app/detail/[cityId]/[category].tsx` — `formatRateBand`, `renderAgencies`, 식비 트리(`if (isFood)` 블록)의 `InfoBand` 두 곳
- `src/components/InfoBand.tsx`, `src/lib/sourceAgency.ts`, `src/lib/format.ts` (`scaleRateUnit`, `formatMonthDay`), `src/lib/categoryMeta.ts`
- `src/lib/__tests__/sourceAgency.test.ts` — "21개 도시의 식비 출처가 모두 표에 있다" 를 시드 데이터로 고정하는 방식
- `app/detail/__tests__/[category].test.tsx` — 식비 describe (띠 관련 단정)
- `docs/TESTING.md` §9.3.3, §9.20.0b

## 작업

### 1. `src/components/RateBand.tsx` (신규)

식비 트리의 환율 띠를 그대로 옮긴 부품. `InfoBand` 를 안에서 쓴다.

```ts
export type RateBandProps = {
  /** 표시할 통화 — 호출부가 순서·중복·KRW 제외를 정해 넘긴다. */
  currencies: readonly string[];
  fx: ExchangeRates;
  /** ISO 시각. null 이면 "기준일 ?" */
  lastSync: string | null;
  testID?: string;
};
```

- 표기는 지금 식비 띠와 글자 하나 다르지 않게: `1 CAD = **962원**`, 1원 미만 통화는 `1,000 VND = **53원**`(`scaleRateUnit`), 환율 결측은 `1 XXX = ?원`, 오른쪽 `11월 8일 기준`.
- testID 규칙: 띠 `<testID>`, 통화 줄 `<testID>-<통화>`, 날짜 `<testID>-date`. 식비는 `testID="detail-rate"` 를 넘겨 지금 ID(`detail-rate`, `detail-rate-CAD`, `detail-rate-date`)가 유지된다.
- 화면 파일의 `formatRateBand` 는 이 부품으로 옮기고 화면에서 지운다. `formatRateLabel`(옛 부제용)은 **그대로 둔다** — 아직 5개 카테고리와 비교 화면이 쓴다.

### 2. `src/components/SourceBand.tsx` (신규)

식비 트리의 출처 띠 + `renderAgencies` 를 옮긴 부품.

```ts
export type SourceBandProps = {
  /**
   * 서울 모드 = 묶음 1개(도시 이름 소제목 없음), 도시끼리 모드 = 묶음 2개(도시 이름 소제목).
   * 소제목을 그릴지는 `showGroupNames` 로 호출부가 정한다.
   */
  groups: readonly { id: string; name: string; sources: readonly Pick<CitySource, 'name' | 'url'>[] }[];
  showGroupNames: boolean;
  lastSync: string | null;
  testID?: string;
};
```

- 지금 식비 띠와 같은 렌더: 기관 한글 이름 굵게 + 영문 옅게 한 줄, 출처가 없으면 "출처 정보가 없어요", 마지막 줄 `11월 8일 갱신` / `갱신일 ?`.
- testID 는 지금 것을 유지한다: 서울 모드 `detail-source-<n>`, 도시끼리 `detail-sources-city-<도시 id>` + `detail-source-<도시 id>-<n>`, 날짜 `detail-sources-date`. prop 모양은 위 시그니처에서 벗어나도 되지만 **이 testID 와 렌더 결과는 바꾸지 마라**(Maestro `05-detail/sources.yaml`, `category-food.yaml` 이 의존).
- 시그니처는 제안이다. 더 단순한 모양이 있으면 바꾸고 summary 에 적는다.

### 3. 식비 트리를 두 부품으로 교체

`app/detail/[cityId]/[category].tsx` 의 식비 트리에서 띠 두 곳만 `RateBand` / `SourceBand` 로 바꾼다. 그 밖의 줄은 건드리지 않는다. 옛 구성 트리(식비 아닌 5개)는 **한 줄도 바꾸지 않는다.**

### 4. `src/lib/sourceAgency.ts` — 기관 표 확장

월세·교통·비자 출처의 호스트를 표에 더한다. 지금 `data/cities/*.json` 에 있는 호스트 가운데 표에 없는 것은 아래 **34개**다(월세 4, 교통 19, 비자 11). 이름은 아래 표를 쓴다.

| 카테고리 | 호스트 | ko | en |
| -------- | ------ | -- | -- |
| 월세 | `census.gov` | 미국 인구조사국 | US Census Bureau |
| 월세 | `huduser.gov` | 미국 주택도시개발부 | HUD |
| 월세 | `molit.go.kr` | 국토교통부 | MOLIT |
| 월세 | `dsc.gov.ae` | 두바이 통계센터 | Dubai Statistics Centre |
| 교통 | `translink.ca` | 트랜스링크 | TransLink |
| 교통 | `ttc.ca` | 토론토 교통공사 | TTC |
| 교통 | `artm.quebec` | 몬트리올 광역교통청 | ARTM |
| 교통 | `mta.info` | 뉴욕 교통공사 | MTA |
| 교통 | `metro.net` | LA 메트로 | LA Metro |
| 교통 | `sfmta.com` | 샌프란시스코 교통국 | SFMTA |
| 교통 | `kingcounty.gov` | 킹카운티 메트로 | King County Metro |
| 교통 | `mbta.com` | 보스턴 교통공사 | MBTA |
| 교통 | `tfl.gov.uk` | 런던 교통공사 | Transport for London |
| 교통 | `bvg.de` | 베를린 교통공사 | BVG |
| 교통 | `mvv-muenchen.de` | 뮌헨 교통연합 | MVV |
| 교통 | `ratp.fr` | 파리 교통공사 | RATP |
| 교통 | `gvb.nl` | 암스테르담 교통공사 | GVB |
| 교통 | `tokyometro.jp` | 도쿄메트로 · 오사카메트로 | Tokyo Metro · Osaka Metro |
| 교통 | `lta.gov.sg` | 싱가포르 육상교통청 | LTA |
| 교통 | `hochiminhcity.gov.vn` | 호치민시 | Ho Chi Minh City |
| 교통 | `transportnsw.info` | NSW 교통국 · 빅토리아 PTV | Transport for NSW · PTV |
| 교통 | `rta.ae` | 두바이 도로교통청 | RTA |
| 교통 | `seoulmetro.co.kr` | 서울교통공사 | Seoul Metro |
| 비자 | `canada.ca` | 캐나다 이민부 | IRCC |
| 비자 | `travel.state.gov` | 미국 국무부 | US Department of State |
| 비자 | `gov.uk` | 영국 정부 | GOV.UK |
| 비자 | `bamf.de` | 독일 연방이주난민청 | BAMF |
| 비자 | `france-visas.gouv.fr` | 프랑스 비자청 | France-Visas |
| 비자 | `ind.nl` | 네덜란드 이민귀화청 | IND |
| 비자 | `mofa.go.jp` | 일본 외무성 | MOFA |
| 비자 | `ica.gov.sg` | 싱가포르 이민검문청 | ICA |
| 비자 | `immigration.gov.vn` | 베트남 출입국관리국 | Vietnam Immigration |
| 비자 | `immi.homeaffairs.gov.au` | 호주 내무부 | Department of Home Affairs |
| 비자 | `u.ae` | UAE 정부 포털 | u.ae |

규칙:

- **호스트 일치는 가장 구체적인(긴) 도메인이 이겨야 한다.** `gov.uk` 를 더하면 `www.ons.gov.uk`·`tfl.gov.uk` 도 `.gov.uk` 로 끝난다 — 표 순서에 기대지 말고 가장 긴 일치를 고르게 하고 테스트로 고정한다.
- `tokyometro.jp`(도쿄·오사카)와 `transportnsw.info`(시드니·멜버른)는 **두 도시가 같은 출처 URL 을 쓴다.** 출처 하나가 두 기관을 묶어 가리키므로 이름도 두 기관을 함께 적는다. 도시 id 로 갈라 한 기관만 내는 분기를 만들지 마라 — 이유: 출처 레코드가 실제로 두 기관을 묶고 있고, 어느 값이 어느 기관에서 왔는지는 데이터에 없다.
- **학비 출처(대학 도메인 20개)는 표에 넣지 않는다.** 이유: 출처 하나가 학교 2~3곳을 묶어 가리키는데("UBC · SFU · BCIT 공식 국제학생 학비 페이지") URL 은 그중 한 곳뿐이라, 호스트로 찾으면 한 학교만 출처인 것처럼 보인다. 학비는 지금 있는 대체 경로(`shortenSourceName` — 괄호 앞까지 줄인 이름, 영문 없음)로 나온다.
- 주석의 "식비 상세의 출처 띠 전용"·"새 식비 출처가 생기면" 을 실제에 맞게 고친다.
- `data/cities/*.json` 은 읽기만 한다.

### 5. `src/lib/josa.ts` (신규) — 조사 은/는

요약 카드 첫 줄 "{도시} {카테고리}는 {기준}보다" 의 조사가 지금은 "식비" 전용으로 `는` 이 박혀 있다(화면 주석 참조). "월세는 / 교통은 / 학비는 / 세금은 / 비자/정착은" 을 고르는 함수를 둔다.

```ts
/** 마지막 글자의 받침 유무로 '은' / '는' 을 고른다. */
export function topicParticle(word: string): '은' | '는';
```

- 마지막 글자가 한글 음절(U+AC00–U+D7A3)이 아니면 throw 한다(기존 에러 타입 재사용 — `src/lib/errors.ts` 를 읽고 맞는 것을 고른다). 조용히 기본값을 돌려주지 마라.
- `src/lib/index.ts` 에서 export. 식비 트리의 caption 이 이 함수를 쓰게 바꾼다 — 결과 문자열("밴쿠버 식비는 서울보다")은 같아야 한다.

### 6. 테스트

- `src/components/__tests__/RateBand.test.tsx`, `SourceBand.test.tsx` 신규: 한 통화·두 통화·VND 단위 확대·환율 결측·lastSync null / 묶음 1개·2개·출처 없음·같은 기관 중복 제거·표에 없는 출처의 줄인 이름.
- `src/lib/__tests__/sourceAgency.test.ts`: 시드 데이터(`data/cities/*.json` 또는 기존 테스트가 쓰는 시드)로 **21개 도시의 월세·교통·비자 출처가 모두 표에 있다**(영문 이름이 null 이 아님)를 고정. 식비 고정 테스트는 그대로 둔다. 학비 출처는 "표에 없고, 줄인 이름에 괄호가 없다" 를 고정. `www.ons.gov.uk` → 영국 통계청, `tfl.gov.uk` → 런던 교통공사, `www.gov.uk` → 영국 정부 3건을 따로 단정.
- `src/lib/__tests__/josa.test.ts` 신규: 6개 카테고리 라벨 + 받침 있는/없는 낱말 + 한글 아닌 입력 throw.
- `app/detail/__tests__/[category].test.tsx`: **기존 케이스를 고치지 않고** 전부 통과해야 한다.
- `docs/TESTING.md` 인벤토리에 신규 모듈 3개(RateBand·SourceBand·josa) 항목을 더하고 §9.3.3 을 갱신한다. **누락 = step 미완.**

## Acceptance Criteria

```bash
npm run typecheck
npm run lint
npx jest src/lib/__tests__/sourceAgency.test.ts src/lib/__tests__/josa.test.ts src/components/__tests__/RateBand.test.tsx src/components/__tests__/SourceBand.test.tsx
npx jest app/detail
npm test
git diff --stat -- "app/detail/__tests__/[category].test.tsx" app/compare/ data/ .maestro/ src/components/DiffRow.tsx src/components/cards/   # 비어 있음
grep -c "formatRateBand" "app/detail/[cityId]/[category].tsx"    # 0
grep -n "RateBand\|SourceBand" "app/detail/[cityId]/[category].tsx" | head
```

## 주인이 확인할 화면

이 step 은 겉모습이 바뀌지 않는 것이 목표다.

- 밴쿠버 → 식비: step 전과 똑같이 보여야 한다(환율 띠 "1 CAD = …원 · M월 D일 기준", 출처 띠 "캐나다 통계청 Statistics Canada").
- 호치민 → 식비: 환율 띠가 "1,000 VND = …원".
- 비교 탭에서 밴쿠버 vs 도쿄 → 식비: 환율 두 줄, 출처 묶음 2개.
- 밴쿠버 → 월세·교통: 옛 구성 그대로(아직 바뀌지 않음).

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 체크리스트: 식비 화면 testID·문구 불변, 옛 구성 트리 무변경, 토큰 외 색상값 없음, strict TS(`any` 없음), 기관 표 34행 추가.
3. `phases/detail-compare-redesign/index.json` 의 step 1 업데이트:
   - 성공 → `"status": "completed"`, `"summary": "RateBand·SourceBand 의 실제 prop 시그니처와 testID 규칙, topicParticle 위치·에러 타입, 기관 표에 더한 행 수와 가장 긴 일치 구현 방식, 학비 출처 처리"`
   - 3회 시도 후 실패 → `"status": "error"`, `"error_message": "…"`
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason": "…"` 후 즉시 중단

## 금지사항

- 식비 아닌 카테고리의 화면 구성을 바꾸지 마라. 이유: 화면은 step 하나에 하나씩 바꿔 주인이 확인한다.
- 식비 화면의 testID·문구·배치를 바꾸지 마라. 이유: 주인이 확정한 화면이고 Maestro flow 가 의존한다.
- `data/cities/*.json` 을 고치지 마라. 이유: ADR-032 — 데이터는 자동 갱신 전용이다. 출처 이름이 길거나 이상해도 표(`sourceAgency.ts`)에서만 푼다.
- `DiffRow`·`DiffSummaryCard` 를 고치지 마라. 이유: 필요한 prop 은 그 화면을 다루는 step 에서 더한다.
- 기존 detail 테스트 케이스를 고치지 마라. 이유: "식비 화면 불변" 의 증거다.
