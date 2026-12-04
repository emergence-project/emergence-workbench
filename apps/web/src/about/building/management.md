---
id: management
kind: norm
title: { ko: 관리 방침, en: How changes land }
summary:
  ko: 브랜치 → PR → CI → 합치기. 시작하기 전에 열린 PR을 보고, 고친 기능의 소개 절을 같은 PR에서 고치고, 공개 저장소에는 개인 정보를 쓰지 않습니다.
  en: Branch, PR, CI, merge. Look at open PRs before starting, update the About section of the feature in the same PR, and keep anything personal out of the public repository.
---
<!-- ko -->
- **반영 흐름.** `claude/…` · `codex/…` 브랜치에서 고치고 PR을 엽니다. CI(형식 검사 · 테스트 · 빌드 · 화면 그림 · 브라우저 검사)가 마지막 커밋에서 초록이면 에이전트가 합칩니다. PR을 열고 합치는 자세한 절차와 사용자가 승인하는 고위험 영역은 [PR과 합치기](#/about/building/pull-requests)에 있습니다.
  - 작업 중 확인은 개발용 예제 모드(`pnpm dev`)에서 합니다.
  - 실사용 앱이 저장소 폴더에서 도는 맥은 합친 뒤 `main`으로 돌아와 `pnpm service:restart`로 다시 시작합니다. 앱을 따로 둔 앱 폴더에서 도는 맥은 10분 안에 새 버전을 스스로 받으니 다시 시작하지 않고, 앱 폴더의 파일은 고치지 않습니다. 서비스가 도는 폴더는 `zsh scripts/service.sh where`가 알립니다.
  - 검사와 CI가 무엇을 보는지는 [코드 지도와 검사](#/about/building/code-map)에 있습니다.
- **열린 PR 먼저.** 시작하기 전에 열린 PR을 봅니다. 같은 파일을 고치는 열린 PR이 있으면 먼저 알립니다.
- **소개와 함께.** 화면 · 동작을 바꾼 PR은 같은 PR에서 소개의 그 절을 고칩니다. 소개가 정본이고 `docs/`는 자세한 설명입니다. 소개는 사용자와 에이전트가 함께 읽으니 누구나 쉽게 읽히게 씁니다.
- **공개 저장소의 경계.** PR · 커밋 · 이슈 글과 공개 파일(테스트 · 문서 예제 포함)에 실제 연구 이름 · 사람 이름 · 개인 이메일 · 로컬 경로를 쓰지 않습니다. '실제 저장소'처럼 일반 표현으로 씁니다. 바깥 사람의 의견은 Issues · Discussions로, 코드는 fork PR로 받고, 답은 관리자 승인 뒤에 게시합니다(처리 규칙은 `docs/maintaining.md`).
- **규칙은 늘 의심합니다.** 에이전트 규칙과 실험 기능은 [에이전트 규칙](#/about/rules)과 [실험](#/about/research)에 근거 · 다시 볼 날과 함께 적고, 효과가 없으면 이유를 남기고 풉니다.

<!-- en -->
- **How a change lands.** Work on a `claude/…` or `codex/…` branch and open a PR. When CI (type check, tests, build, screenshots, browser checks) is green on the last commit, an agent merges. The detailed steps for opening and merging a PR, and the high-risk areas you approve, are in [Pull requests and merging](#/about/building/pull-requests).
  - Work in progress is checked in the development sample mode (`pnpm dev`).
  - A Mac that runs the app from the repository folder goes back to `main` after a merge and restarts it with `pnpm service:restart`. A Mac that runs it from a separate app folder pulls the new version itself within 10 minutes, so it is not restarted, and files in the app folder are not edited. `zsh scripts/service.sh where` tells which folder the service runs from.
  - What the checks and CI look at is in [Code map and checks](#/about/building/code-map).
- **Open PRs first.** Before starting, look at the open PRs. If one changes the same files, say so first.
- **With the About.** A PR that changes a screen or behavior updates that About section in the same PR. The About is the source of truth; `docs/` holds the details. You and agents both read the About, so it is written to be easy for anyone.
- **The public boundary.** No real research names, people's names, personal emails or local paths in PRs, commits, issues or public files (tests and doc examples included); use general words such as "a real repository". Outside opinions come through Issues and Discussions, code through fork PRs, and replies are posted only after the maintainer approves (handling rules in `docs/maintaining.md`).
- **Rules are always in doubt.** Agent rules and experiments are listed with their reason and review date in [Agent rules](#/about/rules) and [Experiments](#/about/research), and are lifted with a recorded reason when they do not help.
