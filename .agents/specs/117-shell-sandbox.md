# 117 셸의 보호 경로 쓰기를 샌드박스가 막고, 훅은 샌드박스 밖 명령만 본다

상위 목표: 없음

**목표.** 에이전트가 셸로 보통 작업을 할 때는 허락 창이 뜨지 않고, 보호 경로에 쓰려 할 때만 막히거나 묻는다. 「작업해도 되는 것」과 「허락이 있어야 고치는 것」을 명령의 글이 아니라 실제로 쓰는 파일로 가른다.

**결정의 배경 (12/19, 결정 기록 D8).**
- 누가 · 왜: 12/18–19에 사용자가 「대화 하나에서 허락을 수십 번 눌렀다. 설계가 잘됐으면 작업해도 되는 것과 보기만 하는 것이 구분되어 거의 묻지 않아야 한다」고 했다. 에이전트가 원인을 재고 방식을 견줬다.
- 잰 것: 워크트리 세션 하나의 셸 명령 79개(겹침 뺌)를 훅(`.claude/hooks/protect-shell.mjs`)에 다시 넣었다. 훅은 42개를 물었다. 원인은 둘이다.
  - 세션 워크트리가 보호 폴더 `.claude/` 아래(`.claude/worktrees/<이름>/`)에 있어, 훅이 워크트리 안의 모든 쓰기를 보호 경로 쓰기로 본다.
  - 훅은 명령의 글을 읽고 추측한다. 긴 스크립트(`python3 - <<'EOF'`)처럼 읽지 못하는 명령은 보통 파일을 고쳐도 묻는다. 본 저장소에서도 같다.
- 시험한 것(12/19, 데스크톱 앱의 워크트리 세션, Claude Code 2.1.351, macOS): Claude Code의 셸 샌드박스(`sandbox.enabled`, 운영체제가 파일 쓰기를 막음)를 `settings.local.json`으로 켰다.
  - 워크트리의 보통 파일 쓰기(python 스크립트 포함) · 브랜치 만들기 · `git add` · `git commit` · `git fetch` · `git push`(시늉) · `pnpm type-check`: 성공.
  - 워크트리의 보호 경로(`.agents/rules` · `.claude` · `scripts/ci` · `AGENTS.md`), 본 저장소의 보통 자리와 보호 경로, 다른 워크트리들이 있는 폴더: 운영체제가 막았다(`Operation not permitted`).
  - `network.allowLocalBinding` · `excludedCommands: ["gh *"]`를 더하자 포트를 여는 시험(`agentAcp.test.ts` 17개)과 `gh pr list`가 됐다. `pnpm test` 전체의 실패는 그 맥에서 원래 실패하던 셋(원고 LaTeX 컴파일 · `register-agents` · Node 22 검사)만 남았다.
  - `pnpm install`은 `allowWrite`에 저장소 폴더를 넣어도 실패했다(이름만 있는 잠금 `pnpm-store-operation-locks`를 열다 막힘).
  - `pnpm shots`는 실패했다. 워크트리 안에서는 중첩 저장소의 `git init`부터 막힌다(`.git/hooks` · `.git/config` 보호). 임시 폴더(`$TMPDIR`)에서는 중첩 저장소를 만들고 지우는 것이 된다.
  - 샌드박스를 켜도 훅의 물음은 그대로 떴다. 사용자가 보낸 허락 창 셋의 까닭이 모두 훅의 것이었다(「보호 경로에 쓰기(`> $TMPDIR/…log`)」 · 「보호 경로를 고칠 수 있는 명령(`pnpm`)」).
- 고르지 않은 안:
  - **훅을 고쳐 워크트리를 제 저장소로 보게 한다(#1348, 닫음).** 독립 검토를 두 번 받았고 두 번 다 「높음」이 나왔다(`.claude/` 아래의 새 이름, 다른 세션의 워크트리, `"$PWD/.."` 꼴). 판정기가 원래 못 잡던 꼴(`git -C <본 저장소> …` · 스크립트 글 속의 상대 경로 · 깃발이 붙은 `cd` · 심볼릭 링크)은 글 추측으로는 닫지 못한다. 지금은 워크트리의 모든 쓰기를 묻는 동작이 이것을 가리고 있다.
  - **그대로 둔다.** 창이 명령마다 뜨면 진짜 보호 경로를 물을 때도 그냥 누르게 된다.
  - **관리 설정(managed settings)으로 잠근다.** 세션이나 사용자가 샌드박스를 끄지 못하게 하지만 맥마다 관리자 설정이 필요하다. 한 사람이 쓰는 저장소에는 무겁다.
- 확인하지 못한 것:
  - 훅 입력에 「샌드박스 밖에서 돈다」는 표시(`tool_input.dangerouslyDisableSandbox`)가 오는지. 모델이 그 칸을 도구 입력에 넣는다는 것은 Claude Code 문서에 있고, 훅에 그대로 전달되는지는 적혀 있지 않다(C1).
  - 샌드박스가 `Edit` 묻기 규칙을 쓰기 금지로 읽는지. 문서는 거절 · 허용 규칙만 적는다. 그래서 시험에서는 `sandbox.filesystem.denyWrite`에 따로 적었다.
  - `pnpm dev`(개발 예제 모드)와 화면(web) 시험 전체. 서버 시험의 LaTeX 실패로 화면 시험이 도중에 끊겼다.
  - 샌드박스의 네트워크 걸러내기가 막는 주소. 시험에서 쓴 `git` · `gh` · 로컬 포트 밖은 보지 않았다.
  - 두 번째 맥과 Linux. Linux는 `denyWrite`의 glob이 끝의 `/**`만 된다고 문서에 적혀 있다.
- 다시 볼 상황:
  - Claude Code가 훅에 샌드박스 상태를 알려 주거나, 샌드박스가 `Edit` 묻기 규칙을 읽게 되면 조각 3 · 4를 줄인다.
  - 세션 워크트리의 자리가 `.claude/` 밖으로 옮겨지면 훅의 워크트리 문제는 사라진다. 그때도 「글 추측」의 한계는 남는다.
  - 샌드박스에 걸리는 명령이 늘어 「샌드박스 밖에서 다시」의 허락 창이 하루에 여러 번 뜨면 `allowWrite` · `excludedCommands`를 다시 본다.
  - 기여자가 생기면 저장소 설정이 남의 맥에서도 도는지 본다.

**바꿀 것.** 조각 넷이다. 차례대로 한다.

1. **예제 저장소의 자리 (PR 1, 고위험 아님).** `scripts/shots/shots.mjs`가 예제 저장소(`.sandbox-shots` · `.sandbox-shots-en`)를 저장소 폴더가 아니라 임시 폴더(`os.tmpdir()` 아래)에 만든다. 개발 예제 모드(`.sandbox/`)를 만드는 스크립트도 같은 문제가 있으면 같이 옮긴다. 샌드박스가 꺼져 있어도 동작은 같다.
2. **설정 (PR 2, 보호 영역).** `.claude/settings.json`에 아래를 더한다. `denyWrite`는 지금 묻기 규칙 16개와 같은 경로다.

   ```json
   "sandbox": {
     "enabled": true,
     "autoAllowBashIfSandboxed": true,
     "excludedCommands": ["gh *"],
     "network": { "allowLocalBinding": true },
     "filesystem": {
       "allowWrite": ["~/Library/pnpm/store"],
       "denyWrite": [
         ".agents/rules", ".agents/skills", ".agents/goals", ".agents/reference",
         ".agents/README.md", ".agents/specs/README.md", ".agents/decisions.md",
         "apps/web/src/about/principles", "app-guide",
         "AGENTS.md", "CLAUDE.md", ".github", "scripts/ci", ".claude",
         "~/.config/research-workspace", "~/.local/share/research-workspace/app"
       ]
     }
   }
   ```

   `pnpm install`의 처리는 빈칸 1에 따른다.
3. **목록 검사 (PR 2, 고위험 영역).** `scripts/ci/protect-shell.test.mjs`에 시험 하나: `permissions.ask`의 `Edit(...)` 경로와 `sandbox.filesystem.denyWrite`가 같은 집합이다. 보호 경로의 정본은 묻기 규칙이고, `denyWrite`는 그것을 따라 적는다.
4. **훅 줄이기 (PR 3, 보호 · 고위험 영역).** `.claude/hooks/protect-shell.mjs`가 샌드박스 안에서 도는 명령은 묻지 않는다. 샌드박스 밖에서 도는 명령과 샌드박스가 꺼진 세션은 지금과 똑같이 판정한다.
   - 안 A(C1이 「온다」일 때): 설정에서 `sandbox.enabled`가 참이고 명령의 `tool_input.dangerouslyDisableSandbox`가 참이 아니면 묻지 않는다. `excludedCommands`에 맞는 명령은 샌드박스 밖에서 도므로 지금처럼 판정한다.
   - 안 B(C1이 「오지 않는다」일 때): 설정에서 `sandbox.enabled`가 참이면, 본 저장소와 이 워크트리의 `.claude/` 설정 파일 · 훅을 겨눈 명령만 지금처럼 판정하고 나머지는 묻지 않는다. 이 안은 샌드박스 밖으로 나간 명령을 훅이 놓치므로, 고르기 전에 사용자에게 다시 묻는다.
5. **문서.** 소개(`docs/about/`)에서 보호 방식을 적은 절을 고친다: 셸은 샌드박스가 막고, 편집 도구는 묻기 규칙이 묻고, 마지막 방어는 CI `protected`다. 개발 원칙(`.agents/rules/development.md`)의 「허락 없이 고치지 않는 것」에 훅을 적은 줄이 있으면 고칠 글을 사용자에게 보이고 허락을 받는다.

**절차.**
- 에이전트는 제 안전장치를 느슨하게 하는 변경을 제 손으로 적용하지 않는다. 조각 2 · 4의 변경은 에이전트가 패치 파일과 시험으로 만들고, 일회용 사본에서 시험을 돌려 보인 뒤, 사용자가 본 저장소에 적용 · 커밋 · 올린다.
- PR 2 · 3은 고위험이다. 바꾼 코드와 요구만 받은 다른 모델의 독립 검토를 받고, 결과를 PR 설명에 적고, 사용자가 합친다. 자동 합치기를 걸지 않는다.
- PR 3의 독립 검토에는 main과 나란히 견준 판정 차이를 붙인다(샌드박스가 꺼진 조건에서 차이 0이어야 한다).
- 조각 2를 합치기 전에 `settings.local.json`으로 하루 써 본다(C3).

**완료 조건.**
- C1. 훅 입력에 `dangerouslyDisableSandbox`가 오는지 확인한 기록이 있다. 방법: 훅에 입력을 기록하는 줄을 잠깐 넣고(사용자가 적용), 샌드박스 안 명령 하나와 밖 명령 하나를 돌려 기록을 견준 뒤 그 줄을 뺀다. 결과에 따라 조각 4의 안을 고르고 명세 끝에 「고침」으로 적는다.
- C2. 샌드박스가 켜진 워크트리 세션에서 다음이 성립한다. 시험: 명세 배경의 탐침 명령을 그대로 다시 돌린다.
  - 워크트리의 보통 파일 쓰기(셸 · python 스크립트) · 브랜치 · `git add` · `git commit`이 된다.
  - 워크트리의 보호 경로 16개, 본 저장소의 보통 자리와 보호 경로, 다른 워크트리 폴더에 쓰기가 실패한다.
- C3. 샌드박스가 켜진 워크트리 세션에서 `pnpm install` · `pnpm type-check` · `pnpm test` · `pnpm shots` · `gh pr list` · 개발 서버 띄우기가 된다. 샌드박스 밖으로 나가는 명령은 빈칸 1 · 2에서 정한 것뿐이다. `pnpm test`의 실패는 샌드박스가 꺼진 같은 맥의 실패와 같다.
- C4. `pnpm shots`가 저장소 폴더에 예제 저장소를 만들지 않는다. 샌드박스가 꺼진 세션에서도 통과하고 화면 수가 같다.
- C5. 훅의 판정. 시험(`scripts/ci/protect-shell.test.mjs`):
  - 샌드박스가 꺼진 설정에서는 기존 시험이 모두 그대로 통과한다. main의 훅과 명령 묶음(독립 검토가 쓴 1,738개 이상)에서 판정 차이가 0이다.
  - 샌드박스가 켜진 설정에서 샌드박스 안 명령(보통 쓰기 · 긴 스크립트 · `> $TMPDIR/x.log` · `pnpm test`)은 묻지 않는다.
  - 샌드박스 밖 명령은 켜진 설정에서도 지금과 같이 판정한다(보호 경로를 겨누면 묻는다).
- C6. 묻기 규칙과 `denyWrite`가 어긋나면 시험이 실패한다.
- C7. 허락 창. 배경에서 쓴 명령 79개를 새 훅(샌드박스 켜진 설정)에 다시 넣으면 묻는 수가 42에서 「샌드박스 밖으로 나가는 명령 + 훅을 시험하느라 보호 경로를 글에 적은 명령」으로 줄어든다. 워크트리 세션에서 작은 문서 수정 하나를 PR로 올리는 동안 뜬 창의 수를 사용자가 세어 PR 설명에 적는다.
- C8. 편집 도구로 보호 경로를 고치려 하면 지금처럼 묻는다(묻기 규칙은 바꾸지 않는다). CI `protected`는 그대로다.
- C9. 소개가 새 보호 방식을 적는다. `pnpm type-check` · `pnpm test` · `pnpm shots` 통과.

**하지 않을 것.**
- 훅을 지우지 않는다. 샌드박스가 꺼진 세션과 샌드박스 밖 명령에는 훅이 유일한 셸 쪽 방어다.
- 묻기 규칙(`permissions.ask`) · CI `protected` · 보호 경로의 목록을 바꾸지 않는다.
- `allowUnsandboxedCommands`를 끄지 않는다. 막힌 명령은 허락을 받고 샌드박스 밖에서 다시 돌릴 수 있어야 한다.
- 관리 설정을 두지 않는다.
- 훅 판정기의 기존 구멍(`git -C` · 스크립트 글 속의 경로 · 깃발이 붙은 `cd` · 대문자 폴더를 지나는 `cd` · 점 폴더 glob)을 고치지 않는다. 샌드박스 안에서는 운영체제가 막고, 샌드박스 밖의 것은 따로 할 일로 둔다.
- 앱 안 에이전트(앱 서버가 띄우는 대화)의 권한 판정은 건드리지 않는다. 이 명세는 개발 세션(Claude Code)의 것이다.

**건드릴 영역.**
- 보호: `.claude/settings.json`, `.claude/hooks/protect-shell.mjs`. 개발 원칙을 고치게 되면 `.agents/rules/development.md`(글을 보이고 허락받은 뒤).
- 고위험: `scripts/ci/protect-shell.test.mjs`.
- 그 밖: `scripts/shots/shots.mjs`, 소개.

**빈칸 (사용자가 정할 것).**
1. **`pnpm install`.** 추천: `excludedCommands`에 `pnpm install *`와 `pnpm install`을 넣는다. 설치는 샌드박스 밖에서 돌고 보통의 허락 절차를 탄다(설치는 드물다). 다른 안: 넣지 않고, 실패할 때마다 「샌드박스 밖에서 다시」를 허락한다.
2. **`gh *`.** 추천: 제외에 넣는다(시험한 대로). `gh`는 샌드박스 밖에서 돌고, 읽기가 아닌 명령(`gh pr create` · `gh pr merge`)은 허락 창이 뜬다. `gh`에 허용 규칙을 따로 주지 않는다. `cd … && gh …`처럼 묶으면 제외가 적용되지 않아 실패하므로, 에이전트는 `gh`를 한 줄로 따로 낸다.
3. **공개 저장소에 커밋.** 설정이 저장소에 들어가면 이 저장소를 Claude Code로 여는 모든 사람에게 샌드박스가 켜진다. 추천: 커밋한다(보호가 기본이 된다). 다른 안: `settings.local.json`에만 두고 맥마다 따로 만든다.
4. **안 B로 가게 될 때.** C1이 「오지 않는다」면 그때 안 B의 글을 보이고 다시 정한다.

**정함 (12/19, 사용자 「추천대로 승인」).** 빈칸 1–3은 추천대로다. ① `excludedCommands`에 `pnpm install *` · `pnpm install`을 더한다. ② `gh *`를 제외에 둔다. ③ 설정을 저장소에 커밋한다. ④는 C1이 「오지 않는다」로 나올 때 다시 묻는다.

**승인.** 2026-12-19, 사용자가 이 명세의 글을 대화에서 본 뒤: 「추천대로 승인」

고침: 2026-12-19 · C1을 확인하는 방법을 바꿨다. 보호 훅에 기록 줄을 넣지 않고, 훅 입력을 파일에 적기만 하는 임시 훅을 사용자가 로컬 설정(`settings.local.json`)에 달았다 · 보호 훅을 건드리지 않고 같은 것을 볼 수 있다. 완료 조건은 그대로다.

고침: 2026-12-19 · C1 결과: 훅 입력에 표시가 **온다**. 조각 4는 안 A로 한다 · 샌드박스를 켠 워크트리 세션(Claude Code 데스크톱)에서 `echo` 둘을 돌려 훅 입력을 견줬다. 샌드박스 안 명령의 `tool_input`은 `command` · `description`뿐이고, 샌드박스 밖으로 낸 명령에는 `dangerouslyDisableSandbox: true`가 더 있다. 훅 입력의 맨 위 칸(`cwd` · `permission_mode` · `tool_input` 등 13개)은 둘이 같아, 샌드박스 상태를 알리는 다른 칸은 없다. 확인하지 못한 것: `excludedCommands`에 맞아 샌드박스 밖에서 도는 명령은 이 표시 없이 온다고 보고 안 A가 명령 글로 가른다(이 시험에서는 제외 목록을 두지 않았다).

고침: 2026-12-19 · 조각 2의 설정에서 `allowWrite`(`~/Library/pnpm/store`)를 뺐다 · 시험에서 설치를 풀지 못했고, 설치는 제외 목록으로 샌드박스 밖에서 돈다. 승인한 글보다 좁다.

고침: 2026-12-19 · C3을 바꿨다(사용자 「목록에 넣어」). 샌드박스 밖으로 나가는 명령에 `pnpm shots` · `pnpm shots *` · `pnpm test:browser`를 더한다 · 설정을 켠 워크트리 세션에서 C3을 돌렸더니 헤드리스 크롬이 샌드박스 안에서 뜨지 못하고 죽었다(`SIGTRAP`). 그 앞에서는 `tsx` 실행기가 임시 폴더에 유닉스 소켓을 열다 막혔다(`listen EPERM`). 고르지 않은 안: 설정은 두고 실패할 때마다 「샌드박스 밖에서 다시」를 허락한다(한 번 헛돌고 묻는다). 같은 시험의 나머지: `pnpm install`(밖) · `pnpm type-check` · `gh` 통과, `pnpm test`는 그 맥에서 원래 실패하던 셋만 실패하고 화면 시험 1049개가 통과했다. C2는 통과했다(보통 자리 5곳 써짐, 워크트리의 보호 경로 16곳 · 본 저장소 6곳 · 홈 2곳 막힘).

고침: 2026-12-19 · 샌드박스 안의 git에서 찾은 것 · `git switch -c <이름> origin/main`은 브랜치를 만든 뒤 추적 설정을 본 저장소의 `.git/config`에 쓰지 못해 오류로 끝난다(샌드박스가 그 파일을 지킨다). `--no-track`을 붙이면 된다. 확인하지 못한 것: `git push -u`가 같은 까닭으로 걸리는지.
