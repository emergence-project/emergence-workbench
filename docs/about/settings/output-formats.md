---
id: output-formats
card: feature
tier: core
status: active
definition: layout/settings
component: 설정
title: { ko: 작업물 설정, en: Output settings }
goal:
  ko: 사용자는 에이전트가 만드는 보고서 · 표 · 그림 · 슬라이드의 형식을 앱 전체와 프로젝트마다 정한다.
  en: The user decides which formats agents use for reports, tables, figures and slides, for the whole app and per project.
summary:
  ko: 에이전트가 만드는 보고서 · 표 · 그림 · 슬라이드의 형식을 고릅니다. 처음 값은 모두 「에이전트에게 맡김」이고, 프로젝트마다 다르게도 고릅니다.
  en: Choose the formats agents use for reports, tables, figures and slides. Everything starts as "Up to the agent", and each project can choose differently.
code: [apps/web/src/OutputFormatSettings.tsx, apps/web/src/madeFormats.tsx, apps/server/src/madeNote.ts, packages/core/src/output-formats.ts, packages/core/src/app-openable.ts]
---
<!-- ko -->
- 설정 › 작업물에서 에이전트가 만드는 형식을 고릅니다(명세 163): 보고서(md · tex · html · pdf), 표(csv · tsv), 그림(svg · png · tikz · pdf), 슬라이드(html · tex). 처음 값은 모두 「에이전트에게 맡김」입니다.
  - 에이전트는 대화에서 한 말, 프로젝트의 지침, 프로젝트의 값, 앱 설정의 차례로 따릅니다. 프로젝트의 값은 프로젝트 수정 창에서 고릅니다.
  - 앱은 고른 형식을 도구 `output_add`의 설명에 넣습니다. 모두 맡겼으면 넣지 않습니다. 열려 있던 대화는 도구를 다시 연결할 때부터 새 값을 받습니다.
  - pdf나 png를 고르면 에이전트는 고칠 수 있는 원본도 작업물로 함께 건넵니다. 그림을 맡기면 tikz 원본으로 건네는 규칙(명세 92)을 그대로 씁니다.
- 작업물은 앱에서 열고, 다른 앱은 「다른 앱으로 열기」로 그때만 엽니다. 자료 파일(tsv · json · h5 · parquet · npy 등)과 tikz · ipynb도 다른 앱으로 엽니다. 다른 앱으로도 열지 못하는 형식의 탭에는 「폴더에서 보기」가 보입니다.
### 목적
- 형식을 정해 둘 곳이 없으면 사용자는 대화마다 같은 형식을 다시 말해야 합니다.
### 의도
- 자주 쓰는 형식은 한 번만 정하고, 대화마다 되풀이해 말하지 않게 합니다.
### 종결 조건
- 사용자는 작업물 설정을 실제 연구에 쓴다.
- 사용자가 형식을 고르면 에이전트가 그 형식으로 작업물을 건넨다.
### 범위 밖
- 작업물을 누르면 열리는 곳을 형식마다 고르지 않습니다.
- 코드(py · js · ts)를 다른 앱으로 여는 것은 넣지 않습니다.
- 이미 받은 파일의 형식을 바꾸지 않습니다.
### 중단 조건
- 사용자가 모든 형식을 에이전트에게 맡길 때.
### 지킬 것
- 코드와 실행 파일은 다른 앱으로 열지 않습니다. 이름이 문서여도 링크의 실제 대상이 실행 파일이면 열지 않습니다.
- 앱은 고른 형식과 다른 파일이 와도 거절하거나 바꾸지 않습니다.
### 결정
- **에이전트가 만드는 형식은 앱 전체에 하나 고르고, 프로젝트마다 다르게 할 수 있다. 처음 값은 「에이전트에게 맡김」이다(사용자 승인, 명세 163).** (2026-12-29)
  - 까닭: 같은 형식을 대화마다 다시 말하게 된다. 프로젝트마다 쓰는 형식이 다를 수 있다.
  - 다시 볼 때: 에이전트가 고른 형식을 자주 따르지 않을 때.
  - 출처: 사용자 승인(12/29 「승인하고 만들기」, 명세 163)
- **작업물을 여는 곳은 설정에 두지 않는다. 다른 앱은 「다른 앱으로 열기」로 그때만 연다(사용자 결정).** (2026-12-29)
  - 까닭: 처음 값이 모두 같고 카드 ⋯에 같은 기능이 있어, 줄 아홉 개를 둘 만큼 쓰임이 크지 않다.
  - 다시 볼 때: 사용자가 한 형식을 늘 다른 앱에서 열 때.
  - 출처: 사용자 결정(12/29 「이거 굳이 이렇게 둘필요가 있어?」, 「여는 곳 빼기」)
- **코드(py · js · ts)는 다른 앱으로 열지 않는다(사용자 승인, 명세 163).** (2026-12-29)
  - 까닭: 연결된 앱에 따라 여는 것만으로 코드가 실행될 수 있다.
  - 다시 볼 때: 실행하지 않고 편집기로만 여는 길을 만들 때.
  - 출처: 사용자 승인(12/29 「승인하고 만들기」, 명세 163)

<!-- en -->
- Settings › Outputs is where the user chooses the formats agents make (spec 163): reports (md, tex, html, pdf), tables (csv, tsv), figures (svg, png, tikz, pdf) and slides (html, tex). Everything starts as "Up to the agent".
  - Agents follow, in this order, what the user says in the conversation, the project's guidance, the project's choice and the app setting. The project's choice is made in the Edit project dialog.
  - The app puts the chosen formats in the description of the tool `output_add`. When everything is up to the agent, it adds nothing. A conversation that was already open gets the new choice the next time its tools connect.
  - With pdf or png, the agent also hands over the editable source as an output. When figures are up to the agent, the rule to hand over tikz source (spec 92) stays.
- Outputs open in the app, and "Open in another app" opens another app just that once. Data files (tsv, json, h5, parquet, npy and so on), tikz and ipynb open in another app too. The tab of a format that no other app can open shows "Show in folder".
### Purpose
- With no place to set formats, the user has to repeat the same format in every conversation.
### Intent
- Decide the usual formats once, instead of repeating them in every conversation.
### Done when
- The user actually uses Output settings in their research.
- When the user chooses a format, agents hand over outputs in that format.
### Out of scope
- Choosing, per format, where pressing an output opens it.
- Opening code (py, js, ts) in another app.
- Converting the format of files already handed over.
### Stop when
- The user leaves every format up to the agent.
### Keep
- Code and executables do not open in another app. A file named like a document does not open either when its link points to an executable.
- The app neither refuses nor converts a file in another format.
### Decisions
- **The formats agents make are chosen once for the app and can differ per project. The starting value is "Up to the agent" (user approval, spec 163).** (2026-12-29)
  - Why: otherwise the user repeats the same format in every conversation, and projects can use different formats.
  - Revisit when: agents often do not follow the chosen format.
  - Source: user approval (12/29, "approve and build", spec 163)
- **Settings has no choice of where outputs open. Another app opens just that once with "Open in another app" (user decision).** (2026-12-29)
  - Why: every row started with the same value and the card's ⋯ menu does the same thing, so nine rows were not worth it.
  - Revisit when: the user always opens one format in another app.
  - Source: user decision (12/29, "is it really necessary to have it like this?", "drop where outputs open")
- **Code (py, js, ts) does not open in another app (user approval, spec 163).** (2026-12-29)
  - Why: depending on the linked app, opening alone can run the code.
  - Revisit when: there is a way to open code only in an editor, without running it.
  - Source: user approval (12/29, "approve and build", spec 163)
