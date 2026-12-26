---
area: 앱 문서
goal: 없음
summary: "고정했던 앱 소개를 다시 고치는 문서로 되돌리고, 그동안 생긴 어긋남을 고칩니다."
---
# 소개 고정을 풀고 앱 소개를 정돈함

**목표.** 12/9에 고정한 앱 소개를 다시 고치는 문서로 되돌린다. 고정 동안 생긴 어긋남을 고치고, 보류한 할 일 9 · 17 · 37 · 50을 끝낸다.

**바꿀 것.** PR 넷으로 나눈다.
- PR 1 고정 풀기.
  - 로컬 지침: `AGENTS.md`, `.agents/rules/development.md`, `.agents/skills/rw-pr/SKILL.md`에서 「소개는 고정」 · 「(소개 고정 동안 멈춤)」 · 「소개 조각 멈춤」을 12/9 전 규칙으로 되돌린다.
  - 앱 안 에이전트: `agentPrompts.ts` · `aboutGuide.ts` · `centralOpen.ts` · `mcpChats.ts`의 「소개는 고정이니 고치지 말라」 안내를 「동작이 바뀌면 같은 PR에서 소개 절을 고친다」로 되돌린다. `appWorktree.ts`의 `THIS_APP.about`을 `true`로 되돌려 `app_submit`이 소개 조각을 다시 적는다. `app-guide/`에서는 소개 고정을 말하는 줄만 같이 고친다(`AGENTS.md` 22줄, `rules/development.md` 18–19줄, `skills/rw-pr/SKILL.md` 11줄).
  - `STATUS.md`: 「보류: 소개 고정」 표시와 「지금 상황」의 고정 문장.
- PR 2 어긋남 고치기. 고정 뒤 합친 동작 PR(명세 51 · 52 · 54 · 55 · 56, #1173–#1178 · #1184–#1187)과 STATUS에 적힌 어긋남(지식 지도의 색 수, 지식 점검의 레일 · 알림 종 수)을 소개 절에 맞춘다.
- PR 3 결정 양식(할 일 17). 할 일 17의 꼴대로 소개 파서(`packages/core/src/about-md.ts`)와 소개 테스트를 고치고, 소개 절의 결정 줄을 새 꼴로 고친다.
- PR 4 소개 정본을 `docs/`로(할 일 9 · 50). 소개의 `.md` 절을 `docs/`로 옮기고 앱이 빌드할 때 묶는다. 앱이 `docs/`에서 읽는 네 파일은 그 자리에서 소개의 일부가 되므로 할 일 50도 끝난다. 이름표 넷을 `docs/names.yaml`로 합치고, 「소개와 `docs/`가 다르면 소개가 앞선다」 규칙을 없앤다.
- 끝으로 `STATUS.md`에서 할 일 9 · 17 · 26 · 37 · 50을 지운다.

**정한 것 (에이전트가 고른 기본값, 사용자가 바꿀 수 있다).**
1. 앱 안 지침 떼어 두기(`app-guide/`)는 그대로 둔다. 앱 안 에이전트와 소개 › 원칙은 계속 고정 사본을 읽는다. 로컬 지침과 합치는 일은 이 명세 밖이다.
2. 앱 기능의 결정은 할 일 17대로 그 소개 절의 「결정」에 둔다. `.agents/decisions.md`에는 사용자의 지속 지시만 둔다(명세 49).
3. 소개 › 원칙(`apps/web/src/about/principles/`)은 보호 경로라 PR 4에서 옮기지 않고 그 자리에 둔다.
4. 할 일 37의 남은 일(이 맥의 `other-apps.yaml`에 한 줄 넣기)은 맥에서 사용자가 하거나 맥의 Claude Code에 맡긴다. 이 저장소의 PR이 아니다.

**완료 조건.**
- C1. 로컬 지침 · 앱 안 프롬프트 · `app-guide/` 어디에도 「소개는 고정」 안내가 남지 않는다. `app_submit`이 소개 조각을 적는다(테스트로 확인).
- C2. 명세 51 · 52 · 54 · 55 · 56의 동작이 소개 절과 맞는다.
- C3. 결정 줄이 새 꼴이고, 꼴이 틀리면 소개 테스트가 실패한다.
- C4. 소개의 `.md` 절이 `docs/`에 있고, 옮기기 전후의 `pnpm shots` 그림이 같다.
- C5. PR마다 CI가 초록이다.

**하지 않을 것.**
- 앱 안 지침을 로컬 `.agents/`와 합치지 않는다.
- 소개의 글을 새로 다시 쓰지 않는다. 어긋난 곳과 결정 줄만 고친다.
- PR은 초안으로 열고 합치지 않는다. 합치기는 사용자가 한다.

**건드릴 영역.**
- 보호: `AGENTS.md`, `.agents/rules/development.md`, `.agents/rules/management.md`, `.agents/skills/rw-pr/`, `.agents/goals/2026-12-09-agents-boundary.md`, `app-guide/`. PR 3 · 4에서 소개 검사 경로가 바뀌면 `scripts/ci/`.
- 고위험: `apps/server/src/appWorktree.ts`(합치기 관문 파일, `about` 값 한 줄), `.agents/rules/development.md`(판정에서 나눈 파일), `scripts/ci/`(CI와 검사 스크립트). 고위험 PR은 독립 검토를 받는다(`rw-pr`).

**다른 PR과 겹침.** #1134(`development.md` · 소개 › 개발 원칙), #1188(`rw-pr` 스킬), #1190(`STATUS.md`)이 같은 파일을 고친다. PR 1은 셋이 합쳐진 뒤의 main 위에 맞춘다.

**승인.** 2026-12-12, 사용자: 「명세 승인」

**고침.** 2026-12-12 PR 1의 독립 검토가 고정 문구가 남은 보호 파일 세 곳(`.agents/rules/management.md` 7줄, `.agents/goals/2026-12-09-agents-boundary.md`의 「하지 않을 것」, `app-guide/README.md`)을 찾았다. 건드릴 영역에 더하고 PR 1에서 고친다. 사용자: 「고치자.」

**남은 일.** 옛 할 일 9 · 17 · 37 · 50을 이 명세로 묶었다. 9와 50은 끝났고 17과 37이 남았다(`.agents/todo.md`). (2026-12-24에 할 일 목록에서 옮김)
