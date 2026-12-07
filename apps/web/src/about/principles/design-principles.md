---
id: design
kind: norm
title: { ko: 디자인 원칙, en: Design principles }
summary:
  ko: 화면을 만들 때 왜 그렇게 하는지입니다. 지킬 값 · 기호 · 배치 규칙은 화면 기준 쪽에 있습니다.
  en: Why screens are built the way they are. The values, symbols and layout rules to follow are in Screen standards.
prs: [346]
---
<!-- ko -->
- **무채색이 기본, 색은 상태에만.** 화면에서 색을 보면 곧 상태나 차례라고 읽히게 합니다. 색마다의 뜻과 한도는 [화면 기준 › 값과 부품](#/about/design)에 있습니다.
- **행동 하나에 이름 하나, 기호 하나.** 같은 기호는 어느 화면에서나 같은 일을 합니다. 기호 표는 [화면 기준 › 기호와 행동](#/about/design)에 있습니다.
- **화면은 "어디 있나"보다 "무엇을 묻나"로 나눈다.** 파일 위치가 아니라 사용자가 묻는 질문으로 나눕니다: 홈은 모든 프로젝트와 이번 주, 프로젝트 첫 화면은 어디까지 왔고 다음에 무엇을 하나, 지식은 주제마다 내가 아는 것입니다.
- **같은 일은 한 곳에서.** 할 일은 기록 화면, 저자 정보는 사람 페이지에서 고칩니다. 프로젝트 첫 화면과 정보 화면의 연필은 같은 수정 창을 엽니다.
- **목록은 하나, 순서가 뜻.** 목록을 묶음으로 나누지 않고 순서로 무엇을 먼저 볼지 알립니다: 사용자가 답할 것 → 고정한 것 → 나머지 → 접힌 완료. 종류로 거르기는 버튼 줄이 아니라 필터 메뉴 안에 둡니다(11/28 · 11/29). 오른쪽 기록 칸과 넓은 기록 화면이 같은 목록이고, 에이전트 대화 목록만 상태 묶음(내 차례 · 작업 중 · 대기 · 종료, 빈 묶음은 숨김)을 둡니다.
- **같은 뜻은 같은 모양.** 사용자 차례는 어디서나 주황 수나 점 하나의 모양이고, 처리 상태 태그는 무채색입니다. 설정에서 누르면 바로 적용되는 켬 · 끔은 모두 스위치, 절은 모두 「이름 + 한 줄 설명 + 값」 줄 카드입니다. 사이드바 · 패널 맨 위 머리줄은 지금 칸의 이름을 적고, 다른 칸은 그 오른쪽 보기 단추로 엽니다(11/29). 왼쪽 사이드바의 목록 · 목차 단추는 어느 화면에서나 같은 자리에 늘 있고, 쓸 수 없으면 흐립니다(11/30).
- **군더더기 없이, 쉬운 말로.** 같은 이름을 한 화면에서 두 번 크게 쓰지 않고, 카드에는 제목과 한 줄 설명만 둡니다. 새로 지은 용어를 쓰지 않고, 버튼은 하는 일을 동사로 적습니다. 풀어 쓴 말("나온 곳")보다 널리 쓰는 짧은 말("출처")을 쓰고(10/30), 짝을 이루는 말은 짝을 맞춥니다(전 · 후, 10/13). 긴 설명은 화면 대신 소개에 둡니다(11/29).

<!-- en -->
- **Neutral by default, color only for status.** A color on screen should read at once as a status or a turn. What each color means and how many there are is in [Screen standards › Values and components](#/about/design).
- **One name and one symbol per action.** The same symbol does the same thing on every screen. The symbol table is in [Screen standards › Symbols and actions](#/about/design).
- **Screens are divided by "what am I asking", not "where is it".** Not by where files live but by the question the user asks: Home is all projects and this week, a project's home screen is how far it has come and what comes next, and Knowledge is what the user knows, by topic.
- **One place for each job.** To-dos are edited in the Records screen, author details on the person's page. The pencil on the project home screen and on the project info screen opens the same edit dialog.
- **One list, and order carries the meaning.** Lists are not split into groups; the order says what to look at first: what the user needs to answer → pinned → the rest → done, folded. Filtering by kind sits in the filter menu, not in a row of buttons (11/28 · 11/29). The right Records pane and the wide Records screen are the same list; only the agent conversation list keeps status groups (Your turn · Working · Queued · Done, empty ones hidden).
- **Same meaning, same shape.** The user's turn is one orange shape everywhere, a count or a dot, and processing-state tags are neutral. Every on/off in Settings that applies when the user presses it is a switch, and every section is a row card of name, one-line description and value. The header at the top of a sidebar or panel names the current pane, and the view buttons on its right open the others (11/29). The list and Contents buttons of the left sidebar are always in the same place on every screen and are faded when they cannot be used (11/30).
- **Clean and plain.** The same name is not shown large twice on one screen, and cards carry only a title and a one-line description. No newly coined terms; buttons say what they do with a verb. Short established terms ("Source") beat spelled-out phrases ("Where it came from") (10/30), and paired words stay paired (Before · After, 10/13). Long explanations go in About, not on the screen (11/29).
