[← ADR 인덱스](../ADR.md)

# ADR-119: 미국 취업 비자 수수료는 H·L·O·P·Q·R 청원 기반 금액(205), 시카고 택시 기본요금은 시 조례로 확인한 값으로 표기한다

**상태:** 채택 (2026-12-28) — ADR-113 결정 5 의 "추정치" 표기·출처 이름·접속일을 대체한다 (값 3.25 는 그대로)

**맥락:**

- 미국 비자 등록부(`VISA_REGISTRY.US`)는 학생 185·취업 190 이다. 미국 9개 도시(뉴욕·LA·샌프란시스코·시애틀·보스턴·댈러스·
  오스틴·시카고·애틀랜타)가 같이 쓴다. 미국 공식 페이지(travel.state.gov "Fees for Visa Services")는 이 망에서 자동 요청을
  403 으로 막아 ADR-111·113·116 때 다시 확인하지 못했다.
- 같은 기관 규정 원문 22 CFR 22.1(국무부 영사 수수료표) Item 21 을 eCFR(2026-12-22 현행본)로 확인했다 (2026-12-28).

  | 항목 | 분류 | 금액 |
  |---|---|---|
  | 21(a) | 청원 없는 비이민 비자 (E 제외) — F·M·J 포함 | $185 |
  | 21(b) | H·L·O·P·Q·R (청원 기반 임시 취업) | $205 |
  | 21(c) | E (무역·투자) | $315 |

  둘 다 2023-06-17 부터다 (88 FR 18243 최종 규칙, 시행일은 2023-05-30 에서 미뤄졌다). eCFR 시점별 조회로 2023-06-16 까지는
  (a) $160·(b) $190, 2023-06-17 부터 $185·$205 임을 확인했다. 국무부 임시 규칙 91 FR 34768 (2026-06-09)도
  "MRV fee was last updated in May 2023 and is currently set at $185" 라고 적었다.
- 등록부의 취업 190 은 2023-06-16 까지의 H·L·O·P·Q·R 금액과 정확히 같다(당시 비청원은 160, E 는 205). 2023 인상 때 학생 값만
  185 로 고쳐진 것으로 보인다. `docs/DATA.md` §11.7 은 `workApplicationFee` 를 "한국인 적용 카테고리 (워홀 협정국가)" 로만 적었고,
  미국에는 한국과의 워킹홀리데이 비자가 없다.
- 2025 이후 새 요금:
  - **Visa Integrity Fee** — P.L. 119-21 §100007 (8 U.S.C. 1806, 2025-07-04 서명). FY2025 금액은 $250 이상이고 FY2026 부터 물가에 맞춰
    오른다. 비자를 **발급받을 때** 내고, 조건을 지키면 돌려받을 수 있다. 징수를 시작한다는 공식 공고는 찾지 못했다. USCIS 공고
    90 FR 34511 (2025-07-22)은 "requires cross-agency coordination before implementing; the fee will be implemented in a future
    publication" 이라고 적었다. 2026-12-28 기준으로 연방관보·eCFR 에 시행 문서가 없다.
  - **SEVIS I-901** (8 CFR 214.13) — F·M $350, J $220. 학생이 따로 내는 DHS 수수료이고 비자 신청 수수료가 아니다.
  - **H-1B $100,000 납부** (Proclamation 10973, 2025-09-21 시행, Proclamation 11069 로 2027-09-21 까지 연장)와 DHS 가 제안한 H-1B
    cap 청원 수수료 $103,265 (91 FR 54817, 2026-08-25 제안 규칙) — 고용주가 청원 단계에서 내는 돈이다.
- 시카고 `taxiBase` 3.25 는 ADR-113 에서 추정치였다. 시 BACP 의 2026-07-01 요금표 PDF 가 403 이라 원문을 보지 못했기 때문이다.
  이번에 시 의회 사무처(Office of the City Clerk) 의안 시스템 eLMS 의 기록 `SO2025-0019931`(상태 Passed as Substitute, 2026-04-15
  시의회 통과)과 첨부 통과본(substitute) PDF 를 읽었다 (2026-12-28). 시 조례 9-112-600(a) 는 다음과 같다.
  - 첫 1/9마일 **$3.25** — 고친 표시(취소선·밑줄)가 없다. 바뀌지 않았다.
  - 추가 1/9마일 $0.25 → $0.31, 시간 요금 36초 $0.20 → 45초 $0.31, 구토 청소비 $50 → $100.
  - 러시아워 $2.50(15:30~19:00)·야간 $1.00(20:00~06:00) 신설(밑줄).
  - 9-112-600 개정은 2026-07-01 시행이다(조례 Section 3).
  - 유류 할증은 2026-10-21 에 생겼다가 2026-11-20 에 끝났다 (BACP RideSmart 페이지, PV Notice 26-038).
  - BACP 의 요금표 PDF·PV Notice 26-020·BACP 사본 조례 PDF 는 여전히 403 이다. 차단된 그 PDF 를 다른 방법으로 받지는 않았다.
- `us_transit` 은 교통 값이 바뀔 때만 도시 파일을 쓴다. 값이 그대로인 채 `taxiSource` 이름만 바꾸면 데이터에 반영되지 않는다.
  또 `updateSources` 는 category+name 으로 항목을 찾으므로, 구 이름 항목이 남아 출처가 두 줄이 된다.

**결정:**

1. **미국 `workApplicationFee` = 22 CFR 22.1 Item 21(b) H·L·O·P·Q·R 금액 205.** 미국처럼 워킹홀리데이가 없는 나라의 "취업" 은
   청원 기반 취업 비자(H-1B 등)로 본다. `studentApplicationFee` 185 = Item 21(a) (F·M·J 포함)는 그대로 둔다.
   - J-1(한·미 WEST 등) $185 를 취업 값으로 쓰지 않는다. 같은 21(a) 분류라 학생 값과 같아진다.
   - 출처 `name`·`url`(travel.state.gov)은 바꾸지 않는다. 사용자가 여는 공식 페이지이고 출처 띠는 '미국 국무부' 로 이어진다.
     "(정적 추정치)" 는 모든 나라 등록부에 붙는 공통 표시(파싱 미구현, AUTOMATION.md §8)라 그대로 둔다.
2. **Visa Integrity Fee·SEVIS·H-1B 납부금은 비자 값에 넣지 않는다.** 앱 필드는 신청 수수료(`…ApplicationFee`, 화면 "비자 신청 수수료")다.
   Visa Integrity Fee 는 발급 때 내고 돌려받을 수 있는 별도 요금이고, 징수 시작도 공식으로 확인되지 않았다. SEVIS 와 H-1B 납부금은
   신청 수수료가 아니다(고용주 부담 포함). Visa Integrity Fee 의 공식 시행이 확인되면, 신청 수수료만 두는 지금 정의를 지킬지
   필드·문구를 따로 만들지 그때 정한다.
3. **시카고 `taxiBase` 3.25 는 시 조례 값으로 표기한다.** `taxiSource` 이름을 "City of Chicago 택시 요금 안내 — 시 조례 9-112-600
   (2026-07-01 시행 요금)" 으로, 접속일을 2026-12-28 로 바꾼다. `url` 은 BACP RideSmart 안내 페이지 그대로다(HTML 200,
   `chicago.gov` → '시카고시'). 러시아워·야간 요금은 넣지 않는다(다른 도시처럼 기본요금만, DATA.md §11.4 "주간").
4. **`us_transit` 에 출처 이름 이전 트리거를 둔다.** `taxiSource.legacyNames` 에 ADR-113 때 이름을 넣는다. 값 변동이 없어도
   `hasLegacySourceName` 이 참이면 한 번 쓴다(`hasChanges || needsSourceRename`, dryRun 분기도 같다). `uk_tfl`·`visas` 와 같은
   방식(ADR-070)이며, 이전이 끝나면 다시 no-op 이다.
5. **데이터는 fetcher 결과로만 만든다 (ADR-032).** `node scripts/refresh/_run.mjs visas --useStatic` → 시카고만
   `us_transit`(`refresh({ cities: ['chicago'] })`, CTA 페이지 실제 응답 2.50·75 로 값 변동 없음) →
   `node scripts/build_data.mjs --keep-generated-at` → `node scripts/validate_cities.mjs`.

**결과 / 영향:**

- 미국 9개 도시의 `visa.workApplicationFee` 가 190 → 205 (+7.9%, 이상값 임계 30% 안)로 바뀐다. visa 출처 접속일과
  `lastUpdated` 도 실행일로 바뀐다.
- **화면은 바뀌지 않는다.** 비교·상세 화면의 비자 금액은 `studentApplicationFee ?? workApplicationFee`(`computeVisaFee`)이고,
  미국 도시는 모두 학생 값(185)이 있다. 나중에 취업 값을 화면에 내게 되면, 미국 값이 청원 기반(H-1B·L-1·O-1 등) 비자 금액이라는
  점을 문구로 함께 알린다.
- 시카고는 교통 값이 그대로다. 교통 출처 두 줄(CTA 접속일, 택시 근거 문서 이름·접속일)과 `lastUpdated` 만 바뀐다. 택시 근거
  줄은 구 항목이 지워지고 새 항목이 sources 끝에 붙는다.
- 한계:
  - travel.state.gov 본문은 여전히 403 이라 페이지 문구는 보지 못했다. 금액은 같은 기관의 규정 원문으로 확인했다.
  - 한국 국적자 상호주의 발급 수수료(reciprocity fee)도 그 사이트에 있어 확인하지 못했다.
  - Visa Integrity Fee 의 징수 시작 여부는 주한 미국대사관 페이지도 403 이라 확인하지 못했다.
- 새 테스트: `visas`(미국 185·205 고정), `us_transit`(시카고 택시 근거 출처 이름·`legacyNames`, 구 이름 잔존 시 한 번 쓰고
  재실행 no-op·dryRun 은 파일 미갱신).

**대안 (기각):**

- **취업 = J-1 $185** — 학생 값과 같은 분류라 구분이 없어진다.
- **Visa Integrity Fee 를 학생·취업 값에 더하기** — 시행이 확인되지 않았고, 신청 수수료가 아닌 발급 시 요금이다.
- **비자 출처 URL 을 eCFR 로 바꾸기** — 출처 이름("국무부 영사국 공식 비자 수수료 페이지")·기관 표기와 맞지 않는다. 근거는 코드 주석·이 ADR 에 남긴다.
- **시카고 택시 근거 URL 을 eLMS 기록으로 바꾸기** — 사람이 여는 eLMS 화면 주소(SPA)의 deep link 형식을 확인하지 못했다.
  RideSmart 페이지는 열리고 2026-07-01 요금표로 이어진다.
- **러시아워 $2.50 을 기본요금에 더하기** — 시간대 할증이다. 다른 도시도 기본요금만 넣는다.
- **이름 이전 트리거 없이 다음 CTA 요금 변경 때 함께 반영** — NITA 예산서상 2027-06-01 전에는 인상이 없어 그동안 "(추정치)" 가 남는다.

**출처:**

- eCFR 22 CFR 22.1 (API, 2026-12-22 현행본): https://www.ecfr.gov/api/versioner/v1/full/2026-12-22/title-22.xml?part=22&section=22.1
- 88 FR 18243 (2023-03-28): https://www.federalregister.gov/documents/2023/03/28/2023-06290/schedule-of-fees-for-consular-services-nonimmigrant-and-special-visa-fees
- 91 FR 34768 (2026-06-09): https://www.federalregister.gov/documents/2026/06/09/2026-11513/schedule-of-fees-for-consular-services-department-of-state-and-overseas-embassies-and
- P.L. 119-21 §100007: https://www.govinfo.gov/content/pkg/PLAW-119publ21/html/PLAW-119publ21.htm
- USCIS 90 FR 34511 (2025-07-22): https://www.federalregister.gov/documents/2025/07/22/2025-13738/uscis-immigration-fees-required-by-hr-1-reconciliation-bill
- Proclamation 11069 (91 FR 60497): https://www.federalregister.gov/documents/2026/09/23/2026-19554/restriction-on-entry-of-certain-nonimmigrant-workers
- DHS H-1B 청원 수수료 제안 규칙 (91 FR 54817): https://www.federalregister.gov/documents/2026/08/25/2026-17324/fee-for-certain-h-1b-petitions
- 시카고 eLMS 기록 SO2025-0019931 (API): https://api.chicityclerkelms.chicago.gov/matter/8EF0B273-1F9A-F011-B4CB-001DD80F82AD
- 통과본 PDF: https://occprodstoragev1.blob.core.usgovcloudapi.net/matterattachmentspublic/96aed0a9-99ea-4a8a-a27d-a65f587f6969.pdf
- BACP RideSmart Chicago: https://www.chicago.gov/city/en/depts/bacp/provdrs/vehic/svcs/ridesmartchicago.html
