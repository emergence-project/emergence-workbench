---
id: people
card: feature
tier: default
status: done
definition: layout/networking
component: 사람
title: { ko: 사람 목록, en: List of people }
goal:
  ko: 사용자는 연구에서 만나는 사람을 모든 컴퓨터에서 같은 한 목록으로 모으고 찾는다.
  en: The user collects and finds the people they meet in research in one list that is the same on all their computers.
summary:
  ko: 연구에서 만나는 사람을 앱 전체의 한 목록에 모읍니다. 즐겨찾기 먼저 가나다 순이고, 참고 문헌에 자주 나오는 사람을 추천합니다.
  en: Collects the people the user meets in research in one list for the whole app. Favorites come first, then alphabetical order, and people who often appear in the user's references are suggested.
code:
  - apps/web/src/NetworkPage.tsx
  - apps/web/src/network/people.tsx
  - apps/web/src/network/NetworkSide.tsx
  - apps/web/src/network/PersonCard.tsx
  - apps/web/src/network/Suggestions.tsx
  - apps/server/src/routes/network.ts
  - apps/server/src/meSync.ts
  - apps/web/src/api/network.ts
  - packages/core/src/people.ts
  - packages/core/src/profileLimits.ts
---
<!-- ko -->
- 사람 목록은 즐겨찾기(★)를 먼저, 그다음 가나다 순으로 놓습니다. 「모두 · 기관별 · 분야별」로 묶을 수 있고, 처음은 묶지 않습니다.
- 노트 참고 문헌에 두 편 이상 나오는 사람을 여섯 명까지 추천합니다. 같은 사람인지는 성과 이름 첫 글자로 봅니다. 추천은 더하거나, 이 추천에서만 뺍니다.
- 사람 목록은 개인 저장소로 맞출 때마다 더 늦게 고친 컴퓨터의 목록을 따릅니다. 이 기능 전에 맥마다 따로 더한 사람은 처음 맞출 때 합칩니다.
### 목적
- 연구에서 만나는 사람이 노트 · 원고 · 대화에 흩어져 있어, 누가 누구인지 다시 찾기 어렵습니다.
### 의도
- 사람을 앱 전체의 한 목록에 두고, 참고 문헌에 자주 나오는 사람은 앱이 먼저 추천합니다.
### 종결 조건
- 사용자는 사람 목록을 실제 연구에 쓴다.
- 사용자는 한 맥에서 더한 사람을 다른 컴퓨터에서 그대로 본다.
- 사용자는 참고 문헌에서 추천된 사람을 한 번에 더한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 사람을 앱 밖(연락처 · Zotero 등)에서 관리하는 편이 낫다고 판단할 때.
### 지킬 것
- 성별을 짐작하는 아이콘은 쓰지 않습니다.
- 사람은 100명까지 더합니다. 더 더하면 저장하지 않고 까닭을 알립니다.
- 추천에서 뺀 사람은 그 추천에서만 빠집니다. 사람 목록과 참고 문헌은 그대로입니다.
### 결정
- **사람 목록은 즐겨찾기 먼저, 그다음 가나다 순으로 놓는다.** (2026-10-04)
- **사람 목록을 모든 컴퓨터가 함께 쓴다.** (2026-11-20)
  - 출처: #519

<!-- en -->
- The list puts favorites (★) first, then alphabetical order. The user can group it "All · By institution · By field"; it starts with no groups.
- People who appear in two or more papers in the user's notes' references are suggested, up to six. Whether two entries are the same person is judged by surname and first initial. The user adds a suggestion, or remove it from these suggestions only.
- Each sync through the personal repository follows the list of the computer that changed it last. People added separately on each Mac before this are merged at the first sync.
### Purpose
- The people the user meets in research are spread across notes, manuscripts and conversations, so it is hard to find again who is who.
### Intent
- Keep people in one list for the whole app, and let the app suggest people who often appear in the user's references.
### Done when
- The user actually uses the list of people in their research.
- The user sees a person added on one computer on their other Macs.
- The user adds a suggested person from their references in one step.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to keep people outside the app (contacts, Zotero and so on).
### Keep
- Do not use icons that guess gender.
- The list takes up to 100 added people. Adding more is not saved, and the app says why.
- A person removed from the suggestions is removed only there. The list of people and the references do not change.
### Decisions
- **The list puts favorites first, then alphabetical order.** (2026-10-04)
- **All computers share the list of people.** (2026-11-20)
  - Source: #519
