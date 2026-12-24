---
area: 허락과 격리
goal: 없음
summary: "명세 43의 조사가 찾은 명령 판정의 구멍 가운데 넷을 닫습니다."
---
# 57 명령 판정의 구멍 넷을 닫는다 (명세 43의 고칠 명세)

**목표.** 명세 43 조사(`.agents/notes/2026-12-10-command-verdict-holes.md`)가 찾은 열린 구멍 가운데 사용자가 고른 넷을 닫는다. 감춘 꼴로 쓴 명령이 글자 그대로 쓴 같은 명령보다 가볍게 판정되지 않게 한다.

- 고른 것(2026-12-12 사용자): ① ref 지우기 판정, ② 꾸러미 도구, ③ xargs가 붙이는 자리, ④ git `"$(…)"` 예외 좁히기.
- 앱 고치기 대화의 OS 격리는 이 명세가 아니라 할 일 58로 따로 둔다(사용자 「따로 할 일로」).

**바꿀 것.**
1. **ref 지우기 (`packages/core/src/chat-auto.ts` `kindOf`의 git 갈래).** 지금 「실행」으로 남는 넷을 「지우기」로 본다.
   - `git update-ref -d` · `--delete` · `--stdin`
   - `git symbolic-ref -d` · `--delete`
   - `git read-tree`에 `-u`가 있을 때(`-u --reset` · `-um` 포함)
   - 격리 대화의 금지 목록(`chat-bypass.ts`)에는 넣지 않는다. `update-ref -d HEAD`가 main을 건드리는지는 HEAD를 읽어야 알고, 앱은 카드를 잴 때 git을 돌리지 않는다(12/9 결정).
2. **꾸러미 도구 (`chat-auto.ts` `leading`).** 아래를 `env` · `nice`처럼 앞말로 떼고 안쪽 명령을 판정한다. `leading`을 함께 쓰는 금지 목록(`chat-bypass.ts`)과 `APP_OWNED`도 안쪽 명령을 보게 된다.
   - `npx` · `npm exec` · `npm x` · `pnpm exec` · `pnpm dlx` · `pnpm --filter <값> exec` · `pnpm -r exec` · `yarn exec` · `uv run` · `uvx` · `conda run`(`-n` · `-p` 값 건너뜀) · `bun x` · `bunx`. 도구의 옵션(`--` 포함)은 건너뛴다.
   - `pnpm run git` · `pnpm git` · `yarn git` · `bun run git`은 넣지 않는다. 이 꼴이 실제로 git을 돌리는지 확인하지 못했다(명세 43 조사, 추정).
   - 설치 하위 명령(`pnpm add` 등)의 「바깥」 판정은 그대로다.
3. **xargs가 붙이는 자리 (`chat-auto.ts` `xargsCommand` 쪽, `chat-known.ts`의 값 모르는 인자 검사).**
   - xargs가 `VAR_PROGS`(git · find · fd · sed)에 낱말을 붙이면, 붙는 자리를 값을 모르는 낱말로 본다(`git "$x"`와 같은 「읽지 못한 명령」 카드).
   - xargs 뒤가 `env` · `command` · `nice` 같은 앞말뿐이라 프로그램을 모르면(`xargs env`) 「읽지 못한 명령」으로 본다. 지금은 읽기다.
   - `-I{}` · `-J` 꼴처럼 붙는 자리를 글자로 정한 줄은 그 자리만 본다.
   - 격리 대화의 금지 목록에는 넣지 않는다(② 남은 꼴은 「그대로 두기」, 2026-12-12 사용자). 계획 승인 전 격리 대화는 보통 판정을 쓰므로 이 고침으로 닫힌다.
4. **git `"$(…)"` 예외 좁히기 (`packages/core/src/chat-vars.ts` `unknownVarArg`).** 지금은 git이면 치환(`SUBST`)을 통째로 뺀다. 이것을 값 자리로 좁힌다. git의 낱말이 치환으로 시작하면 값을 모르는 낱말로 보되, 아래는 뺀다.
   - 값을 받는 옵션의 값: `-m` · `--message` · `-F` · `--file` · `--author` · `--date` · `--grep` · `--format` · `--pretty` · `--since` · `--until`, 그리고 전역 값 옵션(`GIT_VALUE`: `-C` · `-c` · `--git-dir` 등). `--message=$(…)`처럼 붙여 쓴 꼴도.
   - `--` 뒤의 낱말.
   - 치환 뒤에 리비전 꼴이 붙은 낱말(`$(…)..HEAD` · `$(…)...b` · `$(…)^` · `$(…)~2` · `$(…)@{u}`).
   - 치환 앞에 글자가 있는 낱말(`origin/$(…)` · `HEAD:$(…)`)은 옵션이 되지 못하니 지금처럼 본다.
5. **테스트.** 명세 43 재현 표의 「열림」 가운데 ①–④에 드는 줄을 테스트에 넣는다(`packages/core/src/chat-*.test.ts` · `apps/server/src/agentPolicy*.test.ts`). 흔한 줄이 그대로인 것도 넣는다: `git commit -m "$(cat <<EOF … EOF)"`, `git -C "$(git rev-parse --show-toplevel)" status`, `git log $(git merge-base a b)..HEAD`, `pnpm test`, `pnpm exec tsc --noEmit`, `uv run pytest`, `git ls-files | xargs wc -l`.

**완료 조건.**
- 명세 43 재현 스크립트(`.agents/notes/2026-12-10-command-verdict-holes.ts`)를 다시 돌려, ①–④에 드는 「열림」 줄이 「이미 닫힘」이 된다. 그 밖의 줄은 바뀌지 않는다.
- main과 나란히 견준 판정 비교에서 가벼워진 칸이 없다. 무거워진 칸 수를 PR 설명에 적는다(명세 43 어림: ① 10 · ② 6 · ③ 12, ④는 이 PR에서 센다).
- `pnpm type-check` · `pnpm test`가 초록이다.
- 독립 검토(Fable, 한도가 차면 Opus)를 받고 「높음」이 남지 않는다. 브리핑을 PR 설명에 남긴다(스킬 `rw-pr` 「고위험 PR 합치기」).

**하지 않을 것.**
- 명세 43에서 「그대로 둠」으로 정한 것은 고치지 않는다: `$_` · `${x::=}`, 격리 없는 중앙의 「우회」 카드, `gc --prune=now` · `update-ref <ref> <값>`(설계), 금지 목록 줄이기, 격리 대화의 금지 목록을 `"$(…)"` · `$_` · 별칭 · xargs로 지나가는 꼴(2026-12-12 사용자 「그대로 두기」).
- 앱 고치기 대화에 OS 격리를 넣지 않는다(할 일 58).
- 감추지 않은 `python3 -c` · `sh x.sh` · `mv`처럼 「실행」으로 카드 없이 도는 명령은 다루지 않는다(명세 43 범위 밖, 할 일 58과 함께 본다).
- 명령을 실제로 돌려 확인하지 않는다. 판정 함수에 글만 넣는다.

**건드릴 영역.** 고위험: `packages/core/src/chat-auto.ts` · `chat-vars.ts` · `chat-known.ts` · `chat-bypass.ts`(앞말을 함께 쓰는 만큼), 판정 테스트. `apps/server/src/agentPolicy.ts`는 테스트만 더하고, `APP_OWNED`가 안쪽 글을 보게 하는 데 코드가 필요하면 그만큼 고친다. 보호: 없음.

**승인.** 2026-12-12, 사용자가 이 글을 대화에서 본 뒤: 「승인」

끝: 2026-12-22 · 이룸 · #1193
