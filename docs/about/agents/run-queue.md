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
  ko: 이 컴퓨터의 메모리와 CPU에 여유가 있으면 새 대화를 시작하고, 모자라면 「대기」로 줄을 세웠다가 여유가 돌아오면 저절로 시작합니다. 사용자가 수를 고르면 그 수까지만 돕니다. 중앙과 중앙이 급히 연 앱 고치기는 줄을 서지 않습니다.
  en: A new conversation starts while this computer has free memory and CPU. Otherwise it waits in the queue and starts by itself when there is room. If the user picks a number, at most that many run. Central and the urgent app fix it opens do not queue.
code:
  - apps/server/src/agentChatsBase.ts
  - apps/server/src/agentChatsStored.ts
  - apps/server/src/agentChatsRun.ts
  - apps/server/src/appMemory.ts
  - apps/server/src/threadShare.ts
---
<!-- ko -->
- 새 대화는 이 컴퓨터에 여유가 있을 때 시작합니다(11/19 메모리, 12/26 CPU). 여유는 남은 메모리가 전체의 25% · 6GB 이상이고 최근 1분의 CPU 사용이 80% 이하인 것입니다. 3개까지는 여유와 상관없이 늘 돕니다. 도는 대화는 멈추지 않습니다.
- 막 시작한 대화는 아직 덜 쓰므로, 하나마다 메모리 3GB를 3분 동안, 코어 2개를 1분 동안 미리 뺍니다. 그래서 한꺼번에 몰리지 않습니다(쉬는 18코어 맥에서 1분에 8개, 12코어 5개, 8코어 3개). 1분이 지나면 그 대화가 쓰는 CPU는 최근 1분의 사용에 들어 있어 따로 빼지 않습니다(1/2, 그 전에는 코어도 3분 동안 빼서 CPU가 남아도 줄을 섰습니다).
- 이 컴퓨터의 상한은 메모리가 32GB 이상이면 메모리 2GB마다 대화 하나이고, 코어 수의 1.5배를 넘지 않습니다(32GB · 12코어 16, 64GB · 18코어 27, 가장 커도 32)(1/1). 32GB보다 작으면 메모리 3GB · 코어 하나마다 대화 하나입니다(16GB · 8코어 5, 24GB · 12코어 8). 이 몫은 상한을 셀 때만 쓰고, 막 시작한 대화에 미리 빼는 몫과는 다릅니다.
- 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값의 「동시 실행 수」는 처음 값이 「자동 (최대 N)」입니다. 수를 고르면 CPU를 보지 않고 그 수까지 돕니다(12/2). 메모리가 모자랄 때는 고른 수에 못 미쳐도 줄을 세웁니다.
- 넘치는 대화는 「대기」로 순서대로 기다리다, 여유가 돌아오거나 하나가 끝나면 저절로 시작합니다(15초마다 확인). 입력란과 작업 현황이 기다리는 까닭(메모리 · CPU · 고른 수 · 이 컴퓨터의 상한)을 적습니다(12/26). 사용자가 직접 연 앱 수정 대화는 기다리지 않고 [클라우드에서 하기](#/about/agents/conversations)로 옮길 수 있습니다(12/27). 이미 도는 앱 수정 대화도 사용자가 골라 클라우드로 올릴 수 있습니다(12/29).
- 「대기」인 대화에 더 보낸 말은 「다음에 보냄」으로 기다리다, 대화가 시작될 때 첫 말과 함께 한 번에 읽힙니다(12/28, 그 전에는 첫 차례가 끝난 뒤에 읽혔습니다). 명령(`/compact` · `/context`), 기록에 단 글, 「수정 검토」의 댓글은 따로 답하도록 섞지 않고 다음 차례에 읽힙니다. 그림이 모두 4장을 넘으면 넘치는 말부터 다음 차례에 읽힙니다.
- 중앙 대화와 그것이 급히 연 앱 고치기는 줄을 서지 않고 그 수에도 들지 않습니다(11/19). 중앙이 여는 앱 고치기의 자리는 [중앙 대화](#/about/agents/central-conversation)에 있습니다.
- 대화의 셸은 계산 스레드 수의 처음 값(`OMP_NUM_THREADS` · `VECLIB_MAXIMUM_THREADS`)을 받습니다(12/23). 「자동」이면 새 대화의 몫으로 본 코어 2개이고(코어가 6개보다 적으면 1), 수를 골랐으면 코어 수를 그 수로 나눈 것입니다(18코어 · 8개면 2). 사용자가 이 컴퓨터의 환경에 정한 값이 있으면 그 값을 둡니다. 에이전트는 코어가 비었을 때 명령마다 올릴 수 있습니다. 이 값을 읽지 않는 계산(multiprocessing · Julia 스레드 · JAX)은 나뉘지 않습니다.
- 대화가 돌리는 이 앱의 시험도 일꾼 수를 나눕니다(12/26). 셸이 같은 몫을 `RW_TEST_SHARE`로 받고, 시험은 시작할 때 CPU를 재서 몫과 쉬는 코어의 절반 가운데 큰 쪽만큼 일꾼을 띄웁니다(`scripts/test-workers.ts`). CI와 사용자가 터미널에서 직접 돌리는 시험은 그대로입니다.
- 앱 고치기 대화의 에이전트와 그것이 돌리는 검사 · 시험 · 빌드는 CPU 순위가 낮습니다(12/29). CPU가 모자라면 앱, 연구 대화의 계산, 사용자의 다른 프로그램이 먼저 쓰고, 한가하면 속도는 그대로입니다. 메모리가 모자라 느린 것은 줄지 않습니다. `app_submit`이 올리기 전에 돌리는 검사는 앱이 돌리므로 원래 순위입니다. 늦어진 시험이 떨어지지 않게, 대화가 돌리는 이 앱의 시험은 하나의 제한 시간이 120초입니다(CI는 그대로입니다).
- 형식 검사(`pnpm type-check`)는 앞의 결과를 작업 폴더의 `.build/`에 두고, 바뀐 파일과 그 영향을 받는 파일만 다시 검사합니다(12/29). CI는 저장한 결과 없이 전체를 검사합니다.
- 피드백 대화 하나는 피드백 하나를 맡습니다(12/2). 설정 › 여러 기기로 쓰기에서 서버 컴퓨터를 정했으면 피드백 대화는 서버에서만 열리고, 다른 컴퓨터에서 맡긴 것도 서버로 넘어갑니다(11/20).
### 목적
- 대화를 많이 맡겨도 컴퓨터가 느려지거나 멈추지 않게 합니다.
### 의도
- 고정된 수가 아니라 그 컴퓨터의 남은 메모리와 CPU만큼 돌리고, 넘는 일은 버리지 않고 줄을 세워 저절로 시작합니다.
### 종결 조건
- 사용자는 대화 대기를 실제 연구에 쓴다.
- 사용자는 대화를 여럿 맡겨도 컴퓨터가 느려지지 않는 것을 본다.
- 사용자는 줄 선 대화가 자리가 나면 손대지 않아도 시작하는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 줄을 세우지 않고 모든 대화를 바로 돌리는 편이 낫다고 판단할 때.
### 지킬 것
- 사용자가 고른 「동시 실행 수」를 넘겨 돌리지 않습니다. 「자동」도 고른 수도 이 컴퓨터의 상한을 넘지 않습니다.
- 여유가 모자라도 도는 대화를 멈추지 않습니다. 새로 시작하는 것만 막습니다.
- 줄 선 까닭은 실제로 막은 것을 적습니다. 메모리나 CPU를 기다리는 대화에 앞 대화가 끝나야 한다고 적지 않습니다.
- 중앙은 줄을 서지 않습니다. 줄 선 대화는 받은 지시를 잃지 않습니다.
### 결정
- **중앙 대화는 줄을 서지 않고, 급한 앱 고치기는 한 자리를 따로 갖는다.** (2026-11-19)
  - 출처: #488
- **고정 3개 상한을 없애고, 컴퓨터 크기와 남은 메모리만큼 동시에 돌린다.** (2026-11-20)
  - 출처: #491
- **설정 › 권한과 자동화 범위에서 동시 실행 수를 고른다.** (2026-12-02)
  - 출처: #946
- **대화 수가 아니라 메모리와 CPU의 여유로 새 대화를 시작하고, 8개보다 많이 돌거나 고를 수 있게 한다(사용자 「앱 개수보다 메모리나 cpu 기준으로 하자」 · 「상한 올리는 것 가능하게 하자」, 시안 승인).** (2026-12-26)
  - 까닭: 메모리가 88% 남아도 8개에서 줄을 섰고, CPU가 가득 차도 새 대화를 시작했다. CPU는 loadavg가 아니라 실제 사용률로 잰다: loadavg는 윈도우에서 늘 0이고, 기다리는 스레드까지 세어 늦게 내려간다. 버린 안: 여유가 없으면 도는 대화를 멈추기(GNU parallel의 --memfree처럼). 하던 일을 잃는다.
  - 다시 볼 때: 여유가 있는데도 자주 줄을 서거나, 여럿이 돌 때 컴퓨터가 다시 느려질 때.
  - 출처: 사용자 결정 12/26
- **앱을 고치는 대화를 앱 화면에서 클라우드에 맡기고, 결과는 PR로 받아 이 컴퓨터에서 확인하고 합친다.** (2026-12-27)
  - 까닭: 대화가 많으면 이 컴퓨터의 자리가 모자란다. 버린 안: 피드백을 앱이 저절로 클라우드에 넘기기(사용자 「앱 피드백 시험 말고, 앱 수정을 claude cloude에서 할 수 있으면 되.」). claude.ai의 정기 작업을 앱이 부르기(12/27에 만들었다가 12/28에 바꿈): 사용자가 원한 것은 「정기 작업이 아니라 클라우드에서 일반 대화」다. 가짜 터미널로 앱이 혼자 열기: 사람이 쓰는 터미널에서만 되게 한 제한을 피해 가는 것이라, Enter는 사용자가 누른다.
  - 다시 볼 때: 프로그램이 일반 클라우드 대화를 여는 공식 길이 생기거나, Codex나 Antigravity에 맡기는 길이 확인되거나, 클라우드의 대화를 읽고 멈추는 공식 길이 생길 때.
  - 출처: #1863 · #2028, 사용자 시안 승인 12/27 · 12/28
- **앱 고치기 대화의 에이전트와 그 명령은 낮은 CPU 순위로 돌리고, 형식 검사는 앞의 결과를 다시 쓴다.** (2026-12-29)
  - 까닭: 앱 고치기 대화가 10개쯤 되면 컴퓨터가 느려졌다. 앱 고치기의 기본은 이 컴퓨터이고, 클라우드는 사용자가 원할 때만 쓴다.
  - 다시 볼 때: CPU가 바쁠 때 시간 제한이 있는 시험이 자주 떨어지거나, 이 컴퓨터에서 통과한 형식 검사가 CI에서 떨어질 때.
  - 출처: 사용자 결정 12/29
- **이 컴퓨터의 상한을 32GB 이상에서 메모리 2GB에 하나 · 코어의 1.5배로 늘린다. 여유의 기준은 그대로 둔다(사용자 「메모리와 cpu가 많이 남는데 상한을 늘리자.」).** (2027-01-01)
  - 까닭: 32GB · 12코어에서 대화 11개가 돌 때 메모리 77%가 남고 1분 평균 부하가 2.35였는데(한 번 잼), 상한 10 때문에 앱 고치기 셋이 줄을 섰다. 버린 안: 막 시작한 대화의 몫(3GB)까지 줄이기. 한꺼번에 몰리는 것을 막는 선이 약해진다. 작은 컴퓨터도 같은 식으로 세기. 16GB · 8코어가 5에서 8이 되는데, macOS와 앱이 쓰는 몫이 크고 잰 값이 없다.
  - 다시 볼 때: 10개 넘게 돌 때 컴퓨터가 느려지거나 메모리가 모자랄 때, 여유가 있는데도 상한 때문에 다시 줄을 설 때, 작은 컴퓨터에서 여럿이 돌 때의 값을 쟀을 때.
  - 출처: 사용자 결정 1/1

<!-- en -->
- A new conversation starts while this computer has room (memory 11/19, CPU 12/26). Room means that at least 25% and 6 GB of memory are free and the CPU was at most 80% busy over the last minute. Up to 3 always run, whatever the room. Running conversations are never stopped.
- A conversation that just started does not use its full share yet, so for each one the app sets aside 3 GB of memory for 3 minutes and 2 cores for 1 minute. This keeps many from starting in a burst (in 1 minute, 8 on an idle 18-core Mac, 5 on 12 cores, 3 on 8 cores). After that minute, the CPU it uses is already in the use measured over the last minute, so nothing more is set aside (1/2; before, the cores were also set aside for 3 minutes, and conversations queued although the CPU had room).
- With 32 GB of memory or more, this computer's maximum is one conversation per 2 GB of memory, and at most 1.5 times the number of cores (16 for 32 GB and 12 cores, 27 for 64 GB and 18 cores, never more than 32) (1/1). Below 32 GB it is one per 3 GB of memory and per core (5 for 16 GB and 8 cores, 8 for 24 GB and 12 cores). These shares only count the maximum. They are not the share set aside for a conversation that just started.
- "Conversations at once" in Settings › Agents › Permissions and automation › Values the app sets starts at "Automatic (up to N)". If the user picks a number, that many run whatever the CPU load (12/2). When memory is short, conversations queue even below the picked number.
- The rest wait in order as "Queued" and start by themselves when there is room or one ends (checked every 15 seconds). The input box and Work status say what they wait for: memory, CPU, the picked number or this computer's maximum (12/26). An app fix the user opened directly can move to [the cloud](#/about/agents/conversations) instead of waiting (12/27). The user can also move an app fix that is already running (12/29).
- Messages added to a "Queued" conversation wait as "Sends next" and are read together with the first message when the conversation starts (12/28; before, they were read only after the first turn ended). Commands (`/compact`, `/context`), text added to a record and comments from the edit review get an answer of their own, so they are read in a later turn. When the pictures come to more than 4, the message that goes over and those after it are read in the next turn.
- The central conversation and the urgent app fix it opens never queue and do not count toward the number (11/19). The room for app fixes Central opens is in [Central conversation](#/about/agents/central-conversation).
- A conversation's shell gets a starting number of compute threads (`OMP_NUM_THREADS`, `VECLIB_MAXIMUM_THREADS`) (12/23). With Automatic it is 2, the cores set aside for a new conversation (1 with fewer than 6 cores). With a picked number it is the number of cores divided by that number (2 for 18 cores and 8 conversations). A value the user set in this computer's environment stays. The agent can raise it for one command when cores are idle. Computations that do not read these values (multiprocessing, Julia threads, JAX) are not shared out.
- The app's own tests that a conversation runs also share out their workers (12/26). The shell gets the same share as `RW_TEST_SHARE`. When the tests start, they measure the CPU and use the larger of that share and half of the idle cores (`scripts/test-workers.ts`). CI and the tests the user runs in a terminal do not change.
- The agent of an app-fix conversation, and the checks, tests and builds it runs, have a low CPU priority (12/29). When the CPU is short, the app, the computations of research conversations and the user's other programs go first. When it is idle, the speed is the same. Slowness from too little memory does not change. The checks `app_submit` runs before pushing are run by the app, so they keep the usual priority. So that slowed tests do not fail, one test of this app has a limit of 120 seconds in a conversation (CI does not change).
- The type check (`pnpm type-check`) keeps its last result in `.build/` of the work folder and checks again only the changed files and the files they affect (12/29). CI has no saved result and checks everything.
- One feedback conversation handles one feedback item (12/2). When a server computer is set in Settings › Use on several devices, feedback conversations open only on the server, and items handed off on other Macs go to the server (11/20).
### Purpose
- Keep the computer from slowing down or stalling when many conversations are handed off.
### Intent
- Run as many as the computer's free memory and CPU allow, not a fixed count, and queue the rest instead of dropping them, starting them by themselves.
### Done when
- The user actually uses the conversation queue in their research.
- The user hands off several conversations and see the computer stay responsive.
- The user sees a queued conversation start without their help once room frees.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to run every conversation at once without a queue.
### Keep
- Never run more than the "Conversations at once" the user picked. Neither Automatic nor a picked number goes above this computer's maximum.
- Never stop a running conversation because room is short. Only new starts are held.
- The reason shown for a queued conversation is what actually holds it. One that waits for memory or CPU never says that another conversation must end first.
- Central never queues. A queued conversation never loses the message it was given.
### Decisions
- **The central conversation does not queue, and the urgent app fix has a slot of its own.** (2026-11-19)
  - Source: #488
- **The fixed limit of 3 is gone; conversations run as far as the computer's size and free memory allow.** (2026-11-20)
  - Source: #491
- **The user sets the number of conversations at once in Settings › Permissions and automation.** (2026-12-02)
  - Source: #946
- **New conversations start by free memory and CPU, not by a count, and more than 8 can run or be picked (user "let's go by memory or CPU rather than the number of apps", "let's make it possible to raise the limit", mockup approved).** (2026-12-26)
  - Why: conversations queued at 8 with 88% of memory free, and new ones started while the CPU was full. The CPU is measured by real use, not by loadavg: loadavg is always 0 on Windows, counts waiting threads and comes down late. Rejected: stopping running conversations when room is short (like --memfree in GNU parallel), because their work would be lost.
  - Revisit when: conversations often queue although there is room, or the computer gets slow again with several running.
  - Source: user decision 12/26
- **A conversation that fixes the app goes to a cloud from the app screen, and its result comes back as a pull request that is checked and merged on this computer.** (2026-12-27)
  - Why: with many conversations this computer runs out of room. Rejected: the app hands feedback to the cloud by itself (the user wants app fixes in the cloud, not a feedback trial); the app calls a routine on claude.ai (built 12/27, replaced 12/28), because the user wants an ordinary cloud conversation, not a routine; the app opens it alone through a fake terminal, which gets around the rule that the command works only in a person's terminal, so the user presses Enter.
  - Revisit when: an official way for a program to open an ordinary cloud conversation appears, a way to hand work to Codex or Antigravity is confirmed, or an official way to read and stop cloud conversations appears.
  - Source: #1863 · #2028, the user's mockup approvals 12/27 and 12/28
- **The agent of an app-fix conversation and its commands run at a low CPU priority, and the type check reuses its last result.** (2026-12-29)
  - Why: the computer got slow with about 10 app-fix conversations. App fixes run on this computer by default, and the cloud is used only when the user wants it.
  - Revisit when: tests with a time limit often fail while the CPU is busy, or a type check that passed here fails in CI.
  - Source: user decision 12/29
- **With 32 GB or more, this computer's maximum rises to one conversation per 2 GB of memory and 1.5 times the cores. The rule for room stays (user "a lot of memory and CPU is left, so let's raise the limit").** (2027-01-01)
  - Why: with 11 conversations running on 32 GB and 12 cores, 77% of memory was free and the 1-minute load average was 2.35 (measured once), yet three app fixes queued because of the maximum of 10. Rejected: lowering the share of a conversation that just started (3 GB) as well, because it weakens the guard against bursts; counting small computers the same way, because 16 GB and 8 cores would go from 5 to 8 while macOS and the app take a large part of the memory and nothing was measured there.
  - Revisit when: the computer gets slow or short of memory with more than 10 running, conversations queue again because of the maximum although there is room, or a small computer with several running has been measured.
  - Source: user decision 1/1
