---
id: management
kind: norm
title: { ko: 관리 방침, en: How changes land }
summary:
  ko: 브랜치 → PR → CI → 합치기. 시작하기 전에 열린 PR을 보고, 공개 저장소에는 개인 정보를 쓰지 않습니다.
  en: Branch, PR, CI, merge. Look at open PRs before starting, and keep anything personal out of the public repository.
source: .agents/rules/management.md
---
<!-- ko -->
- **반영 흐름.** `claude/…` · `codex/…` 브랜치에서 고치고 PR을 연다. 고위험이 아닌 PR은 자동 합치기를 걸어, CI가 마지막 커밋에서 초록이면 GitHub이 합친다. 자세한 절차와 고위험 영역은 스킬 `rw-pr`(`.agents/skills/rw-pr/SKILL.md`)에 있다.
  - 작업 중 확인은 개발용 예제 모드(`pnpm dev`)에서 한다.
- **열린 PR 먼저.** 시작하기 전에 열린 PR을 본다. 같은 파일을 고치는 열린 PR이 있으면 먼저 알린다.
- **공개 저장소의 경계.** PR · 커밋 · 이슈 글과 공개 파일(테스트 · 문서 예제 포함)에 실제 연구 이름 · 사람 이름 · 개인 이메일 · 로컬 경로를 쓰지 않는다. '실제 저장소'처럼 일반 표현으로 쓴다.
- **규칙은 늘 의심한다.** 에이전트 규칙과 실험 기능은 앱 소개의 에이전트 규칙(`docs/about/rules/`)과 실험(`docs/about/research/`)에 근거 · 다시 볼 날과 함께 적고, 효과가 없으면 이유를 남기고 푼다.

<!-- en -->
