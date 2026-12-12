---
id: map
card: feature
tier: core
status: done
definition: layout/project
component: 진술
title: { ko: 지도, en: Map }
goal:
  ko: 사용자는 진술과 노트가 무엇에 기대고 어디까지 했는지 지도에서 따라간다.
  en: On the map the user follows what statements and notes rely on and how far the work is.
summary:
  ko: 지도는 진술과 노트가 무엇에 기대고 어디까지 했는지 보입니다. 지도에는 초점 보기와 목록이 있습니다.
  en: The map shows what statements and notes rely on and how far the work is. The map has a focus view and a list.
code:
  - apps/web/src/MapPage.tsx
---
<!-- ko -->
- 사용자는 원고 화면의 「지도 보기」로 지도를 엽니다. 지도에는 초점 보기와 목록이 있습니다.
- 초점 보기는 고른 진술이나 노트를 가운데에 둡니다.
  - 진술을 고르면 그 진술이 기대는 것과 그 진술이 쓰이는 곳을 양쪽에 보입니다.
  - 노트를 고르면 그 노트가 증명하는 진술과, 같은 진술을 증명하는 다른 노트를 양쪽에 보입니다. 진술이 없는 프로젝트에서는 같은 주제의 노트를 보입니다.
- 목록은 진술과 노트를 순서대로 보이고 어디까지 했는지 보입니다.
- 지도는 진술의 `proofs:`에 적힌 노트만 보입니다. 진술이 없는 프로젝트에서는 모든 노트를 보입니다.
### 목적
- 증명이 여러 노트에 나뉘면, 어느 진술이 무엇에 기대고 어디까지 했는지 한눈에 보기 어렵습니다.
### 의도
- 증명 구조를 읽기 쉽게, 고른 것 하나를 가운데 두고 그 앞뒤만 봅니다.
### 종결 조건
- 사용자는 지도를 실제 연구에 쓴다.
- 사용자는 진술 하나를 골라 그것이 기대는 것과 쓰이는 곳을 따라간다.
### 범위 밖
- 지도는 자유 배치 그래프를 쓰지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 지도에 보이는 노트는 진술의 `proofs:`가 정합니다.
### 결정
- **지도는 자유 배치 그래프를 쓰지 않는다(0.1.0부터).** (2026-10-08)
  - 까닭: 자유 배치 그래프는 증명 구조를 읽는 데 덜 도움이 된다.

<!-- en -->
- Click "View map" on the manuscript screen to open the map. The map has a focus view and a list.
- The focus view puts the selected statement or note in the middle.
  - For a statement, it shows on either side what the statement relies on and where the statement is used.
  - For a note, it shows on either side the statements the note proves and other notes that prove the same statements. In a project without statements, it shows the notes of the same topic.
- The list shows the statements and the notes in order and shows how far the work is.
- The map shows only the notes in `proofs:` of a statement. In a project without statements, it shows all notes.
### Purpose
- When a proof is split across several notes, it is hard to see at a glance what each statement relies on and how far the work is.
### Intent
- To keep the proof structure easy to read, put one selected item in the middle and see only what comes before and after it.
### Done when
- The user actually uses the map in the user's research.
- The user selects one statement and follows what it relies on and where it is used.
### Out of scope
- The map does not use a free-layout graph.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- The `proofs:` of a statement decides which notes the map shows.
### Decisions
- **The map does not use a free-layout graph (since 0.1.0).** (2026-10-08)
  - Why: a free-layout graph helps less to read the structure of a proof.
