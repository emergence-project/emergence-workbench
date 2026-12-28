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
  ko: 어디에도 속하지 않는 앱 메모의 한 목록입니다. 홈의 위젯 「달력 메모」에 있고, 누르면 메모 페이지에서 크게 읽고 고칩니다. 할 일이 되면 피드백 제안으로 옮깁니다. 메모는 개인 저장소로 맥 사이에 함께 보입니다.
  en: The one list of loose app memos that belong nowhere. It is the Home widget "Memos", and clicking a memo opens it on the memos page to read and edit. A memo that becomes a to-do moves to a feedback suggestion. Memos show on every Mac through the personal repository.
code: [apps/web/src/DayMemos.tsx, apps/web/src/MemoPage.tsx, apps/web/src/useMemos.ts, apps/web/src/memoTitle.ts, apps/server/src/routes/memos.ts, apps/server/src/looseMemos.ts, apps/web/src/api/memos.ts]
---
<!-- ko -->
- 어디에도 속하지 않는 메모의 한 목록은 홈의 위젯 「달력 메모」입니다. 기본 배치에서 한 일 달력 오른쪽에 있고, 배치 고치기로 옮기거나 뺄 수 있습니다.
- 위젯이나 달력의 그날 목록에서 메모를 누르면 메모 페이지(`#/memos/<메모>`)가 열립니다. 왼쪽은 메모 목록, 오른쪽은 고른 메모의 글 전체입니다. 「수정」을 누르면 그 자리가 넓은 입력란이 됩니다. 좁은 화면에서는 목록과 메모를 한 번에 하나씩 보입니다.
- 메모 페이지의 목록은 제목과 태그만 보입니다. 제목은 글의 첫 줄이고, 태그는 글에 적은 `#말`입니다. 둘 다 글에서 읽으므로 따로 저장하지 않습니다. `#123` 같은 번호는 태그가 아닙니다.
- 프로젝트에 속한 메모는 그 프로젝트의 기록에 있으니, 여기에는 잡다한 앱 메모만 둡니다.
- 위젯의 제목을 누르면 메모 페이지가 열립니다. 머리줄의 ＋(메모 적기)를 눌러야 입력란이 열립니다(⌘↵ 저장, 내용 없이 Esc는 닫기). 적던 글은 홈을 떠났다 와도 남습니다.
- 메모마다 수정 · 피드백 제안으로 옮기기 · 끝냄 · 삭제가 있습니다. 끝낸 메모는 「끝냄 n」에 모이고 거기서 다시 열 수 있습니다. 삭제는 되돌릴 수 없어 한 번 묻습니다. 그 메모만 지우고, 지우기 전 글은 개인 저장소의 git 이력에만 남습니다.
- 메모가 할 일이 되면 「피드백 제안으로 옮기기」를 누릅니다. 메모는 피드백의 「제안」(부위 「홈 › 한 일 달력 › 달력 메모」)이 되고, 목록에서 빠지며, 「피드백에서 보기」 링크가 잠깐 뜹니다. 사용자가 직접 누른 것이라 피드백 화면에서 남긴 것과 같이 적히고 다시 확인을 묻지 않습니다.
- 메모는 피드백 폴더 안 `memos/`에 날짜 파일로 둡니다. 그래서 개인 저장소로 맥 사이에 함께 보이고, 두 컴퓨터가 따로 더하거나 고쳐도 합칠 때 잃지 않습니다(형식과 합치는 까닭은 `docs/feedback/README.md` 8절). 개인 저장소가 없는 앱은 이 컴퓨터에만 두고, 관리자에게 보내기에는 넣지 않습니다.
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
- 삭제는 한 번 묻고, 그 메모만 지웁니다.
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

<!-- en -->
- The one list of memos that belong nowhere is the Home widget "Memos". The default layout puts it to the right of the activity calendar, and Edit layout can move or remove it.
- Clicking a memo in the widget or in a day's list of the calendar opens the memos page (`#/memos/<memo>`). The list is on the left and the full text of the picked memo is on the right. "Edit" turns that place into a wide input. On a narrow screen the list and the memo show one at a time.
- The list on the memos page shows only titles and tags. The title is the first line of the text, and a tag is a `#word` written in the text. Both are read from the text, so nothing extra is saved. A number such as `#123` is not a tag.
- A project's memos already live in that project's records, so this list holds only loose app memos.
- Clicking the widget's title opens the memos page. The input opens only when the user presses ＋ (Write a memo) in the header (⌘↵ saves; Esc closes it when empty). What the user was writing stays even if they leave Home.
- Each memo has Edit · Move to a feedback suggestion · Mark done · Delete. Done memos gather in "Done n", where the user can reopen them. Delete cannot be undone, so it asks once. Only that memo goes; its text stays only in the git history of the user's personal repository.
- When a memo becomes a to-do, press "Move to a feedback suggestion". The memo becomes a feedback "Suggestion" (part "Home › Activity calendar › Calendar memos"), leaves the list, and a "View in Feedback" link shows for a moment. Because the user pressed it themselves, it is written the same way as feedback left on the Feedback screen and is not asked about again.
- Memos are kept as dated files in `memos/` inside the feedback folder. So they show on every Mac through the user's personal repository, and nothing is lost when two computers add or edit memos separately (the format and why it merges safely: `docs/feedback/README.md` section 8). Without a personal repository they stay on this computer only, and they are never sent to the administrator.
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
- Delete asks once and removes only that memo.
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
