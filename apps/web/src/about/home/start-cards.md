---
id: start-cards
title: { ko: 시작 카드, en: Start cards }
summary:
  ko: 홈 맨 위의 카드 둘입니다. 계정의 꼭 할 것이 남았으면 「시작 준비」, 다른 컴퓨터에서 쓰던 프로젝트가 이 컴퓨터에 없으면 「다른 컴퓨터의 프로젝트」가 보입니다(설정 › 고급 › 여러 기기로 쓰기가 켜져 있을 때만).
  en: The two cards at the top of Home. "Getting started" shows while required account steps are left, and "Projects on your other computers" shows when projects you use elsewhere are missing here (only while Settings › Advanced › Use on several devices is on).
code: [apps/web/src/SetupChecklist.tsx, apps/web/src/ElsewhereProjects.tsx, apps/server/src/accountSync.ts]
---
<!-- ko -->
- 두 카드는 위젯이 아니라 홈 위젯 격자 위의 알림이고, 보일 것이 있을 때만 나옵니다(12/6).
- 홈 맨 위의 **시작 준비** 카드는 계정의 꼭 할 것(커밋에 적힐 이름 · 내 이름과 소속 · 첫 프로젝트)이 남았을 때만 보이고, 남은 것을 적고 그 화면으로 갑니다.
- 다른 컴퓨터에서 쓰던 프로젝트 중 이 컴퓨터에 없는 것이 있으면 **다른 컴퓨터의 프로젝트 n개** 카드가 그 아래 보입니다. 여러 기기로 쓰기가 꺼진 맥(새 설치의 기본, 12/2)에는 이 카드도, 계정의 같은 절도, 시작 준비의 「다른 컴퓨터의 프로젝트」 안내도 없습니다. 몇 개는 등록만 하면 되고 몇 개는 받아야 하는지 적고, 프로젝트마다 받기(받을 곳에 이미 있으면 등록), 모두 등록 · 받기, ×로 닫기(목록이 바뀌면 다시 보임)가 있습니다. 등록하면 바로 레일과 목록에 나옵니다. 하나가 안 되면 그 줄에 이유를 적고 나머지는 계속합니다.
  - 저장소에 workbench/를 올리지 않는 프로젝트는 개인 저장소 백업의 것을 가져오고, 백업에도 없으면 새로 만들지 않고 알립니다.
- 두 카드는 카드 틀의 알림 카드입니다(12/1 「카드 통일」): 상단줄에 이름(시작 준비는 앞에 내 차례 점, 뒤에 한 것 / 꼭 할 것 수), 본문줄에 설명과 줄, 하단줄에 링크(계정 열기 · n개 더 보기). 모두 등록 · 받기는 상단줄 오른쪽 닫기 × 앞의 채우지 않은 단추입니다. 누르면 열리는 카드가 아니라 가리켜도 그림자가 생기지 않습니다.
  - 목록은 각 컴퓨터가 개인 저장소에 올린 것입니다. 등록할 때 그 컴퓨터의 성격 · 분야 · 진행 상태 · 레일에 보이기 · 색도 가져오고, 그 뒤에도 한쪽에서 고치면 맞추기(설정 › 백업, 한 시간마다) 뒤 다른 컴퓨터가 더 늦게 고친 쪽을 따릅니다. 그래서 한 컴퓨터에서 완료로 바꾼 프로젝트가 다른 컴퓨터에서 진행으로 남지 않습니다.
<!-- en -->
- Both cards are notices above the Home widget grid, not widgets, and show only when there is something to show (12/6).
- The **Getting started** card at the top of Home shows only while required steps on the Account page are left (name on commits · your name and affiliation · first project). It lists what is left and opens that screen.
- If projects you use on another computer are missing here, a **n projects on your other computers** card shows below it. On a Mac with Use on several devices off (the default on a new install, 12/2) there is no such card, no such section in Account and no such hint in Getting started. It says how many only need registering and how many need downloading, with Download for each (Register when the folder is already there), Register and download all, and × to close it (it comes back when the list changes). Registered projects appear on the rail and in the list right away. If one fails, its row says why and the rest continue.
  - For projects whose repository does not hold workbench/, it is taken from the personal repository backup; if the backup has none either, nothing is created and the row says so.
- Both cards use the card frame as notice cards (12/1 "one card design"): the name on the top row (Getting started adds the your-turn dot in front and done / required after it), the description and rows in the body, and a link on the bottom row (Open Account · n more). Register and download all is an unfilled button on the right of the top row, before the close ×. They do not open anything, so hovering adds no shadow.
  - Each computer puts its list in your personal repository. Registering also brings that computer's kind, fields, progress state, rail visibility and color, and later changes on either side are followed after a sync (Settings › Backup, hourly): the computer that changed it last wins. So a project marked done on one computer no longer stays active on another.
