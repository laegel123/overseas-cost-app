# 출시 체크리스트 — 살까말까 (App Store)

> **목적:** App Store 출시 진행 상황과 실제 제출값을 기록하는 living 문서. 진행하면서 상태를 갱신한다.
>
> **현재 상태 (2026-12-17):** 1.2.0 (5) 가 한국 App Store 에 공개됐다. 2026-12-17 iTunes lookup API(한국)로 확인했고, `currentVersionReleaseDate` 는 2026-12-15T23:48:56Z (KST 2026-12-16 08:48:56) 다. 진행 기록은 아래 [1.2.0](#120-출시-준비). 1.1.0 의 첫 출시 기록은 그 아래 절들이다.
>
> **Android:** `docs/RELEASE_CHECKLIST.md` 참조.

---

## 1.2.0 출시 준비

1.1.1 이후 바뀐 화면(PR #117~#129): 비교 화면의 살구색 요약 카드와 월세·식비·교통 한 목록(막대·퍼센트), 포함 토글 제거와 "기타 알아보기", 상세 화면 원 단위·차이순 목록, 학비 1년 금액, 고른 줄 연한 파랑, 비자는 신청 수수료만. 새 화면·동작 변경이라 minor 다 (RELEASE.md §1).

### 왜 새 바이너리인가 (EAS Update 와 비교)

- **JS 만 바뀌었다.** 1.1.1 (4) 빌드(EAS `c07945dc`, 커밋 `84458cb`)와 비교해 `package.json`·`package-lock.json`·`app.json` 은 같고(이번 version 변경 제외), `eas.json` 은 submit 의 `ascAppId` 3줄뿐이다. 그래서 기술적으로는 `eas update` 로 1.1.1 사용자에게 보낼 수 있다. 단 `runtimeVersion.policy = appVersion` 이라 **version 이 1.1.1 인 커밋**(이 PR 병합 전 main `4110b28`)에서 게시해야 1.1.1 런타임에 닿는다. 이 PR 병합 뒤에 게시하면 runtime 1.2.0 이라 1.2.0 바이너리에만 간다.
- **그래도 새 바이너리가 맞다.**
  1. 스토어 스크린샷·설명은 새 App Store 버전을 만들어 심사에 내야 바뀐다. 판매 중인 버전의 스크린샷은 고칠 수 없다 (언제든 고칠 수 있는 것은 프로모션 텍스트뿐). 새 버전에는 그 버전 번호의 빌드가 필요하다.
  2. OTA 만 하면 스토어에서 새로 받은 사람도 첫 실행은 앱에 들어 있는 1.1.1 화면으로 뜬다. `expo-updates` 기본값(앱을 켤 때 확인, 기다리지 않음)이라 받은 업데이트는 다음 실행부터 적용된다. 스크린샷과 첫 화면이 다르다.
- **1.1.1 사용자 쪽 사정.** 앱은 데이터를 GitHub main 에서 받으므로 #129 로 정착 비용이 빠진 데이터를 1.1.1 도 이미 받는다. 1.1.1 은 `settlementApprox ?? 0` 이라 깨지지는 않지만 "비자/정착" 이름 아래 신청 수수료만 보인다. 1.2.0 으로 업데이트하기 전까지 그대로다. 기존 사용자에게 새 화면을 바로 보내고 싶으면 위 조건(version 1.1.1 커밋)에서 OTA 를 따로 게시하는 방법이 있다 — 선택 사항이고 이번 준비 범위 밖이다.

### 진행한 단계 (2026-12-16 기준)

PR #130 이 병합된 main(`d2c7882`)에서 진행했다. 1·5·6 은 주인이 알려 준 것, 7 은 주인이 보낸 화면이 근거이고, 2·3 은 에이전트 셸에서 실행한 결과다.

1. ✅ **연령 등급 응답 갱신.** 2026-12-15 주인이 답했다 (답한 값은 미확인). App Store Connect → 앱 정보 → 연령 등급. 6-1 로 새 버전을 만든 **뒤에** 한다 — 이유는 아래 "다음 빌드에서 주의할 점". 새 질문(위치 공유·데이팅 등)은 2027-01-15 부터 요구된다는 안내가 있었다. 앱에 위치 공유·데이팅 기능은 없다.
2. ✅ **production 빌드.** 2026-12-15(KST) `d2c7882` 에서 1.2.0 (5) 를 만들었다. EAS 빌드 ID `760b280b-0b3e-4e3c-a39c-ece7bac253a2`. 빌드 번호는 EAS 원격 값 4 에서 5 로 자동 증가했다 (ADR-081). 서명 인증서·프로필은 EAS 저장본(2027-11-09 만료)을 썼다. 에이전트 셸에서 `--non-interactive` 로 질문 없이 됐다.
   ```bash
   eas build --profile production --platform ios --non-interactive --no-wait
   ```
   빌드 ID 는 출력에 나오는 빌드 페이지 URL 의 마지막 부분이거나 `eas build:list --platform ios --limit 1` 에서 본다. 빌드 페이지에서 버전 1.2.0 (5), 채널 `production` 을 확인한다.
3. ✅ **App Store Connect 로 업로드.** 2026-12-15 업로드 성공. EAS 에 저장된 App Store Connect API 키("[Expo] EAS Submit …", ADMIN)를 써서 Apple 로그인 질문 없이 끝났다.
   ```bash
   eas submit --platform ios --profile production --id <빌드 ID> --non-interactive
   ```
   여기까지가 자동이다. 바이너리가 App Store Connect·TestFlight 에 올라가고 처리(10~15분)가 끝나면 끝이다. 버전 생성·빌드 선택·심사 제출은 하지 않는다.
4. ⬜ **TestFlight 실기기 확인** — 결과를 받지 못했다 (미확인). 볼 항목: 1.1.0 때 7항목(실행·온보딩 줄바꿈·ATT·이동·배너·설정 화면·비행기 모드)에 더해 비교 화면 "기타 알아보기"·학비 1년·월세 고른 줄.
5. ✅ **실기기 화면 녹화 다시 찍기 (심사 메모 1번).** 2026-12-15 주인이 새로 찍었다. 새 녹화의 링크와 iOS 버전은 미확인. 1.1.0 녹화는 비교 화면 토글이 나오는 옛 화면이라 아래 "다음 빌드에서 주의할 점"의 규칙(화면 흐름이 바뀌면 다시 찍는다)에 해당했다.
6. ✅ **App Store Connect 웹에서 새 버전 → 심사 제출.** 2026-12-15 주인이 제출했다. 실제로 올라간 심사 메모 원문은 미확인 (아래 문안은 준비한 것이다).
   1. 앱 → iOS 앱 옆 `+` → 버전 `1.2.0` 만들기 (이 버전이 있어야 1번 연령 등급에 답할 수 있다)
   2. 빌드 영역에서 1.2.0 (5) 선택 (암호화 면제는 `ITSAppUsesNonExemptEncryption=false` 라 따로 묻지 않는다)
   3. "이 버전의 새로운 기능"에 아래 문안 붙여넣기
   4. 설명을 아래 1.2.0 설명으로 교체 (프로모션 텍스트·키워드·부제는 그대로)
   5. 지금 1.1.x 스크린샷 5장이 올라가 있는 iPhone 칸(1206×2622, API 이름 `APP_IPHONE_61` — `eas metadata:pull` 로 확인)의 5장을 지우고 `store-assets/screenshots/ios-6.3/` 5장을 01→05 순서로 올리기. 스크린샷은 올리면 바로 저장돼 "저장" 단추가 켜지지 않는다
   6. 심사 메모를 아래 1.2.0 심사 메모로 교체 (5단계 녹화 링크 넣기)
   7. 출시 방식은 수동 그대로 → "심사에 추가" → "심사에 제출"
7. ✅ **승인 → 배포.** 2026-12-16 주인이 보낸 App Store Connect 화면에서 1.2.0 이 "배포 준비됨"이었다. 2026-12-17 iTunes lookup API(한국)로 한국 App Store 공개를 확인했다 — 출시 시각(`currentVersionReleaseDate`)은 2026-12-15T23:48:56Z (KST 2026-12-16 08:48:56). 승인된 정확한 시각은 미확인. 출시 전 확인 항목(GDPR 동의 폼·EU Trader)은 아래 "지금 남은 일"에 아직 미확인으로 남아 있다.

### 이 컴퓨터에서 자동으로 되는 것과 안 되는 것 (2026-12-14 확인)

| 일 | 자동? | 근거 |
|---|---|---|
| 빌드·서명·빌드 번호 증가 | 됨 (`eas build`) | EAS 저장 인증서·프로필, 원격 빌드 번호 |
| 바이너리 업로드 (TestFlight) | 됨 (`eas submit`) | EAS 저장 ASC API 키 — `eas credentials` 로 존재만 확인 (키 값은 꺼내지 않음) |
| 새 버전 만들기·문구·스크린샷 | 가능성은 있으나 안 써 봄 (`eas metadata:push`) | `eas metadata:pull --non-interactive` 는 저장된 API 키로 Apple ID 로그인 없이 됐다. 설치된 eas-cli 27.1.0 에는 버전 생성(store.config.json 의 `apple.version`)과 스크린샷 업로드 코드가 있다. 다만 Expo 문서 표는 아직 스크린샷을 "✗" 로 적고 있고, 기능이 베타이며, push 는 설정 파일에 적힌 항목(연령 등급 포함)을 덮어쓴다. 이 저장소에 `store.config.json` 이 없다 |
| 빌드를 버전에 연결 | 안 됨 | eas-cli 에 해당 명령·메타데이터 항목이 없다 |
| 연령 등급 새 질문 | 안 됨 | eas-cli 27.1.0 의 연령 등급 항목에 위치 공유·데이팅이 없다 |
| 심사 제출 | 안 됨 | `eas submit` 문서: 업로드 후 "App Store Connect 에 로그인해 App Review 에 제출"하라고 한다. `eas metadata` 에도 제출 기능이 없다 |

fastlane 은 설치돼 있지 않다. 이번 버전은 6단계를 웹에서 하는 쪽이 단순하다. `eas metadata` 를 쓰려면 먼저 `eas metadata:pull` 로 받은 `store.config.json` 을 저장소에 넣고 고쳐 push 하는 흐름을 한 번 시험해야 한다.

### App Store Connect 에 넣을 값 (1.2.0)

**이 버전의 새로운 기능**

```
• 비교 화면을 새로 정리했어요. 월세·식비·교통 합계를 서울과 비교해 맨 위에 보여 주고, 항목마다 서울보다 싼지 비싼지 막대와 퍼센트로 보여 줘요
• 금액은 원 단위까지 보여 주고, 학비는 1년 금액으로 표시해요
• 합계는 언제나 월세·식비·교통을 더한 금액이에요. 학비·비자는 '기타 알아보기'에서 따로 볼 수 있어요
• 비자 금액은 신청 수수료만 보여 줘요
```

데이터 정확도 개선(#89~#114)은 GitHub 의 데이터로 1.1.1 에도 이미 반영되므로 이 버전의 새 기능으로 적지 않았다.

**설명** — 1.1.x 제출본(아래 "App Store Connect 제출값")에서 "핵심 기능"의 앞 두 항목만 바꿨다. 나머지는 그대로다.

바꾸기 전:

```
• 서울 vs 해외 도시 1:1 비교
20개 해외 도시와 서울을 항목별로 나란히 비교합니다. 월세·식비·교통·학비·세금·비자 6개 항목의 차이를 한눈에 볼 수 있습니다.

• 내 상황에 맞는 한 달 예상 비용
기본 합계는 월세·식비·교통이며, 학비·세금·비자는 필요할 때 켜서 더할 수 있습니다.
```

바꾼 뒤:

```
• 서울 vs 해외 도시 1:1 비교
20개 해외 도시와 서울을 항목별로 나란히 비교합니다. 월세·식비·교통은 서울보다 싼지 비싼지 막대와 퍼센트로 한눈에 볼 수 있습니다.

• 한 달 생활비 합계
합계는 월세·식비·교통을 더한 금액입니다. 학비(1년)·비자 신청 수수료는 '기타 알아보기'에서 따로 확인할 수 있습니다.
```

세금은 1.2.0 의 새로운 기능·설명·심사 메모에서 뺐다. 세금 데이터가 있는 도시가 없어(2026-12-15 `data/cities/*.json` 21개 확인) 앱에 나오지 않으므로, 적으면 설명과 앱이 다르다고 볼 수 있다. 위 "바꾸기 전"과 아래 1.1.x 제출값은 실제로 올라간 값이라 그대로 둔다.

**프로모션 텍스트·키워드·부제:** 그대로. 바뀐 기능과 어긋나는 곳이 없다.

**심사 메모** — 1.1.x 메모(아래 "심사 메모")에서 1·2·3·6번을 바꾼다. 4·5번은 그대로다. 아래는 준비한 문안이고, 2026-12-15 실제로 올라간 원문은 미확인이다.
- 1번: 5단계에서 새로 찍은 녹화 링크와 기기 OS 버전
- 2번: 차이 표기가 배수만이 아니게 됐다. 앱에 나오지 않는 세금(tax)을 뺐다
- 3번: 카드 토글이 없어졌다. 따로 보이는 항목에서 세금을 뺐다
- 6번: App Store Connect 에 올라간 메모는 6번 둘째 문장이 중간에 잘려 있다 ("advice.ailable government…", "figuresates.") — `eas metadata:pull` 로 확인. 아래처럼 온전한 문장으로 넣는다

```
1. Screen recording (physical iPhone, iOS <버전>, starting from app launch):
<새 녹화 링크>

2. Purpose and target audience
Salkka Malkka helps Korean residents of Seoul who are preparing to study or work abroad compare the cost of living in Seoul with 20 overseas cities. It compares rent, food, transport, tuition, and visa costs item by item, with values converted to KRW and the difference from Seoul shown as a percentage or multiple. It solves the problem of scattered, hard-to-compare cost information by putting public data side by side in one view.

3. How to use the app
No account, login, or sample files are required. There is no user-generated content and no paid content or in-app purchase.
- On first launch, select any city on the onboarding screen. The comparison screen opens.
- The comparison screen shows the monthly total of rent, food, and transport, and how each item compares with Seoul. Tuition and visa fees are listed separately below. Tap any item to open its detail screen.
- Tap the star to add a city to Favorites (Favorites tab).
- Settings shows data sources, the privacy policy, and ad privacy options.

6. Regulated industry / third-party material
The app does not operate in a regulated industry and does not provide financial, legal, or immigration advice. It uses only publicly available government and official institution data, with attribution shown in the app. Some values are estimates derived from official figures and are labeled as estimates. Banner ads may not appear during review if no ad is available; the layout is unaffected.
```

**스크린샷:** `store-assets/screenshots/ios-6.3/` 5장 (1206×2622) — 01 온보딩, 02 홈, 03 비교("기타 알아보기"까지), 04 식비 상세, 05 월세 상세(고른 줄 연한 파랑). 원본은 `ios-6.9/` (1320×2868).

### 스크린샷 찍는 법

배너 광고·"Test mode"·개발 메뉴가 찍히지 않게 Release 시뮬레이터 빌드에서 광고를 끄고 찍는다. 2026-12-14 1.2.0 스크린샷을 이렇게 찍었다.

1. 임시 worktree 를 만들고 `node_modules` 를 복제한다 (`cp -cR`). 개발 서버(8081)에 붙은 다른 시뮬레이터에 수정이 hot reload 되지 않게 작업 공간 밖에서 한다.
2. 임시 worktree 에서만 `src/lib/adsConfig.ts` 의 iOS 배너 단위 ID 를 placeholder(`ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY`)로 바꾼다. production 모드에서 placeholder 를 만나면 `AdsConfigError` 로 광고 초기화(동의 폼·ATT 포함)를 통째로 건너뛴다. `.env` 는 없거나 `EXPO_NO_DOTENV=1` 로 읽지 않게 한다 (`EXPO_PUBLIC_ADS_TEST=1` 이면 테스트 광고가 뜬다).
3. iPhone 17 Pro Max 시뮬레이터(6.9")를 새로 만들어 쓴다.
   ```bash
   EXPO_NO_GIT_STATUS=1 EXPO_NO_DOTENV=1 npx expo prebuild --platform ios --clean
   xcodebuild -workspace ios/app.xcworkspace -scheme app -configuration Release \
     -destination "id=<UDID>" -derivedDataPath ios/build IPHONEOS_DEPLOYMENT_TARGET=15.1 ONLY_ACTIVE_ARCH=YES build
   xcrun simctl install <UDID> ios/build/Build/Products/Release-iphonesimulator/app.app
   xcrun simctl status_bar <UDID> override --time 9:41 --dataNetwork wifi --wifiBars 3 --cellularBars 4 --batteryState charged --batteryLevel 100
   maestro --device <UDID> test .maestro/flows/07-visual-a11y/screenshots.yaml
   ```
4. `.maestro/.artifacts/` 에서 `01-onboarding`·`02-home`·`03-compare`·`04-detail-food`(→ `04-detail`)·`11-detail-rent`(→ `05-rent`) 다섯 장을 `ios-6.9/` 에 넣고, 1206×2622 로 줄여 `ios-6.3/` 에, 상태 표시줄 아래부터 9:16 으로 잘라 1080×1920 으로 줄여 최상위(Play 용)에 넣는다.
5. 임시 worktree·시뮬레이터를 지운다. placeholder 수정이 커밋되지 않았는지 본다 (`ads.test.ts` 가 실제 ID 를 검사한다).

---

## 지금 남은 일

### 출시 전에 확인했어야 할 일 — 미확인인 채 판매 중

- ⬜ **GDPR 동의 폼 확인** — EU 를 판매 국가에 포함했다. 2026-09-29 EEA 시험에서 폼이 뜨지 않았고(`status:OBTAINED`, `isConsentFormAvailable:false`) 원인은 추정(게시 반영 지연)에 그쳤다. AdMob 콘솔에서 GDPR 메시지 게시 상태·대상 iOS 앱을 확인하고 `docs/TESTING.md` §18.9 절차로 재시험한다.
- ⬜ **EU Trader 신고** — App Store Connect → Business → Compliance → Digital Services Act. 주소·전화번호·이메일이 EU 스토어에 공개된다. 판매 국가는 EU 포함, 중국 본토 제외.

### 승인 후

- ✅ `Release This Version` — 1.1.0·1.1.1 은 출시됐다 (2026-12-14 판매 중인 버전 1.1.1, `eas metadata:pull` 로 확인). 1.2.0 은 2026-12-16 App Store Connect 에서 "배포 준비됨", 2026-12-17 iTunes lookup API(한국)로 한국 App Store 공개 확인 (위 1.2.0 7단계). 단 위 두 항목(GDPR 동의 폼·EU Trader)은 확인하지 않은 채 출시했고 지금도 미확인이다
- ⬜ AdMob 콘솔에서 앱을 App Store 에 연결 → AdMob 앱 심사 통과 후 실제 광고 게재
- ⬜ 출시 앱을 설치한 기기는 AdMob 테스트 기기로 등록 (본인 광고 클릭은 무효 트래픽)

### 기한이 있는 후속

- ✅ **연령 등급 응답 업데이트 (위치 공유·데이팅)** — ASC 안내상 2027-01-15 부터 요구된다. 2026-12-15 1.2.0 제출 전에 주인이 답했다 (답한 값은 미확인).
- ⬜ **Expo SDK 57+ 업그레이드 + UIScene 채택** — `sdk-54` 이미지 고정(ADR-080)은 Apple 이 업로드 최소 요건을 Xcode 27 로 올리면(예년 패턴상 2027-04 경) 제출을 통과하지 못한다.

### 다음 버전에서 바꿀 문구 — 댈러스·오스틴·시카고·캘거리·애틀랜타 추가 (ADR-111·ADR-113·ADR-116)

도시는 앱 업데이트 없이 데이터로 늘었다(서울 + 25). 이미 올라간 1.1.x·1.2.0 문구("20개")는 아래 기록 그대로 두고, 다음 버전을 준비할 때 이렇게 바꾼다.

- 프로모션 텍스트: `서울과 해외 20개 도시의` → `서울과 해외 25개 도시의`
- 설명 "핵심 기능" 첫 항목: `20개 해외 도시와 서울을` → `25개 해외 도시와 서울을`
- 설명 `■ 수록 도시 (서울 + 20개)` → `■ 수록 도시 (서울 + 25개)`, 미국 줄 → `미국: 뉴욕 · 샌프란시스코 · 시애틀 · 로스앤젤레스 · 보스턴 · 댈러스 · 오스틴 · 시카고 · 애틀랜타`, 캐나다 줄 → `캐나다: 밴쿠버 · 토론토 · 몬트리올 · 캘거리`
- 심사 메모 2번: `with 20 overseas cities` → `with 25 overseas cities`

---

## 심사 이력

| 날짜 | 결과 | 내용 |
|---|---|---|
| 2026-11-09 | 제출 | 1.1.0 (2) |
| 2026-11-10 | 거절 | Guideline 2.1 Information Needed (2.1.0 Performance: App Completeness). 앱 결함 지적이 아니라 정보 요청이다 |
| 2026-11-24 | 재제출 | 같은 빌드. 심사 메모 교체, App Review 메시지에 답장, 판매 국가에서 중국 본토 제외 |
| 2026-12-15 | 제출 | 1.2.0 (5). 새 실기기 화면 녹화·심사 메모 교체 (녹화 링크·iOS 버전·메모 원문은 미확인) |
| 2026-12-16 확인 | 승인 | 1.2.0 (5). App Store Connect 상태 "배포 준비됨" (주인이 보낸 화면). 승인된 정확한 시각은 미확인 |

**Apple 이 요청한 정보 (심사 메모에 기입):**
1. 실기기·최신 OS 화면 녹화 — 앱 실행부터 시작해 주요 흐름을 보여 줄 것
2. 앱의 목적과 대상 사용자
3. 주요 기능 사용 방법 (로그인 정보·샘플 파일 포함)
4. 핵심 기능에 쓰는 외부 서비스 목록
5. 지역별 기능·콘텐츠 차이
6. 규제 산업·제3자 보호 자료 여부와 관련 증빙

**화면 녹화:** iPhone, iOS 27.2.1. TestFlight 1.1.0 (2) 를 삭제 후 재설치해 첫 실행(ATT 팝업)부터 녹화했다. 흐름은 온보딩 도시 선택 → 비교 화면 토글 → 상세 → 즐겨찾기 → 홈 → 설정의 데이터 출처·개인정보 처리방침. Google Drive 에 올려 링크가 있는 모든 사용자에게 보기 권한을 줬다 (`https://drive.google.com/file/d/1CCaL8uEQllND6uWrJ8ZZdtY7qaE4HmCw/view`). 심사가 끝날 때까지 링크를 유지한다.

**중국 본토 제외:** 재제출 시 "중국 본토 보안 평가 완료 증명·보고서"와 "AI 생성·합성 콘텐츠(AIGC) 서비스 신고"가 없어 심사에 추가할 수 없었다. 개인 개발자가 준비하기 어렵고, 대상 사용자가 아니며, AdMob·GitHub 가 중국 본토에서 정상 동작하지 않아 판매 국가에서 뺐다.

---

## 완료 내역

### 빌드·서명

| 항목 | 값 |
|---|---|
| EAS 빌드 | `45591b38-5edc-457a-93fd-b8bfa2977fc4` (production) |
| 커밋 | `83c69db` |
| 버전 | 1.1.0 (빌드 번호 2, EAS 원격 관리 — ADR-081) |
| Xcode / SDK | 26.0 / `iphoneos26.0` — IPA 의 Info.plist 로 확인 (ADR-080) |
| 서명 | App Store 배포 프로필, 2027-11-09 만료. 인증서·프로필은 EAS 보관 |
| App Store Connect Apple ID | 6832399256 |

IPA 에서 함께 확인한 값: `ITSAppUsesNonExemptEncryption=false`, AdMob 실 App ID·배너 단위 ID, ATT 문구, SKAdNetwork 50개, 업데이트 채널 `production`.

### TestFlight 실기기 확인 (iOS 27, 2026-11-09, 사용자 확인)

- ✅ 실행 직후 크래시 없음
- ✅ 온보딩 어절 줄바꿈
- ✅ 도시 선택 후 ATT 팝업
- ✅ 화면 이동·깨짐 없음
- ✅ 홈·비교·상세 배너 영역
- ✅ 설정의 개인정보·출처 화면
- ✅ 비행기 모드 실행

### 첫 빌드 전 수정

- PR #63 — 빌드 이미지 고정, 암호화 면제, 빌드 번호 자동화, 페르소나 문구 제거, 스크린샷
- PR #67 — 한글 어절 줄바꿈, 출처명의 내부 ADR 번호 제거
- PR #68 — 잘못된 값을 쓰던 refresh fetcher 4건 수정 (ADR-082)

---

## App Store Connect 제출값

언어판은 한국어만 남겼다 (자동 생성된 English (U.S.) 삭제). 다음 버전은 이 값을 기준으로 수정한다.

| 항목 | 값 |
|---|---|
| 이름 | `살까말까 : 해외 생활비 비교` (`살까말까` 단독은 선점으로 보임 — 홈 화면 표시명은 `살까말까`) |
| 부제 | `서울 vs 해외, 한 달에 얼마?` |
| 카테고리 | Travel |
| 가격 | 무료 |
| 판매 국가 | EU 포함, 중국 본토 제외 (2026-11-24 재제출 때 제외) |
| 지원 URL | `https://github.com/laegel123/overseas-cost-app/issues` |
| 마케팅 URL | `https://laegel123.github.io` (`app-ads.txt` 도메인) |
| 개인정보 처리방침 URL | `https://laegel123.github.io/overseas-cost-app/privacy-policy.html` |
| 출시 방식 | 수동 |
| 스크린샷 | `store-assets/screenshots/ios-6.3/` 5장 (1206×2622, 입력 칸 요구 크기). 원본은 `ios-6.9/` |

**키워드**

```
유학,이민,워홀,해외취업,물가,월세,환율,생활비,밴쿠버,도쿄,런던,뉴욕
```

**프로모션 텍스트**

```
서울과 해외 20개 도시의 월세·식비·교통비를 원화로 1:1 비교하세요. 공공 통계를 바탕으로 출처까지 공개합니다.
```

**설명**

```
살까말까 — 서울 사는 한국인을 위한 해외 생활비 비교 앱.

"밴쿠버 유학 가면 한 달에 얼마 들까?"
"도쿄에서 일하면 서울보다 얼마나 더 들까?"

흩어진 정보를 서울 기준 1:1 비교로 정리해 드립니다.

■ 핵심 기능

• 서울 vs 해외 도시 1:1 비교
20개 해외 도시와 서울을 항목별로 나란히 비교합니다. 월세·식비·교통·학비·세금·비자 6개 항목의 차이를 한눈에 볼 수 있습니다.

• 내 상황에 맞는 한 달 예상 비용
기본 합계는 월세·식비·교통이며, 학비·세금·비자는 필요할 때 켜서 더할 수 있습니다.

• 즐겨찾기 · 최근 본 도시
관심 도시를 저장하고 최근 본 도시를 빠르게 다시 열어볼 수 있습니다.

• 원화 자동 환산
매일 갱신되는 환율로 비용을 원화로 환산합니다. 네트워크가 없으면 마지막 저장값으로 계산합니다.

■ 공개되는 출처

정부 통계, 공식 정부 페이지, 공식 교통공사, 공식 대학 페이지를 바탕으로 합니다. 일부 항목은 공식 자료를 바탕으로 한 추정치이며, 항목별 출처와 갱신일은 앱에서 확인할 수 있습니다.

■ 개인정보

회원가입과 로그인이 없습니다. 즐겨찾기와 최근 본 도시는 기기 안에만 저장됩니다. 배너 광고(Google AdMob)를 위해 광고 식별자 등이 Google에 전송되며, 자세한 내용은 개인정보 처리방침에서 확인할 수 있습니다.

■ 수록 도시 (서울 + 20개)

미국: 뉴욕 · 샌프란시스코 · 시애틀 · 로스앤젤레스 · 보스턴
캐나다: 밴쿠버 · 토론토 · 몬트리올
유럽: 런던 · 파리 · 베를린 · 뮌헨 · 암스테르담
아시아·중동: 도쿄 · 오사카 · 싱가포르 · 호치민 · 두바이
오세아니아: 시드니 · 멜버른

■ 알아두실 점

표시되는 정보는 참고용이며, 실제 비용은 시점·지역·개인 상황에 따라 다를 수 있습니다. 중요한 결정 전에는 공식 출처를 직접 확인해 주세요.

■ 문의

laegel1@gmail.com
```

### App Privacy (게시 완료)

수집 6종, 용도는 모두 Third-Party Advertising·Analytics. 데이터 유형은 Google Mobile Ads SDK 공식 공개 문서 기준이고, 사용자 연결·추적 여부는 문서에 대부분 없어 보수적으로 판단했다.

| 데이터 유형 | 사용자 연결 | 추적 |
|---|---|---|
| Device ID | 예 | 예 |
| Advertising Data | 예 | 예 |
| Product Interaction | 예 | 예 |
| Coarse Location | 예 | 예 |
| Performance Data | 예 | 게시본 확인 필요 |
| Crash Data | 아니요 | 게시본 확인 필요 |

게시 화면의 `Data Used to Track You` 에 Diagnostics 가 표시됐다. 넓게 고지한 쪽이라 유지했다. 광고 SDK 수집 항목이 바뀌면 이 표와 `src/lib/privacyPolicy.json` 을 함께 갱신한다 (ADR-077).

### 심사 메모

2026-11-24 재제출본. Apple 이 요청한 6개 항목 순서를 따른다. `Salkka Malkka` 는 앱 이름의 영문 표기로 이 메모에서만 쓴다.

```
1. Screen recording (physical iPhone, iOS 27.2.1, starting from app launch):
https://drive.google.com/file/d/1CCaL8uEQllND6uWrJ8ZZdtY7qaE4HmCw/view

2. Purpose and target audience
Salkka Malkka helps Korean residents of Seoul who are preparing to study or work abroad compare the cost of living in Seoul with 20 overseas cities. It compares rent, food, transport, tuition, tax, and visa costs item by item, with values converted to KRW and a multiplier versus Seoul. It solves the problem of scattered, hard-to-compare cost information by putting public data side by side in one view.

3. How to use the app
No account, login, or sample files are required. There is no user-generated content and no paid content or in-app purchase.
- On first launch, select any city on the onboarding screen. The comparison screen opens.
- Tap a category card to open the detail screen. Use the card toggles to include or exclude a category from the total.
- Tap the star to add a city to Favorites (Favorites tab).
- Settings shows data sources, the privacy policy, and ad privacy options.

4. External services
- GitHub (raw.githubusercontent.com): hosts the app's city cost data as static JSON files. A copy of the data is bundled in the app as a fallback.
- open.er-api.com: currency exchange rates.
- Google AdMob and Google User Messaging Platform (UMP): banner ads on the Home, Compare, and Detail screens, and the ad consent form.
- The cost data itself comes from public sources such as government statistics agencies and official transit operator and university websites. The data is refreshed automatically from these sources. Sources are listed in Settings and on each detail screen.

5. Regional differences
The app's features and content are the same in all regions. The only difference is legal: users in the EEA, UK, and Switzerland see the Google UMP ad consent form as required by law. The App Tracking Transparency prompt is shown in all regions, and declining it does not limit any feature.

6. Regulated industry / third-party material
The app does not operate in a regulated industry and does not provide financial, legal, or immigration advice. It uses only publicly available government and official institution data, with attribution shown in the app. Some values are estimates derived from official figures and are labeled as estimates. Banner ads may not appear during review if no ad is available; the layout is unaffected.
```

5번의 "EEA·영국·스위스에서만 동의 폼" 은 Google UMP 기본 동작 기준이다. 실제로 폼이 뜨는지는 위 GDPR 확인 항목에서 검증한다.

---

## 다음 빌드에서 주의할 점

- `eas build`·`eas submit` 은 `--non-interactive` 로 돌리면 에이전트 셸에서도 끝까지 된다 (2026-12-15 1.2.0 (5), Apple 로그인 질문 없음). 그 전에는 에이전트 셸에서 제출 단계가 멈춘 이력이 있었다. 인증서·프로필은 EAS 저장본을 재사용한다.
- 연령 등급은 준비 중인 버전이 있어야 답할 수 있다 — 없으면 읽기 전용("보기")이라 질문에 답할 수 없다 (2026-12-15 주인이 겪음). 새 질문이 생기면 새 버전을 먼저 만든다.
- 로컬 Xcode 27 빌드는 iOS 27 실기기에서 실행되지 않는다. 실기기 검증은 TestFlight 로 한다 (ADR-080).
- 심사 메모는 위 6개 항목 형식을 유지한다. 화면 흐름이 바뀌면 실기기 화면 녹화도 다시 찍는다.
- 판매 국가에 중국 본토를 다시 넣으면 보안 평가·AIGC 신고 없이는 심사에 추가할 수 없다.
- EAS 가 만든 앱은 기본 언어가 영어이고 이름에 임의 문자가 붙을 수 있다. 이번 버전에서 정리했다.

## 알려진 후속

문서·데이터 수집 쪽 후속은 남은 항목이 없다 (2026-12-16 아래처럼 정리). 출시 쪽 남은 일(GDPR 동의 폼·EU Trader·AdMob 연결)은 위 "지금 남은 일".

- `docs/store-metadata.md`(Play 용) 설명의 "실시간 환율", 데이터 전부 자동 갱신, 경쟁 서비스 이름 — 2026-12-16 App Store 제출본에 맞춰 고쳤다.
- `ca_statcan` 실시간 CPI 재구현 (ADR-082) — 재구현 대신 StatCan 품목 평균가로 바꿨다 (ADR-098 이 ADR-082 를 대체).
- ONS 시리즈 404 — 런던 월세는 ONS PIPR (ADR-092, PR #99), 식재료는 죽은 조회를 지운 뒤(ADR-093, PR #100) ONS 품목 평균가로 받는다 (ADR-094, PR #101).
- `us_hud` 토큰 부재 — Bearer 토큰 전송 (ADR-085, PR #73)·HMFA 코드 (ADR-086, PR #79). 저장소 시크릿 `US_HUD_API_KEY` 가 있고, 2026-12-08 `refresh-rent` 실행에서 `us_hud` 가 경고 없이 성공했다.
