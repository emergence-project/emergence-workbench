# Emergence Workbench: A workbench for automated theoretical research

[![CI](https://github.com/emergence-project/emergence-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/emergence-project/emergence-workbench/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Agents carry the research forward on their own; you check every step, its evidence and its history at a glance.**

[한국어](#한국어)

An experimental project that gives theoretical researchers a convenient and efficient workspace for working with multiple AI agents.

## Key features

1. **Every research activity on one screen.**
   - Read papers, derive in notes and compile LaTeX manuscripts.
   - Ask an agent about a passage, and approve or send back its work without leaving the window.
2. **A personal research wiki that agents search and grow.**
   - Concept notes, papers, figures and research notes form one searchable library.
   - Agents search it to build on earlier work, and their additions wait for your review.
   - It all stays plain files in your own git repositories; the app only adds `workbench/`.
   - Every write checks the hash it read, so no one silently overwrites anyone, and agents' commands run sandboxed by the OS.
3. **Research flows: automation you can audit at a glance.**
   - A question breaks into claims, and each claim into attempts that agents run on their own within the attempt limit you set.
   - Every attempt is judged by you or another agent, never by the one that made it, and a claim's state is computed from its grounds.
   - The flow chart shows what holds, what was dropped and why.
4. **Many agents that check each other.**
   - A main agent, one per Mac, oversees your projects and hands work to project agents.
   - Claude Code runs natively; Codex and Gemini join through the Agent Client Protocol (ACP) and review Claude's work read-only.
   - For costly verdicts, an experimental debate room puts the question to several agents.

Emergence Workbench runs on your own Mac. It keeps notes, derivations, papers, figures, manuscripts, to-dos and logs in one window, and lets Claude Code (and optionally Codex) work on the same material: answer a question left next to a paragraph, take a delegated task, or edit a note, always in a place where you see the change and approve or send it back.

![Home](docs/images/home.png)

## Built with agents, under human approval

The app was built the way it asks you to work: coding agents wrote most of the changes, and a person set the goals, wrote the rules and approved the results.

| Since the public 0.1.0 (October 2026) | |
| --- | --- |
| Merged pull requests | 1,070+ |
| Tests | ~3,500 in 450+ test files |
| CI workflows | 5 (type-check and tests, protected paths, desktop build, TeX, research repo check) |

The agent system is code, not just prompts:

- **Permission engine.** Every tool call and shell command an agent makes in the app is judged *allow*, *ask* or *block* by a pure, tested function ([`agentPolicy.ts`](apps/server/src/agentPolicy.ts)). An *ask* becomes an approval card on screen.
- **One API for people and agents.** Agents come in through an MCP server that uses the same API as the screen ([`mcp.ts`](apps/server/src/mcp.ts), [docs/agent-mcp.md](docs/agent-mcp.md)), so their work shows up as records, tasks and edit reviews instead of silent file changes.
- **No silent overwrites.** Every write carries the hash it read; a file changed elsewhere stops the write instead of losing it. `pnpm safety:check` replays the app on copies of real repositories and proves untouched files keep their bytes ([`check-repo.mjs`](scripts/safety/check-repo.mjs)).
- **Contained runs.** Generated shell commands run only through [`agent-contained.mjs`](scripts/agent-contained.mjs), with hard file-size and CPU limits and process-group cleanup. It exists because a fuzzer once left 78 stray processes that filled 364 GB of disk.
- **Protected rules.** A pull request that touches the agents' rules, goals or CI must quote the person's permission, and the check reads its list from `main` so a PR cannot approve itself ([`protected.yml`](.github/workflows/protected.yml)).
- **Agents fix the app from inside it.** Feedback left on any screen goes to an agent, which answers it, opens a PR and lands it once CI is green. High-risk areas wait for a person.

The rules agents follow are [AGENTS.md](AGENTS.md) and the app's own About pages; CI checks that the About pages and the code stay in step ([`check-about.mjs`](scripts/ci/check-about.mjs)).

## What it does

- **Projects, topics and notes.** Each research repository keeps its own structure; the app reads the manuscript, task list and bibliography already there and keeps research notes (Markdown + KaTeX, or LaTeX), topics, records and logs in `workbench/`.
- **Shared library.** Concept notes, papers and figures that every project uses live in one library repository, with `[@key]` citations into a shared `references.bib`.
- **Read and ask.** Read a PDF or a note, select a passage, leave a comment or a question, and an agent answers next to it.
- **Delegated work.** Hand a task to an agent and approve or send back its report; the decision is kept in the project log.
- **Safe with agents.** Every write checks the hash it read first, so neither you nor an agent silently overwrites the other, and a file you did not change keeps its bytes (`pnpm safety:check` proves it on copies of your repositories). Agents come in through an MCP entry point that uses the same API as the screen ([docs/agent-mcp.md](docs/agent-mcp.md)).
- **LaTeX.** Compile notes and manuscripts with shared templates (article, PRL, PRB, beamer), with SyncTeX jumps between source and PDF.

![A research note next to the statement it works on](docs/images/research-note.png)

## What you need

- **A Mac** running macOS (Apple silicon or Intel). One Mac is enough: the features for using several computers together (a home server over Tailscale, device management) are optional, and you can leave them alone.
- **A Claude account** (a Claude Pro or Max subscription, or an Anthropic Console account) for the agent conversations. The app brings the Claude Code engine it runs with, and uses the Claude Code sign-in of this Mac: if you use [Claude Code](https://claude.com/claude-code) already, there is nothing to do; otherwise install it and sign in once (`claude`, then `/login`), or add an account inside the app (Settings › Agents › Agent accounts and devices › ＋ Add account).
- **git**: `xcode-select --install` installs it with the Xcode Command Line Tools if `git --version` does not answer.
- **Node.js 22** (22.x exactly; the repository's `engines` field) and **pnpm**. With [Homebrew](https://brew.sh): `brew install node@22 pnpm`, then put Node 22 first on your `PATH` as Homebrew suggests (`node -v` should print v22).
- Optional: **TeX** (MacTeX or TinyTeX with `latexmk` and `xelatex`) to compile notes and manuscripts to PDF, and **Codex** for a second agent.

## Install and run

```sh
git clone https://github.com/emergence-project/emergence-workbench.git
cd emergence-workbench
pnpm install
pnpm start          # builds the screen, then serves the app at http://127.0.0.1:5174
```

Open <http://127.0.0.1:5174> in your browser. `Ctrl-C` in the terminal stops the app. If port 5174 is taken, `RW_PORT=5180 pnpm start` uses another one.

**Keep it running (optional).** `zsh scripts/install.sh` turns the same folder into an everyday app: a background service that starts when you log in, an app icon (Applications, Spotlight, Dock), and the app's MCP entry registered with Claude Code and Codex. It can run again any time and skips what is done. Details, updating and removing: [docs/mac-setup.md](docs/mac-setup.md).

**A downloadable Mac app** is not published yet. It will come as a signed and notarized dmg once the Apple Developer account for signing is in place; until then, install from source as above. Windows has an unsigned installer: see [Windows](#windows).

## The first run

The app starts empty: it reads your settings from `~/.config/research-workspace/` (created on first run) and touches nothing else until you point it at a folder.

1. **Getting started.** The Account page (the account button at the bottom of the left rail; Home shows a Getting started card while something is left) lists three steps: the name and email for commits, your name and affiliation, and a first project.
2. **A first project.** "＋ Register project" on Home starts a new research repository, clones one from GitHub, or registers a folder already on this Mac. The app adds `workbench/` and leaves the rest of the repository as it is.
3. **Agents.** Settings › Agents › Agent accounts and devices shows whether Claude is signed in on this Mac ("Not signed in" means: run `claude` in a terminal and `/login`, or use ＋ Add account). Then open a note, select a passage and leave a question, or start a conversation on the Agents screen.

Nothing is sent to the maintainers unless you press **Send to maintainer** on the Feedback screen ([PRIVACY.md](PRIVACY.md)). A new install starts in English; change it to Korean (or to follow the system) in Settings › Display › Language.

## Try it with sample data

```sh
pnpm install
pnpm dev:en     # sample mode in English: screen at http://localhost:5173
pnpm dev        # the same with the Korean sample
```

Sample mode copies a sample project and a sample library into `.sandbox/` (`.sandbox-en/` for English) and never touches your real settings or repositories.

## Windows

Download [`EmergenceWorkbench_x64-setup.exe`](https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_x64-setup.exe) from the [latest release](https://github.com/emergence-project/emergence-workbench/releases/latest) (the two Source code files are not needed). It carries everything it needs; the steps and the "Windows protected your PC" prompt are in [docs/install-windows.md](docs/install-windows.md).

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/mac-setup.md](docs/mac-setup.md) | Running it every day on a Mac: service, app icon, updates, app folder and work folder |
| [docs/agent-mcp.md](docs/agent-mcp.md) | The MCP entry point Claude Code and Codex use, and its tools |
| [docs/repo-format.md](docs/repo-format.md) | The files the app reads and writes in research and library repositories |
| [docs/release-contract.md](docs/release-contract.md) | What every downloadable build must satisfy |
| [docs/design-system.md](docs/design-system.md) | Screen reference for contributors |
| [PRIVACY.md](PRIVACY.md) · [SECURITY.md](SECURITY.md) | What leaves your computer and when · reporting vulnerabilities |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Questions in Discussions, bugs and requests in Issues, code through a fork |

The app also explains itself: the About screen (the ⓘ button on the rail) describes every screen, the decisions behind it and the files that implement it.

## Repository layout

| Folder | What it holds |
| --- | --- |
| `apps/server` | Local server: projects, notes, library, compile, file watching, JSON API, agent conversations |
| `apps/web` | The screen (React, CodeMirror, pdf.js) and the About pages |
| `packages/core` | Pure functions and API contracts shared by both |
| `desktop/` | The desktop window (Tauri) |
| `fixtures/` | Invented sample data for `pnpm dev` and tests |
| `templates/` | Starting templates for a shared library and LaTeX formats |
| `docs/` | Formats, setup, design system and working rules; `docs/ports/` guides for building a feature in another app |

Agents working on this repository start from [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE).

---

## 한국어

**에이전트가 연구를 스스로 밀고 나가고, 나는 모든 단계와 그 근거 · 이력을 한눈에 확인합니다.**

여러 AI 에이전트와 함께 일하는 이론 연구자에게 편하고 효율적인 연구 작업 공간을 주는 실험적 프로젝트입니다.

### 주요 기능

1. **모든 연구 활동을 한 화면에서.**
   - 논문을 읽고, 노트에서 유도하고, LaTeX 원고를 컴파일합니다.
   - 문단을 골라 에이전트에게 묻고, 그 결과를 승인하거나 돌려보내는 일을 창을 떠나지 않고 합니다.
2. **에이전트가 찾고 키워 가는 개인 연구 위키.**
   - 개념노트 · 논문 · 그림과 연구노트가 찾을 수 있는 라이브러리 하나가 됩니다.
   - 에이전트는 그것을 찾아 앞선 연구 위에서 일하고, 에이전트가 더한 것은 내 검토를 기다립니다.
   - 모두 내 git 저장소의 평범한 파일로 남고, 앱은 `workbench/`만 더합니다.
   - 쓸 때마다 읽은 hash를 확인해 누구도 모르게 덮어쓰지 않으며, 에이전트의 명령은 운영체제가 가둡니다.
3. **흐름: 한눈에 감사할 수 있는 연구 자동화.**
   - 질문은 주장으로, 주장은 시도로 나뉘고, 에이전트는 내가 정한 시도 한도 안에서 스스로 시도합니다.
   - 시도는 만든 에이전트가 아니라 나나 다른 에이전트가 판정하고, 주장의 상태는 근거에서 계산됩니다.
   - 흐름 차트에서 무엇이 성립하고 무엇이 왜 버려졌는지 봅니다.
4. **서로 검토하는 여러 에이전트.**
   - 맥에 하나인 중앙 에이전트가 프로젝트를 두루 보고 일은 프로젝트 에이전트에게 맡깁니다.
   - Claude Code는 바로 돌고, Codex · Gemini는 Agent Client Protocol(ACP)로 들어와 Claude의 작업을 읽기 전용으로 검토합니다.
   - 틀리면 비싼 판정은 실험 기능인 토론 방에서 여러 에이전트에게 묻습니다.

Emergence Workbench(연구 작업대)는 내 맥에서 도는 앱입니다. 연구자의 노트 · 유도 · 논문 · 그림 · 원고 · 할 일 · 일지를 한 창에서 다루고, 코딩 에이전트(Claude Code, 원하면 Codex)가 같은 자료로 함께 일합니다. 문단 옆에 질문을 남기거나, 일을 맡기거나, 대화를 열면 에이전트가 답하고 고치고 보고하며, 나는 그것을 보고 승인합니다.

모든 것은 내 git 저장소의 평범한 파일(Markdown · LaTeX · YAML)로 남습니다. 앱은 연구 저장소마다 `workbench/` 폴더만 더하고 앱 안에만 두는 것이 없어서, 앱 없이도 읽히고 모든 변경에 git 이력이 남습니다.

### 에이전트와 만든 방식

이 앱은 앱이 권하는 방식 그대로 만들었습니다. 변경의 대부분은 코딩 에이전트가 쓰고, 사람은 목표와 규칙을 정하고 결과를 승인했습니다. 공개 0.1.0(2026년 10월) 뒤로 합친 PR 1,070개 이상, 테스트 약 3,500개(테스트 파일 450개 이상), CI 워크플로 5개입니다.

에이전트 시스템은 프롬프트만이 아니라 코드입니다.

- **허락 판정.** 앱 안 에이전트의 도구 호출과 셸 명령은 순수 함수가 허락 · 묻기 · 막기로 판정합니다([`agentPolicy.ts`](apps/server/src/agentPolicy.ts)). 묻기는 화면의 승인 카드가 됩니다.
- **사람과 같은 API.** 에이전트는 화면과 같은 API를 쓰는 MCP 서버로 들어오므로([`mcp.ts`](apps/server/src/mcp.ts)), 일이 조용한 파일 변경이 아니라 기록 · 할 일 · 고침 검토로 보입니다.
- **모르게 덮어쓰지 않기.** 쓸 때마다 읽은 hash를 확인하고, 다른 곳에서 바뀌었으면 멈춥니다. `pnpm safety:check`가 실제 저장소의 사본에서 고치지 않은 파일의 바이트가 그대로임을 확인합니다.
- **가둬서 돌리기.** 생성한 셸 명령은 파일 크기 · CPU 상한과 프로세스 묶음 정리를 거는 [`agent-contained.mjs`](scripts/agent-contained.mjs)로만 돌립니다. 퍼저가 남긴 프로세스 78개가 디스크 364GB를 채운 일 뒤에 만들었습니다.
- **보호 규칙.** 에이전트 규칙 · 목표 · CI를 고친 PR은 사람의 허락을 인용해야 통과하고, 검사는 목록을 `main`에서 읽어 PR이 스스로 통과하지 못합니다([`protected.yml`](.github/workflows/protected.yml)).
- **앱 안에서 앱 고치기.** 화면에 남긴 피드백을 에이전트가 받아 답하고 PR을 열며, CI가 초록이면 합칩니다. 고위험 영역은 사람을 기다립니다.

### 하는 일

- **프로젝트 › 주제 › 노트.** 연구 저장소의 구조는 그대로 두고, 원고 · 작업 목록 · 참고문헌은 있는 것을 읽으며, 연구노트(Markdown + KaTeX 또는 LaTeX) · 주제 · 기록 · 일지는 `workbench/`에 둡니다.
- **공유 라이브러리.** 개념노트 · 논문 · 그림은 모든 프로젝트가 함께 쓰는 라이브러리 저장소 하나에 둡니다.
- **읽으며 묻기.** PDF나 노트에서 글을 골라 코멘트나 질문을 남기면 에이전트가 그 옆에 답합니다.
- **맡긴 일.** 에이전트에게 일을 맡기고 보고서를 승인하거나 돌려보냅니다. 결정은 프로젝트 일지에 남습니다.
- **에이전트와 안전하게.** 읽을 때 받은 hash를 확인하고 쓰므로 나도 에이전트도 서로의 고침을 모르게 덮어쓰지 않고, 고치지 않은 파일은 바이트가 그대로입니다(`pnpm safety:check`). 에이전트는 화면과 같은 API를 쓰는 MCP 입구([docs/agent-mcp.ko.md](docs/agent-mcp.ko.md))로 들어옵니다.
- **LaTeX.** 공용 서식(article · PRL · PRB · beamer)으로 노트와 원고를 컴파일하고 SyncTeX로 원문과 PDF를 오갑니다.

### 필요한 것

- **맥** (macOS, 애플 실리콘 · 인텔). 맥 한 대면 됩니다. 여러 컴퓨터를 함께 쓰는 기능(Tailscale로 잇는 집 서버, 기기 관리)은 선택이고 건드리지 않아도 됩니다.
- **Claude 계정** (Claude Pro · Max 구독 또는 Anthropic Console 계정): 에이전트 대화에 씁니다. 앱은 돌릴 Claude Code 엔진을 함께 받고, 이 맥의 Claude Code 로그인을 씁니다. [Claude Code](https://claude.com/claude-code)를 이미 쓰고 있으면 할 일이 없고, 아니면 깔고 한 번 로그인하거나(`claude` 실행 뒤 `/login`), 앱 안에서 계정을 더합니다(설정 › 에이전트 › 에이전트 계정과 기기관리 › ＋ 계정 추가).
- **git**: `git --version`이 답하지 않으면 `xcode-select --install`(Xcode 명령줄 도구)로 깝니다.
- **Node.js 22**(22.x만, 저장소의 `engines`)와 **pnpm**. [Homebrew](https://brew.sh)가 있으면 `brew install node@22 pnpm` 뒤 Homebrew가 알려 주는 대로 Node 22를 `PATH` 앞에 둡니다(`node -v`가 v22).
- 선택: PDF 컴파일용 **TeX**(MacTeX 또는 TinyTeX, `latexmk` · `xelatex`), 두 번째 에이전트 **Codex**.

### 설치와 실행

```sh
git clone https://github.com/emergence-project/emergence-workbench.git
cd emergence-workbench
pnpm install
pnpm start          # 화면을 빌드하고 http://127.0.0.1:5174 에서 앱을 켭니다
```

브라우저에서 <http://127.0.0.1:5174> 를 엽니다. 터미널에서 `Ctrl-C`로 끕니다. 5174 포트를 이미 쓰고 있으면 `RW_PORT=5180 pnpm start`처럼 다른 포트로 켭니다.

**늘 켜 두기(선택):** `zsh scripts/install.sh`를 한 번 실행하면 같은 폴더가 늘 쓰는 앱이 됩니다. 로그인하면 켜지는 백그라운드 서비스, 앱 아이콘(응용 프로그램 · Spotlight · Dock), Claude Code · Codex에 앱의 MCP 입구 등록까지 합니다. 다시 실행해도 되고 된 것은 건너뜁니다. 자세한 것과 업데이트 · 지우기는 [docs/mac-setup.ko.md](docs/mac-setup.ko.md).

**내려받는 맥 앱**은 아직 내지 않습니다. 서명에 쓸 Apple 개발자 계정을 마련한 뒤 서명 · 공증한 dmg로 냅니다. 그때까지는 위처럼 소스에서 설치합니다. 윈도우는 서명하지 않은 설치 파일이 있습니다(아래).

### 처음 켜면

앱은 빈 상태로 시작합니다. 설정은 `~/.config/research-workspace/`(처음 켤 때 생김)에서 읽고, 내가 폴더를 알려 주기 전에는 다른 곳을 건드리지 않습니다.

1. **시작 준비.** 계정 화면(왼쪽 레일 아래 계정 단추. 남은 것이 있으면 홈에도 시작 준비 카드)에 세 단계가 있습니다: 커밋에 적힐 이름 · 이메일, 내 이름 · 소속, 첫 프로젝트.
2. **첫 프로젝트.** 홈의 「＋ 프로젝트 등록」에서 새 연구 저장소를 만들거나, GitHub에서 받거나, 이 맥에 있는 폴더를 등록합니다. 앱은 `workbench/`만 더하고 나머지는 그대로 둡니다.
3. **에이전트.** 설정 › 에이전트 › 에이전트 계정과 기기관리에서 이 맥의 Claude 로그인을 확인합니다(「로그인하지 않았습니다」면 터미널에서 `claude`를 열고 `/login`, 또는 ＋ 계정 추가). 그다음 노트를 열어 글을 골라 질문을 남기거나, 에이전트 화면에서 대화를 시작합니다.

피드백 화면의 「관리자에게 보내기」를 누르기 전에는 관리자에게 아무것도 가지 않습니다([PRIVACY.md](PRIVACY.md#한국어)). 새로 설치한 앱은 영어로 시작하고, 설정 › 화면 › 언어에서 한국어(또는 시스템 따름)로 바꿉니다.

### 예제로 써 보기

`pnpm install` 뒤 `pnpm dev`(영어 예제는 `pnpm dev:en`)를 실행하고 http://localhost:5173 을 엽니다. 예제 연구와 예제 라이브러리를 `.sandbox/`에 복사해 쓰므로 실제 설정과 저장소는 건드리지 않습니다.

### 윈도우

[최신 릴리스](https://github.com/emergence-project/emergence-workbench/releases/latest)의 [`EmergenceWorkbench_x64-setup.exe`](https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_x64-setup.exe)를 받아 설치합니다(Source code 두 개는 받지 않아도 됩니다). 필요한 것을 모두 품고 있습니다. 순서와 "PC 보호" 창은 [docs/install-windows.ko.md](docs/install-windows.ko.md)에 있습니다.

### 문서

[맥에서 늘 쓰기](docs/mac-setup.ko.md) · [에이전트 MCP 입구](docs/agent-mcp.ko.md) · [파일 형식](docs/repo-format.md) · [내려받는 앱의 계약](docs/release-contract.md#한국어) · [화면 기준](docs/design-system.md) · [개인정보](PRIVACY.md#한국어) · [보안](SECURITY.md#한국어) · [기여](CONTRIBUTING.md#한국어). 앱의 소개 화면(레일의 ⓘ 단추)이 화면마다 무엇을 하고 왜 그렇게 정했고 어느 파일로 되어 있는지를 적습니다.

라이선스: [MIT](LICENSE).
