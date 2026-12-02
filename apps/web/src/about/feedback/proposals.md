---
id: proposals
title: { ko: 에이전트 제안과 검수, en: Agent proposals and screening }
summary:
  ko: 에이전트가 일하다 겪은 앱의 버그 · 토큰 낭비 · 작업 환경 · 디자인 문제와 필요했던 도구 · 기능을 정해진 양식으로 보고하고(대화당 2건, 중앙은 하루 5건), 검수 대화가 하루 한 번 모아 걸러 다섯 건까지 올립니다. 보고한 쪽은 검수 결과를 읽습니다. 받기 전의 보고는 피드백이 아니고, 받은 것만 피드백 항목이 됩니다.
  en: Agents report bugs, token waste, work environment and design problems they meet in the app, and tools or features they needed, in a fixed form (two per conversation, five a day for Central). A screening conversation collects and filters them once a day and raises up to five. Reporters can read the screening results. A report is not feedback until you accept it.
code:
  - apps/server/src/plugins/proposals/*.ts
  - apps/web/src/plugins/proposals/*.tsx
  - packages/core/src/plugins/proposals/*.ts
  - packages/core/src/contract/proposals.ts
---
<!-- ko -->
- **무엇:** 에이전트를 통한 앱의 자기 개선입니다(12/2 사용자 「에이전트 입장에서 필요한 기능이나 디자인 또는 개선점이 있다면 자유롭게 제시」). 앱이 여는 대화와 앱 MCP를 쓰는 앱 밖 에이전트는 일하다 앱에서 막힌 것을 근거와 함께 보면 `feedback_report`로 한 번 보고하고 하던 일을 계속합니다. 분야는 버그 · 토큰 낭비 · 작업 환경 · 디자인 · **도구 · 기능 필요** 다섯입니다(디자인에는 디자인 토큰 밖 값, 라이트 · 다크 한쪽에만 있는 값, 디자인 문서와 어긋나거나 부딪히는 것, 겹침 · 잘림이 듭니다). 새 기능 · 화면 · 설정 제안도 받습니다: 실제로 겪은 불편(재현 차례 · 도구 기록, 예: 다른 대화를 읽는 도구가 없어 `curl`로 우회하다 막힘)을 근거로 붙이면 되고, 근거 없는 제안을 거르는 일은 검수(기준 ④)만 합니다. 유형은 사용자 피드백과 같은 수정 · 제안 · 질문입니다. 한 대화는 2건까지 보냅니다.
- **중앙 대화도 보고합니다**(12/2): 여러 하위 대화에 걸쳐 되풀이되는 문제(예: 하위 대화 다섯 곳의 같은 허락 오판정)를 보고만 하고 처리는 검수 대화에 맡깁니다. 중앙은 오래 이어지는 대화라 대화당 2건 대신 **하루 5건**입니다. 급하거나 지금 결정이 필요한 것은 전처럼 중앙이 사용자에게 바로 말합니다. 보고서의 대화 칸은 「중앙 대화」입니다.
- **보고 칸의 「불편했던 점」**(12/2): 중앙이 연 하위 대화의 차례 끝 보고(바꾼 것 · 위치 · 판단 · 남은 일)에 「불편했던 점」 한 줄이 더해졌습니다. 일을 마칠 때 되돌아보게 하려는 것으로, 앱의 문제를 적었으면 `feedback_report`로도 보냅니다(이미 있는 보고면 보내지 않습니다).
- **검수 결과 읽기**(12/2): 보고한 대화와 다음 대화는 `feedback_report_results`로 지난 보고의 상태(대기 · 보류 · 올림 · 받음 · 거름), 검수 판정과 까닭 · 기준 번호, 사용자의 받기 · 거절 · 되살림 · 의견을 새것부터 읽습니다(`mine`이면 그 대화 것만). 보내기 전에 읽어 같은 문제를 거듭 보내지 않고, 어떤 보고가 쓸모 있었는지 배웁니다.
- **양식:** 분야 · 유형 · 무엇(한 문장) · 근거(재현 차례 · 측정값 · 그림 · 도구 기록 중 하나 이상, 번호 목록) · 중요도(높음 · 중간 · 낮음) · 긴급(지금 · 이번 주 · 언젠가)이 필수이고, 영향 · 제안 · 관련 파일 · 부위는 있으면 적습니다. 빠지면 앱이 거절합니다. 보고한 대화 · 에이전트 · 시각과 그 대화의 **모델**(12/2, 앱 안 대화만. 대화 설정의 모델)은 앱이 적습니다. 글은 짧은 평서문, 한 문장 한 사실, 화면의 이름으로 씁니다(ASD-STE100 원칙).
- **검수:** 보고한 대화가 아닌 **피드백 검수** 대화가 모아서 봅니다. 앱이 하루 한 번 22:00, 또는 검수 전 보고가 8건이면 엽니다. 기다리는 보고가 없으면 열지 않습니다. 기준은 ① 근거를 재현할 수 있나(못 하면 보류) ② 이미 있는 피드백 · 보고 · 열린 PR과 겹치나(합침, 열린 PR 목록은 앱이 검수 글에 넣어 줍니다) ③ 사용자가 정한 것과 어긋나나(거름) ④ 불편의 근거 없이 새 기능 · 화면 · 설정을 늘리나(거름) ⑤ 고칠 크기에 비해 효과가 작나(낮춤 · 거름)입니다. 판정마다 근거를 번호 목록으로 보고서의 「검수」 칸에 남기고, 올림은 한 번에 다섯 건까지입니다.
- **사용자:** 피드백 화면 머리줄 가운데 **사용자 피드백 | 에이전트 제안** 갈래에서 봅니다(올린 것이 있으면 이름 앞 주황 점). 왼쪽은 「제안 n」 · 검수 칩(올림 · 검수 대기 · 받음 · 거름) · 깔때기(분야 · 유형), 오른쪽은 「다음 검수 22:00 · 대기 n」과 「지금 검수」입니다. 표는 시각 · 분야 · 유형 · 중요도 · 긴급성 · 내용 · 검수이고, 펼치면 보고서(오른쪽 위 상태, 근거 · 영향 · 제안 · 관련 · 검수)와 대화(보고 · 검수 말풍선, 내 답, 말풍선 밖 「변경사항」 줄)입니다. 「승인 · 피드백으로」로 받으면 피드백 원문에 그 유형의 항목 하나가 생기고 남긴 이는 「에이전트」입니다. 그 뒤는 여느 피드백과 같습니다. 「거절」할 수 있고, 검수가 거른 것은 표 아래 「검수에서 거른 것」에 까닭 한 줄과 함께 보이며 「복원」으로 올립니다(사용자가 거절한 것은 복원하지 않습니다). 「의견 보내기」의 글은 다음 검수가 읽습니다. 올린 것이 있으면 알림 종에 한 줄이 뜹니다.
- **받기 전 보고는 피드백이 아닙니다:** 피드백 목록 · 레일 수 · 관리자에게 보내기 · 피드백 파일 묶기에 들지 않습니다.
- **대화 종류 「피드백 검수」:** 설정 › 에이전트 › 대화 종류별 설정에 줄이 있습니다. 처음 값은 읽기만 · Opus이고(Fable은 고위험 PR 같은 중요한 검수에만 씁니다, 12/2 사용자 결정), 계정은 앱 고치기의 계정을 따릅니다.
- **비용과 실패:** 하루 3번까지, 도는 검수가 있으면 겹쳐 열지 않고, 대기 수로 여는 검수는 앞 검수 1시간 뒤부터, 검수가 오류로 끝나면 1시간 쉽니다. 다른 컴퓨터를 서버로 쓰면 이 컴퓨터는 저절로 열지 않습니다.
- **끄기:** 설정 › 기능 › 에이전트 제안(실험). 끄면 도구 · 지시 한 줄 · 정기 검수가 빠지고(feedback_add 설명의 feedback_report 언급도), 쌓인 파일은 남습니다. 새 설치에서는 처음에 꺼져 있습니다(12/2, 그 전부터 쓰던 맥은 켜진 그대로).
- **파일:** 피드백 폴더의 `reports/` · `screening/` · `report-answers/` 날짜 파일에 덧붙이기만 합니다. 두 컴퓨터가 따로 써도 피드백 날짜 파일과 같은 항목 단위로 합쳐집니다. 형식은 `docs/feedback/README.md` 9절, 서버 없이 보기는 `pnpm agent:reports <피드백 폴더>`.
- **그림 · 시안:** 앱 고치기 대화는 작업 폴더 `mockups/`의 그림 · 시안(`pnpm shots` 그림을 옮겨 둔 것도)을 보고에 붙이고, 보고서 「그림」 줄에 작은 그림으로 보입니다. 누르면 크게 봅니다.
- **사용자가 청한 피드백:** 대화에서 「피드백으로 남겨」처럼 직접 말한 것은 제안이 아니라 그 대화의 피드백 카드로 올라오고, 사용자가 카드에서 올립니다(남긴 이 「대화」). 의견은 검수 대화에 바로 보내지 않고 쌓았다가 다음 검수가 모아 읽습니다.
- **알림 종:** 「검수가 올린 에이전트 제안 n건」 줄을 누르면 피드백 화면의 에이전트 제안 갈래가 열립니다(`#/feedback/proposals`).
### 지킬 것
- 받기 전의 보고를 사용자 피드백과 같은 목록 · 수에 넣지 않습니다.
- 검수는 보고한 대화가 아닌 검수 대화만 하고, 받기 · 거절 · 복원은 사용자만 합니다(에이전트 도구로는 못 합니다).
### 결정
- 2026-12-02 사용자 결정 「피드백에 저자 항목을 추가하자 … 정해진 양식대로 보고해서 내용과 중요도, 긴급성 등을 파악하게 하고, slop으로 제시하지 않도록 모아서 단체로 점검하는 검수자도 두자」, 「관련 에이전트 도구도 제작해」.

<!-- en -->
- **What:** the app improving itself through its agents (12/2, your words: agents should freely propose features, design or improvements they need). Conversations the app opens, and agents outside the app that use the app MCP, send one `feedback_report` when something in the app gets in their way and they have evidence, then continue their work. The areas are bug, token waste, work environment, design and **tool or feature needed** (design includes values outside the design tokens, light/dark gaps, conflicts with the design document, overlap and clipping). Proposals for a new feature, screen or setting are taken too, with the problem actually met as evidence (steps or a tool record, for example no tool to read another conversation, so a `curl` workaround was blocked); only the screening drops proposals without such evidence (criterion ④). The type is fix, suggestion or question, as in user feedback. One conversation sends at most two.
- **Central reports too** (12/2): it reports problems that repeat across sub-conversations (for example the same wrong permission card in five of them) and leaves the handling to the screening. Central is a long-running conversation, so its limit is **five a day** instead of two per conversation. Anything urgent or needing your decision now Central still tells you directly. The report's conversation reads "the central conversation".
- **"불편했던 점" in the report section** (12/2): the turn-end report of a sub-conversation Central opened (what changed, where, decision, what is left) gets one more line, what got in its way. It makes the agent look back when it finishes; an app problem written there is also sent with `feedback_report` (not when it is already reported).
- **Reading the results** (12/2): the reporting conversation and later ones read past reports with `feedback_report_results`, newest first: state (waiting · held · raised · accepted · dropped), the screening verdict with reasons and criterion, and your accept · reject · restore · notes (`mine` for that conversation only). They read it before sending, so the same problem is not sent twice, and they learn which reports were useful.
- **Form:** area, type, what (one sentence), evidence (one or more of: steps to reproduce, a measured value, a picture, a tool record; a numbered list), importance (high · medium · low) and urgency (now · this week · some time) are required; impact, proposal, related files and screen part are optional. The app refuses a report with a missing field and adds the conversation, agent and time itself, and the conversation's **model** (12/2, conversations inside the app only, from the conversation's settings). Text uses short plain sentences, one fact each, with the names on the screen (ASD-STE100).
- **Screening:** a **Feedback screening** conversation, not the one that reported, looks at them together. The app opens it once a day at 22:00, or when 8 unscreened reports wait, and not when nothing waits. The criteria: ① can the evidence be reproduced (if not, hold) ② does it overlap existing feedback, a report or an open pull request (merge) ③ does it go against what you decided (drop) ④ does it add a feature, screen or setting without evidence of a problem (drop) ⑤ is the effect small for the size of the fix (lower or drop). Each verdict leaves its reasons as a numbered list in the report's Screening row, and at most five are raised per screening.
- **You:** see them in the **User feedback | Agent proposals** branch in the middle of the feedback header (an orange dot when some are raised). Left: the count, the screening chip (raised · waiting · accepted · dropped) and a filter (area · type); right: the next screening time, the waiting count and Screen now. The table has time, area, type, importance, urgency, report and screening; an expanded row shows the report (status at the top right; evidence, impact, proposal, related, screening) and the conversation. Accept · to feedback adds one item of that type to the feedback file, left by "Agent"; from there it is ordinary feedback. You can reject it. Dropped ones show under Dropped by the screening with a one-line reason and Restore (a report you rejected is not restored). A reply is read by the next screening. The bell shows one line while some are raised.
- **Not feedback before you accept it:** reports are not in the feedback list, the rail count, sending to the maintainer or the feedback file bundle.
- **Conversation kind "Feedback screening":** a row in Settings › Agents › Conversation kinds. It starts read only with Opus (Fable is kept for important reviews such as high-risk pull requests, a 12/2 user decision) and uses the App fixes account.
- **Cost and failure:** at most three a day; never two at once; one opened by the waiting count only an hour after the previous; an hour's pause after one ends in an error. When another computer is the server, this one does not open it by itself.
- **Turning it off:** Settings › Features › Agent proposals (experiment). Off removes the tools, the one brief line and the daily screening (and the mention of feedback_report in feedback_add's description); the files stay. On a new install it starts turned off (12/2; a Mac already in use keeps it on).
- **Files:** appended to dated files in `reports/`, `screening/` and `report-answers/` of the feedback folder, merged entry by entry between computers like the feedback day files. Format: `docs/feedback/README.md` §9; without the server, `pnpm agent:reports <feedback folder>`.
- **Pictures and mockups:** an app conversation attaches pictures or mockups from `mockups/` of its work folder (a `pnpm shots` picture copied there too); they show as thumbnails in the report's Pictures row and open larger.
- **Feedback you ask for:** what you ask for in a conversation ("leave this as feedback") is not a proposal: it comes as a feedback card in that conversation and you file it (left by "Conversation"). Replies are not sent to the screening at once; the next screening reads them together.
- **Bell:** the line "n agent proposals raised by the screening" opens the Agent proposals branch (`#/feedback/proposals`).
### Keep
- Reports before acceptance never go into the user feedback list or counts.
- Only the screening conversation judges, and only you accept, reject or restore (agent tools cannot).
### Decisions
- 2026-12-02 user decision: let the app's agents propose improvements in a fixed form with importance and urgency, and have a screener check them together so they are not slop; also build the agent tools for it.
