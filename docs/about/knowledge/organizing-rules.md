---
id: organizing-rules
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 개념노트 정리 규칙, en: Rules for concept notes }
goal:
  ko: 사용자는 한 개념의 정의를 한 개념노트에서만 찾고, 모든 개념노트를 같은 틀로 읽는다.
  en: The user finds the definition of a concept in one concept note only, and reads every concept note in the same template.
summary:
  ko: 정의는 한 곳에만 씁니다. 개념 하나에 노트 하나이고, 출처를 적습니다. 언어와 절은 라이브러리의 README가 정합니다.
  en: A definition is written in one place only. There is one note per concept, and each note names its sources. The library's README sets the language and the sections.
code:
  - apps/web/src/conceptCommands.ts
  - apps/web/src/ScopePick.tsx
  - apps/server/src/conceptNotes.ts
  - apps/server/src/agentRules.ts
  - packages/core/src/concept-template.ts
---
<!-- ko -->
- 정의는 한 곳에만 씁니다. 개념 하나에 노트 하나이고, 다른 이름은 별칭입니다.
- 배운 것을 둘 자리는 셋입니다. 아래를 차례로 물어 처음 맞는 자리에 둡니다.
  1. **일반지식** — 이 프로젝트만의 가정 · 기호 · 자료를 빼도 맞고, 문헌의 출처나 다 적힌 증명이 있으면 개념노트에 둡니다. 쓰는 프로젝트의 수는 보지 않습니다. 수치 결과 하나는 근거가 아닙니다.
  2. **프로젝트 공통지식** — 정해진 조건에서만 맞고 다른 프로젝트도 지금 실제로 쓰면 개념노트에 둡니다. 맞는 조건을 본문 맨 앞에 적습니다. 프로젝트의 이름은 본문에 적지 않습니다.
  3. **프로젝트** — 둘 다 아니거나 모르면 그 프로젝트의 노트에 둡니다. 「쓸 것 같다」는 쓰는 것이 아닙니다.
- 프로젝트 공통지식은 정보 패널의 「지식 종류」에서 표시합니다. 표시가 없으면 일반지식입니다. 표시를 바꿔도 「확인함」은 풀리지 않습니다. 에이전트는 표시를 제안만 하고, 사용자가 받아야 적힙니다.
- 출처를 적습니다. 정의와 성질을 어디서 가져왔는지 `references.bib`의 키나 링크로 적습니다.
- 제목 · 본문의 언어와 절은 라이브러리의 `README.md`가 정합니다. 앱의 기본 규칙은 언어를 정하지 않고(12/26, 명세 136), 절의 기본 구조만 둡니다(12/30, 명세 171). 제 규칙이 있는 라이브러리는 그 규칙을 그대로 씁니다.
- 「/」 명령의 「개념노트 틀」은 요약 자리와 `## Definition` · `## Examples` · `## Applications`를 넣습니다. 새 개념노트도 같은 틀 하나로 시작합니다. 공부 노트만 빈 노트로 시작합니다. 요약은 이름 바로 아래에 제목 없이 한두 문장으로 적습니다. 빈 요약 자리에는 편집할 때 흐린 안내가 보입니다. 틀은 시작할 때의 모양이고, 꼭 지킬 규칙은 아닙니다.
- 성격에 따라 더할 절은 앱에 든 공유 라이브러리 틀의 `README.md`에 적혀 있습니다. 대상은 `## Properties`, 법칙과 정리는 `## Conditions` · `## Derivation`, 방법은 `## Steps` · `## When to use` · `## Pitfalls`, 양은 `## Units and typical values` · `## Measurement`입니다. 절은 Definition과 Examples 사이에 넣습니다. 성질은 「/」 명령의 「성질」로, 증명은 성질 바로 아래 「증명」(`**Proof.** … ∎`)으로 넣습니다. 읽기 화면은 증명을 접어 보입니다.
- 앱에 든 공유 라이브러리 틀의 `README.md`에는 앞의 세 규칙(한 곳에만 · 둘 자리 · 출처)과 노트의 구조가 `## concepts/` 절로 들어 있습니다. 에이전트는 라이브러리 `README.md`의 그 절을 개념노트 규칙으로 읽고, `README.md`나 그 절이 없으면 앱에 든 틀의 절을 대신 읽습니다.
### 목적
- 같은 정의가 여러 노트에 흩어지면 하나를 고칠 때 다른 것이 낡습니다.
### 의도
- 개념노트는 어느 연구에서 읽어도 같은 뜻이고 같은 틀입니다. 연구에 딸린 것은 본문 밖에 둡니다.
### 종결 조건
- 사용자는 이 규칙대로 쓴 개념노트를 실제 연구에 쓴다.
- 사용자는 「개념노트 틀」로 새 개념노트를 시작한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트마다 다른 틀이 낫다고 판단할 때.
### 지킬 것
- 규칙의 정본은 공유 라이브러리의 `README.md`입니다.
- 정의는 한 곳에만 씁니다. 다른 이름은 새 노트가 아니라 별칭입니다.
### 결정
- **개념노트 틀을 한 곳에 두고, 앱에 든 라이브러리 틀의 `README.md`에 `## concepts/` 절을 넣는다. 에이전트에게는 README 전체 대신 그 절을 준다.** (2026-12-11)
  - 출처: 명세 55, #1186
- **앱의 기본 개념노트 규칙은 「정의는 한 곳에만」과 「출처를 적는다」만 둔다. 언어와 절 이름은 라이브러리가 정한다.** (2026-12-25)
  - 까닭: 영어 본문과 절 이름은 모든 라이브러리에 맞는 규칙이 아니다.
  - 다시 볼 때: 규칙이 적은 라이브러리에서 개념노트의 모양이 제각각이라 읽기 어려울 때.
  - 출처: 12/25 사용자 「추천대로 승인」 (명세 136)
- **배운 것을 둘 자리를 일반지식 · 프로젝트 공통지식 · 프로젝트의 셋으로 정한다. 쓰는 연구의 수만 보던 기준을 바꾼다.** (2026-12-29)
  - 까닭: 수만 보면 한 연구가 처음 쓴 일반 정의가 그 연구에 갇히고, 두 연구가 쓰는 특수한 결과가 일반지식과 섞인다.
  - 다시 볼 때: 사용자가 에이전트가 제안한 자리를 셋에 하나보다 많이 바꿀 때.
  - 출처: 12/29 사용자 「라이브러리에 둘 지식을 두개로 나눌까?? 일반지식과 프로젝트 공통지식??」 (명세 165)
- **개념노트는 요약, Definition, Examples, Applications를 공통으로 두고, 성격에 따라 더할 절은 절차로 적는다. 성격마다 틀 파일을 만들지 않는다.** (2026-12-30)
  - 까닭: 정의와 설명은 어느 개념에나 있고, 성질이나 차례는 일부 개념에만 있다. 절차로 적으면 에이전트가 노트마다 맞는 절을 고른다.
  - 다시 볼 때: 사용자가 에이전트가 고른 절을 자주 바꿀 때.
  - 출처: 12/30 사용자 「그래, 이 구조로 하자.」 (명세 171)

<!-- en -->
- A definition is written in one place only. There is one note per concept; other names are aliases.
- What was learned goes in one of three places. Ask these in order and use the first that fits.
  1. **General knowledge** — it still holds without this project's own assumptions, symbols and data, and it has a source in the literature or a full written proof: a concept note. The number of projects that use it does not matter. One numerical result is not enough.
  2. **Shared project knowledge** — it holds only under stated conditions, and another project actually uses it now: a concept note. State the conditions at the very start of the body. Do not write project names in the body.
  3. **The project** — neither, or not sure: that project's notes. "Will probably use it" does not count as use.
- Mark shared project knowledge under Knowledge type in the Info panel. A note without the mark is general knowledge. Changing the mark keeps "Checked". An agent only proposes the mark; it is written when the user accepts it.
- Name the sources. Say where a definition or property comes from with a key of `references.bib` or a link.
- The library's `README.md` sets the language of titles and bodies and the sections. The app's default rules set no language (12/26, spec 136), only a basic structure of sections (12/30, spec 171). A library with its own rules keeps them.
- The "Concept note template" command under "/" inserts a place for the summary, `## Definition`, `## Examples` and `## Applications`. A new concept note starts from the same single template. Only a study note starts empty. The summary goes right under the name, without a heading, in one or two sentences. While you edit, a faint hint marks an empty place for the summary. The template is a starting shape, not a rule.
- The `README.md` of the shared library template bundled with the app says which sections to add for each kind of concept: `## Properties` for an object; `## Conditions` and `## Derivation` for a law or theorem; `## Steps`, `## When to use` and `## Pitfalls` for a method; `## Units and typical values` and `## Measurement` for a quantity. They go between Definition and Examples. The "Properties" command under "/" adds properties, and "Proof" adds a proof (`**Proof.** … ∎`) right below one. The reading view shows proofs folded.
- The `README.md` of the shared library template bundled with the app holds the first three rules (one place, where it goes, sources) and the structure of a note as a `## concepts/` section. Agents read that section of the library's `README.md` as the concept note rules, and read the bundled template's section instead when the `README.md` or the section is missing.
### Purpose
- When the same definition is spread across several notes, an edit to one leaves the others out of date.
### Intent
- A concept note has the same meaning and the same template in every research project. What belongs to one project stays outside the body.
### Done when
- The user actually uses concept notes written by these rules in the user's research.
- The user starts a new concept note with the "Concept note template".
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that a different template for each concept note is better.
### Keep
- The source of truth for these rules is the shared library's `README.md`.
- Write a definition in one place only. Another name is an alias, not a new note.
### Decisions
- **The concept note template lives in one place, and the bundled library template's `README.md` gets a `## concepts/` section. Agents get that section instead of the whole README.** (2026-12-11)
  - Source: spec 55, #1186
- **The app's default concept note rules keep only "write a definition in one place" and "name the sources". The library sets the language and the section names.** (2026-12-25)
  - Why: an English body and fixed section names do not fit every library.
  - Revisit when: concept notes in a library with few rules differ so much that they are hard to read.
  - Source: the user, 12/25, "approved as recommended" (spec 136)
- **What was learned goes in one of three places: general knowledge, shared project knowledge, or the project. This replaces the rule that only counted the projects using it.** (2026-12-29)
  - Why: counting alone keeps a general definition inside the first project that used it, and mixes a special result that two projects use with general knowledge.
  - Revisit when: the user changes more than one in three of the places an agent proposes.
  - Source: the user, 12/29, "shall we split the library's knowledge into general knowledge and shared project knowledge?" (spec 165)
- **Every concept note has a summary, Definition, Examples and Applications. Sections for a kind of concept are written as a procedure, not as a template file for each kind.** (2026-12-30)
  - Why: every concept has a definition and an explanation, but only some have properties or steps. With a procedure, an agent picks the sections that fit each note.
  - Revisit when: the user often changes the sections an agent picked.
  - Source: the user, 12/30, "yes, let's use this structure" (spec 171)
