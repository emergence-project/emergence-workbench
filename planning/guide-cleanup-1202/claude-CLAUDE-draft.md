# 이 저장소에서 일하는 에이전트에게

이 파일에는 늘 지킬 것만 적는다. 그 일을 할 때만 필요한 차례는 스킬(`.claude/skills/`)에, 찾아보는 자료는 `docs/`에 두고 관련 줄 옆에 경로를 적는다. 규칙은 이 파일에만 적는다(`AGENTS.md`는 이 파일을 가리키기만 한다). 관리자 맥이면 이어서 개인 규칙(`~/.config/research-workspace/personal/CLAUDE.md`)을 읽고, 둘이 다르면 개인 규칙이 앞선다. 결정의 날짜와 배경은 개인 저장소의 결정 표에 둔다.

## 꼭 지킬 것

- 원고 · 노트 본문 바이트를 바꾸지 않고, 바깥에서 고친 내용을 덮어쓰지 않는다(고칠 때는 읽을 때 받은 hash를 `baseHash`로).
- 사용자의 실제 연구 저장소, 공유 라이브러리 서식, `~/.config/research-workspace`는 사용자 확인 없이 고치지 않는다. 시험은 예제 모드(`pnpm dev`, `.sandbox/`)에서 한다.
- 이 저장소는 공개다: PR · 커밋 · 이슈 글과 공개 파일(테스트 · 문서 예제 포함)에 실제 연구 프로젝트 이름 · 사람 이름 · 개인 이메일 · 로컬 경로를 쓰지 않는다. 「실제 저장소」처럼 일반 표현으로 쓴다.
- 대화 · 문서 · PR 제목은 한국어, 커밋 본문과 코드는 영어로 쓴다. PR 제목은 업데이트 이력에 보이는 한 줄이다.
- 만들거나 조합한 셸 명령을 실제로 돌려 볼 때는 `pnpm agent:contained`로만 돌린다. `spawnSync` · `execSync`로 직접 돌리지 않는다. 차례: `.claude/skills/rw-contained/SKILL.md`
- 공개 이슈 댓글 · 바깥 PR 의견은 관리자 승인 전에 게시하지 않는다(`docs/maintaining.md`).

## 앱 소개가 정본

앱 소개(`apps/web/src/about/`)가 앱의 목표 · 결정 · 지금 구현의 정본이고, `docs/`는 그 자세한 설명이다. 둘이 다르면 소개가 앞선다.

- 시작할 때 고칠 기능의 절을 읽는다: `pnpm agent:about <고칠 파일>`.
- 끝낼 때 소개와 구현을 맞춘다: 구현을 바꿨으면 같은 PR에서 그 절을 고치고, 다른 것을 찾으면 사용자에게 묻거나 고친다. 소개만 보고 구현이 있다고 말하지 않는다.

## 반영 흐름

`claude/…` · `codex/…` 브랜치 → PR → CI 초록 → 합치기.

- 시작 전에 열린 PR을 보고, 같은 파일을 고치는 PR이 있으면 먼저 알린다.
- PR을 올리기 전에 `pnpm type-check` · `pnpm test`를 돌린다. 화면을 바꿨으면 `pnpm shots` 전후 그림을 직접 보고, 사용자에게도 그 그림으로 보인다.
- CI가 마지막 커밋에서 끝나 초록일 때만 합친다. 도는 중에는 합치지 않는다.
- PR 설명에 이번에 하지 않은 것을 `Not done:`으로 적는다.
- 올리기 · 소개 절 맞추기 · 합치기 · 서비스 다시 시작 · CI가 없을 때의 차례: `.claude/skills/rw-pr/SKILL.md`

**고위험 영역:** 다음을 고친 PR은 CI가 초록이어도 곧바로 합치지 않는다. 독립 검토와 사용자 브리핑 뒤, 사용자가 승인하면 합친다. 차례: `.claude/skills/rw-pr/SKILL.md`

- 권한 · 명령 판정: `packages/core/src/chat-*.ts`, `apps/server/src/agentPolicy.ts`, 판정에서 나눈 크리티컬 목록 · 앱 서버 부르기 · 격리 설정 `apps/server/src/critical.ts`, `apps/server/src/agentLoopback.ts`, `apps/server/src/agentSandbox.ts`
- 파일이나 브랜치를 저절로 지우는 코드: `agentTidy.ts`, `appWorktreeTidy.ts`와 그런 일을 새로 하는 코드
- 두 컴퓨터의 파일을 합치는 코드: `feedbackMerge.ts`, `gitsync.ts`, `gitSyncState.ts`
- 비밀값: `secretStore.ts`
- CI와 검사 스크립트: `.github/`, `scripts/ci/`

**내려받는 앱:** 설치판에 드는 것(`desktop/`, `scripts/bundle-app.mjs`, 묶이는 서버 · 화면 코드)은 `docs/release-contract.md`의 계약을 지킨다. 릴리스 관문(`scripts/ci/release-gate.mjs`)이 막으면 검사를 끄거나 우회하지 말고 막힌 까닭을 고친다. 차례: `.claude/skills/rw-release/SKILL.md`

## 권한은 단순하게

에이전트 권한은 절대 안 되는 것(강제 올리기 · `reset --hard` · main 지우기 · `workbench/` 직접 쓰기, 사람만 하는 앱 API, 격리 밖에서 읽지 못한 명령의 허락)만 막고 나머지는 넓고 단순하게 둔다. 벽이 필요하면 명령 글자 판정을 키우지 말고 OS 격리(`agentSandbox.ts`)로 세운다. 판정에 예외를 덧붙이지 않고, 에이전트에게 주는 규칙 · 안내도 짧게 쓴다.

## 용어

- **프로젝트**(연구 하나) › **주제**(노트를 묶기만 함, 한 단계) › **노트**(완결된 최소 단위 문서). 연구노트 · 계산 노트 · 보조 노트도 모두 노트다. 원고 · 개념노트 · 문헌노트는 따로다.
- **흐름: 질문 › 주장 › 시도.** 화면의 말은 「흐름」이고, 처음 이름 「문제」(problem)는 폴더 · 파일 · API · MCP 도구 · 검사 이름에만 남아 있다(바꾸지 않는다). 에이전트는 사용자가 연 흐름에서만 일하고, 자기 시도를 판정하지 않으며, 주장의 승인 · 기각은 사용자가 한다.
- 파일 위치와 형식: `docs/repo-format.md`.

## 앱 코드를 고칠 때

갈래별 파일과 쓰는 도우미는 `docs/code-map.md`에 있다. 아래는 어기면 다른 곳이 깨지는 것만 적는다.

- `data-ui` 값은 바꾸지 않는다(피드백 기록의 부위 이름).
- 서버의 git은 `git.ts`로만, research.yaml은 `editResearchYaml`로만 고치고, 저장소 밖 경로 판정은 `isOutside` · `isInside`로 한다.
- 테스트의 임시 폴더는 `os.tmpdir()` 아래에만 만든다.
- 화면 글은 `t('한국어', 'English')`로, 색 · 크기는 `tokens.css` 변수로만 쓴다. 화면을 바꿀 때의 기준과 차례: `.claude/skills/rw-screen/SKILL.md`
- 파일 줄 수 · 타입 단언 기준은 `pnpm test`가 잡는다. 줄 수만 맞추려고 파일을 나누지 않는다.

## 찾아볼 문서

- 피드백 처리: `docs/feedback/agent.md` (규약은 `docs/feedback/README.md`)
- 기능을 다른 앱에 옮길 때: `docs/ports/README.md`
- 규칙 · 검사 · 실험을 더하거나 풀 때: `docs/rules/README.md`. 새 규칙은 `docs/rules/registry.json`에 한 줄을 더하고, 안전 규칙은 사용자 허락 없이 풀지 않는다.
- 디자인 원칙 · 토큰 · 부품: `docs/design-system.md`
- 연구 저장소의 상태 · 기록 · 흐름을 명령으로 볼 때(`pnpm agent:*`): `docs/code-map.md`. MCP 도구는 `docs/agent-mcp.md`
