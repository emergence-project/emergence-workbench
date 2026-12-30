---
id: auto-compact
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 자동 압축과 컨텍스트 아끼기, en: Auto-compact and saving context }
goal:
  ko: 사용자는 긴 대화를 이어 가도 차례마다 드는 값이 커지지 않고, 압축한 뒤에도 에이전트가 자신의 지시와 결정을 잃지 않는 것을 본다.
  en: The user keeps a long conversation going without each turn growing more costly, and the agent keeps their instructions and decisions after compaction.
summary:
  ko: Claude Code는 컨텍스트가 모델 창의 정한 %(중앙 15% · 그 밖 40%)만큼 차면 앞 내용을 압축해 이어 가고, 압축한 뒤에는 첫 지시와 그 뒤의 지시 · 결정을 원문으로 다시 붙입니다. 짧은 물음은 /곁으로 하위 모델에 묻고, 찾기는 작은 모델의 하위 에이전트가 맡습니다.
  en: In Claude Code, when the context fills a set % of the model window (15% for Central, 40% for others), earlier turns are compacted and the conversation goes on, and after compaction the first instruction and later instructions and decisions are attached again word for word. Short questions go to a smaller model with /곁, and searching goes to a sub-agent on a small model.
code:
  - apps/server/src/agentCompact.ts
  - apps/server/src/agentContextUsage.ts
  - apps/server/src/agentAnchor.ts
---
<!-- ko -->
- Codex는 압축 시점을 직접 정합니다. 앱은 [이 대화](#/about/agents/this-conversation)에 완료 횟수를 표시합니다. 아래의 압축 기준과 지시 원문을 다시 붙이는 동작은 Claude Code에 적용됩니다.
- 컨텍스트가 모델 창의 정한 %만큼 차면 앞 내용을 압축해 이어 가고, 대화에 「앞 내용을 압축해 이어 갑니다 · 컨텍스트 40만 → 1만」 줄이 남습니다. 압축한 뒤에는 첫 지시와 그 뒤의 지시 · 결정을 원문으로 다시 붙입니다(12/1, 중앙은 빼고).
- **압축 창**: 차례 끝 줄 「컨텍스트 87k / 433k」는 지금 들고 있는 크기와 압축 창(자동 압축이 시작되는 양 + Claude Code가 남겨 두는 버퍼 약 3.3만, 12/2. 그 전에는 요약하는 선)입니다. 이번 차례에 처리한 토큰 합(요청마다 앞 내용을 다시 읽은 몫까지 더해 수십만이 되기도 함)은 가리키면 보입니다. 「이 대화」 패널의 막대도 같은 압축 창으로 잽니다([이 대화 패널](#/about/agents/this-conversation)).
- **자동 압축 기준**(12/2 사용자 결정 「대화 종류별로, 퍼센트로」): 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값의 「자동 압축 기준」은 중앙 대화와 그 밖의 대화(프로젝트 · 하위 대화 · 앱 고치기 · 피드백 처리 등 중앙이 아닌 모든 대화) 두 줄이고, 모델 컨텍스트 창 전체의 %를 10 · 15 · 20 · 30 · 40 · 50% 가운데 고릅니다. 줄 설명에 지금 모델이면 몇 토큰에서 압축하는지 적습니다.
  - 처음 값은 중앙 15% · 그 밖 40%입니다(지금 모델은 창이 100만이라 15만 · 40만 토큰. 그 밖은 12/2에 30%였고 12/27에 사용자가 40%로 바꿈). 잰 값이 아니라 판단입니다: 중앙은 일이 자주 바뀌어 일찍 줄이고, 한 가지 일을 길게 하는 대화는 앞 맥락을 오래 둡니다. 높일수록 한 차례가 비쌉니다. 처음 값이 바뀌어도 직접 고른 값은 그대로입니다.
  - Claude Code 문서는 창이 100만인 지금 모델에 자동 압축 창 40만(약 36.7만 토큰에서 압축)인 `auto`를 권합니다([문서](https://code.claude.com/docs/en/model-config), 12/27 확인). 앱의 40%는 40만 토큰에서 압축하므로 그보다 조금 늦습니다.
  - 앱은 「% × 모델 창」에 Claude Code가 남기는 응답 몫(약 3.3만)을 더해 Claude Code의 자동 압축 창(`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, 10만 아래로는 내리지 않음)으로 넘겨 그 %에서 압축하게 합니다. 모델 창은 첫 차례 전에는 100만으로 보고, 그 뒤에는 차례 결과의 창입니다. Claude Code의 % 변수(`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`)는 창 전체가 아니라 응답 몫을 뺀 창의 %이고 기본 선보다 올리지 못해 쓰지 않습니다.
  - 12/2 첫 판에는 모든 대화가 한 토큰 창(처음 값 20만 = 약 16.7만에서 요약)이었습니다. 그 값을 직접 고른 맥은 요약하던 자리에 가장 가까운 %로 두 줄 모두 옮깁니다(같은 거리면 높은 쪽. 15만 → 10%, 20만 → 15%, 30만 → 30%). 고르지 않은 맥은 새 처음 값입니다. 바꾼 값은 다음 차례부터 먹고, 서버와 맞춘 맥이면 서버의 값입니다.
- **곁 질문**: 「$6.29는 뭐야?」 같은 짧은 질문은 `/곁 질문`으로 하면 하던 일을 멈추지 않고, 작은 모델이 이 대화의 요약만 보고 따로 답합니다. 그 답은 에이전트의 컨텍스트에 들지 않습니다.
- **찾기는 하위 에이전트가**: 여러 파일을 찾거나 큰 파일을 읽는 일은 작은 모델(Haiku)의 하위 에이전트가 맡아 찾은 것만 돌려주므로, 대화의 컨텍스트가 덜 커집니다.
### 목적
- 긴 대화가 차례마다 앞 내용 전체를 다시 읽어 드는 값을 줄입니다.
### 의도
- 대화 종류마다 알맞은 때에 압축하고, 압축해도 사용자의 지시와 결정은 원문으로 남깁니다. 기준은 대화마다가 아니라 설정 한 곳에서 정합니다.
### 종결 조건
- 사용자는 자동 압축을 실제 연구에 쓴다.
- 사용자는 압축한 뒤에도 에이전트가 첫 지시와 결정을 지키는 것을 본다.
- 사용자는 설정 한 곳에서 대화 종류별 압축 기준을 고른다.
### 범위 밖
- 대화마다 압축 기준을 바꾸는 것(12/2 결정: 기준은 설정에서만 바꾸고 「이 대화」 패널에서는 보기만 한다).
### 중단 조건
- 사용자가 압축 없이 긴 대화를 그대로 두는 편이 낫다고 판단할 때.
### 지킬 것
- 압축한 뒤 첫 지시와 그 뒤의 지시 · 결정을 원문으로 다시 붙입니다(중앙은 빼고).
- 자동 압축 창을 10만 토큰 아래로 내리지 않습니다.
- 곁 질문의 답은 에이전트의 컨텍스트에 넣지 않습니다.
### 결정
- **요약을 일찍 하고, 컨텍스트는 요약하는 선을 기준으로 보인다.** (2026-11-24)
  - 까닭: 에이전트 맥락을 아끼려고.
  - 출처: #669
- **자동 요약 뒤 첫 지시와 그 뒤의 지시 · 결정을 원문으로 다시 붙인다.** (2026-12-01)
  - 출처: #895
- **설정 › 권한과 자동화 범위에서 자동 압축 기준을 고른다.** (2026-12-02)
  - 출처: #946
- **자동 압축 기준을 중앙 대화와 그 밖의 대화 둘로, 모델 창의 퍼센트로 정한다.** (2026-12-02)
  - 출처: #981, 사용자 결정, 시안 i-pct
- **컨텍스트는 쓴 양 / 압축 창으로 보이고, 말은 「요약」 대신 「압축」으로 한다.** (2026-12-02)
  - 출처: #984
- **「그 밖의 대화」의 처음 값을 30%에서 40%로 바꾸고, 고를 수 있는 값에 40%를 더한다.** (2026-12-27)
  - 까닭: Claude Code가 권하는 자동 압축 창 40만 토큰에 가깝게 두려고.
  - 다시 볼 때: Claude Code가 권하는 창이 바뀌거나, 앱이 이 값을 정하고 설정을 없앨 때(명세 138).
  - 출처: 사용자 결정 「40%로 하자」. 12/2의 처음 값(중앙 15% · 그 밖 30%)을 바꾼 것이고, 중앙 15%는 그대로 둔다.

<!-- en -->
- Codex chooses when to compact. The app shows completed compactions in [This conversation](#/about/agents/this-conversation). The thresholds and automatic instruction reattachment below apply to Claude Code.
- When the context fills a set % of the model window, earlier turns are compacted and the conversation goes on, leaving the line "Compacting earlier turns and continuing · context 400k → 10k". After compaction the first instruction and later instructions and decisions are attached again word for word (12/1; not Central).
- **Compaction window**: the turn-end line "Context 87k / 433k" shows the size held now and the compaction window (where auto-compact starts plus the buffer of about 33k that Claude Code keeps, 12/2; before, the line where summarizing started). The total tokens handled in this turn (which can reach hundreds of thousands, as each request rereads earlier turns) shows on hover. The bar in the This conversation panel uses the same compaction window ([This conversation panel](#/about/agents/this-conversation)).
- **Auto-compact at** (12/2 user decision "per conversation kind, as a percentage"): "Auto-compact at" in Settings › Agents › Permissions and automation › Values the app sets has two rows, Central and other conversations (projects, sub-conversations, app fixes, feedback handling and every conversation that is not Central), and each picks a % of the whole model context window from 10, 15, 20, 30, 40 and 50%. Each row says at how many tokens the current model compacts.
  - The defaults are 15% for Central and 40% for others (150k and 400k tokens with today's 1M window; others was 30% from 12/2 until the user changed it to 40% on 12/27). They are a judgment, not a measurement: Central changes tasks often and trims early, while a conversation on one long task keeps its earlier context longer. A higher value makes each turn cost more. A value the user picked stays when a default changes.
  - For current models with a 1M window, the Claude Code docs recommend `auto`, a 400k auto-compact window that compacts at about 367k tokens ([docs](https://code.claude.com/docs/en/model-config), checked 12/27). The app's 40% compacts at 400k tokens, slightly later.
  - The app adds Claude Code's reserved answer share (about 33k) to "% × model window" and passes it as Claude Code's auto-compact window (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, never below 100k) so compaction starts at that %. The model window counts as 1M before the first turn and is the window the turn reports after that. Claude Code's % variable (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`) is a % of the window minus the answer share, not of the whole window, and cannot go above the default line, so it is not used.
  - The first version on 12/2 had one token window for every conversation (default 200k, summarizing at about 167k). A Mac where that value was picked moves both rows to the % closest to where it summarized (the higher on a tie: 150k → 10%, 200k → 15%, 300k → 30%). A Mac that never picked gets the new defaults. A changed value applies from the next turn, and on a Mac synced with a server it is the server's value.
- **Side questions**: a short question like "what is $6.29?" asked with `/곁 question` does not stop the work; a small model answers it separately from this conversation's summary alone. The answer does not enter the agent's context.
- **Sub-agents search**: searching many files or reading a large file goes to a sub-agent on a small model (Haiku) that returns only what it found, so the conversation's context grows less.
### Purpose
- Cut the cost of a long conversation rereading everything before it on every turn.
### Intent
- Compact at the right time for each kind of conversation, and keep the user's instructions and decisions word for word after compacting. The threshold is set in one place in Settings, not per conversation.
### Done when
- The user actually uses auto-compact in their research.
- The user sees the agent keep the first instruction and their decisions after compaction.
- The user sets the compaction threshold per kind of conversation in one place in Settings.
### Out of scope
- Changing the threshold per conversation (12/2 decision: it is changed only in Settings and only shown in the This conversation panel).
### Stop when
- The user decides it is better to leave long conversations uncompacted.
### Keep
- After compaction the first instruction and later instructions and decisions are attached again word for word (not Central).
- The auto-compact window never goes below 100k tokens.
- The answer to a side question never enters the agent's context.
### Decisions
- **Summarize earlier and show the context against the line where summarizing starts.** (2026-11-24)
  - Why: to save the agent's context.
  - Source: #669
- **After automatic summarizing, the first instruction and later instructions and decisions are attached again word for word.** (2026-12-01)
  - Source: #895
- **The auto-compact threshold is chosen in Settings › Permissions and automation.** (2026-12-02)
  - Source: #946
- **The threshold has two rows, Central and other conversations, as a % of the model window.** (2026-12-02)
  - Source: #981, user decision, mockup i-pct
- **The context shows as used / compaction window, and the wording is "compact" instead of "summarize".** (2026-12-02)
  - Source: #984
- **The default for other conversations goes from 30% to 40%, and 40% joins the values to pick from.** (2026-12-27)
  - Why: to stay close to the 400k auto-compact window that Claude Code recommends.
  - Revisit when: the window Claude Code recommends changes, or the app sets this value itself and the setting goes away (spec 138).
  - Source: user decision "let's go with 40%". It changes the 12/2 defaults (Central 15%, others 30%); Central stays at 15%.
