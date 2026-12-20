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
  ko: 내려받은 앱의 피드백은 「GitHub 이슈로 보내기」로 공개 저장소의 새 이슈에 담아 보내거나 파일 하나로 옮기고, 관리자가 그 파일을 가져옵니다. 앱은 관리자에게 아무것도 저절로 보내지 않습니다.
  en: In the downloaded app, feedback goes to a new issue on the public repository with "Send as GitHub issue", or moves as one file that the maintainer imports. The app sends nothing to the maintainer on its own.
code:
  - apps/web/src/FeedbackSend.tsx
  - apps/server/src/feedbackBundle.ts
  - apps/server/src/feedbackHeld.ts
---
<!-- ko -->
- 내려받은 앱(개인 저장소 없이 쓰는 앱)은 관리자에게 바로 보내지 않습니다. 피드백 화면의 「GitHub 이슈로 보내기」가 고른 피드백을 공개 저장소의 새 이슈 글로 열어 주고, 사용자가 GitHub에서 확인하고 올립니다. GitHub 계정이 없으면 「피드백 파일로 보내기」로 보냅니다(12/12).
- 올리기 전에 올릴 글 전부를 한 창에 보입니다(12/12). 피드백 화면에서는 「GitHub 이슈로 보내기」로 피드백을 고르고 「올릴 글 보기」를, 대화의 피드백 카드에서는 「GitHub에 올리기」를 누르면 이 창이 뜹니다.
  - 창에서 제목과 본문을 고칩니다. 화면 부위 · 앱 버전 · 환경도 함께 채우는 칸으로 보입니다.
  - 앱 버전은 피드백을 남길 때의 버전입니다. 릴리스로 낸 앱은 「0.4.0 (2e8a68b)」처럼 릴리스 번호와 커밋을, 시험 빌드와 소스로 돌리는 앱은 커밋만 적습니다(12/16).
  - 열쇠(API 키 · 토큰) · 이 컴퓨터의 경로 · 메일 주소는 초안에서 `[hidden: …]`으로 가리고, 무엇을 가렸는지 알립니다. 화면 주소는 화면 종류까지만 넣습니다(예: `#/r/…/notes`). 연구 내용은 앱이 가려내지 못해, 있으면 지우라고 적습니다.
  - 「GitHub에 올리기」를 누르면 그 글을 채운 이슈 쓰기 화면이 기본 브라우저에 열립니다. 앱은 GitHub 로그인을 다루지 않습니다. 로그인과 올리기는 GitHub에서 합니다.
  - 글이 길어 주소에 들어가지 않으면 단추가 꺼지고 줄이라고 알립니다.
- 중계 서버는 없습니다. 예전의 중계 서버와 앱의 중계 코드는 12/12에 지웠습니다.
- 「피드백 파일로 보내기」는 늘 보입니다. 이 단추가 남긴 피드백과 그림을 파일 하나로 만들어 내려받기 폴더에 두고, 그 파일을 메신저나 메일로 관리자에게 보냅니다.
- 관리자는 「피드백 파일 가져오기」로 넣습니다. 파일에는 사람마다 앱 번호가 붙어, 이름이 같아도 섞이지 않습니다. 가져온 항목은 보낸 사람 이름 태그를 달고 같은 목록에 보이고, 관리자의 개인 저장소에 함께 올라가 에이전트도 읽습니다.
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
- 사용자는 GitHub 계정이 없을 때 파일 하나로 피드백을 옮긴다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 관리자 아닌 사람이 이 앱을 쓰지 않게 될 때.
### 지킬 것
- 앱은 관리자에게 아무것도 저절로 보내지 않습니다. 이슈는 사용자가 GitHub에서 올리고, 파일은 사용자가 건넵니다.
- 사람마다 앱 번호를 붙여, 이름이 같은 사람의 피드백이 섞이지 않게 합니다.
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
- **바깥 사용자의 피드백은 올릴 글 전부를 보인 뒤 미리 채운 이슈 쓰기 화면을 브라우저로 연다. 앱은 GitHub 로그인을 다루지 않는다. 사용자 결정 「브라우저로 열기」.** (2026-12-12)
  - 까닭: 앱을 켜자마자 로그인을 요구하면 막히는 사용자가 생기고, 피드백 때문에 계정 연결을 요구하는 셈이 된다.
  - 다시 볼 때: 미리 채운 글이 주소 길이 한도에 자주 걸리거나, 앱이 GitHub에 직접 올려야 할 까닭이 생길 때.
  - 출처: #1248
- **중계 서버와 앱의 중계 코드를 지운다. 사용자 결정 「따로 PR로 지워」.** (2026-12-12)
  - 까닭: 배포한 중계 서버와 그 키는 이미 지웠고, 남은 코드는 없는 서버로 보내려 했다.
  - 다시 볼 때: 바깥 사용자의 피드백을 앱에서 바로 받을 길을 다시 만들 때.
  - 출처: #1228

<!-- en -->
- The downloaded app (an app without a personal repository) does not send to the maintainer directly. "Send as GitHub issue" on the feedback screen opens the chosen feedback as a new issue on the public repository, and the user checks it and posts it on GitHub. Without a GitHub account, they use "Send as file" (12/12).
- Before posting, one window shows the whole text to post (12/12). On the feedback screen, pick feedback with "Send as GitHub issue" and press "Review text"; on a feedback card in a conversation, press "Post to GitHub".
  - The title and the text can be edited in the window. The screen part, app version and environment show as the other prefilled fields.
  - The app version is the one the feedback was left on. A release build writes the release number and the commit, like "0.4.0 (2e8a68b)"; a test build or an app run from source writes the commit only (12/16).
  - Keys (API keys, tokens), paths on this computer and email addresses are hidden as `[hidden: …]` in the draft, and the window says what was hidden. The screen address keeps only the kind of screen (for example `#/r/…/notes`). The app cannot spot research content, so the window asks the user to remove it.
  - "Post to GitHub" opens the issue form filled with that text in the default browser. The app does not handle GitHub sign-in; signing in and posting happen on GitHub.
  - When the text is too long for the address, the button turns off and the window asks to shorten it.
- There is no relay server. The old relay server and the app's relay code were removed on 12/12.
- "Send as file" always shows. It saves the user's feedback and pictures as one file in Downloads, and they send that file to the maintainer by chat or email.
- The maintainer adds it with "Import feedback file". Each person's file carries an app number, so people with the same name never mix. Imported items show in the same list with a tag naming the sender, and go up to the maintainer's personal repository so agents read them too.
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
- The user moves feedback as one file when they have no GitHub account.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nobody other than the maintainer uses this app any more.
### Keep
- The app sends nothing to the maintainer on its own. The user posts the issue on GitHub, or hands over the file.
- Each person gets an app number, so feedback from people with the same name never mixes.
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
- **Outside users' feedback shows the whole text to post, then opens the prefilled issue form in the browser. The app does not handle GitHub sign-in. The user's decision "open in the browser".** (2026-12-12)
  - Why: asking for a sign-in as soon as the app opens would stop some users, and it would amount to requiring an account link for feedback.
  - Revisit when: prefilled text often hits the address length limit, or the app gains a reason to post to GitHub directly.
  - Source: #1248
- **Remove the relay server and the app's relay code. The user's decision "remove it in a separate PR".** (2026-12-12)
  - Why: the deployed relay server and its key were already deleted, and the leftover code tried to send to a server that no longer exists.
  - Revisit when: a way to take outside users' feedback directly in the app is built again.
  - Source: #1228
