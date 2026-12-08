[← ADR 인덱스](../ADR.md)

# ADR-095: 자동 데이터 PR 은 `generatedAt`·`fxBaseDate` 를 바꾸지 않는다

**상태:** 채택 (2026-12-08)

**맥락:**

데이터 갱신 워크플로 6개(`refresh-{fx,prices,rent,transit,tuition,visa}.yml`)는 변동이 5% 이상이면 자동 PR 을 열고,
작으면 main 에 바로 커밋한다. 두 경로 모두 `build_data.mjs` 가 `data/all.json`·`data/seed/all.json` 의 3~4번째 줄
`generatedAt`·`fxBaseDate` 를 빌드 시각으로 새로 썼다. 그래서 자동 PR 이 열려 있는 동안 main 에 다른 갱신이
커밋되면 도시 값이 겹치지 않아도 같은 두 줄에서 충돌했다.

- 실제 사례: PR #102(head `7594e52`)가 물가 커밋 `ac221a6`(두 파일의 `generatedAt` 만 바꿈)과 충돌했다.
- 환율 갱신은 매일 돌며 두 줄을 모두 바꾼다(예: `910bff2`). PR 이 하루만 열려 있어도 충돌한다.

**두 필드를 누가 쓰는가 (코드로 확인):**

- 만드는 쪽: `scripts/build_data.mjs` 하나. 둘 다 **빌드 실행 시각**이다 (`fxBaseDate` 는 실제 환율 기준일이 아니다).
- 읽는 쪽: `src/lib/data.ts` 는 비어 있지 않은 문자열인지만, `src/lib/citySchema.ts` 는 ISO 형식인지만 검사한다.
  앱은 두 값을 **화면에 표시하지 않고, 새 데이터인지 판단하는 데도 쓰지 않는다.** 캐시 만료는 기기가 받은 시각
  (`fetchedAt`, 24h TTL)으로 정하고, 화면의 날짜는 도시별 `lastUpdated`·출처 `accessedAt` 이다.
  환율은 `currency.ts` 가 따로 받는다.

**결정:**

1. `build_data.mjs` 에 `--keep-generated-at` 플래그를 둔다. 이 플래그가 있으면 `generatedAt`·`fxBaseDate` 를
   `git show HEAD:data/all.json` 의 값 그대로 쓴다. HEAD 에 파일이나 두 값이 없으면 실패한다 (exit 1).
2. 워크플로 6개는 `Detect outliers` 뒤, PR 을 여는 조건(`HAS_OUTLIERS`·`HAS_UPDATES`·`HAS_NEW` 중 하나가 true)일
   때만 `node scripts/build_data.mjs --keep-generated-at` 로 다시 빌드한다. 자동 PR 의 diff 에는 도시 값만 남는다.
3. main 직접 커밋 경로(변동 5% 미만·변경 없음)는 이 step 을 타지 않는다. 종전대로 새 시각을 쓴다.
4. 분기 기준, fetcher, 데이터 값, 권한, 사용하는 액션은 바꾸지 않는다.

**버린 방법:**

- **내용이 바뀔 때만 `generatedAt` 을 새로 쓴다** — PR 이 여전히 그 줄을 바꾸므로, 값이 바뀐 main 커밋(5% 미만
  직접 커밋)과는 계속 충돌한다. 변경 없는 실행이 커밋을 만들지 않게 돼 지금 동작도 바뀐다.
- **두 필드를 파일에서 없앤다** — 이미 배포된 앱이 두 필드가 없으면 `all.json` 전체를 거부한다 (`data.ts`).
- **PR 에는 `data/cities/` 만 넣고 병합 뒤 main 에서 다시 빌드한다** — push 로 도는 새 워크플로가 필요하고,
  그 사이 `all.json` 이 도시 파일과 어긋난다.
- **`.gitattributes` 병합 드라이버** — GitHub 의 PR 병합은 사용자 정의 병합 드라이버를 쓰지 않는다.
- **PR step 에서 셸로 두 줄만 되돌린다** — 줄 번호·형식에 기대는 `sed` 가 6개 파일에 복제되고 테스트할 수 없다.

**결과:**

- 자동 PR 은 main 의 다른 갱신 커밋(환율·물가·다른 도시의 5% 미만 변동)이나 다른 도시를 바꾸는 자동 PR 과
  충돌하지 않는다. 임시 저장소에서 수정 전 방식은 모두 충돌하고 수정 후 방식은 모두 병합되는 것을 확인했다
  (첫 도시 amsterdam 포함 — `generatedAt` 줄과 도시의 첫 변경 줄 `lastUpdated` 사이에 바뀌지 않는 줄이 10줄 있다).
- 두 갱신이 **같은 도시의 같은 값**을 바꾸는 충돌은 그대로 드러난다.
- 병합 뒤 `generatedAt` 은 main 의 마지막 직접 커밋 시각이라 PR 내용보다 오래될 수 있다. 위에서 확인한 대로
  앱은 이 값을 쓰지 않으므로 사용자는 병합 뒤 24시간 안에(캐시 만료 시) 새 데이터를 정상으로 받는다.
  값은 다음 환율 갱신(매일)에서 다시 새 시각이 된다.
- `all.json` 과 시드는 같은 빌드에서 같은 내용으로 쓰이고 같은 변경을 병합하므로 병합 뒤에도 서로 같고 도시
  파일과 맞는다.
- PR 분기에서 빌드가 한 번 더 돈다 (1초 미만).

**재검토 조건:**

- 앱이 `generatedAt`·`fxBaseDate` 를 화면에 표시하거나 새 데이터인지 판단하는 데 쓰게 되면, 병합 뒤 값이
  오래될 수 있다는 전제가 깨지므로 이 결정을 다시 본다.
- PR 을 여는 조건을 바꿀 때는 `create-pull-request` step 의 `if` 와 `Keep generatedAt for PR` step 의 `if` 를
  6개 워크플로에서 함께 고친다 (`integration.test.ts` 가 조건 문자열을 검사한다).
