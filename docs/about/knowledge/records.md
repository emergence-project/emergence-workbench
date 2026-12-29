---
id: records
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 개념노트의 기록, en: Records on concept notes }
goal:
  ko: 사용자는 개념노트의 글에 하이라이트 · 메모 · 질문을 달고, 질문의 답을 에이전트 대화에서 받는다.
  en: The user attaches highlights, memos and questions to the text of a concept note, and gets the answers to questions from an agent conversation.
summary:
  ko: 개념노트의 기록은 프로젝트 노트의 기록과 같습니다. 질문은 그 기록의 에이전트 대화로 가고, 기록은 라이브러리의 `workbench/comments/`에 남습니다.
  en: Records on a concept note work like records on a project note. Questions go to the agent conversation of that record, and records are kept in the library's `workbench/comments/`.
code:
  - apps/web/src/ConceptRecords.tsx
  - apps/web/src/conceptRecordPlace.ts
  - apps/web/src/Comments.tsx
  - apps/server/src/comments.ts
  - apps/server/src/conceptMemoMigrate.ts
  - packages/core/src/concept-memo.ts
  - packages/core/src/comment-target.ts
---
<!-- ko -->
- 오른쪽 사이드바의 「기록」은 프로젝트 노트의 기록과 같습니다.
- 본문에서 글을 고르면 하이라이트하거나 기록을 답니다. 오른쪽 사이드바가 닫혀 있으면 기록을 달 때 저절로 열립니다.
- 기록 카드는 붙은 절 이름을 보이고, 누르면 본문의 그 자리로 갑니다. 하이라이트를 누르면 그 기록이 골라집니다.
- 질문은 프로젝트 노트처럼 그 기록의 에이전트 대화로 갑니다. 기록에는 결론만 적히고, 「대화 보기 ›」가 오른쪽 사이드바의 「에이전트」 탭에서 그 대화를 엽니다. 프로젝트에서 연 개념노트에서는 에이전트 화면에서 엽니다.
- 프로젝트에서 연 개념노트의 「에이전트」 탭에는 그 프로젝트의 대화가 나옵니다(12/26). 이 대화는 개념노트를 읽기만 합니다. 고치는 일은 라이브러리의 대화에 맡깁니다.
- 대화는 레일 › 에이전트의 「지식」 묶음에도 모입니다. 에이전트가 고친 곳은 수정 검토를 거칩니다.
- 기록은 라이브러리의 `workbench/comments/concept-<id>.md`에 남고, 연구 저장소의 기록처럼 저절로 올라갑니다.
### 목적
- 개념노트를 읽다 생긴 질문과 고칠 곳을 본문에 섞으면, 본문이 연구와 무관한 개념 내용이라는 규칙이 깨집니다.
### 의도
- 질문과 고칠 곳은 본문 밖의 기록에 두고, 답은 프로젝트 노트처럼 에이전트 대화가 합니다.
### 종결 조건
- 사용자는 개념노트의 기록을 실제 연구에 쓴다.
- 사용자는 개념노트의 글을 골라 질문하고 그 답을 기록에서 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트의 질문을 프로젝트 노트에서만 하는 편이 낫다고 판단할 때.
### 지킬 것
- 개념노트의 기록은 프로젝트 노트의 기록과 같은 모양과 같은 동작입니다.
- 에이전트가 고친 곳은 수정 검토를 거칩니다.
### 결정
- **프로젝트에서 연 개념노트 옆에는 그 프로젝트의 대화를 둔다. 전에는 지식 라이브러리의 대화로 바뀌었다.** (2026-12-26)
  - 까닭: 프로젝트의 일을 하다 개념노트를 열면 하던 대화가 사라졌다.
  - 다시 볼 때: 사용자가 프로젝트에서 연 개념노트를 그 자리에서 고치게 하려는 일이 잦을 때.
  - 출처: 사용자 승인 「추천대로 진행」 (그림 8)
- **개념노트 기록을 프로젝트 기록과 같은 모양으로 맞춘다.** (2026-10-18)
  - 출처: #169
- **개념노트에서 기록을 달면 닫힌 오른쪽 사이드바가 열린다.** (2026-11-06)
  - 출처: #377
- **개념노트의 질문 · 지시도 에이전트 대화로 보내고, 오른쪽 사이드바에 「에이전트」 탭을 둔다.** (2026-11-08)
  - 출처: #382
- **지시는 에이전트 입력란에서만 보내고, 기록에는 메모 · 할 일 · 질문만 남긴다.** (2026-11-21)
  - 출처: #627

<!-- en -->
- "Records" in the right sidebar works like the records of a project note.
- Select text in the body to highlight it or attach a record. A closed right sidebar opens when the user attaches a record.
- A record card shows the section it is attached to; click it to go to that place in the body. Click a highlight to select its record.
- Questions go to the agent conversation of that record, as for project notes. The record gets only the conclusion, and "View conversation ›" opens the conversation in the "Agent" tab of the right sidebar. From a concept note opened in a project it opens on the agent screen.
- The "Agent" tab beside a concept note opened in a project shows the conversations of that project (12/26). They only read concept notes. Changes are handed to a conversation of the library.
- The conversations also gather under "Knowledge" in Rail › Agent. Changes made by an agent go through edit review.
- Records are kept in the library's `workbench/comments/concept-<id>.md` and are pushed on their own, like the records of a research repository.
### Purpose
- When questions and corrections from reading go into the body, the rule that the body holds only concept content breaks.
### Intent
- Keep questions and corrections in records outside the body, and let an agent conversation answer, as for project notes.
### Done when
- The user actually uses records on concept notes in the user's research.
- The user selects text in a concept note, asks a question, and sees the answer in the records.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to ask about concept notes only from project notes.
### Keep
- Records on concept notes have the same look and the same behavior as records on project notes.
- Changes made by an agent go through edit review.
### Decisions
- **Beside a concept note opened in a project, keep the conversations of that project. Before, the panel switched to those of the knowledge library.** (2026-12-26)
  - Why: opening a concept note during project work made the current conversation disappear.
  - Revisit when: the user often wants a concept note changed right where it was opened in a project.
  - Source: user approval of the mockup (picture 8)
- **Concept note records take the same form as project records.** (2026-10-18)
  - Source: #169
- **Attaching a record in a concept note opens a closed right sidebar.** (2026-11-06)
  - Source: #377
- **Questions and instructions on concept notes also go to agent conversations, with an "Agent" tab in the right sidebar.** (2026-11-08)
  - Source: #382
- **Instructions are sent only from the agent input box; records keep only memos, to-dos and questions.** (2026-11-21)
  - Source: #627
