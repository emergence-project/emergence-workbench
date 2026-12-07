---
id: pull-requests
kind: norm
title: { ko: PR과 합치기, en: Pull requests and merging }
summary:
  ko: PR을 열고 합칠 때 지킬 것입니다. 묶는 법, PR 설명, 소개 조각, 사용자가 승인하는 고위험 영역, 내려받는 앱의 계약입니다.
  en: What to keep when opening and merging a PR. How to batch, the PR description, the About piece, the high-risk areas the user approves, and the contract of the downloadable app.
skill: rw-pr
---
<!-- ko -->
- **PR은 묶어서.** 작은 수정마다 PR을 열지 않고, 같은 화면 · 기능의 수정과 그에 딸린 문서 수정은 한 PR로 묶습니다. 파일 안전 수정(내용 유실 · 덮어쓰기)과 서로 관계없는 수정은 따로 올립니다.
- **PR을 올리기 전에.** `pnpm type-check` · `pnpm test`를 돌립니다. 화면을 바꿨으면 `pnpm shots`도 돌리고 전후 그림을 직접 봅니다.
- **PR 설명.** 제목은 업데이트 이력의 「내용」으로 보이는 한국어 한 줄입니다. 설명에는 이번에 하지 않은 것을 `Not done:` 한 줄 이상으로 적습니다(없으면 "없음"). 고위험 영역을 고쳤으면 PR 양식의 `High-risk area:` 줄에 그 영역을 적습니다. 보호 경로([개발 원칙](#/about/principles)의 「허락 없이 고치지 않는 것」)를 고쳤으면 사용자가 허락한 말을 `허락: <날짜> 「사용자의 말」` 줄로 적습니다. CI `protected`가 이 줄을 보고, 없으면 실패합니다.
- **소개 조각.** 고친 소개 절은 PR 번호 조각 `apps/web/src/about/prs/<PR 번호>.json`에 적습니다(예: `["project/flow"]`, 키는 `<쪽>/<파일 이름>`). 여러 PR이 절의 `prs` 줄을 함께 고쳐 부딪히지 않게 조각으로 나눴습니다. 앱 고치기 대화는 `app_submit`이 적습니다.
  - `.md` 절은 머리말에 한 줄 요약 `summary`와 구현 파일 glob `code`가 있어야 합니다. 형식은 `packages/core/src/about-md.ts`입니다.
  - `scripts/ci/check-about.mjs`(`pnpm test`)는 바뀐 파일을 `code`로 적은 절을, 없으면 그 파일과 지난 커밋에서 함께 고쳐 온 절을 짚어 알립니다. 옛 절은 읽고 설명이 달라졌으면 고칩니다. 새 양식 절(앱 구성 · 기능 · 확장)은 「지킬 것」 · 「범위 밖」 줄만 보이니, 변경이 그 줄을 어기거나 범위 밖의 일을 들일 때만 절을 고치거나 변경을 다시 봅니다. 그대로인 까닭을 남기려면 커밋 메시지에 `소개: 그대로 — 이유`를 씁니다. 검사는 고친 절의 조각이 빠진 것만 막습니다.
  - 기호를 바꾸면 소개의 「기호와 의미」 쪽도 고칩니다.
- **합치기.** 고위험이 아닌 PR은 올린 뒤 `gh pr merge <N> --auto --squash --subject "<PR의 한국어 제목> (#N)"`로 자동 합치기를 겁니다. main의 필수 검사 `check` · `shots` · `protected`가 마지막 커밋에서 초록이 되면 GitHub이 합칩니다. 문서만 바뀐 PR은 `check` · `shots`를 건너뛰고, 건너뛴 검사는 통과로 셉니다. 고위험 PR에는 자동 합치기를 걸지 않습니다. 손으로 합칠 때는 CI가 마지막 커밋에서 끝나 초록이면 합칩니다. 도는 중에는 합치지 않습니다. PR을 열어도 CI가 뜨지 않으면 `gh workflow run ci.yml --ref <브랜치>`로 띄웁니다. 합칠 때는 `--subject "<PR의 한국어 제목> (#N)"`를 붙입니다. 업데이트 이력이 커밋 제목을 읽기 때문입니다.
- **합친 뒤.** 실사용 앱이 저장소 폴더에서 도는 맥은 `main`으로 돌아와 `pnpm service:restart`로 다시 시작합니다. 앱을 따로 둔 앱 폴더에서 도는 맥은 10분 안에 새 버전을 스스로 받으니 다시 시작하지 않습니다. 서비스가 도는 폴더는 `zsh scripts/service.sh where`가 알립니다.
- **바깥 기여.** 바깥 사람의 의견은 Issues · Discussions로, 코드는 fork PR로 받습니다. 이슈 댓글과 바깥 PR 의견은 관리자 승인 뒤에 게시합니다(처리 규칙은 `docs/maintaining.md`).
- **GitHub 설정.** 자동 합치기와 허락 검사는 저장소 밖의 GitHub 설정 셋에 기댑니다. 하나는 저장소의 자동 합치기 허용(`allow_auto_merge`)입니다. 둘은 main 규칙(ruleset)의 필수 검사 `check` · `shots` · `protected`입니다. 셋은 `.github/workflows/protected.yml`에만 `pull_request_target`을 허용하는 Actions 정책입니다. GitHub는 공개 저장소의 `pull_request_target`을 기본으로 막습니다. 이 정책이 없으면 `protected`가 시작하지 못하고, 필수 검사라 모든 PR이 막힙니다. 설정은 `gh api repos/<저장소>/rulesets`와 `gh api repos/<저장소>/actions/policies`로 봅니다. 규칙을 우회할 사람은 두지 않았습니다.
- **사용자가 승인하는 고위험 영역.** 아래 파일을 고친 PR은 CI가 초록이어도 곧바로 합치지 않습니다. 목록은 `apps/server/src/highRisk.ts`와 같고, 테스트가 둘을 견줍니다.
  - 권한 · 명령 판정: `packages/core/src/chat-*.ts`, `apps/server/src/agentPolicy.ts`, `apps/server/src/critical.ts`, `apps/server/src/agentLoopback.ts`, `apps/server/src/agentSandbox.ts` (판정이 부르는 나머지 파일은 넣지 않음)
  - 파일이나 브랜치를 저절로 지우는 코드: `agentTidy.ts`, `appWorktreeTidy.ts`와 그런 일을 새로 하는 코드
  - 두 컴퓨터의 파일을 합치는 코드: `feedbackMerge.ts`, `gitsync.ts`, `gitSyncState.ts`
  - 비밀값: `secretStore.ts`
  - CI와 검사 스크립트: `.github/`, `scripts/ci/`
- **고위험 PR 합치기.** 에이전트는 바꾼 코드와 요구만 받은 다른 모델(Fable)의 독립 검토를 받고, 권한 · 명령 판정이면 main과 나란히 견준 판정 차이를 갖춥니다. 그 결과를 PR 설명에 적습니다. 그다음 사용자에게 짧게 알리고(무엇을 바꿨나 · 검토가 찾은 것과 고친 것 · 남은 위험 · 하지 않은 시험), 사용자가 승인하면 에이전트가 합칩니다.
  - Fable 한도가 다 찼으면 Opus 하위 에이전트가 같은 조건으로 검토하고, PR 설명에 「Opus 검토」라고 적습니다.
  - 독립 검토는 한 번 받습니다. 검토에 「높음」이 있었을 때만 고친 판을 다시 검토받습니다. 「높음」이 없으면 에이전트가 고친 곳을 직접 읽고 판정 비교를 다시 돌리며, 브리핑에 「고친 판은 다시 검토받지 않음」을 적습니다.
- **내려받는 앱 (11/27).** 설치 파일 · dmg에 드는 것(창 `desktop/`, 묶기 `scripts/bundle-app.mjs`, 묶이는 서버 · 화면 코드)은 `docs/release-contract.md`의 계약을 지킵니다.
  - 저장소 폴더 · 개발 도구 · 만든 기계의 경로 · 관리자의 서버나 계정에 기대는 것을 설치판에 넣지 않습니다. 관리자에게 무엇이든 보내는 기능은 사용자가 켜기 전에는 끕니다.
  - 공용 Google OAuth 클라이언트(데스크톱 앱)만 예외로 설치판에 넣습니다. 그 값은 CI 비밀값에서 묶을 때만 들어가 git에는 없습니다.
  - 릴리스에는 `scripts/ci/release-gate.mjs`(관문)를 통과한 파일만 붙고, 맥 dmg는 공증된 것만 붙습니다(`.github/workflows/desktop.yml`). 관문이 막으면 검사를 끄거나 우회하지 않고 막힌 까닭을 고칩니다. 무엇을 지키는지는 [저장소 · 서버 · 계정](#/about/building/repositories)의 「공개」에 있습니다.

<!-- en -->
- **Batch PRs.** No PR per small edit; changes to the same screen or feature, with the docs that go with them, go in one PR. File-safety fixes (lost or overwritten content) and unrelated changes go separately.
- **Before opening a PR.** Run `pnpm type-check` and `pnpm test`. If a screen changed, also run `pnpm shots` and look at the before and after pictures yourself.
- **The PR description.** The title is one Korean line, shown as the "content" in the update history. The description lists what was left out on at least one `Not done:` line ("없음" when nothing). If a high-risk area changed, name it on the `High-risk area:` line of the PR template. If a protected path ("Never changed without permission" in the [development principles](#/about/principles)) changed, quote the user's permission on a `허락: <date> 「your words」` line. CI `protected` looks for this line and fails without it.
- **The About piece.** Changed About sections are listed in the PR-number piece `apps/web/src/about/prs/<PR number>.json` (for example `["project/flow"]`; keys are `<page>/<file name>`). Pieces keep several PRs from editing a section's `prs` line at once. In an app-fix conversation, `app_submit` writes it.
  - A `.md` section needs a one-line `summary` and the implementation file globs `code` in its front matter. The format is in `packages/core/src/about-md.ts`.
  - `scripts/ci/check-about.mjs` (`pnpm test`) points at the sections that list a changed file in `code`, or else at the sections changed together with that file in past commits. For an old section, read it and update any description that changed. For a section in the new format (app structure, features, extensions) it shows only the "Keep" and "Out of scope" lines; change the section, or rethink the change, only when the change breaks one of those lines or brings in out-of-scope work. To record why one still holds, write `소개: 그대로 — <reason>` in the commit message. The check blocks only a missing piece for a changed section.
  - Changing a symbol also updates the Symbols and meanings page.
- **Merging.** For a PR outside the high-risk areas, turn on auto-merge after opening it with `gh pr merge <N> --auto --squash --subject "<the PR's Korean title> (#N)"`. GitHub merges it once the required checks on main, `check`, `shots` and `protected`, are green on the last commit. A docs-only PR skips `check` and `shots`, and a skipped check counts as passing. A high-risk PR never gets auto-merge. When merging by hand, merge when CI has finished green on the last commit; never while it is running. If CI does not start after a PR is opened, start it with `gh workflow run ci.yml --ref <branch>`. Merge with `--subject "<the PR's Korean title> (#N)"`, because the update history reads commit titles.
- **After merging.** A Mac that runs the app from the repository folder goes back to `main` and restarts it with `pnpm service:restart`. A Mac that runs it from a separate app folder pulls the new version itself within 10 minutes, so it is not restarted. `zsh scripts/service.sh where` tells which folder the service runs from.
- **Outside contributions.** Outside opinions come through Issues and Discussions, code through fork PRs. Comments on issues and on outside PRs are posted only after the maintainer approves (handling rules in `docs/maintaining.md`).
- **GitHub settings.** Auto-merge and the permission check rely on three GitHub settings outside the repository. The first lets the repository use auto-merge (`allow_auto_merge`). The second is the required checks `check`, `shots` and `protected` in the main ruleset. The third is an Actions policy that allows `pull_request_target` only for `.github/workflows/protected.yml`. GitHub blocks `pull_request_target` in public repositories by default. Without this policy, `protected` cannot start, and because it is required, every PR is blocked. See the settings with `gh api repos/<repo>/rulesets` and `gh api repos/<repo>/actions/policies`. The ruleset has no bypass actors.
- **High-risk areas the user approves.** A PR that changes the files below is not merged right away, even when CI is green. The list matches `apps/server/src/highRisk.ts`, and a test compares the two.
  - Permission and command checks: `packages/core/src/chat-*.ts`, `apps/server/src/agentPolicy.ts`, `apps/server/src/critical.ts`, `apps/server/src/agentLoopback.ts`, `apps/server/src/agentSandbox.ts` (not the other files the checks call)
  - Code that deletes files or branches by itself: `agentTidy.ts`, `appWorktreeTidy.ts`, and new code that does so
  - Code that merges files between two computers: `feedbackMerge.ts`, `gitsync.ts`, `gitSyncState.ts`
  - Secrets: `secretStore.ts`
  - CI and check scripts: `.github/`, `scripts/ci/`
- **Merging a high-risk PR.** The agent gets an independent review from another model (Fable) that sees only the changed code and the requirements, and for permission and command checks compares the decisions side by side with main. It writes the results in the PR description. Then it briefs the user (what changed, what the review found and what was fixed, remaining risk, tests not run), and once the user approves, the agent merges.
  - When the Fable limit is used up, an Opus subagent reviews under the same conditions and the PR description says "Opus review".
  - The independent review happens once. The fixed version is reviewed again only when the review found something "high". Otherwise the agent reads the fixes itself, reruns the decision comparison, and the briefing says "fixed version not re-reviewed".
- **Downloadable builds (11/27).** What goes into an installer or dmg (the window `desktop/`, the bundler `scripts/bundle-app.mjs`, the server and screen code it bundles) follows the contract in `docs/release-contract.md`.
  - Nothing in the build relies on the repository folder, development tools, paths of the machine that built it, or the maintainer's servers or accounts. Anything that sends something to the maintainer stays off until the user turns it on.
  - Only the shared Google OAuth client (desktop app) goes into the build as an exception; its value is added from a CI secret at bundling time and is not in git.
  - A release carries only files that passed `scripts/ci/release-gate.mjs` (the gate), and only notarized Mac dmgs (`.github/workflows/desktop.yml`). When the gate blocks a build, fix the cause instead of turning the check off or working around it. What it guards is under "Public" in [Repositories, servers and accounts](#/about/building/repositories).
