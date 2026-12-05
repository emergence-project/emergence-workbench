---
title: { ko: 주제 화면, en: Topic screen }
summary:
  ko: 주제 화면은 그 주제의 노트를 문서 카드로 보입니다. 사용자는 여기서 노트를 만들고 다른 노트를 주제에 지정합니다.
  en: The topic screen shows the notes of the topic as document cards. Here you make notes and assign other notes to the topic.
code:
  - apps/web/src/Topics.tsx
  - apps/web/src/TopicCardView.tsx
  - apps/web/src/NoteCardView.tsx
  - apps/web/src/TopicEditDialog.tsx
  - apps/web/src/AddNotesDialog.tsx
  - apps/web/src/docPreviewHtml.ts
  - apps/web/src/docPreviewText.ts
prs: [53, 73, 75, 280, 285]
---
<!-- ko -->
- **사용자가 왼쪽 사이드바에서 주제 이름을 누르면 앱이 주제 화면을 엽니다.** 머리에는 주제 이름, 즐겨찾기, 설명이 있습니다. 그 아래에 이 주제의 노트가 노트 카드로 있습니다.
  - 노트 하나가 여러 주제에 들면 그 노트는 모든 주제 화면에 카드로 보입니다.
- **노트 카드는 지식 첫 화면과 논문 첫 화면과 같은 문서 카드입니다.**
  - 카드 위쪽은 노트를 열었을 때의 모습을 작고 옅게 보입니다. Markdown 노트는 읽기 화면처럼 보입니다. LaTeX 노트는 컴파일한 PDF의 첫 쪽을 보입니다. 이 컴퓨터에 PDF가 없으면 원문의 앞부분을 보입니다.
  - 카드 아래쪽은 제목과 속성 한 줄을 보입니다. 속성은 상태, 성격, 최근 시각입니다.
  - 성격은 증명, 계산, 이론, 검증, 요약, 탐색, 미분류입니다. 계산 노트는 수치를 돌립니다. 이론 노트는 식을 유도하고 확인합니다.
  - 사용자가 속성 줄을 가리키면 앱이 노트가 든 주제, 「멈춤」 노트와 「폐기」 노트의 다시 열 조건, 설명을 보입니다.
  - 사용자가 카드의 ☆로 즐겨찾기한 노트는 어느 정렬에서도 앞에 옵니다.
- **정렬은 최근 작업, 상태, 이름입니다.** 「해결」 노트와 「폐기」 노트는 아래의 접는 칸에 모입니다. 정렬이 「상태」이면 이 노트도 다른 노트와 함께 놓입니다.
- **카드 줄 맨 앞의 점선 카드는 두 명령을 담습니다.**
  - 「＋ 노트 만들기」는 이 주제에 새 노트를 만듭니다.
  - 「노트 지정하기」는 다른 주제의 노트나 「노트들」의 노트를 이 주제에도 지정합니다. 그 노트의 원래 주제와 주 주제는 그대로입니다. 주제가 없던 노트는 이 주제가 주 주제가 됩니다.
- 옛날에 원고의 장을 묶은 주제는 아래에 「원고의 장 n개」를 보입니다. 사용자는 여기서 장 목록을 엽니다.
- **왼쪽 사이드바도 주제 아래에 같은 노트를 보입니다.** 노트의 원래 자리는 주 주제 아래입니다. 주 주제가 다른 노트는 이 주제 아래에 흐린 글씨로 한 번 더 보입니다. 사용자가 그 노트를 가리키면 앱이 주 주제 이름을 보입니다.
- **사용자는 「주제 수정」 창에서 주제를 수정합니다.** 사용자는 머리의 연필로 이 창을 엽니다.
  - 창에서 사용자는 이름(80자), 설명(300자), 카드 미리보기 글(30자), 그림, 바탕색을 수정합니다. 바탕색은 프로젝트 색(기본값)이나 정해 둔 다섯 색입니다.
  - 설명의 「- 」는 목록을 만듭니다. 카드 미리보기 글의 `$…$`는 수식입니다.
  - 그림과 바탕색은 창 오른쪽의 주제 카드에 바로 보입니다.
  - 주제의 노트 성격은 노트들의 성격을 모은 「자동」으로만 보입니다. 사용자는 노트의 성격을 그 노트의 오른쪽 사이드바에서 고릅니다.
  - Esc는 취소하고 ⌘↵는 저장합니다.
  - 다른 곳에서 `research.yaml`이 바뀌었으면 앱은 저장하지 않고 알립니다.
- **「노트들」은 주제가 없는 노트의 화면입니다.** 주제 화면과 모양이 같습니다. 사용자가 노트의 오른쪽 사이드바에서 주제를 고르면 그 노트는 그 주제로 갑니다.
### 결정
- 2026-11-30 **노트 카드는 지식 첫 화면과 논문 첫 화면과 같은 문서 카드를 쓴다.**
<!-- en -->
- **When you click a topic name in the left sidebar, the app opens the topic screen.** The header shows the topic name, the favorite star and the description. Below it, the notes of this topic show as note cards.
  - If a note is in several topics, the note shows as a card on all of those topic screens.
- **A note card is the same document card as on the Knowledge home and the Papers home.**
  - The top of the card shows a small, faint picture of the note as it looks when open. A Markdown note looks like its reading view. A LaTeX note shows the first page of its compiled PDF. If this computer has no PDF, the card shows the start of the source text.
  - The bottom of the card shows the title and one line of properties. The properties are the status, the kind and the last activity.
  - The kinds are Proof, Calculation, Theory, Verification, Summary, Exploration and No kind. A calculation note runs numbers. A theory note derives and checks equations.
  - When you point to the property line, the app shows the topics of the note, the reopen condition of a "Blocked" or "Dropped" note and the description.
  - A note that you star with ☆ on its card comes first in every sort.
- **The sorts are recent work, status and name.** "Solved" notes and "Dropped" notes collect in a foldable area below. If the sort is "Status", these notes stay with the other notes.
- **The dashed card at the start of the card row holds two commands.**
  - "＋ New note" makes a new note in this topic.
  - "Assign notes" assigns notes from other topics or from "Loose notes" to this topic too. The original topics and the main topic of those notes stay the same. For a note that had no topic, this topic becomes its main topic.
- A topic that once grouped manuscript chapters shows "Manuscript chapters: n" below. Open the chapter list there.
- **The left sidebar also shows the same notes under the topic.** The original place of a note is under its main topic. A note with a different main topic shows once more under this topic in faded text. When you point to that note, the app shows the name of its main topic.
- **You edit a topic in the "Edit topic" dialog.** Open this dialog with the pencil in the header.
  - In the dialog, you edit the name (80 characters), the description (300 characters), the card preview text (30 characters), the image and the background color. The background color is the project color (the default) or one of five set colors.
  - In the description, "- " makes a list. In the card preview text, `$…$` is math.
  - The image and the background color show immediately on the topic card at the right of the dialog.
  - The note kind of the topic shows only as "Auto", which collects the kinds of its notes. Select the kind of a note in the right sidebar of that note.
  - Esc cancels and ⌘↵ saves.
  - If `research.yaml` changed in another place, the app does not save and tells you.
- **"Loose notes" is the screen of the notes without a topic.** It has the same layout as a topic screen. When you select a topic in the right sidebar of a note, the note moves to that topic.
### Decisions
- 2026-11-30 **Note cards use the same document card as the Knowledge and Papers homes.**
