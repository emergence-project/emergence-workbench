---
id: record-agents
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 에이전트가 답하는 기록, en: Records that agents answer }
goal:
  ko: 사용자는 메모에서 에이전트를 불러 답을 받고, 고칠 일이면 한 번 더 허락해 그 대화가 고치게 한다.
  en: The user calls an agent from a memo and gets an answer, and when the answer is a change, allows it once more so that the conversation makes the change.
summary:
  ko: 부른 메모에만 에이전트가 답합니다. 질문 · 지시를 누가 언제 하는지는 설정에서 고르고, 이 컴퓨터의 Claude가 하면 기록마다 에이전트 대화가 열립니다. 부른 에이전트는 읽기만 하고, 고치기는 「고치게 하기」로 허락합니다.
  en: An agent answers only a memo that calls it. Settings choose who handles questions and instructions and when, and when Claude on this computer handles them, each record opens its own agent conversation. A called agent only reads, and the user allows a change with "Have it changed".
code:
  - apps/web/src/recordChat.ts
  - apps/web/src/useRecordActions.ts
  - apps/server/src/ask.ts
  - apps/server/src/recordFix.ts
  - apps/server/src/recordOrigin.ts
  - apps/server/src/agentOriginAsks.ts
  - apps/web/src/recordOrigin.ts
  - apps/server/src/recordRows.ts
  - apps/server/src/instructions.ts
  - packages/core/src/note-fix.ts
mcp: [record_list, record_add, record_answer]
was: [project/record-agents]
---
<!-- ko -->
- 글에 @claude(또는 @codex · @gemini)를 적은 메모는 그 에이전트에게 넘어가고, 에이전트는 읽기만 하고 메모 아래에 답합니다. 부른 메모는 설정 › 에이전트의 「질문 처리」와 상관없이 바로 넘어갑니다.
- 부르지 않은 메모에는 에이전트가 답하지 않습니다. 그냥 적어 둔 메모에 나중에 답을 받고 싶으면 「답 요청」을 누릅니다.
- 질문 · 지시를 누가 언제 하는지는 설정 › 에이전트의 「질문 처리」와 「지시 처리」에서 따로 고릅니다. 「직접 부탁」(처음 값)은 다음에 일하는 에이전트 세션이 MCP `record_list`로 집어 가서 하고 `record_answer`로 답합니다. 「바로」는 남기거나 이어 쓰는 즉시 이 컴퓨터의 Claude가 답합니다. 「하루 한 번」은 고른 시각에 모든 프로젝트의 질문 · 지시를 모아 합니다.
- 어느 설정이든 아직 대화가 없는 질문 · 지시는 「에이전트에게 보내기」로 지금 이 컴퓨터의 Claude에게 보냅니다. 대화가 생기면 이 행동은 사라지고, 「답하기」로 이어 씁니다.
- 이 컴퓨터의 Claude가 할 때는 기록마다 에이전트 대화가 하나 열립니다. 질문은 읽기만 하고, 지시는 노트를 고쳐 수정 검토로 보냅니다. 기록에는 결론 몇 줄과 고친 곳만 답으로 붙고, 풀어 쓴 대화는 「대화 보기」로 에이전트 탭에서 엽니다. 페이지는 옮기지 않습니다.
- 쓰는 동안 기록에 에이전트와 「답변 중… · 0:18」이 보이고, 허락을 기다리면 주황 점이 붙습니다. 멈추기는 에이전트 대화의 멈추기와 같아서 그 차례만 끊고 맥락은 남습니다. 「답하기」로 이어 쓴 글은 같은 대화로 가서 이어 답합니다.
- 대화가 노트를 고쳤으면 기록에 「고친 곳 검토」가 붙습니다. 누르면 변경사항이 기록 아래에 펼쳐지고, 그 자리에서 수정 · 되돌리기 · 승인을 합니다. 자세히 볼 때만 수정 검토 화면으로 갑니다.
- 메모에서 부른 에이전트는 읽기만 합니다. 고쳐 달라는 부탁이었으면 고치지 않고 무엇을 어떻게 고칠지 답하고, 그 기록에 「고치게 하기」가 생깁니다. 누르면 같은 대화가 노트를 고칠 권한으로 이어 하고, 고친 것은 수정 검토에서 문단마다 승인합니다.
- 기록에 실수로 지시를 써도 「고치게 하기」로 그 프로젝트의 대화가 처리합니다.
- 에이전트는 노트를 쓰다가 확인할 것이 있으면 MCP `record_add`로 질문 기록을 남깁니다.
- 에이전트가 남긴 메모 · 질문은 그것을 쓴 대화를 기억합니다. 메모를 펼쳐 답하거나 물으면 그 글이 그 대화로 가고, 답은 메모 아래에 달립니다. 메모는 질문으로 바뀌지 않습니다. 「대화 보기」로 그 대화를 엽니다(12/28).
- 그 대화는 원래 권한 그대로 일합니다. 일하는 중이면 하던 차례에 섞지 않고, 그 차례가 끝난 뒤 글 하나에 한 차례씩 읽습니다. 그동안 기록에 「기다리는 중」이 보입니다.
- 기록에는 그 글을 읽은 차례의 답만 달립니다. 대화에서 따로 주고받은 말은 적지 않습니다. 멈춤 · 오류로 끝나거나 다른 말과 한꺼번에 답해 가릴 수 없으면, 답 대신 까닭이 달리고 그 기록은 사용자의 차례(「답을 받지 못함」)가 됩니다. 에이전트의 질문에 답한 것도 같아서, 이때는 완료로 접지 않습니다.
- 앱은 쓴 대화를 스스로 적어 둔 기록으로 확인합니다. 쓴 대화가 이 컴퓨터에 없거나, 앱이 확인할 수 없거나(예전 메모, 쓴 뒤에 글이 바뀐 메모), 적혀 있지 않으면, 메모의 글을 받은 새 대화가 읽기만 하고 답합니다.
- 에이전트의 질문 · 지시에 답했는데 쓴 대화가 없으면 그 프로젝트의 주 대화가 답을 받습니다(2027-01-01). 주 대화가 없으면 앱이 만듭니다. 짧은 일은 주 대화가 바로 답하고, 길어질 일은 새 대화로 넘깁니다. 넘긴 뒤에는 새 대화가 그 기록의 대화가 되어, 답도 그 대화가 달고 이어 쓴 글도 그 대화로 바로 갑니다. 주 대화를 둘 수 없는 프로젝트(완료한 프로젝트)면 새 대화가 받습니다. API 키로 답하는 컴퓨터에서는 답이 기록에만 남고, 다음에 일하는 에이전트가 읽습니다.
### 목적
- 메모 한 줄이 허락 없이 노트를 고치거나, 적어 둔 메모마다 에이전트가 답하면 기록을 믿고 쓸 수 없습니다.
### 의도
- 에이전트는 부른 기록에만 답하고 읽기만 합니다. 고치는 것은 사용자가 한 번 더 누른 뒤에 하고, 고친 것은 수정 검토를 거칩니다.
### 종결 조건
- 사용자는 기록에서 에이전트를 불러 실제 연구의 물음에 답을 받아 쓴다.
- 사용자는 부르지 않은 메모에 에이전트가 답하지 않는 것을 확인한다.
- 사용자는 「고치게 하기」를 누른 뒤에만 노트가 바뀌는 것을 본다.
### 범위 밖
- 보고서로 받을 큰 일은 이 길이 아니라 작업으로 맡깁니다.
### 중단 조건
- 사용자가 기록에서 에이전트를 부르지 않고 에이전트 입력란만 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 부르지 않은 메모에는 에이전트가 답하지 않습니다. 에이전트가 남긴 메모에는 사용자가 글을 단 뒤에만 답합니다.
- 메모에서 부른 에이전트는 읽기만 합니다. 고치기는 「고치게 하기」를 누른 뒤에만 합니다.
- 기록에는 결론과 고친 곳만 답으로 붙고, 풀어 쓴 대화는 에이전트 대화에 있습니다.
- 멈추기는 그 차례만 끊고 대화의 맥락은 남깁니다.
- 기록에 사용자로 이어 쓰는 것은 화면의 사용자만 합니다. 에이전트 도구의 요청은 거절합니다. 에이전트의 답은 `record_answer`로 에이전트의 이름과 함께 붙습니다.
### 결정
- **이 컴퓨터의 Claude가 하는 기록은 기록마다 에이전트 대화를 하나 열고, 고친 곳은 기록 아래에서 바로 검토한다. 「노트에 적용」은 없앤다.** (2026-10-28)
- **질문 처리와 지시 처리를 따로 고르고, 대화가 없는 기록은 「에이전트에게 보내기」로 바로 보낸다.** (2026-10-29)
  - 출처: #315
- **메모에 @로 에이전트를 부르고, 부르지 않은 메모에는 「답 요청」으로 답을 부탁한다.** (2026-11-21)
  - 출처: #629
- **부른 에이전트가 고치는 일이라고 답하면 「고치게 하기」를 보인다.** (2026-11-21)
  - 까닭: 메모 한 줄이 허락 없이 노트를 고치지 않게 한다.
  - 출처: #631
- **에이전트가 남긴 메모 · 질문에 단 글은 그것을 쓴 대화로 보내고, 메모는 메모 그대로 둔다.** (2026-12-28)
  - 까닭: 새 대화는 메모를 쓴 맥락을 모른다. 질문으로 바꾸면 에이전트가 알린 것이 사용자의 물음처럼 보인다.
  - 다시 볼 때: 메모에 단 짧은 글 때문에 길어진 대화를 다시 여는 비용이 클 때.
  - 출처: 12/28 사용자 피드백
- **쓴 대화가 없는 질문 · 지시의 답은 주 대화가 받는다. 짧으면 직접 답하고, 길어지면 새 대화로 넘긴다.** (2027-01-01)
  - 까닭: 기록에만 남은 답은 다음 에이전트가 일할 때까지 아무도 읽지 않는다. 답을 받을 대화가 늘 있어야 「답하기」를 믿고 누른다.
  - 다시 볼 때: 주 대화가 남의 기록에 답하느라 길어지거나, 넘긴 대화가 너무 많아질 때.
  - 출처: 2027-01-01 사용자 피드백과 승인
  - 바꾼 것: 이때 답을 기록에만 남기던 것(2026-12-28)

<!-- en -->
- A memo with @claude (or @codex, @gemini) in its text goes to that agent. The agent only reads and answers under the memo. A memo that calls an agent goes at once, whatever Settings › Agents › question handling says.
- Agents do not answer a memo that calls no one. To get an answer later on a memo the user just left, choose "Ask for an answer".
- Settings › Agents chooses who handles "Questions" and "Instructions" and when, separately. "When asked" (the default): the next agent session picks them up with the MCP tool `record_list`, does them and answers with `record_answer`. "Right away": Claude on this computer answers as soon as the user leaves or continues one. "Once a day": at the chosen time, it does the questions and instructions of every project.
- Whatever the setting, a question or instruction with no conversation yet goes to Claude on this computer now with "Send to agent". Once it has a conversation, this action goes away and the user continues with "Reply".
- When Claude on this computer handles them, each record opens its own agent conversation. A question only reads, and an instruction changes notes and sends the changes to edit review. The record gets only a few lines of conclusion and the changed places as the answer. "View conversation" opens the full conversation in the Agent tab. The page does not change.
- While it works, the record shows the agent and "Answering… · 0:18", with an orange dot when it waits for the user's permission. Stop works as in an agent conversation: it ends only that turn and the context stays. What the user adds with "Reply" goes to the same conversation, which continues the answer.
- When the conversation changed a note, the record gets "Review changes". Click it to unfold the changes under the record, and edit, revert or approve them there. Go to the edit review screen only to look closer.
- An agent called from a memo only reads. If the user asked for a change, it does not make the change. It answers what it would change and how, and "Have it changed" appears on that record. Press it and the same conversation continues with permission to change the note. The user approves the changes paragraph by paragraph in edit review.
- If the user writes an instruction in a record by mistake, "Have it changed" lets that project's conversation handle it.
- When an agent writing a note needs the user to check something, it leaves a question record with the MCP tool `record_add`.
- A memo or question that an agent left remembers the conversation that wrote it. When the user opens the memo and replies or asks, the text goes to that conversation and the answer hangs under the memo. The memo does not turn into a question. "View conversation" opens that conversation (12/28).
- That conversation works with the permissions it already had. If it is busy, the text does not join the running turn: the conversation reads it after that turn, one turn for each text. Until then the record shows "Waiting".
- The record gets only the answer of the turn that read the text. What is said in the conversation itself is not written there. When the turn stops, fails, or answers other messages at the same time so that the answer cannot be told apart, the record gets the reason instead, and the record becomes the user's turn ("No answer came"). The same holds for the user's answer to an agent's question: it does not fold into done then.
- The app checks which conversation wrote a record against its own notes. When the conversation is not on this computer, or the app cannot confirm it (an older memo, or a memo whose text changed later), or none is named, a new conversation gets the memo's text and answers, reading only.
- When the user answers an agent's question or instruction and the conversation that wrote it is gone, the project's main conversation gets the answer (2027-01-01). The app creates the main conversation if there is none. It does short work itself and hands long work to a new conversation. That conversation then holds the record: it writes the answer, and what the user writes there later goes straight to it. In a project that cannot have a main conversation (a project that is done), a new conversation gets the answer. On a computer that answers with an API key, the answer stays in the record, and the next agent that works reads it.
### Purpose
- If one line of memo changes a note without the user's say, or an agent answers every memo the user leaves, the user cannot trust the user's records.
### Intent
- Agents answer only the records that call them, and they only read. Changes happen only after the user presses once more, and they go through edit review.
### Done when
- The user calls an agent from a record and actually uses its answers to questions in the user's research.
- The user checks that agents do not answer a memo that calls no one.
- The user sees a note change only after the user presses "Have it changed".
### Out of scope
- Bigger work that needs a report does not go this way. It goes to a task.
### Stop when
- The user decides it is better to use only the agent input and not call agents from records.
### Keep
- Agents do not answer a memo that calls no one. They answer under a memo an agent left only after the user wrote there.
- An agent called from a memo only reads. It changes notes only after the user presses "Have it changed".
- The record gets only the conclusion and the changed places. The full conversation stays in the agent conversation.
- Stop ends only that turn and keeps the context of the conversation.
- Only the user writes a follow-up on a record as the user, on the screen. A request from an agent tool is refused. An agent's answer goes in with `record_answer`, under the agent's name.
### Decisions
- **A record that Claude on this computer handles opens its own agent conversation, and the user reviews its changes right under the record. "Apply to note" is removed.** (2026-10-28)
- **Choose question handling and instruction handling separately, and send a record with no conversation at once with "Send to agent".** (2026-10-29)
  - Source: #315
- **Call an agent from a memo with @, and ask for an answer on a memo that called no one with "Ask for an answer".** (2026-11-21)
  - Source: #629
- **When a called agent answers that the request is a change, show "Have it changed".** (2026-11-21)
  - Why: one line of memo must not change a note without the user's say.
  - Source: #631
- **What the user writes under a memo or question an agent left goes to the conversation that wrote it, and a memo stays a memo.** (2026-12-28)
  - Why: a new conversation does not know the context of the memo. Turned into a question, something an agent reported would look like the user's own question.
  - Revisit when: reopening a long conversation for a short reply costs too much.
  - Source: 12/28 user feedback
- **The main conversation gets the answer to a question or instruction whose conversation is gone. It answers short work itself and hands long work to a new conversation.** (2027-01-01)
  - Why: nobody reads an answer that stays only in the record until the next agent works. The user can trust "Reply" only when a conversation always gets the answer.
  - Revisit when: the main conversation grows long from answering other records, or too many conversations are handed over.
  - Source: 2027-01-01 user feedback and approval
  - Replaces: keeping the answer only in the record (2026-12-28)
