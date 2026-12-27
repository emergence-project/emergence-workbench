---
id: editor
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 읽기 화면과 편집기, en: Reading view and editor }
goal:
  ko: 사용자는 노트를 읽기 화면에서 읽고, 고칠 때만 개념노트와 같은 편집기로 고친다.
  en: The user reads a note in the reading view, and changes it only when they need to, with the same editor as for concept notes.
summary:
  ko: 노트는 읽기 화면으로 열리고, 연필이 개념노트와 같은 편집기를 엽니다. 편집기의 명령 · 링크 · 출처 찾기 · 들여쓰기와 그림 크게 보기입니다.
  en: A note opens in the reading view, and the pencil opens the same editor as for concept notes. Commands, links, source search and indents in the editor, and large figure view.
code:
  - apps/web/src/NoteMarkdown.tsx
  - apps/web/src/Editor.tsx
  - apps/web/src/figureZoom.tsx
  - apps/web/src/lateFigures.ts
  - apps/web/src/lineBreaks.ts
  - apps/web/src/mathZones.ts
was: [notes/editor]
---
<!-- ko -->
- 앱은 노트를 읽기 화면으로 엽니다. 사용자가 연필을 누르면 앱이 개념노트와 같은 편집기를 엽니다.
- 편집기에서 「/」와 ⌘K는 명령을 엽니다. `[[`는 개념노트를 링크하고, `[@`는 출처를 키 · 저자 · 제목 · 연도의 낱말로 찾습니다.
- Tab과 Shift-Tab은 목록 줄을 들여 쓰고 내어 씁니다. 목록 밖에서는 고른 줄을 두 칸씩 들여 쓰고 내어 씁니다.
- 사용자는 `## 제목`으로 절을 나눕니다.
- 사용자가 읽기 화면의 그림을 누르면 앱이 그림을 크게 보입니다. ←와 → 키는 그 글의 다른 그림으로 갑니다. 작업물 라이브러리의 공용 그림이면 「작업물 화면에서 열기」가 그 그림을 작업물 화면에서 엽니다. 그림 위 알약 막대로 키우고 줄입니다(12/22).
- 노트는 노트 폴더 밖의 그림도 저장소 안이면 보입니다(예: `![설명](../../../docs/figures/그림.png)`). 저장소 밖과 숨은 폴더의 그림은 보이지 않습니다(12/27).
- 읽기 화면에서 그림을 읽지 못하면 그 자리에 까닭과 파일 이름을 적습니다. 다른 컴퓨터에서 넣은 그림 파일이 나중에 동기화로 오면, 노트를 다시 열지 않아도 그림이 보입니다(12/27).
### 목적
- 노트는 고치는 때보다 읽는 때가 많습니다. 사용자는 읽다가 필요할 때만 고칩니다.
### 의도
- 노트와 개념노트가 같은 편집기와 같은 단축키를 써서, 어느 글을 고치든 손놀림이 같습니다.
### 종결 조건
- 사용자는 이 편집기로 노트를 실제 연구에 쓴다.
- 사용자는 노트와 개념노트를 같은 손놀림으로 고친다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 노트를 앱 밖의 편집기로 고치는 편이 낫다고 판단할 때.
### 지킬 것
- 노트와 개념노트는 같은 편집기를 씁니다.
### 결정
- **목록 밖에서는 Tab이 고른 줄을 두 칸씩 들여 쓴다.** (2026-10-30)
  - 출처: #316

<!-- en -->
- The app opens a note in the reading view. When the user clicks the pencil, the app opens the same editor as for concept notes.
- In the editor, "/" and ⌘K open commands. `[[` links a concept note, and `[@` finds a source by words of the key, author, title or year.
- Tab and Shift-Tab indent and outdent a list line. Outside a list, they indent and outdent the selected lines by two spaces.
- Use `## Title` to divide sections.
- When the user clicks a figure in the reading view, the app shows the figure large. The ← and → keys go to the other figures of that text. For a shared figure from the Output library, "Open in Outputs" opens it on the Outputs screen. The pill bar above the figure zooms it (12/22).
- A note also shows a figure outside the note folder when the file is in the repository (for example `![caption](../../../docs/figures/figure.png)`). It does not show figures outside the repository or in hidden folders (12/27).
- When the reading view cannot load a figure, it shows the reason and the file name in its place. When a figure file added on another computer is synced later, the figure appears without opening the note again (12/27).
### Purpose
- The user reads a note more often than the user changes it. The user changes it only when they need to while the user reads.
### Intent
- Notes and concept notes use the same editor and the same keys, so changing any text feels the same.
### Done when
- The user actually uses this editor for notes in the user's research.
- The user changes notes and concept notes in the same way.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to change notes in an editor outside the app.
### Keep
- Notes and concept notes use the same editor.
### Decisions
- **Outside a list, Tab indents the selected lines by two spaces.** (2026-10-30)
  - Source: #316
