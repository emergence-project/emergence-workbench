---
id: proposals
title: { ko: 에이전트 제안과 검수, en: Agent proposals and screening }
summary:
  ko: 에이전트가 일하다 본 앱의 버그 · 토큰 낭비 · 작업 환경 · 디자인 문제를 정해진 양식으로 보고하고(대화당 2건), 검수 대화가 하루 한 번 모아 걸러 다섯 건까지 올립니다. 받기 전의 보고는 피드백이 아니고, 받은 것만 피드백 항목이 됩니다.
  en: Agents report bugs, token waste, work environment and design problems they meet in the app in a fixed form (two per conversation). A screening conversation collects and filters them once a day and raises up to five. A report is not feedback until you accept it.
code:
  - apps/server/src/plugins/proposals/*.ts
  - packages/core/src/plugins/proposals/*.ts
  - packages/core/src/contract/proposals.ts
---
<!-- ko -->
- **무엇:** 앱이 여는 대화와 앱 MCP를 쓰는 앱 밖 에이전트는 일하다 앱의 문제를 근거와 함께 보면 `feedback_report`로 한 번 보고하고 하던 일을 계속합니다. 종류는 버그 · 토큰 낭비 · 작업 환경 · 디자인 넷뿐이고, 새 기능 아이디어는 받지 않습니다. 한 대화는 2건까지 보냅니다.
- **양식:** 종류 · 무엇(한 문장) · 근거(재현 차례 · 측정값 · 그림 · 도구 기록 중 하나 이상, 번호 목록) · 중요도(높음 · 중간 · 낮음) · 긴급(지금 · 이번 주 · 언젠가)이 필수이고, 영향 · 제안 · 관련 파일 · 부위는 있으면 적습니다. 빠지면 앱이 거절합니다. 보고한 대화 · 에이전트 · 시각은 앱이 적습니다. 글은 짧은 평서문, 한 문장 한 사실, 화면의 이름으로 씁니다(ASD-STE100 원칙).
- **검수:** 보고한 대화가 아닌 **피드백 검수** 대화가 모아서 봅니다. 앱이 하루 한 번 22:00, 또는 검수 전 보고가 8건이면 엽니다. 기다리는 보고가 없으면 열지 않습니다. 기준은 ① 근거를 재현할 수 있나(못 하면 보류) ② 이미 있는 피드백 · 보고 · 열린 PR과 겹치나(합침) ③ 사용자가 정한 것과 어긋나나(거름) ④ 불편의 근거 없이 새 기능 · 화면 · 설정을 늘리나(거름) ⑤ 고칠 크기에 비해 효과가 작나(낮춤 · 거름)입니다. 판정마다 근거 한 줄을 보고서의 「검수」 칸에 남기고, 올림은 한 번에 다섯 건까지입니다.
- **사용자:** 올라온 보고를 받으면(승인 · 피드백으로) 피드백 원문에 항목 하나가 생기고 남긴 이는 「에이전트」입니다. 그 뒤는 여느 피드백과 같습니다(디자인은 제안, 나머지는 수정). 거절할 수 있고, 검수가 거른 것은 「되살리기」로 올립니다. 되살린 것과 거절한 것은 다음 검수가 읽고 참고합니다.
- **받기 전 보고는 피드백이 아닙니다:** 피드백 목록 · 레일 수 · 관리자에게 보내기 · 피드백 파일 묶기에 들지 않습니다.
- **대화 종류 「피드백 검수」:** 설정 › 에이전트 › 대화 종류별 설정에 줄이 있습니다. 처음 값은 읽기만 · Opus이고(Fable은 고위험 PR 같은 중요한 검수에만 씁니다, 12/2 사용자 결정), 계정은 앱 고치기의 계정을 따릅니다.
- **비용과 실패:** 하루 3번까지, 도는 검수가 있으면 겹쳐 열지 않고, 대기 수로 여는 검수는 앞 검수 1시간 뒤부터, 검수가 오류로 끝나면 1시간 쉽니다. 다른 컴퓨터를 서버로 쓰면 이 컴퓨터는 저절로 열지 않습니다.
- **끄기:** 설정 › 기능 › 에이전트 제안(실험). 끄면 도구 · 지시 한 줄 · 정기 검수가 빠지고, 쌓인 파일은 남습니다.
- **파일:** 피드백 폴더의 `reports/` · `screening/` · `report-answers/` 날짜 파일에 덧붙이기만 합니다. 두 컴퓨터가 따로 써도 피드백 날짜 파일과 같은 항목 단위로 합쳐집니다. 형식은 `docs/feedback/README.md` 9절, 서버 없이 보기는 `pnpm agent:reports <피드백 폴더>`.
- **아직:** 피드백 화면의 「에이전트 제안」 갈래(표 · 보고서 · 대화 · 받기 단추)와 알림 종 한 줄은 다음 업데이트입니다. 지금은 API와 도구만 있습니다.
### 지킬 것
- 받기 전의 보고를 사용자 피드백과 같은 목록 · 수에 넣지 않습니다.
- 검수는 보고한 대화가 아닌 검수 대화만 하고, 받기 · 거절 · 되살리기는 사용자만 합니다(에이전트 도구로는 못 합니다).
### 결정
- 2026-12-02 사용자 결정 「피드백에 저자 항목을 추가하자 … 정해진 양식대로 보고해서 내용과 중요도, 긴급성 등을 파악하게 하고, slop으로 제시하지 않도록 모아서 단체로 점검하는 검수자도 두자」, 「관련 에이전트 도구도 제작해」.

<!-- en -->
- **What:** Conversations the app opens, and agents outside the app that use the app MCP, send one `feedback_report` when they meet a problem in the app with evidence, then continue their work. The kinds are only bug, token waste, work environment and design; new feature ideas are not taken. One conversation sends at most two.
- **Form:** kind, what (one sentence), evidence (one or more of: steps to reproduce, a measured value, a picture, a tool record; a numbered list), importance (high · medium · low) and urgency (now · this week · some time) are required; impact, proposal, related files and screen part are optional. The app refuses a report with a missing field and adds the conversation, agent and time itself. Text uses short plain sentences, one fact each, with the names on the screen (ASD-STE100).
- **Screening:** a **Feedback screening** conversation, not the one that reported, looks at them together. The app opens it once a day at 22:00, or when 8 unscreened reports wait, and not when nothing waits. The criteria: ① can the evidence be reproduced (if not, hold) ② does it overlap existing feedback, a report or an open pull request (merge) ③ does it go against what you decided (drop) ④ does it add a feature, screen or setting without evidence of a problem (drop) ⑤ is the effect small for the size of the fix (lower or drop). Each verdict leaves a one-line reason in the report's Screening row, and at most five are raised per screening.
- **You:** accepting a raised report (Approve · to feedback) adds one item to the feedback file, left by "Agent"; from there it is ordinary feedback (design becomes a suggestion, the rest a fix). You can reject it, and restore one the screening dropped. The next screening reads what you restored and rejected.
- **Not feedback before you accept it:** reports are not in the feedback list, the rail count, sending to the maintainer or the feedback file bundle.
- **Conversation kind "Feedback screening":** a row in Settings › Agents › Conversation kinds. It starts read only with Opus (Fable is kept for important reviews such as high-risk pull requests, a 12/2 user decision) and uses the App fixes account.
- **Cost and failure:** at most three a day; never two at once; one opened by the waiting count only an hour after the previous; an hour's pause after one ends in an error. When another computer is the server, this one does not open it by itself.
- **Turning it off:** Settings › Features › Agent proposals (experiment). Off removes the tools, the one brief line and the daily screening; the files stay.
- **Files:** appended to dated files in `reports/`, `screening/` and `report-answers/` of the feedback folder, merged entry by entry between computers like the feedback day files. Format: `docs/feedback/README.md` §9; without the server, `pnpm agent:reports <feedback folder>`.
- **Not yet:** the Agent proposals view of the feedback screen (table, report, conversation, accept button) and the bell line come in the next update. For now there are the API and the tools.
### Keep
- Reports before acceptance never go into the user feedback list or counts.
- Only the screening conversation judges, and only you accept, reject or restore (agent tools cannot).
### Decisions
- 2026-12-02 user decision: let the app's agents propose improvements in a fixed form with importance and urgency, and have a screener check them together so they are not slop; also build the agent tools for it.
