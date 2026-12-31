---
id: proposals
card: feature
tier: optional
status: active
definition: ext/proposals
title: { ko: 에이전트 제안과 검수, en: Agent proposals and screening }
goal:
  ko: 사용자는 에이전트가 일하다 겪은 앱의 문제를 검수가 거른 것만 받아 보고, 받을 것만 피드백으로 올린다.
  en: The user sees only the agent reports of app problems that passed the screening, and turns only the ones they accept into feedback.
summary:
  ko: 에이전트가 일하다 겪은 앱의 버그 · 토큰 낭비 · 작업 환경 · 디자인 문제와 필요했던 도구 · 기능을 정해진 양식으로 보고하고(제안 기준 다섯에 맞으면 수 한도 없이), 검수 대화가 정한 시각마다 모아 걸러 기준에 맞는 것을 모두 올립니다. 보고한 쪽은 검수 결과를 읽습니다. 받기 전의 보고는 피드백이 아니고, 받은 것만 피드백 항목이 됩니다.
  en: Agents report bugs, token waste, work environment and design problems they meet in the app, and tools or features they needed, in a fixed form (any number that meets the five proposal criteria). A screening conversation collects and filters them at set times and raises every one that meets the criteria. Reporters can read the screening results. A report is not feedback until the user accepts it.
code:
  - apps/server/src/plugins/proposals/*.ts
  - apps/web/src/plugins/proposals/*.tsx
  - packages/core/src/plugins/proposals/*.ts
  - packages/core/src/screen-schedule.ts
  - packages/core/src/contract/proposals.ts
  - packages/core/src/contract/acceptCard.ts
  - apps/server/src/agentAcceptCard.ts
  - apps/web/src/AgentAcceptCard.tsx
  - apps/web/src/plugins/proposals/api.ts
---
<!-- ko -->
- **보고:** 앱이 여는 대화와 앱 MCP를 쓰는 앱 밖 에이전트는 일하다 앱에서 막힌 것이 제안 기준에 맞으면 `feedback_report`로 보고하고 하던 일을 계속합니다. 분야는 버그 · 토큰 낭비 · 작업 환경 · 디자인 · 도구 · 기능 필요 다섯입니다(디자인에는 디자인 토큰 밖 값, 라이트 · 다크 한쪽에만 있는 값, 디자인 문서와 어긋나거나 부딪히는 것, 겹침 · 잘림이 듭니다). 유형은 사용자 피드백과 같은 수정 · 제안 · 질문입니다.
  - **제안 기준**(12/25): ① 앱의 문제나 필요한 기능 ② 직접 겪은 근거 ③ 겹치지 않음 ④ 사용자가 정한 것과 맞음 ⑤ 크기에 견준 나아짐. 제안하는 에이전트와 거르는 검수가 같은 글을 읽습니다. 글의 정본은 `packages/core/src/plugins/proposals/reports.ts`의 `PROPOSAL_CRITERIA`입니다.
  - 보고 수에는 한도가 없습니다. 같은 대화가 글자까지 같은 보고를 다시 보내면, 앞의 것이 열려 있는 동안(대기 · 올림) 앱이 새로 쓰지 않고 그 보고를 알려 줍니다.
  - 새 기능 · 화면 · 설정 제안도 받습니다. 실제로 겪은 불편(재현 차례 · 도구 기록)을 근거로 붙이면 되고, 근거 없는 제안을 거르는 일은 검수(제안 기준 ②)만 합니다.
- **중앙 대화도 보고합니다**(12/2): 여러 하위 대화에 걸쳐 되풀이되는 문제를 보고만 하고 처리는 검수 대화에 맡깁니다. 급하거나 지금 결정이 필요한 것은 전처럼 중앙이 사용자에게 바로 말합니다.
- **「불편했던 점」**(12/2): 중앙이 연 하위 대화의 차례 끝 보고(결론 · 변경 · 위치 · 미확인 · 남은 일)에 「불편했던 점」 한 줄이 더해졌습니다. 일을 마칠 때 되돌아보게 하려는 것으로, 앱의 문제를 적었으면 `feedback_report`로도 보냅니다(이미 있는 보고면 보내지 않습니다).
- **검수 결과 읽기**(12/2): 보고한 대화와 다음 대화는 `feedback_report_results`로 지난 보고의 상태(대기 · 보류 · 올림 · 받음 · 거름), 검수 판정과 까닭 · 기준 번호, 사용자의 받기 · 거절 · 되살림 · 의견을 읽습니다. 보내기 전에 읽어 같은 문제를 거듭 보내지 않고, 어떤 보고가 쓸모 있었는지 배웁니다.
  - 찾는 말(`query`)은 보고 전체에서 찾습니다. 한 말만 맞아도 보이고, 많이 맞은 보고부터 나옵니다. 찾는 말이 없으면 새것부터입니다(12/27).
  - 목록에는 번호 · 무엇 · 상태 · 판정 · 기준 번호 · 합친 곳만 있습니다. 근거와 검수 까닭, 사용자의 의견은 보고 번호(`id`)를 줄 때 그 보고 것만 줍니다(12/27).
- **양식:** 분야 · 유형 · 무엇(한 문장) · 근거(재현 차례 · 측정값 · 그림 · 도구 기록 중 하나 이상, 번호 목록) · 중요도(높음 · 중간 · 낮음) · 긴급(지금 · 이번 주 · 언젠가)이 필수이고, 영향 · 제안 · 관련 파일 · 부위는 있으면 적습니다. 빠지면 앱이 거절합니다. 보고한 대화 · 에이전트 · 시각과 그 대화의 모델(12/2, 앱 안 대화만)은 앱이 적습니다. 글은 짧은 평서문, 한 문장 한 사실, 화면의 이름으로 씁니다(ASD-STE100 원칙).
- **그림 · 시안:** 앱 고치기 대화는 작업 폴더 `mockups/`의 그림 · 시안(`pnpm shots` 그림을 옮겨 둔 것도)을 보고에 붙이고, 보고서에서 크게 봅니다.
- **검수:** 보고한 대화가 아닌 「피드백 검수」 대화가 모아서 봅니다. 앱이 수면시간이 끝나는 때부터 반복주기마다 엽니다(12/28). 처음 값은 수면시간 00:00~11:00 · 6시간마다라 11:00 · 17:00 · 23:00입니다. 그 시각에 기다리는 보고가 없으면 건너뛰고, 그 뒤에 온 보고는 다음 시각에 봅니다.
  - 위의 제안 기준으로 거릅니다. ① · ④에 어긋나면 거름, ②는 직접 확인해 근거가 없으면 거름이고 확인하지 못하면 보류, ③에 어긋나면 합침(열린 PR 목록은 앱이 검수 글에 넣어 줍니다), ⑤에 어긋나면 중요도를 낮추거나 거름입니다.
  - 검수 대화는 기다리는 보고를 오래된 것부터 30건씩 읽습니다. 남은 것이 있으면 판정한 뒤 다시 읽습니다. 그 검수에서 보류한 것은 다음 검수가 봅니다.
  - 12/25 전의 판정은 옛 기준 번호로 적혀 있어, 앱이 지금 번호로 바꿔 보여 줍니다.
  - 판정마다 근거를 번호 목록으로 보고서의 「검수」 칸에 남깁니다.
  - 올림의 수에는 한도가 없습니다(12/28). 기준에 맞으면 모두 올리고, 수 때문에 보류하지 않습니다. 전에 수가 넘쳐 보류된 보고도 다음 검수가 다시 읽고 올릴 수 있습니다.
  - 대화 종류 「피드백 검수」의 권한은 읽기만이고, 계정 · 모델 · 노력은 대화 기본 설정의 기본값을 따릅니다(12/26).
  - 비용과 실패: 앱은 한 검수 시각에 한 번만 저절로 엽니다. 반복주기는 설정 › 에이전트 › 권한과 자동화 범위의 「에이전트 제안 검수」에서 끔 · 2 · 3 · 4 · 6 · 8 · 12 · 24시간 가운데 고르고, 수면시간은 그 아래 「검수 수면시간」에서 고릅니다(12/28). 수면시간의 시작과 끝이 같으면 하루 내내 엽니다. 전의 하루 검수 횟수는 끔만 이어받고, 나머지는 처음 값으로 읽습니다. 서버를 정했으면 서버만 저절로 열고, 서버의 값을 씁니다. 도는 검수가 있으면 겹쳐 열지 않습니다. 검수가 오류로 끝나면 1시간 쉬고, 그 컴퓨터는 다음 검수 시각에 다시 엽니다. 다른 컴퓨터를 서버로 쓰면 이 컴퓨터는 저절로 열지 않습니다.
  - 저절로 여는 검수는 한 컴퓨터만 엽니다(12/27). 서버를 정하지 않아도 같습니다. 열기 전에 개인 저장소의 `feedback/handoff.yaml`에 맡는다고 적어 올리고, 10분 뒤 다음 차례에 이 컴퓨터가 맡고 있으면 엽니다. 그래서 검수는 정한 시각보다 20분쯤 늦게 열릴 수 있습니다. 그 시각에 꺼져 있던 컴퓨터는 켜진 뒤에 열고, 수면시간이 되었으면 열지 않습니다.
    - 검수가 오류로 끝나면 바로 풀고, 컴퓨터가 꺼지면 3시간 안에 풀려 다른 컴퓨터가 이어받습니다. 개인 저장소에 닿지 않는 동안에는 저절로 열지 않습니다. 개인 저장소가 없으면 맡지 않고 바로 엽니다.
    - 다른 컴퓨터가 그 시각 뒤에 검수했으면 열지 않습니다. 판정 기록으로 알므로, 판정을 하나도 남기지 못한 검수는 다른 컴퓨터에서 세지 못합니다.
    - 「지금 검수」는 다른 컴퓨터가 맡았어도 바로 엽니다.
  - 「지금 검수」에는 횟수 제한이 없습니다(12/27). 도는 검수가 있거나 검수할 보고가 없을 때만 열지 않습니다. 수면시간에도 엽니다. 이렇게 연 검수도 그 검수 시각의 검수로 셉니다: 다음 저절로 여는 검수는 다음 시각입니다(12/28). 저절로 여는 것을 끄면 머리줄에 「다음 검수」 대신 「자동 검수 끔」이 보입니다.
- **사용자:** 피드백 화면의 「에이전트 제안」 갈래에서 검수가 올린 보고를 보고서로 읽습니다. 「승인 · 피드백으로」로 받으면 피드백 원문에 그 유형의 항목 하나가 생기고 남긴 이는 「에이전트」입니다. 그 뒤는 여느 피드백과 같습니다.
  - 받을 때 앱은 GitHub의 새 답을 먼저 받아 옵니다. 다른 컴퓨터에서 이미 받은 보고면 새 피드백을 만들지 않고 처음 만든 피드백을 잇습니다. 새 답을 이 컴퓨터에 합치지 못했으면 이미 받은 보고라고 알립니다. GitHub에 닿지 못하면 이 컴퓨터의 기록만 보고 받습니다(12/27).
  - 검수 대화에서도 받을 수 있습니다(12/27). 받을 보고를 말하면 검수 대화가 `feedback_accept`로 카드 「피드백으로 받을까요?」를 띄웁니다. 카드는 보고의 목록을 모두 고른 채로 보이고, 줄을 눌러 뺄 수 있습니다. 「n건 받기」를 누르면 고른 보고가 한꺼번에 피드백이 됩니다. 누르기 전에는 아무것도 받아지지 않습니다.
    - 올린 보고와, 대기 · 보류인 보고를 받을 수 있습니다. 거른 보고는 복원하거나 다시 판정한 뒤에 받습니다.
    - 뺀 보고와 「받지 않기」를 누른 보고는 거절되지 않고 에이전트 제안에 그대로 남습니다. 받지 못한 보고가 있으면 까닭이 카드에 남습니다.
  - 「거절」할 수 있습니다. 검수가 거른 것은 한 줄 요약(합침은 합친 곳, 거름은 기준과 첫 까닭)과 함께 보이고 「복원」으로 올립니다(사용자가 거절한 것은 복원하지 않습니다). 까닭 전체는 보고서의 「검수」 칸에 있습니다.
  - 표가 좁으면 「분야」 · 「유형」부터, 더 좁으면 「중요도」 · 「긴급성」까지 접습니다. 「내용」은 늘 보이고, 접힌 칸은 펼친 보고서에 있습니다(12/26). 다른 해의 시각은 연도까지 보이고, 그런 줄이 있으면 「시각」 칸이 넓어집니다. 표가 좁으면 날짜와 시각이 두 줄이 됩니다(1/1).
  - 「의견 보내기」의 글은 검수 대화에 바로 보내지 않고 쌓았다가 다음 검수가 모아 읽습니다. 올린 것이 있으면 알림 종에 한 줄이 뜨고, 누르면 에이전트 제안 갈래(`#/feedback/proposals`)가 열립니다.
- **검수가 틀렸을 때**(12/2): 「복원」은 거른 것을 곧바로 올림으로 되돌리고, 다음 검수가 그것을 참고합니다. 검수 대화에서 「그 판정이 틀렸다」고 말하면 그 검수자가 보고를 다시 확인해 `feedback_screen`으로 다시 판정합니다.
  - 다시 판정은 그 대화가 내린 판정만, 사용자가 그 대화에 글을 쓴 뒤에만, 사용자가 받기 · 거절 · 복원하기 전까지 됩니다. 다시 판정한 보고는 검수 칸에 「다시 판정 (전: 합침)」이 붙습니다.
  - 반영이 끝난 피드백에는 합치지 못합니다. 합치면 사용자에게 다시 오지 않아서 앱이 거절하고, 같은 문제가 남아 있으면 검수자가 올리면서 까닭에 그 키를 적습니다.
- **두 번 생긴 피드백:** 같은 보고로 피드백이 둘 생겼으면, 손대지 않은 뒤의 것은 처음 항목에 「같은 지적」으로 붙습니다. 자동 처리와 맡기기는 그것을 따로 맡지 않습니다. 파일에는 아무것도 적지 않습니다. 처음 항목을 「나중에」 · 「거절」 · 「보류」로 답했으면 붙이지 않습니다: 다시 받은 것이 이번에는 하자는 말일 수 있습니다(12/27).
- **받기 전 보고는 피드백이 아닙니다:** 피드백 목록 · 레일 수 · 관리자에게 보내기 · 피드백 파일 묶기에 들지 않습니다. 사용자가 대화에서 「피드백으로 남겨」처럼 직접 말한 것은 제안이 아니라 그 대화의 피드백 카드로 올라옵니다([대화가 남긴 피드백](#/about/feedback/from-chat)).
- **파일:** 피드백 폴더의 `reports/` · `screening/` · `report-answers/` 날짜 파일에 덧붙이기만 합니다. 두 컴퓨터가 따로 써도 피드백 날짜 파일과 같은 항목 단위로 합쳐집니다. 서버 없이 보기는 `pnpm agent:reports <피드백 폴더>`.
### 목적
- 에이전트가 일하다 겪은 앱의 문제를 잃지 않고 모으되, 사용자에게는 걸러진 것만 갑니다.
### 의도
- 에이전트는 정해진 양식과 근거로만 보고하고, 보고한 대화가 아닌 검수 대화가 모아 거르며, 받을지는 사용자만 정합니다.
### 종결 조건
- 사용자는 에이전트 제안을 실제 연구에 쓴다.
- 사용자는 검수가 올린 보고를 받아 피드백 항목으로 만든다.
- 사용자는 검수가 거른 보고를 복원하거나, 검수 대화에 판정이 틀렸다고 말해 다시 판정을 받는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 검수가 올린 보고가 쓸모없거나 비용에 비해 효과가 작다고 사용자가 판단할 때(실험).
### 지킬 것
- 받기 전의 보고를 사용자 피드백과 같은 목록 · 수에 넣지 않습니다.
- 검수는 보고한 대화가 아닌 검수 대화만 하고, 받기 · 거절 · 복원은 사용자만 합니다(에이전트 도구로는 못 합니다). 검수 대화는 받을지 묻는 카드만 엽니다.
- 반영이 끝난 피드백에는 보고를 합치지 않습니다.
### 결정
- **에이전트가 앱 문제를 양식으로 보고하고 검수 대화가 걸러 올린다. 사용자 결정 「피드백에 저자 항목을 추가하자 … 정해진 양식대로 보고해서 내용과 중요도, 긴급성 등을 파악하게 하고, slop으로 제시하지 않도록 모아서 단체로 점검하는 검수자도 두자」, 「관련 에이전트 도구도 제작해」.** (2026-12-02)
  - 출처: #960
- **피드백 화면에 「에이전트 제안」 갈래를 두고 받기 · 거절 · 복원을 한다.** (2026-12-02)
  - 출처: #964
- **보고에 그림 · 시안을 붙이고, 알림 종에서 제안 갈래를 바로 연다.** (2026-12-02)
  - 출처: #967
- **검수가 열린 PR과의 겹침도 본다.** (2026-12-02)
  - 출처: #969
- **도구 · 기능 필요 분야, 검수 결과 읽기, 중앙 대화의 보고를 더한다. 사용자 결정 「에이전트 입장에서 필요한 기능이나 디자인 또는 개선점이 있다면 자유롭게 제시」.** (2026-12-02)
  - 출처: #976
- **검수가 틀렸다고 하면 검수자가 다시 판정하고, 끝난 피드백에는 합치지 않는다.** (2026-12-02)
  - 출처: #990
- **보고 수의 한도(대화당 2건, 중앙 하루 5건)를 없애고, 제안하는 쪽과 거르는 쪽이 같은 제안 기준 다섯을 읽는다. 사용자 결정 「한도만 풀고, 단 제안하는 기준만 명확하게 알려주자」.** (2026-12-25)
  - 까닭: 수 한도는 쓸모와 상관없이 제안을 막는다. 거르는 일은 검수가 한다.
  - 다시 볼 때: 검수가 거르는 보고가 올리는 보고보다 훨씬 많아지거나, 검수할 보고가 밀릴 때.
  - 출처: 사용자 결정 12/25
- **앱은 수면시간이 끝나는 때부터 반복주기마다 검수를 열고, 둘은 설정에서 고른다. 12/27에 정한 하루 검수 횟수와 「대기 8건이면 열기」를 대신한다. 「지금 검수」에는 12/27에 정한 대로 횟수 제한이 없다. 사용자 결정 「정기적으로 검수하는 게 어때? 11:00, 17:00, 23:00 어때? … 수면시간과 반복주기를 정하자」.** (2026-12-28)
  - 까닭: 대기 수로 여는 검수는 언제 열릴지 알 수 없었다. 정한 시각이면 사용자가 결과를 볼 때를 안다. 토큰을 막는 일은 주기의 가장 짧은 값(2시간)과 수면시간이 한다. 수면시간의 처음 값 00:00~11:00은 사용자가 말한 세 시각에 맞춰 에이전트가 골랐다. 사용자가 직접 누른 「지금 검수」는 막을 까닭이 없다.
  - 다시 볼 때: 급한 보고가 다음 시각까지 기다려 늦거나, 검수에 쓰는 토큰이 부담이 될 때.
  - 출처: 사용자 결정 12/27 · 12/28
- **검수 대화가 받을 보고를 카드로 묻고, 사용자가 누르면 받는다. 사용자 결정 「피드백을 검수한 대화는 사용자가 허락하면 피드백을 올릴 수 있어야할 것 같아」.** (2026-12-27)
  - 까닭: 사용자가 검수 대화에서 받을 보고를 정해도, 피드백 화면에서 하나씩 다시 눌러야 했다. 대화의 말만 듣고 에이전트가 바로 받는 안은 버렸다. 잘못 알아들은 보고까지 피드백이 될 수 있다.
  - 다시 볼 때: 카드를 한 번 더 누르는 것이 번거롭다고 사용자가 말할 때.
  - 출처: 사용자 결정 12/27
- **검수 한 번에 올리는 수의 한도(5건)를 없앤다. 사용자 결정 「피드백 제안에 대한 검수에 한번 검수할 때, 검수하는 제안의 수에 제한을 두지말자」.** (2026-12-28)
  - 까닭: 한도를 넘은 보고는 기준에 맞아도 보류로 밀려 사용자에게 늦게 갔다. 거르는 일은 수가 아니라 제안 기준이 한다. 버린 안은 둘이다. 한도를 더 큰 수로 올리는 안은 보고가 많은 날 같은 일이 되풀이된다. 30건씩 나눠 읽는 것까지 없애는 안은 한 번에 읽는 글이 너무 길어진다. 남은 것이 없을 때까지 되풀이해 읽으므로, 나눠 읽어도 검수하는 수는 줄지 않는다.
  - 다시 볼 때: 올라온 보고가 많아 사용자가 다 보지 못하거나, 올린 것 가운데 거절하는 것이 많아질 때.
  - 출처: 사용자 결정 12/28

<!-- en -->
- **Reports:** conversations the app opens, and agents outside the app that use the app MCP, send a `feedback_report` when something in the app gets in their way and it meets the proposal criteria, then continue their work. The areas are bug, token waste, work environment, design and tool or feature needed (design includes values outside the design tokens, light/dark gaps, conflicts with the design document, overlap and clipping). The type is fix, suggestion or question, as in user feedback.
  - **Proposal criteria** (12/25): ① a problem in the app or a feature it needs ② evidence from the agent's own work ③ no overlap ④ fits what the user decided ⑤ a clear improvement for its size. The agent that proposes and the screening that filters read the same text. Its source is `PROPOSAL_CRITERIA` in `packages/core/src/plugins/proposals/reports.ts`.
  - The number of reports has no limit. When a conversation sends a report that is the same to the letter again while the first is open (waiting or raised), the app does not write it again and names the first one.
  - Proposals for a new feature, screen or setting are taken too, with the problem actually met as evidence (steps or a tool record). Only the screening drops proposals without such evidence (proposal criterion ②).
- **Central reports too** (12/2): it reports problems that repeat across sub-conversations and leaves the handling to the screening. Anything urgent or needing the user's decision now Central still tells the user directly.
- **"What got in the way"** (12/2): the turn-end report of a sub-conversation Central opened (what changed, where, decision, what is left) has one more line, what got in its way. It makes the agent look back when it finishes; an app problem written there is also sent with `feedback_report` (not when it is already reported).
- **Reading the results** (12/2): the reporting conversation and later ones read past reports with `feedback_report_results`: state (waiting, held, raised, accepted, dropped), the screening verdict with reasons and criterion, and the user's accept, reject, restore and notes. They read it before sending, so the same problem is not sent twice, and they learn which reports were useful.
  - `query` searches all reports. One matching word is enough, and reports that match more words come first. Without it the newest come first (12/27).
  - The list has only the id, the problem, the state, the verdict, the criterion number and the merge target. The evidence, the screening reasons and the user's notes come for one report, when its `id` is given (12/27).
- **Form:** area, type, what (one sentence), evidence (one or more of steps to reproduce, a measured value, a picture, a tool record; a numbered list), importance (high, medium, low) and urgency (now, this week, some time) are required; impact, proposal, related files and screen part are optional. The app refuses a report with a missing field. The app adds the conversation, agent and time, and the conversation's model (12/2, conversations inside the app only). Text uses short plain sentences, one fact each, with the names on the screen (ASD-STE100).
- **Pictures and mockups:** an app-fix conversation attaches pictures or mockups from `mockups/` of its work folder (a `pnpm shots` picture copied there too), and the user sees them large in the report.
- **Screening:** a "Feedback screening" conversation, not the one that reported, looks at them together. The app opens it at an interval counted from the end of the sleep hours (12/28). At first the sleep hours are 00:00 to 11:00 and the interval is 6 hours, so it opens at 11:00, 17:00 and 23:00. It skips a time when no report waits, and a report that comes later waits for the next time.
  - It filters by the proposal criteria above. Failing ① or ④ is a drop. ② is checked at first hand: no evidence is a drop, and evidence it could not check is a hold. Failing ③ is a merge (the app puts the list of open pull requests in the screening text). Failing ⑤ lowers the importance or is a drop.
  - The screening reads the waiting reports 30 at a time, the oldest first. When more wait, it judges those and reads again. What it held is left to the next screening.
  - Verdicts from before 12/25 were written with the old criterion numbers; the app shows them as the current numbers.
  - Each verdict leaves its reasons as a numbered list in the report's Screening row.
  - The number of raised reports has no limit (12/28). Every report that meets the criteria is raised, and none is held because of the number. The next screening also reads again the reports that were held earlier because of the number, and can raise them.
  - The conversation kind "Feedback screening" is read only, and its account, model and effort follow Conversation defaults (12/26).
  - Cost and failure: the app opens one screening by itself at each screening time. Agent proposal screening in Settings › Agents › Permissions and automation sets the interval: off, or 2, 3, 4, 6, 8, 12 or 24 hours. Screening sleep hours below it sets the hours when none opens (12/28). When they start and end at the same time, there are no sleep hours. Of the earlier number of screenings a day, only off is kept; other numbers are read as the first values. When a server is set, only the server opens them by itself, with the server's values. Two never run at once. After one ends in an error there is an hour's pause, and that computer opens the next one at the next screening time. When another computer is the server, this one does not open it by itself.
  - Only one computer opens the automatic screening (12/27), also when no server is set. Before opening, it writes a claim to `feedback/handoff.yaml` in the personal repository and pushes it. It opens in the next round 10 minutes later if it still holds the claim, so a screening can open about 20 minutes after its time. A computer that was off at that time opens it once it is on, unless the sleep hours have started.
    - A screening that ends in an error releases the claim at once. When the computer goes off, the claim ends within three hours. Then another computer takes over. While the personal repository cannot be reached, no screening opens by itself. Without a personal repository, it opens at once without a claim.
    - None opens when another computer already screened after that time. Those screenings are known from the recorded verdicts, so another computer cannot count a screening that left no verdict.
    - "Screen now" opens at once even when another computer holds the claim.
  - "Screen now" has no daily limit (12/27). It does not open only while a screening runs or when no report waits. It also opens in the sleep hours. A screening opened this way counts as the one for that screening time, so the app opens the next one at the next time (12/28). When automatic screening is off, the header shows "Automatic screening off" instead of "Next screening".
- **The user:** reads the reports the screening raised in the "Agent proposals" branch of the Feedback screen. "Accept · to feedback" adds one item of that type to the feedback file, left by "Agent"; from there it is ordinary feedback.
  - On accepting, the app first gets the new answers from GitHub. If another computer already accepted the report, it makes no new feedback and links the first one. If the new answers could not be merged on this computer, it says the report is already accepted. If GitHub cannot be reached, it accepts from this computer's records alone (12/27).
  - Reports can also be accepted in the screening conversation (12/27). When the user says which reports to accept, that conversation opens the card "Accept as feedback?" with `feedback_accept`. The card lists the reports, all selected, and the user can leave some out. "Accept n" turns the selected reports into feedback at once. Nothing is accepted before the press.
    - Raised, waiting and held reports can be accepted. A dropped report is restored or judged again first.
    - Reports the user leaves out, or answers with "Do not accept", are not rejected and stay in Agent proposals. If a report could not be accepted, the card keeps the reason.
  - The user can reject a report. Reports the screening dropped show with a one-line summary (where it was merged, or the criterion and first reason of a drop), and "Restore" raises them (a report the user rejected is not restored). The full reasons are in the Screening row of the report.
  - A narrow table folds Area and Type first, and Importance and Urgency when it is narrower still. Report always shows, and the folded values are in the opened report (12/26). A time from another year shows the year, and the Time column gets wider when there is such a row. In a narrow table the date and the time take two lines (1/1).
  - A reply is not sent to the screening at once; the next screening reads them together. While some are raised, the bell shows one line that opens the Agent proposals branch (`#/feedback/proposals`).
- **When the screening is wrong** (12/2): "Restore" raises a dropped report at once, and the next screening takes it into account. Or tell the screening conversation that a verdict was wrong: that screener checks the report again and judges it again with `feedback_screen`.
  - It can judge again only its own verdicts, only after the user wrote in that conversation, and only before they accept, reject or restore the report. A report judged again shows "judged again (was Merged)" in its Screening row.
  - Merging into a feedback item that is already done is refused, because the user would never see it again. If the problem is still there, the screener raises it and names that key in the reasons.
- **Feedback made twice:** when one report made two feedback items, the later one that nobody has touched joins the first as a duplicate. Automatic handling and handing off do not take it separately. Nothing is written to the files. It does not join when the first was answered Later, Rejected or On hold, because accepting it again may mean the user wants it now (12/27).
- **Not feedback before the user accepts it:** reports are not in the feedback list, the rail count, sending to the maintainer or the feedback file bundle. What the user asks for themselves in a conversation ("leave this as feedback") is not a proposal; it comes as a feedback card in that conversation ([Feedback left by a conversation](#/about/feedback/from-chat)).
- **Files:** appended to dated files in `reports/`, `screening/` and `report-answers/` of the feedback folder, merged entry by entry between computers like the feedback day files. Without the server, use `pnpm agent:reports <feedback folder>`.
### Purpose
- Collect the app problems agents meet at work without losing them, while only filtered ones reach the user.
### Intent
- Agents report only in a fixed form with evidence, a screening conversation other than the reporter collects and filters them, and only the user decides what to accept.
### Done when
- The user actually uses agent proposals in their research.
- The user accepts a report the screening raised and turns it into a feedback item.
- The user restores a report the screening dropped, or tells the screening conversation a verdict was wrong and gets it judged again.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides the reports the screening raises are not useful, or the effect is small for the cost (an experiment).
### Keep
- Reports before acceptance never go into the user feedback list or counts.
- Only the screening conversation judges, and only the user accepts, rejects or restores (agent tools cannot). The screening conversation only opens a card that asks.
- A report is never merged into a feedback item that is already done.
### Decisions
- **Agents report app problems in a fixed form and a screening conversation filters and raises them. The user's decision: add agents as authors of feedback, have them report in a fixed form with content, importance and urgency, have a screener check them together so they are not slop, and build the agent tools for it.** (2026-12-02)
  - Source: #960
- **The Feedback screen gets an "Agent proposals" branch with accept, reject and restore.** (2026-12-02)
  - Source: #964
- **Reports carry pictures and mockups, and the bell opens the proposals branch directly.** (2026-12-02)
  - Source: #967
- **The screening also checks overlap with open pull requests.** (2026-12-02)
  - Source: #969
- **Add the tool-or-feature-needed area, reading the screening results and reports from Central. The user's words: agents should freely propose features, design or improvements they need.** (2026-12-02)
  - Source: #976
- **When told a screening was wrong, the screener judges again, and nothing merges into finished feedback.** (2026-12-02)
  - Source: #990
- **Remove the limits on the number of reports (two per conversation, five a day for Central), and let the proposing side and the screening read the same five proposal criteria. The user's decision: lift only the limits, but make the criteria for proposing clear.** (2026-12-25)
  - Why: a limit on the number stops proposals whether they are useful or not. Filtering is the job of the screening.
  - Revisit when: the screening drops far more reports than it raises, or reports pile up waiting for screening.
  - Source: user decision 12/25
- **The app opens a screening at an interval counted from the end of the sleep hours, and both are picked in Settings. This replaces the number of screenings a day set on 12/27 and opening when 8 reports wait. "Screen now" still has no daily limit, as decided on 12/27. The user's decision: screen regularly, at 11:00, 17:00 and 23:00, and set sleep hours and an interval.** (2026-12-28)
  - Why: nobody could tell when a screening opened by the waiting count would come. With set times the user knows when to look at the results. The shortest interval (2 hours) and the sleep hours keep tokens in check. The agent picked the first sleep hours, 00:00 to 11:00, to match the three times the user named. There is no reason to stop "Screen now", which the user presses.
  - Revisit when: urgent reports wait too long for the next time, or the tokens spent on screening become a burden.
  - Source: user decisions 12/27 and 12/28
- **The screening conversation asks with a card which reports to accept, and the user's press accepts them. The user's decision: a conversation that screened feedback should be able to file it when the user allows it.** (2026-12-27)
  - Why: even after the user chose reports in the screening conversation, they had to press each one again on the Feedback screen. Letting the agent accept straight from the user's words was rejected: a report it misunderstood could become feedback.
  - Revisit when: the user finds the extra press on the card a burden.
  - Source: user decision 12/27
- **Remove the limit (five) on how many reports one screening raises. The user's decision: put no limit on the number of proposals in one screening.** (2026-12-28)
  - Why: reports over the limit were held even when they met the criteria, and reached the user late. The proposal criteria do the filtering, not a number. Two options were rejected. A larger limit would cause the same problem on a day with many reports. Reading everything at once instead of 30 at a time would make one read too long. The screening reads again until nothing is left, so reading in parts does not lower the number it screens.
  - Revisit when: so many reports are raised that the user cannot read them all, or the user rejects many of the raised ones.
  - Source: user decision 12/28
