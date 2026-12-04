---
id: code-map
kind: reference
title: { ko: 코드 지도와 검사, en: Code map and checks }
summary:
  ko: 새 화면 · API · 저절로 도는 일을 어느 파일에 더하는지, 검사와 CI가 무엇을 보는지입니다.
  en: Which file a new screen, API or background job goes in, and what the checks and CI look at.
code: [apps/server/src/app.ts, apps/server/src/routes/context.ts, apps/server/src/routes/apiIndex.ts, apps/server/src/scheduler.ts, apps/server/src/fsutil.ts, apps/server/src/git.ts, apps/server/src/testkit.ts, apps/web/src/router.ts, apps/web/src/queries.ts, apps/web/src/globalPages.tsx, apps/web/src/api/http.ts, apps/web/src/api.ts, apps/web/src/i18n.ts, apps/web/src/uiNames*.json, apps/web/src/autosave.ts, apps/web/src/unsent.ts, apps/web/src/main.tsx]
---
<!-- ko -->
- 여러 대화가 동시에 고쳐도 덜 부딪히게 나눈 자리입니다. 기능마다의 파일은 그 기능의 절에 있습니다.
- **서버.**
  - `apps/server/src/app.ts`에는 뼈대(파일 감시, 실시간 알림, 오류 처리)만 둡니다. API는 화면 갈래마다 `routes/<갈래>.ts`의 `register…(app, ctx)`에 있고, 함께 쓰는 것은 `routes/context.ts`의 `RouteContext`입니다. 새 갈래는 파일을 만들고 `app.ts`에 등록 한 줄을 더합니다.
  - 저절로 도는 일(받기 · 올리기 · 백업 · 새 논문 찾기)은 `scheduler.ts`의 `repeat(app, { first, every, run })`로 겁니다. 겹침을 막고, 앱을 닫으면 멈추고, 설정 › 동기화 간격을 바로 따릅니다.
  - 읽은 뒤 바뀌어 쓰지 않을 때는 `ConflictError(문장, 지금 hash)`를 던집니다. 오류 처리기가 409와 `currentHash`를 보내니, 라우트에서 감싸지 않습니다.
  - `research.yaml`은 `editResearchYaml`로만 고칩니다. 저장소 밖 경로 판정은 `fsutil.ts`의 `isOutside` · `isInside`를 씁니다(`startsWith('..')`는 `..notes` 같은 이름도 거절합니다).
  - 서버의 git은 `git.ts`(비동기, 시간 한도 표 `GIT_TIMEOUT`)로만 부릅니다. STATUS는 `agentStatus.ts`의 `statusFor` · `writeStatusFor`로 만듭니다.
  - `GET /api`가 대표 경로를, `GET /api?all=1`이 모든 경로를 돌려줍니다(`routes/apiIndex.ts`). 에이전트는 화면 대신 이 API를 써도 됩니다.
  - 에이전트용 MCP 입구는 `apps/server/src/mcp.ts` · `pnpm mcp`입니다. 도구는 앱 서버 API만 부르고 파일을 직접 읽거나 쓰지 않습니다. 도구 표는 `docs/agent-mcp.md`에 있습니다.
  - API 계약(`packages/core/src/contract/`)은 [기술 선택과 근거](#/about/building)에 있습니다. 요청은 `parseBody`로 검사하고, 라우트에 `replies(C.응답)`을 붙이면 테스트가 성공 응답과 오류 응답(`ErrorReply`)을 검사합니다. 버전이 다를 수 있는 컴퓨터끼리의 통로는 `knownOnly`로 모르는 칸을 버립니다.
- **화면.**
  - 상단바 · 레일 · 패널은 `App.tsx`, 프로젝트 사이드바는 `Sidebar.tsx`, 둘이 함께 읽는 자료는 `projectData.ts`의 `useProjectData`입니다.
  - 서버 자료는 화면 캐시(`queries.ts`)에 키로 두고, 파일 알림은 `invalidationKeys` 표가 고른 키만 다시 받습니다. 새 화면은 `useQuery`와 그 표에 한 줄을 씁니다.
  - 프로젝트에 속하지 않는 화면(지식 · 피드백 · 소개 · 설정)은 `globalPages.tsx` 목록에 더합니다. 주소와 화면은 `router.ts`, 프로젝트 안의 탭은 `Workspace.tsx`의 `Tab`과 `App.tsx`의 `renderTab`에 더합니다.
  - 서버 호출은 `api/<갈래>.ts`에 두고 `api.ts`에 `export *` 한 줄을 더합니다. 공통 도우미는 `api/http.ts`입니다.
  - 스타일은 `tokens.css`와 `styles/<화면>.css`입니다. `main.tsx`의 import 차례가 우선순위라, 새 화면은 자기 파일을 맨 아래에 더하고 남의 화면 파일은 고치지 않습니다. 여러 화면이 쓰는 부품은 `styles/parts/`에 둡니다.
  - 화면 글은 `t('한국어', 'English')`로 씁니다. 저장 값은 한국어 그대로 두고 보여 줄 때만 `shown()`을 씁니다. 영어 예제는 `pnpm dev:en`과 `fixtures/en/`입니다.
  - `data-ui` 값은 피드백의 부위 이름이라 바꾸지 않습니다. 새 값은 `uiNames.en.json`에 영어 이름을 더하고, 없앤 값은 `uiNames.old.en.json`으로 옮깁니다.
  - 저장하지 않은 고침(`autosave.ts`)이나 보내지 않은 글(`unsent.ts`)이 있으면 저절로 하는 새로 고침을 미룹니다. 초안을 쥐는 곳을 새로 만들면 `draftMap` · `draftSource` · `useUnsent` 중 하나를 씁니다.
- **검사.**
  - `pnpm test`는 앞 검사가 실패해도 뒤 검사를 모두 돌리고 끝에 모아 알립니다(`scripts/ci/test-all.mjs`). 서버 테스트 한도는 20초이고, 작은 맥에서 넘으면 그 파일만 `--maxWorkers=1`로 다시 돌립니다. 파일 감시 이벤트가 오지 않는 곳(Codex 샌드박스 등)에서는 `CHOKIDAR_USEPOLLING=1 pnpm test`로 돌립니다.
  - 테스트의 예제 연구와 임시 폴더는 `testkit.ts`의 `useSampleApp()`으로 준비합니다. 임시 폴더는 `os.tmpdir()` 아래에만 만듭니다.
  - CI(`.github/workflows/ci.yml`)는 PR마다 형식 검사 · 테스트 · 빌드 · 화면 그림 · 브라우저 검사를 돌립니다. main 푸시와 문서만 바뀐 PR에서는 돌지 않습니다. Actions 분량이 바닥나면 클라우드 세션에서 `pnpm test`와 `pnpm type-check`가 통과한 뒤 합칩니다.
  - 컴파일이 걸린 테스트는 TeX가 필요해 `ci.yml`에서 건너뜁니다. 컴파일 · 원고 · 서식 파일이 바뀐 PR에서만 `tex.yml`이 TeX를 깔아 돌리고, 맥에서도 확인합니다.
  - `pnpm shots`는 예제 모드로 주요 화면과 폰 폭 화면을 `shots/`에 찍고, 콘솔 오류나 빈 화면이 있으면 실패합니다. 분류 화면은 `SHOTS_SUBJECTS=1`로 따로 찍습니다. 클라우드에서는 `CHROMIUM_PATH=/opt/pw-browsers/chromium`을 붙입니다. 그림은 2배 픽셀이라 크기를 말하기 전에 CSS px로 바꿉니다. 화면 PR에는 시안과 실제 스타일을 견준 「시안과 다른 것」을 적습니다.
  - 화면이 바뀌면 안 되는 구조 변경은 전후 그림이 바이트 단위로 같은지 `cmp`로 봅니다.
  - `pnpm test:browser`는 초안 · 검색 결과, 탭을 닫을 때의 저장, 알림 배너가 사라지지 않는지 봅니다(`scripts/shots/`). 이 흐름의 버그를 고치면 사례를 더하고, 이 흐름의 화면을 바꾸면 사례도 고칩니다.
  - 래칫(`scripts/ci/check-ratchet.mjs`)은 600줄 넘는 파일 수와 타입 단언 수가 기준(`ratchet.json`)을 넘지 못하게 합니다. 600줄은 나눌지 검토하라는 신호입니다. 한 가지 일을 하는 파일이면 기준을 올리고 커밋에 이유를 씁니다. 줄였으면 `--update`로 기준을 낮춥니다.
- **서버 없이 쓰는 에이전트 명령.** 연구 저장소 폴더를 주면 앱 서버 없이 화면과 같은 계산을 합니다. 클라우드에서도 됩니다.
  - `pnpm agent:status <폴더>`: 지금 상태(할 일 · 맡긴 일 · 질문 · 검토 대기 · 최근 기록). `--section <절>`, `--full`, `--all`
  - `pnpm agent:check <폴더>`: 직접 고친 파일의 형식과 공통 규칙이 막는 변경을 검사(읽기만)
  - `pnpm agent:records <폴더>` · `pnpm agent:answer <폴더> <대상> <id> "<답>"`: 기록 보기와 답하기. `--unanswered` · `--replied` · `--unsorted`
  - `pnpm agent:problem <폴더> …`: 흐름의 주장과 시도를 읽고 씀
  - `pnpm agent:feedback <피드백 폴더> --me <이름>`: 피드백의 에이전트 차례를 보고 맡음(`--peek`은 보기만)
- **에이전트가 만든 명령 돌리기.**
  - 에이전트가 만들거나 조합한 셸 명령을 실제로 돌려 보는 검증은 `pnpm agent:contained`(`scripts/agent-contained.mjs`)로만 돌립니다. 시간 한도는 셸만 죽여서, 셸이 띄운 프로세스가 남아 디스크를 채운 일이 있었습니다(11/26).
  - 실행기는 파일 크기 · CPU 시간 상한을 걸고, 끝날 때마다 프로세스 묶음 전체를 죽이고, 실행 폴더를 지웁니다. 남은 공간이 5GB보다 적으면 돌리지 않습니다.
  - 여러 개는 `--jobs <jobs.json> --parallel <n>`으로 돌리고, 끝 줄의 「남은 프로세스」가 0인지 봅니다. 하위 에이전트에게 맡기면 끝 줄을 보고에 넣게 하고, 받은 뒤 남은 프로세스와 공간을 한 번 더 봅니다.
<!-- en -->
- Where things go so that several conversations can change the app at once with fewer clashes. Each feature's own files are in that feature's section.
- **Server.**
  - `apps/server/src/app.ts` holds only the frame (file watching, live notices, error handling). APIs live per screen area in `routes/<area>.ts` as `register…(app, ctx)`, sharing `RouteContext` from `routes/context.ts`. A new area is a new file plus one registration line in `app.ts`.
  - Background jobs (pull, push, backup, new-paper search) are set with `repeat(app, { first, every, run })` in `scheduler.ts`. It prevents overlap, stops when the app closes, and follows Settings › Sync intervals at once.
  - When a file changed after it was read, throw `ConflictError(message, current hash)`. The error handler sends 409 with `currentHash`, so routes do not wrap it.
  - `research.yaml` is changed only through `editResearchYaml`. Paths outside a repository are judged with `isOutside` and `isInside` in `fsutil.ts` (`startsWith('..')` would also reject names like `..notes`).
  - The server calls git only through `git.ts` (async, with the timeout table `GIT_TIMEOUT`). STATUS is built with `statusFor` and `writeStatusFor` in `agentStatus.ts`.
  - `GET /api` returns the main routes and `GET /api?all=1` every route (`routes/apiIndex.ts`). Agents may use this API instead of the screens.
  - The MCP entry for agents is `apps/server/src/mcp.ts` and `pnpm mcp`. Its tools call only the app server's API and never read or write files directly. The tool table is in `docs/agent-mcp.md`.
  - API contracts (`packages/core/src/contract/`) are described in [Technology and why](#/about/building). Request bodies are checked with `parseBody`; adding `replies(C.Reply)` to a route makes the tests check its success replies and error replies (`ErrorReply`). Channels between computers that may run different versions drop unknown fields with `knownOnly`.
- **Screens.**
  - The top bar, rail and panels are in `App.tsx`, the project sidebar in `Sidebar.tsx`, and the data both read in `useProjectData` of `projectData.ts`.
  - Server data sits in the screen cache (`queries.ts`) under keys, and a file notice refetches only the keys the `invalidationKeys` table picks. A new screen adds `useQuery` and one line to that table.
  - Screens outside a project (Knowledge, Feedback, About, Settings) are added to the list in `globalPages.tsx`. Addresses and screens are in `router.ts`; tabs inside a project are added to `Tab` in `Workspace.tsx` and `renderTab` in `App.tsx`.
  - Server calls go in `api/<area>.ts`, with one `export *` line in `api.ts`. Shared helpers are in `api/http.ts`.
  - Styles are `tokens.css` and `styles/<screen>.css`. The import order in `main.tsx` is the priority, so a new screen adds its own file at the bottom and does not edit another screen's file. Parts shared by several screens go in `styles/parts/`.
  - Screen text is written as `t('Korean', 'English')`. Stored values stay in Korean and are shown with `shown()`. The English sample is `pnpm dev:en` with `fixtures/en/`.
  - `data-ui` values are the part names used by feedback, so they are not changed. A new value gets an English name in `uiNames.en.json`; a removed one moves to `uiNames.old.en.json`.
  - Automatic reloads wait while there are unsaved edits (`autosave.ts`) or unsent text (`unsent.ts`). A new place that holds drafts uses one of `draftMap`, `draftSource` or `useUnsent`.
- **Checks.**
  - `pnpm test` runs every check even after one fails and reports the failures together at the end (`scripts/ci/test-all.mjs`). Server tests time out at 20 seconds; on a Mac with little memory, rerun that file with `--maxWorkers=1`. Where file-watch events do not arrive (a Codex sandbox, for example), run `CHOKIDAR_USEPOLLING=1 pnpm test`.
  - Tests prepare the sample research and temporary folders with `useSampleApp()` in `testkit.ts`. Temporary folders are made only under `os.tmpdir()`.
  - CI (`.github/workflows/ci.yml`) runs type checks, tests, the build, screenshots and browser checks on every PR. It does not run on pushes to main or on PRs that change only documents. When the Actions allowance runs out, a PR is merged after `pnpm test` and `pnpm type-check` pass in a cloud session.
  - Tests that compile need TeX, so `ci.yml` skips them. Only PRs that change compiling, manuscript or format files run `tex.yml`, which installs TeX; they are also checked on a Mac.
  - `pnpm shots` takes the main screens and phone-width screens into `shots/` from the sample mode, and fails on console errors or blank screens. Subject screens are taken separately with `SHOTS_SUBJECTS=1`. In the cloud, add `CHROMIUM_PATH=/opt/pw-browsers/chromium`. Screenshots are at 2× pixels, so convert to CSS px before stating a size. A screen PR lists "differences from the mockup", comparing the mockup with the actual styles.
  - A structural change that must not change the screens is checked by comparing the before and after images byte for byte with `cmp`.
  - `pnpm test:browser` checks that drafts and search results, edits when a tab closes, and notice banners do not get lost (`scripts/shots/`). Fixing a bug in these flows adds a case; changing the screens of these flows updates the cases.
  - The ratchet (`scripts/ci/check-ratchet.mjs`) keeps the number of files over 600 lines and of type assertions from going past the baseline (`ratchet.json`). 600 lines is a signal to consider splitting. For a file that does one job, raise the baseline and give the reason in the commit. After a reduction, lower it with `--update`.
- **Agent commands that need no server.** Given a research repository folder, these do the same calculation as the screens without the app server. They work in the cloud too.
  - `pnpm agent:status <folder>`: the current state (to-dos, delegated tasks, questions, reviews waiting, recent records). `--section <name>`, `--full`, `--all`
  - `pnpm agent:check <folder>`: checks the format of files edited by hand and changes the shared rules block (read-only)
  - `pnpm agent:records <folder>` and `pnpm agent:answer <folder> <target> <id> "<answer>"`: view and answer records. `--unanswered`, `--replied`, `--unsorted`
  - `pnpm agent:problem <folder> …`: reads and writes a flow's claims and attempts
  - `pnpm agent:feedback <feedback folder> --me <name>`: shows and takes the agent's turn in feedback (`--peek` only looks)
- **Running commands an agent generated.**
  - Checks that really run shell commands an agent generated or combined go only through `pnpm agent:contained` (`scripts/agent-contained.mjs`). A timeout kills only the shell; processes the shell started once stayed behind and filled the disk (11/26).
  - The runner caps file size and CPU time, kills the whole process group every time it ends, and deletes the run folder. It does not run when less than 5 GB is free.
  - Run several with `--jobs <jobs.json> --parallel <n>` and check that "processes left" on the last line is 0. When a subagent does this, have it put the last line in its report, and check leftover processes and free space once more after it returns.
