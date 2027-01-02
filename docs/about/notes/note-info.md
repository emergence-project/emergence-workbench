---
id: note-info
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 노트 정보 패널, en: Note info panel }
goal:
  ko: 사용자는 노트의 상태 · 요약 · 주제와, 앱이 계산한 링크 목록을 모든 문서가 같이 쓰는 한 양식에서 보고 고친다.
  en: The user sees and edits a note's status, summary and topics, and the link lists the app computes, in one form that all documents share.
summary:
  ko: 오른쪽 사이드바의 정보 패널은 모든 문서가 같이 쓰는 양식입니다. 기본정보 · 성격과 주제 · 앱이 계산하는 링크 목록을 보이고, 연필로 요약 · 성격 · 주제와 Markdown 노트의 확인 · 잠금을 고칩니다.
  en: The Info panel of the right sidebar is a form all documents share. It shows basic info, kind and topics, and link lists the app computes, and the pencil edits the summary, kind and topics, and a Markdown note's review status and lock.
code:
  - apps/web/src/DocInfo.tsx
  - apps/web/src/noteInfoParts.tsx
  - apps/web/src/RelatedLinks.tsx
  - apps/web/src/LinkPane.tsx
  - apps/web/src/InfoViews.tsx
  - apps/web/src/PaperNoteSide.tsx
  - apps/web/src/TaskLinks.tsx
  - apps/web/src/wikiLinks.ts
---
<!-- ko -->
- 「기본정보」는 종류, 상태와 다시 열 조건, 요약, 파일 이름, 「쓴 이」, 「고친 때」입니다. 종류는 노트와 그 형식(Markdown, LaTeX)입니다.
  - Markdown 노트의 상태는 진행 상태 뒤에 확인함 · 확인 전과 잠김을 보입니다. 개념노트와 같은 칸입니다(12/13). 연필을 켜면 확인을 고르고 잠급니다. 확인한 노트가 링크한 글의 본문이 확인한 뒤에 바뀌면 그 아래에 「기댄 글이 바뀜」과 바뀐 글의 이름을 보입니다(12/29, 명세 156). 확인한 날 안에 바뀐 글도 보입니다(2027-01-02). 연필을 켜고 「확인함」을 다시 누르면 확인한 날이 오늘로 바뀌고 태그가 사라집니다. 에이전트의 제안을 승인하면 확인한 날은 바뀌지만 태그는 남습니다.
  - 요약은 여러 줄로 200자까지 씁니다. 「- 」는 목록을 만듭니다. 요약이 비어 있으면 앱이 본문의 첫 문단을 옅게 보입니다.
  - 「쓴 이」는 이 파일을 고친 모두이고, 먼저 쓴 이가 앞입니다(12/29, 명세 156). git 기록에서 읽고, 노트를 옮기기 전의 기록도 셉니다. 기록이 없으면 이 줄이 없습니다. 개념노트도 같습니다.
  - 「고친 때」는 이 파일의 마지막 커밋의 날짜와 수정한 사람입니다. 에이전트는 이름으로, 사용자는 「나」로 보입니다. 커밋하지 않은 변경사항이 있으면 「올리기 전 고침 있음」을 보입니다.
- 「노트」 절은 성격과 주제를 보입니다. 첫 번째 주제가 주 주제입니다. 주제는 알약이고, 누르면 그 주제 화면으로 갑니다. 읽을 때는 테두리만 있는 알약, 연필을 켜면 바탕을 칠한 알약에 빼기 ×가 붙습니다.
  - 작업에서 나온 노트는 「나온 작업」에 그 작업의 링크를 보입니다(12/29, 명세 156). 주제로 옮긴 뒤에도 남습니다.
- 그 아래 목록은 이 노트가 증명하는 진술입니다. LaTeX 노트는 본문에 쓴 개념노트 · 이 노트를 인용한 노트 · 관련 대화도 이 자리에 보입니다. 목록은 다섯 개까지 보이고 나머지는 펼쳐 봅니다.
- Markdown 노트의 링크와 인용은 정보가 아니라 레일의 「링크」와 「인용한 논문」 패널에 있습니다(12/28). 개념노트와 문헌노트도 같은 패널을 씁니다.
  - 「링크」는 참조한 노트(이 노트가 본문에서 가리키는 노트) · 사용처(이 노트를 가리키거나 쓰는 노트와 프로젝트) · 관련 대화 · 아직 없는 노트 차례입니다. 앱이 본문에서 계산하고, 비어 있는 묶음은 숨깁니다. 다른 프로젝트의 노트에는 프로젝트 이름이 붙습니다. 노트는 열 개까지 보이고 나머지는 펼쳐 봅니다.
  - 참조한 노트는 개념노트 · 프로젝트 노트 · 작업으로 나눕니다. 줄 앞의 기호와 오른쪽 끝의 글이 상태입니다. 개념노트는 확인함 · 확인 전 · 확인 뒤 고침과 미완성, 노트는 진행 상태, 작업은 작업 목록의 상태입니다. 사용처의 노트에도 같은 상태가 붙습니다(개념노트 · 문헌노트를 쓰는 프로젝트의 노트는 빼고).
  - 연구노트는 `[[이름]]`, 끼워 넣은 블록(`![[노트#…]]`), 상대 경로(`[이름](../다른-노트/note.md)`), 앱 주소(`#/r/…`)를 모두 링크로 셉니다. 사용처도 같습니다. 앱 주소면 다른 프로젝트의 노트와 작업도 참조한 노트에 보입니다. 없는 노트나 작업을 가리키는 주소는 세지 않습니다. 개념노트와 문헌노트는 `[[이름]]`만 셉니다.
  - 본문의 논문 번호 [1]을 누르면 「인용한 논문」이 그 논문을 고른 채 열립니다.
  - 휴대폰에는 레일이 없으므로 머리줄의 단추로 그 문서의 칸(정보 · 링크 · 인용한 논문 · 기록 · 수정 검토)을 오갑니다. 단추는 어느 칸에서나 보입니다.
  - 관련 대화(12/28)는 이 노트를 고친 대화이고, 최근 것이 위입니다. 줄의 오른쪽 끝은 마지막으로 움직인 때이고, 일하는 중이거나 사용자를 기다리면 그 상태입니다. 누르면 노트 옆 오른쪽 사이드바에서 그 대화가 열립니다. 읽기만 한 대화는 보이지 않습니다. 대화에는 거꾸로 관련 노트가 있습니다(「이 대화」 패널의 링크 보기).
  - 형식 2 작업도 같은 「링크」 패널을 씁니다(12/28). 참조한 노트는 작업의 글이 링크나 파일 경로로 가리키는 개념노트와 이 프로젝트의 노트 · 작업, 사용처는 이 작업의 주장이 들어간 노트(줄의 오른쪽 끝은 주장 번호와 노트의 상태), 관련 대화는 이 작업을 맡은 대화입니다.
- 정보 패널은 값이 있는 줄만 보입니다. 이름은 본문 맨 위에 있으므로 정보 패널에 없습니다.
- 정보 패널의 연필을 켜면 요약, 성격, 주제와 (Markdown 노트는) 확인 · 잠금을 고칩니다. 그때는 빈 칸도 보입니다. 앱이 계산하는 목록은 비면 계속 숨습니다.
- 앱은 연필을 끌 때 요약을 저장합니다. 저장하지 못하면 정보 패널은 수정 상태로 남고 적던 글도 남습니다.
### 목적
- 노트의 상태 · 요약 · 주제와 노트 사이의 링크를 한 자리에서 보고 고치고 싶습니다.
### 의도
- 모든 문서의 정보 패널을 한 양식으로 두고, 평소에는 값만 보이고 연필로만 고칩니다.
### 종결 조건
- 사용자는 노트 정보 패널을 실제 연구에 쓴다.
- 사용자는 노트와 다른 문서에서 같은 자리에서 같은 정보를 찾는다.
- 사용자는 요약을 저장하지 못했을 때 적던 글을 잃지 않는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 저장하지 못하면 수정 상태와 적던 글을 남깁니다.
- 앱이 계산하는 목록은 사용자가 고치지 않습니다.
### 결정
- **정보 패널은 값만 보이고 머리줄의 연필로 고친다.** (2026-11-28)
  - 출처: #784
- **정보 패널은 모든 문서가 같은 양식을 쓴다.** (2026-11-30)
  - 출처: #831
- **주제 알약은 읽을 때 테두리, 고칠 때 바탕 칠과 ×로 둔다.** (2026-12-08)
  - 까닭: 읽을 때도 바탕이 칠해져 고칠 때와 같아 보였다.
  - 출처: #925, 사용자 결정
- **노트를 고친 대화를 링크 보기에 「관련 대화」로 두고, 대화에는 관련 노트를 둔다.** (2026-12-28)
  - 까닭: 노트와 대화가 서로를 가리켜야 오가기 쉽다. 기본정보 아래에 두는 안은 링크가 두 곳으로 나뉘어 고르지 않았다.
  - 다시 볼 때: 링크 보기에 있어 관련 대화를 찾지 못하면
  - 출처: 사용자 결정(시안 카드)
- **노트의 링크는 「참조한 노트」 · 「사용처」 · 「관련 대화」 · 「아직 없는 노트」로 묶는다. 정보에는 만든 날을 두지 않고 「고친 때」만 둔다.** (2026-12-28)
  - 까닭: 「거는 링크 · 받는 링크」는 어느 쪽인지 바로 읽히지 않았다. 받는 링크와 사용처는 둘 다 이 노트를 쓰는 곳이라 하나로 합쳤다.
  - 다시 볼 때: 가리키기만 한 노트와 실제로 쓰는 프로젝트를 가려 보고 싶을 때.
  - 출처: 피드백 2026-12-28 11:19, 사용자 대화
- **작업 문서(형식 2)에도 노트와 같은 「링크」 패널을 두고, 담당 대화를 그 안의 「관련 대화」로 옮긴다.** (2026-12-28)
  - 까닭: 작업이 어느 노트를 보고 어느 노트에 쓰였는지 볼 곳이 없었고, 담당 대화는 정보에 있어 노트와 자리가 달랐다.
  - 다시 볼 때: 담당 대화를 링크에서 찾지 못하면
  - 출처: 피드백 2026-12-28 11:19, 사용자 결정(시안 카드)
- **링크 칸의 노트와 작업에 상태 기호와 이름을 함께 적고, 참조한 노트를 종류별로 나눈다.** (2026-12-28)
  - 까닭: 확인한 것인지 확인해야 하는 것인지 링크에서 바로 알고 싶다. 확인 전과 확인 뒤 고침은 기호가 같아 이름이 있어야 구분된다.
  - 다시 볼 때: 링크가 많은 노트에서 상태 이름 때문에 노트 이름이 잘려 읽기 어려우면.
  - 출처: 사용자 결정(시안 카드 2a)

<!-- en -->
- "Basic info" is the kind, the status and the reopen condition, the summary, the file name, "Written by" and "Last changed". The kind is note and its format (Markdown, LaTeX).
  - For a Markdown note, the status shows Reviewed or Not reviewed, and Locked, after the progress status. These are the same fields as concept notes (12/13). With the pencil on, the user chooses the review status and locks the note. If the body of a text that a reviewed note links to changed after the review, "Source changed" and the names of the changed texts show below (12/29, spec 156). A change made on the review day shows too (2027-01-02). Clicking "Reviewed" again with the pencil on sets the review day to today and removes the tag. Approving an agent's suggestion changes the review day but keeps the tag.
  - The summary has several lines and up to 200 characters. "- " makes a list. If the summary is empty, the app shows the first paragraph of the body in faint text.
  - "Written by" is everyone who edited this file, first writer first (12/29, spec 156). The app reads it from the git history, including the history before the note was moved. Without a history the line does not show. Concept notes have it too.
  - "Last changed" is the date and the person of the last commit of this file. An agent shows by its name, and the user shows as "Me". If there are changes that are not committed, it shows "Changes not yet committed".
- The "Note" section shows the kind and the topics. The first topic is the main topic. A topic is a pill, and clicking it goes to that topic screen. While reading it is an outline pill, and with the pencil on it is a filled pill with a remove ×.
  - A note that came from a task shows a link to it in "From task" (12/29, spec 156). The link stays after the note moves to a topic.
- The list below is the statements that this note proves. A LaTeX note also shows the concept notes that the body uses, the notes that cite this note and the related conversations here. A list shows up to five items, and the user opens the rest.
- The links and citations of a Markdown note are not in Info but in the "Links" and "Cited papers" panels of the rail (12/28). Concept notes and literature notes use the same panels.
  - "Links" has, in order, the notes this note refers to, the places that use this note (notes and projects), the related conversations and the notes that do not exist yet. The app computes them from the body and hides empty groups. A note of another project carries the project name. Up to ten notes show, and the user opens the rest.
  - The notes this note refers to are split into concept notes, project notes and tasks. The symbol before a row and the text at its right end are the status: Reviewed, Not reviewed or Edited after review, and Unfinished, for a concept note; the progress status for a note; the status in the task list for a task. The notes under "Used in" carry the same status (except the notes of projects that use a concept note or a literature note).
  - A project note counts `[[name]]`, an embedded block (`![[note#…]]`), a relative path (`[name](../other-note/note.md)`) and an app address (`#/r/…`) as links. "Used in" counts them the same way. With an app address, notes and tasks of another project also show. An address of a note or task that does not exist is not counted. Concept notes and literature notes count only `[[name]]`.
  - A click on a paper number [1] in the body opens "Cited papers" with that paper selected.
  - A phone has no rail, so buttons in the panel header switch between the panels of that document (Info, Links, Cited papers, Records, Edit review). The buttons show in every panel.
  - Related conversations (12/28) are the conversations that changed this note, newest first. The right end of a row is when it last moved, or its state while it works or waits for the user. Clicking one opens it in the right sidebar next to the note. Conversations that only read the note do not show. In the other direction, a conversation has its related notes (the links view of the This conversation panel).
  - A format 2 task uses the same "Links" panel (12/28). The notes it refers to are the concept notes, and the notes and tasks of this project, that the task's text points to with a link or a file path. "Used in" is the notes that hold a claim of this task (the right end of a row is the claim ids and the note's status), and the related conversation is the one that holds this task.
- The Info panel shows only lines that have a value. The name is at the top of the body, so it is not in the Info panel.
- When the user turns on the pencil of the Info panel, the user edits the summary, the kind, the topics and (for a Markdown note) the review status and the lock. Then empty fields also show. Lists that the app computes stay hidden when they are empty.
- The app saves the summary when the user turns off the pencil. If the save fails, the Info panel stays in edit mode and the text that the user wrote stays.
### Purpose
- The user wants to see and edit a note's status, summary and topics, and the links between notes, in one place.
### Intent
- Keep the Info panel of every document in one form, show only values by default, and edit only with the pencil.
### Done when
- The user actually uses the note Info panel in the user's research.
- The user finds the same information in the same place for notes and other documents.
- The user does not lose the text the user wrote when the summary cannot be saved.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- When a save fails, keep edit mode and the text the user wrote.
- The user does not edit the lists the app computes.
### Decisions
- **The Info panel shows only values and is edited with the pencil of its header row.** (2026-11-28)
  - Source: #784
- **The Info panel uses the same form for all documents.** (2026-11-30)
  - Source: #831
- **Topic pills are outlined while reading, and filled with × while editing.** (2026-12-08)
  - Why: while reading they were filled too and looked the same as in edit mode.
  - Source: #925, the user's decision
- **The conversations that changed a note show in the Links view as "Related conversations", and a conversation shows its related notes.** (2026-12-28)
  - Why: Notes and conversations should point to each other. Placing them under the basics would have split the links over two places.
  - Revisit when: the user does not find the related conversations because they are in the Links view
  - Source: user decision (mockup card)
- **The links of a note are grouped as notes referred to, used in, related conversations and notes that do not exist yet. Info has no creation date, only "Last changed".** (2026-12-28)
  - Why: "links out" and "links in" did not read at once as one direction or the other. Links in and "Used in" are both places that use this note, so they became one group.
  - Revisit when: the user wants to tell a note that only points here from a project that really uses the note.
  - Source: feedback 2026-12-28 11:19, conversation with the user
- **A task document (format 2) also has the "Links" panel of the notes, and the conversation that holds the task moves into its "Related conversations".** (2026-12-28)
  - Why: nothing showed which notes a task used and which notes use the task, and the holding conversation was in Info, a different place from notes.
  - Revisit when: the user does not find the holding conversation in Links
  - Source: feedback 2026-12-28 11:19, user decision (mockup card)
- **Notes and tasks in the Links panel show a status symbol with its name, and the notes referred to are split by kind.** (2026-12-28)
  - Why: The user wants to know from the link whether a note is reviewed or needs review. Not reviewed and Edited after review share a symbol, so the name tells them apart.
  - Revisit when: in notes with many links, the status names cut off the note names so they are hard to read
  - Source: the user's decision (mockup card 2a)
