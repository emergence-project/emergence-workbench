---
id: overview
card: feature
tier: core
status: done
definition: layout/project
component: 현황판
title: { ko: 현황판, en: Dashboard }
goal:
  ko: 사용자는 프로젝트를 열자마자 소개 · 확인할 것 · 할 일 · 주제 · 노트를 한 화면에서 보고, 그 배치를 스스로 고친다.
  en: As soon as the user opens a project, they see its intro, what to check, to-dos, topics and notes on one screen, and change that layout themselves.
summary:
  ko: 프로젝트를 열면 처음 보이는 현황판입니다. 고정 격자에 위젯(소개 · 결과 판정 · 확인할 것 · 할 일 · 주제 · 노트, 더할 수 있는 기록 · 흐름 · 수정 검토 · 작업물)을 놓고, 사용자가 화면에서 옮기고 크기를 바꿉니다.
  en: The board the user sees when the user opens a project. Widgets (intro, results to judge, to check, to-do, topics, notes, plus records, flows, edit review and outputs to add) sit on a fixed grid, and the user moves and resizes them on screen.
code:
  - apps/web/src/OverviewPage.tsx
  - apps/web/src/OverviewWidgets.tsx
  - apps/web/src/projectLayout.ts
  - apps/web/src/parts/WidgetGrid.tsx
  - apps/web/src/styles/parts/widget-grid.css
  - packages/core/src/home-layout.ts
  - apps/web/src/TopicCardView.tsx
  - apps/web/src/NoteCardView.tsx
  - apps/web/src/DocCard.tsx
  - apps/web/src/docPreviewHtml.ts
  - apps/web/src/docPreviewText.ts
  - apps/web/src/pdfThumb.ts
  - apps/web/src/styles/parts/doc-card.css
  - apps/web/src/styles/overview.css
  - apps/server/src/routes/researches.ts
  - packages/core/src/ui-settings.ts
mcp: [project_status, overview]
---
<!-- ko -->
- 현황판은 열린 탭이 없을 때 보이는 기본 화면입니다. 따로 된 탭이 아닙니다.
- 현황판은 칸 크기가 고정된 위젯 격자입니다(12/5). 위젯 크기는 칸 × 줄입니다.
  - 본문이 넓으면(카드 다섯 장이 들어가는 폭) 칸을 늘리지 않고 5칸으로 폅니다. 사이드바를 접어도 카드 크기가 비슷하게 남습니다. 5칸으로 펴는 화면은 프로젝트 현황판뿐입니다.
  - 본문이 좁으면 2칸으로 접고, 폰 폭이면 배치 차례대로 한 줄에 하나씩 쌓습니다. 어느 폭에서나 위젯은 내용 높이만 쓰고, 배치에서 정한 높이를 넘지 않습니다(12/6 접은 화면, 12/29 모든 폭).
- 사용자는 오른쪽 레일 맨 아래의 「배치 고치기」로 위젯을 옮기고 크기를 바꿉니다. 고치는 동안 위젯 위에 「배치 고치는 중」 띠가 있고, 화면을 내려도 위에 남습니다. 위젯은 칸에 맞춰 붙고, 겹치면 아래 위젯을 밀어 내린 뒤 위로 끌어올려 빈 줄을 남기지 않습니다. 최소 크기보다 작게는 줄지 않습니다. 키보드로도 옮기고 크기를 바꿉니다. 띠의 「기본 배치로」는 코드의 기본 배치로 돌리고, 「+ 위젯 추가」는 숨긴 위젯을 맨 아래에 더합니다. 바꿀 때마다 저장합니다.
  - 폰 폭에서는 배치를 고치지 않습니다. 2칸으로 접힌 화면에서는 고치는 동안만 4칸으로 펼칩니다. 5칸 화면에서는 5칸 배치를 고칩니다.
- 배치는 이 컴퓨터의 설정 `config.yaml`의 `ui.layouts`에 화면 종류마다 하나 남습니다. 프로젝트 현황판은 `project`, 그 5칸 배치는 `projectWide`입니다(12/6). 12/6부터 지식 · 논문 · 작업물 라이브러리 첫 화면(`knowledge` · `papers` · `figures`)과 앱 홈(`home`)도 같은 곳에 남습니다.
  - 배치가 없으면 기본 배치입니다. 배치를 저장할 때 앱은 그 버전이 아는 위젯 목록도 `ui.layoutKnown`에 함께 적습니다(12/8 #1133). 저장한 배치에 없는 위젯 가운데 그 목록에 있던 것은 사용자가 뺀 것이라 숨기고, 그 목록에 없던 것(저장한 뒤 새 버전이 더한 위젯)은 기본 자리에 저절로 더합니다. 앱이 모르는 위젯 id는 읽을 때 버립니다.
  - 배치를 저장하면 고친 화면 종류의 배치만 바뀝니다(12/7). 다른 창이나 다른 기기에서 고친 다른 화면의 배치와, 앱을 켤 때 설정을 읽지 못한 채 고쳐도 다른 화면의 저장된 배치는 남습니다.
- 모든 위젯은 [홈 위젯](#/about/home/home-widgets)과 같은 틀과 머리줄을 씁니다(12/28). 왼쪽 제목 끝에 「›」가 있으면 누를 때 그 목록의 화면이 열리고, 오른쪽은 「n개 더 보기」 → 정렬 → ＋ 차례입니다. 소개의 제목은 프로젝트 이름이고, 길면 줄여 보이며 가리키면 다 보입니다.
- 결과 판정은 내 차례인 작업을 셋까지 보입니다(12/23). 사유마다 주장 수가 붙고, 제목 옆 주황 수는 왼쪽 목차의 「작업」과 같은 셈입니다. 줄을 누르면 그 작업으로 가고, 판정은 그 작업에서 합니다. 「n개 더 보기 ›」는 작업 목록을 「내 차례」로 엽니다.
- 배치를 저장한 사용자에게 새 위젯을 더할 때, 결과 판정은 소개를 밀지 않습니다. 기본 자리가 소개와 겹치면 소개 바로 아래에 전체 폭으로 놓습니다. 저장한 위젯의 크기는 그대로입니다.
- 더할 수 있는 위젯은 기록(답할 것 · 최근 기록), 흐름(흐름 기능이 켜져 있을 때), 수정 검토, 작업물입니다. 위젯은 크기에 맞춰 보이는 양을 바꾸고, 다 못 보인 것은 「n개 더 보기」로 펼칩니다. 편 뒤 목록이 줄어 칸에 다 들어가면 저절로 접힙니다(12/7, 주제 · 노트도).
  - 노트 카드는 한 줄도 위젯 높이에 다 들어가지 않으면 카드 높이를 줄입니다. 카드 아래에 늘 위젯 여백이 남습니다(12/30).
- 소개 위젯은 프로젝트 설명을 여섯 줄까지 보이고 「더 보기」로 폅니다(12/23). 설명이 길면 위젯이 그만큼 늘어 아래 위젯을 밉니다. 제목을 누르면 프로젝트 정보로 갑니다.
- 주제 위젯은 주제 카드를 최근 작업 · 상태 · 이름 차례로 놓습니다. 카드를 누르면 주제 화면이 열리고, ☆로 즐겨찾기합니다. 보기는 카드 · 목록 둘입니다(12/6). 머리줄 ＋(주제 만들기)는 이름만 받아 주제를 만들고 주제 수정 창을 엽니다. 주제가 없는 노트가 있으면 「주제 없는 노트」로 그 묶음을 엽니다.
  - 주제 카드는 프로젝트 카드와 같은 가로 카드입니다(2027-01-01). 왼쪽은 색 칸(그림 · 카드 미리보기 글), 오른쪽은 제목 · 설명 두 줄 · 상태별 노트 수 · 최근 날짜 · 노트 성격 태그입니다. 태그가 다 들어가지 않으면 나머지를 「+n」으로 보입니다.
- 노트 위젯은 최근 손댄 노트를 노트 카드로 보입니다. 정렬은 최신순 · 이름이고, 기간(오늘 · 이번 주(월요일부터) · 이번 달 · 전체), 보이는 양(크기에 맞춤 · 6 · 12), 보기(카드 · 목록)를 위젯마다 고릅니다(12/5). 머리줄 ＋(노트 만들기)로 만든 노트는 「주제 없는 노트」에 들어갑니다. 지운 노트는 15일 보관하고, 「지운 노트」에서 되살립니다. 「지운 노트」를 펴면 위젯 안에서 내려 마지막 줄의 「복원」까지 누를 수 있습니다(12/7).
### 목적
- 프로젝트를 열었을 때 지금 무엇이 있고 무엇을 볼 차례인지 한 화면에서 알고 싶습니다.
### 의도
- 현황판은 위젯 격자로 조립하고, 무엇을 얼마나 크게 볼지는 사용자가 정합니다.
### 종결 조건
- 사용자는 현황판을 실제 연구에 쓴다.
- 사용자는 위젯을 옮기고 크기를 바꾸고, 그 배치가 다음에 열 때도 남아 있는 것을 본다.
- 사용자는 사이드바를 접고 펴도 카드 크기가 비슷하게 남는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 배치를 고치지 않고 기본 배치만 쓴다면, 배치 고치기를 줄일지 다시 정합니다.
### 지킬 것
- 배치는 이 컴퓨터의 설정에 화면 종류마다 하나 남깁니다. 5칸 배치와 4칸 배치는 따로 남아, 한쪽을 고쳐도 다른 쪽은 그대로이고 「기본 배치로」도 지금 칸 수의 배치만 돌립니다.
- 앱이 모르는 위젯 id는 읽을 때 버립니다.
- 만들기 명령은 카드 자리를 차지하지 않습니다. 주제나 노트가 하나도 없을 때만 빈 칸에 첫 카드를 만드는 칸을 둡니다.
### 결정
- **프로젝트 현황판을 고칠 수 있는 위젯 격자로 조립한다.** (2026-12-06)
  - 출처: #1061
- **현황판을 소개 · 확인할 것과 할 일 · 주제 · 노트 차례로 쌓는다.** (2026-12-06)
  - 출처: #1068
- **소개 오른쪽에 결과 판정을 둔다. 넓은 화면에서는 주제 옆에 할 일과 확인할 것을 쌓는다.** (2026-12-23)
  - 까닭: 프로젝트를 열자마자 내가 판정할 작업이 보인다.
  - 다시 볼 때: 판정할 작업이 거의 없어 그 자리가 늘 비어 있을 때.
  - 출처: #1499, 사용자 결정(명세 114)
- **넓은 본문에서 현황판을 5칸으로 편다.** (2026-12-06)
  - 까닭: 카드 크기를 사이드바와 관계없이 비슷하게 둔다.
  - 출처: #1069, 사용자 결정
- **주제 만들기와 노트 만들기를 카드 줄에서 머리줄로 옮긴다.** (2026-12-06)
  - 까닭: 카드 자리를 차지하지 않게 한다.
  - 출처: #1069, 사용자 결정
- **칸보다 긴 위젯 내용은 「n개 더 보기」로 펴서 보인다.** (2026-12-06)
  - 출처: #1071, 사용자 결정 「더 보기로 통일」
- **주제 · 노트 위젯은 「n개 더 보기」로 펴면 칸 안에서 굴리지 않고 내용만큼 늘어 아래 위젯을 민다.** (2026-12-13)
  - 까닭: 편 목록을 칸 안에서 굴리면 한눈에 보이지 않고, 아래 노트가 가려진다.
  - 다시 볼 때: 편 위젯이 화면 높이를 넘게 자라 다른 위젯을 찾기 어려워질 때.
  - 출처: #1274, 사용자 피드백 12/12 22:44 「주제 더 보기로 펼치면 노트가 밀리면서 다 보여주면 좋겠어」
- **현황판의 위젯을 홈 위젯과 같은 틀과 머리줄로 맞춘다. 「모두 보기 ›」는 제목이 대신하고, 만들기는 ＋ 아이콘, 묶음 고르기는 알약 하나로 둔다. 프로젝트 에이전트 화면의 두 목록도 같은 틀을 쓴다.** (2026-12-28)
  - 까닭: 홈과 현황판의 틀 · 제목 크기 · 단추 자리가 달랐다.
  - 다시 볼 때: 라이브러리 첫 화면의 위젯도 이 틀로 옮길 때. 제목을 눌러 여는 것을 사용자가 찾지 못할 때.
  - 출처: 사용자 결정 (12/28, 「프로젝트의 홈 페이지 디자인도 통일하자」)
- **주제 카드를 세로 카드에서 프로젝트 카드와 같은 가로 카드로 바꾼다. 설명은 두 줄, 노트 성격은 맨 아래 줄의 태그로 보인다.** (2027-01-01)
  - 까닭: 세로 카드는 좁아서 제목과 설명을 읽기 어려웠다.
  - 다시 볼 때: 색 칸이 좁아 카드 미리보기의 글이나 수식을 읽지 못하는 것이 불편할 때.
  - 출처: 사용자 피드백 2027-01-01 09:39 「주제도 프로젝트카드와 동일한 디자인으로 하자」

<!-- en -->
- The dashboard is the default screen shown when no tab is open. It is not a separate tab.
- The dashboard is a widget grid with a fixed cell size (12/5). A widget's size is columns × rows.
  - When the body is wide (wide enough for five cards), the grid opens to 5 columns instead of widening its cells. Cards keep about the same size when the user closes a sidebar. Only the project dashboard opens to 5 columns.
  - When the body is narrow, the grid folds to 2 columns, and at phone width widgets stack one per row in layout order. At any width a widget is as tall as its content and no taller than the height set in the layout (folded screens 12/6, every width 12/29).
- With "Edit layout" at the bottom of the right rail the user moves and resizes widgets. While editing, an "Editing layout" bar sits above the widgets and stays at the top when the user scrolls. Widgets snap to cells; an overlapped widget is pushed down and then everything moves up, so no empty rows are left. A widget does not get smaller than its minimum size. The user can also move and resize with the keyboard. On the bar, "Default layout" goes back to the built-in layout, and "+ Add widget" adds a hidden widget at the bottom. Every change is saved.
  - At phone width the user cannot edit the layout. On a screen folded to 2 columns, the grid shows 4 columns while the user edits. On a 5-column screen the user edits the 5-column layout.
- The layout is kept per screen kind in `ui.layouts` of this computer's `config.yaml`. The project dashboard is `project`, and its 5-column layout is `projectWide` (12/6). From 12/6 the Knowledge, Papers and Outputs library homes (`knowledge` · `papers` · `figures`) and the app Home (`home`) are kept in the same place.
  - With no layout the default is used. When it saves a layout, the app also writes the widgets that version knows to `ui.layoutKnown` (12/8, #1133). A widget missing from the saved layout that was on that list was removed by the user and stays hidden; one that was not on it (added by a newer version after the save) is added at its default place. Widget ids the app does not know are dropped when read.
  - Saving a layout changes only the layout of the screen kind the user edited (12/7). Layouts of other screens stay, even when another window or device changed them, or when the app could not read the settings at start.
- Every widget uses the same frame and header row as the [Home widgets](#/about/home/home-widgets) (12/28). A title that ends with "›" opens the screen of that list, and the right side is always "Show n more" → sort → ＋. The intro's title is the project name; a long name is shortened and shows in full on hover.
- Results to judge shows up to three tasks that are the user's turn (12/23). Each reason carries its number of claims, and the orange count next to the title is the same count as "Tasks" in the left contents. Click a row to open that task; the user judges there. "n more ›" opens the task list on "Your turn".
- When a new widget joins a saved layout, Results to judge does not push the intro down. If its default place touches the intro, it takes one full-width row right under it. Saved widgets keep their size.
- Widgets the user can add are Records (to answer · recent records), Flows (when the Flow feature is on), Edit review and Outputs. Widgets show as much as their size allows, and what does not fit opens with "Show n more". Once the list shrinks and fits again, it folds back by itself (12/7, Topics and Notes too).
  - When not even one row of note cards fits the widget height, the cards get shorter. The widget's margin always stays below the cards (12/30).
- The intro widget shows up to six lines of the project description and opens the rest with "Show more" (12/23). With a long description the widget grows and pushes the widgets below. Clicking the title opens Project info.
- The Topics widget puts topic cards in order of recent work, status or name. Click a card to open the topic screen, and star it with ☆. The view is Cards or List (12/6). ＋ (New topic) in the header takes just a name, creates the topic and opens the Edit topic dialog. If there are notes without a topic, "Notes without a topic" opens that group.
  - A topic card is a horizontal card like the project card (2027-01-01). The left is a color area (image, card preview text). The right has the title, two lines of description, note counts by status, the last date and the note kind tags. Tags that do not fit show as "+n".
- The Notes widget shows recently touched notes as note cards. The sort is Newest or Name, and for each widget the user chooses the period (Today · This week (from Monday) · This month · All), the amount (Fit to size · 6 · 12) and the view (Cards · List) (12/5). A note made with ＋ (New note) in the header goes into "Notes without a topic". Deleted notes are kept for 15 days, and the user restores them from "Deleted notes". Opening "Deleted notes" lets the user scroll inside the widget down to the last "Restore" (12/7).
### Purpose
- When the user opens a project, the user wants to know on one screen what is in it and what the user needs to look at.
### Intent
- Build the dashboard as a widget grid, and let the user decide what to see and how big.
### Done when
- The user actually uses the dashboard in the user's research.
- The user moves and resizes widgets, and the user sees that the layout is still there the next time the user opens it.
- The user sees that cards keep about the same size when the user closes and opens a sidebar.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- If the user never edits the layout and uses only the default, decide again whether to reduce layout editing.
### Keep
- Keep one layout per screen kind in this computer's settings. The 5-column and 4-column layouts are kept apart, so editing one leaves the other as it was, and "Default layout" resets only the current one.
- Drop widget ids the app does not know when they are read.
- Create commands do not take a card slot. Only when there are no topics or no notes is the empty space a card that creates the first one.
### Decisions
- **Build the project dashboard as a widget grid that the user can edit.** (2026-12-06)
  - Source: #1061
- **Stack the dashboard as intro, to check and to-do, topics, notes.** (2026-12-06)
  - Source: #1068
- **Put Results to judge to the right of the intro. On a wide screen, stack To-do and To check beside the topics.** (2026-12-23)
  - Why: the user sees the tasks to judge as soon as they open the project.
  - Revisit when: there is rarely a task to judge and the place stays empty.
  - Source: #1499, the user's decision (spec 114)
- **Open the dashboard to 5 columns on a wide body.** (2026-12-06)
  - Why: cards keep about the same size whatever the sidebars do.
  - Source: #1069, the user's decision
- **Move New topic and New note from the card row to the heading row.** (2026-12-06)
  - Why: they do not take a card slot.
  - Source: #1069, the user's decision
- **Widget content longer than its cells opens with "Show n more".** (2026-12-06)
  - Source: #1071, the user's decision "use Show more everywhere"
- **The topic and note widgets, opened with "Show n more", grow to their content and push the widgets below instead of scrolling inside their cells.** (2026-12-13)
  - Why: a list scrolled inside its cell cannot be seen at a glance and hides the notes below.
  - Revisit when: an opened widget grows past the screen height and other widgets become hard to find.
  - Source: #1274, the user's feedback 12/12 22:44 "when I open more topics, push the notes down and show them all"
- **The dashboard widgets use the same frame and header row as the Home widgets. The title replaces "See all ›", creating is a ＋ icon, and picking a group is one chip. The two lists on the project's agent screen use the same frame.** (2026-12-28)
  - Why: Home and the dashboard had different frames, title sizes and button places.
  - Revisit when: the widgets of the library homes move to this frame, or the user does not find that the title opens the list.
  - Source: the user's decision (12/28, "let's unify the design of the project home page too")
- **Change the topic card from a vertical card to a horizontal card like the project card. It shows two lines of description, and the note kinds as tags in the bottom row.** (2027-01-01)
  - Why: the vertical card was narrow, so the title and description were hard to read.
  - Revisit when: the narrow color area makes the card preview text or math too hard to read.
  - Source: the user's feedback 2027-01-01 09:39 "let's give topics the same design as the project card"
