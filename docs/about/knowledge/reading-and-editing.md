---
id: reading-and-editing
card: feature
tier: core
status: active
definition: layout/library
component: 지식
title: { ko: 개념노트 읽기와 수정, en: Reading and editing concept notes }
goal:
  ko: 사용자는 개념노트를 조판된 모습으로 읽고, 같은 화면에서 바로 고치며, 노트의 연결을 정보에서 본다.
  en: The user reads a concept note as typeset text, edits it on the same screen, and sees its links in Info.
summary:
  ko: 개념노트는 읽기 화면으로 열리고, 「수정」으로 바로 보이는 편집기가 열립니다. 고치는 동안 저절로 저장됩니다. 정보는 노트와 같은 양식이고, 앱이 색인에서 계산한 연결 목록을 보입니다.
  en: A concept note opens in the reading view, and "Edit" opens a live editor. Edits save on their own. Info uses the same form as notes and shows the link lists that the app computes from the index.
code:
  - apps/web/src/notePictures.ts
  - apps/web/src/ConceptNotes.tsx
  - apps/web/src/ConceptEditor.tsx
  - apps/web/src/ConceptNoteSide.tsx
  - apps/web/src/conceptCommands.ts
  - apps/web/src/conceptLists.ts
  - apps/web/src/conceptLive.ts
  - apps/web/src/conceptLiveParse.ts
  - apps/web/src/conceptMacros.ts
  - apps/server/src/conceptNotes.ts
  - apps/server/src/conceptUsage.ts
  - apps/server/src/conceptSources.ts
  - apps/web/src/ProjectConceptTab.tsx
  - apps/web/src/api/concepts.ts
  - apps/server/src/routes/concepts.ts
  - apps/server/src/libraryUsage.ts
  - apps/web/src/Library.tsx
---
<!-- ko -->
- Markdown 본문을 고칠 때 **그림 삽입**으로 파일을 고르거나, 본문에 끌어놓거나, 복사한 그림을 붙여넣으세요(Windows Ctrl+V). PNG, JPG, SVG를 그림 목록에 저장하고 본문에 링크를 넣습니다. 실행 취소는 링크만 지웁니다.
- 기본은 읽기 화면입니다. 「수정」은 바로 보이는 편집기를 엽니다. 보기는 원문 · 원문 | 미리보기 · 바로 보기 셋입니다.
- 편집기에서 줄 맨 앞이나 띄어쓰기 뒤의 「/」 또는 ⌘K는 명령 메뉴를 엽니다. 「[[」는 개념을, 「[@」는 출처를 찾습니다.
- 고치는 동안 앱이 저절로 저장합니다. ⌘S는 바로 저장하고 편집을 이어 갑니다. Esc는 편집을 마치고 읽기 화면으로 갑니다.
- 정보의 기본정보는 종류(개념노트) · 상태 · 요약 · 파일 · 고친 때입니다. 요약은 적은 것이 있을 때만 보이고, 연필을 켜면 적습니다(프로젝트 노트와 같은 칸). 「고친 때」는 라이브러리 저장소에서 이 파일의 마지막 커밋의 날짜와 고친 이이고, 커밋하지 않은 고침이 있으면 「올리기 전 고침 있음」을 보입니다. 이름은 본문 맨 위에 있어 정보에 두지 않습니다.
- 정보의 「개념노트」 절은 분류 · 다른 이름 · 공부(Study에서 옮긴 노트)입니다. 사용자는 연필을 켜고 분류를 고릅니다.
- 링크와 인용한 논문은 레일의 두 패널입니다. 프로젝트의 Markdown 노트와 같고, 묶음의 차례와 뜻은 「노트 정보 패널」에 있습니다(12/28). 개념노트의 「사용처」에는 이 노트를 가리키는 노트와 이 노트를 쓰는 프로젝트가 함께 보이고, 「＋ 연결」로 노트를 프로젝트에 연결합니다. 「인용한 논문」은 본문의 출처를 모읍니다. 문헌노트가 있으면 「문헌노트」 단추가 나옵니다. 프로젝트 탭에서 열었거나 그 문헌노트를 쓰는 프로젝트가 있으면 노트가 바로 열리고, 없으면 논문 라이브러리의 그 논문이 열려 거기서 노트를 엽니다.
- 머리줄의 ⋯ 메뉴는 파일 다시 읽기 · 수정 잠그기 · Finder에서 보기 · 옮기기(「노트 옮기기」 절, 12/28) · 삭제입니다. 이 다섯은 프로젝트 노트와 같은 항목이고, 같은 코드로 합니다. 프로젝트 노트에는 컴파일 항목(컴파일 서식 고르기 · PDF 보기 · 내보내기)이 더 있습니다.
- 다른 개념노트로 가는 `[[링크]]`는 읽기 화면과 바로 보기에서 초록 칩으로 보입니다(12/27). 「링크」 패널의 노트도 같은 칩이고, 아직 없는 노트는 바탕 없이 옅은 테두리입니다.
- 출처는 `[@키]`로 적습니다. 본문에는 파랑 글자 [1]로 보이고, 누르면 「인용한 논문」 패널이 열려 그 논문을 고릅니다.
### 목적
- 개념노트를 읽는 곳과 고치는 곳이 다르면, 읽다가 본 틀린 곳을 바로 고치지 못합니다.
### 의도
- 읽기가 기본이고, 같은 자리에서 Obsidian처럼 바로 고칩니다. 노트가 어디와 이어졌는지는 앱이 계산해 보입니다.
### 종결 조건
- 사용자는 개념노트 읽기와 수정을 실제 연구에 쓴다.
- 사용자는 읽던 자리에서 편집기를 열고 고친 뒤 읽기 화면으로 돌아간다.
- 사용자는 정보에서 이 개념을 쓰는 개념과 프로젝트를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트를 앱 밖의 편집기에서 고치는 편이 낫다고 판단할 때.
### 지킬 것
- 편집할 때도 머리줄의 버튼 자리는 그대로이고, 연필과 눈만 바뀝니다.
- 정보는 노트와 같은 양식입니다. 연결 목록은 앱이 색인에서 계산하고 사람이 적지 않습니다.
- 분류를 바꿔도 노트 본문의 바이트는 그대로입니다.
### 결정
- **개념노트도 노트와 같은 머리줄과 저절로 저장을 쓴다.** (2026-10-10)
  - 출처: #46
- **개념노트도 오른쪽 사이드바 하나(정보 | 기록)를 쓴다.** (2026-10-10)
  - 출처: #47
- **편집할 때도 머리줄 버튼 자리는 그대로 두고 연필과 눈만 바꾼다.** (2026-11-04)
  - 출처: #370
- **개념노트 정보를 문서 정보 하나의 양식으로 맞춘다: 분류 · 다른 이름은 접지 않고 목록 절은 접으며, 분류도 연필 뒤에 둔다.** (2026-11-30)
  - 출처: #836
- **노트 본문의 개념노트 링크는 에이전트 답과 같은 초록 칩으로, 논문 번호 [1]은 밑줄 없는 파랑 글자로 보인다.** (2026-12-27)
  - 까닭: 같은 개념노트 링크가 화면마다 네 모양이었다. 논문 번호까지 칩으로 하면 인용이 많은 문단에 칩이 쌓인다. 「노트를 링크를 두고, [1,2] 같은 인용은 파랑색 링크 텍스트가 낫지 않아?」
  - 다시 볼 때: 논문 번호가 웹 링크와 헷갈린다는 말이 나올 때.
  - 출처: 피드백 12/27 00:19 (시안에서 안 C를 진행)

<!-- en -->
- While editing Markdown, choose **Insert image**, drop a file into the text, or paste a copied picture (Ctrl+V on Windows). The editor saves PNG, JPG and SVG files in Figures and inserts links. Undo removes only the links.
- The reading view is the default. "Edit" opens a live editor. There are three views: Source, Source | Preview, and Live.
- In the editor, "/" at the start of a line or after a space, or ⌘K, opens the command menu. "[[" finds concepts and "[@" finds sources.
- The app saves on its own while the user edits. ⌘S saves at once and keeps editing. Esc ends editing and goes to the reading view.
- Basic info in Info is the kind (Concept note), status, summary, file and last change. The summary shows only when one is written, and the pencil writes it (the same field as project notes). The last change is the date and author of this file's last commit in the library repository; "Changes not yet committed" shows when there are uncommitted edits. The name is at the top of the body, so Info leaves it out.
- The "Concept note" section in Info is the subject, aliases and study (notes moved from Study). Turn on the pencil to choose the subject.
- Links and cited papers are two panels of the rail, the same as for Markdown notes in a project; "Note info panel" describes the groups and their order (12/28). "Used in" of a concept note shows the notes that point to it together with the projects that use it, and "+ Link" links the note to a project. "Cited papers" gathers the sources in the body. When a literature note exists, a "Literature note" button shows. If the note was opened in a project tab, or a project uses that literature note, the note opens at once; otherwise the paper opens in the paper library, and the user opens the note from there.
- The ⋯ menu in the header row is Reload file, Lock editing, Show in Finder, Move (see "Moving notes", 12/28) and Delete. These five are the same items as project notes, done by the same code. Project notes also have the compile items (choose compile template, view PDF, export).
- A `[[link]]` to another concept note shows as a green chip in the reading view and in Live (12/27). Notes in the "Links" panel use the same chip, and a note not written yet is a faint outline without a fill.
- Sources are written as `[@key]`. They show in the body as blue text [1], and a click opens the "Cited papers" panel with that paper selected.
### Purpose
- When the user reads a concept note in one place and edits it in another, the user cannot fix an error at once when the user sees it.
### Intent
- Reading is the default, and the user edits in the same place, as in Obsidian. The app computes and shows where the note is linked.
### Done when
- The user actually uses concept note reading and editing in the user's research.
- The user opens the editor where the user reads, edits, and goes back to the reading view.
- The user sees in Info the concepts and the projects that use this concept.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to edit concept notes in an editor outside the app.
### Keep
- The header row buttons stay in place while the user edits; only the pencil and the eye change.
- Info uses the same form as notes. The app computes the link lists from the index; nobody writes them.
- Changing subjects leaves the bytes of the note body unchanged.
### Decisions
- **Concept notes use the same header row and automatic saving as notes.** (2026-10-10)
  - Source: #46
- **Concept notes use one right sidebar (Info | Records).** (2026-10-10)
  - Source: #47
- **While the user edits, the header row buttons stay in place and only the pencil and the eye change.** (2026-11-04)
  - Source: #370
- **Concept note Info uses the one document form: subject and aliases do not fold, the list sections fold, and the subject also sits behind the pencil.** (2026-11-30)
  - Source: #836
- **A concept note link in a note body is the same green chip as in agent replies, and a paper number [1] is blue text without an underline.** (2026-12-27)
  - Why: the same concept note link had four looks on different screens. Paper numbers as chips would pile up in paragraphs with many citations. "Keep the notes as links; wouldn't blue link text be better for citations like [1,2]?"
  - Revisit when: someone confuses paper numbers with web links.
  - Source: feedback 12/27 00:19 (option C of the mockups approved)
