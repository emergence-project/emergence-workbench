---
id: central-review
card: feature
tier: core
status: active
definition: layout/agents
component: 중앙 대화
title: { ko: 중앙의 검토와 의도 장부, en: Central's review and the intent ledger }
goal:
  ko: 사용자는 하위 대화들이 서로 부딪히거나 예전에 정한 뜻에서 벗어나는 것을 합치기 전에 중앙에게서 듣는다.
  en: The user hears from Central, before a merge, when sub-conversations collide or drift from what they decided before.
summary:
  ko: 중앙은 깨어날 때마다 하위 대화의 보고 · 바뀐 파일 · 의도 장부(사용자가 정한 결정을 말 그대로 적은 것)를 견주어 충돌 · 모순 · 잘못된 결정 · 뜻에서 벗어남을 봅니다. 위험하거나 겹치면 새 검토자가 그 PR을 찾고 확인하며, 그동안 PR은 보류됩니다.
  en: Each time Central wakes, it compares a sub-conversation's report, the changed files and the intent ledger (the user's decisions in their own words) for conflicts, contradictions, wrong decisions and drift. When the area is risky or changes overlap, a fresh reviewer finds and confirms issues in that pull request, which is held meanwhile.
code:
  - apps/server/src/reviewerModel.ts
  - apps/server/src/agentCentralReview.ts
  - apps/server/src/branchFiles.ts
---
<!-- ko -->
- **의도 장부**: 사용자가 정한 결정을 말 그대로 날짜 · 출처 대화와 함께 적은 것입니다. 지우지 않고, 바뀐 결정에는 「대체됨」을 붙입니다.
- **중앙의 검토**(11/23): 중앙은 깨어날 때마다 하위 대화의 보고 · 바뀐 파일 · 의도 장부를 견주어 충돌 · 모순 · 잘못된 결정 · 예전 뜻에서 벗어남을 봅니다. 이상이 없으면 아무것도 남기지 않습니다.
- **겹침**: 열린 앱 고치기 대화들이 같은 파일을 바꾸면 중앙의 요약에 「겹침」 줄이 붙습니다. 대화마다 지금 브랜치에서 아직 합치지 않은 파일로 견줍니다(12/26). PR을 차례로 올리는 대화가 이미 합친 PR의 파일은 세지 않습니다.
- **깊은 검토**: 사용자가 청하거나, 중앙이 의심하거나, 권한 · 지우기 · 합치기 규칙처럼 위험한 곳이거나, 겹칠 때만 새 검토자가 그 PR의 바뀐 코드와 장부만 보고 찾고 → 확인합니다. 확인된 것만 중앙에게 옵니다. 버그 · 규칙 어김은 중앙이 하위 대화에 고칠 것을 보내고, 뜻에서 벗어남은 사용자에게 묻습니다. 검토하는 동안 그 PR은 **보류**되어 합쳐지지 않습니다.
  - 검토자는 그 PR을 만든 모델과 다른 모델입니다(12/26). 다른 모델이 없거나 한도가 찼으면 만든 모델과 같은 모델이 보고, 그 대화에 그렇게 적습니다.
  - PR이 있으면 그 끝 커밋의 바뀐 코드를 보고, 지적마다 심각한지 적습니다. 앱에서 승인한 명세의 일이면 승인한 칸도 함께 봅니다. 명세의 고위험 PR은 찾은 것이 없어도 중앙에게 알립니다(12/26, [카드 없이 합치기](#/about/agents/central-rules)).
  - 피드백 대화의 PR도 끝 커밋의 바뀐 코드를 전부 봅니다(12/27). 카드 없이 합치는 근거로는 쓰지 않습니다. 너무 길거나 글이 아니어서 검토자가 전부 보지 못한 파일이 있으면, 그 이름을 검토자와 중앙에 알립니다. 이때는 찾은 것이 없어도 중앙이 깨어납니다.
  - 검토자의 답이 정한 꼴이 아니어서 판정을 읽지 못하면, 답의 앞부분과 함께 중앙을 깨웁니다(12/27). 첫 단계가 심각하다고 한 지적을 확인 단계가 빼도 그 지적을 중앙에 알립니다. 둘 다 깨끗한 검토로 치지 않고, 합치기를 다시 시키지 않습니다. 맡긴 명세의 독립 검토도 이때는 「지적 없음」으로 적지 않습니다.
  - 앱은 판정까지 끝난 검토가 본 커밋을 그 대화에 적어 둡니다(12/28). 볼 곳을 정해 준 검토는 적지 않습니다. 고위험 PR 알림은 이것을 보고, 같은 커밋이면 다시 검토하지 말고 브리핑하라고 적습니다. 그 뒤에 새 커밋이 올라왔으면 바뀐 것만 먼저 읽고, 지적을 고친 것을 넘어섰거나 판단할 수 없을 때만 다시 검토하라고 적습니다. 이 기록은 알림의 글에만 쓰고, 합치기의 근거로는 쓰지 않습니다.
  - 검토하는 중에 앱이 다시 켜지면, 걸어 둔 보류는 다시 돌린 검토가 끝날 때까지 이어지고, 앱이 그 검토를 처음부터 저절로 다시 돌립니다(12/28). 보관한 대화도 같습니다. 이미 합친 PR의 검토는 다시 돌리지 않습니다. 세 번 끊기거나 다시 시작하지 못하면 보류를 풀고 중앙에 검토 실패로 알립니다. 검토의 결과는 그 대화를 보관했어도 중앙에 알립니다. 맡긴 명세의 독립 검토는 맡긴 명세가 스스로 다시 부릅니다.
### 목적
- 여러 하위 대화가 따로 일해도, 서로 부딪히거나 사용자가 예전에 정한 것을 거스르는 변경이 조용히 합쳐지지 않게 합니다.
### 의도
- 사용자의 결정은 말 그대로 장부에 남기고 지우지 않습니다. 검토는 늘 하지 않고 위험하거나 겹칠 때만 새 검토자가 하며, 뜻에 관한 판단은 사용자에게 묻습니다.
### 종결 조건
- 사용자는 중앙의 검토를 실제 연구에 쓴다.
- 사용자는 열린 앱 고치기들이 같은 파일을 바꿀 때 「겹침」을 본다.
- 사용자는 예전 결정에서 벗어난 변경을 합쳐지기 전에 질문으로 받는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 중앙의 검토가 찾는 것 없이 비용만 든다고 판단할 때.
### 지킬 것
- 의도 장부는 지우지 않습니다. 바뀐 결정은 「대체됨」으로 남깁니다.
- 깊은 검토는 새 검토자가 그 PR의 바뀐 코드와 장부만 보고 합니다.
- 검토하는 동안 그 PR은 합치지 않습니다.
- 뜻에서 벗어남은 중앙이 고치지 않고 사용자에게 묻습니다.
### 결정
- **중앙 대화에 검토 역할을 둔다: 겹침 알림 · 의도 장부 · 깊은 검토와 보류.** (2026-11-23)
  - 출처: #648
- **깊은 검토가 겹치던 것을 고친다.** (2026-11-26)
  - 출처: #701

<!-- en -->
- **Intent ledger**: the user's decisions in their own words, with the date and the conversation they came from. Nothing is deleted; a changed decision marks the old one "superseded".
- **Central's review** (11/23): each time Central wakes, it compares the sub-conversation's report, the changed files and the intent ledger for conflicts, contradictions, wrong decisions and drift from what the user wanted before. When nothing is wrong it leaves nothing.
- **Overlap**: when open app fixes change the same files, Central's summary gets an "overlap" line. Each conversation is compared by the files on its current branch that are not merged yet (12/26). Files of pull requests it already merged do not count.
- **Deep review**: only when the user asks, Central suspects something, the area is risky (permissions, deleting, merge rules) or changes overlap, a fresh reviewer that sees only that pull request's changes and the ledger finds, then confirms. Only confirmed findings reach Central. For bugs and rule breaks Central sends the fix to the sub-conversation; for drift it asks the user. During the review that pull request is **held** and not merged.
  - The reviewer is a different model from the one that made the pull request (12/26). When no other model is there or all are at their limit, the same model reviews it and the conversation says so.
  - When there is a pull request, the reviewer sees the changes of its last commit and marks each finding as severe or not. For work of a spec approved in the app, it also sees the approved sections. For high-risk work of a spec, Central is told even when nothing was found (12/26, [merging without a card](#/about/agents/central-rules)).
  - A feedback conversation's pull request is also reviewed on all the changes of its last commit (12/27), but that review never counts for merging without a card. When the reviewer could not see a file in full (too long, or not text), the reviewer and Central are told its name, and Central wakes even when nothing was found.
  - When the reviewer's answer is not in the required form and its verdict cannot be read, Central wakes with the start of that answer (12/27). When the confirming step drops a finding that the first step marked severe, Central is told that finding too. Neither counts as a clean review, and Central is not told to have the merge called again. The independent review of an entrusted spec does not say "found nothing" in these cases either.
  - The app writes down in the conversation which commit a review with a readable verdict saw (12/28). A review told where to look is not written down. The high-risk notice uses it: for the same commit it tells Central to brief the user, not to review again. For a newer commit it tells Central to read only what changed since, and to review again only when that goes beyond fixing the findings or cannot be judged. This record only shapes the notice; it never counts as grounds for a merge.
  - When the app restarts during a review, a hold that was set stays until the repeated review ends, and the app runs that review again from the start by itself (12/28). An archived conversation is treated the same. The review of a pull request that is already merged is not run again. When it was cut three times or cannot start again, the hold is released and Central is told that the review failed. Central is told a review's result even when the conversation is archived. An entrusted spec calls its own independent review again.
### Purpose
- Keep changes that collide with each other, or go against what the user decided before, from merging quietly while several sub-conversations work apart.
### Intent
- The user's decisions stay in the ledger word for word and are never deleted. Reviews are not run every time; a fresh reviewer runs one only when the area is risky or changes overlap, and judgments about intent go to the user.
### Done when
- The user actually uses Central's review in their research.
- The user sees "overlap" when open app fixes change the same files.
- The user gets a question before a merge when a change drifts from an earlier decision.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides Central's review costs more than it finds.
### Keep
- The intent ledger is never deleted. A changed decision stays, marked "superseded".
- A deep review is done by a fresh reviewer that sees only that pull request's changes and the ledger.
- A pull request under review is not merged.
- Central does not fix drift itself; it asks the user.
### Decisions
- **Central gets a review role: overlap notices, the intent ledger, deep reviews and holds.** (2026-11-23)
  - Source: #648
- **Fix deep reviews overlapping.** (2026-11-26)
  - Source: #701
