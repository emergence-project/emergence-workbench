---
id: note-records
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 노트에 기록 남기기, en: Leaving records on a note }
goal:
  ko: 사용자는 노트를 읽으며 메모 · 할 일 · 질문을 그 노트의 한 곳(글 · 그림 · 화면 부위)에 붙여 남긴다.
  en: While the user reads a note, they leave memos, to-dos and questions attached to one place in it (text, a figure, a part of the screen).
summary:
  ko: 오른쪽 사이드바의 기록 패널에 메모 · 할 일 · 질문을 남깁니다. 기록이 남는 곳은 보는 화면이 정하고, 고른 글 · 그림 캡션 · 가리킨 화면 부위에 붙습니다. 노트를 고치게 하는 지시는 에이전트 패널에서 합니다.
  en: In the Records panel of the right sidebar the user leaves memos, to-dos and questions. The screen the user sees decides where a record goes, and it attaches to selected text, a figure caption, or a part of the screen the user points to. Instructions to edit the note go in the Agent panel.
code:
  - apps/web/src/RecordComposer.tsx
  - apps/web/src/RecordsPanel.tsx
  - apps/web/src/recordDrafts.ts
  - apps/web/src/RecordPointer.tsx
  - apps/web/src/RecordContext.tsx
  - apps/web/src/recordAnchors.ts
  - apps/web/src/recordSelection.ts
  - apps/web/src/recordMarks.ts
  - apps/web/src/recordHelpers.ts
---
<!-- ko -->
- 사용자는 기록 패널에 메모, 할 일, 질문을 남깁니다. 종류는 입력란 아랫줄에서 고르고, 처음은 메모입니다. `@claude`를 적으면 알약이 되고 에이전트가 답하는 질문이 됩니다. 노트의 글을 골라 「기록」을 누르면 그 글 바로 아래에서 같은 칸으로 적습니다(12/26).
- 고른 글의 끝이 인용 번호나 수식이면 원문의 그 인용이나 수식 전체를 담습니다. 원문에서 자리를 찾지 못해도 메뉴는 뜹니다. 그때 기록과 첨부는 보이는 글만 담고, 색은 칠하지 못합니다(12/26).
- 본문의 색은 기록이 가리킨 글에만 칠합니다. 노트가 바뀌어도 칠한 곳이 다른 글로 번지지 않습니다. 화면에서 그 글의 자리를 분명히 찾지 못하면 칠하지 않습니다(12/28).
- 노트를 고치게 하려면 에이전트 패널의 입력란에서 지시합니다(11/21).
- 기록이 남는 곳은 사용자가 보는 화면이 정합니다. 노트를 열지 않았으면 기록은 프로젝트에 남고, 주제 화면에서는 그 주제에 남습니다. 입력란 아래의 「남길 곳」이 그곳을 보입니다. 노트를 열지 않았으면 기록 패널은 프로젝트의 노트 기록도 함께 보입니다.
- 「가리키기」를 누르고 화면 한 곳을 누르면 앱이 그 부위의 이름과 글을 기록에 붙입니다. Esc는 취소합니다.
- 저장하지 않은 기록은 적은 글과 고른 자리가 함께 이 브라우저에 남습니다. 창을 새로 고쳐도 그 노트의 입력란에 그대로 있습니다(12/26).
- 그림에 기록을 남기려면 그림의 캡션을 고릅니다(11/14). 「그림 1.」까지 함께 골라도 됩니다. 하이라이트와 코멘트는 그 그림 줄에 붙습니다. 코멘트는 「그림」과 파일 이름을 함께 남겨, 에이전트도 그 그림의 기록으로 읽습니다. 그림 안의 한 곳은 아직 가리키지 못합니다.
### 목적
- 노트를 읽다 떠오른 것을 그 자리에 남기고, 에이전트에게 물을 것은 같은 곳에서 묻고 싶습니다.
### 의도
- 기록은 메모 · 할 일 · 질문만 남기고, 노트를 고치는 지시는 에이전트 대화로 보냅니다. 기록은 보는 곳에 붙습니다.
### 종결 조건
- 사용자는 노트에 기록 남기기를 실제 연구에 쓴다.
- 사용자는 그림 캡션을 골라 그 그림에 코멘트를 남기고, 에이전트가 그 그림의 기록으로 읽는 것을 본다.
### 범위 밖
- 기록 패널에서는 지시를 보내지 않습니다. 노트를 고치게 하는 지시는 에이전트 패널에서 합니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 기록이 남는 곳은 보는 화면이 정하고, 「남길 곳」으로 늘 보입니다.
- 그림 코멘트는 「그림」과 파일 이름을 함께 남깁니다.
### 결정
- **그림 캡션을 고르면 그 그림에 기록을 단다.** (2026-11-14)
  - 출처: #438
- **기록 패널에서 종류 고르는 줄과 「지시」를 뺀다. 지시는 에이전트 입력란에서만 보낸다.** (2026-11-21)
  - 출처: #627
  - 바꾼 것: 12/26에 종류 줄은 다시 두었다(「기록 남기기」의 결정). 「지시」가 없는 것은 그대로다.

<!-- en -->
- In the Records panel the user leaves memos, to-dos and questions. The row below the input sets the kind, and it starts as a memo. `@claude` turns into a pill and makes the record a question that an agent answers. When the user selects text in the note and presses "Record", the same box opens right below that text (12/26).
- If the selection ends in a citation number or a formula, the record holds the whole citation or formula from the source. The menu also opens when the app cannot find the place in the source. Then the record or attachment holds only the visible text, and the text cannot be highlighted (12/26).
- The color in the note covers only the text that the record quotes. When the note changes, the color does not spread to other text. If the app cannot find the place of that text on the screen clearly, it paints nothing (12/28).
- To make an agent edit the note, give the instruction in the input of the Agent panel (11/21).
- The screen the user sees decides where a record goes. If no note is open, the record goes to the project; on a topic screen, it goes to that topic. "Saved to" below the input shows that place. If no note is open, the Records panel also shows the note records of the project.
- When the user clicks "Point" and then clicks a place on the screen, the app attaches the name and the text of that part to the record. Esc cancels.
- A record that is not saved stays in this browser with its text and the selected place. After a reload it is still in the input of that note (12/26).
- To leave a record on a figure, select its caption (11/14). The user can also select "Figure 1." with it. Highlights and comments attach to that figure line. A comment keeps "Figure" and the file name, so agents also read it as a record of that figure. The user cannot point to one place inside a figure yet.
### Purpose
- The user wants to leave what comes to mind while reading a note right at that place, and ask agents in the same place.
### Intent
- Records hold only memos, to-dos and questions, and instructions to edit the note go to an agent conversation. A record attaches to where the user looks.
### Done when
- The user actually uses records on notes in the user's research.
- The user selects a figure caption, leaves a comment on that figure, and sees an agent read it as a record of that figure.
### Out of scope
- The Records panel does not send instructions. Instructions to edit the note go in the Agent panel.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- The screen the user sees decides where a record goes, and "Saved to" always shows it.
- A figure comment keeps "Figure" and the file name.
### Decisions
- **Selecting a figure caption attaches a record to that figure.** (2026-11-14)
  - Source: #438
- **Remove the kind selector and "Instruction" from the Records panel. Instructions go only through the agent input.** (2026-11-21)
  - Source: #627
  - Replaces: the kind row came back on 12/26 (see the decision in "Leaving a record"). "Instruction" is still not there.
