---
id: outputs-to-library
card: feature
tier: core
status: done
definition: layout/project
component: 작업물
title: { ko: 작업물을 라이브러리로 올리기, en: Adding outputs to the library }
goal:
  ko: 사용자는 프로젝트의 작업물 가운데 다시 쓸 그림과 지식을 라이브러리로 올린다.
  en: The user adds the figures and knowledge among a project's outputs that they will use again to the library.
summary:
  ko: 작업물은 라이브러리의 그림(그림 파일의 사본) 또는 지식(그 이름의 개념노트 초안)으로 올립니다. 작업물은 그대로 남습니다.
  en: An output goes to the library as a figure (a copy of an image file) or as knowledge (a concept note draft with that name). The output stays where it is.
code:
  - apps/web/src/OutputPromote.tsx
  - apps/web/src/outputActions.tsx
---
<!-- ko -->
- 갈 곳은 둘뿐입니다. 그림은 그림 파일만 올리고, 라이브러리 그림에 사본과 이름 · 설명을 둡니다. 지식은 그 이름의 개념노트 초안을 만들어 엽니다.
- 작업물의 메뉴나 정보 패널에서 올립니다. 작업물은 그대로 남고, 기다림이었으면 확인함으로 셉니다.
- 라이브러리로 올린 사본은 아직 「쓰임」으로 세지 않습니다.
### 목적
- 한 프로젝트에서 나온 그림과 지식이 다음 연구의 출발점이 되어야 합니다.
### 의도
- 프로젝트의 작업물은 그대로 두고, 다시 쓸 것만 라이브러리로 사본을 올립니다.
### 종결 조건
- 사용자는 작업물을 라이브러리로 올리는 일을 실제 연구에 쓴다.
- 사용자는 올린 그림을 라이브러리 그림에서, 올린 지식을 개념노트 초안으로 본다.
### 범위 밖
- 그림과 지식 말고 다른 곳으로는 올리지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 올려도 작업물은 그대로 남습니다.
### 결정
- 2026-12-02 작업물을 라이브러리(그림 · 지식)로 올린다(#995).

<!-- en -->
- There are only two places. Figure takes image files only and puts a copy with a name and description in the library figures. Knowledge creates and opens a concept note draft with that name.
- Add it from the output's menu or its info panel. The output stays where it is, and if it was Waiting it counts as Checked.
- Copies added to the library are not counted as Used yet.
### Purpose
- Figures and knowledge from one project should become the starting point of the next research.
### Intent
- Leave the project's outputs as they are, and send only a copy of what the user will use again to the library.
### Done when
- The user actually uses adding outputs to the library in the user's research.
- The user sees an added figure in the library figures, and added knowledge as a concept note draft.
### Out of scope
- Outputs go to no place other than figures and knowledge.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- The output stays where it is after the user adds it.
### Decisions
- 2026-12-02 Add outputs to the library (figures, knowledge) (#995).
