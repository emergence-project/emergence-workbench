---
id: paper-recommend
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 추천 논문, en: Recommended papers }
goal:
  ko: 사용자는 최근에 읽거나 추가한 논문과 가까운 새 논문을 고른 분야 안에서 추천받는다.
  en: The user gets new papers recommended that are close to the papers they recently read or added, within the fields they choose.
summary:
  ko: 「추천 논문」은 사용자가 최근에 열거나 추가한 논문과 가까운 새 논문을 보입니다. Semantic Scholar가 고르고, 분류 나무가 있으면 사용자가 기준이 될 분류를 고릅니다.
  en: '"Recommended papers" shows new papers that are close to the papers the user recently opened or added. Semantic Scholar selects them, and with a subject tree the user chooses the subjects to base them on.'
code:
  - apps/server/src/paperRecommend.ts
  - apps/web/src/LibraryHome.tsx
  - apps/web/src/LibraryWidgets.tsx
---
<!-- ko -->
- 「추천 논문」은 사용자가 최근에 열거나 추가한 논문과 가까운 새 논문을 보입니다. Semantic Scholar가 추천 논문을 고릅니다.
- 앱은 사용자의 논문마다 따로 묻고, 가장 가까운 것부터 보입니다.
- 분류 나무가 있으면 사용자는 추천의 기준이 될 분류를 고릅니다. 앱은 그 분류의 사용자 논문을 기준으로 추천합니다.
- 분류 칩 옆에는 프로젝트 칩도 있습니다(12/14). 프로젝트를 고르면 그 프로젝트에 묶인 논문(논문의 「관련 프로젝트」)을 기준으로 추천합니다. 분류 나무가 없어도 프로젝트가 있으면 칩이 보입니다. 고른 것은 `recommend.yaml`의 `interests:`에 `project:<id>`로 적힙니다. 프로젝트 칩은 묶인 논문 가운데 arXiv 번호나 DOI가 있는 것이 있는 프로젝트만, 그런 논문이 많은 순으로 보입니다. 칩은 처음 6개와 고른 칩만 보이고, 나머지는 「n개 더」로 폅니다.
- 홈에도 같은 위젯을 더할 수 있습니다. 홈에서는 넣지 않고, 줄의 논문 아이콘이 논문 첫 화면으로 갑니다([홈 위젯](#/about/home/home-widgets)).
- 추천 논문을 받지 못하면 앱은 그 까닭을 보입니다.
- 추천 논문은 라이브러리에 있는 논문을 보이지 않습니다.
### 목적
- 새로 나온 논문 가운데 사용자의 연구와 가까운 것을 직접 찾기 어렵습니다.
### 의도
- 사용자가 실제로 읽고 추가한 논문을 기준으로, 고른 분야 안에서 가까운 새 논문을 앱이 먼저 보입니다.
### 종결 조건
- 사용자는 추천 논문을 실제 연구에 쓴다.
- 사용자는 분류를 골라 그 분야의 추천만 본다.
- 사용자는 추천된 논문을 읽어 본 뒤 라이브러리에 추가한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 추천 논문이 연구와 무관하다고 판단할 때.
### 지킬 것
- 추천은 라이브러리에 이미 있는 논문을 보이지 않습니다.
- 추천을 받지 못하면 빈칸이 아니라 까닭을 보입니다.
### 결정
- **사용자의 논문마다 따로 물어 가장 가까운 것부터 보인다.** (2026-11-19)
  - 까닭: 무관한 논문이 추천됐다.
  - 출처: #475
- **라이브러리 분류에서 관심 분야를 골라 그 분야의 사용자 논문을 기준으로 추천한다.** (2026-11-20)
  - 출처: #492
- **관심 분야 칩 옆에 프로젝트 칩을 두고, 그 프로젝트에 묶인 논문을 기준으로 추천한다.** (2026-12-14)
  - 까닭: 사용자 코멘트(12/13 23:18) 「사용자 프로젝트와 관련된 주제로 탐색해서 제안」, 시안 2-A.
  - 다시 볼 때: 프로젝트 칩의 추천이 프로젝트와 무관하다고 판단할 때.
  - 출처: #1298

<!-- en -->
- "Recommended papers" shows new papers that are close to the papers the user recently opened or added. Semantic Scholar selects them.
- The app asks for each of the user's papers separately and shows the closest first.
- If there is a subject tree, the user chooses the subjects for the recommendations. The app bases them on the user's papers in those subjects.
- Project chips sit beside the subject chips (12/14). Choosing a project bases the recommendations on the papers linked to it (the paper's related projects). The chips show even without a subject tree when there are projects. The choice is written to `interests:` in `recommend.yaml` as `project:<id>`. Project chips show only for projects with a linked paper that has an arXiv number or DOI, most such papers first. The first 6 chips and the chosen ones show; "n more" expands the rest.
- The same widget can be added to Home. Home does not add papers: the row's papers icon opens the papers home ([Home widgets](#/about/home/home-widgets)).
- If no recommendations arrive, the app shows the reason.
- Recommended papers do not show papers that are in the library.
### Purpose
- It is hard for the user to find on their own the new papers that are close to their research.
### Intent
- Based on the papers the user actually read and added, the app shows close new papers first, within the fields they choose.
### Done when
- The user actually uses recommended papers in their research.
- The user chooses a subject and sees only the recommendations in that field.
- The user reads a recommended paper and adds it to the library.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that the recommended papers are not related to their research.
### Keep
- Recommendations do not show papers that are already in the library.
- When no recommendations arrive, the app shows the reason, not an empty space.
### Decisions
- **The app asks for each of the user's papers separately and shows the closest first.** (2026-11-19)
  - Why: unrelated papers were recommended.
  - Source: #475
- **The user chooses fields from the library subjects, and recommendations are based on the user's papers in those fields.** (2026-11-20)
  - Source: #492
- **Project chips sit beside the subject chips, and recommendations are based on the papers linked to the project.** (2026-12-14)
  - Why: user comment (12/13 23:18) "explore and suggest topics related to my projects", mockup option 2-A.
  - Revisit when: the user finds project-chip recommendations unrelated to the project.
  - Source: #1298
