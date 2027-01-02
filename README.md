# Emergence Workbench: A workbench for automated theoretical research

[![CI](https://github.com/emergence-project/emergence-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/emergence-project/emergence-workbench/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Research with agents. The judgment stays with the researcher.**

[한국어](#한국어) · [At a glance](docs/overview.md) · [How it is developed](docs/development-method.md) · [llms.txt](llms.txt) for agents

An experimental project that gives theoretical researchers a convenient and efficient workspace for working with multiple AI agents.

## Key features

1. **A library that outlives a project.**
   - Concept notes, papers and figures that all your projects share, search and link.
   - Agents read it too. A note you reviewed is marked again when its text changes.
2. **Outputs that do not get lost.**
   - Results, data, figures and reports from conversations gather in one place, with versions.
   - The app shows which ones wait for you and which ones your notes use.
3. **Ask where you are reading.**
   - Select a sentence in a paper or a note and ask; the answer stays at that spot.
4. **Delegated work that ends in your verdict.**
   - A central conversation splits work over several agents. You set the end condition.
   - You accept the report or send it back with an opinion. An agent never closes its own work.
5. **Agents that review each other.**
   - Codex and Gemini review Claude's work in project conversations, read-only.
6. **Edits you approve paragraph by paragraph.**
   - Before and after side by side, with the reason. Everything stays plain files in your own git.

Pictures and details of each: [docs/overview.md](docs/overview.md).

**In development, not in the public app yet:** research flows (question → claims → attempts, with a chart of what holds and why) and a debate room for costly verdicts. Settings › Extensions lists them as coming later.

Emergence Workbench runs locally on your Mac or Windows PC and works with Claude Code, Codex or Gemini. One of them is enough.

![Home](docs/images/home.png)

## Built with agents, under human approval

Coding agents wrote most of the changes; a person set the goals and rules and approved the results. The loop, its reasons and what did not work are in [the development method](docs/development-method.md). To use it in another project, give your agent [the porting guide](docs/ports/development-method.md).

The agent system is code, not just prompts:

- **Permission engine.** Every agent tool call and command is judged allow, ask or block ([`agentPolicy.ts`](apps/server/src/agentPolicy.ts)).
- **One API for people and agents.** An MCP server on the screen's own API ([`mcp.ts`](apps/server/src/mcp.ts)), so agent work arrives as reviews, not silent edits.
- **No silent overwrites.** Hash-checked writes; `pnpm safety:check` proves untouched files keep their bytes.
- **Contained runs.** Hard file-size and CPU limits with process cleanup ([`agent-contained.mjs`](scripts/agent-contained.mjs)), built after a runaway fuzzer filled 364 GB.
- **Protected rules.** A PR that touches rules, goals or CI must quote the person's permission ([`protected.yml`](.github/workflows/protected.yml)).
- **Self-repair.** Feedback on any screen becomes an agent PR that lands when CI is green; high-risk areas wait for a person.
  This is for the maintainer and contributors with push access; other users send feedback as a GitHub issue.

Agent rules live in [AGENTS.md](AGENTS.md) and [`.agents/`](.agents).

## What it does

- **Projects, topics and notes** in your repository's own structure; app data stays in `workbench/`.
- **Delegated tasks** with completion criteria, ending in reports you accept or send back.
- **Outputs** of conversations with their versions and where your notes use them; figures can move to the shared library.
- **Papers:** PDF reading with records, `[@key]` citations into a shared `references.bib`, new and recommended papers.
- **Knowledge map** of concept notes, and study plans for books and lectures.
- **LaTeX** templates (article, PRL, PRB, beamer) with SyncTeX.

![A research note next to the statement it works on](docs/images/research-note.png)

## What you need

- **A Mac** running macOS (Apple silicon or Intel). One Mac is enough: the features for using several computers together (a home server over Tailscale, device management) are optional, and you can leave them alone.
- **One AI account** for the agent conversations. Any one of these is enough, and you connect it inside the app (Settings › Agents › Agent accounts):
  - a **ChatGPT** account: "Connect ChatGPT" downloads Codex and signs you in through the browser;
  - a **Gemini API key** from Google AI Studio, pasted in under API keys;
  - a **Claude** API key or Anthropic Console account (＋ Add account), or the Claude Code sign-in this Mac already has if you use [Claude Code](https://claude.com/claude-code).

  The central conversation, the feedback checks and Plan mode run on Claude only; everything else works with any of the three.
- **git**: `xcode-select --install` installs it with the Xcode Command Line Tools if `git --version` does not answer. The downloaded app carries its own git and uses it when the Mac has none.
- To install from source only: **Node.js 22** (22.x exactly; the repository's `engines` field) and **pnpm**. Node 22 can come from [nodejs.org](https://nodejs.org), nvm, fnm, volta, asdf, mise or [Homebrew](https://brew.sh) (`brew install node@22`, then put it first on your `PATH` as Homebrew suggests); `node -v` should print v22. For pnpm, `corepack enable pnpm` (it comes with Node) picks the version the repository pins.
- Optional: **TeX** (MacTeX or TinyTeX with `latexmk` and `xelatex`) to compile notes and manuscripts to PDF, and a second AI account to compare agents.

## Install and run

**Download the app.** Releases carry a dmg for Apple silicon (`EmergenceWorkbench_aarch64.dmg`) and one for Intel (`EmergenceWorkbench_x64.dmg`) under Assets on the [latest release](https://github.com/emergence-project/emergence-workbench/releases/latest). Apple has not notarized it yet, so the first time you open it you confirm it once with **Open Anyway** in System Settings › Privacy & Security. The steps are in [docs/guides/install-mac.md](docs/guides/install-mac.md).

**Or download it in the terminal.** The same dmg, picked for your chip, copied to Applications and opened. It replaces an older copy in Applications; your settings and projects stay.

```sh
ARCH=$([ "$(uname -m)" = arm64 ] && echo aarch64 || echo x64)
curl -fL -o /tmp/EmergenceWorkbench.dmg \
  "https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_$ARCH.dmg"
MNT=$(mktemp -d)
hdiutil attach -nobrowse -readonly -mountpoint "$MNT" /tmp/EmergenceWorkbench.dmg && \
  [ -d "$MNT/Emergence Workbench.app" ] && rm -rf "/Applications/Emergence Workbench.app" && \
  ditto "$MNT/Emergence Workbench.app" "/Applications/Emergence Workbench.app"
hdiutil detach "$MNT"; rm -f /tmp/EmergenceWorkbench.dmg
xattr -dr com.apple.quarantine "/Applications/Emergence Workbench.app"
open "/Applications/Emergence Workbench.app"
```

`curl` does not mark the file as downloaded, and the `xattr` line clears the mark if it is there, so macOS does not ask for **Open Anyway**: use these lines only for this repository's releases. The old copy is removed only after the new dmg is open. To update, run them again after quitting the app (⌘Q).

**Or install from source.** This is the path for development, and for anyone who prefers not to open an app Apple has not checked.

```sh
git clone https://github.com/emergence-project/emergence-workbench.git
cd emergence-workbench
pnpm install
pnpm start          # builds the screen, then serves the app at http://127.0.0.1:5174
```

Open <http://127.0.0.1:5174> in your browser. `Ctrl-C` in the terminal stops the app. If port 5174 is taken, `RW_PORT=5180 pnpm start` uses another one.

**Keep it running (optional).** `zsh scripts/install.sh` turns the same folder into an everyday app: a background service that starts when you log in, an app icon (Applications, Spotlight, Dock), and the app's MCP entry registered with Claude Code and Codex. It lists these steps and asks before it starts (`--yes` skips the question; `--no-dock`, `--no-agents` and `--no-desktop` leave those steps out). It can run again any time and skips what is done. Details, updating and removing: [docs/guides/mac-setup.md](docs/guides/mac-setup.md).

A copy run from source can be opened by other macOS user accounts logged in to the same Mac; the downloaded app cannot ([SECURITY.md](SECURITY.md)). On a Mac shared with people you do not trust, use the downloaded app. Windows has an unsigned installer: see [Windows](#windows).

## The first run

The app reads your settings from `~/.config/research-workspace/` (created on first run). The downloaded app, the first time it opens with no library and no project, also makes `EmergenceWorkbench/` in your Documents folder with a shared library (in its own git) and a folder for paper PDFs, so you can add papers right away. A copy run from source touches nothing else until you point it at a folder; it offers the same starter library as one button.

1. **Getting started.** The Account page (the account button at the bottom of the left rail; Home shows a Getting started card while something is left) lists four steps: the name and email for commits, your name and affiliation, an AI connection, and a first project.
2. **A first project.** "＋ Register project" on Home starts a new research repository, clones one from GitHub, or registers a folder already on this Mac. The app adds `workbench/` and leaves the rest of the repository as it is.
3. **Agents.** The AI connection step links to Settings › Agents › Agent accounts, which shows each agent and whether it is signed in. Connect one there (ChatGPT, a Gemini API key, or a Claude account), and pick the agent new conversations start with under Settings › Agents › Conversation defaults. Then open a note, select a passage and leave a question, or start a conversation on the Agents screen.

The app sends nothing to the maintainers. To tell them something, use **Send as GitHub issue** on the Feedback screen, which opens an issue draft you send yourself on GitHub ([PRIVACY.md](PRIVACY.md)). A new install follows your system language (Korean or English); change it in Settings › Display › Language.

## Try it with sample data

```sh
pnpm install
pnpm dev:en     # sample mode in English: screen at http://localhost:5173
pnpm dev        # the same with the Korean sample
```

Sample mode copies a sample project and a sample library into `.sandbox/` (`.sandbox-en/` for English) and never touches your real settings or repositories. Stop it with Ctrl-C in the terminal that started it. A script that started it in the background stops the whole process group (`kill -- -<group id>`): killing only the `pnpm` process leaves the servers running.

## Windows

Download [`EmergenceWorkbench_x64-setup.exe`](https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_x64-setup.exe) from the [latest release](https://github.com/emergence-project/emergence-workbench/releases/latest) (the two Source code files are not needed). It carries everything it needs; the steps and the "Windows protected your PC" prompt are in [docs/guides/install-windows.md](docs/guides/install-windows.md).

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/overview.md](docs/overview.md) | The app at a glance: values, main features with pictures, design principles, what is not in the release |
| [docs/about/index.yaml](docs/about/index.yaml) | Table of contents of the About pages, one file for each feature |
| [docs/development-method.md](docs/development-method.md) | How the app is developed with agents, and what did not work |
| [docs/ports/README.md](docs/ports/README.md) | Porting guides: the development method and four features (Korean) |
| [Vision](.agents/goals/2026-12-24-vision.md) | What the user wants from this app (Korean) |
| [docs/guides/mac-setup.md](docs/guides/mac-setup.md) | Running it every day on a Mac: service, app icon, updates, app folder and work folder |
| [docs/guides/agent-mcp.md](docs/guides/agent-mcp.md) | The MCP entry point Claude Code and Codex use, and its tools |
| [docs/repo-format.md](docs/repo-format.md) | The files the app reads and writes in research and library repositories |
| [.agents/reference/release-contract.md](.agents/reference/release-contract.md) | What every downloadable build must satisfy |
| [.agents/design/design-system.md](.agents/design/design-system.md) | Screen reference for contributors |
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

Agents working on this repository start from [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md). Agents that want to know what the app is, or to borrow how it is built, start from [llms.txt](llms.txt).

## License

[MIT](LICENSE).

---

## 한국어

**연구는 에이전트와 함께, 판단은 연구자가.**

[앱 한눈에](docs/overview.ko.md) · [개발 방식](docs/development-method.ko.md) · 에이전트의 입구 [llms.txt](llms.txt)

여러 AI 에이전트와 함께 일하는 이론 연구자에게 편하고 효율적인 연구 작업 공간을 주는 실험적 프로젝트입니다.

### 주요 기능

1. **연구가 끝나도 남는 라이브러리.**
   - 모든 프로젝트가 함께 쓰고, 찾고, 잇는 개념노트 · 논문 · 그림.
   - 에이전트도 같은 라이브러리를 읽음. 확인한 노트가 바뀌면 다시 확인할 것으로 표시.
2. **잃어버리지 않는 작업물.**
   - 대화가 만든 결과 · 데이터 · 그림 · 보고서가 버전과 함께 한곳에 모임.
   - 내가 볼 것과 노트가 쓰는 것을 구별해 보임.
3. **읽던 자리에서 묻기.**
   - 논문이나 노트의 문장을 골라 물으면, 답이 그 자리에 남음.
4. **내 판정으로 끝나는 맡긴 일.**
   - 중앙 대화가 여러 에이전트에게 일을 나눔. 끝낼 조건은 내가 정함.
   - 보고서를 받아들이거나 의견을 적어 돌려보냄. 에이전트는 자기 일을 스스로 닫지 못함.
5. **서로 검토하는 에이전트.**
   - 프로젝트 대화에서 Codex · Gemini가 Claude의 작업을 읽기만 하며 검토.
6. **문단마다 승인하는 고침.**
   - 전과 후를 까닭과 함께 견줌. 모두 내 git의 평범한 파일로 남음.

기능마다의 그림과 설명: [docs/overview.ko.md](docs/overview.ko.md).

**만드는 중(공개판에는 아직 없음):** 흐름(질문 → 주장 → 시도, 무엇이 왜 성립하는지 보이는 차트)과 틀리면 비싼 판정을 위한 토론 방. 설정 › 확장 기능에 「추후 배포 예정」으로 보입니다.

Emergence Workbench(연구 작업대)는 내 맥이나 윈도우 PC에서 돌고, Claude Code · Codex · Gemini와 함께 일합니다. 하나만 있어도 됩니다.

### 에이전트와 만든 방식

변경의 대부분은 코딩 에이전트가 쓰고, 사람은 목표와 규칙을 정하고 결과를 승인했습니다. 일하는 순환과 까닭, 잘 안 된 점은 [개발 방식](docs/development-method.ko.md)에 있습니다. 다른 프로젝트에 옮기려면 에이전트에게 [이식 안내서](docs/ports/development-method.md)를 읽게 합니다.

에이전트 시스템은 프롬프트만이 아니라 코드입니다.

- **허락 판정.** 에이전트의 도구 호출과 명령을 허락 · 묻기 · 막기로 판정([`agentPolicy.ts`](apps/server/src/agentPolicy.ts)).
- **사람과 같은 API.** 화면과 같은 API의 MCP 서버([`mcp.ts`](apps/server/src/mcp.ts)). 에이전트의 일은 조용한 고침이 아니라 검토로 옴.
- **모르게 덮어쓰지 않기.** hash로 확인하는 쓰기. `pnpm safety:check`가 고치지 않은 파일의 바이트가 그대로임을 확인.
- **가둬서 돌리기.** 파일 크기 · CPU 상한과 프로세스 정리([`agent-contained.mjs`](scripts/agent-contained.mjs)). 퍼저가 디스크 364GB를 채운 일 뒤에 만듦.
- **보호 규칙.** 규칙 · 목표 · CI를 고친 PR은 사람의 허락을 인용해야 통과([`protected.yml`](.github/workflows/protected.yml)).
- **스스로 고치기.** 화면의 피드백이 에이전트 PR이 되고 CI가 초록이면 합침. 고위험 영역은 사람을 기다림.
  관리자와 올릴 권한이 있는 기여자의 기능. 다른 사용자는 피드백을 GitHub 이슈로 보냄.

에이전트 규칙은 [AGENTS.md](AGENTS.md)와 [`.agents/`](.agents)에 있습니다.

### 하는 일

- **프로젝트 · 주제 · 노트**를 저장소의 구조 그대로. 앱의 자료는 `workbench/`에.
- **맡긴 일**은 끝난 조건과 함께, 내가 받아들이거나 돌려보내는 보고서로 끝남.
- **작업물**은 버전, 노트의 사용처와 함께. 그림은 공용 라이브러리로 가져옴.
- **논문:** 기록을 남기며 PDF 읽기, 공유 `references.bib`로 `[@key]` 인용, 새 논문과 추천 논문.
- **지식 지도**와 책 · 강의 학습 계획.
- **LaTeX** 서식(article · PRL · PRB · beamer)과 SyncTeX.

### 필요한 것

- **맥** (macOS, 애플 실리콘 · 인텔). 맥 한 대면 됩니다. 여러 컴퓨터를 함께 쓰는 기능(Tailscale로 잇는 집 서버, 기기 관리)은 선택이고 건드리지 않아도 됩니다.
- **AI 계정 하나**: 에이전트 대화에 씁니다. 아래 가운데 하나면 되고, 앱 안에서 잇습니다(설정 › 에이전트 › 에이전트 계정).
  - **ChatGPT** 계정: 「ChatGPT로 연결」이 Codex를 받고 브라우저로 로그인합니다.
  - **Gemini API 키**: Google AI Studio에서 받은 키를 API 키 칸에 넣습니다.
  - **Claude** API 키나 Anthropic Console 계정(＋ 계정 추가). [Claude Code](https://claude.com/claude-code)를 이미 쓰고 있으면 이 맥의 로그인을 그대로 씁니다.

  중앙 대화 · 피드백 점검 · 계획 모드는 Claude로만 돌고, 나머지는 셋 다 됩니다.
- **git**: `git --version`이 답하지 않으면 `xcode-select --install`(Xcode 명령줄 도구)로 깝니다. 내려받은 앱은 git을 품고 있어, 맥에 git이 없으면 그것을 씁니다.
- 소스에서 설치할 때만: **Node.js 22**(22.x만, 저장소의 `engines`)와 **pnpm**. Node 22는 [nodejs.org](https://nodejs.org) · nvm · fnm · volta · asdf · mise · [Homebrew](https://brew.sh)(`brew install node@22` 뒤 Homebrew가 알려 주는 대로 `PATH` 앞에) 어느 것으로 깔아도 됩니다(`node -v`가 v22). pnpm은 Node에 딸린 `corepack enable pnpm`이 저장소가 정한 판으로 맞춥니다.
- 선택: PDF 컴파일용 **TeX**(MacTeX 또는 TinyTeX, `latexmk` · `xelatex`), 에이전트를 견줘 볼 두 번째 AI 계정.

### 설치와 실행

**앱 내려받기:** 릴리스의 Assets에는 Apple 실리콘용(`EmergenceWorkbench_aarch64.dmg`)과 인텔용(`EmergenceWorkbench_x64.dmg`) dmg가 붙습니다([최신 릴리스](https://github.com/emergence-project/emergence-workbench/releases/latest)). 아직 Apple 공증을 받지 않아, 처음 열 때 시스템 설정 › 개인정보 보호 및 보안에서 **그래도 열기**로 한 번 확인합니다. 순서는 [docs/guides/install-mac.ko.md](docs/guides/install-mac.ko.md)에 있습니다.

**터미널에서 내려받기:** 같은 dmg를 칩에 맞게 받아 응용 프로그램에 넣고 엽니다. 응용 프로그램에 예전 판이 있으면 바꾸고, 설정과 프로젝트는 그대로입니다.

```sh
ARCH=$([ "$(uname -m)" = arm64 ] && echo aarch64 || echo x64)
curl -fL -o /tmp/EmergenceWorkbench.dmg \
  "https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_$ARCH.dmg"
MNT=$(mktemp -d)
hdiutil attach -nobrowse -readonly -mountpoint "$MNT" /tmp/EmergenceWorkbench.dmg && \
  [ -d "$MNT/Emergence Workbench.app" ] && rm -rf "/Applications/Emergence Workbench.app" && \
  ditto "$MNT/Emergence Workbench.app" "/Applications/Emergence Workbench.app"
hdiutil detach "$MNT"; rm -f /tmp/EmergenceWorkbench.dmg
xattr -dr com.apple.quarantine "/Applications/Emergence Workbench.app"
open "/Applications/Emergence Workbench.app"
```

`curl`은 내려받은 표시를 붙이지 않고 `xattr` 줄은 붙은 표시를 지우므로, macOS가 **그래도 열기**를 묻지 않습니다. 이 저장소의 릴리스에만 씁니다. 예전 판은 새 dmg가 열린 뒤에만 지웁니다. 업데이트는 앱을 끄고(⌘Q) 같은 줄을 다시 실행합니다.

**소스에서 설치하기:** 개발할 때, 그리고 Apple이 확인하지 않은 앱을 열고 싶지 않을 때의 길입니다.

```sh
git clone https://github.com/emergence-project/emergence-workbench.git
cd emergence-workbench
pnpm install
pnpm start          # 화면을 빌드하고 http://127.0.0.1:5174 에서 앱을 켭니다
```

브라우저에서 <http://127.0.0.1:5174> 를 엽니다. 터미널에서 `Ctrl-C`로 끕니다. 5174 포트를 이미 쓰고 있으면 `RW_PORT=5180 pnpm start`처럼 다른 포트로 켭니다.

**늘 켜 두기(선택):** `zsh scripts/install.sh`를 한 번 실행하면 같은 폴더가 늘 쓰는 앱이 됩니다. 로그인하면 켜지는 백그라운드 서비스, 앱 아이콘(응용 프로그램 · Spotlight · Dock), Claude Code · Codex에 앱의 MCP 입구 등록까지 합니다. 시작하기 전에 할 일을 보여 주고 묻습니다(`--yes`는 묻지 않고, `--no-dock` · `--no-agents` · `--no-desktop`은 그 단계를 뺍니다). 다시 실행해도 되고 된 것은 건너뜁니다. 자세한 것과 업데이트 · 지우기는 [docs/guides/mac-setup.ko.md](docs/guides/mac-setup.ko.md).

소스에서 켠 앱은 같은 맥에 로그인한 다른 macOS 사용자 계정도 열 수 있고, 내려받은 앱은 그렇지 않습니다([SECURITY.md](SECURITY.md#한국어)). 믿지 못하는 사람과 같이 쓰는 맥에서는 내려받은 앱을 씁니다. 윈도우는 서명하지 않은 설치 파일이 있습니다(아래).

### 처음 켜면

설정은 `~/.config/research-workspace/`(처음 켤 때 생김)에서 읽습니다. 내려받은 앱은 라이브러리도 프로젝트도 없이 처음 켜면 문서 폴더 안 `EmergenceWorkbench/`에 공용 라이브러리(자체 git)와 논문 PDF 폴더를 만들어, 바로 논문을 넣을 수 있게 합니다. 소스로 돌린 앱은 내가 폴더를 알려 주기 전에는 다른 곳을 건드리지 않고, 같은 첫 라이브러리를 단추 하나로 만들게 합니다.

1. **시작 준비.** 계정 화면(왼쪽 레일 아래 계정 단추. 남은 것이 있으면 홈에도 시작 준비 카드)에 네 단계가 있습니다: 커밋에 적힐 이름 · 이메일, 내 이름 · 소속, AI 연결, 첫 프로젝트.
2. **첫 프로젝트.** 홈의 「＋ 프로젝트 등록」에서 새 연구 저장소를 만들거나, GitHub에서 받거나, 이 맥에 있는 폴더를 등록합니다. 앱은 `workbench/`만 더하고 나머지는 그대로 둡니다.
3. **에이전트.** 「AI 연결」 단계가 설정 › 에이전트 › 에이전트 계정으로 데려가고, 거기서 에이전트마다 로그인했는지 보입니다. 하나를 잇고(ChatGPT · Gemini API 키 · Claude 계정), 새 대화를 어느 에이전트로 시작할지는 설정 › 에이전트 › 대화 기본 설정에서 고릅니다. 그다음 노트를 열어 글을 골라 질문을 남기거나, 에이전트 화면에서 대화를 시작합니다.

앱은 관리자에게 아무것도 보내지 않습니다. 알리고 싶은 것은 피드백 화면의 「GitHub 이슈로 보내기」로 이슈 초안을 열어 GitHub에서 직접 보냅니다([PRIVACY.md](PRIVACY.md#한국어)). 새로 설치한 앱은 시스템 언어(한국어 또는 영어)를 따르고, 설정 › 화면 › 언어에서 바꿉니다.

### 예제로 써 보기

`pnpm install` 뒤 `pnpm dev`(영어 예제는 `pnpm dev:en`)를 실행하고 http://localhost:5173 을 엽니다. 예제 연구와 예제 라이브러리를 `.sandbox/`에 복사해 쓰므로 실제 설정과 저장소는 건드리지 않습니다. 끌 때는 띄운 터미널에서 Ctrl-C를 누릅니다. 스크립트가 백그라운드로 띄웠으면 프로세스 묶음 전체를 끕니다(`kill -- -<묶음 번호>`). `pnpm` 프로세스 하나만 끄면 서버들이 남습니다.

### 윈도우

[최신 릴리스](https://github.com/emergence-project/emergence-workbench/releases/latest)의 [`EmergenceWorkbench_x64-setup.exe`](https://github.com/emergence-project/emergence-workbench/releases/latest/download/EmergenceWorkbench_x64-setup.exe)를 받아 설치합니다(Source code 두 개는 받지 않아도 됩니다). 필요한 것을 모두 품고 있습니다. 순서와 "PC 보호" 창은 [docs/guides/install-windows.ko.md](docs/guides/install-windows.ko.md)에 있습니다.

### 문서

[앱 한눈에](docs/overview.ko.md) · [소개의 목차](docs/about/index.yaml) · [개발 방식](docs/development-method.ko.md) · [이식 안내서](docs/ports/README.md) · [비전](.agents/goals/2026-12-24-vision.md) · [맥에서 늘 쓰기](docs/guides/mac-setup.ko.md) · [에이전트 MCP 입구](docs/guides/agent-mcp.ko.md) · [파일 형식](docs/repo-format.md) · [내려받는 앱의 계약](.agents/reference/release-contract.md#한국어) · [화면 기준](.agents/design/design-system.md) · [개인정보](PRIVACY.md#한국어) · [보안](SECURITY.md#한국어) · [기여](CONTRIBUTING.md#한국어). 앱의 소개 화면(레일의 ⓘ 단추)이 화면마다 무엇을 하고 왜 그렇게 정했고 어느 파일로 되어 있는지를 적습니다.

라이선스: [MIT](LICENSE).
