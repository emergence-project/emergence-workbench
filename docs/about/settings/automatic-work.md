---
id: automatic-work
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 자동으로 하는 일과 알림, en: Automatic work and notifications }
goal:
  ko: 사용자는 질문 · 지시 · 앱 피드백을 에이전트가 언제 맡을지 정하고, 앱 창을 보지 않을 때도 에이전트가 사용자를 기다리면 알림을 받는다.
  en: The user sets when agents take on questions, instructions and app feedback, and gets a notification when an agent waits for them while they are not looking at the app window.
summary:
  ko: 권한과 자동화 범위 쪽의 카드 하나입니다. 기록의 질문과 지시에 이 컴퓨터의 Claude가 언제 답할지(직접 부탁 · 바로 · 하루 한 번)를 따로 고르고, 앱 저장소가 있는 맥에서는 앱 피드백을 언제 맡기고 합칠지와 한 차례 한도를 고릅니다. 알림은 설정 › 알림 쪽에 따로 있고(12/25), 이 브라우저에만 저장됩니다.
  en: One card on the Permissions and automation page. The user picks separately when Claude on this computer answers questions and instructions from records (when asked, right away, once a day), and on a Mac with the app repository when feedback is handed off and merged, and the time limit per turn. Notifications have their own Settings › Notifications page (12/25) and are saved only in this browser.
code: [apps/web/src/AgentAutoSettings.tsx, apps/web/src/AlertSettings.tsx, apps/web/src/osNotify.ts, apps/server/src/phoneAlerts.ts, apps/server/src/routes/phoneAlerts.ts, apps/web/public/offline-worker.js, apps/web/src/FeedbackAgentLine.tsx, apps/web/src/feedbackNotify.ts, apps/web/src/chatSound.ts, apps/web/src/AgentChats.tsx, apps/server/src/instructions.ts, apps/server/src/oneComputer.ts, apps/server/src/routes/settings.ts]
---
<!-- ko -->
- **자동으로 하는 일**은 카드 하나에 질문 처리 · 지시 처리 · 자동 검토와, 앱 저장소가 있는 맥이면 앱 피드백 묶음입니다(12/1 전에는 따로 된 쪽). 줄마다 설명은 한 줄이고(11/29), 자세한 동작은 이 절에 둡니다. 자동 검토는 [권한과 자동화 범위](#/about/settings/agent-permissions)에 있습니다.
- 기록의 질문 · 지시에 이 컴퓨터의 Claude가 언제 답할지를 **질문 처리** · **지시 처리** 두 줄에서 따로 고릅니다: 직접 부탁 · 바로 · 하루 한 번(하루 한 번이면 그 시각, 10/29). 하나마다 Claude 사용량이 듭니다.
  - **질문 처리**: 질문은 파일을 읽기만 합니다. 바로면 남기거나 이어 쓰는 즉시 답하고, 직접 부탁이면 다음에 일하는 에이전트가 집어 갑니다. 어느 쪽이든 기록의 반짝이(에이전트에게 보내기)로 지금 보낼 수 있습니다.
  - **지시 처리**는 예전에 기록에 남긴 지시와 에이전트가 이어 쓴 지시에 씁니다. 새 지시는 에이전트 탭 입력란에서 바로 보냅니다. 노트를 고치면 수정 검토에서 승인하고, 한 번에 하나씩 합니다.
  - 하루 한 번은 고른 시각에 모든 프로젝트에서 모아 하며, 그때 맥과 앱이 켜져 있어야 합니다.
    - 하루 한 번을 고른 컴퓨터가 둘 이상이어도 기록 하나에는 한 컴퓨터만 답합니다(12/27). 먼저 개인 저장소에 기록마다 맡는다고 적고, 1분쯤 뒤에도 그 컴퓨터가 맡고 있을 때만 답합니다. 서버로 정한 컴퓨터가 있어도 같습니다: 이 설정은 컴퓨터마다 따로라, 서버만 답하게 하면 서버에서 하루 한 번을 고르지 않았을 때 아무도 답하지 않습니다.
    - 다른 컴퓨터가 맡은 기록은 그날 다시 보지 않습니다. 맡은 컴퓨터가 답하지 못해 「대기」로 남으면 다음 날 다시 모읍니다. 맡음은 3시간 뒤 풀립니다.
    - 개인 저장소에 닿지 않으면 한 시간 동안 다시 해 보고, 그래도 안 되면 다음 날 합니다. 개인 저장소가 없으면 맡지 않고 바로 답합니다.
- 앱 저장소가 있는 맥에는 같은 카드에 **앱 피드백** 묶음이 더 있습니다.
  - 언제 맡길지: 끔 · 누를 때 · 자동. 누를 때면 피드백 화면의 「에이전트에게 맡기기」로만 맡깁니다. 자동이면 새 차례가 생길 때 · 코멘트를 저장할 때, 메모리와 CPU에 여유가 있는 만큼 에이전트 차례인 것을 가장 최근에 손댄 것부터 동시에 맡기고, 앞서 맡은 대화가 있으면 그 대화에 잇습니다. 피드백 머리줄의 「자동 처리」 스위치도 이 값을 바꿉니다.
  - 언제 합칠지: CI 초록이면 · 승인한 뒤 · 늘 내가.
  - 한 차례 한도: 10 · 20 · 30 · 60분이고, 넘으면 멈춥니다. 피드백 처리 대화에만 먹고 다른 대화에는 한도가 없습니다(12/1부터 화면 글에도 적음).
  - 에이전트 제안 검수: 앱이 검수를 저절로 여는 반복주기입니다(끔 · 2 · 3 · 4 · 6 · 8 · 12 · 24시간마다, 처음은 6시간). 아래 줄의 검수 수면시간(처음은 00:00~11:00)에는 열지 않고, 끝나는 때부터 주기를 셉니다. 계산된 검수 시각이 이름 아래에 보입니다. 끄면 수면시간 줄이 없습니다(12/28, 하루 검수 횟수를 대신함). 에이전트 제안을 켠 컴퓨터에만 보입니다([에이전트 제안과 검수](#/about/feedback/proposals)).
  - CI가 빨강이면 실패 기록을 그 대화에 두 번까지 다시 보냅니다.
  - 질문 · 제안은 답만 하고 코드는 고치지 않습니다.
  - 서버로 정한 컴퓨터가 있으면 맡기기는 서버에서 합니다. 그때 맡기기 · 합치기 · 한도 · 에이전트 제안 검수는 서버의 값이라, 여기서 바꾸면 서버가 바뀝니다.
  - 잘못 고쳤으면 피드백 화면의 「수정」이 다음 차례가 됩니다. 합친 새 버전으로 다시 시작하는 때는 [앱 업데이트](#/about/settings/updates)가 정합니다.
- **알림**(스위치)은 설정 › 알림 쪽에 있고(12/25 사용자 결정 「알림과 소리는 에이전트가 아니라 설정 다른 페이지에」, 전에는 이 카드 아래), 이 브라우저에만 저장됩니다. 앱 창을 보고 있지 않을 때 에이전트가 답을 마치거나, 허락 · 계획 승인을 기다리거나, 오류로 멈추면 맥 알림을 띄우고, 누르면 그 대화가 열립니다.
  - **이어진 안드로이드 폰**에서 「대화 알림」을 켜면, 앱을 닫고 화면을 잠가도 답할 대화가 새로 생길 때 알림이 옵니다(2027-01-02). 처음에는 끔이고, 켜면 「시험 알림」을 보내 볼 수 있습니다.
    - 알림 종이 세는 답할 대화와 같은 규칙으로 셉니다. 앱 고치기 대화도 알립니다. 답을 마친 대화와 다시 해 보면 되는 오류는 알리지 않습니다.
    - 1분 안에 답한 것은 보내지 않습니다. 켤 때 이미 기다리던 것도 보내지 않습니다.
    - 알림은 하나입니다. 「허락을 기다림 1」이나 「답할 대화 3」처럼 종류와 수만 적고, 새 알림이 앞의 것을 바꿉니다. 수는 폰에서 앱을 마지막으로 연 뒤에 알린 것 가운데 아직 답하지 않은 것입니다.
    - 누르면 그 대화가, 여럿이면 「내 차례」가 열립니다. 폰에서 앱을 열면 떠 있던 알림은 사라집니다.
    - 폰이 꺼져 있으면 알림 서버가 마지막 하나를 하루 동안 맡아 둡니다. 보내지 못하면 세 번까지 다시 보내고, 설정의 그 줄에 까닭을 보입니다.
    - 그 폰의 스위치를 끄거나 기기 목록에서 폰을 끊으면 오지 않습니다.
  - 안드로이드의 크롬은 화면이 직접 알림을 띄우지 못하게 하므로, 폰의 알림은 앱이 등록하는 서비스 워커가 띄웁니다. 피드백 알림과 소리는 앱이 열려 있는 동안에만 옵니다.
  - 관리자 앱의 피드백 알림은 새로 「확인 필요」가 된 항목마다 한 번이고, 누르면 피드백 화면이 열립니다.
  - 맥 앱 창(데스크톱 앱)도 창을 보고 있지 않으면 맥 알림을 띄웁니다(12/25 결정). 화면의 알림 코드가 브라우저 알림 대신 창의 명령 둘(허락 상태 · 알림 띄우기)을 부르고, 창이 Tauri 알림 플러그인을 부릅니다. 창은 이 명령을 이 컴퓨터 앱 서버(127.0.0.1의 그 포트)의 앱 화면에서만 받습니다. 같은 서버의 `/api/` 아래 파일(에이전트 시안 · 피드백 그림)을 연 창과 다른 컴퓨터의 서버 화면에서는 거절하고, 제목은 80자 · 본문은 200자로 자르며 1초에 하나까지만 띄웁니다(12/25 검토). 맥이 처음 알림을 띄울 때 허락을 묻고, 알림을 누르면 창이 앞으로 옵니다(그 대화로 넘어가는 것은 브라우저에서만). 그 창의 설정 › 알림은 맥 알림이 뜨지 않을 때 맥의 시스템 설정 › 알림에서 허락하라고 알립니다.
  - 이 명령이 없는 예전 판 맥 앱 창은 맥 알림이 뜨지 않습니다. 그 창의 설정 › 알림은 브라우저 사이트 설정 안내 대신, 맥 앱을 새 판으로 다시 설치하면 뜬다는 것과 그때까지 상단바의 알림 종 · 레일의 수 · 소리로 알린다는 것을 보입니다. 창이 다른 컴퓨터의 서버 화면을 띄우고 있으면 다시 설치하라는 말 대신, 그 화면에서는 맥 알림이 뜨지 않는다고 알립니다.
  - **소리**(처음에는 끔)를 켜면 대화가 새로 사용자를 기다릴 때(허락 · 계획 승인, 에이전트가 묻고 끝냄) 소리가 납니다. 답을 마친 것 · 오류 · 피드백의 알림은 소리 없이 뜨고, 소리를 끄면 모든 알림이 소리 없이 뜹니다.
    - 앱 창을 보고 있지 않으면 맥 알림(윈도우 · 리눅스는 그 OS의 알림)의 기본 알림음입니다. 실제로 나는지와 어떤 소리인지는 그 컴퓨터의 알림 설정을 따릅니다.
    - 앱 창을 보고 있거나 대화 알림을 껐거나 알림이 막혀 OS 알림이 뜨지 않으면 앱이 짧은 두 음을 냅니다.
    - 사용자가 지금 보고 있는 대화(앱 창이 앞에 있고 그 대화가 화면에 열려 있음)는 소리를 내지 않습니다.
  - 여러 대화가 3초 안에 함께 기다리거나 앱 창이 여럿이어도 한 번만 납니다. 켜는 때 앱의 두 음을 한 번 들려줍니다. 브라우저는 앱을 연 뒤 한 번 누르기 전에는 앱의 두 음을 막습니다.
### 목적
- 질문 · 지시 · 피드백을 사용자가 하나하나 맡기면 손이 많이 가고, 저절로 맡기면 사용량과 합치기를 사용자가 다스려야 합니다.
### 의도
- 에이전트가 언제 일을 집어 갈지를 일의 종류마다 고르고, 사용자를 기다리는 때에는 알립니다.
### 종결 조건
- 사용자는 자동으로 하는 일과 알림을 실제 연구에 쓴다.
- 사용자가 고른 때에 질문 · 지시 · 피드백이 에이전트에게 맡겨진다.
- 사용자는 앱 창을 보지 않을 때도 에이전트가 기다리는 것을 알림으로 안다.
### 범위 밖
- 피드백을 처리하는 규칙 자체는 [피드백](#/about/feedback/overview)이 다룹니다.
### 중단 조건
- 사용자가 모든 일을 직접 맡기는 편이 낫다고 판단할 때.
### 지킬 것
- 질문은 파일을 읽기만 합니다.
- 지시로 노트를 고치면 수정 검토에서 승인하고, 한 번에 하나씩 합니다.
- 피드백의 질문 · 제안은 답만 하고 코드는 고치지 않습니다.
- 한 차례 한도는 피드백 처리 대화에만 먹습니다.
- 이 컴퓨터의 자동 처리는 다른 컴퓨터가 먼저 맡은 항목을 건너뜁니다.
- 하루 한 번 모아 답할 때 기록 하나에는 한 컴퓨터만 답합니다.
- 알림 값은 이 브라우저에만 저장됩니다. 앱을 닫아도 오는 폰의 알림만, 보낼 열쇠와 폰의 받는 주소를 서버가 둡니다.
- 폰에 보내는 알림에는 대화 제목 · 프로젝트 이름 · 물음의 글을 넣지 않습니다.
### 결정
- **앱을 닫아도 폰에 알림을 보낸다. 답할 대화만, 연구와 앱 고치기를 모두, 1분 기다린 뒤 하나로 묶어 보낸다.** (2027-01-02)
  - 까닭: 허락이나 질문을 기다리는 대화는 답할 때까지 멈추는데, 앱을 열어 봐야만 알 수 있었다.
  - 다시 볼 때: 1분이 늦거나 잦다고 느낄 때, 밤에 온 알림이 거슬릴 때, 아이폰을 쓸 때.
  - 출처: 명세 194
- **기록의 질문 · 지시에 이 컴퓨터의 Claude가 답할 때를 직접 부탁 · 바로 · 하루 한 번으로 따로 고른다.** (2026-10-29)
- **이 부분의 줄은 설명 한 줄씩이고, 자세한 동작은 소개에 둔다.** (2026-11-29)
- **자동으로 하는 일을 권한과 자동화 범위 쪽의 카드 하나로 모으고, 한 차례 한도가 피드백 처리 대화에만 먹는다는 것을 화면 글에도 적는다.** (2026-12-01)
- **소리는 대화가 사용자를 기다릴 때만 내고, 스위치는 처음에 끈다.** 모든 알림에 소리를 내면 대화가 여럿일 때 시끄럽다. (2026-12-23)
- **앱 창을 보지 않을 때의 소리는 OS 기본 알림음에 맡긴다.** 다른 앱의 알림과 소리가 같고 컴퓨터의 알림 설정을 따른다. (2026-12-23)
- **클라우드 정기 작업에 피드백을 맡기는 스위치를 없앤다([자동 처리](#/about/feedback/auto-handling)의 11/5 · 11/20 결정을 대신함).** (2026-12-27)
  - 까닭: 그 정기 작업은 개인 저장소를 읽어, 비공개 내용을 클라우드에 보내지 않는다는 원칙에 맞지 않는다.
  - 다시 볼 때: 맥이 모두 꺼진 동안에도 피드백을 처리해야 할 때.
  - 출처: #1863, 사용자 「정기작업 스위치는 없애고, 내가 클라우드 정기작업도 없앨게.」

<!-- en -->
- **Automatic work** is one card with Questions, Instructions, Automatic review and, on a Mac with the app repository, an App feedback group (before 12/1, a page of its own). Each row has one line of description (11/29), and the detailed behavior is in this section. Automatic review is described in [Permissions and automation](#/about/settings/agent-permissions).
- When Claude on this computer answers questions and instructions from records is set separately in the **Questions** and **Instructions** rows: when asked, right away, or once a day (at a chosen time, 10/29). Each one uses Claude usage.
  - **Questions**: questions only read files. With Right away it answers as soon as the user leaves or continues one; with When asked the next agent at work picks them up. Either way the user can send one now with the sparkle (Send to agent) on the record.
  - **Instructions** covers instructions left in records earlier and ones an agent continued. New instructions go straight from the Agent tab input box. Note changes wait for the user's approval in Edit review, and one runs at a time.
  - Once a day collects them from every project at the chosen time, and the Mac and the app must be running then.
    - Even when two or more computers are set to Once a day, only one computer answers each record (12/27). It first writes in the personal repository that it takes the record, and answers only if it still holds it about a minute later. This is the same when a server computer is set: this setting is separate on each computer, so if only the server answered, nobody would answer when the server is not set to Once a day.
    - A computer does not look again that day at a record another computer took. If that computer could not answer and the record is still waiting, it is collected again the next day. A take lapses after 3 hours.
    - When the personal repository cannot be reached, the app keeps trying for an hour, then leaves it for the next day. Without a personal repository it answers right away, taking nothing.
- On a Mac with the app repository the same card also has an **App feedback** group.
  - When to hand off: Off, When I press, Automatic. When I press hands off only through Hand to agent on the Feedback screen. Automatic hands off agent's-turn items when a new turn appears or a comment is saved, as many at once as free memory and CPU allow, the most recently touched first, continuing an earlier conversation if there is one. The Auto handling switch on the Feedback header row changes this value too.
  - When to merge: When CI is green, After I approve, Always me.
  - Time limit per turn: 10, 20, 30 or 60 minutes; it stops past that. It applies only to feedback conversations, and other conversations have no limit (the screen says so since 12/1).
  - Agent proposal screening: how often the app opens a screening by itself (off, or every 2, 3, 4, 6, 8, 12 or 24 hours; 6 at first). None opens in the Screening sleep hours of the row below (00:00 to 11:00 at first), and the interval counts from their end. The calculated screening times show under the name. When it is off, the sleep hours row is hidden (12/28, replaces the number of screenings a day). It shows only on a computer where Agent proposals is on ([Agent proposals and screening](#/about/feedback/proposals)).
  - When CI is red, the failure log goes back to that conversation up to twice.
  - Questions and suggestions are only answered, without code changes.
  - When a server computer is set, hand-off happens on the server. Hand off, Merge, the limit and Agent proposal screening are then the server's values, so changing them here changes the server.
  - If a fix is wrong, Revise on the Feedback screen makes it the next turn. When the app restarts with a merged version is set by [App updates](#/about/settings/updates).
- **Notifications** (switches) are on the Settings › Notifications page (user decision 12/25: notifications and sound belong on their own settings page, not under Agents; before, they were below this card) and are saved only in this browser. When the user is not looking at the app window, a Mac notification appears when an agent finishes its reply, waits for approval or a plan, or stops with an error; clicking it opens the conversation.
  - On a **connected Android phone**, turning on Conversation alerts brings a notification when a new conversation needs an answer, even with the app closed and the screen locked (2027-01-02). It starts off, and once on, "Test notification" sends one to try.
    - It counts conversations to answer by the same rule as the notice bell. App-fix conversations are included. Finished conversations and errors that a retry clears are not.
    - What the user answers within a minute is not sent, nor is what already waited when it was turned on.
    - There is one notification. It gives only the kind and the count, such as "Waiting for permission 1" or "3 conversations to answer", and a new one replaces the last. The count is what was notified since the app was last opened on the phone and is still not answered.
    - Tapping it opens the conversation, or Your turn when there are several. Opening the app on the phone clears it.
    - While the phone is off, the notification server keeps the last one for a day. When sending fails, the app tries up to three more times and shows why on that row in Settings.
    - It stops when the switch on that phone is turned off or the phone is disconnected in the device list.
  - Chrome on Android does not let a page show a notification itself, so the service worker that the app registers shows the phone's notifications. Feedback alerts and the sound come only while the app is open.
  - In the maintainer's app, Feedback alerts come once for each item that newly needs the user's review, and open the Feedback page.
  - The Mac app window (desktop app) also shows Mac notifications when the window is not in view (12/25 decision). The screen's alert code calls two window commands (permission state, show a notification) instead of browser notifications, and the window calls the Tauri notification plugin. The window takes these commands only from the app page of this computer's app server (127.0.0.1 on its port). It refuses them from a window showing a file under `/api/` of the same server (agent mockups, feedback pictures) and from another computer's server screen, cuts the title to 80 and the body to 200 characters, and shows at most one a second (12/25 review). macOS asks for permission the first time the app shows one, and clicking a notification brings the window to the front (opening that conversation works only in a browser). In that window Settings › Notifications says to allow notifications in the Mac's System Settings › Notifications if none show.
  - An older Mac app window without these commands shows no Mac notifications. There Settings › Notifications, instead of pointing to the browser's site settings, says that installing the new build of the Mac app brings them and that until then alerts come through the bell on the top bar, the counts on the rail and the sound. When the window shows another computer's server screen, it says instead that Mac notifications do not show on that screen.
  - **Sound** (off at first) makes a sound when a conversation newly waits for the user (approval, a plan, or the agent asked and stopped). Notifications for finished replies, errors and feedback appear silently, and with Sound off every notification is silent.
    - When the user is not looking at the app window, it is the default sound of the Mac notification (on Windows and Linux, of that OS's notification). Whether it plays and which sound it is follow that computer's notification settings.
    - When no OS notification appears (the user is looking at the app window, Conversation alerts is off, or notifications are blocked), the app plays two short tones.
    - The conversation the user is looking at (the app window is in front and that conversation is open on screen) makes no sound.
  - Several conversations waiting within 3 seconds, or several app windows, make one sound. Turning it on plays the app's two tones once. The browser blocks the app's tones until the user clicks or types once after opening the app.
### Purpose
- Handing over every question, instruction and feedback item by hand is a lot of work, and handing them over on their own means the user has to keep usage and merging in check.
### Intent
- Pick, for each kind of work, when agents pick it up, and notify the user when an agent waits for them.
### Done when
- The user actually uses Automatic work and notifications in their research.
- Questions, instructions and feedback are handed to agents at the time the user picked.
- The user learns from a notification that an agent is waiting, even when not looking at the app window.
### Out of scope
- The rules for handling feedback belong to [Feedback](#/about/feedback/overview).
### Stop when
- The user decides it is better to hand over all work by hand.
### Keep
- Questions only read files.
- Note changes from instructions wait for approval in Edit review, and one runs at a time.
- Feedback questions and suggestions are only answered, without code changes.
- The time limit per turn applies only to feedback conversations.
- Automatic handling on this computer skips items another computer claimed first.
- When records are answered once a day, only one computer answers each record.
- Notification values are saved only in this browser. Only for the phone notifications that come with the app closed, the server keeps the sending key and the phone's receiving address.
- A notification sent to the phone never carries a conversation title, a project name or the text of a question.
### Decisions
- **Notifications reach the phone even with the app closed: only conversations to answer, both research and app fixes, sent as one after a minute's wait.** (2027-01-02)
  - Why: a conversation that waits for a permission or an answer stops until the user answers, and only opening the app showed it.
  - Revisit when: a minute feels late or too frequent, notifications at night are a nuisance, or the user uses an iPhone.
  - Source: spec 194
- **When Claude on this computer answers questions and instructions from records is picked separately: when asked, right away, or once a day.** (2026-10-29)
- **Each row in this part has one line of description, and the detailed behavior goes in the About.** (2026-11-29)
- **Automatic work becomes one card on the Permissions and automation page, and the screen says that the time limit per turn applies only to feedback conversations.** (2026-12-01)
- **The sound plays only when a conversation waits for the user, and its switch starts off.** A sound for every notification is noisy with several conversations. (2026-12-23)
- **When the user is not looking at the app window, the sound is the OS default notification sound.** It matches other apps' notifications and follows the computer's notification settings. (2026-12-23)
- **Remove the switch that gives feedback to a cloud scheduled task (replaces the 11/5 and 11/20 decisions of [auto handling](#/about/feedback/auto-handling)).** (2026-12-27)
  - Why: that task reads the personal repository, which breaks the principle that private content does not go to the cloud.
  - Revisit when: feedback has to be handled while every Mac is off.
  - Source: #1863, the user's decision 12/27
