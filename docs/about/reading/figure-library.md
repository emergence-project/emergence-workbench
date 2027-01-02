---
id: figure-library
card: feature
tier: core
status: done
definition: layout/library
component: 작업물
title: { ko: 작업물 라이브러리, en: Output library }
goal:
  ko: 사용자는 노트에 넣는 그림을 공용과 프로젝트별로 나누어 한 목록에서 찾고, 이름 · 설명 · 분류를 고친다.
  en: The user finds the figures that they put in notes in one list, split into shared figures and figures by project, and edits their names, descriptions and subjects.
summary:
  ko: 레일 「작업물」은 노트에 넣는 그림과 프로젝트의 그림 형식 작업물을 모읍니다. 그림은 공유 라이브러리나 프로젝트의 저장소에 있고, 이름과 설명은 `figures.yaml`에 있습니다.
  en: Outputs on the rail collects the figures that the user puts in notes and the figure outputs of projects. A figure is in the shared library or in the repository of a project, and names and descriptions are in `figures.yaml`.
code:
  - apps/web/src/FiguresPage.tsx
  - apps/web/src/FigurePreview.tsx
  - apps/web/src/figureView.ts
  - apps/server/src/figures.ts
  - apps/web/src/PictureGallery.tsx
  - apps/web/src/figureEmbed.ts
  - apps/server/src/figureEmbeds.ts
  - apps/web/src/api/figures.ts
  - apps/server/src/routes/figures.ts
  - packages/core/src/contract/figures.ts
---
<!-- ko -->
- 작업물 라이브러리는 노트에 넣는 그림의 목록입니다. 레일 이름은 「작업물」이고, 주소(`#/figures`)와 저장 위치는 그대로입니다.
- 그림은 두 곳에 있습니다.
  - 공용 그림은 공유 라이브러리의 `figures/`에 있습니다.
  - 프로젝트 전용 그림은 그 저장소의 `workbench/figures/`에 있습니다.
- 사이드바의 「프로젝트」에서 프로젝트를 고르면, 그 프로젝트 전용 그림과 그림 형식(tikz · svg · png · jpg · pdf)인 작업물을 함께 보입니다. 줄의 수도 둘을 더한 것입니다. 데이터 · 다른 파일, 보관한 것, 파일이 없는 작업물은 보이지 않습니다.
  - 작업물 카드에는 상태(기다림 · 확인함)가 없습니다. 상태는 프로젝트의 자료 › 작업물에서 봅니다.
  - 작업물 카드를 누르거나 ⋯ › 「프로젝트에서 열기」를 고르면 그 프로젝트의 자료 › 작업물에서 그 작업물을 엽니다. 「공용으로 가져오기」는 「작업물을 공용 그림으로 가져오기」 절에 있습니다.
- 사이드바의 「목록」은 그림 뒤에 모든 프로젝트의 그림 형식 작업물 카드를 잇습니다. 「최근 더한 순」으로 정렬하면 그림과 작업물을 시각 순으로 섞습니다. 표 보기에서는 작업물 카드가 표 아래에 놓입니다. 찾기는 작업물도 파일 이름과 설명으로 거르고, 「목록」 줄과 머리줄의 수는 그림과 작업물을 더한 것입니다. 「공용」과 「쓰는 노트 없음」은 그림만 보입니다.
- 노트는 그림을 `![[이름]]`이나 그림 문단 `![캡션](이름)`으로 넣습니다.
- 앱은 그림의 이름과 설명을 `figures.yaml`에 저장합니다.
- 찾기 입력란은 그림의 이름, 설명, 파일 이름으로 찾습니다. 첫 화면에서 찾으면 앱이 거른 목록을 엽니다. 앱은 찾던 글을 기억합니다.
- 사용자가 그림을 누르면 앱이 그림 화면을 엽니다. ←와 → 키는 앞 그림과 다음 그림으로 갑니다. Esc 키는 목록으로 갑니다.
- 정보 패널은 기본정보, 그림, 쓰는 노트를 보입니다. 앱은 값이 없는 줄을 숨깁니다.
  - 기본정보는 이름, 종류, 상태, 파일, 「고친 때」입니다. 종류는 tikz, svg, png, jpg, pdf입니다. 앱은 그림으로 바꾸지 못한 tikz에만 상태를 보입니다.
  - 「고친 때」는 그림 파일이나 `figures.yaml`의 그림 항목을 마지막으로 수정한 커밋의 날짜와 작성자입니다. 커밋하지 않은 변경사항이 있으면 앱이 「올리기 전 고침 있음」을 보입니다.
  - 파일 줄의 「복사」는 노트에 넣는 글 `![[이름]]`을 복사합니다. 「Finder에서 보기」는 그림 파일을 엽니다.
  - 「원본 수정」은 tikz와 svg의 원본을 앱 안 창에서 엽니다. 고치면 저장하기 전에도 옆 그림이 바뀝니다. tikz가 그려지지 않으면 까닭과 원본의 줄 번호를 보이고, 앞 그림을 남겨 둡니다. 저장하면 이 그림을 넣은 노트도 새 그림을 보입니다.
  - 그림 절은 설명, 저장 위치, 분류입니다.
- 공용 그림의 정보 머리줄에는 연필 뒤에 휴지통 버튼이 있습니다. 앱은 확인 창(「그림 파일과 figures.yaml의 항목이 지워집니다. 휴지통이 없어 되돌릴 수 없습니다.」)을 거쳐 그림 파일과 `figures.yaml`의 항목을 지우고, 왔던 목록으로 돌아갑니다. 노트나 개념노트가 쓰는 동안에는 버튼이 꺼져 있고 까닭을 보입니다. 프로젝트 그림은 여기서 지우지 않습니다. 공용 그림으로 가져온 작업물은 프로젝트에 그대로 남습니다.
- 사용자는 연필을 켜고 이름, 설명, 분류를 고칩니다. 앱은 「저장」을 누르거나 연필을 끌 때 이름과 설명을 저장하고, 분류는 고르는 즉시 저장합니다. 사이드바를 닫아도 앱은 적던 글을 기억합니다.
### 목적
- 노트마다 그림 파일을 따로 두면 같은 그림을 여러 번 만들고, 어느 노트가 그 그림을 쓰는지 보이지 않습니다.
### 의도
- 여러 연구가 쓰는 그림은 라이브러리에, 한 연구의 그림은 그 저장소에 두고, 한 목록에서 찾아 노트에 넣습니다.
### 종결 조건
- 사용자는 작업물 라이브러리를 실제 연구에 쓴다.
- 사용자는 그림을 찾아 「복사」한 글로 노트에 넣는다.
- 사용자는 그림의 정보에서 그 그림을 쓰는 노트를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 그림을 노트 옆 파일로만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 프로젝트 그림이 같은 이름의 공용 그림보다 앞섭니다.
- 그림의 정보 패널은 논문과 같은 양식입니다.
- 노트나 개념노트가 쓰는 공용 그림은 지우지 않습니다. 이 삭제는 사용자만 하고, 에이전트가 부르면 앱이 거절합니다.
### 결정
- **그림의 찾기 입력란을 지식 · 논문처럼 본문 맨 위에 둔다.** (2026-11-29)
  - 출처: #804
- **그림의 정보 패널은 논문과 같은 양식을 쓴다.** (2026-11-30)
  - 출처: #834
- **라이브러리 「그림」을 「작업물」로 부른다. 사이드바의 「프로젝트 전용」은 「프로젝트별」이 되고, 그 프로젝트의 그림 형식 작업물도 보인다(사용자 결정). 「프로젝트별」은 12/29에 세 라이브러리의 이름을 맞추며 「프로젝트」로 바뀌었다(#2206).** (2026-12-09)
  - 까닭: 프로젝트의 작업물을 라이브러리에 올리는 대신 라이브러리에서 가져온다. 라이브러리에는 그림 형식만 보이고, 주소 · 저장 위치는 그대로다.
- **작업물 라이브러리의 「목록」에 모든 프로젝트의 그림 형식 작업물을 함께 보이고, 쓰지 않는 공용 그림을 정보에서 지운다.** (2026-12-11)
  - 출처: 명세 51 · C, #1178, 명세 51 · A, #1177

<!-- en -->
- The output library is the list of figures that the user puts in notes. The rail calls it Outputs; its address (`#/figures`) and storage stay the same.
- A figure is in one of two places.
  - Shared figures are in `figures/` in the shared library.
  - The figures of one project are in `workbench/figures/` in its repository.
- Pick a project under "Projects" in the sidebar to see that project's figures together with its outputs in a figure format (tikz, svg, png, jpg, pdf). The count on the row adds both. Data and other files, archived outputs and outputs whose file is missing do not show.
  - Output cards show no state (Waiting, Checked). The state is seen in the project's Materials › Outputs.
  - Click an output card, or choose ⋯ › "Open in project", to open it in that project's Materials › Outputs. "Import to shared" is in the section "Importing outputs as shared figures".
- "List" in the sidebar follows the figures with the figure-format output cards of every project. Sorting by "Recently added" mixes figures and outputs by time. In table view the output cards sit below the table. Search filters outputs by file name and description too, and the counts on the "List" row and in the header add figures and outputs. "Shared" and "Not used in notes" show figures only.
- Notes put a figure in with `![[name]]` or a figure paragraph `![caption](name)`.
- The app saves the names and descriptions of figures in `figures.yaml`.
- The search box searches the name, the description and the file name. A search on the home screen opens the filtered list. The app remembers the search text.
- Click a figure to open the figure screen. The ← and → keys go to the previous and the next figure. The Esc key goes to the list.
- The Info panel shows Basic info, Figure and Used in. The app hides lines that have no value.
  - Basic info is the name, kind, status, file and last change. The kind is tikz, svg, png, jpg or pdf. The app shows the status only for a tikz file that it cannot render.
  - The last change is the date and author of the last commit that edited the figure file or its entry in `figures.yaml`. If there are changes that are not committed, the app shows "Changes not yet committed".
  - "Copy" in the file line copies the text `![[name]]`, which puts the figure in a note. "Show in Finder" opens the figure file.
  - "Edit source" opens the tikz or svg source in a window inside the app. The picture beside it changes as you edit, before you save. When tikz cannot be drawn, it shows why with the source line number and keeps the last picture. After you save, the notes that embed the figure show the new one.
  - The Figure section is the description, the storage location and the subject.
- The Info header of a shared figure has a trash button after the pencil. After a confirmation ("The figure file and its figures.yaml entry are deleted. There is no trash, so this cannot be undone.") the app deletes the figure file and its entry in `figures.yaml`, and returns to the list the user came from. While a note or concept note uses the figure, the button is off and shows why. Project figures are not deleted here. An output imported as a shared figure stays in its project.
- Turn on the pencil to change the name, the description and the subject. The app saves the name and the description when the user clicks "Save" or turns off the pencil, and saves a subject immediately. If the user closes the sidebar, the app remembers the text that they typed.
### Purpose
- When each note keeps its own figure files, the user makes the same figure many times and cannot see which notes use a figure.
### Intent
- Keep figures that several projects use in the library and the figures of one project in its repository, find them in one list, and put them in notes.
### Done when
- The user actually uses the output library in their research.
- The user finds a figure and puts it in a note with the text from "Copy".
- The user sees in the figure's Info the notes that use it.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to keep figures only as files next to notes.
### Keep
- A project figure wins over a shared figure of the same name.
- The Info panel of a figure uses the same form as a paper.
- A shared figure that a note or concept note uses is not deleted. Only the user deletes this way; the app refuses an agent that calls it.
### Decisions
- **The figure search box sits at the top of the body, as in Knowledge and Papers.** (2026-11-29)
  - Source: #804
- **The Info panel of a figure uses the same form as a paper.** (2026-11-30)
  - Source: #834
- **Library › Figures is called Outputs. "Project only" in the sidebar becomes "By project" and also shows that project's figure outputs (user decision). "By project" became "Projects" on 12/29, when the three libraries took the same names (#2206).** (2026-12-09)
  - Why: the library pulls a project's outputs instead of the project pushing them. Only figure formats show in the library, and the address and storage stay the same.
- **"List" in the output library also shows the figure-format outputs of every project, and an unused shared figure is deleted from its Info.** (2026-12-11)
  - Source: spec 51 · C, #1178, spec 51 · A, #1177
