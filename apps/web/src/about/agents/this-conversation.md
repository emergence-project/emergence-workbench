---
id: this-conversation
title: { ko: 이 대화 칸, en: This conversation view }
summary:
  ko: 에이전트 화면 오른쪽 사이드바 「이 대화」(ⓘ). 기본정보 · 참가와 권한 · 사용 중인 파일 · 하위 에이전트 · 모델 · 컨텍스트 차례이고, PR · 작업 폴더 옆 작은 단추가 GitHub · Finder · 터미널로 엽니다. 중앙은 모델 · 컨텍스트에서 요약을 넘겨 새로 시작합니다.
  en: '"This conversation" (ⓘ) in the right sidebar of the agent screen: basics, members and permissions, claimed files, subagents, then model and context. Small buttons next to the PR and the work folder open them on GitHub, in Finder or in Terminal. Central starts fresh from model and context, carrying a summary over.'
code:
  - apps/web/src/AgentChatInfo.tsx
  - apps/web/src/ConsoleSpend.tsx
  - apps/server/src/routes/agentChatOutside.ts
  - apps/web/src/CentralFresh.tsx
  - apps/web/src/centralLong.ts
  - apps/server/src/centralFresh.ts
---
<!-- ko -->
- 중요한 것부터 **기본정보**(종류 · 상태 · PR · 컴퓨터 · 계정 · 시작과 마지막 · 작업 폴더) · 참가와 권한(이 대화의 권한, 중앙은 방 사람과 권한, 토론은 토론 설정) · 사용 중인 파일 · 하위 에이전트 · **모델 · 컨텍스트**(아래) 차례입니다(11/30). 좁은 패널에서는 대화 머리의 ⓘ가 기본정보를 펼칩니다.
- **값 옆 바깥 단추**(11/30 안 A): PR 번호를 누르거나 그 옆 상자 밖 화살표(「GitHub에서 열기」)를 누르면 브라우저에서 PR이 열립니다. 작업 폴더 옆에는 열린 폴더(「Finder에서 보기」, 그 폴더를 Finder에서 고른 채로)와 `>_`(「터미널에서 이어 하기」)가 있습니다. 터미널에서 이어 하기는 맥 터미널 앱을 새 창으로 열어 그 폴더로 가서, 그 대화의 Claude Code 세션을 `claude --resume <세션>`으로 잇습니다(더한 Claude 계정의 대화면 그 계정 폴더로). 값이 있는 단추만 보입니다.
  - Finder · 터미널 단추는 이 컴퓨터에서 연 화면, 이 컴퓨터의 대화에만 있습니다(폰 · 다른 기기의 화면, 다른 컴퓨터의 대화에는 없음). 터미널은 맥에서만, Claude 대화만, 첫 차례가 끝나 세션이 생긴 뒤에, 대화가 일하는 중이 아닐 때 됩니다. 안 되면 까닭이 알림으로 뜹니다.
- **모델 · 컨텍스트**(11/30): 모델, **지금** 쓴 양 / 요약하는 선(예: 142k / 167k · 85%), **요약 n번**(앞 내용을 자동 · /compact로 요약한 횟수와 마지막 시각, 대화에 남은 마지막 400줄 안에서 셉니다), 무채색 막대, 그 아래 사용 토큰과 API 가격 · 일한 시간입니다. 막대는 빨갛게 바뀌지 않고, 80%를 넘으면 /compact를 권하는 한 줄이 붙습니다.
- **중앙 새로 시작**(11/30): 중앙에만 막대 아래 「새로 시작」이 있습니다(⋯ 메뉴에는 두지 않음). 누르면 넘길 요약 창이 열리고, 앱이 가진 자료로 모은 초안(하위 대화의 상태 · PR · 보고, 의도 장부의 최근 결정, 사용자가 답할 것, 하던 일과 중앙의 마지막 글)을 고칠 수 있습니다. 「새로 시작」을 누르면 그 요약이 새 중앙 대화의 첫 말이 되고(같은 모델. 계정은 옛 중앙에서 직접 골랐을 때만 잇고 아니면 중앙의 계정을 따름(12/1), 안내와 메모를 다시 붙임), 하위 대화와 자리를 기다리는 앱 고치기는 새 중앙 아래로 옮겨 작업 현황이 그대로 이어집니다. 옛 중앙은 지우지 않고 보관함에 넣어, 에이전트 목록의 보관함에서 다시 엽니다. 중앙이 일하는 중이거나 답을 기다리면 단추가 흐립니다. 고친 요약이 있는데 창을 닫으면 버릴지 묻습니다.
- **길어졌어요 띠**(11/30): 중앙이 앞 내용을 2번 넘게 요약했거나 시작한 지 하루가 넘으면 중앙 입력란 위에 무채색 점과 「이 대화가 길어졌어요 · 요약 n번」, 「컨텍스트 보기 ›」(오른쪽 사이드바 「이 대화」를 열고 모델 · 컨텍스트로 내려감), ×가 있습니다. ×로 닫으면 그 대화에서는 다시 보이지 않습니다(이 브라우저가 기억).
- **콘솔 계정의 대화**(11/30): 기본정보의 계정 옆에 「API 사용량 청구」, 그 아래 **콘솔 지출** 줄에 설정 › 에이전트 › 계정과 같은 「이번 달 추정 $12.40 / $500」 막대와 「콘솔에서 보기」가 있습니다. 모델 · 컨텍스트의 비용은 「API 가격 약 $…」 대신 「API로 청구됨 · 약 $…」입니다. 비용은 차례마다 늘어난 만큼만 더합니다: 차례 끝의 비용은 에이전트를 연 뒤의 누적값이라, 예전에는 그대로 더해 몇 배로 부풀었습니다.
### 지킬 것
- 상자 밖 화살표는 앱을 떠날 때만 씁니다(디자인 기준 4절 「앱 밖으로」). Finder · 터미널을 띄우는 요청은 이 컴퓨터의 화면에서 온 것만 받고, 예제 · 시험에서는 띄우지 않습니다.
- 터미널에 칠 명령은 셸 따옴표로 감싸고, 글을 AppleScript에 끼워 넣지 않고 인자로 넘깁니다.
- 중앙 새로 시작은 옛 중앙을 지우지 않고 보관하며, 하위 대화를 새 중앙으로 옮겨 작업 현황을 끊지 않습니다. 컨텍스트 막대는 무채색입니다.
### 결정
- 2026-11-30 콘솔 계정(API 키 1단계, 사용자 선택 (라) 「콘솔 계정 로그인」): 계정 페이지(12/1부터 설정 › 에이전트 › 에이전트 계정과 기기관리)와 이 칸에 이번 달 추정 / 적은 월 한도 막대, 80%를 넘으면 계정 단추에 주황 점, 비용은 「API로 청구됨」.
- 2026-11-30 「이 대화」 기본정보의 바깥 단추는 값 옆 작은 아이콘(안 A): PR → GitHub, 작업 폴더 → Finder · 터미널에서 이어 하기.
- 2026-11-30 중앙 대화 새로 시작(피드백 10:38): 모델 · 컨텍스트에 요약 횟수와 「새로 시작」, 넘길 요약은 앱이 가진 자료로 모은 초안을 사용자가 고침, 옛 중앙은 보관, 길어지면 입력란 위 띠.
<!-- en -->
- From the most important: **Basics** (kind · state · PR · computer · account · started and last · work folder) · members and permissions (this conversation's, Central's room, a debate's settings) · claimed files · subagents · **Model · context** (below) (11/30). In a narrow panel the ⓘ in the conversation header opens the basics.
- **Outside buttons next to values** (11/30 option A): the PR number, or the arrow-out-of-a-box next to it ("Open on GitHub"), opens the PR in the browser. Next to the work folder are an open folder ("Show in Finder", selecting that folder in Finder) and `>_` ("Continue in Terminal"). Continue in Terminal opens a new window of the Mac Terminal app in that folder and resumes the conversation's Claude Code session with `claude --resume <session>` (for a conversation on an added Claude account, with that account's folder). Only buttons whose value exists are shown.
  - The Finder and Terminal buttons appear only in a window opened on this computer, for a conversation on this computer (not on a phone or another device, not for another computer's conversation). Terminal works only on a Mac, only for Claude conversations, once the first turn has made a session, and not while the conversation is working. If it cannot, a notice says why.
- **Model · context** (11/30): the model, **Now** used / the summarizing line (e.g. 142k / 167k · 85%), **Summarized n times** (how often earlier turns were summarized, automatically or by /compact, with the last time; counted within the last 400 lines a conversation keeps), a neutral bar, then tokens with the API price and time worked. The bar never turns red; past 80% a line suggests /compact.
- **Start central fresh** (11/30): only Central has "Start fresh" under the bar (not in a ⋯ menu). It opens a dialog with a draft of what to carry over, gathered from data the app already has (sub-conversations' state, PR and report, the latest intent-ledger decisions, what waits for you, work in progress and Central's last message), which you can edit. "Start fresh" makes that summary the first message of a new central conversation (same model; the account carries over only if it was picked in the old Central, otherwise Central's account applies (12/1); with the brief and memo attached again) and moves the sub-conversations and app fixes waiting for room under it, so Work status carries on. The old Central is archived, not deleted, and reopens from the agent list's archive. The button is dimmed while Central is working or waiting for an answer. Closing the dialog after editing asks whether to discard the edits.
- **Got long band** (11/30): once Central has summarized earlier turns 2 or more times or is over a day old, a band above its input box shows a neutral dot, "This conversation got long · summarized n times", "See context ›" (opens This conversation in the right sidebar at Model · context) and ×. Closed with ×, it does not come back for that conversation (this browser remembers).
- **Conversations on a Console account** (11/30): Basics shows "API usage billing" next to the account, and a **Console spend** line below it with the same "This month (est.) $12.40 / $500" bar as the account page and "Open in Console". Under Model · context the cost reads "billed to the API · about $…" instead of "about $… at API prices". The cost adds only what each turn added: the cost at the end of a turn is the running total since the agent opened, and it used to be summed as is, inflating it several times.
### Keep
- The arrow-out-of-a-box is only for leaving the app (design guide §4 "Leave the app"). Requests that launch Finder or Terminal are accepted only from a window on this computer, and the sample and tests never launch them.
- The Terminal command is shell-quoted, and the text is passed to AppleScript as an argument, never spliced into the script.
- Starting Central fresh archives the old Central rather than deleting it, and moves the sub-conversations to the new one so Work status is not cut. The context bar stays neutral.
### Decisions
- 2026-11-30 Console accounts (API key stage 1, the user chose option D "Console account sign-in"): an estimated-this-month / entered-monthly-limit bar on the account page and in this view, an orange dot on the account button above 80%, and the cost reads "billed to the API".
- 2026-11-30 The outside buttons in "This conversation" basics are small icons next to the values (option A): PR → GitHub, work folder → Finder and Continue in Terminal.
- 2026-11-30 Start central fresh (feedback 10:38): summary count and "Start fresh" in Model · context, a draft gathered from the app's data that the user edits, the old Central archived, and a band above the input once it gets long.
