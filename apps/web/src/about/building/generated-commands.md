---
id: generated-commands
kind: reference
title: { ko: 생성한 명령 돌리기, en: Running generated commands }
summary:
  en: Checks that really run shell commands an agent generated go only through `pnpm agent:contained`, a runner that keeps leftover processes from filling the disk.
skill: rw-contained
source: app-guide/skills/rw-contained/SKILL.md
---
<!-- ko -->
### 결정
- **에이전트가 만든 명령을 실제로 돌리는 검증은 실행기 하나로만 돌린다.** (2026-11-26)
  - 까닭: 시간 한도는 셸만 죽여, 남은 프로세스가 몇 시간 동안 364GB를 채웠다.
  - 출처: 사용자 결정 「저장 공간 폭증 방지」.

<!-- en -->
- Checks that really run shell commands in bash or zsh that an agent (subagents included) generated or combined at random (fuzzers, reviews of command checks) go only through `pnpm agent:contained` (`scripts/agent-contained.mjs`; `runContained` in code).
- Do not run them directly with `spawnSync(…, { timeout })` or `execSync`. A timeout kills only the shell; processes the shell started (including ones put in the background with `&`) stay and keep writing. On 11/26, 78 such leftover `cat` processes wrote back into the files they were reading for hours and filled 364GB.
- **What the runner does.** It sets file-size and CPU-time limits (`ulimit -f`, `-t`). It starts a new process group and kills the whole group whenever a run ends (not only on timeout). It finds and kills processes that escaped the group, and deletes the run folder. It refuses to run with less than 5GB free.
- **Many at once.** Run them together with `--jobs <jobs.json> --parallel <n>`. Check that "leftover processes" on the last line is 0; if not, stop and say so.
- **When a subagent does it.** Copy this section into its instructions as is, and have it put the last line in its report. Afterwards, check leftover processes (`ps -axo pid,ppid,etime,args | awk '$2==1'`) and free space (`df -h`) once more.
- **Checks that cannot use the runner** (runners in other languages, for example) have the same four: a write limit, killing the group whenever a run ends, checking for leftover processes, and deleting the run folder.
### Decisions
- **Checks that really run commands an agent generated go through one runner only.** (2026-11-26)
  - Why: a timeout kills only the shell, and leftover processes filled 364GB over a few hours.
  - Source: the user's decision "keep storage from exploding".
