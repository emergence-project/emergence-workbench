---
id: plugins
card: feature
tier: core
status: active
definition: layout/settings
component: 설정
title: { ko: 기능 켜기 · 끄기, en: Turning features on and off }
goal:
  ko: 사용자는 설정 › 확장 기능에서 끌 수 있는 확장을 이 컴퓨터에서 켜고 끄고, 끈 확장이 앱 어디에서도 빠지되 연구 파일은 남는 것을 본다.
  en: The user turns extensions that can be off on and off on this computer in Settings › Extensions, and sees an extension that is off leave the whole app while its research files stay.
summary:
  ko: 설정 › 확장 기능에서 앱에 함께 들어 있는 기능 가운데 끌 수 있는 것을 이 컴퓨터에서 켜고 끕니다. 확인 창 없이 바로 바뀌고, 끄면 다시 시작하지 않아도 화면 · API · 에이전트 도구에서 빠지며 연구 파일은 지우지 않습니다.
  en: Settings › Extensions turns the features that ship with the app and can be off on or off on this computer. It changes at once without a confirmation; once off, without a restart, it leaves the screens, the API and the agent tools, and research files are not deleted.
code:
  - apps/web/src/FeatureSettings.tsx
  - packages/core/src/plugins/manifest.ts
  - apps/server/src/pluginTools.ts
  - apps/server/src/plugins/index.ts
  - apps/web/src/plugins/index.tsx
  - apps/server/src/routes/plugins.ts
  - apps/web/src/api/plugins.ts
---
<!-- ko -->
- Mac에서 받아쓰기를 고르고 「설치하고 켜기」를 누르면 인식 엔진과 모델을 준비합니다. 스위치를 끄면 마이크가 사라지고 다시 켜면 설치한 파일을 그대로 씁니다.
- 앱에 함께 들어 있는 기능 가운데 끌 수 있는 것(흐름 · 에이전트 제안)을 이 컴퓨터에서 켜고 끕니다. 화면은 목록과 상세 둘입니다.
  - 목록은 기능마다 한 줄입니다: 이름과 단계 태그(「실험」 · 「베타」, 안정이면 태그 없음), 켜짐 · 꺼짐을 알리는 작은 글씨 한 줄, 스위치. 설명 글은 목록에 없습니다.
  - 상세는 줄을 누르면 열립니다(`#/settings/features/<기능>`): 설명과 소개로 가는 길, 상태 · 나타나는 곳 · 설정 · 에이전트 도구(읽기 · 쓰기) · 꺼도 남는 파일 · 버전.
  - 상세는 기능이 자기를 적어 둔 선언(`manifest.ts`)만으로 그리고, 에이전트 도구만 서버가 그 기능의 등록에서 읽습니다(`pluginTools.ts`).
- 실험 기능에는 날짜도 알림도 없이 태그만 있습니다. 남길지 없앨지는 사용자가 말로 정하고, 그때 그 기능의 선언에서 단계를 고칩니다.
- 되돌릴 수 있으므로 확인 창 없이 바로 바뀌고, 알림의 「되돌리기」로 돌립니다.
- 끄기는 그 기능을 앱에 등록하지 않을 뿐 연구 파일을 지우지 않아, 다시 켜면 그대로 돌아옵니다.
  - 끄면 다시 시작하지 않아도 사이드바 줄 · 「내 차례」 수 · 그 화면 · API(404) · 에이전트 MCP 도구와 안내에서 빠집니다.
  - 옛 주소로 들어오면 「꺼져 있습니다」와 「켜기」 버튼, 설정으로 가는 길이 보입니다.
  - 파일을 지키는 검사(바뀐 것 검사)는 꺼도 그대로 돕니다.
- 다른 기능이 쓰는 기능은 스위치가 잠기고 까닭이 적힙니다.
- 켜짐 상태는 이 컴퓨터의 앱 설정(`config.yaml`의 `plugins:`)에만 적혀 다른 컴퓨터와 맞추지 않습니다.
- 켜고 끄는 것은 사용자만 합니다. 에이전트의 직접 요청은 서버가 거절합니다. 중앙은 설정 제안 카드로 제안하고, 사용자가 승인하면 바뀝니다([중앙 대화](#/about/agents/central-conversation), 명세 139).
  - 켜기 전에 알아야 할 위험은 그 기능의 선언(`risks`)에 한 번만 적습니다. 상세는 설명 뒤에 이어 보이고, 카드는 추가 설명에 ⚠와 함께 보입니다.
  - 받아쓰기처럼 먼저 설치하는 기능(`setup`)은 카드에서 켜지 않고 「설정 열기」만 있습니다.
  - 중앙이 서버에서 돌면 카드는 서버의 기능을 바꿉니다. 이 컴퓨터의 것은 그대로입니다.
- 기능의 코드는 `plugins/<기능>/` 폴더(core · server · web)에 모이고, 앱 본체는 등록부 둘(server · web의 `plugins/index`)만 부릅니다.
- 공개판에서는 흐름 · 에이전트 제안 · 단체방 · 토론이 흐린 줄로 함께 있고, 「추후 배포 예정」 태그가 붙으며 스위치가 없습니다.
  - 목록 아래 한 줄이 이 버전에서는 켤 수 없다고 적고 소개 › 실험으로 잇습니다. 서버도 켜는 요청을 막습니다(403).
  - 이미 켜 둔 설치는 그대로 켜져 있고 보통 줄로 보여 끌 수 있습니다. 관리자 앱은 스위치로 켜고 끕니다.
- 아직 없는 것: 상세에 기능의 설정 항목 그리기.
### 목적
- 쓰지 않는 확장 때문에 앱이 무거워지지 않게, 확장을 컴퓨터마다 켜고 끕니다.
### 의도
- 끄기는 등록을 빼는 것일 뿐이라 언제든 되돌릴 수 있고, 연구 파일은 건드리지 않습니다.
### 종결 조건
- 사용자는 설정 › 확장 기능에서 확장을 실제로 켜고 끄며 쓴다.
- 사용자는 끈 확장이 화면 · 알림 · 에이전트 도구에서 빠지고, 다시 켜면 파일이 그대로 돌아오는 것을 본다.
### 범위 밖
- 켜짐 상태를 다른 컴퓨터와 맞추는 것. 이 컴퓨터의 설정에만 둡니다(11/27).
- 실험 기능의 다시 볼 날과 알림 띠. 단계 태그만 둡니다(11/29).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 끄기는 연구 파일을 지우지 않습니다.
- 꺼도 파일을 지키는 검사는 돕니다.
- 켜짐 상태는 이 컴퓨터의 `config.yaml`에만 적습니다.
### 결정
- **실험 기능을 플러그인으로, 컴퓨터마다 설치 · 제거한다.** (2026-11-27)
  - 출처: #773
- **설정 › 기능을 목록과 상세로 나누고 「켜기 · 끄기」라 부른다.** (2026-11-28)
  - 까닭: 설명은 줄을 누른 화면에 둔다.
  - 출처: #793
- **실험 단계는 날짜와 알림 없이 태그만 둔다.** (2026-11-29)
  - 출처: #796
- **공개판에서는 실험 기능을 「추후 배포 예정」으로 보이고 켤 수 없게 한다.** (2026-12-02)
  - 출처: #979

<!-- en -->
- On Mac, select Dictation and choose “Install and enable” to prepare the engine and model. The switch hides the microphone when off and reuses the installed files when turned back on.
- Features that ship with the app and can be turned off (Flow, Agent proposals) are turned on or off on this computer. There are two screens, a list and a detail.
  - The list has one row per feature: its name with a stage tag (Experiment or Beta; a stable feature has no tag), one small line saying on or off, and a switch. The list carries no description.
  - The detail opens when a row is clicked (`#/settings/features/<feature>`): the description and a way to About, then status, where it appears, settings, agent tools (read or write), files kept when off, and the version.
  - The detail is drawn from the feature's own manifest (`manifest.ts`) alone; only the agent tools are read by the server from the feature's registration (`pluginTools.ts`).
- An experimental feature has only its tag, with no date and no notice. The user decides in words whether to keep or drop it, and the stage in the feature's manifest is changed then.
- Since it can be undone, it changes at once without a confirmation, and Undo in the notice turns it back.
- Turning off only skips registering the feature; research files are not deleted, so turning it on brings everything back.
  - Once off, without a restart, it leaves the sidebar, the "Your turn" counts, its screen, the API (404) and the agents' MCP tools and instructions.
  - An old address shows that it is turned off, a Turn on button and a way to Settings.
  - The checks that protect files (change checks) keep running when it is off.
- A feature another feature uses has its switch locked with the reason.
- The state is written only in this computer's app settings (`config.yaml` `plugins:`) and is not synced to other computers.
- Only the user turns a feature on or off. The server refuses a direct request from an agent. Central proposes it on a settings card, and it changes when the user approves ([Central conversation](#/about/agents/central-conversation), spec 139).
  - What the user should know before turning it on is written once, in the feature's manifest (`risks`). The detail shows it after the description, and the card shows it in Details with ⚠.
  - A feature that is installed first, such as Dictation (`setup`), is not turned on from the card, which has only "Open settings".
  - When Central runs on the server, the card changes the server's feature. This computer's stays as it is.
- A feature's code sits in `plugins/<feature>/` folders (core, server, web), and the app core calls only the two registries (`plugins/index` in server and web).
- In the public build, Flow, Agent proposals, Group room and Debate are dim rows in the same list, tagged "Coming later", with no switch.
  - A line under the list says they cannot be turned on in this build and links to About › Experiments. The server also refuses requests to turn them on (403).
  - An install that already has one on keeps it on, shown as an ordinary row that can be turned off. The maintainer's app turns them on and off with switches.
- Not there yet: drawing a feature's setting items in its detail.
### Purpose
- Turn extensions on and off per computer, so extensions the user does not use do not weigh the app down.
### Intent
- Turning off only removes the registration, so it can always be undone and research files are left alone.
### Done when
- The user actually turns extensions on and off in Settings › Extensions.
- The user sees an extension that is off leave the screens, notices and agent tools, and its files come back when they turn it on again.
### Out of scope
- Syncing the on/off state with other computers. It stays in this computer's settings (11/27).
- Review dates and notice strips for experimental features. Only the stage tag stays (11/29).
### Stop when
- Nothing decided yet (not found in the records when converted on 12/7).
### Keep
- Turning off does not delete research files.
- The checks that protect files keep running when it is off.
- The on/off state is written only in this computer's `config.yaml`.
### Decisions
- **Experimental features become plugins, installed and removed per computer.** (2026-11-27)
  - Source: #773
- **Settings › Features splits into a list and a detail, and is called "turn on and off".** (2026-11-28)
  - Why: the description lives on the screen a row opens.
  - Source: #793
- **An experimental stage is only a tag, with no date and no notice.** (2026-11-29)
  - Source: #796
- **The public build shows experimental features as "Coming later" and cannot turn them on.** (2026-12-02)
  - Source: #979
