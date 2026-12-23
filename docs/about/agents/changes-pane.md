---
id: changes-pane
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 작업 현황과 변경사항 패널, en: Work status and Changes panels }
goal:
  ko: 사용자는 대화 옆에서 그 대화가 진행 중인 것과 고친 곳을 보고, 고친 문단에 코멘트를 달아 에이전트에게 돌려보낸다.
  en: The user sees, next to a conversation, what it is working on and what it changed, and sends comments on changed paragraphs back to the agent.
summary:
  ko: 모든 대화의 오른쪽 사이드바는 같은 세 패널(이 대화 · 작업 현황 · 변경사항)이고, 패널 안의 내용만 대화 종류마다 다릅니다. 변경사항은 파일마다 접혀 있고, 펼친 파일의 고친 문단에 코멘트를 달아 한꺼번에 에이전트에게 보냅니다.
  en: Every conversation's right sidebar has the same three panels (This conversation, Work status, Changes); only their contents differ by kind of conversation. Changes are folded per file, and the user comments on changed paragraphs of an opened file and send the comments to the agent at once.
code:
  - apps/web/src/AgentChanges.tsx
  - apps/web/src/AgentSidePanes.tsx
  - apps/web/src/agentPaneTab.ts
  - apps/server/src/agentChanges.ts
  - apps/web/src/WorkAside.tsx
---
<!-- ko -->
- 노트를 고치면 대화에 한 줄(파일 · +n −n)이 남고, 그 대화의 「변경사항」 패널에 모입니다. 프로젝트 안의 대화에서는 노트 고침 줄의 「고친 곳 검토 ›」로 변경사항을 그 자리에 펼쳐 검토합니다.
- **같은 세 패널**(11/30): 모든 대화가 「이 대화」 · 「작업 현황」 · 「변경사항」 세 패널을 갖고, 패널 안만 대화 종류마다 다릅니다.
  - 작업 현황은 보통 대화가 내 차례(답할 카드) · 할 일 · 승인한 계획 · 관리하는 대화 · [백그라운드 일](#/about/agents/background-work), 중앙이 [내 차례와 관리하는 대화](#/about/agents/central-conversation), 토론이 단계와 판정입니다. 관리하는 대화는 그 대화가 연 대화이고, 프로젝트의 주 대화는 제가 연 대화를 여기서 봅니다(12/23). 없는 절은 숨깁니다.
  - 변경사항은 보통 대화가 고친 파일과 그 아래 다른 에이전트의 검토, 중앙이 하위 대화가 바꾼 것(PR · +n −n, 누르면 그 대화)이고, 토론에는 없습니다.
  - 중앙은 패널을 따로 기억하고, 처음에는 작업 현황입니다. 「이 대화」 패널은 [그 절](#/about/agents/this-conversation)에 적었습니다.
- **파일마다 접기**(11/24): 변경사항은 처음에 파일마다 한 줄(파일 · +n −n)로 접혀 있고, 누르면 그 파일만 펼쳐집니다. 파일이 하나여도 같고, 「모두 펼치기」로 한꺼번에 엽니다. 펼친 파일은 그 대화에서 기억하고, 대화 줄의 「변경사항 보기」는 그 파일을 펼쳐 둡니다. 코멘트를 단 파일은 접히지 않습니다.
- 펼친 파일은 고친 문단마다 − · +를 보이고, 문단을 눌러 코멘트를 달아 「에이전트에게 보내기」로 한꺼번에 보냅니다. 승인 · 되돌리기는 그 파일의 「수정 검토 ›」에서 합니다.
- 패널의 폭은 끌어서 바꾸고, 정한 폭은 다음에도 그대로입니다(11/19).
### 목적
- 대화를 따라 읽지 않고도 그 대화가 무엇을 하고 있고 무엇을 고쳤는지 봅니다.
### 의도
- 어느 대화를 열어도 패널의 자리와 이름이 같습니다. 고친 곳은 접힌 채 두었다가 볼 파일만 펼치고, 검토 의견은 문단에 달아 한 번에 돌려보냅니다.
### 종결 조건
- 사용자는 작업 현황과 변경사항 패널을 실제 연구에 쓴다.
- 사용자는 고친 문단에 코멘트를 달아 에이전트에게 한 번에 보낸다.
- 사용자는 중앙의 작업 현황에서 하위 대화의 진행을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 대화 종류마다 다른 패널이 낫다고 판단할 때.
### 지킬 것
- 모든 대화는 같은 세 패널을 씁니다. 대화 종류마다 패널을 더하지 않고, 패널 안의 내용만 바꿉니다.
- 승인 · 되돌리기는 수정 검토 한 곳에서 합니다. 변경사항 패널은 보고 코멘트를 보내는 곳입니다.
- 코멘트를 단 파일은 접지 않습니다.
### 결정
- **에이전트 창에 바뀐 곳 패널과 작업 상태 패널을 둔다.** (2026-10-21)
  - 출처: #232
- **기록의 대화 보기 · 고친 곳 검토를 페이지 이동 없이 오른쪽 사이드바에서 한다.** (2026-10-29)
  - 출처: #310
- **작업 상태 패널의 폭을 끌어 바꾼다.** (2026-11-19)
  - 출처: #478
- **변경사항은 파일마다 접어 두고 눌러서 펼친다.** (2026-11-24)
  - 까닭: 11/23 제안 「기본은 파일별로 접어 두자 · 일관되게」.
  - 출처: #673
- **모든 대화의 오른쪽 사이드바를 같은 세 패널(이 대화 · 작업 현황 · 변경사항)로 한다.** (2026-11-30)
  - 출처: #854
- **작업 현황을 내 차례와 관리하는 대화로 나누고, 관리하는 대화마다 요청 · 단계 · 지금을 보인다. 맡은 대화가 없는 피드백 질문은 피드백 화면에, 중앙이 맡기지 않은 대화의 비정상 종료는 대화 목록에만 둔다.** (2026-12-23)
  - 까닭: 피드백 「오른쪽 사이드바의 작업 현황이 제대로 작동하지 않는다 · 관리하는 에이전트의 소개와 진행 단계가 늘 최신이어야 한다」. 작업 현황은 그 대화에서 하는 일만 나타낸다.
  - 다시 볼 때: 사용자가 여기서 뺀 것(대화 없는 피드백 질문, 중앙이 맡기지 않은 대화의 비정상 종료)을 놓치면
  - 출처: 명세 127

<!-- en -->
- Editing a note leaves one line in the conversation (file · +n −n), and the edits gather in that conversation's Changes panel. In a conversation inside a project, "Review edits ›" on a note-edit line opens the changes in place for review.
- **The same three panels** (11/30): every conversation has This conversation, Work status and Changes; only the contents differ by kind of conversation.
  - Work status holds, for an ordinary conversation, Your turn (cards to answer), to-dos, the approved plan, managed conversations and [Background work](#/about/agents/background-work); for Central, [Your turn and Managed conversations](#/about/agents/central-conversation); for a debate, the steps and verdicts. Managed conversations are those this conversation opened, so a project's main conversation follows the ones it opened here (12/23). A section with nothing in it hides.
  - Changes holds, for an ordinary conversation, the edited files with reviews by other agents below; for Central, what its sub-conversations changed (PR · +n −n, click to open that conversation); a debate has none.
  - Central remembers its panel separately and starts on Work status. The This conversation panel is described in [its section](#/about/agents/this-conversation).
- **Folded per file** (11/24): Changes start folded to one line per file (file · +n −n), and clicking one opens only that file. The same holds with one file, and "Expand all" opens them together. Opened files are remembered per conversation, and "See changes" on a conversation line opens that file. A file with comments stays open.
- An opened file shows − and + per changed paragraph; click a paragraph to comment, and "Send to agent" sends all comments at once. Approve and revert happen in "Edit review ›" for that file.
- Drag to change the width of the panel; the width stays next time (11/19).
### Purpose
- See what a conversation is doing and what it changed without reading through it.
### Intent
- Whatever conversation the user opens, the panels have the same place and names. Edits stay folded until the user opens the file they want, and review comments go on paragraphs and return in one send.
### Done when
- The user actually uses the Work status and Changes panels in their research.
- The user comments on changed paragraphs and send them to the agent at once.
- The user follows sub-conversations' progress in Central's Work status.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that different panels for each kind of conversation are better.
### Keep
- Every conversation uses the same three panels. Kinds of conversation do not add panels; they change only the contents.
- Approve and revert happen in one place, edit review. The Changes panel is for seeing and sending comments.
- A file with comments is never folded.
### Decisions
- **The agent window has a changes panel and a work status panel.** (2026-10-21)
  - Source: #232
- **Opening a record's conversation and reviewing edits happen in the right sidebar without leaving the page.** (2026-10-29)
  - Source: #310
- **Drag to change the width of the work status panel.** (2026-11-19)
  - Source: #478
- **Changes are folded per file and open on click.** (2026-11-24)
  - Why: the 11/23 proposal "fold per file by default, consistently".
  - Source: #673
- **Every conversation's right sidebar has the same three panels (This conversation, Work status, Changes).** (2026-11-30)
  - Source: #854
- **Work status splits into Your turn and Managed conversations, and each managed conversation shows its request, stage and what it does now. Feedback questions without a conversation stay on the Feedback screen, and crashes of conversations Central did not hand off stay in the conversation list.** (2026-12-23)
  - Why: feedback "Work status in the right sidebar does not work properly; the introduction and stage of each managed agent must always be current". Work status shows only the work of that conversation.
  - Revisit when: the user misses what was taken out of it (feedback questions with no conversation, crashes of conversations Central did not hand off)
  - Source: spec 127
