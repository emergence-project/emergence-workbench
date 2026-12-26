---
id: run-queue
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 동시에 도는 대화와 대기, en: Conversations running at once and the queue }
goal:
  ko: 사용자는 대화를 몇 개든 맡기고, 컴퓨터가 감당할 만큼만 함께 돌고 나머지는 차례대로 저절로 시작하는 것을 본다.
  en: The user hands off any number of conversations and sees only as many run at once as the computer can handle, with the rest starting by themselves in turn.
summary:
  ko: 함께 도는 대화 수는 이 컴퓨터의 크기와 남은 메모리로 정하고, 넘는 대화는 「대기」로 줄을 섰다가 자리가 나면 저절로 시작합니다. 중앙과 중앙이 급히 연 앱 고치기는 줄을 서지 않습니다.
  en: How many conversations run at once is set by this computer's size and free memory; the rest wait in the queue and start by themselves when room frees. Central and the urgent app fix it opens do not queue.
code:
  - apps/server/src/agentChatsBase.ts
  - apps/server/src/agentChatsStored.ts
  - apps/server/src/agentChatsRun.ts
  - apps/server/src/appMemory.ts
  - apps/server/src/threadShare.ts
---
<!-- ko -->
- 동시에 도는 대화 수는 이 컴퓨터의 크기와 남은 메모리로 정합니다(11/19): 메모리 5GB · 코어 2개마다 하나까지(16GB 맥북 3 · 32GB 맥미니 6 · 큰 맥 스튜디오 8)이고, 3개를 넘으면 메모리가 넉넉할 때만 더 엽니다.
- 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값의 「동시 실행 수」는 처음 값 「자동 (지금 N)」이 이 상한이고, 낮추기만 됩니다(12/2).
- 상한을 넘는 대화는 「대기」로 순서대로 기다리다, 메모리가 풀리거나 하나가 끝나면 저절로 시작합니다.
- 중앙 대화와 그것이 급히 연 앱 고치기는 줄을 서지 않고 그 수에도 들지 않습니다(11/19). 중앙이 여는 앱 고치기의 자리는 [중앙 대화](#/about/agents/central-conversation)에 있습니다.
- 대화의 셸은 계산 스레드 수의 처음 값(`OMP_NUM_THREADS` · `VECLIB_MAXIMUM_THREADS`)을 받습니다(12/23). 값은 코어 수를 동시 실행 수로 나눈 것입니다(18코어 · 8개면 2). 사용자가 이 컴퓨터의 환경에 정한 값이 있으면 그 값을 둡니다. 에이전트는 코어가 비었을 때 명령마다 올릴 수 있습니다. 이 값을 읽지 않는 계산(multiprocessing · Julia 스레드 · JAX)은 나뉘지 않습니다.
- 대화가 돌리는 이 앱의 시험도 일꾼 수를 나눕니다(12/26). 셸이 같은 몫을 `RW_TEST_SHARE`로 받고, 시험은 시작할 때 CPU를 재서 몫과 쉬는 코어의 절반 가운데 큰 쪽만큼 일꾼을 띄웁니다(`scripts/test-workers.ts`). CI와 사용자가 터미널에서 직접 돌리는 시험은 그대로입니다.
- 피드백 대화 하나는 피드백 하나를 맡습니다(12/2). 설정 › 고급 › 여러 기기로 쓰기에서 서버 컴퓨터를 정했으면 피드백 대화는 서버에서만 열리고, 다른 컴퓨터에서 맡긴 것도 서버로 넘어갑니다(11/20).
### 목적
- 대화를 많이 맡겨도 컴퓨터가 느려지거나 멈추지 않게 합니다.
### 의도
- 고정된 수가 아니라 그 컴퓨터의 크기와 남은 메모리만큼 돌리고, 넘는 일은 버리지 않고 줄을 세워 저절로 시작합니다.
### 종결 조건
- 사용자는 대화 대기를 실제 연구에 쓴다.
- 사용자는 대화를 여럿 맡겨도 컴퓨터가 느려지지 않는 것을 본다.
- 사용자는 줄 선 대화가 자리가 나면 손대지 않아도 시작하는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 줄을 세우지 않고 모든 대화를 바로 돌리는 편이 낫다고 판단할 때.
### 지킬 것
- 「동시 실행 수」 설정은 상한을 낮추기만 합니다. 컴퓨터 크기로 정한 상한을 넘지 않습니다.
- 중앙은 줄을 서지 않습니다. 줄 선 대화는 받은 지시를 잃지 않습니다.
### 결정
- **중앙 대화는 줄을 서지 않고, 급한 앱 고치기는 한 자리를 따로 갖는다.** (2026-11-19)
  - 출처: #488
- **고정 3개 상한을 없애고, 컴퓨터 크기와 남은 메모리만큼 동시에 돌린다.** (2026-11-20)
  - 출처: #491
- **설정 › 권한과 자동화 범위에서 동시 실행 수를 고른다.** (2026-12-02)
  - 출처: #946

<!-- en -->
- How many conversations run at once is set by this computer's size and free memory (11/19): one per 5 GB of memory and 2 cores (3 on a 16 GB MacBook, 6 on a 32 GB Mac mini, 8 on a large Mac Studio), and above 3 more open only while memory is plentiful.
- "Conversations at once" in Settings › Agents › Permissions and automation › Values the app sets starts at "Auto (now N)", which is this limit, and can only be lowered (12/2).
- Conversations over the limit wait in order as "Queued" and start by themselves when memory frees or one ends.
- The central conversation and the urgent app fix it opens never queue and do not count toward the number (11/19). The room for app fixes Central opens is in [Central conversation](#/about/agents/central-conversation).
- A conversation's shell gets a starting number of compute threads (`OMP_NUM_THREADS`, `VECLIB_MAXIMUM_THREADS`) (12/23). It is the number of cores divided by the number of conversations at once (2 for 18 cores and 8 conversations). A value the user set in this computer's environment stays. The agent can raise it for one command when cores are idle. Computations that do not read these values (multiprocessing, Julia threads, JAX) are not shared out.
- The app's own tests that a conversation runs also share out their workers (12/26). The shell gets the same share as `RW_TEST_SHARE`. When the tests start, they measure the CPU and use the larger of that share and half of the idle cores (`scripts/test-workers.ts`). CI and the tests the user runs in a terminal do not change.
- One feedback conversation handles one feedback item (12/2). When a server computer is set in Settings › Advanced › Using several devices, feedback conversations open only on the server, and items handed off on other Macs go to the server (11/20).
### Purpose
- Keep the computer from slowing down or stalling when many conversations are handed off.
### Intent
- Run as many as the computer's size and free memory allow, not a fixed count, and queue the rest instead of dropping them, starting them by themselves.
### Done when
- The user actually uses the conversation queue in their research.
- The user hands off several conversations and see the computer stay responsive.
- The user sees a queued conversation start without their help once room frees.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to run every conversation at once without a queue.
### Keep
- The "Conversations at once" setting only lowers the limit. It never goes above the limit set by the computer's size.
- Central never queues. A queued conversation never loses the message it was given.
### Decisions
- **The central conversation does not queue, and the urgent app fix has a slot of its own.** (2026-11-19)
  - Source: #488
- **The fixed limit of 3 is gone; conversations run as far as the computer's size and free memory allow.** (2026-11-20)
  - Source: #491
- **The user sets the number of conversations at once in Settings › Permissions and automation.** (2026-12-02)
  - Source: #946
