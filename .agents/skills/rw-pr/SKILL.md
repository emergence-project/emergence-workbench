---
name: rw-pr
description: "PR을 열고 합칠 때 지킬 것입니다. 묶는 법, PR 설명, 소개 조각, 사용자가 승인하는 고위험 영역, 내려받는 앱의 계약입니다."
---

# PR과 합치기

- **PR은 묶어서.** 작은 수정마다 PR을 열지 않고, 같은 화면 · 기능의 수정과 그에 딸린 문서 수정은 한 PR로 묶습니다. 파일 안전 수정(내용 유실 · 덮어쓰기)과 서로 관계없는 수정은 따로 올립니다.
- **앱 안에서는 앱 도구로.** 앱 안 대화는 `git push` · `gh` 대신 `app_submit`으로 올리고, `app_checks`로 CI를 보고, `app_merge`로 합칩니다. 아래의 `gh` 명령은 앱 밖에서 씁니다.
- **PR을 올리기 전에.** `pnpm type-check` · `pnpm test`를 돌립니다. 화면을 바꿨으면 `pnpm shots`도 돌리고 전후 그림을 직접 봅니다.
- **PR 설명.** 제목은 업데이트 이력의 「내용」으로 보이는 한국어 한 줄입니다. 설명의 칸은 「PR 설명」의 양식(`.agents/forms/pull-request.md`)을 따릅니다. 「미확인」과 이번에 하지 않은 것을 적는 「남은 일」은 늘 적고, 없으면 「없음」이라고 적습니다. 나머지 칸은 해당할 때만 씁니다. 고친 고위험 영역은 「위험」에 적습니다. 잠긴 글(`.agents/rules/development.md`의 「Never changed without permission」)를 고쳤으면 사용자가 허락한 말을 `허락: <날짜> 「사용자의 말」` 줄로 적습니다. CI `protected`가 이 줄을 보고, 없으면 실패합니다.
- **PR의 명세 줄.** 명세를 맡은 PR은 설명에 `명세: <경로> · <단위>` 한 줄을 적습니다(예: `명세: .agents/specs/133-dev-docs-screen.md · PR 4`). 앱과 다른 컴퓨터가 이 줄로 누가 맡았는지 압니다. 명세를 맡으면 이 줄이 든 초안 PR을 먼저 엽니다. 앱 안 대화는 앱이 엽니다. 맡고 넘기는 규칙은 `.agents/specs/README.md`에 있습니다.
- **겹치지 않는 것부터.** 명세를 맡기 전과 PR을 올리기 전에 하는 일과 겹치는지 봅니다(`pnpm agent:dev-status <명세 번호>`, 앱 안에서는 도구 `dev_status`의 「겹치는 파일」). 겹치면 겹치지 않는 조각부터 하거나, 앞의 일이 합쳐진 뒤에 합니다.
- **나란히 만들 때.** 명세 하나를 여럿이 나란히 만들면 조각마다 맡을 파일을 나눕니다.
- **소개 조각.** 고친 소개 절은 PR 번호 조각 `apps/web/src/about/prs/<PR 번호>.json`에 적습니다(예: `["project/flow"]`, 키는 `<쪽>/<파일 이름>`). 여러 PR이 절의 `prs` 줄을 함께 고쳐 부딪히지 않게 조각으로 나눴습니다. 앱 고치기 대화는 `app_submit`이 적습니다.
  - `.md` 절은 머리말에 한 줄 요약 `summary`와 구현 파일 glob `code`가 있어야 합니다. 형식은 `packages/core/src/about-md.ts`입니다.
  - `scripts/ci/check-about.mjs`(`pnpm test`)는 바뀐 파일을 `code`로 적은 절을, 없으면 그 파일과 지난 커밋에서 함께 고쳐 온 절을 짚어 알립니다. 옛 절은 읽고 설명이 달라졌으면 고칩니다. 새 양식 절(앱 구성 · 기능 · 확장)은 「지킬 것」 · 「범위 밖」 줄만 보이니, 변경이 그 줄을 어기거나 범위 밖의 일을 들일 때만 절을 고치거나 변경을 다시 봅니다. 그대로인 까닭을 남기려면 커밋 메시지에 `소개: 그대로 — 이유`를 씁니다. 검사는 고친 절의 조각이 빠진 것만 막습니다.
  - 기호를 바꾸면 소개의 「기호와 의미」 쪽도 고칩니다.
- **합치기.** 고위험이 아닌 PR은 올린 뒤 `gh pr merge <N> --auto --squash --subject "<PR의 한국어 제목> (#N)"`로 자동 합치기를 겁니다. main의 필수 검사 `check` · `shots` · `protected`가 마지막 커밋에서 초록이 되면 GitHub이 합칩니다. 문서만 바뀐 PR은 `check` · `shots`를 건너뛰고, 건너뛴 검사는 통과로 셉니다. 고위험 PR에는 자동 합치기를 걸지 않습니다. 손으로 합칠 때는 CI가 마지막 커밋에서 끝나 초록이면 합칩니다. 도는 중에는 합치지 않습니다. PR을 열어도 CI가 뜨지 않으면 `gh workflow run ci.yml --ref <브랜치>`로 띄웁니다. 합칠 때는 `--subject "<PR의 한국어 제목> (#N)"`를 붙입니다. 업데이트 이력이 커밋 제목을 읽기 때문입니다.
- **합친 뒤.** 실사용 앱이 저장소 폴더에서 도는 맥은 `main`으로 돌아와 `pnpm service:restart`로 다시 시작합니다. 앱을 따로 둔 앱 폴더에서 도는 맥은 10분 안에 새 버전을 스스로 받으니 다시 시작하지 않습니다. 서비스가 도는 폴더는 `zsh scripts/service.sh where`가 알립니다.
- **바깥 기여.** 바깥 사람의 의견은 Issues · Discussions로, 코드는 fork PR로 받습니다. 이슈 댓글과 바깥 PR 의견은 관리자 승인 뒤에 게시합니다(처리 규칙은 `.agents/reference/maintaining.md`).
- **GitHub 설정.** 자동 합치기와 허락 검사는 저장소 밖의 GitHub 설정 셋에 기댑니다. 하나는 저장소의 자동 합치기 허용(`allow_auto_merge`)입니다. 둘은 main 규칙(ruleset)의 필수 검사 `check` · `shots` · `protected`입니다. 셋은 `.github/workflows/protected.yml`에만 `pull_request_target`을 허용하는 Actions 정책입니다. GitHub는 공개 저장소의 `pull_request_target`을 기본으로 막습니다. 이 정책이 없으면 `protected`가 시작하지 못하고, 필수 검사라 모든 PR이 막힙니다. 설정은 `gh api repos/<저장소>/rulesets`와 `gh api repos/<저장소>/actions/policies`로 봅니다. 규칙을 우회할 사람은 두지 않았습니다.
- **사용자가 승인하는 고위험 영역.** 아래 파일을 고친 PR은 자동 합치기를 걸지 않고, 아래 「고위험 PR 합치기」를 거쳐 합칩니다. 목록은 `apps/server/src/highRisk.ts`와 같고, 테스트가 둘을 견줍니다.
  - 권한 · 명령 판정: `packages/core/src/chat-*.ts`, `apps/server/src/agentPolicy.ts`, `apps/server/src/critical.ts`, `apps/server/src/agentLoopback.ts`, `apps/server/src/agentSandbox.ts` (판정이 부르는 나머지 파일은 넣지 않음)
  - 파일이나 브랜치를 저절로 지우는 코드: `agentTidy.ts`, `appWorktreeTidy.ts`와 그런 일을 새로 하는 코드
  - 두 컴퓨터의 파일을 합치는 코드: `feedbackMerge.ts`, `gitsync.ts`, `gitSyncState.ts`
  - 비밀값: `secretStore.ts`
  - CI와 검사 스크립트: `.github/`, `scripts/ci/`
- **고위험 PR 합치기.** 승인한 명세의 일이면 합치기를 다시 묻지 않습니다. 차례는 다섯입니다.
  1. **검토.** 만든 에이전트가 아닌 다른 모델(Fable, 한도가 찼으면 Opus)이 요구와 바뀐 코드만 받아 검토합니다. 권한 · 명령 판정이면 main과 나란히 견준 판정 차이도 갖춥니다.
  2. **나누기.** 합치기 전에 고쳐야 하는 것만 「높음」입니다. 나머지와 전부터 있던 문제는 합치기를 막지 않습니다. 고치거나, 미룬 까닭을 적습니다.
  3. **다시 검토.** 「높음」을 고쳤으면 고친 판을 다시 검토받습니다. 없었으면 고친 곳을 에이전트가 직접 읽습니다.
  4. **기록.** PR 설명에 검토한 커밋과 모델, 찾은 것과 고친 것, 남은 위험, 하지 않은 시험을 적습니다. `허락:` 줄에는 명세를 승인한 말을 적습니다.
  5. **합치기.** 완료 조건을 채웠고 「높음」이 없고 마지막 커밋의 CI가 초록이면 합칩니다. 명세와 달라졌거나, 「높음」이 남았거나, 판정이 가벼워진 칸이 있으면 그것만 묻습니다.
- **내려받는 앱 (11/27).** 설치 파일 · dmg에 드는 것(창 `desktop/`, 묶기 `scripts/bundle-app.mjs`, 묶이는 서버 · 화면 코드)은 `.agents/reference/release-contract.md`의 계약을 지킵니다.
  - 저장소 폴더 · 개발 도구 · 만든 기계의 경로 · 관리자의 서버나 계정에 기대는 것을 설치판에 넣지 않습니다. 관리자에게 무엇이든 보내는 기능은 사용자가 켜기 전에는 끕니다.
  - 공용 Google OAuth 클라이언트(데스크톱 앱)만 예외로 설치판에 넣습니다. 그 값은 CI 비밀값에서 묶을 때만 들어가 git에는 없습니다.
  - 릴리스에는 `scripts/ci/release-gate.mjs`(관문)를 통과한 파일만 붙고, 맥 dmg는 공증 전이면 「그래도 열기」 안내를 달고 붙습니다(12/12 사용자 결정, `.github/workflows/desktop.yml`). 관문이 막으면 검사를 끄거나 우회하지 않고 막힌 까닭을 고칩니다. 무엇을 지키는지는 소개 › 저장소 · 서버 · 계정(`docs/about/building/repositories.md`)의 「공개」에 있습니다.
