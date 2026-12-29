# Overseas Cost Compare App

한국인 이주 준비자(유학생·취업자)가 **서울과 해외 도시의 생활비**를 항목별로 1:1 비교하는 모바일 앱. 출시 도시 27개 + 서울 (ADR-111·ADR-113·ADR-116·ADR-120). 공공 출처 기반 자동 데이터 갱신.

자세한 기획·설계는 `docs/` 참조:

- `docs/PRD.md` — 제품 요구사항
- `docs/ARCHITECTURE.md` — 아키텍처
- `docs/UI_GUIDE.md` — 디자인 시스템
- `docs/TESTING.md` — 테스트 전략
- `docs/AUTOMATION.md` — 데이터 자동화 인프라

## 기술 스택

| 레이어     | 선택                                                                       |
| ---------- | -------------------------------------------------------------------------- |
| 프레임워크 | React Native (Expo Managed) + Expo Router                                  |
| 언어       | TypeScript (strict)                                                        |
| 스타일링   | NativeWind v4                                                              |
| 상태 관리  | Zustand + AsyncStorage                                                     |
| 데이터     | GitHub Raw + jsDelivr CDN (단일 `all.json` batch)                          |
| 환율       | open.er-api.com → ECB → 한국은행 (3중 fallback)                            |
| 자동화     | GitHub Actions cron (공공 출처 100% 자동 갱신)                             |
| 테스트     | Jest + @testing-library/react-native (~1,500 케이스)                       |
| 광고       | Google AdMob (react-native-google-mobile-ads) — dev/preview 는 테스트 광고 |

## 개발 시작

Expo Go 로는 실행할 수 없다 (광고 SDK 가 네이티브 모듈 — ADR-077). dev build 를 설치한 뒤 Metro 를 띄운다.

```bash
npm install --legacy-peer-deps
cp .env.example .env                            # EXPO_PUBLIC_ADS_TEST=1 — Google 테스트 광고 단위
npx expo run:ios --device "iPhone 17 Pro"       # dev build 설치 (최초 1회 · 네이티브 의존성 변경 시)
npm run dev                                     # Metro
```

> Xcode 27 에서는 `expo run:ios` 가 Simulator.app 부재로 실패한다. 우회 절차(`prebuild` + `xcodebuild` + `simctl install`)는 `phases/admob-banner-ads/SPIKE_RESULT.md` §4.

## 데이터 자동화

6개 GitHub Actions 워크플로우가 공공 출처에서 데이터를 자동 갱신:

| 워크플로우       | 빈도       | 대상                                |
| ---------------- | ---------- | ----------------------------------- |
| refresh-fx       | 일 1회     | 환율 fallback                       |
| refresh-prices   | 주 1회     | 식재료·외식 CPI (12개국 통계청)     |
| refresh-rent     | 월 1회     | 임차료 (정부 통계)                  |
| refresh-transit  | 분기 1회   | 교통요금 (교통공사 공식)            |
| refresh-tuition  | 분기 1회   | 대학 학비 (공식 페이지)             |
| refresh-visa     | 분기 1회   | 비자 수수료 (정부 페이지)           |

변동폭에 따른 자동 처리:
- **<5%**: 자동 commit + push
- **5~30%**: 자동 PR 생성 (auto-update 라벨)
- **≥30%**: 자동 PR 생성 (outlier 라벨, 운영자 검토)

자세한 내용은 `docs/AUTOMATION.md` 참조.

## Phase 진행 현황

7개 phase / 28개 step 으로 분해된 청사진을 따라 진행:

| Phase | 이름                         | 상태    |
| ----- | ---------------------------- | ------- |
| 1     | bootstrap                    | ⏳ 예정 |
| 2     | design-system                | ⏳ 예정 |
| 3     | state-data                   | ⏳ 예정 |
| 4     | domain-components            | ⏳ 예정 |
| 5     | screens                      | ⏳ 예정 |
| 6     | data-automation              | ⏳ 예정 |
| 7     | app-finalization-and-release | ⏳ 예정 |

각 phase 의 step 명세는 `docs/` 참조. 자세한 진행은 `phases/<phase>/index.json` 에 추적.

---

## Harness Framework

Claude Code CLI를 orchestrate하는 Python 자동화 프레임워크. 복잡한 개발 작업을 step으로 분해하고, 각 step을 독립 Claude 세션에서 실행하며 자가 교정한다.

## 전제조건

- Python 3.10+
- [Claude Code CLI](https://docs.anthropic.com/ko/docs/claude-code) (`claude` 바이너리가 PATH에 있어야 함)

## 5분 시작 가이드

```bash
# 1. 새 phase 초기화
python3 scripts/execute.py init my-feature --steps 3 --project MyApp

# 2. step 파일 편집 (각 step에 작업 지시 작성)
# phases/my-feature/step0.md, step1.md, step2.md 편집

# 3. 실행
python3 scripts/execute.py run my-feature

# 4. 현황 확인
python3 scripts/execute.py status
```

## 워크플로우

```
init → edit step*.md → run → [completed]
                          ↓
                       [error] → reset → run (retry)
                          ↓
                      [blocked] → resolve → reset → run
```

### 단일 step 실행 (`--once`)

`run` 은 pending step 을 전부 소진할 때까지 멈추지 않는다. step 하나마다 산출물을 검수하려면
`--once` 를 쓴다 — 첫 pending step 하나만 실행하고 셸로 복귀한다 (ADR-073).

```bash
python3 scripts/execute.py run my-feature --once   # step 하나 실행 → 종료
# 산출물 검토 (git log, git diff, 테스트 등)
python3 scripts/execute.py run my-feature --once   # 다음 step
```

- 실행 대상은 `index.json` 의 첫 pending step 이다 (`--from-step` 과 조합 가능).
- step 내부 자동 재시도(최대 3회)는 그대로 동작한다. `--once` 는 step 경계에서만 멈춘다.
- 마지막 pending step 을 `--once` 로 끝내면 phase 완료 마킹·summary·`--push` 까지 `run` 과 동일하게 수행된다.

## CLI 레퍼런스

| 커맨드                      | 설명                            |
| --------------------------- | ------------------------------- |
| `run <phase>`               | Phase 내 step 순차 실행         |
| `run <phase> --push`        | 실행 후 git push                |
| `run <phase> --from-step N` | N번 step부터 시작               |
| `run <phase> --verbose`     | Claude 출력 실시간 표시         |
| `run <phase> --once`        | pending step 1개만 실행 후 종료 |
| `run <phase> --model M`     | Claude 모델 지정                |
| `run <phase> --timeout S`   | 타임아웃(초) 지정               |
| `status`                    | 전체 phase 현황                 |
| `status <phase>`            | 특정 phase 상세 현황            |
| `reset <phase>`             | 첫 번째 error/blocked step 리셋 |
| `reset <phase> --all`       | 모든 error/blocked step 리셋    |
| `reset <phase> --step N`    | 특정 step만 리셋                |
| `init <phase> --steps N`    | 새 phase 스캐폴딩 생성          |

## Step 파일 작성 가이드

각 `step*.md` 파일은 독립된 Claude 세션에서 실행된다. 좋은 step 파일의 핵심 원칙:

1. **자기완결성** — 세션이 이 파일만으로 맥락을 파악할 수 있어야 한다. "이전 대화에서 논의한 바와 같이" 같은 외부 참조는 금지한다.
2. **AC는 실행 가능한 커맨드** — "동작해야 한다" 대신 `npm test` 같은 실제 커맨드로 검증 기준을 명확히 한다.
3. **시그니처 수준 지시** — 함수/클래스 인터페이스만 제시하고, 구현은 에이전트 재량에 맡긴다.

````markdown
# Step 0: my-step

## 읽어야 할 파일

- `scripts/execute.py`

## 작업

TODO: 구체적인 구현 지시

## Acceptance Criteria

```bash
pytest scripts/test_execute.py -v
```
````

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 결과에 따라 `phases/<phase>/index.json`의 해당 step을 업데이트한다.

````

## 에러 복구 가이드

```bash
# error 상태 확인
python3 scripts/execute.py status my-feature

# 첫 번째 error step 리셋
python3 scripts/execute.py reset my-feature

# 재실행
python3 scripts/execute.py run my-feature
````

`blocked` 상태는 API 키 발급, 외부 인증 등 수동 조치가 필요한 경우다. `blocked_reason`에 적힌 사유를 해결한 뒤 동일한 절차로 리셋하고 재실행한다.

## 테스트

```bash
pytest scripts/test_execute.py -v
```

## License

TBD — v1.0 출시 직전 결정 (ADR-018).
