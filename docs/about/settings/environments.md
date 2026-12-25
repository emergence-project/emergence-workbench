---
id: environments
card: feature
tier: core
status: active
definition: layout/settings
component: 설정
title: { ko: 환경, en: Environments }
goal:
  ko: 사용자는 격리된 대화가 묻지 않고 쓰는 폴더를 환경마다 보고, 추가하고, 제거한다.
  en: The user sees, adds and removes, for each environment, the folders that isolated conversations use without asking.
summary:
  ko: 설정 › 에이전트 › 환경은 중앙 · 프로젝트와 라이브러리 · 앱 개발의 폴더를 정하는 쪽입니다. 환경을 누르면 앱이 정한 폴더와 내가 추가한 폴더가 보입니다. 폴더는 「읽기」나 「읽기와 수정」으로 추가하고, 추가할 수 없는 폴더는 이유를 보입니다.
  en: Settings › Agents › Environments sets the folders of Central, Projects and library, and App development. Pressing an environment shows the folders set by the app and the folders you added. A folder is added as Read or as Read and edit, and a folder that cannot be added shows the reason.
code: [apps/web/src/EnvFolders.tsx, apps/server/src/routes/envFolders.ts, apps/server/src/envFolders.ts, apps/server/src/agentWallNotice.ts, packages/core/src/contract/envFolders.ts]
---
<!-- ko -->
- 환경은 셋입니다: 중앙, 프로젝트와 라이브러리, 앱 개발. 목록의 줄마다 수정 폴더와 읽기 폴더의 수가 보이고, 누르면 그 환경이 열립니다. 주소는 `#/settings/agents/environments/<central · project · app>`입니다.
- **앱이 정한 폴더**는 제거할 수 없습니다. 실제 폴더는 대화마다 다릅니다. 도구 폴더(언어 · 꾸러미 · TeX)는 한 줄로만 보입니다.
- **내가 추가한 폴더**는 「추가」로 넣습니다. 다른 환경에 추가한 폴더는 메뉴에서 바로 고르고(「읽기」로 들어감), 새 폴더는 「폴더 고르기…」의 창에서 경로를 적거나 Finder에서 고릅니다.
  - 접근은 「읽기」와 「읽기와 수정」입니다. 줄의 고르기로 바꿉니다. 중앙은 「읽기」만 됩니다.
  - 추가할 수 없는 폴더는 창에 이유가 보입니다. 무엇을 거절하는지는 [명령의 OS 격리](#/about/promises/command-sandbox)에 있습니다.
  - 추가한 뒤 없어지거나 쓸 수 없게 된 폴더는 「쓰이지 않음」과 이유가 줄에 보입니다. 안에 폴더가 너무 많아져 「읽기」로 낮춘 폴더도 이유가 보이고, 수를 셀 때 읽기 폴더로 셉니다.
  - 제거하면 목록에서만 빠지고 폴더는 그대로 있습니다.
- 추가한 폴더는 열린 대화도 다음 지시부터 씁니다. 뒤에서 도는 명령이 있으면 그 명령이 끝난 뒤의 지시부터입니다. 제거하면 쉬는 대화는 바로 닫고, 일하는 대화는 하던 차례와 뒤에서 도는 명령이 끝난 뒤 닫습니다. 다음 차례부터 막힙니다.
- 격리가 걸리지 않는 환경은 목록에 「격리 없음」이 보이고, 연 쪽에 폴더 목록이 쓰이지 않는다고 적습니다. 앱 개발은 [대화 기본 설정](#/about/settings/conversation-defaults)에서 격리를 켭니다.
- 지금은 맥에서 격리된 Claude · Codex 대화만 이 목록을 따릅니다. 대화마다 격리되었는지는 「이 대화」의 기본정보에 보입니다.
- 값은 이 컴퓨터의 설정 파일(`config.yaml`)에 있고 다른 컴퓨터와 맞추지 않습니다. 개인 저장소를 정해 두었으면 그 파일의 사본이 이 컴퓨터의 자리에 백업되므로, 폴더 경로도 비공개 개인 저장소에 올라갑니다. 연구 저장소에는 올라가지 않습니다.
### 목적
- 격리한 대화가 어느 폴더를 읽고 수정하는지 사용자가 알고 정할 수 있어야 합니다.
### 의도
- 앱이 정한 폴더와 사용자가 추가한 폴더를 한 목록에서 나눠 보이고, 셸과 파일 도구가 그 목록 하나를 씁니다.
### 종결 조건
- 사용자는 환경의 폴더를 실제 연구에 쓴다.
- 사용자가 폴더를 추가하면 그 환경의 대화가 다음 차례부터 묻지 않고 읽는다.
- 사용자가 추가할 수 없는 폴더를 고르면 이유를 본다.
### 범위 밖
- 프로젝트마다 다른 환경은 만들지 않습니다.
- 모델 · 노력 · 계정 · 권한은 환경에 두지 않습니다.
### 중단 조건
- 사용자가 폴더를 환경이 아니라 대화마다 정하는 편이 낫다고 판단할 때.
### 지킬 것
- 격리가 걸리지 않으면 그렇다고 보입니다. 쓰이지 않는 목록을 쓰이는 것처럼 보이지 않습니다.
- 에이전트의 도구로는 폴더를 추가하지 못합니다.
### 결정
- **환경 셋의 폴더를 설정 › 에이전트 › 환경에서 정하고, 환경은 목록에서 하나씩 연다(사용자 「추천대로 승인」, 명세 138).** (2026-12-25)
  - 까닭: 폴더 목록이 길어질 수 있고 폰에서도 같은 모양이어야 한다. 환경 셋을 나란히 두는 안은 버렸다.
  - 다시 볼 때: 네트워크와 도구가 이 쪽에 들어온 뒤 한 쪽이 너무 길어지면.
  - 출처: `.agents/specs/138-environment-settings.md`.

<!-- en -->
- There are three environments: Central, Projects and library, and App development. Each row of the list shows how many folders are edited and read, and pressing it opens that environment. The address is `#/settings/agents/environments/<central · project · app>`.
- **Folders set by the app** cannot be removed. The actual folder differs per conversation. Tool folders (languages, packages, TeX) are one row.
- **Folders added by you** go in with "Add". A folder already added to another environment can be picked from the menu (it goes in as Read), and "Choose a folder…" opens a dialog where you type a path or choose it in Finder.
  - Access is Read, or Read and edit. The selector in the row changes it. Central takes Read only.
  - A folder that cannot be added shows the reason in the dialog. What is refused is listed in [OS isolation for commands](#/about/promises/command-sandbox).
  - A folder that later disappears or becomes unusable shows "Not used" and the reason in its row. A folder lowered to Read because it now has too many folders inside also shows the reason and counts as a folder that is read.
  - Removing takes it off the list only; the folder itself is unchanged.
- Open conversations use an added folder from the next message, or from the first message after their background commands end. When a folder is removed, a resting conversation closes at once, and a working one closes after its current turn and its background commands end. The folder is blocked from the next turn.
- An environment without isolation shows "Not isolated" in the list, and its page says the folder list is not used. For App development, isolation is turned on in [Conversation defaults](#/about/settings/conversation-defaults).
- For now only isolated Claude and Codex conversations on a Mac follow this list. Basic info in This conversation shows whether a conversation is isolated.
- The values are in this computer's settings file (`config.yaml`) and are not matched with other computers. If you set a personal repository, a copy of that file is backed up in this computer's place there, so the folder paths go to that private repository too. They are not pushed to a research repository.
### Purpose
- The user must be able to know and decide which folders an isolated conversation reads and edits.
### Intent
- Show the folders set by the app and the folders the user added in one list, and have the shell and the file tools use that one list.
### Done when
- The user actually uses the environment folders in their research.
- When the user adds a folder, conversations of that environment read it without asking from their next turn.
- When the user picks a folder that cannot be added, they see the reason.
### Out of scope
- There are no separate environments per project.
- Model, effort, account and permissions are not part of an environment.
### Stop when
- The user decides it is better to set folders per conversation instead of per environment.
### Keep
- When isolation is not active, say so. Never show an unused list as if it were in use.
- An agent's tools cannot add folders.
### Decisions
- **The folders of the three environments are set in Settings › Agents › Environments, and environments open one at a time from a list (user "approved as recommended", spec 138).** (2026-12-25)
  - Why: a folder list can grow long, and the phone needs the same shape. Showing the three environments side by side was dropped.
  - Revisit when: the page becomes too long after network and tools are added to it.
  - Source: `.agents/specs/138-environment-settings.md`.
