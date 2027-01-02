---
id: updates
card: feature
tier: core
status: done
definition: layout/settings
component: 앱 업데이트
title: { ko: 앱 업데이트, en: App updates }
goal:
  ko: 사용자는 합친 고침을 손으로 받지 않아도 앱이 쉴 때 새 버전으로 바뀌고, 일하던 에이전트 대화와 적던 글을 잃지 않는다.
  en: Merged fixes reach the app while it is idle without pulling them by hand, and the user loses neither working agent conversations nor text they were writing.
summary:
  ko: 맥의 서비스는 main에 합친 것을 받아 빌드해 두고 쉴 때 다시 시작합니다. 화면만 바뀐 새 버전은 다시 시작 없이 바꿔 끼우고, 일하는 에이전트 대화는 20분까지 기다립니다. 자동 업데이트가 3시간 넘게 막히면 알림 종으로 알립니다. 설치판은 GitHub 릴리스를 보고 알립니다.
  en: The Mac service pulls and builds what is merged into main and restarts while idle. A new version that changes only the screen is swapped in without a restart, and working agent conversations are waited for up to 20 minutes. If automatic updates stay blocked for over 3 hours, the notice bell says so. An installed app watches GitHub releases and tells the user.
code: [apps/server/src/appupdate.ts, apps/server/src/releaseCheck.ts, apps/server/src/appUpdateStuck.ts, apps/server/src/restartHold.ts, apps/server/src/restartLog.ts, apps/web/src/AppUpdate.tsx, apps/web/src/updateStuck.ts, apps/web/src/api/app.ts]
---
<!-- ko -->
- 설정 › 앱 기본정보의 **업데이트**는 main에 합친 것을 받습니다. 받을 때 이번에 반영된 피드백을 함께 보여 줍니다.
- 맥의 서비스는 10분마다 자동으로 받아 빌드해 두고, 쉴 때(입력 없이 5분, 저장할 것과 처리 중인 컴파일 · 질문이 없을 때) 다시 시작합니다. 받는 간격과 자동 · 알림만은 같은 카드의 [업데이트 설정](#/about/settings/update-settings)에서 고릅니다.
- **화면만 바뀐 새 버전**은 서버를 다시 켜지 않고 화면 파일만 바꿔 끼우므로 에이전트 대화가 끊기지 않습니다. 열린 창은 「새 화면 · 새로 고침」으로 새로 고치고, 1분 동안 입력이 없거나 창이 가려져 있으면 저절로 새로 고칩니다. 가려졌던 창으로 돌아온 때에도 새로 고칩니다. 폰은 가려진 동안 멈추기 때문입니다(12/29).
  - 저장할 것이나 보내지 않은 글(입력란에 적던 글, 다른 대화 · 기록에 적어 둔 초안)이 있는 창은 저절로 새로 고치지 않고, 그 글을 보내거나 지운 뒤에 새로 고칩니다. 앱이 새 버전으로 다시 켜졌을 때도 같아서, 그런 창은 「새 화면 · 새로 고침」으로 남습니다.
  - 입력란에 적던 글과 저장하지 않은 작업물 · 파일의 수정은 적기를 멈추면 곧, 쉬지 않고 적는 동안에도 2초마다 이 브라우저에 초안으로 남습니다(12/30). 손으로 새로 고치거나 앱이 갑자기 꺼져도 다시 열면 있고, 보내거나 저장하거나 지우면 없어집니다. 작업물과 파일은 되살렸다고 알립니다. 30일이 지난 초안은 지웁니다.
  - 두 창에서 같은 곳에 다른 글을 적으면 둘 다 남습니다. 다시 열면 늦게 적은 글을 되살리고, 「다른 창에서 쓴 글도 남아 있습니다」에서 다른 글을 복사합니다. 한 창에서 보내거나 지워도 다른 창의 글은 남습니다(12/30).
  - 대화에 붙인 파일 · 그림, 새 프로젝트 만들기 창, 100만 자가 넘는 글은 남지 않습니다. 찾기 입력란처럼 보내거나 저장하는 글이 아닌 것도 남기지 않습니다.
  - 문서(`docs/` · 목표 문서와 작업 명세 `.agents/goals/` · `.agents/specs/` · 결정 기록 `.agents/decisions.md` · 맨 위의 `.md`), 지침(`.agents/rules/` · `.agents/skills/`), 피드백만 바뀐 새 버전도 화면만 바뀐 것과 같이 다시 켜지 않습니다.
  - 주제 · 프로젝트 · 사람 · 책 고치기 창과 맡기기 창은 Esc · 바깥 누르기 · 취소로 닫아도 고치던 입력란이 남아, 다시 열면 이어 씁니다. 그 사이 다른 곳에서 그 칸이 바뀌었으면 새 값으로 엽니다.
- **서버가 바뀐 새 버전**은 일하는 에이전트 대화(중앙 포함)가 있으면 「업데이트 대기 중 (일하는 대화 n개 끝나면 다시 시작, 늦어도 hh:mm)」으로 기다렸다가, 모두 쉬면 저절로 다시 시작합니다.
  - 차례가 도는 대화는 기다리기 시작한 때부터 20분까지만 기다립니다. 넘으면 「지금 다시 시작」과 같은 길로 다시 켠 뒤 같은 대화로 이어 갑니다. 20분은 새 버전이 준비된 때가 아니라 기다리기 시작한 때(창이 없고 5분 동안 쓰지 않았거나, 창에서 다시 시작을 청한 때)부터 셉니다.
  - 20분이 되었을 때 그 차례에서 명령(시험 · PR 올리기 등)이 도는 중이면 한가운데서 끊지 않습니다. 그 명령이 끝날 때까지 10분까지 더 기다렸다가 다시 켭니다. 이때는 새 차례가 계속 줄을 서고 「늦어도」 시각도 10분 늦춰 보입니다.
  - 기다리는 동안 새로 시작하는 차례는 줄을 섰다가 다시 켜진 뒤 시작합니다. 중앙 · 급한 대화와 사용자가 입력란에서 보낸 말은 줄을 서지 않고 바로 시작합니다.
  - 앱을 쓰는 중이거나 에이전트가 일하는 동안에는 앱이 마지막으로 켜진 뒤 고른 간격(처음 값 45분)이 지나야 저절로 다시 시작하거나 기다림을 시작합니다. 「쉴 때만」을 고르면 쉴 때까지 다시 시작하지 않습니다(12/30). 저장하지 않은 고침이 있는 창은 다시 시작을 청하지 않습니다.
  - [에이전트 백그라운드 실행기](#/about/agents/restart-continue)를 켰으면 그 아래의 대화는 기다리지 않습니다.
  - 차례는 끝났지만 뒤에서 명령(수치 계산 등)이 도는 대화는, 다시 켜면 그 계산이 끝나 버리므로 한도 없이 기다립니다. 20분이 지나 뒤에서 도는 계산만 기다리는 동안에는 새 차례를 줄 세우지 않고(그때 시작한 차례는 다시 시작할 때 끊겼다가 이어 감), 대기 줄은 「뒤에서 도는 계산 n개가 끝나면 다시 시작」이 됩니다.
  - 기다리는 중에 다시 시작할 수 없게 되면(새 커밋이 더 옴 · 받기가 막힘 · 빌드 실패) 기다림을 끝내고 줄을 풀며, 다시 준비되면 다시 기다립니다. 20분 안에 다시 준비됐으면 그 전에 실제로 기다린 시간만 이어 셉니다.
  - 허락 · 계획 카드를 기다리는 대화는 기다리지 않습니다. 카드가 다시 켠 뒤에도 남고, 답하면 이어 갑니다.
  - 다시 시작을 건 뒤에는 앱이 꺼질 때까지 줄을 쥐어, 그 틈에 시작한 차례가 끊긴 채 남지 않습니다.
  - 다른 기기가 1분마다 보내는 기기 알림은 「쓰는 중」으로 세지 않습니다. 그래서 서버 컴퓨터도 창이 없고 5분 동안 쓰지 않으면 저절로 다시 시작합니다.
  - 스스로 다시 시작할 수 없는 앱(서비스로 돌지 않음)은 기다리지 않습니다.
- **다시 켜기 기록.** 새 버전이 준비됐는데 다시 켜지 않은 까닭(열린 창 · 쓰는 중 · 일하는 대화 · 처리 중인 일), 기다림의 시작과 끝, 다시 켠 때와 그 계기를 시각과 함께 서비스 로그(`pnpm service:logs`)에 한 줄씩 남깁니다. 같은 까닭은 바뀔 때만 적습니다.
  - 에이전트가 받는 앱 버전 줄(차례 머리 · `app_version` · `app_merge`의 답)에도 지금 미루는 까닭(고른 간격 · 쉴 때만 · 터미널 명령 · 처리 중인 일 · 열린 창 · 꺼진 자동 업데이트)을 적습니다. 간격 때문이면 다시 켤 수 있는 시각도 적습니다. 까닭이 있으면 「곧 다시 켜진다」고 하지 않습니다(2027-01-02).
- 「지금 다시 시작」으로 바로 다시 시작할 수도 있습니다. 돌던 대화는 다시 켜진 뒤 이어 가고, 뒤에서 돌던 계산은 끝납니다.
- 저절로 다시 시작하는 것도 「지금 다시 시작」처럼 새 버전의 화면 빌드가 준비된 뒤에만 합니다. 받았는데 빌드가 아직이면 「새 버전 없음」이 아니라 빌드가 준비되지 않았다고 알립니다.
- **끝나지 않은 업데이트.** 설치와 빌드가 모두 끝난 마지막 커밋을 앱 저장소의 git 폴더에 적어 둡니다. 설치나 빌드가 실패한 채 앱이 다시 켜지면 「최신입니다」 대신 「받은 새 버전이 아직 반영되지 않았습니다」를 보이고, 업데이트를 누르거나 다음 자동 확인 때 다시 합니다. 의존성을 새로 깔았으면 앱을 다시 켜고, 아니면 화면만 바꿔 끼웁니다. 기록이 없는 설치도 한 번 다시 설치하고 빌드합니다.
- 받아 빌드해 둔 새 버전이 다시 켜지기를 기다리는 동안에는 설정을 열지 않아도 알림 종 › 새 소식에 「새 버전이 준비됐습니다 · #n」 줄과 「지금 다시 켜기」가 있습니다.
- **막힘 알림.** 앱 폴더에 피드백 밖의 고친 파일이 남아 있거나 올리지 않은 커밋이 코드를 바꾸면, 자동 업데이트는 받지 않고 멈춥니다.
  - 앱이 읽지 않는 파일(`docs/` · `.agents/goals/` · `.agents/specs/` · `.agents/decisions.md` · 맨 위의 `.md` · `.github/`)을 고쳐 둔 것은 막지 않습니다. 받을 새 버전이 같은 파일을 고칠 때만 덮어쓰지 않으려고 멈춥니다. 고친 파일은 그대로 남고 GitHub에 올라가지 않습니다.
  - 인터넷이나 GitHub에 잠깐 닿지 않으면 몇 초 뒤 한 번 더 받아 봅니다. 그래도 안 되면 「인터넷에 연결되지 않았거나 GitHub에 닿지 않습니다. 다음 확인 때 저절로 다시 받습니다」로 알리고, 막힘으로 세지 않습니다.
  - 받을 새 버전이 있는데 그렇게 막힌 채로 3시간이 지나면, 알림 종 › 답할 것에 「자동 업데이트가 n시간째(하루가 넘으면 n일째) 멈춰 있습니다 · 고친 파일 이름 둘 외 n개」 줄이 생깁니다. 이 줄은 주황 점이고 종의 수에 세며, 창을 보고 있으면 알림 배너가 한 번 뜹니다. 누르면 앱 기본정보로 옵니다.
  - 이 줄은 답할 것 맨 위에 고정되어, 다른 답할 것이 많아도 「n개 더 보기」 아래로 내려가지 않습니다.
  - 앱 기본정보에는 막는 까닭 아래 「n일째 받지 못하고 있습니다 (언제부터)」 한 줄과, 파일이 셋을 넘으면 「고친 파일 n개」 목록(처음 10개)이 보입니다.
  - 앱은 알리기만 하고 그 파일을 옮기거나 되돌리지 않습니다. 사용자가 커밋해 올리거나 되돌리면 다음 확인에서 줄이 사라지고 업데이트가 이어집니다. 받을 것이 없는 동안에는 고친 파일이 있어도 알리지 않습니다.
  - 언제부터 막혔는지는 설정 폴더(`~/.config/research-workspace/app-update-blocked.json`)에 두어, 앱이 다시 켜져도 처음부터 세지 않습니다. 앱 폴더에는 아무것도 만들지 않습니다.
  - 스스로 받지 않는 앱(설치 파일로 깐 앱, 서비스로 돌지 않는 앱, 업데이트를 수동으로 둔 앱)에는 이 알림이 없습니다.
- **설치 파일로 깐 앱**(윈도우 등)은 스스로 받지 않습니다. 몇 시간에 한 번 GitHub 릴리스를 보아 새 판이 있으면 맥과 같은 새 버전 아이콘이 뜹니다. 누르면 이 OS의 설치 파일을 받고, 실행하면 설정과 프로젝트는 그대로 바뀝니다.
### 목적
- 앱을 쓰면서 고치면 합친 고침이 자주 생기고, 그때마다 손으로 받아 다시 켜면 일하던 에이전트 대화와 적던 글이 끊깁니다.
### 의도
- 합친 고침을 앱이 받아 두고 쉴 때 바꾸며, 일하는 대화와 적던 글은 기다리거나 지킵니다. 받지 못하는 까닭은 사용자에게 알리기만 합니다.
### 종결 조건
- 사용자는 앱 업데이트를 실제 연구에 쓴다.
- 사용자는 합친 고침을 손으로 받지 않아도 다음 날 새 버전을 쓴다.
- 사용자가 적던 글은 새 버전으로 바뀐 뒤에도 남는다.
- 사용자는 자동 업데이트가 막히면 알림 종에서 까닭과 고친 파일을 본다.
### 범위 밖
- 앱은 막는 파일을 옮기거나 되돌리지 않습니다. 커밋하거나 되돌리는 것은 사용자가 합니다.
### 중단 조건
- 사용자가 업데이트를 늘 손으로 받는 편이 낫다고 판단할 때.
### 지킬 것
- 보내지 않은 글이 있는 창은 저절로 새로 고치지 않습니다.
- 화면만 바뀐 새 버전은 서버를 다시 켜지 않습니다.
- 차례가 도는 대화는 기다리기 시작한 때부터 20분까지만(그때 도는 명령이 있으면 그 명령까지, 길어야 30분) 기다리고, 뒤에서 도는 계산은 한도 없이 기다립니다.
- 다시 시작은 새 버전의 화면 빌드가 준비된 뒤에만 합니다.
- 막힘 알림은 알리기만 하고, 앱 폴더에 아무것도 만들지 않습니다.
### 결정
- **설치 파일로 깐 앱도 GitHub 릴리스를 보고 레일에 같은 새 버전 아이콘을 띄운다.** (2026-11-08)
  - 출처: #384
- **화면만 바뀐 업데이트는 다시 시작 없이 바꿔 끼우고, 서버 업데이트는 일하는 에이전트 대화가 끝난 뒤 다시 시작한다.** (2026-11-19)
  - 출처: #487
- **허락을 기다리는 에이전트 대화가 있으면 앱 다시 시작을 미룬다.** (2026-11-20)
  - 출처: #516, 「함께 기다림」
- **업데이트 대기는 빌드가 준비된 뒤에만 다시 시작한다.** (2026-11-21)
  - 출처: #557
- **새 버전으로 저절로 새로 고칠 때 적던 글이 사라지던 것을 고친다.** (2026-11-26)
  - 출처: #693
- **고치기 창을 Esc · 바깥 누르기 · 취소로 닫아도 고치던 입력란이 남게 한다.** (2026-11-27)
  - 출처: #760
- **허락 · 계획 카드를 기다리는 대화는 기다리지 않는다. 카드는 다시 켠 뒤에도 남는다.** (2026-11-28)
  - 출처: #791, 11/20의 「함께 기다림」을 바꿈
- **서버는 일하는 대화를 20분까지만 기다렸다 새 버전으로 다시 시작한다.** (2026-11-29)
  - 출처: #800, 11/28의 2시간을 바꿈
- **20분은 기다리기 시작한 때부터 세고, 다시 준비되면 실제로 기다린 시간만 이어 센다.** (2026-11-30)
  - 까닭: 커밋이 잇달아 와도 다시 시작이 끝없이 밀리지 않고, 멈춘 사이 시작한 차례가 바로 끊기지도 않게.
  - 출처: #818
- **합친 PR이 아직 반영되지 않은 동안 알림 종 › 새 소식에 「새 버전이 준비됐습니다 · #n」을 보인다.** (2026-11-30)
- **자동 업데이트가 3시간 넘게 막혀 있으면 알림 종의 답할 것으로 알리고(#884), 그 줄을 답할 것 맨 위에 고정한다.** (2026-12-01)
  - 출처: #889
- **업데이트를 기다리는 동안에도 중앙 대화와 사용자가 입력란에서 보낸 말은 바로 시작한다.** (2026-12-01)
  - 출처: #940
- **에이전트 대화가 일하는 동안은 앱을 켠 뒤 45분이 지나야 저절로 업데이트해 다시 켠다.** (2026-12-02)
  - 출처: #970
- **다시 켜기를 미룬 까닭과 다시 켠 때를 서비스 로그에 남긴다(사용자 결정 12/5).** (2026-12-08)
  - 까닭: 12/4에 서버 맥이 새 버전을 받아 두고 9시간 반 동안 다시 켜지 않았는데, 기록이 없어 까닭을 찾지 못했다.
- **목표 문서(`goals/`)만 바뀐 새 버전은 다시 켜지 않는다(사용자 결정 12/5). 서버가 읽지 않는 문서다.** (2026-12-08)
- **앱이 읽지 않는 파일을 고쳐 둔 것과 잠깐 끊긴 네트워크로는 자동 업데이트를 멈추지 않는다(사용자 결정).** (2026-12-08)
  - 까닭: README.md 하나와 잠깐의 이름 풀기 실패로 업데이트가 멈춰 보였다.

<!-- en -->
- **Update** in Settings › About the app pulls what is merged into main. When it pulls, it also shows the feedback that this update ships.
- The Mac service pulls and builds automatically every 10 minutes and restarts while idle (5 minutes without input, with nothing to save and no compile or question in progress). How often it pulls, and automatic or notify only, are set in the same card ([Update settings](#/about/settings/update-settings)).
- **A new version that changes only the screen** swaps the screen files in without restarting the server, so agent conversations are not cut. Open windows refresh with "New screen · Refresh", and refresh on their own after a minute without input or while hidden. They also refresh when the user comes back to a hidden window, because a phone stops the app while it is hidden (12/29).
  - A window with something to save or unsent text (text in an input, drafts in another conversation or record) does not refresh on its own; it refreshes after the user sends or deletes that text. The same holds when the app restarts with a new version: such windows stay with "New screen · Refresh".
  - Text typed in an input, and unsaved edits of outputs and files, are kept as drafts in this browser as soon as the user pauses, and every 2 seconds while the user keeps typing (12/30). They are there after a manual reload or a sudden shutdown, and go away once sent, saved or cleared. For outputs and files the app says that it restored them. Drafts older than 30 days are removed.
  - When the user writes different text in the same place in two windows, both are kept. On reopening, the later text is restored, and "Text written in another window is also kept" copies the other. Sending or clearing the text in one window leaves the other window's text (12/30).
  - Files and images attached to a conversation, the new-project window and text over a million characters are not kept. Neither is text that is not sent or saved, such as a search box.
  - A new version that changes only documents (`docs/`, goal documents and task specs `.agents/goals/` and `.agents/specs/`, the decision log `.agents/decisions.md`, top-level `.md`), the guidance (`.agents/rules/`, `.agents/skills/`) and feedback also does not restart, like one that changes only the screen.
  - The edit dialogs for topics, projects, people and books, and the delegate dialog, keep what the user was typing when closed with Esc, a click outside or Cancel, so they continue when they reopen them. If the field changed elsewhere in the meantime, it opens with the new value.
- **A new version that changes the server** waits while agent conversations are working (Central included), showing "Waiting to update (restarts when n working conversations finish, at the latest hh:mm)", and restarts on its own once they are all idle.
  - Conversations with a running turn are waited for only up to 20 minutes from when the wait started. After that the app restarts the same way as "Restart now" and continues the same conversations. The 20 minutes count from when the wait started (no window and 5 minutes unused, or a restart requested from a window), not from when the new version was ready.
  - If a command of that turn (tests, submitting a pull request) is running when the 20 minutes end, the app does not cut it midway. It waits up to 10 more minutes for that command to finish and then restarts. New turns keep queuing meanwhile, and the "at the latest" time shows 10 minutes later.
  - New turns that start during the wait queue and start after the restart. Central and urgent conversations, and what the user sends from the input, do not queue and start right away.
  - While the app is in use or agents work, an automatic restart, or the wait for it, starts only after the chosen interval since the app last started (45 minutes at first). With "Only when idle" it does not restart until the app is idle (12/30). A window with unsaved edits does not ask for a restart.
  - With the [agent background runner](#/about/agents/restart-continue) on, conversations under it are not waited for.
  - A conversation whose turn has ended but whose background command (a numerical computation, for example) still runs is waited for without limit, because a restart would end the computation. After 20 minutes, while only background computations are waited for, new turns are not queued (a turn started then is cut at the restart and continues), and the queue reads "Restarts when n background computations finish".
  - If a restart becomes impossible during the wait (more commits arrive, the pull is blocked, the build fails), the wait ends and the queue is released; when it is ready again, the wait starts again. If it is ready again within 20 minutes, only the time actually waited before counts on.
  - Conversations waiting on a permission or plan card are not waited for. The card stays after the restart, and answering it continues the conversation.
  - Once a restart is set off, the app holds the queue until it shuts down, so no turn started in that gap is left cut.
  - The device notices other devices send every minute do not count as "in use", so the server computer also restarts on its own when it has no window and has not been used for 5 minutes.
  - An app that cannot restart itself (not running as a service) does not wait.
- **Restart log.** When a new version is ready but the app does not restart, the reason (an open window, recent use, working conversations, work in progress), the start and end of a wait, and each restart with what set it off are written one line each, with the time, to the service log (`pnpm service:logs`). The same reason is written again only when it changes.
  - The app version line that agents receive (at the head of a turn, from `app_version` and in the `app_merge` reply) also gives the reason the restart is put off now (the chosen interval, only when idle, a terminal command, work in progress, an open window, automatic updates turned off). When the interval is the reason, it also gives the time from which the app can restart. With a reason, the line does not say that the app restarts shortly (2027-01-02).
- "Restart now" restarts at once. Running conversations continue after the restart, and background computations end.
- Like "Restart now", an automatic restart happens only after the new version's screen build is ready. If the pull is done but the build is not, the app says the build is not ready, not "No new version".
- **An unfinished update.** The last commit whose install and build both finished is kept in the git folder of the app repository. If the app restarts after a failed install or build, it shows "The pulled version is not applied yet" instead of "Up to date", and runs both again when the user presses Update or at the next automatic check. If dependencies were installed, the app restarts; otherwise only the screen is swapped in. An installation without this record also installs and builds once more.
- While a built new version waits for a restart, the notice bell › News has a "New version ready · #n" row and "Restart now", without opening Settings.
- **Blocked-update notice.** If the app folder has edited files outside feedback, or unpushed commits that change code, automatic updates do not pull and stop.
  - Edited files the app does not read (`docs/`, `.agents/goals/`, `.agents/specs/`, `.agents/decisions.md`, top-level `.md`, `.github/`) do not block it. Only when the incoming version changes the same file does it stop, so as not to overwrite it. The edited files stay as they are and are not pushed to GitHub.
  - If the internet or GitHub is briefly unreachable, it tries again a few seconds later. If that also fails, it says "No internet connection, or GitHub cannot be reached. It tries again at the next check", and this does not count as blocked.
  - When a new version is available and updates stay blocked like that for 3 hours, the notice bell › To answer gets the row "Automatic updates stopped n hours ago (n days after a day) · two file names and n more". The row has an orange dot and counts in the bell, and a notice banner shows once if the user is looking at a window. Clicking it brings them to About the app.
  - This row is pinned at the top of To answer, so it never drops below "Show n more" however many other items there are.
  - About the app shows, under the blocking reason, one line "Not updated for n days (since when)" and, with more than three files, a list "n edited files" (the first 10).
  - The app only tells the user; it does not move or revert those files. When the user commits and pushes or reverts them, the row disappears at the next check and updates continue. While there is nothing to pull, edited files are not reported.
  - When the block started is kept in the settings folder (`~/.config/research-workspace/app-update-blocked.json`), so a restart does not start the count over. Nothing is created in the app folder.
  - Apps that do not pull on their own (installed from an installer, not running as a service, or with updates set to manual) have no such notice.
- **An app installed from an installer** (Windows and so on) does not update itself. Every few hours it checks GitHub releases, and when there is a new one the same new-version icon as on the Mac shows. Clicking it downloads this OS's installer, and running it keeps the user's settings and projects.
### Purpose
- When the user fixes the app while using it, merged fixes come often. Pulling by hand and restarting each time cuts working agent conversations and text they were writing.
### Intent
- The app pulls merged fixes and swaps them in while idle, and it waits for working conversations and keeps text the user was writing. When it cannot pull, it only tells the user why.
### Done when
- The user actually uses app updates in their research.
- The user uses the new version the next day without pulling merged fixes by hand.
- Text the user was writing stays after the app moves to a new version.
- When automatic updates are blocked, the user sees the reason and the edited files in the notice bell.
### Out of scope
- The app does not move or revert the blocking files. The user commits or reverts them.
### Stop when
- The user decides it is better to always pull updates by hand.
### Keep
- A window with unsent text does not refresh on its own.
- A new version that changes only the screen does not restart the server.
- Conversations with a running turn are waited for only up to 20 minutes from the start of the wait (30 at most when a command is still running then); background computations are waited for without limit.
- A restart happens only after the new version's screen build is ready.
- The blocked-update notice only tells the user, and creates nothing in the app folder.
### Decisions
- **An app installed from an installer also checks GitHub releases and shows the same new-version icon on the rail.** (2026-11-08)
  - Source: #384
- **An update that changes only the screen is swapped in without a restart, and a server update restarts after working agent conversations finish.** (2026-11-19)
  - Source: #487
- **A restart is put off while an agent conversation waits for permission.** (2026-11-20)
  - Source: #516, "wait together"
- **Waiting for an update restarts only after the build is ready.** (2026-11-21)
  - Source: #557
- **Fix text being lost when a window refreshed itself for a new version.** (2026-11-26)
  - Source: #693
- **Edit dialogs keep what the user was typing when closed with Esc, a click outside or Cancel.** (2026-11-27)
  - Source: #760
- **Conversations waiting on a permission or plan card are not waited for; the card stays after the restart.** (2026-11-28)
  - Source: #791, replacing "wait together" of 11/20
- **The server waits for working conversations only up to 20 minutes before restarting with the new version.** (2026-11-29)
  - Source: #800, replacing the 2 hours of 11/28
- **The 20 minutes count from the start of the wait, and when it is ready again only the time actually waited counts on.** (2026-11-30)
  - Why: so that a run of commits does not push the restart back forever, and a turn started during the pause is not cut right away.
  - Source: #818
- **While a merged PR is not yet running, the notice bell › News shows "New version ready · #n".** (2026-11-30)
- **If automatic updates stay blocked for over 3 hours, To answer in the notice bell says so (#884), and that row is pinned at the top of To answer.** (2026-12-01)
  - Source: #889
- **Even while waiting for an update, Central and what the user sends from the input start right away.** (2026-12-01)
  - Source: #940
- **While agent conversations work, the app updates and restarts on its own only 45 minutes after it started.** (2026-12-02)
  - Source: #970
- **Why a restart was put off, and when the app restarted, are written to the service log (user decision 12/5).** (2026-12-08)
  - Why: on 12/4 the server Mac kept a pulled new version for nine and a half hours without restarting, and nothing recorded why.
- **A new version that changes only goal documents (`goals/`) does not restart (user decision 12/5). The server does not read them.** (2026-12-08)
- **Edited files the app does not read, and a brief network drop, do not stop automatic updates (user decision).** (2026-12-08)
  - Why: one README.md and a brief name-resolution failure made updates look stuck.
