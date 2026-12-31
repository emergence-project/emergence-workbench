---
id: group-room
card: extension
tier: optional
attaches: [layout/agents]
title: { ko: 단체방 · 토론, en: Group room and debate }
summary:
  ko: 중앙 대화를 여러 에이전트가 말하는 방으로 만들고, 틀리면 비싼 판정을 여럿의 토론에 묻는 실험 확장입니다. 새 설치에서는 꺼져 있습니다.
  en: An experimental extension that makes the central conversation a room where several agents talk, and puts verdicts that are costly if wrong to a debate among them. It is off on a new install.
code:
  - packages/core/src/plugins/manifest.ts
  - apps/server/src/agentRoom.ts
  - apps/web/src/CentralRoom.tsx
---
<!-- ko -->
- 단체방 · 토론은 아직 플러그인이 아닙니다. 켜짐은 이 컴퓨터의 앱 설정 `config.yaml`의 `plugins:`에 적힌 `group-room` 한 줄이고, 적은 것이 없으면 꺼짐입니다.
### 목적
- 한 에이전트의 답에만 기대지 않고, 같은 물음에 여러 에이전트의 생각과 비판을 받습니다.
### 끄면 달라지는 것
- 끄면 중앙은 방장 혼자입니다. 오른쪽 레일의 「단체방 · 토론」 패널(참가와 권한 · 방 규칙) · 입력란 @ 메뉴의 방 사람 · `/토론` · 토론 기록이 없고, `@Codex`나 `/토론`도 보통 말로 중앙에게 갑니다.
- 끄면 중앙의 첫 안내에 방 · 토론 줄이 없고, 방 도구(`room_ask` · `room_invite` · `room_remove` · `debate_open`)와 방 · 토론 API도 없습니다.
- 설정 › 확장 기능에는 아직 줄이 없어 화면에서 켜고 끄지 못합니다.
- 새 설치에서는 꺼져 있습니다. 새 설치 표식이 없는 설정, 곧 그 전부터 쓰던 맥은 켜진 그대로입니다. 공개판에서는 켤 수 없습니다(「추후 배포 예정」).
### 지킬 것
- 꺼져 있으면 방 · 토론은 화면에도, 알림에도, 에이전트의 도구와 안내에도 나타나지 않습니다.
- 플러그인으로 뗀 뒤에도 켜짐 상태는 같은 `plugins:`의 `group-room` 줄로 이어집니다.
### 결정
- **단체방 · 토론을 선택 확장으로 정하고, 점검 뒤 플러그인으로 뗀다.** (2026-11-28)
  - 출처: #782
- **단체방 · 토론은 실험이라 새 설치에서 처음에 꺼 둔다.** (2026-12-02)
  - 까닭: 공개 배포 준비.
  - 출처: #974

<!-- en -->
- Group room and debate are not a plugin yet. Whether they are on is one `group-room` line in `plugins:` of this computer's app settings `config.yaml`; with no line, they are off.
### Purpose
- Get several agents' views and critique on the same question, instead of relying on one agent's answer.
### When off
- When off, Central is the host alone. There is no Group room and debate panel (members and permissions, room rules) on the right rail, no room members in the @ menu of the input, no `/debate` and no debate log, and `@Codex` or `/debate` go to Central as ordinary words.
- When off, Central's first brief has no room or debate lines, and there are no room tools (`room_ask`, `room_invite`, `room_remove`, `debate_open`) and no room or debate API.
- Settings › Extensions has no row for them yet, so the user cannot turn them on or off on the screen.
- A new install has them off. Settings without the new-install mark, that is a Mac already in use before, keep them on. The public build cannot turn them on ("Coming later").
### Keep
- When off, room and debate show nowhere: not on screens, in notices, or in the agents' tools and briefs.
- After they are split off as a plugin, whether they are on carries over in the same `group-room` line of `plugins:`.
### Decisions
- **Group room and debate are set as an optional extension, to be split off as a plugin after their review.** (2026-11-28)
  - Source: #782
- **Group room and debate are an experiment, so they start off on a new install.** (2026-12-02)
  - Why: preparing the public release.
  - Source: #974
