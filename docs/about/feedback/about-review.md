---
id: about-review
card: feature
tier: default
status: done
definition: ext/feedback
title: { ko: 소개 확인과 고치기, en: Reviewing and fixing the About }
goal:
  ko: 사용자는 소개를 고친 업데이트마다 바뀐 문장을 보고 승인하거나 의견을 보내고, 고칠 글을 모아 피드백으로 보낸다.
  en: For each update that changed the About, the user sees the changed sentences and approves them or sends a comment, and collects text to fix and sends it as feedback.
summary:
  ko: 소개의 이력은 절을 고친 업데이트마다 한 장이고, 사용자가 승인해야 그 절이 「확인함」이 됩니다. 전후 보기는 바뀐 문장을 하이라이트하고, 문장마다 의견을 보냅니다. 수정은 본문을 고르기로 바꿔 고친 글을 모아 피드백으로 보내고, 반영되면 다시 확인 전이 됩니다.
  en: The About history has one card per update that changed a section, and a section becomes "Reviewed" only after the user approves. Before and after highlights the changed sentences, and the user can comment on each sentence. Edit turns the text into picking, collects edited text and sends it as feedback, and once applied the section is not reviewed again.
code:
  - apps/web/src/AboutHistorySide.tsx
  - apps/web/src/AboutFix.tsx
  - apps/web/src/AboutInfo.tsx
  - apps/web/src/aboutChecks.ts
  - apps/web/src/aboutSent.ts
  - apps/server/src/aboutChecks.ts
  - apps/web/src/api/about.ts
---
<!-- ko -->
- 이력은 이 쪽을 고친 업데이트마다 카드 하나입니다(11/20). 업데이트 하나가 절 여럿을 고쳤으면 절마다 한 장이고, 최근이 위입니다. 카드에는 업데이트 제목과 그 업데이트가 바꾼 것(커밋에 적은 요약의 앞 셋)이 보입니다.
- 이력에는 확인 전 카드만 바로 보이고, 확인한 것은 지우지 않고 맨 아래 「확인한 것 n」 한 줄로 접힙니다(12/23). 펼치면 업데이트마다 한 줄이고, 절 여럿을 고친 업데이트는 「절 2개」처럼 한 줄로 합칩니다. 지난달까지의 것은 달마다 접힙니다. 줄을 누르면 그 자리에서 카드로 펼쳐져 전후를 봅니다.
- 확인은 카드마다 받습니다. 「승인」을 누르면 카드가 「확인한 것」으로 옮겨 가고 카드에 승인한 날이 남고, 한 절의 카드가 모두 확인되면 그 절이 확인함이 됩니다. 확인하지 않은 카드가 있는 절에는 「확인 전」이 저절로 붙습니다.
  - 확인 전 표시(절 제목 옆 · 쪽 목록 · 머리줄의 수 · 기본정보)를 누르면 이력이 열려 그 절의 가장 최근 확인 전 카드로 갑니다. 이렇게 연 이력은 기억하지 않아, 다음에 소개를 열면 고른 보기로 열립니다.
  - 에이전트의 물음이 있는 절은 그 절의 가장 최근 확인 전 카드 안에 물음이 한 줄로 보입니다.
  - 머리줄의 수는 확인 전인 절 수이고, 레일 「앱 문서」 단추에도 같은 수가 옅게 보입니다. 결정을 기다리는 규칙 · 실험이 있으면 그 수가 대신 주황으로 보입니다. 확인 전인 절은 알림 종의 답할 것에 들지 않습니다. 수는 「승인」을 눌러야 줄고, 의견을 보내도 줄지 않습니다.
- 「의견 보내기」로 적은 글은 피드백으로 남습니다(11/20). 보낸 의견은 카드 아래에 의견마다 한 줄로 남고, 처리 상태와 「내 차례」 표시가 붙으며, 피드백 화면의 그 항목으로 갑니다(11/30). 피드백 기록에서 읽으므로 소개를 새로 열어도 남습니다.
- 전후 보기: 카드를 누르면 본문이 그 절로 가고, 그 업데이트가 바꾼 문장(그 업데이트 전후 소개 글을 비교해 새로 생긴 문장)에 노란 하이라이트가 붙습니다(11/20). 요약은 전체로 펼쳐집니다.
  - 확인 전 카드면 요약 줄마다 그 문장을 인용한 의견 하나를 피드백으로 남깁니다. 보낸 줄은 사용자 차례가 아니므로 주황이 아니라 진한 회색으로 남습니다(12/2).
  - 그림 · 표 모양 · 업데이트 번호만 바꾼 업데이트는 바꾼 문장이 없다고 적힙니다.
  - 소개와 업데이트는 1대1이라(10/15), 그 업데이트 번호와 설정 › 업데이트 이력의 「소개」 칸이 서로 가리킵니다.
- 수정: 켜면 본문이 피드백 모드처럼 고르기가 됩니다(11/20). 소개는 그 자리에서 고치지 않고 고친 글을 보냅니다.
  - 그림 속 상자 · 표 칸 · 문단 어디든 고를 수 있고, 그 누름은 본문의 링크로 넘어가지 않습니다.
  - 고친 글을 「담기」로 여러 곳 모으고, 글로 고치기 어려운 것(줄 더하기 · 순서 바꾸기)은 「바라는 점」에 적어, 한 번에 피드백으로 보냅니다. 보낸 뒤 그 피드백 항목으로 갑니다(11/30).
  - 담은 곳 · 바라는 점 · 담기 전에 적던 글은 다른 절 · 쪽 · 탭으로 가도 남아, 여러 쪽의 고칠 곳을 모아 보냅니다(11/26 · 11/27).
  - 담은 곳마다 자리 · 전 · 후가 피드백으로 남고, 다음 피드백 처리 때 반영되며, 고친 업데이트가 이력에 카드로 생깁니다.
- 반영 대기: 고쳐 보낸 절에는 「반영 대기」가 붙습니다. 그 글을 반영한 업데이트가 들어오면 사라지고, 그 줄은 다시 확인 전이 됩니다.
- 확인 기록은 피드백처럼 개인 저장소의 `feedback/about.yaml`에 두고 올립니다. 줄마다 확인한 것은 절 기록의 `ok`(업데이트 번호 → 날짜)에, 절 전체를 확인한 것은 `checked`(그때의 마지막 업데이트)에 적습니다. 예전 절 확인은 그때까지의 업데이트를 모두 확인한 것으로 읽고, 절 이름을 바꿔도 옛 이름으로 적은 확인이 이어집니다.
- 내려받은 앱은 확인 기록(피드백 폴더)과 업데이트 날짜(앱 저장소)가 없어, 확인 상태와 날짜가 보이지 않습니다.
### 목적
- 에이전트가 소개를 고칠 때마다 사용자가 바뀐 문장을 확인해, 소개가 사용자가 승인한 것만 담게 합니다.
### 의도
- 소개는 사용자가 그 자리에서 고치지 않고, 고칠 글을 피드백으로 보내 에이전트가 반영합니다. 반영된 것은 다시 사용자가 확인합니다.
### 종결 조건
- 사용자는 소개 확인과 고치기를 실제 연구에 쓴다.
- 사용자는 확인 전인 절에서 바뀐 문장을 하이라이트로 보고 승인한다.
- 사용자는 여러 쪽의 고칠 글을 모아 한 번에 피드백으로 보내고, 반영된 뒤 그 절이 다시 확인 전이 되는 것을 본다.
### 범위 밖
- 소개 본문을 그 자리에서 바로 고치는 것. 11/20에 고친 글을 보내는 방식으로 바꿨습니다.
### 중단 조건
- 사용자가 소개를 업데이트마다 확인하지 않기로 할 때.
### 지킬 것
- 확인은 사용자가 합니다. 대화에서 사용자가 결과를 보고 승인한 업데이트만 에이전트가 그 줄을 확인함으로 적고(12/1), 그 밖에는 에이전트가 확인을 달거나 떼지 않습니다.
- 수는 「승인」을 눌러야 줄고, 의견을 보내도 줄지 않습니다.
- 고친 글이 반영되면 그 줄은 다시 확인 전이 됩니다.
- 확인 기록은 개인 저장소의 `feedback/about.yaml`에 둡니다.
### 결정
- **끝난 피드백의 결정을 디자인 원칙과 소개에 정본으로 적는다.** (2026-10-31)
  - 출처: #346
- **소개 절마다 확인함 · 확인 전 · 반영 대기를 두고 이력을 본다.** (2026-11-13)
  - 출처: #433
- **절마다 연필 대신 머리줄의 수정 모드로 고친다.** (2026-11-19)
  - 출처: #472
- **이력을 업데이트마다 줄로 보이고 바꾼 문장을 하이라이트하며, 「수정」에서 요소를 눌러 고친 글을 보낸다.** (2026-11-20)
  - 출처: #506
- **「확인 전」을 누르면 이력이 열리고 그 절의 확인할 줄로 간다.** (2026-11-20)
  - 출처: #520
- **「수정」의 담은 곳이 절 · 쪽 · 탭을 바꾸어도 남는다.** (2026-11-26)
  - 출처: #705
- **담기 전에 적던 글도 다른 절을 보아도 남는다.** (2026-11-27)
  - 출처: #752
- **소개 정보 패널 맨 위에 지금 절의 기본정보를 두고, 이력은 머리줄 단추로 연다.** (2026-11-30)
  - 출처: #826
- **대화에서 사용자가 승인한 업데이트는 에이전트가 확인함으로 적는다.** (2026-12-01)
  - 출처: #909
- **확인한 이력은 지우지 않고 접으며, 쌓이면 업데이트마다 한 줄과 달 묶음으로 줄인다.** (2026-12-23)
  - 까닭: 확인한 카드는 매번 볼 필요가 없지만, 언제 왜 바뀌었는지 찾을 때 필요합니다. 버린 안: 확인한 이력 지우기(되찾을 수 없습니다).
  - 다시 볼 때: 접어 둔 이력에서 찾는 업데이트를 사용자가 자주 못 찾을 때.
  - 출처: 피드백 12/22 18:14

<!-- en -->
- History has one card per update that changed this page (11/20). An update that changed several sections has a card per section, newest first. A card shows the update title and what it changed (the first three lines of the summary written in the commit).
- History shows only the cards not reviewed; reviewed ones are not deleted but fold into one "Reviewed n" line at the bottom (12/23). Unfolded, each update is one line, and an update that changed several sections is merged into one line such as "2 sections". Those from before this month fold by month. Clicking a line opens it as a card in place, with before and after.
- Review happens per card. "Approve" moves the card into "Reviewed" and leaves the date the user approved on it, and when every card of a section is reviewed, the section is reviewed. A section with a card not reviewed gets "Not reviewed" on its own.
  - Clicking a not-reviewed mark (beside the section title, in the page list, the count in the header row, or the basic info) opens History at that section's newest card not reviewed. History opened this way is not remembered, so About opens next time in the view the user chose.
  - For a section with an agent's question, the question shows on one line in that section's newest card not reviewed.
  - The count in the header row is the number of sections not reviewed; the App docs button on the rail shows the same number as a pale count. When rules or experiments wait for a decision, their number shows in orange instead. Sections not reviewed are not among the bell's things to answer. Only "Approve" lowers the count; sending a comment does not.
- What the user writes with "Send comment" is saved as feedback (11/20). Sent comments stay under the card, one row each, with the handling state and a "Your turn" mark, and lead to that item on the Feedback screen (11/30). They are read from the feedback record, so they stay when the user opens About again.
- Before and after: clicking a card moves the text to that section and puts a yellow highlight on the sentences that update changed (the sentences new in the About text since before that update, 11/20). The summary opens in full.
  - On a card not reviewed, each summary line can get one comment quoting that sentence, saved as feedback. A sent line is not the user's turn, so it stays dark gray, not orange (12/2).
  - An update that only changed figures, table shapes or update numbers says it changed no sentences.
  - About and updates match one to one (10/15), so the update number and the "About" column in Settings › Update history point to each other.
- Edit: turning it on makes the text a place to pick, like feedback mode (11/20). The About is not edited in place; the user sends the edited text.
  - The user can pick a box in a figure, a table cell or a paragraph, and the click does not follow links in the text.
  - "Add" collects edited text from several places, things hard to do as text (adding a row, reordering) go in "Other wishes", and everything is sent as feedback at once. After sending, the user can go to that feedback item (11/30).
  - Added places, wishes and the text the user was typing before Add stay when they move to another section, page or tab, so they can collect places across pages and send them together (11/26, 11/27).
  - Each place is saved as feedback with where, before and after, applied at the next round of feedback handling, and the update that applies it appears as a card in History.
- Waiting to apply: a section the user edited and sent gets "Waiting to apply". It goes away when the update that applies the user's text arrives, and that row is not reviewed again.
- Review records are kept and pushed like feedback, in `feedback/about.yaml` of the personal repository. Rows reviewed one by one go in the section record's `ok` (update number → date), and a whole section reviewed at once goes in `checked` (the last update then). An old section review counts as reviewing every update up to then, and reviews written under a section's old name still count after a rename.
- A downloaded app has no review record (feedback folder) or update dates (app repository), so the review state and dates do not show.
### Purpose
- Each time an agent changes the About, the user checks the changed sentences, so the About holds only what they approved.
### Intent
- The user does not edit the About in place; they send the text to fix as feedback and an agent applies it. What is applied comes back for their review.
### Done when
- The user actually uses About review and fixing in their research.
- The user sees the changed sentences highlighted in a section not reviewed and approves them.
- The user collects text to fix across several pages, sends it as feedback at once, and sees the section become not reviewed again after it is applied.
### Out of scope
- Editing the About text directly in place. It changed to sending edited text on 11/20.
### Stop when
- The user decides not to review the About for each update.
### Keep
- The user does the reviewing. An agent records a row as reviewed only for an update the user looked at and approved in a conversation (12/1); otherwise agents do not add or remove reviews.
- Only "Approve" lowers the count; sending a comment does not.
- When edited text is applied, that row is not reviewed again.
- Review records live in `feedback/about.yaml` of the personal repository.
### Decisions
- **Decisions from finished feedback are written as the source of truth in the design principles and the About.** (2026-10-31)
  - Source: #346
- **Each About section is Reviewed, Not reviewed or Waiting to apply, with a history view.** (2026-11-13)
  - Source: #433
- **Edit through the header row's Edit mode instead of a pencil per section.** (2026-11-19)
  - Source: #472
- **History shows each update as a row with the changed sentences highlighted, and Edit sends text the user fixes by clicking an element.** (2026-11-20)
  - Source: #506
- **Clicking "Not reviewed" opens History at that section's row to review.** (2026-11-20)
  - Source: #520
- **Places added in Edit stay when the section, page or tab changes.** (2026-11-26)
  - Source: #705
- **The text typed before Add also stays when another section is viewed.** (2026-11-27)
  - Source: #752
- **The About Info panel shows the current section's basic info at the top, and History opens from a header row button.** (2026-11-30)
  - Source: #826
- **An update the user approved in a conversation is recorded as reviewed by the agent.** (2026-12-01)
  - Source: #909
- **Reviewed history is folded, not deleted, and shrinks to one line per update and a fold per month as it grows.** (2026-12-23)
  - Why: the user does not need reviewed cards every time, but needs them to find when and why something changed. Rejected: deleting reviewed history (it could not be recovered).
  - Revisit when: the user often fails to find an update in the folded history.
  - Source: feedback 12/22 18:14
