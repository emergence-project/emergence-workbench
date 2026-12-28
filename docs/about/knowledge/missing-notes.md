---
id: missing-notes
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 아직 없는 노트, en: Notes not written yet }
goal:
  ko: 사용자는 노트가 없는 링크를 눌러 그 이름의 개념노트를 만들거나, 그 링크를 이미 있는 비슷한 노트로 바꾼다.
  en: The user clicks a link that has no note and either makes a concept note with that name or points the link at a similar note that already exists.
summary:
  ko: 본문의 [[이름]]에 그 이름의 개념노트가 없으면 그 이름의 화면이 열립니다. 이 이름으로 만들거나, 이 이름을 가리키는 링크를 비슷한 노트로 한 번에 바꿉니다.
  en: When no concept note has the name in a [[name]] of the body, a screen for that name opens. The user makes a note with this name, or points every link to this name at a similar note in one step.
code:
  - apps/web/src/MissingConcept.tsx
  - apps/server/src/conceptRelink.ts
  - apps/server/src/conceptIndex.ts
  - packages/core/src/topic-key.ts
---
<!-- ko -->
- 본문의 [[이름]]을 눌렀는데 그 이름의 개념노트가 없으면, 그 이름의 화면이 열립니다. 「링크」 패널의 「아직 없는 노트」에서 이름을 눌러도 같습니다.
- 화면은 「아직 없는 노트」 태그, 이 이름을 가리키는 곳(개념노트 n · 프로젝트 노트 m), 「＋ 이 이름으로 만들기」, 이름 · 다른 이름이 비슷한 노트 다섯(이름 · 분류 · 본문 첫 문장)을 보입니다.
- 링크의 이름과 노트 이름은 대소문자, 악센트, 낱말 사이(빈칸 · `_` · 붙임표 무리)만 무시하고 견줍니다. 다른 기호와 그리스 문자는 그대로 견주므로 `σ-algebra`는 `algebra`와, `C*-algebra`는 `C-algebra`와 다른 이름입니다. 비슷한 노트 목록에서는 기호를 빼면 이름이 같은 노트가 맨 앞에 옵니다.
- 「＋ 이 이름으로 만들기」는 그 이름을 제목으로 새 개념노트를 만듭니다.
- 「링크를 이 노트로」는 이 이름을 가리키는 라이브러리 개념노트의 링크를 그 노트로 바꿉니다. `[[이름]]`은 `[[새 제목|이름]]`이 되어 보이는 글은 그대로이고, 별칭과 `#절`도 지킵니다. 머리말 `related`의 이름도 새 제목이 됩니다.
- 앱은 확인 창 없이 바로 바꾸고, 알림의 「되돌리기」로 원래 글로 돌립니다. 그 사이 또 바뀐 노트는 건너뜁니다.
- 주소는 `#/library/t/<이름>`입니다. 프로젝트에서는 개념노트 탭이 그 이름으로 열립니다.
### 목적
- 링크한 개념노트가 없으면 링크를 눌러도 갈 곳이 없고, 같은 개념이 다른 이름으로 흩어집니다.
### 의도
- 없는 이름도 화면 하나로 다루어, 그 자리에서 만들거나 이미 있는 노트로 잇습니다.
### 종결 조건
- 사용자는 아직 없는 노트 화면을 실제 연구에 쓴다.
- 사용자는 노트 없는 링크를 이미 있는 비슷한 노트로 바꾸고, 보이는 글이 그대로인 것을 본다.
- 사용자는 바꾼 링크를 「되돌리기」로 원래대로 돌린다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 노트 없는 링크를 손으로 고치는 편이 낫다고 판단할 때.
### 지킬 것
- 이 화면은 잠긴 노트와 프로젝트 노트를 고치지 않습니다. 노트를 옮기거나 프로젝트 노트의 제목을 바꿀 때는 앱이 프로젝트 노트의 링크도 고칩니다(「노트 옮기기」 절, 12/28).
- 확인한 노트는 본문이 바뀌므로 다시 확인할 것이 됩니다.
- 화면을 연 뒤 다른 곳에서 바뀐 노트가 있으면 아무것도 바꾸지 않습니다.
### 결정
- **링크한 개념노트가 없으면 「아직 없는 노트」 화면을 연다: 이름 · 가리키는 곳 · 만들기 · 비슷한 노트와 「링크를 이 노트로」.** (2026-11-30)
  - 출처: #821
- **링크 이름을 견줄 때 기호와 그리스 문자를 지우지 않는다. 기호를 뺀 이름은 비슷한 노트의 순서에만 쓴다.** (2026-12-11)
  - 출처: 명세 54 · A, #1184

<!-- en -->
- When the user clicks a [[name]] in the body and no concept note has that name, a screen for that name opens. Clicking a name under "Links without a note" in Info does the same.
- The screen shows a "Not written yet" tag, where this name is linked from (n concept notes · m project notes), "＋ Create with this name", and up to five notes whose name or alias is similar (name · subject · first sentence of the body).
- A link's name and a note's name are compared ignoring only case, accents and word separators (space, `_`, the dash family). Other symbols and Greek letters count, so `σ-algebra` is a different name from `algebra`, and `C*-algebra` from `C-algebra`. In the similar notes, a note whose name matches once symbols are dropped comes first.
- "＋ Create with this name" makes a new concept note with that name as its title.
- "Link to this note" points the library concept notes that link to this name at that note. `[[name]]` becomes `[[new title|name]]`, so the shown text stays, and aliases and `#section` are kept. The name in the front matter's `related` becomes the new title too.
- The app changes them at once without a confirmation, and "Undo" in the notice restores the old text. It skips notes that changed again in the meantime.
- The address is `#/library/t/<name>`. In a project, the concept note tab opens with that name.
### Purpose
- When a linked concept note does not exist, the link leads nowhere, and the same concept spreads under different names.
### Intent
- Handle a missing name on one screen too, so the user makes the note there or links to a note that already exists.
### Done when
- The user actually uses the "Not written yet" screen in the user's research.
- The user points a link without a note at a similar note that already exists, and sees that the shown text stays.
- The user undoes the changed links with "Undo".
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to fix links without a note by hand.
### Keep
- This screen does not change locked notes or project notes. When a note moves or a project note gets a new title, the app also fixes the links in project notes (see "Moving notes", 12/28).
- A reviewed note needs review again, because its body changes.
- If a note changed elsewhere after the screen opened, nothing is changed.
### Decisions
- **A linked concept note that does not exist opens the "Not written yet" screen: name, where it is linked from, create, similar notes and "Link to this note".** (2026-11-30)
  - Source: #821
- **Link names are compared without dropping symbols or Greek letters. The name with symbols dropped is used only to order similar notes.** (2026-12-11)
  - Source: spec 54 · A, #1184
