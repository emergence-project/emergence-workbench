---
id: group-room
card: feature
tier: optional
status: active
definition: ext/group-room
title: { ko: 단체방, en: Group room }
goal:
  ko: 사용자는 중앙에서 여러 에이전트를 @로 불러, 각자 서로 보지 않고 답하게 한 뒤 방장이 정리하게 한다.
  en: The user calls several agents in Central with @, has each answer without seeing the others, and has the host sum up.
summary:
  ko: 중앙은 여럿이 말하는 방입니다. 방장(수정 권한, 지금 Claude) 말고 다른 에이전트는 답하거나 요약하고 앱 개선을 카드로 제안하며, @이름 · @모두로 받는 이를 정합니다. 여럿을 부르면 각자 서로의 답을 보지 않고 답하고 방장이 마지막에 정리합니다. 실험이라 새 설치에서는 꺼져 있습니다.
  en: Central is a room where several agents talk. Apart from the host (edit permission, now Claude), agents answer or summarize and suggest app improvements as cards, and @name or @all sets who receives. Several called agents answer without seeing each other, and the host sums up last. It is an experiment and is off on a new install.
code:
  - apps/server/src/agentRoom.ts
  - apps/server/src/roomSuggest.ts
  - apps/server/src/roomAttach.ts
  - apps/server/src/mcpRoom.ts
  - apps/server/src/routes/agentRoom.ts
  - apps/web/src/CentralRoom.tsx
  - apps/web/src/roomCalls.ts
  - apps/web/src/MemberError.tsx
  - packages/core/src/chat-room.ts
was: [agents/group-room]
---
<!-- ko -->
- **중앙 = 여럿이 말하는 방**(11/20): 방에 있는 에이전트와 권한은 오른쪽 레일 맨 아래 확장 자리의 「단체방 · 토론」 패널에서 봅니다(12/31). **방장**은 **수정**(하위 대화 · 파일 · PR)을 가진 사람이고 지금은 Claude입니다. 다른 사람은 **답변 · 제안**(부르면 방에서 답하고 앱 개선을 제안함) 또는 **요약**(부르면 다섯 줄까지 접힌 요약)입니다(12/26 이름을 바꿈). 둘 다 읽기 전용으로 돌아 파일과 기록을 고치지 못합니다. 처음 방은 Claude(수정)와 Codex(답변 · 제안)입니다.
- **앱 개선 제안**(12/26): 「답변 · 제안」 참가자가 답에 앱 개선을 제안하면 중앙 대화에 피드백 카드가 뜨고, 카드에 제안한 이가 보입니다. 사용자가 「올리기」를 눌러야 피드백으로 올라갑니다([대화가 남긴 피드백](#/about/feedback/from-chat)). 참가자에게 앱 도구를 주지 않고, 앱이 답에 정한 꼴로 적힌 제안을 읽습니다. 한 답에 둘까지이고, 카드로 열지 못한 제안은 답 글에 남습니다.
- **받는 이**: 그냥 말하면 방장만, `@Codex`처럼 부르면 그 사람만(방장은 답하지 않음), `@모두`(`@all`도 같음)면 모두가 받고 방장이 마지막에 정리합니다. `@Codex가` · `(@Codex)` · `@Codex,@Gemini`처럼 조사나 괄호, 쉼표가 붙어도 부른 것입니다(12/29). 입력란에서 @를 누르면 방 사람과 「모두」가 먼저 나오고, 지금 누가 받는지가 보입니다. 폰에서는 방장 말고 다른 이에게 갈 때만 보입니다(2027-01-02).
- **부른 이름의 칩**(12/31): @ 메뉴에서 고르거나 `@codex`를 치고 빈칸을 넣으면 이름이 글 맨 앞의 칩이 됩니다. 칩에는 그 에이전트의 모델과 노력이 보이고, 지난번에 고른 값 그대로 바로 부릅니다. 바꾸려면 칩을 눌러 모델 · 노력 메뉴를 엽니다. 메뉴는 저절로 열리지 않고, 글을 쓰면 닫힙니다. 고른 값은 「참가와 권한」의 값과 같아 바꿀 때까지 다음 부름에도 씁니다. 글 맨 앞에서 지우기를 누르면 칩이 빠집니다. 방장과 「모두」의 칩에는 모델이 없습니다. 조사가 붙은 이름(`@Codex가`)은 글자로 남습니다. 한 명을 칩으로 부르면 「받는 이」 줄은 숨고, 그 밖에는 칩에 없는 사람의 모델 알약이 그 줄에 보입니다. 보낸 말의 맨 앞 이름도 칩으로 보이고, 저장하는 글은 `@Codex …` 그대로입니다.
- **각자 답**: 여럿을 부르면 각자 그 말까지의 같은 대화만 보고 서로의 답을 보지 않은 채 동시에 답하고, 방장만 다 나온 뒤 모두의 답을 봅니다. 다음 차례부터는 앞 답들도 방 대화로 함께 봅니다. 서로 비판하게 하려면 [토론](#/about/ext-features/debate)을 엽니다. 방장이 아직 못 본 다른 사람의 답은 다음에 방장에게 말할 때 함께 갑니다.
- **답의 길이**(12/31): 「답변 · 제안」 참가자의 답에는 줄 수 제한이 없습니다. 기본은 간결하게 답하고, 물음이 복잡하거나 사용자가 자세히 물으면 근거 · 반론 · 대안을 충분히 적습니다. 판정을 물으면 첫 줄은 「판정: …」입니다. 답은 8,000자까지 남고, 방장에게도 같은 길이로 갑니다.
- **붙인 것**(12/29): 부른 사람도 붙인 글과 올린 파일의 내용을 받습니다. 그림과 글을 뽑을 수 없는 파일은 볼 수 없다고 알려 줍니다.
- **멈추기와 한도**(12/29): 답하는 중인 참가자마다 「멈추기」가 있습니다. 답은 6분까지 기다립니다. 멈추거나 한도를 넘은 답, 빈 답, 쓰다가 거절로 끝난 답은 오류로 남고, 방장은 그 사람이 답하지 못했다고 듣습니다.
- **방장이 묻고 초대하기**: 방장도 다른 사람에게 물을 수 있고(한 번에 방 규칙의 수까지, 처음 2), 방 규칙이 허락하면 요약이나 답변 · 제안으로 초대합니다. 그때 방에 「Claude가 Gemini를 「요약」으로 초대 · 이유: …」 한 줄이 남고, 사용자는 바로 내보낼 수 있습니다.
- **답한 모델**(12/26): 참가자의 답마다 이름 옆에 실제로 쓴 모델과 노력이 보입니다. 그 에이전트의 실행 프로그램이 알린 것만 적습니다(Codex는 `codex exec`의 머리, Gemini는 답에 붙은 사용량). 알리지 않으면 「모델 확인 불가」라고 적고, 설정한 모델을 「설정: …」으로 따로 적습니다. 고른 모델을 적용하지 못하면 다른 모델의 답을 받지 않고 까닭을 보입니다(12/29).
- **답한 권한**(12/26): 답의 이름 옆 권한은 그 답을 부를 때의 권한입니다. 나중에 권한을 바꾸거나 참가자를 내보내도 지난 답의 표시는 그대로입니다. 지금 권한은 「참가와 권한」에 보입니다.
- **답하지 못함**(12/28): 참가자가 답하지 못하면 답 자리에 까닭이 보입니다. 설정이 덜 된 탓이면(설치 · 로그인 · Gemini API 키) 그 옆에 고치는 설정 화면으로 가는 링크가 붙습니다. 토론의 답도 같습니다. 고친 뒤에는 그 참가자를 다시 부릅니다.
- **방장의 물음**(12/28): 방장이 물어 받은 답은 머리줄에 그 물음의 첫 줄이 보입니다. 길면 물음만 줄이고, 마우스를 올리면 물음이 보입니다. 이름 · 권한 · 모델은 줄이지 않습니다.
- **참가와 권한**: 중앙의 「단체방 · 토론」 패널에서 에이전트마다 알약 둘로 권한과 모델 · 노력을 바꾸고, 초대하거나 내보냅니다. 그 아래에 방 규칙과 [토론](#/about/ext-features/debate) 기록이 있습니다(12/31). 권한 알약에 마우스를 올리면 되는 일과 안 되는 일이 보입니다. 고른 모델은 다음에 부를 때부터 씁니다. 방장의 모델은 중앙 입력란의 모델과 같은 값입니다. 여기서 방 규칙(방장이 초대 · 새로 들어올 때 권한 · 방장이 한 번에 부르는 수)도 정합니다. 방에는 사용자 빼고 넷까지 둡니다. 수정(방장)을 다른 에이전트에게 넘기는 것은 다음 단계입니다.
- **실험**(12/2): 새 설치(이 컴퓨터에서 처음 켠 앱)에서는 꺼져 있어 중앙은 방장 혼자입니다. 「단체방 · 토론」 패널 · 입력란 @ 메뉴의 방 사람 · `/토론` · 토론 기록이 없고, `@Codex`나 `/토론`도 보통 말로 중앙에게 갑니다. 중앙의 첫 안내에도 방 · 토론 줄이 없고 방 도구(`room_ask` · `room_invite` · `room_remove` · `debate_open`)와 방 · 토론 API도 없습니다. 그 전부터 쓰던 맥은 켜져 있습니다. 아직 플러그인이 아니라 설정 › 확장 기능에 줄이 없고, 켜짐은 설정 파일 `plugins:`의 `group-room` 한 줄입니다([단체방 · 토론 확장](#/about/ext/group-room)).
### 목적
- 한 에이전트의 답에만 기대지 않고, 같은 물음에 여러 에이전트의 생각을 따로 받습니다.
### 의도
- 여럿이 답할 때 서로의 답을 보지 않게 해 한쪽으로 쏠리지 않게 하고, 파일을 고치는 것은 방장 하나만 합니다.
### 종결 조건
- 사용자는 단체방을 실제 연구에 쓴다.
- 사용자는 `@모두`로 물어 에이전트마다 따로 낸 답과 방장의 정리를 받는다.
- 사용자는 방 사람의 권한을 바꾸거나 내보낸다.
### 범위 밖
- 수정(방장)을 다른 에이전트에게 넘기는 것. 다음 단계로 미뤘습니다(11/20).
### 중단 조건
- 점검한 뒤 사용자가 단체방이 쓸모없다고 판단할 때(본체와 확장: 「점검 뒤 뗄 예정」).
### 지킬 것
- 방장 말고는 파일을 고치지 않습니다.
- 참가자의 제안은 카드까지만 갑니다. 참가자가 스스로 올리거나 승인하지 못합니다.
- 여럿을 부르면 서로의 답을 보지 않고 답합니다. 방장만 다 나온 뒤 모두의 답을 봅니다.
- 꺼져 있으면 방 · 토론은 화면에도, 알림에도, 에이전트의 도구와 안내에도 나타나지 않습니다.
- 방에는 사용자 빼고 넷까지 둡니다.
### 결정
- **중앙 대화를 여럿이 말하는 방으로 한다: 방장 · @이름 · @모두 · 방 관리(1단계).** (2026-11-20)
  - 출처: #514
- **@all도 받고, 여럿이 답하는 방식을 각자 답 · 토론으로 나눈다.** (2026-11-20)
  - 출처: #527
- **방 권한 이름을 읽기 · 답변 · 수정으로 한다.** (2026-11-20)
  - 출처: #539
- **단체방 · 토론은 실험이라 새 설치에서 처음에 꺼 둔다.** (2026-12-02)
  - 출처: #974
- **방 참가자도 앱 개선을 제안하고, 올리는 것은 사용자가 카드에서 정한다. 권한 이름은 요약 · 답변과 제안 · 수정으로 한다.** (2026-12-26)
  - 까닭: 「읽기」와 「답변」은 둘 다 읽기 전용인데 이름은 도구를 쓸 수 있는 것처럼 보였고, 참가자는 앱 개선을 제안할 길이 없었습니다.
  - 다시 볼 때: 수정(방장)을 다른 에이전트에게 넘기는 단계를 만들 때.
  - 출처: 사용자 피드백 12/26 10:12 안 A
  - 바꾼 것: 2026-11-20 「방 권한 이름을 읽기 · 답변 · 수정으로 한다」
- **참가자마다 권한과 모델을 알약 둘로 고르고, 답에는 실행 프로그램이 알린 모델만 쓴 모델로 적는다.** (2026-12-26)
  - 까닭: 방에 부른 에이전트가 어떤 모델로 답했는지 볼 수도 정할 수도 없었습니다. 설정한 모델을 쓴 모델처럼 적으면 다른 모델로 돌았을 때 알 수 없습니다.
  - 다시 볼 때: 에이전트의 실행 프로그램이 쓴 모델을 알리는 방식이 바뀌어 「모델 확인 불가」가 늘 때.
  - 출처: 사용자 피드백 12/26 10:12
- **방 사람과 권한 · 초대 · 방 규칙은 토론 기록과 함께 오른쪽 레일의 확장 패널 하나에 둔다. 중앙 머리 아래의 방 사람 줄은 없앤다.** (2026-12-31)
  - 까닭: 같은 확장의 기능이 머리 아래 줄 · 「이 대화」 패널 · 토론 기록 패널에 나뉘어 있었습니다.
  - 다시 볼 때: 지금 방에 누가 있는지 몰라 잘못 부르는 일이 생길 때.
  - 출처: 사용자 피드백 12/31 00:19
- **중앙 입력란에서 부른 이름은 글 맨 앞의 칩으로 보이고, 거기서 모델과 노력을 고른다. 고른 값은 다음 부름에도 쓴다.** (2026-12-31)
  - 까닭: 부르는 자리에서는 그 에이전트가 어떤 모델로 답할지 보이지도, 바꿀 수도 없었습니다. 칩은 기록 입력란이 이미 쓰는 방식입니다.
  - 다시 볼 때: 글 중간에 칩을 두어야 할 때, 또는 한 번만 다른 모델로 부르는 일이 잦을 때.
  - 출처: 사용자 피드백 12/31 11:40
- **이름을 부르면 지난번 모델 · 노력으로 바로 부르고, 모델 메뉴는 칩을 눌러야 연다.** (2026-12-31)
  - 까닭: 부를 때마다 메뉴가 열려, 바꿀 것이 없어도 글을 가렸습니다.
  - 다시 볼 때: 모델을 확인하지 않고 불러 잘못된 모델로 답을 받는 일이 잦을 때.
  - 출처: 사용자 피드백 12/31 20:44
- **「답변 · 제안」 참가자의 검토 답에서 세 줄 제한을 없앤다. 기본은 간결하게, 물음과 요청에 따라 근거 · 반론 · 대안을 충분히 적는다.** (2026-12-31)
  - 까닭: 세 줄로는 검토의 근거와 반론이 빠져, 판정이 맞는지 따질 수 없었습니다.
  - 다시 볼 때: 간단한 물음에도 답이 길어져 읽기 어려울 때.
  - 출처: 사용자 피드백 12/31 11:33

<!-- en -->
- **Central is a room** (11/20): the agents in the room and their permissions show in the Group room and debate panel, at the extensions' place at the bottom of the right rail (12/31). The **host** is the one with **edit** (sub-conversations, files, pull requests), now Claude. Others have **answer · suggest** (answer in the room when called and suggest app improvements) or **summary** (a folded summary of up to five lines when called) (renamed 12/26). Both run read-only and cannot change files or records. A new room has Claude (edit) and Codex (answer · suggest).
- **Suggesting app improvements** (12/26): when a member with answer · suggest suggests an app improvement in its answer, a feedback card appears in the central conversation and shows who suggested it. Only the user's "File it" files it ([Feedback left by a conversation](#/about/feedback/from-chat)). Members get no app tools; the app reads suggestions written in a set form in the answer. An answer can hold up to two, and a suggestion that cannot open as a card stays in the answer text.
- **Recipients**: a plain message goes to the host only, `@Codex` goes only to Codex (the host does not answer), and `@모두` (or `@all`) goes to everyone, with the host answering last to sum up. A name still counts as called with brackets, a comma or a Korean particle attached, as in `(@Codex)` or `@Codex,@Gemini` (12/29). Typing @ in the input lists room members and "all" first, and the input shows who will receive the message. On the phone it shows this only when the message goes to someone other than the host (2027-01-02).
- **Chip of a called name** (12/31): picking a name in the @ menu, or typing `@codex` and a space, turns the name into a chip at the start of the text. The chip shows that agent's model and effort, and the call uses the last choice as it is. To change it, press the chip to open the model and effort menu; the menu never opens by itself, and typing closes it. The choice is the same value as in Members and permissions, so later calls use it until you change it. Backspace at the start of the text removes the chip. The chips of the host and "all" have no model. A name with a Korean particle (`@Codex가`) stays as text. When one member is called with a chip the "To" row is hidden; otherwise that row shows a model pill for each member without a chip. The name at the start of a sent message is a chip too, and the stored text stays `@Codex …`.
- **Answer alone**: when several are called, each sees the same conversation up to the user's message and answers at the same time without seeing the others; only the host sees them all, once they are in. From the next turn on those answers are part of the room conversation. For critique, open a [debate](#/about/ext-features/debate). Answers the host has not seen go along the next time the user talks to the host.
- **Answer length** (12/31): answers of members with Answer · suggest have no line limit. They are concise by default, and give the grounds, counterarguments and alternatives in full when the question is complex or the user asks for detail. When asked for a judgment, the first line is "Verdict: …". An answer is kept up to 8,000 characters and goes to the host at the same length.
- **Attachments** (12/29): called members also get attached text and the contents of uploaded files. They are told about images and files whose text cannot be read.
- **Stopping and the time limit** (12/29): each member that is answering has a Stop button. An answer is waited for up to 6 minutes. A stopped, late or empty answer, or one that ends in a refusal halfway, stays as an error, and the host is told that the member could not answer.
- **The host asks and invites**: the host can also ask members (as many at once as the room rule allows, 2 at first) and, if the rules let it, invite with summary or answer · suggest. The room then shows "Claude invited Gemini (Summary) · Reason: …", and the user can remove it at once.
- **Model of an answer** (12/26): each member's answer shows, next to the name, the model and effort it really used. Only what the agent's own program reports is shown (Codex in the header of `codex exec`, Gemini in the usage attached to its answer). Without a report it says "Model unknown" and names the chosen model apart as "set to: …". When the chosen model cannot be applied, the answer of another model is not taken and the reason shows instead (12/29).
- **Permission of an answer** (12/26): the permission next to the name on an answer is the one the member had when it was called. Changing the permission or removing the member later leaves earlier answers as they were. The current permission shows in Members and permissions.
- **Could not answer** (12/28): when a member cannot answer, the reason shows in place of the answer. When the cause is unfinished setup (install, sign-in or the Gemini API key), a link next to it opens the settings page that fixes it. Debate answers do the same. After fixing it, call the member again.
- **The host's question** (12/28): an answer the host asked for shows the first line of the question in its header. Only a long question is cut, and pointing at it shows the question. The name, permission and model are not cut.
- **Members and permissions**: in Central's Group room and debate panel, two pills per agent change its permission and its model and effort, Invite adds one and × removes it. The room rules and the [debate](#/about/ext-features/debate) log are below (12/31). Hovering the permission pill shows what that agent can and cannot do. The chosen model is used from the next call. The host's model is the same value as the model in Central's input. Here you also set the room rules (host may invite, permission for newcomers, how many the host calls at once). The room holds up to four besides the user. Handing edit (the host role) to another agent comes next.
- **Experiment** (12/2): on a new install (the first time the app runs on a computer) it is off and Central is the host alone. There is no Group room and debate panel, no room members in the @ menu, no `/debate` and no debate log, and `@Codex` or `/debate` go to Central as ordinary words. Central's first brief has no room or debate lines, and there are no room tools (`room_ask`, `room_invite`, `room_remove`, `debate_open`) or room and debate API. A Mac already in use keeps them on. It is not a plugin yet, so there is no row in Settings › Extensions; whether it is on is one `group-room` line in the settings file's `plugins:` ([Group room and debate extension](#/about/ext/group-room)).
### Purpose
- Get several agents' views on the same question separately, instead of relying on one agent's answer.
### Intent
- When several answer, they do not see each other's answers, so they do not lean one way; only the host changes files.
### Done when
- The user actually uses the group room in their research.
- The user asks with `@all` and gets each agent's separate answer and the host's summary.
- The user changes a member's permission or removes a member.
### Out of scope
- Handing edit (the host role) to another agent. It was left for a later step (11/20).
### Stop when
- After its review, the user decides the group room is not worth keeping (Core and extensions: "to be split off after their review").
### Keep
- Only the host changes files.
- A member's suggestion goes no further than a card. Members cannot file or approve it themselves.
- Several called agents answer without seeing each other's answers. Only the host sees them all, once they are in.
- When off, room and debate show nowhere: not on screens, in notices, or in the agents' tools and briefs.
- The room holds up to four besides the user.
### Decisions
- **The central conversation becomes a room where several talk: host, @name, @all and room management (step 1).** (2026-11-20)
  - Source: #514
- **Accept @all, and split answering by several into answer alone and debate.** (2026-11-20)
  - Source: #527
- **Room permissions are named read, answer and edit.** (2026-11-20)
  - Source: #539
- **Group room and debate are an experiment, so they start off on a new install.** (2026-12-02)
  - Source: #974
- **Room members may suggest app improvements, and the user decides on a card what is filed. Permissions are named summary, answer · suggest and edit.** (2026-12-26)
  - Why: "Read" and "answer" both ran read-only, but the names looked as if members could use tools, and members had no way to suggest an app improvement.
  - Revisit when: the step that hands edit (the host role) to another agent is built.
  - Source: the user's feedback 12/26 10:12, option A
  - Replaces: 2026-11-20 "Room permissions are named read, answer and edit"
- **Each member's permission and model are picked with two pills, and an answer names as used only the model its program reports.** (2026-12-26)
  - Why: the model of an agent called into the room could be neither seen nor chosen. Showing the chosen model as the used one would hide a run on another model.
  - Revisit when: an agent's program changes how it reports the model it used, and "Model unknown" shows more often.
  - Source: the user's feedback 12/26 10:12
- **Members and permissions, invitations and room rules sit with the debate log in one extension panel on the right rail. The room members row under Central's head is removed.** (2026-12-31)
  - Why: features of one extension were split over the row under the head, the This conversation panel and the debate log panel.
  - Revisit when: the user calls the wrong agent because who is in the room is not visible.
  - Source: the user's feedback 12/31 00:19
- **A name called in Central's input shows as a chip at the start of the text, and the model and effort are picked there. The choice is used for later calls too.** (2026-12-31)
  - Why: where you call an agent, the model it would answer with could be neither seen nor changed. The record input already uses such chips.
  - Revisit when: a chip is needed in the middle of the text, or calling once with another model becomes common.
  - Source: the user's feedback 12/31 11:40
- **Calling a name uses the last model and effort at once, and the model menu opens only when the chip is pressed.** (2026-12-31)
  - Why: the menu opened on every call and covered the text even when there was nothing to change.
  - Revisit when: agents are often called with the wrong model because it was not checked.
  - Source: the user's feedback 12/31 20:44
- **Review answers of members with Answer · suggest lose the three-line limit. They are concise by default, and give grounds, counterarguments and alternatives in full as the question and the request need.** (2026-12-31)
  - Why: three lines left out the grounds and counterarguments of a review, so the verdict could not be checked.
  - Revisit when: answers to simple questions grow too long to read.
  - Source: the user's feedback 12/31 11:33
