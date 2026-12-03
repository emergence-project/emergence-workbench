# 지금 CLAUDE.md를 세 층으로 나누기 (12/3 초안)

층은 「누가 읽게 만드느냐」로 나눈다.

- **늘**: 하네스가 매번 싣는다. `CLAUDE.md`(Codex는 `AGENTS.md`).
- **반드시**: 하네스가 상황에 맞춰 자동으로 싣는다. `.claude/rules/<이름>.md`에 `paths`를 적으면 맞는 파일을 다룰 때만 실린다(Claude Code 공식 문서). 훅 · CI 검사도 이 층이다.
- **판단**: 에이전트가 「언제 읽는지」 한 줄을 보고 읽는다. 스킬(`.claude/skills/`), `docs/`의 문서.
- **검사**: 글이 없어도 검사가 잡으니 글에서 뺄 수 있는 것. 검사가 내는 오류 문구가 안내를 맡는다.

확인한 사실(12/3): `.claude/skills/` · `.claude/rules/` · `docs/code-map.md` · 하위 폴더의 `CLAUDE.md` · `AGENTS.md`는 아직 없다. 아래에서 「새로」라고 적은 곳이다. 나머지 `docs/` 파일은 있다.

## 1. 늘 (CLAUDE.md에 남김)

| 지금 절 | 내용 | 초안에서 |
|---|---|---|
| 꼭 지킬 것 | 원고 · 노트 본문, `baseHash`, 실제 저장소 · 공유 라이브러리 · `~/.config` | 「허락 없이 고치지 않는 것」에 있음 |
| 꼭 지킬 것 | 언어: 대화 · 문서 · PR 제목은 한국어, 커밋 본문과 코드는 영어 | 「일하는 법」(새로)에 한 줄 |
| 꼭 지킬 것 | PR 전에 `pnpm type-check` · `pnpm test`, 화면이면 `pnpm shots` | 「일하는 법」에 한 줄 |
| 앱 소개가 정본 | 소개가 정본이고 다르면 소개가 앞선다. 시작할 때 `pnpm agent:about <파일>`, 끝낼 때 소개와 구현을 맞춘다 | 「일하는 법」에 두세 줄 |
| 반영 흐름 | 뼈대: `claude/…` · `codex/…` 브랜치 → PR → CI 초록 → 합치기. 작업 중 확인은 `pnpm dev`(예제 모드) | 「일하는 법」에 한 줄 |
| 반영 흐름 | 고위험 영역 목록 다섯 줄과 표지(`**고위험 영역` … `**내려받는 앱`) | 그대로 둔다. `highRisk.test.ts` · `centralRules.test.ts`가 CLAUDE.md에서 이 구간을 잘라 읽는다 |
| 반영 흐름 | 공개 저장소: PR · 커밋 · 공개 파일에 실제 프로젝트 이름 · 사람 이름 · 개인 이메일 · 로컬 경로를 쓰지 않는다 | 「일하는 법」에 한 줄. 어기면 되돌릴 수 없다(공개됨) |
| 관리자 개인 규칙 | 개인 `CLAUDE.md`를 다음에 읽고, 다르면 개인 규칙이 앞선다 | 「독자별 지침」에 있음 |
| 용어 | 프로젝트 › 주제 › 노트, 화면의 「흐름」 = 코드의 `problem` | 「일하는 법」 또는 앱 소개 문장 아래에 한두 줄. 코드만 보고는 알 수 없는 이름 차이라 남긴다 |
| 생성한 명령 | 에이전트가 만든 셸 명령을 실제로 돌릴 때는 `pnpm agent:contained`로만 | 한 줄. 계기가 파일이 아니라 행동이라 `paths` 규칙으로 걸 수 없다. 어기면 디스크를 채운 사고(11/26)가 있었다 |
| (없음) | 자세한 문서 목록: 파일마다 「언제 읽는지」 한 줄 | 「일하는 법」 끝(새로) |

## 2. 반드시 (`.claude/rules/`, `paths`로 자동)

| 규칙 파일 (새로) | `paths` | 담을 것 (지금 절에서) |
|---|---|---|
| `screen.md` | `apps/web/src/**` | 화면 기준의 핵심(색 · 값 · 부품 · 기호 · 배치), `pnpm shots`와 전후 그림 보이기, `pnpm test:browser` 사례 더하기, 구조만 옮기면 shots `cmp`, 기호를 바꾸면 소개 「기호와 의미」, `data-ui` 바꾸지 않기 · `uiNames.en.json`, 화면 글은 `t()`. 본문은 `docs/design-system.md`를 가리킨다 |
| `web-code.md` | `apps/web/src/**/*.ts*` | 코드 지도의 화면 쪽: `queries.ts` · `invalidationKeys`, `globalPages.tsx`, `router.ts`, `api/<갈래>.ts`, 스타일 파일 차례, 초안을 쥐는 곳(`draftMap` · `useUnsent`), `RecordBoard.tsx` |
| `server-code.md` | `apps/server/src/**` | 코드 지도의 서버 쪽: `routes/<갈래>.ts` 등록, `scheduler.ts` `repeat`, `ConflictError`, `editResearchYaml`, `isOutside` · `isInside`, `git.ts`, `statusFor`, 테스트(`testkit.ts`, `os.tmpdir()`만) |
| `contract.md` | `packages/core/src/contract/**`, `apps/server/src/contract.ts`, `apps/web/src/api/**` | API 계약: zod, `parseBody`, `replies`, `ErrorReply`, `import type`, `knownOnly` |
| `about.md` | `apps/web/src/about/**` | 소개 절 파일 모양(`ko` · `en`, `.md` 절의 `summary` · `code`), PR 번호 조각 `prs/<번호>.json`, 「소개: 그대로 — 이유」, 이식 안내서 짝(`port:`) |
| `high-risk.md` | 고위험 목록의 파일들(`chat-*.ts`, `agentPolicy.ts`, `critical.ts`, `agentLoopback.ts`, `agentSandbox.ts`, `agentTidy.ts`, `appWorktreeTidy.ts`, `feedbackMerge.ts`, `gitsync.ts`, `gitSyncState.ts`, `secretStore.ts`, `.github/**`, `scripts/ci/**`) | 고위험 검토 절차(Fable 독립 검토, Opus 대체, 판정 차이, PR 설명, 브리핑 네 가지, `High-risk area:` 줄, 승인 뒤 합치기). 권한 판정 파일이면 「권한은 단순하게」(예외 덧붙이지 않기, 벽은 OS 격리로) |
| `release.md` | `desktop/**`, `scripts/bundle-app.mjs` | 내려받는 앱: `docs/release-contract.md`, 관리자에게 보내는 기능은 꺼 둠, 공용 OAuth 예외, 관문을 끄거나 우회하지 않기 |
| `plugins.md` | `packages/core/src/plugins/**`, `apps/*/src/plugins/**` | 내장 플러그인: 등록부 둘, `config.yaml` `plugins:`, 본체와 확장의 경계(소개 › 본체와 확장) |
| `repo-format.md` | 형식을 읽고 쓰는 서버 파일(예: `apps/server/src/workbench.ts`, `researchYaml.ts`, `commentsRead.ts`, `tasks.ts`) | 형식을 바꾸면 `docs/repo-format.md`도 고친다 |
| `guides.md` | `CLAUDE.md`, `AGENTS.md`, `.claude/**`, `docs/rules/**` | 규칙은 CLAUDE.md에만(AGENTS.md는 가리키기만), 새 규칙은 `docs/rules/registry.json`에 한 줄, 안전 규칙은 사용자 허락 없이 풀지 않기 |

## 3. 판단 (스킬 · 문서, 「언제」 한 줄)

| 곳 | 언제 | 담을 것 (지금 절에서) |
|---|---|---|
| 스킬 `rw-pr` (새로) | PR을 올리거나 합칠 때 | 열린 PR 확인 · 같은 파일 알리기, 묶기 · 나누기 기준, `Not done:` 줄, CI가 돌지 않는 경우(문서만 · Actions 분량), TeX는 맥에서, 합친 뒤 `service:restart` 또는 앱 폴더가 10분 안에 받음(`zsh scripts/service.sh where`) |
| 스킬 `rw-contained` (새로) | 생성한 명령을 실제로 돌려 검증할 때 | 실행기가 하는 일, `--jobs` · `--parallel`, 남은 프로세스 · 공간 확인, 하위 에이전트에 맡길 때 |
| `docs/code-map.md` (새로) | 어느 파일을 고칠지 찾을 때 | 코드 지도 중 위 규칙으로 가지 않은 것, `agent:*` 명령(status · check · feedback · problem · records · answer), `GET /api` |
| `docs/repo-format.md` (있음) | 연구 저장소 파일을 직접 읽고 쓸 때 | 용어 절의 나머지(노트 폴더 위치, 옛 배치, 흐름의 판정 · 방향 보고) |
| `docs/agent-mcp.md` (있음) | MCP 도구를 쓰거나 고칠 때 | MCP 입구 설명 |
| `docs/feedback/README.md` (있음) | 피드백을 처리하거나 규약을 고칠 때 | 피드백 규약, `cases.json`부터 |
| `docs/ports/README.md` (있음) | 기능을 다른 앱에 옮길 때 | 이식 안내서 |
| `docs/rules/README.md` (있음) | 규칙 · 실험을 더하거나 점검할 때 | 규칙 점검, `pnpm agent:rules` |
| `docs/maintaining.md` (있음) | 공개 이슈 · 바깥 PR을 다룰 때 | 공개 이슈와 바깥 기여 |
| `docs/mac-setup.ko.md` (있음) | 실사용 앱 · 서비스를 다룰 때 | 앱 폴더와 작업 폴더 |

## 4. 검사 (글에서 빼도 검사가 잡음)

| 내용 | 잡는 검사 |
|---|---|
| 브랜치 이름 `claude/…` · `codex/…` | CI 첫 단계 |
| 토큰 값 · 버튼 말 · 기호 · 옛 이름 | `scripts/ci/check-design.mjs` |
| 고친 소개 절의 PR 번호 조각 | `scripts/ci/check-about.mjs` |
| 600줄 · 타입 단언 | `scripts/ci/check-ratchet.mjs` |
| 이식 안내서 짝 · 경로 | `scripts/ci/check-ports.mjs` |
| 실험 기능의 `owns` · `seams` | `scripts/ci/check-experiments.mjs` |
| `data-ui` 영어 이름 빠짐 | `uiNames.test.ts` |
| 릴리스에 붙는 파일 | `scripts/ci/release-gate.mjs` |
| main 지우기 · 강제 올리기 | GitHub main 규칙(ruleset) |

검사 줄도 「왜 그런 규칙인지」는 검사가 내는 오류 문구에 있어야 한다. 문구가 부족한 검사는 그때 고친다.

## 5. 정할 것

1. **Codex (12/3 결정: Claude Code만 먼저 챙기고 Codex는 나중에):** `.claude/rules/`는 Claude Code만 읽는다. Codex는 하위 폴더의 `AGENTS.md`를 읽는다(가장 가까운 파일이 앞섬). 같은 내용을 두 곳에 두면 어긋난다. 길은 셋이다:
   - 반드시 층을 하위 폴더 `CLAUDE.md`로 두고 `AGENTS.md`가 그것을 가리킨다(Claude Code는 하위 폴더 `CLAUDE.md`도 그 폴더를 다룰 때 싣는다). 다만 폴더 단위라 파일 단위로는 못 거른다.
   - `.claude/rules/`에 두고, Codex에게는 루트 `AGENTS.md`에 「이 파일을 고치면 이 규칙을 읽는다」 표를 둔다.
   - 지금은 Claude Code만 챙기고 Codex는 나중에.
2. **앱 안 대화:** `settingSources: []`라 `.claude/rules/`도 스킬도 싣지 않는다. 앱 안 정리 때 다룬다.
3. **결정 날짜 · 배경:** 지금 CLAUDE.md의 「(11/27 사용자 결정 …)」 같은 날짜와 근거는 어느 층에도 옮기지 않고 결정 기록 · `registry.json`에 둔다.
