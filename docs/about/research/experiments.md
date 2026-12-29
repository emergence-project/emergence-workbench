---
id: experiments
card: feature
tier: core
status: active
definition: layout/settings
component: 앱이 고쳐지는 길
figure: ExperimentsTable
title: { ko: 실험과 판정, en: Experiments and verdicts }
goal:
  ko: 사용자는 앱의 실험마다 왜 두는지와 다시 볼 날을 보고, 그날이 되면 유지 · 보류 · 되돌림을 정한다.
  en: For each experiment in the app the user sees why it exists and its review date, and on that date decides to keep, hold or revert it.
summary:
  ko: 앱의 실험마다 왜 두는지 · 무엇으로 효과를 잴지 · 다시 볼 날을 적고, 그날이 되면 알림 종이 알려 사용자가 유지 · 보류 · 되돌림을 정합니다. 화면 · 서버 곳곳에 걸린 실험은 울타리로 가진 파일과 이음매를 적어 새 자리에서 부르지 못하게 합니다.
  en: Each experiment in the app records why it exists, how its effect is gauged and a review date; on that date the bell tells the user and they decide to keep, hold or revert it. An experiment wired into screens and the server lists its files and seams as a fence, so nothing new calls it.
code:
  - apps/server/src/ruleRegistry.ts
  - apps/web/src/ResearchTables.tsx
  - apps/server/src/agentRules.ts
  - apps/web/src/api/rules.ts
---
<!-- ko -->
- 실험마다 왜 두는지 · 무엇으로 효과를 잴지 · 다시 볼 날을 적습니다. 다시 볼 날이 되면 앱이 알리고, 사용자가 유지 · 보류 · 되돌림을 정합니다(11/27).
- 다시 볼 날(12/1): 그날이 된 줄(지켜보는 실험과, 결정을 기다리는 실험 · 규칙)은 알림 종의 새 소식에 한 줄로 뜹니다. 누르면 이 표의 그 줄이 펼쳐집니다.
  - 이 소식은 주황 수에 들지 않고 배너도 없으며, 다른 소식처럼 읽으면 빠집니다.
  - 지켜보는 실험 줄에서는 「그대로 두기」 · 「나중에 다시」(2주 뒤에 다시 알림)를 고르고, 그만두는 것은 에이전트에게 말로 정합니다(11/29). 답하면 그날의 알림은 다시 뜨지 않고, 에이전트가 다음 규칙 점검에서 다시 볼 날을 옮깁니다.
  - 내려받은 앱(목록 없음)과 답을 적을 피드백 폴더가 없는 앱에서는 알리지 않습니다.
- 판정은 지켜봄(쓰면서 재는 중) · 유지 · 보류(사용자가 멈춤, 알리지 않음) · 되돌림 · 결정 필요입니다. 결정 필요이고 답이 없는 줄만 주황이며 알림 「답할 것」에도 뜹니다. 답은 알림이 아니라 이 표에서 합니다.
- 울타리: 화면 · 서버 곳곳에 걸린 실험(지금은 흐름 · 소개 건네기 · 에이전트 제안)은 그 기능이 가진 파일과, 그 파일을 불러도 되는 바깥 자리(이음매)를 목록에 적습니다. 검사(`pnpm test`)가 새 자리에서 부르는 것을 막아, 끄거나 지울 때 고칠 곳이 늘 그 목록과 같습니다.
  - 이 검사는 날짜를 보지 않습니다. 다시 볼 날이 지나도 PR을 막지 않고, 실험 단계는 설정 › 확장 기능의 태그(실험 · 베타)로만 보이며, 남길지는 사용자가 말로 정합니다(11/29).
  - 실험이 아닌 기본 확장도 끌 수 있게 가를 때는 같은 울타리를 둡니다. 지금은 피드백이고, 그 줄은 에이전트 규칙 표에 있습니다(11/30).
- 되돌린 실험은 지우지 않고 「되돌리거나 없앤 것」에 이유와 함께 접어 둡니다. 같은 시도를 다시 할 때 근거가 됩니다.
- 목록의 정본은 앱 저장소의 `docs/rules/registry.json` 하나이고(에이전트 규칙과 같은 파일, 갈래 `experiment`), 더하거나 바꾸는 일은 PR로 합니다. 줄마다 영어 글(`en`)도 함께 적어, 영어 화면에서는 이 표 · 알림 종 · 홈 달력이 그 글을 보입니다(12/2). 기능의 설명은 그 기능의 절에 있습니다.
### 목적
- 해 보고 좋으면 남기고, 별로면 기록을 남기고 되돌릴 수 있게 실험을 한 목록으로 관리합니다.
### 의도
- 실험마다 다시 볼 날을 두어 사용자가 잊지 않고 판단하고, 울타리로 실험이 본체에 퍼지지 않게 합니다.
### 종결 조건
- 사용자는 실험 목록을 실제 연구에 쓴다.
- 사용자는 다시 볼 날이 된 실험의 알림을 받고 그 줄에서 판정한다.
- 사용자는 되돌린 실험과 그 이유를 표에서 다시 찾는다.
### 범위 밖
- 다시 볼 날이 지났다고 PR을 막는 것. 11/29에 뺐습니다.
### 중단 조건
- 사용자가 앱에 실험을 더 두지 않기로 할 때.
### 지킬 것
- 되돌린 실험은 지우지 않고 이유와 함께 남깁니다.
- 울타리 검사는 새 자리에서 실험의 파일을 부르는 것만 막고, 날짜를 보지 않습니다.
- 실험을 남길지 없앨지는 사용자가 정합니다.
### 결정
- **해 보고 좋으면 유지, 별로면 기록을 남기고 되돌린다. 사용자 결정.** (2026-11-27)
  - 출처: #763
- **실험 기능 울타리: 흐름이 걸린 자리를 목록에 적고 새 자리에서 부르면 검사가 막는다.** (2026-11-27)
  - 출처: #767
- **울타리 검사가 다시 볼 날이 지났다고 PR을 막지 않는다. 사용자 결정 「실험 단계는 태그만」.** (2026-11-29)
  - 출처: #797
- **피드백이 가진 파일과 부르는 곳을 규칙 목록에 적어 같은 울타리를 둔다.** (2026-11-30)
  - 출처: #816
- **「연구 중인 기능과 실험」 쪽을 「실험」으로 바꾸고, 다시 볼 날이 된 실험은 알림 종 새 소식에 한 줄로 알린다.** (2026-12-01)
  - 까닭: 연구 작업대에서 「연구」가 겹치고, 해 보고 안 좋으면 되돌릴 것들이다.
  - 출처: #894
- **실험과 판정은 확장이 아니라 앱이 고쳐지는 길에 속하는 본체 기능으로 둔다(12/7 바꿀 때 에이전트 판단, 확인 필요).** (2026-12-07)

<!-- en -->
- Each experiment records why it exists, how its effect is gauged, and a review date. On the review date the app tells the user, and they decide to keep, hold or revert it (11/27).
- Review dates (12/1): a row whose date has come (an experiment being watched, or an experiment or rule waiting for a decision) gets one line under New in the bell. Clicking it opens that row in this table.
  - This news is not counted in the orange number and shows no banner; like other news it leaves once read.
  - On a watched experiment's row the user picks "Leave as is" or "Later" (reminds the user again in two weeks); stopping it is decided by telling an agent (11/29). Once the user answers, that date's line does not come back, and an agent moves the review date at the next rules review.
  - Nothing is shown in a downloaded app (no list) or when there is no feedback folder to save answers in.
- Verdicts are Watching (being measured in use), Keep, On hold (the user paused it; no reminders), Reverted and Needs decision. Only an unanswered Needs decision row is orange, and it also shows under To answer in the bell. The user answers in this table, not in the bell.
- Fence: an experiment wired into screens and the server (for now Flow, handing agents the About pages, and agent proposals) lists the files it owns and the outside places allowed to call them (seams). A check (`pnpm test`) blocks calls from any new place, so the places to change when turning it off or removing it always match that list.
  - The check does not look at dates. A passed review date blocks no pull request, an experimental stage shows only as a tag in Settings › Extensions (Experiment or Beta), and the user decides in words whether to keep it (11/29).
  - A default extension that is not an experiment gets the same fence when it is being made switchable. For now that is Feedback, whose row is in the agent rules table (11/30).
- A reverted experiment is not deleted: it stays folded under "Reverted or removed" with its reason, as grounds if the same idea comes back.
- The single source of the list is `docs/rules/registry.json` in the app repository (the same file as the agent rules, kind `experiment`), and additions and changes go through a pull request. Each row also carries English text (`en`), which this table, the notice bell and the Home calendar show in English (12/2). Each feature is described in its own section.
### Purpose
- Manage experiments in one list, so the user keeps what helps and reverts what does not, with a record.
### Intent
- Each experiment has a review date so the user does not forget to judge it, and the fence keeps an experiment from spreading into the core.
### Done when
- The user actually uses the experiments list in their research.
- The user gets the notice for an experiment whose review date came and judges it on its row.
- The user finds a reverted experiment and its reason again in the table.
### Out of scope
- Blocking pull requests because a review date passed. It was removed on 11/29.
### Stop when
- The user decides to keep no more experiments in the app.
### Keep
- A reverted experiment is not deleted; it stays with its reason.
- The fence check only blocks new places that call an experiment's files, and does not look at dates.
- The user decides whether to keep or drop an experiment.
### Decisions
- **Try it; keep it if it helps, otherwise write down why and revert it. The user's decision.** (2026-11-27)
  - Source: #763
- **Experiment fence: list the places where Flow is wired in, and the check blocks calls from a new place.** (2026-11-27)
  - Source: #767
- **The fence check no longer blocks a pull request because a review date passed. The user's decision "an experimental stage is only a tag".** (2026-11-29)
  - Source: #797
- **List the files Feedback owns and the places that call them in the rules, with the same fence.** (2026-11-30)
  - Source: #816
- **Rename the page "Features under research" to "Experiments", and announce an experiment whose review date came with one line under New in the bell.** (2026-12-01)
  - Why: "research" repeats the workbench's own name, and these are things to revert if they do not work.
  - Source: #894
- **Experiments and verdicts is a core feature under How the app gets fixed, not an extension (agent's call when converting on 12/7, needs the user's check).** (2026-12-07)
