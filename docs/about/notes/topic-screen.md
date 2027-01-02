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
  - apps/web/src/TopicTree.tsx
  - apps/web/src/AgentTopicCard.tsx
  - apps/web/src/ChangeBox.tsx
  - apps/web/src/topicCard.ts
  - apps/server/src/agentTopicCard.ts
  - packages/core/src/contract/topicCard.ts
  - packages/core/src/contract/topicCardValues.ts
---
<!-- ko -->
- 사용자가 주제 이름을 누르면 앱이 주제 화면을 엽니다. 이 주제의 노트가 노트 카드로 있습니다. 노트 하나가 여러 주제에 들면 그 노트는 모든 주제 화면에 카드로 보입니다.
- 노트 카드는 지식 첫 화면과 논문 첫 화면과 같은 문서 카드입니다(11/30). 카드에는 고친 날만 보이고, 시각은 마우스를 올리면 보입니다.
  - 미리보기는 노트를 열었을 때의 모습입니다. Markdown 노트는 읽기 화면처럼 보입니다. LaTeX 노트는 컴파일한 PDF의 첫 쪽을 보이고, 이 컴퓨터에 PDF가 없으면 원문의 앞부분을 보입니다.
  - 속성은 상태, 성격, 최근 시각입니다. 사용자가 확인한 노트(정본)는 최근 시각의 자리에 ✓와 확인한 날을 보입니다. 확인한 뒤 본문이 바뀌면 「확인 뒤 고침」을 보입니다. 노트는 그대로인데 그 노트가 링크한 노트나 개념노트의 본문이 확인한 뒤에 바뀌면 ✓ 옆에 「기댄 글이 바뀜」을 보입니다. 확인한 날 안에 바뀌어도 보입니다. 누르면 앱이 그 글을 엽니다. 확인 전인 노트에는 표시가 없습니다(12/29, 명세 156). 성격은 증명, 계산, 이론, 검증, 요약, 탐색, 미분류입니다. 계산 노트는 수치를 돌립니다. 이론 노트는 식을 유도하고 확인합니다.
  - 속성을 가리키면 앱이 노트가 든 주제, 「멈춤」 노트와 「폐기」 노트의 다시 열 조건, 설명을 보입니다.
  - 사용자가 ☆로 즐겨찾기한 노트는 어느 정렬에서도 앞에 옵니다.
- 정렬은 최근 작업, 상태, 이름입니다. 「해결」 노트와 「폐기」 노트는 접는 패널에 모입니다. 확인한 노트는 「해결」이어도 접지 않습니다. 정렬이 「상태」이면 이 노트도 다른 노트와 함께 놓입니다.
- 「＋ 노트 만들기」는 이 주제에 새 노트를 만듭니다. 「노트 지정하기」는 다른 주제의 노트나 「주제 없는 노트」의 노트를 이 주제에도 지정합니다. 그 노트의 원래 주제와 주 주제는 그대로입니다. 주제가 없던 노트는 이 주제가 주 주제가 됩니다.
- 옛날에 원고의 장을 묶은 주제는 「원고의 장 n개」를 보이고, 여기서 장 목록을 엽니다.
- 왼쪽 사이드바도 주제 아래에 같은 노트를 보입니다. 노트의 원래 자리는 주 주제 아래입니다. 주 주제가 다른 노트는 이 주제 아래에 흐린 글씨로 한 번 더 보이고, 가리키면 주 주제 이름을 보입니다(10/28).
- 사이드바의 노트 줄에서는 확인한 노트에만 ✓가 붙습니다. 사용자는 사이드바에서 주제도 정리합니다(12/29, 명세 156).
  - 「주제」 옆의 ＋는 새 주제를 만들고 그 주제 화면을 엽니다. 주제 이름의 연필은 이름을 그 자리에서 고칩니다. ↵는 저장하고 Esc는 취소합니다.
  - 노트를 다른 주제로 끌어 놓으면 끌어온 자리의 주제만 바뀌고, 그 노트의 다른 주제는 그대로입니다. 「주제 없는 노트」에 놓으면 그 노트의 주제를 모두 뺍니다.
- 주제 이름 아래의 설명은 여섯 줄까지 보이고 「더 보기」로 폅니다(12/26).
- 사용자는 「주제 수정」 창에서 이름(80자), 설명(1,000자), 카드 미리보기 글(30자), 그림, 바탕색을 고칩니다. 바탕색은 프로젝트 색(기본값)이나 정해 둔 다섯 색입니다.
  - 설명의 「- 」는 목록을 만듭니다. 카드 미리보기 글의 `$…$`는 수식입니다. 그림과 바탕색은 창 안의 주제 카드에 바로 보입니다.
  - 주제의 노트 성격은 노트들의 성격을 모은 「자동」으로만 보입니다. 노트의 성격은 그 노트의 오른쪽 사이드바에서 고릅니다.
  - Esc는 취소하고 ⌘↵는 저장합니다.
  - 다른 곳에서 `research.yaml`이 바뀌었으면 앱은 저장하지 않고 알립니다.
- 주제 이름 옆의 「주제 옮기기」(→)는 주제와 노트를 다른 프로젝트로 옮깁니다(12/29). 규칙은 「노트 옮기기」 절에 있습니다.
- 에이전트는 이미 있는 주제의 이름과 설명을 바꾸자고 제안합니다(12/26, 도구 `topic_propose`). 그 대화에 「주제를 바꿀까요?」 카드가 열립니다.
  - 카드는 「변경 전 | 변경 후」로 한쪽씩 보이고, 처음에는 변경 후를 보입니다. 빠지는 글은 분홍, 새 글은 초록으로 칠합니다. 절반 넘게 바뀐 설명은 칠하지 않습니다. 긴 설명은 자르지 않고 상자 안에서 내려 봅니다.
  - 「바꾸기」를 누르면 앱이 제안한 칸만 저장합니다. 「수정」은 제안한 값으로 채운 「주제 수정」 창을 엽니다. 「바꾸지 않기」는 카드를 닫습니다. 누르기 전에는 아무 값도 바뀌지 않습니다.
  - 카드가 열린 뒤 그 칸이 다른 곳에서 바뀌었으면 저장하지 않고 바뀐 칸을 알립니다.
  - 같은 주제의 새 제안은 답하지 않은 옛 카드를 대신합니다. 다른 주제의 카드는 그대로 있습니다.
  - 카드 미리보기 글 · 그림 · 바탕색 · 즐겨찾기와 주제 삭제는 제안할 수 없습니다. 중앙 대화는 이 카드를 열지 못합니다.
  - 사용자의 답은 대화를 깨우지 않고, 다음에 보내는 말과 함께 에이전트에게 갑니다.
- 「주제 없는 노트」는 주제를 정하지 않은 노트를 성격과 관계없이 모은 화면이고, 주제 화면과 같습니다. 작업에 딸린 노트는 여기가 아니라 그 작업의 「노트와 작업물」에 있습니다(12/29, 명세 156). 주제가 하나도 없는 프로젝트에서도, 폰에서도 같은 이름입니다(12/23). 노트의 오른쪽 사이드바에서 주제를 고르면 그 노트는 그 주제로 갑니다.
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
- 확인 표시(✓)는 사용자가 확인한 글에만 붙습니다.
- 다른 곳에서 `research.yaml`이 바뀌었으면 덮어쓰지 않고 알립니다.
- 노트 카드는 지식 · 논문 첫 화면과 같은 문서 카드를 씁니다.
- 주제 제안 카드는 사용자만 답합니다. 에이전트와 중앙은 답하지 못합니다.
### 결정
- **노트 성격에 「이론」을 더한다.** (2026-10-28)
  - 출처: #285
- **사이드바 주제 아래에 두 번째 주제로 걸친 노트도 흐리게 보인다.** (2026-10-28)
  - 출처: #280
- **노트 카드는 지식 첫 화면과 논문 첫 화면과 같은 문서 카드를 쓴다.** (2026-11-30)
  - 출처: #864
- **에이전트는 주제의 이름과 설명을 바로 고치지 않고 카드로 제안한다. 카드는 「변경 전 | 변경 후」로 보인다(시안 topic-card-a2).** (2026-12-26)
  - 까닭: 주제 설명은 사용자가 노트를 묶는 기준이라, 바뀐 글을 사용자가 보고 정한다.
  - 다시 볼 때: 사용자가 제안을 늘 그대로 받아 카드가 번거로울 때.
  - 출처: 사용자 피드백 12/25 18:59
- **문서 카드 미리보기는 원문 글자 대신 문서를 열었을 때의 모습으로 보인다.** (2026-11-30)
  - 출처: #881
- **주제 설명의 한도를 1,000자로 늘리고 줄 수 한도를 없앤다. 주제 화면은 긴 설명을 여섯 줄로 접는다(시안 description-limit).** (2026-12-26)
  - 까닭: 목록으로 쓴 설명이 300자와 20줄을 넘었다. 접지 않으면 긴 설명이 노트 카드를 아래로 민다.
  - 다시 볼 때: 설명이 1,000자로도 모자라 주제에 본문이 필요해질 때.
  - 출처: 사용자 피드백 12/25 19:01
- **확인한 노트(정본)를 카드와 사이드바에서 ✓로 보이고, 확인 전인 노트에는 표시를 붙이지 않는다.** (2026-12-29)
  - 까닭: 노트가 많아지면 믿고 볼 글을 바로 찾기 어렵다. 확인 전까지 표시하면 표시가 거의 모든 노트에 붙는다.
  - 다시 볼 때: 확인 전인 노트를 따로 찾아야 할 때.
  - 출처: 명세 156, 사용자 결정
- **확인한 노트가 링크한 글의 본문이 바뀌면 「기댄 글이 바뀜」을 보이고, ✓와 확인한 날은 그대로 둔다. 「확인함」을 누를 때 링크한 글마다 본문의 해시를 노트 정보에 적고, 지금 글과 견준다.** (2027-01-02)
  - 까닭: 노트의 글은 바뀌지 않았지만 그 근거가 달라졌을 수 있다. 날짜로만 견주면 확인한 날 안에 바뀐 글을 놓치고, 에이전트의 제안을 승인해 확인한 날이 바뀔 때 알림이 함께 사라진다. 사용자가 다시 읽고 「확인함」을 누를 때만 태그가 사라진다.
  - 다시 볼 때: 알림이 너무 잦을 때.
  - 출처: 명세 156, 사용자 결정. 2026-12-29에는 날짜로 견주고 새로 저장하지 않기로 했다

<!-- en -->
- When the user clicks a topic name, the app opens the topic screen. The notes of this topic are there as note cards. If a note is in several topics, the note shows as a card on all of those topic screens.
- A note card is the same document card as on the Knowledge home and the Papers home (11/30). The card shows only the day of the last change; the time shows on hover.
  - The preview is the note as it looks when open. A Markdown note looks like its reading view. A LaTeX note shows the first page of its compiled PDF, and if this computer has no PDF, the start of the source text.
  - The properties are the status, the kind and the last activity. A note the user reviewed shows ✓ and the review date in place of the last activity. If the body changed after the review, it shows "Edited after review". If the note is the same but the body of a note or concept note it links to changed after the review, "Source changed" shows next to ✓, and a click opens that text. A change made on the review day shows too. A note not reviewed yet has no mark (12/29, spec 156). The kinds are Proof, Calculation, Theory, Verification, Summary, Exploration and No kind. A calculation note runs numbers. A theory note derives and checks equations.
  - When the user points to the properties, the app shows the topics of the note, the reopen condition of a "Blocked" or "Dropped" note, and the description.
  - A note that the user stars with ☆ comes first in every sort.
- The sorts are recent work, status and name. "Solved" and "Dropped" notes collect in a foldable panel. A reviewed note does not fold, even when it is "Solved". If the sort is "Status", these notes stay with the other notes.
- "＋ New note" makes a new note in this topic. "Assign notes" assigns notes from other topics or from "Notes without a topic" to this topic too. The original topics and the main topic of those notes stay the same. For a note that had no topic, this topic becomes its main topic.
- A topic that once grouped manuscript chapters shows "Manuscript chapters: n", and the user opens the chapter list there.
- The left sidebar also shows the same notes under the topic. The original place of a note is under its main topic. A note with a different main topic shows once more under this topic in faded text, and pointing to it shows the name of its main topic (10/28).
- In the sidebar only reviewed notes carry ✓. The user also arranges topics in the sidebar (12/29, spec 156).
  - ＋ next to "Topics" makes a new topic and opens its screen. The pencil on a topic name edits the name in place. ↵ saves and Esc cancels.
  - Dragging a note onto another topic changes only the topic it was dragged from; its other topics stay. Dropping it on "Notes without a topic" removes all its topics.
- The description under the topic name shows up to six lines, and "Show more" opens the rest (12/26).
- In the "Edit topic" dialog the user edits the name (80 characters), the description (1,000 characters), the card preview text (30 characters), the image and the background color. The background color is the project color (the default) or one of five set colors.
  - In the description, "- " makes a list. In the card preview text, `$…$` is math. The image and the background color show at once on the topic card in the dialog.
  - The note kind of the topic shows only as "Auto", which collects the kinds of its notes. Select the kind of a note in the right sidebar of that note.
  - Esc cancels and ⌘↵ saves.
  - If `research.yaml` changed in another place, the app does not save and tells the user.
- "Move topic" (→) next to the topic name moves the topic and its notes to another project (12/29). The rules are in the section "Moving notes".
- An agent proposes a new name or description for an existing topic (12/26, tool `topic_propose`). A "Change this topic?" card opens in that conversation.
  - The card shows one side at a time with "Before | After" and opens on After. Removed text is pink and new text is green. A description that changed by more than half is not painted. A long description is not cut; it scrolls inside the box.
  - "Change" saves only the proposed fields. "Edit" opens the Edit topic dialog filled with the proposed values. "Do not change" closes the card. Nothing changes before the user clicks.
  - If one of those fields changed elsewhere after the card opened, the app saves nothing and names the changed fields.
  - A new proposal for the same topic replaces its unanswered card. Cards of other topics stay.
  - The card preview text, image, background color, star and deletion cannot be proposed. The Central conversation cannot open this card.
  - The user's answer does not wake the conversation. The agent gets it with the next message.
- "Notes without a topic" collects the notes that have no topic, whatever their kind, and it is the same as a topic screen. Notes of a task are not here but in the "Notes and outputs" of that task (12/29, spec 156). The name is the same in a project with no topics and on a phone (12/23). When the user selects a topic in the right sidebar of a note, the note moves to that topic.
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
- The review mark (✓) is only on text the user reviewed.
- When `research.yaml` changed in another place, do not overwrite it; tell the user.
- Note cards use the same document card as the Knowledge and Papers homes.
- Only the user answers topic change cards. Agents and Central cannot.
### Decisions
- **Add the note kind "Theory".** (2026-10-28)
  - Source: #285
- **Show notes that belong to a topic as a second topic in faded text under that topic in the sidebar.** (2026-10-28)
  - Source: #280
- **Note cards use the same document card as the Knowledge and Papers homes.** (2026-11-30)
  - Source: #864
- **An agent does not edit the name or description of a topic directly but proposes it on a card. The card shows "Before | After" (mockup topic-card-a2).** (2026-12-26)
  - Why: the topic description is how the user groups notes, so the user sees and decides each change.
  - Revisit when: the user accepts every proposal unchanged and the card is only in the way.
  - Source: user feedback 12/25 18:59
- **The preview of a document card shows the document as it looks when open, not its source text.** (2026-11-30)
  - Source: #881
- **Raise the topic description limit to 1,000 characters and drop its line limit. The topic screen folds a long description at six lines (mockup description-limit).** (2026-12-26)
  - Why: descriptions written as a list passed 300 characters and 20 lines. Without the fold, a long description pushes the note cards down.
  - Revisit when: 1,000 characters are not enough and a topic needs a body of its own.
  - Source: user feedback 12/25 19:01
- **Reviewed notes show ✓ on their cards and in the sidebar, and notes not reviewed yet have no mark.** (2026-12-29)
  - Why: with many notes it is hard to find the text to trust. Marking notes not reviewed would put a mark on almost every note.
  - Revisit when: the user needs to find the notes not reviewed yet.
  - Source: spec 156, the user's decision
- **When the body of a text that a reviewed note links to changes, the note shows "Source changed" and keeps ✓ and the review day. When the user clicks "Reviewed", the app writes the body hash of each linked text into the note's info and compares it with the text as it is now.** (2027-01-02)
  - Why: the note itself did not change, but what it rests on may have. Comparing days alone misses a text that changed on the review day, and the tag went away when approving an agent's suggestion moved the review day. The tag goes away only when the user reads the note again and clicks "Reviewed".
  - Revisit when: the tag shows too often.
  - Source: spec 156, the user's decision. On 2026-12-29 the decision was to compare days and store nothing new
