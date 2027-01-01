---
id: app-view
card: extension
tier: optional
attaches: [layout/agents]
title: { ko: 앱 화면 보기, en: App view }
summary:
  ko: 앱 안의 에이전트가 지금 도는 앱의 실제 화면을 그림으로 봅니다. 앱이 보이지 않는 크롬을 따로 띄워 보기 전용으로 열므로 내 화면은 움직이지 않고, 저장 · 승인 · 삭제는 되지 않습니다.
  en: Agents inside the app see the real screens of the running app as pictures. The app opens a separate hidden Chrome that can only read, so your own window does not move and nothing is saved, approved or deleted.
code:
  - packages/core/src/plugins/app-view/index.ts
  - packages/core/src/contract/appView.ts
  - apps/server/src/plugins/app-view/**
  - apps/web/src/plugins/app-view/index.tsx
---
<!-- ko -->
- 도구는 `app_look` 하나입니다. 화면의 주소와 창의 크기를 주면 그림을 받습니다. 대화에 카드를 놓는 `screen_show`와 다릅니다.
- 찍기 전에 할 걸음(`steps`)을 열 개까지 줄 수 있습니다: 이름으로 누르기, 자리로 누르기, 스크롤. 메뉴를 펼치고 아래쪽을 볼 때 씁니다. 부를 때마다 화면을 처음부터 다시 엽니다. 진짜 앱에서는 글을 입력하지 못합니다.
- **예시 앱**(2027-01-01): 저장 · 승인 · 삭제까지 눌러 볼 일은 예시 자료만 든 임시 앱에서 합니다(`example`). 도는 앱과 같은 버전을 따로 하나 더 띄우고, 거기서는 글도 입력합니다. 저장한 것은 다음에 열 때도 남습니다. 5분 동안 쓰지 않으면 앱과 자료가 함께 사라집니다. 여러 대화가 예시 앱 하나를 함께 씁니다.
  - 맥에서만, 저장소로 깐 앱에서만 됩니다. 내려받은 앱에는 예시 자료가 들어 있지 않습니다.
- 대화의 과정에는 연 주소와 누른 것이 한 줄로 남습니다(예: `#/settings › 「문서」 › ↓600`). 예시 앱이면 맨 앞에 「예시 앱」이라고 적습니다. 이 이름은 화면 언어를 따릅니다(영어 화면에서는 "Example app").
- 앱이 도는 컴퓨터에 크롬(또는 Chromium · Edge)이 깔려 있어야 합니다. 앱이 받아 오지는 않습니다. 맥북이나 폰으로 앱을 볼 때도 앱이 도는 컴퓨터가 찍습니다.
- 크롬은 처음 볼 때 뜨고, 2분 동안 쓰지 않으면 닫힙니다.
### 목적
- 에이전트가 메뉴와 단추의 자리를 직접 보고 맞게 안내하고, 사용자가 말하는 화면의 문제를 이해하게 합니다.
### 끄면 달라지는 것
- 설정 › 확장 기능의 「앱 화면 보기」 스위치로 이 컴퓨터에서 켜고 끕니다. 끄면 도구와 대화 안내의 한 줄이 빠집니다.
- 쓰던 컴퓨터와 새 설치 모두 처음에는 꺼져 있습니다. 사용자가 켜야 에이전트에게 도구가 보이고, 크롬도 그 뒤에 뜹니다.
### 지킬 것
- 크롬에 앱의 열쇠를 주지 않습니다. 크롬은 보기 전용 입구로만 들어오고, 입구가 앱 안에서 대신 부릅니다.
- 입구는 읽는 요청(GET · HEAD)만 지나가게 합니다. 화면의 단추를 숨기는 것으로 대신하지 않습니다. 에이전트가 저장 · 승인 · 삭제 · 보내기를 눌러도 입구가 거절하고, 거절한 주소를 에이전트에게 알립니다.
- 누르기가 입구를 거치지 않고 창 밖에 닿지 않게 합니다(`press.ts`): 클립보드, 다른 프로그램을 여는 링크, 새 창, 인쇄, 내려받기, 파일 고르기, 마이크와 화면 찍기. 브라우저의 확인 창은 「취소」로 닫습니다. 예시 앱에서는 「확인」으로 받아 진행하고, 무엇에 답했는지 에이전트에게 알립니다. 작업물 · 시안의 웹 쪽(틀) 안은 누르지 않습니다.
- 크롬의 모든 연결은 입구의 포트로만 갑니다. 인터넷과 이 컴퓨터의 다른 포트에 닿지 못합니다.
- 읽는 요청이라도 무언가를 적거나 비밀을 주는 주소는 막습니다(`hidden.ts`). 읽는 주소를 새로 만들 때 읽으면서 무언가를 바꾸면 여기에 더합니다. 이름이 비밀 · 계정 · 설정처럼 보이는 주소는 시험이 어느 쪽인지 정하게 합니다. 에이전트의 도구가 비밀을 빼고 전하는 주소도 막습니다. 이 입구는 그 도구를 거치지 않습니다.
- 누가 열든 앱이 스스로 하는 정돈은 일어날 수 있습니다: 밖에서 고친 작업물을 새 판으로 담기, 개인 저장소 받기, 그림의 미리보기 만들기.
- 계정과 기기 · 폰 연결 화면은 찍지 않습니다. 누른 것이 그 화면을 열면 거기서 멈추고 그림을 주지 않습니다.
- 에이전트에게 크롬이나 입구의 주소를 주지 않습니다. 크롬은 포트를 열지 않고 파이프로만 움직입니다. 격리된 대화가 도는 앱에 직접 닿지 못하게 한 결정은 그대로입니다.
- 사용자가 보고 있는 화면을 움직이지 않습니다.
- 예시 앱은 맥의 격리 안에서만 띄웁니다(`example.ts`). 임시 폴더에만 쓰고, 앱의 코드와 임시 폴더 밖의 내 파일은 읽지 못합니다. 인터넷과 진짜 앱에 닿지 못하고, node와 git 말고는 프로그램을 띄우지 못합니다. 도는 앱의 열쇠와 환경 변수를 물려주지 않습니다. 격리를 걸 수 없으면 띄우지 않습니다.
- 앱은 그림을 파일로 남기지 않습니다. 그림은 그 대화의 AI 회사로 보내지고, 대화 엔진이 이 컴퓨터에 두는 기록에는 남을 수 있습니다.
- 앱 밖의 에이전트와, 다른 대화의 결론을 보지 않아야 하는 검산 · 증명 검토 대화에는 이 도구를 주지 않습니다.
### 결정
- **에이전트가 도는 앱의 화면을 본다. 진짜 앱은 보기 전용이고, 볼 때마다 묻지 않는다.** (2027-01-01)
  - 까닭: 에이전트가 화면 이름만 알고 모습을 몰라 메뉴 자리를 잘못 안내했다. 사용자의 브라우저가 찍어 보내는 방법은 찍을 때마다 화면이 멈추고, 앱 창이 열려 있어야 하며, 에이전트가 화면을 옮겨 볼 수 없어 고르지 않았다.
  - 다시 볼 때: 진짜 앱에서 저장까지 해 보아야 하는 일이 생길 때.
  - 출처: 2027-01-01 시안 카드에서 사용자가 고름
- **처음에는 어디서나 꺼 두고, 사용자가 켠다.** (2027-01-01)
  - 까닭: 그림에 실제 연구 화면이 담겨 AI 회사로 간다. 업데이트만으로 켜지지 않게 한다.
  - 다시 볼 때: 실험을 마치고 기본 기능으로 올릴 때.
  - 출처: 2027-01-01 사용자의 말 「지금 설정 카드로 키는 것을 제안해줘.」를 이렇게 읽음
- **사용자가 찍는 화면 녹화([입력란](#/about/agents/chat-input)의 ＋ 메뉴)는 영상 대신 바뀐 장면을 모은 그림으로 붙인다.** (2027-01-01)
  - 까닭: Claude와 Codex는 동영상을 받지 않고 그림만 받는다. 예시 앱에서 10초 동안 바꾼 다섯 가지를 앱이 모두 골라냈다.
  - 다시 볼 때: 쓰는 에이전트가 동영상을 받게 될 때, 또는 바뀐 장면을 자주 놓칠 때.
  - 출처: 2027-01-01 시안 카드에서 사용자가 「이대로 만들기」를 고름

<!-- en -->
- There is one tool, `app_look`. It takes the address of a screen and a window size and returns a picture. It is not `screen_show`, which puts a card in the conversation.
- It takes up to ten `steps` before the picture: press by name, press at a point, or scroll. Use them to open a menu or see further down. Every call opens the screen from the start. It cannot type text in the real app.
- **The example app** (2027-01-01) is where agents try saving, approving and deleting (`example`). It is a second copy of the running version with example data only, and it takes typed text. What was saved is still there the next time it is opened. After five minutes without use the app and its data are gone. All conversations share one example app.
  - It works only on a Mac and only in an app installed from the repository. The downloaded app has no example data.
- The conversation's process keeps one line with the address and what was pressed (for example `#/settings › 「Documents」 › ↓600`). For the example app the line starts with "Example app". The name follows the screen language.
- Chrome (or Chromium or Edge) must be installed on the computer the app runs on. The app does not download it. When you use the app from a laptop or a phone, the computer the app runs on still takes the picture.
- Chrome starts at the first look and closes after two minutes without use.
### Purpose
- Agents see where a menu or button really is before they guide you, and understand a problem you describe on a screen.
### When off
- Turn it on or off on this computer with the "App view" switch in Settings › Extensions. When it is off, the tool and its line in the conversation instructions go away.
- It starts off everywhere, on a computer already in use and on a new install. Agents see the tool, and Chrome can start, only after the user turns it on.
### Keep
- Chrome never gets the app key. It enters only through a view-only entrance, which calls the app on its behalf.
- The entrance lets only read requests (GET, HEAD) through. Hiding buttons on the screen does not replace this. When an agent presses save, approve, delete or send, the entrance refuses it and the agent is told which address was refused.
- A press must not reach outside the window without passing the entrance (`press.ts`): the clipboard, links that open another program, new windows, printing, downloads, choosing a file, the microphone and screen capture. Browser dialogs are answered with Cancel. In the example app they are answered with OK, the step goes on, and the agent is told which question was answered. Web pages inside a frame (outputs, mockups) are not pressed.
- Every connection of Chrome goes to the port of the entrance. It reaches neither the internet nor other ports of this computer.
- Read addresses that write something or return secrets are blocked too (`hidden.ts`). When a new read address changes something as it is read, add it there. For names that look like secrets, accounts or settings, a test asks which side they belong to. Addresses whose secrets are removed only by an agent tool are blocked too, because this entrance does not go through that tool.
- Upkeep the app does by itself whoever opens a screen can still happen: keeping a new version of an output edited elsewhere, pulling the personal repository, and making a preview of a figure.
- Account, device and phone link screens are not captured. When a press opens one of them, it stops there and gives no picture.
- Agents get neither Chrome nor the address of the entrance. Chrome opens no port and is driven only through a pipe. The decision that isolated conversations cannot reach the running app directly stays.
- The window the user is looking at does not move.
- The example app runs only inside the macOS sandbox (`example.ts`). It writes only to its temporary folder, and of your files it reads only the app's code and that folder. It reaches neither the internet nor the real app, and starts no program but node and git. It does not inherit the running app's key or environment variables. Where the sandbox is not available, it does not start.
- The app does not save the pictures as files. A picture goes to the AI company of that conversation and can stay in the record the conversation engine keeps on this computer.
- Agents outside the app do not get this tool, nor do re-computation and proof review conversations, which must not see the conclusions of other conversations.
### Decisions
- **Agents see the screens of the running app. The real app is view-only, and they are not asked each time.** (2027-01-01)
  - Why: agents knew only the names of screens, not their look, and pointed the user to the wrong place. Having the user's browser take the picture was not chosen: it freezes the window each time, needs an open app window, and the agent cannot move around.
  - Revisit when: a task needs to save in the real app to be checked.
  - Source: chosen by the user on the mockup card, 2027-01-01
- **It starts off everywhere, and the user turns it on.** (2027-01-01)
  - Why: the pictures show real research screens and go to an AI company. An update alone must not turn it on.
  - Revisit when: the experiment ends and it becomes a regular feature.
  - Source: our reading of the user's words on 2027-01-01, asking for a settings card that proposes turning it on
- **A screen recording made by the user (the ＋ menu of the [input box](#/about/agents/chat-input)) attaches as images of the moments that changed, not as a video.** (2027-01-01)
  - Why: Claude and Codex take images but no video. In the example app the app picked out all five changes made in 10 seconds.
  - Revisit when: the agents in use accept video, or changed moments are missed often.
  - Source: chosen by the user on the mockup card, 2027-01-01
