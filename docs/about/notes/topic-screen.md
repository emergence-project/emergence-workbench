---
id: topic-screen
card: feature
tier: core
status: done
definition: layout/project
component: 주제
title: { ko: 주제 화면, en: Topic screen }
goal:
  ko: 사용자는 주제 하나의 노트를 한 화면에서 보고, 노트를 만들거나 다른 노트를 그 주제에 지정하고, 주제를 고친다.
  en: The user sees the notes of one topic on one screen, makes notes or assigns other notes to the topic, and edits the topic.
summary:
  ko: 주제 화면은 그 주제의 노트를 문서 카드로 보입니다. 사용자는 여기서 노트를 만들고 다른 노트를 주제에 지정하고, 주제 수정 창에서 주제를 고칩니다.
  en: The topic screen shows the notes of the topic as document cards. Here the user makes notes, assigns other notes to the topic, and edits the topic in the Edit topic dialog.
code:
  - apps/web/src/Topics.tsx
  - apps/web/src/TopicCardView.tsx
  - apps/web/src/NoteCardView.tsx
  - apps/web/src/TopicEditDialog.tsx
  - apps/web/src/AddNotesDialog.tsx
  - apps/web/src/docPreviewHtml.ts
  - apps/web/src/docPreviewText.ts
  - apps/web/src/CardImage.tsx
  - apps/web/src/CardImagePicker.tsx
  - apps/web/src/cardImagePickerData.ts
  - apps/web/src/cardImageReference.ts
  - packages/core/src/card-image.ts
  - apps/web/src/parts/cardParts.tsx
  - packages/core/src/char-count.ts
  - apps/web/src/api/notes.ts
  - apps/server/src/noteList.ts
  - apps/server/src/routes/notes.ts
  - apps/server/src/topics.ts
  - apps/server/src/routes/topics.ts
  - apps/web/src/topicNotes.ts
---
<!-- ko -->
- 사용자가 주제 이름을 누르면 앱이 주제 화면을 엽니다. 이 주제의 노트가 노트 카드로 있습니다. 노트 하나가 여러 주제에 들면 그 노트는 모든 주제 화면에 카드로 보입니다.
- 노트 카드는 지식 첫 화면과 논문 첫 화면과 같은 문서 카드입니다(11/30).
  - 미리보기는 노트를 열었을 때의 모습입니다. Markdown 노트는 읽기 화면처럼 보입니다. LaTeX 노트는 컴파일한 PDF의 첫 쪽을 보이고, 이 컴퓨터에 PDF가 없으면 원문의 앞부분을 보입니다.
  - 속성은 상태, 성격, 최근 시각입니다. 성격은 증명, 계산, 이론, 검증, 요약, 탐색, 미분류입니다. 계산 노트는 수치를 돌립니다. 이론 노트는 식을 유도하고 확인합니다.
  - 속성을 가리키면 앱이 노트가 든 주제, 「멈춤」 노트와 「폐기」 노트의 다시 열 조건, 설명을 보입니다.
  - 사용자가 ☆로 즐겨찾기한 노트는 어느 정렬에서도 앞에 옵니다.
- 정렬은 최근 작업, 상태, 이름입니다. 「해결」 노트와 「폐기」 노트는 접는 패널에 모입니다. 정렬이 「상태」이면 이 노트도 다른 노트와 함께 놓입니다.
- 「＋ 노트 만들기」는 이 주제에 새 노트를 만듭니다. 「노트 지정하기」는 다른 주제의 노트나 「주제 없는 노트」의 노트를 이 주제에도 지정합니다. 그 노트의 원래 주제와 주 주제는 그대로입니다. 주제가 없던 노트는 이 주제가 주 주제가 됩니다.
- 옛날에 원고의 장을 묶은 주제는 「원고의 장 n개」를 보이고, 여기서 장 목록을 엽니다.
- 왼쪽 사이드바도 주제 아래에 같은 노트를 보입니다. 노트의 원래 자리는 주 주제 아래입니다. 주 주제가 다른 노트는 이 주제 아래에 흐린 글씨로 한 번 더 보이고, 가리키면 주 주제 이름을 보입니다(10/28).
- 주제 이름 아래의 설명은 여섯 줄까지 보이고 「더 보기」로 폅니다(12/26).
- 사용자는 「주제 수정」 창에서 이름(80자), 설명(1,000자), 카드 미리보기 글(30자), 그림, 바탕색을 고칩니다. 바탕색은 프로젝트 색(기본값)이나 정해 둔 다섯 색입니다.
  - 설명의 「- 」는 목록을 만듭니다. 카드 미리보기 글의 `$…$`는 수식입니다. 그림과 바탕색은 창 안의 주제 카드에 바로 보입니다.
  - 주제의 노트 성격은 노트들의 성격을 모은 「자동」으로만 보입니다. 노트의 성격은 그 노트의 오른쪽 사이드바에서 고릅니다.
  - Esc는 취소하고 ⌘↵는 저장합니다.
  - 다른 곳에서 `research.yaml`이 바뀌었으면 앱은 저장하지 않고 알립니다.
- 「주제 없는 노트」는 주제를 정하지 않은 노트를 성격과 관계없이 모은 화면이고, 주제 화면과 같습니다. 주제가 하나도 없는 프로젝트에서도, 폰에서도 같은 이름입니다(12/23). 노트의 오른쪽 사이드바에서 주제를 고르면 그 노트는 그 주제로 갑니다.
### 목적
- 한 소주제에 딸린 노트를 한곳에서 보고 묶고 싶습니다.
### 의도
- 주제는 노트를 묶기만 하고, 노트 하나가 여러 주제에 들어도 원래 자리(주 주제)는 하나로 둡니다.
### 종결 조건
- 사용자는 주제 화면을 실제 연구에 쓴다.
- 사용자는 다른 주제의 노트를 이 주제에도 지정하고, 그 노트의 주 주제가 그대로인 것을 본다.
- 사용자는 주제 수정 창에서 고친 그림과 바탕색을 저장 전에 본다.
### 범위 밖
- 주제는 자기 본문을 두지 않습니다. 주제 안에 주제를 두지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 노트 지정은 그 노트의 원래 주제와 주 주제를 바꾸지 않습니다.
- 다른 곳에서 `research.yaml`이 바뀌었으면 덮어쓰지 않고 알립니다.
- 노트 카드는 지식 · 논문 첫 화면과 같은 문서 카드를 씁니다.
### 결정
- **노트 성격에 「이론」을 더한다.** (2026-10-28)
  - 출처: #285
- **사이드바 주제 아래에 두 번째 주제로 걸친 노트도 흐리게 보인다.** (2026-10-28)
  - 출처: #280
- **노트 카드는 지식 첫 화면과 논문 첫 화면과 같은 문서 카드를 쓴다.** (2026-11-30)
  - 출처: #864
- **문서 카드 미리보기는 원문 글자 대신 문서를 열었을 때의 모습으로 보인다.** (2026-11-30)
  - 출처: #881
- **주제 설명의 한도를 1,000자로 늘리고 줄 수 한도를 없앤다. 주제 화면은 긴 설명을 여섯 줄로 접는다(시안 description-limit).** (2026-12-26)
  - 까닭: 목록으로 쓴 설명이 300자와 20줄을 넘었다. 접지 않으면 긴 설명이 노트 카드를 아래로 민다.
  - 다시 볼 때: 설명이 1,000자로도 모자라 주제에 본문이 필요해질 때.
  - 출처: 사용자 피드백 12/25 19:01

<!-- en -->
- When the user clicks a topic name, the app opens the topic screen. The notes of this topic are there as note cards. If a note is in several topics, the note shows as a card on all of those topic screens.
- A note card is the same document card as on the Knowledge home and the Papers home (11/30).
  - The preview is the note as it looks when open. A Markdown note looks like its reading view. A LaTeX note shows the first page of its compiled PDF, and if this computer has no PDF, the start of the source text.
  - The properties are the status, the kind and the last activity. The kinds are Proof, Calculation, Theory, Verification, Summary, Exploration and No kind. A calculation note runs numbers. A theory note derives and checks equations.
  - When the user points to the properties, the app shows the topics of the note, the reopen condition of a "Blocked" or "Dropped" note, and the description.
  - A note that the user stars with ☆ comes first in every sort.
- The sorts are recent work, status and name. "Solved" and "Dropped" notes collect in a foldable panel. If the sort is "Status", these notes stay with the other notes.
- "＋ New note" makes a new note in this topic. "Assign notes" assigns notes from other topics or from "Notes without a topic" to this topic too. The original topics and the main topic of those notes stay the same. For a note that had no topic, this topic becomes its main topic.
- A topic that once grouped manuscript chapters shows "Manuscript chapters: n", and the user opens the chapter list there.
- The left sidebar also shows the same notes under the topic. The original place of a note is under its main topic. A note with a different main topic shows once more under this topic in faded text, and pointing to it shows the name of its main topic (10/28).
- The description under the topic name shows up to six lines, and "Show more" opens the rest (12/26).
- In the "Edit topic" dialog the user edits the name (80 characters), the description (1,000 characters), the card preview text (30 characters), the image and the background color. The background color is the project color (the default) or one of five set colors.
  - In the description, "- " makes a list. In the card preview text, `$…$` is math. The image and the background color show at once on the topic card in the dialog.
  - The note kind of the topic shows only as "Auto", which collects the kinds of its notes. Select the kind of a note in the right sidebar of that note.
  - Esc cancels and ⌘↵ saves.
  - If `research.yaml` changed in another place, the app does not save and tells the user.
- "Notes without a topic" collects the notes that have no topic, whatever their kind, and it is the same as a topic screen. The name is the same in a project with no topics and on a phone (12/23). When the user selects a topic in the right sidebar of a note, the note moves to that topic.
### Purpose
- The user wants to see and group the notes of one subtopic in one place.
### Intent
- A topic only groups notes, and even when a note is in several topics, it keeps one original place (its main topic).
### Done when
- The user actually uses the topic screen in the user's research.
- The user assigns a note from another topic to this topic too, and the user sees that its main topic stays the same.
- The user sees the image and background color the user edited in the Edit topic dialog before the user saves.
### Out of scope
- A topic has no body of its own. Topics are not nested.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Assigning a note does not change its original topics or its main topic.
- When `research.yaml` changed in another place, do not overwrite it; tell the user.
- Note cards use the same document card as the Knowledge and Papers homes.
### Decisions
- **Add the note kind "Theory".** (2026-10-28)
  - Source: #285
- **Show notes that belong to a topic as a second topic in faded text under that topic in the sidebar.** (2026-10-28)
  - Source: #280
- **Note cards use the same document card as the Knowledge and Papers homes.** (2026-11-30)
  - Source: #864
- **The preview of a document card shows the document as it looks when open, not its source text.** (2026-11-30)
  - Source: #881
- **Raise the topic description limit to 1,000 characters and drop its line limit. The topic screen folds a long description at six lines (mockup description-limit).** (2026-12-26)
  - Why: descriptions written as a list passed 300 characters and 20 lines. Without the fold, a long description pushes the note cards down.
  - Revisit when: 1,000 characters are not enough and a topic needs a body of its own.
  - Source: user feedback 12/25 19:01
