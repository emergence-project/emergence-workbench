---
id: generated-commands
kind: reference
title: { ko: 생성한 명령 돌리기, en: Running generated commands }
summary:
  ko: 에이전트가 만든 셸 명령을 실제로 돌려 보는 검증은 `pnpm agent:contained`로만 돌립니다. 남은 프로세스가 디스크를 채우지 않게 하는 실행기입니다.
  en: Checks that really run shell commands an agent generated go only through `pnpm agent:contained`, a runner that keeps leftover processes from filling the disk.
skill: rw-contained
---
<!-- ko -->
- 에이전트(하위 에이전트 포함)가 만들거나 무작위로 조합한 셸 명령을 bash · zsh에서 실제로 돌려 보는 검증(퍼저, 명령 판정 검토)은 `pnpm agent:contained`(`scripts/agent-contained.mjs`, 코드에서는 `runContained`)로만 돌립니다.
- `spawnSync(…, { timeout })` · `execSync`로 직접 돌리지 않습니다. 시간 한도는 셸만 죽이고, 셸이 띄운 프로세스(뒤로 돌린 `&` 포함)는 남아서 계속 씁니다. 11/26에 그렇게 남은 `cat` 78개가 몇 시간 동안 자기가 읽는 파일에 다시 써서 364GB를 채웠습니다.
- **실행기가 하는 일.** 파일 크기 · CPU 시간 상한(`ulimit -f` · `-t`)을 겁니다. 새 프로세스 묶음으로 띄워, 끝날 때마다(시간 한도가 아니어도) 묶음 전체를 죽입니다. 묶음을 벗어난 프로세스를 찾아 죽이고, 실행 폴더를 지웁니다. 남은 공간이 5GB보다 적으면 돌리지 않습니다.
- **여러 개.** `--jobs <jobs.json> --parallel <n>`으로 한 번에 돌립니다. 끝 줄의 「남은 프로세스」가 0인지 보고, 0이 아니면 멈추고 알립니다.
- **하위 에이전트에게 맡길 때.** 이 절을 지시문에 그대로 적고, 보고에 끝 줄을 넣게 합니다. 받은 뒤 남은 프로세스(`ps -axo pid,ppid,etime,args | awk '$2==1'`)와 남은 공간(`df -h`)을 한 번 더 봅니다.
- **실행기를 쓸 수 없는 검증**(다른 언어의 실행기 등)도 같은 넷을 갖춥니다: 쓰기 상한, 끝날 때마다 묶음 죽이기, 남은 프로세스 확인, 실행 폴더 지우기.
### 결정
- 2026-11-26 에이전트가 만든 명령을 실제로 돌리는 검증은 실행기 하나로만 돌린다. 까닭: 시간 한도는 셸만 죽여, 남은 프로세스가 몇 시간 동안 364GB를 채웠다. 출처: 사용자 결정 「저장 공간 폭증 방지」.

<!-- en -->
- Checks that really run shell commands in bash or zsh that an agent (subagents included) generated or combined at random (fuzzers, reviews of command checks) go only through `pnpm agent:contained` (`scripts/agent-contained.mjs`; `runContained` in code).
- Do not run them directly with `spawnSync(…, { timeout })` or `execSync`. A timeout kills only the shell; processes the shell started (including ones put in the background with `&`) stay and keep writing. On 11/26, 78 such leftover `cat` processes wrote back into the files they were reading for hours and filled 364GB.
- **What the runner does.** It sets file-size and CPU-time limits (`ulimit -f`, `-t`). It starts a new process group and kills the whole group whenever a run ends (not only on timeout). It finds and kills processes that escaped the group, and deletes the run folder. It refuses to run with less than 5GB free.
- **Many at once.** Run them together with `--jobs <jobs.json> --parallel <n>`. Check that "leftover processes" on the last line is 0; if not, stop and say so.
- **When a subagent does it.** Copy this section into its instructions as is, and have it put the last line in its report. Afterwards, check leftover processes (`ps -axo pid,ppid,etime,args | awk '$2==1'`) and free space (`df -h`) once more.
- **Checks that cannot use the runner** (runners in other languages, for example) have the same four: a write limit, killing the group whenever a run ends, checking for leftover processes, and deleting the run folder.
### Decisions
- 2026-11-26 Checks that really run commands an agent generated go through one runner only. Why: a timeout kills only the shell, and leftover processes filled 364GB over a few hours. Source: the user's decision "keep storage from exploding".
