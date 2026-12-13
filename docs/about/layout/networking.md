---
id: networking
card: definition
tier: core
title: { ko: 네트워크, en: Network }
summary:
  ko: 연구에서 만나는 사람과 그들의 논문을 모읍니다. 원고의 저자 정보도 여기서 옵니다.
  en: Collects the people the user meets in research and their papers. Manuscript author details come from here too.
---
<!-- ko -->
- 사람 목록과 내 저자 정보는 이 컴퓨터의 앱 설정 `config.yaml`(`people` · `authors`)에 있고, 개인 저장소를 거쳐 더 늦게 고친 컴퓨터를 따릅니다. 형식은 `docs/repo-format.md` §11입니다.
### 목적
- 연구에서 만나는 사람과 그들의 논문을 한곳에 모읍니다.
### 의도
- 누구와 무엇을 했고 누구의 새 논문이 나왔는지를 연구의 맥락(참고 문헌 · 기록 · 원고 저자)에서 봅니다.
### 구성요소
- **사람** — 이름 · 소속 · 연락처 · 분야. 레일 › 네트워킹에서 봅니다.
- **사람 페이지** — 한 사람의 정보, 그 사람의 논문, 함께한 프로젝트. 사람을 누르면 열립니다.
- **내 저자 정보** — 원고에 들어가는 사용자의 이름 · 소속. 네트워킹 › 나에서 봅니다.
### 지킬 것
- 사람 목록과 내 저자 정보는 모든 컴퓨터가 함께 씁니다. 한 맥에서 고친 것이 다른 컴퓨터에도 같게 보입니다.
- 내 저자 정보는 본체입니다. 사람 목록과 새 논문은 기본 확장으로 정했지만, 아직 끌 수 없습니다.
### 결정
- **사람 목록을 모든 컴퓨터가 함께 쓴다.** (2026-11-20)
  - 까닭: 맥마다 따로 더한 사람이 다른 컴퓨터에서 보이지 않았다.
  - 출처: #519
- **사람 목록과 새 논문은 기본 확장으로 지정됐지만, 사용자가 중요하게 보는 큰 틀이라 네트워크는 앱 구성에 남긴다(사용자 결정).** (2026-12-06)

<!-- en -->
- The list of people and the user's author details are in this computer's app settings, `config.yaml` (`people`, `authors`). Through the personal repository, the computer that edited last wins. Format: `docs/repo-format.md` §11.
### Purpose
- Collect the people the user meets in research and their papers in one place.
### Intent
- See who the user worked with on what, and whose new papers came out, in the context of their research (references, records, manuscript authors).
### Components
- **People** — name, affiliation, contact, fields. Seen in Rail › Networking.
- **Person page** — one person's details, their papers, and the projects the user shares with them. Opens when the user clicks a person.
- **Your author details** — the user's name and affiliation as they go into manuscripts. Seen in Networking › Me.
### Keep
- All the user's computers share the list of people and the user's author details. A change on one computer shows the same on the others.
- The user's author details are core. The list of people and new papers are set as default extensions, but the user cannot turn them off yet.
### Decisions
- **All computers share the list of people.** (2026-11-20)
  - Why: people added on one computer did not show on the other computers.
  - Source: #519
- **The list of people and new papers were set as default extensions, but Network stays in the app's structure because the user sees it as a main frame (the user's decision).** (2026-12-06)
