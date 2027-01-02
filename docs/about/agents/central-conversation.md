---
id: central-conversation
card: feature
tier: core
status: active
definition: layout/agents
component: 중앙 대화
title:
  ko: 중앙 대화
  en: Central conversation
goal:
  ko: 사용자는 무엇이든 중앙에 먼저 말하고, 중앙이 연 하위 대화들의 진행과 자기 차례를 작업 현황 한 곳에서 본다.
  en: The user says anything to Central first, and follows the sub-conversations it opened and what waits for them in one place, Work status.
summary:
  ko: 맥에 하나인 중앙 대화가 질문에는 직접 읽고 답하고, 고치거나 돌리는 일은 하위 대화를 열어 맡깁니다. 하위 대화가 끝나거나 허락을 묻거나 CI가 바뀌면 저절로 깨어나고, 크리티컬하지 않은 허락은 대신 답하며, 맡긴 일은 작업 현황에 한 줄씩 보입니다.
  en: One central conversation per Mac answers questions by reading and hands anything that changes or runs something to sub-conversations it opens. It wakes by itself when a sub-conversation ends, asks for permission or its CI changes, answers non-critical permissions itself, and shows the handed-off work as rows in Work status.
code:
  - apps/server/src/agentSendCard.ts
  - apps/web/src/AgentSendCard.tsx
  - apps/server/src/agentProjectCard.ts
  - apps/web/src/AgentProjectCard.tsx
  - packages/core/src/setting-list.ts
  - packages/core/src/setting-words.ts
  - apps/web/src/settingSource.ts
  - packages/core/src/contract/agentSettingCard.ts
  - apps/server/src/agentSettingCard.ts
  - apps/server/src/mcpSettings.ts
  - apps/server/src/routes/agentSettingCard.ts
  - apps/web/src/AgentSettingCard.tsx
  - apps/web/src/settingCard.ts
  - apps/server/src/agentCentral.ts
  - packages/core/src/contract/outsideCard.ts
  - apps/server/src/outsideSay.ts
  - apps/server/src/outsideStop.ts
  - apps/server/src/outsideCard.ts
  - apps/web/src/AgentOutsideCard.tsx
  - apps/server/src/agentCentralOpen.ts
  - apps/server/src/openPick.ts
  - packages/core/src/contract/openPick.ts
  - apps/server/src/agentCentralBase.ts
  - apps/server/src/agentCentralWake.ts
  - apps/server/src/stalledWork.ts
  - apps/server/src/agentCentralDigest.ts
  - apps/server/src/agentKid.ts
  - apps/server/src/agentKidReport.ts
  - apps/server/src/agentKidTurn.ts
  - apps/server/src/agentCrash.ts
  - apps/server/src/agentHeld.ts
  - apps/server/src/agentTidy.ts
  - apps/web/src/CentralChat.tsx
  - apps/web/src/centralBoard.ts
  - apps/web/src/WorkBoard.tsx
  - apps/server/src/agentBoard.ts
mcp: [chat_list, chat_open, chat_send, chat_answer, chat_close, request_close, pr_close, pr_comment, settings_read, setting_propose, central_say]
---
<!-- ko -->
- **중앙**(11/16): 에이전트 목록 맨 위의 「중앙」은 맥에 하나인 대화입니다. 중앙 줄에는 맡긴 일 가운데 내 차례인 것이 「결정 n · 멈춤 n」으로 보입니다(결정 = 허락 · 계획 · 시안처럼 사용자의 답을 기다림, 멈춤 = 오류 · 멈춤 · 차례 끝남 · 정체, 0인 쪽은 숨김, 11/24).
- 중앙은 새 대화와 같은 입력란으로 시작하고(11/20), 모델(처음 값 Opus, 그 메뉴 안에 크레딧을 쓸 계정)과 노력을 고릅니다. 중앙은 파일을 고치지 않아 권한 고르기가 없고, 그림은 연 뒤에 붙입니다.
- **나누어 맡기기**: 무엇이든 중앙에 먼저 말하면, 질문에는 직접 읽고(앱 MCP · Read · Grep · Glob) 답하고, 고치거나 돌리는 일은 **하위 대화**를 열어 맡깁니다: 앱 고치기(자기 작업 폴더와 PR), 프로젝트 작성(노트는 수정 검토로), 피드백 처리(맡기를 먼저 적어 올려 다른 컴퓨터와 겹치지 않게). 이 판의 Claude Code는 Grep · Glob을 기본으로 주지 않아, 앱이 모든 Claude 대화에 켭니다. 허락은 Read와 같습니다(12/2).
- **피드백은 하위 대화가**(11/16): 피드백은 늘 피드백 하위 대화가 처리합니다. 중앙은 에이전트 차례인 피드백이 쌓였으면 그 수만 한 줄로 알렸다가, 사용자가 말하면 항목마다 하위 대화를 엽니다. 중앙은 한 항목 전문을 읽고, 청하면 사용자의 말 그대로 피드백 카드를 엽니다. 사용자가 카드의 「올리기」를 누르면 피드백에 남고, 그것이 처리해도 된다는 확인입니다(12/1).
- **새 프로젝트는 카드로**(12/14): 중앙은 새 프로젝트를 제안할 때 경로와 입력값을 글로 안내하지 않고 프로젝트 제안 카드(제목 · 만들 곳 · 목표)를 엽니다. 사용자가 「만들기」를 누르면 홈의 「＋ 프로젝트 등록」에서 폴더를 비워 둔 것과 같은 길로 만들어지고, 앱이 그 프로젝트의 대화를 열어 제안을 넘깁니다. 빈 프로젝트면 그 대화가 짧은 인터뷰부터 하고 첫 주제를 제안합니다(12/29). 카드는 만들 프로젝트를 홈 목록의 한 줄 모양과 새 폴더 한 줄(이름 · 옅은 경로 · 새 폴더 태그)로 보이고, 「수정」은 등록 창을 이 제안으로 채워 엽니다(12/15). 끝난 조건은 두지 않습니다(12/15). 중앙 대화의 머리줄에는 프로젝트를 만드는 단추를 두지 않습니다. 직접 만들 때는 레일이나 홈의 ＋(프로젝트 등록)를 씁니다(12/31).
- **프로젝트로 보내기**(12/15): 대화에서 나온 일이 다른 프로젝트의 것이면, 중앙은 거기서 기록하지 않고 보내기 카드(`project_send`, 「제안」 갈래)를 엽니다. 카드에는 받을 프로젝트(홈 목록 한 줄), 받을 대화, 넘길 글이 보입니다. 받을 대화는 사용자가 카드에서 고릅니다(그 프로젝트의 열린 대화 또는 새 대화, 기본은 새 대화). 「보내기」를 누르면 앱이 고른 대화에 글을 넘기거나, 새 대화를 열어 첫 지시로 넘깁니다. 기록(메모 · 할 일 · 결정)이 필요하면 받은 대화가 만듭니다. 「수정」은 받을 프로젝트와 글을 고치는 창을 엽니다. 사용자가 보내고 싶으면 「프로젝트로 보내자」고 말하고, 에이전트가 카드를 띄웁니다. 카드에 답하는 것은 사용자만 합니다(에이전트 도구로는 거절).
- **설정 변경은 카드로**(12/26, 명세 139): 중앙은 앱의 설정 변경을 설정 제안 카드(`setting_propose`, 「제안」 갈래)로 제안합니다. 제안할 수 있는 설정과 고를 값은 `settings_read`로 읽습니다. 제안은 아무것도 바꾸지 않습니다. 제안은 중앙 대화만 합니다. 다른 대화나 바깥 에이전트의 요청은 서버가 거절합니다(2027-01-01).
  - 카드에는 변경 대상 · 변경 전 · 변경 후 · 추가 설명과 그 설정 화면의 링크가 보입니다. 계정이면 남은 한도도 보입니다. 돈이 들 수 있는 것 같은 위험은 추가 설명에 ⚠와 함께 적습니다. 어느 컴퓨터의 값인지(이 컴퓨터나 서버의 이름)도 추가 설명에 적습니다.
  - 「승인」을 누르면 설정 화면과 같은 길로 저장합니다. 「거절」을 누르면 그대로입니다. 제안한 뒤 값이 다른 곳에서 바뀌었으면 저장하지 않고 바뀐 값을 보입니다. 사용자가 다시 승인하면 저장합니다.
  - 켜고 끄거나 값을 고르는 설정은 모두 카드로 바꿉니다(2027-01-01). 확장 기능의 켜기 · 끄기도 같습니다([기능 켜기 · 끄기](#/about/settings/plugins)).
  - 로그인, 키, 앱 비밀번호가 드는 계정과 AI, 이어서 할 계정, 자료의 자리, 한 번 하는 일은 「설정 열기」만 있습니다.
  - 카드는 중앙이 도는 컴퓨터의 값을 바꿉니다. 화면 모양, 피드백 돕기, 서버와 맞춤은 카드를 누른 컴퓨터의 값이고, 알림은 그 브라우저의 값입니다.
  - 카드로 바꾸는 설정을 저장하는 길은 사용자의 화면이 보낸 요청만 받습니다. 에이전트가 보낸 요청은 거절합니다(2027-01-01).
  - 새 설정을 카드의 목록이나 「설정 열기」 목록에 적지 않으면 시험이 실패합니다.
  - 카드에는 사용자만 답합니다. 에이전트의 요청, `chat_answer`, 다른 대화의 말은 답이 되지 않습니다.
- **공통 규칙은 카드로 제안**(12/23): 중앙은 공통 규칙을 고치지 않고 「지침 제안」 카드(`guide_propose`)를 엽니다. 사용자가 「승인」을 눌러야 들어갑니다. 중앙이 받는 앱 지침(기본 원칙 · 작업 원칙 · 양식)도 같은 카드로 제안합니다(명세 157). 한 프로젝트의 지침은 그 프로젝트의 대화가 제안합니다([규칙](#/about/project)).
- **중앙의 명령**: 중앙은 파일을 고치지 못합니다. OS 격리가 걸린 중앙의 명령은 묻지 않고 돌되 `gh`와 `git fetch`는 거절합니다([명령의 OS 격리](#/about/promises/command-sandbox)). 격리가 없는 컴퓨터에서는 상태를 보는 명령(git fetch 포함)만 묻지 않고 돌립니다.
  - 격리가 없는 컴퓨터에서 git · gh 쓰기(커밋 · 브랜치 · 푸시 · PR 열기 · 합치기)는 어느 저장소에서든 허락 카드로 묻고(12/1 「중앙은 읽고 나누고 전하기만」), 합쳐진 작업 사본 치우기와 main 받기는 앱이 확인하고 대신 하는 정리 도구로 합니다([중앙이 하는 것과 남기는 것](#/about/agents/central-rules)).
  - 읽기 명령은 for 반복문 안 · find -exec 안에서도, JSON을 읽는 `python3 -I -c`(읽기 모드로만 열고 파일 이름은 인자로)도 묻지 않습니다(11/20). 중앙의 명령 판정은 맡기는 정도와 상관없이 같습니다.
  - 강제 푸시 · reset --hard · main 지우기와, 앱 폴더의 작업 트리 · 브랜치를 바꾸는 git(checkout · merge · pull · stash · reset 등, 12/1)은 허락 카드로도 풀지 않고 막습니다. 임시 폴더 밖에 파일을 쓰는 명령(돌려보내기 · heredoc · cp · tee · sed -i 등)도 허락 카드로도 풀지 않고 막아, 중앙이 코드를 직접 쓰지 않고 하위 대화에 맡기게 합니다(11/24). 다시 시작은 앱이 저절로 합니다.
  - 앱 저장소의 겹친 PR은 중앙이 `pr_close`로 닫습니다. 부를 때마다 중앙 대화에 허락 카드가 뜨고 사용자만 답합니다(12/27, [에이전트가 앱을 고치는 길](#/about/settings/app-fix)). PR에 댓글로 답하거나 논의할 때는 `pr_comment`를 쓰고, 카드가 글 전문을 먼저 보입니다(1/2).
- **작업 현황**(11/19): 중앙 대화의 「작업 현황」 패널은 **작업 목록** 하나입니다. 따로 있던 「관리하는 대화」(12/27)와 「내 차례」(2027-01-01)를 여기에 합쳤습니다. 프로젝트의 주 대화와 보통 대화도 같은 목록을 씁니다([작업 현황과 변경사항 패널](#/about/agents/changes-pane)).
  - 사용자를 기다리는 것이 목록의 맨 위에 셋까지 보입니다: 허락(그 줄에서 바로 답함), 계획 · 시안 카드와 에이전트의 물음(「시안 고르기 ›」처럼 그 대화로 감), 중앙 자신의 답할 카드. 주황 수는 사용자를 기다리는 대화의 수입니다. 그 아래 줄 오른쪽의 「앱 전체 n ›」은 중앙이 맡기지 않은 것까지 모은 [내 차례 화면](#/about/f-common/notices)을 엽니다(2027-01-01). 기다리는 것이 없으면 그 줄도 없습니다.
  - 작업 목록은 중앙이 직접 하는 일과 하위 대화에 맡긴 일입니다. 맡긴 작업에는 맡은 대화로 가는 링크와 그 대화의 지금 상태가 보입니다(12/27). 상태와 접는 규칙은 [작업 현황과 변경사항 패널](#/about/agents/changes-pane)에 있습니다.
  - 앱이 연 피드백 대화는 「앱 피드백 처리」 한 줄로 모읍니다. 같은 피드백은 한 대화만 셉니다(답을 기다리는 대화 → 일하는 대화 → 중앙이 맡긴 대화 → 멈춘 대화 → 최근 대화).
  - 자리를 기다리는 일은 「시작 전」으로, 여는 순서와 함께 보입니다.
  - 줄의 「지금」은 모델을 부르지 않고 대화에 이미 있는 것에서 고릅니다: 기다리는 카드 → 다른 에이전트에 넘김 → 사용량 한도(저절로 이어 갈 때) → 오류 → PR 검사 → 마지막 지시 뒤의 마지막 글 → 진행 중인 할 일.
  - 진행 중 20분 · 검사 30분 · 합칠 준비 10분 동안 그대로면 「멈춤」이 되고, 「지금」에 몇 분 동안 움직임이 없는지 적습니다. 다시 깨어날 것이 정해져 있으면 멈춤으로 치지 않습니다. 중앙이 답할 허락이 10분 밀리면 내 차례로 올립니다.
  - 줄을 누르면 PR · 피드백 보고서 · 작업 노트 링크가 펼쳐집니다. 맡은 대화에서 보고 · 시안을 보고 직접 말해도 되고, 하위 대화의 기본정보 「중앙의 하위 대화 ›」로 돌아옵니다.
  - 펼친 줄의 「물어보기 ›」는 그 작업을 중앙의 입력란에, 작업에 잇지 않은 대화의 줄은 그 대화의 입력란에 첨부로 붙입니다. 보내지는 않습니다.
  - 화면에 줄을 더해도 중앙 에이전트에게 주는 목록과 중앙을 깨우는 일은 바뀌지 않습니다.
- **앱 고치기의 자리**(11/19): 앱 고치기 대화는 개수가 아니라 남은 메모리와 CPU로 엽니다(남은 메모리 25% · 6GB 이상, CPU 사용 80% 이하, 최소 1개 · 최대 이 컴퓨터의 상한, 12/26. 상한은 [동시에 도는 대화와 대기](#/about/agents/run-queue)). 모자라면 중앙 대화에 「기다리게 두었습니다 (몇 개 일함 · 남은 메모리 % · CPU 사용 %)」로 남기고, 여유가 돌아오거나(1분마다 확인) 하나가 끝나면 앱이 엽니다. 자리를 기다리는 앱 고치기의 여는 순서는 중앙이 바꿀 수 있습니다(`chat_priority`, 「자동: 순서 · …」).
- **다른 계정으로 옮기기**(12/25, 명세 137): 대화가 사용량 한도에 걸렸고 「이어서 할 계정」에 쓸 수 있는 계정이 있으면 앱이 중앙을 깨웁니다. 중앙은 `chat_move`로 그 대화를 옮깁니다. 옮길 수 있는 계정은 앱이 정하므로, 쓴 만큼 돈을 내는 계정으로는 옮기지 못합니다. 중앙의 계정이 막혔으면 앱이 직접 옮깁니다(12/26). 자세한 것은 [대화가 도는 계정](#/about/agents/chat-accounts)에 있습니다.
- **에이전트와 모델을 지시해 열기**(12/28 사용자 결정): 사용자가 「Codex로 열어」처럼 지시하면 중앙은 그 에이전트 · 모델 · 노력으로 앱 고치기나 프로젝트 대화를 엽니다(`chat_open`의 `agent` · `model` · `effort`).
  - 지시가 없으면 Claude와 설정의 모델 · 노력으로 엽니다.
  - 이 컴퓨터에서 쓸 수 없는 에이전트나 없는 모델이면 다른 것으로 바꾸지 않고 열지 않으며, 고를 수 있는 이름을 알립니다. 노력은 Claude 대화만 따로 정합니다.
  - 계정은 고르지 않습니다. 계정은 [대화가 도는 계정](#/about/agents/chat-accounts)의 규칙을 따릅니다.
  - 피드백을 맡길 때는 정할 수 없습니다. 앞서 맡은 대화에 이어 보낼 수 있고, 대화의 에이전트는 중간에 바꿀 수 없기 때문입니다.
- **급한 앱 고치기**: 앱 버그나 앱이 멈춘 때만 중앙은 급한 앱 고치기(`chat_open` urgent)를 메모리 · 줄과 상관없이 바로 엽니다(한 번에 하나, 11/19).
- 중앙은 하위 대화의 원문 대신 상태와 마지막 글 한 줄만 읽어 토큰을 아낍니다. 끝난 하위 대화는 중앙이 세 줄 요약을 남기고 닫고, 닫은 대화는 보관함에 들어갑니다.
- **저절로 깨어남**(11/18): 하위 대화의 차례가 끝나거나(끝 · 오류 · 멈춤), 중앙이 답할 수 있는 허락을 기다리거나, 앱 고치기 PR의 CI가 실패하거나 합쳐지면 중앙이 저절로 깨어납니다.
  - 사용자가 하위 대화에 직접 쓴 말로 시작된 차례가 끝나면 중앙을 깨우지 않습니다(12/28 사용자 결정: 할 일이 없는데 깨어나 토큰을 쓰지 않게). 그 끝은 버리지 않고 다음 깨움이나 사용자의 말에 함께 싣습니다. 다음은 그래도 깨웁니다: 중앙이나 앱이 시작했거나 중앙의 말이 섞인 차례, 오류나 한도로 멈춘 차례, 보고의 「남은 일」이 비어 있지 않거나 보고가 중앙을 부르는 차례, 새 PR이나 새 커밋이 생긴 차례(프로젝트 대화는 노트를 고친 차례도), 누가 시작했는지 모르는 차례. 앱이 보고를 다시 부탁한 차례는 원래 차례를 시작한 쪽을 따릅니다.
  - 10초 안의 일은 한 번에 묶고, 중앙이 일하는 중이면 끝난 뒤에, 그사이 사용자가 말하면 그 말 앞에 붙여 보냅니다. 깨운 글은 중앙 대화에 「자동 알림」 한 줄로만 보이고, 중앙의 답도 짧게 줄여 진행 상태는 작업 현황에서 봅니다(11/19).
  - 중앙은 CI 실패면 그 하위 대화에 고치라고 보내고, 합쳐졌으면 세 줄 요약으로 닫고, 앱 고치기 자리가 차 있으면 새 일을 기다리게 두었다가 자리가 나면 엽니다.
  - 아직 보내지 않은 깨움은 중앙 대화 파일에 남아, 앱을 다시 시작해도 사라지지 않고 다시 켜진 뒤 중앙을 깨웁니다(12/5).
  - **멈춘 일 찾기**(12/28): 앱이 10분마다 열린 PR과 대화의 상태를 견주어, 아무도 움직이지 않는 것을 중앙에 알립니다. 찾는 데에는 에이전트를 부르지 않고, 찾은 것이 있을 때만 중앙이 한 번 깨어납니다. 넷을 찾습니다: 검사를 통과한 지 한 시간이 넘었는데 열려 있는 PR, 맡은 대화가 없는 열린 PR(대화를 보관했거나 지운 뒤 한 시간, 앱 밖에서 연 PR은 사흘 동안 바뀌지 않았을 때), 맡은 대화가 다른 컴퓨터에 열린 채 대화와 PR이 모두 하루 넘게 그대로인 PR, 답을 받기 전에 닫힌 합치기 카드.
    - 일하는 중인 대화, 답할 카드가 있거나 사용자에게 묻고 끝낸 대화, 합치기 설정이 사용자의 승인을 기다리는 PR, 깊은 검토로 보류한 PR은 멈춘 것으로 세지 않습니다. 사용자의 답을 기다리는 것은 작업 현황의 「내 차례」에 보입니다. 다른 컴퓨터의 대화는 거기에 보이지 않으므로, 묻고 끝냈어도 하루가 지나면 알립니다.
    - 같은 것은 앱을 다시 켜거나 중앙을 새로 시작해도 한 번만 알립니다. 새로 올린 것이 또 멈추면 다시 알립니다. 고위험이거나 합치기에 실패해 중앙이 이미 까닭을 들은 PR은 또 알리지 않습니다. 맡은 대화가 없거나 다른 컴퓨터에 있는 PR은 서버로 정한 컴퓨터만 알립니다.
  - 다른 대화의 중재 요청(`central_help`)을 읽은 차례를 맡기거나 닫거나 답하지 않고 끝내면, 요청한 대화에 「중앙이 요청을 읽음 · 중앙 · 시각 · 아직 맡기지 않음」이 한 번 남습니다(12/23). 나중에 맡으면 맡음 줄이 이어집니다. 중앙의 차례가 실패하거나 멈추면 읽음으로 치지 않습니다. 요청을 맡은 대화를 중앙이 결과를 적어 닫지 않고 보관하면(사용자가 직접 보관할 때) 「요청을 맡은 대화를 보관함 · 맡은 대화 · 시각」이 남습니다. 이 줄들은 대화를 깨우지 않습니다. 읽음 줄은 중앙의 기억에 기대지 않으려고 앱이 차례 끝을 보고 남깁니다. 그래서 중앙이 `request`를 빠뜨리고 맡긴 요청에도 「아직 맡기지 않음」이 남습니다.
- **허락 대신 답하기**: 크리티컬하지 않은 허락(일상적인 확인)은 중앙이 대신 답하고 중앙 대화에 「자동: …」 기록을 남깁니다. 기록 속의 명령은 코드로 적어 원문 그대로 보이고, 120자에서 자르면 끝에 …를 붙입니다(12/27). 중앙이 열지 않은 피드백 대화의 허락 기다림도 중앙을 깨우고, 중앙이 같은 기준으로 답합니다(11/23). 계획 · 시안 카드는 사용자만 답합니다(11/30).
  - 크리티컬한 것(squash가 아닌 PR 합치기 · main에 바로 푸시 · 앱 다시 시작 · 지우기 · 덮어쓰기 · 외부로 내보내기(네트워크 · 시스템 프로그램, 11/30) · git 내부 · 연구 노트 · 개념 노트 변경 확정 · 돈 · 계정)은 앱이 막아 사용자에게 남기고, 중앙은 「지금 확인할 것: …」 한 줄로 알립니다.
- **어느 대화에나 보내기**(12/26): 중앙은 필요할 때 이 컴퓨터의 보관하지 않은 모든 대화에 말을 보냅니다(`chat_send`). 중앙이 열지 않은 앱 고치기 · 피드백 · 프로젝트 대화도 됩니다. 쉬거나 멈춘 대화는 그 말로 이어 갑니다. 사용자가 아직 열지 않은 주 대화에는 그 말만 전하고, 기본 점검은 사용자가 처음 열 때 시작합니다(12/28 사용자 결정). 보관한 대화, 토론 대화, 다른 컴퓨터의 대화는 까닭을 밝히고 거절합니다. 전에는 중앙이 열지 않은 대화에 보낼 수 없어 사용자가 글을 손으로 옮겨야 했습니다.
  - 받는 대화에는 「중앙이 전함」으로 보입니다. 사용자의 말이나 승인이 아니어서 허락 · 계획 · 시안 · 질문 카드의 답이 되지 않고, 고위험 PR의 합치기도 승인하지 않습니다.
  - 말을 받은 대화는 중앙의 하위 대화가 되지 않습니다. 중앙의 상태 목록에 실리지 않고, 차례가 끝나도 중앙을 깨우지 않습니다. 중앙이 결과를 물었을 때만 그 대화가 `central_help`로 한 번 답합니다.
  - 사용자가 말하기 전까지 한 대화에 자동으로 보내는 것은 두 번까지입니다.
- **앱 밖 에이전트가 중앙에 말하기**(1/2): 사용자가 켠 회사의 앱 밖 에이전트는 도구 `central_say`로 중앙에 글을 전하고, 답은 `chat_read`로 읽습니다([에이전트 도구와 연결](#/about/settings/agent-tools)).
  - 그 글은 「앱 밖 에이전트가 전함 · 이름」으로 보입니다. 사용자의 말이나 승인으로 세지 않고, 어느 카드의 답도 되지 않습니다.
  - 중앙이 일하는 중이면 그 차례가 끝난 뒤에 넘깁니다. 그 전에 사용자가 접속이나 말하기를 끄면 버립니다. 중앙이 답하기 전에는 다음 글을 받지 않고, 한 시간에 스무 번까지 받습니다.
  - 그 글이 온 때부터 사용자가 중앙에 말할 때까지, 중앙의 대화 열기(`chat_open`)와 보내기(`chat_send`)는 **허락 카드**가 됩니다. 카드에는 받을 곳과 글 전체가 보이고, 「허락」을 누르면 보이는 그대로 한 번만 합니다.
  - 그동안 중앙의 나머지 바꾸는 도구와 명령은 막습니다. 읽기, 카드만 여는 도구, 중앙의 작업 목록 적기(`work_note`)는 그대로 씁니다. 대화가 다른 컴퓨터에서 돌면 이 도구를 쓰지 못합니다.
- **비정상 종료**(11/20): 사용자가 멈추지 않았는데 에이전트 프로세스가 끝나면(예: 「Claude Code process exited with code 1」) 하위 대화든 사용자가 연 대화든 중앙이 깨어납니다. 알림에는 대화 이름 · 주소, 오류와 stderr 끝, 마지막 지시와 마지막 도구 호출 다섯, 그 대화에서 몇 번째인지와 이전 시각이 실립니다. 이력은 대화 기록에 남아 앱을 다시 켜도 셉니다. 관리하는 대화면 작업 현황에 「비정상 종료 n번째」로 멈춤 맨 위에 보이고, 다시 지시하면 진행 중으로 돌아갑니다. 중앙이 맡기지 않은 대화는 작업 현황이 아니라 대화 목록에 보입니다(12/23).
- **하위 대화의 보고**(11/19): 중앙이 연 하위 대화는 차례마다 끝에 `## 보고` 절을 남깁니다: 결론 · 변경 · 위치(PR · 파일 · 피드백 기록) · 미확인 · 남은 일 · 불편했던 점(12/2, 일하며 앱에서 막힌 것. 에이전트 제안이 켜져 있으면 그것을 보고로도 보냅니다). 중앙은 이 보고를 2,000자까지 그대로 받아 각 대화가 한 일을 몇 줄로 전합니다.
  - 보고 없이 쉬며 끝나면 앱이 한 줄로 한 번 다시 부탁하고(11/30, 중앙의 자동 횟수 밖), 그래도 없으면 작업 현황 줄에 「보고 없음」이 붙습니다.
  - 아직 읽지 않은 지시가 있으면 그 지시의 차례가 끝난 뒤에 부탁합니다. 뒤에서 하위 에이전트가 돌면 부탁과 중앙 깨우기를 미룹니다. 하위 에이전트가 끝나고 3분 안에 대화가 스스로 이어 가지 않으면 그때 부탁합니다. 셸 명령은 기다리지 않습니다. 기다리는 동안 앱이 다시 켜지면 부탁하지 않고 중앙을 깨웁니다(12/26).
  - 하위 대화는 작업 폴더 · 앱 서버 주소 · 계정을 알고 시작합니다(11/30).
### 목적
- 사용자가 대화마다 따로 지시하고 지켜보지 않아도, 한 곳에 말하면 일이 맞는 대화로 나뉘고 진행과 내 차례가 한 곳에 모입니다.
### 의도
- 중앙은 읽고 나누고 전하기만 하고 파일을 고치지 않습니다. 일상적인 확인은 중앙이 맡고, 되돌릴 수 없는 일은 사용자에게 남깁니다.
### 종결 조건
- 사용자는 중앙 대화를 실제 연구에 쓴다.
- 사용자는 중앙에 말한 일이 하위 대화로 나뉘어 도는 것을 작업 현황에서 본다.
- 사용자는 정체 · 비정상 종료 · 크리티컬한 허락이 내 차례로 올라오는 것을 보고 답한다.
### 범위 밖
- 중앙이 코드를 직접 쓰는 것(11/24: 임시 폴더 밖 쓰기를 막아 하위 대화에 맡기게 함).
- 중앙이 크리티컬한 허락에 대신 답하는 것. 앱이 막아 사용자에게 남깁니다.
### 중단 조건
- 사용자가 중앙 없이 대화를 하나씩 직접 여는 편이 낫다고 판단할 때.
### 지킬 것
- 앱 밖 에이전트의 말로는 사용자의 허락 없이 중앙의 작업 목록 밖의 아무것도 바뀌지 않습니다.
- 중앙은 파일을 고치지 않습니다. 임시 폴더 밖 쓰기, 강제 푸시 · reset --hard · main 지우기, 앱 폴더의 작업 트리 · 브랜치를 바꾸는 git은 허락 카드로도 풀지 않습니다.
- 크리티컬한 허락과 계획 · 시안 카드는 사용자만 답합니다.
- 사용자가 말하기 전까지 한 대화에 자동으로 보내는 것은 두 번까지입니다.
- 중앙이 말을 보냈다고 그 대화가 하위 대화가 되지 않습니다. 중앙의 토큰을 늘리지 않으려는 것입니다.
- 보내지 않은 깨움은 다시 시작해도 잃지 않습니다.
- 중앙은 맥에 하나이고, 줄을 서지 않습니다.
### 결정
- **중앙 대화가 하위 대화를 열어 맡기고, 피드백은 늘 피드백 하위 대화가 처리한다.** (2026-11-16)
  - 출처: #443, #447
- **하위 대화가 끝나거나 CI가 실패하면 중앙을 저절로 깨우고, 크리티컬하지 않은 허락은 중앙이 답한다.** (2026-11-19)
  - 출처: #452
- **하위 대화는 차례 끝에 보고(결론 · 변경 · 위치 · 미확인 · 남은 일)를 남기고, 중앙은 그 보고로 전한다.** (2026-11-19)
  - 출처: #458
- **앱 고치기 대화를 고정된 2개가 아니라 남은 메모리를 보고 연다(최소 1 · 최대 6).** (2026-11-19)
  - 출처: #464
- **중앙의 작업 현황에 남음 · 내 차례 · 정체를 보이고, 자동 알림은 한 줄로 한다.** (2026-11-20)
  - 출처: #485
- **비정상 종료는 오류 · 하던 일 · 이력을 중앙에 알리고 작업 현황 내 차례에 보인다.** (2026-11-20)
  - 출처: #505
- **main에 바로 올리기 · PR 코멘트는 허락 카드로 묻는다.** (2026-11-20)
  - 출처: #517
- **중앙의 읽기 명령은 반복문 · find -exec · python 읽기에서도 묻지 않는다.** (2026-11-20)
  - 출처: #546
- **중앙은 파일을 쓰지 않고 하위 대화에 맡긴다.** (2026-11-24)
  - 까닭: 중앙이 우회 허락으로 앱 코드를 명령마다 물으며 쓰고 있었다.
  - 출처: #678
- **중앙 줄 이름 옆에 「결정 n · 멈춤 n」을 보인다.** (2026-11-24)
  - 출처: #675
- **중앙이 사용자의 말로 남긴 피드백은 사용자 확인으로 시작한다.** (2026-11-30)
  - 출처: #839
- **보고 없이 끝난 하위 대화에 앱이 한 번 다시 부탁하고, 그래도 없으면 「보고 없음」을 단다.** (2026-11-30)
  - 출처: #873
- **중앙의 셸에서 git 쓰기는 묻고, 합쳐진 작업 사본 치우기 · main 받기는 앱이 확인하고 대신 한다. 앱 폴더를 바꾸는 git은 막는다.** (2026-12-01)
  - 출처: #905, #893
- **모든 Claude 대화에 Grep · Glob 도구를 켠다.** (2026-12-02)
  - 출처: #992
- **보내지 않은 깨움을 중앙 대화 파일에 남긴다.** (2026-12-05)
  - 까닭: 다시 켜면 사라져, 「다시 보내지 말라」는 답을 받은 중재 요청이 없어질 수 있었다.
  - 출처: #1055

<!-- en -->
- **Central** (11/16): "Central" at the top of the agent list is one conversation per Mac. Its row shows the handed-off work in Your turn as "n to decide · n stopped" (to decide = waits for the user's answer, such as permission, plan or mockup; stopped = error, stopped, turn ended or stalled; a zero side is hidden, 11/24).
- Central starts with the same input box as a new conversation (11/20), with the model (Opus by default; the credit account is in that menu) and effort. Central does not edit files, so it has no permission picker, and images go in after it opens.
- **Sharing out work**: say anything to Central first. It answers questions by reading (app MCP, Read, Grep, Glob), and hands anything that changes or runs something to a **sub-conversation**: an app fix (its own work folder and pull request), project writing (note edits go to edit review) or a feedback item (claimed first, so another computer does not take the same one). This version of Claude Code does not offer Grep and Glob by default, so the app turns them on for every Claude conversation, with the same permissions as Read (12/2).
- **Feedback goes to sub-conversations** (11/16): feedback is always handled by feedback sub-conversations. Central only says in one line how many feedback items are the agent's turn, and opens a sub-conversation per item when the user asks. Central reads one item in full and, when asked, opens a feedback card in the user's own words. Pressing File it on the card leaves the item in Feedback and also confirms that it may be handled (12/1).
- **New projects by card** (12/14): to propose a new project, central opens a project card (title · location · goal) instead of telling the user where to click and what to type. Pressing Create makes it the same way as Register project on Home with the folder left empty, and the app opens a conversation in that project with the proposal. In an empty project that conversation starts with a short interview and then proposes the first topics (12/29). The card shows the project as its row on the Home list and the new folder as one line (name · light path · New folder tag), and Edit opens the Register window filled with the proposal (12/15). No done condition is set (12/15). The header of the central conversation has no button that makes a project: use ＋ (Register project) on the rail or on Home (12/31).
- **Send to a project** (12/15): when something in a conversation belongs to another project, central does not record it there; it opens a send card (`project_send`, a Proposal). The card shows the receiving project (its Home list row), the receiving conversation and the text. The user picks the receiving conversation on the card (an open conversation of that project, or a new one by default). Send passes the text into the picked conversation, or opens a new conversation with it as the first instruction. If something should be kept (memo, to-do, decision), the receiving conversation records it. Edit opens a window to change the project and the text. To send something, the user asks for it and the agent opens the card. Only the user answers the card (agent tools are refused).
- **Settings changes by card** (12/26, spec 139): central proposes a change to an app setting with a settings card (`setting_propose`, a Proposal). It reads the settings it can propose, and the values to choose from, with `settings_read`. A proposal changes nothing. Only the central conversation proposes. The server refuses requests from other conversations and outside agents (2027-01-01).
  - The card shows Setting, Before, After and Details, with a link to that settings screen. For an account it also shows the limits left. A risk, such as a possible cost, is in Details with ⚠. Details also says which computer the value belongs to (this computer or the server's name).
  - Approve saves it the same way as the settings screen. Refuse leaves it as it is. If the value changed elsewhere after the proposal, nothing is saved and the card shows the new value; the user approves again to save.
  - Every setting that is turned on or off or has a value to choose changes on a card (2027-01-01), and so does turning an extension on or off ([Turning features on and off](#/about/settings/plugins)).
  - Sign-ins, keys, an account or AI that needs the app password, the accounts to continue on, places where data is kept, and one-time actions have only "Open settings".
  - The card changes the value of the computer where central runs. For the look of the screen, feedback help and matching with the server, it is the value of the computer where the card is pressed. For alerts, it is the value of that browser.
  - The requests that save these settings are accepted only from the user's screen. A request from an agent is refused (2027-01-01).
  - A test fails when a new setting is in neither the card list nor the "Open settings" list.
  - Only the user answers the card. A request from an agent, `chat_answer` or a message from another conversation is not an answer.
- **Common rules are proposed by card** (12/23): Central does not edit the common rules; it opens a "Guidance proposal" card (`guide_propose`), and the text goes in only when the user presses Approve. It proposes the app guidance it receives (core principles, working principles, forms) on the same card (spec 157). Guidance of one project is proposed by a conversation of that project ([Rules](#/about/project)).
- **Central's commands**: Central cannot edit files. Inside OS isolation its commands run without asking, but `gh` and `git fetch` are refused ([OS isolation for commands](#/about/promises/command-sandbox)). On a computer without isolation, only commands that look at state (git fetch included) run without asking.
  - On a computer without isolation, git and gh writes (commit, branch, push, open a pull request, merge) ask with a permission card in any repository (12/1 "Central reads, hands out and passes on"), and removing merged work copies and pulling main go through tidy tools that the app checks and runs ([What Central does and leaves](#/about/agents/central-rules)).
  - Read commands also run without asking inside for loops and find -exec, and so does `python3 -I -c` that reads JSON (opening files read-only, file names as arguments, 11/20). Central judges commands the same whatever permission is chosen.
  - Force push, reset --hard, deleting main and git that changes the app folder's work tree or branch (checkout, merge, pull, stash, reset and the like, 12/1) are blocked even with a permission card. Commands that write files outside temp folders (redirects, heredocs, cp, tee, sed -i and the like) are blocked even with a permission card too, so Central hands code to a sub-conversation instead of writing it (11/24). The app restarts by itself.
  - Central closes a duplicate pull request of the app repository with `pr_close`. Every call opens a permission card in the central conversation, and only the user answers it (12/27, [How agents fix the app](#/about/settings/app-fix)). To answer or discuss on a pull request it uses `pr_comment`, and a card shows the whole text first (1/2).
- **Work status** (11/19): the central conversation's Work status panel is one **Work list**. Managed conversations (12/27) and Your turn (2027-01-01), which used to be sections of their own, are merged into it. A project's main conversation and an ordinary conversation use the same list ([Work status and Changes panels](#/about/agents/changes-pane)).
  - What waits for the user is on top of the list, up to three rows: a permission (answered in its row), a plan or mockup card or an agent's question ("Choose mockup ›" and so on opens that conversation), and Central's own cards to answer. The orange count is the number of conversations that wait for the user. "Whole app n ›" at the right of the line below them opens [the Your turn screen](#/about/f-common/notices), which also holds what Central did not hand over (2027-01-01). When nothing waits, that line is not there.
  - Work list holds what Central does itself and what it handed to sub-conversations. Work handed over has a link to its conversation and shows that conversation's present state (12/27). The states and what folds are in [Work status and Changes panels](#/about/agents/changes-pane).
  - The feedback conversations the app opened gather in one row, "App feedback". One conversation counts per feedback item (a conversation that waits for an answer → one that works → one Central handed over → one that has stopped → the most recent).
  - Work that waits for room shows as not started, with its place in the queue.
  - The app picks the "now" line of a row from the conversation without calling a model: a waiting card → handed over to another agent → the usage limit (with the time it continues by itself) → an error → the pull request checks → the last message since the last instruction → the to-do in progress.
  - A row unchanged for 20 minutes working, 30 minutes in checks or 10 minutes ready to merge turns "Stopped", and its "now" line says how long nothing moved. A conversation that is set to wake again does not count as stopped. A permission Central should answer moves to Your turn after 10 minutes.
  - Clicking a row opens links to the pull request, the feedback report and the task note. The user can look at the report or mockups in the conversation that does the work and talk to it directly; "Central sub-conversation ›" in a sub-conversation's basics comes back.
  - "Ask ›" in an opened row attaches that work to Central's input; a row for a conversation with no item goes to that conversation's input. It does not send anything.
  - Rows added on the screen change neither the list the central agent receives nor what wakes it.
- **Room for app fixes** (11/19): app fixes open by free memory and CPU, not by a fixed count (while at least 25% and 6 GB of memory stay free and the CPU is at most 80% busy, at least one and at most this computer's maximum, 12/26; see [Conversations running at once and the queue](#/about/agents/run-queue)). Otherwise Central's conversation says "Held (how many work · free memory % · CPU %)", and the app opens it when there is room (checked every minute) or one ends. Central can reorder app fixes waiting for room (`chat_priority`, 「자동: 순서 · …」).
- **Moving to another account** (12/25, spec 137): when a conversation hits a usage limit and an account under Accounts to continue on can be used, the app wakes Central. Central moves the conversation with `chat_move`. The app decides which accounts are allowed, so Central cannot move work to an account billed by usage. When Central is blocked, the app moves the conversation itself (12/26). Details are in [Which account a conversation runs on](#/about/agents/chat-accounts).
- **Opening on a named agent and model** (12/28 user decision): when the user says "open it with Codex", Central opens the app fix or project conversation on that agent, model and effort (`agent`, `model` and `effort` of `chat_open`).
  - Without such an instruction it opens on Claude with the model and effort from the settings.
  - When the agent cannot be used on this computer or the model does not exist, it does not pick another one: it does not open the conversation and lists the names that can be picked. Only Claude conversations take a separate effort.
  - It does not pick an account. The account follows [Which account a conversation runs on](#/about/agents/chat-accounts).
  - It cannot be set when handing over feedback: the item may go to the conversation that handled it before, and a conversation cannot change its agent.
- **Urgent app fix**: only for an app bug or a stuck app, Central opens an urgent app fix (`chat_open` urgent) at once whatever the memory and queue (one at a time, 11/19).
- Central reads only each sub-conversation's state and last line instead of its whole log, to save tokens. When a sub-conversation ends, Central closes it with a three-line summary, and the closed conversation goes to the archive.
- **Waking by itself** (11/18): Central wakes when a sub-conversation's turn ends (done, error or stopped), when it waits for a permission Central can answer, or when an app fix's pull request fails CI or is merged.
  - The end of a turn that the user started by writing in the sub-conversation does not wake Central (12/28, the user's decision: Central should not use tokens when it has nothing to do). It is not dropped: it goes with the next wake-up or the user's next message. These still wake Central: a turn that Central or the app started or that Central's words were mixed into, one stopped by an error or a limit, one whose report has something under what is left or calls on Central, one that made a new pull request or commit (in a project conversation also one that edited a note), and one whose starter is unknown. A turn in which the app asked again for the report follows whoever started the original turn.
  - Events within 10 seconds are bundled; if Central is working they wait until it finishes, and if the user speaks meanwhile they go in front of the user's message. The wake-up shows in the central conversation only as one "Auto notice" line, and Central keeps its reply short; follow progress in Work status (11/19).
  - On a CI failure Central tells that sub-conversation to fix it; on a merge it closes it with a three-line summary; if the app fix slots are full it holds new work and opens it when a slot frees.
  - Wake-ups not yet sent are kept in the central conversation's file, so they survive a restart and wake Central once the app is back (12/5).
  - **Finding stalled work** (12/28): every 10 minutes the app compares the open pull requests with the conversations and tells Central what nobody moves. Finding it calls no agent; Central wakes once, only when something is found. It finds four things: a pull request still open more than an hour after its checks passed, an open pull request with no conversation (unchanged for an hour after its conversation was archived or deleted, or for three days when it was opened outside the app), a pull request whose conversation is open on another computer when neither has changed for a day, and a merge card that closed before it was answered.
    - A working conversation, one with a card to answer or that ended by asking the user, a pull request whose merge setting waits for the user's approval and one held by a deep review do not count as stalled. What waits for the user's answer shows in Your turn in Work status. A conversation on another computer does not show there, so it is told after a day even when it ended by asking.
    - Each one is told once, also after a restart or a fresh Central. A new push that stalls again is told again. A pull request whose reason Central already heard (high-risk, or a failed merge) is not told again. Pull requests with no conversation, or with one on another computer, are told only by the computer set as the server.
  - When Central ends the turn that read another conversation's request (`central_help`) without handing it over, closing it or answering, "Central read the request · Central · time · not handed over yet" stays once in the conversation that asked (12/23). The line that it was taken follows later. A turn of Central that fails or is stopped does not count as read. When the conversation that took the request is archived without Central closing it with a result (the user archives it), "The conversation that took the request was archived · the conversation · time" stays. These lines do not wake the conversation. The app leaves the "read" line from the end of the turn, so that it does not depend on what Central remembers. A request that Central handed over without `request` therefore also shows "not handed over yet".
- **Answering permissions**: Central answers non-critical permissions (routine checks) itself and leaves an "Automatic: …" line in its conversation. The command in that line is written as code, so it shows exactly as it is, and ends with … when it is cut at 120 characters (12/27). A permission wait in a feedback conversation Central did not open also wakes Central, and Central answers it by the same rule (11/23). Plan and mockup cards are the user's alone (11/30).
  - Critical ones (merging a pull request other than by squash, pushing straight to main, restarting the app, deleting or overwriting, sending outside (network or system programs, 11/30), git internals, confirming changes to research or concept notes, money or accounts) the app refuses and leaves to the user, and Central says so in one line, "지금 확인할 것: …".
- **Sending to any conversation** (12/26): when it is needed, Central sends a message to any conversation on this computer that is not archived (`chat_send`), also an app fix, feedback or project conversation it did not open. An idle or stopped conversation goes on with it. A main conversation you have not opened yet gets only that message; its basic check starts when you first open it (12/28 user decision). An archived conversation, a debate and a conversation on another computer are refused with the reason. Before, a message could not reach a conversation Central did not open, so the user had to carry the text by hand.
  - The receiving conversation shows it under "Relayed by Central". It is not the user's words or approval: it answers no permission, plan, mockup or question card, and does not approve the merge of a high-risk pull request.
  - The conversation does not become a sub-conversation. It is not in Central's status, and Central does not wake when its turn ends. Only when Central asked for a result does it answer once with `central_help`.
  - Until the user speaks, Central sends at most two automatic messages to one conversation.
- **Outside agents speaking to Central** (1/2): an outside agent of a company the user allowed gives Central a message with the tool `central_say` and reads the answer with `chat_read` ([Agent tools and connections](#/about/settings/agent-tools)).
  - The message shows as "Relayed by an agent outside the app" with the agent's name. It is not the user's words or approval and answers no card.
  - If Central is working, the app hands it over when that turn ends, and drops it if the user turns the connection or speaking off before that. The next message waits for Central's answer, and Central takes at most 20 an hour.
  - From that message until the user speaks to Central, Central's opening (`chat_open`) and sending (`chat_send`) become a **permission card**. It shows the receiver and the whole text, and Allow does exactly that, once.
  - Meanwhile Central's other changing tools and commands are blocked. Reading, the tools that only open a card, and writing Central's own work list (`work_note`) still work. The tool does not work when conversations run on another computer.
- **Crash** (11/20): when an agent process ends without the user stopping it (for example "Claude Code process exited with code 1"), Central wakes, for a sub-conversation or a conversation the user opened. The notice carries the conversation's name and address, the error with the end of stderr, the last instruction and last five tool calls, and how many times that conversation crashed and when the last time was. The history stays in the conversation record, so it survives a restart. A managed conversation shows "Crashed n times" at the top of Work status with the stopped ones, and goes back to working when it is instructed again. A conversation Central did not hand off shows in the conversation list, not in Work status (12/23).
- **Sub-conversation reports** (11/19): a sub-conversation Central opened ends each turn with a `## 보고` section: the conclusion, what changed, where (PR, files, feedback record), what is not checked, what is left and what got in its way (12/2, 불편했던 점: what blocked it in the app; with Agent proposals on it also sends that as a report). Central gets that report as it is, up to 2,000 characters, and tells the user in a few lines what each one did.
  - Ending idle without one, it gets one request from the app (11/30, outside Central's automatic count); still none, and its Work status row gets "No report".
  - Sub-conversations start knowing their work folder, the app server address and their account (11/30).
### Purpose
- Say things in one place without instructing and watching each conversation oneself, and have the work shared out to the right conversations, with progress and Your turn gathered in one place.
### Intent
- Central only reads, hands out and passes on; it does not edit files. Routine checks are Central's, and steps that cannot be undone are left to the user.
### Done when
- The user actually uses the central conversation in their research.
- The user sees work they told Central split into sub-conversations and running, in Work status.
- The user sees stalls, crashes and critical permissions come up in Your turn, and answers them.
### Out of scope
- Central writing code itself (11/24: writing outside temp folders is blocked so it hands code to sub-conversations).
- Central answering critical permissions for the user. The app refuses them and leaves them to the user.
### Stop when
- The user decides it is better to open each conversation themselves without Central.
### Keep
- Nothing but Central's own work list changes because of an outside agent's message without the user's permission.
- Central does not edit files. Writing outside temp folders, force push, reset --hard, deleting main and git that changes the app folder's work tree or branch are never unlocked by a permission card.
- Only the user answers critical permissions and plan and mockup cards.
- Until the user speaks, Central sends at most two automatic messages to one conversation.
- A message from Central does not make a conversation its sub-conversation, so that Central uses no more tokens.
- Wake-ups not yet sent survive a restart.
- There is one Central per Mac, and it never queues.
### Decisions
- **The central conversation opens sub-conversations and hands work to them, and feedback is always handled by feedback sub-conversations.** (2026-11-16)
  - Source: #443, #447
- **Central wakes by itself when a sub-conversation ends or CI fails, and answers non-critical permissions.** (2026-11-19)
  - Source: #452
- **Sub-conversations leave a report at the end of each turn (what changed, where, the decision, what is left), and Central passes it on.** (2026-11-19)
  - Source: #458
- **App fixes open by free memory instead of a fixed two (at least 1, at most 6).** (2026-11-19)
  - Source: #464
- **Central's Work status shows left, Your turn and stalled, and auto notices take one line.** (2026-11-20)
  - Source: #485
- **A crash reports the error, the work in progress and the history to Central and shows under Your turn in Work status.** (2026-11-20)
  - Source: #505
- **Pushing straight to main and pull request comments ask with a permission card.** (2026-11-20)
  - Source: #517
- **Central's read commands do not ask inside loops, find -exec or python reads.** (2026-11-20)
  - Source: #546
- **Central does not write files and hands work to sub-conversations.** (2026-11-24)
  - Why: Central had been writing app code through bypass permissions, asking for each command.
  - Source: #678
- **Central's row shows "n to decide · n stopped" next to its name.** (2026-11-24)
  - Source: #675
- **Feedback Central leaves in the user's words starts with their confirmation.** (2026-11-30)
  - Source: #839
- **A sub-conversation that ends without a report gets one request from the app, and "No report" if there is still none.** (2026-11-30)
  - Source: #873
- **git writes in Central's shell ask, and removing merged work copies and pulling main are checked and done by the app. git that changes the app folder is blocked.** (2026-12-01)
  - Source: #905, #893
- **Grep and Glob are turned on for every Claude conversation.** (2026-12-02)
  - Source: #992
- **Wake-ups not yet sent are kept in the central conversation's file.** (2026-12-05)
  - Why: they were lost on restart, so a mediation request that had been told "do not send this again" could vanish.
  - Source: #1055