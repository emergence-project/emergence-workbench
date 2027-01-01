---
id: panes
card: feature
tier: core
status: done
definition: layout/common
component: 탭과 패널
title: { ko: 탭과 패널, en: Tabs and panes }
goal:
  ko: 사용자는 노트와 그 PDF를 나란히 열어 두고, 프로젝트를 다시 열 때 그 배치를 다시 만들지 않는다.
  en: The user keeps a note and its PDF open side by side, and does not build that layout again when they open the project again.
summary:
  ko: 가운데는 주 패널과 옆 패널로 나뉘고, 노트는 늘 왼쪽 · 그 PDF는 오른쪽에 엽니다. 배치는 프로젝트마다 기억합니다. 탭은 열어 둔 문서만이고, 무엇을 열면 브라우저처럼 지금 탭이 바뀝니다. 오른쪽 레일은 가운데에 열린 것의 면을 고릅니다.
  en: The middle splits into a main pane and a side pane, and a note always opens on the left with its PDF on the right. The layout is remembered per project. Tabs are only for documents the user opened, and opening something replaces the current tab, like a browser. The right rail picks a view of what is open in the middle.
code:
  - apps/web/src/Workspace.tsx
  - apps/web/src/workspaceTabs.ts
  - apps/web/src/workspaceLayout.ts
  - apps/web/src/RightSidebar.tsx
  - apps/web/src/RightRail.tsx
  - apps/web/src/chatRail.tsx
  - apps/web/src/sideWidth.tsx
  - apps/web/src/SectionToc.tsx
  - apps/web/src/pageToc.tsx
  - apps/web/src/Sidebar.tsx
  - apps/web/src/TopBar.tsx
  - apps/web/src/appCrumbs.ts
---
<!-- ko -->
- 가운데는 **주 패널**(고른 화면)과 **옆 패널**(함께 볼 PDF · 논문) 둘로 나눌 수 있습니다. 배치는 프로젝트마다 기억합니다.
- 노트는 늘 왼쪽 패널, 그 PDF는 오른쪽 패널에 엽니다. 오른쪽에 있던 노트는 왼쪽으로 옮깁니다.
  - 지금 탭의 노트를 다른 노트로 바꾸면 바꿔 낸 노트의 PDF 탭은 닫힙니다. 원고의 장끼리 바꿀 때는 원고 PDF가 그대로 남습니다.
  - 두 패널을 하나로 합쳤다가 다시 나누면, 왼쪽으로 옮겨 갔던 PDF 탭이 오른쪽 패널로 돌아갑니다.
- 탭은 열어 둔 문서(주제 · 노트 · 장 · PDF · 작업 보고서 · 파일 · 작업물 등)만입니다. 첫 화면 · 프로젝트 정보 · 기록 · 수정 검토 · 흐름 · 원고 목록 같은 갈래 화면은 열어 두는 탭이 되지 않고, 보는 동안만 고른 탭 하나로 보입니다.
  - 다른 탭을 고르면 갈래 화면의 탭은 사라집니다. 주소가 없는 PDF · 대화 탭도 같습니다.
  - 갈래 화면 탭의 ×는 그 화면을 열기 전에 보던 탭으로 돌아갑니다. 그 탭이 없으면 그 패널의 마지막 탭, 패널이 비었으면 옆 패널, 그것도 없으면 첫 화면입니다.
  - 이름이 같은 파일을 둘 이상 열면 그 탭들의 이름 뒤에 폴더 이름을 옅게 붙입니다. 폴더 이름도 같으면 갈릴 때까지 위 폴더를 더합니다(12/23).
- 사이드바나 링크로 무엇을 열면 지금 탭이 그 화면으로 바뀝니다(브라우저처럼). ⌘/Ctrl+클릭하면 새 탭으로 열립니다.
- 오른쪽 레일은 가운데에 열린 것의 면을 골라 오른쪽 사이드바만 바꿉니다. 켜진 패널을 다시 고르면 사이드바가 닫힙니다. 모든 화면에서 같습니다(12/27).
  - 구분선 위에는 모든 화면에 늘 있는 단추 둘이 있습니다. 첫째가 에이전트 대화, 둘째가 정보입니다. 고른 것이 없는 화면(홈 · 설정 등)의 정보는 그 화면의 설명입니다.
  - 구분선 아래에는 지금 연 것에 따라 달라지는 단추가 있습니다. Markdown으로 쓴 노트와 개념노트는 기록 · 수정 검토 · 링크 · 인용한 논문, 문헌노트는 기록 · 링크 · 인용한 논문, 형식 2 작업은 기록 · 링크입니다(12/28). LaTeX 노트는 기록 · 수정 검토, 논문은 기록, 대화는 작업 현황 · 변경사항 · 검토(2027-01-01)입니다. 프로젝트와 에이전트 화면에는 맨 끝에 [터미널](#/about/agents/terminal)이 더 있습니다(2027-01-01, 이 컴퓨터에서 연 화면만). 단체방 · 토론을 켜면 중앙 대화에는 「단체방 · 토론」도 있습니다. 아래에 둘 단추가 없으면 구분선도 없습니다.
  - **레일과 머리줄**(2027-01-01 사용자 결정): 레일의 단추는 홀로 서는 패널입니다. 그 패널에 지금 열린 것 하나에 딸린 기능은 패널의 머리줄에 둡니다. 가르는 물음은 「패널 안에서 다른 것을 열어도 그대로인가」입니다. 그대로면 레일(예: 터미널), 아니면 머리줄(예: 그 대화의 변경사항)입니다.
  - 가운데에 두 패널이 보이면 레일과 오른쪽 사이드바는 마지막에 누른 패널의 것입니다. 그때 사이드바 머리줄은 이름 뒤에 그 문서의 이름을 옅게 붙입니다(예: 「링크 2 · Planar graph」, 12/28 사용자 결정). 에이전트 패널에는 붙지 않습니다.
  - 켠 확장의 단추는 그 아래에 구분선을 하나 더 두고 놓습니다.
  - 화면에 없는 패널은 흐리게 두지 않고 단추를 뺍니다.
  - 처음에는 어느 화면에서나 사이드바가 닫혀 있습니다. 그 뒤로는 화면 종류(프로젝트 · 라이브러리 · 앱 문서 · 대화 · 대화를 열지 않은 에이전트 화면 · 그 밖)마다 열림과 마지막 패널을 이 컴퓨터에 기억합니다. 터미널은 기억하지 않습니다.
  - 위젯이 있는 첫 화면(홈 · 프로젝트 · 지식 · 논문 · 작업물)에서는 레일 맨 아래에 「배치 고치기」가 있습니다. 이 단추만 사이드바가 아니라 가운데의 위젯 배치를 고칩니다. 다시 누르면 끝납니다.
- 두 사이드바 모두 폭을 끌어 바꾸고(200–480px), 처음 폭으로 되돌릴 수 있습니다. 폭은 이 컴퓨터에 기억합니다. 오른쪽 사이드바의 처음 폭은 어느 화면에서나 320px이고, 바탕은 흰색입니다. 폭은 하나라, 한 화면에서 바꾸면 다른 화면의 오른쪽 사이드바도 그 폭입니다.
- 어느 화면의 왼쪽 사이드바든 목록과 목차 두 보기를 둡니다. 목차는 가운데 화면의 제목들(노트나 작업 보고서는 그 절, 앱 소개는 지금 쪽의 절, 그 밖의 화면은 구역 제목)이고, 지금 읽는 절을 스크롤을 따라 표시합니다. 앱 문서에는 「모든 파일」 보기가 하나 더 있습니다. 고른 보기는 다른 노트를 열어도 그대로입니다.
### 목적
- 노트를 쓰며 그 PDF와 다른 문서를 함께 봐야 하는데, 열 때마다 자리를 다시 정하면 일이 끊깁니다.
### 의도
- 노트는 왼쪽, PDF는 오른쪽이라는 한 규칙으로 열고, 프로젝트마다 배치를 기억합니다. 왼쪽은 어디를, 오른쪽은 그것의 어느 면을 고릅니다.
### 종결 조건
- 사용자는 탭과 패널을 실제 연구에 쓴다.
- 사용자는 노트와 그 PDF를 나란히 열어 함께 본다.
- 사용자는 프로젝트를 다시 열 때 전의 배치를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 패널 하나로만 보는 편이 낫다고 판단할 때.
### 지킬 것
- 노트는 늘 왼쪽 패널, 그 PDF는 오른쪽 패널에 엽니다.
- 갈래 화면은 열어 두는 탭이 되지 않습니다.
- 오른쪽 레일은 오른쪽 사이드바만 바꿉니다. 가운데에 열린 것은 그대로입니다. 맨 아래의 「배치 고치기」만 예외입니다.
- 오른쪽 사이드바의 폭은 모든 화면이 하나를 씁니다.
- 오른쪽 레일의 첫째는 에이전트 대화, 둘째는 정보입니다. 화면마다 자리와 여닫는 방식을 다르게 두지 않습니다.
### 결정
- **갈래 화면은 열어 두는 탭이 되지 않는다.** (2026-10-03)
- **왼쪽 사이드바 폭을 끌어 바꾼다.** (2026-10-29)
  - 출처: #313
- **오른쪽 레일이 오른쪽 사이드바의 패널을 고른다.** (2026-11-28)
  - 출처: #783
- **갈래 화면도 보는 동안 탭 바에 고른 탭 하나로 보인다.** (2026-11-30)
  - 출처: #811
- **모든 왼쪽 사이드바에 목록 · 목차를 늘 두고, 오른쪽 사이드바도 끌어서 폭을 바꾼다.** (2026-11-30)
  - 출처: #819
- **오른쪽 레일에 수정 검토 패널을 둔다.** (2026-12-01)
  - 출처: #925
- **「배치 고치기」를 오른쪽 레일 맨 아래에 두고, 레일이 가운데를 바꾸는 하나뿐인 예외로 한다.** (2026-12-26)
  - 까닭: 다섯 첫 화면에서 자리가 같고, 화면을 내려도 보인다.
  - 다시 볼 때: 가운데를 바꾸는 단추를 레일에 하나 더 두고 싶어질 때.
  - 출처: 피드백 2026-12-26 01:42, 사용자 승인 시안
- **대화를 연 에이전트 화면에도 같은 자리에 오른쪽 레일을 둔다.** (2026-12-27)
  - 까닭: 이 화면에만 레일이 없어서, 패널을 고르는 자리가 화면마다 달랐다.
  - 다시 볼 때: 레일 폭만큼 좁아진 대화가 불편할 때.
  - 출처: 피드백 2026-12-26 23:06, 사용자 승인 시안
- **오른쪽 레일의 방식과 디자인을 모든 화면에서 하나로 한다. 구분선 위는 늘 있는 에이전트 · 정보, 아래는 연 것에 따라 달라지는 단추다. 처음에는 모두 닫고 시작한다.** (2026-12-27)
  - 까닭: 단추의 차례, 처음 열림, 폭과 바탕이 화면마다 달라, 쓰는 기능에 따라 화면이 다시 배치됐다.
  - 다시 볼 때: 모든 화면에 두고 싶은 단추가 하나 더 생길 때.
  - 출처: 사용자 대화 2026-12-27, 사용자 승인 시안
- **노트의 링크와 인용한 논문을 레일의 단추로 두고, 연구노트 · 개념노트 · 문헌노트의 레일을 같게 한다.** (2026-12-28)
  - 까닭: 정보 머리줄 안의 보기 단추는 레일과 같은 일을 다른 자리에서 했다. 링크는 노트 사이를 오갈 때, 인용한 논문은 본문의 [1]을 누를 때 따로 쓰므로 둘로 나눈다.
  - 다시 볼 때: 레일의 단추가 많아 고르기 어려울 때.
  - 출처: 피드백 2026-12-28 11:19. 레일과 두 패널을 그린 시안(note-rail-cites)에서 「나. 나누기」를 고름(「나누자」). 단추의 차례는 세 노트와 폰의 화면을 보인 시안 카드(rail-order)에서 승인함(「기록 > 수정검토 > 링크 > 인용순으로 두자」)
  - 바꾼 것: 2026-10-22 「오른쪽 사이드바를 정보 · 기록 · 에이전트 패널로 둔다」(#249)를 여기에 합쳤습니다. 세 패널은 그대로이고, 노트에는 링크와 인용한 논문 패널을 더했습니다.

<!-- en -->
- The middle can split in two: the **main pane** (the chosen screen) and the **side pane** (a PDF or paper to view alongside). The layout is remembered per project.
- A note always opens in the left pane, and its PDF in the right pane. A note that was on the right moves to the left.
  - When the current tab changes to another note, the PDF tab of the replaced note closes. When the user changes between chapters of a manuscript, the manuscript PDF stays.
  - When the user merges the two panes and splits them again, the PDF tabs that moved to the left go back to the right pane.
- Tabs are only for documents the user opened (topics, notes, chapters, PDFs, task reports, files, outputs and so on). Section screens such as Home, Project info, Records, Edit review, Flow and the manuscript list do not stay as tabs; they show as one selected tab only while the user looks at them.
  - When the user picks another tab, the section screen's tab goes away. A PDF or conversation tab with no address does the same.
  - The × on a section screen's tab goes back to the tab the user looked at before they opened that screen. If that tab is gone, it goes to the pane's last tab, then to the other pane, then to Home.
  - When two or more open files have the same name, their tabs show the folder name in faint text after the name. If the folder names are also the same, parent folders are added until the tabs differ (12/23).
- When the user opens something from a sidebar or a link, the current tab changes to it (like a browser). ⌘/Ctrl+click opens it in a new tab.
- The right rail picks a view of what is open in the middle and changes only the right sidebar. Picking the lit panel again closes the sidebar. It works the same on every screen (12/27).
  - Above the divider are the two buttons that every screen always has: the agent conversation first, Info second. On a screen with nothing selected (Home, Settings and so on), Info describes that screen.
  - Below the divider are the buttons that depend on what is open: Records, Edit review, Links and Cited papers for a Markdown note or a concept note; Records, Links and Cited papers for a literature note; Records and Links for a format 2 task (12/28); Records and Edit review for a LaTeX note; Records for a paper; and Work status, Changes and Review (2027-01-01) for a conversation. Project and agent screens also have [Terminal](#/about/agents/terminal) at the end (2027-01-01, only on pages opened on this computer). When group room and debate are on, Central also has Group room and debate. With no button to put below, there is no divider.
  - **Rail and header** (user decision of 2027-01-01): a button on the rail is a panel that stands by itself. A function of the one thing now open in that panel goes in the header of the panel. The question is "Does it stay the same when the user opens another thing in the panel?" If yes, it goes on the rail (for example Terminal); if no, in the header (for example the Changes of that conversation).
  - When two panes show in the middle, the rail and the right sidebar belong to the pane the user clicked last. The sidebar header then adds that document's name in faint text after its own (for example "Links 2 · Planar graph", user decision of 12/28). The agent panel does not add it.
  - Buttons of extensions that are on sit under one more divider below those.
  - A panel the screen does not have is left out, not dimmed.
  - At first the sidebar is closed on every screen. After that, this computer remembers whether it is open and the last panel for each kind of screen (project, library, app docs, conversation, agent screens with no conversation open, others). The terminal is not remembered.
  - On the home screens with widgets (Home, project, Knowledge, Papers, Outputs), "Edit layout" is at the bottom of the rail. It is the only button that edits the widget layout in the middle instead of the sidebar. Click it again to finish.
- The user can drag both sidebars to change their width (200–480px) and reset them to the first width. The width is remembered on this computer. The right sidebar starts at 320px with a white background on every screen. It has one width, so a change on one screen changes the right sidebar on the other screens too.
- Every left sidebar has two views, list and Contents. Contents is the headings of the middle screen (the sections of a note or a task report, the sections of the current About page, the area headings of other screens), and it marks the section the user reads as they scroll. App docs has one more view, All files. The chosen view stays when the user opens another note.
### Purpose
- While the user writes a note they need its PDF and other documents beside it, and placing them again each time they open them breaks their work.
### Intent
- Open by one rule, a note on the left and its PDF on the right, and remember the layout per project. The left picks where, and the right picks which view of it.
### Done when
- The user actually uses tabs and panes in their research.
- The user opens a note and its PDF side by side and reads them together.
- The user sees the earlier layout when they open a project again.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to see only one pane.
### Keep
- A note always opens in the left pane, and its PDF in the right pane.
- Section screens do not stay as tabs.
- The right rail changes only the right sidebar. What is open in the middle stays. "Edit layout" at the bottom is the only exception.
- All screens share one width for the right sidebar.
- The first button of the right rail is the agent conversation and the second is Info. Screens do not differ in button places or in how the sidebar opens and closes.
### Decisions
- **Section screens do not stay as tabs.** (2026-10-03)
- **The user drags the left sidebar to change its width.** (2026-10-29)
  - Source: #313
- **The right rail picks the panel of the right sidebar.** (2026-11-28)
  - Source: #783
- **Section screens also show as one selected tab in the tab bar while the user looks at them.** (2026-11-30)
  - Source: #811
- **Every left sidebar always has list and Contents, and the user drags the right sidebar to change its width too.** (2026-11-30)
  - Source: #819
- **The right rail gets an Edit review panel.** (2026-12-01)
  - Source: #925
- **"Edit layout" sits at the bottom of the right rail, as the one exception where the rail changes the middle.** (2026-12-26)
  - Why: it has the same place on all five home screens and stays visible when the user scrolls.
  - Revisit when: another button that changes the middle is wanted on the rail.
  - Source: feedback 2026-12-26 01:42, mockup approved by the user
- **The agent screen with a conversation open has the right rail in the same place too.** (2026-12-27)
  - Why: only this screen had no rail, so the place to pick a panel differed between screens.
  - Revisit when: the conversation, narrower by the width of the rail, becomes uncomfortable.
  - Source: feedback 2026-12-26 23:06, mockup approved by the user
- **The right rail has one behaviour and one design on every screen. Above the divider are the agent and Info, always there; below it are the buttons that depend on what is open. Everything starts closed.** (2026-12-27)
  - Why: the order of the buttons, whether the sidebar started open, its width and its background differed between screens, so the layout shifted with the feature in use.
  - Revisit when: one more button is wanted on every screen.
  - Source: conversation with the user 2026-12-27, mockup approved by the user
- **Links and Cited papers of a note are buttons on the rail, and the rail is the same for research notes, concept notes and literature notes.** (2026-12-28)
  - Why: the view buttons in the Info header did the same job as the rail in another place. Links are for moving between notes and cited papers are for a click on [1] in the body, so they are two panels.
  - Revisit when: the rail has too many buttons to choose from.
  - Source: feedback 2026-12-28 11:19. The user chose option B, "split", in the mockup that shows the rail and the two panels (note-rail-cites). The user set the button order (Records, Edit review, Links, Cited papers) and approved it on the mockup card with the three notes and the phone (rail-order)
  - Replaces: the 2026-10-22 decision "The right sidebar has Info, Records and Agent panels" (#249) is merged here. Those three panels stay, and notes get the Links and Cited papers panels too.
