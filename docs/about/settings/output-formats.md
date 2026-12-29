---
id: output-formats
card: feature
tier: core
status: active
definition: layout/settings
component: 설정
title: { ko: 작업물 설정, en: Output settings }
goal:
  ko: 사용자는 작업물을 누르면 앱에서 열지 이 컴퓨터의 다른 앱으로 열지를 형식의 묶음마다 정한다.
  en: The user decides, for each group of formats, whether pressing an output opens it in the app or in another app on this computer.
summary:
  ko: 작업물을 누르면 열리는 곳을 글 · LaTeX · 표 · 웹 쪽 · 그림 · PDF · 자료마다 고릅니다. 처음 값은 모두 「앱에서 열기」이고, 값은 이 컴퓨터에만 남습니다.
  en: Choose where pressing an output opens it, for text, LaTeX, tables, web pages, images, PDF and data. Every group starts as "In the app", and the choice stays on this computer.
code: [apps/web/src/OutputFormatSettings.tsx, apps/web/src/outputOpen.ts, packages/core/src/output-formats.ts, packages/core/src/app-openable.ts]
---
<!-- ko -->
- 설정 › 작업물은 「여는 곳」 한 절입니다. 줄 하나가 형식의 묶음 하나이고, 줄마다 「앱에서 열기」와 「다른 앱으로 열기」 가운데 고릅니다(명세 163).
  - 묶음은 일곱입니다: 글(md · txt), LaTeX(tex · tikz), 표(csv · tsv), 웹 쪽(html · htm), 그림(svg · png · jpg · jpeg · gif · webp), PDF, 자료(json · jsonl · bib).
  - 「코드와 기록」(py · js · ts · log)은 늘 앱에서 엽니다. 「나머지」(xlsx · docx · ipynb · h5 등)는 앱이 그리지 못해 다른 앱으로 엽니다. 두 줄은 고를 것이 없습니다.
- 「다른 앱으로 열기」로 둔 형식의 작업물을 누르면 탭이 열리지 않고, 이 컴퓨터에서 그 형식에 연결된 앱이 열립니다. 작업물의 상태는 바뀌지 않습니다.
  - 누르는 곳은 넷입니다: 작업물 화면의 카드, 받은편지함의 카드, 대화에 건넨 카드, 글 속의 작업물 링크.
  - 작업물 화면과 받은편지함의 카드 ⋯에는 「탭으로 열기」가 남아, 그 한 번만 앱에서 볼 수 있습니다.
- 폰과 다른 기기에서는 늘 앱에서 엽니다. 앱이 도는 컴퓨터에서 다른 앱이 열려도 그 화면을 볼 수 없기 때문입니다.
- 이 값은 이 컴퓨터에만 남습니다. 구글 계정의 설정 동기화에 올리지 않고, 되돌릴 때도 바꾸지 않습니다.
### 목적
- 작업물마다 보기 편한 앱이 다릅니다. 표는 표 앱에서, 웹 쪽은 브라우저에서 보고 싶은 사용자가 카드마다 「다른 앱으로 열기」를 찾지 않게 합니다.
### 의도
- 여는 곳을 형식의 묶음마다 한 번만 정하고, 정하지 않으면 지금처럼 앱에서 엽니다.
### 종결 조건
- 사용자는 작업물 설정을 실제 연구에 쓴다.
- 사용자가 한 형식을 「다른 앱으로 열기」로 두면 그 형식의 작업물이 그 앱에서 열린다.
### 범위 밖
- 형식마다 어느 앱을 쓸지는 정하지 않습니다. 컴퓨터의 연결된 앱을 따릅니다.
- 코드(py · js · ts)를 다른 앱으로 여는 것은 넣지 않습니다.
### 중단 조건
- 사용자가 모든 형식을 앱에서만 열 때.
### 지킬 것
- 코드와 실행 파일은 다른 앱으로 열지 않습니다. 이름이 문서여도 링크의 실제 대상이 실행 파일이면 열지 않습니다.
- 다른 앱으로 여는 것은 확인으로 세지 않습니다.
### 결정
- **여는 곳은 형식의 묶음마다 고르고, 처음 값은 모두 「앱에서 열기」다. 값은 이 컴퓨터에만 남는다(사용자 승인, 명세 163).** (2026-12-29)
  - 까닭: 컴퓨터마다 깔린 앱이 다르다. 처음 값이 지금과 같으면 고르지 않은 사용자에게는 달라지는 것이 없다.
  - 다시 볼 때: 같은 묶음 안에서 형식마다 다르게 열고 싶다고 할 때.
  - 출처: 사용자 승인(12/29 「승인하고 만들기」, 명세 163)
- **코드(py · js · ts)는 다른 앱으로 열지 않는다(사용자 승인, 명세 163).** (2026-12-29)
  - 까닭: 연결된 앱에 따라 여는 것만으로 코드가 실행될 수 있다.
  - 다시 볼 때: 실행하지 않고 편집기로만 여는 길을 만들 때.
  - 출처: 사용자 승인(12/29 「승인하고 만들기」, 명세 163)

<!-- en -->
- Settings › Outputs has one section, "Where outputs open". Each row is one group of formats, and each has a choice between "In the app" and "In another app" (spec 163).
  - There are seven groups: Text (md, txt), LaTeX (tex, tikz), Tables (csv, tsv), Web pages (html, htm), Images (svg, png, jpg, jpeg, gif, webp), PDF, and Data (json, jsonl, bib).
  - "Code and logs" (py, js, ts, log) always open in the app. "Others" (xlsx, docx, ipynb, h5 and so on) opens in another app, because the app cannot draw it. These two rows have nothing to choose.
- Pressing an output whose format is set to "In another app" opens no tab. The app linked to that format on this computer opens instead. The output's state does not change.
  - There are four places to press: a card on the Outputs screen, a card in the inbox, a card handed over in a conversation, and an output link in text.
  - The ⋯ menu of cards on the Outputs screen and in the inbox keeps "Open in a tab", to see it in the app just this once.
- On a phone and on other devices, outputs always open in the app, because the user could not see an app that opens on the computer running Emergence Workbench.
- The choice stays on this computer. Settings sync with a Google account does not upload it, and restoring does not change it.
### Purpose
- Different outputs suit different apps. A user who wants tables in a spreadsheet app and web pages in the browser should not have to look for "Open in another app" on every card.
### Intent
- Decide where to open once per group of formats. With nothing chosen, outputs open in the app as before.
### Done when
- The user actually uses Output settings in their research.
- When the user sets a format to "In another app", outputs of that format open in that app.
### Out of scope
- Choosing which app opens a format. The computer's linked app is used.
- Opening code (py, js, ts) in another app.
### Stop when
- The user opens every format only in the app.
### Keep
- Code and executables do not open in another app. A file named like a document does not open either when its link points to an executable.
- Opening in another app does not count as checking the output.
### Decisions
- **Where to open is chosen per group of formats, and every group starts as "In the app". The choice stays on this computer (user approval, spec 163).** (2026-12-29)
  - Why: each computer has different apps. With the same starting value as before, nothing changes for a user who chooses nothing.
  - Revisit when: the user wants formats in the same group to open differently.
  - Source: user approval (12/29, "approve and build", spec 163)
- **Code (py, js, ts) does not open in another app (user approval, spec 163).** (2026-12-29)
  - Why: depending on the linked app, opening alone can run the code.
  - Revisit when: there is a way to open code only in an editor, without running it.
  - Source: user approval (12/29, "approve and build", spec 163)
