---
id: project-info
card: feature
tier: core
status: done
definition: layout/project
component: 프로젝트 정보
title: { ko: 개요와 프로젝트 수정, en: Overview and editing a project }
goal:
  ko: 사용자는 프로젝트가 무엇이고 무엇을 담는지 한 쪽에서 보고, 이름 · 유형 · 진행 상태를 고치거나 목록에서 뺐다가 되돌린다.
  en: The user sees on one page what a project is and what it holds, and edits its name, type and progress, or takes it off the list and brings it back.
summary:
  ko: 「프로젝트 정보」의 개요는 프로젝트가 무엇이고 무엇을 담는지 보입니다. 프로젝트 수정 창과 「목록에서 제거」도 여기에 있습니다.
  en: The Overview of "Project info" shows what the project is and what it holds. The Edit project dialog and "Remove from list" are here too.
code:
  - apps/web/src/ProjectInfoPage.tsx
  - apps/web/src/ProjectEditDialog.tsx
  - apps/web/src/ProjectProfileFields.tsx
  - apps/web/src/projectProfile.ts
  - apps/web/src/projectRemove.tsx
  - apps/server/src/routes/project.ts
  - apps/server/src/projectInfo.ts
  - apps/server/src/researchYaml.ts
  - apps/server/src/profileSync.ts
  - apps/web/src/projectEdit.ts
  - apps/web/src/ProjectIntro.tsx
  - apps/web/src/CardEditDialog.tsx
  - apps/web/src/api/research.ts
  - apps/web/src/AgentInfoCard.tsx
  - apps/web/src/ChangeBox.tsx
  - apps/web/src/infoCard.ts
  - apps/server/src/agentInfoCard.ts
  - packages/core/src/contract/projectInfoCard.ts
  - packages/core/src/contract/projectInfoValues.ts
---
<!-- ko -->
- 「프로젝트 정보」는 개요 · 현황 · 변경사항 · 규칙과 운영 네 쪽입니다. 프로젝트 사이드바에는 저장소 줄이 없습니다(10/31). 저장소는 에이전트 › 저장소와 설정 › 동기화에서 봅니다.
- 개요는 이 프로젝트가 무엇이고 무엇이 들어 있는지입니다. 진행 상태 · 시작일 · 유형 · 분야 · 카드 그림 · 짧은 설명과, 주제 · 원고 · 노트 · 진술의 수를 보입니다.
  - 「저장소 문서」는 `workbench/` 폴더 밖의 Markdown · TeX · PDF 파일 수입니다. 「저장소 보기」는 저장소 화면을 엽니다. GitHub 원격이 있으면 그 주소를 브라우저로 여는 줄도 있습니다(12/23).
- 프로젝트 수정 창은 현황판과 개요에서 같은 창입니다. 이름(80자) · 설명(1,000자) · 짧은 설명(80자) · 유형 · 분야 · 진행 상태 · 카드 그림 · 색 · 시작일, 에이전트가 만드는 형식, 새 대화가 시작하는 에이전트 · 모델 · 노력과 권한을 고칩니다.
  - 에이전트가 만드는 형식은 보고서 · 표 · 그림 · 슬라이드마다 고릅니다(명세 163). 처음 값 「앱 설정을 따름」은 설정 › 작업물의 값을 씁니다. 고른 것은 `workbench/research.yaml`에 적어, 이 저장소를 쓰는 모든 컴퓨터가 같은 값을 읽습니다([작업물 설정](#/about/settings/output-formats)).
  - 설명은 이 프로젝트의 기본 소개입니다(12/23). 줄 앞의 `- `로 목록을, `$…$`로 수식을, `@`나 `[[`로 링크를 넣습니다. 메뉴는 다른 글 입력란과 같은 하나이고(`ListArea`), 노트 · 개념노트 · 문헌 · 파일을 찾습니다. 노트 · 파일을 고르면 `[이름](저장소 경로)`가 들어갑니다. 글자 수는 수식의 보이는 글자와 링크의 이름만 셉니다. 칸은 글에 맞춰 열두 줄까지 늘어납니다.
  - 현황판과 개요는 목록 · 수식 · 링크를 그립니다. 링크를 누르면 그 파일이 작업 화면 탭으로 열립니다. 홈 카드와 홈 목록은 목록 표시와 링크 주소를 뺀 한 줄입니다.
  - 이름 · 설명 · 짧은 설명 · 시작일 · 카드 그림은 `workbench/research.yaml`에, 유형 · 분야 · 진행 상태와 색은 이 컴퓨터의 설정에 씁니다.
  - 색은 레일 버튼과 홈 카드에 쓰입니다. 색은 모두 14가지이고, 다른 프로젝트가 쓰지 않는 것 가운데 서로 가장 뚜렷이 다른 7가지만 보입니다(12/30). 「자동」이면 다른 프로젝트와 겹치지 않는 색을 고릅니다. 14가지를 모두 쓰면 가장 적게 쓴 색부터 다시 보입니다.
  - 「레일에 보이기」를 켜면 멈춤 · 완료인 프로젝트도 레일에 보입니다. 진행 중인 프로젝트는 늘 보이고, 꺼도 열어 둔 동안은 보입니다.
  - 업무 프로젝트의 노트만 노트 성격 「설계」를 고릅니다.
- 에이전트는 프로젝트 정보 수정을 제안합니다(12/23, 도구 `project_info_propose`). 그 대화에 「프로젝트 정보를 바꿀까요?」 카드가 열리고, 카드는 이름과 바꿀 칸을 「변경 전 | 변경 후」로 보이고, 빠지는 글은 분홍, 새 글은 초록으로 칠합니다(12/26). 처음에는 변경 후를 보입니다.
  - 「바꾸기」를 누르면 앱이 그 칸만 저장합니다. 「수정」은 제안한 값으로 채운 프로젝트 수정 창을 엽니다. 「바꾸지 않기」는 카드를 닫습니다. 누르기 전에는 아무 값도 바뀌지 않습니다.
  - 카드가 열린 뒤 그 칸이 다른 곳에서 바뀌었으면 저장하지 않고 바뀐 칸을 알립니다.
  - 시작일과 「레일에 보이기」는 제안할 수 없습니다. 중앙 대화는 이 카드를 열지 못합니다.
  - 고유 폴더(`research.yaml`의 `folders`, 표준 밖 맨 위 폴더와 설명)도 제안할 수 있습니다(12/28). 제안에 이 칸이 있을 때만 「수정」 창에 한 줄에 하나씩 고치는 칸이 보입니다.
  - 사용자의 답은 대화를 깨우지 않고, 다음에 보내는 말과 함께 에이전트에게 갑니다. 「의견 쓰기」로 의견을 적으면 답과 함께 바로 가고, ↑로 의견만 보내면 아무 값도 바뀌지 않고 카드가 닫힙니다(12/28).
- 「목록에서 제거」는 이 프로젝트를 이 컴퓨터의 프로젝트 목록에서 뺍니다(11/9). 확인 창 없이 바로 빼고, 알림의 「되돌리기」로 되돌립니다(12/2). 폴더 · 파일 · GitHub 저장소는 그대로 남습니다.
  - 알림이 사라지거나 앱을 다시 켠 뒤에도 「＋ 프로젝트 등록」 창의 「최근에 목록에서 뺀 프로젝트」에서 되돌립니다(12/2).
### 목적
- 프로젝트가 무엇이고 무엇을 담는지, 그리고 그 이름과 상태를 한 곳에서 보고 고치고 싶습니다.
### 의도
- 저장소에 둘 것(이름 · 설명)과 이 컴퓨터에만 둘 것(유형 · 진행 상태 · 색)을 나누어, 연구 저장소에는 연구에 속한 정보만 남깁니다.
### 종결 조건
- 사용자는 개요와 프로젝트 수정 창을 실제 연구에 쓴다.
- 사용자는 목록에서 뺀 프로젝트를 앱을 다시 켠 뒤에도 되돌린다.
### 범위 밖
- 목록에서 제거는 폴더 · 파일 · GitHub 저장소를 지우지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 목록에서 제거는 되돌릴 수 있어야 합니다. 되돌릴 수 없게 되면 확인 창을 다시 둡니다.
- 이름 · 설명 · 시작일 · 카드 그림과, 사용자가 카드에서 받은 고유 폴더만 연구 저장소에 씁니다.
- 프로젝트 정보 카드는 사용자만 답합니다. 에이전트와 중앙은 답하지 못합니다.
### 결정
- **프로젝트 제거를 프로젝트 정보 아래 칸으로 옮긴다.** (2026-11-09)
  - 출처: #405
- **목록에서 제거는 확인 창 없이 바로 뺀다.** (2026-12-02)
  - 까닭: 알림의 「되돌리기」로 되돌릴 수 있고, 디자인 기준은 되돌릴 수 없는 지우기만 확인한다. 그 전에는 제목을 그대로 적는 창이 떴다.
  - 출처: #968
- **목록에서 뺀 프로젝트를 앱을 다시 켠 뒤에도 되돌린다.** (2026-12-02)
  - 출처: #972
- **프로젝트 설명을 기본 소개로 삼아 목록 · 수식 · 노트 링크를 그린다.** (2026-12-23)
  - 까닭: 300자에는 목표 · 범위 · 지금 단계가 함께 들어가지 않아 600자로 늘렸다. 한도는 12/26에 다시 늘렸다.
  - 다시 볼 때: 에이전트가 읽는 프로젝트 현황이 설명 때문에 길어질 때.
  - 출처: 사용자 피드백 12/23 09:12
- **프로젝트 설명과 주제 설명의 한도를 둘 다 1,000자로 한다.** (2026-12-26)
  - 까닭: 목표 · 범위 · 지금 단계를 목록으로 쓰면 주제 설명도 300자를 넘는다. 에이전트가 읽는 프로젝트 현황에 프로젝트 설명의 전문이 들어가므로 한도를 없애지는 않는다.
  - 다시 볼 때: 에이전트가 읽는 프로젝트 현황이 설명 때문에 길어질 때.
  - 출처: 사용자 피드백 12/25 19:01
- **에이전트는 프로젝트 정보를 바로 고치지 않고 카드로 제안한다. 시작일과 「레일에 보이기」는 제안에서 뺀다(사용자 결정 「진행하자」, 시안 project-edit-propose).** (2026-12-23)
  - 까닭: 기본 소개는 에이전트가 목표로 읽는 글이라, 바뀐 것을 사용자가 보고 정한다.
  - 다시 볼 때: 사용자가 제안을 늘 그대로 받아 카드가 번거로울 때.
  - 출처: 사용자 피드백 12/23 09:12

<!-- en -->
- "Project info" has four pages: Overview, Status, Changes, and Rules and operations. The project sidebar has no Repository row (10/31). Repositories are seen in Agents › Repository and Settings › Sync.
- Overview is what this project is and what it holds. It shows the progress status, start date, type, fields card image and short description, and the counts of topics, manuscripts, notes and statements.
  - "Repository documents" is the number of Markdown, TeX and PDF files outside the `workbench/` folder. "Open repository" opens the Repository page. If the project has a GitHub remote, another row opens its address in the browser (12/23).
- The Edit project dialog is the same on the dashboard and on Overview. The user edits the name (80 characters), description (1,000 characters), short description (80 characters), type, fields, progress status, card image, color, start date, the formats agents make, and the agent, model, effort and permission a new conversation starts with.
  - The formats agents make are chosen for reports, tables, figures and slides (spec 163). The starting value, "As in app settings", uses Settings › Outputs. A choice is written to `workbench/research.yaml`, so every computer that uses this repository reads the same value ([Output settings](#/about/settings/output-formats)).
  - The description is the basic intro of the project (12/23). Start a line with `- ` for a list, use `$…$` for math and `@` or `[[` for a link. The menu is the one every text input has (`ListArea`), and it finds notes, concept notes, papers and files. Picking a note or file puts in `[name](repository path)`. The count takes only the visible characters of math and the names of links. The box grows with the text up to twelve lines.
  - The dashboard and Overview draw the list, math and links. A link opens the file in a workspace tab. The Home card and the Home list show one line without list marks and link addresses.
  - The name, description, short description, start date and card image are written to `workbench/research.yaml`; the type, fields, progress status and color to this computer's settings.
  - The color is used for the rail button and the Home card. "Auto" picks a color no other project uses.
  - With "Show in the rail" on, a paused or finished project also shows on the rail. A project in progress always shows, and with it off a project still shows while it is open.
  - Only notes in Work projects can choose the note kind "Design".
- An agent proposes changes to the project info (12/23, tool `project_info_propose`). A "Change the project info?" card opens in that conversation. It shows the name and the fields to change with "Before | After", with removed text in pink and new text in green (12/26). It opens on After.
  - "Change" saves only those fields. "Edit" opens the Edit project dialog filled with the proposed values. "Do not change" closes the card. Nothing changes before the user clicks.
  - If one of those fields changed elsewhere after the card opened, the app saves nothing and names the changed fields.
  - The start date and "Show in the rail" cannot be proposed. The Central conversation cannot open this card.
  - Own folders (`folders` in `research.yaml`: top-level folders outside the standard ones, with a description) can be proposed too (12/28). Only when the proposal has this field, the "Edit" dialog shows an input with one folder per line.
  - The user's answer does not wake the conversation. The agent gets it with the next message. A comment written with "Write a comment" goes at once with the answer. Sending only the comment with ↑ changes no value and closes the card (12/28).
- "Remove from list" takes this project off this computer's project list (11/9). It removes it at once with no confirmation dialog, and "Undo" in the notice brings it back (12/2). The folder, files and GitHub repository stay.
  - Even after the notice is gone or the app restarts, bring it back from "Recently removed from the list" in the "＋ Register project" dialog (12/2).
### Purpose
- The user wants to see and edit in one place what a project is, what it holds, and its name and status.
### Intent
- Split what goes in the repository (name, description) from what stays on this computer (type, progress, color), so the research repository keeps only information about the research.
### Done when
- The user actually uses Overview and the Edit project dialog in the user's research.
- The user brings back a project taken off the list, even after the app restarts.
### Out of scope
- Remove from list does not delete the folder, the files or the GitHub repository.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Remove from list must stay undoable. If it ever cannot be undone, bring the confirmation dialog back.
- Only the name, description, start date and card image, and the own folders that the user accepts on a card, are written to the research repository.
- Only the user answers project info cards. Agents and Central cannot.
### Decisions
- **Move removing a project to a section under Project info.** (2026-11-09)
  - Source: #405
- **Remove from list removes at once, with no confirmation dialog.** (2026-12-02)
  - Why: "Undo" in the notice brings it back, and the design rule confirms only deletions that cannot be undone. Before, a dialog asked the user to type the title.
  - Source: #968
- **A project taken off the list can be brought back even after the app restarts.** (2026-12-02)
  - Source: #972
- **The project description becomes the basic intro, with lists, math and note links.** (2026-12-23)
  - Why: 300 characters do not hold the goal, the scope and the current stage together, so the limit became 600. It was raised again on 12/26.
  - Revisit when: the project status that agents read gets long because of the description.
  - Source: user feedback 12/23 09:12
- **The project description and the topic description both have a limit of 1,000 characters.** (2026-12-26)
  - Why: with the goal, the scope and the current stage written as a list, a topic description also passes 300. The limit is not removed, because the project status that agents read holds the full project description.
  - Revisit when: the project status that agents read gets long because of the description.
  - Source: user feedback 12/25 19:01
- **An agent does not edit the project info directly but proposes it on a card. The start date and "Show in the rail" cannot be proposed (user decision on the mockup project-edit-propose).** (2026-12-23)
  - Why: agents read the basic intro as the goal, so the user sees and decides each change.
  - Revisit when: the user accepts every proposal unchanged and the card is only in the way.
  - Source: user feedback 12/23 09:12
