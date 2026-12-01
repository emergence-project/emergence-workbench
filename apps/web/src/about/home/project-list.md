---
id: project-list
title: { ko: 프로젝트 목록, en: Project list }
summary:
  ko: 모든 프로젝트를 목록이나 카드로 보고, 성격 · 진행 상태로 거르고, 상태 기호로 확인할 것과 받을 것을 보고, 끌어서 순서를 바꿉니다.
  en: See every project as a list or as cards, filter by kind and progress, read status marks for what to review and what to pull, and drag to reorder.
code: [apps/web/src/HomePage.tsx, apps/web/src/homeData.ts]
prs: [95, 112, 204, 219, 236, 241, 243, 248, 272, 340, 341, 391, 403, 470]
was: [home/project-list-and-cards]
---
<!-- ko -->
- 오른쪽 위에서 **목록**(기본)과 **카드** 보기를 고릅니다. 고른 보기는 기억합니다. 어디를 눌러도 그 프로젝트 첫 화면이 열립니다.
- 프로젝트마다 **성격**(연구 · 업무 중 하나), **분야**(개념노트 분류에서 고르는 태그 여러 개), **진행 상태**(진행 · 멈춤 · 완료)가 있습니다. 왼쪽 필터는 성격(전체 · 연구 · 업무), 오른쪽 필터는 진행 상태입니다. 분야는 보이기만 합니다. 세 값은 프로젝트 첫 화면이나 정보 화면의 연필로 여는 수정 창에서 고르고, 이 컴퓨터의 설정에 남습니다. 개인 저장소 백업을 쓰면 다른 컴퓨터와 맞춰져 더 늦게 고친 쪽을 따릅니다(위 「시작 카드」, 예전 "업무" 태그는 성격 업무로, 나머지 태그는 분야로 읽습니다).
- 상태 기호(아래 「한 일 달력」의 표): 주황 점은 **확인 필요**(판단할 지시 · 에이전트 고침 · 에이전트가 물은 기록 · 결정을 기다리는 흐름의 합, 레일의 수와 같음. 가리키면 내역이 나옵니다), 돌아가는 화살표는 **업데이트 필요**(GitHub에 받을 새 커밋), 둘 다면 화살표 오른쪽 위에 주황 점. 기호 뜻은 목록 오른쪽 아래에도 있습니다.
  - 앱은 정한 간격(처음 10분, 설정 › 동기화)마다 GitHub를 확인해, 받을 수 있으면(빨리 감기만) 자동으로 받습니다(진행 중인 프로젝트만). 화살표가 남아 있으면 지금 눌러 받거나, 받지 못한 까닭을 툴팁에서 봅니다.
  - 폴더가 main 같은 기본 브랜치가 아닌 다른 브랜치(에이전트가 바꿔 둔 `claude/…` 등)에 있으면 새 커밋이 없어도 화살표가 뜨고, 자동으로 받기와 기록 올리기를 멈춥니다: 그 브랜치로 올라간 기록은 다른 컴퓨터에서 보이지 않기 때문입니다. 터미널에서 `git switch main`으로 돌려 놓으면 다시 됩니다.
- 카드는 카드 틀(12/1 「카드 통일」의 여는 카드, 미리보기 칸이 왼쪽)입니다: 왼쪽에 프로젝트 색 영역과 프로젝트 그림, 상단줄에 확인 필요 점 · 이름 · 성격(네모 태그) · 오른쪽 끝 업데이트 기호, 본문줄에 한 줄 설명과 분야(알약 태그), 하단줄에 최근 시각 · 진행 상태(모양은 [화면 기준](#/about/design)). 그 프로젝트의 변경사항 쪽을 마지막으로 연 뒤 변경사항이 있으면 최근 시각 자리에 **변경사항 N**이 보입니다.
- 카드의 색 영역(목록은 이니셜 아이콘)을 잡아 끌면 순서가 바뀝니다. 목록 · 카드 · 레일이 같은 순서입니다.
<!-- en -->
- At the top right you choose between the **List** view (default) and the **Cards** view. Your choice is remembered. Clicking anywhere on a project opens its home screen.
- Each project has a **kind** (Research or Work), **fields** (several tags chosen from the concept note subjects), and a **progress status** (In progress · Paused · Done). The left filter is kind (All · Research · Work) and the right filter is progress status. Fields are only shown. All three are chosen in the edit dialog opened by the pencil on the project home screen or the info screen, and are kept in this computer's settings. With the personal repository backup they are matched across computers, and the later edit wins (see "Start cards" above; an old "업무" (work) tag is read as kind Work, and other tags are read as fields).
- Status symbols (see the table under "Activity calendar" below): an orange dot means **Needs review** (the sum of instructions to decide, agent edits, agent questions and flows waiting for a decision, the same count as on the rail; hover for the breakdown), a circular arrow means **Update available** (new commits to pull from GitHub), and when both apply an orange dot sits at the arrow's top right. The symbol legend is also at the bottom right of the list.
  - At the set interval (10 minutes at first, Settings › Sync) the app checks GitHub and pulls on its own when it can (fast-forward only, active projects only). If the arrow stays, click it to pull now, or see the reason in its tooltip.
  - When the folder is on a branch other than the default one (such as a `claude/…` branch an agent switched to), the arrow shows even without new commits and automatic pulls and record pushes stop, because records pushed to that branch are not seen on your other computers. Run `git switch main` in a terminal to resume.
- A card uses the card frame (12/1 "one card design", an opening card with the preview on the left): the project's color area and image on the left, the Needs review dot · name · kind (square tag) · the update mark at the right end on the top row, the one-line description and fields (pill tags) in the body, and the last activity time · progress status on the bottom row (how it looks is in [Screen standards](#/about/design)). If anything changed since you last opened that project's Changes page, **Changes N** shows in place of the last activity time.
- Drag a card's color area (in the list, the initials square) to reorder. The list, cards and rail all share the same order.
