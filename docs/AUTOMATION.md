# 데이터 자동화 인프라

해외 생활비 비교 앱의 데이터는 **공공 출처에서 자동으로 갱신**된다 (ADR-031, ADR-032). 본 문서는 GitHub Actions cron + per-source fetch 스크립트의 인프라·스케줄·시크릿·에러 처리·테스트를 명세한다.

수동 큐레이션은 **금지**(ADR-028 supersede). 모든 데이터 변경은 자동 PR 또는 자동 commit 으로만 발생.

## 1. 인프라 개요

```
GitHub Actions (cron schedule)
  ├─ refresh-fx        (일 1회)       — 환율
  ├─ refresh-prices    (주 1회)       — 식재료·외식 물가
  ├─ refresh-rent      (월 1회)       — 임차료 통계
  ├─ refresh-transit   (분기 1회)     — 교통공사 fare
  ├─ refresh-tuition   (분기 1회)     — 대학 학비
  └─ refresh-visa      (분기 1회)     — 비자 fee

각 워크플로우:
  1. checkout repo
  2. install Node deps
  3. run scripts/refresh/<source>.mjs (각 source 별 fetch + transform)
  4. validate (schema + outlier detection)
  5. write data/cities/<id>.json (변경분만)
  6. run npm run build:data → data/all.json + data/seed/all.json
  7. 변동 폭 ≤5%: 자동 commit + push
  8. 변동 폭 5~30%: 자동 PR + auto-update 라벨
  9. 변동 폭 >30%: 자동 PR + outlier 🚨 라벨
  10. 실패: 워크플로우 fail → GitHub 기본 알림 (운영자 이메일)
```

호스팅: GitHub Actions (public repo 무료, 사실상 무제한). 외부 비용 0원.

## 2. 디렉터리 구조

```
.github/workflows/
  ├── refresh-fx.yml
  ├── refresh-prices.yml
  ├── refresh-rent.yml
  ├── refresh-transit.yml
  ├── refresh-tuition.yml
  └── refresh-visa.yml

scripts/refresh/
  ├── _common.mjs         # 공통 헬퍼 (fetch, retry, validation, commit logic)
  ├── _outlier.mjs        # 변동 폭 검증 + iterNumericFields
  ├── _diff.mjs           # 직전 분기 대비 비교
  ├── _registry.mjs       # 도시 ↔ 출처 매핑 (DATA_SOURCES.md 의 코드화)
  ├── _cities.mjs         # 27개 해외 도시 공통 메타 (visas / universities 단일 출처)
  ├── _run.mjs            # CLI wrapper — 모든 fetcher default export 를 호출 + path traversal 방어
  │
  ├── kr_molit.mjs        # 한국 국토부 실거래가 (임차료)
  ├── kr_kca.mjs          # 한국소비자원 참가격 (식재료)
  ├── kr_kosis.mjs        # 통계청 외식·교통 CPI
  ├── kr_seoul_metro.mjs  # 서울교통공사 fare
  │
  ├── ca_cmhc.mjs         # 캐나다 임차료
  ├── ca_statcan.mjs      # 캐나다 식재료 (StatCan 주별 평균 소매가) + 라면·외식·카페 정적 추정치
  ├── ca_translink.mjs    # TransLink fare
  ├── ca_ttc.mjs          # TTC fare
  ├── ca_stm.mjs          # 몬트리올 fare (ARTM 요금표)
  ├── ca_calgary_transit.mjs # Calgary Transit fare + 택시 근거 문서 (ADR-116)
  │
  ├── us_hud.mjs          # 미국 HUD FMR (임차료)
  ├── us_census.mjs       # 미국 Census ACS (median rent)
  ├── us_bls.mjs          # 미국 BLS (식재료·외식 CPI by region)
  ├── us_transit.mjs      # MTA/LA Metro/SFMTA/King County/MBTA fare
  │
  ├── uk_ons.mjs          # 영국 ONS (임차료·식재료 평균가) + 런던 외식 정적 추정치
  ├── uk_tfl.mjs          # TfL fare API
  │
  ├── de_destatis.mjs     # 독일 통계청 (임차료·CPI)
  ├── de_transit.mjs      # BVG/MVV fare
  │
  ├── fr_insee.mjs        # 프랑스 INSEE
  ├── fr_ratp.mjs         # RATP fare
  │
  ├── nl_cbs.mjs          # 네덜란드 CBS
  ├── nl_gvb.mjs          # GVB fare
  │
  ├── au_abs.mjs          # 호주 ABS
  ├── au_transit.mjs      # Transport NSW + PTV fare
  │
  ├── jp_estat.mjs        # 일본 e-Stat (임차료·CPI)
  ├── jp_transit.mjs      # 도쿄메트로 + 大阪Metro fare
  │
  ├── sg_singstat.mjs     # 싱가포르 SingStat
  ├── sg_lta.mjs          # LTA fare
  │
  ├── vn_gso.mjs          # 베트남 GSO (입자도 한계)
  │
  ├── ae_fcsc.mjs         # UAE FCSC + DSC
  ├── ae_rta.mjs          # RTA Dubai fare
  │
  ├── eu_eurostat.mjs     # EU Eurostat fallback (v1.x — 라이브러리 골조, 실제 fallback 미연결)
  │
  ├── universities.mjs    # 대학 학비 (각 대학 공식 page fetch)
  └── visas.mjs           # 비자 fee (정부 page fetch)

scripts/
  ├── build_data.mjs      # data/cities/*.json → data/all.json + data/seed/all.json
  ├── open_data_pr.sh     # 갱신 결과를 PR 로 열기 — 일시 오류면 재시도 (ADR-112)
  └── validate_cities.mjs # 스키마 + outlier 검증
```

## 3. 스크립트 표준 인터페이스

모든 `scripts/refresh/<source>.mjs` 는 동일 인터페이스:

```ts
// scripts/refresh/_types.d.ts
export interface RefreshResult {
  source: string; // 'kr_molit'
  cities: string[]; // 영향받은 도시 id 목록
  fields: string[]; // 영향받은 필드 (예: 'rent.oneBed')
  changes: Array<{
    cityId: string;
    field: string;
    oldValue: number | null;
    newValue: number | null;
    pctChange: number; // 변동률 (0.05 = 5%)
  }>;
  errors: Array<{ cityId: string; reason: string }>;
  warnings?: Array<{ cityId: string; reason: string }>; // 선택 — ADR-079
}

// 모든 스크립트 default export:
export default async function refresh(): Promise<RefreshResult>;
```

**`errors` vs `warnings` 분류 규칙 (ADR-079, 단일 기준):**

| 채널 | 의미 | 예 | 종료 코드 영향 |
| --- | --- | --- | --- |
| `errors` | 그 도시에 대해 **신뢰할 수 있는 값을 내지 못함** | 대체값(STATIC) 없음, Unknown city, 기존 파일 읽기 실패, write 실패, 파싱 실패 후 대체 경로 없음 | `isTotalFailure` 대상 — 전부 실패면 exit 1 |
| `warnings` | 결과값은 유효(정적값·기존값·실값)하지만 **출처 이상 또는 품질 의심** | 도달성 확인 실패(값은 원래 STATIC), 실 fetch 실패 → STATIC 대체, 보조 호출 실패, 데이터 품질 의심 | 없음. `_run.mjs` 가 `::warning title=<source>::<cityId>: <reason>` 으로 노출 |

`warnings` 는 **선택 필드**다 — `_run.mjs` 는 `result?.warnings ?? []` 로 읽는다. 결과값이 유효한 경고를 `errors` 에 담으면 정적값이 main 과 같아 `cities=0` 일 때 `isTotalFailure` 가 정상 동작을 실패로 오인한다 (2026-09-21 `ca_statcan`).

공통 헬퍼 (`_common.mjs` / `_outlier.mjs`):

```ts
// _common.mjs
export async function fetchWithRetry(url, opts?): Promise<Response>; // exponential backoff 3회
export async function readCity(id): Promise<CityCostData>;
export async function writeCity(id, data, source): Promise<void>; // sources 자동 갱신
// source = { category, name, url, legacyNames?: string[] } 또는 그 배열.
//  - name: 기관 고유명은 원어, 우리가 짓는 서술형 문구는 한국어 (ADR-070)
//  - legacyNames: 이 출처의 구 이름들. upsert 전에 같은 category 의 해당 항목을 제거해
//    출처명 변경 시 구/신 항목이 중복 누적되는 것을 막는다. 데이터에는 기록되지 않는다.
export function hasLegacySourceName(sources, source): boolean; // 이름 이전이 남았는지 판정
export function isTotalFailure(result): boolean; // 갱신 0건 + 에러 1건 이상 = 대상 전부 실패
//  - warnings 는 판정 대상이 아니다 (애초에 errors 에 없으므로 자연히 빠진다 — ADR-079)

// _outlier.mjs — classifyChange 는 oldVal/newVal 두 인자를 받아 분기 분류
export function classifyChange(
  oldVal: number | null,
  newVal: number | null,
): 'new' | 'commit' | 'pr-update' | 'pr-outlier' | 'pr-removed';
```

**종료 코드 규약 (`_run.mjs`):**

- **부분 실패는 exit 0** — 갱신된 도시가 1개 이상이면 나머지 도시의 `errors` 는 경고만 출력하고 0 으로 끝난다. 다른 source 는 영향 없이 진행 (§7.1).
- **에러 0건은 항상 exit 0** — 값 변동이 없어 `cities` 가 비는 것은 대부분 fetcher 의 평상시 정상 상태다. 이를 실패로 보면 모든 refresh 워크플로우가 빨간불이 된다.
- **대상 전부 실패(갱신 0건 + 에러 1건 이상)는 exit 1** — `_common.mjs` 의 `isTotalFailure(result)` 가 판정하고, `_run.mjs` 가 도시별 `reason` 목록을 출력한 뒤 `process.exit(1)`. 워크플로우 step 이 실패하므로 운영자에게 GitHub 기본 알림이 간다 (§7.3).
- **throw 는 exit 1** — `MissingApiKeyError` 등 fetcher 가 던진 예외.
- **`warnings` 는 종료 코드에 무영향** — 결과값이 유효한 출처 이상·품질 의심이므로 건수 요약(`[src] N warning(s)`) + 도시별 `::warning::` annotation 으로만 노출한다 (ADR-079).

전부 실패를 구분하는 이유: `ca_cmhc` 가 잘못된 StatCan 벡터로 3개 도시 **전부** 실패하면서도 `errors` 배열에만 기록해 exit 0 으로 끝났고, 월 1회 cron 이 매번 초록불이라 "도입 이래 한 번도 동작한 적 없는 fetcher" 가 수개월간 보이지 않았다 (ADR-078).

**출처 디스크립터의 두 형태:**

- **모듈 상수 `export const SOURCE = { ... }`** — 도시와 무관하게 출처가 하나인 fetcher (`ca_cmhc`, `us_bls` 등).
- **`export function buildSource(cityId)`** — 도시마다 출처 URL·기관이 다른 fetcher. `universities.mjs` / `visas.mjs` 가 이 형태다 (ADR-071). registry(`UNIVERSITY_REGISTRY` / `VISA_REGISTRY` + `CITY_TO_COUNTRY`) 에서 도시별 실제 공공 출처 URL·기관명을 읽어 디스크립터를 만들며, **registry 미등록 도시는 명시적 throw** (silent fallback 금지). `refresh()` 는 도시 루프마다 `buildSource(cityId)` 를 한 번 호출해 변수에 담고 `hasLegacySourceName` / `writeCity` 양쪽에 같은 객체를 넘긴다. (`de_transit.mjs` 처럼 `{ ...SOURCE, name, url }` 로 도시별 오버라이드하는 중간 형태도 있다.)

**출처명 변경 절차 (ADR-070):**

1. 출처명을 새 이름으로 바꾸고 `legacyNames` 에 구 이름을 **전부** 추가한다 — 세대가 여러 번 바뀌었으면 이전 세대 이름도 모두 남긴다. 하나라도 빠지면 그 이름의 항목이 지워지지 않아 도시별로 출처가 중복 append 된다.
2. fetcher 의 write 조건을 `hasChanges || hasLegacySourceName(oldData?.sources, source)` 로 둔다 — 숫자 변동이 없는 정적 출처(`universities` / `visas`) 도 다음 cron 에서 이름이 이전된다. 이전이 끝나면 `hasLegacySourceName` 이 false 라 다시 no-op (멱등).
3. 데이터 JSON 은 직접 편집하지 않는다 (ADR-032) — `_run.mjs` → `build_data.mjs` → `validate_cities.mjs` 순으로 재생성한다.

## 4. 워크플로우 명세

### 4.1 `refresh-prices.yml` — 주 1회

```yaml
name: Refresh Prices (food + dining)
on:
  schedule:
    - cron: '30 14 * * 1'  # 매주 월요일 14:30 UTC (= 23:30 KST, 09:30 EST / 10:30 EDT)
  workflow_dispatch:
permissions:
  contents: write
  pull-requests: write
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci
      - run: node scripts/refresh/kr_kca.mjs
        env: { KR_DATA_API_KEY: ${{ secrets.KR_DATA_API_KEY }} }
      - run: node scripts/refresh/us_bls.mjs
        env: { US_BLS_API_KEY: ${{ secrets.US_BLS_API_KEY }} }
      - run: node scripts/refresh/uk_ons.mjs
      - run: node scripts/refresh/de_destatis.mjs
      - run: node scripts/refresh/fr_insee.mjs
      - run: node scripts/refresh/nl_cbs.mjs
      - run: node scripts/refresh/au_abs.mjs
      - run: node scripts/refresh/jp_estat.mjs
        env: { JP_ESTAT_APP_ID: ${{ secrets.JP_ESTAT_APP_ID }} }
      - run: node scripts/refresh/sg_singstat.mjs
      - run: node scripts/refresh/vn_gso.mjs
      - run: node scripts/refresh/ae_fcsc.mjs
      - run: node scripts/refresh/ca_statcan.mjs
      - run: node scripts/build_data.mjs
      - run: node scripts/validate_cities.mjs
      - run: bash scripts/open_data_pr.sh
        if: ${{ env.HAS_OUTLIERS == 'true' }}
        env:
          GH_TOKEN: ${{ github.token }}
          COMMIT_MESSAGE: 'data: weekly prices refresh (outliers)'
          BRANCH: auto/refresh-prices-outlier-${{ github.run_id }}
          TITLE: 'data: weekly prices refresh — review needed'
          LABEL: outlier
          BODY: …
      - run: git push
        if: ${{ env.HAS_OUTLIERS != 'true' }}
```

**실행 시각 — StatCan WDS 점검 시간대 회피 (ADR-098).** `ca_statcan` 은 StatCan WDS 에서 표 18-10-0245 의 평균 소매가를 받는다. WDS 는 미 동부 기준 00:00~08:30 (= 05:00~13:30 UTC, 서머타임 04:00~12:30 UTC) 에 데이터를 주지 않을 수 있다 (§4.2). 정기 실행은 이 구간이 끝난 직후인 월요일 14:30 UTC 로 두고, `refresh-rent` (매월 1일 14:00 UTC) 와 30분 떨어뜨렸다.

- **GitHub 가 정기 실행을 늦게 시작한다.** 2026-10~12 의 `refresh-prices` 정기 실행은 예정보다 7~13.6시간 늦었고, `refresh-fx`·`refresh-rent` 는 19~23시간 늦은 날도 있었다. 14:30 UTC 는 13.5시간(서머타임) ~ 14.5시간 지연까지 구간 밖이다. 그보다 늦으면 `ca_statcan` 조회가 실패할 수 있다 — 그때는 기존 값을 유지하고 warnings 만 남으며(실행은 초록), 다음 주 실행이 다시 받는다.
- **수동 실행 (`workflow_dispatch`) 도 점검 구간을 피한다.** 한국 시간 **14:00~22:30**, 미국 서머타임 기간에는 **13:00~21:30**.
- `kr_kca`·`kr_kosis`·`us_bls` 는 시각 제약이 확인된 바 없다.

### 4.2 `refresh-rent.yml` — 월 1회

```yaml
name: Refresh Rent
on:
  schedule:
    - cron: '0 14 1 * *' # 매월 1일 14:00 UTC (= 23:00 KST, 09:00 EST / 10:00 EDT)
  workflow_dispatch:
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - ... (위와 유사)
      - run: node scripts/refresh/kr_molit.mjs
      - run: node scripts/refresh/ca_cmhc.mjs
      - run: node scripts/refresh/us_hud.mjs
        env: { US_HUD_API_KEY: ${{ secrets.US_HUD_API_KEY }} } # Bearer 토큰, 없으면 skip (§4.5c)
      - run: node scripts/refresh/us_census.mjs
      - run: node scripts/refresh/uk_ons.mjs # rent dataset
      - run: node scripts/refresh/de_destatis.mjs
      - run: node scripts/refresh/fr_insee.mjs
      - run: node scripts/refresh/nl_cbs.mjs
      - run: node scripts/refresh/au_abs.mjs
      - run: node scripts/refresh/jp_estat.mjs
      - run: node scripts/refresh/sg_singstat.mjs
      - ...
```

**실행 시각 — StatCan WDS 점검 시간대 회피 (ADR-085).** `ca_cmhc` 가 부르는 StatCan WDS 는 미 동부 기준 00:00~08:30 에 일부 메서드가 데이터를 주지 않는다 (HTTP 409/503, [WDS 사용자 가이드](https://www.statcan.gc.ca/en/developers/wds/user-guide) Availability 절). 정기 실행은 이 구간 밖인 14:00 UTC 로 둔다. 지금까지 GitHub 가 정기 실행을 1.5~7시간 늦게 시작했는데, 그만큼 늦어도 다음 점검 구간(04:00 UTC~) 한참 전에 끝난다.

- **수동 실행 (`workflow_dispatch`) 도 점검 구간을 피한다.** 한국 시간으로 **14:00~22:30**, 미국 서머타임 기간(3월 둘째 일요일~11월 첫째 일요일)에는 **13:00~21:30** 이 점검 구간이다. 이 시간에 돌리면 `ca_cmhc` 가 503 으로 실패할 수 있다 — 실패해도 다른 fetcher 결과는 반영되고(§4.5d) 게이트만 빨간불이다.

### 4.3 `refresh-transit.yml` — 분기 1회

> **호치민(VN) transit 은 본 워크플로우에서 갱신되지 않음 — 의도적**. `vn_gso.mjs` 가 rent + food + transport 통합형이라 같은 도시 파일을 1회 writeCity 로 갱신해야 하므로, 호치민 transport 는 분기 transit 이 아니라 월간 `refresh-rent.yml` 의 `vn_gso` step 에서 함께 갱신된다. 결과적으로 호치민 transport 는 다른 도시(분기)보다 자주 (월) 갱신될 수 있으나 정적 추정치 변동이 거의 없어 실질 영향은 0.

> **오스틴 CapMetro 요금 인상 (2027-01-10, 2029-01) — 인상 뒤 수동 실행.** 정기 실행은 분기 첫 달 1일 18:00 UTC 라 2027-01-01 실행은 인상 전 요금을 읽고, 그다음 정기 실행은 2027-04-01 이다. 인상일이 지나면 운영자가 main 에서 `refresh-transit` 을 한 번 `workflow_dispatch` 한다 (StatCan 을 부르지 않아 실행 시각 제약 없음). 날짜별 요금을 코드에 넣지 않는다 — 공식 페이지가 바뀐 뒤 읽는다 (ADR-111).

> **캘거리 Calgary Transit 요금 인상 (2027-01-01).** 요금 페이지가 칸마다 지금 요금(굵은 글씨)과 예고 요금("($4.15 effective Jan 1, 2027)", 기울임 글씨)을 함께 싣는다. `ca_calgary_transit` 은 예고 금액을 읽지 않고 지금 요금만 읽는다. 지금 `refresh-transit.yml` 의 cron 은 분기 첫 달 **2일 09:00 UTC** 라 다음 정기 실행(2027-01-02)이 인상 뒤 페이지를 읽을 수 있다. 그날까지 페이지가 바뀌지 않았으면 다음 정기 실행은 2027-04-02 이므로, 페이지가 바뀐 것을 확인한 뒤 운영자가 main 에서 `refresh-transit` 을 한 번 `workflow_dispatch` 한다. 새 요금이 데이터에 들어가면 `ca_calgary_transit.mjs` 의 `STATIC_FARES` 도 4.15·131 로 고친다 — 그대로 두면 페이지를 못 읽은 실행이 옛 요금으로 되돌린다 (ADR-116).

```yaml
name: Refresh Transit
on:
  schedule:
    - cron: '0 18 1 1,4,7,10 *' # 분기 첫 달 1일
  workflow_dispatch:
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - ... (위와 유사)
      - run: node scripts/refresh/kr_seoul_metro.mjs
      - run: node scripts/refresh/ca_translink.mjs
      - run: node scripts/refresh/ca_ttc.mjs
      - run: node scripts/refresh/ca_stm.mjs
      - run: node scripts/refresh/ca_calgary_transit.mjs
      - run: node scripts/refresh/us_transit.mjs
      - run: node scripts/refresh/uk_tfl.mjs
      - run: node scripts/refresh/de_transit.mjs
      - run: node scripts/refresh/fr_ratp.mjs
      - run: node scripts/refresh/nl_gvb.mjs
      - run: node scripts/refresh/au_transit.mjs
      - run: node scripts/refresh/jp_transit.mjs
      - run: node scripts/refresh/sg_lta.mjs
      - run: node scripts/refresh/ae_rta.mjs
      - ...
```

### 4.4 `refresh-tuition.yml` — 분기 1회

> **출처 기록**: `buildSource(cityId)` 가 도시별 디스크립터를 만든다 (ADR-071) — `url` 은 `UNIVERSITY_REGISTRY[cityId]` 첫 대학의 공식 페이지, `name` 은 `` `${대학명 · 나열} 공식 국제학생 학비 페이지 (정적 추정치)` `` (예: `UBC · SFU · BCIT 공식 국제학생 학비 페이지 (정적 추정치)`).
>
> **v1.0 한계**: `universities.mjs` 는 페이지 reachability 만 확인하고 HTML 파싱은 미구현 — 모든 대학이 항상 `UNIVERSITY_REGISTRY.staticAnnual` 을 반환한다. 결과적으로 `data/cities/*.json` 의 `tuition[].annual` 변동이 발생하지 않으며, `detect_outliers` 의 `outlier`/`update` PR 분기는 본 워크플로우에서 절대 트리거되지 않고 직접 commit (변경 0) 으로 종료된다. 학교별 selector 도입은 v1.x 별도 phase.


```yaml
name: Refresh Tuition
on:
  schedule:
    - cron: '0 18 15 1,4,7,10 *' # 분기 첫 달 15일
  workflow_dispatch:
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - ... (위와 유사)
      - run: node scripts/refresh/universities.mjs
      - ... (build + commit/PR)
```

### 4.5 `refresh-visa.yml` — 분기 1회

> **출처 기록**: `buildSource(cityId)` 가 도시별 디스크립터를 만든다 (ADR-071) — `url` 은 `VISA_REGISTRY[CITY_TO_COUNTRY[cityId]].url`, `name` 은 `` `${기관} 공식 비자 수수료 페이지 (정적 추정치)` `` (예: `캐나다 이민·난민·시민권부(IRCC) 공식 비자 수수료 페이지 (정적 추정치)`). 기관 표기는 `VISA_REGISTRY[code].name` 이 단일 출처다.
>
> **v1.0 한계**: `visas.mjs` 도 동일 — 정부 비자 페이지 reachability 만 확인하고 HTML 파싱은 미구현 (`VISA_REGISTRY` 의 static 값 항상 반환). `outlier`/`update` PR 분기 트리거 0. 국가별 selector 도입은 v1.x 별도 phase.


```yaml
name: Refresh Visa
on:
  schedule:
    - cron: '0 18 20 1,4,7,10 *' # 분기 첫 달 20일
  workflow_dispatch:
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - ... (위와 유사)
      - run: node scripts/refresh/visas.mjs
      - ... (build + commit/PR)
```

### 4.5b 워크플로우 동시성 (concurrency)

각 워크플로우는 **카테고리별 고유** concurrency group 을 사용한다 — 같은 카테고리의 동시 실행은 직렬화하지만 카테고리 간에는 병렬 실행을 허용해 처리량을 올린다. 카테고리 간 git push race 는 push retry 루프 (`git rebase --abort` → `git pull --rebase` → `git push` 3회) 가 흡수한다.

```yaml
concurrency:
  # refresh-fx.yml
  group: data-refresh-fx-${{ github.ref }}
  # refresh-prices.yml
  group: data-refresh-prices-${{ github.ref }}
  # refresh-rent / refresh-transit / refresh-tuition / refresh-visa 도 카테고리별 고유 group
  cancel-in-progress: false
```

- `cancel-in-progress: false` — 같은 카테고리의 진행 중 워크플로우 완료까지 대기 (취소 X, 큐잉). 부분 실행으로 인한 데이터 불완전 갱신 차단.
- 카테고리별 고유 group: fx / prices / rent / transit / tuition / visa 가 같은 ref 에서도 병렬 실행 가능. 운영자 관점 "월요일 아침에 prices · transit 동시 실행" 같은 시나리오 정상.
- 카테고리 간 push race: 두 카테고리가 같은 push 윈도우에 들어오면 push retry 가 fast-forward 충돌을 처리. `integration.test.ts` 가 push retry 패턴을 회귀 검증.

### 4.5c API 키 부재 시 처리

PR 환경 (fork 의 PR 등) 에서 secrets 노출 안 됨:

```yaml
- name: Skip if API key absent
  if: ${{ env.KR_DATA_API_KEY == '' }}
  run: |
    echo "::warning::KR_DATA_API_KEY not set, skipping kr_molit.mjs"
    exit 0
- run: node scripts/refresh/kr_molit.mjs
  env: { KR_DATA_API_KEY: ${{ secrets.KR_DATA_API_KEY }} }
```

- 키 없는 source 는 **skip + warning** (워크플로우 fail 안 함)
- main branch 의 scheduled trigger 에서는 secrets 항상 가용

### 4.5d fetcher step 격리 + 실패 집계 게이트 (ADR-079)

fetcher 하나의 exit 1 이 뒤의 fetcher·build·validate·PR/commit 을 통째로 skip 시키지 않도록, `_run.mjs` 를 실행하는 **모든 step** 은 격리한다. 마지막 step 이 실패를 모아 빨간불로 만든다 — 성공한 fetcher 의 결과는 PR/커밋으로 반영되고 실패는 숨지 않는다.

```yaml
- name: Refresh US HUD
  id: us_hud                       # 모듈명 그대로 (워크플로우 내 유일)
  if: env.US_HUD_API_KEY != ''     # API 키 분기 쌍의 실행 step (§4.5c)
  run: node scripts/refresh/_run.mjs us_hud
  continue-on-error: true
# … build → validate → detect_outliers → PR/commit (continue-on-error 없음) …
- name: Fail if any fetcher failed  # 항상 마지막 step
  if: always()
  env:
    FETCHER_OUTCOMES: >-
      ca_cmhc=${{ steps.ca_cmhc.outcome }}
      us_hud=${{ steps.us_hud.outcome }}
  run: |
    # outcome == failure 인 모듈을 ::error title=<module>:: 로 나열 후 exit 1, 없으면 exit 0
```

- **outcome 을 본다** — `continue-on-error` step 의 `conclusion` 은 항상 `success` 라 실패가 가려진다. skip 된 step (API 키 부재) 의 outcome 은 `skipped` 로 실패가 아니다.
- API 키 분기 쌍 (§4.5c) 은 **실행 step 에만** `id` + `continue-on-error` 를 붙인다. skip 안내 step 은 그대로.
- build·validate·detect_outliers·PR·commit step 에는 `continue-on-error` 를 붙이지 않는다 — 스키마 위반은 fail-fast. 이들이 실패해도 게이트는 `always()` 라 실행돼 fetcher 실패를 함께 보고한다.
- 새 fetcher step 추가 시 게이트의 `FETCHER_OUTCOMES` 에도 한 줄 추가. `integration.test.ts` 가 (1) fetcher step 의 `id`·`continue-on-error`, (2) 마지막 step 이 모든 fetcher id 를 참조하는 `always()` 게이트인지, (3) build·validate·detect_outliers 에 `continue-on-error` 가 없는지 회귀 검증한다.

### 4.6 `refresh-fx.yml` — 일 1회 (백업)

클라이언트가 일별 fetch 하지만, GitHub Actions 도 백업으로 fallback 값 갱신:

```yaml
name: Refresh FX (backup)
on:
  schedule:
    - cron: '0 0 * * *' # 매일 00:00 UTC
  workflow_dispatch:
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - ...
      - run: node scripts/refresh/fx_backup.mjs
        # data/fx_fallback.json 갱신 — 한국은행 환율 (3차 fallback)
```

## 5. API Keys / Secrets

GitHub Actions Secrets 로 관리. 무료 키들이라 비용 0.

| Secret              | 출처                              | 발급                                                     |
| ------------------- | --------------------------------- | -------------------------------------------------------- |
| `KR_DATA_API_KEY`   | 공공데이터포털 (국토부·KCA)       | https://www.data.go.kr — 무료, 즉시. 서비스마다 활용신청 (`kr_molit` 전월세·`kr_kca` 생필품 가격, 둘 다 자동승인) |
| `KOSIS_API_KEY`     | KOSIS 공유서비스 (`kr_kosis`)     | https://kosis.kr/openapi/ — 무료, 회원가입 후 인증키 신청. 공공데이터포털 키와 다르다. 없으면 `kr_kosis` skip + 경고 (ADR-090) |
| `US_BLS_API_KEY`    | US BLS API                        | https://www.bls.gov/developers/ — 무료, 이메일 인증      |
| `US_CENSUS_API_KEY` | US Census                         | https://api.census.gov/data/key_signup.html — 무료, 즉시 |
| `US_HUD_API_KEY`    | HUD User FMR API (`us_hud`)       | https://www.huduser.gov/hudapi/public/register — 무료, 가입·메일 인증 후 access token 생성. `Authorization: Bearer` 로 전송 (ADR-085) |
| `JP_ESTAT_APP_ID`   | 일본 e-Stat                       | https://www.e-stat.go.jp/api/ — 무료, 가입               |
| `SG_DATA_GOV_KEY`   | data.gov.sg                       | https://data.gov.sg — 일부 dataset 키 필요               |

대부분의 EU·캐나다·호주·UK 통계 API 는 키 불필요.

Local development:

- `.env.local` 에 동일 키 (gitignore)
- `dotenv` 로 로드

## 6. 변동 검증 정책

`scripts/refresh/_outlier.mjs`:

```ts
export function classifyChange(
  oldVal: number | null,
  newVal: number | null,
): 'new' | 'commit' | 'pr-update' | 'pr-outlier' | 'pr-removed' {
  if (oldVal === null && newVal !== null) return 'new'; // 신규 항목 — PR
  if (oldVal !== null && newVal === null) return 'pr-removed'; // 제거 — PR (확인 필요)
  if (oldVal === null && newVal === null) return 'commit'; // 둘 다 null
  const pct = Math.abs((newVal! - oldVal!) / oldVal!);
  if (pct < 0.05) return 'commit'; // <5%: 자동 commit
  if (pct < 0.3) return 'pr-update'; // 5~30%: PR auto-update
  return 'pr-outlier'; // ≥30%: PR outlier 🚨
}
```

PR 자동 생성: `scripts/open_data_pr.sh` (일시 오류면 최대 3번 시도, §7.5 · ADR-112). 라벨 자동 부여:

- `auto-update`: 5~30% 변동 묶음
- `outlier`: ≥30% 변동 묶음
- `auto-commit-failed`: workflow 실패 (별도 대응)

**자동 PR 은 `generatedAt`·`fxBaseDate` 를 바꾸지 않는다 (ADR-095).** 모든 갱신이 `data/all.json`·`data/seed/all.json` 의 이 두 줄을 새로 쓰므로, PR 에 넣으면 PR 이 열려 있는 동안 main 에 들어온 다른 갱신 커밋(환율은 매일)과 충돌한다. 6개 워크플로 모두 `Detect outliers` 뒤 PR 을 여는 조건일 때만 `node scripts/build_data.mjs --keep-generated-at` 로 다시 빌드해 두 값을 HEAD 그대로 둔다. main 직접 커밋 경로는 종전대로 새 시각을 쓴다. 앱은 두 값을 표시하거나 신선도 판단에 쓰지 않는다 — 병합 뒤 값이 오래돼 보여도 영향이 없고, 다음 환율 갱신에서 새 시각이 된다. 같은 도시의 같은 값을 바꾸는 충돌은 그대로 드러나니 직접 풀어야 한다.

## 7. 에러 처리·재시도·알림

### 7.1 fetch 실패

- exponential backoff (1s, 2s, 4s) 3회 재시도 → 4회 모두 실패 시 `fetchWithRetry` 가 `FetchRetryExhaustedError` throw.
  - 네트워크 오류면 문구에 `err.cause.code` 를 붙인다. 예: `fetch failed (UND_ERR_CONNECT_TIMEOUT)`.
  - `cause.message` 는 접속 IP 를 담아 넣지 않는다 (ADR-118).
  - 한국 공공 호스트에만 연결이 안 되면 §7.6.
- fetcher 가 그 예외를 도시 단위로 잡아 §3 분류 규칙대로 보고한다 (ADR-079):
  - **정적값·기존값으로 대체할 수 있으면** → `warnings` 에 기록하고 계속. `_run.mjs` 가 `::warning title=<source>::<cityId>: <reason>` 으로 노출하고 **종료 코드는 0**.
  - **대체 경로가 없으면** → `errors` 에 기록. 일부 도시만이면 exit 0, 대상 전부면 `isTotalFailure` 로 exit 1.
- 워크플로우 수준 최종 동작 (§4.5d):

| 상황 | fetcher step | 이후 step | 워크플로우 결과 |
| --- | --- | --- | --- |
| 경고만 (`warnings`) | `::warning::` 노란 표시, exit 0 | 정상 진행 | 초록 (annotation 에 경고) |
| 일부 도시 `errors` | exit 0 | 정상 진행 | 초록 |
| 진짜 실패 (throw / `isTotalFailure`) | exit 1 → `continue-on-error` 로 격리 (outcome=failure) | 나머지 fetcher·build·validate·detect_outliers·PR/commit 계속 — 성공분은 반영 | 게이트가 `::error title=<module>::` 나열 후 **빨간불** |
| API 키 부재 | 실행 step skip (outcome=skipped), 안내 step 이 `::warning::` | 정상 진행 | 초록 |
| build·validate 실패 | — | fail-fast (이후 PR/commit skip) | 빨간불 (게이트는 `always()` 로 fetcher 실패도 함께 보고) |
| PR 생성 실패 (push·PR·라벨) | — | 30초·60초 뒤 재시도, 시도마다 `::warning::` (§7.5) | 3번 안에 성공하면 초록, 모두 실패하면 **빨간불** |

### 7.2 스키마·outlier

- validate fail: 변경 적용 안 함 + 에러 로그 + 워크플로우 fail
- outlier (≥30% 변동): 적용은 하되 PR 생성 + 운영자 검토

### 7.3 알림

- 워크플로우 성공: 알림 없음 (조용한 자동화)
- 워크플로우 fail: GitHub 기본 알림 (운영자 이메일)
- PR 생성: GitHub 기본 알림
- 옵션(v1.x): Slack webhook 또는 Discord 추가

### 7.4 Rate limiting

- 모든 정부 API 는 분당 최대 ~60회 (충분)
- 워크플로우당 source 13개, 각 1~5 호출 → 분당 ~30 호출 → 안전

### 7.5 수집은 됐는데 PR 생성만 실패했을 때

`Create PR for …` step 은 `scripts/open_data_pr.sh` 로 PR 을 연다 (ADR-112). push·PR 조회·PR 생성·라벨 중 하나가 실패하면 30초, 60초 기다려 **최대 3번** 시도한다. 이미 push 된 브랜치와 이미 열린 PR 은 그대로 쓰므로 PR 이 두 개 생기지 않는다. 시도가 실패할 때마다 `::warning::PR 생성 시도 N 실패` 가 남는다.

세 번 모두 실패하면 `::error::PR 생성 3번 모두 실패 (<브랜치>)` 와 함께 워크플로가 실패로 끝난다. 이때만 손으로 복구한다.

1. `git ls-remote --heads origin 'auto/refresh-*-<run_id>'` 로 브랜치가 남았는지 본다.
   - **브랜치가 없으면** (push 부터 실패) 수집한 값은 남지 않았다. 워크플로를 다시 실행한다 (`refresh-rent`·`refresh-prices` 는 §4.1·§4.2 의 피할 시간대 확인).
   - **브랜치가 있으면** 그 브랜치의 열린 PR 이 있는지 본다 (`gh pr list --head <브랜치>`). 있으면 라벨만 붙인다. 없으면 다음 단계로 간다.
2. 그 브랜치로 PR 을 연다. 제목·라벨은 워크플로의 해당 step 값과 같게 한다 (라벨은 outlier 브랜치면 `outlier`, update 브랜치면 `auto-update`).
   ```bash
   gh pr create --base main --head auto/refresh-prices-outlier-<run_id> \
     --title 'data: weekly prices refresh — review needed' --label outlier --body '<바뀐 값 + 실패한 실행 링크>'
   ```
3. 값은 손으로 고치지 않는다 (ADR-032). 검토·병합은 다른 자동 PR 과 같다.

사람이 연 PR 이라 `claude-review` 가 자동으로 돈다 (github-actions 가 연 자동 PR #110·#119 에는 검사가 돌지 않았다).

사례: 2026-12-15 `refresh-prices` 실행 49531290533 — `Create PR for outliers` 가 `auto/refresh-prices-outlier-49531290533` 를 push 한 뒤 `Unexpected end of JSON input` 으로 실패했다. 로그로 확인한 실패 지점은 PR 을 만드는 REST 호출 하나다. 당시 쓰던 액션이 빈 응답의 HTTP 상태를 가려 상태 코드는 알 수 없고, 같은 액션이 그 전후로 PR 을 정상으로 열어 GitHub 쪽 일시 오류로 본다. 남은 브랜치로 `gh pr create`(라벨 `outlier`)를 해 PR #131 로 병합했고, 그 뒤 재시도를 넣었다 (ADR-112).

### 7.6 한국 공공 호스트에 연결이 안 될 때

GitHub 러너 중 일부가 한국 공공 호스트(`apis.data.go.kr`·`kosis.kr`)에 연결하지 못할 때가 있다. 그 러너에서는 몇 분 동안 계속 막히고, 다른 러너에서는 바로 된다. 국토부·소비자원·통계청 쪽 자료나 키 문제가 아니다 (ADR-118).

**증상**

- `kr_molit`·`kr_kca`·`kr_kosis` 의 요청이 **전부** `fetch failed after 4 attempts: fetch failed (UND_ERR_CONNECT_TIMEOUT) <URL>` 로 끝나고 exit 1 이 난다.
  - 원인 코드는 2026-12-24 부터 붙는다. 그 전 로그에는 `fetch failed` 만 있다.
- 요청 1건이 실패하는 데 약 49초가 걸린다. 연결 타임아웃 10초 × 4번 시도에 재시도 대기 1+2+4초를 더한 시간이다.
  - `kr_molit` 은 25개 구를 5개씩 묶어 보내므로 약 245초다.
- 같은 실행의 한국 밖 출처(StatCan·HUD·ONS 등)는 정상이다.
- HTTP 상태(`HTTP 4xx`·`HTTP 5xx`)나 결과 코드(`API error …`·`API key invalid …`)가 찍혔다면 이 경우가 아니다. 응답을 받은 것이므로 출처 쪽 문제로 조사한다.

**진단** — 그 잡의 `Set up job` 로그에서 러너를 본다.

```
Runner Image Provisioner
  Region: us-west-2
  Cloud: AWS
```

지금까지 막힌 러너는 AWS us-west-2 둘, Azure eastus3 하나였다. 같은 지역 러너가 다른 날에는 성공했으므로 지역을 보고 판단하지 않는다. 같은 시각 다른 러너에서 돈 실행(예: refresh-rent 와 refresh-prices 를 함께 dispatch)이 같은 호스트에 붙었다면 러너 쪽 문제로 확정한다.

**처치** — 다른 러너에서 다시 돌린다.

- 실패한 실행의 `Re-run jobs` 를 쓰거나, 같은 브랜치로 `gh workflow run` 해 새로 dispatch 한다. 러너는 매번 새로 배정된다.
  - `refresh-rent`·`refresh-prices` 는 §4.1·§4.2 의 피할 시간대(한국 시간 14:00~22:30)를 확인한다.
- 다시 돌릴 때까지 값은 기존 값 그대로다. 갱신이 급하지 않으면 다음 정기 실행을 기다려도 된다.
- 연결 실패를 warnings 로 내리거나 자동 재실행을 넣지 않는다 (ADR-118 대안). 영구 차단이 생겼을 때 빨간불로 드러나야 한다.

사례:

| 날짜 (UTC) | 실행 | 러너 | 막힌 출처 | 회복 |
| --- | --- | --- | --- | --- |
| 2026-12-17 13:40 | `refresh-prices` 50066357926 | AWS us-west-2 | `kr_kca`·`kr_kosis` | 이후 다른 러너 실행에서 정상 |
| 2026-12-23 00:07 | `refresh-prices` 51204777260 | Azure eastus3 | `kr_kca`·`kr_kosis` | 00:11 dispatch(Azure eastus)에서 정상 |
| 2026-12-23 01:01 | `refresh-rent` 51214147710 | AWS us-west-2 | `kr_molit` 25개 구 | 같은 시각 `refresh-prices`(Azure westus2)는 같은 호스트에 정상 접속 |

`kr_molit` 은 이때 '공개 지연' 경고도 함께 띄워 원인을 헷갈리게 했다. 이제는 오류가 난 구가 하나라도 있으면 그 경고를 넣지 않는다. '자료 없음' 경고는 25개 구가 모두 정상 응답했을 때만 남는다 (ADR-118).

## 8. 자동화 한계·예외

다음은 자동화로 정확도 보장 어려움 — sources 코멘트에 한계 명시:

| 영역                   | 한계                                                   | 대응                                                                                     |
| ---------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| **호치민 (베트남)**    | GSO 데이터 입자도 거침 (도시별 분리 약함, 영문 미지원) | 기본값 + 분기 1회 운영자 수동 검증 PR                                                    |
| **캐나다 식재료**      | StatCan 평균가는 도시가 아니라 주(province) 평균, 점검 시간대에는 조회가 실패할 수 있음 | 못 받은 품목은 기존 값 유지 + warnings (ADR-098). 라면·외식·카페는 `ca_statcan.mjs` 정적 추정치 |
| **런던 식재료**        | ONS 평균가는 영국 전체 값, 품목은 매년 3월 개편        | 품목·용량이 바뀌면 기존 값 유지 + warnings → `ONS_GROCERY_ITEMS` 수정 (ADR-094)          |
| **런던 쌀·라면·외식**  | 외부 조회 없음 — 물가 변동을 따라가지 않음             | `uk_ons.mjs` 정적 추정치 (ADR-093, ADR-094)                                              |
| **두바이 학비**        | DSC·FCSC 학비 데이터 부재                              | universities.mjs 가 AUD/Wollongong Dubai 공식 페이지 fetch                               |
| **세금 계산**          | Calculator API 없는 국가 (대부분)                      | 정적 brackets + 각 국가별 calculation 함수. 연 1회 변경 모니터링                         |
| **외식 가격**          | CPI 는 평균값만 — 실제 식당 1끼 매핑 불완전            | CPI 의 "Food away from home" 카테고리 + 도시별 보정 계수 (보정값 자체는 정적, 분기 검토) |
| **호치민·두바이 비자** | 정부 페이지 영문 정보 부족                             | visas.mjs 에 영문 페이지 + 한계 명시                                                     |

이런 예외는 모두 `data/cities/<id>.json` 의 `sources[].name` 에 "추정" 또는 "static" 마커로 표기. 한국어 출처명에서는 **"정적 추정치"** 가 이 마커 역할을 한다 (ADR-070 — 서술형 출처명은 한국어, 기관 고유명은 원어).

### 8.1 v1.x TODO — 추적 항목

PR #20 round 11 review 에서 확인된 후속 phase 항목. 각 항목은 별도 phase 로 진행되며 ADR 및 인벤토리 갱신 동반.

| 영역 | 현재 상태 | v1.x 계획 |
| --- | --- | --- |
| `eu_eurostat.mjs` fallback wire up | 라이브러리 모듈 골조만 — `de_destatis` / `fr_insee` / `nl_cbs` 어디서도 import 안 됨 | 각 국가 fetcher 가 본 모듈 import 후 응답 실패 시 EU HICP 보정으로 fallback |
| `jp_estat.mjs` 응답 단위 wire up | API 호출 후 sample 로깅만, STATIC 보정에 미반영 | 응답 단위 (천엔 vs 엔, 도/현 vs 전국) 검증 + STATIC 대체 |
| `visas.mjs` / `universities.mjs` HTML 파싱 | reachability check 만, 항상 static | 국가별 / 학교별 selector + 단위 정규화 |
| `workflow_dispatch` 브랜치 제한 | 모든 브랜치에서 dispatch 가능 (위험도 낮음) | main 브랜치 보호 규칙 도입 시 dispatch 제한 검토 |
| Eurostat / actionlint CI | 자동화 안 됨 (수동 검증) | actionlint job 추가 |

## 9. 자동화 vs 수동 정책

| 카테고리             | 자동화                         | 빈도     | 한계                                 |
| -------------------- | ------------------------------ | -------- | ------------------------------------ |
| 환율                 | ✅ 클라이언트 자동 + 백업 cron | 일 1회   | —                                    |
| 임차료 (정부 통계)   | ✅                             | 월 1회   | 도시 평균 (동네별 X)                 |
| 식재료 (CPI)         | ✅                             | 주 1회   | 8개 표준 항목 매핑                   |
| 외식 (CPI)           | ✅                             | 주 1회   | 평균값 (식당 1끼 추정)               |
| 교통 (공식 fare)     | ✅                             | 분기 1회 | —                                    |
| 학비 (대학 공식)     | ✅                             | 분기 1회 | 페이지 구조 변경 시 fetch 실패 가능  |
| 비자 (정부 공식)     | ✅                             | 분기 1회 | 동일                                 |
| 세금 (정적 brackets) | ⚠️ 반자동                      | 연 1회   | 각국 brackets 정적 데이터, 연초 갱신 |

**완전 자동화 = 100%.** 운영자는 자동 PR 리뷰만.

## 10. 운영자 부담 (예상)

| 작업                       | 빈도      | 시간              |
| -------------------------- | --------- | ----------------- |
| 자동 PR 리뷰 (auto-update) | 주 ~5건   | ~30분/주          |
| 자동 PR 리뷰 (outlier)     | 월 ~3건   | ~1시간/월         |
| 워크플로우 실패 대응       | 분기 ~1건 | ~1시간/분기       |
| ACS_YEAR 수동 갱신         | 연 1회    | ~10분/년          |
| 신규 도시 추가 (확장)      | ad-hoc    | ~3시간/도시       |
| **연간 총 운영 시간**      | —         | **~30~40시간/년** |

> `scripts/refresh/us_census.mjs` 의 `ACS_YEAR` 상수는 매년 12월~이듬해 1월에 새 dataset 이 공개되면
> 직전 연도로 갱신해야 한다 (Census API 가 미래 연도에 4xx 반환 → 자동 fallback 위험). us_census 는
> 매 실행 `ACS_YEAR + 1` dataset 이 Census API 에 공개됐는지 확인해, 공개됐을 때만 오류로 실패해 갱신
> 시점을 알린다 (미공개면 그대로 갱신, 확인 실패는 경고만 — 경고가 이어지면
> `https://api.census.gov/data/<ACS_YEAR+1>/acs/acs5/variables/B25064_001E.json` 을 직접 확인). PR 리뷰 round 8
> 에서 추출 — 갱신 시 us_census 출력값이 1년치 변동을 반영하므로 outlier PR 발생 가능.

수동 큐레이션 70시간/년 → 자동화 후 30~40시간/년. **운영 부담 ~50% 감소**.

## 11. 테스트 (TESTING.md 와 연계)

자동화 스크립트도 테스트 인벤토리 §9-A (신설) 에 추가:

- [x] 각 `scripts/refresh/*.mjs` 가 표준 인터페이스 (`RefreshResult`) 반환
- [x] fetch 실패 → exponential backoff 3회 후 throw
- [x] 응답 shape 변경 → 명시적 에러
- [x] `classifyChange` 경계값 (0.049, 0.05, 0.299, 0.30, 신규, 제거)
- [x] `build_data.mjs` 가 28개 도시 모두 처리
- [x] outlier PR 생성 시 라벨 정확
- [x] 빈 응답·HTML 응답 처리

## 12. 변경 이력

| 일자       | 변경                           |
| ---------- | ------------------------------ |
| 2026-04-28 | v1.0 — 자동화 인프라 초기 명세 |
| 2026-09-28 | 경고 채널 분리 — `RefreshResult.warnings` 선택 필드 추가, `errors` 는 "값 못 냄" 으로 한정, `warnings` 는 종료 코드 무영향 (§3·§7.1, ADR-079) |
| 2026-09-29 | 워크플로우 게이트 — 6개 `refresh-*.yml` 의 fetcher step 에 `id` + `continue-on-error: true`, 마지막 step `Fail if any fetcher failed` (`if: always()`, outcome 집계) 추가. 한 fetcher 실패가 나머지 갱신을 막지 않고 실패는 빨간불로 노출 (§4.5d·§7.1, ADR-079) |
| 2026-11-27 | refresh-rent — `us_hud` 가 `US_HUD_API_KEY` 를 `Authorization: Bearer` 로 전송, 키 없으면 skip + warning (§4.5c·§5). cron `0 9 1 * *` → `0 14 1 * *` (StatCan WDS 점검 시간대 회피), 수동 실행 시간 안내 (§4.2, ADR-085) |
| 2026-12-08 | 자동 PR 충돌 방지 — 6개 `refresh-*.yml` 의 PR 분기에 `Keep generatedAt for PR` step (`build_data.mjs --keep-generated-at`) 추가. 자동 PR 이 `generatedAt`·`fxBaseDate` 줄을 바꾸지 않아 main 의 다른 갱신 커밋과 충돌하지 않음 (§6, ADR-095) |
| 2026-12-11 | 캐나다 식재료 — `ca_statcan` 이 StatCan 표 18-10-0245 의 주별 평균 소매가 7개 품목을 받는다 (실시간 CPI 경로 삭제). refresh-prices cron `0 9 * * 1` → `30 14 * * 1` (StatCan WDS 점검 시간대 회피), 정기 실행 지연 실측과 수동 실행 시간 안내 (§4.1·§8, ADR-098) |
| 2026-12-16 | PR 생성만 실패한 실행의 복구 — 남은 `auto/refresh-*` 브랜치로 `gh pr create` (§7.5, 사례 PR #131) |
| 2026-12-17 | 댈러스·오스틴 추가 — `us_hud`·`us_census`·`us_bls`(South 권역)·`us_transit`(DART·CapMetro 전용 파서)·`universities`·`visas` 에 등록, `SourceDescriptor.accessedAt`(정적 근거 문서의 확인일 고정), CapMetro 인상 뒤 `refresh-transit` 수동 실행 (§4.3, ADR-111) |
| 2026-12-18 | PR 생성 재시도 — 6개 `refresh-*.yml` 의 `Create PR for …` step 이 `create-pull-request` 액션 대신 `scripts/open_data_pr.sh` 를 부른다 (최대 3번, 30초·60초 대기). 모두 실패하면 종전처럼 워크플로 실패 (§6·§7.1·§7.5, ADR-112) |
| 2026-12-21 | 시카고 추가 — `us_hud`(HMFA `METRO16980M16980`)·`us_census`(CBSA 16980)·`us_bls`(Midwest 권역 — 닭가슴살만 권역, 우유·달걀·식빵은 미국 전체)·`us_transit`(CTA 전용 파서 `parseCtaFareHtml`)·`universities`·`visas` 에 등록 (ADR-113) |
| 2026-12-23 | 캘거리·애틀랜타 추가 — 캘거리는 `ca_cmhc`(CMA 146)·`ca_statcan`(앨버타 주 평균)·새 모듈 `ca_calgary_transit`(`refresh-transit.yml` step·게이트 outcome 줄 추가, 택시 근거 문서를 고정 접속일 출처로)·`universities`·`visas`, 애틀랜타는 `us_hud`(HMFA `METRO12060M12060`)·`us_census`(CBSA 12060)·`us_bls`(South 권역, 계수 1.00)·`us_transit`(MARTA 전용 파서 `parseMartaFareHtml`)·`universities`·`visas` 에 등록 (§4.3, ADR-116) |
| 2026-12-24 | 한국 공공 호스트 연결 실패 대응 — 증상·진단(러너 Region/Cloud)·처치(다른 러너에서 다시 실행) 를 §7.6 에 정리. `fetchWithRetry` 가 네트워크 오류의 `err.cause.code` 를 문구에 붙이고, `kr_molit` 은 오류 난 구가 있으면 '공개 지연' 경고를 넣지 않으며 필수 태그 없는 응답을 errors 로 보낸다 (§7.1·§7.6, ADR-118) |
| 2026-12-29 | 워싱턴 DC·샌디에이고 추가 — `us_hud`(DC HMFA `METRO47900M47900`·샌디에이고 MSA `METRO41740M41740`)·`us_census`(CBSA 47900·41740)·`us_bls`(DC South 권역 계수 1.09·샌디에이고 West 권역 계수 1.12, BEA 2024 RPP)·`us_transit`(WMATA 전용 파서 `parseWmataFareHtml`·MTS 전용 파서 `parseMtsFareHtml`, 택시 근거 문서를 고정 접속일 출처로)·`universities`·`visas` 에 등록. 새 모듈·워크플로 step 없음 (ADR-120) |

새 source 추가·schedule 변경·정책 변경 시 본 표 + ADR 갱신.
