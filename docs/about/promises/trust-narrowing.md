---
id: trust-narrowing
title: { ko: 설정을 좁히면 열린 대화도, en: Narrowing reaches open conversations }
summary:
  ko: 설정 › 에이전트 › 대화 기본 설정에서 시작 권한을 좁히면, 그 대화에서 권한을 직접 고르지 않은 열린 대화도 좁아진 칸만 따라 낮아집니다(쉬는 대화는 바로, 일하는 대화는 다음 차례부터). 넓히면 새 대화부터이고, 설정을 바꾸지 않으면 아무것도 바뀌지 않습니다.
  en: When a starting permission is narrowed in Settings › Agents › Conversation defaults, open conversations whose permission was not picked in them are lowered on the narrowed axes only (idle ones at once, working ones from their next turn). Widening applies to new conversations, and nothing changes unless the setting changes.
code:
  - apps/server/src/agentTrustNarrow.ts
  - apps/server/src/agentChatsRun.ts
was: [agents/trust-narrowing]
---
<!-- ko -->
- 12/1 사용자 결정 「설정을 바꾸면 열린 대화는 계정은 따라가고, 시작 권한은 좁아질 때만 따라감」. 계정은 대화 종류별 계정이 바뀌면 열린 대화도 다음 차례부터 따라가고, 시작 권한은 좁힐 때만 따라갑니다.
- **언제 거나:** 설정을 저장할 때 그 대화를 이전 설정으로 열었을 때와 새 설정으로 열 때의 시작 값을 견주어, 축마다 좁아진 칸만 그 대화에 「대기 중인 좁힘」으로 적습니다. 축은 쓰기(읽기만 < 고침) · 맡기는 정도(묻기 < 계획 < 편집 자동 < 자동) · 자동 허용 읽기 · 실행 · 웹(꺼짐 < 켜짐)입니다. 설정이 바뀌지 않았으면 아무것도 적지 않으므로, 대화 안에서 넓힌 것이나 계획 승인 때 고른 단계를 되돌리지 않습니다.
- **언제 적용하나:** 쉬는 대화는 저장 즉시, 일하는 대화는 다음 차례를 열 때(보관한 대화도 다시 열 때) 적용합니다. 도는 차례의 권한은 바꾸지 않습니다. 낮추면 그 대화의 열린 에이전트를 닫아, 다음 지시에 새 값으로 다시 엽니다(옛 값으로 도는 차례가 없게).
- **대상:** 그 대화에서 권한을 직접 고르지 않은 대화만입니다. 입력란 · 대화에서 고른 대화, 계획 승인 때 단계를 고른 대화, 12/1 전에 만든 대화, 중앙, 판정 대화는 그대로입니다. 계획 승인을 기다리는 대화는 카드가 닫힌 뒤 차례를 열 때 적용합니다.
- **남기는 것:** 대화 안에서 「늘」 허락한 것, 카드의 「늘」이나 대화의 토글로 켠 자동 허용 칸, 「늘 편집」으로 켠 편집(편집 자동 아래로 낮추지 않음)은 남깁니다. 적용은 늘 지금 값 이하로만 해서 넓어지는 일이 없습니다.
- **알림:** 낮춘 대화에는 「설정이 바뀌어 이 대화의 권한을 「묻기」로 좁혔습니다 · 자동 허용 끔: …」 옅은 줄이 남고, 에이전트에게 가는 다음 말 앞에 한 줄 안내가 붙습니다(한 번). 저장하면 이번 저장으로 좁아질 열린 대화 수를 「열린 대화 n개가 다음 차례부터 좁아집니다」로 한 번 알립니다.
- **서버:** 서버에서 도는 대화는 서버의 설정이 바뀔 때 서버가 좁히고, 서버와 맞춘 맥은 서버가 센 수를 함께 알립니다.
- 판정 규칙은 그대로이고 대화의 값만 낮춥니다. 다른 컴퓨터로 올리는 대화 사본에는 이 줄이 가지 않습니다.

<!-- en -->
- 12/1 user decision "when settings change, open conversations follow the account, and the starting permission only when it narrows". Accounts follow in open conversations from their next turn; starting permissions follow only when narrowed.
- **When it is set:** on saving, the starting values the conversation would get under the previous and the new settings are compared, and only the axes that narrowed are written to the conversation as a pending narrowing. The axes are writing (read only < edits), mode (Ask < Plan < Auto edit < Auto) and Allow without asking for read, run and web (off < on). If the settings did not change nothing is written, so what was widened inside a conversation, or the step chosen when approving a plan, is not undone.
- **When it applies:** idle conversations at once, working ones when their next turn opens (archived ones when reopened). A running turn keeps its permission. When lowered, the conversation's open agent is closed and reopened with the new values on the next message, so no turn runs with the old values.
- **Which conversations:** only those whose permission was not picked in them. Conversations picked in the input or in the conversation, ones where a step was chosen when approving a plan, ones made before 12/1, Central and judge conversations stay as they are. A conversation waiting for a plan approval applies it when a turn opens after the card closes.
- **What stays:** what was allowed Always in the conversation, cells turned on with a card's Always or the conversation's toggles, and editing turned on with Always edit (not lowered below Auto edit). It only ever lowers values, never widens them.
- **Notices:** a lowered conversation shows a faint line "Settings changed: this conversation's permission narrowed to Ask · Auto-allow off: …", and one line is added before the agent's next message (once). Saving reports, once, how many open conversations this save narrows: "n open conversation(s) narrow from their next turn".
- **Server:** conversations on the server are narrowed by the server when its settings change, and a Mac matched to the server reports the server's count too.
- The checks are unchanged; only the conversation's values are lowered. Copies of conversations shared to other computers do not carry this line.
