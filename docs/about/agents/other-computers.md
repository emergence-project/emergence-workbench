---
id: other-computers
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 다른 컴퓨터의 대화, en: Conversations from your other computers }
goal:
  ko: 사용자는 다른 컴퓨터에서 돌린 대화를 이 컴퓨터에서 읽고, 필요하면 이 컴퓨터에서 이어 한다.
  en: The user reads conversations run on another computer on this computer, and continues them here when needed.
summary:
  ko: 맞추기가 대화 기록의 줄인 사본을 개인 저장소에 올려, 다른 컴퓨터의 대화가 컴퓨터마다 묶여 읽기만으로 보입니다. 「이 컴퓨터에서 이어 하기」는 같은 설정으로 이 컴퓨터에 새 대화를 열고 앞 줄을 옮깁니다. 서버로 정한 컴퓨터가 있으면 목록은 서버의 대화입니다.
  en: Sync puts a shortened copy of conversation records in the personal repository, so conversations from other computers show read-only, grouped per computer. "Continue on this computer" opens a new conversation here with the same settings and copies the earlier lines. With a computer set as the server, the list shows the server's conversations.
code:
  - apps/server/src/agentShare.ts
  - apps/web/src/AgentForeign.tsx
  - apps/web/src/ChatHere.tsx
  - apps/server/src/routes/chatPlace.ts
  - apps/server/src/freshFetch.ts
  - apps/server/src/zipReply.ts
---
<!-- ko -->
- **다른 컴퓨터의 대화**(11/20): 맞추기가 대화 기록을 개인 저장소에 올리므로, 맥미니에서 돌린 대화도 맥북 보관함에 「맥미니에서」처럼 컴퓨터마다 묶여 보입니다. 사용자의 지시 · 에이전트 글 · 물음 · 계획 · 시안 카드에 한 답 · 고친 파일 이름과, 10MB 이하인 붙인 그림 · 파일 · 댓글로 고른 영역의 그림을 올립니다. 도구를 쓴 기록과 고친 내용은 올리지 않습니다. 글의 열쇠 · 토큰 · 달력 주소는 가려서 올립니다([백업](#/about/settings/backup)). 이 컴퓨터에서는 읽기만 합니다. 그 프로젝트나 앱 저장소가 이 컴퓨터에 없어 이어 할 수 없는 대화에는 이어 하기 단추 대신 까닭이 보입니다(12/27).
  - 대화에 붙인 그림과 파일, 댓글로 고른 영역의 그림은 10MB 이하인 것만 함께 올립니다(2027-01-01). 붙인 그림은 다른 컴퓨터에서도 그림으로 보이고, 더 큰 것과 이 기능 전에 붙인 그림은 이름만 보입니다. 이 컴퓨터에서 이어 하면 그림과 파일도 새 대화로 가져옵니다. 그림과 파일 안에 든 비밀 값은 가리지 못합니다.
  - 긴 대화는 맨 위의 「이전 n개」를 눌러 앞부분까지 읽고, 대화의 글에서 찾기도 앞부분을 봅니다(2027-01-01).
  - 새 컴퓨터의 이름이 옛 컴퓨터와 같아도 옛 컴퓨터의 대화가 그 이름으로 묶여 보입니다(2027-01-01). 사용자가 지운 대화는 보이지 않습니다.
- **이 컴퓨터에서 이어 하기**: 같은 프로젝트 · 범위 · 설정으로 이 컴퓨터에 새 대화가 열리고 앞 줄이 옮겨집니다. 에이전트의 세션은 컴퓨터마다라 옮기지 않고, 첫 지시에 앞 대화를 붙여 넘깁니다. 그래서 에이전트는 앞에서 읽은 파일 내용은 기억하지 못하고 필요하면 다시 읽습니다. 그 프로젝트가 이 컴퓨터에 없으면 프로젝트를 받은 뒤에 이어 갑니다.
  - 작업 목록도 가져옵니다(2027-01-01). 제목 · 단계 · 차례 · 순위가 그대로이고, 중앙도 같습니다. 그 컴퓨터에서 맡았던 대화는 여기서 돌지 않으므로 잇지 않고, 어느 대화였는지 에이전트에게 알립니다.
- 다른 컴퓨터의 중앙 대화는 이 컴퓨터에 중앙이 이미 있으면 이어 오지 않습니다(중앙은 컴퓨터에 하나, 11/26). 그때는 이어 하기 대신 까닭과 「지금 중앙으로」가 보입니다(12/27).
- **서버를 쓰는 맥**: 서버로 정한 컴퓨터가 있으면 목록은 서버의 대화이고, 이 컴퓨터에서 돈 대화는 「이 컴퓨터」 태그로 함께 보입니다. 새 대화가 도는 곳은 새 대화에서 고릅니다(설정 › 여러 기기로 쓰기). 서버로 넘기는 요청과 기기 알림은 보낼 때마다 새 연결을 열어, 노트북이 잠든 동안 끊긴 연결에 걸리지 않습니다(12/28).
  - 서버는 대화 목록을 압축해 보내고, 보관한 대화는 처음에 한 번 뒤에서 따로 보냅니다. 그 뒤에는 보관함이 바뀌었을 때만 다시 보냅니다(12/31).
  - 중앙이 이 컴퓨터에서 도는데 서버를 다른 컴퓨터로 정했으면, 중앙은 이 컴퓨터의 하위 대화도 목록에서 보고 말을 보내고 허락에 답하고 닫습니다(12/30). 전에는 그 요청이 서버로 가서 「대화가 없음」이 됐습니다.
- **피드백 돕기**(11/23): 서버가 아닌 맥이 피드백 돕기를 켜 두면, 서버의 자리가 찼을 때 서버가 넘치는 피드백 대화를 그 컴퓨터에 맡겨 그 컴퓨터에서 돕니다.
### 목적
- 맥 여러 대에서 일해도 다른 컴퓨터에서 맡긴 일의 경과를 보고 이어 갑니다.
### 의도
- 다른 컴퓨터의 대화는 읽기만 하고, 이어 하려면 이 컴퓨터에 새 대화를 엽니다. 개인 저장소에는 지시와 답과 고친 파일 이름, 10MB 이하인 붙인 그림과 파일을 올리고, 도구 기록과 고친 내용은 올리지 않습니다.
### 종결 조건
- 사용자는 다른 컴퓨터의 대화를 실제 연구에 쓴다.
- 사용자는 맥미니에서 돌린 대화를 맥북에서 읽는다.
- 사용자는 다른 컴퓨터의 대화를 이 컴퓨터에서 이어 한다.
### 범위 밖
- 에이전트 세션을 컴퓨터 사이에 옮기는 것. 세션은 컴퓨터마다이고, 이어 할 때 앞 대화를 첫 지시에 붙입니다.
### 중단 조건
- 사용자가 모든 대화를 서버 한 곳에서만 돌리기로 할 때.
### 지킬 것
- 다른 컴퓨터의 대화는 이 컴퓨터에서 읽기만 합니다.
- 개인 저장소에는 사용자의 지시 · 에이전트 글 · 카드에 한 답 · 고친 파일 이름을, 열쇠 · 토큰 · 달력 주소를 가려서 올립니다. 붙인 그림 · 파일과 댓글로 고른 영역의 그림은 10MB 이하인 것만 올리고, 그 안에 든 비밀 값은 가리지 못합니다. 도구 기록 · 명령의 허락 카드 · 고친 내용은 올리지 않습니다.
- 중앙은 컴퓨터에 하나입니다. 다른 컴퓨터의 중앙을 이어 와 둘이 되게 하지 않습니다.
### 결정
- **붙여 보낸 그림을 대화에 남기고, 보낸 말 아래에 작은 그림으로 보인다.** (2027-01-01)
  - 까닭: 전에는 이름만 남아, 지난 대화를 다시 읽을 때 무엇을 보고 한 말인지 알 수 없었다. 백업하려면 파일이 있어야 한다.
  - 다시 볼 때: 대화에 올린 파일이 저장 공간을 크게 차지할 때.
  - 출처: 명세 186 PR 5, 사용자가 시안 카드에서 승인
- **다른 컴퓨터에서 돌린 대화를 보관함에서 읽기만으로 보고, 이 컴퓨터에서 이어 한다.** (2026-11-20)
  - 출처: #525, 사용자 결정 「읽기만 보이게」
- **대화 목록에 서버 대화와 이 컴퓨터 대화를 함께 보인다.** (2026-11-20)
  - 출처: #538
- **서버의 자리가 차면 넘치는 피드백을 피드백 돕기를 켠 맥에 맡긴다.** (2026-11-23)
  - 출처: #643
- **다른 컴퓨터의 중앙을 이어 오면 중앙이 둘이 되던 것을 고친다.** (2026-11-26)
  - 출처: #701
- **개인 저장소에 올리는 글에 카드에 한 답을 더한다.** (2027-01-01)
  - 까닭: 무엇을 정했는지가 빠져, 다른 컴퓨터에서 지난 대화를 읽어도 결정을 알 수 없었다.
  - 다시 볼 때: 카드의 답에 올리면 안 되는 글이 섞일 때.
  - 출처: 명세 186
- **이 컴퓨터의 이름으로 백업했는데 이 컴퓨터에 없는 대화도 보관함에 읽기만으로 보인다.** (2027-01-01)
  - 까닭: 맥을 바꾸고 같은 이름을 쓰면, 옛 맥의 대화가 백업에 있어도 보이지 않았다.
  - 다시 볼 때: 이름이 같은 두 컴퓨터를 함께 쓸 때.
  - 출처: 명세 186

<!-- en -->
- **Conversations from the user's other computers** (11/20): sync uploads conversation records to the user's personal repository, so a conversation run on the Mac mini also shows in the MacBook archive, grouped per computer ("On Mac mini"). The user's messages, the agent's text, the answers on question, plan and mockup cards and the names of changed files go up, with attached pictures and files and the pictures of areas picked for a comment when they are 10 MB or less. Tool lines and the edits themselves do not. Keys, tokens and calendar addresses in the text are masked first ([Backup](#/about/settings/backup)). On this computer they are read-only. When a conversation cannot continue here because its project or the app repository is not on this computer, the reason shows instead of the Continue button (12/27).
  - Pictures and files attached to a conversation, and the pictures of areas picked for a comment, go up only when they are 10 MB or less (2027-01-01). Attached pictures show as pictures on the other computers; larger ones, and pictures attached before this, show only their name. Continuing here brings the pictures and files into the new conversation. Secret values inside pictures and files cannot be masked.
  - In a long conversation, the "n earlier" line at the top opens its earlier part, and searching the text of conversations looks there too (2027-01-01).
  - When a new computer has the same name as the old one, the old computer's conversations still show, grouped under that name (2027-01-01). Conversations the user deleted do not show.
- **Continue on this computer** opens a new conversation here with the same project, scope and settings and copies the earlier lines. The agent's session stays on its computer and is not moved; the earlier conversation is attached to the first message instead. So the agent does not remember file contents it read before and reads them again when needed. If the project is not on this computer, it continues after the project is downloaded.
  - The work list comes along too (2027-01-01), with the same titles, stages, order and ranks, also for Central. The conversations that held the work on that computer do not run here, so they are not linked; the agent is told which ones they were.
- Another computer's central conversation is not carried over when this computer already has a Central (one Central per computer, 11/26). The reason and "Go to Central" then show instead of Continue (12/27).
- **A Mac that uses a server**: with a computer set as the server, the list shows the server's conversations, and conversations that ran on this computer show too with a "This computer" tag. Where a new conversation runs is picked in the new conversation (Settings › Use on several devices). Each request passed to the server and each device check-in opens a new connection, so it does not hang on one that broke while a laptop slept (12/28).
  - The server sends the conversation list compressed. Archived conversations are sent separately in the background once, and again only when the archive changes (12/31).
  - When Central runs on this computer but another computer is set as the server, Central still lists the sub-conversations on this computer, sends to them, answers their permissions and closes them (12/30). Before, those requests went to the server and came back as "No such conversation".
- **Feedback help** (11/23): when a Mac that is not the server turns on feedback help, the server hands overflow feedback conversations to that computer when its own slots are full, and they run there.
### Purpose
- Follow and continue work handed off on another computer when the user works on several Macs.
### Intent
- Conversations from other computers are read-only; to continue one, open a new conversation on this computer. Messages, answers, the names of changed files, and attached pictures and files of 10 MB or less go to the personal repository, not tool lines or edits.
### Done when
- The user actually uses conversations from other computers in their research.
- The user reads on the MacBook a conversation run on the Mac mini.
- The user continues another computer's conversation on this computer.
### Out of scope
- Moving an agent session between computers. Sessions stay per computer, and continuing attaches the earlier conversation to the first message.
### Stop when
- The user decides to run every conversation on the server alone.
### Keep
- Conversations from other computers are read-only on this computer.
- The user's messages, the agent's text, the answers on cards and the names of changed files go to the personal repository, with keys, tokens and calendar addresses masked. Attached pictures and files and the pictures of areas picked for a comment go up only when they are 10 MB or less, and secret values inside them cannot be masked. Tool lines, permission cards for commands and edits do not.
- There is one Central per computer. Carrying over another computer's Central never makes two.
### Decisions
- **Sent images are kept in the conversation and show as small pictures under the message.** (2027-01-01)
  - Why: only the name was kept, so a past conversation did not show what the message was about. A backup also needs the file.
  - Revisit when: files attached to conversations take much storage.
  - Source: spec 186 PR 5, approved by the user on the mockup card
- **Conversations run on another computer show read-only in the archive and can be continued on this computer.** (2026-11-20)
  - Source: #525, user decision "show them read-only"
- **The conversation list shows the server's conversations and this computer's together.** (2026-11-20)
  - Source: #538
- **When the server's slots are full, overflow feedback goes to a Mac with feedback help on.** (2026-11-23)
  - Source: #643
- **Fix carrying over another computer's Central making two Centrals.** (2026-11-26)
  - Source: #701
- **The text that goes to the personal repository also has the answers on cards.** (2027-01-01)
  - Why: what was decided was missing, so reading an earlier conversation on another computer did not show the decisions.
  - Revisit when: answers on cards turn out to hold text that must not go up.
  - Source: spec 186
- **Conversations backed up under this computer's name but missing on this computer also show read-only in the archive.** (2027-01-01)
  - Why: after replacing a Mac and keeping its name, the old Mac's conversations did not show although they were in the backup.
  - Revisit when: two computers with the same name are used together.
  - Source: spec 186
