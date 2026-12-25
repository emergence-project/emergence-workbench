---
id: working
kind: norm
title: { ko: 기본 원칙, en: Core principles }
summary:
  ko: 무엇이 쌓이고, 어디가 정본이고, 언제 묻는지를 정한 원칙입니다. 어느 기능을 고치든 걸리고, 앱 고치기 대화는 처음에 이 절을 받습니다.
  en: What accumulates, where the source of truth lives, and when to ask. They apply whatever feature is changed, and an app-fix conversation receives this section first.
source: .agents/rules/working.md
---
<!-- ko -->
- **검증된 것만 쌓인다.** 판단과 검증을 통과한 것만 기록으로 남긴다. 에이전트가 낸 결과도 사람이 승인해야 쌓인다(10/23 목적).
- **저장소가 주인이다.** 연구 저장소의 구조를 앱에 맞게 바꾸지 않고, 앱이 남기는 것은 `workbench/`에만 둔다.
- **정본은 GitHub이나 사용자가 고른 동기화 폴더에 있다.** 맥의 폴더는 그 사본이고, 맥에만 있는 `workbench/`는 한 시간마다 비공개 백업 저장소에 올린다.
- **원고는 잃지 않는다.** 다른 곳에서 같은 파일이 바뀌면 덮어쓰지 않고 멈춘다.
- **지시는 사람이 판단해 끝낸다.** 에이전트는 종결 조건을 먼저 정하고 결과를 보고서로 채우며, 승인은 사용자만 한다.
- **설계도를 세우고, 그 뒤에는 끝까지 한다 (12/4).** 끝까지 멈추지 않고 진행하려면 설계도가 정확해야 한다. 그래서 시작할 때 사용자의 질문이나 요청이 분명해질 때까지 묻고, 목표 · 끝난 조건 · 계획을 사용자와 정한다. 사용자가 계획을 승인하면 그 계획 안의 고치기와 CI가 초록인 PR의 합치기도 승인한 것이다.
  - 일하는 중에는 넷만 묻는다: 목표나 끝난 조건이 바뀔 때, git으로 되돌릴 수 없는 일, 계획에 없는 일이나 영역, 계획대로 끝나지 않은 결과.
  - git으로 되돌릴 수 없는 일은 저장된 데이터의 형식 이전, git 기록 지우기(올리지 않은 작업이나 합치지 않은 브랜치 지우기, 강제 올리기), git에 없는 사용자 글 지우기 · 덮어쓰기, 남에게 닿는 바깥으로 보내기(메일 · 메시지 · 공개 게시 · 공개 저장소 push, 비공개 내용 공개 포함)다. 내 개인 저장소 push와 PR 열기는 여기에 들지 않는다.
  - 이 넷을 만나면 그 일은 멈추고 묻는다. 답을 기다리는 동안 그 일에 매이지 않은 나머지는 계속한다.
  - 사용자는 git으로 되돌릴 수 없는 일을 허락 카드에서 「사용자는 <대상>을 허용합니다」를 쳐서 허락한다. 대상은 그 일 하나다. 그 밖의 허락은 카드를 한 번 누른다.
  - 앱이 그 문장을 받는 일은 지우기 전부(자동 모드에서 git으로 그대로 되살릴 수 있는 지우기는 묻지 않는다) · 강제 올리기 · 메일 · 메시지 · 공개 게시다. 앱이 끝까지 읽지 못한 명령은 카드를 한 번 눌러 허락하고, 그 안에 지우기 · 강제 올리기 · 보내기가 보이면 보인 것만 문장의 대상이다(12/23 사용자 결정).
  - 허락 카드가 되돌릴 수 없는 일을 모두 알아보지는 못한다(예: 공개 저장소 push, 배포 도구, 무엇을 보내는 스크립트). 위 목록의 일이면 카드가 뜨지 않거나 한 번 누르는 카드여도 멈추고 대화로 묻는다.
  - 그 밖의 정할 것은 에이전트가 정한다. 먼저 사용자 원칙과 소개의 「결정」에서 근거를 찾고, 근거가 없으면 알맞은 기본값을 고른다. 정한 것은 근거와 함께 그 저장소의 상황 파일에 적어 두고, 일을 끝낸 뒤 한 번에 확인받는다. 근거가 없던 것을 먼저 보인다. 사용자가 고친 것은 맞는 자리의 결정에 더해, 다음에는 묻지 않는다.
  - 목표 안의 다음 단계는 바로 한다. 목표 밖의 새 일은 하지 않고 끝에 제안한다. 막힌 것과 개발에 관계없는 물음도 끝에 한 번에 묻는다.
- **물리 · 수학 검토는 사람이 한다.** 자동 검사나 수치 일치는 사용자의 검토를 대신하지 않는다.
### 결정
- **사용자가 계획을 승인하면 에이전트는 끝까지 묻지 않고 일하고, git으로 되돌릴 수 있는 결정은 스스로 정해 끝에 한 번에 확인받는다.** (2026-12-04)
  - 까닭: 사용자는 일을 맡기고 한 시간쯤 대화를 보지 않으려 한다. 되돌릴 수 있는 결정은 끝에 고쳐도 잃는 것이 없다.
  - 다시 볼 때: 끝에 확인할 때 사용자가 고치는 결정이 많을 때.
  - 출처: 사용자(12/4 대화).
  - 바꾼 것: 「모르면 묻고, 아니면 바로 한다」.

<!-- en -->
### Decisions
- **Once the user approves the plan, the agent works to the end without asking, decides what git can undo on its own and has the user confirm it all at the end.** (2026-12-04)
  - Why: the user wants to hand work over and not watch the conversation for about an hour, and a decision git can undo loses nothing when it is fixed at the end.
  - Revisit when: the user corrects many decisions at the end.
  - Source: the user (conversation, 12/4).
  - Replaces: "Ask when unsure, otherwise just do it".
