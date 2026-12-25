---
id: agent-permissions
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 권한과 자동화 범위, en: Permissions and automation }
goal:
  ko: 사용자는 권한 단계 하나를 고르고, 어떤 단계에서도 늘 묻는 것과 하지 않는 것을 한 쪽에서 확인한다.
  en: The user picks one permission level and checks on one page what is always asked and never done at any level.
summary:
  ko: 권한 단계 · 늘 묻는 것 · 에이전트 · 자동으로 하는 일 · 알림 · 앱이 정하는 값이 차례로 있는 쪽입니다. 권한은 기존 에이전트 앱처럼 다섯 단계 가운데 하나를 고르고, 표는 판정이 쓰는 값에서 그립니다. 늘 묻는 것과 허락해도 하지 않는 것은 고정 목록입니다.
  en: A page with, in order, Permission levels, Always asks, Agents, Automatic work, Notifications and Values the app sets. As in existing agent apps, the user picks one of five levels, and the table is drawn from the values the checks use. Always asks and Never, even when allowed are fixed lists.
code: [apps/web/src/AgentAutoSettings.tsx, apps/web/src/AgentPermSteps.tsx, apps/web/src/AgentPermTable.tsx, apps/web/src/AgentPrefs.tsx, apps/web/src/AgentAskAutoDefault.tsx, apps/web/src/AgentLimits.tsx, packages/core/src/agent-always-ask.ts, apps/server/src/agentStartTrust.ts, apps/server/src/agentTrustNarrow.ts, apps/server/src/agentReviewers.ts, apps/server/src/agentTrustSteps.test.ts]
---
<!-- ko -->
- 이 쪽은 위에서부터 권한 단계 · 늘 묻는 것 · 에이전트 · [자동으로 하는 일 · 알림](#/about/settings/automatic-work) · 앱이 정하는 값([앱에서 맡기는 대화](#/about/agents/agent-conversations))입니다.
- **권한 단계**는 읽기만 하는 표입니다. 다섯 단계(읽기 전용 · 묻기 · 계획(Claude만) · 편집 자동 · 자동)마다 묻지 않고 하는 것과 묻는 것을 한 줄씩 적습니다.
  - 표는 글로 박지 않고 판정이 쓰는 값(자동 허용의 처음 값 `presetAuto`와 모드, `@rw/core` `trustSteps`)에서 그립니다. 서버 시험(`agentTrustSteps.test.ts`)이 그 표를 실제 판정과 견줍니다.
  - 읽기 전용은 파일 읽기와 읽기 명령을 묻지 않고, 그 밖의 명령 · 웹은 묻고, 고치지 않습니다. 묻기는 등록한 폴더 안 파일 읽기만 묻지 않습니다. 계획은 읽기만 하다가 계획 승인 뒤 고른 단계로 갑니다. 편집 자동은 범위 안 노트 고치기와 읽기 명령까지 묻지 않습니다. 자동은 어디서든 읽기(비밀이 든 곳 빼고) · 작업 폴더 안 고치기와 명령 · 웹을 묻지 않습니다. 맥에서 격리가 걸린 대화는 어느 단계에서도 [환경의 폴더](#/about/promises/command-sandbox) 밖을 읽지 않습니다(12/25).
  - 표 아래에 시작 단계를 고르는 [대화 기본 설정](#/about/settings/conversation-defaults) 링크와, 대화 안에서 「늘 허락」한 것은 그 대화의 「이 대화의 권한」에서 보고 뺀다는 한 줄이 있습니다.
- **늘 묻는 것**은 가장 넓은 자동에서도 한 번씩 묻는 것의 고정 목록입니다(바꾸거나 더할 수 없음): 지우기 · 밖으로 보내기 · 합치기, 앱 다시 시작 · 돈 · 계정, 비밀이 든 곳 · 작업 폴더 밖 · git 내부, 끝까지 읽지 못한 명령, 내부 네트워크 접속(격리 안 대화, 12/2).
  - OS 격리가 걸린 대화의 명령은 금지 목록 등을 빼고 묻지 않습니다.
  - 목록은 화면에 박지 않고 한 곳의 자료(`packages/core/src/agent-always-ask.ts`)에 둡니다. 같은 자료를 프로젝트 대화를 열 때의 안내문에도 붙여, 에이전트가 막힐 길로 애쓰지 않게 합니다.
  - 자료의 줄마다 종류(묻기 · 허락해도 하지 않음)가 있어, 나중에 OS 격리가 막는 것을 옆에 둘 수 있습니다.
- **허락해도 하지 않는 것**은 판정에서 옮긴 한 줄입니다. 중앙 대화(강제 푸시 · reset --hard · main 지우기 · 임시 폴더 밖 rm -rf · `workbench/` 쓰기 · 도는 앱 폴더 바꾸기)와 격리 안 대화(이 컴퓨터 접속, 12/2)에 해당합니다.
  - 다른 대화에서 강제 푸시 · reset --hard는 밖으로 보내기 · 지우기로 한 번 묻습니다.
  - 앱 고치기 대화는 푸시 · PR · 앱 서비스를 직접 하지 않고 앱이 맡습니다. 편집 자동 · 자동이면 CI가 초록인 자기 PR을 묻지 않고 합칩니다.
- **에이전트** 절(12/1 전 권한 쪽의 「대화를 맡는 에이전트」)은 에이전트마다 한 줄이고, 누르면 자세히가 열립니다. 자세히의 계정 줄은 읽기만이고, [에이전트 계정과 기기관리](#/about/settings/agent-accounts)로 가는 링크가 있습니다.
  - Claude 자세히의 시작 권한 줄은 대화 기본 설정의 표로 가는 링크입니다(기본 줄과 같은 값).
  - Codex · Gemini 자세히의 줄은 **상한**(「대화 종류의 시작 권한보다 넓게 시작하지 않음」)입니다. 종류가 「자동」이어도 그 에이전트의 상한보다 넓게 시작하지 않습니다(축마다 좁은 쪽, 계획은 Claude만이라 묻기로).
- **자동 검토**(스위치, 자동으로 하는 일 안, 12/1 전에는 에이전트 목록 맨 아래)를 켜면, Claude가 파일을 고친 차례가 끝날 때마다 **검토자**로 고른 에이전트(이 컴퓨터에 깔리고 로그인한 Codex · Gemini 가운데 하나나 둘)가 읽기만 하며 검토 카드를 붙입니다. Claude에게 넘기는 것은 늘 사용자가 직접 누릅니다(12/1, 그 전에는 Codex만).
  - 검토자는 에이전트마다 있던 **하는 일**(쓰기 · 검토 · 둘 다)을 접은 것입니다. 값은 그대로 두고 검토 · 둘 다인 에이전트가 검토자입니다. 고르면 그 에이전트를 둘 다로(검토였으면 그대로), 고르지 않은 것을 쓰기로 적습니다.
  - 검토할 다른 에이전트가 없으면 그 줄에 「검토할 다른 에이전트가 없어 나에게 묻습니다」가 보이고, 자동 검토가 켜져 있어도 검토 없이 끝난 차례가 여느 때처럼 사용자 차례로 남습니다.
  - 새 대화의 에이전트는 하는 일과 상관없이 깔려 있으면 고를 수 있습니다(12/1 전에는 하는 일이 검토면 흐리게 「검토만」).
  - 검토자의 검토는 늘 읽기 전용입니다.
- **자동 허용**(읽기 · 실행 · 웹 보기) 스위치 셋은 12/1에 없앴습니다. 단계 이름이 정하는 값을 씁니다.
  - 예전에 바꿔 둔 값이 있으면 권한이 넓어지지 않게 그 값을 계속 따르고, 그 에이전트의 자세히에 「자동 허용 · 직접 정함」 줄과 **기본으로**(그 단계의 기본값으로 되돌림)만 보입니다.
  - 직접 정한 자동 허용은 대화의 시작 권한이 그 에이전트의 권한과 같을 때만 걸립니다.
- 시작 권한의 처음 값은 Claude 「자동」(11/30, 그 전에는 편집 자동), Codex · Gemini 「묻기」이고, 저장한 값은 그대로 둡니다.
  - **새 설치**(12/2부터 처음 켠 설치의 표식, 12/13부터)는 Claude도 「묻기」로 시작합니다. 사용자가 여는 대화(기본 줄 · 프로젝트 · 기록)만이고, 앱이 여는 대화(앱 고치기 · 피드백 처리 · 중앙의 하위 대화)는 그 전처럼 「자동」입니다. 표식 없는 옛 설치는 업데이트해도 「자동」 그대로입니다.
  - Claude 대화의 허락 카드 아래에 **앞으로 새 대화는 「자동」으로 시작** 단추가 있습니다. 누르면 설정 › 에이전트 › 대화 기본의 기본 줄을 「자동」으로 적고, 설정으로 가는 길을 보입니다. 기본 줄이 이미 「자동」이거나 서버 설정이 잠겨 있으면 보이지 않습니다. 지금 대화의 권한은 바꾸지 않습니다. 권한 이름은 12/1에 「수동」 → 「묻기」, 「편집 자동 수락」 → 「편집 자동」으로 바꿨습니다(저장 값은 그대로).
- 설정을 **넓히면** 새 대화부터 먹고, **좁히면** 그 대화에서 권한을 직접 고르지 않은 열린 대화도 다음 차례부터 좁아집니다([설정을 좁히면 열린 대화도](#/about/promises/trust-narrowing)). 일하던 대화가 저절로 묻지 않고 하게 되지는 않습니다.
### 목적
- 권한을 세세하게 고르게 하면 무엇이 허락됐는지 알기 어렵고, 에이전트가 무엇을 묻지 않고 하는지가 화면과 판정에서 어긋날 수 있습니다.
### 의도
- 기존 에이전트 앱(Claude Code · Codex · Gemini CLI · Cursor)의 방식을 따라 단계 하나를 고르게 하고, 화면의 표와 목록은 판정이 쓰는 값에서 그립니다.
### 종결 조건
- 사용자는 권한과 자동화 범위를 실제 연구에 쓴다.
- 사용자는 단계 하나를 고르고, 그 단계에서 묻지 않고 하는 것을 표에서 안다.
- 사용자는 가장 넓은 단계에서도 늘 묻는 것을 목록에서 확인한다.
### 범위 밖
- 권한을 세세하게 직접 고르는 것(자동 허용 스위치)은 하지 않습니다.
- 늘 묻는 것과 허락해도 하지 않는 것은 사용자가 바꾸거나 더하지 않습니다.
### 중단 조건
- 사용자가 권한을 항목마다 고르는 편이 낫다고 판단할 때.
### 지킬 것
- 권한 단계 표와 늘 묻는 것은 화면에 박지 않고 판정이 쓰는 값에서 그리고, 서버 시험이 표를 실제 판정과 견줍니다.
- 늘 묻는 것은 가장 넓은 자동에서도 묻습니다.
- 설정을 넓혀도 열린 대화는 넓어지지 않고, 좁히면 직접 고르지 않은 열린 대화도 좁아집니다.
- 예전에 바꿔 둔 자동 허용은 권한이 넓어지지 않게 계속 따릅니다.
- Codex · Gemini는 그 에이전트의 상한보다 넓게 시작하지 않습니다.
- 자동 검토의 결과를 Claude에게 넘기는 것은 늘 사용자가 누르고, 검토자는 읽기만 합니다.
### 결정
- **Claude의 시작 권한 처음 값을 「자동」으로 둔다(그 전에는 편집 자동). 저장한 값은 그대로다.** (2026-11-30)
- **권한 설정을 복잡하게 커스텀하지 않고, 기존 에이전트 앱(Claude Code · Codex · Gemini CLI · Cursor)의 방식을 따라 단계 하나를 고르게 한다(사용자 결정). 자동 허용 스위치 셋을 없앤다.** (2026-12-01)
- **권한 이름을 「수동」 → 「묻기」, 「편집 자동 수락」 → 「편집 자동」으로 바꾼다(저장 값은 그대로).** (2026-12-01)
- **읽기 전용의 설명을 판정 쪽으로 맞춘다.** (2026-12-01)
  - 까닭: 입력란 설명은 「명령은 묻고」였는데 판정은 읽기 명령을 묻지 않았다.
- **자동 검토의 검토자를 Codex · Gemini 가운데 하나나 둘로 고르게 하고(그 전에는 Codex만), 하는 일은 검토자로 접는다. 새 대화는 하는 일과 상관없이 깔린 에이전트를 고를 수 있다.** (2026-12-01)
- **격리 안 대화는 내부 네트워크 접속을 늘 묻고, 이 컴퓨터 접속은 허락해도 하지 않는다.** (2026-12-02)
- **새 설치(공개판 v0.4.0부터 받는 사람)의 Claude 시작 권한 처음 값을 「묻기」로 두고, 허락 카드에서 한 번 눌러 「자동」으로 바꾸게 한다. 앱이 여는 대화와 옛 설치, 저장한 값은 그대로다(사용자 「묻더라도 기본설정을 자동으로 바꾸는 것을 쉽게 해줘」).** (2026-12-13)
  - 까닭: 공개판은 처음 쓰는 사람이 많다. 11/30의 「자동」은 이 앱을 만드는 사람의 설정이었고, 이미 쓰던 맥(밤사이 작업 포함)이 업데이트로 묻기로 바뀌면 일이 멈춘다. 새 설치만 바꾸는 것은 실험 기능 · 업데이트 알림 · 화면 언어(12/2–12/12)와 같은 판별이다.
  - 다시 볼 때: 처음 실행 안내에서 권한을 고르게 할 때, 또는 처음 쓰는 사람의 피드백이 묻기 카드가 너무 많다고 할 때.
  - 출처: 사용자 결정(12/13 「묻더라도 기본설정을 자동으로 바꾸는 것을 쉽게 해줘」), #1268
- **프로젝트 대화는 노트 쓰기 도구 없이 시작하고, 사용자가 대화마다 「노트 쓰기 허용」을 켠다.** (2026-12-23)
  - 까닭: 노트에는 사람이 확인한 결과만 넣는다. 길은 주장 승인 뒤의 「노트에 반영」이다. 막는 법은 권한 판정에서 거절하기 대신 도구 목록에서 빼기로 했다. 에이전트가 막힐 시도를 하지 않고, 판정 코드를 고치지 않는다. 자리는 권한 메뉴 안 스위치로 정했다. 버린 안은 대화 제목의 ⋯ 메뉴다(시안 B, 켜진 것이 입력란에서 보이지 않음).
  - 다시 볼 때: 대화가 이 도구 없이 노트 파일을 직접 고친 일이 한 번이라도 나올 때, 또는 켜 달라는 말이 잦아 일이 끊길 때.
  - 출처: 12/23 사용자 「권한 메뉴 안 스위치로 승인, 진행」 (명세 112)

<!-- en -->
- From the top, this page has Permission levels, Always asks, Agents, [Automatic work and Notifications](#/about/settings/automatic-work), and Values the app sets ([Conversations started from the app](#/about/agents/agent-conversations)).
- **Permission levels** is a read-only table. For each of the five levels (Read only, Ask, Plan (Claude only), Auto edit, Auto) one row says what runs without asking and what asks.
  - The table is not written out by hand: it is drawn from the values the checks use (the first values of Allow without asking, `presetAuto`, and the mode; `trustSteps` in `@rw/core`). A server test (`agentTrustSteps.test.ts`) compares it with the real checks.
  - Read only runs file reads and read commands without asking, asks for other commands and the web, and never edits. Ask runs only file reads in registered folders without asking. Plan only reads until the plan is approved, then follows the level picked when approving. Auto edit also runs editing notes in scope and read commands without asking. Auto reads anywhere (except places with secrets) and runs changes and commands inside the work folder and the web without asking. On a Mac, a conversation inside the isolation never reads outside [its environment's folders](#/about/promises/command-sandbox), whatever the level (12/25).
  - Under the table are a link to [Conversation defaults](#/about/settings/conversation-defaults), where the starting level is picked, and a line saying that what the user allowed with "Always" inside a conversation is shown and removed in its "Permissions here".
- **Always asks** is a fixed list of what is asked once each time even at Auto (it cannot be changed or extended): deleting, sending outside, merging; restarting the app, money and accounts; places with secrets, outside the work folder, git internals; commands the app could not read through; the local network (sandboxed conversations, 12/2).
  - Commands in a conversation inside the OS sandbox run without asking, apart from a fixed deny list and a few other cases.
  - The list lives in one place (`packages/core/src/agent-always-ask.ts`), not in the page. The same data goes into the brief when a project conversation opens, so the agent does not spend effort on a way that will be asked or blocked.
  - Each row has a kind (asks, never even when allowed), so what the OS sandbox blocks can sit beside it later.
- **Never, even when allowed** is one line taken from the checks. It applies to the central conversation (force push, reset --hard, deleting main, rm -rf outside temp folders, writing under `workbench/`, changing the running app's folder) and sandboxed conversations (connecting to this computer, 12/2).
  - In other conversations force push and reset --hard ask once, as sending outside and deleting.
  - App conversations do not push, open PRs or touch the app service by hand: the app does it. In Auto edit and Auto it merges its own pull request without asking once CI is green.
- The **Agents** section (before 12/1 the Permissions page's "Agents for conversations") has one row per agent; pressing a row opens its details. The account row in the details is read only and links to [Agent accounts and devices](#/about/settings/agent-accounts).
  - The Starting permission row in Claude's details links to the table in Conversation defaults (it equals the Default row).
  - In Codex and Gemini details the row is a **Limit** ("Never starts wider than the conversation kind's starting permission"). Even if a kind says Auto, a conversation never starts wider than that agent's limit (the narrower on each axis; Plan is Claude-only, so Ask).
- With **Automatic review** on (a switch under Automatic work; before 12/1 at the bottom of the agent list), each time a Claude turn that edited files ends, the agent picked as **Reviewer** (one or both of Codex and Gemini, installed and signed in on this computer) reads it without editing and adds a review card. The user always passes it to Claude themselves (12/1; Codex only before).
  - Reviewer folds the per-agent **Role** (Write, Review, Both). The value is unchanged, and agents set to Review or Both are reviewers. Picking one sets it to Both (Review stays), and the others to Write.
  - With no other agent to review, the row says "No other agent to review, so it asks me", and even with Automatic review on, a turn that ended without review is left as the user's turn as usual.
  - A new conversation can pick any installed agent whatever its role (before 12/1 an agent set to Review was greyed out as "Review only").
  - A reviewer's review is always read only.
- The three **Allow without asking** switches (Read, Run, Web) were removed on 12/1. The level's own values apply.
  - A value changed earlier keeps applying so that nothing gets wider, and that agent's details show only an "Allow without asking · Custom" row with **Use default** (back to the level's default).
  - A custom Allow without asking applies only when a conversation's starting permission equals that agent's.
- The starting permission is Auto for Claude out of the box (11/30; Auto edit before) and Ask for Codex and Gemini; a saved value stays as it is.
  - A **new install** (the first-run mark of installs from 12/2; from 12/13) starts Claude at Ask too. This covers conversations the user opens (the Default row, projects, records); conversations the app opens (app fixes, feedback, Central's sub-conversations) stay at Auto as before. An old install without the mark stays at Auto after an update.
  - Under a permission card in a Claude conversation there is a **Start new conversations at Auto** button. It sets the Default row in Settings › Agents › Conversation defaults to Auto and shows a link to the settings. It is hidden when the Default row is already Auto or the server's settings are locked. It does not change the current conversation's permission. On 12/1 the levels were renamed from Manual to Ask and from Auto-accept edits to Auto edit (saved values unchanged).
- **Widening** the setting applies to new conversations; **narrowing** it also narrows open conversations whose permission was not picked in them, from their next turn ([Narrowing reaches open conversations](#/about/promises/trust-narrowing)). A working conversation never starts acting without asking on its own.
### Purpose
- When permissions are picked item by item, it is hard to know what is allowed, and what the agent does without asking can differ between the screen and the checks.
### Intent
- Follow existing agent apps (Claude Code, Codex, Gemini CLI, Cursor) and pick one level, and draw the table and lists on the screen from the values the checks use.
### Done when
- The user actually uses Permissions and automation in their research.
- The user picks one level and knows from the table what runs without asking at that level.
- The user checks in the list what is always asked even at the widest level.
### Out of scope
- Picking permissions item by item (Allow without asking switches) is not done.
- The user does not change or extend Always asks and Never, even when allowed.
### Stop when
- The user decides it is better to pick permissions item by item.
### Keep
- The permission level table and Always asks are not written into the page; they are drawn from the values the checks use, and a server test compares the table with the real checks.
- Always asks still asks at the widest level, Auto.
- Widening the setting does not widen open conversations; narrowing it also narrows open conversations whose permission was not picked in them.
- An Allow without asking value changed earlier keeps applying so that nothing gets wider.
- Codex and Gemini never start wider than that agent's limit.
- The user always passes an automatic review to Claude themselves, and reviewers only read.
### Decisions
- **Claude's starting permission is Auto out of the box (Auto edit before). Saved values stay as they are.** (2026-11-30)
- **Permissions are not customized in detail; following existing agent apps (Claude Code, Codex, Gemini CLI, Cursor), the user picks one level (user decision). The three Allow without asking switches are removed.** (2026-12-01)
- **The levels are renamed from Manual to Ask and from Auto-accept edits to Auto edit (saved values unchanged).** (2026-12-01)
- **The description of Read only follows the checks.** (2026-12-01)
  - Why: the input-box hint said "commands ask first", but the checks never asked for read commands.
- **Automatic review's reviewer is one or both of Codex and Gemini (Codex only before), and Role folds into Reviewer. A new conversation can pick any installed agent whatever its role.** (2026-12-01)
- **Sandboxed conversations always ask before connecting to the local network, and never connect to this computer even when allowed.** (2026-12-02)
- **A new install (people who get the public build v0.4.0 onward) starts Claude at Ask, and one press on a permission card switches it to Auto. Conversations the app opens, old installs and saved values stay as they are (the user: make it easy to switch the default to Auto even if it asks).** (2026-12-13)
  - Why: many people using the public build are new. The 11/30 Auto was the setting of the people building this app, and a Mac already in use (overnight work included) would stall if an update switched it to Ask. Changing only new installs is the same test as for experimental features, update notices and the screen language (12/2–12/12).
  - Revisit when: first-run setup lets people pick a permission, or feedback from new users says Ask shows too many cards.
  - Source: the user's decision (12/13, make it easy to switch the default to Auto even if it asks), #1268
- **Project conversations start without the note-writing tools, and the user turns on "Allow note writing" per conversation.** (2026-12-23)
  - Why: only results a person has checked go into notes, through "Put in a note" after approving a claim. The tools are left out of the tool list instead of being refused by the permission check: the agent makes no attempt that will be blocked, and the check itself is unchanged. The switch sits in the permission menu. The dropped option was the ⋯ menu of the conversation title, where the input box would not show that it is on.
  - Revisit when: a conversation changes a note file directly without these tools even once, or work often stops to ask for the switch.
  - Source: the user, 12/23, approving the switch in the permission menu (spec 112)
