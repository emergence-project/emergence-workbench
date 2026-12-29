---
id: subjects
card: feature
tier: core
status: done
definition: layout/library
component: 분류
title: { ko: 분류, en: Subjects }
goal:
  ko: 사용자는 개념노트 · 논문 · 그림에 같은 분류 나무의 분류를 붙여, 한 분류 아래의 개념노트 · 논문 · 그림을 함께 본다.
  en: The user gives concept notes, papers and figures subjects from one subject tree, and sees the concept notes, papers and figures under one subject together.
summary:
  ko: 분류는 공유 라이브러리의 `subjects.yaml` 나무(3단계까지)이고, 개념노트 · 그림 · 논문은 분류 ID를 1–3개 적습니다. 분류를 바꿔도 노트 본문은 그대로입니다.
  en: Subjects are the tree in the shared library's `subjects.yaml` (up to three levels), and concept notes, figures and papers write 1 to 3 subject IDs. Changing subjects leaves the note body unchanged.
code:
  - apps/server/src/subjects.ts
  - apps/server/src/libraryGuides.ts
  - apps/server/src/routes/subjects.ts
  - apps/web/src/SubjectPicker.tsx
  - apps/web/src/knowledgeSubjects.ts
  - apps/web/src/api/subjects.ts
  - apps/web/src/FieldTags.tsx
  - apps/web/src/fields.ts
---
<!-- ko -->
- 분류는 공유 라이브러리의 `subjects.yaml` 나무이고, 3단계까지입니다.
- 개념노트 · 그림 · 논문은 머리말이나 목록에 `subjects:` ID를 1–3개 적습니다.
- 지식의 분류 나무에서 분류를 고르면 분류 정보(이름 수정 · 하위 분류 추가 · 개념노트 수 · 하위 분류)와, 그 분류의 논문 수 · 그림 수가 보입니다.
- 빈 라이브러리의 첫 분류는 [라이브러리 주 대화의 인터뷰](#/about/agents/conversation-list)가 카드로 제안합니다(12/29, 명세 171).
  - 카드는 분류의 이름을 단계대로 보입니다. 「수정」은 이름만 고칩니다. 분류를 더하거나 빼려면 「의견 쓰기」로 말합니다.
  - 「승인」을 눌러야 `subjects.yaml`이 생깁니다. 이미 있는 `subjects.yaml`은 카드로 바꾸지 않습니다.
### 목적
- 지식 · 논문 · 그림이 따로 분류되면, 한 주제의 개념노트와 논문과 그림을 함께 찾기 어렵습니다.
### 의도
- 세 라이브러리가 분류 나무 하나를 함께 쓰고, 항목마다 분류를 몇 개만 붙입니다.
### 종결 조건
- 사용자는 분류를 실제 연구에 쓴다.
- 사용자는 한 분류를 골라 그 분류의 개념노트 · 논문 · 그림 수를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 분류 없이 찾기만으로 충분하다고 판단할 때.
### 지킬 것
- 분류를 바꿔도 노트 본문 바이트는 그대로입니다.
- 분류 나무는 3단계까지이고, 항목마다 분류는 1–3개입니다.
- 지식 · 논문 · 그림은 분류 나무 하나를 함께 씁니다.
### 결정
- **첫 판(0.1.0)부터 분류를 공유 라이브러리의 `subjects.yaml` 나무로 둔다.** (2026-10-08)

<!-- en -->
- Subjects are the tree in the shared library's `subjects.yaml`, up to three levels.
- Concept notes, figures and papers write 1 to 3 `subjects:` IDs in their front matter or list.
- When the user chooses a subject in the Knowledge subject tree, its info (rename, add child subject, concept note count, child subjects) and the counts of papers and figures in it show.
- In an empty library, the [interview in the library main conversation](#/about/agents/conversation-list) proposes the first subjects on a card (12/29, spec 171).
  - The card shows subject names by level. "Edit" changes names only. To add or remove subjects, the user says so with "Write a comment".
  - `subjects.yaml` is made only when the user presses "Approve". A card never changes a `subjects.yaml` that already exists.
### Purpose
- When knowledge, papers and figures are classified apart, it is hard to find the concept notes, papers and figures of one topic together.
### Intent
- The three libraries share one subject tree, and each item gets only a few subjects.
### Done when
- The user actually uses subjects in the user's research.
- The user chooses one subject and sees the counts of its concept notes, papers and figures.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that search alone is enough without subjects.
### Keep
- Changing subjects leaves the note body bytes unchanged.
- The subject tree has up to three levels, and each item has 1 to 3 subjects.
- Knowledge, papers and figures share one subject tree.
### Decisions
- **From the first release (0.1.0), subjects are the `subjects.yaml` tree in the shared library.** (2026-10-08)
