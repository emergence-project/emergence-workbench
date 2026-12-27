---
id: check
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 라이브러리 점검, en: Library check }
goal:
  ko: 사용자는 지식 · 논문 · 작업물 라이브러리에서 자기가 볼 것을 첫 화면의 점검에서 찾아 처리한다.
  en: The user finds what they must look at in the Knowledge, Papers and Outputs libraries in the check on their home screens, and handles it.
summary:
  ko: 지식 · 논문 · 작업물 첫 화면의 점검은 앱이 모은 볼 것입니다. 지식은 연구가 쓰는 노트 가운데 확인 전 · 확인 뒤 바뀐 노트와 에이전트 초안, 논문은 PDF 폴더 정하기와 답이 온 질문, 그림은 그림으로 못 바꾼 tikz를 셉니다. 같은 수가 레일과 알림 종에도 있습니다.
  en: The check on the Knowledge, Papers and Outputs homes is what the app gathered for the user to look at. Knowledge counts notes the user's research uses that are not reviewed or changed since review, and agent drafts; Papers counts choosing a PDF folder and answered questions; Outputs counts tikz that could not become a figure. The rail and the notice bell show the same counts.
code:
  - apps/web/src/KnowledgeHome.tsx
  - apps/web/src/LibraryHome.tsx
  - apps/web/src/LibraryWidgets.tsx
  - apps/web/src/LibraryRailCounts.tsx
  - apps/server/src/conceptBrief.ts
  - apps/server/src/conceptGaps.ts
  - apps/server/src/conceptTitles.ts
  - apps/server/src/mcpLibraryReads.ts
  - apps/server/src/papers.ts
  - apps/server/src/figures.ts
  - apps/web/src/libraryLayouts.ts
  - apps/web/src/knowledgeRecent.ts
---
<!-- ko -->
- 지식 · 논문 · 작업물 첫 화면에는 **점검**(사용자가 볼 것)과 **통계**가 있습니다. 통계의 줄을 누르면 그 항목들의 목록이 열립니다.
- 지식의 점검은 연구가 쓰는 노트(프로젝트 노트 · 원고가 링크한 개념노트와 그 전제 한 단계) 가운데 확인 전 · 확인 뒤 변경사항인 노트와, 에이전트가 쓴 초안입니다.
- 지식의 점검에는 「읽지 않은 파일」 줄도 있습니다. `concepts/` 안의 `.md` 가운데 파일 이름이 규칙(영문 · 숫자로 시작하고 영문 · 숫자 · `.` `_` `-`만 씀)에 맞지 않아 개념노트로 읽지 않은 파일을 셉니다. 누르면 그 자리에서 파일 이름과 규칙을 펼칩니다. 앱은 이름을 바꾸지 않습니다.
- 지식의 점검에는 「영어가 아닌 제목」 줄도 있습니다. 제목에 한글처럼 영어 제목에 쓰지 않는 글자가 있는 개념노트를 셉니다. 로마자만 쓰는 다른 언어의 제목은 가려내지 못합니다. 누르면 그 노트들의 목록이 열립니다. 앱은 막거나 제목을 바꾸지 않습니다. 라이브러리 README의 `## concepts/` 절이 제목을 영어로 정했을 때만(예: 「제목은 영어로 씁니다」) 셉니다. 앱의 기본 규칙은 제목의 언어를 정하지 않습니다(12/26, 명세 136).
- 에이전트가 개념노트를 고쳤거나 사용자가 쓴 문단에 제안을 남겼으면, 지식의 점검에 「수정 검토」 줄이 그 수(승인 · 거절을 기다리는 제안. 이미 노트에 쓴 고침도 하나씩 셈, 12/27)와 함께 보입니다. 누르면 지식의 수정 검토가 열립니다.
- 논문의 점검은 PDF 폴더 정하기와 답이 온 질문입니다. 논문의 통계는 분류 없음 · PDF 없음 · arXiv로 받을 수 있음 · 프로젝트에 안 묶임 · 논문 · 책입니다.
- 작업물 라이브러리의 점검은 그림으로 못 바꾼 tikz입니다.
- 레일의 지식 버튼은 답을 기다리는 기록과 점검할 개념노트를, 작업물 버튼은 그림으로 못 바꾼 tikz를 주황 수로 셉니다. 알림 종의 답할 것에도 같은 수가 한 줄씩 있습니다([알림 종과 배너](#/about/f-common/notices)). 「읽지 않은 파일」 · 「같은 이름」 · 「영어가 아닌 제목」은 레일과 알림 종에서 세지 않습니다.
- 에이전트는 MCP 도구 `library_check`로 라이브러리 전체의 상태를 한 번에 읽습니다: 빈 노트 · 출처 없는 노트 · 끊긴 링크 · 들어오는 링크 없는 노트 · 노트로 읽지 못한 파일 이름 · `subjects.yaml`에 없는 분류 · 영어가 아닌 제목의 수와 목록. 빈 노트 · 출처 없음 · 끊긴 링크 · 파일 이름 · 영어가 아닌 제목은 첫 화면과 같은 판정입니다. 이 도구는 읽기만 하고, 사용자가 볼 점검 수를 바꾸지 않습니다.
### 목적
- 라이브러리가 커지면 확인하지 않은 정의, 에이전트 초안, 그림으로 바뀌지 않은 그림이 어디 있는지 보이지 않습니다.
### 의도
- 앱이 볼 것을 모아 첫 화면에 두고, 사용자는 그것만 처리합니다. 지식의 점검은 연구가 실제로 쓰는 노트로 좁힙니다.
### 종결 조건
- 사용자는 라이브러리 점검을 실제 연구에 쓴다.
- 사용자는 에이전트가 쓴 초안을 지식의 점검에서 찾아 확인한다.
- 사용자는 첫 화면 · 레일 · 알림 종에서 같은 점검 수를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 점검 대신 목록의 필터만으로 충분하다고 판단할 때.
### 지킬 것
- 지식의 점검은 연구가 쓰는 노트와 에이전트 초안만 셉니다. 라이브러리의 모든 개념노트를 세지 않습니다. 「읽지 않은 파일」 · 「같은 이름」 · 「영어가 아닌 제목」만은 라이브러리 전체에서 찾습니다.
- 레일과 알림 종은 첫 화면의 점검과 같은 수를 셉니다. 「읽지 않은 파일」 · 「같은 이름」 · 「영어가 아닌 제목」만은 첫 화면에서만 셉니다.
### 결정
- **라이브러리 점검을 알림 종의 답할 것에 넣는다.** (2026-11-23)
  - 출처: #633
- **레일의 지식 · 그림 버튼에도 점검 수를 단다.** (2026-11-27)
  - 까닭: 알림 종에는 있는데 레일에는 없었다.
  - 출처: #750
- **지식의 점검에 「수정 검토」 줄과 그 수를 둔다.** (2026-12-01)
- **논문 첫 화면의 점검을 PDF 폴더 정하기 · 답이 온 질문으로, 통계를 분류 없음 · PDF 없음 · arXiv로 받을 수 있음 · 프로젝트에 안 묶임 · 논문 · 책으로 둔다.** (2026-12-06)
- **이름 규칙에 맞지 않아 읽지 않은 개념노트 파일을 지식의 점검에 「읽지 않은 파일」로 보인다. 레일과 알림 종에서는 세지 않는다.** (2026-12-11)
  - 출처: 명세 54 · B, #1185
- **제목이 영어가 아닌 개념노트를 지식의 점검과 `library_check`에서 알리기만 한다. 막거나 이름을 바꾸지 않는다.** (2026-12-25)
  - 까닭: 개념노트 규칙은 제목을 영어로 두지만, 규칙과 다른 제목이 있는지 볼 곳이 없었다.
  - 다시 볼 때: 라이브러리 README가 정한 제목의 언어를 앱이 잘못 읽을 때.
  - 출처: 명세 83에서 남은 일

<!-- en -->
- The Knowledge, Papers and Outputs homes have a **Check** (what the user must look at) and **Stats**. A click on a stats row opens the list of those items.
- The Knowledge check lists notes the user's research uses (concept notes linked from project notes or manuscripts, plus one level of their prerequisites) that are not reviewed yet or changed since review, and drafts written by an agent.
- The Knowledge check also has an "Unread files" row. It counts `.md` files in `concepts/` that are not read as concept notes because their names break the rule (start with a letter or digit, use only letters, digits, `.`, `_` and `-`). A click expands the file names and the rule in place. The app does not rename them.
- The Knowledge check also has a "Titles not in English" row. It counts concept notes whose title has letters that English titles do not use, such as Hangul. It cannot tell a title in another language that uses only Latin letters. A click opens the list of those notes. The app does not block or rename them. The row counts only when the `## concepts/` section of the library README sets English for titles. The app's default rules set no language for titles (12/26, spec 136).
- When an agent has edited concept notes or left suggestions on paragraphs the user wrote, the Knowledge check shows an "Edits to review" row with their count (suggestions that wait for Approve or Reject; each change already written into a note counts as one too, 12/27). A click opens the Knowledge edit review.
- The Papers check is Choose a PDF folder and Answered questions. The Papers stats are No subject, No PDF, Available on arXiv, Not linked to a project, Papers and Books.
- The Outputs check is tikz that could not become a figure.
- On the rail, the Knowledge button counts records that wait for the user's answer and concept notes to check, and the Outputs button counts tikz that could not become a figure, in orange. To answer in the notice bell has the same counts, one line each ([Notice bell and banners](#/about/f-common/notices)). "Unread files", "Same names" and "Titles not in English" are not counted on the rail or in the notice bell.
- An agent reads the state of the whole library in one call with the MCP tool `library_check`: counts and lists of empty notes, notes without a source, broken links, notes with no incoming link, file names that cannot be read as notes, subjects that are not in `subjects.yaml`, and titles that are not in English. Empty, no source, broken links, file names and titles use the same rules as the home screen. The tool only reads and does not change the check counts the user sees.
### Purpose
- When a library grows, the user cannot see where the unreviewed definitions, the agent drafts and the tikz that did not become figures are.
### Intent
- The app gathers what to look at on the home screen, and the user handles only that. The Knowledge check is narrowed to the notes the user's research actually uses.
### Done when
- The user actually uses the library check in the user's research.
- The user finds drafts written by an agent in the Knowledge check and reviews them.
- The user sees the same check counts on the home screen, the rail and the notice bell.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that the filters of the lists are enough without a check.
### Keep
- The Knowledge check counts only notes the user's research uses and agent drafts. It does not count every concept note in the library. Only "Unread files", "Same names" and "Titles not in English" look at the whole library.
- The rail and the notice bell count the same as the check on the home screen. Only "Unread files", "Same names" and "Titles not in English" are counted on the home screen alone.
### Decisions
- **Library checks join To answer in the notice bell.** (2026-11-23)
  - Source: #633
- **The Knowledge and Figures buttons on the rail get check counts too.** (2026-11-27)
  - Why: the bell had them but the rail did not.
  - Source: #750
- **The Knowledge check gets an "Edits to review" row with its count.** (2026-12-01)
- **The Papers home check is Choose a PDF folder and Answered questions, and its stats are No subject, No PDF, Available on arXiv, Not linked to a project, Papers and Books.** (2026-12-06)
- **Concept note files that are not read because their names break the rule show in the Knowledge check as "Unread files". The rail and the notice bell do not count them.** (2026-12-11)
  - Source: spec 54 · B, #1185
- **The Knowledge check and `library_check` only report concept notes whose titles are not in English. They do not block or rename them.** (2026-12-25)
  - Why: the concept note rules keep titles in English, but nothing showed which titles differ from the rule.
  - Revisit when: the app misreads the title language that a library README sets.
  - Source: left over from spec 83
