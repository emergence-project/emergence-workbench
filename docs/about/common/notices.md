---
id: notices
card: feature
tier: core
status: done
definition: layout/common
component: 알림
title: { ko: 알림 종과 배너, en: Notice bell and banners }
goal:
  ko: 사용자는 모든 프로젝트와 라이브러리에서 자기가 답할 것을 한 목록에서 보고 놓치지 않으며, 읽은 소식은 목록에서 빠진다.
  en: The user sees everything they must answer, in all projects and libraries, in one list and misses nothing, and news they read leaves the list.
summary:
  ko: 알림 종은 답할 것과 소식을 모읍니다. 답할 것은 처리해야 끝나고, 소식은 읽거나 7일이 지나면 빠집니다. 레일의 주황 수를 모두 더하면 종의 수와 같고, 새로 답할 것이 생기면 맥 알림 같은 배너가 뜹니다.
  en: The notice bell collects what the user must answer and the news. What the user must answer ends only when they handle it; news leaves once read or after 7 days. All orange counts on the rail add up to the bell's count, and each new thing to answer shows a banner like a Mac notification.
code:
  - apps/web/src/NoticeBell.tsx
  - apps/web/src/NoticeBanners.tsx
  - apps/web/src/bannerQueue.ts
  - apps/web/src/noticeCounts.ts
  - apps/web/src/RailProjects.tsx
  - apps/web/src/LibraryRailCounts.tsx
  - apps/web/src/turnCounts.ts
  - apps/web/src/projectIssues.tsx
---
<!-- ko -->
- 알림은 두 가지입니다. **답할 것**(주황)은 답하거나 정해야 끝나고, 읽어도 며칠이 지나도 남습니다. **소식**(파랑)은 열어 보거나 「모두 읽음」을 누르거나 7일이 지나면 목록에서 빠집니다. 파랑은 새로 온 것의 색입니다.
- 답할 것은 다음입니다. 화면마다 세는 수를 그대로 한 줄씩 둡니다.
  - 에이전트가 기록에 남긴 질문 · 지시, 판단을 기다리는 지시 · 수정 검토 · 흐름, 허락 · 계획을 기다리는 대화, 사용자 차례인 피드백.
  - 지식 · 작업물 라이브러리의 점검, GitHub와 다른 저장소, 결정을 기다리는 규칙 · 실험, 검토할 문서.
  - 확인 전인 소개 절은 답할 것이 아닙니다. 앱을 익히는 확인이라, 연구의 차례와 섞지 않고 레일 소개 단추의 옅은 수로만 보입니다.
  - 받을 새 버전이 있는데 3시간 넘게 막힌 자동 업데이트. 이 줄은 시각이 오래돼도 답할 것 맨 위에 고정되고, 막힘이 풀리면 저절로 사라집니다([앱 업데이트](#/about/f-app/updates)).
- 소식은 다음입니다.
  - 앱 업데이트, 끝났는데 열어 보지 않았거나 오류로 멈춘 대화, 오류, 새로 추천된 사람, 답이 온 논문 질문.
  - 완료 기록이 200개 넘게 쌓여 보관으로 옮길 것이 있는 프로젝트, 다시 볼 날이 된 실험 · 규칙(누르면 소개 › 실험 · 에이전트 규칙의 그 줄).
  - 반영을 기다리는 새 버전. 합친 PR이 서버를 바꿔 새 버전을 받아 빌드해 두었지만 앱이 아직 다시 켜지지 않은 동안 한 줄로 있습니다. 일하는 에이전트 대화를 기다리는 중이면 그 수와 늦어도 다시 켜는 시각을 함께 보입니다. 이 줄은 읽어도 · 7일이 지나도 남고, 다시 켜지면 사라집니다. 화면만 바뀐 새 버전은 다시 켜지 않고 바꿔 끼우므로 이 줄이 없습니다.
- 반영을 기다리는 새 버전 줄의 「지금 다시 켜기」는 설정 › 업데이트의 「지금 다시 시작」과 같은 길입니다. 일하는 대화는 다시 켜진 뒤 이어 갑니다. 저장하지 않은 고침이나 보내지 않은 글이 있으면 다시 켜지 않고 알립니다.
- 목록은 답할 것이 먼저, 새 소식이 그 아래 새것부터입니다. 구역마다 따로 펼치므로 답할 것이 많아도 소식이 가려지지 않습니다. 소식이 없으면 소식 구역은 없습니다.
- 줄마다 곳(프로젝트 · 지식 · 논문 · 작업물 라이브러리 · 네트워킹 · 앱 개발)과 종류(질문 · 지시 · 지시 결과 · 수정 검토 · 흐름 · 대화 · 피드백 · 점검 · 저장소 · 소개 · 업데이트 · 오류 · 추천 · 답 · 보관 · 실험 · 규칙)가 적힙니다. 종류는 처리하러 가는 화면의 이름입니다. 사용자는 곳 하나만 골라 볼 수 있고, 고르는 목록에는 알림이 있는 곳만 그 곳의 답할 것 수와 함께 나옵니다.
- 줄을 누르면 그 화면으로 가서 처리합니다. 「모두 읽음」은 소식만 읽음으로 바꿉니다. 새 추천 소식을 읽으면 레일 네트워킹의 파란 점도 함께 꺼집니다.
- 레일 버튼의 주황 수는 그곳의 답할 것 수이고, 가리키면 무엇을 세는지 나옵니다.
  - 프로젝트는 판단할 지시 · 수정 검토(에이전트 고침) · 에이전트가 물은 기록(사용자의 답을 기다리는 기록) · 결정을 기다리는 흐름과 확인할 지난 일의 합입니다. 레일에 다 들어가지 않아 숨은 프로젝트의 수는 「+n」에 합쳐 보입니다.
  - 저장소는 GitHub와 다른 프로젝트 수, 소개는 결정을 기다리는 규칙 · 실험, 지식은 답을 기다리는 기록과 점검할 개념노트, 그림은 그림으로 못 바꾼 tikz입니다. 소개에 주황으로 셀 것이 없으면 확인 전인 절 수가 옅은 수로 보이고, 이 수는 종의 수에 들지 않습니다.
  - 수가 99를 넘으면 「99+」로 보입니다.
  - 피드백은 확인 필요입니다. 확인 항목은 없고 아직 GitHub에 등록하지 않은 피드백만 있으면 수 대신 주황 점입니다.
  - 에이전트의 주황 수는 답할 대화만입니다. 끝났는데 열어 보지 않은 대화 · 오류로 멈춘 대화만 있으면 파란 점입니다.
  - 네트워킹의 아직 보지 않은 등록 추천은 소식이라 수 없이 파란 점입니다. 네트워킹을 열거나 알림 종에서 그 소식을 읽으면 사라집니다.
- 프로젝트 왼쪽 사이드바의 주황 수: 기록은 에이전트가 물어 사용자의 답을 기다리는 기록과 판단할 지시, 수정 검토는 검토할 노트, 흐름(설치했을 때만)은 결정을 기다리는 방향 보고입니다. 오른쪽 레일의 수정 검토는 그 문서에서 정하기를 기다리는 제안 · 에이전트 고침의 수이고, 없으면 흐립니다. 사이드바에서 다른 보기를 보는 동안 가려진 사용자 차례 수는 머리줄에 보입니다.
- 새 버전이 나오면 레일에 새 버전 버튼이 생기고, 볼 것이 있으면 주황 점이 붙습니다. 바로 받을 수 있으면 누르면 받아서 앱을 다시 시작하고, 받기 전에 확인 항목이 있으면 설정 › 앱 기본정보 › 업데이트로 갑니다.
- **새 알림 배너.** 앱 창을 보고 있는 동안 답할 것이 새로 생기면 맥 알림처럼 배너가 뜹니다.
  - 새것이 맨 위에 나타나고 앞 것은 아래로 밀리며, 한 장씩 약 5초 뒤 저절로 사라집니다. 가리키는 동안은 멈춥니다. 장 수에 제한은 없습니다.
  - 배너를 누르면 종 목록에서 그 줄을 누른 것과 같은 곳으로 갑니다. 배너가 사라지거나 사용자가 닫아도 종 목록에는 그대로 남습니다. 종 목록을 열면 떠 있던 배너는 거둡니다.
  - 같은 대화 · 같은 피드백 항목에서 잇달아 온 것은 한 장으로 겹치고 「n개 더」가 붙습니다. 다른 알림이 사이에 오면 따로 뜹니다.
  - 다른 앱이 앞에 있거나 창이 가려져 있으면 화면 배너 대신 맥 알림이 뜹니다(설정 › 에이전트 › 알림).
  - 앱을 열 때 이미 있던 답할 것과, 열고 몇 초 안에 늦게 받은 수(라이브러리 점검 등)는 띄우지 않습니다. 수로 아는 알림(판단할 지시 3개 등)은 수가 늘 때만 띄웁니다.
  - 움직임 줄이기를 켠 컴퓨터에서는 움직이지 않고 나타나고 사라집니다. 화면 아래의 저장 · 오류 알림(토스트)은 배너와 따로입니다.
### 목적
- 사용자가 답할 것이 여러 프로젝트 · 라이브러리 · 화면에 흩어져 있으면, 무엇이 자기 차례인지 놓칩니다.
### 의도
- 답할 것은 처리할 때까지 남기고 소식은 읽으면 비워, 사용자는 종 하나만 보고 자기 차례를 압니다. 알림은 처리하는 화면으로 데려가기만 합니다.
### 종결 조건
- 사용자는 알림 종을 실제 연구에 쓴다.
- 사용자는 레일의 주황 수를 모두 더한 값과 알림 종의 수가 같은 것을 본다.
- 사용자는 읽은 소식이 목록에서 빠지는 것을 본다.
- 사용자는 창을 보는 동안 새로 답할 것을 배너로 바로 안다.
### 범위 밖
- 알림 목록 안에서 답하거나 승인하지 않습니다. 처리는 그 화면에서 합니다.
### 중단 조건
- 사용자가 알림을 맥 알림 하나로만 받는 편이 낫다고 판단할 때.
### 지킬 것
- 「내 차례」의 정의는 하나입니다. 상단바 종의 수와 폰 「차례」 탭의 수는 같은 답할 것 목록에서 셉니다.
- 레일의 주황 수를 모두 더하면 알림 종의 답할 것 수와 같습니다. 종에는 막힌 자동 업데이트 줄 같은 줄이 더해집니다.
- 한 가지는 한 줄에서만 셉니다. 프로젝트 왼쪽 사이드바의 기록 · 수정 검토 · 흐름의 수를 더하면 레일의 그 프로젝트 수와 같습니다.
- 종의 주황 수는 답할 것만 셉니다. 읽지 않은 소식만 있으면 작은 파란 점이 붙습니다.
- 주황은 사용자의 차례에만 씁니다. 소식은 파랑입니다.
- 소식(파란 점)은 배너를 띄우지 않습니다. 같은 알림이 화면 배너와 맥 알림으로 두 번 뜨지 않습니다.
### 결정
- **상단바에 알림 종을 둔다.** (2026-11-20)
  - 출처: #542
- **알림을 답할 것과 소식으로 나누고 답할 것을 먼저 둔다.** (2026-11-23)
  - 출처: #632
- **라이브러리 점검 · 저장소 · 소개 · 새 추천 · 답이 온 논문 질문을 알림 종에 넣는다.** (2026-11-23)
  - 출처: #633
- **소식의 점을 파랑으로 한다.** (2026-11-23)
  - 까닭: 파랑은 새로 온 것의 색이다.
  - 출처: #636
- **레일 네트워킹의 새 추천은 주황 수 대신 파란 점으로 둔다.** (2026-11-23)
  - 출처: #637
- **읽은 소식은 목록에서 빠진다.** (2026-11-23)
  - 까닭: 피드백 「읽고 나서 사라져야」.
  - 출처: #666
- **답할 것과 새 소식을 두 구역으로 나누고 구역마다 따로 펼친다.** (2026-11-26)
  - 까닭: 답할 것이 많아도 소식이 가려지지 않게.
  - 출처: #714
- **사이드바의 기록과 흐름이 같은 흐름을 두 번 세지 않게, 한 가지는 한 줄에서만 센다.** (2026-11-26)
  - 출처: #715
- **레일의 지식 · 그림 버튼에도 주황 수를 단다.** (2026-11-27)
  - 까닭: 알림 종에는 있는데 레일에는 없었다.
  - 출처: #750
- **에이전트 레일은 답할 대화만 주황 수로 세고, 끝났는데 열어 보지 않은 대화는 파란 점으로 둔다.** (2026-11-27)
  - 출처: #758
- **앱 창을 보는 동안 새로 답할 것은 맥 알림 같은 배너로 띄운다.** (2026-11-30)
  - 까닭: 사용자 결정 「애플이랑 방식 통일하자」.
  - 출처: #825
- **반영을 기다리는 새 버전을 새 소식의 한 줄로 알린다.** (2026-11-30)
  - 출처: #828, 결정 「반영 대기 표시」 안 A
- **3시간 넘게 막힌 자동 업데이트를 답할 것으로 알린다.** (2026-12-01)
  - 출처: #884
- **막힌 자동 업데이트 줄을 답할 것 맨 위에 고정한다.** (2026-12-01)
  - 출처: #889, 사용자 결정
- **다시 볼 날이 된 실험 · 규칙을 새 소식으로 알린다.** (2026-12-01)
  - 출처: #894
- **확인 전인 소개 절을 답할 것에서 빼고, 레일 소개 단추의 옅은 수로만 둔다. 종과 폰은 같은 목록을 센다.** (2026-12-22)
  - 까닭: 소개 절 195개가 연구의 차례 열몇 개를 「99+」로 덮었고, 폰의 수와 달랐다.

<!-- en -->
- There are two kinds of notice. **To answer** (orange) ends only when the user answers or decides, and stays even when read or days old. **News** (blue) leaves the list when the user opens it, presses "Mark all read", or after 7 days. Blue is the color of what is new.
- These are to answer. Each is one line with the count that its screen already shows.
  - Questions and instructions that agents left in records, instructions, edit reviews and flows that wait for the user's decision, conversations that wait for permission or a plan, and feedback on the user's turn.
  - Checks in the Knowledge and Figure libraries, repositories that differ from GitHub, rules and experiments that wait for a decision, and documents to review.
  - About sections not reviewed are not things to answer. They are a check for learning the app, so they stay apart from research turns and show only as the pale count on the About button of the rail.
  - An automatic update that has a new version to pull but has been blocked for over 3 hours. This line stays pinned at the top of To answer however old it is, and goes away by itself when the block clears ([App updates](#/about/f-app/updates)).
- These are news.
  - App updates, conversations that finished unopened or stopped on an error, errors, newly suggested people, and answered paper questions.
  - A project with more than 200 done records and some ready for the archive, and experiments or rules whose review date has come (a click goes to that row in About › Experiments or Agent rules).
  - A new version that waits to be applied. While a merged PR that changes the server has been pulled and built but the app has not restarted yet, it is one line. While it waits for working agent conversations, the line also shows how many and the latest restart time. This line stays even when read or older than 7 days, and goes away when the app restarts. A new version that changes only screens is swapped in without a restart, so it has no such line.
- "Restart now" on the waiting-version line is the same path as "Restart now" in Settings › Update. Working conversations resume after the restart. With unsaved edits or unsent text, the app does not restart and tells the user so.
- The list shows To answer first, then the news below it, newest first. Each section opens on its own, so news is never hidden behind a long list to answer. With no news there is no news section.
- Each line names its place (a project, the Knowledge, Paper or Output library, Networking, App fixes) and its kind (Question, Instruction, Instruction result, Edit review, Flow, Conversation, Feedback, Check, Repository, About, Update, Error, Suggestion, Answer, Archive, Experiment, Rule). The kind is the name of the screen where the user handles it. The user can narrow the list to one place; the choices show only places with notices, with their count to answer.
- A click on a line goes to that screen, and the user handles it there. "Mark all read" marks only news as read. Reading the suggestion news also clears the blue dot on Networking on the rail.
- An orange count on a rail button is the number of things to answer there. Hover to see what it counts.
  - A project counts instructions to decide, edit reviews (agent edits), agent questions (records that wait for the user's answer), and flows that wait for a decision or past work to check. Projects hidden because the rail is too short add their counts to "+n".
  - Repositories counts projects that differ from GitHub, About counts rules and experiments that wait for a decision, Knowledge counts records that wait for the user's answer and concept notes to check, and Figures counts tikz that could not become a figure. When About has nothing orange to count, it shows the number of sections not reviewed as a pale count, which is not part of the bell's count.
  - A count over 99 shows as "99+".
  - Feedback counts Needs review. When nothing needs review but some feedback is not yet registered on GitHub, it shows an orange dot instead of a count.
  - The orange count on Agents is only conversations to answer. When only finished-unopened or error-stopped conversations remain, it shows a blue dot.
  - Suggested people on Networking that the user has not seen yet are news, so they show a blue dot without a count. It goes away when the user opens Networking or read that news in the bell.
- Orange counts in a project's left sidebar: Records counts agent questions that wait for the user's answer and instructions to decide, Edit review counts notes to review, and Flow (only when installed) counts direction reports that wait for the user's decision. Edit review on the right rail counts the suggestions and agent edits that wait on that document, and it is dimmed when there are none. While the sidebar shows another view, user's-turn counts hidden by it show in the header row.
- When a new version is out, a New version button appears on the rail, with an orange dot when there is something to look at. If the app can update at once, a click updates and restarts it; if something needs a check first, it opens Settings › About the app › Update.
- **New notice banners.** While the user looks at the app window, each new thing to answer shows a banner like a Mac notification.
  - The newest appears on top and earlier ones move down; they go away one at a time after about 5 seconds. They stay while the user hovers. There is no limit on how many stack up.
  - A click on a banner goes where a click on that line in the bell list goes. When a banner goes away or the user closes it, the line stays in the bell list. Opening the bell list takes down the banners on screen.
  - Notices that come one after another from the same conversation or the same feedback item fold into one banner with "n more". A different notice in between starts a new banner.
  - When another app is in front or the window is hidden, a Mac notification shows instead of the banner (Settings › Agents › Notifications).
  - Things to answer that were there when the app opened, and counts that arrive a few seconds late (library checks and so on), get no banner. Count notices (3 instructions to decide and so on) show a banner only when the count goes up.
  - With reduced motion on, banners appear and go away without moving. The save and error messages at the bottom of the screen (toasts) are separate from banners.
### Purpose
- When the things the user must answer are spread over many projects, libraries and screens, the user misses what is their turn.
### Intent
- What the user must answer stays until they handle it, and news clears once read, so one look at the bell tells the user their turn. A notice only takes the user to the screen where they handle it.
### Done when
- The user actually uses the notice bell in their research.
- The user sees that the sum of all orange counts on the rail equals the bell's count.
- The user sees news that they read leave the list.
- The user learns about a new thing to answer at once from a banner while they look at the window.
### Out of scope
- The user does not answer or approve inside the notice list. The user handles each item on its screen.
### Stop when
- The user decides it is better to get notices only as Mac notifications.
### Keep
- "Your turn" has one definition. The bell's count and the count on the phone's Turn tab come from the same list of things to answer.
- All orange counts on the rail add up to the bell's count of things to answer. The bell adds lines such as the blocked automatic update.
- Count each thing on one line only. Records, Edit review and Flow in a project's left sidebar add up to that project's count on the rail.
- The bell's orange count counts only things to answer. When only unread news remains, it gets a small blue dot.
- Use orange only for the user's turn. News is blue.
- News (blue dot) gets no banner. The same notice never shows twice, as a banner and as a Mac notification.
### Decisions
- **The top bar gets a notice bell.** (2026-11-20)
  - Source: #542
- **Notices split into To answer and News, with To answer first.** (2026-11-23)
  - Source: #632
- **Library checks, repositories, About, new suggestions and answered paper questions join the bell.** (2026-11-23)
  - Source: #633
- **The dot for news is blue.** (2026-11-23)
  - Why: blue is the color of what is new.
  - Source: #636
- **New suggestions on Networking on the rail show a blue dot instead of an orange count.** (2026-11-23)
  - Source: #637
- **News that the user read leaves the list.** (2026-11-23)
  - Why: feedback "it should go away once read".
  - Source: #666
- **To answer and News become two sections that open on their own.** (2026-11-26)
  - Why: so news is not hidden behind a long list to answer.
  - Source: #714
- **Each thing is counted on one line only, so Records and Flow in the sidebar do not count the same flow twice.** (2026-11-26)
  - Source: #715
- **The Knowledge and Figures buttons on the rail get orange counts too.** (2026-11-27)
  - Why: the bell had them but the rail did not.
  - Source: #750
- **The Agents rail counts only conversations to answer in orange, and finished-unopened conversations get a blue dot.** (2026-11-27)
  - Source: #758
- **While the user looks at the app window, a new thing to answer shows a banner like a Mac notification.** (2026-11-30)
  - Why: the user's decision "match how Apple does it".
  - Source: #825
- **A new version that waits to be applied is one news line.** (2026-11-30)
  - Source: #828, decision "showing what waits to apply", option A
- **An automatic update blocked for over 3 hours is a thing to answer.** (2026-12-01)
  - Source: #884
- **The blocked automatic update line stays pinned at the top of To answer.** (2026-12-01)
  - Source: #889, the user's decision
- **Experiments and rules whose review date has come are news.** (2026-12-01)
  - Source: #894
- **About sections not reviewed leave To answer and show only as a pale count on the rail's About button. The bell and the phone count the same list.** (2026-12-22)
  - Why: 195 About sections hid the dozen or so research turns behind "99+", and the count differed from the phone's.
