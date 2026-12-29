---
id: flow
card: extension
tier: default
attaches: [layout/project]
title: { ko: 흐름, en: Flow }
summary:
  ko: 예 · 아니오로 답할 질문 하나 아래에 주장을 세우고, 주장마다 시도를 근거로 달아 판정하는 확장입니다. 실제 연구에서 아직 쓰이지 않아 보류 중이고, 새 설치에서는 꺼져 있습니다.
  en: An extension that puts claims under one yes/no question and judges each claim on the attempts that back it. It is on hold because it has not been used in real research yet, and it is off on a new install.
code:
  - packages/core/src/plugins/flow/index.ts
  - apps/server/src/plugins/flow/index.ts
  - apps/web/src/plugins/flow/index.tsx
---
<!-- ko -->
- 흐름은 첫 내장 플러그인입니다(11/27). 코드는 `plugins/flow/`(core · 서버 · 화면)에 모이고, 본체는 등록부 둘(서버 · 화면)만 부릅니다(예외: CSS 차례 때문에 `main.tsx`가 흐름의 CSS를 직접 가져옵니다).
- 흐름은 읽기만 합니다(12/23). 쓰던 때의 규칙은 [흐름](#/about/ext-features/flow)에 있습니다.
- 흐름 하나는 연구 저장소의 `workbench/problems/<흐름>/` 폴더 하나입니다. 형식은 `docs/repo-format.md` 16절에 있습니다.
### 목적
- 질문 하나에 대한 답을, 판단할 수 있는 주장과 그 근거인 시도로 나누어 쌓습니다.
### 끄면 달라지는 것
- 설정 › 확장 기능의 「흐름」 스위치로 이 컴퓨터에서 켜고 끕니다(플러그인 `flow`, 단계 「실험」).
- 끄면 다시 시작하지 않아도 사이드바 줄 · 흐름 화면 · API · 에이전트 MCP 도구와 안내에서 흐름이 빠집니다.
- 꺼도 `workbench/problems/`의 파일은 그대로 남고, 다시 켜면 그대로 돌아옵니다.
- 새 설치(새 설치 표식 `firstRun`이 있는 설정)에서는 꺼진 채로 깔립니다. 그 전부터 쓰던 맥은 켜진 그대로입니다.
- 공개판에서는 켤 수 없습니다(「추후 배포 예정」). 이미 켜 둔 설치는 끌 수만 있습니다.
### 지킬 것
- 흐름의 파일을 지키는 검사(바뀐 것 검사)는 흐름을 끈 컴퓨터에서도 돕니다.
- 흐름이 가진 파일과 그 파일을 부르는 바깥 자리(이음매)는 실험 울타리 목록에 적고, 새 자리에서 부르지 않습니다.
### 결정
- **흐름을 첫 내장 플러그인으로 만들고, 설정 › 기능에서 이 컴퓨터마다 켜고 끈다. 사용자 결정 「실험 기능을 플러그인으로, 컴퓨터마다」.** (2026-11-27)
  - 출처: #773
- **흐름은 실제 연구에서 아직 쓰이지 않아 연구 단계 기능으로 보류한다.** (2026-11-27)
  - 출처: #779
- **실험 기능은 새 설치에서 처음에 꺼 둔다.** (2026-12-02)
  - 까닭: 공개 배포 준비.
  - 출처: #974
- **흐름을 기본 확장으로 정한다.** (2026-11-28)
  - 출처: #782
- **흐름은 읽기만 하고, 새 질문은 작업에서 시작한다.** (2026-12-23)
  - 까닭: 질문의 주장과 판정을 작업 문서가 맡아, 같은 일을 하는 자리가 둘이었다. 옛 도구로 쓴 요청은 까닭과 대신할 도구를 알리며 거절한다.
  - 다시 볼 때: 남은 흐름을 작업으로 옮길 때.
  - 출처: #1486

<!-- en -->
- Flow is the first built-in plugin (11/27). Its code is in `plugins/flow/` (core, server and web), and the core calls only the two registries (server and web). Exception: `main.tsx` imports Flow's CSS directly because of CSS order.
- Flows are read-only (12/23). The rules from when they were written are in [Flow](#/about/ext-features/flow).
- One flow is one folder `workbench/problems/<flow>/` in the research repository. The format is in `docs/repo-format.md` section 16.
### Purpose
- Build the answer to one question from claims the user can judge and from attempts that ground them.
### When off
- Turn it on or off on this computer with the "Flow" switch in Settings › Extensions (plugin `flow`, stage "Experiment").
- When it is off, Flow leaves the sidebar row, the Flow screen, the API, and the agents' MCP tools and briefs, without a restart.
- The files in `workbench/problems/` stay when it is off, and come back as they were when the user turns it on again.
- A new install (settings with the new-install mark `firstRun`) comes with it turned off. A Mac already in use before keeps it on.
- The public build cannot turn it on ("Coming later"). An install that already has it on can only turn it off.
### Keep
- The check that protects flow files (the changes check) runs also on a computer where Flow is off.
- The files Flow owns and the outside places (seams) that call them are listed in the experiment fence. Do not call them from a new place.
### Decisions
- **Flow becomes the first built-in plugin, turned on or off per computer in Settings › Features. The user's decision "experimental features as plugins, per computer".** (2026-11-27)
  - Source: #773
- **Flow has not been used in real research yet, so it is on hold as a research-stage feature.** (2026-11-27)
  - Source: #779
- **Experimental features start off on a new install.** (2026-12-02)
  - Why: preparing the public release.
  - Source: #974
- **Flow is set as a default extension.** (2026-11-28)
  - Source: #782
- **Flows are read-only, and new questions start in tasks.** (2026-12-23)
  - Why: the task document now holds the claims of a question and their verdicts, so two places did the same work. A request from an old tool is refused with the reason and the tool to use instead.
  - Revisit when: the remaining flows are moved into tasks.
  - Source: #1486
