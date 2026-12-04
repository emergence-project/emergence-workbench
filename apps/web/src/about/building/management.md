---
id: management
kind: norm
title: { ko: 관리 방침, en: How changes land }
summary:
  ko: 브랜치 → PR → CI → 합치기. 시작하기 전에 열린 PR을 보고, 공개 저장소에는 개인 정보를 쓰지 않습니다.
  en: Branch, PR, CI, merge. Look at open PRs before starting, and keep anything personal out of the public repository.
guide: [outside, inside]
---
<!-- ko -->
- **반영 흐름.** `claude/…` · `codex/…` 브랜치에서 고치고 PR을 엽니다. CI(형식 검사 · 테스트 · 빌드 · 화면 그림 · 브라우저 검사)가 마지막 커밋에서 초록이면 에이전트가 합칩니다. PR을 열고 합치는 자세한 절차와 사용자가 승인하는 고위험 영역은 [PR과 합치기](#/about/building/pull-requests)에 있습니다.
  - 작업 중 확인은 개발용 예제 모드(`pnpm dev`)에서 합니다. 앱 폴더(`~/.local/share/research-workspace/app`)의 파일은 고치지 않습니다.
- **열린 PR 먼저.** 시작하기 전에 열린 PR을 봅니다. 같은 파일을 고치는 열린 PR이 있으면 먼저 알립니다.
- **공개 저장소의 경계.** PR · 커밋 · 이슈 글과 공개 파일(테스트 · 문서 예제 포함)에 실제 연구 이름 · 사람 이름 · 개인 이메일 · 로컬 경로를 쓰지 않습니다. '실제 저장소'처럼 일반 표현으로 씁니다.
- **규칙은 늘 의심합니다.** 에이전트 규칙과 실험 기능은 [에이전트 규칙](#/about/rules)과 [실험](#/about/research)에 근거 · 다시 볼 날과 함께 적고, 효과가 없으면 이유를 남기고 풉니다.

<!-- en -->
- **How a change lands.** Work on a `claude/…` or `codex/…` branch and open a PR. When CI (type check, tests, build, screenshots, browser checks) is green on the last commit, an agent merges. The detailed steps for opening and merging a PR, and the high-risk areas you approve, are in [Pull requests and merging](#/about/building/pull-requests).
  - Work in progress is checked in the development sample mode (`pnpm dev`). Files in the app folder (`~/.local/share/research-workspace/app`) are not edited.
- **Open PRs first.** Before starting, look at the open PRs. If one changes the same files, say so first.
- **The public boundary.** No real research names, people's names, personal emails or local paths in PRs, commits, issues or public files (tests and doc examples included); use general words such as "a real repository".
- **Rules are always in doubt.** Agent rules and experiments are listed with their reason and review date in [Agent rules](#/about/rules) and [Experiments](#/about/research), and are lifted with a recorded reason when they do not help.
