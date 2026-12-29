---
id: person-page
card: feature
tier: default
status: done
definition: layout/networking
component: 사람 페이지
title: { ko: 사람 페이지, en: Person page }
goal:
  ko: 사용자는 한 사람의 정보와 그 사람의 논문, 함께한 프로젝트를 한 페이지에서 본다.
  en: The user sees one person's details, that person's papers and the projects they share on one page.
summary:
  ko: 한 사람의 소속 · 연락처 · 분야와, 라이브러리와 프로젝트 참고 문헌에서 모은 그 사람의 논문, 공저자, 나오는 곳을 한 페이지에 보입니다.
  en: Shows one person's affiliation, contact and fields, their papers gathered from the library and project references, co-authors, and where they appear, on one page.
code:
  - apps/web/src/network/PersonPage.tsx
  - apps/web/src/network/PersonEditDialog.tsx
  - apps/web/src/network/MergePersonDialog.tsx
  - apps/web/src/network/ExcludedPapers.tsx
  - apps/server/src/routes/network.ts
  - apps/web/src/AffiliationFields.tsx
  - apps/web/src/affiliationSuggest.ts
---
<!-- ko -->
- 공유 라이브러리와 프로젝트 bib에서 그 사람이 저자인 논문을 모읍니다. 참고 문헌에 다르게 적힌 이름(다른 이름)으로도 찾습니다.
- 사람 수정 창은 주제 · 프로젝트 수정과 같은 창입니다. 소속을 적으면 다른 사람과 원고 저자에게 적은 소속을 제안합니다. 값은 「저장」을 눌러야 저장됩니다. 「취소」·「저장」과 저장하지 못한 까닭은 창을 내려도 맨 아래에 늘 보입니다.
- 주 연구 분야는 개념노트 분류에서 고르고, 첫째가 사람 카드에 보입니다.
- 공저자 가운데 네트워킹에 있는 사람이 함께 쓴 논문 수와 함께 보입니다.
- 사진은 작게 줄여 앱 설정 폴더에 둡니다.
- 이름은 사람마다 하나입니다. 이미 있는 이름으로 더하면 그 사람의 페이지를 열고, 이미 있는 이름으로 고치면 저장하지 않고 알립니다. 이름을 고치면 사진도 따라갑니다.
- 같은 연구자가 둘로 나뉘면 「프로필 합치기」로 하나로 합칩니다. 이메일 · Semantic Scholar 저자 · 성과 이니셜이 같은 프로필을 먼저 보이고, 한글 이름과 영문 이름은 검색해서 고릅니다. 대표 이름을 고르면 다른 이름은 「다른 이름」에 남고, 두 프로필의 논문 · 소속 · 이메일 · 분야를 모두 유지합니다.
- 동명이인의 논문은 「제외」로 그 사람의 논문 · 공저자 · 나오는 곳에서 빼고, 「제외한 논문」에서 복원합니다. 참고 문헌 파일은 바뀌지 않습니다.
- 「나오는 곳」은 프로젝트마다 그 참고 문헌에 있는 이 사람의 논문 수와, 이름이 들어간 기록을 보입니다.
### 목적
- 한 사람에 대해 아는 것(소속 · 논문 · 함께한 일)이 여러 곳에 흩어져 있습니다.
### 의도
- 사람 하나의 정보와, 그 사람과 닿은 연구를 한 페이지에 모읍니다.
### 종결 조건
- 사용자는 사람 페이지를 실제 연구에 쓴다.
- 사용자는 사람 페이지에서 그 사람의 논문과 함께한 프로젝트를 본다.
- 사용자는 소속과 분야를 수정 창에서 고쳐 저장한다.
### 범위 밖
- 2026-10-18 모든 저자를 첫 화면의 한 양식으로 고치지 않는다. 사람마다 수정 창에서 고친다(#172).
### 중단 조건
- 사용자가 사람 페이지 대신 논문 라이브러리의 저자 찾기로 충분하다고 판단할 때.
### 지킬 것
- 수정 창의 값은 「저장」을 눌러야 저장됩니다. 저장하지 않고 창을 닫으면 고치던 값은 앱을 새로 고치기 전까지 창에만 남고, 다시 열면 이어서 고칩니다.
- 수정 창은 한도를 넘는 값을 잘라 저장하지 않습니다. 저장을 거절하고 어느 칸이 얼마나 넘었는지 창에 보입니다.
- 사진은 그림 파일만 받습니다.
- 프로필을 합친 뒤에는 나누지 못합니다. 개수 제한 때문에 잃는 값이 있으면 합치지 않고 알립니다.
### 결정
- **중복 연구자와 잘못 분류된 논문은 「나」만이 아니라 모든 연구자에 쓰는 기능(프로필 합치기, 논문 제외 · 복원)으로 푼다.** (2026-12-27)
  - 까닭: 한 연구자가 둘로 나뉘는 일과 동명이인의 논문이 섞이는 일은 누구에게나 생긴다. 버린 안: 노트 저자 카드의 「나와 합치기」(나에게만 쓰인다).
  - 다시 볼 때: 사용자가 잘못 합친 프로필을 다시 나누려 할 때.
  - 출처: 피드백 12/27 08:32
- **사람 수정을 주제 수정과 같은 창으로 하고, 소속을 자동완성한다.** (2026-10-18)
  - 출처: #172
- **사람 페이지에 사진과 나오는 곳을 더한다.** (2026-10-19)
  - 출처: #188
- **주 연구 분야도 수정 창에서 고치고, 다른 입력란처럼 「저장」으로 저장한다.** (2026-11-29)

<!-- en -->
- Papers that the person authored are gathered from the shared library and project bibs. Other forms of the name used in references (other names) are searched too.
- The Edit person dialog is the same dialog as editing a topic or project. As the user types an affiliation, affiliations already given to other people and manuscript authors are suggested. Values are saved only when the user presses Save. Cancel, Save and the reason a save was refused always stay visible at the bottom.
- The main research field is picked from concept note subjects, and the first one shows on the person card.
- Co-authors who are in Networking show with the number of papers written together.
- A photo is shrunk and kept in the app settings folder.
- Each name belongs to one person. Adding a name that exists opens that person's page, and renaming someone to a name that exists is not saved and shows why. The photo follows a renamed person.
- When one researcher has two profiles, "Merge profiles" makes them one. Profiles with the same email, Semantic Scholar author, or surname and initial are listed first; a Korean name and an English name are found by searching. The user picks the main name, the other is kept under Other names, and the papers, affiliations, emails and fields of both are kept.
- "Exclude" takes a namesake's paper off that person's papers, co-authors and Appears in, and it can be restored under "Excluded papers". The reference files do not change.
- "Appears in" shows, for each project, the number of this person's papers in its references and the records that mention their name.
### Purpose
- What the user knows about one person (affiliation, papers, work together) is spread across many places.
### Intent
- Gather one person's details, and the research that touches them, on one page.
### Done when
- The user actually uses person pages in their research.
- The user sees a person's papers and the projects they share on their page.
- The user edits and saves an affiliation and fields in the edit dialog.
### Out of scope
- 2026-10-18 All authors are not edited in one form on the home screen. Each person is edited in the edit dialog (#172).
### Stop when
- The user decides that author search in the paper library is enough instead of person pages.
### Keep
- Values in the edit dialog are saved only when the user presses Save. When the user closes it without saving, the unsaved values stay only in the dialog until the app reloads, and opening it again continues the edit.
- The edit dialog never cuts a value to fit a limit. It refuses to save and shows which field is over the limit and by how much.
- A photo takes only image files.
- Merged profiles cannot be split again. If a limit would drop a value, the app does not merge and says why.
### Decisions
- **Duplicate researchers and misassigned papers are solved with features for every researcher (merge profiles, exclude and restore papers), not only for "Me".** (2026-12-27)
  - Why: any researcher can end up with two profiles or with a namesake's papers. Rejected: "Merge with me" on note author cards (works only for the user).
  - Revisit when: the user wants to split profiles that were merged by mistake.
  - Source: feedback 12/27 08:32
- **Editing a person uses the same dialog as editing a topic, with affiliation autocomplete.** (2026-10-18)
  - Source: #172
- **Person pages get a photo and Appears in.** (2026-10-19)
  - Source: #188
- **The main research field is also edited in the dialog and, like the other input boxes, saved with Save.** (2026-11-29)
