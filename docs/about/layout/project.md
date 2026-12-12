---
id: project
card: definition
tier: core
title: { ko: 프로젝트, en: Projects }
ui: 정의
summary:
  ko: 연구 하나를 그 GitHub 저장소와 짝지어, 질문부터 원고까지 한 자리에서 합니다. 앱이 남기는 것은 그 저장소의 workbench/에만 있습니다.
  en: Pairs one piece of research with its GitHub repository, so the user works from the question to the manuscript in one place. What the app keeps lives only in that repository's workbench/.
figure: DocKindsTable
was: [layout/terms, principles/definitions]
---
<!-- ko -->
- 프로젝트 하나는 연구 하나이고, 성격은 연구 · 업무 둘입니다. 레일의 프로젝트 단추와 홈에서 엽니다.
- 앱이 남기는 것은 연구 저장소의 `workbench/`(작업대 정보)에 있습니다. 프로젝트 정보와 주제 순서는 `research.yaml`, 주제와 그 노트는 `topics/<주제>/`(주제 없는 노트는 `notes/`), 기록은 `comments/`, 종결 조건이 있는 지시는 `tasks/`, 일지는 `log/`, 흐름은 `problems/`, 그림은 `figures/`에 있습니다. 원고는 저장소 안 어디든 두고 `research.yaml` `sources`에 적습니다. 형식은 `docs/repo-format.md` §1–8 · §16입니다.
- 프로젝트는 「공통 요소」의 기록과 흐름 확장도 담습니다.
  - 기록은 메모 · 할 일 · 질문입니다. 예전의 지시도 보이고, 맡길 일은 에이전트 입력란에 씁니다. 오른쪽 기록 패널은 지금 연 것의 기록, 왼쪽 기록 화면은 이 프로젝트의 기록(종결 조건이 있는 지시 포함)과 작업 일지이고, 둘 다 같은 목록 하나입니다(사용자가 답할 것 → 고정 → 나머지 → 접힌 완료, 11/29). 흐름 결정과 수정 검토는 따로 봅니다.
  - 종결 조건이 있는 지시는 에이전트에게 맡긴 계산 · 유도 · 대조 하나입니다. 사용자가 종결 조건을 적고 맡기면 에이전트가 그 파일을 보고서로 채우고, 사용자가 승인하거나 의견을 보냅니다(멈춤 · 폐기도 고릅니다). 흐름에 매이지 않은 일 하나로 끝나고 사용자가 결과를 직접 판단한다는 점이 흐름의 시도와 다릅니다.
  - 흐름은 예 · 아니오로 답할 수 있는 질문 하나와 그 아래의 주장 · 시도입니다. 사용자가 메시지(답이 예일 때와 아니오일 때 쓸 한 문장씩)와 독자를 써야 시작되고, 답(예 · 아니오 · 답 없음)을 골라 닫습니다. 설정 › 기능에서 설치합니다.
  - 주장은 흐름 안에서 판단할 수 있는 한 문장(진술)과 그 문장이 성립하는 범위(조건)입니다. 상태는 적지 않고 근거인 시도의 판정에서 계산합니다.
  - 시도는 주장(없으면 질문)을 겨눈 방법 하나이고 주장의 근거입니다. 후보를 먼저 늘어놓고 차례로 해 보며, 작업한 쪽이 아닌 쪽이 성립 · 폐기를 판정합니다. 한도에 닿거나 폐기가 셋 이어지면 에이전트가 방향 보고를 내고 사용자가 계속할지 정합니다.
- 기능은 [프로젝트 기능](#/about/f-project)에 있습니다.
### 목적
- 연구 하나를 그 GitHub 저장소와 짝지어, 질문부터 원고까지 한 자리에서 합니다.
### 의도
- 저장소가 주인입니다. 앱은 저장소의 구조를 바꾸지 않고, 앱이 남기는 것은 `workbench/`에만 둡니다.
### 구성요소
- **저장소** — 프로젝트와 짝인 GitHub 저장소. 맥의 폴더는 그 사본입니다. 레일 › 저장소에서 GitHub와 같은지 보고 동기화합니다.
- **현황판** — 프로젝트를 열면 처음 보이는 위젯 격자. 탭을 열지 않았을 때 봅니다.
- **프로젝트 정보** — 개요 · 현황 · 변경사항 · 규칙. 왼쪽 사이드바 맨 위에서 봅니다. 현황 · 변경사항 · 규칙은 늘 접혀 있고, 프로젝트 정보 줄을 누르면 펼칩니다.
- **주제** — 프로젝트 안의 소주제. 노트를 묶기만 하고 자기 본문은 없습니다. 왼쪽 사이드바 › 문서 › 주제에서 봅니다. 다섯까지(별표 먼저) 보이고 나머지는 「주제 n개 더 보기」로 접힙니다.
- **노트** — 주제 안에서 완결된 최소 단위 문서. 예전의 연구노트 · 계산 노트 · 주장 하나의 노트를 모두 노트라 부르고, 모두 같은 노트 폴더 형식입니다. 원고 · 개념노트 · 문헌노트는 따로입니다. 주제 › 노트 나무에서 열면 주 패널에 보입니다.
- **진술** — 번호 붙은 정의 · 정리 카드. 노트가 그 증명을 맡습니다. 노트 본문의 카드와 지도에서 봅니다.
- **원고** — 결과를 모으는 개인 초고. 왼쪽 사이드바 › 문서 › 원고에서 봅니다.
- **참고 자료** — 실제로 가진 PDF · 파일. 노트가 인용한 논문 정보(bib)와 논문 라이브러리의 PDF는 따로 봅니다. 왼쪽 사이드바 › 자료에서 봅니다.
- **작업물** — 에이전트가 건넨 파일. 왼쪽 사이드바 › 자료 › 작업물에서 봅니다.
- **왼쪽 목차** — 프로젝트 정보 · 에이전트 · 기록, 문서(수정 검토 · 원고 · 주제), 자료(참고 자료 · 작업물), 확장(켠 확장의 줄, 예: 흐름) 차례입니다. 에이전트 줄은 오른쪽 사이드바의 이 프로젝트 대화를 엽니다.
- **파일** — 저장소의 모든 파일. 왼쪽 사이드바의 「파일」 탭에서 봅니다.
### 지킬 것
- 앱은 연구 저장소의 구조를 앱에 맞게 바꾸지 않습니다. 앱이 남기는 것은 `workbench/`에만 둡니다.
- 정본은 GitHub에 있습니다. 맥의 폴더는 그 사본입니다.
- 주제 안에 주제를 두지 않습니다. 노트는 첫 주제의 폴더 안에 있고, 다른 주제에도 들면 노트 머리말(`note.yaml` `topics:`)에 더 적습니다. 주제가 없는 노트는 「노트들」에 모입니다.
- 원고는 개인 연구와 초고까지 씁니다. 공동 집필 · 투고는 Overleaf에 둡니다.
### 결정
- **첫 주제를 바꾸면 앱이 노트 폴더를 그 주제로 옮긴다.** (2026-10-13)
- **모든 프로젝트의 저장소를 레일의 「저장소」 한 곳에서 본다.** (2026-10-31)
  - 출처: #348
- **옛 「맡긴 일」을 종결 조건이 있는 지시로 합친다.** (2026-11-30)
  - 출처: #868, 사용자 결정 「안 A」
- **왼쪽 목차를 프로젝트 정보 · 에이전트 · 기록 | 문서 | 자료 | 확장으로 나눈다(시안 「프로젝트 목차」 안 3). 원고는 내가 쓰는 글이라 문서로, 자료는 읽는 파일과 만든 파일만. 프로젝트 정보의 하위 줄은 늘 접고, 주제는 다섯까지 보인다.** (2026-12-08)
  - 까닭: 목차가 길고 갈래 이름이 하는 일을 말하지 않았다.

<!-- en -->
- A project is one piece of research, and its kind is Research or Work. Open it from its rail button or from Home.
- What the app keeps is in the research repository's `workbench/` (workbench data). Project info and topic order are in `research.yaml`, topics and their notes in `topics/<topic>/` (loose notes in `notes/`), records in `comments/`, instructions with completion criteria in `tasks/`, the journal in `log/`, flows in `problems/`, figures in `figures/`. A manuscript can sit anywhere in the repository and is listed in `research.yaml` `sources`. Format: `docs/repo-format.md` §1–8, §16.
- A project also holds the records of Shared elements and the Flow extension.
  - Records are memos, to-dos and questions. Old instructions still show; work to hand over goes in the agent input. The right Records panel holds the records of what is open, and the Records screen on the left holds this project's records (instructions with completion criteria included) and the work journal; both are the same single list (what the user needs to answer → pinned → the rest → done, folded, 11/29). Flow decisions and edit reviews are seen separately.
  - An instruction with completion criteria is one calculation, derivation or comparison handed to an agent. The user writes the completion criteria and hands it over, the agent fills the file as its report, and the user approves it or sends it back (or mark it Blocked or Dropped). Unlike an attempt, it is one piece of work not tied to a flow, and the user judges its result directly.
  - A flow is one yes-or-no question and the claims and attempts under it. It starts only when the user writes its message (one sentence for a yes and one for a no) and its reader, and the user closes it by picking Yes, No or No answer. Install it in Settings › Features.
  - A claim is one sentence inside a flow that can be judged (the statement) and where it holds (the condition). Its status is not written but computed from the verdicts on the attempts that ground it.
  - An attempt is one method aimed at a claim (or at the question), and it is a ground of the claim. Candidates are listed first and tried in turn, and the side that did not do the work judges holds or drop. At the limit, or after three drops in a row, the agent files a direction report and the user decides whether to continue.
- The features are in [Project features](#/about/f-project).
### Purpose
- Pair one piece of research with its GitHub repository, so the user works from the question to the manuscript in one place.
### Intent
- The repository is the owner. The app does not change the repository's structure, and what the app keeps goes only in `workbench/`.
### Components
- **Repository** — the GitHub repository paired with a project. The folder on the Mac is a copy. See in Rail › Repositories whether it matches GitHub, and sync it there.
- **Dashboard** — the widget grid the user sees first when they open a project. Seen when no tab is open.
- **Project info** — Overview, Status, Changes and Rules. Seen at the top of the left sidebar. Status, Changes and Rules stay folded; clicking the Project info row unfolds them.
- **Topic** — a subtopic inside a project. It only groups notes and has no body of its own. Seen in Left sidebar › Documents › Topics. Up to five show (starred first); the rest fold under "Show n more topics".
- **Note** — the smallest self-contained document inside a topic. Former research notes, calculation notes and single-claim notes are all notes now, in one note folder format. Manuscripts, concept notes and literature notes are separate. Open it from Topic › note tree; it shows in the main pane.
- **Statement** — a numbered definition or theorem card. A note carries its proof. Seen as cards in a note body and on the map.
- **Manuscript** — a personal draft that gathers results. Seen in Left sidebar › Documents › Manuscript.
- **Reference materials** — PDFs and files the user actually has. Paper details a note cites (bib) and PDFs in the paper library are seen separately. Seen in Left sidebar › Materials.
- **Outputs** — files that agents handed over. Seen in Left sidebar › Materials › Outputs.
- **Left table of contents** — Project info, Agent and Records; Documents (Edit review, Manuscript, Topics); Materials (References, Outputs); Extensions (rows of extensions that are on, such as Flow). The Agent row opens this project's conversations in the right sidebar.
- **Files** — every file of the repository. Seen in the left sidebar's Files tab.
### Keep
- The app does not change the structure of a research repository to suit itself. What the app keeps goes only in `workbench/`.
- The source of truth is on GitHub. The folder on the Mac is a copy.
- Topics are not nested. A note lives in the folder of its first topic; further topics go in its front matter (`note.yaml` `topics:`). Notes without a topic gather under "Loose notes".
- A manuscript is for personal research up to a first draft. Co-writing and submission happen in Overleaf.
### Decisions
- **When the first topic changes, the app moves the note folder to that topic.** (2026-10-13)
- **The repositories of all projects are seen in one place, "Repositories" on the rail.** (2026-10-31)
  - Source: #348
- **The former "delegated task" merges into instructions with completion criteria.** (2026-11-30)
  - Source: #868, user decision "option A"
- **The left table of contents is split into Project info, Agent, Records | Documents | Materials | Extensions (mockup "Project table of contents", option 3). Manuscripts are the user's own writing, so they move to Documents; Materials keeps only files read and files made. Project info's sub-rows stay folded, and up to five topics show.** (2026-12-08)
  - Why: the list was long and its group names did not say what they held.
