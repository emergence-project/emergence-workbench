---
id: author-details
card: feature
tier: core
status: done
definition: layout/networking
component: 내 저자 정보
title: { ko: 내 저자 정보, en: Your author details }
goal:
  ko: 사용자는 노트를 내보낼 때 고른 저자와 소속이 LaTeX 저자 줄로 들어간 원고를 받는다.
  en: When the user exports a note, they get a manuscript with the authors and affiliations they picked as LaTeX author lines.
summary:
  ko: 사용자의 이름 · 소속 · 이메일과 노트 저자를 한곳에서 고르고, 내보낼 때 앱이 LaTeX 저자 줄을 넣습니다. 구글에 연결하면 사용자 정보의 빈 칸을 채웁니다.
  en: The user picks their name, affiliation and email and the note authors in one place, and on export the app adds the LaTeX author lines. Connecting Google fills the empty fields of the user's details.
code:
  - apps/web/src/network/NoteAuthors.tsx
  - apps/web/src/network/Authors.tsx
  - apps/server/src/googleProfile.ts
  - apps/server/src/meSync.ts
---
<!-- ko -->
- 노트 저자는 내 페이지(「나」)에서 사람 카드로 고르고, 교신 저자를 표시합니다. 순서는 내보낼 때 정합니다.
- 내보낼 때 `\author` · `\email`(첫 이메일) · `\affiliation` 줄이 들어갑니다.
- 구글에 연결하면 구글 계정의 이름 · 이메일 · 사진으로 사용자를 저자에 더해, 네트워킹에 연구자로 들어옵니다. 이메일 · 이름 · 다른 이름이 같아 이미 있는 저자면 빈 칸만 채웁니다.
- 사용자의 정보는 `config.yaml`의 `authors`에 있고, 개인 저장소를 거쳐 더 늦게 고친 컴퓨터를 따릅니다.
### 목적
- 원고마다 저자 · 소속 · 이메일을 손으로 적으면 틀리고 서로 어긋납니다.
### 의도
- 사용자의 정보와 공저자를 한곳에서 고르고, 내보낼 때 앱이 LaTeX 저자 줄을 만듭니다.
### 종결 조건
- 사용자는 내 저자 정보를 실제 원고에 쓴다.
- 사용자가 노트를 내보내면 고른 저자와 소속이 들어간다.
- 사용자가 한 맥에서 고친 소속이 다른 컴퓨터에서도 같다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 원고의 저자 줄을 손으로 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 내 저자 정보는 본체입니다. 사람 목록이나 새 논문을 꺼도 남습니다.
- 구글 정보는 빈 칸만 채웁니다. 적어 둔 값을 덮어쓰지 않습니다.
### 결정
- **구글 로그인으로 사용자의 이름 · 이메일 · 사진을 채우고 네트워킹에 연구자로 등록한다.** (2026-10-22)
  - 출처: #242

<!-- en -->
- Note authors are picked as person cards on My page ("Me"), and the user marks the corresponding author. The order is set at export.
- On export, `\author`, `\email` (first email) and `\affiliation` lines are added.
- When the user connects Google, their Google name, email and photo add them as an author, so they appear in Networking as a researcher. If the user is already an author (same email, name or other name), only empty fields are filled.
- The user's details are in `authors` in `config.yaml`. Through the personal repository, the computer that edited last wins.
### Purpose
- Typing authors, affiliations and emails by hand in each manuscript leads to mistakes and mismatches.
### Intent
- Pick the user's details and co-authors in one place, and let the app make the LaTeX author lines on export.
### Done when
- The user actually uses their author details in manuscripts.
- When the user exports a note, the authors and affiliations they picked are in it.
- An affiliation the user changed on one computer is the same on their other Macs.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to write manuscript author lines by hand.
### Keep
- The user's author details are core. They stay when the list of people or new papers is turned off.
- Google details fill only empty fields. They do not overwrite values the user wrote.
### Decisions
- **Signing in with Google fills the user's name, email and photo and adds them to Networking as a researcher.** (2026-10-22)
  - Source: #242
