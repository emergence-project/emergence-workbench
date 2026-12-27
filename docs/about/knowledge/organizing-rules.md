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
  ko: 정의는 한 곳에만 씁니다. 개념 하나에 노트 하나이고, 출처를 적습니다. 언어와 절 이름은 라이브러리의 README가 정합니다.
  en: A definition is written in one place only. There is one note per concept, and each note names its sources. The library's README sets the language and the section names.
code:
  - apps/web/src/conceptCommands.ts
  - apps/server/src/conceptNotes.ts
  - apps/server/src/agentRules.ts
  - packages/core/src/concept-template.ts
---
<!-- ko -->
- 정의는 한 곳에만 씁니다. 한 연구에서만 쓰면 그 연구의 노트에, 두 연구 이상이 쓰면 개념노트에 둡니다. 개념 하나에 노트 하나이고, 다른 이름은 별칭입니다.
- 출처를 적습니다. 정의와 성질을 어디서 가져왔는지 `references.bib`의 키나 링크로 적습니다.
- 제목 · 본문의 언어와 절 이름은 라이브러리의 `README.md`가 정합니다. 앱의 기본 규칙은 정하지 않습니다(12/26, 명세 136). 제 규칙이 있는 라이브러리는 그 규칙을 그대로 씁니다.
- 「/」 명령의 「개념노트 틀」은 `## Definition` · `## Properties`(성질마다 바로 아래 `**Proof.** … ∎`) · `## Examples`의 틀을 넣습니다. `## Remarks`는 쓸 때만 「/」 명령의 「참고」로 넣습니다. 새 개념노트도 같은 틀 하나로 시작합니다. 틀은 시작할 때의 모양이고, 꼭 지킬 규칙은 아닙니다. 읽기 화면은 증명을 접어 보입니다.
- 앱에 든 공유 라이브러리 틀의 `README.md`에는 앞의 두 규칙이 `## concepts/` 절로 들어 있습니다. 에이전트는 라이브러리 `README.md`의 그 절을 개념노트 규칙으로 읽고, `README.md`나 그 절이 없으면 앱에 든 틀의 절을 대신 읽습니다.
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

<!-- en -->
- A definition is written in one place only. If only one research project uses it, it goes in that project's notes; if two or more use it, it goes in a concept note. There is one note per concept; other names are aliases.
- Name the sources. Say where a definition or property comes from with a key of `references.bib` or a link.
- The library's `README.md` sets the language of titles and bodies and the section names. The app's default rules set none (12/26, spec 136). A library with its own rules keeps them.
- The "Concept note template" command under "/" inserts a template with `## Definition`, `## Properties` (each property followed by its `**Proof.** … ∎`) and `## Examples`. `## Remarks` is added only when needed, with the "Remarks" command under "/". A new concept note starts from the same single template. The template is a starting shape, not a rule. The reading view shows proofs folded.
- The `README.md` of the shared library template bundled with the app holds the first two rules as a `## concepts/` section. Agents read that section of the library's `README.md` as the concept note rules, and read the bundled template's section instead when the `README.md` or the section is missing.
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
