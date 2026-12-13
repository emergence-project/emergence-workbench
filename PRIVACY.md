# Privacy

[한국어](#한국어)

Emergence Workbench is a local app. It has no account with us, no server of ours, and no usage tracking. This page lists everything that leaves your computer and why.

## What stays on your computer

- The app server listens on `127.0.0.1` only. Other computers on your network cannot reach it.
- Settings live in `~/.config/research-workspace/`. Sign-in tokens there are readable by your user only.
- The app collects no analytics, crash reports or usage counts. It sends nothing to the app's maintainers unless you send them feedback (the last row below).

## What leaves your computer, and only when you set it up

| Where it goes | What is sent | When |
| --- | --- | --- |
| Your git host (GitHub or another remote you choose) | Your research repositories, library and private records, with `git pull` and `git push`. Before pushing settings, feedback or backups to your personal repository (and the installed app's library and papers to its account repositories), the app asks the GitHub API whether that repository is public, using your GitHub sign-in when there is one; when it is public or cannot be confirmed private, nothing is pushed | When you add a project or a private repository, and the sync interval you pick in Settings › Sync (Manual is possible) |
| GitHub (this app's repository) | A `git fetch` to check for a new app version; in an app run from the repository with a personal repository, one API call at start asking whether your GitHub account can push to it (to turn app fixes on or off) | Settings › Sync › update interval |
| Google (optional) | Sign-in (name, email, photo) and an app-only Drive folder holding app settings and the project list (repository addresses and tags). Never note or manuscript contents. The account connection does not ask for calendar access. The downloaded app connects through a shared Google client registered by the maintainers (you can use your own client under Advanced settings); sign-in data still travels only between Google and your computer, and the maintainers receive none of it | Only after you connect a Google account on the Account page (the account button in the rail) |
| Your calendar's iCal address (optional, usually Google Calendar) | A request for the calendar file at the secret address you paste; the app reads the events and shows them on the Home calendar. The address is kept only in this computer's secure storage (the Mac keychain; on Windows, a file locked to your Windows user) | Only after you add a calendar address on the Account page › Google Calendar, then when the Home calendar is shown (at most every 5 minutes) |
| arXiv, Semantic Scholar, Crossref, doi.org | Paper identifiers or titles you look up | When you add a paper or look up a person's papers |
| Anthropic (Claude API) or Google (Gemini API), only with your own API key | The question you leave on a paper or note, and the PDF or note it points to, sent with the key you entered | Only after you enter a key in Settings › Agents › Accounts and choose that AI to answer questions |
| Your coding agent (Claude Code, Codex, …) | The notes, records and files the agent reads for a task you give it. The agent runs with your own sign-in and sends that content to its provider (Anthropic, OpenAI, …) under that provider's terms | Only when you ask an agent, or turn on an automatic agent setting |
| A feedback relay (only in an app started with `RW_FEEDBACK_RELAY` set to the relay's address; the downloaded app has none and sends nothing here) | The comments you leave in feedback mode, each with what is saved alongside it: the screen and the part you pointed at, up to 120 characters of the text there (which can be your own notes), the open note's name, window size and theme, app version and time, and the screen picture. Also a sending name (your name on the Account page, else your GitHub account, else the computer's user name; shown next to the button) and a random app number | Nothing before you click **Send to maintainer** on the feedback screen. After that first click, new feedback is sent once the Push records interval in Settings › Sync has passed (30 seconds at first). Set that to Manual to send only with the button |

Nothing else is sent. If you find a network call not listed here, please report it as a bug.

## Your AI keys

The Claude and Gemini API keys you enter in Settings › Agents › Accounts stay on this computer. The app keeps them in one file, `ai-key.json` in the settings folder (`~/.config/research-workspace/`), not in the Mac keychain. On Mac the app makes that file readable by your user account only. On Windows the file keeps the permissions of your user folder. The screen shows only the last four characters of each key. Settings backups to your personal repository and to Google Drive leave the file out. The app also hands a Gemini key to Gemini CLI when it starts a Gemini conversation. You can remove a key on the same settings page.

## Removing your data

Uninstall the app and delete `~/.config/research-workspace/`. Your research repositories are ordinary git repositories and stay where they are. To revoke Google access, disconnect on the Account page or at <https://myaccount.google.com/permissions>.

---

## 한국어

Emergence Workbench는 내 컴퓨터에서 도는 앱입니다. 우리 쪽 계정이나 서버가 없고, 사용 기록을 모으지 않습니다. 컴퓨터 밖으로 나가는 것을 모두 적습니다.

**컴퓨터 안에 남는 것:** 앱 서버는 `127.0.0.1`에서만 열려 같은 네트워크의 다른 컴퓨터도 들어오지 못합니다. 설정은 `~/.config/research-workspace/`에 있고, 로그인 토큰은 내 사용자만 읽을 수 있습니다. 사용 통계·오류 보고·사용 횟수를 모으지 않습니다. 앱 관리자에게는 내가 피드백을 보낼 때만 보냅니다(아래 표 마지막 줄).

**밖으로 나가는 것 (내가 설정했을 때만):**

| 보내는 곳 | 보내는 것 | 언제 |
| --- | --- | --- |
| 내 git 저장소(GitHub 등) | 연구 저장소 · 라이브러리 · 개인 기록 (`git pull`·`git push`). 개인 저장소에 설정 · 피드백 · 백업을 올리기 전(설치판은 계정의 라이브러리 · 논문 저장소에도)에는 GitHub API에 그 저장소가 공개인지 묻고(GitHub 로그인이 있으면 그것으로), 공개이거나 비공개로 확인하지 못하면 올리지 않습니다 | 프로젝트나 개인 저장소를 더했을 때, 설정 › 동기화에서 고른 간격으로 (수동도 가능) |
| GitHub (이 앱 저장소) | 새 버전 확인용 `git fetch`. 저장소에서 돌리고 개인 저장소를 정한 앱은 켤 때 내 GitHub 계정이 그 저장소에 올릴 수 있는지 한 번 묻는다(앱 고치기를 켜고 끄려고) | 설정 › 동기화 › 업데이트 간격 |
| Google (선택) | 로그인, 달력 읽기, 앱 전용 드라이브 폴더(앱 설정과 프로젝트 목록: 저장소 주소 · 태그). 노트 · 원고 내용은 보내지 않음. 내려받은 앱은 관리자가 등록한 공용 구글 클라이언트로 연결함(고급 설정에서 직접 만든 클라이언트로 바꿀 수 있음). 그래도 로그인 · 달력 자료는 구글과 내 컴퓨터 사이만 오가고 관리자에게는 가지 않음 | 계정 화면(레일의 계정 단추)에서 구글을 연결한 뒤에만 |
| arXiv · Semantic Scholar · Crossref · doi.org | 찾는 논문의 번호나 제목 | 논문을 더하거나 사람의 논문을 찾을 때 |
| Anthropic(Claude API) · Google(Gemini API), 내 API 키를 넣었을 때만 | 논문이나 노트에 남긴 질문과 그 질문이 가리키는 PDF · 노트. 내가 넣은 키로 보냄 | 설정 › 에이전트 › 계정에 키를 넣고, 질문에 답할 AI로 그것을 고른 뒤에만 |
| 내 코딩 에이전트(Claude Code · Codex 등) | 맡긴 일에 에이전트가 읽는 노트 · 기록 · 파일. 에이전트는 내 로그인으로 돌고, 그 내용을 제공자(Anthropic · OpenAI 등)의 약관에 따라 보냄 | 에이전트에게 물었을 때, 또는 자동 에이전트 설정을 켰을 때만 |
| 피드백 중계 서버 (`RW_FEEDBACK_RELAY`에 중계 주소를 넣고 켠 앱에서만. 내려받은 앱에는 없어 여기로 보내지 않음) | 피드백 모드로 남긴 코멘트와 함께 적힌 것: 화면과 가리킨 부위, 거기 있던 글자 120자까지(내 노트 글일 수 있음), 열린 노트 이름, 창 크기 · 테마, 앱 버전 · 시각, 화면 그림. 그리고 보내는 이름(계정의 내 이름, 없으면 GitHub 계정, 그것도 없으면 컴퓨터 사용자 이름. 버튼 옆에 보임)과 무작위 앱 번호 | 피드백 화면의 **관리자에게 보내기**를 누르기 전에는 보내지 않음. 한 번 누른 뒤로는 설정 › 동기화의 기록 올리기 주기(처음 30초)가 지나면 보냄. 그 주기를 수동으로 두면 버튼으로만 |

이 밖에는 보내지 않습니다. 표에 없는 네트워크 연결을 찾으면 버그로 알려 주세요.

**AI 키:** 설정 › 에이전트 › 계정에 넣은 Claude · Gemini API 키는 이 컴퓨터에만 둡니다. 앱은 키를 설정 폴더(`~/.config/research-workspace/`)의 파일 `ai-key.json` 하나에 두고, 맥 키체인에는 두지 않습니다. 맥에서는 내 사용자만 이 파일을 읽을 수 있게 합니다. 윈도우에서는 이 파일이 사용자 폴더의 권한을 따릅니다. 화면에는 키마다 끝 네 자만 보입니다. 개인 저장소와 구글 드라이브로 올리는 설정 사본에는 이 파일이 들지 않습니다. 앱은 Gemini 대화를 띄울 때 Gemini 키를 Gemini CLI에도 넘깁니다. 키는 같은 설정 화면에서 지웁니다.

**지우기:** 앱을 지우고 `~/.config/research-workspace/`를 지웁니다. 연구 저장소는 평범한 git 저장소라 그대로 남습니다. 구글 권한은 계정 화면에서 연결을 끊거나 <https://myaccount.google.com/permissions>에서 거둡니다.
