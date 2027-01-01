---
id: work-spec
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
title: { ko: 보고서와 작업 명세, en: Report and work spec }
goal:
  ko: 사용자는 피드백 하나의 보고서를 작업 명세로 읽고 고치며, 만들기 전과 반영된 뒤에 따로 승인한다.
  en: The user reads and edits the report of one feedback item as a work spec, and approves it separately before it is built and after it is in the app.
summary:
  ko: 펼친 피드백 항목의 보고서는 받은 에이전트가 모호함 없이 일할 수 있게 적은 작업 명세입니다(완료 조건 · 건드릴 영역 · 정한 것 · 작업 정보). 사용자는 만들기 전에 진행 승인, 반영된 뒤에 반영 확인을 하고, 보고서를 그 자리에서 고쳐 보냅니다.
  en: The report of an opened feedback item is a work spec written so an agent can work from it without guessing (done when, scope, decided, work info). The user approves it before it is built and checks the result after it is in the app, and edits the report in place and sends it.
code:
  - apps/web/src/FeedbackReport.tsx
  - apps/web/src/FeedbackSpecRows.tsx
  - apps/web/src/FeedbackSince.tsx
  - apps/web/src/feedbackSpec.ts
  - apps/server/src/feedbackSpec.ts
  - apps/web/src/FeedbackWait.tsx
  - apps/server/src/feedbackWaits.ts
  - apps/server/src/feedbackWaitChats.ts
---
<!-- ko -->
- 보고서는 작업 명세입니다(12/2). 받은 에이전트가 보고서만 보고 모호함 없이 일할 수 있게 에이전트가 적습니다. 칸은 원문 · 이유 · 완료 조건 · 건드릴 영역 · 정한 것 · 변경 · 정할 것 · 결과 · 작업 정보이고, 빈 칸은 그리지 않습니다.
  - 완료 조건은 확인할 수 있는 문장 한 줄씩입니다. 줄은 앱에서 확인했거나, 사용자가 승인했거나, PR의 시험을 통과한 고침이 지금 앱에 들어 있으면 ✓가 됩니다(12/13). PR의 시험을 통과한 줄에는 「PR에서 통과」가 붙고, 앱에서 확인한 줄에는 그 시각이 붙습니다.
  - 건드릴 영역은 「바꾼다 | 바꾸지 않는다」 두 열이고, 정한 것은 사용자가 보낸 진행 · 논의 · 중단과 그 말입니다. 작업 정보(위치 · 검증)는 접혀 있어도 에이전트는 늘 받습니다.
  - 판 번호는 이전 판 수 + 1입니다. 다시 처리하기 전의 처리는 이전 판으로 접힙니다.
- 단계는 「보고서 › 진행 승인 › 만드는 중 › 앱에 반영 › 반영 확인」입니다. 사실을 묻고 답한 항목에는 단계가 없습니다. 「앱에 반영」의 ✓는 완료 조건 줄의 ✓와 같은 규칙입니다(12/25): 그 처리의 고침이 지금 도는 앱에 들어 있거나 사용자가 승인했을 때만 붙고, 업데이트 전이거나 알 수 없으면 ✓ 없이 남습니다. 처리 기록에 커밋이 없으면 처리 첫 줄의 「(#n)」 PR로 봅니다. 수정 유형은 사용자가 남긴 수정처럼 진행 승인 없이 고칩니다(12/2).
- 두 승인은 다릅니다. 진행 승인은 보고서 · 시안만 있고 코드를 바꾸기 전에 「이대로 만들까요?」입니다. 반영 확인은 PR이 합쳐져 지금 앱에 들어간 뒤 「맞나요?」입니다.
- 사용자의 원문은 보고서에서 고치고 지웁니다. 고치는 입력란은 글 높이에 맞게 늘어, 번호 · 글머리 목록과 들여쓰기가 다 보입니다(12/2).
- 완료 조건 · 건드릴 영역이 없는 옛 기록은 있는 칸만 보입니다. 결과 단계나 끝남이 아니면, 진행할 때 대화가 먼저 빈 칸을 채워 다음 판을 만든 뒤 일한다고 알립니다.
- 펼쳐 둔 동안 새 판이 오면 「새 판이 있습니다」 한 줄이 뜨고, 사용자가 누를 때 바뀝니다. 그 전에는 보던 판 그대로이고 승인할 수 없습니다.
  - 화면이 아직 새 판을 받지 못했을 때 진행 · 승인 · 재처리 · 중단을 누르면 적지 않고, 새 판이 생겼다고 알린 뒤 새 판을 불러옵니다(1/2). 「논의」는 그대로 보냅니다.
  - 자동 처리를 켰으면 사용자가 고칠 점을 대화에 말하고, 에이전트가 보고서를 새 판으로 고칩니다. 「의견 보내기」는 쓸 수 없고, 「이대로 진행」은 진행 승인과 답이 필요한 보고서에 늘 있습니다(12/23).
  - 맡은 대화가 일하는 중이면 「이대로 진행」(일부 반영의 「남은 n개 진행」도)은 흐리고 누를 수 없으며, 왼쪽 안내가 까닭을 말합니다(12/26). 대화가 마치면 다시 누를 수 있습니다. 대화 입력란과 「확인 · 닫기」 · 「통과한 n개 승인」은 막지 않습니다.
- 다른 대화의 PR을 기다리는 피드백은 누구의 차례도 아닙니다(12/26). 표와 단계 줄에 「#n을 기다림」이 서고, 「이대로 진행」은 없습니다.
  - 보고서의 「기다리는 PR」 줄은 그 PR의 제목 · 맡은 대화 · 검사 결과 · 내 허락이 필요한지를 보입니다. 대화 이름을 누르면 그 PR을 만든 대화가 열립니다. 이 컴퓨터의 대화가 만든 PR이 아니면 제목이 PR의 주소를 엽니다.
  - 단추는 「합치기 요청」 하나입니다. 누르면 맡은 대화가 부딪힘을 풀고, 고위험이면 독립 검토를 받고, 합치기를 부릅니다. 바로 합쳐지지 않습니다. 고위험 PR은 전처럼 허락 카드에서 묻고, 아닌 PR은 합치기 설정을 따릅니다.
  - 같은 커밋에는 한 번만 요청합니다. 요청한 뒤에는 단추 대신 「요청했습니다.」가 보이고 주황 표시가 꺼집니다. 새 커밋이 올라오면 단추가 다시 보입니다.
  - 그 PR이 합쳐지거나 닫히면 앱이 기다리던 대화를 한 번 깨워 이어서 하게 합니다. 기다리는 동안 코멘트를 보내면 에이전트 차례가 됩니다.
- 보고서는 맡은 대화와 같은 상황을 말합니다(12/23). 대화에서 진행 상황이 바뀌면(멈춤 · 다시 시작 · PR · 합침 · 막힌 까닭) 에이전트가 그 차례를 끝내기 전에 보고서를 새 판으로 고칩니다.
  - 보고서를 쓴 뒤 사용자가 말하고 에이전트가 답했으면 「보고서 이후」 줄이 섭니다. 에이전트의 마지막 글 첫 줄과 시각을 보이고, 새 판이 오면 사라집니다.
- 사용자가 대화에서 이미 결과를 보고 끝낸 처리는 승인 대신 「대화에서 확인함 · 시각」이 붙습니다(12/1).
- 보고서 수정(12/2): 사용자 차례나 에이전트 차례면(끝남은 빼고) 같은 표에서 제목 · 완료 조건 각 줄 · 건드릴 영역 두 칸 · 정한 것을 고칩니다. 다른 칸 · 그림 · 승인은 고치는 동안 막힙니다.
  - 처리 기록은 에이전트만 쓰므로, 저장하면 사용자 답 파일에 코멘트 한 줄(고친 칸의 값)로 남고, 대화에 「수정 · 보고서를 고침」과 바뀐 칸(전 → 후)이 생기며, 에이전트 차례가 됩니다. 에이전트가 다음 판을 쓰기 전까지 보고서에는 고친 값이 「내가 고침」과 함께 보입니다.
  - 고치는 사이 새 판이 생겼으면 고치기 시작한 판에서 바꾼 칸만 보냅니다. 그 칸이 새 판이나 다른 탭 · 컴퓨터의 고침에서도 바뀌었으면 저장하지 않고 「저장하지 못한 칸」으로 알립니다.
  - 빈 완료 조건 · 빈 건드릴 영역은 저장하지 않습니다. 저장하지 않은 고침은 접었다 펴도 남고, 남아 있는 동안 앱의 저절로 새로 고침이 미뤄집니다.
### 목적
- 피드백 하나를 받은 에이전트가 보고서만 보고 무엇을 어디까지 바꿀지 알고 일합니다.
### 의도
- 만들기 전에 사용자가 명세를 보고 승인하고, 만든 뒤에는 지금 앱에서 결과를 확인해 승인합니다. 명세가 틀리면 사용자가 그 자리에서 고칩니다.
### 종결 조건
- 사용자는 피드백 보고서를 실제 연구에 쓴다.
- 사용자는 진행 승인과 반영 확인을 따로 한다.
- 사용자는 보고서의 완료 조건이나 건드릴 영역을 고쳐 보내고, 다음 판에서 그 고침을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 피드백 확장을 끄기로 할 때.
### 지킬 것
- 처리 기록은 에이전트만 씁니다. 사용자의 고침은 사용자 답 파일의 코멘트로 남습니다.
- 완료 조건의 ✓는 해낸 것만 붙습니다: 앱에서 확인함, 사용자가 승인함, PR 시험을 통과한 고침이 지금 앱에 들어 있음.
- 새 판은 사용자가 누를 때만 바뀝니다. 보던 판에서 승인하지 않게 합니다.
- 다른 곳에서 같은 칸을 고쳤으면 덮어쓰지 않고 저장하지 않습니다.
### 결정
- **완료 조건은 앱 확인 · 사용자 승인 · PR 시험을 통과한 고침이 앱에 들어감 가운데 하나면 ✓로 한다.** (2026-12-13)
  - 까닭: 앱에서 확인하는 단계를 아무도 하지 않아, 해낸 일도 빈 칸으로 남았다.
  - 다시 볼 때: 에이전트가 실사용 앱에서 확인하는 단계를 늘 하게 될 때.
  - 출처: #1275, 사용자 피드백 12/13 14:03
- **피드백 화면을 한 패널 보고서와 대화로 다시 짜고, 진행 승인과 반영 확인을 나눈다.** (2026-12-02)
  - 출처: #959
- **피드백 보고서를 작업 명세로 한다: 완료 조건 · 건드릴 영역 · 작업 정보 · 판, 그 자리에서 고치기.** (2026-12-02)
  - 출처: #961
- **카드로 올린 글은 단계 줄에서 「글 확인」으로 보이고, 원문 고치기 입력란은 목록이 다 보이게 한다.** (2026-12-02)
  - 출처: #988
- **다른 PR을 기다리는 피드백은 진행 승인 대신 「#n을 기다림」으로 보이고, 그 PR이 끝나면 앱이 대화를 깨운다.** (2026-12-26)
  - 까닭: 「이대로 진행」은 기다리는 PR을 나아가게 하지 못해 같은 물음과 진행이 되풀이됐다.
  - 다시 볼 때: PR 둘 이상을 함께 기다리는 피드백이 자주 생길 때.
  - 출처: #1779, 명세 145

<!-- en -->
- The report is a work spec (12/2). The agent writes it so that an agent that gets only the report can work without guessing. Its rows are Original, Reason, Done condition, Areas, Decided, Changes, To decide, Result and Work info, and empty rows are not drawn.
  - Done condition is one checkable sentence per line. A line gets ✓ when it was checked in the app, when the user approved the item, or when a fix that passed the pull request's tests is in the running app (12/13). A line that passed the pull request's tests gets "Passed in PR", and a line checked in the app gets its time.
  - Areas has two columns, "Changes | Keeps", and Decided shows the Proceed, Discuss and Stop the user sent and their words. Work info (location, verification) is folded, but the agent always gets it.
  - The version number is the number of earlier versions + 1. Handling from before a rework folds into the earlier versions.
- The stages are "Report › Approve to build › Building › In the app › Check result". Items that asked and answered a fact have no stages. The ✓ on "In the app" follows the same rule as the ✓ on done-condition lines (12/25): it shows only when the handling's fix is in the running app or the user approved, and stays without ✓ before the update or when it is not known. When the record has no commit, the PR "(#n)" on the handling's first line is used. A fix item is fixed without approval to build, like a fix the user left themselves (12/2).
- The two approvals differ. Approve to build asks "Build it like this?" while there is only the report and mockups and no code changed. Check result asks "Is it right?" after the pull request is merged and in the app the user runs.
- The user edits and deletes their own original text in the report. The edit box grows with the text, so numbered and bulleted lists and their indentation stay fully visible (12/2).
- An old record without Done condition or Areas shows only the rows it has. Unless it is at the result stage or done, it says the conversation first fills in the empty rows as the next version and then works.
- If a new version comes in while the item is open, a line "A new version is here" appears, and it switches only when the user clicks it. Until then they keep their version and cannot approve.
  - If the user presses proceed, approve, revise or stop before the screen has received a new version, nothing is recorded: the app says a new version came in and loads it (1/2). "Discuss" is still sent.
  - With auto handling on, the user says what to change in the conversation and the agent writes a new version of the report. "Send a reply" cannot be used, and "Go ahead" is always on reports that wait for a go-ahead or an answer (12/23).
- Feedback that waits for another conversation's pull request is nobody's turn (12/26). The table and the stage line show "Waiting for #n", and there is no "Go ahead".
  - The "Waiting for" row of the report shows the pull request's title, the conversation that made it, its checks and whether it needs the user's permission. Clicking the conversation's name opens it. If no conversation on this computer made the pull request, its title opens its address.
  - The only button is "Request merge". It asks that conversation to resolve conflicts, get an independent review if the pull request is high-risk, and call the merge. It is not merged right away: a high-risk pull request still asks on the permission card, and others follow the merge setting.
  - It is sent once per commit. Afterwards "Requested." replaces the button and the orange mark goes out. A new commit brings the button back.
  - When the pull request is merged or closed, the app wakes the waiting conversation once to carry on. A comment sent while it waits makes it the agent's turn.
- The report tells the same situation as the conversation that handles the item (12/23). When the progress changes in the conversation (stopped, started again, pull request, merged, why it is blocked), the agent writes a new version of the report before it ends that turn.
  - When the user said something after the report was written and the agent replied, a "Since the report" row appears. It shows the first line of the agent's latest message and its time, and it goes away when a new version comes in.
- Handling the user already saw and closed in a conversation gets "Confirmed in chat · time" instead of an approval (12/1).
- Edit report (12/2): on the user's turn or the agent's turn (not Done), edit the title, each Done condition line, both Areas columns and Decided in the same table. Other rows, pictures and approvals are blocked while the user edits.
  - Only the agent writes the handling record. So saving leaves one comment with the edited values in the user's answer file, adds "Revise · Edited the report" with the changed rows (before → after) to the conversation, and makes it the agent's turn. Until the agent writes the next version, the report shows the user's values with "My edit".
  - If a new version came in while the user was editing, only the rows they changed from the version they started on are sent. If the new version or an edit from another tab or computer also changed one of them, it does not save and marks it "Not saved".
  - An empty Done condition or an empty Areas is not saved. An unsaved edit stays when the user folds and reopens the item, and the app holds back its automatic reload while it is there.
### Purpose
- An agent that takes one feedback item knows from the report alone what to change and how far.
### Intent
- Before building, the user reads the spec and approves it; after building, they check the result in the current app and approve it. When the spec is wrong, the user fixes it in place.
### Done when
- The user actually uses feedback reports in their research.
- The user approves to build and checks the result as two separate steps.
- The user edits Done condition or Areas in a report, sends it, and sees their edit in the next version.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to turn the Feedback extension off.
### Keep
- Only the agent writes the handling record. The user's edits stay as comments in the user's answer file.
- A Done condition line gets ✓ only for what was done: checked in the app, approved by the user, or a fix that passed the pull request's tests and is in the running app.
- A new version switches only when the user clicks it. The user does not approve from a version they were reading before.
- When another place changed the same row, nothing is overwritten and the edit is not saved.
### Decisions
- **A Done condition line gets ✓ when it was checked in the app, approved by the user, or fixed by a change that passed the pull request's tests and is in the app.** (2026-12-13)
  - Why: no one did the in-app check, so lines that were done stayed empty.
  - Revisit when: agents always check in the running app.
  - Source: #1275, the user's feedback 12/13 14:03
- **Rebuild the Feedback screen as one report and conversation, and separate approve to build from check result.** (2026-12-02)
  - Source: #959
- **The feedback report becomes a work spec: done when, scope, work info, versions, and editing in place.** (2026-12-02)
  - Source: #961
- **Text filed from a card shows as "Text confirmed" on the stage line, and the edit box of the original shows the whole list.** (2026-12-02)
  - Source: #988
- **Feedback that waits for another pull request shows "Waiting for #n" instead of an approval, and the app wakes its conversation when that pull request ends.** (2026-12-26)
  - Why: "Go ahead" could not move the awaited pull request, so the same question and answer repeated.
  - Revisit when: feedback often waits for two or more pull requests at once.
  - Source: #1779, spec 145
