---
id: send-to-maintainer
card: feature
tier: default
status: done
definition: layout/feedback
port: feedback
title: { ko: 관리자에게 보내기, en: Sending to the maintainer }
goal:
  ko: GitHub 없이 앱을 쓰는 사람도 남긴 피드백을 관리자에게 보내고, 관리자는 그것을 자기 피드백과 같은 목록에서 본다.
  en: People who use the app without GitHub send their feedback to the maintainer, and the maintainer sees it in the same list as their own.
summary:
  ko: 내려받은 앱의 피드백은 「GitHub 이슈로 보내기」로 공개 저장소의 새 이슈에 담아 보내거나 파일 하나로 옮기고, 관리자가 그 파일을 가져옵니다. 중계 서버는 `RW_FEEDBACK_RELAY`로 주소를 준 앱에서만 씁니다.
  en: In the downloaded app, feedback goes to a new issue on the public repository with "Send as GitHub issue", or moves as one file that the maintainer imports. The relay server is used only by an app given its address in `RW_FEEDBACK_RELAY`.
code:
  - apps/web/src/FeedbackSend.tsx
  - apps/server/src/feedbackRelay.ts
  - apps/server/src/feedbackBundle.ts
  - apps/server/src/feedbackHeld.ts
---
<!-- ko -->
- 내려받은 앱(개인 저장소 없이 쓰는 앱)은 중계 서버로 보내지 않습니다. 피드백 화면의 「GitHub 이슈로 보내기」가 고른 피드백을 공개 저장소의 새 이슈 글로 열어 주고, 사용자가 GitHub에서 확인하고 올립니다. GitHub 계정이 없으면 「피드백 파일로 보내기」로 보냅니다(12/12).
- 중계 서버는 앱에 박아 두지 않고, `RW_FEEDBACK_RELAY`에 주소를 넣고 켠 앱에서만 씁니다. 그런 앱의 피드백은 관리자의 중계 서버로 갑니다. 처음에는 「관리자에게 보내기」를 눌러야 보내지고, 누르기 전에는 아무것도 나가지 않습니다.
- 한 번 누른 뒤로는 설정 › 동기화의 기록 올리기 주기(처음 30초)가 지나면 저절로 보냅니다. 그 주기를 수동으로 두면 단추로만 보냅니다(11/27).
- 중계 서버는 관리자 개인 저장소의 `feedback/from/`에 쌓고, 사람마다 앱 번호를 붙여 이름이 같아도 섞이지 않습니다.
- 보내는 이름은 계정의 「내 이름」이고, 비어 있으면 로그인한 GitHub 계정, 그것도 없으면 컴퓨터 사용자 이름입니다. 마지막 경우에는 「보내는 이름」으로 이름을 넣습니다. 이미 보낸 날의 피드백은 나중에 이름을 바꿔도 처음 이름으로 이어 보냅니다(11/9).
- 중계 서버가 없거나 보내지 못하면 파일로 옮깁니다. 「피드백 파일로 보내기」가 남긴 피드백과 그림을 파일 하나로 만들어 내려받기 폴더에 두고, 그 파일을 메신저나 메일로 관리자에게 보냅니다.
- 관리자는 「피드백 파일 가져오기」로 넣습니다. 가져온 항목은 보낸 사람 이름 태그를 달고 같은 목록에 보이고, 관리자의 개인 저장소에 함께 올라가 에이전트도 읽습니다.
  - 보낸 사람이 계정의 「내 이름」을 바꾸면 그 앱에서 온 옛 피드백에도 새 이름이 보입니다(11/10).
  - 같은 사람이 새 파일을 보내면 그 사람의 피드백을 새 파일로 바꿉니다. 그래서 여러 번 가져와도 겹치지 않습니다.
- 중앙 대화가 사용자의 말로 남긴 항목은 사용자가 확인하기 전에는 관리자에게 보내지 않습니다([대화가 남긴 피드백](#/about/feedback/from-chat)).
### 목적
- GitHub 계정이 없는 사람이 남긴 피드백도 관리자에게 닿아, 관리자와 에이전트가 함께 읽습니다.
### 의도
- 사용자가 처음 보내기를 누르기 전에는 아무것도 밖으로 나가지 않고, 보내는 사람과 이름이 섞이지 않습니다.
### 종결 조건
- 사용자는 관리자에게 보내기를 실제 연구에 쓴다.
- 사용자는 GitHub 없는 앱에서 남긴 피드백을 관리자의 피드백 목록에서 보낸 사람 이름과 함께 본다.
- 사용자는 중계 서버가 없을 때 파일 하나로 피드백을 옮긴다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 관리자 아닌 사람이 이 앱을 쓰지 않게 될 때.
### 지킬 것
- 사용자가 「관리자에게 보내기」를 처음 한 번 누르기 전에는 아무것도 보내지 않습니다.
- 사람마다 앱 번호를 붙여, 이름이 같은 사람의 피드백이 섞이지 않게 합니다.
- 이미 보낸 날의 피드백은 처음 이름으로 이어 보내, 관리자 쪽에서 둘로 갈라지지 않게 합니다.
### 결정
- **다른 사람의 피드백을 관리자가 본다: 앱에서 바로 보내기와 파일로 주고받기. 사용자 결정 「친구의 피드백도 관리자인 나는 볼 수 있게」.** (2026-11-08)
  - 출처: #380
- **보내는 이름은 「내 이름」, 비면 GitHub 계정, 그것도 없으면 이름 넣기 안내로 한다.** (2026-11-09)
  - 출처: #404
- **보낸 사람이 이름을 바꾸면 같은 앱에서 온 옛 피드백에도 새 이름을 보인다.** (2026-11-10)
  - 출처: #413
- **관리자에게 보내는 것은 사용자가 처음 한 번 누른 뒤에만 하고, 개인정보 안내도 사실대로 적는다.** (2026-11-28)
  - 출처: #762
- **내려받은 앱은 중계 서버로 보내지 않고 GitHub 이슈와 파일로 보낸다. 중계 주소는 앱에 박지 않는다. 사용자 결정 「바깥 사용자는 끄기」.** (2026-12-12)
  - 까닭: 공개하면 누구나 앱을 받는데, 앱에 박힌 중계 주소로 아무나 관리자 저장소에 글을 쌓을 수 있었다.
  - 다시 볼 때: 바깥 사용자에게 받을 길로 초대 코드나 따로 둔 저장소를 쓰기로 할 때.
  - 출처: #1221

<!-- en -->
- The downloaded app (an app without a personal repository) does not send to a relay. "Send as GitHub issue" on the feedback screen opens the chosen feedback as a new issue on the public repository, and the user checks it and posts it on GitHub. Without a GitHub account, they use "Send as file" (12/12).
- The relay is not built into the app. Only an app started with its address in `RW_FEEDBACK_RELAY` uses it, and that app's feedback goes to the maintainer's relay server. The first time, it is sent only when the user presses "Send to maintainer"; nothing leaves before that.
- After that first press, it is sent on its own once the Push records interval in Settings › Sync has passed (30 seconds at first). With that interval set to manual, it is sent only with the button (11/27).
- The relay stores it in `feedback/from/` of the maintainer's personal repository, with an app number per person, so people with the same name never mix.
- The sending name is the user's name on the Account page; if that is empty, the signed-in GitHub account; failing both, the computer's user name. In that last case, the user sets their name with "Sending as". Days already sent keep going under their first name even after they change it (11/9).
- With no relay, or when sending fails, feedback moves as a file. "Send as file" saves the user's feedback and pictures as one file in Downloads, and they send that file to the maintainer by chat or email.
- The maintainer adds it with "Import feedback file". Imported items show in the same list with a tag naming the sender, and go up to the maintainer's personal repository so agents read them too.
  - When the sender changes "Your name" on the Account page, the new name shows on their earlier feedback from that app too (11/10).
  - A newer file from the same person replaces their earlier one. So importing several times never duplicates items.
- An item that the central conversation left in the user's words is not sent to the maintainer until they confirm it ([Feedback left by a conversation](#/about/feedback/from-chat)).
### Purpose
- Feedback from people without a GitHub account also reaches the maintainer, and the maintainer and agents read it together.
### Intent
- Nothing leaves before the user presses Send for the first time, and senders and names never mix.
### Done when
- The user actually uses sending to the maintainer in their research.
- The user sees feedback left in an app without GitHub in the maintainer's feedback list, with the sender's name.
- The user moves feedback as one file when there is no relay server.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nobody other than the maintainer uses this app any more.
### Keep
- Nothing is sent before the user presses "Send to maintainer" for the first time.
- Each person gets an app number, so feedback from people with the same name never mixes.
- Days already sent keep going under their first name, so they never split in two on the maintainer's side.
### Decisions
- **The maintainer sees other people's feedback: sending from the app directly, and exchanging it as a file. The user's decision "let me, the maintainer, see my friends' feedback too".** (2026-11-08)
  - Source: #380
- **The sending name is the user's name; if empty, the GitHub account; failing both, a prompt to add a name.** (2026-11-09)
  - Source: #404
- **When the sender changes their name, the new name shows on their earlier feedback from the same app too.** (2026-11-10)
  - Source: #413
- **Send to the maintainer only after the user presses once, and state the privacy notice as it is.** (2026-11-28)
  - Source: #762
- **The downloaded app does not send to the relay; it sends through GitHub issues and files. The relay address is not built into the app. The user's decision "turn it off for outside users".** (2026-12-12)
  - Why: once public, anyone gets the app, and the relay address built into it let anyone pile posts into the maintainer's repository.
  - Revisit when: invite codes or a separate repository are chosen as the way to take feedback from outside users.
  - Source: #1221
