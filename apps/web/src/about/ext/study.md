---
id: study
card: extension
tier: default
attaches: [layout/library]
title: { ko: 공부, en: Study }
summary:
  ko: 책 · 강의를 장마다 계획하고, 정리를 처음부터 라이브러리의 개념노트로 쌓는 확장입니다. 기본 확장으로 정했지만 아직 끌 수 없습니다.
  en: An extension that plans books and lectures chapter by chapter and builds notes as library concept notes from the start. It is set as a default extension, but the user cannot turn it off yet.
code:
  - apps/web/src/Study.tsx
  - apps/server/src/study.ts
  - packages/core/src/study.ts
---
<!-- ko -->
- 책 · 강의 하나는 라이브러리의 `study/<id>.yaml` 한 파일이고, 계획과 진도만 적습니다. 정리한 지식은 본체의 개념노트로 쌓습니다.
### 목적
- 연구 밖에서 배우는 책 · 강의를 계획하고, 배운 것을 연구가 다시 쓰는 지식으로 쌓습니다.
### 끄면 달라지는 것
- 아직 끌 수 없습니다. 공부는 플러그인으로 떼지 않아 설정 › 기능에 줄이 없습니다(12/7 코드로 확인).
- 끄면 무엇이 빠지는지는 확인하지 못함(아직 정하지 않았습니다). 옮기는 차례는 단체방 · 토론 다음입니다([본체와 확장](#/about/building/core-and-extensions)).
### 지킬 것
- 공부의 파일에는 계획과 진도만 적습니다. 정리는 따로 쌓지 않고 개념노트로 쌓습니다.
### 결정
- **공부를 기본 확장으로 정한다.** (2026-11-28)
  - 출처: #782

<!-- en -->
- One book or lecture is one file `study/<id>.yaml` in the library, holding only the plan and progress. The knowledge the user sums up goes into the core's concept notes.
### Purpose
- Plan the books and lectures the user learns from outside research, and keep what they learn as knowledge their research uses again.
### When off
- The user cannot turn it off yet. Study is not split off as a plugin, so it has no row in Settings › Features (checked in the code on 12/7).
- What goes away when it is off is not decided yet; not checked. It moves after group room and debate ([Core and extensions](#/about/building/core-and-extensions)).
### Keep
- Study files hold only the plan and progress. Notes are not kept apart; they go into concept notes.
### Decisions
- **Study is set as a default extension.** (2026-11-28)
  - Source: #782
