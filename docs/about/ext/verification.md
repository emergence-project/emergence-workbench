---
id: verification
card: extension
tier: optional
attaches: [layout/project]
title: { ko: 기계 검증, en: Machine verification }
summary:
  ko: 노트의 정리와 정의를 모아 확인할 것과 상태를 보이는 실험 확장입니다. 처음에는 꺼져 있습니다.
  en: An experimental extension that lists the theorems and definitions in notes with what needs checking and their status. It starts turned off.
code:
  - packages/core/src/plugins/verification/index.ts
  - apps/server/src/plugins/verification/index.ts
  - apps/web/src/plugins/verification/index.tsx
---
<!-- ko -->
- 기계 검증은 내장 플러그인입니다. 코드는 `plugins/verification/`(core · 서버 · 화면)에 모이고, 본체는 등록부 둘(서버 · 화면)만 부릅니다.
- 자기 파일이 없습니다. 블록은 노트에, 상태의 근거가 되는 주장과 판정은 작업에 있습니다. 확장은 둘을 읽고, 맡긴 블록의 이름표는 노트에, 작업과 판정은 본체의 작업에 적습니다.
### 목적
- 수학 · 물리 연구에서 기계로 확인할 수 있는 정리를, 연구와 나란히 확인해 가게 합니다.
### 끄면 달라지는 것
- 설정 › 확장 기능의 「기계 검증」 스위치로 이 컴퓨터에서 켜고 끕니다(플러그인 `verification`, 단계 「실험」).
- 끄면 왼쪽 목차의 줄과 화면, 오른쪽 레일의 버튼과 칸, 블록 띠의 상태와 ⋯ 메뉴의 「세부정보」, API가 다시 시작 없이 빠집니다. 노트의 블록과 작업은 그대로이고, 다시 켜면 앞의 상태가 보입니다.
### 결정
- **확장 하나로 만들고 스위치 하나로 모두 켜고 끈다. 사용자 결정 「그냥 키면 다켜지고, 끄면 다 꺼지는게 낫지 않아?」.** (2026-12-22)
  - 까닭: 부분마다 켜면 끈 부분에 기대는 화면이 어긋납니다. 버린 안은 계산 · 기호 계산 · Lean을 따로 켜는 스위치입니다.
  - 다시 볼 때: Lean처럼 큰 도구를 쓰지 않는 사용자가 일부만 켜기를 원할 때.
  - 출처: 명세 123

<!-- en -->
- Machine verification is a built-in plugin. Its code is in `plugins/verification/` (core, server and web), and the core calls only the two registries (server and web).
- It has no files of its own. Blocks live in notes, and the claims and verdicts behind each status live in tasks. The extension reads both, and writes a handed-over block's label to the note, and tasks and verdicts to the core tasks.
### Purpose
- In mathematics and physics research, check the theorems a machine can check alongside the research itself.
### When off
- Turn it on or off on this computer with the "Machine verification" switch in Settings › Extensions (plugin `verification`, stage "Experiment").
- When it is off, the sidebar row, the screen, the right rail button and its pane, the status on block bars, "Details" in a block's ⋯ menu, and the API go away without a restart. Blocks in notes and tasks stay, and the earlier status comes back when it is turned on again.
### Decisions
- **Build it as one extension with one switch for everything. The user's decision "just turn it all on when on, and all off when off".** (2026-12-22)
  - Why: with a switch per part, a screen that leans on a part turned off goes wrong. The rejected option was separate switches for computation, symbolic computation and Lean.
  - Revisit when: users who do not use a large tool such as Lean want to turn on only some parts.
  - Source: spec 123
