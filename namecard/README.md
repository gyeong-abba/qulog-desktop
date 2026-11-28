# 명함 스캐너 (프로토타입)

명함을 찍으면 내용을 자동으로 읽어 폰에 저장하고, 원하면 폰 연락처에 넣어 주는 앱이에요.

```
촬영(테두리 자동 인식·여러 장 연속) → 바로 저장(인식 중) → 서버에서 Claude가 항목 추출 → 결과 자동 저장
→ 확인·수정(자동 저장) → [폰 연락처에 저장] 또는 [연락처 앱에서 확인하고 저장]
```

- **촬영**: iOS는 VisionKit, Android는 ML Kit 문서 스캐너를 써요. 명함 테두리를 찾아 반듯하게 잘라 줘요. 여러 장을 연달아 찍으면 각각 명함 한 장이 돼요.
- **사진에서**: 사진첩의 명함 사진을 여러 장 골라 넣을 수 있어요. 시뮬레이터에서 시험할 때도 이걸 써요.
- **인식**: 인식을 기다리지 않고 다음 명함을 찍어도 돼요. 뒤에서 두 장씩 처리해요. 실패하면 명함 화면에서 [다시 인식]을 누르거나 직접 입력하면 돼요.
- **저장**: 명함 사진과 항목은 폰 안(SQLite와 앱 문서 폴더)에만 저장돼요. 서버에는 남기지 않아요.
- **연락처**: 이름은 성과 이름으로 나눠 넣어요. 휴대폰·전화·팩스, 이메일, 주소, 웹사이트, 회사·부서·직함도 넣고, 기타 정보와 메모는 연락처 메모에 넣어요.

## 구조

```
namecard/
├─ src/app/                 화면 (Expo Router)
│  ├─ index.tsx             명함 목록 · 검색 · 촬영
│  └─ card/[id].tsx         명함 확인·수정 · 연락처 저장 · 삭제
├─ src/lib/
│  ├─ images.ts             스캐너/사진첩, 사진 줄이기(긴 변 1568px), 보관
│  ├─ pipeline.ts           저장 → 인식 대기열 → 결과 저장
│  ├─ recognize.ts          인식 서버 호출
│  ├─ db.ts                 SQLite 저장소
│  ├─ contacts.ts           폰 연락처 저장 (expo-contacts의 새 Contact API)
│  └─ names.ts              이름을 성/이름으로 나누기
└─ supabase/functions/scan-card/   인식 서버 (Deno, Supabase Edge Function)
   ├─ extract.ts            Claude 호출 · 프롬프트 · 응답 형식(JSON 스키마)
   ├─ handler.ts            요청 검사 · 오류 응답
   └─ handler_test.ts       가짜 API로 도는 테스트
```

Anthropic API 키는 앱에 넣지 않아요. 앱은 인식 서버만 부르고, 서버가 키를 갖고 Claude를 불러요.

## 1. 인식 서버 준비

키 두 개가 필요해요.

- `ANTHROPIC_API_KEY`: https://console.anthropic.com 에서 만들어요.
- `APP_SHARED_SECRET`: 앱과 서버가 함께 쓰는 임의 문자열이에요. `openssl rand -hex 24` 같은 명령으로 만들어요.

### Supabase에 배포 (추천)

```bash
cd namecard
npx supabase login
npx supabase secrets set --project-ref <프로젝트-ref> \
  ANTHROPIC_API_KEY=sk-ant-... APP_SHARED_SECRET=<임의 문자열>
npx supabase functions deploy scan-card --project-ref <프로젝트-ref> --no-verify-jwt
```

주소는 `https://<프로젝트-ref>.supabase.co/functions/v1/scan-card` 가 돼요.
`--no-verify-jwt` 를 쓰는 대신 함수가 `x-app-key` 헤더를 직접 확인해요.

### PC에서 띄우기 (개발용)

[Deno](https://deno.com)가 필요해요.

```bash
cd namecard/supabase/functions/scan-card
cp .env.example .env        # 값 채우기
deno task dev               # http://0.0.0.0:8000
```

폰과 PC가 같은 와이파이에 있으면 앱에서 `http://<PC 내부 IP>:8000` 으로 부를 수 있어요. 암호화되지 않은 http라서 개발 빌드에서만 쓰세요.

## 2. 앱 실행

```bash
cd namecard
npm install
cp .env.example .env        # 인식 서버 주소와 APP_SHARED_SECRET 값 채우기
```

문서 스캐너와 Android 연락처 쓰기는 Expo Go에 없어서 **개발 빌드**가 필요해요.

- **Mac 없이 (EAS 클라우드 빌드)**: `npx eas-cli@latest login` 후 `npx eas-cli@latest build --profile development --platform android` (또는 `ios`). 만들어진 앱을 폰에 깔고 `npx expo start` 로 연결해요. iPhone은 Apple 개발자 계정이 필요해요.
- **로컬 빌드**: Android Studio가 있으면 `npm run android`, Mac과 Xcode가 있으면 `npm run ios`.
- **Expo Go로 빠르게 보기**: `npx expo start` 후 Expo Go로 열어도 목록·인식·수정 화면은 돌아가요. 스캐너 대신 기본 카메라가 뜨고, Android에서는 연락처 저장이 안 돼요.

`.env` 를 바꾸면 `npx expo start -c` 로 다시 띄워야 반영돼요.

## 3. 확인

```bash
npm run typecheck           # 앱 타입 검사
npm run test:function       # 인식 서버 테스트 (Deno 필요, 실제 API는 부르지 않아요)
```

앱 없이 실제 명함 사진으로 인식 품질만 먼저 보고 싶으면 (`.env` 에 `ANTHROPIC_API_KEY` 필요, 5MB 이하 사진):

```bash
cd supabase/functions/scan-card
deno task try ~/Desktop/명함.jpg      # 뽑힌 항목을 JSON으로 보여 줘요
```

## 모델과 비용

기본 모델은 `claude-opus-5-5` 이고 `effort: low` 로 불러요. 사진 한 장은 대략 입력 2천 토큰, 출력 수백 토큰이라 **명함 한 장에 2센트(약 30원) 안팎**이에요.
더 싸게 쓰려면 서버 환경 변수 `CLAUDE_MODEL=claude-haiku-5-5` 로 바꾸면 수십 분의 1로 줄어요. 다만 한국어 명함에서 정확도가 얼마나 차이 나는지는 실제 명함으로 비교해 보는 게 좋아요.

Opus 계열 모델에는 Claude가 요청을 거절했을 때 다른 모델로 한 번 더 시도하는 서버 측 대체(`fallbacks: "default"`)를 켜 두었어요.

## 아직 없는 것 (다음 단계 후보)

- 로그인·클라우드 동기화 (지금은 폰 안에만 저장, 앱을 지우면 같이 지워져요)
- 명함 뒷면(양면) 묶기, 같은 사람 중복 합치기
- 연락처에 저장한 뒤 명함을 고쳐도 연락처는 그대로예요
- 엑셀·vCard 내보내기, 그룹·태그
- 앱 아이콘과 스토어 출시 준비 (번들 ID가 지금은 `com.example.namecard` 예요)
