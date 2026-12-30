---
id: files
card: feature
tier: core
status: done
definition: layout/project
component: 파일
title: { ko: 파일 나무와 파일 탭, en: File tree and file tabs }
goal:
  ko: 사용자는 저장소의 모든 파일을 한 나무에서 찾아 앱 안에서 바로 읽고, 글 파일은 그 자리에서 고친다.
  en: The user finds every file of the repository in one tree, reads it right in the app and edits text files in place.
summary:
  ko: 저장소의 모든 파일을 왼쪽 사이드바의 파일 나무(머리줄 ⋯ › 「파일」) 한 곳에서 보고, 누르면 탭으로 엽니다. research.yaml과 workbench/ 밖의 글 파일은 탭에서 바로 고칩니다.
  en: Shows every file of the repository in one tree in the left sidebar (⋯ › Files in its header), and opens a file as a tab. research.yaml and text files outside workbench/ can be edited right in the tab.
code:
  - apps/web/src/FilesPage.tsx
  - apps/web/src/FileTree.tsx
  - apps/web/src/RepoFileTab.tsx
  - apps/web/src/fileEdit.ts
  - apps/web/src/WebPage.tsx
  - apps/web/src/repoPaths.tsx
  - apps/server/src/repoFiles.ts
  - apps/server/src/repoEdit.ts
  - packages/core/src/app-openable.ts
  - apps/server/src/routes/files.ts
  - apps/server/src/projectFolders.ts
  - apps/web/src/fileIcons.tsx
  - apps/web/src/CodeView.tsx
---
<!-- ko -->
- 파일 나무는 프로젝트의 왼쪽 사이드바 한 곳에만 있습니다. 사이드바 머리줄의 ⋯에서 「파일」을 고르면 보이고, 다시 고르면 목록으로 돌아갑니다(11/30). 나무를 보는 동안 머리줄에 「파일」이라고 적힙니다(12/23). 사이드바를 접고 저장소 쪽을 열면 나무가 본문 왼쪽에 옵니다.
- git이 추적하는 파일과 새 파일을 보이고, git이 아닌 폴더는 폴더를 훑어 보입니다. 이름이 길어 잘린 줄은 마우스를 올리면 전체 경로가 보입니다.
- 프로젝트의 어느 화면에서든 파일 나무를 엽니다. 저장소 쪽을 열면 저장소의 상태와 함께 나무가 보입니다(10/28). 지금 연 파일(노트 · 파일 탭 포함)이 골라져 있고 그 위 폴더는 펼쳐집니다.
- 파일을 누르면 본문 위에 탭으로 쌓이고, 탭과 보던 탭은 프로젝트마다 기억합니다. Markdown은 글로, 코드 · 글 파일은 줄 번호와 문법 색으로, PDF · 그림은 그대로 바로 보입니다. 웹 쪽(html)은 작업물 탭과 같은 가둔 틀에서 보입니다. 스크립트는 돌지만, 쪽이 따로 불러오는 파일(옆의 그림 · 스타일 파일, 바깥 주소)은 보이지 않습니다. 그런 쪽은 기본 앱(브라우저)으로 엽니다.
- 폴더 옆 말은 앱에서 그것이 무엇인지(앱 기록 · 주제 · 노트 · 흐름 · 기록 · 작업 · 규칙 · 참고문헌 · 자료 등)를 보이고, 주황 점은 커밋 안 한 변경입니다. 파일 이름으로 찾습니다. 찾은 줄은 이름을 먼저, 폴더를 뒤에 보입니다(12/26).
- 앱이 아는 파일은 「…에서 보기」로 그 화면에 갑니다.
- 파일 줄의 ⋯ 메뉴와 나무 모양은 [앱 문서](#/about/settings/app-docs)의 「모든 파일」과 같은 부품입니다.
- 파일 탭의 연필을 누르면 그 자리에서 고치고 저장합니다(12/27). `workbench/research.yaml`과 `workbench/` 밖의 글 · 코드 · 설정 파일에 연필이 있습니다. 저장은 파일에 쓰기만 하고 커밋하지 않습니다. 저장하지 않은 글은 앱을 새로 고쳐도 남습니다(12/30).
  - 연 뒤 바깥에서 파일이 바뀌었으면 저장하지 않고 알립니다. 문법이 틀린 YAML은 저장하지 않고 틀린 줄을 알립니다.
  - 노트 · 원고와 `workbench/`의 나머지 파일, 잠긴 파일(`locked: true`), 1MB가 넘는 파일, UTF-8이 아닌 파일, 웹 쪽(html)에는 연필이 없습니다. 노트 · 원고는 그 편집기에서 고칩니다.
  - 지침 파일(`AGENTS.md` · `CLAUDE.md` · `workbench/rules/`)의 탭은 고치고 잠급니다([규칙](#/about/project/rules)).
- 「맥 앱으로 열기」는 앱이 여는 종류의 파일(문서 · 그림 · 글 · 웹 쪽 · 자료 파일)에만 보입니다(12/27).
### 목적
- 앱이 화면으로 보이지 않는 파일도 저장소에 있고, 그 파일을 앱을 떠나지 않고 찾아 읽고 싶습니다.
### 의도
- 파일 나무는 한 곳에만 두고, 앱이 아는 파일은 그 화면으로 잇습니다.
### 종결 조건
- 사용자는 파일 나무와 파일 탭을 실제 연구에 쓴다.
- 사용자는 어느 화면에서든 지금 연 파일의 자리를 나무에서 본다.
### 범위 밖
- 파일 탭에서 파일을 만들거나 옮기거나 삭제하지 않습니다.
- 앱에 고치는 화면이 있거나 앱이 형식을 맞춰 쓰는 파일(노트 · 원고, `workbench/`의 기록 · 작업 등)은 파일 탭에서 고치지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 파일 나무는 왼쪽 사이드바의 「파일」 보기 한 곳에만 둡니다.
- 파일 탭의 저장은 사용자만 합니다. 에이전트의 요청은 거절합니다.
- 바깥에서 바뀐 파일을 덮어쓰지 않습니다.
### 결정
- **적던 글과 저장하지 않은 수정을 이 브라우저에 초안으로 남긴다(사용자 결정).** (2026-12-30)
  - 까닭: 앱이 저절로 새로 고칠 때는 기다렸지만, 손으로 새로 고치거나 갑자기 꺼지면 적던 글이 사라졌다. 노트는 이미 초안이 남았다.
  - 다시 볼 때: 한 브라우저를 여럿이 쓰게 될 때, 또는 붙인 파일까지 남길 필요가 생길 때.
  - 출처: 명세 162의 대화, 12/30 15:21
- **글 파일은 파일 탭에서 바로 고친다. 그 전에는 읽기 전용이고 맥 앱으로 열어 고쳤다.** (2026-12-27)
  - 까닭: `.yaml`은 맥 앱으로도 열리지 않아, 앱에서 research.yaml을 고칠 길이 없었다.
  - 다시 볼 때: `workbench/`의 다른 파일도 손으로 고칠 일이 잦을 때.
  - 출처: 2026-12-27 18:10 피드백
- **프로젝트 정보에 파일을 두고, 저장소 파일을 나무로 보고 읽는다.** (2026-10-21)
  - 출처: #228
- **저장소 쪽과 파일 쪽을 한 쪽으로 합친다.** (2026-10-28)
  - 출처: #287
- **왼쪽 사이드바를 프로젝트 · 파일 · 목차 세 탭으로 나누고, 파일 나무는 「파일」 탭 한 곳에만 둔다.** (2026-10-29)
  - 출처: #309
- **「파일」을 탭에서 머리줄의 ⋯ 메뉴로 옮긴다. 파일 나무를 한 곳에만 두는 것은 그대로다.** (2026-11-30)
  - 까닭: 머리줄에는 주 행동 하나와 목록 · 목차만 늘 두고, 나머지는 ⋯에 둔다.
  - 출처: #845

<!-- en -->
- The file tree lives in one place only, the project's left sidebar. Choosing Files in the ⋯ menu of the sidebar header shows it, and choosing it again returns to the list (11/30). While the tree shows, the header says "Files" (12/23). With the sidebar folded, the Repository page shows the tree to the left of its body.
- The tree shows files tracked by git plus new ones, and for a folder that is not a git repository it scans the folder. Hovering a row whose name is cut off shows its full path.
- The user opens the file tree from any screen of the project. Opening the Repository page shows the tree together with the repository's state (10/28). The file the user has open (including a note or a file tab) is selected and its folders are expanded.
- Clicking a file stacks it as a tab above the page, and the tabs and the tab in view are remembered per project. Markdown shows as text, code and text files with line numbers and syntax colors, and PDFs and images as they are. A web page (html) shows in the same closed frame as in the output tab. Its scripts run, but files it loads separately (pictures or style files beside it, outside addresses) do not show. Open such a page in the default app (the browser).
- The words next to a folder say what it is in the app (app records, topic, note, flows, records, tasks, rules, references, materials and so on), and an orange dot marks uncommitted changes. The user finds files by name. A found line shows the name first and the folder after it (12/26).
- For files the app knows, "View in …" goes to that screen.
- The ⋯ menu of a file row and the tree itself are the same parts as All files in [App docs](#/about/settings/app-docs).
- The pencil of a file tab edits and saves the file in place (12/27). `workbench/research.yaml` and the text, code and settings files outside `workbench/` have the pencil. Saving only writes the file and does not commit. Unsaved text stays even after the app is reloaded (12/30).
  - If the file changed elsewhere after it was opened, it is not saved and the tab says so. YAML with a syntax error is not saved, and the tab names the line.
  - Notes and manuscripts, the other files of `workbench/`, locked files (`locked: true`), files over 1 MB, files that are not UTF-8 and web pages (html) have no pencil. Notes and manuscripts are edited in their own editor.
  - The tab of a guidance file (`AGENTS.md`, `CLAUDE.md`, `workbench/rules/`) edits and locks it ([Rules](#/about/project/rules)).
- "Open in Mac app" shows only for the kinds of files the app opens (documents, pictures, text, web pages and data files) (12/27).
### Purpose
- The repository also holds files the app has no screen for, and the user wants to find and read them without leaving the app.
### Intent
- Keep the file tree in one place, and link files the app knows to their screens.
### Done when
- The user actually uses the file tree and file tabs in the user's research.
- From any screen, the user sees where the open file sits in the tree.
### Out of scope
- File tabs do not create, move or delete files.
- Files that have their own editing screen or that the app writes in its own format (notes, manuscripts, and the records, tasks and so on in `workbench/`) are not edited in a file tab.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Keep the file tree in one place, the Files view of the left sidebar.
- Only the user saves in a file tab. Requests from agents are refused.
- A file that changed elsewhere is never overwritten.
### Decisions
- **Text being typed and unsaved edits are kept as drafts in this browser (user decision).** (2026-12-30)
  - Why: automatic reloads waited, but a manual reload or a sudden shutdown lost the text. Notes already kept drafts.
  - Revisit when: several people share one browser, or attachments need to be kept too.
  - Source: the conversation of spec 162, 12/30 15:21
- **Text files are edited right in the file tab. Before, tabs were read only and files were edited in a Mac app.** (2026-12-27)
  - Why: `.yaml` does not open in a Mac app either, so the app had no way to edit research.yaml.
  - Revisit when: other files of `workbench/` often need editing by hand too.
  - Source: feedback of 2026-12-27 18:10
- **Add Files to Project info, to see repository files as a tree and read them.** (2026-10-21)
  - Source: #228
- **Merge the Repository page and the Files page into one page.** (2026-10-28)
  - Source: #287
- **Split the left sidebar into Project, Files and Outline tabs, and keep the file tree only in the Files tab.** (2026-10-29)
  - Source: #309
- **Move Files from a tab into the header's ⋯ menu. The file tree still lives in one place only.** (2026-11-30)
  - Why: the header always shows only one main action, List and Contents; the rest goes in ⋯.
  - Source: #845
