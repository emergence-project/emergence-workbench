---
id: new-papers
card: feature
tier: default
status: done
definition: layout/networking
component: 사람 페이지
title: { ko: 새 논문, en: New papers }
goal:
  ko: 사용자는 함께 연구하는 사람의 새 논문을 사람 페이지에서 보고 라이브러리에 더한다.
  en: The user sees new papers by the people they work with on their person pages and adds them to their library.
summary:
  ko: 사람마다 최근 90일 논문을 하루에 한 번 찾아, 처음 보는 논문에 점을 답니다. 라이브러리에 바로 더하거나, 동명이인의 논문은 제외합니다.
  en: Looks up each person's papers from the last 90 days once a day and marks the ones the user has not seen. The user adds one to the library right away, or excludes a namesake's paper.
code:
  - apps/web/src/network/NewPapers.tsx
  - apps/server/src/peoplePapers.ts
---
<!-- ko -->
- 최근 90일 논문을 하루에 한 번 찾습니다. Semantic Scholar 저자를 골라 두면 그 저자 ID로 찾고(동명이인이 섞이지 않음), 아니면 arXiv에서 이름과 다른 이름으로 찾습니다.
- 처음 보는 논문에는 점이 붙고, 그 사람의 사이드바 줄에 새 논문 수가 보입니다.
- 「논문 라이브러리에 추가」로 바로 더하고, 같은 이름의 다른 사람 논문은 「제외」로 목록에서 뺍니다. 제외한 논문은 아래에 접혀 있고 「복원」으로 되돌립니다.
### 목적
- 함께 연구하는 사람의 새 논문을 놓치기 쉽습니다.
### 의도
- 사람마다 새 논문을 앱이 찾아 알리고, 맞지 않는 것은 사용자가 한 번에 치웁니다.
### 종결 조건
- 사용자는 새 논문을 실제 연구에 쓴다.
- 사용자는 사람 페이지에서 새 논문을 보고 라이브러리에 더한다.
- 사용자가 「제외」한 논문은 복원하기 전에는 새 논문 목록에 다시 보이지 않는다.
### 범위 밖
- 공동 연구자들의 새 논문을 한 화면에 모아 보는 것은 아직 하지 않습니다(나중).
### 중단 조건
- 찾은 새 논문이 대부분 맞지 않아 사용자가 숨기기만 할 때.
### 지킬 것
- 하루에 한 번만 찾습니다.
- Semantic Scholar 저자를 골라 두었으면 이름으로 찾지 않습니다.
### 결정
- **사람 페이지에 새 논문을 더한다. Semantic Scholar 저자 ID가 있으면 그것으로, 없으면 arXiv 이름 찾기로 한다.** (2026-10-19)
  - 출처: #188

<!-- en -->
- Papers from the last 90 days are looked up once a day. If the user picked a Semantic Scholar author, that author ID is used (no namesakes mixed in); otherwise arXiv is searched by the name and other names.
- Papers the user has not seen get a dot, and the person's row in the sidebar shows the count of new papers.
- "Add to paper library" adds one right away, and "Exclude" takes a namesake's paper off the list. Excluded papers are folded below, and "Restore" brings one back.
### Purpose
- It is easy to miss new papers by the people the user works with.
### Intent
- The app finds and shows each person's new papers, and the user clears the wrong ones in one step.
### Done when
- The user actually uses new papers in their research.
- The user sees new papers on a person page and add them to the library.
- A paper the user excluded does not show in the new papers again until they restore it.
### Out of scope
- Collecting the user's collaborators' new papers on one screen is not done yet (later).
### Stop when
- Most new papers found are wrong and the user only hides them.
### Keep
- Look up only once a day.
- When a Semantic Scholar author is picked, do not search by name.
### Decisions
- **Person pages get new papers: by Semantic Scholar author ID when there is one, otherwise by arXiv name search.** (2026-10-19)
  - Source: #188
