---
id: where-they-live
card: feature
tier: core
status: active
definition: layout/library
component: 지식
title: { ko: 개념노트를 앱에 두기, en: Keeping concept notes in the app }
goal:
  ko: 사용자는 개념노트를 Obsidian이 아니라 앱에서 쓰고, 앱의 라이브러리를 개념노트의 정본으로 쓴다.
  en: The user writes concept notes in the app, not in Obsidian, and uses the app's library as the source of truth for concept notes.
summary:
  ko: 개념노트는 공유 라이브러리의 `concepts/`에 Markdown과 KaTeX로 있습니다. Obsidian Study의 개념노트 171개를 옮겨 왔고, 이제 앱이 정본입니다.
  en: Concept notes live in the shared library's `concepts/` as Markdown with KaTeX. The 171 concept notes from Obsidian Study were moved over, and the app is now the source of truth.
code:
  - apps/server/src/conceptNotes.ts
  - apps/server/src/conceptFiles.ts
  - apps/server/src/knowledge.ts
  - apps/server/src/library.ts
  - apps/server/src/latex.ts
  - apps/web/src/ConceptNotes.tsx
  - apps/web/src/RightSidebar.tsx
  - apps/server/src/projectConcepts.ts
  - apps/web/src/api/library.ts
  - apps/server/src/libraryNotes.ts
  - apps/server/src/routes/library.ts
  - apps/server/src/libraryStatus.ts
  - apps/server/src/libraryWatch.ts
  - apps/web/src/LibraryLink.tsx
---
<!-- ko -->
- 개념노트는 공유 라이브러리의 `concepts/`에 Markdown과 KaTeX(수식)로 있습니다. Obsidian Study의 개념노트 171개를 옮겨 왔고, 이제 앱이 정본입니다. Obsidian은 그대로 두고 더 고치지 않습니다.
- 라이브러리 맨 위의 라이브러리 지침(`README.md` · `AGENTS.md` · `CLAUDE.md` · `INTERFACES.md`)와 사용자가 [라이브러리 설정](#/about/settings/library-admin)에서 라이브러리 지침으로 정한 글은 개념노트가 아닙니다. 지식 목록과 지식 점검에 나오지 않습니다.
- 아직 옮기지 않은 Study 노트는 지식 사이드바에 읽기 전용으로 보입니다.
- 옛 형식 LaTeX 개념노트를 PDF로 볼 때는 설정의 LaTeX 서식 가운데 하나를 고릅니다. 앱은 고른 서식을 노트마다 기억합니다.
- 노트가 `[[링크]]`로 쓰는 개념노트는 그 노트의 정보 「본문에 쓴 개념노트」에 모입니다.
- 개념노트를 프로젝트 전체에 연결할 수도 있습니다(`research.yaml`의 `concepts`). 사용자는 개념노트의 「사용처」에서 연결하고 끊습니다. 대화에서 부탁하면 에이전트가 여러 개를 카드 없이 한 번에 연결합니다(12/28, 도구 `concept_link`). 라이브러리에 없는 개념노트가 섞여 있으면 하나도 연결하지 않습니다. 에이전트의 도구는 연결을 끊지 못합니다.
### 목적
- 개념노트가 Obsidian과 앱 두 곳에 있으면 어느 쪽이 맞는지 알 수 없습니다.
### 의도
- 개념노트를 앱의 라이브러리 한 곳에 두고, 노트와 에이전트가 같은 개념노트를 읽고 고칩니다.
### 종결 조건
- 사용자는 앱의 개념노트를 실제 연구에 쓴다.
- 사용자는 Obsidian을 열지 않고 개념노트를 찾고 고친다.
- 사용자는 남은 Study 노트(교과서 · 강의 장별 노트)를 앱으로 옮긴다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트를 앱 밖의 편집기에서 관리하는 편이 낫다고 판단할 때.
### 지킬 것
- 앱의 라이브러리가 개념노트의 정본입니다. Obsidian의 사본은 고치지 않습니다.
- 아직 옮기지 않은 Study 노트는 읽기 전용입니다.
### 결정
- **Obsidian Study를 한 번 옮기는 도구를 공개 앱에서 뺀다.** (2026-10-10)
  - 출처: #25
- **에이전트는 개념노트를 카드 없이 프로젝트에 연결하고, 사용자가 말한 것만 연결한다.** (2026-12-28)
  - 까닭: 연결은 노트에 링크를 더하는 수준의 일이고, 프로젝트 정보를 바꾸는 일이 아니다. 잘못 연결해도 「연결 끊기」로 되돌린다.
  - 다시 볼 때: 에이전트가 엉뚱한 개념노트를 연결하는 일이 되풀이될 때.
  - 출처: 사용자 피드백 12/28 21:39

<!-- en -->
- Concept notes live in the shared library's `concepts/` as Markdown with KaTeX (math). The 171 concept notes from Obsidian Study were moved over, and the app is now the source of truth. Obsidian is left as it is and is no longer edited.
- The library guidance at the top of the library (`README.md`, `AGENTS.md`, `CLAUDE.md`, `INTERFACES.md`), and files the user made library guidance in [Library settings](#/about/settings/library-admin), are not concept notes. They do not show in the Knowledge list or the knowledge check.
- Study notes that are not moved yet show read only in the Knowledge sidebar.
- To view an old-format LaTeX concept note as a PDF, choose one of the LaTeX templates in Settings. The app remembers the choice for each note.
- The concept notes that a note uses through `[[links]]` gather under "Concept notes used in the body" in the Info of that note.
- A concept note can also be linked to a whole project (`concepts` in `research.yaml`). The user links and unlinks it under "Used in" of the concept note. When the user asks in a conversation, the agent links several at once without a card (12/28, tool `concept_link`). If one of them is not in the library, none is linked. The agent's tool cannot unlink.
### Purpose
- When concept notes are in both Obsidian and the app, the user cannot tell which copy is correct.
### Intent
- Keep concept notes in one place, the app's library, so notes and agents read and edit the same concept notes.
### Done when
- The user actually uses the app's concept notes in the user's research.
- The user finds and edits concept notes without opening Obsidian.
- The user moves the remaining Study notes (chapter notes for textbooks and lectures) into the app.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to keep concept notes in an editor outside the app.
### Keep
- The app's library is the source of truth for concept notes. Do not edit the copy in Obsidian.
- Study notes that are not moved yet are read only.
### Decisions
- **The one-time Obsidian Study import tool leaves the public app.** (2026-10-10)
  - Source: #25
- **An agent links concept notes to a project without a card, and links only the ones the user named.** (2026-12-28)
  - Why: linking is like adding a link to a note, not changing the project info. A wrong link is undone with "Unlink".
  - Revisit when: agents repeatedly link the wrong concept notes.
  - Source: user feedback 12/28 21:39
