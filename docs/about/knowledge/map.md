---
id: map
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 지식 지도, en: Knowledge map }
goal:
  ko: 사용자는 개념노트 전체가 분야마다 어떻게 이어졌는지 한눈에 보고, 개념 하나의 이웃을 따라간다.
  en: The user sees at a glance how all concept notes link within each field, and follows the neighbors of one concept.
summary:
  ko: 개념 하나가 점 하나이고, 점 색은 분야, 점 모양은 노트 상태입니다. 전체 지도와 초점 보기 둘뿐이고, 점을 누르면 오른쪽에 미리 봅니다.
  en: Each concept is one dot; the dot color is its field and the dot shape its note status. There are only two views, the full map and focus, and clicking a dot previews it on the right.
code:
  - apps/web/src/KnowledgeMap.tsx
  - apps/web/src/KnowledgeGraph.tsx
  - apps/web/src/graphEngine.ts
  - apps/web/src/knowledgeLayout.ts
  - apps/web/src/styles/knowledge-map.css
  - packages/core/src/field-colors.ts
---
<!-- ko -->
- 전체 지도에서 모든 개념은 점 하나씩입니다. 분야(분류의 맨 위)마다 군집이 저절로 떨어져 놓이고, 연결된 점은 군집 안에서 서로 당깁니다. 자리는 저장하지 않고, 같은 자료면 늘 같은 자리입니다.
- 점의 색은 분야, 모양은 노트 상태, 크기는 연결 수입니다. 연결 없는 개념(어느 쪽으로도 다른 개념과 링크가 없음)은 흐리게 자기 군집 둘레에 뜹니다.
  - 모양은 확인함 · 확인 전 · 작업 중(빈 절 · TODO) · 빈 노트(제목 · 틀뿐) · Study 원료만의 다섯입니다. 앱이 이미 하는 판단(확인 · 미완성)을 그대로 씁니다.
- 선은 본문 [[링크]]와 `related`이고, 방향 없이 한 쌍에 하나입니다. 서로 링크해도 선은 하나입니다.
- 전체 지도에는 이름을 쓰지 않습니다. 점을 가리키면 이름 · 상태 · 분야 · 연결 수가 보이고, 누르면 이웃만 진해지며 오른쪽 사이드바 「정보」에 미리 보기가 열립니다. 미리 보기의 제목을 누르면 개념노트가 열립니다. 두 번 누르면 초점 보기입니다.
- 초점 보기는 고른 개념을 가운데에 두고 이웃(한 단계) 또는 이웃의 이웃(두 단계)만 그립니다. 가운데와 바로 이웃만 이름을 씁니다.
- 확대는 전체 지도에서 맞춘 크기의 약 80%–370%, 초점 보기에서 약 90%–430%로 묶습니다. 휠 · 트랙패드는 움직인 양만큼만 바꿉니다.
- 범례는 처음에 접혀 있고, 접고 편 것은 이 브라우저가 기억합니다.
- 사용자는 「분야 색」에서 분야마다 색 11개 가운데 하나를 고릅니다. 회색은 분류 없음 전용이라 고를 수 없습니다. 다른 분야가 쓰는 색을 고르면 두 분야의 색을 맞바꿉니다. 고른 색은 라이브러리 `subjects.yaml` 맨 위 분류의 `color:`에 적혀 모든 컴퓨터가 같은 색을 봅니다. 「모두 기본값」은 모두 되돌립니다. 분류 나무가 없으면 기본 색만 씁니다.
- `subjects.yaml`을 손으로 고쳐 두 분야가 같은 색을 적었으면 큰 분야가 그 색을 갖고, 다른 분야는 아직 아무도 쓰지 않은 기본 색을 받습니다. 적어 둔 회색은 무시합니다. 분야가 11개를 넘으면 기본 색이 다시 처음부터 돌고, 범례에 「분야가 11개를 넘어 같은 색을 쓰는 분야가 있습니다.」가 보입니다.
- 지도를 그리는 라이브러리는 지도를 열 때 받습니다. WebGL을 쓸 수 없는 브라우저에서는 지도 자리에만 까닭이 보이고, 머리줄과 앱의 다른 화면은 그대로 씁니다.
### 목적
- 개념노트가 많아지면 어느 분야에 무엇이 있고 무엇이 서로 이어졌는지 목록으로는 보이지 않습니다.
### 의도
- 옵시디언처럼 점 그래프로 전체를 보고, 개념 하나에 초점을 두어 이웃을 따라갑니다. 조작은 적게 둡니다.
### 종결 조건
- 사용자는 지식 지도를 실제 연구에 쓴다.
- 사용자는 전체 지도에서 연결 없는 개념을 찾는다.
- 사용자는 초점 보기에서 이웃을 따라가 개념노트를 연다.
### 범위 밖
- 군집을 끌어 옮기기와 분야 이름을 지도에 쓰기(11/28). 까닭: 「자유도가 너무 높으면 조작이 복잡해진다」.
- 전체 지도와 초점 보기 밖의 보기와 거르기.
### 중단 조건
- 사용자가 개념노트 사이의 연결을 목록으로 보는 편이 낫다고 판단할 때.
### 지킬 것
- 보기는 전체 지도와 초점 보기 둘만 둡니다. 거르기 · 다른 보기를 더하지 않습니다.
- 점 색은 「색은 상태에만」의 예외이고 지도 점에만 씁니다(토큰 `--field-*`). 주황 · 빨강 · 노랑은 쓰지 않습니다. 미리 보기의 상태 모양은 무채색입니다.
- 두 분야가 같은 색을 쓰지 않습니다. 분야가 11개를 넘을 때만 예외이고, 범례가 그것을 알립니다.
- 그리기는 sigma.js(WebGL) · graphology · d3-force(MIT · ISC)를 의존성으로 씁니다. 고쳐 쓴 사본(fork)을 두지 않습니다.
### 결정
- **카드에 개념 이름을 박던 지도를 옵시디언식 점 그래프로 바꾼다. 보기는 전체 · 초점 둘, 점 색 = 분야(디자인 기준의 예외), 점 모양 = 노트 상태, 이름은 팝업 · 오른쪽 미리 보기, 초점 보기는 가운데와 바로 이웃만 이름, 범례는 지도 아래 띠(설계 결정 6개 모두 추천대로).** (2026-11-28)
  - 출처: #789
- **분야 이름을 지도에 쓰지 않고 군집도 옮기지 않는다. 확대에 한계를 두고, 조작은 위 머리줄 하나, 범례는 접기, 분야 색은 맞바꾸기로 한다.** (2026-11-28)
  - 까닭: 「자유도가 너무 높으면 조작이 복잡해진다」.
- **미리 보기의 「열기」 버튼을 제목 오른쪽 아이콘으로 옮긴다.** (2026-11-28)
  - 출처: #792
- **범례를 처음에 접는다.** (2026-11-29)
  - 까닭: 늘 펼친 띠가 지도를 가렸다.
- **지도 위에 떠 있던 둥근 막대를 머리줄 한 줄(세 구역)로 옮긴다. PDF 머리줄도 같이.** (2026-11-30)
  - 출처: 피드백 「떠 있는 툴바」 안 A, #859
- **미리 보기의 열기 아이콘을 빼고 제목을 누르면 개념노트를 연다.** (2026-11-30)
  - 까닭: 사용자 결정 「상자 밖 화살표는 앱 밖으로만, 앱 안은 대상 이름」.
  - 출처: #865
- **고를 수 있는 색을 11개로 하고 회색은 분류 없음에만 쓴다. 적어 둔 색이 겹치면 큰 분야가 갖고, 분야가 11개를 넘어 색이 겹치면 범례에 알린다.** (2026-12-11)
  - 출처: 명세 56, #1187

<!-- en -->
- On the full map, every concept is one dot. Each field (the top of the subject tree) forms its own cluster, placed apart automatically, and linked dots pull together inside a cluster. Positions are not saved; the same data always lands in the same place.
- The dot color is the field, the shape is the note status, and the size is the number of links. Unlinked concepts (no link to or from another concept) float faded around their own cluster.
  - There are five shapes: reviewed, not reviewed, in progress (empty sections · TODO), empty note (title or outline only), and Study material only. They reuse the app's existing judgments (review · unfinished).
- Lines are text [[links]] and `related`, one undirected line per pair. A mutual link is still one line.
- The full map shows no names. Hover a dot to see its name, status, field and link count. Click it to highlight its neighbors and open a preview under "Info" in the right sidebar. Click the title of the preview to open the concept note. Double-click a dot to focus it.
- Focus puts the chosen concept in the middle with its neighbors (one step) or neighbors of neighbors (two steps). Only the center and direct neighbors are named.
- Zoom is limited to about 80%–370% of the fitted size on the full map and about 90%–430% in focus. The wheel or trackpad changes it only as much as the user moves.
- The legend starts folded, and this browser remembers whether it is folded.
- In "Field colors", choose one of 11 colors for each field. Gray is only for no field and cannot be chosen. Choosing a color that another field uses swaps the colors of the two fields. The chosen color is written as `color:` on the top-level subject in the library's `subjects.yaml`, so every computer sees the same colors. "Reset all" returns all of them. Without a subject tree, only the default colors are used.
- If `subjects.yaml` was edited by hand so that two fields name the same color, the larger field keeps it and the others get a default color that no field uses yet. A written gray is ignored. With more than 11 fields the default colors start over, and the legend says "There are more than 11 fields, so some fields share a color."
- The library that draws the map loads when the map is opened. In a browser without WebGL, only the map area shows the reason; the header row and the other screens of the app work as usual.
### Purpose
- With many concept notes, a list does not show what is in each field and what links to what.
### Intent
- See the whole as a dot graph, as in Obsidian, and focus on one concept to follow its neighbors. Keep the controls few.
### Done when
- The user actually uses the knowledge map in the user's research.
- The user finds unlinked concepts on the full map.
- The user follows neighbors in focus and opens a concept note.
### Out of scope
- Dragging clusters and writing field names on the map (11/28). Why: "too much freedom makes it complicated".
- Views and filters other than the full map and focus.
### Stop when
- The user decides that it is better to see links between concept notes as lists.
### Keep
- Only two views, the full map and focus. Do not add filters or other views.
- Dot color is an exception to "color only for status" and is used only for map dots (tokens `--field-*`). No orange, red or yellow. The status shapes in the preview are neutral.
- No two fields share a color. The only exception is more than 11 fields, and the legend says so.
- Drawing uses sigma.js (WebGL), graphology and d3-force (MIT · ISC) as dependencies. Do not keep a modified copy (fork).
### Decisions
- **The map that stamped concept names on cards becomes an Obsidian-style dot graph. Two views, full and focus; dot color = field (an exception to the design rule); dot shape = note status; names in a popup and the right preview; focus names only the center and direct neighbors; the legend is a strip under the map (all six design decisions as recommended).** (2026-11-28)
  - Source: #789
- **No field names on the map and no moving clusters. Zoom has limits, controls sit in one top header row, the legend folds, and field colors swap.** (2026-11-28)
  - Why: "too much freedom makes it complicated".
- **The preview's "Open" button moves to an icon right of the title.** (2026-11-28)
  - Source: #792
- **The legend starts folded.** (2026-11-29)
  - Why: the always-open strip covered the map.
- **The rounded bar floating over the map moves into one header row with three zones. The PDF header row too.** (2026-11-30)
  - Source: feedback "floating toolbar", option A, #859
- **The preview's open icon is gone; clicking the title opens the concept note.** (2026-11-30)
  - Why: the user's decision "the arrow-out-of-a-box only for leaving the app; inside the app, the target's name".
  - Source: #865
- **Eleven colors can be chosen, and gray is only for no field. When written colors clash, the larger field keeps it, and when more than 11 fields share colors, the legend says so.** (2026-12-11)
  - Source: spec 56, #1187
