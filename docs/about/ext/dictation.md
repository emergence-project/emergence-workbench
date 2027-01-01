---
id: dictation
card: extension
tier: optional
attaches: [layout/agents]
title: { ko: 받아쓰기, en: Dictation }
summary:
  ko: Mac에서 말하는 동안 자막을 보고 정지하면 커서 자리에 글을 넣습니다. 처음에는 꺼져 있습니다.
  en: See live captions on Mac and stop to insert text at the cursor. Off by default.
code:
  - packages/core/src/plugins/dictation/index.ts
  - apps/server/src/plugins/dictation/index.ts
  - apps/server/src/plugins/dictation/install.ts
  - apps/server/src/plugins/dictation/worker.ts
  - apps/web/src/plugins/dictation/index.tsx
  - apps/web/src/plugins/dictation/record.ts
---
<!-- ko -->
### 목적
- Mac에서 설정의 받아쓰기를 열어 「설치하고 켜기」를 누릅니다. Mac 개발자 명령줄 도구와 2.3 GB의 여유 공간이 필요합니다. GitHub에서 whisper.cpp를, Hugging Face에서 Whisper large-v3-turbo를 받습니다(합계 약 1.7 GB). 기존 모델이 일치하면 재사용합니다. 설치 중에는 취소할 수 있습니다.
### 결정
- 입력할 자리를 클릭하고 마이크를 눌러 권한을 허용합니다. 보조 앱이나 키체인 연결은 필요 없습니다. 소리는 이 Mac의 메모리에서 처리합니다.
- 침묵이나 녹음 시간으로 끝나지 않습니다. 네모를 누르거나 탭을 가리면 정지합니다. 들어간 글과 교정 후보를 확인한 다음 직접 보냅니다. ×로 취소하면 원래 글이 남습니다.
### 끄면 달라지는 것
- 스위치를 끄면 마이크와 인식 기능이 사라집니다. 설치 파일은 남아 다시 켤 수 있습니다.
<!-- en -->
### Purpose
- Choose Dictation in Settings on your Mac, then Install and enable. Allow 2.3 GB free and have Mac Command Line Tools installed. Workbench downloads whisper.cpp from GitHub and Whisper large-v3-turbo from Hugging Face (about 1.7 GB total). An existing matching model is reused. You can cancel installation.
### Decisions
- Click the insertion point, press the microphone and allow microphone access. Audio stays in memory on this Mac. No helper app or Keychain pairing is required.
- Silence and elapsed time do not end recording. Press the square or hide the tab to stop. Review the text and corrections before sending it yourself. Cancel with × to keep the original.
### When off
- The microphone disappears and transcription is unavailable. Installed files remain for next time.
