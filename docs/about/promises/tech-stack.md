---
id: tech-stack
kind: norm
title: { ko: 기술 선택과 근거, en: Technology and why }
summary:
  ko: 파일과 git이 정본이고, 서버 · 화면 · 계약을 TypeScript 하나로, 화면은 웹 기술로 만듭니다.
  en: Files and git are the source of truth; server, screens and contracts share one language, TypeScript; screens use web technology.
code: [packages/core/src/contract/**, apps/server/src/contract.ts, apps/server/src/sharedContract.ts]
was: [building/tech-stack]
---
<!-- ko -->
- **데이터베이스 없이 파일과 git이 정본.** 기록은 사람이 읽는 텍스트 파일(Markdown · YAML · LaTeX)이고 이력은 git입니다. 앱이 없어도 읽히고 컴파일되며, 에이전트도 같은 파일을 씁니다. 데이터베이스는 검색용 색인까지만 허용합니다(요구 문서 "하지 않을 것").
  - 대신 동시에 고치는 것은 읽을 때 받은 hash(`baseHash`)로 막고, 바뀌었으면 409로 알립니다.
  - **캐시 · 색인은 지우면 다시 만드는 것만**(11/29 사용자 결정 「기록이 많아져도」): 앱이 빠르게 읽으려고 두는 것은 모두 파일에서 다시 만들 수 있고, 연구 저장소에는 쓰지 않습니다. 개념노트 색인(SQLite)은 이 컴퓨터의 앱 설정 폴더 `index/`에, 기록 캐시(바뀐 파일만 다시 읽음)는 서버 메모리에만 있어 앱을 다시 켜면 처음부터 만듭니다. 고치기 전 hash 검사는 늘 파일을 바로 읽습니다. 정본을 데이터베이스로 옮기지 않는 것은 두 컴퓨터가 git으로 같은 파일을 합치기 때문입니다.
- **로컬 서버 + 웹 화면.** 맥에서 도는 서버가 파일을 다루고, 화면은 브라우저 기술로 그립니다. 첫 버전은 맥 전용이지만 화면을 웹으로 만들어 iPad · 웹 · Android로 넓힐 길을 막지 않습니다(원칙 9).
- **언어는 TypeScript 하나.** 앱은 세 부분으로 움직입니다: 맥에서 파일을 다루는 **서버**(Node 22), 사용자가 보는 **화면**(React), 그리고 둘이 무엇을 어떤 모양으로 주고받을지 정한 **약속**(계약). 셋을 한 언어로 쓰면 약속을 한 곳에 한 번만 적고 서버와 화면이 그것을 함께 씁니다(11/30 사용자 확인).
  - 예: 설정 › 확장 기능에서 스위치를 켜면 화면이 서버에 `PUT /api/plugins/<id>`로 `{ installed: true }`를 보냅니다. 서버는 기능 목록 `{ plugins: [...] }`을 돌려줍니다. 이 답의 모양은 `packages/core/src/contract/plugins.ts`의 `PluginsView` 한 곳에 있어, 서버는 돌려줄 값을 이 타입으로 만들고(테스트가 답을 이 계약으로 검사), 화면은 같은 타입으로 읽습니다. 한쪽에서 칸 이름을 바꾸면 다른 쪽을 고치기 전에는 타입 검사가 실패해 올라가지 않습니다. 보내는 몸은 서버가 같은 파일의 `PluginBody`로 검사합니다.
  - 계약을 쓰는 법: 화면이 부르는 JSON API는 모두 계약을 씁니다(파일 · PDF를 돌려주는 라우트는 빼고). 핸들러의 반환 타입은 `Promise<C.응답>`으로 적고, 화면은 `import type`으로 타입만 가져와 번들에 zod가 들어가지 않습니다. 컴퓨터끼리 주고받는 통로(기기 알림 `/api/devices/beat`)는 앱 버전이 다를 수 있어, 계약 검사 앞에서 `knownOnly`로 모르는 칸을 버립니다(`deviceServer.ts`의 `beatFromOther` · `replyFromServer`). 그런 통로에 칸을 더할 때는 옛 버전이 그 칸을 모른다는 것을 생각합니다.
  - 다른 앱과 견주면: 웹 기술로 만든 데스크톱 앱은 흔히 서버와 화면을 한 언어로 씁니다. 언어가 다르면(서버는 Python이나 Go, 화면은 TypeScript) 보통 OpenAPI 같은 약속 문서를 두고 거기서 양쪽 코드를 만들어 맞춥니다. 이 앱은 그 단계 없이 zod로 적은 약속을 양쪽이 바로 씁니다(tRPC도 같은 생각입니다).
  - 에이전트 SDK(Claude · MCP)도 이 언어로 제공됩니다.
- **부품.**
  - 서버: Fastify(API와 실시간 알림 웹소켓), chokidar(파일 감시), yaml, zod, Claude Agent SDK · Anthropic SDK(앱 안 에이전트 대화), MCP SDK(에이전트 입구), node-pty(터미널), unpdf(PDF 글 읽기).
  - 화면: React, TanStack Query(화면 캐시, 바뀐 자료만 다시 받기, 10/15), CodeMirror 6(편집기), markdown-it(노트 그리기), pdf.js(PDF 보기), KaTeX(수식), xterm(터미널), sigma.js · graphology · d3-force(지식 지도).
  - 묶음: pnpm 작업 공간(`apps/*`, `packages/*`), Vite(화면 빌드), vitest(테스트), Playwright(화면 그림 · 브라우저 검사).
- **데스크톱 창은 Tauri (10/30).** 크롬 앱 창 대신 가볍고 안정적인 Tauri 창을 씁니다("개발이 오래 걸려도 화면이 깔끔하고 에러가 적고 가볍고 안정적인 것이 더 중요"). 창만 Tauri이고 서버는 뒤에서 도는 서비스라 창을 닫아도 에이전트 대화는 이어집니다.
- **화면 언어는 한국어와 영어, 배포판은 시스템 언어로 시작.** 새로 설치한 앱은 시스템 언어(브라우저 언어)를 따라 시작하고 설정 › 화면 › 언어에서 바꿉니다(12/12 사용자 결정 「시스템 언어 따르기」가 12/2의 「배포 버전은 영어를 기본으로」를 바꿈. 그 전부터 쓰던 설치와 개발용 예제 모드는 한국어 그대로). 화면 글은 `t('한국어', 'English')`로 둘 다 쓰고, 저장 값은 한국어 그대로 둡니다(연구 파일을 읽는 코드가 한국어로 찾습니다).

<!-- en -->
- **Files and git, no database, as the source of truth.** Records are plain text (Markdown, YAML, LaTeX) and git keeps the history. They read and compile without the app, and agents use the same files. A database is allowed only as a search index (requirements, "What we won't do").
  - Concurrent edits are caught with the hash read earlier (`baseHash`); a changed file answers 409.
  - **Caches and indexes are only things that can be rebuilt** (11/29 user decision "when records grow"): whatever the app keeps to read faster can be rebuilt from the files and is never written into research repositories. The concept-note index (SQLite) sits in `index/` in this computer's app settings folder, and the record cache (re-reading only changed files) lives only in server memory and is rebuilt when the app restarts. The hash check before an edit always reads the file itself. The source of truth does not move into a database because two computers merge the same files through git.
- **Local server plus web screens.** A server on the Mac handles files; screens use browser technology. The first version is Mac only, but web screens keep iPad, web and Android open (principle 9).
- **One language: TypeScript.** The app runs in three parts: the **server** on the Mac that handles files (Node 22), the **screens** the user sees (React), and the **agreement** (contract) on what the two send each other and in what shape. Writing all three in one language means the agreement is written once, in one place, and the server and screens both use it (confirmed by the user 11/30).
  - For example, turning on a switch in Settings › Extensions makes the screen send `{ installed: true }` to the server with `PUT /api/plugins/<id>`. The server answers with the feature list `{ plugins: [...] }`. The shape of that answer lives in one place, `PluginsView` in `packages/core/src/contract/plugins.ts`: the server builds its answer with this type (and tests check every answer against the contract), and the screen reads it with the same type. Rename a field on one side and the type check fails until the other side is fixed, so the change cannot go in. The server checks the body it receives with `PluginBody` from the same file.
  - Using contracts: every JSON API the screens call uses a contract (except routes that return files or PDFs). Handlers declare the return type `Promise<C.Reply>`, and the screens take only types with `import type`, so zod stays out of the bundle. Channels between computers (the device notice `/api/devices/beat`) may run different app versions, so unknown fields are dropped with `knownOnly` before the contract check (`beatFromOther` and `replyFromServer` in `deviceServer.ts`). When adding a field to such a channel, remember that older versions do not know it.
  - Compared with other apps: desktop apps built with web technology often use one language for server and screens. When the languages differ (server in Python or Go, screens in TypeScript), there is usually an agreement document such as OpenAPI that both sides' code is generated from. This app skips that step: both sides use the agreement written in zod directly (tRPC follows the same idea).
  - The agent SDKs (Claude, MCP) ship in this language too.
- **Parts.**
  - Server: Fastify (API and live-update websocket), chokidar (file watching), yaml, zod, Claude Agent SDK and Anthropic SDK (in-app agent conversations), MCP SDK (the agent entry), node-pty (terminal), unpdf (reading PDF text).
  - Screens: React, TanStack Query (screen cache, refetch only what changed, 10/15), CodeMirror 6 (editor), markdown-it (rendering notes), pdf.js (PDF viewer), KaTeX (math), xterm (terminal), sigma.js · graphology · d3-force (knowledge map).
  - Tooling: pnpm workspace (`apps/*`, `packages/*`), Vite (screen build), vitest (tests), Playwright (screenshots and browser checks).
- **Desktop window: Tauri (10/30).** A light, stable Tauri window instead of a Chrome app window ("taking longer is fine; clean screens, few errors, light and stable matter more"). Only the window is Tauri; the server runs as a background service, so closing the window does not stop agent conversations.
- **Korean and English; the released app starts in the system language.** A new install follows the system (browser) language and is changed in Settings › Display › Language (the 12/12 user decision "follow the system language" replaced the 12/2 "the released app starts in English"; installs in use before and the development sample mode stay Korean). Screen text is written as `t('한국어', 'English')`, and stored values stay in Korean (the code that reads research files looks for Korean).
