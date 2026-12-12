---
id: outputs-to-library
card: feature
tier: core
status: done
definition: layout/project
component: 작업물
title: { ko: 작업물을 공용 그림으로 가져오기, en: Importing outputs as shared figures }
goal:
  ko: 사용자는 라이브러리 › 작업물에서 프로젝트의 그림 형식 작업물 가운데 다시 쓸 것을 공용 그림으로 가져오고, 새 판이 나오면 바꾼다.
  en: In Library › Outputs, the user imports the figure outputs of a project that they will use again as shared figures, and replaces them when a newer version comes.
summary:
  ko: 라이브러리 › 작업물 › 프로젝트별의 작업물 카드에서 「공용으로 가져오기」를 고르면, 지금 판의 사본이 공용 그림이 되고 `figures.yaml`이 그 작업물을 가리킵니다. 작업물은 프로젝트에 그대로 남습니다.
  en: Choose "Import to shared" on an output card in Library › Outputs › By project, and a copy of the current version becomes a shared figure whose `figures.yaml` entry points to the output. The output stays in its project.
code:
  - apps/web/src/FigureOutputs.tsx
  - apps/server/src/figureImports.ts
  - apps/web/src/OutputInfo.tsx
---
<!-- ko -->
- 가져오기는 라이브러리 쪽에서 합니다. 프로젝트의 작업물 화면 · 정보 패널 · 받은편지함에는 라이브러리로 보내는 메뉴가 없습니다.
- 라이브러리 › 작업물 › 프로젝트별의 작업물 카드 ⋯ 메뉴에는 「공용으로 가져오기」와 「프로젝트에서 열기」가 있습니다.
- 「공용으로 가져오기」 창은 그림 이름(기본: 확장자를 뗀 파일 이름) · 설명 · 파일 이름(기본: 작업물의 파일 이름)을 받습니다. 앱은 지금 판의 파일을 공유 라이브러리의 `figures/`에 복사하고, `figures.yaml`의 그 그림 항목에 이름 · 설명과 `from: { project, output, v }`(가져온 프로젝트 · 작업물 · 판)를 적습니다.
- 그림 형식(tikz · svg · png · jpg · pdf)만 가져옵니다. gif · webp와 데이터는 가져오지 않습니다.
- 같은 파일 이름의 공용 그림이 다른 곳에서 왔거나 가져온 곳이 없으면, 앱은 가져오지 않고 다른 파일 이름을 고르게 합니다. 작업물 하나는 공용 그림 하나로만 가져옵니다.
- 가져온 작업물의 카드에는 「가져옴」 태그가 붙습니다. 가져온 뒤 새 판이 나오면 「새 버전 있음」이 붙고, 메뉴의 「공용 그림 바꾸기」가 그 공용 그림 파일을 새 판으로 바꾸고 `from`의 판을 고칩니다. 새 판이 없으면 「공용 그림 바꾸기」는 꺼져 있습니다.
- 가져와도 작업물의 상태는 바뀌지 않습니다. 노트나 개념노트가 가져온 공용 그림을 넣으면, 노트마다 하나씩 그 작업물의 쓰임으로 셉니다. 이 쓰임도 보관 · 삭제를 막습니다.
- 작업물 정보 패널의 「근거 사용처」는 이 쓰임을 「공용 그림 「이름」(으)로 씀」 아래에 노트 태그로 모읍니다. 옆의 「그림 열기」는 라이브러리에서 그 공용 그림을 엽니다.
- 개념노트는 지식의 「새 개념노트」로 만듭니다. 작업물에서 개념노트를 만드는 길은 없습니다.
### 목적
- 한 프로젝트에서 나온 그림이 다음 연구의 출발점이 되어야 합니다.
### 의도
- 프로젝트의 작업물은 그대로 두고, 라이브러리 쪽에서 다시 쓸 그림만 골라 사본을 가져옵니다. 가져온 그림은 어느 작업물의 몇째 판인지 기억해 새 판을 알아봅니다.
### 종결 조건
- 사용자는 라이브러리에서 작업물을 공용 그림으로 가져오는 일을 실제 연구에 쓴다.
- 사용자는 가져온 그림을 공용 그림에서 보고, 새 판이 나온 작업물을 「새 버전 있음」으로 알아본다.
### 범위 밖
- 그림 형식이 아닌 작업물(데이터 · 보고서 · 시안)은 라이브러리로 가져오지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 가져와도 작업물은 프로젝트에 그대로 남고, 그 상태도 바뀌지 않습니다.
- 저장 위치(`figures/` · `figures.yaml`)와 노트의 `![[이름]]`은 그대로입니다.
### 결정
- **작업물을 라이브러리(그림 · 지식)로 올린다.** (2026-12-02)
  - 출처: #995
- **올리기 대신 라이브러리에서 가져온다. 지식으로 올리기는 뺀다. 라이브러리에는 그림 형식만 보이고, 저장 위치는 그대로다(사용자 결정).** (2026-12-09)
  - 까닭: 라이브러리에 무엇을 둘지는 라이브러리 쪽에서 고르고, 가져온 그림이 작업물을 가리켜(`from`) 새 판을 알아본다. 개념노트는 「새 개념노트」로 만든다.
- **가져온 공용 그림을 넣은 노트를 그 작업물의 쓰임으로 센다.** (2026-12-11)
  - 출처: 명세 51 · B, #1176

<!-- en -->
- Importing happens on the library side. The project's Outputs screen, Info panel and inbox have no menu that sends an output to the library.
- The ⋯ menu of an output card in Library › Outputs › By project has "Import to shared" and "Open in project".
- The "Import to shared" dialog takes a figure name (default: the file name without its extension), a description and a file name (default: the output's file name). The app copies the current version's file to `figures/` in the shared library and writes the name, the description and `from: { project, output, v }` (the project, output and version it came from) in that figure's `figures.yaml` entry.
- Only figure formats (tikz, svg, png, jpg, pdf) are imported. gif, webp and data are not.
- If a shared figure with the same file name came from somewhere else or has no origin, the app does not import and asks for another file name. One output is imported as one shared figure only.
- The card of an imported output carries an "Imported" tag. When a newer version comes after the import it carries "Newer version", and "Replace shared figure" in the menu replaces that shared figure's file with the new version and updates the version in `from`. Without a newer version, "Replace shared figure" is off.
- Importing does not change the output's state. When a note or concept note embeds the imported shared figure, each such note counts as one use of the output. These uses also block archiving and deleting.
- "Used as evidence in" in the output's Info panel groups these uses under "Used as shared figure "name"" as note tags. "Open figure" next to it opens that shared figure in the library.
- Concept notes are made with "New concept note" in Knowledge. There is no way to make a concept note from an output.
### Purpose
- Figures from one project should become the starting point of the next research.
### Intent
- Leave the project's outputs as they are; the library side picks only the figures to use again and imports a copy. An imported figure remembers which output and version it came from, so a newer version is noticed.
### Done when
- The user actually uses importing outputs as shared figures from the library in their research.
- The user sees an imported figure among the shared figures and notices an output with a newer version by "Newer version".
### Out of scope
- Outputs that are not figures (data, reports, mockups) are not imported to the library.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- After an import the output stays in its project, and its state does not change.
- The storage (`figures/`, `figures.yaml`) and `![[name]]` in notes stay the same.
### Decisions
- **Add outputs to the library (figures, knowledge).** (2026-12-02)
  - Source: #995
- **The library pulls outputs instead of the project pushing them. Adding as knowledge is removed. Only figure formats show in the library, and the storage stays the same (user decision).** (2026-12-09)
  - Why: the library side chooses what goes in the library, and an imported figure points to its output (`from`) so a newer version is noticed. Concept notes are made with "New concept note".
- **A note that embeds an imported shared figure counts as a use of its output.** (2026-12-11)
  - Source: spec 51 · B, #1176
