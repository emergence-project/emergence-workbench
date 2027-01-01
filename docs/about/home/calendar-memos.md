---
id: calendar-memos
card: feature
tier: core
status: done
definition: layout/settings
component: 한 일 달력
title: { ko: 달력 메모, en: Calendar memos }
goal:
  ko: 사용자는 어느 프로젝트에도 속하지 않는 생각을 홈에 적어 두고, 할 일이 되면 피드백 제안으로 옮긴다.
  en: The user jots down thoughts that belong to no project on Home, and moves them to a feedback suggestion when they become to-dos.
summary:
  ko: 어디에도 속하지 않는 앱 메모의 한 목록입니다. 홈의 위젯 「달력 메모」에 있고, 누르면 달력 · 메모 페이지에서 크게 읽고 고칩니다. 에이전트도 도구로 적고 고치고, 사용자는 고친 것을 되돌립니다. 할 일이 되면 피드백 제안으로 옮깁니다. 메모는 개인 저장소로 맥 사이에 함께 보입니다.
  en: The one list of loose app memos that belong nowhere. It is the Home widget "Memos", and clicking a memo opens it on the calendar and memos page to read and edit. Agents can write and edit memos with tools, and the user can undo an edit. A memo that becomes a to-do moves to a feedback suggestion. Memos show on every Mac through the personal repository.
code: [apps/web/src/DayMemos.tsx, apps/web/src/MemoPage.tsx, apps/web/src/memoParts.tsx, apps/web/src/MemoTags.tsx, apps/web/src/MoveMemo.tsx, apps/web/src/MemoSyncRow.tsx, apps/web/src/useMemos.ts, apps/web/src/memoTitle.ts, apps/server/src/routes/memos.ts, apps/server/src/looseMemos.ts, apps/server/src/mcpMemos.ts, apps/web/src/api/memos.ts]
---
<!-- ko -->
- 어디에도 속하지 않는 메모의 한 목록은 홈의 위젯 「달력 메모」입니다. 기본 배치에서 한 일 달력 오른쪽에 있고, 배치 고치기로 옮기거나 뺄 수 있습니다.
- 위젯이나 한 일 달력의 그날 목록에서 메모를 누르면 달력 · 메모 페이지의 메모 탭(`#/memos/<메모>`)이 열립니다. 연필을 누르면 글이 있던 자리가 넓은 입력란이 됩니다.
- 달력 · 메모 페이지의 「달력 | 메모」 탭은 무엇을 넓게 볼지만 고릅니다. 넓은 창에서는 달력과 메모가 늘 함께 보입니다(12/28).
  - **달력** — 한 달 달력이 넓고, 오른쪽에 고른 날의 목록과 메모 목록이 있습니다. 메모를 누르면 오른쪽에서 읽고 고칩니다. 「넓게 보기」를 누르면 메모 탭으로 갑니다. 달력에 보이는 것은 [한 일 달력](#/about/home/work-calendar)이 설명합니다.
  - **메모** — 메모 글이 넓고, 왼쪽에 작은 달력과 메모 목록이 있습니다. 점이 있는 날을 누르면 그날 메모만 보이고, 다시 누르거나 「모두 보기」를 누르면 모두 보입니다.
  - 좁은 창(900px까지)과 폰에서는 탭마다 하나씩 보입니다.
- 목록은 제목과 태그만 보입니다. 제목은 글의 첫 줄이고, 태그는 글에 적은 `#말`입니다. 둘 다 글에서 읽으므로 따로 저장하지 않습니다. `#123` 같은 번호는 태그가 아닙니다. 메모를 열면 첫 줄이 제목으로, 그 줄의 태그가 알약으로 보입니다.
- 에이전트는 도구로 메모를 읽고(`day_memo_list`) 적고(`day_memo_add`) 고칩니다(`day_memo_edit`). 모든 대화에서 허락을 묻지 않고 쓸 수 있습니다. 끝냄 · 옮기기 · 삭제 도구는 없습니다. 그새 바뀐 메모는 덮어쓰지 않습니다.
- 에이전트가 고친 메모에는 「Claude가 고침」이 보입니다. 열면 더한 말은 바탕색으로, 지운 말은 줄을 그어 보이고, 고치기 전 글을 보거나 되돌릴 수 있습니다. 사용자가 글을 고치면 표시가 사라집니다. 에이전트가 새로 적은 메모는 「Claude가 적음」으로 보입니다.
- 프로젝트에 속한 메모는 그 프로젝트의 기록에 있으니, 여기에는 잡다한 앱 메모만 둡니다.
- 위젯의 제목을 누르면 달력 · 메모 페이지의 메모 탭이 열립니다. 머리줄의 ＋(메모 적기)를 눌러야 입력란이 열립니다(⌘↵ 저장, 내용 없이 Esc는 닫기). 적던 글은 홈을 떠났다 와도 남습니다.
- 달력과 메모 목록 사이의 태그 띠에서 태그를 누르면 그 태그의 메모만 보입니다. 다시 누르거나 「모두」를 누르면 풀립니다. 「태그 없음」도 고를 수 있습니다. 메모에 적은 태그만 나오고, 태그가 하나도 없으면 띠가 없습니다.
  - 띠는 늘 한 줄입니다. 많이 쓴 태그부터 드는 만큼 보이고, 나머지는 「+n」에서 찾아 고릅니다. 나머지에서 고른 태그는 「모두」 바로 뒤에 보입니다.
- 연 메모의 「+ 태그」에서 전에 쓴 태그를 고르거나 새로 적으면 메모 첫 줄에 `#말`로 들어갑니다. 첫 줄이 코드 · 수식 · 표면 그 위에 새 줄로 둡니다. 고른 표시를 끄면 그 태그가 글에서 모두 빠지고, 알림에서 되돌립니다.
- 메모마다 ⋯에 수정 · 옮기기… · 끝냄 · 삭제가 있습니다. 메모 페이지의 목록에서는 줄을 가리키면 ⋯이 나오고, 마우스가 없으면 늘 보입니다. 끝낸 메모는 「끝냄 n」에 모이고 거기서 다시 열 수 있습니다. 삭제는 되돌릴 수 없어 한 번 묻습니다. 그 메모만 지우고, 지우기 전 글은 개인 저장소의 git 이력에만 남습니다.
- 「옮기기…」는 옮길 곳을 고르는 창을 엽니다. 옮긴 메모는 목록에서 빠지고, 옮긴 곳으로 가는 링크가 잠깐 뜹니다. 저장하지 않은 글이 있는 메모는 먼저 저장하거나 취소해야 옮깁니다.
  - **프로젝트의 기록** — 그 프로젝트 전체의 기록에 「메모」로 적힙니다. 쓴 때는 옮긴 때가 됩니다. 글에 `@`로 부른 에이전트가 있어도 묻지 않고 메모로 둡니다. 적지 못하면 메모는 그대로 남습니다.
  - **피드백 제안** — 메모가 할 일이 되면 고릅니다. 메모는 피드백의 「제안」(부위 「홈 › 한 일 달력 › 달력 메모」)이 됩니다. 사용자가 직접 누른 것이라 피드백 화면에서 남긴 것과 같이 적히고 다시 확인을 묻지 않습니다.
- 메모는 피드백 폴더 안 `memos/`에 날짜 파일로 둡니다. 그래서 개인 저장소로 맥 사이에 함께 보이고, 두 컴퓨터가 따로 더하거나 고쳐도 합칠 때 잃지 않습니다(형식과 합치는 까닭은 `docs/feedback/README.md` 8절). 개인 저장소가 없는 앱은 이 컴퓨터에만 두고, 관리자에게 보내기에는 넣지 않습니다.
- 메모가 사용자의 컴퓨터 모두에서 보이는지는 계정 › 캘린더와 메모의 「메모」 줄에 보입니다. 맞추지 못했으면 까닭과 「동기화하기」가, 개인 저장소가 없으면 「개인 저장소 정하기」가 보입니다. 설치판에서는 메모가 이 컴퓨터에만 있다고 적습니다.
### 목적
- 어느 프로젝트에도 속하지 않는 생각은 적어 둘 자리가 없어 흩어집니다.
### 의도
- 홈에 잡다한 앱 메모의 한 목록을 두고, 할 일이 되면 예정 사항의 정본인 피드백으로 옮깁니다.
### 종결 조건
- 사용자는 달력 메모를 실제 연구에 쓴다.
- 사용자가 한 맥에서 적은 메모가 다른 컴퓨터에서도 보인다.
- 사용자는 할 일이 된 메모를 한 번에 피드백 제안으로 옮긴다.
### 범위 밖
- 프로젝트에 속한 메모는 여기에 두지 않습니다. 그 프로젝트의 기록에 둡니다.
### 중단 조건
- 사용자가 잡다한 메모를 앱 밖에 두는 편이 낫다고 판단할 때.
### 지킬 것
- 예정 사항의 정본은 피드백 하나입니다. 할 일이 된 메모는 피드백으로 옮기고 목록에서 뺍니다.
- 두 컴퓨터가 따로 더하거나 고친 메모는 합칠 때 잃지 않습니다.
- 메모는 관리자에게 보내기에 넣지 않습니다.
- 삭제는 사용자만 합니다. 한 번 묻고, 그 메모만 지웁니다.
- 에이전트가 고친 메모는 고치기 전 글을 보고 되돌릴 수 있습니다.
### 결정
- **홈 한 일 달력 아래에 어디에도 속하지 않는 메모를 적고, 할 일이 되면 피드백 제안으로 옮긴다.** (2026-12-01)
  - 까닭: 예정 사항의 정본은 피드백 하나다.
  - 출처: #923
- **달력 메모를 홈 위젯으로 바꾼다. 그 전에는 달력 아래 네 칸 전체에 있었다.** (2026-12-06)
  - 출처: #1065
- **메모를 누르면 창이 아니라 메모 페이지에서 읽고 고친다.** (2026-12-26)
  - 까닭: 긴 메모를 읽기 좋고, 여러 메모를 이어서 볼 수 있다.
  - 다시 볼 때: 홈을 떠나지 않고 메모를 고치고 싶다는 말이 나올 때.
  - 출처: 사용자 결정 (12/26)
- **메모 페이지를 달력 · 메모 페이지로 넓힌다. 탭은 무엇을 넓게 볼지만 고르고, 넓은 창에서는 둘이 늘 함께 보인다.** (2026-12-28)
  - 까닭: 달력과 메모를 함께 보는 자리가 없었다. 날짜로 메모를 찾고, 달력을 보며 메모를 적는다.
  - 다시 볼 때: 한쪽만 넓게 보고 싶다는 말이 나올 때.
  - 출처: 사용자 결정 (12/28)
- **에이전트가 달력 메모를 읽고 적고 고친다. 고친 것은 표시하고 되돌릴 수 있으며, 삭제는 사용자만 한다.** (2026-12-28)
  - 까닭: 사용자가 대화에서 시킨 메모를 손으로 옮겨 적어야 했다. 되돌릴 수 있는 일이라 허락을 묻지 않는다.
  - 다시 볼 때: 시키지 않은 메모가 쌓이거나 고친 것을 자주 되돌릴 때.
  - 출처: 사용자 결정 (12/28)
- **메모는 자유 태그로 나누고, 「옮기기…」로 프로젝트의 기록이나 피드백 제안으로 옮긴다.** (2027-01-01)
  - 까닭: 태그는 글 속의 `#말`이라 따로 저장하거나 관리할 것이 없다. 전에는 피드백 제안으로만 옮길 수 있어, 프로젝트의 메모가 된 것은 다시 적어야 했다. 할 일의 정본은 그대로 피드백이다.
  - 다시 볼 때: 같은 뜻의 태그가 여럿으로 갈라지거나, 다른 곳으로도 옮기고 싶을 때.
  - 출처: 사용자 결정 (1/1)
- **태그는 달력과 목록 사이의 띠에 한 줄로 늘어놓고, 들지 않는 것은 「+n」에 넣는다.** (2027-01-01)
  - 까닭: 띠가 달력과 목록을 나누고, 자주 쓰는 태그를 한 번에 고른다. 태그가 아주 많아져도 목록을 밀어내지 않는다.
  - 다시 볼 때: 「+n」에서 고르는 일이 띠에서 고르는 일보다 잦을 때.
  - 출처: 사용자 결정 (1/1)

<!-- en -->
- The one list of memos that belong nowhere is the Home widget "Memos". The default layout puts it to the right of the activity calendar, and Edit layout can move or remove it.
- Clicking a memo in the widget or in a day's list of the activity calendar opens the Memos tab of the calendar and memos page (`#/memos/<memo>`). The pencil turns the place of the text into a wide input.
- The "Calendar | Memos" tabs of that page only choose what is wide. In a wide window the calendar and the memos always show together (12/28).
  - **Calendar** — the month calendar is wide, with the picked day's list and the memo list on the right. Clicking a memo opens it on the right to read and edit. "Open wide" goes to the Memos tab. [Activity calendar](#/about/home/work-calendar) describes what the calendar shows.
  - **Memos** — the memo text is wide, with a small calendar and the memo list on the left. Clicking a day with a dot shows only that day's memos; clicking it again or "Show all" shows every memo.
  - A narrow window (up to 900px) and a phone show one of them per tab.
- The list shows only titles and tags. The title is the first line of the text, and a tag is a `#word` written in the text. Both are read from the text, so nothing extra is saved. A number such as `#123` is not a tag. In an open memo the first line shows as its title and the tags of that line as pills.
- Agents read (`day_memo_list`), write (`day_memo_add`) and edit (`day_memo_edit`) memos with tools. Every conversation can use them without asking. There is no tool to finish, move or delete a memo. A memo that changed in the meantime is not overwritten.
- A memo an agent edited shows "Edited by Claude". When opened, added words have a background and removed words are struck through, and the user can see the text before the edit or undo it. The mark goes away when the user edits the text. A memo an agent wrote shows "Written by Claude".
- A project's memos already live in that project's records, so this list holds only loose app memos.
- Clicking the widget's title opens the Memos tab of the calendar and memos page. The input opens only when the user presses ＋ (Write a memo) in the header (⌘↵ saves; Esc closes it when empty). What the user was writing stays even if they leave Home.
- Clicking a tag in the tag row between the calendar and the memo list shows only the memos with that tag. Clicking it again or "All" clears it. "No tag" is a choice too. Only tags written in memos appear, and without any tag the row is not there.
  - The row is always one line. It shows as many tags as fit, the most used first, and the rest are found and picked in "+n". A tag picked there shows right after "All".
- "+ Tag" in an open memo picks a tag used before or takes a new one, and writes it as `#word` on the memo's first line. When the first line is code, math or a table, the tag goes on a new line above it. Unchecking a tag removes it everywhere in the text, and the notice offers Undo.
- The ⋯ of each memo has Edit · Move… · Mark done · Delete. In the list of the memos page ⋯ appears when the pointer is on a row, and always without a mouse. Done memos gather in "Done n", where the user can reopen them. Delete cannot be undone, so it asks once. Only that memo goes; its text stays only in the git history of the user's personal repository.
- "Move…" opens a dialog to pick a place. A moved memo leaves the list, and a link to its new place shows for a moment. A memo with unsaved text must be saved or cancelled first.
  - **Project records** — the memo is written as a "Memo" in the records of the whole project. Its time becomes the time of the move. An agent called with `@` in the text is not asked. If it cannot be written, the memo stays.
  - **Feedback suggestion** — for a memo that becomes a to-do. The memo becomes a feedback "Suggestion" (part "Home › Activity calendar › Calendar memos"). Because the user pressed it themselves, it is written the same way as feedback left on the Feedback screen and is not asked about again.
- Memos are kept as dated files in `memos/` inside the feedback folder. So they show on every Mac through the user's personal repository, and nothing is lost when two computers add or edit memos separately (the format and why it merges safely: `docs/feedback/README.md` section 8). Without a personal repository they stay on this computer only, and they are never sent to the administrator.
- The Memos row under Account › Calendar and memos shows whether memos show on all the user's computers. It shows the reason and "Sync now" when a sync failed, and "Choose a repository" when there is no personal repository. In the installed app it says the memos are only on this computer.
### Purpose
- Thoughts that belong to no project have no place to be written down, so they get scattered.
### Intent
- Keep one list of loose app memos on Home, and move a memo that becomes a to-do to feedback, the source of truth for planned work.
### Done when
- The user actually uses calendar memos in their research.
- A memo the user writes on one computer shows on their other Macs.
- The user moves a memo that became a to-do to a feedback suggestion in one step.
### Out of scope
- A project's memos do not go here. They go in that project's records.
### Stop when
- The user decides it is better to keep loose memos outside the app.
### Keep
- Feedback is the one source of truth for planned work. A memo that becomes a to-do moves to feedback and leaves the list.
- Memos that two computers add or edit separately are not lost when they merge.
- Memos are never sent to the administrator.
- Only the user deletes a memo. Delete asks once and removes only that memo.
- For a memo an agent edited, the user can see the text before the edit and undo it.
### Decisions
- **Memos that belong nowhere are written under the activity calendar on Home, and move to a feedback suggestion when they become to-dos.** (2026-12-01)
  - Why: feedback is the one source of truth for planned work.
  - Source: #923
- **Calendar memos become a Home widget. Before, they spanned all four columns under the calendar.** (2026-12-06)
  - Source: #1065
- **Clicking a memo opens the memos page to read and edit it, not a dialog.** (2026-12-26)
  - Why: a long memo is easier to read, and the user can go through several memos in a row.
  - Revisit when: someone wants to edit a memo without leaving Home.
  - Source: user decision (12/26)
- **The memos page grows into the calendar and memos page. Its tabs only choose what is wide, and a wide window always shows both.** (2026-12-28)
  - Why: there was no place to see the calendar and the memos together. The user finds a memo by its day and writes one while looking at the calendar.
  - Revisit when: someone wants to see only one of them.
  - Source: user decision (12/28)
- **Agents read, write and edit calendar memos. Edits are marked and can be undone, and only the user deletes.** (2026-12-28)
  - Why: the user had to copy over by hand a memo they asked for in a conversation. It can be undone, so it does not ask.
  - Revisit when: memos nobody asked for pile up, or edits are often undone.
  - Source: user decision (12/28)
- **Memos are sorted with free tags, and "Move…" takes them to a project's records or a feedback suggestion.** (2027-01-01)
  - Why: a tag is a `#word` in the text, so there is nothing extra to save or manage. Before, a memo could only move to feedback, and one that belonged to a project had to be written again. Feedback stays the source of truth for to-dos.
  - Revisit when: tags with the same meaning split, or the user wants to move memos elsewhere.
  - Source: user decision (1/1)
- **Tags sit in one line in the row between the calendar and the list, and those that do not fit go in "+n".** (2027-01-01)
  - Why: the row separates the calendar from the list, and a tag used often takes one click. Even with very many tags it does not push the list down.
  - Revisit when: tags are picked from "+n" more often than from the row.
  - Source: user decision (1/1)
