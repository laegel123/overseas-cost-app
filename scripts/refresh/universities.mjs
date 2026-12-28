/**
 * scripts/refresh/universities.mjs
 *
 * 도시별 대학 학비 자동화 — 각 대학 공식 페이지 fetch
 *
 * 출처: DATA_SOURCES.md 명시 대학별 international tuition 페이지
 * API 키: 불필요 (페이지 scraping)
 *
 * 방법: 각 대학 페이지 HTML fetch → 정규식/static 매핑 → tuition[] 배열 생성
 * 한계: 페이지 구조 변경 시 static fallback + errors (silent fail 금지)
 *
 * **현재 상태 (v1.0)**: 페이지 fetch 는 도달 가능성(reachability) 확인 용도이며,
 * HTML 파싱은 미구현 — 모든 대학이 UNIVERSITY_REGISTRY 의 staticAnnual 값을 사용한다.
 * 실제 파싱은 v1.x 별도 phase 에서 도입 예정 (대학 페이지 구조가 모두 달라 학교별 selector 필요).
 */

import { fetchWithRetry, readCity, writeCity, createCitySeed, redactErrorMessage, hasLegacySourceName } from './_common.mjs';
import { computePctChange } from './_outlier.mjs';
import { OVERSEAS_CITY_CONFIGS } from './_cities.mjs';

export const UNIVERSITY_REGISTRY = {
  vancouver: [
    { school: 'UBC', level: 'undergrad', url: 'https://you.ubc.ca/financial-planning/cost/', staticAnnual: 45000 },
    { school: 'SFU', level: 'undergrad', url: 'https://www.sfu.ca/students/fees/calculator.html', staticAnnual: 32000 },
    { school: 'BCIT', level: 'language', url: 'https://www.bcit.ca/admission/international/', staticAnnual: 18000 },
  ],
  toronto: [
    { school: 'University of Toronto', level: 'undergrad', url: 'https://studentaccount.utoronto.ca/tuition-fees/', staticAnnual: 60000 },
    { school: 'York University', level: 'undergrad', url: 'https://sfs.yorku.ca/fees/', staticAnnual: 35000 },
    { school: 'Seneca', level: 'language', url: 'https://www.senecapolytechnic.ca/admissions/fees-and-financial.html', staticAnnual: 16000 },
  ],
  montreal: [
    { school: 'McGill', level: 'undergrad', url: 'https://www.mcgill.ca/student-accounts/tuition-charges', staticAnnual: 25000 },
    { school: 'Concordia', level: 'undergrad', url: 'https://www.concordia.ca/admissions/tuition-fees.html', staticAnnual: 22000 },
    { school: 'UdeM', level: 'graduate', url: 'https://www.umontreal.ca/', staticAnnual: 20000 },
  ],
  // 캘거리는 학교 공식 페이지에서 직접 확인한 2026-27 학부 국제학생 금액만 쓴다 (2026-12-23 확인, ADR-116).
  calgary: [
    // 학사편람 P.1.1 International "Most Faculties" 과목당 $3,078.21 × 10과목(30 units) = 30,782.10 + P.1.2 일반 수수료
    // (Fall·Winter 2학기 — 대학 수수료 437.77 × 2 · 학생회 67.50 × 2 · UPass 175.00 + 180.25) 1,365.79 = 32,147.89.
    // 건강·치과 플랜과 기부금은 넣지 않는다 (시카고에서 학생 보험을 뺀 것과 같은 기준). Engineering·Haskayne 은 더 비싸다.
    { school: 'UCalgary', level: 'undergrad', url: 'https://calendar.ucalgary.ca/pages/b15b7e973a234197aded0daf61f34b9a', staticAnnual: 32148 },
    // 2026-27 International Year 1 (Bachelor of Arts·BBA 등) — Tuition $24,277 + Mandatory Fees $2,432.68, 학교가 적은 합계.
    { school: 'Mount Royal University', level: 'undergrad', url: 'https://www.mtroyal.ca/academics/fees/pages/2026-27/international-student-tuition-max.php', staticAnnual: 26710 },
  ],
  nyc: [
    { school: 'Columbia', level: 'undergrad', url: 'https://www.studentfinancialservices.columbia.edu/tuition-fees', staticAnnual: 65000 },
    { school: 'NYU', level: 'undergrad', url: 'https://www.nyu.edu/admissions/tuition-and-financial-aid.html', staticAnnual: 60000 },
    { school: 'CUNY', level: 'undergrad', url: 'https://www.cuny.edu/admissions/tuition-fees/', staticAnnual: 18000 },
  ],
  la: [
    { school: 'UCLA', level: 'undergrad', url: 'https://www.registrar.ucla.edu/Fees-Residence/Fee-Amounts', staticAnnual: 45000 },
    { school: 'USC', level: 'undergrad', url: 'https://financialaid.usc.edu/tuition-costs/', staticAnnual: 65000 },
    { school: 'SMC', level: 'language', url: 'https://www.smc.edu/admission/', staticAnnual: 10000 },
  ],
  sf: [
    { school: 'UC Berkeley', level: 'undergrad', url: 'https://registrar.berkeley.edu/tuition-fees-residency/', staticAnnual: 48000 },
    { school: 'Stanford', level: 'undergrad', url: 'https://financialaid.stanford.edu/undergrad/cost/', staticAnnual: 60000 },
    { school: 'CCSF', level: 'language', url: 'https://www.ccsf.edu/', staticAnnual: 8000 },
  ],
  seattle: [
    { school: 'University of Washington', level: 'undergrad', url: 'https://opb.washington.edu/content/tuition-fees', staticAnnual: 42000 },
    { school: 'Seattle Central', level: 'language', url: 'https://seattlecentral.edu/', staticAnnual: 11000 },
  ],
  boston: [
    { school: 'Harvard', level: 'undergrad', url: 'https://college.harvard.edu/financial-aid/cost-attendance', staticAnnual: 57000 },
    { school: 'MIT', level: 'undergrad', url: 'https://sfs.mit.edu/undergraduate-students/the-cost-of-attendance/', staticAnnual: 58000 },
    { school: 'BU', level: 'undergrad', url: 'https://www.bu.edu/admissions/tuition-aid/', staticAnnual: 62000 },
  ],
  // 텍사스 두 도시는 학교 공식 페이지에서 직접 확인한 2026-27 학부 비거주(Non-Texas resident) 금액만 쓴다
  // (2026-12-17 확인, ADR-111). 커뮤니티칼리지는 공식 값을 확인하지 못해 넣지 않았다.
  dallas: [
    // 2026–2027 Estimated Cost of Attendance, Non-Texas Resident "Tuition & Fees".
    { school: 'UT Dallas', level: 'undergrad', url: 'https://enroll.utdallas.edu/affordability/', staticAnnual: 40164 },
    // 2026-2027 Estimated tuition (12-18 credit hours) $63,736 + general student fees $8,080 — 사립이라 거주 구분 없음.
    { school: 'SMU', level: 'undergrad', url: 'https://www.smu.edu/enrollment-services/student-financial-services/cost-and-payment/cost-of-attendance', staticAnnual: 71816 },
  ],
  austin: [
    // 2026-27 Estimated Costs, Full-Time Undergraduate Non-Resident Tuition (Fall & Spring) $42,554–$51,106
    // — 전공(college)마다 다르다. 범위의 하한을 쓴다.
    { school: 'UT Austin', level: 'undergrad', url: 'https://onestop.utexas.edu/managing-costs/cost-tuition-rates/cost-of-attendance/', staticAnnual: 42554 },
  ],
  // 시카고도 학교 공식 페이지에서 직접 확인한 2026-27 학부 국제학생(비거주) 금액만 쓴다 (2026-12-21 확인, ADR-113).
  chicago: [
    // UIC OIS 2026-27 estimated expenses — "All undergraduate programs unless otherwise mentioned below" Tuition & Fees
    // (9개월). 단과대학별로는 $36,660~$40,392 다.
    { school: 'UIC', level: 'undergrad', url: 'https://ois.uic.edu/immigration/estimated-expenses/', staticAnnual: 35596 },
    // Bursar Tuition and Fees 2026-27 College — College (Flat-Rate) $25,320/분기 + 분기 fees (Student Services $559 ·
    // U-Pass $106 · Class $240) × 3분기 = 75,960 + 2,715. 학생 건강보험(USHIP)은 넣지 않는다. 사립이라 거주 구분 없음.
    { school: 'UChicago', level: 'undergrad', url: 'https://bursar.uchicago.edu/tuition-and-fees/tuition-and-fees-2026-27/tuition-and-fees-2026-27-college', staticAnnual: 78675 },
  ],
  // 애틀랜타도 학교 공식 페이지에서 직접 확인한 2026-27 학부 국제학생(비거주) 금액만 쓴다 (2026-12-23 확인, ADR-116).
  atlanta: [
    // 2026-2027 Cost of Attendance, First-Year Out of Country — Tuition $35,610 + Mandatory Student Fees $1,716.
    { school: 'Georgia Tech', level: 'undergrad', url: 'https://finaid.gatech.edu/costs/undergraduate-costs', staticAnnual: 37326 },
    // 2026-2027 Total Undergraduate Student Charges — Tuition $70,300 + Activity $274 + Athletic $562 + Health & Wellness $312.
    // 사립이라 거주 구분 없음. 학생 건강보험은 넣지 않는다.
    { school: 'Emory', level: 'undergrad', url: 'https://studentfinancials.emory.edu/_includes/documents/website_eu_bot_2026-2027-tuition-and-fee-schedule_final-3_updated-7.16.26.pdf', staticAnnual: 71448 },
  ],
  // 워싱턴 DC·샌디에이고도 학교 공식 페이지에서 직접 확인한 2026-27 학부 국제학생(비거주) 금액만 쓴다 (2026-12-29 확인, ADR-120).
  dc: [
    // Student Accounts "Tuition and Fees: Academic Year 2026-2027" — Full-Time 학기당 $37,260 × 2 + Student Activity Fee
    // 학기당 $105.50 × 2 = 74,731. 학생 건강보험(연 $4,450)은 넣지 않는다. 사립이라 거주 구분 없음.
    { school: 'Georgetown', level: 'undergrad', url: 'https://studentaccounts.georgetown.edu/tuition/undergraduate/', staticAnnual: 74731 },
    // 2026-2027 Bulletin "Fees and Financial Regulations" — 2026-27 입학 학부(CCAS·GWSB·Elliott·Milken·SEAS) 수업료 $72,000
    // + 학생회비(학점당 $3, 학기 최대 $45) × 2 + U-Pass $115 × 2 + 국제학생 수수료(F-1·J-1) $60 × 2 = 72,440.
    // 입학 1회 수수료(matriculation $350)·기숙사생 활동비는 넣지 않는다. 사립이라 거주 구분 없음.
    { school: 'GWU', level: 'undergrad', url: 'https://bulletin.gwu.edu/fees-financial-regulations/', staticAnnual: 72440 },
  ],
  sandiego: [
    // Registration Fees 2026-27, Undergraduates First Enrolled 2026-2027 — 분기마다 Student Services Fee $462 + Tuition $4,734
    // + Nonresident Supplemental Tuition $13,090, 전 학부생 분기 fees $821.32 (Campus Activity·University Center·RIMAC·
    // Canyonview·ICA·CAPS·Student Transportation·PRESS) × 3분기 = 57,322. 건강보험(분기 $1,065)·1회성 수수료(Enrollment
    // Services $225·비자 행정 $200)·칼리지별 활동비는 넣지 않는다.
    { school: 'UC San Diego', level: 'undergrad', url: 'https://students.ucsd.edu/finances/fees/registration/2026-27/index.html', staticAnnual: 57322 },
    // Undergraduate Educational Cost 2026-27 Full-Time (12-18 Units/Semester) — Tuition $64,100 + Fees $1,099 = 65,199.
    // 건강보험($4,158)·기숙사·식비는 넣지 않는다. 사립이라 거주 구분 없음.
    { school: 'University of San Diego', level: 'undergrad', url: 'https://www.sandiego.edu/torero-hub/tuition-and-fees/undergraduate.php', staticAnnual: 65199 },
  ],
  london: [
    { school: 'Imperial College', level: 'undergrad', url: 'https://www.imperial.ac.uk/study/fees-and-funding/tuition-fees/', staticAnnual: 38000 },
    { school: 'UCL', level: 'undergrad', url: 'https://www.ucl.ac.uk/prospective-students/undergraduate/fees-funding', staticAnnual: 35000 },
    { school: "King's College", level: 'undergrad', url: 'https://www.kcl.ac.uk/study/undergraduate/fees-and-funding', staticAnnual: 32000 },
  ],
  berlin: [
    { school: 'TU Berlin', level: 'undergrad', url: 'https://www.tu.berlin/en/studying/courses-of-study/fees-and-financing', staticAnnual: 700 },
    { school: 'HU Berlin', level: 'undergrad', url: 'https://www.hu-berlin.de/', staticAnnual: 700 },
    { school: 'FU Berlin', level: 'undergrad', url: 'https://www.fu-berlin.de/', staticAnnual: 700 },
  ],
  munich: [
    { school: 'LMU München', level: 'undergrad', url: 'https://www.lmu.de/en/study/all-information-on-degree-programmes/student-fees-and-charges/', staticAnnual: 700 },
    { school: 'TU München', level: 'undergrad', url: 'https://www.tum.de/', staticAnnual: 700 },
  ],
  paris: [
    { school: 'Sorbonne Université', level: 'undergrad', url: 'https://www.sorbonne-universite.fr/en/admissions', staticAnnual: 3800 },
    { school: 'Sciences Po', level: 'undergrad', url: 'https://www.sciencespo.fr/students/en/cost-of-studies', staticAnnual: 14500 },
    { school: 'École Polytechnique', level: 'graduate', url: 'https://www.polytechnique.edu/', staticAnnual: 15000 },
  ],
  amsterdam: [
    { school: 'UvA', level: 'undergrad', url: 'https://www.uva.nl/en/education/fees-and-finance/tuition-fees/', staticAnnual: 15000 },
    { school: 'VU Amsterdam', level: 'undergrad', url: 'https://www.vu.nl/', staticAnnual: 14500 },
    { school: 'Amsterdam UAS', level: 'undergrad', url: 'https://www.amsterdamuas.com/', staticAnnual: 12000 },
  ],
  sydney: [
    { school: 'USyd', level: 'undergrad', url: 'https://www.sydney.edu.au/students/student-fees.html', staticAnnual: 50000 },
    { school: 'UNSW', level: 'undergrad', url: 'https://www.unsw.edu.au/study/how-to-apply/fees', staticAnnual: 48000 },
    { school: 'Macquarie', level: 'undergrad', url: 'https://www.mq.edu.au/', staticAnnual: 42000 },
  ],
  melbourne: [
    { school: 'UniMelb', level: 'undergrad', url: 'https://study.unimelb.edu.au/how-to-apply/international-fees', staticAnnual: 52000 },
    { school: 'Monash', level: 'undergrad', url: 'https://www.monash.edu/fees/international', staticAnnual: 48000 },
    { school: 'RMIT', level: 'undergrad', url: 'https://www.rmit.edu.au/study-with-us/international-students/applying-to-rmit-international-students/fees', staticAnnual: 40000 },
  ],
  tokyo: [
    { school: '東京大学', level: 'undergrad', url: 'https://www.u-tokyo.ac.jp/en/prospective-students/admission_fees.html', staticAnnual: 535800 },
    { school: '早稲田大学', level: 'undergrad', url: 'https://www.waseda.jp/inst/admission/en/', staticAnnual: 1500000 },
    { school: '慶應義塾大学', level: 'undergrad', url: 'https://www.keio.ac.jp/en/admissions/', staticAnnual: 1600000 },
  ],
  osaka: [
    { school: '大阪大学', level: 'undergrad', url: 'https://www.osaka-u.ac.jp/en/admissions/tuition_fees', staticAnnual: 535800 },
    { school: '京都大学', level: 'undergrad', url: 'https://www.kyoto-u.ac.jp/en/admissions/', staticAnnual: 535800 },
    { school: '関西学院大学', level: 'undergrad', url: 'https://www.kwansei.ac.jp/', staticAnnual: 1200000 },
  ],
  singapore: [
    { school: 'NUS', level: 'undergrad', url: 'https://www.nus.edu.sg/oam/admissions/international/applying/fees', staticAnnual: 35000 },
    { school: 'NTU', level: 'undergrad', url: 'https://www.ntu.edu.sg/', staticAnnual: 33000 },
    { school: 'SMU', level: 'undergrad', url: 'https://www.smu.edu.sg/', staticAnnual: 38000 },
  ],
  hochiminh: [
    { school: 'VNU-HCMC', level: 'undergrad', url: 'https://en.vnuhcm.edu.vn/admissions/', staticAnnual: 50000000 },
    { school: 'RMIT Vietnam', level: 'undergrad', url: 'https://www.rmit.edu.vn/study-at-rmit/fees-scholarships', staticAnnual: 350000000 },
    { school: 'Fulbright', level: 'undergrad', url: 'https://fulbright.edu.vn/', staticAnnual: 450000000 },
  ],
  dubai: [
    { school: 'American University in Dubai', level: 'undergrad', url: 'https://www.aud.edu/admissions/tuition-fees/', staticAnnual: 80000 },
    { school: 'Wollongong Dubai', level: 'undergrad', url: 'https://www.uowdubai.ac.ae/', staticAnnual: 65000 },
  ],
};

// 해외 도시 메타 — 단일 출처 `_cities.mjs` 에서 import.
// 도시 추가·통화 변경 시 `_cities.mjs` 만 수정하면 universities.mjs / visas.mjs 양쪽에 자동 반영.
export const CITY_CONFIGS = OVERSEAS_CITY_CONFIGS;

// 이 출처의 구 이름들 — updateSources 가 제거해 도시당 항목 1개를 유지한다 (ADR-070).
// 구 한국어명(ADR-070)·구 영문명(그 이전) 둘 다 필요: 하나라도 빠지면 해당 이름의 항목이
// 지워지지 않고 새 이름 항목이 append 되어 도시별로 출처가 중복된다.
const LEGACY_NAMES = [
  '각 대학 공식 국제학생 학비 페이지 (정적 추정치)',
  'Official university international tuition pages (static estimates)',
];

/**
 * 도시별 tuition 출처 디스크립터 생성 (ADR-071).
 *
 * 모듈 레벨 단일 상수였을 때는 도시별로 다른 URL 을 쓸 수 없어 `docs/DATA_SOURCES.md`
 * (우리 저장소) 를 가리켰다. 출처 화면이 이 url 을 "페이지 열기 →" 로 여는 이상
 * 실제 공공 출처여야 한다 — registry 가 이미 갖고 있는 대학 공식 페이지를 쓴다.
 *
 * @param {string} cityId
 * @returns {import('./_common.mjs').SourceDescriptor}
 */
export function buildSource(cityId) {
  const universities = UNIVERSITY_REGISTRY[cityId];
  if (!universities || universities.length === 0) {
    throw new Error(`No university registry entry for city: ${cityId}`);
  }

  return {
    category: 'tuition',
    // 대학 고유명은 원어 유지, 서술만 한국어, '(정적 추정치)' 마커 유지 (ADR-070, AUTOMATION.md §8).
    name: `${universities.map((u) => u.school).join(' · ')} 공식 국제학생 학비 페이지 (정적 추정치)`,
    url: universities[0].url,
    legacyNames: LEGACY_NAMES,
  };
}

/**
 * 대학 페이지 도달 가능성(reachability) 체크 — v1.0 에서는 파싱 미구현.
 *
 * `fetchedFromPage` 가 true 라도 HTML 파싱은 하지 않으며, 항상 university.staticAnnual 을 반환한다.
 * 페이지 응답이 200 인지를 확인하는 의미만 가진다 (대학 사이트 다운 시 warnings 에 기록).
 *
 * TODO(v1.x): 학교별 selector 정의 후 실제 학비 추출. 현재는 "갱신 자동화" 의 첫 단계로
 * fetcher 골조와 sources.accessedAt 갱신만 맞춰 둠 — ADR-032 의 자동 fetch 정책에 맞춘
 * 일관된 갱신 경로 확보가 목적.
 *
 * @param {{school: string, level: string, url: string, staticAnnual: number}} university
 * @returns {Promise<{school: string, level: string, annual: number, fetchedFromPage: boolean}>}
 */
export async function fetchUniversityTuition(university) {
  try {
    const response = await fetchWithRetry(university.url, { timeoutMs: 15000, maxRetries: 1 });
    // reachability check 만 필요 — body 미사용. undici keep-alive 연결 점유 방지.
    await response.body?.cancel().catch(() => {});
    if (!response.ok) {
      return { school: university.school, level: university.level, annual: university.staticAnnual, fetchedFromPage: false };
    }
    return { school: university.school, level: university.level, annual: university.staticAnnual, fetchedFromPage: true };
  } catch (err) {
    // v1.0: HTML 파싱 미구현 + 정부·대학 사이트 봇 차단으로 fetch 실패가 흔해 errors 대신 info 로그.
    // v1.x HTML 파싱 도입 시 디버깅 단서 보존 — silent 차단 회피.
    console.info(`[universities] ${university.school} fetch failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}`);
    return { school: university.school, level: university.level, annual: university.staticAnnual, fetchedFromPage: false };
  }
}

/**
 * 도시별 tuition 배열 생성.
 *
 * 페이지 fetch 실패는 `staticAnnual` 이 그대로 tuition 에 들어가므로 **결과값이 유효** →
 * `warnings`. 대학 레지스트리에 없는 도시는 낼 값이 없으므로 `errors` (ADR-079).
 *
 * @param {string} cityId
 * @param {{useStatic?: boolean}} [opts]
 * @returns {Promise<{tuition: Array<{school: string, level: string, annual: number}>, errors: import('./_common.mjs').RefreshError[], warnings: import('./_common.mjs').RefreshWarning[]}>}
 */
export async function getTuitionForCity(cityId, opts = {}) {
  const universities = UNIVERSITY_REGISTRY[cityId];
  if (!universities) {
    return { tuition: [], errors: [{ cityId, reason: `Unknown city: ${cityId}` }], warnings: [] };
  }

  const tuition = [];
  const errors = [];
  const warnings = [];

  for (const uni of universities) {
    if (opts.useStatic) {
      tuition.push({ school: uni.school, level: uni.level, annual: uni.staticAnnual });
    } else {
      const result = await fetchUniversityTuition(uni);
      tuition.push({ school: result.school, level: result.level, annual: result.annual });
      if (!result.fetchedFromPage) {
        warnings.push({ cityId, reason: `${uni.school}: page fetch failed, using static value` });
      }
    }
  }

  return { tuition, errors, warnings };
}

/**
 * @typedef {import('./_common.mjs').RefreshResult} RefreshResult
 */

/**
 * 모든 도시 tuition 갱신
 * @param {{dryRun?: boolean, cities?: string[], useStatic?: boolean}} [opts]
 * @returns {Promise<RefreshResult>}
 */
export default async function refresh(opts = {}) {
  const errors = [];
  const warnings = [];
  const changes = [];
  const fields = [];
  const updatedCities = [];

  const targetCities = opts.cities ?? Object.keys(CITY_CONFIGS);

  for (const cityId of targetCities) {
    const config = CITY_CONFIGS[cityId];
    if (!config) {
      errors.push({ cityId, reason: `Unknown city: ${cityId}` });
      continue;
    }

    const { tuition, errors: tuitionErrors, warnings: tuitionWarnings } = await getTuitionForCity(cityId, {
      useStatic: opts.useStatic,
    });

    errors.push(...tuitionErrors);
    warnings.push(...tuitionWarnings);

    if (tuition.length === 0) {
      errors.push({ cityId, reason: 'No tuition data found' });
      continue;
    }

    let oldData;
    try {
      oldData = await readCity(cityId);
    } catch (err) {
      if (err?.code !== 'CITY_NOT_FOUND') {
        errors.push({ cityId, reason: `Failed to read existing data: ${redactErrorMessage(String(err?.message ?? ''))}` });
      }
    }

    const oldTuition = oldData?.tuition ?? [];
    let hasChanges = false;

    // **TODO (v1.x — `--useStatic` 제거 전 필수 수정, )**:
    //   현재 인덱스 기반 비교는 `UNIVERSITY_REGISTRY` 의 학교 순서가 고정이라 안전하지만, v1.x 에서
    //   실제 HTML 파싱이 도입되면 학교 응답 순서가 바뀌었을 때 데이터 변경 없이도 모든 항목이
    //   `pr-update` 로 잘못 감지된다. 학교 이름 (`oldEntry.school`) key 기반 Map 비교로 전환 필요.
    //   `_outlier.mjs::iterNumericFields` 의 tuition 비교도 동일한 패턴으로 함께 갱신.
    for (let i = 0; i < tuition.length; i++) {
      const oldEntry = oldTuition[i];
      const newEntry = tuition[i];
      const oldAnnual = oldEntry?.annual ?? null;
      const newAnnual = newEntry.annual;

      if (oldAnnual !== newAnnual) {
        fields.push(`tuition[${i}].annual`);
        const pctChange = computePctChange(oldAnnual, newAnnual);
        changes.push({ cityId, field: `tuition[${i}].annual`, oldValue: oldAnnual, newValue: newAnnual, pctChange });
        hasChanges = true;
      }
    }

    if (oldTuition.length !== tuition.length) {
      hasChanges = true;
      fields.push('tuition.length');
    }

    const source = buildSource(cityId);
    // 값 변동이 없어도 구 출처명이 남아 있으면 한 번은 써서 이름을 이전한다 (ADR-070).
    const needsSourceRename = hasLegacySourceName(oldData?.sources, source);

    if (!opts.dryRun && (hasChanges || needsSourceRename)) {
      const base = oldData ?? createCitySeed(config);
      const updatedData = { ...base, tuition };

      try {
        await writeCity(cityId, updatedData, source);
        updatedCities.push(cityId);
      } catch (err) {
        errors.push({ cityId, reason: `Write failed: ${redactErrorMessage(String(err?.message ?? 'unknown'))}` });
      }
    } else if (hasChanges || needsSourceRename) {
      updatedCities.push(cityId);
    }
  }

  return {
    source: 'universities',
    cities: updatedCities,
    fields: [...new Set(fields)],
    changes,
    errors,
    warnings,
  };
}
