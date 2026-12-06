---
title: { ko: 첫 화면 (현황판), en: Home screen (overview) }
summary:
  ko: 프로젝트를 열면 처음 보이는 현황판입니다. 고정 격자에 위젯(소개 · 확인 항목 · 할 일 · 주제 · 노트, 더할 수 있는 기록 · 흐름 · 수정 검토 · 작업물)을 놓고, 사용자가 화면에서 옮기고 크기를 바꿉니다.
  en: The board you see when you open a project: widgets (intro, to check, to-do, topics, notes, plus records, flows, edit review and outputs to add) on a fixed grid that you move and resize on screen.
code:
  - apps/web/src/OverviewPage.tsx
  - apps/web/src/OverviewWidgets.tsx
  - apps/web/src/projectLayout.ts
  - apps/web/src/parts/WidgetGrid.tsx
  - apps/web/src/styles/parts/widget-grid.css
  - packages/core/src/home-layout.ts
  - apps/web/src/ProjectEditDialog.tsx
  - apps/web/src/TopicCardView.tsx
  - apps/web/src/NoteCardView.tsx
  - apps/web/src/DocCard.tsx
  - apps/web/src/docPreviewHtml.ts
  - apps/web/src/docPreviewText.ts
  - apps/web/src/pdfThumb.ts
  - apps/web/src/styles/parts/doc-card.css
  - apps/web/src/styles/overview.css
  - apps/server/src/routes/researches.ts
mcp: [project_status, overview]
prs: [53, 102, 104, 110, 117, 165, 171, 173, 197, 271, 427]
---
<!-- ko -->
- 열린 탭이 없을 때 보이는 기본 화면입니다. 따로 된 탭이 아닙니다.

- 화면은 **위젯 격자**입니다(12/5): 가로 4칸, 줄 높이 96px, 간격 16px로 고정이고 위젯 크기는 칸 × 줄입니다. 기본 배치는 위쪽 왼쪽 3칸에 **프로젝트 소개**(제목 · 설명 · 성격과 분야, 3 × 2), 그 옆 1칸에 **확인 항목**(1 × 3)과 그 아래 **할 일**(1 × 2), 소개 아래 **주제**(3 × 3), 그 아래 4칸 전체에 **노트**(4 × 3)입니다. 본문이 720px보다 좁으면 2칸(반 폭 위젯 둘이 이어지면 나란히, 아니면 2칸 전체)으로, 폰 폭(480px 아래)이면 배치 차례대로 한 줄에 하나씩 쌓습니다. 접은 화면에서 위젯 높이는 내용 높이이되 제 줄 수를 넘지 않고, 2칸에서 나란한 둘은 키 큰 쪽에 맞춥니다(12/6). 원고는 왼쪽 사이드바 "원고"에서 엽니다.

- 본문 위 끝의 **배치 고치기**로 배치를 바꿉니다(폰 폭에서는 보이지 않고, 2칸으로 접힌 화면에서는 고치는 동안만 4칸으로 펼칩니다). 위젯마다 점선 틀과 고치기 줄(⋮⋮ 손잡이 · 이름 · 크기 「3 × 2」 · 고를 것이 있으면 ⋯ · ×)이 생기고, 오른쪽 아래 모서리를 끌어 크기를 바꿉니다. 칸에 맞춰 붙고, 겹치면 아래 위젯을 밀어 내린 뒤 위로 끌어올려 빈 줄을 남기지 않습니다. 최소 크기보다 작게는 안 됩니다. 끄는 동안만 칸 안내가 옅게 보이고, Esc는 끌기를 멈춥니다. 키보드로는 손잡이에서 화살표가 옮기기, 모서리 단추에서 화살표(또는 Shift+화살표)가 크기 바꾸기입니다. 머리 줄의 「기본으로」는 코드의 기본 배치로 돌리고, 「+ 위젯」은 숨긴 위젯을 기본 크기와 함께 보이고 「추가」로 맨 아래에 놓습니다. 「끝내기」로 고치기를 마칩니다. 바꿀 때마다 저장합니다.

- 배치는 이 컴퓨터의 설정 `config.yaml`의 `ui.layouts`에 화면 종류마다 하나 남습니다(프로젝트 첫 화면 `project`, 12/6부터 지식 · 논문 · 그림 라이브러리 첫 화면 `knowledge` · `papers` · `figures`(소개 › 지식 › 라이브러리 첫 화면)와 앱 홈 `home`(소개 › 홈 › 프로젝트 목록)도). 목록에 없는 위젯은 숨긴 것이고, 배치가 없으면 기본 배치입니다. 앱이 모르는 위젯 id(새 버전이 더한 위젯)는 읽을 때 버립니다. 더할 수 있는 위젯: **기록**(2 × 3, 답할 것 · 최근 기록), **흐름**(1 × 2, 흐름 기능이 켜져 있을 때), **수정 검토**(1 × 2), **작업물**(1 × 2). 위젯은 크기에 맞춰 보이는 양을 바꾸고, 다 못 보인 것은 위젯 머리의 「n개 더 보기」로 펼칩니다.

- 예전 한 「작업」 위젯(1 × 5)은 12/6 사용자 결정으로 **확인 항목**과 **할 일** 둘로 나뉘었습니다. 두 위젯 모두 위젯 높이만큼 줄을 보이고, 위젯이 좁으면(1칸) 제목을 두 줄까지 보이고 태그 · 진행 · 날짜는 둘째 줄로 내립니다. 줄 앞 칸은 멈춘 노트의 상태 점이나 할 일의 완료 칸이 있을 때만 생깁니다. 자리가 모자라 못 보인 줄은 마지막 줄 바로 아래, 태그 열에 "+3"처럼 세고 누르면 그 묶음의 화면이 열립니다. 보일 것이 없으면 위젯을 접지 않고 빈 글 한 줄(「확인 항목이 없습니다.」 · 「남은 할 일이 없습니다.」)을 둡니다. 제목 옆 옅은 수는 그 위젯의 줄 수입니다.
- **확인 항목**은 세 묶음(검토 · 고침 · 멈춤)을 사용자 차례부터 묶음 순서로 섞어 보입니다. 줄이 있는 묶음이 둘 이상일 때만 위에 고르기 줄(**전체** · 검토(검토 대기) · 고침(에이전트 고침) · 멈춤)이 생기고, 하나를 고르면 그 목록만 보입니다. 고를 것이 셋 이하면 한 줄 선택 칸이고 수는 사용자 차례인 검토 · 고침에만 주황 알약으로 붙습니다(다른 수는 가리키면 나옵니다). 넷이면 고르기 상자(이름과 수)이고 그 옆에 사용자 차례의 합이 주황 알약 하나로 붙습니다(11/29). 묶음이 섞이면 줄 오른쪽에 묶음 태그를 붙입니다(묶음이 하나면 태그 없음). 멈춘 노트 줄은 앞의 주황 점이 같은 말이라 태그 없이 점만 두고, 「멈춤」은 점을 가리키면 나옵니다. "+n"은 전체면 기록을 엽니다. 제목 줄 오른쪽 "모두 보기 ›"는 묶음이 하나면 그 묶음의 화면(검토 · 멈춤은 기록, 고침은 수정 검토), 섞여 있으면 기록을 엽니다.
- **할 일**은 남은 할 일만 마감이 이른 순으로 보이고, 고르기 줄과 묶음 태그는 없습니다. "모두 보기 ›"와 "+n"은 기록 화면을 할 일 종류로 걸러 엽니다.
- 배치 id: 확인 항목은 예전 작업의 id `work`를 이어 받아, 나누기 전에 저장한 배치에서도 제자리에 있습니다(높이도 저장한 그대로). 할 일(`todo`)은 저장한 배치에 없으므로 그 배치에서는 보이지 않고, 「+ 위젯」에서 더하거나 「기본으로」로 기본 배치에 돌리면 보입니다.

- 머리줄 오른쪽 연필은 **프로젝트 수정** 창을 엽니다. 왼쪽에서 이름(80자) · 설명(300자) · 성격(연구 · 업무) · 분야 · 진행 상태를 고치고, 오른쪽 카드 미리보기 바로 아래에서 카드 그림 · 색 · 시작일을 고릅니다. 맨 아래 「레일에 보이기」를 켜면 멈춤 · 완료인 프로젝트도 레일에 보입니다(진행 중이면 늘 보이고, 꺼도 열어 둔 동안은 보입니다). 「저장」 · 「취소」의 단축키 ⌘↵ · Esc는 버튼을 가리키면 나옵니다. 색은 레일 버튼과 홈 카드에 쓰이고, "자동"이면 다른 프로젝트와 겹치지 않는 색을 자동으로 고릅니다. 고른 색은 이 컴퓨터의 설정에 저장됩니다. 업무 프로젝트의 노트만 노트 성격 "설계"를 고를 수 있습니다.

- **주제**: 주제 카드(카드 틀의 여는 카드, 세로 3:4: 미리보기 칸 · 상단줄 제목 한 줄과 ☆ · 본문줄 설명 두 줄과 노트들의 성격 · 하단줄 상태별 노트 수 · 최근 시각, 12/1)가 한 줄로 놓이고, 정렬(최근 작업 · 상태 · 이름)은 제목 줄 오른쪽 ⇅ 메뉴에서 고릅니다(11/29, 기록 칸의 정렬과 같은 메뉴). 위젯 폭에 들어가는 만큼 보이고 나머지는 머리의 「주제 n개 더 보기」로 펼칩니다. 카드를 누르면 주제 화면이 열리고, ☆로 즐겨찾기합니다. 줄 맨 앞 점선 카드 "＋ 주제 만들기"는 이름만 받아 만들고 주제 수정 창을 엽니다. 주제가 없는 노트가 있으면 제목 옆 "노트들 n"으로 그 묶음을 엽니다.

- **노트**: 최근 손댄 노트를 노트 카드로 보입니다. 노트 카드는 지식 · 논문 첫 화면과 같은 문서 카드입니다(11/30): 위에 노트를 열었을 때의 모습이 줄어서 옅게(Markdown 노트는 읽기 화면처럼 그린 것, LaTeX 노트는 컴파일한 PDF가 있으면 첫 쪽 · 없으면 원문 앞부분 글), 아래에 제목 · ☆와 상태 · 성격 · 최근 시각 한 줄이 있고, 든 주제와 다시 열 조건은 그 줄을 가리키면 보입니다. 정렬(최신순 · 이름)은 제목 줄 오른쪽 ⇅ 메뉴에서 고르고, 처음 값이 아니면 메뉴 단추에 불이 들어옵니다. 기간(오늘 · 이번 주(월요일부터) · 이번 달 · 전체), 보이는 양(크기에 맞춤 · 6 · 12), 보기(카드 · 목록)는 위젯 고르기로, 배치 고치기의 ⋯에서 고릅니다(12/5, 그 전에는 기간이 ⇅ 메뉴에 있었습니다). 고른 기간은 제목 옆에 옅게 보입니다. 다 못 보인 노트는 머리의 "노트 n개 더 보기"로 펼칩니다. 줄 맨 앞 점선 카드 "＋ 노트 만들기"로 만든 노트는 주제 없이 "노트들"에 들어갑니다. 지운 노트(15일 보관)는 맨 아래 "지운 노트" 줄을 펼쳐 되살립니다.

- 할 일 줄 앞의 완료 칸을 누르면 그 할 일이 바로 완료가 됩니다(확인은 묻지 않고, 기록 탭의 완료에서 다시 열 수 있습니다. 못 하면 화면 아래 알림으로 까닭을 알립니다). 줄의 나머지를 누르면 기록 탭의 할 일에서 그 항목이 보입니다. 멈춘 노트 줄에는 다시 열기가 있습니다. 할 일을 적는 일은 기록 탭에서 합니다.

<!-- en -->
- The default screen shown when no tab is open. It is not a separate tab.

- The screen is a **widget grid** (12/5): fixed at 4 columns, 96px rows and 16px gaps, and a widget's size is columns × rows. The default layout has **Project intro** (title, description, kind and fields, 3 × 2) in the three left columns at the top, **To check** (1 × 3) with **To-do** (1 × 2) under it in the column beside it, **Topics** (3 × 3) under the intro and **Notes** (4 × 3) across all four columns below. When the body is narrower than 720px the grid folds to 2 columns (two half-width widgets in a row sit side by side, others take both columns), and at phone width (under 480px) widgets stack one per row in layout order. On a folded screen each widget is as tall as its content but no taller than its rows, and two widgets side by side on 2 columns match the taller one (12/6). Manuscripts open from "Manuscripts" in the left sidebar.

- **Edit layout** at the top of the body changes the layout (hidden at phone width; on a screen folded to 2 columns, the grid shows 4 columns while editing). Each widget gets a dashed frame and an edit bar (⋮⋮ handle · name · size "3 × 2" · ⋯ when it has options · ×), and dragging the bottom-right corner resizes it. Widgets snap to cells; an overlapped widget is pushed down and then everything moves up so no empty rows are left. A widget cannot go below its minimum size. Faint cell guides show only while dragging, and Esc stops a drag. With the keyboard, arrows on the handle move and arrows (or Shift+arrows) on the corner button resize. "Default" in the header goes back to the built-in layout, and "+ Widget" lists hidden widgets with their default size; "Add" places one at the bottom. "Done" ends editing. Every change is saved.

- The layout is kept per screen kind in `ui.layouts` of this computer's `config.yaml` (the project home, `project`, and from 12/6 the Knowledge, Papers and Figures library homes, `knowledge` · `papers` · `figures`, About › Knowledge › Library home, and the app Home, `home`, About › Home › Project list). A widget not in the list is hidden, and with no layout the default is used. Widget ids the app does not know (added by a newer version) are dropped when read. Widgets you can add: **Records** (2 × 3, to answer · recent records), **Flows** (1 × 2, when the Flow feature is on), **Edit review** (1 × 2) and **Outputs** (1 × 2). Widgets show as much as their size allows, and what does not fit opens with "Show n more" in the widget head.

- The former single "Work" widget (1 × 5) was split into **To check** and **To-do** by the user's decision of 12/6. Both show as many rows as their height allows; when a widget is narrow (one column) titles get up to two lines and the tag, progress and date move to the second line. The column before the rows appears only when a blocked note's status dot or a to-do's done box is shown. Rows that do not fit are counted right under the last row, in the tag column, as in "+3", which opens that group's screen. With nothing to show, a widget does not collapse but keeps one empty line ("Nothing to check." · "No to-dos left."). The faint number next to the title is the widget's row count.
- **To check** mixes three groups (Review · Edits · Blocked), your turn first, in group order. Only when two or more groups have rows does a picker appear at the top (**All** · Review · Edits · Blocked); pick one to see only that list. With three choices or fewer it is a one-line control, and only your-turn choices (Review, Edits) carry a count, as an orange pill (other counts show on hover). With four it is a select (names with counts), with one orange pill beside it for your-turn total (11/29). When groups are mixed each row carries its group as a tag at the right (no tag with a single group). Blocked note rows have no tag: the orange dot in front already says it, and hovering the dot shows "Blocked". "+n" under All opens Records. "See all ›" at the top right opens that group's screen when there is one group (Records for Review and Blocked, Edit review for Edits), and Records when they are mixed.
- **To-do** shows only open to-dos, earliest deadline first, with no picker and no group tags. "See all ›" and "+n" open Records filtered to to-dos.
- Layout ids: To check keeps the old Work id `work`, so a layout saved before the split keeps it in place (at its saved height). To-do (`todo`) is not in such a saved layout, so it stays hidden there until you add it from "+ Widget" or go back to the default with "Default".

- The pencil at the right of the header row opens the **Edit project** dialog. On the left you edit the name (80 characters), description (300 characters), kind (Research · Work), fields and progress status; right under the card preview on the right you pick the card image, color and start date. At the bottom, "Show in the rail" keeps a paused or finished project on the rail (a project in progress is always shown, and with it off a project still shows while it is open). The shortcuts of "Save" · "Cancel", ⌘↵ · Esc, show when you hover the buttons. The color is used for the rail button and the Home card; "Auto" picks a color no other project uses. The chosen color is saved in this computer's settings. Only notes in Work projects can choose the note kind "Design".

- **Topics**: topic cards (opening cards in the card frame, 3:4 tall: preview · a top row with a one-line title and ☆ · a body with two description lines and the kinds of its notes · a bottom row with note count by status and last activity, 12/1) sit in one row, sorted by recent work, status or name from the sort menu (⇅) at the right of the heading row (11/29, the same menu as in the Records pane). As many cards as fit the widget width show; "Show n more topics" in the head opens the rest. Click a card to open the topic screen, and star it with ☆. The dashed card "＋ New topic" at the start of the row takes just a name, creates the topic and opens the Edit topic dialog. If there are notes without a topic, "Loose notes n" next to the heading opens that group.

- **Notes**: recently touched notes are shown as note cards. A note card is the same document card as on the Knowledge and Papers homes (11/30): a small, faint picture of the note as it looks when opened on top (a Markdown note drawn like its reading screen; a LaTeX note shows the first page of its compiled PDF, or the start of its text when there is none), and below it the title · ☆ and one line of status · kind · last activity; hover over that line for its topics and reopen condition. The sort (Newest · Name) is in the menu (⇅) at the right of the heading row, and the menu button lights up when it is not the default. Period (Today · This week (from Monday) · This month · All), amount (Fit to size · 6 · 12) and view (Cards · List) are widget options, chosen from ⋯ in Edit layout (12/5; before, the period was in the ⇅ menu). The chosen period shows faintly next to the heading. Notes that do not fit open with "Show n more notes" in the head. A note made with the dashed card "＋ New note" at the start of the row goes into "Loose notes" without a topic. Deleted notes (kept for 15 days) can be restored by expanding the "Deleted notes" row at the bottom.

- Clicking the done box at the start of a to-do row marks it done right away (no confirmation; reopen it under Done in the Records tab. If it fails, a notice at the bottom of the screen says why). Clicking the rest of the row shows that item in the Records tab's to-dos. Blocked note rows have a Reopen. Writing to-dos is done in the Records tab.
