---
id: working
kind: norm
title: { ko: 작업 원칙, en: Working principles }
summary:
  ko: 무엇이 쌓이고, 어디가 정본이고, 언제 묻는지를 정한 원칙입니다. 어느 기능을 고치든 걸리고, 앱 고치기 대화는 처음에 이 절을 받습니다.
  en: What accumulates, where the source of truth lives, and when to ask. They apply whatever feature is changed, and an app-fix conversation receives this section first.
guide: [outside, inside, use]
---
<!-- ko -->
- **검증된 것만 쌓인다.** 판단과 검증을 통과한 것만 기록으로 남습니다. 에이전트가 낸 결과도 사람이 승인해야 쌓입니다(10/23 목적).
- **저장소가 주인이다.** 연구 저장소의 구조를 앱에 맞게 바꾸지 않고, 앱이 남기는 것은 `workbench/`에만 둡니다.
- **정본은 GitHub에 있다.** 맥의 폴더는 그 사본이고, 맥에만 있는 `workbench/`는 한 시간마다 비공개 백업 저장소에 올립니다.
- **원고는 잃지 않는다.** 다른 곳에서 같은 파일이 바뀌면 덮어쓰지 않고 멈춥니다.
- **지시는 사람이 판단해 끝낸다.** 에이전트는 종결 조건을 먼저 정하고 결과를 보고서로 채우며, 승인은 사용자만 합니다.
- **설계도를 세우고, 그 뒤에는 끝까지 한다 (12/4).** 끝까지 멈추지 않고 진행하려면 설계도가 정확해야 합니다. 그래서 시작할 때 사용자의 질문이나 요청이 분명해질 때까지 묻고, 목표 · 끝난 조건 · 계획을 사용자와 정합니다. 사용자가 계획을 승인하면 그 계획 안의 고치기와 CI가 초록인 PR의 합치기도 승인한 것입니다.
  - 일하는 중에는 셋만 묻습니다: 목표나 끝난 조건이 바뀔 때, git으로 되돌릴 수 없는 일, 규칙이 사용자 승인을 요구하는 일(고위험 영역 합치기).
  - git으로 되돌릴 수 없는 일은 저장된 데이터의 형식 이전, git 기록 지우기(올리지 않은 작업이나 합치지 않은 브랜치 지우기, 강제 올리기), git에 없는 사용자 글 지우기 · 덮어쓰기, 바깥으로 보내기(비공개 내용 공개 포함)입니다.
  - 이 셋을 만나면 그 일은 멈추고 묻습니다. 답을 기다리는 동안 그 일에 매이지 않은 나머지는 계속합니다.
  - 그 밖의 정할 것은 에이전트가 정합니다. 먼저 사용자 원칙과 소개의 「결정」에서 근거를 찾고, 근거가 없으면 알맞은 기본값을 고릅니다. 정한 것은 근거와 함께 그 저장소의 상황 파일(앱 저장소는 `STATUS.md`의 「끝에 볼 것」)에 적어 두고, 일을 끝낸 뒤 한 번에 확인받습니다. 근거가 없던 것을 먼저 보입니다. 사용자가 고친 것은 그 자리의 「결정」에 더해, 다음에는 묻지 않습니다.
  - 목표 안의 다음 단계는 바로 합니다. 목표 밖의 새 일은 하지 않고 끝에 제안합니다. 막힌 것과 개발에 관계없는 물음도 끝에 한 번에 묻습니다.
- **물리 · 수학 검토는 사람이 한다.** 자동 검사나 수치 일치는 사용자의 검토를 대신하지 않습니다.

### 결정
- 2026-12-04 사용자가 계획을 승인하면 에이전트는 끝까지 묻지 않고 일하고, git으로 되돌릴 수 있는 결정은 스스로 정해 끝에 한 번에 확인받는다(「모르면 묻고, 아니면 바로 한다」를 바꿈). 까닭: 사용자는 일을 맡기고 한 시간쯤 대화를 보지 않으려 한다. 되돌릴 수 있는 결정은 끝에 고쳐도 잃는 것이 없다. 다시 볼 때: 끝에 확인할 때 사용자가 고치는 결정이 많을 때. 출처: 사용자(12/4 대화).

<!-- en -->
- **Only what is verified accumulates.** Only what has passed judgment and verification is kept as a record. Results an agent produces are kept only once a person approves them (purpose set 10/23).
- **The repository is in charge.** The app does not reshape a research repository to suit itself, and everything the app keeps goes only in `workbench/`.
- **The source of truth is on GitHub.** The folder on the Mac is a copy, and `workbench/` content that exists only on the Mac is pushed to a private backup repository every hour.
- **Manuscripts are never lost.** If the same file changes somewhere else, the app stops instead of overwriting.
- **A person closes instructions.** The agent sets completion criteria first and fills in the result as a report; only the user approves.
- **Draw the blueprint, then see it through (12/4).** To go on to the end without stopping, the agent needs an accurate blueprint. So at the start it asks until the user's question or request is clear, and sets the goal, the done conditions and the plan with the user. When the user approves the plan, they also approve the changes in it and merging its PRs once CI is green.
  - While working, the agent asks about three things only: a change to the goal or the done conditions, anything git cannot undo, and anything a rule says needs the user's approval (merging a high-risk area).
  - What git cannot undo: migrating the format of stored data, deleting git history (deleting unpushed work or an unmerged branch, force-pushing), deleting or overwriting the user's writing that is not in git, and sending anything outside (including making private content public).
  - When it meets one of the three, it stops that piece and asks. While it waits, it goes on with the rest that does not depend on it.
  - The agent decides everything else. It first looks for grounds in the user's principles and in the About 「Decisions」; without grounds, it picks a sensible default. It notes each decision with its grounds in the repository's status file (in the app repository, 「끝에 볼 것」 in `STATUS.md`) and has the user confirm them all at once when the work is done, those without grounds first. What the user corrects is added to the 「Decisions」 where it belongs, so the agent does not ask again.
  - The next step within the goal it just does. New work outside the goal it does not do but proposes at the end. Blockers and questions unrelated to development are also asked once, at the end.
- **A person does the physics and math review.** Automatic checks and matching numbers do not replace the user's review.

### Decisions
- 2026-12-04 Once the user approves the plan, the agent works to the end without asking, decides what git can undo on its own and has the user confirm it all at the end (replaces "Ask when unsure, otherwise just do it"). Why: the user wants to hand work over and not watch the conversation for about an hour, and a decision git can undo loses nothing when it is fixed at the end. Revisit: when the user corrects many decisions at the end. Source: the user (conversation, 12/4).
