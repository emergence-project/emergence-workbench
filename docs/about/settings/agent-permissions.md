---
id: agent-permissions
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 권한과 자동화 범위, en: Permissions and automation }
goal:
  ko: 사용자는 대화의 권한 하나를 고르고, 어떤 권한에서도 늘 묻는 것과 하지 않는 것을 한 쪽에서 확인한다.
  en: The user picks one permission for a conversation and checks on one page what is always asked and never done at any permission.
summary:
  ko: 대화의 권한 · 늘 묻는 것 · 에이전트 · 자동으로 하는 일 · 앱이 정하는 값이 차례로 있는 쪽입니다. 권한은 대화의 입력란에서 자동 · 계획 먼저 · 읽기만 가운데 하나를 고릅니다. 격리가 없는 대화에서는 묻기도 고릅니다. 늘 묻는 것과 허락해도 하지 않는 것은 고정 목록입니다.
  en: A page with, in order, Permission of a conversation, Always asks, Agents, Automatic work and Values the app sets. The user picks Auto, Plan first or Read only in the conversation's input box; a conversation that is not isolated also offers Ask. Always asks and Never, even when allowed are fixed lists.
code: [apps/web/src/AgentAutoSettings.tsx, apps/web/src/AgentPermSteps.tsx, apps/web/src/AgentPermTable.tsx, apps/web/src/AgentPrefs.tsx, apps/web/src/AgentAskAutoDefault.tsx, apps/web/src/AgentStartPerm.tsx, apps/web/src/AgentLimits.tsx, packages/core/src/agent-always-ask.ts, apps/server/src/agentStartTrust.ts, apps/server/src/agentTrustNarrow.ts, apps/server/src/agentReviewers.ts, apps/server/src/agentTrustSteps.test.ts]
---
<!-- ko -->
- 이 쪽은 위에서부터 대화의 권한 · 늘 묻는 것 · 에이전트 · [자동으로 하는 일](#/about/settings/automatic-work) · 앱이 정하는 값([앱에서 맡기는 대화](#/about/agents/agent-conversations))입니다.
- **대화의 권한**은 글 한 문단입니다(12/25, 명세 138). 대화마다 입력란에서 권한 하나를 고릅니다: 「자동」 · 「계획 먼저」(Claude만) · 「읽기만」. 격리가 없는 대화에서는 「묻기」도 고릅니다. 다섯 단계의 표는 없앴습니다.
  - 저장 값은 그대로입니다(자동은 12/25–12/26에 잠깐 「맡기기」로 보였음, 계획 먼저 = 옛 「계획」, 읽기만 = 옛 「읽기 전용」). 옛 값 「편집 자동」과 격리된 대화의 「묻기」는 메뉴에 없지만, 그 값으로 도는 대화에서는 지금 값으로 메뉴 끝에 보이고 그대로 돕니다. 판정이 쓰는 값(`@rw/core` `trustSteps`)은 서버 시험(`agentTrustSteps.test.ts`)이 실제 판정과 견줍니다.
  - 읽기만은 파일 읽기와 읽기 명령을 묻지 않고, 그 밖의 명령 · 웹은 묻고, 고치지 않습니다. 묻기는 등록한 폴더 안 파일 읽기만 묻지 않습니다. 계획 먼저는 읽기만 하다가 계획을 승인할 때 고른 방법으로 갑니다. 자동은 어디서든 읽기(비밀이 든 곳 빼고) · 작업 폴더 안 고치기와 명령 · 웹을 묻지 않습니다. 맥에서 격리가 걸린 대화는 어느 권한에서도 [환경의 폴더](#/about/promises/command-sandbox) 밖을 읽지 않습니다(12/25).
  - 그 아래에 새 대화의 권한을 설명하는 [대화 기본 설정](#/about/settings/conversation-defaults) 링크와, 대화 안에서 「늘 허락」한 것은 그 대화의 「이 대화의 권한」에서 보고 뺀다는 한 줄이 있습니다.
- **늘 묻는 것**은 가장 넓은 자동에서도 한 번씩 묻는 것의 고정 목록입니다(바꾸거나 더할 수 없음): 지우기 · 밖으로 보내기 · 합치기, 앱 다시 시작 · 돈 · 계정, 비밀이 든 곳 · 작업 폴더 밖 · git 내부, 끝까지 읽지 못한 명령, 내부 네트워크 접속(격리 안 대화, 12/2).
  - OS 격리가 걸린 대화의 명령은 금지 목록 등을 빼고 묻지 않습니다.
  - 목록은 화면에 박지 않고 한 곳의 자료(`packages/core/src/agent-always-ask.ts`)에 둡니다. 같은 자료를 프로젝트 대화를 열 때의 안내문에도 붙여, 에이전트가 막힐 길로 애쓰지 않게 합니다.
  - 자료의 줄마다 종류(묻기 · 허락해도 하지 않음)가 있어, 나중에 OS 격리가 막는 것을 옆에 둘 수 있습니다.
- **허락해도 하지 않는 것**은 판정에서 옮긴 한 줄입니다. 중앙 대화(강제 푸시 · reset --hard · main 지우기 · 임시 폴더 밖 rm -rf · `workbench/` 쓰기 · 도는 앱 폴더 바꾸기)와 격리 안 대화(이 컴퓨터 접속, 12/2)에 해당합니다.
  - 다른 대화에서 강제 푸시 · reset --hard는 밖으로 보내기 · 지우기로 한 번 묻습니다.
  - 앱 고치기 대화는 푸시 · PR · 앱 서비스를 직접 하지 않고 앱이 맡습니다. 편집 자동(옛 값) · 자동이면 CI가 초록인 자기 PR을 묻지 않고 합칩니다.
- **에이전트** 절(12/1 전 권한 쪽의 「대화를 맡는 에이전트」)은 에이전트마다 한 줄이고, 누르면 자세히가 열립니다. 자세히의 계정 줄은 읽기만이고, [에이전트 계정](#/about/settings/agent-accounts)로 가는 링크가 있습니다.
  - Claude 자세히에는 시작 권한 줄이 없습니다(12/25). 새 대화의 권한은 대화 기본 설정의 「새 대화의 권한」에 있습니다.
  - 목록 아래의 **격리가 없는 대화의 권한**(12/26)은 Codex · Gemini에 따로 있던 상한을 하나로 합친 것입니다. 두 에이전트의 새 대화가 이보다 넓게 시작하지 않습니다(축마다 좁은 쪽, 계획 먼저는 Claude만이라 묻기로). 고를 것은 자동 · 묻기 · 읽기만이고, 옛 값 「편집 자동」은 골라 둔 때만 보입니다. 전에 둘이 달랐으면 더 좁은 쪽을 쓰고, 대화 기본 설정에서 한 번 알립니다. Claude 대화는 대화 기본 설정의 「새 대화의 권한」을 따릅니다.
- **자동 검토**(스위치, 자동으로 하는 일 안, 12/1 전에는 에이전트 목록 맨 아래)를 켜면, 에이전트가 파일을 고친 차례가 끝날 때마다 **검토자**로 고른 에이전트가 읽기만 하며 검토 카드를 붙입니다. 검토자는 이 컴퓨터에 깔리고 로그인한 Claude · Codex · Gemini · 더한 에이전트 가운데 여럿을 고릅니다. 일한 에이전트는 그때마다 빠집니다(12/29, 그 전에는 Claude의 대화를 Codex · Gemini만 검토). 검토 글을 넘기는 것은 늘 사용자가 직접 누릅니다.
  - 검토자를 고른 적이 없으면 에이전트마다 있던 **하는 일**(쓰기 · 검토 · 둘 다)의 옛 값을 따릅니다: Codex · Gemini 가운데 검토 · 둘 다인 것이 검토자입니다.
  - 검토할 다른 에이전트가 없으면 그 줄에 「검토할 다른 에이전트가 없어 나에게 묻습니다」가 보이고, 자동 검토가 켜져 있어도 검토 없이 끝난 차례가 여느 때처럼 사용자 차례로 남습니다.
  - 새 대화의 에이전트는 하는 일과 상관없이 깔려 있으면 고를 수 있습니다(12/1 전에는 하는 일이 검토면 흐리게 「검토만」).
  - 검토자의 검토는 늘 읽기 전용입니다.
- **자동 허용**(읽기 · 실행 · 웹 보기) 스위치 셋은 12/1에 없앴습니다. 단계 이름이 정하는 값을 씁니다.
  - 예전에 바꿔 둔 값은 단계의 기본값보다 좁은 칸만 계속 따릅니다. 더 넓게 고친 칸은 듣지 않습니다. 「기본으로」 줄은 12/26에 없앴습니다. 격리 안에서는 명령을 묻지 않아 이 값이 듣지 않습니다.
  - 직접 정한 자동 허용은 대화의 시작 권한이 그 에이전트의 권한과 같을 때만 걸립니다.
- 새 대화는 「자동」으로 시작합니다(Codex · Gemini는 「격리가 없는 대화의 권한」까지, 처음 값 묻기). 종류마다 고르던 시작 권한은 설정에서 없앴고(12/25, 명세 138), 저장된 옛 값이 더 좁으면 그 값으로 시작합니다.
  - **새 설치**(12/26부터 처음 켠 설치)에서 새 대화는 격리되어 돌면 「자동」, 아니거나 확인하지 못했으면 「묻기」로 시작합니다. 12/13–12/25에 처음 켠 설치는 그때의 값 그대로입니다: 사용자가 여는 대화(프로젝트 · 기록)는 「묻기」, 앱이 여는 대화(앱 고치기 · 피드백 처리 · 중앙의 하위 대화)는 「자동」입니다. 그 전의 설치는 「자동」 그대로입니다. 묻기로 시작하는 환경은 「묻지 않게 바꾸기」를 누를 때까지 그대로입니다.
  - 옛 값이나 새 설치의 처음 값 때문에 그 대화의 종류가 좁게 시작하면, Claude 대화의 허락 카드 아래에 **앞으로 (환경 이름)의 새 대화는 「자동」으로 시작** 단추가 있습니다. 누르면 그 환경을 「묻지 않게 바꾼 환경」으로 적고, 설정으로 가는 길을 보입니다. 옛 값은 지우지 않습니다. 그 종류가 이미 「자동」으로 시작하거나 서버 설정이 잠겨 있으면 보이지 않습니다. 그 환경에 종류마다 따로 고른 좁은 값이 있으면 단추 대신 대화 기본 설정으로 가는 링크만 보입니다. 그 설정 화면이 바뀌는 종류와 옛 값을 적어 보입니다. 지금 대화의 권한은 바꾸지 않습니다. 같은 단추 「묻지 않게 바꾸기」가 대화 기본 설정의 「새 대화의 권한」에도 있습니다.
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
- 늘 묻는 것은 화면에 박지 않고 한 곳의 자료에서 그리고, 서버 시험이 판정이 쓰는 값을 실제 판정과 견줍니다.
- 늘 묻는 것은 가장 넓은 자동에서도 묻습니다.
- 설정을 넓혀도 열린 대화는 넓어지지 않고, 좁히면 직접 고르지 않은 열린 대화도 좁아집니다.
- 예전에 바꿔 둔 자동 허용은 단계의 기본값보다 좁은 칸만 따릅니다.
- Codex · Gemini는 「격리가 없는 대화의 권한」보다 넓게 시작하지 않습니다.
- 자동 검토의 결과를 일한 에이전트에게 넘기는 것은 늘 사용자가 누르고, 검토자는 읽기만 합니다.
### 결정
- **Claude의 시작 권한 처음 값을 「자동」으로 둔다(그 전에는 편집 자동). 저장한 값은 그대로다.** (2026-11-30)
- **권한 설정을 복잡하게 커스텀하지 않고, 기존 에이전트 앱(Claude Code · Codex · Gemini CLI · Cursor)의 방식을 따라 단계 하나를 고르게 한다(사용자 결정). 자동 허용 스위치 셋을 없앤다.** (2026-12-01)
- **권한 이름을 「수동」 → 「묻기」, 「편집 자동 수락」 → 「편집 자동」으로 바꾼다(저장 값은 그대로).** (2026-12-01)
- **읽기 전용의 설명을 판정 쪽으로 맞춘다.** (2026-12-01)
  - 까닭: 입력란 설명은 「명령은 묻고」였는데 판정은 읽기 명령을 묻지 않았다.
- **자동 검토의 검토자를 Codex · Gemini 가운데 하나나 둘로 고르게 하고(그 전에는 Codex만), 하는 일은 검토자로 접는다. 새 대화는 하는 일과 상관없이 깔린 에이전트를 고를 수 있다. 검토자는 12/29부터 깔리고 로그인한 Claude · Codex · Gemini · 더한 에이전트 가운데 여럿을 고른다(명세 168).** (2026-12-01)
- **격리 안 대화는 내부 네트워크 접속을 늘 묻고, 이 컴퓨터 접속은 허락해도 하지 않는다.** (2026-12-02)
- **새 설치(공개판 v0.4.0부터 받는 사람)의 Claude 시작 권한 처음 값을 「묻기」로 두고, 허락 카드에서 한 번 눌러 「자동」으로 바꾸게 한다. 앱이 여는 대화와 옛 설치, 저장한 값은 그대로다(사용자 「묻더라도 기본설정을 자동으로 바꾸는 것을 쉽게 해줘」).** (2026-12-13)
  - 까닭: 공개판은 처음 쓰는 사람이 많다. 11/30의 「자동」은 이 앱을 만드는 사람의 설정이었고, 이미 쓰던 맥(밤사이 작업 포함)이 업데이트로 묻기로 바뀌면 일이 멈춘다. 새 설치만 바꾸는 것은 실험 기능 · 업데이트 알림 · 화면 언어(12/2–12/12)와 같은 판별이다.
  - 다시 볼 때: 처음 실행 안내에서 권한을 고르게 할 때, 또는 처음 쓰는 사람의 피드백이 묻기 카드가 너무 많다고 할 때.
  - 출처: 사용자 결정(12/13 「묻더라도 기본설정을 자동으로 바꾸는 것을 쉽게 해줘」), #1268
- **대화에서 고르는 권한을 자동 · 계획 먼저 · 읽기만 셋으로 줄이고, 격리가 없는 대화에만 묻기를 함께 보인다. 종류마다 고르던 시작 권한과 권한 단계 표는 없앤다.** (2026-12-25)
  - 까닭: 격리한 대화의 셸 명령은 어느 권한을 골라도 묻지 않아, 다섯 가운데 고르는 일이 사용자에게 남길 것이 적었다. 사용자는 에이전트가 어디를 만질 수 있는지(환경)만 정한다. 옛 값은 지우지 않는다. 저장된 값이 더 좁으면 그 환경은 전처럼 시작하고, 사용자가 「묻지 않게 바꾸기」를 누른 환경만 「자동」으로 시작한다. 옮긴 뒤 어느 대화도 전보다 넓게 시작하지 않는지는 옛 값의 조합을 모두 견주는 시험(`agent-start-move.test.ts`)이 본다. 가장 넓은 권한의 이름은 「자동」이다(12/26). Claude Code와 Codex가 같은 뜻으로 쓰는 말이고, 하루 쓴 「맡기기」는 작업 · 피드백을 넘기는 단추의 이름과 겹쳤다.
  - 다시 볼 때: 계획을 승인할 때 고르는 방법(수정 자동 · 하나씩 확인)과 카드의 「늘 편집」이 옛 값 「편집 자동」을 만들어 메뉴 끝에 보이는 것이 헷갈린다는 말이 나올 때.
  - 출처: 사용자 결정(명세 138 Q2 「셋만 남기기」, 12/25; 이름은 12/26 「일반적인 에이전트 대화에서의 권한의 말과 통일해줘」)
- **Codex · Gemini의 상한을 「격리가 없는 대화의 권한」 하나로 합치고, 둘이 다르면 좁은 쪽을 쓴다. 옛 자동 허용의 「기본으로」 줄을 없앤다.** (2026-12-26)
  - 까닭: 두 상한은 같은 뜻이었다. 옮기면서 넓어지는 대화가 없어야 한다.
  - 다시 볼 때: 두 에이전트에 다른 권한이 필요하다는 말이 나올 때.
  - 출처: 사용자 결정(명세 138의 「에이전트 설정을 줄이는 표」)
- **대화마다 켜던 「노트 쓰기 허용」을 없앤다. 「읽기만」이 아닌 프로젝트 대화는 모두 노트를 쓴다.** (2026-12-25)
  - 까닭: 새 대화마다 켜야 해서 일이 끊겼다. 사용자의 글은 수정 검토와 제안이 이미 지킨다. 12/23에는 노트 쓰기 도구를 빼고 시작해 대화마다 켜게 했다(명세 112).
  - 다시 볼 때: 에이전트가 고친 노트가 많아 수정 검토를 따라가지 못할 때.
  - 출처: 12/25 사용자 「추천대로 승인」 (명세 136 Q1)

<!-- en -->
- From the top, this page has Permission of a conversation, Always asks, Agents, [Automatic work](#/about/settings/automatic-work), and Values the app sets ([Conversations started from the app](#/about/agents/agent-conversations)).
- **Permission of a conversation** is one paragraph (12/25, spec 138). Each conversation runs at one permission picked in its input box: Auto, Plan first (Claude only) or Read only. A conversation that is not isolated also offers Ask. The table of five levels is gone.
  - Saved values are unchanged (Auto was shown as Delegate for a day, 12/25 to 12/26; Plan first is the earlier Plan, Read only the same value). The earlier value Auto edit, and Ask in an isolated conversation, are not in the menu; a conversation that runs at one of them shows it at the end of the menu as the current value and keeps running at it. A server test (`agentTrustSteps.test.ts`) compares the values the checks use (`trustSteps` in `@rw/core`) with the real checks.
  - Read only runs file reads and read commands without asking, asks for other commands and the web, and never edits. Ask runs only file reads in registered folders without asking. Plan first only reads until the plan is approved, then continues the way picked when approving. Auto reads anywhere (except places with secrets) and runs changes and commands inside the work folder and the web without asking. On a Mac, a conversation inside the isolation never reads outside [its environment's folders](#/about/promises/command-sandbox), whatever the permission (12/25).
  - Under it are a link to [Conversation defaults](#/about/settings/conversation-defaults), which explains the permission of new conversations, and a line saying that what the user allowed with "Always" inside a conversation is shown and removed in its "Permissions here".
- **Always asks** is a fixed list of what is asked once each time even at Auto (it cannot be changed or extended): deleting, sending outside, merging; restarting the app, money and accounts; places with secrets, outside the work folder, git internals; commands the app could not read through; the local network (sandboxed conversations, 12/2).
  - Commands in a conversation inside the OS sandbox run without asking, apart from a fixed deny list and a few other cases.
  - The list lives in one place (`packages/core/src/agent-always-ask.ts`), not in the page. The same data goes into the brief when a project conversation opens, so the agent does not spend effort on a way that will be asked or blocked.
  - Each row has a kind (asks, never even when allowed), so what the OS sandbox blocks can sit beside it later.
- **Never, even when allowed** is one line taken from the checks. It applies to the central conversation (force push, reset --hard, deleting main, rm -rf outside temp folders, writing under `workbench/`, changing the running app's folder) and sandboxed conversations (connecting to this computer, 12/2).
  - In other conversations force push and reset --hard ask once, as sending outside and deleting.
  - App conversations do not push, open PRs or touch the app service by hand: the app does it. In Auto edit (an earlier value) and Auto it merges its own pull request without asking once CI is green.
- The **Agents** section (before 12/1 the Permissions page's "Agents for conversations") has one row per agent; pressing a row opens its details. The account row in the details is read only and links to [Agent accounts](#/about/settings/agent-accounts).
  - Claude's details have no Starting permission row (12/25). The permission of new conversations is under "Permission of new conversations" in Conversation defaults.
  - Under the list, **Permission without isolation** (12/26) replaces the separate limits of Codex and Gemini. New conversations of both never start wider than this (the narrower on each axis; Plan first is Claude-only, so Ask). The choices are Auto, Ask and Read only; the earlier value Auto edit shows only when it is the saved value. If the two limits differed before, the narrower one is used and Conversation defaults says so once. Claude conversations follow "Permission of new conversations" in Conversation defaults.
- With **Automatic review** on (a switch under Automatic work; before 12/1 at the bottom of the agent list), each time a turn that edited files ends, the agents picked as **Reviewers** read it without editing and add a review card. Any of Claude, Codex, Gemini and added agents that are installed and signed in on this computer can be picked. The agent that did the work is left out each time (12/29; before, only Codex and Gemini reviewed, and only Claude's conversations). The user always passes the review on themselves.
  - Until reviewers are picked, the old per-agent **Role** (Write, Review, Both) applies: those of Codex and Gemini set to Review or Both are the reviewers.
  - With no other agent to review, the row says "No other agent to review, so it asks me", and even with Automatic review on, a turn that ended without review is left as the user's turn as usual.
  - A new conversation can pick any installed agent whatever its role (before 12/1 an agent set to Review was greyed out as "Review only").
  - A reviewer's review is always read only.
- The three **Allow without asking** switches (Read, Run, Web) were removed on 12/1. The level's own values apply.
  - A value changed earlier keeps applying only where it is narrower than the level's default. A wider one no longer applies. The "Use default" row was removed on 12/26. Commands inside isolation do not ask, so this value has no effect there.
  - A custom Allow without asking applies only when a conversation's starting permission equals that agent's.
- New conversations start at Auto (Codex and Gemini up to "Permission without isolation", Ask out of the box). The starting permission per conversation kind is gone from Settings (12/25, spec 138); when an earlier saved value is narrower, conversations start at that value.
  - On a **new install** (first opened on 12/26 or later), a new conversation starts at Auto when it runs isolated, and at Ask when it does not or when isolation is not confirmed. An install first opened from 12/13 to 12/25 keeps its values: conversations the user opens (projects, records) start at Ask, and conversations the app opens (app fixes, feedback, Central's sub-conversations) at Auto. Earlier installs stay at Auto. An environment that starts at Ask stays so until the user presses "Stop asking".
  - When the kind of a conversation starts narrower because of an earlier value or the first value of a new install, a permission card in a Claude conversation has a button **Start new (environment) conversations at Auto from now on**. It records that environment as one where the user stopped the asking and shows a link to the settings. Earlier values are not erased. It is hidden when that kind already starts at Auto or the server's settings are locked. When the environment has a narrower value chosen for one kind, the card shows only a link to Conversation defaults in place of the button. That page names the kinds that change and their earlier values. It does not change the current conversation's permission. The same button, "Stop asking", is under "Permission of new conversations" in Conversation defaults.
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
- Always asks is not written into the page; it is drawn from one source, and a server test compares the values the checks use with the real checks.
- Always asks still asks at the widest permission, Auto.
- Widening the setting does not widen open conversations; narrowing it also narrows open conversations whose permission was not picked in them.
- An Allow without asking value changed earlier keeps applying only where it is narrower than the level's default.
- Codex and Gemini never start wider than "Permission without isolation".
- The user always passes an automatic review to Claude themselves, and reviewers only read.
### Decisions
- **Claude's starting permission is Auto out of the box (Auto edit before). Saved values stay as they are.** (2026-11-30)
- **Permissions are not customized in detail; following existing agent apps (Claude Code, Codex, Gemini CLI, Cursor), the user picks one level (user decision). The three Allow without asking switches are removed.** (2026-12-01)
- **The levels are renamed from Manual to Ask and from Auto-accept edits to Auto edit (saved values unchanged).** (2026-12-01)
- **The description of Read only follows the checks.** (2026-12-01)
  - Why: the input-box hint said "commands ask first", but the checks never asked for read commands.
- **Automatic review's reviewer is one or both of Codex and Gemini (Codex only before), and Role folds into Reviewer. A new conversation can pick any installed agent whatever its role. Since 12/29 the reviewers are any number of the installed and signed-in agents: Claude, Codex, Gemini and added ones (spec 168).** (2026-12-01)
- **Sandboxed conversations always ask before connecting to the local network, and never connect to this computer even when allowed.** (2026-12-02)
- **A new install (people who get the public build v0.4.0 onward) starts Claude at Ask, and one press on a permission card switches it to Auto. Conversations the app opens, old installs and saved values stay as they are (the user: make it easy to switch the default to Auto even if it asks).** (2026-12-13)
  - Why: many people using the public build are new. The 11/30 Auto was the setting of the people building this app, and a Mac already in use (overnight work included) would stall if an update switched it to Ask. Changing only new installs is the same test as for experimental features, update notices and the screen language (12/2–12/12).
  - Revisit when: first-run setup lets people pick a permission, or feedback from new users says Ask shows too many cards.
  - Source: the user's decision (12/13, make it easy to switch the default to Auto even if it asks), #1268
- **The permissions picked in a conversation are cut to three, Auto, Plan first and Read only, and Ask shows only in a conversation that is not isolated. The starting permission per conversation kind and the table of permission levels are removed.** (2026-12-25)
  - Why: shell commands in an isolated conversation run without asking at any permission, so picking one of five left the user little to decide. The user only sets where an agent may work (the environment). Earlier values are not erased. When a saved value is narrower, that environment starts as before, and only an environment where the user pressed "Stop asking" starts at Auto. A test that compares every combination of earlier values (`agent-start-move.test.ts`) checks that no conversation starts wider than before. The widest one is named Auto (12/26): Claude Code and Codex use the word for the same thing, and the name used for one day (Delegate) was also the name of buttons that hand over a task or feedback.
  - Revisit when: people find it confusing that the way picked when approving a plan (auto-edit or confirm one by one) and "Always for edits" on a card produce the earlier value Auto edit, shown at the end of the menu.
  - Source: the user's decision (spec 138 Q2, keep three; 12/25; the name: 12/26, use the word agent conversations usually use)
- **The limits of Codex and Gemini become one, "Permission without isolation"; when they differ, the narrower one is used. The "Use default" row of the earlier Allow without asking is removed.** (2026-12-26)
  - Why: the two limits meant the same thing. No conversation may get wider by the move.
  - Revisit when: someone needs different permissions for the two agents.
  - Source: the user's decision (the table of settings to cut in spec 138)
- **The per-conversation "Allow note writing" switch is gone. Every project conversation that is not Read only writes notes.** (2026-12-25)
  - Why: turning it on in every new conversation interrupted the work, and edit review and suggestions already protect the user's text. From 12/23, conversations started without the note-writing tools and the user turned them on one by one (spec 112).
  - Revisit when: agents change so many notes that edit review cannot keep up.
  - Source: the user, 12/25, "approved as recommended" (spec 136 Q1)
