// TEMP 진단 스크립트 — 병합 전 제거. 실제 KOSIS_API_KEY 로 KOSIS 통계표·항목 메타와 응답 형태를 확인한다.
// 키는 출력·파일에 남기지 않는다 (redact).
// run 1 (46547436758): DT_1J22011 은 err 21 (통계표 없음). DT_1J22112 = 품목별 소비자물가지수(품목성질별: 2020=100),
//   objL1 = C 시도별 (T11 서울특별시), objL2 = I 품목별 (F01 외식, F01K01133 커피(외식)), itmId = T (2020=100).
import { mkdir, writeFile } from 'node:fs/promises';

const KEY = process.env.KOSIS_API_KEY ?? '';
const OUT = 'diag-out';
await mkdir(OUT, { recursive: true });
console.log(`key present=${KEY.length > 0}`);

function redact(s) {
  if (!KEY) return s;
  return s.split(KEY).join('***').split(encodeURIComponent(KEY)).join('***');
}

let n = 0;
async function call(label, base, params, previewLen = 400) {
  const qs = new URLSearchParams({ apiKey: KEY, ...params }).toString();
  const url = `${base}?${qs}`;
  n += 1;
  const file = `${String(n).padStart(3, '0')}.txt`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    const text = redact(await res.text());
    await writeFile(`${OUT}/${file}`, `${redact(url)}\n\n${text}`);
    console.log(`\n## [${file}] ${label}: HTTP ${res.status} ct=${res.headers.get('content-type')} len=${text.length}`);
    console.log(`   url=${redact(url)}`);
    console.log(`   ${text.slice(0, previewLen).replace(/\s+/g, ' ')}`);
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  } catch (e) {
    console.log(`\n## [${file}] ${label}: ERROR ${redact(String(e?.message ?? e))}`);
    return null;
  }
}

function table(rows) {
  if (!Array.isArray(rows)) return;
  console.log(`   rows=${rows.length} keys=${JSON.stringify(Object.keys(rows[0] ?? {}))}`);
  for (const r of rows) {
    console.log(`   ${r.C1}(${r.C1_NM}) ${r.C2}(${r.C2_NM}) itm=${r.ITM_ID} unit=${r.UNIT_NM} prdSe=${r.PRD_SE} ${r.PRD_DE} DT=${r.DT} lst=${r.LST_CHN_DE}`);
  }
}

const PARAM = 'https://kosis.kr/openapi/Param/statisticsParameterData.do';
const SEARCH = 'https://kosis.kr/openapi/statisticsSearch.do';
const base = { method: 'getList', orgId: '101', tblId: 'DT_1J22112', itmId: 'T', format: 'json', jsonVD: 'Y' };

// 1) 서울 외식·커피(외식) 연간 2019~2025 — 2020 = 100 확인
table(await call('Seoul yearly F01+F01K01133', PARAM, { ...base, objL1: 'T11', objL2: 'F01+F01K01133', prdSe: 'Y', startPrdDe: '2019', endPrdDe: '2025' }));

// 2) 서울 월별 최근 — fetcher 가 보낼 요청 형태 (startPrdDe = 전년 1월, endPrdDe = 이번 달)
table(await call('Seoul monthly 2025-01..2026-12', PARAM, { ...base, objL1: 'T11', objL2: 'F01+F01K01133', prdSe: 'M', startPrdDe: '202501', endPrdDe: '202612' }));

// 3) 최신 N개 (newEstPrdCnt) 형태
table(await call('Seoul newEstPrdCnt=3', PARAM, { ...base, objL1: 'T11', objL2: 'F01+F01K01133', prdSe: 'M', newEstPrdCnt: '3' }));

// 4) 구분자 비교 — 쉼표, objL1 누락, itmId 누락
await call('objL2 comma separator', PARAM, { ...base, objL1: 'T11', objL2: 'F01,F01K01133', prdSe: 'M', newEstPrdCnt: '1' });
await call('objL1 missing', PARAM, { ...base, objL2: 'F01', prdSe: 'M', newEstPrdCnt: '1' });
await call('wrong item code', PARAM, { ...base, objL1: 'T11', objL2: 'G1201', prdSe: 'M', newEstPrdCnt: '1' });

// 5) 전국 비교
table(await call('National monthly latest 3', PARAM, { ...base, objL1: 'T10', objL2: 'F01+F01K01133', prdSe: 'M', newEstPrdCnt: '3' }));

// 6) 서울 외식 세부 품목 2020 연평균·최신 (식사류 대표 품목)
table(await call('Seoul meal items latest', PARAM, { ...base, objL1: 'T11', objL2: 'F01K01101+F01K01103+F01K01114+F01K01115+F01K01119+F01K01127', prdSe: 'M', newEstPrdCnt: '1' }));

// 7) 실제 가격 표 탐색 (기준 가격 근거 확인용)
for (const term of ['외식비', '외식 평균가격', '커피 가격', '품목별 평균가격']) {
  const rows = await call(`search "${term}"`, SEARCH, { method: 'getList', searchNm: term, format: 'json', jsonVD: 'Y', sort: 'RANK', startCount: '1', resultCount: '40' }, 200);
  if (Array.isArray(rows)) {
    for (const r of rows) console.log(`   ${r.ORG_ID} ${r.ORG_NM} ${r.TBL_ID} | ${r.TBL_NM} | ${r.STRT_PRD_DE}-${r.END_PRD_DE} | ${r.MT_ATITLE ?? ''}`);
  }
}
