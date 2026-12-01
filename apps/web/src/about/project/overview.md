---
title: { ko: 첫 화면 (현황판), en: Home screen (overview) }
summary:
  ko: 프로젝트를 열면 처음 보이는 현황판입니다. 제목 · 설명 옆에 지금 볼 작업을, 아래에 주제와 최근 노트 카드를 둡니다.
  en: The board you see when you open a project: title and description beside the work waiting now, with topic and recent note cards below.
code:
  - apps/web/src/OverviewPage.tsx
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

- 위쪽 왼쪽은 제목 · 설명 · 성격과 분야, 오른쪽은 **작업**입니다. 그 아래 **주제**와 **노트** 카드가 한 줄에 4장씩 놓입니다(사이드바를 열어 좁으면 카드가 조금 작아집니다). 좁으면 한 열로, 제목 · 설명 아래 주제 위에 작업이 놓입니다. 원고는 왼쪽 사이드바 "원고"에서 엽니다.

- 작업 패널은 제목 옆 높이에 맞춰 크기가 정해져, 할 일이 늘어도 카드 줄은 같은 자리에서 시작합니다. 위 작업 필터 **전체** · 검토(검토 대기) · 고침(에이전트 고침) · 멈춤 · 할 일에서 하나를 고르면 그 목록만 보입니다. 고를 것이 셋 이하면 한 줄 선택 칸이고 수는 사용자 차례인 검토 · 고침에만 주황 알약으로 붙습니다(다른 수는 가리키면 나옵니다). 넷 이상이면 고르기 상자(이름과 수)이고 그 옆에 사용자 차례의 합이 주황 알약 하나로 붙습니다(11/29). 처음엔 전체: 사용자 차례부터 묶음 순서로 섞고 줄 오른쪽에 묶음 태그를 붙입니다. 멈춘 노트 줄은 앞의 주황 점이 같은 말이라 태그 없이 점만 두고, 「멈춤」은 점을 가리키면 나옵니다. 줄 앞 칸은 멈춘 노트의 상태 점이나 할 일의 완료 칸이 있을 때만 생깁니다. 자리가 모자라 못 보인 줄은 마지막 줄 바로 아래, 태그 열에 "+3"처럼 세고, 누르면 그 묶음의 화면(전체면 기록)이 열립니다. 제목 줄 오른쪽 "모두 보기 ›"는 기록을 엽니다.

- 머리줄 오른쪽 연필은 **프로젝트 수정** 창을 엽니다. 왼쪽에서 이름(80자) · 설명(300자) · 성격(연구 · 업무) · 분야 · 진행 상태를 고치고, 오른쪽 카드 미리보기 바로 아래에서 카드 그림 · 색 · 시작일을 고릅니다. 맨 아래 「레일에 보이기」를 켜면 멈춤 · 완료인 프로젝트도 레일에 보입니다(진행 중이면 늘 보이고, 꺼도 열어 둔 동안은 보입니다). 「저장」 · 「취소」의 단축키 ⌘↵ · Esc는 버튼을 가리키면 나옵니다. 색은 레일 버튼과 홈 카드에 쓰이고, "자동"이면 다른 프로젝트와 겹치지 않는 색을 자동으로 고릅니다. 고른 색은 이 컴퓨터의 설정에 저장됩니다. 업무 프로젝트의 노트만 노트 성격 "설계"를 고를 수 있습니다.

- **주제**: 주제 카드(카드 틀의 여는 카드, 세로 3:4: 미리보기 칸 · 상단줄 제목 한 줄과 ☆ · 본문줄 설명 두 줄과 노트들의 성격 · 하단줄 상태별 노트 수 · 최근 시각, 12/1)가 한 줄로 놓이고, 정렬(최근 작업 · 상태 · 이름)은 제목 줄 오른쪽 ⇅ 메뉴에서 고릅니다(11/29, 기록 칸의 정렬과 같은 메뉴). 카드를 누르면 주제 화면이 열리고, ☆로 즐겨찾기합니다. 줄 맨 앞 점선 카드 "＋ 주제 만들기"는 이름만 받아 만들고 주제 수정 창을 엽니다. 주제가 없는 노트가 있으면 제목 옆 "노트들 n"으로 그 묶음을 엽니다.

- **노트**: 최근 손댄 노트를 노트 카드로 보입니다. 노트 카드는 지식 · 논문 첫 화면과 같은 문서 카드입니다(11/30): 위에 노트를 열었을 때의 모습이 줄어서 옅게(Markdown 노트는 읽기 화면처럼 그린 것, LaTeX 노트는 컴파일한 PDF가 있으면 첫 쪽 · 없으면 원문 앞부분 글), 아래에 제목 · ☆와 상태 · 성격 · 최근 시각 한 줄이 있고, 든 주제와 다시 열 조건은 그 줄을 가리키면 보입니다. 제목 줄 오른쪽 ⇅ 메뉴 하나에서 위쪽은 기간(오늘 · 이번 주(월요일부터) · 전체, 각 개수), 아래쪽은 정렬(최신순 · 이름)을 고르고, 고른 기간은 제목 옆에 옅게 보입니다(11/29). 처음 값(이번 주 · 최신순)이 아니면 메뉴 단추에 불이 들어옵니다. 처음에는 한 줄만 보이고 "노트 n개 더 보기 ▾"로 펼칩니다. 줄 맨 앞 점선 카드 "＋ 노트 만들기"로 만든 노트는 주제 없이 "노트들"에 들어갑니다. 지운 노트(15일 보관)는 맨 아래 "지운 노트" 줄을 펼쳐 되살립니다.

- 할 일 줄 앞의 완료 칸을 누르면 그 할 일이 바로 완료가 됩니다(확인은 묻지 않고, 기록 탭의 완료에서 다시 열 수 있습니다. 못 하면 화면 아래 알림으로 까닭을 알립니다). 줄의 나머지를 누르면 기록 탭의 할 일에서 그 항목이 보입니다. 멈춘 노트 줄에는 다시 열기가 있습니다. 할 일을 적는 일은 기록 탭에서 합니다.

<!-- en -->
- The default screen shown when no tab is open. It is not a separate tab.

- At the top, the left has the title, description, kind and fields, and the right has **Work**. Below them, **Topics** and **Notes** cards sit four to a row (they shrink a little when sidebars are open). On a narrow screen everything goes into one column, with Work below the title and description and above Topics. Manuscripts open from "Manuscripts" in the left sidebar.

- The work panel takes the height of the header beside it, so the card row starts at the same place however many to-dos there are. Pick one of **All** · Review · Edits · Blocked · To-do in the work filter at the top to see only that list. With three choices or fewer it is a one-line control, and only your-turn choices (Review, Edits) carry a count, as an orange pill (other counts show on hover). With four or more it is a select (names with counts), with one orange pill beside it for your-turn total (11/29). It starts on All: your turn first, in group order, with the group as a tag at the right of each row. Blocked note rows have no tag: the orange dot in front already says it, and hovering the dot shows "Blocked". The column before the rows appears only when a blocked note's status dot or a to-do's done box is shown. Rows that do not fit are counted right under the last row, in the tag column, as in "+3", which opens that group's screen (Records for All). "See all ›" at the top right opens Records.

- The pencil at the right of the header row opens the **Edit project** dialog. On the left you edit the name (80 characters), description (300 characters), kind (Research · Work), fields and progress status; right under the card preview on the right you pick the card image, color and start date. At the bottom, "Show in the rail" keeps a paused or finished project on the rail (a project in progress is always shown, and with it off a project still shows while it is open). The shortcuts of "Save" · "Cancel", ⌘↵ · Esc, show when you hover the buttons. The color is used for the rail button and the Home card; "Auto" picks a color no other project uses. The chosen color is saved in this computer's settings. Only notes in Work projects can choose the note kind "Design".

- **Topics**: topic cards (opening cards in the card frame, 3:4 tall: preview · a top row with a one-line title and ☆ · a body with two description lines and the kinds of its notes · a bottom row with note count by status and last activity, 12/1) sit in one row, sorted by recent work, status or name from the sort menu (⇅) at the right of the heading row (11/29, the same menu as in the Records pane). Click a card to open the topic screen, and star it with ☆. The dashed card "＋ New topic" at the start of the row takes just a name, creates the topic and opens the Edit topic dialog. If there are notes without a topic, "Loose notes n" next to the heading opens that group.

- **Notes**: recently touched notes are shown as note cards. A note card is the same document card as on the Knowledge and Papers homes (11/30): a small, faint picture of the note as it looks when opened on top (a Markdown note drawn like its reading screen; a LaTeX note shows the first page of its compiled PDF, or the start of its text when there is none), and below it the title · ☆ and one line of status · kind · last activity; hover over that line for its topics and reopen condition. One sort menu (⇅) at the right of the heading row holds the period on top (Today · This week (from Monday) · All, each with a count) and the sort below (Newest · Name); the chosen period shows faintly next to the heading (11/29). The menu button lights up when either is not the default (This week · Newest). At first only one row shows; "Show n more notes ▾" expands it. A note made with the dashed card "＋ New note" at the start of the row goes into "Loose notes" without a topic. Deleted notes (kept for 15 days) can be restored by expanding the "Deleted notes" row at the bottom.

- Clicking the done box at the start of a to-do row marks it done right away (no confirmation; reopen it under Done in the Records tab. If it fails, a notice at the bottom of the screen says why). Clicking the rest of the row shows that item in the Records tab's to-dos. Blocked note rows have a Reopen. Writing to-dos is done in the Records tab.
