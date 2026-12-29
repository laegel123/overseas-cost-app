[← ADR 인덱스](../ADR.md)

# ADR-120: 워싱턴 DC·샌디에이고를 추가한다 — WMATA·MTS 파서, 맨체스터는 보류

**상태:** 채택 (2026-12-29)

**맥락:**

- 주인 요청(2026-12-29): 워싱턴 DC·샌디에이고·맨체스터를 조사하고 기준을 넘는 도시만 PR 하나로 추가한다. 기준은
  시카고(ADR-113)·캘거리·애틀랜타(ADR-116)와 같다. 월세와 교통은 공식·공공 출처의 실측값으로 채운다. 나머지는 기존
  도시처럼 채운다(지역 실측값 + 근거를 적은 추정치). 빈 값은 없어야 한다. 맨체스터는 런던 값을 복사해서만 채울 수
  있으면 보류한다.
- 조사(2026-12-29): 워싱턴 DC·샌디에이고는 HUD·Census·BLS·교통 기관 페이지 모두에서 공공 자동 출처를 찾았다. 다만
  WMATA·MTS 요금 페이지는 기존 일반 파서로 월 정기권을 읽지 못한다. 맨체스터는 아래 결정 9 의 이유로 보류한다.
- 이미 나간 앱(1.1.x·1.2.0)은 도시 수·ID 를 고정한 검증이 없다. 앱은 `parseLenient` 로 도시마다 검증해 통과한 도시만
  싣는다(ADR-111 과 같다).

**결정:**

1. **도시와 이름.** 워싱턴 DC: ID `dc`, 한글 "워싱턴 DC", 영문 "Washington, D.C.", 미국·USD·권역 `na`. 샌디에이고:
   ID `sandiego`, 한글 "샌디에이고", 영문 "San Diego", 미국·USD·권역 `na`. 출시 도시는 서울 + 해외 27개 = 28개가 된다.
2. **워싱턴 DC 월세 — HUD FMR.** `METRO47900M47900` "Washington-Arlington-Alexandria, DC-VA-MD HUD Metro FMR Area".
   - 같은 MSA 에서 따로 FMR 지역인 외곽 4곳은 넣지 않는다. Jefferson WV(`MM3630`)·Warren VA(`MM8820`)·Culpeper VA
     (`N51047`)·Rappahannock VA(`N51157`)다. 애틀랜타에서 외곽 카운티를 뺀 것과 같다.
   - FMR 지역 코드는 HUD 의 공개 ArcGIS FMR 레이어(`Fair_Market_Rents/FeatureServer/0`)에서 확인했다. HUD API 는 이
     망에서 403 이라 직접 부르지 않았다(우회하지 않았다).
   - 값은 기능 브랜치 `refresh-rent` 실행(52413073772, 2026-12-29)의 HUD API 응답이다. studio·1베드·2베드
     2,111 / 2,204 / 2,438(FY2027)이고, share 는 studio × 0.65 = 1,372 다(ADR-059).
   - Census ACS 교차 검증(`rent.censusMedian`, 화면 미노출)은 CBSA 47900 MSA 전체이고 같은 실행에서 2,027 이다. 외곽 4곳도
     들어간 값이다.
3. **샌디에이고 월세 — HUD FMR.** `METRO41740M41740` "San Diego-Chula Vista-Carlsbad, CA MSA". San Diego 카운티 하나가
   FMR 지역 하나다. 같은 실행의 값은 2,192 / 2,335 / 2,823 이고, share 는 1,425 다. Census CBSA 41740 은 2,246 이다.
4. **식비 — BLS 권역 시리즈 + BEA RPP 보정계수.** 규칙은 ADR-111 과 같다. 보정계수 = BEA 2024 대도시 RPP(All items)
   ÷ 100 을 소수 둘째 자리로 반올림한 값이다. RPP 는 BEA `MARPP.zip` 의 `MARPP_MSA_2008_2025.csv` 에서 확인했다
   (2026-12-29). 같은 파일에서 애틀랜타 100.047·시카고 103.505 가 기존 계수와 맞는다.
   - **워싱턴 DC = BLS South + 1.09**(CBSA 47900 = 108.811). DC 대도시(`S35A`)·South Atlantic(`0350`) 식품 평균가
     시리즈는 없다("Series does not exist"). 기능 브랜치 `refresh-prices` 실행(52413077854)의 2026-11 값으로 우유 1L
     1.14 · 달걀 12개 2.60 · 닭가슴살 1kg 9.42 · 식빵 1.92 다.
   - **샌디에이고 = BLS West + 1.12**(CBSA 41740 = 111.998). 샌디에이고 대도시(`S49E`) 식품 평균가 시리즈는 없다. 같은
     실행에서 우유 1.35 · 달걀 2.58 · 닭가슴살 10.90 · 식빵 2.49 다. West 우유 시리즈는 2026-10 이 마지막 달이라
     그 값이다(실행에 warnings 없음). 달걀은 다른 West 도시처럼 미국 전체 평균이다(ADR-096).
   - 쌀·양파·사과·라면·외식·카페는 기존 미국 도시와 같은 정적 추정치(3.50·2.80·4.20·1.50·18·5.5) × 계수다. 워싱턴 DC 는
     3.82·3.05·4.58·1.64·19.62·6.00, 샌디에이고는 3.92·3.14·4.70·1.68·20.16·6.16 이다.
   - 한계: 같은 West 권역의 LA(1.05)·SF(1.25)·시애틀(1.00) 계수는 RPP 규칙으로 만든 값이 아니다(ADR-111 의 한계). 그래서
     샌디에이고 정적 품목·외식·카페가 LA 보다 비싸게 나온다. 기존 도시 계수는 이번에 고치지 않는다.
5. **워싱턴 DC 교통 — WMATA 전용 파서 `parseWmataFareHtml`.**
   - 출처: https://www.wmata.com/pay/pay-passes.html (서버 렌더 HTML).
   - `singleRide` = 요금 카드 제목이 정확히 "Local bus, one-way" 인 카드의 "Full fare" 금액(지금 2.25)이다. Metrorail 은
     거리 요금이라 같은 페이지에 "$2.25-$6.75" 범위로 나온다. 이 범위는 1회 요금으로 쓰지 않는다.
   - `monthlyPass` = 표 행 이름이 정확히 "Monthly Metro Rail and Metro Bus Pass" 인 행의 금액 "$72.00 - $216.00" 에서 가장
     낮은 값 72 다. 월 패스는 1회 요금 단계마다 값이 다르다(32회분). 가장 낮은 값은 1회 2.25 단계이고, `singleRide` 와 같은
     단계다. 시애틀이 1회 요금과 같은 ORCA PugetPass 단계(108)를 쓰는 것과 같은 기준이다.
   - 할인 요금(Senior·Reduced)·7-Day·Short Trip Pass 는 읽지 않는다. 일반 파서 `parseFareHtml` 은 이 페이지에서 월 패스를
     읽지 못한다.
   - `taxiBase` = **4.00** — DC 차량영업국(DFHV) 택시 요금 안내(https://dfhv.dc.gov/page/taxicab-fares)의 "First 1/8 mile"
     요금이다. "District of Columbia taxi rates effective at midnight on August 2, 2024" 표이고, 2026-12-29 에 직접
     확인했다. 승객 추가 0.50·유류 할증 1.00 은 넣지 않는다(다른 도시처럼 기본요금만). 교통 출처에 이 페이지를 고정
     접속일(2026-12-29, `SourceDescriptor.accessedAt`)로 함께 남긴다.
6. **샌디에이고 교통 — MTS 전용 파서 `parseMtsFareHtml`.**
   - 출처: https://www.sdmts.com/fares/fare-chart (서버 렌더 HTML 요금표).
   - `singleRide` = 행 이름이 정확히 "MTS Bus" 인 행의 Adult 금액(지금 3, 트롤리·Rapid 와 같다)이다. `monthlyPass` =
     "Regional Adult Month Pass" 행의 Standard 금액(지금 85)이다. Premium(125, 급행·프리미엄 노선)·Reduced·PRONTO LIFE
     금액은 읽지 않는다. 행 이름 앞 아이콘 svg 글자와 각주 표시는 지우고 비교한다.
   - 일반 파서 `parseFareHtml` 은 이 페이지에서 월 정기권을 읽지 못한다.
   - `taxiBase` = **4.00** — 샌디에이고 택시 요금 상한은 MTS 가 정한다(MTS 이사회 정책 34). 2026 택시 최대 요금
     공청회 공고 PDF(https://www.sdmts.com/sites/default/files/2026-02/public-hearing-notice-2026-taxicab-maximum-rates-of-fare-2.pdf)
     의 일반 택시 flag drop 이다(2026-12-29 확인). **최대** 요금이라 회사는 더 낮게 받을 수 있다(2025 최대 요금은 3.80).
     카드 단말기(POS) 차의 최대 요금 4.20 은 쓰지 않는다. MTS 택시 안내 페이지(https://www.sdmts.com/taxi)는 이 망에서
     403 이라 공고 PDF 를 근거로 남긴다(우회하지 않았다). 접속일은 2026-12-29 로 고정한다.
7. **학비 — 공식 페이지에서 직접 확인한 2026-27 학부 국제학생(비거주) 금액만.** 학생 건강보험은 넣지 않는다(ADR-116 과 같다).
   - Georgetown **74,731** — Student Accounts 2026-27 Full-Time 학기당 37,260 × 2 + Student Activity Fee 105.50 × 2.
     건강보험 4,450 제외.
   - GWU **72,440** — 2026-27 Bulletin "Fees and Financial Regulations" 의 2026-27 입학 학부 수업료 72,000 + 학생회비(학기
     최대 45) × 2 + U-Pass 115 × 2 + 국제학생 수수료 60 × 2. 입학 1회 수수료 350·기숙사생 활동비 제외. GWU Student
     Accounts·Financial Aid 페이지는 이 망에서 403 이라 Bulletin 을 썼다(우회하지 않았다).
   - UC San Diego **57,322** — Registration Fees 2026-27(2026-27 첫 등록 학부생)의 분기마다 Student Services Fee 462 +
     Tuition 4,734 + Nonresident Supplemental Tuition 13,090 + 전 학부생 분기 fees 821.32, × 3분기. 건강보험(분기 1,065)·
     1회성 수수료(225·200)·칼리지별 활동비 제외.
   - University of San Diego **65,199** — 2026-27 Full-Time 수업료 64,100 + Fees 1,099. 건강보험 4,158 제외.
   - 같은 조사에서 American University 는 403, UDC 는 학년도 표기가 없어 쓰지 않았다.
8. **비자** — 미국 등록부를 다시 쓴다(`CITY_TO_COUNTRY`: 두 도시 `US`). 학생 185·취업 205 다(ADR-119).
9. **맨체스터는 넣지 않는다(보류).**
   - **교통을 확인할 수 없다.** TfGM(`tfgm.com`)·Bee Network(`beenetwork.com`)·Metrolink(`metrolink.co.uk`)가 모두 자동
     요청에 AWS WAF 의 JavaScript 검사(HTTP 202 + `x-amzn-waf-action: challenge`, HEAD 403)를 건다. Greater Manchester
     Combined Authority(`greatermanchester-ca.gov.uk`)는 Cloudflare 403, Manchester City Council 은 403 이다. 우회 없이는
     자동 수집도 수동 확인도 할 수 없다. 남은 공식 경로는 DfT Bus Open Data Service 의 NeTEx 요금 자료다. 새 API 키와
     NeTEx 요금 파서가 필요해 이번 범위를 넘는다. GitHub Actions 러너에서 TfGM 이 열리는지는 시험하지 않았다.
   - **외식·카페가 런던 값의 복사가 된다.** 영국에는 지역별 외식 가격의 공공 출처가 없다. ONS "Relative regional consumer
     price levels" 는 2016 자료(2018-03 발행)가 마지막이라 너무 오래됐다. 그래서 런던 정적 추정치를 그대로 쓰게 된다.
     식재료는 ONS 영국 전체 평균이라 런던과 같아도 기존 기준(ADR-094)에 맞다.
   - 월세는 ONS PIPR 로 채울 수 있어 보였지만 확인하지 않았다(PIPR 에는 studio 가 없다).
   - 다시 볼 조건: 러너에서 TfGM 요금 페이지가 열리거나, BODS 키와 NeTEx 파서를 들이기로 하거나, 영국 지역 외식 가격의
     공공 출처가 새로 나올 때.
10. **데이터는 fetcher 결과로만 만든다 (ADR-032).** ADR-111 §8 순서를 따른다.
    - 키 없는 fetcher 를 두 도시만 대상으로 로컬에서 돌렸다. `us_transit`·`us_bls --useStatic`·`universities`·`visas` 다.
      그다음 `build_data.mjs --keep-generated-at` 을 돌렸다.
    - 기능 브랜치에서 `refresh-rent`(52413073772)·`refresh-prices`(52413077854)를 `workflow_dispatch` 했다(2026-12-29
      09:00 KST, KST 14:00~22:30 밖). 자동 PR #159·#158 에서 두 도시 파일의 월세·BLS 값만 3-way 병합으로 가져와 다시
      빌드했다. 같은 실행의 다른 도시 변경(밴쿠버·토론토·몬트리올 CMHC 2026 조사값, 런던 ONS 값)은 버리고 두 자동 PR 은
      닫았다. 그 값은 다음 정기 실행이 main 에 낸다.
    - 두 실행 모두 한국 fetcher(`kr_molit`·`kr_kca`·`kr_kosis`)의 연결 타임아웃(`UND_ERR_CONNECT_TIMEOUT`)으로 빨간색으로
      끝났다. 실패한 작업을 한 번 다시 돌렸지만(AUTOMATION §7.6) 같은 이유로 실패했다. 두 도시 값은 두 번 모두 같았다.
    - `validate_cities` 를 통과했고, 기존 26개 도시 값은 main 의 `data/all.json` 과 같다.
11. **앱 코드** — `src/lib/sourceAgency.ts` 에 세 기관을 더한다: `wmata.com`(워싱턴 교통공사)·`dc.gov`(워싱턴 DC 정부,
    DFHV 택시 근거 문서)·`sdmts.com`(샌디에이고 교통공사, 요금표와 택시 공고가 같은 기관이라 한 번만 나온다). 다음
    빌드(또는 OTA)부터 한글 기관명이 나온다. 그 전의 1.2.0 은 줄인 원문 이름을 내고, 1.1.x 에는 출처 띠가 없다.

**대안 (기각):**

- **워싱턴 DC 월 패스를 높은 단계(최대 216)로** — 단계는 철도 1회 요금에 따른다. 1회 요금과 같은 가장 낮은 단계를 쓴다(시애틀과 같다).
- **샌디에이고 월 정기권을 Premium(125)으로** — 급행·프리미엄 노선용이라 일반 기준이 아니다.
- **샌디에이고 택시를 POS 요금(4.20)으로** — 카드 단말기 차의 상한이다. 기본 상한 4.00 을 쓴다.
- **샌디에이고 보정계수를 LA(1.05)에 맞추기** — 기존 계수는 규칙 없이 정한 값이다. 새 도시는 RPP 규칙을 따른다(ADR-111).
- **맨체스터를 런던 외식 값과 추정 교통 요금으로 넣기** — 기준(교통 실측, 런던 복사 금지)에 못 미친다.
- **맨체스터 교통 페이지를 브라우저 흉내로 받기** — 막힌 사이트는 우회하지 않는다.

**결과 / 영향:**

- 출시 도시 28개(서울 + 27). 북미 권역 목록·검색·온보딩·비교 탭 시트에 데이터만으로 나타난다(앱 업데이트 불필요).
- 오프라인 시드 fallback 은 배포된 바이너리의 시드라 두 도시가 없다(ADR-111 과 같다).
- 샌디에이고는 차가 없으면 생활하기 어려운 편이다. 워싱턴 DC 는 Metro 가 있어 덜하지만 교외는 차가 필요하다. 교통이 정기권
  기준이라 차를 쓰는 사람에게는 실제보다 싸게 보인다. 이 표시는 ADR-111 이 미룬 다음 버전 "차 필요" 표시에서 다룬다.
- WMATA·MTS 페이지를 GitHub Actions 러너에서 받는 것은 아직 시험하지 않았다(로컬에서만 읽었다). 다음 정기
  `refresh-transit`(2027-01-02 09:00 UTC)이 처음이다. 막히면 정적 값 + warnings 로 남는다.
- 택시 기본요금 두 곳은 공식 문서에서 확인한 값이다. 샌디에이고는 최대 요금이다.
- App Store·Play 문구는 고치지 않았다. `docs/RELEASE_CHECKLIST_IOS.md` "다음 버전에서 바꿀 문구"와 Play 등록정보 초안
  (`docs/store-metadata.md`)은 아직 서울 + 25 다. 심사 대상 문구라 주인이 고친다.
- 새 테스트: `us_transit`(WMATA·MTS 파서, 택시 근거 출처), `us_hud`·`us_census`·`us_bls`(두 도시),
  `universities`·`visas`·`_cities`·`_registry`·`sourceAgency`, 도시 수 28 고정 테스트.
