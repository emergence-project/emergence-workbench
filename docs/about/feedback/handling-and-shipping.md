---
id: handling-and-shipping
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
title: { ko: 처리와 반영, en: Handling and shipping }
goal:
  ko: 사용자는 에이전트가 피드백을 처리 기록에 남기고 PR로 고쳐 합친 것을, 지금 도는 앱에서 확인한 뒤에 끝낸다.
  en: The user closes feedback only after they check, in the app they run, what the agent recorded, fixed with a pull request and merged.
summary:
  ko: 처리 기록은 개인 저장소의 `feedback/status.yaml` 한 곳에 남고 작업 명세의 칸을 채웁니다. 에이전트는 고친 것을 PR로 올려 CI가 초록이면 합치고, 고위험 영역은 사용자 승인 뒤에 합칩니다. 완료 조건의 ✓는 그 PR이 지금 도는 앱에 들어간 뒤에만 답니다.
  en: The handling record is kept in one place, `feedback/status.yaml` in the personal repository, and fills the fields of the work spec. The agent puts its fix up as a pull request and merges it when CI is green; high-risk areas merge only after the user approves. A done-when ✓ is added only after that pull request is in the app the user runs.
code:
  - apps/server/src/feedback.ts
  - apps/server/src/feedbackSpec.ts
  - apps/server/src/feedbackStatusCheck.ts
  - packages/core/src/contract/feedback.ts
  - apps/server/src/feedbackDay.ts
  - apps/server/src/feedbackMerge.ts
  - apps/server/src/commitsInApp.ts
  - apps/server/src/feedbackFixedBy.ts
  - apps/server/src/mergeStuck.ts
  - apps/server/src/feedbackLinks.ts
---
<!-- ko -->
- 처리 기록은 `feedback/status.yaml` 한 곳에 남깁니다: 교정한 문장 · 목표 · 이유 · 변경 · 커밋과, 작업 명세인 완료 조건 · 건드릴 영역 · 위치 · 검증(`done_when` · `scope` · `target` · `verify`, 12/2). 에이전트는 새 처리마다 이 칸을 채우고, 정할 것이 남아 있으면 착수하지 않습니다.
- 완료 조건의 두 표시는 다릅니다.
  - 만드는 중에 PR의 시험을 통과하면 「PR에서 통과」(`pr: true`)만 답니다.
  - ✓(`app`)는 새 처리와 함께 달 수 없고, PR이 합쳐져 지금 앱에 들어간 뒤 앱에서 그 줄을 확인하고 답니다. 앱은 그 처리의 PR이 지금 도는 앱에 들어 있음을 확인한 때만 받습니다(앱 안 대화는 자기 PR로, 앱 밖 에이전트는 처리 결과의 「#PR 번호」로, 12/2). GitHub의 「Merge pull request」로 직접 합친 PR도 셉니다(12/29). 다른 대화의 PR이 이미 고친 항목이면 앱 안 대화는 그 PR 번호를 처리의 결과로 적고(`pr`), 앱은 그 번호로 확인합니다(12/26). 적을 때 그 PR이 main에 합쳐졌는지 보고, 없는 번호 · 열린 PR · 닫힌 PR · 최신 main에서 되돌린 PR이거나 GitHub을 읽지 못하면 까닭을 말하고 적지 않습니다. 합쳐졌지만 도는 앱에 아직 없으면 적고, 앱에 들어온 뒤 확인하라고 알립니다. 이 대화의 PR이 열려 있거나 그 상태를 읽지 못하면 다른 PR을 결과로 적지 않습니다. 합치지 않고 닫았으면 적고, 닫은 PR은 대화에서 뗍니다(12/29).
  - 반영 뒤 사용자 차례에도 ✓만은 달 수 있고, 그때 완료 조건의 글 · `pr` 표시는 바꾸지 못합니다.
- 사용자가 보고서를 고친 것(코멘트의 `edit`)을 받으면 에이전트는 다음 판에 넣고 그 코멘트에 답합니다. 지난 처리가 있는 항목에 새 처리를 적으면 언제나 새 판이라, 지금 판은 이전 판으로 옮겨지고 이어받는 완료 조건의 「PR에서 통과」 · ✓는 떨어집니다.
- 에이전트는 고친 것을 PR로 올리고, 마지막 커밋에서 검사(형 검사 · 테스트 · 빌드 · 화면 그림)가 초록이면 합칩니다. 합치기 설정이 「승인한 뒤」일 때, 승인한 처리가 다른 PR만 결과로 적었으면 이 대화의 PR은 합치지 않습니다(12/27).
  - 검사를 통과한 피드백 PR을 앱이 합치지 못하면 까닭을 그 대화에 적습니다(12/27). 합치기 오류는 1분 간격으로 잇달아 세 번 났을 때 적고, 중앙을 깨우고, 앱 이력의 오류에도 남깁니다. 합쳐도 되는 PR인지 확인하다 난 오류는 상태를 확인하지 못했다고만 적고 중앙은 깨우지 않습니다. 중앙이 깊은 검토로 보류한 PR은 보류했다고 적습니다. 같은 PR의 같은 까닭은 한 번만 적고, 앱은 계속 다시 해 봅니다.
- 고위험 영역(권한 · 명령 판정, 파일을 저절로 지우는 코드, 두 컴퓨터의 파일 합치기, 비밀값, CI와 검사 스크립트)을 고친 PR은 독립 검토를 받은 뒤 에이전트가 사용자에게 브리핑하고, 사용자가 승인하면 합칩니다. 앱도 이것을 막습니다(12/1): 그런 PR은 피드백 대화의 것이라도 저절로 합치지 않고, 허락 카드에서 사용자가 허락한 커밋만 합칩니다.
- 합친 새 버전은 앱이 스스로 받아 두고 쉬는 동안 다시 시작합니다. 바로 쓰려면 설정 › 앱 기본정보 › 업데이트의 「지금 다시 시작」을 누릅니다. 합친 것이 도는 앱에 들어오면 알림 종에 그 대화 이름의 업데이트 소식이 쌓입니다(11/20).
- 승인된 항목의 원문은 에이전트가 이 소개의 설명으로 옮기거나 지울 수 있습니다. 늘 하는 일은 아니고, 쌓였을 때 사용자에게 알리고 한꺼번에 합니다.
- **관련 대화**(12/29): 보고서의 「관련 대화」 줄에 이 피드백과 이어진 대화가 모입니다. 「맡음」은 처리 기록을 적는 대화이고, 「만듦」은 고친 PR을 낸 대화나 맡은 대화가 작업 목록으로 일을 맡긴 대화입니다. 누르면 피드백 옆에서 열립니다. 오른쪽 끝은 대화의 상태나 PR입니다. 보관한 대화는 보이고 지운 대화는 보이지 않습니다. 새로 저장하는 것은 없고, 적힌 PR 번호와 작업 목록에서 찾습니다. 다른 컴퓨터의 대화는 맡은 피드백과 지금 PR로만 이어집니다.
### 목적
- 피드백 하나가 무엇으로 이해되어 어떻게 고쳐졌고 지금 앱에 들어 있는지를 한 기록으로 남깁니다.
### 의도
- 「고쳤다」는 지금 도는 앱에서 확인한 뒤에만 말하고, 위험한 변경은 사용자가 승인한 뒤에만 합칩니다.
### 종결 조건
- 사용자는 피드백 처리와 반영을 실제 연구에 쓴다.
- 사용자는 합쳐진 고침이 지금 앱에 들어온 뒤 완료 조건의 ✓를 보고 반영을 확인한다.
- 사용자는 고위험 영역을 고친 PR을 브리핑을 받고 승인한 뒤에야 합쳐지는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 피드백 확장을 끄기로 할 때.
### 지킬 것
- 처리 기록은 `feedback/status.yaml` 한 곳에만 남깁니다.
- 완료 조건의 ✓는 그 처리의 PR이 지금 도는 앱에 들어 있음을 확인한 뒤에만 답니다.
- 고위험 영역을 고친 PR은 사용자가 허락한 커밋만 합칩니다.
- 정할 것이 남아 있으면 착수하지 않습니다.
### 결정
- **설정 › 에이전트 › 앱 피드백에서 언제 맡기고 언제 합칠지 정한다.** (2026-10-22)
  - 출처: #238
- **앱 고치기 에이전트는 작업 폴더에서 시험하고 PR을 연다.** (2026-10-22)
  - 출처: #244
- **고위험 영역을 고친 PR은 앱이 저절로 합치지 않고, 사용자가 허락 카드에서 허락한 커밋만 합친다.** (2026-12-01)
  - 출처: #939
- **처리 기록에 작업 명세의 칸(완료 조건 · 건드릴 영역 · 위치 · 검증)과 판을 둔다.** (2026-12-02)
  - 출처: #961
- **앱 밖 에이전트도 PR이 지금 앱에 들어 있으면 완료 조건에 ✓를 단다.** (2026-12-02)
  - 출처: #997

<!-- en -->
- The handling record is kept in one place, `feedback/status.yaml`: the corrected sentence, the goal, the reason, the changes and the commit, plus the work spec's done condition, areas, location and verification (`done_when`, `scope`, `target`, `verify`, 12/2). The agent fills these in for every new handling and does not start while an open question is left.
- The two marks on done-when lines differ.
  - While building, a line gets only "Passed in PR" (`pr: true`) when the pull request's tests pass.
  - The ✓ (`app`) cannot come with a new handling. It is added after the pull request is merged and in the app the user runs, once the line is checked in the app. The app takes it only when it can check that the handling's pull request is in the running app (a conversation in the app by its own pull request, an agent outside the app by the "#PR number" in the handling result, 12/2). A pull request merged by hand with GitHub's "Merge pull request" counts too (12/29). When a pull request of another conversation already fixed the item, the conversation in the app records that number as the handling result (`pr`), and the app checks by that number (12/26). When it is recorded, the app checks that the pull request is merged into main. A number that does not exist, an open or closed pull request, a pull request reverted on the latest main, or GitHub being unreadable is refused with the reason and nothing is recorded. A merged pull request that is not in the running app yet is recorded, and the agent is told to check once it is in the app. While this conversation's own pull request is open or its state cannot be read, another one is not recorded as the result. If its own was closed without merging, the other one is recorded and the closed one is detached from the conversation (12/29).
  - Even after it is in the app, on the user's turn, the ✓ alone can be added, without changing the text or the `pr` marks of the done-when lines.
- When the user edits the report (a comment with `edit`), the agent puts it into the next version and answers the comment. A new handling on an item that already has one is always a new version: the current version moves to the earlier versions, and carried-over done-when lines lose their "Passed in PR" and ✓.
- The agent puts its fix up as a pull request and merges it once the checks (type check, tests, build, screenshots) are green on the last commit. With the merge setting "After I approve", approving a handling that names only another pull request as its result does not merge this conversation's own pull request (12/27).
  - When the app cannot merge a feedback pull request whose checks passed, it writes the reason in that conversation (12/27). A merge error is written after three failures in a row, one minute apart; the app then also wakes the central conversation and records it in the app history's errors. For an error while checking whether the pull request may be merged, it only writes that the state could not be checked, and does not wake the central conversation. For a pull request the central conversation holds during a deep review, it writes that it is held. The same reason for the same pull request is written once, and the app keeps trying.
- A pull request that touches a high-risk area (permission and command checks, code that deletes files on its own, merging files between two computers, secrets, CI and check scripts) gets an independent review first; then the agent briefs the user and merges once they approve. The app enforces this too (12/1): such a pull request is never merged by itself, not even a feedback conversation's, and only the commit the user allowed on the permission card is merged.
- The app pulls a merged version by itself and restarts while the user is idle. To use it right away, press "Restart now" in Settings › About the app › Update. Once the merge is in the running app, an update notice with the conversation's name lands in the notification bell (11/20).
- An agent may move the original text of approved items into this About as descriptions or delete it. It is not routine: the agent tells the user once they pile up and does it in one batch.
- **Related conversations** (12/29): the report gathers the conversations tied to this feedback. “Handles” is the one that writes the handling record; “Built” is one that opened the pull request with the fix, or was given the work through the handling conversation's work list. Clicking one opens it beside the feedback. The right end is the conversation's state or its pull request. Archived conversations show, deleted ones do not. Nothing new is stored: the links come from the recorded pull request numbers and the work list. A conversation on another computer is tied only by the feedback it handles and its current pull request.
### Purpose
- Keep in one record what one feedback item was understood as, how it was fixed, and whether it is in the current app.
### Intent
- Say "fixed" only after checking in the app the user runs, and merge risky changes only after the user approves.
### Done when
- The user actually uses feedback handling and shipping in their research.
- The user sees the done-when ✓ after a merged fix is in the current app, and checks the result.
- The user sees a pull request that touches a high-risk area merge only after they were briefed and approved it.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to turn the Feedback extension off.
### Keep
- The handling record is kept only in `feedback/status.yaml`.
- A done-when ✓ is added only after checking that the handling's pull request is in the running app.
- A pull request that touches a high-risk area merges only the commit the user allowed.
- Do not start while something is left to decide.
### Decisions
- **Settings › Agents › App feedback decides when to hand off and when to merge.** (2026-10-22)
  - Source: #238
- **The app-fix agent tests in a work folder and opens a pull request.** (2026-10-22)
  - Source: #244
- **A pull request that touches a high-risk area is never merged by the app on its own; only the commit the user allowed on the permission card is merged.** (2026-12-01)
  - Source: #939
- **The handling record has the work spec fields (done condition, areas, location, verification) and versions.** (2026-12-02)
  - Source: #961
- **An agent outside the app may also add a done-when ✓ when the pull request is in the current app.** (2026-12-02)
  - Source: #997
