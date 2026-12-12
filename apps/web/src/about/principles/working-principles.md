---
id: working
kind: norm
title: { ko: 기본 원칙, en: Core principles }
summary:
  ko: 무엇이 쌓이고, 어디가 정본이고, 언제 묻는지를 정한 원칙입니다. 어느 기능을 고치든 걸리고, 앱 고치기 대화는 처음에 이 절을 받습니다.
  en: What accumulates, where the source of truth lives, and when to ask. They apply whatever feature is changed, and an app-fix conversation receives this section first.
source: app-guide/rules/working.md
---
<!-- ko -->
### 결정
- **사용자가 계획을 승인하면 에이전트는 끝까지 묻지 않고 일하고, git으로 되돌릴 수 있는 결정은 스스로 정해 끝에 한 번에 확인받는다.** (2026-12-04)
  - 까닭: 사용자는 일을 맡기고 한 시간쯤 대화를 보지 않으려 한다. 되돌릴 수 있는 결정은 끝에 고쳐도 잃는 것이 없다.
  - 다시 볼 때: 끝에 확인할 때 사용자가 고치는 결정이 많을 때.
  - 출처: 사용자(12/4 대화).
  - 바꾼 것: 「모르면 묻고, 아니면 바로 한다」.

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
- **During development, always speak up about the app's problems and better ways (12/12, temporary).** This item holds only while the app is in development. When the user says development is over, the whole item is deleted (`.agents/decisions.md` D1).
  - When the agent meets an error or bug in the app, something that could be improved, or a better way than the one the user asked for, it tells the user. It does so even when the finding is unrelated to the work at hand or looks minor.
  - It groups them at the end of that turn's answer, one or two lines each: what it saw, the evidence (screen, command output, file:line) and its suggestion. It says so when it could not confirm something.
  - It only reports and goes on with its work. It does not fix what was not asked for.
  - It does not repeat a finding it already reported in the same conversation.

### Decisions
- **Once the user approves the plan, the agent works to the end without asking, decides what git can undo on its own and has the user confirm it all at the end.** (2026-12-04)
  - Why: the user wants to hand work over and not watch the conversation for about an hour, and a decision git can undo loses nothing when it is fixed at the end.
  - Revisit when: the user corrects many decisions at the end.
  - Source: the user (conversation, 12/4).
  - Replaces: "Ask when unsure, otherwise just do it".
