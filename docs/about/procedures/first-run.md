---
id: first-run
title: { ko: 시작하기, en: First steps }
summary:
  ko: 새로 설치한 앱을 처음 켜면 홈 대신 시작하기 쪽이 열려, Claude 로그인 · 폴더 고르기 · 첫 질문의 세 단계를 실제 화면에서 따라가게 합니다. 건너뛸 수 있고 설정 › 앱 기본정보에서 다시 봅니다.
  en: On the first launch of a new install, First steps opens instead of Home and walks through three steps on the real screens: sign in to Claude, choose a folder, ask a first question. The user can skip it and see it again in Settings › About this app.
code: [apps/web/src/Tutorial.tsx, apps/web/src/tutorialGuide.tsx, apps/web/src/styles/tutorial.css, apps/web/src/styles/parts/guide.css, apps/web/src/api/tutorial.ts, apps/server/src/tutorial.ts, apps/server/src/centralStart.ts, apps/server/src/routes/tutorial.ts, packages/core/src/contract/tutorial.ts]
was: [home/first-run]
---
<!-- ko -->
- **언제 열리나**: 새로 설치한 앱(설치할 때 새 설치 표식이 남은 컴퓨터)을 처음 켜면 홈 대신 **시작하기**(`#/start`)가 열립니다. 마치거나 건너뛸 때까지 앱을 켤 때마다 그렇습니다. 원래 쓰던 사람(표식이 없는 설치)과 개발용 예제 모드에는 저절로 열리지 않고, 설정 › 앱 기본정보의 **시작하기 · 다시 보기**로만 엽니다(12/2 사용자 결정).
- **시작하기 쪽**은 세 단계를 늘 줄 카드로 보입니다: 지금 단계는 주황 점과 주 버튼, 마친 단계는 청록 점과 한 일(로그인한 계정 · 고른 폴더와 노트 수 · 답한 노트), 남은 단계는 옅은 글자입니다. 머리줄 오른쪽 **건너뛰기**로 끝내고, 끝낸 뒤에는 「처음부터 다시 보기」가 남습니다.
- 단계 버튼은 **실제 화면**으로 데려가고, 그 화면 아래 가운데에 **안내 카드**(시작하기 n / 3 · 단계 점 · 건너뛰기, 할 일 두세 줄)가 뜨고 누를 곳에 **「여기」 표시**(입력란 초점 색 테두리)가 둘립니다. 단계를 마치면 시작하기 쪽으로 돌아와 그 줄이 「됨」이 됩니다. 카드는 창이 떠 있으면 창 옆에, 누를 곳을 가리게 되면 위로 옮겨 앉습니다.
  - **Claude 로그인**: 설정 › 에이전트 › 에이전트 계정의 「터미널에서 로그인」(앱 안 터미널에 로그인 명령이 들어감)을 짚습니다. 이 컴퓨터의 Claude Code가 이미 로그인돼 있으면 이 단계는 처음부터 「됨」이고, 로그인되면 자동으로 돌아옵니다.
  - **폴더 고르기**: 새 프로젝트 창을 엽니다. 파일은 옮기지 않고 그 폴더 안에 `workbench/` 하나만 더합니다. git 저장소가 아닌 폴더도 그대로 등록하고(창이 「변경 이력이 남지 않습니다」라고 알림, git으로 만들지 않음), 이미 등록한 폴더면 「이 프로젝트로 하기」로 고릅니다. 노트가 하나도 없으면 **예제 노트 「처음 노트」** 하나(물어볼 문장 둘이 든 짧은 노트, 다 보고 지워도 된다고 적힘)를 `workbench/notes/`에 만들고, 노트가 있으면 만들지 않고 가장 최근에 고친 Markdown 노트를 씁니다.
  - **질문 남기기**: 그 노트를 열고 글 고르기 → 「질문」 → `@claude` 뒤에 적고 보내기 → 「에이전트가 받았습니다」(기다린 초를 셈, 보통 20초 안) → 답이 오면 그 질문의 딸린 답을 펼쳐 보이고 「마치기」. 실제 에이전트가 노트를 읽고 기록 옆에 답합니다(12/2 잰 값: git 폴더 12–14초, git 아닌 폴더 16초).
- 세 단계를 마치면 **준비됐습니다**: 세 줄 모두 청록, 「중앙과 이어서 정하기」 · 「<폴더> 열기」 · 「홈으로」, 다음에 해 볼 것 두 줄(노트 맡기기 · 소개).
  - **중앙과 이어서 정하기**를 누르면 중앙 대화가 열리고, 앱이 고른 프로젝트의 이름과 함께 안내를 부탁합니다(12/29, 명세 171). 누르기 전에는 중앙이 돌지 않습니다. 이미 쓰던 중앙이 있으면 그 대화에 이어 보냅니다. 다시 눌러도 되풀이해 보내지 않고 중앙만 엽니다.
  - 중앙은 무엇부터 할지 묻습니다: 프로젝트의 설명과 지침, 내 주제로 라이브러리 정리(라이브러리가 비어 있을 때만), 앱으로 할 수 있는 일 듣기. 앞의 둘은 그 [주 대화](#/about/agents/conversation-list)의 링크로 답하고, 인터뷰는 주 대화가 합니다.
- 진행은 이 컴퓨터의 `config.yaml` `tutorial:`(마침 · 건너뜀과 그때, 고른 프로젝트와 노트, 질문을 센 때, 중앙에 안내를 부탁했는지)에 둡니다. 「다시 보기」는 그 값을 지워 처음부터 엽니다. 로그인은 이 컴퓨터의 상태라 그대로 「됨」일 수 있습니다.
- 시작하기는 등록 · 기록 · 설정 화면에 걸친 본체 기능입니다(확장 아님). 화면 파일은 고치지 않고 `data-ui` 이름으로만 누를 곳을 찾습니다(새 프로젝트 창은 시작하기 모양만 받음).
<!-- en -->
- **When it opens**: on the first launch of a new install (a computer where the installer left the new-install marker), **First steps** (`#/start`) opens instead of Home, every launch until the user finishes or skips it. Existing users (installs without the marker) and the sample mode for development never get it automatically; they open it only with **First steps · See again** in Settings › About this app (12/2 user decision).
- **The First steps page** always shows the three steps as row cards: the current step has an orange dot and the primary button, finished steps a teal dot and what was done (the signed-in account · the chosen folder and its note count · the note that got an answer), and later steps are dimmed. **Skip** on the right of the header row ends it, and after that "Start over" stays.
- Each step button takes the user to the **real screen**, where a **guide card** (First steps n / 3 · step dots · Skip, two or three lines on what to do) shows at the bottom centre and a **Here outline** (the input focus color) circles what to press. When the step is done the user comes back to First steps and that row is Done. The card sits beside a dialog when one is open, and moves up when it would cover what to press.
  - **Sign in to Claude**: points at "Sign in in terminal" in Settings › Agents › Agent accounts (it puts the sign-in command into the app's terminal). If Claude Code on this computer is already signed in, the step is Done from the start; once the user signs in, they come back by themselves.
  - **Choose a folder**: opens the New project dialog. Nothing is moved; only `workbench/` is added inside the folder. A folder that is not a git repository is added as it is (the dialog says no history is kept; it is not turned into one), and an already added folder is picked with "Use this project". If it has no notes at all, one **sample note "First note"** (a short note with two sentences to ask about, saying it can be deleted afterwards) is made in `workbench/notes/`; otherwise nothing is made and the most recently edited Markdown note is used.
  - **Leave a question**: opens that note: select text → Question → write after `@claude` and send → "The agent has it" (counting the seconds, usually within 20) → when the answer arrives, the question's answer is unfolded and Finish shows. The real agent reads the note and answers beside the record (measured 12/2: 12–14 s for a git folder, 16 s for a non-git folder).
- After the three steps comes **You are ready**: all three rows teal, "Continue with Central" · "Open <folder>" · "Go to Home", and two lines to try next (hand off a note · About).
  - **Continue with Central** opens the central conversation, and the app asks it to go on guiding the user, with the name of the chosen project (12/29, spec 171). Central does not run before the press. If a central conversation is already in use, the request goes to it. Pressing again only opens Central and sends nothing more.
  - Central asks what to do first: the project's description and guidance, arranging the library for the user's own topics (only when the library is empty), or hearing what the app can do. It answers the first two with a link to that [main conversation](#/about/agents/conversation-list), and the main conversation does the interview.
- Progress lives in this computer's `config.yaml` `tutorial:` (done or skipped and when, the chosen project and note, when question counting started, whether Central was asked to guide). See again clears it and opens from the beginning. Sign-in is this computer's state, so it may stay Done.
- First steps is a core feature spanning the register, records and settings screens (not an extension). It does not edit those screens; it finds what to press by `data-ui` names only (the New project dialog only takes the First steps mode).
