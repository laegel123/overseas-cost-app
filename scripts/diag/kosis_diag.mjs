// TEMP 진단 스크립트 — 병합 전 제거. 실제 KOSIS_API_KEY 로 KOSIS 통계표·항목 메타와 응답 형태를 확인한다.
// 키는 출력·파일에 남기지 않는다 (redact).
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
async function call(label, base, params, previewLen = 500) {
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

const PARAM = 'https://kosis.kr/openapi/Param/statisticsParameterData.do';
const META = 'https://kosis.kr/openapi/statisticsData.do';
const SEARCH = 'https://kosis.kr/openapi/statisticsSearch.do';

// 1) 현재 fetcher 요청 그대로 (objL1 없음)
await call('current fetcher request (no objL1)', PARAM, {
  method: 'getList', orgId: '101', tblId: 'DT_1J22011', itmId: 'G1201,G1301', prdSe: 'M',
  startPrdDe: '202501', endPrdDe: '202612', format: 'json', jsonVD: 'Y',
});

// 2) DT_1J22011 메타
await call('meta TBL DT_1J22011', META, { method: 'getMeta', type: 'TBL', orgId: '101', tblId: 'DT_1J22011', format: 'json', jsonVD: 'Y' });
const itm11 = await call('meta ITM DT_1J22011', META, { method: 'getMeta', type: 'ITM', orgId: '101', tblId: 'DT_1J22011', format: 'json', jsonVD: 'Y' }, 300);

function summarizeItm(rows, label) {
  if (!Array.isArray(rows)) return;
  const byObj = new Map();
  for (const r of rows) {
    const k = `${r.OBJ_ID}|${r.OBJ_NM}`;
    byObj.set(k, (byObj.get(k) ?? 0) + 1);
  }
  console.log(`   [${label}] rows=${rows.length} objs=${JSON.stringify([...byObj])}`);
  const hits = rows.filter((r) => /서울|외식|커피|음식|전국|총지수/.test(`${r.ITM_NM ?? ''}`));
  console.log(`   [${label}] hits(${hits.length}): ${JSON.stringify(hits.slice(0, 80).map((r) => [r.OBJ_ID, r.ITM_ID, r.ITM_NM, r.UP_ITM_ID]))}`);
}
summarizeItm(itm11, 'DT_1J22011');

// 3) 통합검색
const found = new Map();
for (const term of ['소비자물가지수', '시도별 소비자물가지수', '품목별 소비자물가지수', '외식 물가', '지출목적별 소비자물가지수']) {
  const rows = await call(`search "${term}"`, SEARCH, { method: 'getList', searchNm: term, orgId: '101', format: 'json', jsonVD: 'Y', sort: 'RANK', startCount: '1', resultCount: '100' }, 300);
  if (Array.isArray(rows)) {
    for (const r of rows) {
      if (!found.has(r.TBL_ID)) found.set(r.TBL_ID, r);
    }
  }
}
console.log('\n### search results (CPI tables)');
for (const [id, r] of found) {
  if (/물가/.test(r.TBL_NM ?? '')) {
    console.log(`   ${r.ORG_ID} ${id} | ${r.TBL_NM} | ${r.STRT_PRD_DE}-${r.END_PRD_DE} | ${r.STAT_NM ?? ''} | ${r.MT_ATITLE ?? ''}`);
  }
}

// 4) 후보 통계표 메타 — 이름에 시도/지역/도시가 들어간 CPI 표, 그리고 잘 알려진 ID
const candidates = new Set(['DT_1J22003', 'DT_1J22042', 'DT_1J22112', 'DT_1J17001', 'DT_1J20003']);
for (const [id, r] of found) {
  if (/물가/.test(r.TBL_NM ?? '') && /시도|지역|도시/.test(r.TBL_NM ?? '') && r.ORG_ID === '101') candidates.add(id);
}
for (const id of candidates) {
  await call(`meta TBL ${id}`, META, { method: 'getMeta', type: 'TBL', orgId: '101', tblId: id, format: 'json', jsonVD: 'Y' }, 300);
  const rows = await call(`meta ITM ${id}`, META, { method: 'getMeta', type: 'ITM', orgId: '101', tblId: id, format: 'json', jsonVD: 'Y' }, 200);
  summarizeItm(rows, id);
  await call(`meta PRD ${id}`, META, { method: 'getMeta', type: 'PRD', orgId: '101', tblId: id, format: 'json', jsonVD: 'Y' }, 300);
}
