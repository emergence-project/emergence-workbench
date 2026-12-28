---
id: account
card: feature
tier: core
status: done
definition: layout/settings
component: 계정
title: { ko: 계정과 시작 준비, en: Account and getting ready }
goal:
  ko: 앱을 처음 받은 사용자는 계정 페이지 하나에서 커밋 이름 · 자기 정보 · AI 연결 · 첫 프로젝트와 필요한 연결을 마치고 연구를 시작한다.
  en: A person who just got the app finishes the commit name, their details, an AI connection, a first project and the links they need on one Account page, and starts research.
summary:
  ko: 레일 아래 계정 단추가 여는 한 페이지입니다. 위는 꼭 할 것 넷(커밋 이름 · 사용자의 이름과 소속 · AI 연결 · 첫 프로젝트)의 시작 준비이고, 아래는 GitHub 로그인 · 이 컴퓨터에 설치 · 개인 저장소 · 공용 라이브러리 · TeX · 에이전트 연결 · 에이전트 계정 같은 연결입니다. 사용자 정보는 모든 컴퓨터가 함께 씁니다.
  en: One page opened by the account button low on the rail. At the top is Getting started with four required steps (commit name, the user's name and affiliation, AI connection, first project); below are links such as GitHub sign-in, installing on this computer, the personal repository, the shared library, TeX, agent connections and agent accounts. The user's details are shared by all their computers.
code: [apps/web/src/AccountPage.tsx, apps/web/src/SetupChecklist.tsx, apps/server/src/routes/account.ts, apps/server/src/routes/setup.ts, apps/server/src/githubAccount.ts, apps/server/src/githubRepos.ts, apps/server/src/meSync.ts, apps/web/src/api/account.ts, apps/web/src/api/setup.ts]
---
<!-- ko -->
- 계정은 설정의 한 부분이 아니라 레일 아래 **계정 단추**가 여는 한 페이지입니다. 옛 주소 `#/settings/google`도 여기로 옵니다.
- 계정 단추에는 빨간 점이 붙을 때가 있습니다: 더한 Claude · Codex 계정의 로그인이 풀렸을 때, 이 컴퓨터에 Claude Code가 깔렸는데 로그인이 없을 때, 계정 동기화에 오류가 있을 때.
- **에이전트 계정**(Claude · Codex 계정, API 키)은 설정 › 에이전트 › 에이전트 계정(여러 기기로 쓰기를 켜면 이름이 「에이전트 계정과 기기관리」)에서 더하고 고릅니다. 계정 페이지에는 「에이전트 계정」 줄 하나가 남아 계정 수(Claude 2 · Codex 1 꼴)를 보이고 그 쪽을 엽니다. 계정 단추의 점이 에이전트 계정 때문이면 이 줄에 같은 점(빨강 로그인 풀림 · 회색 콘솔 한도 80%)과 까닭 한마디가 보입니다.
- **시작 준비**는 앱을 처음 받은 사람이 이 화면 하나로 쓸 준비를 마치는 목록입니다. 「시작 준비 n / 4」와 줄마다 상태(됨 · 할 차례 · 선택)를 보입니다. 꼭 할 것은 넷입니다.
  - **커밋에 적힐 이름 · 이메일** — 앱 설정에 적고, 이 앱의 커밋과 앱 안 에이전트 대화의 커밋에만 씁니다. git 전체 설정은 바꾸지 않습니다. 비어 있으면 이 컴퓨터가 로그인한 GitHub 계정(앱 로그인 · gh · 키체인)으로 「GitHub 계정으로 채우기」를 한 번 누릅니다(계정 이름과 GitHub noreply 이메일). 구글에 연결했으면 「구글 계정으로 채우기」도 있습니다. 비어 있으면 앱이 연구 저장소에 올리지 못합니다.
  - **내 이름 · 소속** — 원고 저자 · 코멘트 작성자 · 네트워킹 「내 페이지」가 함께 씁니다.
  - **AI 연결** — 에이전트 하나라도 이 컴퓨터에 깔리고 로그인했으면(앱에 넣은 Gemini API 키 포함) 됨이고(Claude는 늘 깔린 것으로 잡히므로, 이 컴퓨터나 더한 계정에 로그인한 Claude 계정이 있어야 셉니다), 쓸 수 있는 에이전트를 로고와 이름으로 보입니다. 아니면 「ChatGPT로 연결」 · 「Gemini API 키 넣기」 · 「Claude API 키나 콘솔 계정」을 각 로고와 함께 보이고, 셋 다 설정 › 에이전트 › 에이전트 계정을 엽니다. Claude 구독이 없어도 됩니다.
  - **첫 프로젝트**.
- 다른 컴퓨터에서 쓰던 프로젝트가 이 컴퓨터에 없으면 **다른 컴퓨터의 프로젝트** 절에 모두 보이고, 프로젝트마다 받기와 「모두 받기」가 있습니다. GitHub 주소가 없는 것은 받을 수 없어 단추 대신 어느 컴퓨터에 있는지를 적습니다. 새로 생긴 것은 알림 종의 소식이 알리고, 누르면 이 절로 옵니다([시작 카드](#/about/home/start-cards)). 여러 기기로 쓰기가 켜져 있을 때만 보입니다. 각 컴퓨터가 백업 때 개인 저장소에 프로젝트 이름 · GitHub 주소를 올리고, 앱 설정은 컴퓨터마다 따로 둡니다.
- **연결**은 쓰고 싶을 때만 하는 것들입니다.
  - **GitHub 로그인** — 「GitHub로 로그인」을 누르면 코드가 나오고, GitHub 로그인 쪽에 그 코드를 넣고 승인하면 저절로 연결됨으로 바뀝니다. 터미널은 필요 없습니다. 받은 열쇠는 이 컴퓨터의 보안 저장소(맥 키체인, 윈도우는 그 사용자 계정으로 잠근 파일)에만 두고, 앱이 부르는 git이 github.com에 그 열쇠로 붙습니다. git 이름이 비어 있었으면 커밋 이름도 GitHub 계정 이름과 noreply 주소로 적습니다. 로그아웃하면 열쇠를 지웁니다. GitHub에는 저장소 권한(`repo`)만 묻고, 앱 저장소에 올릴 수 있는 관리자 앱만 CI 파일을 고치는 권한(`workflow`)도 묻습니다. 이 컴퓨터에 gh · 키체인 로그인이 이미 있으면 그것도 그대로 씁니다. GitHub 저장소를 받거나 여러 컴퓨터를 맞출 때만 필요하고, 「새로 만들기」로 시작한 프로젝트는 없어도 됩니다. 로그인과 로그아웃에는 [앱 비밀번호](#/about/settings/agent-accounts)를 넣습니다.
  - **이 컴퓨터에 설치** — 앱 아이콘 · Dock · 백그라운드 서비스가 있는지 봅니다. 빠진 것이 있으면 설치 명령 `zsh scripts/install.sh`와 「명령 복사」를 보입니다. 같은 명령이 Claude Code · Codex 등록도 하고, 된 것은 건너뜁니다. 터미널에 붙여 실행하면 할 일 목록을 먼저 보이고 묻습니다. Node 22는 nvm 등으로 깐 것도 찾고, pnpm은 Corepack으로 깝니다. 맥의 언어가 한국어가 아니면 영어로 알립니다.
  - **개인 저장소** — 피드백 · 설정 백업을 올릴 비공개 저장소입니다. 사용자의 비공개 저장소 목록에서 고르거나, 이름 하나로 새 비공개 저장소를 만들거나(앱에서 GitHub로 로그인했으면 그 계정에), 주소를 적습니다. 공개 저장소는 받지 않습니다. 개인 저장소는 앱이 켜질 때 받으므로, 정하면 앱이 바로 다시 시작해 받아 오고 화면도 새로 읽습니다(서비스로 돌 때. 일하는 에이전트 대화가 있으면 다시 시작하지 않고 그렇다고 적음). 설정 폴더에 이미 받아 둔 사본이 있으면 그것을 쓰고, 그 전에 이 컴퓨터에만 남긴 피드백도 그리로 옮깁니다.
  - **공용 라이브러리** — 지식 · 논문 · 그림 화면이 쓰는 폴더입니다. 다른 컴퓨터가 쓰는 라이브러리를 이 컴퓨터에 받아 두었으면 「연결」 한 번, 아니면 경로를 적습니다.
  - **TeX** — PDF 컴파일에 쓰는 TeX의 종류 · 연도와 설치된 패키지 수를 보이고, 「설정 › LaTeX ›」가 [LaTeX](#/about/settings/latex)의 「TeX」 절을 엽니다. TeX가 없으면 「설정 › LaTeX에서 TinyTeX 설치 ›」입니다.
  - **에이전트 연결** — 몇 개 연결됐는지(n / 3)를 보이고 설정 › 에이전트를 엽니다. 등록 · 명령 · 부른 때는 설정 › 에이전트 › 에이전트 도구와 연결에만 둡니다.
  - **에이전트 계정** — 위에 적은 줄입니다.
  - **구글** — [구글 연결](#/about/settings/google)과 [구글 캘린더 일정](#/about/home/google-calendar).
- 구글 · GitHub의 열쇠는 이 컴퓨터에만 둡니다. 사용자의 이름 · 소속과 커밋 이름은 개인 저장소를 거쳐 모든 컴퓨터가 함께 씁니다. 어느 컴퓨터에서 고치든 다음 맞추기에서 다른 컴퓨터도 더 늦게 고친 쪽을 따르고, 새 컴퓨터는 받자마자 채워집니다.
- 설치 파일로 깐 앱의 차이는 [설치판의 계정 동기화](#/about/settings/account-sync)에 있습니다.
### 목적
- 앱을 처음 받은 사람은 무엇을 정해야 쓸 수 있는지 모르고, 정할 곳이 여러 화면과 터미널에 흩어져 있습니다.
### 의도
- 계정 페이지 하나에서 꼭 할 것을 마치고, 필요한 연결은 원할 때 더합니다. 계정에는 사용자의 작업 정보를 다루는 것만 둡니다.
### 종결 조건
- 사용자는 계정 페이지를 실제 연구에 쓴다.
- 앱을 처음 받은 사용자는 터미널 없이 시작 준비 넷을 마친다.
- 사용자가 한 컴퓨터에서 고친 이름 · 소속과 커밋 이름이 다른 컴퓨터에서도 같다.
### 범위 밖
- 에이전트 계정(Claude · Codex 계정, API 키)을 더하고 고르는 것은 계정 페이지가 아니라 설정 › 에이전트에서 합니다.
### 중단 조건
- 사용자가 계정과 연결을 터미널과 각 서비스에서 따로 정하는 편이 낫다고 판단할 때.
### 지킬 것
- 커밋 이름은 이 앱의 커밋과 앱 안 에이전트 대화의 커밋에만 씁니다. git 전체 설정은 바꾸지 않습니다. 앱을 고치는 커밋에는 여기 적은 이메일 대신 GitHub noreply 주소를 씁니다(12/28).
- 로그인 열쇠는 이 컴퓨터의 보안 저장소에만 둡니다.
- 개인 저장소로 공개 저장소는 받지 않습니다.
- 사용자의 이름 · 소속과 커밋 이름은 더 늦게 고친 컴퓨터를 따릅니다.
- 일하는 에이전트 대화가 있으면 개인 저장소를 정해도 앱을 다시 시작하지 않습니다.
### 결정
- **설정 › 계정을 시작 준비 목록으로 바꿔, 내려받은 사람이 바로 쓰게 한다.** (2026-10-21)
  - 출처: #219
- **GitHub 로그인을 앱 안에서 코드로 하고 열쇠는 이 컴퓨터의 보안 저장소에 둔다.** (2026-10-30)
- **GitHub 로그인을 꼭 할 것에서 선택으로 옮긴다.** (2026-10-31)
  - 출처: #341
- **개인 저장소를 정하면 바로 받아 오고, 커밋 이름을 GitHub 계정으로 채운다.** (2026-11-19)
  - 출처: #467
- **계정을 레일의 설정 톱니 위 계정 단추가 여는 한 페이지로 둔다.** (2026-11-19)
  - 출처: #470
- **커밋 이름은 앱 설정에 적고 git 전체 설정은 바꾸지 않는다. 사용자 정보(이름 · 소속 · 커밋 이름)를 모든 컴퓨터가 함께 쓴다.** (2026-11-20)
- **계정에는 깃허브 · 구글처럼 사용자의 작업 정보를 다루는 것만 두고, 에이전트 계정은 설정 › 에이전트에서 더하고 고른다(사용자 결정, 11/20 「계정 추가는 계정 화면에서, 고르기는 설정에서」를 바꿈). 「선택」 절의 이름을 「연결」로 바꾼다.** (2026-12-01)
- **다른 컴퓨터의 프로젝트 절은 여러 기기로 쓰기가 켜져 있을 때만 보인다.** (2026-12-02)
  - 출처: #979
- **「AI 연결」을 시작 준비의 꼭 할 것에 넣는다(명세 85, 사용자 「구독 로그인은 claude외에 대중적인 로그인으로도 충분히 가능하게 해줘」).** (2026-12-12)
  - 까닭: 시작 준비가 AI 없이도 끝나, 처음 받은 사람이 Claude 구독이 있어야 쓰는 앱으로 여기거나 대화를 열고서야 막혔다.
  - 다시 볼 때: 에이전트 없이 쓰는 사람이 많아져 AI 연결을 선택으로 돌릴 때.
  - 출처: #1218, 명세 85, 사용자 결정
- **GitHub 로그인은 GitHub 저장소를 받거나 여러 컴퓨터를 맞출 때만 필요하다(2026-11-08). 관리자 앱의 GitHub 로그인만 `workflow` 권한도 묻는다.** (2026-12-26)
  - 까닭: 사용자가 CI 파일 고치기를 허락해도 앱 고치기 대화가 PR을 올리지 못해, 사용자가 터미널에서 올려야 했다.
  - 다시 볼 때: 앱의 로그인을 저장소마다 권한을 고르는 방식(GitHub App)으로 바꿀 때.
  - 출처: 피드백의 「진행」

<!-- en -->
- The account is not a part of Settings but one page opened by the **account button** low on the rail. The old address `#/settings/google` also comes here.
- The account button sometimes gets a red dot: when an added Claude or Codex account is signed out, when Claude Code is installed on this computer without a sign-in, or when account sync has an error.
- **Agent accounts** (Claude and Codex accounts, API keys) are added and chosen in Settings › Agents › Agent accounts (named "Agent accounts and devices" when several devices are on). The Account page keeps one "Agent accounts" row that shows the count (such as Claude 2 · Codex 1) and opens that page. When the account button's dot comes from agent accounts, this row shows the same dot (red signed out, gray Console limit 80%) and a short reason.
- **Getting started** is the list with which a person who just got the app gets ready on this one screen. It shows "Getting started n / 4" and each row's state (done, to do, optional). There are four required steps.
  - **Name and email on commits** — written in the app settings and used only for this app's commits and for commits of agent conversations inside the app. The global git settings do not change. When it is empty, press "Fill from GitHub account" once to use the GitHub account this computer is signed in to (app sign-in, gh or the keychain): the account name and the GitHub noreply email. If Google is connected, "Fill from Google account" is there too. While it is empty, the app cannot push to research repositories.
  - **Your name and affiliation** — shared by manuscript authors, comment authors and "My page" in Networking.
  - **AI connection** — done when at least one agent is installed on this computer and signed in (a Gemini API key added in the app counts; Claude, which always shows as installed, counts only with a signed-in Claude account on this computer or added in the app), and it shows the ready agents with their logos and names. Otherwise it shows "Connect ChatGPT", "Add a Gemini API key" and "Claude API key or Console account", each with its logo, which all open Settings › Agents › Agent accounts. No Claude subscription is needed.
  - **First project**.
- When projects the user used on other computers are missing here, they all show in the **Projects on your other computers** section, with Download for each project and "Download all". One without a GitHub address cannot be downloaded, so its row names the computer that has it instead of a button. News in the notice bell announces new ones and opens this section ([Start card](#/about/home/start-cards)). It shows only while Use on several devices is on. Each computer puts its project names and GitHub addresses in the personal repository when it backs up, and the app settings stay per computer.
- **Connections** are things the user does only when they want them.
  - **GitHub sign-in** — pressing "Sign in with GitHub" shows a code. Enter it on GitHub's sign-in page and approve, and the row turns connected on its own. No terminal is needed. The key received is kept only in this computer's secure storage (the Mac keychain; on Windows, a file locked to that user account), and the git the app runs connects to github.com with it. If the git name was empty, the commit name is also set to the GitHub account name and the noreply address. Signing out deletes the key. The app asks GitHub only for the repository permission (`repo`); only an admin app, one that can push to the app repository, also asks for the permission to change CI files (`workflow`). If this computer already has a gh or keychain sign-in, it is used as well. It is needed only to download GitHub repositories or to keep several computers in step; a project started with "Create new" does without. Signing in and out asks for the [app password](#/about/settings/agent-accounts).
  - **Install on this computer** — checks that the app icon, the Dock item and the background service are there. If something is missing, it shows the install command `zsh scripts/install.sh` and "Copy command". The same command also registers Claude Code and Codex, and skips what is done. Pasted into a terminal, it lists what it will do and asks first. It finds Node 22 installed with nvm and similar tools, and installs pnpm with Corepack. When the Mac's language is not Korean, it speaks English.
  - **Personal repository** — the private repository where feedback and settings backups go. Pick one from the user's private repositories, create a new private one from a name (on the account the user signed in with in the app, if any), or write its address. Public repositories are not accepted. The app pulls the personal repository when it starts, so after the user sets one the app restarts right away, pulls it and reloads the screen (when it runs as a service; if agent conversations are working, it does not restart and says so). If the settings folder already has a copy, that copy is used, and feedback kept only on this computer before then moves there.
  - **Shared library** — the folder that the Knowledge, Papers and Figures screens use. If the user already downloaded the library another computer uses, "Connect" once; otherwise write the path.
  - **TeX** — shows the kind and year of the TeX used for PDF compiles and how many packages are installed; "Settings › LaTeX ›" opens the TeX section of [LaTeX](#/about/settings/latex). Without TeX it reads "Install TinyTeX in Settings › LaTeX ›".
  - **Agent connections** — shows how many are connected (n / 3) and opens Settings › Agents. Registration, commands and when each was called are only in Settings › Agents › Agent tools and connections.
  - **Agent accounts** — the row described above.
  - **Google** — [Google connection](#/about/settings/google) and [Google Calendar events](#/about/home/google-calendar).
- Google and GitHub keys stay on this computer. The user's name and affiliation and the commit name are shared by all their computers through the personal repository. Whichever computer edits them, at the next sync the other computers follow the later edit, and a new computer is filled in as soon as it pulls.
- How an app installed from an installer differs is in [Account sync for the installed app](#/about/settings/account-sync).
### Purpose
- A person who just got the app does not know what to set before using it, and the places to set things are spread over several screens and the terminal.
### Intent
- Finish the required steps on one Account page, and add the links the user needs when they want them. The account holds only what handles the user's own work information.
### Done when
- The user actually uses the Account page in their research.
- A person who just got the app finishes the four Getting started steps without a terminal.
- The user's name, affiliation and commit name edited on one computer are the same on their other computers.
### Out of scope
- Agent accounts (Claude and Codex accounts, API keys) are added and chosen in Settings › Agents, not on the Account page.
### Stop when
- The user decides it is better to set the account and links separately in the terminal and in each service.
### Keep
- The commit name is used only for this app's commits and for commits of agent conversations inside the app. The global git settings do not change. Commits that change the app use the GitHub noreply address instead of the email written here (12/28).
- Sign-in keys stay only in this computer's secure storage.
- A public repository is not accepted as the personal repository.
- The user's name, affiliation and commit name follow the computer that edited them last.
- While agent conversations are working, setting the personal repository does not restart the app.
### Decisions
- **Settings › Account becomes the Getting started list, so a person who downloads the app can use it at once.** (2026-10-21)
  - Source: #219
- **GitHub sign-in happens inside the app with a code, and the key is kept in this computer's secure storage.** (2026-10-30)
- **GitHub sign-in moves from required to optional.** (2026-10-31)
  - Source: #341
- **Setting the personal repository pulls it at once, and the commit name can be filled from the GitHub account.** (2026-11-19)
  - Source: #467
- **The account is one page opened by the account button above the Settings gear on the rail.** (2026-11-19)
  - Source: #470
- **The commit name is written in the app settings, and the global git settings do not change. The user's details (name, affiliation, commit name) are shared by all their computers.** (2026-11-20)
- **The account holds only what handles the user's own work information, such as GitHub and Google, and agent accounts are added and chosen in Settings › Agents (user decision, replacing 11/20 "add accounts on the Account screen, choose them in Settings"). The "Optional" section is renamed "Connections".** (2026-12-01)
- **The Projects on your other computers section shows only while Use on several devices is on.** (2026-12-02)
  - Source: #979
- **"AI connection" becomes a required Getting started step (spec 85; the user: "make subscription sign-in work with popular sign-ins besides Claude").** (2026-12-12)
  - Why: Getting started could finish with no AI at all, so a newcomer took the app for one that needs a Claude subscription, or got stuck only on opening a conversation.
  - Revisit when: many people use the app without agents and the AI connection should become optional again.
  - Source: #1218, spec 85, user decision
- **GitHub sign-in is needed only to download GitHub repositories or to keep several computers in step (2026-11-08). Only the admin app's GitHub sign-in also asks for the `workflow` permission.** (2026-12-26)
  - Why: even when the user allowed a change to CI files, the app-fix conversation could not push its pull request, and the user had to push from a terminal.
  - Revisit when: the app's sign-in moves to one that grants permissions per repository (a GitHub App).
  - Source: the user's "Proceed" on the feedback
