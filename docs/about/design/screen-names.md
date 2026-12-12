---
id: names
kind: reference
title: { ko: 화면 요소 이름, en: Names of screen parts }
summary:
  ko: 레일 · 상단바 · 사이드바 · 패널 · 머리줄처럼 화면 요소를 부르는 이름입니다. 정본은 이름 사전 docs/names.yaml의 화면 요소 이름(kind: screen)이고, 이 본문은 pnpm names:about이 그 사전으로 씁니다.
  en: The names for parts of the screen, such as the rail, top bar, sidebars, panes and header rows. The source is the screen names (kind: screen) in the name dictionary docs/names.yaml; pnpm names:about writes this body from it.
---
<!-- ko -->
- **레일**: 맨 왼쪽 아이콘 세로 줄(에이전트 · 저장소 | 프로젝트 | 지식 · 논문 · 그림 · 네트워킹 | 아래쪽에 새 버전 · 피드백 · 소개 · 계정 · 설정). 프로젝트 버튼은 진행 중인 것, 지금 연 것, "레일에 보이기"를 켠 것만 보이고 끌어서 순서를 바꿉니다
- **상단바**: 창 맨 위 한 줄(홈 · 왼쪽 사이드바 여닫기 · 뒤로 · 앞으로 · 위치 | 서버 연결 표시 · 검색 · 알림 종 · 피드백 · 오른쪽 사이드바 여닫기). 두 패널 버튼은 탭 바 오른쪽 끝에 있습니다
- **왼쪽 사이드바 · 오른쪽 사이드바**: 레일 옆 목록 · 오른쪽의 정보와 기록
- **패널 (주 패널 · 옆 패널)**: 가운데 작업 영역. 두 패널로 나누면 고른 화면이 주 패널, 함께 볼 PDF가 옆 패널
- **작업 패널**: 프로젝트 첫 화면 오른쪽의 할 일 · 막힌 것
- **탭 바**: 패널 위 탭 줄. 빈 곳을 끌어 두 패널을 맞바꿉니다
- **머리줄**: 사이드바 · 패널 · 가운데 화면의 맨 위 한 줄. 사이드바는 왼쪽 이름과 오른쪽 버튼, 가운데 화면은 세 구역(왼쪽 무엇 · 가운데 보기 · 오른쪽 행동)
- **헤더**: 항목 · 카드 · 창의 맨 위 줄(제목과 항목 행동)
- **배너**: 화면 맨 위 가로 알림(예제 모드)
- **색 막대**: 수정 창 헤더의 프로젝트 색
- **버튼 · 주 버튼 · 아이콘 버튼 · 텍스트 버튼**: 누르는 부품. 모양과 크기는 디자인 시스템 3절을 따른다
- **세그먼트**: 둘 이상 중 하나를 고르는 붙은 버튼(보기 전환 등)
- **필터**: 보일 것만 남기기
- **그룹**: 같은 값끼리 묶어 보이기(피드백 시각 · 화면 · 테마 · 종류)
- **정렬**: 순서 정하기
- **태그**: 둥근 작은 이름(분야, 주제, 종류)
- **배지**: 레일 버튼의 주황 수 · 점
- **툴팁**: 가리키면 뜨는 작은 이름
- **메뉴**: 버튼 아래 펼치는 목록. 고른 글 메뉴(검정) · 하이라이트 메뉴(흰색)
- **창**: 화면 위에 뜨는 작은 창(수정 창, 내보내기 설정 창, 확인)
- **입력란**: 글을 적는 곳
- **카드 · 만들기 카드**: 모서리가 둥근 상자. 줄 맨 앞의 점선 카드가 만들기 카드
- **알림**: 잠깐 뜨는 한 줄("지웠습니다 · 되돌리기")
- **시작하기 · 안내 카드 · 「여기」 표시**: 시작하기는 처음 켰을 때의 세 단계 안내 쪽(`#/start`), 안내 카드는 그 단계가 실제 화면 위에 띄우는 카드, 「여기」 표시는 누를 곳 테두리. 계정의 「시작 준비」(Getting started)와 다르다
- **기록**: 메모 · 할 일 · 질문 · 하이라이트. 오른쪽 사이드바 "정보 | 기록"
- **하이라이트**: 고른 글에 네 색을 칠한 것
- **코멘트**: 연구 내용(노트 · PDF)에 남기는 기록. 앱 화면에 남기는 말은 "피드백"
- **점검**: 앱이 자동으로 모은 볼 것(라이브러리 첫 화면)
- **확인**: 사람이 하는 확인(확인 필요 · 확인함 · 확인 전)
- **질문 · 중단 · 진행**: 피드백 재답변: 처리를 그대로 두고 묻기 · 물은 것을 하지 않고 끝내기 · 물은 대로 하게 하기
- **보기로 · 저장**: 보기로는 수정을 마치는 눈 아이콘(노트 · 개념노트 머리줄의 연필 자리, 고친 것은 저절로 저장됨). 저장은 눌러야 저장되는 곳의 주 버튼(기록 입력란, 수정 창)
- **노트**: 연구노트 · 계산 노트 모두 (예전 블록 노트도 노트 폴더로 합침)
- **테마**: 피드백을 묶는 주제(`status.yaml`의 `theme`). 프로젝트의 "주제"(Topic)와 다르다
- **분류 · 분야**: 분류는 라이브러리 나무(`subjects.yaml`), 분야는 프로젝트 · 사람에 붙이는 태그(분류에서 고른다)
- **성격 · 종류**: 성격은 노트(증명 · 계산 …) · 프로젝트(연구 · 업무), 종류는 피드백(디자인 · 버그 · 기능 · 질문)
<!-- en -->
- **Rail**: The vertical icon strip at the far left (Agents · Repositories | projects | Knowledge · Papers · Figures · Networking | at the bottom, new version · Feedback · About · Account · Settings). Project buttons show only active projects, the open one and those with "Show on rail"; drag to reorder
- **Top bar**: The single line at the top of the window (Home · left sidebar toggle · back · forward · location | server connection · search · notice bell · feedback · right sidebar toggle). The two-pane button is at the right end of the tab bar
- **Left sidebar · right sidebar**: The list next to the rail · Info and Records on the right
- **Pane (main pane · side pane)**: The central work area. Split in two, the chosen screen is the main pane and a PDF to read alongside is the side pane
- **Work panel**: The to-dos and blocked items on the right of the project home screen
- **Tab bar**: The row of tabs above a pane. Drag its empty space to swap the two panes
- **Header row**: The single line at the top of a sidebar, pane or screen. In a sidebar: the name on the left and buttons on the right; in the middle screen: three zones (left what · middle view · right actions)
- **Header**: The top line of an item, card or dialog (title and item actions)
- **Banner**: A full-width notice at the top of the screen (example mode)
- **Color bar**: The project colour in the header of the edit dialog
- **Button · primary button · icon button · text button**: Parts you press. Their look and sizes follow section 3 of the design system
- **Segmented control**: Joined buttons that pick one of several (view switches and the like)
- **Filter**: Keep only what to show
- **Group by**: Show equal values together (feedback time, screen, theme, kind)
- **Sort**: Set the order
- **Tag**: A small rounded name (field, topic, kind)
- **Badge**: The orange count or dot on a rail button
- **Tooltip**: The small name that shows on hover
- **Menu**: A list that opens under a button. Selection menu (black) · highlight menu (white)
- **Dialog**: A small window over the screen (edit dialog, export settings, confirmation)
- **Input**: A field to type in
- **Card · new card**: A rounded box. The dashed card at the start of a row is the new card
- **Toast**: A one-line message that shows briefly ("Deleted · Undo")
- **First steps · Guide card · Here outline**: First steps is the three-step guide page at first start (#/start). A guide card is the card that a step shows over the real screen. The here outline is the border around the place to click. It is different from "Getting started" in Account
- **Record**: Memo · to-do · question · highlight. "Info | Records" in the right sidebar
- **Highlight**: Selected text painted in one of four colours
- **Comment**: A record left on research content (note, PDF). Words left on the app screen are "feedback"
- **Check**: Things the app gathered for the user to look at (Library home)
- **Review**: A check that a person does (needs review · reviewed · not reviewed)
- **Ask · Stop · Proceed**: Feedback re-answers: ask and keep the handling · end without doing what was asked · let it do what was asked
- **View · Save**: View ends editing with the eye icon (in the note and concept note header row, edits save themselves). Save is the main button where you must click to save (record input, edit dialog)
- **Note**: Research notes and calculation notes
- **Theme**: The topic that groups feedback (theme in status.yaml). It is different from the "Topic" of a project
- **Subject · Field**: A subject is the library tree (subjects.yaml). A field is a tag on a project or a person, picked from the subjects
- **Kind**: Kind of a note (proof, calculation …) or a project (research, work), and kind of feedback (design, bug, feature, question)
