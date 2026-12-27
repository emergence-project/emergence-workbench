---
id: code-map
kind: reference
title: { ko: 코드 지도와 검사, en: Code map and checks }
summary:
  ko: 새 화면 · API · 저절로 도는 일을 어느 파일에 더하는지, 검사와 CI가 무엇을 보는지입니다.
  en: Which file a new screen, API or background job goes in, and what the checks and CI look at.
code: [apps/server/src/app.ts, apps/server/src/routes/context.ts, apps/server/src/routes/apiIndex.ts, apps/server/src/scheduler.ts, apps/server/src/fsutil.ts, apps/server/src/git.ts, apps/server/src/testkit.ts, apps/web/src/router.ts, apps/web/src/queries.ts, apps/web/src/globalPages.tsx, apps/web/src/lazyPages.tsx, apps/web/src/aboutLazy.ts, apps/web/src/api/http.ts, apps/web/src/api.ts, apps/web/src/i18n.ts, apps/web/src/uiNames*.json, apps/web/src/autosave.ts, apps/web/src/unsent.ts, apps/web/src/main.tsx, apps/server/src/workbench.ts, apps/server/src/projectReadCache.ts, apps/server/src/readCache.ts, apps/server/src/yamlFile.ts, apps/server/src/watcher.ts, apps/server/src/eventSockets.ts, apps/server/src/netError.ts, apps/server/src/i18n.ts, packages/core/src/i18n.ts, packages/core/src/time.ts, packages/core/src/front-matter.ts, packages/core/src/index.ts, apps/server/src/server.ts, apps/server/src/static.ts, apps/server/src/testSetup.ts, apps/web/src/App.tsx, apps/web/src/appTabs.tsx, apps/web/src/appRightPane.tsx, apps/web/src/useRailOrder.ts, apps/web/src/useFlashToast.ts, apps/web/src/usePageH1.ts, apps/web/src/appHooks.ts, apps/web/src/lazyPages.tsx, apps/web/src/store.ts, apps/web/src/projectData.ts, apps/web/src/projectQueries.ts, apps/web/src/queryResults.ts, apps/web/src/format.ts, apps/web/src/polyfills.ts, apps/web/src/CrashScreen.tsx, apps/web/src/uiNames.ts]
---
<!-- ko -->
- 여러 대화가 동시에 고쳐도 덜 부딪히게 나눈 자리입니다. 기능마다의 파일은 그 기능의 절에 있습니다.
- **서버.**
  - `apps/server/src/app.ts`에는 뼈대(파일 감시, 실시간 알림, 오류 처리)만 둡니다. API는 화면 갈래마다 `routes/<갈래>.ts`의 `register…(app, ctx)`에 있고, 함께 쓰는 것은 `routes/context.ts`의 `RouteContext`입니다. 새 갈래는 파일을 만들고 `app.ts`에 등록 한 줄을 더합니다.
  - 저절로 도는 일(받기 · 올리기 · 백업 · 새 논문 찾기)은 `scheduler.ts`의 `repeat(app, { first, every, run })`로 겁니다. 겹침을 막고, 앱을 닫으면 멈추고, 설정 › 동기화 간격을 바로 따릅니다.
  - 읽은 뒤 바뀌어 쓰지 않을 때는 `ConflictError(문장, 지금 hash)`를 던집니다. 오류 처리기가 409와 `currentHash`를 보내니, 라우트에서 감싸지 않습니다.
  - `research.yaml`은 `editResearchYaml`로만 고칩니다. 저장소 밖 경로 판정은 `fsutil.ts`의 `isOutside` · `isInside`를 씁니다(`startsWith('..')`는 `..notes` 같은 이름도 거절합니다).
  - 서버의 git은 `git.ts`(비동기, 시간 한도 표 `GIT_TIMEOUT`)로만 부릅니다. STATUS는 `agentStatus.ts`의 `statusFor` · `writeStatusFor`로 만듭니다. 맡긴 일(`workbench/tasks/*.md`)은 `tasks.ts`입니다.
  - 연구 저장소 · 라이브러리의 파일 형식은 `docs/repo-format.md`입니다. 형식을 읽거나 쓰는 코드를 바꾸면 그 문서도 고칩니다. 파일을 직접 쓰는 에이전트도 이 문서를 따릅니다.
  - 기록 파일이 정본이고, 서버는 `commentsRead.ts`의 `cachedRecordFile`(메모리 캐시, 바뀐 파일만 다시 읽음)로 읽습니다. 기록 검색은 `recordSearch.ts`와 `GET /api/search/records`(`archived=1`이면 보관 포함)입니다.
  - `GET /api`가 대표 경로를, `GET /api?all=1`이 모든 경로를 돌려줍니다(`routes/apiIndex.ts`). 에이전트는 화면 대신 이 API를 써도 됩니다.
  - 에이전트용 MCP 입구는 `apps/server/src/mcp.ts` · `pnpm mcp`입니다. 도구는 앱 서버 API만 부르고 파일을 직접 읽거나 쓰지 않습니다. 도구 표는 `docs/guides/agent-mcp.md`에 있습니다.
  - API 계약(`packages/core/src/contract/`)은 [기술 선택과 근거](#/about/building)에 있습니다. 요청은 `parseBody`로 검사하고, 라우트에 `replies(C.응답)`을 붙이면 테스트가 성공 응답과 오류 응답(`ErrorReply`)을 검사합니다. 버전이 다를 수 있는 컴퓨터끼리의 통로는 `knownOnly`로 모르는 칸을 버립니다.
- **화면.**
  - 상단바 · 레일 · 패널은 `App.tsx`, 프로젝트 사이드바는 `Sidebar.tsx`, 둘이 함께 읽는 자료는 `projectData.ts`의 `useProjectData`입니다.
  - 서버 자료는 화면 캐시(`queries.ts`)에 키로 두고, 파일 알림은 `invalidationKeys` 표가 고른 키만 다시 받습니다. 새 화면은 `useQuery`와 그 표에 한 줄을 씁니다. 아직 옮기지 않은 화면만 `version`(`App.tsx`)으로 다시 받습니다.
  - 프로젝트에 속하지 않는 화면(지식 · 피드백 · 앱 문서 · 설정)은 `globalPages.tsx` 목록에 더합니다. 주소와 화면은 `router.ts`, 프로젝트 안의 탭은 `Workspace.tsx`의 `Tab`과 `appTabs.tsx`의 `renderAppTab`에 더합니다.
  - 소개와 규칙의 글은 커서 첫 화면이 받지 않습니다. 앱 문서 화면은 `lazyPages.tsx`로, 전체 검색처럼 그 글을 쓰는 다른 곳은 `aboutLazy.ts`로 쓸 때 받습니다.
  - 서버 호출은 `api/<갈래>.ts`에 두고 `api.ts`에 `export *` 한 줄을 더합니다. 공통 도우미는 `api/http.ts`입니다. 화면의 순수 함수 테스트는 `src/*.test.ts`(vitest)입니다.
  - 스타일은 `tokens.css`와 `styles/<화면>.css`입니다. `main.tsx`의 import 차례가 우선순위라, 새 화면은 자기 파일을 맨 아래에 더하고 남의 화면 파일은 고치지 않습니다. 여러 화면이 쓰는 부품은 `styles/parts/`에 둡니다.
  - 화면 글은 `t('한국어', 'English')`로 씁니다(서버는 `apps/server/src/i18n.ts`). 저장 값은 한국어 그대로 두고 보여 줄 때만 `shown()`을 씁니다. 영어 예제는 `pnpm dev:en` · `pnpm shots --lang en`과 `fixtures/en/`입니다. 연구 파일에 쓰는 글(일지 머리, STATUS.md, 코멘트 파일)은 읽는 코드가 한국어로 찾으므로 아직 한국어입니다.
  - `data-ui` 값은 피드백의 부위 이름이라 바꾸지 않습니다. 영어 화면은 `uiShown()`으로 `uiNames.en.json`의 이름을 보입니다. 새 값은 그 표에 영어 이름을 더하고, 없앤 값은 지우지 않고 `uiNames.old.en.json`으로 옮깁니다(`uiNames.test.ts`가 빠진 것 · 남은 것을 잡습니다).
  - 저장하지 않은 고침(`autosave.ts`)이나 보내지 않은 글(`unsent.ts`)이 있으면 저절로 하는 새로 고침을 미룹니다. 초안을 쥐는 곳을 새로 만들면 `draftMap` · `draftSource` · `useUnsent` 중 하나를 씁니다. 저장기가 저장하지 못한 글은 `autosaveDraft.ts`가 localStorage에 두고 `DraftOffer.tsx`가 다시 열 때 보입니다. 파일을 다시 읽어 편집기에 쓰는 곳은 `autosave.ts`의 `reread`를 씁니다(답을 기다리는 사이 적은 글을 덮지 않게).
- **검사.**
  - `pnpm test`는 앞 검사가 실패해도 뒤 검사를 모두 돌리고 끝에 모아 알립니다(`scripts/ci/test-all.mjs`). 서버 테스트 한도는 20초이고, 작은 맥에서 넘으면 그 파일만 `--maxWorkers=1`로 다시 돌립니다. 파일 감시 이벤트가 오지 않는 곳(Codex 샌드박스 등)에서는 `CHOKIDAR_USEPOLLING=1 pnpm test`로 돌립니다.
  - 테스트는 `*.test.ts`이고 갈래마다 파일을 나눕니다. 예제 연구와 임시 폴더는 `testkit.ts`의 `useSampleApp()`으로 준비합니다. 임시 폴더는 `os.tmpdir()` 아래에만 만들고 `/tmp` 같은 경로를 직접 쓰지 않습니다. 실행마다 전용 폴더 하나(`rw-testrun-*`, `scripts/ci/test-tmp.mjs`) 안에 생겨 끝나면 통째로 지워지고, 중간에 죽은 실행이 남긴 것은 다음 실행이 치웁니다. 서버 테스트는 셸의 `CLAUDE_CONFIG_DIR`를 지우고 시작합니다(`testSetup.ts`, 앱이 띄운 대화의 셸에는 실제 계정 폴더가 들어 있음). 서버 테스트의 `vi.waitFor`는 한도를 주지 않으면 10초까지 기다립니다(같은 파일, vitest의 기본 1초는 CI가 바쁠 때 모자람).
  - CI(`.github/workflows/ci.yml`)는 PR마다 형식 검사 · 테스트 · 빌드 · 화면 그림 · 브라우저 검사를 돌립니다. main 푸시에서도 돌아, 따로는 통과한 두 PR이 합쳐져 main이 깨지면 그 커밋에 바로 빨간 표시가 붙습니다(12/25). 문서만 바뀐 PR에서는 `check` · `shots`를 건너뜁니다.
  - 컴파일이 걸린 테스트는 TeX가 필요해 `ci.yml`에서 건너뜁니다. 컴파일 · 원고 · 서식 파일이 바뀐 PR에서만 `tex.yml`이 TeX를 깔아 돌리고(리눅스에는 맥 글꼴 이름을 나눔 글꼴로 흉내 냅니다: `scripts/ci/mac-fonts.py`), 맥에서도 확인합니다.
  - zsh가 없는 클라우드 환경에서는 `scripts/remote` 테스트가 건너뛰어집니다. CI는 zsh를 깔아 돌립니다.
  - `pnpm shots`는 예제 모드로 주요 화면과 폰 폭 화면을 `shots/`에 찍고, 콘솔 오류나 빈 화면이 있으면 실패합니다. 예제는 실행마다 fixtures에서 시스템 임시 폴더에 새로 만듭니다(`scripts/shots/sample-dir.mjs`)(개발용 `.sandbox/`는 fixtures가 바뀌면 서버가 시작할 때 예제 폴더만 다시 복사합니다, `.fixture-stamp`). 분류 화면은 `SHOTS_SUBJECTS=1`로 따로 찍습니다. 기본 샘플의 L2b 그림은 전후 바이트를 견줍니다. 클라우드에서는 `CHROMIUM_PATH=/opt/pw-browsers/chromium`을 붙입니다. 셸 격리 안에서는 깔린 크롬 헤드리스 셸로 찍습니다(`scripts/shots/boxed.mjs`). 그림은 2배 픽셀이라 크기를 말하기 전에 CSS px로 바꿉니다. 화면 PR에는 시안과 실제 스타일을 견준 「시안과 다른 것」을 적습니다.
  - 화면이 바뀌면 안 되는 구조 변경은 전후 그림이 바이트 단위로 같은지 `cmp`로 봅니다.
  - `pnpm test:browser`(`scripts/shots/browser-check.mjs`)는 초안 · 검색 결과(`input-drafts.mjs`), 탭을 닫을 때의 저장(`autosave-close.mjs`), 저장하지 못한 글을 두고 떠날 때(`autosave-leave.mjs`), 알림 배너(`notice-banners.mjs`)가 사라지거나 뒤바뀌지 않는지 봅니다. 이 흐름의 버그를 고치면 사례를 더하고, 이 흐름의 화면을 바꾸면 사례도 고칩니다. 셸 격리 안에서도 돕니다: 서버와 브라우저를 `boxed.mjs`로 켜고, 사례마다 브라우저를 새로 켭니다(`caseBrowser`).
  - 래칫(`scripts/ci/check-ratchet.mjs`)은 650줄 넘는 파일의 줄 수와 타입 단언(`as T`, `@ts-ignore`) 수가 기준(`ratchet.json`)을 넘지 못하게 합니다. 600줄을 넘은 파일은 막지 않고 알립니다(12/26). 줄은 160자마다 한 줄로 세고, 단언은 저장소 전체 합으로 셉니다. 줄였으면 `--update`로 기준을 낮춥니다.
  - 600줄은 나눌지 검토하라는 신호입니다. 한 가지 일을 하는 파일이면 650줄까지는 그대로 둡니다. 650줄을 넘어야 하면 기준을 올리고 커밋에 이유를 씁니다. 줄 수만 맞추려고 나누지 않고, 다시 내보내기를 더해야 하거나 한 변경이 여러 파일에 걸치게 되는 분할은 하지 않습니다. 나눌 때는 자주 함께 고쳐져 부딪히는 파일부터, 다른 PR이 없을 때 하나씩 합니다.
- **서버 없이 쓰는 에이전트 명령.** 연구 저장소 폴더를 주면 앱 서버 없이 화면과 같은 계산을 합니다. 클라우드에서도 됩니다.
  - `pnpm agent:status <폴더>`: 지금 상태(할 일 · 맡긴 일 · 질문 · 검토 대기 · 최근 기록). `--section <절>`, `--full`, `--all`
  - `pnpm agent:check <폴더>`: 직접 고친 파일의 형식과 공통 규칙이 막는 변경을 검사(읽기만)
  - `pnpm agent:records <폴더>` · `pnpm agent:answer <폴더> <대상> <id> "<답>"`: 기록 보기와 답하기. `--unanswered` · `--replied` · `--unsorted`
  - `pnpm agent:feedback <피드백 폴더> --me <이름>`: 피드백의 에이전트 차례를 보고 맡음(`--peek`은 보기만)
- **에이전트가 만든 명령 돌리기.** 실제로 돌려 보는 검증은 [생성한 명령 돌리기](#/about/building/generated-commands)를 따릅니다.
<!-- en -->
- Where things go so that several conversations can change the app at once with fewer clashes. Each feature's own files are in that feature's section.
- **Server.**
  - `apps/server/src/app.ts` holds only the frame (file watching, live notices, error handling). APIs live per screen area in `routes/<area>.ts` as `register…(app, ctx)`, sharing `RouteContext` from `routes/context.ts`. A new area is a new file plus one registration line in `app.ts`.
  - Background jobs (pull, push, backup, new-paper search) are set with `repeat(app, { first, every, run })` in `scheduler.ts`. It prevents overlap, stops when the app closes, and follows Settings › Sync intervals at once.
  - When a file changed after it was read, throw `ConflictError(message, current hash)`. The error handler sends 409 with `currentHash`, so routes do not wrap it.
  - `research.yaml` is changed only through `editResearchYaml`. Paths outside a repository are judged with `isOutside` and `isInside` in `fsutil.ts` (`startsWith('..')` would also reject names like `..notes`).
  - The server calls git only through `git.ts` (async, with the timeout table `GIT_TIMEOUT`). STATUS is built with `statusFor` and `writeStatusFor` in `agentStatus.ts`. Delegated tasks (`workbench/tasks/*.md`) are `tasks.ts`.
  - The file format of research repositories and libraries is `docs/repo-format.md`. Code that changes how the format is read or written updates that document too. Agents that write files directly follow it as well.
  - Record files are the source of truth; the server reads them with `cachedRecordFile` in `commentsRead.ts` (a memory cache that rereads only changed files). Record search is `recordSearch.ts` and `GET /api/search/records` (`archived=1` includes archived ones).
  - `GET /api` returns the main routes and `GET /api?all=1` every route (`routes/apiIndex.ts`). Agents may use this API instead of the screens.
  - The MCP entry for agents is `apps/server/src/mcp.ts` and `pnpm mcp`. Its tools call only the app server's API and never read or write files directly. The tool table is in `docs/guides/agent-mcp.md`.
  - API contracts (`packages/core/src/contract/`) are described in [Technology and why](#/about/building). Request bodies are checked with `parseBody`; adding `replies(C.Reply)` to a route makes the tests check its success replies and error replies (`ErrorReply`). Channels between computers that may run different versions drop unknown fields with `knownOnly`.
- **Screens.**
  - The top bar, rail and panels are in `App.tsx`, the project sidebar in `Sidebar.tsx`, and the data both read in `useProjectData` of `projectData.ts`.
  - Server data sits in the screen cache (`queries.ts`) under keys, and a file notice refetches only the keys the `invalidationKeys` table picks. A new screen adds `useQuery` and one line to that table. Only screens not yet moved still refetch through `version` (`App.tsx`).
  - Screens outside a project (Knowledge, Feedback, App docs, Settings) are added to the list in `globalPages.tsx`. Addresses and screens are in `router.ts`; tabs inside a project are added to `Tab` in `Workspace.tsx` and `renderAppTab` in `appTabs.tsx`.
  - The text of the About and the rules is large, so the first screen does not load it. The App docs screens load it through `lazyPages.tsx`, and other places that use it, such as global search, load it through `aboutLazy.ts` when needed.
  - Server calls go in `api/<area>.ts`, with one `export *` line in `api.ts`. Shared helpers are in `api/http.ts`. Pure-function tests for the screens are `src/*.test.ts` (vitest).
  - Styles are `tokens.css` and `styles/<screen>.css`. The import order in `main.tsx` is the priority, so a new screen adds its own file at the bottom and does not edit another screen's file. Parts shared by several screens go in `styles/parts/`.
  - Screen text is written as `t('Korean', 'English')` (the server uses `apps/server/src/i18n.ts`). Stored values stay in Korean and are shown with `shown()`. The English sample is `pnpm dev:en` and `pnpm shots --lang en` with `fixtures/en/`. Text written into research files (journal headers, STATUS.md, comment files) is still Korean, because the code that reads it looks for Korean.
  - `data-ui` values are the part names used by feedback, so they are not changed. English screens show the names in `uiNames.en.json` through `uiShown()`. A new value gets an English name in that table; a removed one is not deleted but moves to `uiNames.old.en.json` (`uiNames.test.ts` catches missing and leftover names).
  - Automatic reloads wait while there are unsaved edits (`autosave.ts`) or unsent text (`unsent.ts`). A new place that holds drafts uses one of `draftMap`, `draftSource` or `useUnsent`. `autosaveDraft.ts` keeps text that the autosaver could not save in localStorage, and `DraftOffer.tsx` shows it when the document opens again. Code that reads a file again into an editor uses `reread` in `autosave.ts`, so that text typed while waiting is not overwritten.
- **Checks.**
  - `pnpm test` runs every check even after one fails and reports the failures together at the end (`scripts/ci/test-all.mjs`). Server tests time out at 20 seconds; on a Mac with little memory, rerun that file with `--maxWorkers=1`. Where file-watch events do not arrive (a Codex sandbox, for example), run `CHOKIDAR_USEPOLLING=1 pnpm test`.
  - Tests are `*.test.ts`, one file per area. They prepare the sample research and temporary folders with `useSampleApp()` in `testkit.ts`. Temporary folders are made only under `os.tmpdir()`, never at a literal path such as `/tmp`. Each run gets one folder of its own (`rw-testrun-*`, `scripts/ci/test-tmp.mjs`) that is deleted as a whole at the end; the next run cleans up after a run that died. Server tests start by removing `CLAUDE_CONFIG_DIR` from the shell (`testSetup.ts`; the shell of a conversation started by the app holds the real account folder there). In server tests, `vi.waitFor` without a timeout waits up to 10 seconds (same file; vitest's default of 1 second is too short when CI is busy).
  - CI (`.github/workflows/ci.yml`) runs type checks, tests, the build, screenshots and browser checks on every PR. It also runs on pushes to main, so when two PRs that passed separately break main once both are merged, that commit gets a red mark at once (12/25). A PR that changes only documents skips `check` and `shots`.
  - Tests that compile need TeX, so `ci.yml` skips them. Only PRs that change compiling, manuscript or format files run `tex.yml`, which installs TeX (on Linux it imitates the Mac font names with Nanum fonts: `scripts/ci/mac-fonts.py`); they are also checked on a Mac.
  - In cloud environments without zsh, the `scripts/remote` tests are skipped. CI installs zsh and runs them.
  - `pnpm shots` takes the main screens and phone-width screens into `shots/` from the sample mode, and fails on console errors or blank screens. Each run builds the sample fresh from fixtures in the system temp folder (`scripts/shots/sample-dir.mjs`) (the development `.sandbox/` recopies only the sample folders when fixtures change and the server starts, `.fixture-stamp`). Subject screens are taken separately with `SHOTS_SUBJECTS=1`. The L2b pictures of the default sample are compared byte for byte before and after. In the cloud, add `CHROMIUM_PATH=/opt/pw-browsers/chromium`. Inside a shell sandbox it uses the installed Chrome headless shell (`scripts/shots/boxed.mjs`). Screenshots are at 2× pixels, so convert to CSS px before stating a size. A screen PR lists "differences from the mockup", comparing the mockup with the actual styles.
  - A structural change that must not change the screens is checked by comparing the before and after images byte for byte with `cmp`.
  - `pnpm test:browser` (`scripts/shots/browser-check.mjs`) checks that drafts and search results (`input-drafts.mjs`), edits when a tab closes (`autosave-close.mjs`), unsaved text when the user leaves the screen (`autosave-leave.mjs`) and notice banners (`notice-banners.mjs`) do not get lost or swapped. Fixing a bug in these flows adds a case; changing the screens of these flows updates the cases. It also runs inside a shell sandbox: the server and the browser start through `boxed.mjs`, with a new browser for each case (`caseBrowser`).
  - The ratchet (`scripts/ci/check-ratchet.mjs`) keeps the length of files over 650 lines and the number of type assertions (`as T`, `@ts-ignore`) from going past the baseline (`ratchet.json`). A file over 600 lines gets a notice and is not blocked (12/26). Lines are counted per 160 characters, and assertions as a total over the repository. After a reduction, lower it with `--update`.
  - 600 lines is a signal to consider splitting. A file that does one job can stay as it is up to 650 lines. If it must go over 650 lines, raise the baseline and give the reason in the commit. Do not split only to meet the count, and do not make splits that need new re-exports or that spread one change over several files. When splitting, start with files that are often changed together and clash, one at a time, when no other PR is open.
- **Agent commands that need no server.** Given a research repository folder, these do the same calculation as the screens without the app server. They work in the cloud too.
  - `pnpm agent:status <folder>`: the current state (to-dos, delegated tasks, questions, reviews waiting, recent records). `--section <name>`, `--full`, `--all`
  - `pnpm agent:check <folder>`: checks the format of files edited by hand and changes the shared rules block (read-only)
  - `pnpm agent:records <folder>` and `pnpm agent:answer <folder> <target> <id> "<answer>"`: view and answer records. `--unanswered`, `--replied`, `--unsorted`
  - `pnpm agent:feedback <feedback folder> --me <name>`: shows and takes the agent's turn in feedback (`--peek` only looks)
- **Running commands an agent generated.** Checks that really run them follow [Running generated commands](#/about/building/generated-commands).
