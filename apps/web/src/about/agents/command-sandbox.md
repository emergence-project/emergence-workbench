---
id: command-sandbox
title: { ko: 명령의 OS 격리, en: OS isolation for commands }
summary:
  ko: 연구 프로젝트 · 지식 · 중앙 대화의 에이전트가 돌리는 명령은 운영체제가 가둡니다. 작업 폴더 밖에 쓰지 못하고, 열쇠와 앱 설정을 읽지 못하고, 이 컴퓨터(localhost · 이 앱의 서버)에는 접속하지 못합니다. 그 안의 명령은 묻지 않고(절대 금지만 거절), 새 인터넷 주소는 「웹 보기」대로 묻습니다.
  en: The operating system confines the commands that agents run in research project, knowledge and central conversations. They cannot write outside the work folder, cannot read keys or the app's settings, and cannot connect to this computer (localhost, this app's server). Commands inside do not ask (only the never-allowed list is refused); a new internet host asks as the Web switch says.
code:
  - apps/server/src/agentSandbox.ts
  - apps/server/src/agentLoopback.ts
  - apps/server/src/agentIsolation.ts
---
<!-- ko -->
- **명령은 OS 격리 안에서 돕니다**(11/27): 연구 프로젝트 · 지식 대화의 에이전트가 돌리는 명령은 운영체제가 가둡니다. 묻는 판정이 놓친 명령이라도 이 대화의 작업 폴더와 임시 폴더 밖에는 쓰지 못하고(함께 읽는 폴더는 읽기만, 읽기 전용 대화는 작업 폴더도 읽기만), git의 훅 · 설정과 git이 따라가는 자리 파일을 고치지 못하며, 앱 설정 폴더(대화 기록 · 계정 · 열쇠)와 `~/.ssh` 같은 로그인 · 열쇠 파일을 읽지 못하고, 앱 · GitHub 토큰 같은 환경 변수를 보지 못합니다.
- **인터넷**: 명령이 새 인터넷 주소로 나가면 「웹 보기」가 켜져 있을 때만 그냥 지나가고, 꺼져 있으면 「인터넷 · 주소」로 묻습니다(「늘」은 그 주소만). 내부 네트워크의 다른 기기는 언제나 한 번씩 묻습니다.
- **이 컴퓨터로는 나가지 못합니다**(12/1): `localhost` · `127.0.0.1` 같은 루프백, 이 컴퓨터의 네트워크 주소와 이름, 「폰에서 보기」 이름은 묻지 않고 막습니다. 물음에는 포트가 없고, 한 번 허락하면 그 대화 내내 이 컴퓨터의 모든 포트(이 앱의 서버와 터미널 포함)가 열리기 때문에 사용자에게 허락을 묻지 않습니다. 그 전에는 내부 네트워크처럼 매번 물었습니다.
  - 흔한 꼴은 격리의 거절 목록이 묻지 않고 막습니다: 숫자를 다른 진법으로 적은 주소, 루프백으로 풀리는 바깥 이름도 막힙니다.
  - 거절 목록에 넣지 못하는 꼴(`*.localhost` · `127.0.0.2` · 대화를 띄운 뒤 생긴 주소)은 물음으로 오고, 판정이 거절합니다.
- **이 앱의 자료는 앱 도구로 읽습니다**(12/1): 이 대화들은 이 앱의 API를 `curl`로 읽지 못합니다. `curl`이 이 컴퓨터에 붙는 줄은 돌리기 전에 막고, 에이전트에게 까닭 · 대신 쓸 앱 도구(MCP) · 다시 시도하지 말라는 말을 돌려줍니다. 대화를 시작할 때의 안내에도 한 줄이 들어갑니다. 「읽기만 하는 `curl`은 묻지 않음」(11/30)은 격리 밖에서 도는 대화의 것입니다([에이전트가 앱을 고치는 차례](#/about/agents/app-fix)).
- **중앙 대화**(12/2): 중앙의 명령도 격리 안에서 돕니다. 읽기 전용 대화와 같은 설정이라 작업 폴더(앱 폴더나 따로 둔 작업 폴더)와 그 git 폴더에도 쓰지 못합니다. 중앙은 읽고 나누고 전하기만 하므로 쓸 곳이 필요 없습니다. 읽기는 전처럼 됩니다(다른 프로젝트 폴더 · `git log` · `git status`). 격리 안에서 안 되는 것은 `gh`(로그인 파일을 읽지 못함) · `git fetch`(저장소에 쓰지 못함) · 이 컴퓨터로 가는 `curl` · `ps` · `top` · `/tmp`에 쓰기이고, 앞의 셋은 돌리기 전에 거절하며 대신 쓸 도구(`gh_read` · `repos_pull` · 앱 도구)를 알립니다([중앙이 하는 것과 남기는 것](#/about/agents/central-rules)).
- **격리 안의 명령은 묻지 않습니다**(12/2): 격리가 실제로 걸린 대화(Claude 연구 · 지식 · 중앙)의 명령은 권한 단계 · 자동 허용 토글 · 「늘」과 상관없이 묻지 않고 돕니다. 읽기 · 실행 · 편집 · 작업 폴더 안 지우기(`rm -rf build` 포함) · 푸시 · 설치까지 그렇고, 읽기 전용 대화의 편집도 격리가 작업 폴더 쓰기를 막으니 판정은 막지 않습니다. 판정이 거절하는 것은 허락으로도 풀지 않는 목록(강제 푸시 · `git reset --hard` · main 지우기 · `workbench/` 쓰기)과 반드시 실패하는 줄(이 컴퓨터로 가는 `curl`, 중앙의 `gh` · `git fetch`)뿐입니다. 계획 승인 전에는 읽기만 묻지 않고, 그 밖은 격리 밖과 같은 판정입니다. 새 인터넷 주소는 위처럼 「웹 보기」대로 묻습니다. Claude Code(격리 + 격리 안 명령 자동 허용) · Codex(작업 폴더 쓰기 격리)와 같은 방식이고, 되살리기는 git으로 합니다. 노트 고치기 · 웹 보기 · 폴더 밖 읽기 같은 명령 아닌 도구는 전처럼 단계와 토글을 따릅니다.
- **격리를 띄우지 못하는 컴퓨터**: 판정만으로 돕니다(위 「묻지 않음」도 쓰지 않습니다). 앱은 `sandbox-exec` · `bwrap` · `socat`이 있으면 격리를 띄울 수 있다고 보고, 그때는 격리를 띄우지 못하면 명령이 격리 없이 돌지 않고 실패하게 합니다. 다만 돌리기 전에 거절하는 줄(이 컴퓨터로 가는 `curl`, 중앙의 `gh` · `git fetch`)은 그때도 거절합니다. 설정 › 에이전트 › 대화 종류별 설정의 「격리」 칸이 「못 띄움」과 까닭을 보입니다.
- **범위**: 맥에서 시험했고(TeX · 파이썬 · 커밋은 그대로 됩니다), 리눅스 · 윈도우는 격리를 띄울 수 있을 때만 들어갑니다. 앱 고치기 · Codex · Gemini 대화에는 아직 넣지 않았습니다. 설계와 시험: `docs/specs/2026-11-27-agent-sandbox.md`.
### 지킬 것
- 이 컴퓨터로 가는 네트워크 물음에 사용자의 「허락」을 내주지 않습니다. 허락은 호스트 단위이고 대화 내내 남습니다.
- 거절 목록에는 에이전트 라이브러리가 받는 꼴(주소 · 점이 든 맨 이름)만 넣습니다. 받지 않는 꼴(무늬 `*.localhost` · 범위 `127.0.0.0/8`)은 물음의 판정이 맡습니다.
- 격리 밖 대화(앱 고치기 · Codex · Gemini · 격리를 띄우지 못한 대화)의 판정은 건드리지 않습니다. 격리 안의 명령은 「실제로 격리가 걸렸다」를 알 때만 묻지 않습니다.
- 격리 안의 거절은 절대 금지 넷과 반드시 실패하는 줄(이 컴퓨터로 가는 `curl` · 중앙의 `gh` · `git fetch`)에 두고 늘리지 않습니다. 계획 승인 전의 읽기 아닌 명령은 격리 밖과 같은 판정입니다.
- 벽은 격리가 세웁니다. 격리가 막는 것을 판정 · 안내에 다시 늘어놓지 않고, 돌리기 전의 거절은 반드시 실패하는 몇 가지에만 둡니다(헛된 시도를 줄이는 알림).
- 막을 때는 까닭과 대신 쓸 것을 에이전트에게 함께 돌려줍니다. 대신 쓸 도구는 실제로 있는 이름만 적습니다.
### 결정
- 2026-11-27 사용자 결정 「격리로」: 판정이 놓친 명령도 폴더 밖을 쓰거나 비밀을 읽지 못하게 OS가 가둔다.
- 2026-12-01 이 컴퓨터로 가는 연결을 묻지 않고 닫음: 시험에서 「내부 네트워크 · 127.0.0.1」을 한 번 허락하면 그 대화 내내 모든 포트가 물음 없이 열렸다.
- 2026-12-01 사용자 요구 「에이전트가 안 되는 시도를 하면서 토큰을 낭비하지 못하게」: 격리에 막힐 `curl`은 돌리기 전에 거절하고 대안을 알린다.
- 2026-12-02 사용자 결정 「권한을 좁게 잡기보다 절대 안 되는 것을 위주로 막고, 단순하게」: 중앙 대화도 격리 안에 넣는다. 중앙의 `gh`는 격리 밖으로 빼지 않고 서버 도구(`gh_read`)로만 읽는다.
- 2026-12-02 사용자 결정 「최소 · 필수 안전장치만. 일반적인 에이전트 앱들이 하는 것 이상의 보안은 하지 마」 · 「일반 앱과 같게」: 격리 안의 명령은 묻지 않고, 절대 금지 · 계획 승인 전 · 반드시 실패하는 줄만 거절한다. 안내도 한 줄로 줄였다.

<!-- en -->
- **Commands run inside OS isolation** (11/27): the operating system confines the commands that agents run in research project and knowledge conversations. Even a command the verdict missed cannot write outside this conversation's work folder and temporary folders (folders it only reads stay read-only, and a Read only conversation cannot write its work folder either), cannot change git's hooks, settings or the files git follows to other places, cannot read the app's settings folder (conversations, accounts, keys) or sign-in and key files such as `~/.ssh`, and does not see environment variables such as the app or GitHub tokens.
- **Internet**: when a command connects to a new internet host it goes through only if Web is on; otherwise it asks "Internet · host" ("Always" allows that host only). Other devices on the local network are always asked once.
- **Commands cannot reach this computer** (12/1): loopback such as `localhost` and `127.0.0.1`, this computer's network addresses and name, and the Phone view name are blocked without asking. The question carries no port, and one Allow would open every port of this computer (this app's server and its terminal included) for the rest of the conversation, so the app does not offer you that choice. Before, it asked every time, like the local network.
  - The isolation's deny list blocks the common forms without asking: addresses written in another number base and outside names that resolve to loopback are blocked too.
  - Forms the deny list cannot hold (`*.localhost`, `127.0.0.2`, an address that appeared after the conversation started) arrive as a question, and the verdict refuses them.
- **App data is read with the app tools** (12/1): these conversations cannot read this app's API with `curl`. A line where `curl` connects to this computer is blocked before it runs, and the agent is told why, which app tools (MCP) to use instead, and not to retry. The note an agent gets when a conversation starts has one line about it too. "A read-only `curl` does not ask" (11/30) belongs to conversations that run outside the isolation ([How agents fix the app](#/about/agents/app-fix)).
- **The central conversation** (12/2): Central's commands run inside the isolation too. It has the settings of a Read only conversation, so it cannot write its work folder (the app folder or a separate work folder) or that folder's git folder either. Central reads, hands out and passes on, so it needs no place to write. Reading works as before (other project folders, `git log`, `git status`). What does not work inside: `gh` (it cannot read its login), `git fetch` (it cannot write a repository), a `curl` to this computer, `ps`, `top` and writing under `/tmp`; the first three are refused before they run, with the tool to use instead (`gh_read`, `repos_pull`, the app tools) ([What Central does and leaves](#/about/agents/central-rules)).
- **Commands inside the isolation do not ask** (12/2): in a conversation where the isolation really started (Claude research, knowledge and central), commands run without asking whatever the permission level, the Auto switches or "Always" say. That covers reading, running, editing, deleting inside the work folder (`rm -rf build` too), pushing and installing; edits in a Read only conversation are not refused by the verdict either, because the isolation keeps the work folder read-only. The verdict refuses only the never-allowed list (force push, `git reset --hard`, deleting main, writing under `workbench/`) and lines that always fail (a `curl` to this computer, Central's `gh` and `git fetch`). Before the plan is approved only reads go unasked; the rest gets the same verdict as outside the isolation. A new internet host still asks as Web says, as above. This is how Claude Code (isolation with sandboxed commands allowed) and Codex (workspace-write isolation) work; recovery is through git. Tools other than commands (note edits, web access, reading outside the folders) follow the level and switches as before.
- **A computer that cannot start the isolation**: conversations run on the verdicts alone ("do not ask" above does not apply). When `sandbox-exec`, or `bwrap` and `socat`, are present the app counts on the isolation, and then a command fails instead of running without it if the isolation cannot start. The Isolation column in Settings › Agents › per-kind settings shows "cannot start" and why.
- **Scope**: tested on Mac (TeX, Python and commits work as before); on Linux and Windows it applies only where the isolation can start. App, Codex and Gemini conversations do not have it yet. Design and tests: `docs/specs/2026-11-27-agent-sandbox.md`.
### Keep
- Never offer the user an Allow for a network question about this computer. An Allow is per host and lasts for the whole conversation.
- Put only forms the agent library accepts into the deny list (addresses, plain names with a dot). Forms it does not accept (the pattern `*.localhost`, the range `127.0.0.0/8`) are left to the verdict on the question.
- Leave the verdicts of conversations outside the isolation (app fixing, Codex, Gemini, conversations that could not be isolated) alone. Commands go unasked only when the isolation is known to have started.
- Keep the refusals inside the isolation to the four never-allowed forms and the lines that always fail (`curl` to this computer, Central's `gh` and `git fetch`); do not add more. Before plan approval, commands other than reads get the same verdict as outside the isolation.
- The isolation is the wall. Do not list again in verdicts and instructions what it already blocks; refuse before running only the few things that always fail (a notice that saves wasted attempts).
- When blocking, give the agent the reason and what to use instead. Name only tools that exist.
### Decisions
- 2026-11-27 User decision "isolate": the OS confines commands so that even one the verdict missed cannot write outside the folder or read secrets.
- 2026-12-01 Closed connections to this computer without asking: in a test, one Allow for "Local network · 127.0.0.1" opened every port for the rest of the conversation with no further question.
- 2026-12-01 User request "agents must not waste tokens on attempts that cannot work": a `curl` the isolation would block is refused before it runs, with the alternative.
- 2026-12-02 User decision "rather than narrowing permissions, block what must never happen and keep it simple": the central conversation goes inside the isolation too. Central's `gh` is not moved outside the isolation; it reads only through the server tool (`gh_read`).
- 2026-12-02 User decision "only minimal, essential safeguards; no more security than common agent apps" and "same as common apps": commands inside the isolation do not ask; only never-allowed, before-plan-approval and always-failing lines are refused. The start note shrank to one line.
