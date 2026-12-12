---
id: status
kind: reference
title: { ko: 상태와 차례, en: Status and turns }
summary:
  ko: 여러 화면에 걸쳐 같은 뜻으로 쓰는 표시입니다. 상태는 색 점과 이름, 차례는 주황 수 · 점 하나의 모양이고, 처리 상태 태그는 무채색입니다.
  en: Marks that mean the same on every screen. Status is a colored dot with a name; a turn is one orange shape, a count or a dot; processing-state tags are neutral.
figure: [StatesTable, TurnFigure]
was: [principles/status-and-turns]
---
<!-- ko -->
- **상태** (어디서나 색 점) — 글자 기호가 아니라 색 점과 짧은 이름입니다. 노트 · 종결 조건이 있는 지시 · 프로젝트가 같은 색을 씁니다: 파랑 진행, 주황 멈춤, 회색 고리 폐기, 청록 해결(프로젝트는 완료).
- **차례** (어디서나 주황 수 · 점) — 지금 누가 볼 일인지. 판단 대기 · 확인 필요처럼 사용자가 볼 것은 어디서나 주황 수(알약)나 주황 점 하나의 모양이고, 에이전트를 기다리는 것은 무채색입니다. 알림 종의 수는 답할 것의 수로, 레일의 주황 수에 자동 업데이트 막힘 알림 같은 줄이 더해집니다.
  - **처리 상태 태그는 무채색**(11/29): 피드백의 동의 · 확인 필요, 소개의 「확인 전」 같은 태그는 바탕 없는 회색 태그이고, 사용자 차례이면 태그 앞에 주황 점이 붙습니다. 확인만 남은 것(소개의 확인 전)은 옅은 점과 머리줄의 옅은 합으로 보입니다.
  - **목록에서는 순서로**(11/28 · 11/29): 차례로 묶음을 나누지 않고, 사용자가 답할 것이 맨 위, 다음 고정한 것, 나머지, 접힌 완료 차례입니다. 에이전트가 처리 중인 것은 카드의 덧붙임 글(「에이전트 대기」)로만 알립니다. 에이전트 대화 목록만 상태 묶음을 둡니다.
- **연결됨** (상단바 서버 아이콘의 초록 점, 11/30) — 이 컴퓨터가 서버로 정한 다른 컴퓨터에 닿아 있음. 초록은 이 뜻에만 씁니다(뜻이 있는 색 일곱째). 닿는지 모르거나 다시 잇는 중이면 점이 없고, 닿지 않으면 아이콘 대신 「오프라인 사본」이 보입니다.
- **저장 위치** — 따로 저장하지 않습니다. 각 파일의 `status`와 기록 · 답에서 계산합니다.
- **자세히** — [기호와 의미](#/about/symbols) · [화면 기준](#/about/design)

<!-- en -->
- **Status** (Colored dots everywhere): a colored dot and a short name, not a text symbol. Notes, instructions with completion criteria and projects use the same colors: blue In progress, orange Blocked, gray ring Dropped, teal Solved (Done for projects).
- **Turn** (Orange counts and dots everywhere): whose move it is now. Anything the user needs to look at, such as Awaiting decision or Needs review, looks the same everywhere: an orange pill with a count or a single orange dot. Things waiting on an agent are neutral gray. The bell's count is the number of things to answer: the rail's orange counts plus rows such as the stuck automatic update notice.
  - **Processing-state tags are neutral** (11/29): tags such as Agree or Needs review in Feedback and "Not reviewed" in About are gray tags with no background, and an orange dot goes in front of the tag when it is the user's turn. Things that only wait for a look (About's not-reviewed sections) show as pale dots and a pale total in the header.
  - **In lists, by order** (11/28 · 11/29): turns do not split a list into groups; what the user needs to answer comes first, then pinned items, the rest, and done, folded. What an agent is handling is only a note on the card ("Waiting for agent"). Only the agent conversation list keeps status groups.
- **Connected** (green dot on the server icon in the top bar, 11/30): this computer reaches the other computer set as the server. Green is used only for this (the seventh meaningful color). While it is not known or reconnecting there is no dot; out of reach, "Offline copy" shows instead of the icon.
- **Where it is stored**: not stored on its own. It is computed from each file's `status` and from records and answers.
- **In detail**: [Symbols and meanings](#/about/symbols) · [Screen standards](#/about/design)
