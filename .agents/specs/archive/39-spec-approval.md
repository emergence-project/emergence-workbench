---
area: 앱 문서와 지침
goal: 없음
summary: "목표 · 명세 · 할 일의 자리를 나누고, 명세를 승인하면 합치기까지 승인한 것으로 봅니다."
---
# 작업 명세를 specs/에 두고, 명세 승인을 합치기 승인으로 삼음

**목표.** `goals/`(앱이 가질 목표 기능, 증류의 재료) · `specs/`(작업 명세) · `STATUS.md`(할 일 한 줄과 명세 링크)를 나눈다. 사용자가 명세를 승인하면 고치기와 합치기의 승인이다. 에이전트는 끝에 합치기를 다시 묻지 않는다.

**바꿀 것.**
1. `specs/README.md`: 명세의 꼴, 명세 파일이 필요한 일과 대화 명세로 충분한 일(피드백 · 자잘한 수정).
2. `.agents/rules/working.md`: 승인한 명세(파일 또는 대화)가 고치기와 합치기의 승인이다. 일하는 중에 묻는 셋째를 「명세에 없던 일이나 영역」으로 바꾼다.
3. `.agents/skills/rw-pr/SKILL.md` 「고위험 PR 합치기」: 완료 조건을 채우고 검토에 높음이 남지 않으면 브리핑을 PR 설명에 남기고 초록에 합친다. 명세와 달라졌거나, 높음이 남았거나, 판정이 가벼워졌으면 그것만 묻는다.
4. `STATUS.md`: `goals/` · `specs/`의 규칙 줄, 할 일 39.
5. 코드: 보호 목록에 `specs/`(`.agents/rules/development.md`, `FIXED_PROTECTED`, `.claude/settings.json`, `scripts/ci/protected.test.mjs`, 소개 › 개발 원칙의 영어 보호 목록 한 줄). `apps/server/src/appupdate.ts`의 `NOT_APP` · `WEB_ONLY`에 `specs/`와 그 테스트.
6. 메모리 `merge-without-asking.md`를 `rw-pr`을 가리키는 한 줄로.

**완료 조건.**
- `working.md` · `rw-pr`에 「끝에 합치기를 다시 묻는다」로 읽히는 문장이 없다.
- 명세의 꼴은 `specs/README.md` 한 곳에만 있다.
- `specs/` 파일을 고치면 보호 경로로 묻고, CI `protected`가 `허락:` 줄을 요구한다.
- `specs/`만 바뀐 새 버전은 앱을 다시 켜지 않는다.
- `pnpm type-check`, `scripts/ci` 테스트, `appupdate` · `protectedList` · `protectedEdit` 테스트가 통과한다.
- Opus 독립 검토에 높음이 남지 않는다.
- PR이 초록이면 묻지 않고 합치고 앱을 다시 켠다.

**하지 않을 것.** `goals/` 파일을 옮기거나 고치지 않는다. `app-guide/`(고정)를 고치지 않는다. 앱 소개는 영어 보호 목록 한 줄 말고 고치지 않는다. `highRisk.ts`와 `AGENTS.md`를 고치지 않는다.

**건드릴 영역.** 보호: `.agents/`, `.claude/`, `apps/web/src/about/principles/`(한 줄), `specs/`. 고위험: `scripts/ci/`.

**승인.** 2026-12-09, 사용자가 이 명세를 대화에서 본 뒤(피드백 · 자잘한 수정의 세 갈래를 더한 판): 「응 그렇게 따로 두자」, 「그리고 코드를 맞추자」, 「응 그렇게 진행해」.

끝: 2026-12-10 · 이룸 · #1158
