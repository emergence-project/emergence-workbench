---
id: this-conversation
title: { ko: 이 대화 칸, en: This conversation view }
summary:
  ko: 에이전트 화면 오른쪽 사이드바 「이 대화」(ⓘ). 기본정보 · 참가와 권한 · 사용 중인 파일 · 하위 에이전트 · 모델 · 컨텍스트 차례이고, PR · 작업 폴더 옆 작은 단추가 GitHub · Finder · 터미널로 엽니다.
  en: '"This conversation" (ⓘ) in the right sidebar of the agent screen: basics, members and permissions, claimed files, subagents, then model and context. Small buttons next to the PR and the work folder open them on GitHub, in Finder or in Terminal.'
code:
  - apps/web/src/AgentChatInfo.tsx
  - apps/server/src/routes/agentChatOutside.ts
---
<!-- ko -->
- 중요한 것부터 **기본정보**(종류 · 상태 · PR · 컴퓨터 · 계정 · 시작과 마지막 · 작업 폴더) · 참가와 권한(이 대화의 권한, 중앙은 방 사람과 권한, 토론은 토론 설정) · 사용 중인 파일 · 하위 에이전트 · **모델 · 컨텍스트**(막대와 쓴 양 / 한도 · %, 80%를 넘으면 /compact를 권함 · 모델 · 사용 토큰과 API 가격 · 일한 시간) 차례입니다(11/30). 좁은 패널에서는 대화 머리의 ⓘ가 기본정보를 펼칩니다.
- **값 옆 바깥 단추**(11/30 안 A): PR 번호를 누르거나 그 옆 상자 밖 화살표(「GitHub에서 열기」)를 누르면 브라우저에서 PR이 열립니다. 작업 폴더 옆에는 열린 폴더(「Finder에서 보기」, 그 폴더를 Finder에서 고른 채로)와 `>_`(「터미널에서 이어 하기」)가 있습니다. 터미널에서 이어 하기는 맥 터미널 앱을 새 창으로 열어 그 폴더로 가서, 그 대화의 Claude Code 세션을 `claude --resume <세션>`으로 잇습니다(더한 Claude 계정의 대화면 그 계정 폴더로). 값이 있는 단추만 보입니다.
  - Finder · 터미널 단추는 이 컴퓨터에서 연 화면, 이 컴퓨터의 대화에만 있습니다(폰 · 다른 기기의 화면, 다른 컴퓨터의 대화에는 없음). 터미널은 맥에서만, Claude 대화만, 첫 차례가 끝나 세션이 생긴 뒤에, 대화가 일하는 중이 아닐 때 됩니다. 안 되면 까닭이 알림으로 뜹니다.
### 지킬 것
- 상자 밖 화살표는 앱을 떠날 때만 씁니다(디자인 기준 4절 「앱 밖으로」). Finder · 터미널을 띄우는 요청은 이 컴퓨터의 화면에서 온 것만 받고, 예제 · 시험에서는 띄우지 않습니다.
- 터미널에 칠 명령은 셸 따옴표로 감싸고, 글을 AppleScript에 끼워 넣지 않고 인자로 넘깁니다.
### 결정
- 2026-11-30 「이 대화」 기본정보의 바깥 단추는 값 옆 작은 아이콘(안 A): PR → GitHub, 작업 폴더 → Finder · 터미널에서 이어 하기.
<!-- en -->
- From the most important: **Basics** (kind · state · PR · computer · account · started and last · work folder) · members and permissions (this conversation's, Central's room, a debate's settings) · claimed files · subagents · **Model · context** (a bar with used / limit · %, suggesting /compact past 80% · model · tokens and API price · time worked) (11/30). In a narrow panel the ⓘ in the conversation header opens the basics.
- **Outside buttons next to values** (11/30 option A): the PR number, or the arrow-out-of-a-box next to it ("Open on GitHub"), opens the PR in the browser. Next to the work folder are an open folder ("Show in Finder", selecting that folder in Finder) and `>_` ("Continue in Terminal"). Continue in Terminal opens a new window of the Mac Terminal app in that folder and resumes the conversation's Claude Code session with `claude --resume <session>` (for a conversation on an added Claude account, with that account's folder). Only buttons whose value exists are shown.
  - The Finder and Terminal buttons appear only in a window opened on this computer, for a conversation on this computer (not on a phone or another device, not for another computer's conversation). Terminal works only on a Mac, only for Claude conversations, once the first turn has made a session, and not while the conversation is working. If it cannot, a notice says why.
### Keep
- The arrow-out-of-a-box is only for leaving the app (design guide §4 "Leave the app"). Requests that launch Finder or Terminal are accepted only from a window on this computer, and the sample and tests never launch them.
- The Terminal command is shell-quoted, and the text is passed to AppleScript as an argument, never spliced into the script.
### Decisions
- 2026-11-30 The outside buttons in "This conversation" basics are small icons next to the values (option A): PR → GitHub, work folder → Finder and Continue in Terminal.
