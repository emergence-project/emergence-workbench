---
id: proposals
card: extension
tier: optional
attaches: [layout/agents]
title: { ko: 에이전트 제안과 검수, en: Agent proposals and screening }
summary:
  ko: 에이전트가 일하다 겪은 앱의 문제를 양식으로 보고하고, 검수 대화가 걸러 사용자에게 올리는 실험 확장입니다. 새 설치에서는 꺼져 있습니다.
  en: An experimental extension where agents report app problems they meet at work in a fixed form, and a screening conversation filters them and raises them to the user. It is off on a new install.
code:
  - packages/core/src/plugins/proposals/index.ts
  - apps/server/src/plugins/proposals/index.ts
  - apps/web/src/plugins/proposals/index.tsx
---
<!-- ko -->
- 에이전트 제안은 내장 플러그인입니다. 코드는 `plugins/proposals/`(core · 서버 · 화면)에 모이고, 본체는 등록부 둘(서버 · 화면)만 부릅니다.
- 보고 · 검수 · 사용자의 답은 피드백 폴더의 `reports/` · `screening/` · `report-answers/` 날짜 파일에 남습니다. 형식은 `docs/feedback/README.md` 9절에 있습니다.
### 목적
- 에이전트가 일하다 앱에서 막힌 것을 근거와 함께 남겨, 앱이 에이전트를 통해 스스로 나아지게 합니다.
### 끄면 달라지는 것
- 설정 › 확장 기능의 「에이전트 제안」 스위치로 이 컴퓨터에서 켜고 끕니다(플러그인 `proposals`, 단계 「실험」).
- 끄면 보고 도구 · 대화 지시의 보고 한 줄 · 정기 검수가 빠집니다. 중앙의 `feedback_report` · `feedback_report_results`와 첫 안내의 「되풀이되는 불편」 줄, `feedback_add` 설명의 `feedback_report` 언급도 빠집니다.
- 끄면 피드백 화면에 「사용자 피드백 | 에이전트 제안」 갈래가 없습니다.
- 꺼도 쌓인 보고 · 검수 파일은 남습니다.
- 새 설치에서는 꺼진 채로 깔립니다. 그 전부터 쓰던 맥은 켜진 그대로입니다. 공개판에서는 켤 수 없습니다(「추후 배포 예정」).
### 결정
- **에이전트가 앱 문제를 양식으로 보고하고 검수 대화가 걸러 올리는 기능을 만든다. 사용자 결정 「정해진 양식대로 보고해서 내용과 중요도, 긴급성 등을 파악하게 하고, slop으로 제시하지 않도록 모아서 단체로 점검하는 검수자도 두자」.** (2026-12-02)
  - 출처: #960
- **실험 기능은 새 설치에서 처음에 꺼 둔다.** (2026-12-02)
  - 까닭: 공개 배포 준비.
  - 출처: #974

<!-- en -->
- Agent proposals is a built-in plugin. Its code is in `plugins/proposals/` (core, server and web), and the core calls only the two registries (server and web).
- Reports, screenings and the user's answers are kept in the dated files of `reports/`, `screening/` and `report-answers/` in the feedback folder. The format is in `docs/feedback/README.md` section 9.
### Purpose
- Agents leave what blocked them in the app, with grounds, so the app improves itself through its agents.
### When off
- Turn it on or off on this computer with the "Agent proposals" switch in Settings › Extensions (plugin `proposals`, stage "Experiment").
- When it is off, the report tools, the report line in conversation instructions and the scheduled screening go away. Central's `feedback_report` and `feedback_report_results`, the "recurring friction" line of its first brief, and the mention of `feedback_report` in the `feedback_add` description go away too.
- When it is off, the Feedback screen has no "User feedback | Agent proposals" branch.
- Report and screening files already written stay when it is off.
- A new install comes with it turned off. A Mac already in use before keeps it on. The public build cannot turn it on ("Coming later").
### Decisions
- **Build a feature where agents report app problems in a fixed form and a screening conversation filters them and raises them. The user's decision "have them report in a fixed form so the content, importance and urgency are clear, and add a screener who checks them together so they do not come as slop".** (2026-12-02)
  - Source: #960
- **Experimental features start off on a new install.** (2026-12-02)
  - Why: preparing the public release.
  - Source: #974
