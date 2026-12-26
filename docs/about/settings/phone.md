---
id: phone
card: feature
tier: core
status: done
definition: layout/settings
component: 여러 기기와 폰
title: { ko: 폰에서 보기, en: On your phone }
goal:
  ko: 사용자는 집 밖에서도 폰으로 이 컴퓨터의 앱을 열어, 자기 차례에 답하고 노트를 읽고 에이전트와 대화한다.
  en: Even away from home the user opens this computer's app on their phone, answers Your turn, reads notes and talks with agents.
summary:
  ko: 이 컴퓨터의 앱을 폰 · 아이패드 브라우저로 엽니다. Tailscale(내 기기끼리만 이어 주는 사설망)을 쓰므로 바깥 인터넷에는 열리지 않고, 집 밖에서도 됩니다. 폰에서는 읽기, 피드백 답, 기록 메모, 에이전트 대화를 하고, 처음 열면 내 차례가 뜹니다.
  en: Opens this computer's app in the browser of the user's phone or iPad. It uses Tailscale (a private network that joins only the user's own devices), so it is not open to the outside internet, and it works away from home too. On the phone the user reads, answers feedback, writes record memos and talks with agents, and the first screen is Your turn.
code: [apps/web/src/PhoneSettings.tsx, apps/server/src/phone.ts, apps/server/src/routes/phone.ts, apps/server/src/hostGuard.ts, apps/web/src/phone/PhoneTabs.tsx, apps/web/src/phone/PhoneTurns.tsx, apps/web/src/phone/PhoneProjects.tsx, apps/web/src/phone/PhoneChats.tsx, apps/web/src/phone/PhoneMemo.tsx, apps/web/src/api/phone.ts, apps/web/src/phone/Sheet.tsx, apps/web/src/phone/turns.ts, apps/web/src/phoneLayout.ts]
---
<!-- ko -->
- 폰에서 보기는 설정 › 고급 아래에 있고, 여러 기기로 쓰기가 켜져 있을 때만 보입니다.
- **폰에서 보기** 스위치를 켜면 맥이 `tailscale serve`로 이 앱을 `https://<맥 이름>.<tailnet>.ts.net`에 걸고, 그 주소 · 복사 · QR을 보입니다. 폰에 Tailscale 앱을 깔고 같은 계정으로 로그인한 뒤 QR을 찍으면 열리고, 「홈 화면에 추가」로 앱처럼 둡니다.
- 서버는 그대로 맥 안 주소에서만 받고, Tailscale이 전해 준 요청 가운데 이 컴퓨터와 같은 계정에서 온 것만 받습니다.
- QR에는 한 번만, 10분 동안 쓸 수 있는 번호가 들어 있습니다. 폰마다 처음 한 번 QR로 열면 그 폰이 앱의 열쇠를 받아, 그 뒤로는 주소로 열립니다. 다른 폰은 「새 QR 만들기」를 누르고 찍습니다. 열쇠는 [앱으로 열기](#/about/settings/desktop-app)에 있습니다.
- 맥에 Tailscale이 없거나 꺼져 있으면 그렇다고 알리고 받을 곳을 가리킵니다. 처음 한 번 tailnet에서 HTTPS를 허락해야 하면 그 쪽으로 가는 링크를 보입니다. 맥이 잠자면 폰에서도 열리지 않으니 늘 켜 두는 컴퓨터에서 켭니다.
- 맥을 켤 때 Tailscale이 앱보다 늦게 켜져도 됩니다. 앱이 Tailscale이 준비될 때까지 다시 확인하고(처음 5초 뒤, 길어도 1분마다), 준비되면 폰에서 열립니다.
- 폰에서는 읽기, 피드백 답, 기록 메모, 에이전트 대화를 합니다. 폰 폭(600px 아래)에서는 탭 넷(차례 · 프로젝트 · 대화 · 설정)이 있고, 폰으로 처음 열면 **내 차례**가 뜹니다. [앱 문서](#/about/settings/app-docs)는 설정 › 앱 기본정보에서 엽니다.
- **내 차례**는 모든 프로젝트에서 사용자를 기다리는 것을 카드로 모은 한 목록입니다: 피드백 답 · 에이전트 질문 · 지시 결과 · 수정 검토, 지식 라이브러리의 에이전트 질문 · 지시, 그리고 맨 아래에 알림 종의 나머지 답할 것(허락을 기다리는 대화 · 라이브러리 점검 · 저장소 등). 맨 아래 카드는 누르면 처리하는 화면으로 갑니다. 결정이 필요한 카드가 종류 차례로 놓입니다.
  - 글 없이 끝나는 답(승인 · 진행 · 중단)은 카드에서 바로 누릅니다. 보내는 동안 그 카드의 단추는 꺼집니다. 질문 · 재처리와 기록 · 작업은 카드를 눌러 시트에서 답합니다.
  - 결정을 묻는 피드백 답은 **질문 · 중단 · 진행** 셋(피드백 답의 종류 그대로), 작업은 **의견 보내기 · 승인**입니다. 의견 보내기는 카드 안 한 줄 입력란이고, 시트의 작업 카드와 같은 판단입니다. 카드의 다른 곳을 누르면 시트에서 보고서를 읽습니다.
  - 반영이 끝난 피드백과 완료 조건을 통과한 작업은 그 아래 옅은 **확인만** 줄로 하나씩 이어지고, 줄마다 승인합니다. 「확인만 모두 승인」은 확인 창 없이 한꺼번에 승인합니다.
  - 맨 위 수 줄은 「결정 n · 확인 n」이고, 「차례」 탭의 수는 결정 필요만 셉니다. 이 수는 맥 상단바 알림 종의 답할 것 수와 같습니다([알림 종과 배너](#/about/f-common/notices)).
- **프로젝트** 탭은 프로젝트 목록(「내 차례」 수와 노트 상태 수) → 프로젝트 안(주제 · 기록 · 작업 · 대화) → 주제의 노트 목록이고, 노트를 누르면 읽기 화면으로 열립니다. 기록은 맥의 오른쪽 기록 칸과 같은 목록이고, 「고쳐서 승인」은 그 자리에서 창을 엽니다. 대화는 주 대화가 맨 위입니다. 폰의 노트 화면에는 수정 · 컴파일이 없고(본문도 눌러서 고쳐지지 않습니다), 코멘트는 남깁니다.
- 폰 폭에서는 작은 단추(상단바 · 카드의 답하기 · 완료 · 더 보기 · 별 · 「더 보기」 · 할 일 완료 칸)가 보이는 것보다 넓게 눌립니다. 이웃 단추를 덮지 않는 만큼만 넓힙니다.
- 아래에서 올라온 시트는 바깥 · × · 뒤로 가기 · Esc로 닫힙니다. 카드의 「질문」으로 열면 의견 종류가 질문으로 골라져 있습니다. 자동 처리를 켰으면 종류 없이 대화에 바로 묻습니다(12/23).
- **대화** 탭은 메신저처럼 대화 목록이 먼저이고, 줄을 누르면 맥과 같은 대화가 이어지며, 새 대화는 시트에서 씁니다.
- **＋ 메모**는 프로젝트 기록(메모 · 할 일 · 질문)을 남기고, 지금 보는 프로젝트가 먼저 골라져 있습니다(끝난 프로젝트여도). 읽는 화면에서는 오른쪽 아래에 떠 있고, 「차례」에서는 맨 위 수 줄에 있습니다. 저장하지 않고 닫은 메모는 다시 열면 남아 있습니다. 승인 · 판정 단추가 있는 화면(작업 문서 · 수정 검토 · 흐름)과 입력란이 있는 화면(대화 · 기록)에는 띄우지 않습니다.
### 목적
- 연구실 밖에서는 사용자의 판단을 기다리는 일과 에이전트 대화에 닿을 수 없어, 맥 앞에 돌아올 때까지 일이 멈춥니다.
### 의도
- 이 컴퓨터의 앱을 사용자의 기기끼리만 이어 주는 사설망으로 폰에 열고, 폰에서는 답하기 · 읽기 · 메모 · 대화만 합니다.
### 종결 조건
- 사용자는 폰에서 보기를 실제 연구에 쓴다.
- 사용자는 집 밖에서 폰으로 「내 차례」의 결정에 답한다.
- 사용자는 폰에서 맥과 같은 에이전트 대화를 이어 쓴다.
### 범위 밖
- 폰의 노트 화면에서는 수정 · 컴파일을 하지 않습니다.
- 앱을 바깥 인터넷에 열지 않습니다.
### 중단 조건
- 사용자가 폰에서 앱을 열 일이 없다고 판단할 때.
### 지킬 것
- 바깥 인터넷에는 열지 않습니다. 서버는 맥 안 주소에서만 받고, Tailscale이 전한 요청 가운데 같은 계정에서 온 것만 받습니다.
- 폰에서 보기는 여러 기기로 쓰기가 켜져 있을 때만 보입니다.
- 「차례」 탭의 수는 결정 필요만 셉니다.
- 보내는 동안 카드의 답 단추는 꺼져, 한 번만 보냅니다.
### 결정
- **Tailscale로 이 컴퓨터의 앱을 폰에서 연다.** (2026-10-31)
  - 출처: #337
- **폰 폭에서는 탭 넷을 두고, 처음 화면은 「내 차례」다. 프로젝트 탭과 노트 읽기(#343), 메신저 모양 대화 목록과 ＋ 메모(#344)를 둔다.** (2026-10-31)
  - 출처: #342
- **끝난 프로젝트에도 ＋ 메모를 쓰고, 카드 답은 한 번만 보낸다.** (2026-11-02)
  - 출처: #360
- **「내 차례」를 결정 필요 · 확인만 두 묶음으로 나누고, 확인만은 그 자리에서 승인한다. 수는 결정 필요만 센다.** (2026-11-23)
- **「내 차례」에 지식 라이브러리의 에이전트 질문 · 지시를 맨 아래에 둔다.** (2026-11-27)
  - 출처: #759
- **「켜기 · 끄기」 버튼을 폰에서 보기 스위치로 바꾼다.** (2026-11-29)
- **「내 차례」를 묶음 머리 없는 한 목록으로 두고, 결정이 필요한 카드를 종류 차례로 놓는다. 「확인만 모두 승인」을 수 줄 오른쪽에 둔다.** (2026-11-30)
- **폰 「내 차례」 · 프로젝트 카드를 카드 틀로 맞춘다.** (2026-12-01)
  - 출처: #937, 「카드 통일」
- **폰에서 보기는 여러 기기로 쓰기가 켜져 있을 때만 보인다.** (2026-12-02)
  - 출처: #979
- **＋ 메모를 승인 · 판정 단추가 있는 화면에 띄우지 않고, 「차례」에서는 수 줄로 옮긴다.** (2026-12-22)
  - 까닭: 떠 있는 버튼이 주장 카드의 「승인」을 가렸다.
  - 다시 볼 때: 폰의 승인 단추가 화면 아래에 고정될 때.
  - 출처: 앱 화면 점검

<!-- en -->
- On your phone is under Settings › Advanced and shows only while Use on several devices is on.
- Turning the **On your phone** switch on makes the Mac publish this app at `https://<mac name>.<tailnet>.ts.net` with `tailscale serve`, and shows that address, Copy and a QR code. Install the Tailscale app on the phone, sign in with the same account and scan the QR code to open it; "Add to Home Screen" keeps it like an app.
- The server still listens only on the Mac's own address, and of the requests Tailscale passes on, it accepts only those from the same account as this computer.
- The QR code holds a code that works once, within 10 minutes. Opening it once on each phone gives that phone the app key, and after that the address opens by itself. For another phone, press "Make a new QR code" and scan it. The key is described in [Open as an app](#/about/settings/desktop-app).
- If the Mac has no Tailscale or it is off, the app says so and points to where to get it. If HTTPS must be allowed once on the tailnet, it shows a link to that page. When the Mac sleeps it does not open on the phone either, so turn it on on a Mac that stays on.
- Tailscale may start later than the app when the Mac starts. The app checks again until Tailscale is ready (first after 5 seconds, then at most a minute apart), and then it opens on the phone.
- On the phone the user reads, answers feedback, writes record memos and talks with agents. At phone width (under 600px) there are four tabs (Turn · Projects · Chats · Settings), and the first time the user opens it on a phone, **Your turn** shows. [App docs](#/about/settings/app-docs) opens from Settings › About the app.
- **Your turn** is one list of cards for what waits for the user in all projects: feedback answers, agent questions, instruction results and edit reviews, agent questions and instructions from the knowledge library, and at the bottom the bell's other things to answer (conversations waiting for permission, library checks, repositories and so on). A card at the bottom opens the screen where the user handles it. Cards that need a decision come in order of kind.
  - Answers that need no text (Approve · Proceed · Stop) are pressed right on the card. While one is being sent, that card's buttons are off. Questions, returns, records and tasks are answered in a sheet opened from the card.
  - A feedback answer that asks for a decision has three buttons, **Question · Stop · Proceed** (the kinds of feedback answer as they are), and a task has **Send comment · Approve**. Send comment is a one-line input inside the card and is the same decision as the task card in the sheet. Clicking elsewhere on the card opens the report in the sheet.
  - Feedback that has shipped and tasks that passed their done conditions follow below as faint **Review only** rows, approved one by one. "Approve all review-only" approves them all at once without a confirm dialog.
  - The count row at the top reads "Decide n · Review n", and the count on the Turn tab counts only what needs a decision. It equals the number of things to answer in the Mac's notice bell ([Notice bell and banners](#/about/f-common/notices)).
- The **Projects** tab goes project list (Your turn counts and note status counts) → inside a project (topics · records · tasks · conversations) → a topic's note list, and a note opens in the reading view. Records are the same list as the Mac's right records panel, and “Edit and approve” opens its dialog in place. In conversations the main conversation comes first. The phone's note screen has no edit or compile (tapping the text does not edit it either); comments still work.
- At phone width small buttons (the top bar, Reply · Done · More and the star on cards, "more" links, the to-do check box) respond in a wider area than they look. The area never covers a neighbouring button.
- A sheet from the bottom closes by tapping outside, ×, going back or Esc. Opened with a card's Question button, the kind of answer starts on Question. With auto handling on, the user asks right in the conversation without a kind (12/23).
- The **Chats** tab lists conversations first, like a messenger; a row continues the same conversation as on the Mac, and a new conversation is written in a sheet.
- **＋ Memo** leaves a project record (memo · to-do · question), with the project the user is looking at chosen first (even a finished one). A memo closed without saving is still there when the sheet opens again. It floats at the bottom right on reading screens and sits in the count row on Turn. It does not float on screens with approve or verdict buttons (task document, edit review, Flow) or with their own input (conversations, records).
### Purpose
- Away from the lab the user cannot reach the work waiting for their decision or their agent conversations, so work stops until they are back at the Mac.
### Intent
- Open this computer's app on the phone through a private network that joins only the user's own devices, and on the phone only answer, read, write memos and talk.
### Done when
- The user actually uses On your phone in their research.
- Away from home the user answers a decision in Your turn on the phone.
- On the phone the user continues the same agent conversation as on the Mac.
### Out of scope
- The phone's note screen does not edit or compile.
- The app is not opened to the outside internet.
### Stop when
- The user decides there is no need to open the app on the phone.
### Keep
- It is never opened to the outside internet. The server listens only on the Mac's own address and accepts, of the requests Tailscale passes on, only those from the same account.
- On your phone shows only while Use on several devices is on.
- The count on the Turn tab counts only what needs a decision.
- A card's answer buttons are off while sending, so an answer is sent once.
### Decisions
- **This computer's app opens on the phone through Tailscale.** (2026-10-31)
  - Source: #337
- **At phone width there are four tabs and the first screen is Your turn. The Projects tab with note reading (#343) and a messenger-style chat list with ＋ Memo (#344) are added.** (2026-10-31)
  - Source: #342
- **＋ Memo works in finished projects too, and a card answer is sent only once.** (2026-11-02)
  - Source: #360
- **Your turn splits into needs a decision and review only, and review only is approved in place. The count counts only what needs a decision.** (2026-11-23)
- **Agent questions and instructions from the knowledge library go at the bottom of Your turn.** (2026-11-27)
  - Source: #759
- **The "Turn on · Turn off" buttons become the On your phone switch.** (2026-11-29)
- **Your turn is one list without group headings, with cards that need a decision in order of kind. "Approve all review-only" sits at the right of the count row.** (2026-11-30)
- **The phone's Your turn and project cards use the card frame.** (2026-12-01)
  - Source: #937, "one card design"
- **On your phone shows only while Use on several devices is on.** (2026-12-02)
  - Source: #979
- **＋ Memo does not float on screens with approve or verdict buttons, and on Turn it moves to the count row.** (2026-12-22)
  - Why: the floating button covered "Approve" on a claim card.
  - Revisit when: approve buttons on the phone get a fixed place at the bottom.
  - Source: app screen review
