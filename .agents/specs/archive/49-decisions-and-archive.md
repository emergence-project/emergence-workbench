# 49 결정 기록과 끝난 목표 · 명세의 자리

상위 목표: [goals/2026-12-09-agents-boundary.md](../../goals/2026-12-09-agents-boundary.md)

**목표.** 사용자의 지속 지시가 한 파일에 말 그대로 쌓인다. 끝난 목표 · 명세는 에이전트가 평소에 읽지 않는 곳으로 빠진다. `.agents/` 바로 아래에 폴더 표에 없는 것이 생기면 검사가 막는다.

**바꿀 것.**
1. **결정 기록 `.agents/decisions.md`.**
   - 사용자가 「앞으로 ~해」 · 「~하지 마」라고 한 대화에서 에이전트가 한 줄을 덧붙인다: `- D<번호> · <날짜> · 「사용자의 말」 · <곳>`.
   - 옛 줄은 지우거나 고치지 않는다. 결정이 바뀌면 그 줄 아래에 `  - 바뀜: D<번호>`만 단다.
   - 빈 파일로 시작한다.
2. **CI 검사.** PR의 바탕(`origin/main`)과 견주어 옛 줄이 같은 차례로 그대로 있는지 본다. 새 줄과 `바뀜:` 줄만 더할 수 있다.
3. **`archive/` 폴더.**
   - 목표나 명세가 끝나면 파일 끝에 `끝: <날짜> · <이룸 | 바뀜 | 그만둠> · <PR이나 새 파일>`을 달고, 같은 폴더의 `archive/`로 옮긴다.
   - 명세는 에이전트가 할 일을 끝낼 때 옮긴다. 남길 결정은 먼저 결정 기록에 적는다.
   - 목표는 사용자의 말을 받아 옮긴다.
   - 에이전트는 `archive/`를 이력을 찾을 때만 읽는다. 이 규칙을 `.agents/README.md`와 `specs/README.md`에 적는다.
   - 지금 끝난 명세 39 · 40 · 48을 `specs/archive/`로 옮긴다. 옛 목표 `2026-12-04-guide-harness.md`는 할 일 42의 새 목표와 함께 `goals/archive/`로 옮긴다.
4. **보호.**
   - `.agents/decisions.md`를 네 곳에 더한다: 보호 목록, 묻기 규칙(`.claude/settings.json`), `FIXED_PROTECTED`, 폴더 표.
   - `goals/archive/`는 `goals/` 아래라 그대로 보호된다. `specs/archive/`는 에이전트가 고친다.
5. **(제안 ①)** `protected.test.mjs`에 검사를 더한다: `.agents/` 바로 아래의 파일 · 폴더가 모두 폴더 표에 있는지 본다.
6. **(제안 ②)** 개발 원칙 「허락 없이 고치지 않는 것」에 한 문장을 더한다: 「명세의 허락은 승인한 때의 글까지다.」

**완료 조건.**
- 옛 줄을 고치거나 지운 시험 커밋에서 CI가 실패한다.
- `specs/` · `goals/` 바로 아래에 끝난 것이 없다.
- 표에 없는 것을 `.agents/` 아래에 두면 `pnpm test`가 실패한다.
- `decisions.md`가 보호 장치 세 곳에 같은 차례로 있다.
- `pnpm type-check` · `pnpm test`가 통과한다.

**하지 않을 것.**
- `app-guide/`와 고정한 소개는 고치지 않는다.
- 에이전트의 판단은 결정 기록에 적지 않는다.
- `archive/`를 주기적으로 지우지 않는다.
- STATUS 「지금 상황」의 결정 줄은 이번에 옮기지 않는다.

**건드릴 영역.**
- 보호: `.agents/README.md`, `.agents/specs/README.md`, `.agents/rules/development.md`, `.agents/decisions.md`, `.agents/goals/`(옮기기와 새 목표), `.claude/settings.json`, `scripts/ci/`
- 고위험: `scripts/ci/`. 그래서 독립 검토를 받은 뒤 사용자에게 알리고 합친다.

**승인.** 2026-12-10, 사용자가 이 글을 대화에서 본 뒤: 「archvie가 나을 것 같아.」, 「승인할게.」

고침: 2026-12-10 · `.github/workflows/ci.yml`의 문서만 바뀐 PR 예외에 `.agents/decisions.md`를 더함(건드릴 영역에 `.github/`를 넓힘) · `decisions.md`만 고친 PR에서 검사가 돌지 않아서(독립 검토 「높음」). 사용자: 「고치고 합쳐」.

끝: 2026-12-10 · 이룸 · #1166 · #1167 · #1168
