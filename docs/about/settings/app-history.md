---
id: app-history
card: feature
tier: core
status: active
definition: layout/settings
component: 앱 문서
title: { ko: 앱 이력, en: App history }
goal:
  ko: 앱을 고치는 에이전트는 앱이 만난 오류를 스스로 적힌 이력에서 찾아 원인부터 보고, 사용자는 같은 이력을 표 하나로 본다.
  en: An agent that fixes the app finds the errors the app met in a history that writes itself and starts from the cause, and the user sees the same history as one table.
summary:
  ko: 앱의 코드가 이 컴퓨터에서 만난 오류와 한 일(바뀐 설정, 앱이 스스로 한 일)을 설정 폴더에 한 줄씩 적습니다. 같은 오류는 하나로 묶어 횟수와 재발을 보입니다. 에이전트는 도구 history_read로, 사용자는 앱 문서 › 앱 이력의 표로 봅니다.
  en: App code writes each error it meets and each thing that changed (settings, what the app did by itself) on this computer as one line in the settings folder. Equal errors are grouped with their count and whether they came back. Agents read it with the tool history_read, and the user sees the tables in App docs › App history.
code:
  - apps/server/src/appActivity.ts
  - apps/server/src/appActivityRead.ts
  - apps/server/src/settingsDiff.ts
  - apps/server/src/appHistory.ts
  - apps/server/src/appHistoryRead.ts
  - apps/server/src/routes/appHistory.ts
  - packages/core/src/contract/appHistory.ts
  - apps/web/src/api/appHistory.ts
  - apps/web/src/appdocs/HistoryPage.tsx
mcp: [history_read]
---
<!-- ko -->
- [앱 문서](#/about/settings/app-docs)의 왼쪽 목록 「개발 현황」 아래에 있습니다. 탭은 「오류」와 「활동」입니다.
- 「활동」은 최근 90일 동안 한 일의 표입니다: 때 · 종류 · 한 일 · 이어진 곳. 필터는 알약 깃 · 실행 · 설정 · 앱입니다.
  - 설정: 바뀐 칸과 앞뒤 값입니다. 켬 · 끔, 수, 고르기만 값을 적습니다. 이름 · 경로 · 주소 · 계정 · 열쇠가 든 칸은 「바뀜」만 적습니다. 값 없는 같은 칸을 잇달아 고치면 10분에 한 줄입니다.
  - 앱: 앱을 켠 때와 버전, 끝난 작업 폴더를 치운 것입니다.
  - 깃과 실행은 적어 두지 않고 읽을 때 가져옵니다. 깃은 앱 저장소의 main에 합쳐진 PR, 실행은 앱이 일을 맡겨 연 대화(피드백 · 검수 · 앱이 시킨 일)입니다.
  - 앱 비밀번호와 Claude · Codex 계정을 바꾼 것, 연구 저장소의 올리기와 받기는 아직 보이지 않습니다.
- 「오류」 표의 칸은 번호 · 오류 · 횟수 · 마지막 · 상태입니다. 화면은 보기만 합니다. 줄을 누르면 에이전트가 받는 글이 그대로 보입니다.
- 적는 것은 에이전트 대화의 비정상 종료와 오류로 끝난 차례, 서버의 500 오류, 화면이 그려지다 멈춘 오류, 저절로 도는 일의 실패, 서버를 끝낸 오류(켜지는 도중 포함), Codex 대화의 격리를 확인하지 못한 단계와 까닭입니다. 저절로 도는 일의 이어지는 같은 실패는 풀릴 때까지 한 번으로 셉니다.
  - 앱이 저절로 맡기지 못한 피드백은 하나에 한 번씩 셉니다.
  - 로그인이 풀렸거나 사용량 한도에 닿아 끝난 차례는 적지 않습니다. 화면의 오류에는 보던 주소를 적지 않습니다.
- 같은 오류는 한 줄로 묶습니다. 시각 · id · 경로를 빼고 견줍니다. 번호(`e-3fa9c1`)는 어느 컴퓨터에서나 같습니다.
- 상태는 재발 · 수정 · 보고함 · 피드백 후보입니다.
  - 수정: PR 설명에 「고친 오류: e-3fa9c1」이 있는 PR이 main에 합쳐졌습니다. PR 기록은 git에서 읽고 복사하지 않습니다.
  - 재발: 그 PR이 든 버전에서 다시 났습니다.
  - 보고함: 에이전트가 [제안](#/about/feedback/proposals)의 글에 번호를 적었습니다.
  - 피드백 후보: 세 번 넘게 났는데 위의 어느 것도 아닙니다. 인터넷이 끊겨 난 오류는 후보로 올리지 않습니다.
- 에이전트는 앱 고치기 대화와 중앙에서만 도구 `history_read`로 읽습니다. 목록은 10줄까지, 자세한 글은 번호 하나씩입니다. 활동은 `activity`로 종류를 골라 읽습니다. 중앙이 받는 비정상 종료 알림에는 같은 오류의 번호와 횟수 한 줄이 붙습니다.
- 설정 폴더의 `history/errors.jsonl`과 `history/activity.jsonl`에 한 줄씩 적습니다. 컴퓨터마다 따로이고, 화면과 글에 컴퓨터 이름을 함께 보입니다. 오류 글은 앞부분만 적고, 띄어쓰기 없이 300자 넘게 이어진 토막은 뺍니다.
- 활동은 90일이 지난 줄을 빼고 2MB를 넘지 않습니다. 오류의 파일이 1MB를 넘으면 줄입니다: 오류마다 요약과 처음 글 1개, 마지막 글 5개를 남기고, 90일 동안 나지 않은 것은 요약만 남깁니다.
- 맡긴 명세와 앱 문서는 1분마다 도는 차례가 통째로 실패한 것만 적습니다. 그 안에서 넘긴 실패(PR 하나를 보지 못함 등)는 서버 로그에만 있습니다.
### 목적
- 앱의 오류가 서버 로그와 대화에 흩어져, 같은 오류를 에이전트가 처음부터 다시 찾았습니다. 고친 뒤 다시 났는지도 알 수 없었습니다.
### 의도
- 오류를 앱의 코드가 적어 토큰을 쓰지 않고, 에이전트는 오류를 다룰 때만 짧게 읽습니다.
### 완료 조건
- 사용자가 맡긴 앱 고치기에서 에이전트가 이력을 실제로 쓴다: 읽고, 번호를 PR에 적는다.
- 난 오류가 표에 한 줄로 보이고, 같은 오류가 다시 나면 횟수가 는다.
- 고친 PR이 든 버전에서 같은 오류가 다시 나면 재발로 보인다.
### 범위 밖
- 연구 프로젝트의 계산이 낸 오류. 그 기록은 지시의 실행 기록에 있습니다.
- 이력에서 스스로 대화나 피드백을 여는 일.
### 중단 조건
- 에이전트가 앱을 고칠 때 이력을 읽지 않거나, 읽어도 원인을 찾는 데 도움이 되지 않을 때.
### 지킬 것
- 일이 생겼을 때 한 줄만 적습니다. 주기 검사를 두지 않고, 적지 못해도 하던 일을 막지 않습니다.
- 이메일과 열쇠는 가리고, 대화 내용은 적지 않습니다.
- 저장소에 올리지 않습니다.
- 모두 합쳐 20MB를 넘지 않습니다.
- 에이전트의 매 차례에 넣지 않습니다.
### 결정
- **활동의 필터는 고르기 알약으로 두고, 오류와 활동을 가르는 탭은 세그먼트로 둔다.** (2026-12-27)
  - 까닭: 하나는 표를 바꾸고 하나는 줄을 거른다. 같은 모양이 나란히 있으면 둘을 가르기 어렵다.
  - 다시 볼 때: 종류가 늘어 알약이 두 줄이 될 때.
  - 출처: 사용자 결정(시안 history-activity-tab, 알약은 이어진 말)
- **앱 이력은 앱 문서의 간단한 표로 보이고, 설정 폴더에 한 줄씩(JSONL) 적는다. 에이전트가 읽는 것을 먼저로 한다.** (2026-12-27)
  - 까닭: 이력은 사용자보다 에이전트가 앱을 고칠 때 더 쓴다. 앱 문서는 앱을 고치는 글이 모인 곳이다. 한 줄씩 더하는 파일은 쓰는 일이 가장 적고, 쓰다 끊겨도 그 줄만 잃는다.
  - 다시 볼 때: 사용자가 표를 자주 열거나, 피드백 후보가 쓸모없는 줄로 찰 때.
  - 출처: 사용자 결정(시안 history-a-docs)

<!-- en -->
- It is under Development status in the left list of [App docs](#/about/settings/app-docs). The tabs are Errors and Activity.
- Activity is a table of the last 90 days: when, kind, what and link. Pills filter it by Git, Runs, Settings and App.
  - Settings: the changed setting with its old and new value. Only on or off, numbers and choices show a value. A setting that holds a name, path, address, account or key says only "changed". Changing the same setting without a value again and again gives one line per 10 minutes.
  - App: when the app started and its version, and finished work folders that were tidied.
  - Git and Runs are not written down but read when shown. Git is the pull requests merged into main of the app repository. Runs are the conversations the app opened for a job (feedback, screening, jobs of the app).
  - Changes of the app password and of Claude and Codex accounts, and pushes and pulls of research repositories, are not shown yet.
- The Errors table shows ID, error, count, last time and state. The screen is view-only. Pressing a row shows the text the agent receives.
- It records crashed agent conversations and turns that ended with an error, 500 errors of the server, screens that crashed while drawing, failed automatic jobs, errors that end the server (also while it starts), and the step and reason when the isolation of a Codex conversation could not be confirmed. The same failure of an automatic job in a row counts once until it clears.
  - Feedback the app could not hand off by itself counts once per item.
  - Turns that ended because of an expired sign-in or a usage limit are not recorded. A screen error does not include the address of the screen.
- Equal errors share one row. Times, ids and paths are left out of the comparison. The ID (`e-3fa9c1`) is the same on every computer.
- The states are Again, Fixed, Reported and Feedback candidate.
  - Fixed: a pull request whose description has 「고친 오류: e-3fa9c1」 is merged into main. Pull request records are read from git, not copied.
  - Again: it happened in a version that holds that pull request.
  - Reported: an agent wrote the ID in a [report](#/about/feedback/proposals).
  - Feedback candidate: three or more times and none of the above. Errors from a lost internet connection never become candidates.
- Only app-fixing conversations and Central read it, with the tool `history_read`: up to 10 lines for the list, and one ID at a time for the details. `activity` reads one kind of activity or all. The crash notice Central receives gets one line with the ID and count of the same error.
- It is written line by line to `history/errors.jsonl` and `history/activity.jsonl` in the settings folder. Each computer has its own, and the screen and the text show the computer's name. Only the first part of an error text is written, and pieces of 300 or more characters without a space are left out.
- Activity drops lines older than 90 days and stays under 2 MB. Above 1 MB the error file is shortened: each error keeps a summary, its first text and its last 5 texts, and an error not seen for 90 days keeps only the summary.
- For entrusted specs and App docs, only a failure of the whole round that runs every minute is recorded. Failures handled inside a round (for example one pull request that could not be read) are only in the server log.
### Purpose
- App errors were scattered over the server log and conversations, so agents searched for the same error from the start each time. Nobody could tell whether a fixed error came back.
### Intent
- App code writes the errors, so it costs no tokens, and agents read a short text only when they handle an error.
### Done condition
- Agents actually use the history when the user has them fix the app: they read it and write the ID in the pull request.
- An error shows as one row, and its count grows when the same error happens again.
- When the same error happens in a version that holds the fixing pull request, it shows as Again.
### Out of scope
- Errors of calculations in research projects. Their records are in the run records of a task.
- Opening conversations or feedback from the history by itself.
### Stop when
- Agents do not read the history when they fix the app, or it does not help them find causes.
### Keep
- One line is written when something happens. There is no periodic check, and a failed write does not stop the work.
- Emails and keys are masked, and conversation content is not written.
- It never goes to a repository.
- The total stays under 20 MB.
- It is not put into every turn of an agent.
### Decisions
- **The activity filter uses pick pills, and the switch between errors and activity is a segmented control.** (2026-12-27)
  - Why: one changes the table and the other filters its rows. Two controls of the same look side by side are hard to tell apart.
  - Revisit when: more kinds make the pills take two rows.
  - Source: user decision (mockup history-activity-tab, the pills in the words that followed)
- **App history is a simple table in App docs, written line by line (JSONL) in the settings folder. Reading by agents comes first.** (2026-12-27)
  - Why: agents use the history more than the user does, when they fix the app. App docs is where the documents for changing the app are. Adding lines to a file is the least writing, and an interrupted write loses only that line.
  - Revisit when: the user opens the table often, or the feedback candidates fill with useless rows.
  - Source: user decision (mockup history-a-docs)
