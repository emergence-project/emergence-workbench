---
area: [대화]
goal: 없음
summary: "Mac 받아쓰기의 녹음 시간 제한을 없애고 준실시간 자막을 유지한다. 보조 프로그램 개선과 앱 확장을 비교해 선택한다."
---
# 184 시간 제한 없이 받아쓰고 말하는 동안 자막을 본다

## 1. 목표

사용자가 정지를 누를 때까지 시간 제한 없이 말하고 준실시간 자막을 본다. 정지하면 말한 글이 커서 자리에 한 번 들어간다.

## 2. 배경

지금 받아쓰기는 Mac의 보조 프로그램 Workbench Dictation이 녹음하고 인식한다. 이 프로그램은 30초가 지나면 녹음을 폐기하므로, 길게 말하면 말한 것이 모두 사라진다. 앱은 그 전에 알리거나 정지하지 않는다.

## 3. 변경

- **PR 1.** 기존 Mac 보조 프로그램과 웹을 함께 고친다. 시간이나 말 사이의 침묵으로 끊지 않는다. 화면이 가려지면 마이크를 끄고 글을 넣는다. 녹음 · 인식 중에는 자동 새로고침을 미룬다.
- **PR 2.** 현행판을 기준으로 보조 프로그램 개선판과 앱 확장을 비교한다. 준실시간 자막은 두 후보 모두 필수다.
- 공개 시험 문장 20개를 한 번씩 읽어 같은 소리로 비교한다. 같은 소리를 쓸 수 없으면 두 번째 낭독은 따로 동의를 받는다. 원음은 Mac 메모리에서만 처리하고 지운다.
- whisper.cpp와 547 MiB 모델을 새로 받거나 Qwen3-ASR · SpeechAnalyzer까지 시험할 때는 각각 먼저 묻는다.
- 이번 범위는 PR 1 · 2다. 개선판을 계속 써도 된다. 확장 개발(PR 3 · 4)과 기존 연결 제거(PR 5)는 각각 별도 승인을 받는다.

## 4. 정할 것

- Q1. 답 기다림

## 5. 위험

- 긴 녹음에서 메모리가 계속 늘거나 구간 경계에서 말이 빠지거나 겹칠 수 있다. 짧게 나누어 처리하고 경계와 마지막 말을 확인한다.
- 구판과 섞어 쓰면 여전히 끊길 수 있다. 녹음 전에 호환 여부를 확인한다.
- 고위험 파일과 잠긴 글은 고치지 않는다.

## 6. 확인할 것

- 5분을 넘겨도 자막이 이어지고 직접 정지할 때 처음부터 끝까지 글이 들어오는지 확인한다(C3).
- 비교 결과를 읽고, 옮길지 정한다(C7).

## 7. 작업 계획

- PR 1: 기존 보조 프로그램과 웹에서 녹음 시간 제한 제거
- PR 2: 인식 방식 비교
- PR 3: 확장과 서버의 인식
- PR 4: 앱 안 녹음 화면
- PR 5: 보조 프로그램의 연결 없애기

차례대로 한다. PR 2의 시험 준비는 PR 1과 함께 하되 개선판 비교는 PR 1 뒤에 한다. PR 3은 사용자가 옮기기로 정하고 이 명세를 다시 승인한 뒤, PR 5는 사용자가 없애기로 정한 뒤에만 시작한다.

**PR 1. 기존 보조 프로그램과 웹을 함께 개선한다.** 별도 소스의 빌드 판과 웹 변경을 함께 기록한다. 설치 전 짝짓기와 되돌리기를 확인한다. 화면 문구가 달라지는 부분은 시안을 먼저 보인다.
- 보조 프로그램의 30초 폐기 타이머와 웹의 연결 후 65초 종료를 녹음 중에 적용하지 않는다. 27초 자동 정지도 두지 않는다. 연결 준비와 정지 뒤 응답 대기는 따로 관리한다. 보조 프로그램의 연결 후 60초 검사도 최종 인식을 끊지 않게 한다.
- 시작 전에 양쪽이 연속 녹음을 지원하는지 확인한다. 구판 조합은 녹음 전에 업데이트를 안내한다. 상태 조회는 녹음을 시작하지 않는다. 사용자의 시작 동작, 기존 짝짓기와 출처 검사, macOS 권한과 녹음 표시를 유지한다.
- 마이크는 한 번 연다. 31초가 차면 새 소리를 받지 않는 버퍼를 교체한다. 소리는 메모리에 짧은 구간만 두고 앞뒤를 조금 겹쳐 인식한다. 확정한 글과 수정 중인 자막을 나누고 겹친 말은 한 번만 남긴다. 처리한 원음은 즉시 지운다. 침묵은 구간을 나눌 때만 쓴다.
- 정지하면 즉시 마이크를 끄고 남은 구간까지 인식해 한 번만 넣는다. 오류나 처리 지연으로 더 받을 수 없으면 녹음을 멈추고 확정한 글과 미처리 구간이 있음을 알린다. 취소하거나 입력란이 바뀌면 늦게 온 글을 넣지 않는다. 종료 경로마다 남은 원음을 지운다.
- 녹음 중에 화면이 가려지면(`visibilitychange`) 버리지 않고 `stop()`을 부른다. 인식한 글은 화면이 가려진 채로도 넣는다. 녹음이 시작되기 전에 가려지면 지금처럼 그만둔다. 가려진 채로 녹음을 이어 가지는 않는다.
- 주소가 바뀌거나(`hashchange`) 쪽이 닫히면(`pagehide`) 지금처럼 버린다. 넣을 입력란이 사라지기 때문이다.
- 녹음하거나 인식하는 동안 저절로 다시 읽기를 미룬다. `apps/web/src/unsent.ts`의 `draftSource`에 「받아쓰는 중」을 한 번 등록하면 `AppUpdate.tsx`의 `holdsWork()`가 그대로 센다. `AppUpdate.tsx`는 고치지 않는다.
- 보조 프로그램의 확인 창과 웹 도움말, 대화 입력란 소개(한국어 · 영어)에서 시간 제한 안내를 빼고 직접 정지하는 방법을 적는다.

**PR 2. 인식 방식 비교.** 앱의 동작은 바꾸지 않는다. 시험 문장과 스크립트와 결과 글만 올린다.
- A는 현재 Mac 보조 프로그램, B는 같은 모델과 짝짓기를 쓰는 PR 1 개선판, C는 앱 확장 시험판이다. 먼저 같은 모델로 비교하고 C의 양자화 모델 차이는 따로 잰다. A는 짧은 발화의 기준으로만 쓰며 장시간 시험은 B와 C로 한다.
- 설치된 whisper.cpp와 모델을 우선 쓴다. 새 프로그램과 모델(large-v3-turbo-q5_0, 547 MiB)은 출처 · 라이선스 · 디스크 여유 · 설치 영향을 알리고 동의를 받은 뒤에만 받는다.
- 공개용으로 지은 5초 · 15초 · 25초 안팎의 문장 20개에 한국어 · 영어 · 한영 혼용 물리 용어 · 숫자와 단위를 고루 넣는다. 실제 연구 글은 쓰지 않는다.
- 사용자가 시작하고 정지한 짧은 발화를 하나씩 시험용 메모리에서 같은 속도로 각 인식기에 넣고 지운다. 소리 파일은 만들지 않는다. 같은 입력이 불가능하면 별도 동의를 받아 다시 읽고 발화 차이를 적는다. 실제 화면의 지연과 인식기만 잰 시간을 구분한다.
- 띄어쓰기를 뺀 글자 오류율(CER)을 원문 · 자동 처리 · 사용자 선택 뒤로 나눠 잰다. 용어와 수치 · 단위 보존, 한글 숫자, 첫 자막 지연과 갱신 간격, 정지부터 최종 글까지의 시간(첫 실행 · 이후), 최대 메모리와 체감을 기록한다.
- 용어를 앞글(prompt)로 주었을 때와 주지 않았을 때를 함께 잰다.
- 준실시간 자막이 없거나 시간 제한이 있으면 채택하지 않는다. 정확도와 용어 · 수치 · 단위 보존이 현행보다 나빠지지 않고 20초 발화 후 3초 안에 글이 나오는지 본다. 자막 지연과 장시간 안정성, 설치 · 업데이트 부담도 견준다. 확장의 이점이 확인되지 않으면 B를 유지한다.
- 필요하면 Qwen3-ASR 또는 Apple SpeechAnalyzer를 추가 후보로 제안하고 승인 후에만 시험한다. 수치와 공개 문장만 올린다. 사용자가 방식과 모델을 고른 뒤 명세를 고친다.

**PR 3. 확장과 서버의 인식(초안).** 화면은 설정 › 확장 기능의 줄과 상세뿐이다. 상세(모델 없음 · 받는 중 · 받음 · 프로그램 없음)는 시안을 먼저 보인다.
- 확장의 이름은 「받아쓰기」, id는 `dictation`, 단계는 「실험」이고 처음에는 꺼져 있다(`installedByDefault: false`). 등록하는 꼴은 기계 검증과 에이전트 제안을 따른다.
- PR 2에서 자막과 최종 인식을 모두 검증한 엔진을 쓴다. 정지한 뒤 한 번만 실행하는 방식은 제외한다.
- 한 번에 하나만 인식한다. 개별 구간 처리에만 응답 대기 한도를 두고, 요청이 끊기거나 앱이 꺼지면 프로세스도 끝낸다. 앱이 띄운 프로세스를 거두는 길은 `apps/server/src/childStop.ts`의 `ownChild`에 있다.
- 받기 · 지우기 · 인식은 사용자의 화면에서 온 요청만 받는다. 에이전트의 요청은 기계 검증의 `userOnly`처럼 거절한다.
- `whisper-cli`는 사용자가 Homebrew로 설치한다. 앱은 정해진 자리(`/opt/homebrew/bin` 등)에서 찾고, 없으면 설치 명령을 보인다. 앱이 스스로 설치하지 않는다.
- 모델은 사용자가 확장의 상세에서 「모델 받기」를 누를 때만 받는다. 받기 전에 크기와 받는 곳을 보인다. 주소의 판을 고정하고 해시를 확인한 뒤 제자리로 옮긴다. 본보기는 `apps/server/src/codexCli.ts`의 `installCodex`다. 앱의 설정 폴더 안에 두고, 연구 저장소와 동기화 폴더에는 두지 않는다. 지우기도 사용자가 누를 때만 하고, 받은 모델 파일만 지운다.
- 같은 Mac에서 짧은 PCM 구간마다 요청 크기를 제한한다. 전체 녹음 길이는 제한하지 않는다.
- 소리는 메모리에서만 처리한다. 성공 · 실패 · 취소 모두에서 지운다. 소리와 글은 로그와 오류 기록에 남기지 않는다.
- Q1이 「서버 Mac만 먼저」면 서버가 `apps/server/src/hostGuard.ts`의 `sameComputer()`로 다른 기기의 요청을 거절한다.

**PR 4. 앱 안 녹음 화면(초안).** 시안을 먼저 보이고, 사용자가 고른 뒤 만든다.
- 시안에 담을 것: 녹음 중(지난 시간과 준실시간 자막), 인식 중, 인식 실패와 「다시 인식」, 마이크 권한 없음, 모델 없음.
- `getUserMedia`와 `AudioWorklet`으로 16 kHz · 한 채널 PCM을 짧게 나누어 처리한다. PR 1과 같은 자막 · 정지 · 취소 · 오류 규칙을 쓴다. 미처리 구간이 메모리에 있을 때만 다시 인식할 수 있다.
- 녹음을 맡는 부분만 바꾼다. 커서 · 넣기 · 교정 후보(`useVoiceEditor`, `reviewedEdit`, `voiceChoices`)는 그대로 쓴다.
- 본체는 확장의 폴더를 직접 부르지 않는다. 화면의 등록부(`apps/web/src/plugins/index.tsx`)에 「입력란의 마이크」 자리를 하나 열고, 확장이 그 자리에 녹음 부분을 낸다. 새 자리도 시안과 함께 승인받고 디자인 기준의 「확장의 자리」에 적는다.
- 확장을 켜면 앱 안 방식을, 끄면 지금 방식을 쓴다. PR 5 전까지 돌아갈 길을 남긴다.
- 브라우저로 여는 앱을 먼저 맞춘다. 설치 파일로 까는 앱(Tauri 창)은 `desktop/src-tauri/Info.plist`에 마이크 사용 설명(`NSMicrophoneUsageDescription`)이 없어 마이크가 열리지 않을 수 있다(추정). 함께 맞출지는 다시 승인받을 때 정한다.
- 다른 기기를 지원할 때는 기기별 권한과 기기 내 처리 방법을 별도 승인받는다. 이번 범위에서 다른 기기로 원음을 보내지 않는다.

**PR 5. 보조 프로그램의 연결 없애기(초안).** `apps/web/src/voicePair.ts`와 ws 연결 코드, ＋ 메뉴의 켜기 · 끄기와 예시를 없앤다. 켜기는 설정 › 확장 기능 한 곳에만 남는다. 보조 프로그램 자체를 Mac에서 지우는 방법은 사용자에게 알리고, 앱이 지우지 않는다.

## 8. 완료 조건

PR 1
- C1. 27초 · 30초 · 31초 · 60초 · 65초 · 5분을 지나고 중간에 침묵이 있어도 녹음이 이어진다. 정지를 누르면 마이크를 한 번만 끄고 마지막 글까지 넣는다. (시험)
- C2. 시작 확인이 40초 걸리거나 최종 인식이 연결 60초를 지나도 글이 사라지지 않는다. 가려지면 정지해 넣고 자동 새로고침은 미룬다. 구판은 시작 전 안내한다. (시험)
- C3. 실제 Mac에서 5분을 넘겨도 자막이 이어지고 처음 · 구간 경계 · 마지막 말이 빠지거나 겹치지 않는다. (사용자 확인)
  - 해 보기: 대화 입력란에서 마이크를 누르고 5분 넘게 말한 뒤 직접 정지해 글을 확인한다 · 화면 #/agent
- C4. 지금의 동작이 그대로다: 커서 자리에 넣기, 정지해도 보내지 않기, 교정 후보와 원래 표기로 되돌리기, × · Esc로 취소하면 원래 글 그대로, 그사이 글이나 주소가 바뀌었으면 넣지 않기. (시험)
- C17. 긴 입력에서도 원음 버퍼와 처리 대기열에 상한이 있다. 실패하면 확정한 글을 보존한다. 종료 후 원음이 남지 않으며 짝짓기 · 권한 · 녹음 표시가 유지된다. (시험)

PR 2
- C5. 결과 글에 세 방식의 글자 오류율, 용어 · 수치 · 단위를 맞힌 수, 시간, 메모리, 첫 자막 지연과 갱신 간격과 재는 방법이 있고, 다른 사람이 다시 잴 수 있다. (시험: 스크립트를 다시 돌림)
- C6. 올린 파일에 소리, 인식 결과의 원문, 실제 연구의 이름이 없다. (시험: 바뀐 파일 목록)
- C7. 사용자가 결과를 보고 옮길지 정했고, 이 명세가 그 결과로 고쳐졌다. (사용자 확인)

PR 3부터 (다시 승인받을 때 확정한다)
- C8. 새 설치에서 확장은 꺼져 있다. 켜고 「모델 받기」를 누르기 전에는 아무것도 내려받지 않는다. 해시가 다르면 쓰지 않는다. (시험)
- C9. 인식이 끝나거나 실패하거나 취소되면 소리 파일과 프로세스가 남지 않는다. 로그와 오류 기록에 소리와 글이 없다. (시험)
- C10. 확장을 끄면 API가 404이고 마이크는 지금 방식으로 돌아간다. 받은 모델은 남는다. (시험)
- C11. Q1에서 정한 기기에서만 인식 요청을 받는다. (시험)
- C12. C4의 동작이 앱 안 방식에서도 그대로다. (시험)
- C13. 확장도 C1 · C2의 시간 경계와 C17의 자원 관리 조건을 지킨다. 자막이 이어지고 정지하면 남은 글까지 넣는다. (시험)
- C14. 화면이 승인받은 시안과 같다. 밝은 화면과 어두운 화면, 좁은 화면에서 넘치지 않는다. (그림)
- C15. 사용자가 보조 프로그램을 끄고 확장만으로 받아쓴다. (사용자 확인)
  - 해 보기: 확장을 켜고 대화 입력란에서 5분 넘게 말하며 자막을 확인하고 직접 정지한다 · 화면 #/settings/features/dictation
- C16. 보조 프로그램에 연결하는 코드와 켜는 메뉴가 없고, 소개도 새 방식만 적는다. (시험)

## 9. 하지 않을 것

- 녹음 시간에 상한을 두거나 정지 뒤에만 글을 보여 주는 일.
- 소리를 외부 인식 서비스로 보내는 일. 브라우저의 기본 음성 인식도 쓰지 않는다.
- 인식한 글을 저절로 보내거나 저절로 교정하는 일.
- 정지한 뒤 녹음을 저절로 다시 시작하는 일.
- 소리를 보관하거나, 여러 사람의 말을 가르거나, 녹음 파일을 올려 글로 바꾸는 일.
- 이름 · 찾기 같은 한 줄 칸과 코드 · 설정 칸에 마이크를 더하는 일.
- 새 npm 패키지를 더하는 일. 꼭 필요하면 사용자에게 먼저 묻는다.

## 10. 건드릴 영역

- PR 1: `apps/web/src/VoiceInput.tsx`, `scripts/shots/feedback-voice.mjs`, `docs/about/agents/chat-input.md`. 시험하기 쉽게 시간 계산을 나누면 `apps/web/src/dictation.ts`와 `apps/web/src/dictation.test.ts`
- PR 1 별도 Mac 보조 프로그램(이 저장소 밖): `native/Review.swift`, `native/companion/main.swift`, `native/Engine.swift`와 해당 시험. 웹 PR에 개인 경로나 서명 자료를 넣지 않는다.
- PR 2: `scripts/dictation-trial.mjs`(새 파일), `.agents/notes/dictation-trial.md`(새 파일), `.agents/specs/184-dictation-extension.md`
- PR 3의 형식: `packages/core/src/plugins/dictation/index.ts`(새 파일), `packages/core/src/contract/dictation.ts`(새 파일)
- PR 3의 서버: `apps/server/src/plugins/dictation/index.ts`, `apps/server/src/plugins/dictation/transcribe.ts`, `apps/server/src/plugins/dictation/model.ts`, `apps/server/src/plugins/dictation/dictation.test.ts`(모두 새 파일), `apps/server/src/plugins/index.ts`, `apps/server/src/plugins.test.ts`(확장의 목록을 확인하는 시험)
- PR 3의 화면: `apps/web/src/plugins/dictation/index.tsx`, `apps/web/src/plugins/dictation/DictationSettings.tsx`(새 파일), `apps/web/src/plugins/index.tsx`, `apps/web/src/FeatureSettings.tsx`, `apps/web/src/uiNames.en.json`
- PR 3의 소개: `docs/about/ext/dictation.md`(새 파일), `docs/about/ext/core-and-extensions.md`, `docs/about/settings/plugins.md`, `docs/about/index.yaml`
- PR 4: `apps/web/src/plugins/dictation/Recorder.tsx`(새 파일), `apps/web/src/VoiceInput.tsx`, `apps/web/src/voiceInput.css`, `apps/web/src/plugins/index.tsx`, `packages/core/src/plugins/manifest.ts`, `.agents/design/design-system.md`, `docs/about/agents/chat-input.md`, `docs/about/feedback/leaving-feedback.md`, `docs/about/design/parts.md`, `scripts/shots/feedback-voice.mjs`
- PR 5: `apps/web/src/VoiceInput.tsx`, `apps/web/src/voicePair.ts`, `apps/web/src/voicePair.test.ts`, `apps/web/src/dictation.ts`, `apps/web/src/ChatComposer.tsx`, `apps/web/src/composerMic.test.tsx`, `docs/about/agents/chat-input.md`
- PR마다 고친 소개 절의 조각 `apps/web/src/about/prs/`
- 고위험: 없음

저장 정리(`storageUnits.ts` 등), 앱 열쇠(`appKey.ts`), 격리, CI와 검사 스크립트는 고위험이라 건드리지 않는다. 모델의 크기는 저장 정리 화면이 아니라 확장의 상세에 보인다. 고위험 파일을 고쳐야만 되면 멈추고 묻는다.

## 11. 참고

### 앱 밖 에이전트가 지킬 것

- 시작할 때 `AGENTS.md`, `.agents/rules/`, 이 명세를 읽고 `pnpm agent:dev-status 184`로 겹치는 일을 본다. 「승인」 칸에 승인한 날짜가 없으면 시작하지 않는다.
- 최신 `origin/main`에서 `codex/184-…` 새 브랜치를 만들고, 빈 커밋으로 초안 PR을 먼저 연다. PR 하나에 단위 하나만 담는다. 설명에 `명세: .agents/specs/184-dictation-extension.md · PR 1`처럼 한 줄을 적고, 칸은 `.agents/forms/pull-request.md`를 따른다.
- 파일을 고치기 전에 `pnpm agent:about <파일>`로 소개 절을 읽는다. 동작이 바뀌면 소개를 같은 PR에서 고친다.
- 화면이 바뀌면 만들기 전에 시안을 사용자에게 보이고 답을 기다린다. 화면의 말과 부품은 스킬 `rw-guide-consistency`와 `.agents/design/design-system.md`를 따른다.
- 올리기 전에 `pnpm type-check`와 `pnpm test`를 돌린다. 화면을 바꿨으면 `pnpm shots`도 돌리고 그림을 본다. 받아쓰기의 브라우저 시험은 `scripts/shots/feedback-voice.mjs`다. 이 시험은 보조 프로그램의 연결을 흉내 내므로 실제 마이크가 필요 없다.
- **스스로 합치지 않는다.** 자동 합치기도 켜지 않는다. CI가 통과하면 초안을 풀고 사용자에게 알린다. 승인과 「확인함」은 사용자만 적는다.
- 저장소는 공개다. 실제 연구 이름, 사람 이름, 이메일, 이 컴퓨터의 경로, 사용자의 말 원문을 코드 · 커밋 · PR에 적지 않는다. 사용자에게 물은 것은 자기 대화에서 묻고, 명세에는 정한 결과만 적는다.
- 사용자가 쓰고 있는 앱을 멈추거나 다시 켜지 않는다. 확인은 예제 모드(`pnpm dev`)에서 한다. 마이크는 지금 `http://127.0.0.1:5174`에서만 보이므로, 실제 녹음은 합친 뒤 사용자가 확인한다.

### 지금 코드에서 확인한 것 (main `09c235fa`)

- `apps/web/src/VoiceInput.tsx`는 `ws://127.0.0.1:51749`에 프로토콜 `workbench-dictation-v1`로 연결한다. 받는 신호는 `ready` · `loading` · `recording` · `final` · `review` · `error` · `cancel`이고, 앱이 보내는 것은 시작 · 짝짓기 · `example` · `stop`이다.
- 별도 Mac 소스의 `native/Review.swift`는 실제 녹음이 시작된 뒤 30초에 `discard()`로 원음을 지운다. `native/companion/main.swift`는 결과가 비면 오류를 보낸다. 연결 60초 뒤 녹음 중이면 유지하지만 최종 인식 중이면 닫힐 수 있다.
- `native/Engine.swift`는 표본을 처음 31초까지만 쌓는다. 폐기 타이머만 지우면 이후 발화가 빠진다.
- 기존 엔진은 whisper.cpp 다국어 large-v3-turbo다. 인식기가 비어 있으면 0.85초마다 자막 인식을 시도한다. 이 간격이 실제 표시 지연을 뜻하지 않는다.
- Mac 시범판 실제 발화 3건의 평균은 첫 자막 1.44초, 정지 후 최종 글 1.01초였다. 정규화한 CER은 원문 27.4%, 자동 처리 뒤 3.6%, 후보 선택 뒤 1.2%였다. 운영판에서는 첫 허용 뒤 두 번째 발화가 추가 확인 없이 시작되는 것을 확인했다. 운영판 속도와 긴 발화 성능은 따로 재야 한다.
- 녹음은 ×, Esc, `visibilitychange`(가려짐), `hashchange`, `pagehide`, 연결 끊김, 연결부터 65초에서 버려진다.
- `AppUpdate.tsx`의 `holdsWork()`는 저장하지 않은 고침(`anyPending`)과 보내지 않은 글(`anyUnsent`)만 본다. 녹음은 세지 않는다. 그래서 입력란이 비어 있으면 녹음 중에도 화면을 다시 읽을 수 있다. 서버가 새 버전으로 다시 켜진 것을 알게 된 때는 바로, 화면만 바뀐 새 버전은 마지막 입력에서 1분이 지난 때다. 코드를 읽어 확인했고, 실제로 일으켜 보지는 않았다.
- 켜기는 브라우저 저장소의 `rw-local-voice`(`apps/web/src/dictation.ts`)와 대화 입력란의 ＋ 메뉴에 있다. 설정 › 확장 기능에는 없다.
- 짝짓기(`voicePair.ts`)는 안전한 주소에서만 되는 `crypto.subtle`을 `http://127.0.0.1:5174`에서 이미 쓴다. 같은 조건인 `getUserMedia`도 이 주소에서 될 것으로 본다(추정, PR 4에서 확인).
- 폰은 `tailscale serve`의 https 주소로 연다. 안전한 주소라 마이크를 쓸 조건은 맞는다. 실제로는 확인하지 않았다.
- 서버의 기본 로그는 꺼져 있다(`apps/server/src/app.ts`의 `logger: false`). 500 오류만 주소와 오류 글을 적으므로, 인식한 글을 주소나 오류 글에 넣지 않는다.
- 앱의 쪽에는 마이크를 막는 머리(`Permissions-Policy`, CSP)가 없다.

### 비교한 방식

| 방식 | 한국어 · 용어 | 라이선스 | 크기 · 메모리 | 판단 |
|---|---|---|---|---|
| 기존 Mac 보조 프로그램 개선 | 현재 다국어 모델과 교정 후보 재사용 | whisper.cpp와 Whisper는 MIT | 모델 약 1.51 GiB. 장시간 메모리 미측정 | 자막 · 짝짓기 재사용. 별도 설치와 업데이트 필요 |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) + [Whisper large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo) | 한국어 됨. 용어를 앞글(prompt)로 줄 수 있음 | 둘 다 MIT | `q5_0` [547 MiB](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md). `q5_0`의 메모리는 미확인 | 확장 시험 후보. 파이썬 없이 명령 하나로 돌고 Apple Silicon의 GPU를 쓴다 |
| [Qwen3-ASR](https://huggingface.co/Qwen/Qwen3-ASR-1.7B) 0.6B · 1.7B | 한국어 됨. 용어를 주는 공식 방법은 모델 쪽에 없음 | Apache-2.0 | 0.6B · 1.7B. 1.7B는 한 Mac 시험에서 최대 2.43 GiB | 다음 후보. 공식 실행은 파이썬과 CUDA의 예이고, Mac에서는 다른 사람이 옮긴 [MLX 판](https://github.com/moona3k/mlx-qwen3-asr/)을 써야 한다 |
| Apple [SpeechAnalyzer](https://developer.apple.com/documentation/speech/speechanalyzer) | [소개 글](https://blog.addpipe.com/apple-speechanalyzer-api/)은 한국어가 된다고 적음. [DictationTranscriber](https://developer.apple.com/documentation/speech/dictationtranscriber)는 용어 목록을 받음 | macOS에 든 기능 | 모델을 macOS가 맡음. 메모리 미확인 | 다음 후보. macOS 26부터이고, 브라우저에서 부를 수 없어 Swift 프로그램을 따로 만들고 배포해야 한다 |
| [SenseVoice Small](https://github.com/FunAudioLLM/SenseVoice) | 한국어 됨 | 코드는 MIT, 모델은 따로 정한 라이선스 | 양자화 약 241 MB | 고르지 않음. 가볍지만 아래 시험에서 한국어 오류가 가장 많다 |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | 고르는 모델에 따름 | Apache-2.0 | 모델에 따름 | 고르지 않음. Node.js에서 되지만 새 패키지가 필요하다 |
| 브라우저의 [SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) | 브라우저에 따름 | 해당 없음 | 없음 | 쓰지 않음. 기본으로 소리를 웹 서비스에 보낸다 |

- 한국어 글자 오류율(낮을수록 좋다). 모두 다른 사람이 FLEURS의 읽는 글로 잰 작은 시험이고, 물리 용어와 단위의 결과는 찾지 못했다.
  - [Mac 시험](https://whispernotes.app/blog/qwen3-asr-vs-whisper)(약 150문장, 2026-08): turbo 4.25%, Qwen3-ASR 1.7B 3.54%, SenseVoice Small 7.85%. 앞의 둘은 오차 범위 안이라고 적었다. 최대 메모리는 turbo 1.87 GiB(양자화 여부는 확인하지 못함), Qwen3-ASR 1.7B 2.43 GiB다.
  - [CPU 시험](https://github.com/zkaelxz/U00/pull/740)(60문장, 2026-10): turbo 4.60%, large-v3 4.08%, Qwen3-ASR 1.7B 3.34%. turbo의 글자 오류 124개 가운데 약 105개가 숫자나 영어가 든 문장에서 나왔다. 숫자와 단위를 PR 2에서 따로 세는 까닭이다.
- 모델의 표에 적힌 `large-v3-turbo-q5_0`의 SHA-1은 `e050f7970618a659205450ad97eb95a18d69c9ee`다. 받을 때 이 값과 맞춘다.
- [Homebrew의 whisper.cpp](https://formulae.brew.sh/formula/whisper.cpp)는 1.9.6이고 MIT다. `whisper-cli`가 들어 있다. `whisper-server`는 쪽의 글과 설치 스크립트가 서로 달라, 들어 있는지 확인하지 못했다.

### 고르지 않은 안

- 30초마다 정지하고 저절로 다시 녹음하기. 이어지는 자리에서 말이 잘리고, 사용자가 모르는 사이에 녹음이 이어질 수 있다.
- 인식 서버를 늘 띄워 두기. 빠르지만 쉬는 동안에도 메모리를 쓰고, 열쇠 없는 포트가 이 컴퓨터에 하나 더 열린다.
- 앱에 인식 프로그램과 모델을 함께 넣기. 쓰지 않는 사람의 앱도 커진다.

### 확인하지 못한 것

- 처음에 보조 프로그램을 앱에서 나눈 까닭과 개선판의 장시간 메모리 사용량.
- `whisper-cli`가 소리를 파일 없이 받을 수 있는지, 앞글을 주는 옵션의 이름. PR 2에서 `whisper-cli --help`로 본다.
- `large-v3-turbo-q5_0`의 메모리와 모델을 여는 시간. PR 2에서 잰다.
- Whisper가 조용한 녹음에서 없는 말을 적는지. PR 2에서 조용한 녹음 하나를 더해 본다.

다시 볼 때: PR 2의 결과가 나왔을 때.

## 12. 승인

2027-01-01, 사용자: 「PR 1과 PR 2 모두 승인」. 대화에서 선택한 범위는 시간 제한 제거와 세 방식 비교다. 글 `d2615dda673c` · 칸 `d3f4d3d41ace`

견줌: 2026-12-31 · 389bf1fd2fa928f3de2e361ac6379746e527a413 · 글 `170006189d2e87` · 빠짐 — PR 2에서 사용자가 whisper.cpp와 547 MiB 모델을 받고 시험 문장 스무 개를 두 번 녹음해야 한다는 것과, 비교 대상이 Qwen3-ASR · SpeechAnalyzer까지 늘 수 있다는 것이 「승인할 내용」에 없음
