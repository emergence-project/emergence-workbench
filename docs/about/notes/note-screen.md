---
id: note-screen
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 노트 화면, en: Note screen }
goal:
  ko: 사용자는 모든 노트를 같은 화면에서 읽고 고치고 컴파일하며, 저장 상태를 늘 본다.
  en: The user reads, edits and compiles every note on the same screen, and always sees whether it is saved.
summary:
  ko: 모든 노트는 같은 화면을 씁니다. 연필로 고치기를 켜고, Markdown은 자동으로 저장하고, ▶로 컴파일한 PDF를 옆에 엽니다. 저장 상태는 숨기지 않습니다.
  en: All notes use the same screen. The pencil turns on editing, Markdown saves itself, and ▶ opens the compiled PDF beside the note. The save state is never hidden.
code:
  - apps/web/src/notePictures.ts
  - apps/web/src/NoteToolbar.tsx
  - apps/web/src/phone/NoteKeys.tsx
  - apps/web/src/noteKeys.ts
  - apps/web/src/NoteScreenFrame.tsx
  - apps/web/src/MarkdownNote.tsx
  - apps/web/src/outputMention.ts
  - apps/web/src/noteRefs.ts
  - apps/web/src/noteLinks.ts
  - apps/web/src/RightRail.tsx
  - apps/web/src/RightSidebar.tsx
  - apps/web/src/noteEdit.tsx
  - apps/web/src/autosaveDraft.ts
  - apps/web/src/textMerge.ts
  - apps/web/src/parts/ConflictBanner.tsx
  - apps/web/src/DraftOffer.tsx
  - apps/web/src/leaveGuard.ts
  - apps/web/src/noteScreen.ts
  - apps/server/src/noteTrash.ts
  - apps/server/src/routes/noteTrash.ts
figure: NoteToolbarFigure
---
<!-- ko -->
- Markdown 본문을 고칠 때 **그림 삽입**으로 파일을 고르거나, 본문에 끌어놓거나, 복사한 그림을 붙여넣으세요(Windows Ctrl+V). PNG, JPG, SVG를 그림 목록에 저장하고 본문에 링크를 넣습니다. 실행 취소는 링크만 지웁니다.
- 모든 노트는 같은 화면을 씁니다. 읽기 화면에서 본문은 제목으로 시작하고 인용한 논문으로 끝납니다. 노트 이름의 `$…$`는 제목, 카드, 사이드바에서 수식으로 보입니다(11/21).
- 사용자가 연필을 누르면 앱이 노트를 수정 상태로 바꿉니다. 사용자는 「원문」, 「원문 | 미리보기」, 「바로 보기」를 고릅니다.
  - Markdown 본문은 편집기가 되고, 앱이 자동으로 저장합니다. 눈(Esc)으로 수정을 마칩니다. 이름 칸에서는 Enter도 수정을 마칩니다.
  - 수정하던 채로 다른 노트로 가거나 탭을 닫아도 앱은 본문과 이름을 저장하고, 수정하는 동안 푼 잠금을 다시 겁니다.
  - LaTeX 본문은 늘 편집기입니다. LaTeX 노트에서 연필은 이름을 고칩니다.
  - 편집기를 연 동안 에이전트나 다른 편집기가 같은 노트를 바꾸면, 저장하지 않은 고침이 없을 때 앱이 바뀐 내용을 편집기에 넣고 알립니다. 저장하지 않은 고침이 있으면 저장을 멈추고 덮어쓰지 않습니다. ⌘Z는 사용자가 적은 것만 되돌립니다.
  - Markdown 편집기는 닫히지 않은 `$$`, `\[`, `\(`에 빨강 물결 밑줄을 긋습니다. 바로 보기에서는 커서가 든 수식에만 긋습니다.
  - Markdown 노트의 편집기는 읽던 자리에서 열리고, 고치기를 마치면 읽던 자리로 돌아갑니다(12/26).
  - 바로 보기는 커서가 있는 줄과 커서가 든 수식만 원문으로 보이고, 나머지는 읽기 화면처럼 보입니다. 예를 들어 `>` 인용은 왼쪽 선으로 보입니다(11/4).
- 이름을 바꾸면 그 프로젝트의 노트에서 옛 이름으로 적은 링크도 새 이름으로 고칩니다. ⋯의 「옮기기…」는 노트를 다른 곳으로 옮깁니다. 둘 다 「노트 옮기기」 절에 있습니다(12/28).
- ⋯의 「삭제」는 고치던 글을 저장한 뒤 노트를 지우고 그 탭을 닫습니다. 저장하지 못한 글이 있으면 지우지 않습니다. 알림의 「되돌리기」는 노트를 되살려 다시 엽니다(12/26).
- Markdown 노트의 글에 적힌 작업물 경로는 읽기 화면과 바로 보기에서 작업물 이름 칩으로 보입니다. 칩을 누르거나 Enter를 누르면 그 작업물이 탭으로 열립니다. 화면을 나눴으면 옆 패널에, 아니면 같은 패널의 새 탭에 엽니다. 파일의 글은 그대로이고, 없는 작업물의 경로는 적은 그대로 보입니다. 그림으로 넣은 작업물은 그림으로 남습니다. 컴파일한 PDF에는 칩이 없습니다.
- Markdown 노트에 백틱으로 적은 저장소 파일 경로는 읽기 화면에서 파일 이름 칩으로 보입니다(12/23). 가리키면 전체 경로가 보이고, 누르거나 Enter를 누르면 그 파일이 탭으로 열립니다.
  - 칩은 흰 바탕이고, 앞의 종류 기호에만 색이 있습니다. 코드 · 설정은 청록, 문서(Markdown · LaTeX · PDF)는 초록, 자료 · 그림은 자주, 그 밖은 무채색입니다.
  - 긴 이름은 앞부분과 확장자만 남기고 …으로 줄입니다. 한 노트에 이름이 같은 파일이 둘이면 위 폴더를 붙입니다. 옮기거나 지운 파일은 옆에 「옮김」 · 「지움」이 붙습니다.
  - 7자 이상의 커밋 번호는 파랑 밑줄과 ↗로 보이고, 누르면 GitHub의 그 커밋을 엽니다. GitHub에 올린 커밋만 링크가 됩니다.
  - 저장소에 없는 경로와 커밋, 폴더 없이 이름만 적은 파일, 폴더 경로, 명령 속 경로, 코드 블록은 적은 그대로 보입니다. 노트 파일의 글은 바뀌지 않고, 수정하는 화면에는 칩이 없습니다.
- Markdown 노트에 `[이름](../다른-노트/note.md)`처럼 적은 상대 경로 링크는 그 노트의 폴더를 기준으로 찾습니다(12/28). 누르면 노트는 노트 화면, 작업은 작업 화면, 그 밖의 파일은 파일 탭으로 열립니다. 없는 파일이나 작업이면 열린 화면이 없다고 알립니다. 저장소 밖으로 나가는 경로는 열지 않고 글로만 보입니다. 웹 주소는 그대로입니다. 작업 문서(요청 · 보고)의 글 속 링크도 같은 규칙이고, 경로는 그 작업 파일의 폴더와 저장소 맨 위에서 찾습니다(2027-01-02).
- Markdown 노트의 `[[개념노트]]`는 읽기 화면과 바로 보기에서 에이전트 답과 같은 초록 칩으로 보입니다(12/27). 논문 번호 [1]은 밑줄 없는 파랑 글자이고, 가리키면 밑줄이 생깁니다.
- 그림 문단에 작업물 그림을 적으면(`![설명](../../outputs/<작업물>/<파일>)`) 노트에 그 그림이 보입니다. 앞 판과 다른 폴더의 파일은 보이지 않습니다. 이름에 빈칸이나 괄호가 있으면 경로를 `<…>`로 감쌉니다. 감싼 그림에는 그림 번호가 붙지 않고, 컴파일한 PDF에는 아직 들어가지 않습니다.
- 폰에서는 머리줄의 「수정」으로 Markdown 노트와 개념노트의 본문을 고칩니다(2027-01-02). 보기는 「바로 보기」 하나입니다.
  - 고치는 동안 「수정」 자리에 저장 상태와 「완료」가 섭니다. 저장에 실패하면 「완료」 대신 「다시 저장」이 섭니다. 뒤로 가기도 먼저 저장하고 읽기로 돌아갑니다.
  - 자판 위의 한 줄에서 되돌리기 · 다시 하기 · 굵게 · 목록과 수식 기호(`$` `\` `{ }` `^` `_`)를 누릅니다. 글을 고르고 `$`나 `{ }`를 누르면 그 글을 감쌉니다.
  - 그림 삽입과 이름 수정은 ⋯에 있습니다.
- ▶은 노트를 컴파일하고 PDF를 옆 패널에 엽니다.
- 앱은 저장 중, 충돌, 실패와 그 해결 버튼을 숨기지 않습니다. PDF가 노트보다 오래되었으면 「PDF는 이전 결과」를 보입니다.
- 고치는 사이 에이전트나 다른 편집기가 같은 파일을 바꾸면 앱이 저장을 멈추고 알립니다. 사용자가 「비교해서 병합」을 누르면 [병합 편집기](#/about/design/parts)가 열립니다(1/1).
  - 노트 · 원고 · 개념노트 · 문헌노트 · 진술 · 프로젝트의 글 파일 · 지침 · 그림의 원본이 모두 같습니다.
  - 창을 닫기만 하면 저장본도 초안도 그대로입니다. 열린 탭에 충돌한 글이 더 있으면 같은 창의 제목 옆 ‹ ›로 넘겨 봅니다.
  - 이 기능이 생기기 전에 남은 초안은 처음 글을 몰라 병합하지 못합니다. 고친 글을 복사하거나 파일을 다시 읽습니다.
- 저장하지 못한 글은 이 브라우저에 초안으로 남습니다. 노트 · 원고 · 개념노트 · 문헌노트 · 진술이 모두 같습니다.
  - 저장에 실패했거나 충돌한 글을 두고 그 편집기가 닫히는 화면으로 가면, 앱이 한 번 더 저장해 보고 그래도 남으면 떠날지 묻습니다.
  - 서버가 꺼졌다가 다시 이어지면 앱이 저장에 실패한 글을 한 번 다시 보냅니다(1/2). 더 쓰지 않아도 저장됩니다. 충돌한 글은 보내지 않고, 그사이 파일이 바뀌었으면 보낸 글도 충돌로 멈춰 파일을 덮어쓰지 않습니다.
  - 그 문서를 다시 열면 앱이 초안을 알리고, 사용자가 「복원」이나 「버리기」를 고릅니다. 그사이 파일이 바뀌었으면 복원한 글을 충돌로 두어 파일을 덮어쓰지 않습니다.
- 앱은 노트를 늘 왼쪽 패널에 엽니다. 그 노트의 PDF가 있으면 오른쪽 패널에 PDF를 함께 열고, 없으면 노트가 패널 하나를 다 씁니다. 앱은 탭과 배치를 기억하지만, 예전의 노트와 PDF를 다시 열지는 않습니다.
- 오른쪽 사이드바는 정보, 기록, 수정 검토, 에이전트를 보입니다. 정보는 지금 상태와 지난 이력, 기록은 대화, 수정 검토는 사용자가 정할 변경사항입니다.
  - 앱은 마지막에 본 패널로 사이드바를 엽니다. 정보가 없는 화면에서는 정보 패널이 없습니다. 본문을 고치는 동안에도 사이드바는 열려 있습니다.
  - [터미널](#/about/agents/terminal)은 오른쪽 레일의 맨 끝 단추로 엽니다(2027-01-01).
### 목적
- 노트의 종류와 형식(Markdown · LaTeX)이 달라도 같은 손놀림으로 읽고 고치고 싶습니다.
### 의도
- 모든 노트가 한 화면을 쓰고, 저장되지 않은 상태를 숨기지 않아 원고를 잃지 않습니다.
### 종결 조건
- 사용자는 노트 화면을 실제 연구에 쓴다.
- 사용자는 Markdown 노트를 고치는 동안 따로 저장하지 않는다.
- 사용자는 충돌이나 실패가 나면 그 자리에서 보고 해결한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 저장 중 · 충돌 · 실패와 그 해결 버튼을 숨기지 않습니다.
- 편집할 때도 머리줄의 버튼 자리는 그대로이고, 연필과 눈만 바뀝니다.
### 결정
- **노트 머리줄은 편집할 때도 버튼 자리를 그대로 두고 연필과 눈만 바꾼다.** (2026-11-04)
  - 출처: #370
- **바로 보기에서 `>` 인용을 읽기 화면처럼 왼쪽 선으로 그린다.** (2026-11-04)
  - 출처: #365
- **노트 이름에 쓴 수식을 제목 · 카드 · 사이드바에서 그린다.** (2026-11-21)
  - 출처: #580
- **터미널을 오른쪽 레일의 맨 끝에 둔다.** (2027-01-01)
  - 까닭: 셸은 대화가 아니라 프로젝트의 것이다([터미널](#/about/agents/terminal)).
  - 다시 볼 때: 레일의 단추가 많아 고르기 어려울 때.
  - 출처: 2027-01-01 사용자 결정(시안 head-rail)
  - 바꾼 것: 2026-11-23 「터미널을 오른쪽 사이드바에서 빼고 에이전트 대화 창 안에 둔다」(#658)
- **머리줄에서 시계와 코멘트를 뺀다. 이력은 정보 패널의 시계가, 기록은 오른쪽 레일이 연다.** (2026-11-28)
- **폰에서도 Markdown 노트와 개념노트의 본문을 고친다. 머리줄의 「수정」으로 시작하고, 자판 위의 한 줄에 되돌리기와 수식 기호를 둔다.** (2027-01-02)
  - 까닭: 폰 자판에는 되돌리기가 없고, 수식 기호는 자판을 여러 번 바꿔야 나온다. 읽다가 잘못 눌러 글이 바뀌지 않게 「수정」을 눌러야 시작한다.
  - 다시 볼 때: 글쇠 줄의 기호를 거의 쓰지 않거나, 폰에서 LaTeX도 고쳐야 할 때.
  - 출처: 2027-01-02 사용자 결정(시안 phone-note-edit의 B)
  - 바꾼 것: 2026-10-31 「폰은 읽기와 기록만」
- **노트 본문의 파일 경로는 이름만 적힌 흰 칩으로, 커밋은 GitHub 링크로 보인다. 색은 종류 기호에만 둔다.** (2026-12-23)
  - 까닭: 노트에 적은 근거를 저장소를 따로 열지 않고 따라간다. 코드와 문서를 색으로 가르되, VS Code처럼 이름은 글자 색으로 두어 읽기를 방해하지 않는다. 「상세한 상위 경로보다 파일 이름 정도만 있어도 충분하지 않을까?」
  - 다시 볼 때: 이름만으로 어느 파일인지 헷갈린다는 말이 나올 때.
  - 출처: 사용자 결정(12/23 시안 카드에서 종이 윤곽을 뺀 기호를 고름)

<!-- en -->
- While editing Markdown, choose **Insert image**, drop a file into the text, or paste a copied picture (Ctrl+V on Windows). The editor saves PNG, JPG and SVG files in Figures and inserts links. Undo removes only the links.
- All notes use the same screen. In the reading view, the body starts with the title and ends with the cited papers. `$…$` in a note name shows as math in the title, on cards and in the sidebar (11/21).
- When the user clicks the pencil, the app puts the note in edit mode. The user selects "Source", "Source | Preview" or "Live".
  - A Markdown body becomes an editor, and the app saves it automatically. Click the eye (Esc) to stop editing. In the name field, Enter also stops editing.
  - When the user goes to another note or closes the tab while editing, the app still saves the body and the name, and locks the note again if it was unlocked for the edit.
  - A LaTeX body is always an editor. In a LaTeX note, the pencil edits the name.
  - When an agent or another editor changes a note that is open in the editor, the app puts the change into the editor and says so, if there are no unsaved edits. If there are, it stops saving and overwrites nothing. ⌘Z undoes only what the user typed.
  - The Markdown editor puts a red wavy underline under an unclosed `$$`, `\[` or `\(`. In Live, it underlines only the math that holds the cursor.
  - The editor of a Markdown note opens at the place you were reading, and finishing the edit brings you back to that place (12/26).
  - Live shows the source only for the line with the cursor and the math that holds the cursor; the rest looks like the reading view. For example, a `>` quote shows with a line on the left (11/4).
- A new name also changes the links in that project's notes that use the old name. "Move…" in ⋯ moves the note elsewhere. Both are in "Moving notes" (12/28).
- Delete in ⋯ saves the text you were editing, deletes the note and closes its tab. It does not delete a note with text that could not be saved. Undo in the message restores the note and opens it again (12/26).
- An output path written in a Markdown note shows as a chip with the output's name, in the reading view and in Live. Click the chip or press Enter on it to open that output as a tab: in the other pane when the window is split, or as a new tab in the same pane when it is not. The text in the file stays as it is, and the path of an output that does not exist shows exactly as written. An output embedded as a picture stays a picture. A compiled PDF has no chips.
- A repository file path written in backticks in a Markdown note shows as a chip with the file name in the reading view (12/23). Hovering shows the full path, and a click or Enter opens the file as a tab.
  - The chip has a white background, and only the file type mark in front has color: teal for code and settings, green for documents (Markdown, LaTeX, PDF), magenta for data and pictures, neutral for the rest.
  - A long name is shortened with … and keeps its start and its extension. When two files in one note have the same name, the parent folder is added. A moved or deleted file has "Moved" or "Deleted" beside it.
  - A commit number of 7 or more characters shows as a blue underlined link with ↗ and opens that commit on GitHub. Only commits that are on GitHub become links.
  - Paths and commits that are not in the repository, file names without a folder, folder paths, paths inside commands and code blocks show exactly as written. The text in the note file does not change, and the editing view has no chips.
- A relative link such as `[name](../other-note/note.md)` in a Markdown note is resolved from the folder of that note (12/28). A click opens a note on the note screen, a task on the task screen and any other file in a file tab. If the file or the task does not exist, the opened screen says so. A path that leaves the repository does not open and shows as plain text. Web addresses stay as they are. A link in a task document (its request and report) follows the same rule, and its path is looked up from the folder of the task file and from the top of the repository (2027-01-02).
- `[[concept note]]` in a Markdown note shows as the same green chip as in agent replies, in the reading view and in Live (12/27). A paper number [1] is blue text without an underline, and hovering underlines it.
- A figure paragraph that names an output picture (`![caption](../../outputs/<output>/<file>)`) shows that picture in the note. Older versions and files in other folders are not shown. When the file name has a space or parentheses, wrap the path in `<…>`. A wrapped picture gets no figure number and is not in the compiled PDF yet.
- On the phone, "Edit" in the top bar edits the text of a Markdown note or a concept note (2027-01-02). The only view is Live.
  - During the edit, the save state and "Done" take the place of "Edit". When a save fails, "Save again" takes the place of "Done". Back also saves first and returns to reading.
  - One row above the keyboard has undo, redo, bold, list and the math symbols (`$` `\` `{ }` `^` `_`). With text selected, `$` or `{ }` wraps that text.
  - Insert image and Rename are in ⋯.
- ▶ compiles the note and opens the PDF in the side panel.
- The app does not hide Saving, Conflict, Failed and their resolve buttons. If the PDF is older than the note, it shows "PDF is an earlier result".
- When an agent or another editor changes the same file during an edit, the app stops saving and says so. "Compare and merge" opens the [merge editor](#/about/design/parts) (1/1).
  - This is the same for notes, manuscripts, concept notes, literature notes, statements, text files of a project, guides and figure sources.
  - Closing the window changes neither the saved version nor the draft. When more open tabs are in conflict, ‹ › beside the title turns to them in the same window.
  - A draft left from before this feature does not know its starting text, so it cannot be merged. The user copies the text or reloads the file.
- Text that could not be saved stays in this browser as a draft. This is the same for notes, manuscripts, concept notes, literature notes and statements.
  - When the user leaves text with a failed save or a conflict for a screen that closes its editor, the app tries to save once more. If the text is still not saved, the app asks whether to leave.
  - When the server stops and comes back, the app sends the text that failed to save once more (1/2). The text is saved without further typing. The app does not send text in conflict, and if the file changed in the meantime, the text it sends also stops in conflict and does not overwrite the file.
  - When the user opens the document again, the app shows that a draft exists, and the user selects "Restore" or "Discard". If the file changed in the meantime, the restored text stays in conflict and does not overwrite the file.
- The app always opens a note in the left panel. If the note has a PDF, the app also opens the PDF in the right panel; if not, the note uses the full panel. The app remembers the tabs and the layout, but it does not open old notes and PDFs again.
- The right sidebar shows the info, the records, the edit review and the agent. The info is the current state and the past history, the records are conversations, and the edit review is the changes that the user decides on.
  - The app opens the sidebar with the panel the user saw last. On a screen without info, there is no Info panel. The sidebar stays open while the user edits the body.
  - The [terminal](#/about/agents/terminal) opens with the last button of the right rail (2027-01-01).
### Purpose
- The user wants to read and edit notes with the same hands, whatever their kind and format (Markdown, LaTeX).
### Intent
- All notes use one screen, and an unsaved state is never hidden, so the user's writing is not lost.
### Done when
- The user actually uses the note screen in the user's research.
- The user does not save by hand while the user edits a Markdown note.
- When a conflict or a failure happens, the user sees it and resolves it right there.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Do not hide Saving, Conflict, Failed and their resolve buttons.
- While editing, the buttons of the header row stay in place, and only the pencil and the eye change.
### Decisions
- **The note header row keeps its buttons in place while editing, and only the pencil and the eye change.** (2026-11-04)
  - Source: #370
- **In Live, draw a `>` quote with a line on the left as in the reading view.** (2026-11-04)
  - Source: #365
- **Draw math written in a note name in the title, on cards and in the sidebar.** (2026-11-21)
  - Source: #580
- **Put the terminal at the end of the right rail.** (2027-01-01)
  - Why: the shell belongs to the project, not to a conversation ([Terminal](#/about/agents/terminal)).
  - Revisit when: the rail has too many buttons to choose from.
  - Source: user decision 2027-01-01 (mockup head-rail)
  - Replaces: the 2026-11-23 decision "Move the terminal from the right sidebar into the agent conversation window" (#658)
- **Remove the clock and Comment from the header row. The clock in the Info panel opens the history, and the right rail opens the records.** (2026-11-28)
- **The phone also edits the text of Markdown notes and concept notes. "Edit" in the top bar starts it, and one row above the keyboard has undo and math symbols.** (2027-01-02)
  - Why: a phone keyboard has no undo, and math symbols take several keyboard changes. Editing starts only with "Edit", so that a wrong tap while reading does not change the text.
  - Revisit when: the symbols in the row are hardly used, or LaTeX must be edited on the phone too.
  - Source: user decision 2027-01-02 (mockup phone-note-edit, B)
  - Replaces: the 2026-10-31 rule "the phone only reads and records"
- **A file path in a note body shows as a white chip with only the file name, and a commit as a GitHub link. Only the file type mark has color.** (2026-12-23)
  - Why: the user follows the evidence written in a note without opening the repository separately. Color tells code from documents, but the name stays in the text color, as in VS Code, so that it does not disturb reading. "Wouldn't the file name be enough, rather than the detailed parent path?"
  - Revisit when: someone says the name alone does not tell which file it is.
  - Source: user decision (picked the marks without the paper outline on the 12/23 mockup card)
