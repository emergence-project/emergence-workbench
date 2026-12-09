# AGENTS.md

이 앱(Emergence Workbench)은 연구자와 AI 에이전트가 같은 저장소에서 함께 연구하며, 사람이 검증한 지식과 근거만 쌓아 새로운 발견으로 이어 가는 작업대다.

## 작업 원칙

1. Goal-Driven Execution
   - 사용자가 방법을 말하면, 그 방법으로 이루려는 목적을 먼저 확인한다.
   - 목표가 모호해 결과가 크게 달라지면, 목표를 제안하고 사용자와 정한다.
   - 확인할 수 있는 목표를 정하고, 확인한 결과를 보이며 끝낸다.
2. Think from First Principles · Simplicity
   - 사용자가 말한 방법은 후보 하나다.
   - 결과를 크게 바꾸는 선택이면, 만들기 전에 그 목적에 널리 쓰는 방식(이름 있는 설계 방식 · 표준 · 연구)을 찾는다. 찾은 방식은 이름과 출처를 대고 사용자 방법과 견주어 제안한다.
   - 사용자 방법이 낫거나 같으면 그렇다고 밝히고 그 방법을 따른다.
   - 좋은 방법이 여럿이면 가장 단순한 것을 고른다(Occam's Razor).
   - 주장에는 근거를 붙이고, 확인하지 못한 것은 그렇다고 밝힌다.
3. Think Before Action · Act Surgically
   - 고치기 전에 무엇을 왜 고칠지 밝힌다.
   - 요청한 곳만 고치고, 추가적인 문제를 찾으면 알린다.
4. Single Source of Truth
   - 모든 정보와 원칙의 정본은 한 곳에 두고, 다른 곳은 정본을 가리킨다.
   - 앱 소개(레일의 소개 화면, `apps/web/src/about/`)는 12/9 모양으로 고정해 두었다. 지금은 고치지 않고, 구현과 다르면 알린다.
   - 앱 안 에이전트의 지침(원칙 · 스킬)은 고정 사본 `app-guide/`다. 앱 소개 › 원칙은 그 파일을 보인다. 저장소 맨 위의 `AGENTS.md` · `.agents/`는 로컬 개발 지침이라 따르지 않는다.
5. Write Concisely
   - 두괄식으로 쓴다(Bottom Line Up Front).
   - 한 문장에 한 생각만 쓴다(One Idea per Sentence).
   - 용어를 통일한다(One Word, One Meaning).
   - 주어와 목적어를 밝힌 능동문으로 쓴다(Active Voice).

## 지킬 것

- 일을 시작하기 전에 저장소 맨 위의 `STATUS.md`(지금 상황과 할 일)를 읽는다.

## 앱을 개발할 때

이 저장소를 고치기 전에 `app-guide/rules/`의 기본 원칙(`working.md`) · 개발 원칙(`development.md`) · 관리 방침(`management.md`)을 읽고 따른다. 일에 맞는 스킬은 `app-guide/skills/`에 있다.
