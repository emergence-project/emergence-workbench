# .agents: 로컬 개발 지침과 기록

로컬 에이전트의 작업 지침 · 작업 방식 · 정리한 기록을 둔다(12/9, [목표](goals/2026-12-09-agents-boundary.md)). 앱 안 에이전트는 이 폴더가 아니라 고정 사본 `app-guide/`를 읽는다.

보호 기준은 「사용자가 정한 것인가」다. 「보호」는 사용자의 말이나 승인한 명세로만 고친다는 뜻이다.

| 폴더 | 역할 | 수준 |
|---|---|---|
| `rules/` | 원칙 | 보호 |
| `skills/` | 절차 | 보호 |
| `goals/` | 사용자가 정한 목표 (목표 · 까닭 · 하지 않을 것 · 승인) | 보호 |
| `reference/` | 개발 기준 (배포 계약 · 관리자 절차) | 보호 |
| `design/` | 디자인 시스템과 바꾼 기록. 화면을 고칠 때 함께 고친다 (12/9 사용자 결정) | 에이전트가 고침 |
| `specs/` | 목표를 이루는 방식 · 절차 · 순서 | 에이전트가 고침 (명세 규칙 `specs/README.md`만 보호) |
| `notes/` | 에이전트 기록 (옛 설계 문서 · 조사 결과) | 에이전트가 고침 |
| `todo.md` | 명세가 없는 할 일. 손으로 적는 할 일은 이 파일 하나다 (명세 133) | 에이전트가 고침 |
| `decisions.md` | 사용자의 지속 지시 가운데 지금 유효한 결정만 두는 결정 기록. 바뀐 결정은 그 자리를 고친다 | 보호 |

- 이 파일도 보호한다.
- 이 폴더 바로 아래에 새 파일이나 폴더를 두면 표에 줄을 더하고 수준을 정한다. 표에 없는 것이 있으면 `pnpm test`가 실패한다(`scripts/ci/protected.test.mjs`).
- 끝난 목표 · 명세는 같은 폴더의 `archive/`에 있다(`goals/archive/`, `specs/archive/`). 수준은 위 폴더를 따른다. 이력을 찾을 때만 읽는다.
- 보호 목록의 정본은 개발 원칙(`rules/development.md`)의 「Never changed without permission」이다. 이 표의 수준을 바꾸면 그 목록, Claude Code 묻기 규칙(`.claude/settings.json`), 앱의 고정 목록(`packages/core/src/protected-edit.ts`의 `FIXED_PROTECTED`)을 함께 바꾼다.
- 명세를 고치는 규칙은 `specs/README.md`에 있다.
