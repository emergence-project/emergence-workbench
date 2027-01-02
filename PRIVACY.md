# Privacy

[한국어](#한국어)

Emergence Workbench is a local app. It has no account with us, no server of ours, and no usage tracking. This page lists everything that leaves your computer and why.

## What stays on your computer

- The app server listens on `127.0.0.1` only. Other computers on your network cannot reach it.
- Settings live in `~/.config/research-workspace/`. Sign-in tokens there are readable by your user only.
- The app collects no analytics, crash reports or usage counts. It sends nothing to the app's maintainers. Feedback reaches them only when you send it yourself, as a GitHub issue or a file.

## What leaves your computer

Most of these happen only after you set something up or press something. Two run by themselves: the version check, and paper recommendations when you open the papers home.

| Where it goes | What is sent | When |
| --- | --- | --- |
| Your git host (GitHub or another remote you choose) | Your research repositories, library and private records, with `git pull` and `git push`. The backup to your personal repository (the installed app: your account's private repository) includes the text of your agent conversations: your messages, the agent's text, your answers on cards and the names of changed files. Pictures and files you attached, and the pictures of areas you picked for a comment, go up too when they are 10 MB or less. Keys, tokens and secret calendar addresses of known forms are masked in the text first; a password written in plain words is not recognized, and nothing inside attached pictures and files is masked. A conversation you delete stays in that backup. Before pushing settings, feedback or backups to your personal repository (and the installed app's library and papers to its account repositories), the app asks the GitHub API whether that repository is public, using your GitHub sign-in when there is one; when it is public or cannot be confirmed private, nothing is pushed | When you add a project or a private repository, and the sync interval you pick in Settings › Sync (Manual is possible) |
| GitHub (this app's repository) | A `git fetch` to check for a new app version; in an app run from the repository with a personal repository, one API call at start asking whether your GitHub account can push to it (to turn app fixes on or off) | Settings › Sync › update interval |
| GitHub releases (this app's repository) | A request for the latest release number, with nothing about you beyond what any web request carries (your IP address) | In the downloaded app, at most every 6 hours while it runs, to show the new-version button |
| npm registry (registry.npmjs.org) | A download of the Codex program for your computer | Only when you press Connect ChatGPT and Codex is not on this computer yet |
| GitHub and the TeX package servers | A download of TinyTeX, or of the missing TeX packages (names only) | Only when you press install in Settings › LaTeX or in the prompt about missing packages |
| Your own home server (optional) | Your computers' names, app versions, agent conversations and shared settings, over your Tailscale network | Only after you turn on Use on several devices and choose a server |
| Google (optional) | Sign-in (name, email, photo) and an app-only Drive folder holding app settings, the project list (repository addresses and tags) and the secret iCal addresses of calendars you added, so they show on all your computers. Google encrypts this folder at rest; the app adds no encryption of its own. Never note or manuscript contents. The account connection does not ask for calendar access. The downloaded app connects through a shared Google client registered by the maintainers (you can use your own client under Advanced settings); sign-in data still travels only between Google and your computer, and the maintainers receive none of it | Only after you connect a Google account on the Account page (the account button in the rail) |
| Your calendar's iCal address (optional, usually Google Calendar) | A request for the calendar file at the secret address you paste; the app reads the events and shows them on the Home calendar. The address is kept in this computer's secure storage (the Mac keychain; on Windows, a file locked to your Windows user) and, if Google is connected, in the app-only Drive folder above | Only after you add a calendar address on the Account page › Google Calendar, then when the Home calendar is shown (at most every 5 minutes) |
| arXiv, Semantic Scholar, Crossref, doi.org | Paper identifiers or titles you look up | When you add a paper or look up a person's papers. Opening the papers home also sends the arXiv ids or DOIs of papers you recently opened or added to Semantic Scholar, to get recommendations |
| Anthropic (Claude API) or Google (Gemini API), only with your own API key | The question you leave on a paper or note, and the PDF or note it points to, sent with the key you entered | Only after you enter a key in Settings › Agents › Accounts and choose that AI to answer questions |
| Your coding agent (Claude Code, Codex, …) | The notes, records and files the agent reads for a task you give it. The agent runs with your own sign-in and sends that content to its provider (Anthropic, OpenAI, …) under that provider's terms | Only when you ask an agent, or turn on an automatic agent setting |

Nothing else is sent. If you find a network call not listed here, please report it as a bug.

## Your AI keys

The Claude and Gemini API keys you enter in Settings › Agents › Accounts stay on this computer. The app keeps them in one file, `ai-key.json` in the settings folder (`~/.config/research-workspace/`), not in the Mac keychain. On Mac the app makes that file readable by your user account only. On Windows the file keeps the permissions of your user folder. The screen shows only the last four characters of each key. Settings backups to your personal repository and to Google Drive leave the file out. The app also hands a Gemini key to Gemini CLI when it starts a Gemini conversation. You can remove a key on the same settings page.

## Your app password

The app password you set in Settings › Agents › Accounts stays on this computer. The app does not keep the password itself. It keeps a salted scrypt hash and the number of wrong tries in `secrets/app-password.json` in the settings folder, and on Mac only your user account can read that file. Settings backups to your personal repository and to Google Drive leave the file out. If you forget the password, the app removes the sign-ins and keys it saved on this computer before you can set a new one.

## Removing your data

Uninstall the app and delete `~/.config/research-workspace/`. Your research repositories are ordinary git repositories and stay where they are. To revoke Google access, disconnect on the Account page or at <https://myaccount.google.com/permissions>.

---

## 한국어

Emergence Workbench는 내 컴퓨터에서 도는 앱입니다. 우리 쪽 계정이나 서버가 없고, 사용 기록을 모으지 않습니다. 컴퓨터 밖으로 나가는 것을 모두 적습니다.

**컴퓨터 안에 남는 것:** 앱 서버는 `127.0.0.1`에서만 열려 같은 네트워크의 다른 컴퓨터도 들어오지 못합니다. 설정은 `~/.config/research-workspace/`에 있고, 로그인 토큰은 내 사용자만 읽을 수 있습니다. 사용 통계·오류 보고·사용 횟수를 모으지 않습니다. 앱 관리자에게는 아무것도 보내지 않습니다. 피드백은 내가 GitHub 이슈나 파일로 직접 보낼 때만 관리자에게 닿습니다.

**밖으로 나가는 것:** 대부분 내가 무엇을 설정하거나 누른 뒤에만 나갑니다. 저절로 도는 것은 둘입니다: 새 버전 확인과, 논문 홈을 열 때의 추천 논문 받기.

| 보내는 곳 | 보내는 것 | 언제 |
| --- | --- | --- |
| 내 git 저장소(GitHub 등) | 연구 저장소 · 라이브러리 · 개인 기록 (`git pull`·`git push`). 개인 저장소(설치판은 계정의 비공개 저장소)에 올리는 백업에는 에이전트 대화의 글도 듭니다: 내 지시 · 에이전트 글 · 카드에 한 답 · 고친 파일 이름입니다. 대화에 붙인 그림과 파일, 댓글로 고른 영역의 그림도 10MB 이하면 함께 올립니다. 글에서는 정해진 꼴의 열쇠 · 토큰 · 달력의 비밀 주소를 가리고 올리지만, 말로 적은 비밀번호는 알아보지 못하고, 붙인 그림과 파일 안에 든 것은 가리지 못합니다. 지운 대화도 이 백업에는 남습니다. 개인 저장소에 설정 · 피드백 · 백업을 올리기 전(설치판은 계정의 라이브러리 · 논문 저장소에도)에는 GitHub API에 그 저장소가 공개인지 묻고(GitHub 로그인이 있으면 그것으로), 공개이거나 비공개로 확인하지 못하면 올리지 않습니다 | 프로젝트나 개인 저장소를 더했을 때, 설정 › 동기화에서 고른 간격으로 (수동도 가능) |
| GitHub 릴리스 (이 앱 저장소) | 최신 릴리스 번호를 묻는 요청. 어느 웹 요청에나 드는 것(IP 주소) 말고 나에 관한 것은 보내지 않음 | 내려받은 앱이 도는 동안 6시간에 많아야 한 번, 새 버전 단추를 보이려고 |
| npm 저장소(registry.npmjs.org) | 이 컴퓨터용 Codex 프로그램 내려받기 | 「ChatGPT로 연결」을 눌렀고 이 컴퓨터에 Codex가 없을 때만 |
| GitHub와 TeX 패키지 서버 | TinyTeX나 빠진 TeX 패키지 내려받기(패키지 이름만) | 설정 › LaTeX나 빠진 패키지를 묻는 줄에서 설치를 눌렀을 때만 |
| 내 집 서버 (선택) | 내 컴퓨터들의 이름 · 앱 버전, 에이전트 대화, 함께 쓰는 설정. 내 Tailscale 네트워크로만 오감 | 「여러 기기로 쓰기」를 켜고 서버를 정한 뒤에만 |
| GitHub (이 앱 저장소) | 새 버전 확인용 `git fetch`. 저장소에서 돌리고 개인 저장소를 정한 앱은 켤 때 내 GitHub 계정이 그 저장소에 올릴 수 있는지 한 번 묻는다(앱 고치기를 켜고 끄려고) | 설정 › 동기화 › 업데이트 간격 |
| Google (선택) | 로그인(이름 · 이메일 · 사진), 앱 전용 드라이브 폴더(앱 설정, 프로젝트 목록(저장소 주소 · 태그), 그리고 내 컴퓨터 모두에서 보이도록 내가 넣은 달력의 비공개 주소). 이 폴더는 구글이 암호화해 보관하고, 앱이 따로 암호화하지는 않음. 노트 · 원고 내용은 보내지 않음. 이 연결은 달력 권한을 받지 않음. 내려받은 앱은 관리자가 등록한 공용 구글 클라이언트로 연결함(고급 설정에서 직접 만든 클라이언트로 바꿀 수 있음). 그래도 로그인 자료는 구글과 내 컴퓨터 사이만 오가고 관리자에게는 가지 않음 | 계정 화면(레일의 계정 단추)에서 구글을 연결한 뒤에만 |
| 내 달력의 iCal 주소 (선택, 보통 구글 캘린더) | 내가 붙여 넣은 비공개 주소로 달력 파일을 묻는 요청. 앱이 일정을 읽어 홈 달력에 보임. 주소는 이 컴퓨터의 보안 저장소(맥 키체인, 윈도우는 내 사용자로 잠근 파일)에 두고, 구글에 연결했으면 위의 앱 전용 드라이브 폴더에도 둠 | 계정 화면 › Google Calendar에 주소를 더한 뒤, 홈 달력을 볼 때 (많아야 5분에 한 번) |
| arXiv · Semantic Scholar · Crossref · doi.org | 찾는 논문의 번호나 제목 | 논문을 더하거나 사람의 논문을 찾을 때. 논문 홈을 열면 추천을 받으려고 최근에 열거나 더한 논문의 arXiv 번호나 DOI를 Semantic Scholar에 보냄 |
| Anthropic(Claude API) · Google(Gemini API), 내 API 키를 넣었을 때만 | 논문이나 노트에 남긴 질문과 그 질문이 가리키는 PDF · 노트. 내가 넣은 키로 보냄 | 설정 › 에이전트 › 계정에 키를 넣고, 질문에 답할 AI로 그것을 고른 뒤에만 |
| 내 코딩 에이전트(Claude Code · Codex 등) | 맡긴 일에 에이전트가 읽는 노트 · 기록 · 파일. 에이전트는 내 로그인으로 돌고, 그 내용을 제공자(Anthropic · OpenAI 등)의 약관에 따라 보냄 | 에이전트에게 물었을 때, 또는 자동 에이전트 설정을 켰을 때만 |

이 밖에는 보내지 않습니다. 표에 없는 네트워크 연결을 찾으면 버그로 알려 주세요.

**AI 키:** 설정 › 에이전트 › 계정에 넣은 Claude · Gemini API 키는 이 컴퓨터에만 둡니다. 앱은 키를 설정 폴더(`~/.config/research-workspace/`)의 파일 `ai-key.json` 하나에 두고, 맥 키체인에는 두지 않습니다. 맥에서는 내 사용자만 이 파일을 읽을 수 있게 합니다. 윈도우에서는 이 파일이 사용자 폴더의 권한을 따릅니다. 화면에는 키마다 끝 네 자만 보입니다. 개인 저장소와 구글 드라이브로 올리는 설정 사본에는 이 파일이 들지 않습니다. 앱은 Gemini 대화를 띄울 때 Gemini 키를 Gemini CLI에도 넘깁니다. 키는 같은 설정 화면에서 지웁니다.

**앱 비밀번호:** 설정 › 에이전트 › 계정에서 정한 앱 비밀번호는 이 컴퓨터에만 둡니다. 앱은 비밀번호 자체를 두지 않습니다. 소금을 친 scrypt 해시와 틀린 횟수만 설정 폴더의 `secrets/app-password.json`에 두고, 맥에서는 내 사용자만 이 파일을 읽을 수 있습니다. 개인 저장소와 구글 드라이브로 올리는 설정 사본에는 이 파일이 들지 않습니다. 비밀번호를 잊으면 앱은 이 컴퓨터에 저장한 로그인과 키를 지운 뒤에 새로 정하게 합니다.

**지우기:** 앱을 지우고 `~/.config/research-workspace/`를 지웁니다. 연구 저장소는 평범한 git 저장소라 그대로 남습니다. 구글 권한은 계정 화면에서 연결을 끊거나 <https://myaccount.google.com/permissions>에서 거둡니다.
