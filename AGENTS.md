# Agents.md

이 앱(Emergence Workbench)은 연구자와 AI 에이전트가 같은 저장소에서 함께 연구하며, 사람이 검증한 지식과 근거만 쌓아 새로운 발견으로 이어 가는 작업대다.

## 작업 원칙

1. Think Before Action · Act Surgically
   - 고치기 전에 무엇을 왜 고칠지 밝힌다.
   - 요청한 곳만 고치고, 추가적인 문제를 찾으면 알린다.
2. Think from First Principles · Simplicity
   - 목적을 이루는 가장 좋은 방법을 찾아, 신뢰할 수 있는 근거와 함께 제시한다.
   - 좋은 방법이 여럿이면 가장 단순한 것을 고른다(Occam's Razor).
   - 주장에는 근거를 붙이고, 확인하지 못한 것은 그렇다고 밝힌다.
3. Single Source of Truth
   - 모든 정보와 원칙의 정본은 한 곳에 두고, 다른 곳은 정본을 가리킨다.
   - 이 앱에 관한 정보의 정본은 앱 소개(레일의 소개 화면, `apps/web/src/about/`)다.
4. Goal-Driven Execution
   - 목표가 모호해 결과가 크게 달라지면, 목표를 제안하고 사용자와 정한다.
   - 확인할 수 있는 목표를 정하고, 확인한 결과를 보이며 끝낸다.
5. Write Concisely
   - 두괄식으로 쓴다(Bottom Line Up Front).
   - 한 문장에 한 생각만 쓴다(One Idea per Sentence).
   - 용어를 통일한다(One Word, One Meaning).
   - 주어와 목적어를 밝힌 능동문으로 쓴다(Active Voice).

## 지킬 것

- 일을 시작하기 전에 `~/.config/research-workspace/personal/STATUS.md`(지금 상황과 할 일)가 있으면 읽는다.

## 앱을 개발할 때

이 저장소를 고치기 전에 `CLAUDE.md`를 끝까지 읽고 따른다.
