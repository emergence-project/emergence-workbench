---
id: answers
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
figure: FeedbackAnswersTable
title: { ko: 유형과 답, en: Kinds and answers }
goal:
  ko: 사용자는 에이전트의 답 첫 줄에서 결과를 바로 읽고, 시안과 전후 그림을 보며 승인 · 진행 · 반려로 답한다.
  en: The user reads the result at once from the first line of the agent's answer, looks at mockups and before/after pictures, and answers with approve, proceed or revise.
summary:
  ko: 피드백은 사용자가 고른 유형(수정 · 질문 · 제안)대로 처리하고, 답의 첫 줄은 정해진 말 하나로 시작합니다. 시안과 전후 그림은 한 창에서 보며 답하고, 승인 · 진행 · 재처리는 뜻이 다릅니다.
  en: Feedback is handled by the kind the user picked (fix, question, suggestion), and the first line of an answer starts with one fixed phrase. Mockups and before/after pictures open in one window where the user answers, and approve, proceed and revise mean different things.
code:
  - apps/web/src/FeedbackAnswer.tsx
  - apps/web/src/feedbackAnswerKind.tsx
  - apps/web/src/FeedbackMockups.tsx
  - apps/web/src/FeedbackViewer.tsx
  - apps/web/src/GalleryPicker.tsx
  - apps/web/src/MarkChips.tsx
  - apps/server/src/feedbackVerdict.ts
  - apps/server/src/feedbackMockups.ts
---
<!-- ko -->
- 피드백을 남길 때 고른 유형(수정 · 질문 · 제안)대로 처리합니다. 에이전트는 유형을 바꾸지 않습니다.
- 답의 첫 줄은 위 표의 말 하나로만 시작하고(10/21), 그 뒤에 근거(PR 번호 · 그림 · 화면 이름)를 붙입니다. 한 답에 고친 것과 고칠 것을 섞지 않습니다. 일부만 고쳤으면 고친 것은 「수정 완료」, 남은 것은 따로 묻습니다.
- 답 · 기록 · 메모 글의 주소(https://…)는 어디서나 눌러 새 창으로 엽니다(11/30). 주소 뒤에 붙은 마침표 · 닫는 괄호 · 조사는 링크에 들지 않습니다.
- 에이전트가 처리나 답에 시안을 붙이면 그 글 아래에 작은 그림과 이름으로 보입니다(11/19). 크게 띄워 여러 시안을 넘겨 보고, html이 있으면 그 자리에 html을 띄워 스크롤하고 눌러 봅니다(그림은 html이 없을 때만). html은 새 창으로도 엽니다.
- 전후 그림과 시안은 한 창에서 봅니다(11/23). 그 창에는 늘 그 항목의 원문과 주고받은 대화가 함께 있어, 이력을 읽으며 답합니다. 대화는 마지막 글에서 시작하고(12/23), 앞의 글은 위로 올려 봅니다. 마지막 글이 칸보다 길면 그 글의 첫 줄부터 보입니다. 대화를 접은 상태는 다음에 열 때도 그대로입니다.
  - 시안이 있으면 위 줄에는 지금 시안의 제목과 「2/3」만 있습니다(1/1). 제목을 누르면 작은 그림 · 제목 · 파일 이름의 목록이 펼쳐지고, 「왼쪽에 고정」하면 그림 왼쪽에 계속 보입니다. 고정한 상태는 기억하고, 폭 720px 이하에서는 펼치는 목록만 씁니다. 제목은 시안 html의 제목이고, 없으면 파일 이름입니다. 같은 이름의 시안을 다시 붙이면 새것만 보이고 전의 것은 「앞 판」으로 접힙니다. ← →는 접은 앞 판을 건너뜁니다. 전 · 후 그림만 있으면 버튼 묶음입니다.
  - 전후 그림을 보며 답하면 진행 · 질문 · 논의 · 재처리(맞으면 승인)을 고르고, 보낸 글 앞에 「후 그림:」이 붙습니다.
  - 결정을 기다리는 답의 시안을 보며 답하면 글칸에 적어 ↑로 「논의」를 보내거나, 아래 「이 시안으로 진행」을 누릅니다. 보낸 글 앞에 시안 이름이 붙습니다.
  - 이 창은 에이전트 대화와 같은 그림 + 대화 부품입니다(12/18). 위 줄 알약 막대의 「댓글」(12/22)을 켜고 그림을 누르면 점, 끌면 영역 옆에 댓글 칸이 열립니다. 「모으기」는 ①②로 글칸 위에 칩으로 붙이고, 보낸 글 끝에 그 위치(그림 대비 % · 픽셀)와 말이 한 줄씩 붙습니다. 「보내기」는 바로 보냅니다: 시안이면 「논의」, 전후 그림이면 「질문」이고, 승인이나 진행으로는 가지 않습니다. 에이전트의 답을 기다리는 동안과 지난 처리의 그림에는 「댓글」이 없습니다.
  - 자동 처리를 켰으면(12/23) 옆은 그 항목을 맡은 에이전트 대화 그대로이고, 그림의 댓글도 그 대화로 갑니다. 피드백 화면의 대화와 같은 글을 같은 차례로 보이며(피드백 화면이 접은 앞 글까지), 시험(`apps/web/src/FeedbackTwoViews.test.tsx`)이 두 화면을 같은 자료로 그려 견줍니다(12/25). 「보고서 n판」과 「이대로 진행」(결과를 알린 답이면 「확인 · 닫기」)은 위 줄 그림 쪽 오른쪽 끝에 있습니다. 시안을 보는 동안 「이대로 진행」은 「card-b로 진행」처럼 그 시안의 이름으로 바뀌고, 누르면 그 이름이 함께 적힙니다(1/2). 보던 판보다 새 판이 있으면 그 판을 보기 전에는 누를 수 없습니다. 창을 연 동안 대화가 처음 생기면 보던 그림과 쓰던 글을 지키려고 옆 칸을 바꾸지 않고, 다시 열 때 그 대화를 둡니다.
- 쓰지 않을 시안은 에이전트에게 빼 달라고 하면 그 항목의 답에서 뺍니다(11/24). 원문 · 사용자의 답 · 코멘트와 전후 그림은 그대로입니다.
- 승인 · 진행 · 재처리는 뜻이 다릅니다(11/9 · 11/10). 재처리는 기록에 반려로 남습니다.
  - 승인은 지금 결과로 끝내는 것이라 결과를 알린 답(수정 완료 · 답변 · 거절 · 나중에)에만 있고, 에이전트가 더 할 일은 없습니다.
    - 일부 반영은 항목 전체를 승인할 수 없습니다(12/23). 완료 조건 가운데 PR에서 통과했거나 앱에서 확인한 표시가 없는 줄이 남은 반영입니다. 상태에 「일부 반영 PR 7/9」(단계 줄에는 「일부 반영 · PR 통과 7/9」)처럼 PR에서 통과한 수가 붙고(12/25: 이 수는 ✓ 수가 아닙니다. ✓는 고침이 지금 앱에 들어 있어야 붙습니다), 날짜가 지나도 완료가 되지 않습니다. 「이대로 진행」을 누르면 에이전트가 남은 조건을 마저 하고, 필요 없는 조건은 보고서 수정에서 뺍니다. 「통과한 n개 승인」은 통과한 조건만 승인합니다(12/26). 기다리던 PR은 합쳐지고, 승인한 조건에는 ✓가, 나머지에는 「남음」이 붙어 항목이 열린 채로 남습니다. 조건이 모두 통과하면 「반영 확인」입니다. 그 전에 이미 승인한 항목은 완료 그대로입니다.
    - 에이전트가 확인할 수 없는 조건(예: 설치한 맥 앱 창)에는 「내가 확인」이 붙습니다(12/28). 남은 것이 그 조건뿐이면 「반영 확인」이고, 「확인 · 닫기」를 누르는 것이 그 확인입니다. 이 조건은 「PR 통과 n/m」과 「남은 n개 진행」에 세지 않습니다. 고친 것이 아직 앱에 없으면 「통과한 n개 승인」도 함께 있어, 닫지 않고 PR부터 합칠 수 있습니다.
  - 진행은 에이전트에게 일을 시키는 것입니다. 결정을 물은 답(확인 필요 · 의견에 동의)에서는 물은 대로 만들라는 뜻이고, 결과 답에서는 결과는 맞으니 이 방향으로 더 하라는 뜻입니다. 함께 적은 글(주의점 · 범위 · 고를 안)은 그대로 따르는 지시가 되고, 끝나면 답이 「수정 완료」로 바뀝니다.
  - 재처리는 결과가 틀렸으니 다시 하라는 뜻이라 재처리 횟수로 셉니다. 진행은 세지 않습니다.
### 목적
- 에이전트의 답을 열지 않아도 결과를 알고, 무엇에 답해야 하는지 헷갈리지 않습니다.
### 의도
- 유형은 사용자가 정하고, 답은 정해진 말로 시작하며, 승인 · 진행 · 반려는 한 뜻씩만 가집니다.
### 종결 조건
- 사용자는 피드백 답과 시안 보기를 실제 연구에 쓴다.
- 사용자는 답 첫 줄만 읽고 결과를 안다.
- 사용자는 크게 본 시안 옆에서 이력을 읽으며 「이 시안으로 진행」이나 「논의」를 보낸다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 피드백 확장을 끄기로 할 때.
### 지킬 것
- 에이전트는 사용자가 고른 유형을 바꾸지 않습니다.
- 답의 첫 줄은 정해진 말 하나로만 시작하고, 한 답에 고친 것과 고칠 것을 섞지 않습니다.
- 시안을 빼도 원문 · 사용자의 답 · 코멘트와 전후 그림은 지우지 않습니다.
- 재처리만 재처리 횟수로 셉니다.
### 결정
- **답 첫 줄은 정한 말 하나로 한다.** (2026-10-21)
  - 출처: #214
- **승인과 진행을 가르는 기준을 적는다.** (2026-11-10)
  - 출처: #412
- **피드백에서 시안을 본다: 작은 그림 · 크게 넘겨 보기 · html 새 창 · 그 자리에서 진행 · 논의.** (2026-11-19)
  - 출처: #484
- **크게 본 시안 옆에 원문과 주고받은 대화를 보인다.** (2026-11-23)
  - 까닭: 논의할 때 이력이 보이지 않았다.
  - 출처: #652
- **에이전트가 쓰지 않을 시안을 피드백 답에서 뺄 수 있다.** (2026-11-24)
  - 출처: #679
- **크게 본 창의 위 줄을 그림 쪽과 대화 쪽으로 나누고 경계선을 둔다. 판단 단추는 그림 쪽에 둔다.** (2026-12-23)
  - 까닭: 판단하는 것은 그림이고, 두 칸의 경계가 보이지 않았다.
  - 다시 볼 때: 크게 본 창의 위 줄에 단추가 더 들어올 때.
  - 출처: 사용자 결정(12/23 「버튼의 위치가 대화쪽보다는 시안쪽이 낫지 않아?」)
- **완료 조건이 일부만 된 반영은 「일부 반영」으로 나누고, 완료로 닫지 않는다.** (2026-12-23)
  - 까닭: 조건이 남은 항목도 「반영 확인」으로 보여, 남은 일을 둔 채 닫을 수 있었다.
  - 다시 볼 때: 필요 없는 조건 때문에 닫지 못하는 항목이 쌓일 때.
  - 출처: 사용자 결정(12/23 「완료 조건이 다 체크되지 않았다면 피드백은 완료된 것이 아닌 것으로 하자」)
- **일부 반영에서는 통과한 조건만 승인할 수 있고, 남은 조건은 그 피드백에 남는다.** (2026-12-26)
  - 까닭: 된 부분까지 승인할 수 없어 PR이 합쳐지지 못했다.
  - 다시 볼 때: 남은 조건을 잊은 채 오래 열려 있는 항목이 쌓일 때.
  - 출처: 사용자 결정(12/26 「추천대로 진행」)
- **에이전트가 확인할 수 없는 완료 조건은 「내가 확인」으로 나누고, 그것만 남으면 닫을 수 있다.** (2026-12-28)
  - 까닭: 고칠 것이 없는데도 「남은 n개 진행」이 같은 대화를 되풀이해 깨웠다.
  - 다시 볼 때: 에이전트가 직접 확인할 수 있는 조건에 「내가 확인」을 다는 일이 보일 때.
  - 출처: 사용자 결정(12/28 피드백 「일부 반영」, 시안 user-check-after로 진행)
- **크게 본 시안은 탭 대신 제목과 목록으로 고르고, 목록은 왼쪽에 고정할 수 있다.** (2027-01-01)
  - 까닭: 시안마다 탭이 늘어 위 줄이 두 줄이 되고, 다시 붙인 같은 이름의 시안을 가릴 수 없었다.
  - 다시 볼 때: 고정한 목록 때문에 그림이 너무 작다는 말이 나올 때.
  - 출처: 사용자 결정(1/1 피드백 「제목과 목록 방식으로 하자」, 시안 gallery-pick-a와 b를 합침)

<!-- en -->
- Feedback is handled by the kind the user picked when they left it (fix, question, suggestion). Agents do not change the kind.
- The first line of an answer starts with exactly one phrase from the table above (10/21), followed by the grounds (PR number, picture, screen name). One answer never mixes what was fixed with what is still to fix. A partial fix says "Fixed" for the fixed part and asks about the rest separately.
- Addresses (https://…) in answers, records and memos open in a new window when clicked, everywhere (11/30). A full stop, closing bracket or Korean particle right after an address stays out of the link.
- When an agent attaches mockups to a handling or an answer, they show under it as small pictures with names (11/19). The user sees them large and pages through them, and when there is an html it shows in place so they can scroll and click it (the picture shows only when there is no html). The html also opens in a new window.
- Before/after pictures and mockups open in one window (11/23). That window always shows the item's original text and conversation, so the user answers while reading the history. The conversation starts at the last message (12/23); earlier messages are above it. When the last message is taller than the pane, it shows from its first line. Folding the conversation stays the next time they open it.
  - With mockups, the top row shows only the current mockup's title and "2/3" (1/1). Pressing the title opens a list of small pictures, titles and file names, and "Pin to the left" keeps it beside the picture. The pin is remembered, and at 720px or narrower only the opening list is used. The title is the mockup html's title, or the file name when it has none. When a mockup of the same name is attached again, only the newest shows and the earlier ones fold under "Earlier versions". ← → skip the folded ones. With only before/after pictures it stays a button group.
  - When the user answers while viewing before/after pictures, they pick Proceed, Ask, Discuss or Revise (Approve when it fits), and "After picture:" goes in front of what they send.
  - When the user answers while viewing a mockup on an answer that waits for their call, they type in the box and send "Discuss" with ↑, or press "Go ahead with this mockup" below. The mockup's name goes in front of what they send.
  - This view is the same picture + conversation part as agent conversations (12/18). Turn on "Ask" in the pill bar of the top row (12/22), then click the picture for a point or drag for an area, and an input opens beside it. "Collect" adds it as a numbered chip above the reply box, and its position (% and pixels of the picture) and words go as a line at the end of the sent text. "Send" sends it right away: as "Discuss" for a mockup and "Ask" for a before/after picture, never as an approval or a go-ahead. There is no "Ask" while the agent's answer is pending or on pictures of past handling.
  - With auto handling on (12/23), beside the picture is the agent conversation that handles the item, as it is, and comments on the picture go there too. It shows the same messages in the same order as the conversation on the Feedback screen (including the earlier ones the Feedback screen folds), and a test (`apps/web/src/FeedbackTwoViews.test.tsx`) draws both from the same data and compares them (12/25). "Report vN" and "Go ahead" ("Confirm · close" on a result answer) are at the right end of the picture side of the top row. While a mockup is shown, "Go ahead" becomes "Go ahead with card-b", with that mockup's name, and pressing it records the name (1/2). When a newer version than the one on screen exists, it cannot be pressed until the user sees that version. When the conversation first opens while the view is open, the side part does not change, so the picture and the text being written stay; the conversation is there the next time the view opens.
- Mockups the user will not use are taken off that item's answers when they ask the agent (11/24). The original text, the user's answers, comments and the before/after pictures stay.
- Approve, Proceed and Revise mean different things (11/9, 11/10).
  - Approve closes the item with the current result, so it appears only on answers that report a result (Fixed, Answered, Declined, Later) and leaves the agent nothing more to do.
    - A partly done item cannot be approved as a whole (12/23). It is a fix that still has a done-when line neither passed in the pull request nor checked in the app. Its state shows how many passed in the pull request, like "Partly done PR 7/9" ("Partly done · Passed in PR 7/9" on the stage line) (12/25: this is not the number of ✓; a ✓ needs the fix to be in the running app), and it does not become done as days pass. "Go ahead" has the agent finish the rest, and Edit report removes a condition the user does not need. "Approve n passed" approves only the conditions that passed (12/26). The waiting pull request is merged, approved conditions get a ✓, the rest say "Left", and the item stays open. When every condition passes it is "Check result". Items approved before this stay done.
    - A condition the agent cannot check (such as the installed Mac app window) is marked "I check" (12/28). When only those are left, the item is "Check result", and pressing "Confirm · close" is that check. They are not counted in "Passed in PR n/m" or "Go ahead with n left". While the fix is not in the app yet, "Approve n passed" is there too, so the pull request can be merged first without closing the item.
  - Proceed gives the agent work. On an answer that asks the user to decide (Needs your call, Agreed) it means build it as asked; on a result answer it means the result is right, go further in this direction. Any text the user adds (cautions, scope, which option) is followed as an instruction, and the answer becomes "Fixed" when done.
  - Revise means the result is wrong, do it again, and counts as a revision. Proceed does not.
### Purpose
- Know the result without opening the agent's answer, and never be confused about what the user needs to answer.
### Intent
- The user sets the kind, answers start with a fixed phrase, and Approve, Proceed and Revise each have one meaning.
### Done when
- The user actually uses feedback answers and mockup viewing in their research.
- The user knows the result from the first line of an answer alone.
- The user reads the history beside a large mockup and sends "Go ahead with this mockup" or "Discuss".
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to turn the Feedback extension off.
### Keep
- Agents do not change the kind the user picked.
- The first line of an answer starts with exactly one fixed phrase, and one answer never mixes what was fixed with what is still to fix.
- Taking a mockup off does not delete the original text, the user's answers, comments or the before/after pictures.
- Only Revise counts as a revision.
### Decisions
- **The first line of an answer is one fixed phrase.** (2026-10-21)
  - Source: #214
- **Write down the line between Approve and Proceed.** (2026-11-10)
  - Source: #412
- **View mockups in feedback: small pictures, paging through them large, html in a new window, Proceed or Discuss in place.** (2026-11-19)
  - Source: #484
- **Show the original text and the conversation beside a large mockup.** (2026-11-23)
  - Why: the history was not visible during a discussion.
  - Source: #652
- **Mockups the agent will not use can be taken off feedback answers.** (2026-11-24)
  - Source: #679
- **The top row of the large view splits into a picture side and a conversation side with border lines, and the decision button is on the picture side.** (2026-12-23)
  - Why: what the user decides on is the picture, and the edge between the two parts did not show.
  - Revisit when: more buttons come into the top row of the large view.
  - Source: the user's decision (12/23)
- **A fix with only some done-when conditions met is "Partly done" and cannot be closed as done.** (2026-12-23)
  - Why: items with conditions left also showed as "Check result", so they could be closed with work left.
  - Revisit when: items pile up that cannot be closed because of conditions no one needs.
  - Source: the user's decision (12/23)
- **On a partly done item the user can approve only the conditions that passed, and the rest stay on that feedback.** (2026-12-26)
  - Why: the finished part could not be approved either, so its pull request could not be merged.
  - Revisit when: items with forgotten conditions stay open and pile up.
  - Source: the user's decision (12/26)
- **Done-when conditions the agent cannot check are marked "I check", and an item with only those left can be closed.** (2026-12-28)
  - Why: "Go ahead with n left" kept waking the same conversation although there was nothing to fix.
  - Revisit when: agents mark conditions "I check" that they could check themselves.
  - Source: the user's decision (12/28)
- **Large mockups are picked by a title and a list instead of tabs, and the list can be pinned to the left.** (2027-01-01)
  - Why: each mockup added a tab until the top row took two lines, and mockups attached again under the same name could not be told apart.
  - Revisit when: the pinned list makes the picture too small.
  - Source: the user's decision (1/1)
