---
id: feedback
card: extension
tier: default
attaches: [layout/settings]
title: { ko: 피드백, en: Feedback }
summary:
  ko: 앱을 쓰다 화면 부위를 골라 남기는 말(수정 · 질문 · 제안)을 쌓고, 에이전트가 처리하고, 사용자가 다시 답하는 확장입니다. 기본 확장으로 정했지만 아직 끌 수 없습니다.
  en: An extension that collects what the user says about the app, pinned to a part of the screen (fix, question, suggestion); an agent handles it and the user answers back. It is set as a default extension, but the user cannot turn it off yet.
code:
  - packages/core/src/feedback-buckets.ts
  - apps/server/src/feedback.ts
  - apps/web/src/FeedbackPage.tsx
was: [layout/feedback]
---
<!-- ko -->
- 피드백 한 항목은 유형(수정 · 질문 · 제안) · 짚은 부위 · 그 순간의 그림을 갖고, 에이전트의 답(첫 줄에 결과)과 사용자의 다시 답하기(승인 · 진행 · 질문 · 논의 · 재처리 · 중단)가 이어집니다. 차례는 사용자가 답할 항목과 에이전트가 처리할 항목으로 나뉩니다.
- 피드백은 관리자 개인 저장소의 `feedback/`에 있습니다: 원문 `날짜.md`, 처리 기록 `status.yaml`, 사용자 답 `reviews.yaml`, 그림 `pictures/`. GitHub 없이 쓰는 사람의 피드백은 파일로 받아 관리자가 같은 곳으로 가져옵니다.
- 피드백의 파일 · 칸 · 차례 규칙은 앱과 상관없는 규약(`docs/feedback/`)이라 다른 앱도 따릅니다.
### 목적
- 앱을 쓰며 남긴 말을 이 작업대가 무엇이기를 원하는지 담은 1차 자료로 쌓고, 에이전트가 그것으로 앱을 고치게 합니다.
### 끄면 달라지는 것
- 아직 끌 수 없습니다. 피드백은 플러그인으로 떼지 않아 설정 › 확장 기능에 줄이 없습니다(12/7 코드로 확인).
- 대신 피드백이 가진 파일과 그 파일을 부르는 바깥 자리(이음매)를 울타리로 적어, 검사(`pnpm test`)가 새 자리에서 부르는 것을 막습니다(11/30).
- 끌 수 있게 되면 화면 요소의 지목은 본체로 남고, 지목한 것은 에이전트 대화에 붙이는 것만 남습니다(11/28 정함).
### 지킬 것
- 화면 요소의 지목은 본체입니다. 피드백 확장은 쌓기 · 모아 보기 · 처리를 맡습니다.
- 피드백 규약의 차례 규칙을 바꾸면 시험 사례 `cases.json`부터 고칩니다.
### 결정
- **피드백(쌓기 · 모아 보기 · 처리)을 기본 확장으로 정하고, 지목은 본체에 둔다.** (2026-11-28)
  - 출처: #782
- **피드백이 가진 파일과 부르는 곳(이음매 27곳)을 규칙 목록에 적어, 새 자리에서 부르면 검사가 막는다.** (2026-11-30)
  - 출처: #816
- **「피드백」 정의 절을 확장 › 피드백의 확장 절로 바꾼다(사용자 확정 목차).** (2026-12-07)

<!-- en -->
- One feedback item has a kind (fix, question, suggestion), the screen part it points at and a picture of that moment; the agent's answer (the result on its first line) and the user's answer back (approve, proceed, ask, discuss, revise, stop) follow. Turns split into items the user needs to answer and items the agent will handle.
- Feedback is in `feedback/` of the maintainer's personal repository: raw `date.md`, handling records `status.yaml`, the user's answers `reviews.yaml`, pictures `pictures/`. Feedback from people without GitHub arrives as a file that the maintainer imports into the same place.
- The file, field and turn rules of feedback are a convention independent of the app (`docs/feedback/`), so other apps follow it too.
### Purpose
- Keep what the user says while using the app as the primary record of what this workbench should be, and let agents fix the app from it.
### When off
- The user cannot turn it off yet. Feedback is not split off as a plugin, so it has no row in Settings › Extensions (checked in the code on 12/7).
- Instead, the files Feedback owns and the outside places (seams) that call them are listed as a fence, and the check (`pnpm test`) blocks calls from a new place (11/30).
- Once it can be turned off, pointing at screen elements stays in the core, and what the user points at can only be attached to an agent conversation (set on 11/28).
### Keep
- Pointing at screen elements is core. The Feedback extension covers collecting, reviewing and handling.
- Changing a turn rule of the feedback convention starts with the test cases in `cases.json`.
### Decisions
- **Feedback (collecting, reviewing, handling) is set as a default extension, and pointing stays in the core.** (2026-11-28)
  - Source: #782
- **The files Feedback owns and the places that call them (27 seams) are listed in the rules, and the check blocks calls from a new place.** (2026-11-30)
  - Source: #816
- **The "Feedback" definition section becomes the extension section Extensions › Feedback (the table of contents the user settled).** (2026-12-07)
