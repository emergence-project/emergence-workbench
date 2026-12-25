---
area: [앱 문서, 지침]
goal: 2026-12-09-agents-boundary
summary: "에이전트의 지침과 기록을 `.agents/`로 모으고, 하위 폴더마다 보호 수준을 둡니다."
---
# `.agents/`와 `docs/`의 경계를 나누고 보호 수준을 하위 폴더별로 둠

**목표.** 로컬 지침과 기록을 맨 위 파일과 `.agents/`로 모으고, `.agents/`의 하위 폴더마다 보호 수준을 둔다. 보호 기준은 「사용자가 정한 것인가」다.

**바꿀 것.**
1. **`.agents/`의 구조와 보호 수준.** `.agents/README.md`에 이 표를 둔다. 「보호」는 사용자의 말이나 승인한 명세로만 고친다는 뜻이다.

   | 폴더 | 역할 | 수준 |
   |---|---|---|
   | `rules/` | 원칙 | 보호 |
   | `skills/` | 절차 | 보호 |
   | `goals/` | 사용자가 정한 목표 (목표 · 까닭 · 하지 않을 것 · 승인) | 보호 |
   | `reference/` | 개발 기준 (디자인 시스템 · 배포 계약 · 관리자 절차) | 보호 |
   | `specs/` | 목표를 이루는 방식 · 절차 · 순서 | 에이전트가 고침 |
   | `notes/` | 에이전트 기록 (옛 설계 문서 · 조사 결과) | 에이전트가 고침 |

2. **옮기기.**
   - PR 1: `goals/` → `.agents/goals/`, `specs/` → `.agents/specs/`. 목표 파일에는 「방식:」 줄로 명세 링크를 둔다.
   - PR 2: `docs/design-system.md` · `docs/design-system-changelog.md` · `docs/release-contract.md` · `docs/maintaining.md` → `.agents/reference/`, `docs/specs/` → `.agents/notes/designs/`. 할 일 44도 이것으로 끝난다.
3. **명세 규칙(`specs/README.md`).** 에이전트는 명세의 방식과 절차를 고칠 수 있고, 고친 뒤 한 줄로 알린다. 다만 다음 셋은 먼저 묻는다.
   - 상위 목표나 「하지 않을 것」에 닿는 변경
   - 보호 · 고위험 영역을 새로 건드리는 변경
   - 완료 조건을 바꾸는 변경
4. **보호 장치 세 곳.** `.agents/`를 통째로 보호하던 것을 `rules/` · `skills/` · `goals/` · `reference/`로 나눈다.
   - 앱의 고정 보호 목록(`FIXED_PROTECTED`)과 그 테스트(`protected.test`)
   - Claude Code 권한(`.claude/settings.json`)
   - CI가 읽는 보호 목록(`.agents/rules/development.md`)
5. **참조 맞추기.** `appupdate.ts`의 경로 패턴, `ci.yml`의 예외, 코드 주석, `rw-pr`, `CODEOWNERS`, `desktop.yml`, `STATUS.md`의 경로를 바꾼다. 고위험 파일은 주석과 경로만 바꾸고 동작은 그대로 둔다.

**완료 조건.**
- 맨 위에 `goals/` · `specs/`가 없다.
- `docs/`에 로컬 전용 지침이 없다.
- 표의 수준이 보호 장치 세 곳에 그대로 들어 있다.
- `pnpm type-check` · `pnpm test`가 통과한다.
- 끊긴 참조가 없다. 고정한 소개 · `app-guide/`의 낡은 링크만 예외로 두고, 할 일 45에 적는다.

**하지 않을 것.**
- 결정 기록(`decisions.md`)은 따로 명세를 쓴다(할 일 49).
- 앱이 아직 `docs/`에서 읽는 네 파일은 옮기지 않는다(할 일 50).
- `CONTRIBUTING.md` · `SECURITY.md` · `PRIVACY.md`는 그대로 둔다.

**건드릴 영역.** 보호: `.agents/`, `goals/`, `specs/`, `.claude/settings.json`. 고위험: `scripts/ci/`, `.github/`(주석과 경로만).

**승인.** 2026-12-09, 사용자가 이 글을 대화에서 본 뒤: 「명세서 저장하고, 다른 작업자가 이어서 한데, 작업을 정리하고, 푸쉬해줘」. 정한 것: 「goals와 specs 모두 .agents 안에 있는 게 맞을 것 같은데」, 「응 폴더로 나누는 걸로 가자」(목표는 보호, 방식은 명세로). 「보호」 수준의 `reference/`, `design-system.md` 옮기기, 결정 기록을 따로 두기는 에이전트 추천을 그대로 받았다.

## 이어받는 사람에게 (12/9 조사)

- **`docs/`의 39개 파일을 읽는 사람으로 나눈 결과.**
  - 앱이 실행 중에 읽음: `agent-delegated-work.md`(`tasks.ts` `RULES_DOC`), `repo-format.md`(`agentStatus.ts`), `rules/registry.json`(`ruleRegistry.ts`), `names.yaml`(`names.ts`, `bundle-app.mjs`가 묶음). `note-proofread.md`는 MCP `rules` 도구가 가리킨다. 이 넷은 소개로 옮기지 못한 남은 것이다(할 일 50).
  - 사용자 · 기여자 문서: `install-*`, `mac-setup*`, `agent-mcp*`, `ports/`(소개가 GitHub 링크로 엶, `apps/web/src/about/code.tsx` `portUrl`), `tutorial-material/`, `images/`(README 그림), `feedback/`(`agent.md`는 소개 절을 가리키기만 함, 12/4 D2).
  - 로컬 개발만 읽음(옮길 것): `design-system.md` · `design-system-changelog.md`, `release-contract.md`, `maintaining.md`, `specs/`(옛 설계 3개).
- **옮기면 낡는 고정 참조(고치지 않고 할 일 45에 적음).** `docs/design-system.md`는 소개 6곳(`about/design.tsx`, `about/symbolTables.tsx`, `about/design/*.md`), `release-contract`는 소개 2 · `app-guide` 1, `maintaining`은 소개 1 · `app-guide` 1, `docs/specs`는 소개 1, `goals/`는 소개 3 · `app-guide` 1, `specs/`는 소개 2.
- **코드가 가리키는 경로(바꿀 것).**
  - `docs/specs/`: `agentPolicy.ts`, `agentSandbox.ts`, `chat-known.ts`와 그 테스트(고위험, 주석만), `scripts/shots/shots.mjs:588`.
  - `release-contract.md`: `.github/workflows/desktop.yml`, `scripts/ci/release-gate.mjs`, `scripts/ci/desktop-smoke.mjs`, `feedbackRelay.ts`, `starter.ts`, `protectedEdit.test.ts`.
  - `maintaining.md`: `.github/CODEOWNERS`, `appupdate.ts`, `FeedbackMode.tsx`, `feedbackFormat.ts`.
  - `design-system.md`: 화면 코드 주석 여럿, `plugins/proposals/mcp.ts`의 프롬프트 글.
  - `goals/` · `specs/`: `appupdate.ts`의 `NOT_APP` · `WEB_ONLY`, `FIXED_PROTECTED`, `.claude/settings.json`, `protected.test.mjs`, 소개 › 개발 원칙의 영어 보호 줄(고정이라 할 일 47의 충돌과 겹침).
- **보호 장치의 사실.**
  - Claude Code 권한은 「묻기(ask)」가 「허용(allow)」보다 앞선다. 그래서 `Edit(/.agents/**)`에 예외를 열지 못하고, 보호할 하위 폴더만 적어야 한다.
  - `FIXED_PROTECTED`는 `.agents/`를 「설정에서 빼지 못하는 경로」로 박아 두었다(`packages/core/src/protected-edit.ts:44`). 이 목록과 `protected.test.mjs`, `settings.json`의 순서는 서로 같아야 테스트가 통과한다.
  - CI `protected`는 경로 앞부분이 같으면 보호로 본다(`scripts/ci/protected.mjs` `isProtected`). 목록은 main의 `.agents/rules/development.md`에서 읽는다. 그래서 보호를 푸는 PR도 자기 자신은 옛 목록으로 검사받는다.
  - 소개 › 개발 원칙의 영어 보호 줄이 한국어 목록과 같기를 테스트가 요구하고, 소개를 고치면 소개 조각이 필요하다(#1158에서 겪음). 소개는 고정이라 이 충돌은 할 일 47이다.
- **ci.yml.** `.agents/skills`는 `.md`여도 전체 검사를 돈다(`highRisk.test.ts` · `centralRules.test.ts`가 `rw-pr`을 읽음). `.agents/goals` · `.agents/specs`만 바뀐 PR은 문서 PR로 남게 예외를 확인한다.

## 고침

- 고침: 2026-12-09 · 디자인 문서 둘(`design-system.md` · 바꾼 기록)을 `reference/`가 아니라 새 폴더 `.agents/design/`(에이전트가 고침)에 둠 · 화면 PR이 자주 고치고 화면 기준 검사가 이 문서를 고치라고 시킴. 사용자: 「옮기고 보호 풀기」.
- 고침: 2026-12-09 · 폴더 표(`.agents/README.md`)와 명세 규칙(`.agents/specs/README.md`)을 보호 목록에 더하고, 명세 규칙의 글을 3보다 조임 · 독립 검토가 명세 규칙이 열려 있으면 에이전트가 스스로 허락을 넓힐 수 있음을 찾음. 사용자: 「받아들이고 합치기」.
- 고침: 2026-12-09 · 소개 › 개발 원칙의 영어 보호 줄을 견주는 검사(`scripts/ci/protected.test.mjs`)를 뺌 · 고정한 소개와 부딪힘(할 일 47). 사용자: 「추천대로 빼자」.
- 고침: 2026-12-09 · 화면 그림의 지어낸 예시 파일 이름(`scripts/shots/shots.mjs`)은 바꾸지 않음 · 바꾸면 그림이 달라짐.

끝: 2026-12-10 · 이룸 · #1162 · #1163 · #1164 · #1166
