---
area: 노트와 자료
goal: 없음
summary: "새 개념노트의 틀을 한 곳에 두고, 새 라이브러리에도 개념노트 규칙을 넣습니다."
---
# 55 개념노트 틀을 한 곳에 두고, 라이브러리 틀에 개념노트 규칙을 넣는다

**목표.** 새 개념노트와 「/」 명령 「개념노트 틀」이 한 정본의 틀을 쓴다. 새로 만든 공유 라이브러리에서도 에이전트가 MCP `rules part:"concepts"`로 개념노트 규칙을 받는다.

- 지금 틀이 서버 `apps/server/src/conceptNotes.ts:219`(`CONCEPT_TEMPLATE`)와 화면 `apps/web/src/conceptCommands.ts:15`에 따로 적혀 있다.
- 지금 앱이 싣는 라이브러리 틀 `templates/shared-library/README.md`에는 `## concepts/` 절이 없다. `conceptRules`(`apps/server/src/agentRules.ts:53`)는 그 절이 없으면 README 전체(LaTeX 서식 설명)를 규칙으로 건넨다.

**바꿀 것.**
1. `packages/core`에 개념노트 틀 하나(`CONCEPT_TEMPLATE`)를 둔다. 서버는 그대로 쓰고, 화면 명령은 그 틀의 `## Definition` 아래에 커서 자리(`${}`)를 넣어 쓴다. 테스트가 둘이 같은 절 차례임을 본다.
2. `templates/shared-library/README.md`에 `## concepts/ — 개념노트 규칙` 절을 더한다. 내용은 고정한 소개 › 개념노트 규칙(`about/knowledge/organizing-rules.md`)의 지금 동작 네 줄을 그대로 옮긴다.
3. `conceptRules`: README에 `## concepts/` 절이 없으면 README 전체 대신 앱에 실린 틀 README의 그 절을 돌려주고, 「라이브러리 README에 concepts/ 절이 없어 기본 규칙을 줌」을 한 줄 붙인다.

**완료 조건.**
- 틀이 코드에 한 번만 적혀 있다(`grep`으로 확인).
- `concepts/` 절이 없는 README에서 `conceptRules`가 기본 규칙을 돌려주는 테스트, 절이 있으면 그 절만 돌려주는 테스트가 통과한다.
- `pnpm type-check` · `pnpm test` · `pnpm shots`가 초록이다. 새 개념노트와 「개념노트 틀」 명령이 넣는 글은 지금과 같다.

**하지 않을 것.**
- 사용자의 실제 공유 라이브러리 README를 고치지 않는다(보호: 공유 라이브러리의 서식).
- 틀의 절 구성 · 언어를 바꾸지 않는다. 문헌노트 · 연구노트 틀과 사용자가 고치는 종류별 틀은 다음 할 일 후보로 둔다.
- 고정한 앱 소개를 고치지 않는다.

**건드릴 영역.** 없음. `templates/shared-library/`는 앱이 새 라이브러리를 만들 때 쓰는 이 저장소의 틀이고, 사용자의 라이브러리가 아니다.

**승인.** 2026-12-11, 사용자가 이 글을 대화에서 본 뒤: 「추천대로 진행하자」, 다시 물었을 때 「진행하자」 · 「1,2둘다 진행하자」.

끝: 2026-12-11 · 이룸 · 이 PR
