---
area: 대화
goal: 2026-12-16-conversation-structure
summary: "앱 개발을 맡는 주 대화를 중앙과 나란히 두어, 중앙의 맥락에 앱 개발의 자세한 내용이 섞이지 않게 합니다."
---
# 148 앱 개발 주 대화

## 내가 읽을 것

- **변경.** 앱 개발을 맡는 주 대화를 하나 둔다. 이름은 앱 이름을 따라 「Emergence」다. 기능 논의, 명세와 문서 쓰기, 하위 대화 열기, PR 검토, 하위 대화의 간단한 허락을 맡는다. 코드는 하위 대화가 쓴다. 중앙은 앱 개발의 진행과 우선순위만 본다.
- **변경.** 앱 개발 하위 대화의 변화는 이 주 대화만 깨운다. 내가 확인할 것은 전처럼 중앙의 「내 차례」에도 모인다. 지금 열린 대화는 옮기지 않는다.
- **변경.** 급한 고장은 전처럼 중앙이 바로 연다. 피드백 대화는 이 주 대화가 연다. 앱 저장소가 없는 사용자에게는 보이지 않는다.
- **정할 것.** 없음. 근거로 고른 것은 아래 「에이전트가 고른 것」에 있다.
- **위험.** 주 대화가 허락에 대신 답하는 권한이 생긴다. 사용자만 답할 카드에 답하는 것은 서버가 거절하게 한다. 고위험 파일 아홉을 고치고 둘을 더하며, PR마다 독립 검토 뒤에 내가 합치기를 허락한다.
- **위험.** 주 대화가 고친 코드는 앱에 들어가지 못한다. 고치기 도구는 명세와 문서 밖의 파일을 거절하고, 올리기(`app_submit`)도 그런 파일이 있으면 막는다. 다만 셸 명령으로 자기 작업 사본의 코드를 고치는 것까지는 막지 않는다.
- **위험.** 잠긴 글 둘을 고친다: 목표 `.agents/goals/2026-12-16-conversation-structure.md`와 소개 `docs/about/agents/central-rules.md`. 새 문장은 맨 아래 「잠긴 글의 새 문장」에 있다.
- **확인할 것.** 「Emergence」에 작은 고치기 하나를 부탁한다. 하위 대화가 열리고, 시안이나 물음이 중앙의 「내 차례」에 보이는지 본다.

## 에이전트가 읽을 것

**목표.** 중앙의 맥락에 앱 개발의 자세한 내용이 섞이지 않게 한다.

**배경.** 중앙은 앱 전체를 관리하면서 앱 개발의 하위 대화도 모두 맡는다. 하위 대화의 보고와 허락이 프로젝트 일과 한 맥락에 쌓인다. 2026-12-26에 사용자가 앱 개발 주 대화를 두기로 했다. 이 명세는 2026-12-02 결정 「앱 개발 전담 에이전트는 따로 두지 않는다」를 바꾼다.

대화 체계의 정본은 [명세 111](111-chat-two-layers.md)이다. 이 글은 111과 다른 것만 적는다. 111의 「주 대화가 사용자 대신 답하지 않는다」는 앱 개발 주 대화에만 예외를 둔다. 프로젝트 주 대화는 그대로다.

**변경.**

- PR 1: 주 대화의 쓰기 제한
  - 앱 개발 주 대화가 고칠 수 있는 곳은 `.agents/specs/`, `.agents/notes/`, `.agents/todo.md`, `docs/about/`이다. 커밋하지 않는 `mockups/`에도 쓴다. 잠긴 글은 이 안에 있어도 전처럼 허락이 필요하다.
  - 첫째 겹: 허락 판정이 목록 밖의 파일을 고치는 도구를 거절하고, 하위 대화를 열라고 알린다.
  - 둘째 겹: `app_submit`이 브랜치 전체에서 바뀐 파일을 읽는다. 목록 밖의 파일이 있거나 목록을 읽지 못하면 올리지 않는다. 옮긴 파일은 옛 이름과 새 이름을 모두 본다. 커밋한 뒤 푸시 바로 앞에서 그 커밋을 한 번 더 보고, 본 커밋만 올린다. 앱이 스스로 적는 소개 이력의 조각은 이 PR 번호의 것(`apps/web/src/about/prs/<번호>.json`)만 막지 않는다.
  - 셸로 자기 작업 사본의 코드를 고칠 수는 있다. 그러나 밖으로 나가는 길은 `app_submit` 하나라 main에 닿지 않는다.
  - 목록은 새 파일 한 곳에 두고, 그 파일을 고위험 목록에 더한다. 이 PR만으로는 주 대화가 생기지 않는다.
- PR 2: 주 대화 만들기와 깨우기
  - 이름은 「Emergence」이고 컴퓨터마다 하나다. 중앙과 나란한 주 대화라 부모가 없다. 앱 개발 하위 대화의 부모는 이 대화다. 그래서 두 층 그대로다.
  - 대화 목록의 「주 대화」 묶음 맨 위에 보인다. 앱 저장소가 없으면 만들지도 보이지도 않고, 중앙은 지금과 같다.
  - 앱 개발 하위 대화의 끝남, 보고, 검사 결과, `central_help`는 이 주 대화를 깨운다. 중앙은 깨우지 않는다. 깨울 것의 장부를 두 대화가 따로 가진다.
  - `chat_open`, `chat_send`, `chat_list`, `chat_close`를 이 대화에도 준다. 서버가 부른 대화를 스스로 확인하고, 자기 하위 대화에만 쓰게 한다.
  - 중앙의 「내 차례」에 앱 개발 하위 대화의 사용자 차례를 화면으로만 보인다. 중앙 에이전트에게 주는 글에는 넣지 않는다. 「관리하는 대화」에는 「Emergence」 한 줄을 둔다.
  - 보관하지 않고 「새로 시작」만 둔다. 저절로 보관하기와 작업 폴더 치우기에서 뺀다.
- PR 3: 허락에 답하기와 중앙의 몫 나누기
  - 주 대화가 자기 하위 대화의 일반 허락에 `chat_answer`로 답한다. 크리티컬, 계획, 시안, 질문 카드와 고위험 PR의 합치기는 서버가 거절한다. 중앙과 같은 판정을 함께 쓴다.
  - 독립 검토를 주 대화가 부르고, 결과는 그 PR 대화의 부모를 깨운다.
  - 중앙이 급하지 않은 앱 고치기와 피드백 대화를 열려 하면 거절하고, 주 대화에 `chat_send`로 넘기라고 알린다.
  - 규칙 표(`centralRules.ts`)에 「앱 개발」 줄을 더하고, 두 주 대화의 안내를 그 표에서 만든다.

차례는 1 → 2 → 3이다. 쓰기 제한이 먼저 들어가 제한 없는 주 대화가 생기지 않는다. PR마다 시험과 소개(한국어 · 영어)를 함께 고친다.

**에이전트가 고른 것.**

- 급한 고장은 중앙이 연다. 주 대화가 막혀 있어도 고칠 수 있어야 하기 때문이다.
- 피드백 대화는 앱 개발 주 대화가 연다. 앱이 저절로 맡긴 피드백 대화도 이 주 대화를 깨운다.
- `central_help`는 하위 대화의 부모가 받는다. 프로젝트 대화가 알린 앱 버그는 중앙이 받아 주 대화에 넘긴다.
- 주 대화가 없을 때: 사용자가 목록에서 누르거나, 중앙이 말을 넘기거나, 하위 대화가 `central_help`를 부르면 앱이 연다. 「새로 시작」을 누르거나 지운 뒤에는 남은 하위 대화를 새 주 대화가 이어 맡는다. 중앙의 방식과 같다.
- 부모가 중앙인 지금의 하위 대화는 끝날 때까지 중앙이 맡는다.
- 주 대화는 동시에 돌리는 앱 고치기 대화의 수에 세지 않는다. 중앙과 같다.
- 사용자가 직접 연 앱 고치기 대화와 앱 문서에서 맡긴 명세는 전처럼 돈다.
- 화면은 있는 부품만 쓴다. 시안은 두 장이다(중앙의 작업 현황 · 「Emergence」 대화).

**고르지 않은 안.**

- 중앙이 앱 개발도 계속 맡기: 맥락이 섞이는 문제가 남는다.
- 앱 개발 주 대화를 중앙의 하위 대화로 두기: 세 층이 된다.
- 쓰기 제한을 안내 글로만 두기: 어겨도 막지 못한다.
- OS 격리의 쓰기 폴더를 좁히기: 시험과 꾸러미가 쓰는 폴더까지 갈라야 해 복잡하다. 밖으로 나가는 길을 막는 것으로 충분하다.

**완료 조건.**

- [x] C1. 앱 개발 주 대화가 목록 밖의 파일을 고치는 도구를 부르면 거절된다. 하위 대화는 전과 같다. (시험)
  - 근거: #1767 · `apps/server/src/appDevWrite.test.ts`
- [x] C2. 주 대화의 브랜치에 목록 밖의 파일이 있거나 바뀐 파일을 읽지 못하면 `app_submit`이 올리지 않는다. 옮긴 파일도 막는다. 명세와 소개만 바꾸면 올라간다. (시험)
  - 근거: #1767 · `apps/server/src/appDevWrite.test.ts`
- C3. 앱 저장소가 있으면 「Emergence」이 하나만 생긴다. 앱 저장소가 없으면 생기지 않고 목록에도 보이지 않으며, 중앙의 동작이 전과 같다. (시험)
- C4. 앱 개발 하위 대화가 끝나거나, 보고하거나, 검사가 끝나거나, `central_help`를 부르면 주 대화만 깨어난다. 부모가 중앙인 대화는 중앙만 깨운다. (시험)
- C5. 하위 대화는 대화를 열지 못한다. 주 대화는 자기 하위 대화가 아닌 대화에 답하거나 닫지 못한다. 요청에 다른 대화의 id를 실어도 같다. (시험)
- C6. 주 대화가 하위 대화의 일반 허락에 답할 수 있다. 크리티컬, 계획, 시안, 질문 카드와 고위험 PR의 합치기 카드에 답하면 거절된다. (시험)
- C7. 급하지 않은 앱 고치기와 피드백 대화를 중앙이 열면 거절되고 넘길 곳을 알린다. 급한 고장은 중앙이 연다. (시험)
- C8. 앱 개발 하위 대화의 사용자 차례가 중앙의 「내 차례」에 보이고, 중앙 에이전트에게 주는 글에는 없다. 「관리하는 대화」에는 「Emergence」 한 줄이 보인다. (시험 · 그림)
- C9. 「Emergence」은 저절로 보관되지 않고 작업 폴더도 치워지지 않는다. 「새로 시작」을 누르면 하위 대화가 새 주 대화로 이어진다. (시험)
- C10. 들어오기 전에 열린 대화의 부모가 바뀌지 않는다. (시험)
- C11. 규칙 표와 소개의 줄이 같고, 소개의 한국어와 영어가 맞는다. (시험)
- C12. 「Emergence」에 부탁한 일이 하위 대화로 열리고, 내가 확인할 것이 중앙에 모인다. (사용자 확인)
  - 해 보기: 「Emergence」에 작은 화면 고치기를 부탁하면 하위 대화가 열리고, 시안이 중앙의 「내 차례」에 보인다 · 화면 #/agent

**하지 않을 것.**

- 대화를 세 층으로 만들지 않는다.
- 고위험 PR을 스스로 합치지 않는다. 합치기의 관문을 바꾸지 않는다.
- 사용자만 답하는 카드에 대신 답하지 않는다.
- 지금 열린 대화를 옮기지 않는다.
- 프로젝트 주 대화의 권한을 넓히지 않는다.

**건드릴 영역.**

- 고위험: `apps/server/src/agentPolicy.ts`, `apps/server/src/highRisk.ts`, `apps/server/src/highRisk.test.ts`, `apps/server/src/agentChatsRun.ts`, `apps/server/src/agentFeedbackTick.ts`, `apps/server/src/agentCentralReview.ts`, `apps/server/src/appWorktreeTidy.ts`, `apps/server/src/agentTidy.ts`, `apps/server/src/appWorktree.ts`, `apps/server/src/appDevWrite.ts`, `apps/server/src/appDevWrite.test.ts`
- 위의 마지막 둘은 쓰기 목록을 두는 새 파일과 그 시험이다. `appWorktree.ts`는 푸시 바로 앞에서 커밋을 다시 검사하는 자리만 고친다.
- 서버: `apps/server/src/agentMainChat.ts`, `apps/server/src/agentTalk.ts`, `apps/server/src/agentCentral.ts`, `apps/server/src/agentCentralBase.ts`, `apps/server/src/agentCentralOpen.ts`, `apps/server/src/agentChatsAppPr.ts`, `apps/server/src/agentBoard.ts`, `apps/server/src/agentPrompts.ts`, `apps/server/src/centralRules.ts`, `apps/server/src/centralBrief.ts`, `apps/server/src/centralHelp.ts`, `apps/server/src/mcpChats.ts`, `apps/server/src/routes/agentCentral.ts`
- 화면: `packages/core/src/contract/agentBoard.ts`, `apps/web/src/centralBoard.ts`, `apps/web/src/AgentChatList.tsx`, `apps/web/src/CentralChat.tsx`, `apps/web/src/AgentSide.tsx`
- 소개: `docs/about/agents/`의 해당 절과 `docs/about/building/pull-requests.md`
- 잠긴 글: `.agents/goals/2026-12-16-conversation-structure.md`, `docs/about/agents/central-rules.md`

**겹침.** 열린 PR #1679 · #1743 · #1747이 `mcpChats.ts`를, #1754가 `agentMainChat.ts`를 바꾼다. 명세 145는 `agentFeedbackTick.ts`를, 명세 147은 그 파일과 `agentChatsAppPr.ts` · `mcpChats.ts`를 고칠 예정이다. 시작하기 전에 #1726까지 다시 보고, 나중에 합치는 쪽이 main을 받아 맞춘다.

**확인하지 못한 것.**

- 하루에 이 주 대화가 얼마나 깨어나고 토큰을 얼마나 쓰는지 재지 않았다.
- 깨우기의 장부를 둘로 나눌 때 `agentCentral.ts`를 나눠야 하는지는 고쳐 봐야 안다.
- 2026-12-02 결정 「앱 개발 전담 에이전트는 따로 두지 않는다」는 저장소의 결정 기록에서 찾지 못했다. 의도 장부에 있으면 중앙이 「바꾸기」로 맞춘다.

**이어받을 때.** PR 1(#1767)은 쓰기 제한만 만들었다. 주 대화는 아직 생기지 않는다. PR 2와 PR 3은 시작하지 않았다(2026-12-26).

- 시작하기 전
  - #1767이 합쳐진 main에서 새 브랜치로 시작한다. 위의 「겹침」에 적은 PR이 합쳐졌는지 다시 본다.
  - PR 2와 PR 3은 고위험 파일을 고친다. PR마다 독립 검토를 받고 사용자가 합치기를 허락한다.
  - 「건드릴 영역」에 없는 고위험 파일을 고쳐야 하면 먼저 사용자에게 묻는다. `appWorktree.ts`는 푸시 앞 재검사 자리만 허락받았다.
- PR 1이 만든 것
  - 앱 개발 주 대화는 `rid`가 `APP_RID`이고 `main`이 참인 대화다. `appDevWrite.ts`의 `isAppMain`이 가린다. PR 2가 이 두 값으로 대화를 만들면 쓰기 제한이 바로 걸린다.
  - 올리기 검사는 앱 저장소에서 읽은 main의 커밋(`mainBase`)과 견준다. `AppWork`의 `sync`는 main을 병합하므로 쓰지 않는다. 예제 모드처럼 앱 저장소를 모르는 곳에서 주 대화가 올리면 409로 거절된다.
- PR 2에서 고칠 자리
  - 만들기: `agentMainChat.ts`의 `setMain`과 `ensureMain`이 앱 대화를 거절한다.
  - 말하기: `agentTalk.ts`의 `talker`가 앱 대화의 `chat_message`를 403으로 막는다.
  - 깨우기: `agentCentral.ts`의 장부는 중앙 하나를 전제로 한다. 부모가 앱 개발 주 대화인 하위 대화의 장부를 따로 둔다.
  - 부모: `agentCentralOpen.ts`와 `agentFeedbackTick.ts`가 앱 대화를 만들며 부모를 정한다.
  - 도구: `mcpChats.ts`에서 부른 대화를 서버가 확인하게 한다.
  - 안내: `agentPrompts.ts`의 「The central conversation opened this one」은 부모가 중앙일 때만 맞다. 세 곳에 있다.
  - 치우기: `agentFeedbackTick.ts`의 `closeDone`, `agentTidy.ts`, `appWorktreeTidy.ts`에서 이 대화를 뺀다.
  - 화면: `agentBoard.ts`와 `centralBoard.ts`에 「Emergence」 한 줄을 둔다. 쉬는 주 대화를 멈춘 일로 세지 않는다.
  - 확인할 조건은 C3, C4, C5, C8, C9, C10이다.
- PR 3에서 고칠 자리
  - 허락: `agentCentral.ts`에 있는 `chat_answer`의 판정을 중앙과 함께 쓴다. 도구는 `mcpChats.ts`에 있다.
  - 검토: `agentCentralReview.ts`의 독립 검토를 주 대화도 부르게 한다.
  - 몫 나누기: `agentCentralOpen.ts`에서 급하지 않은 앱 고치기와 피드백 대화를 거절한다. 규칙 표는 `centralRules.ts`다.
  - 잠긴 글 둘은 여기서 고친다. 새 문장이 PR 3의 동작까지 말하기 때문이다. PR 설명에 `허락:` 줄을 적는다.
  - 확인할 조건은 C6, C7, C11이다. C12는 합친 뒤 사용자가 확인한다.
- 줄 한도: `agentPolicy.ts`, `agentChatsRun.ts`, `appWorktree.ts`는 구조 래칫의 600줄에 거의 닿았다. 새 판정은 다른 파일에 두고 부르기만 한다.

**다시 볼 때.** 한 달 뒤나, 중앙이 앱 개발의 자세한 내용을 다시 읽게 될 때. 중앙의 맥락이 실제로 줄었는지 본다.

## 잠긴 글의 새 문장

`.agents/goals/2026-12-16-conversation-structure.md`

- 첫 줄 「중앙 대화는 앱 전체를 관리한다. …」의 끝에 더한다.

> 앱 개발은 「Emergence」 주 대화가 맡고, 중앙은 그 진행과 우선순위만 본다(12/26 사용자).

- 「하지 않을 것」의 「주 대화가 다른 대화를 열거나 대신 답하지 않는다.」를 바꾼다.

> 프로젝트 주 대화는 대신 답하지 않는다. 앱 개발 주 대화만 자기 하위 대화의 일반 허락에 답한다. 사용자만 답하는 카드에는 어느 대화도 대신 답하지 않는다.

「다른 대화를 열지 않는다」는 뺀다. 명세 111이 프로젝트 주 대화의 열기를 이미 허락했다.

`docs/about/agents/central-rules.md`

- 「중앙의 표」의 「새 대화 열기」 줄 아래에 한 줄을 더한다.

> 앱 개발 → 「Emergence」 주 대화가 맡습니다(12/26). 중앙은 급하지 않은 앱 고치기와 피드백 대화를 열지 않고 사용자의 말을 그대로 넘깁니다. 급한 고장만 중앙이 바로 엽니다. 앱 개발 주 대화는 자기 하위 대화의 일반 허락에 답하고, 크리티컬 · 계획 · 시안 · 질문 카드와 고위험 PR의 합치기는 사용자에게 남깁니다. 명세와 문서만 고치고 코드는 하위 대화가 씁니다. 앱 저장소가 없으면 이 대화가 없고 중앙이 전처럼 맡습니다.

> App development → the main conversation "Emergence" (12/26). Central does not open app fixes that are not urgent, or feedback conversations: it passes on the user's words as they are. Central opens only urgent breakage itself. Emergence answers the ordinary permissions of its own sub-conversations, and leaves critical ones, plans, mockups, question cards and the merge of a high-risk pull request to the user. It edits only specs and documents; its sub-conversations write the code. Without an app repository this conversation does not exist and Central does the work as before.

- 요약(`summary`)의 표 줄 이름에 「앱 개발」을 더하고, 「결정」에 이 결정을 한 줄로 더한다.

> **(사용자 결정) 앱 개발 주 대화를 중앙과 나란히 둔다. 중앙의 맥락에 앱 개발의 자세한 내용이 섞였기 때문이다.** (2026-12-26)

> **(the user's decision) An App development main conversation stands beside Central, because the details of app development were mixing into Central's context.** (2026-12-26)

**승인.**

- 2026-12-26, 사용자: 질문 카드에서 「고치기」를 골랐다. 푸시 전 재검사를 `apps/server/src/appWorktree.ts`에 넣고 「건드릴 영역」에 그 파일을 더하는 것의 허락이다. 「내가 읽을 것」의 고위험 파일 수는 이에 맞춰 에이전트가 여덟에서 아홉으로 고쳤다. 나머지는 아래 승인 그대로다. 글 `796a26892b10cff5d1ec31298c7989ac1d2212b6` · 칸 `f88b8d13770d036a3790ecfc5ca903fe32298a4094a5364d6122a265b422f69f`
- 2026-12-26, 사용자: 시안 카드의 「명세와 시안대로 진행」을 눌렀다. 이름은 사용자의 말 「앱개발말고, emergence로 두자. 앱 이름이니깐」을 따랐다. 카드에 고위험 파일과 잠긴 글 둘의 허락이 든다고 적었고, 합치기는 PR마다 따로 묻는다. 글 `b39000ccb65bc1911c554dced8bb904a13ca351e` · 칸 `b6f96372b292ff87c10f0b579478bd573dc324a3e458d402d0e11ba617fbe63e`

견줌: 2026-12-26 · 0cf2e9feda20740d22347595ec64e9a87e46f06e · 글 `082bff5d1285af` · 빠짐 — 「내가 읽을 것」은 주 대화의 코드 고치기를 서버가 거절한다고 하지만, 자세한 글은 셸로 작업 사본의 코드를 고칠 수 있고 올리기만 막는다고 합니다.

고침: 2026-12-26 · PR을 나누는 법 · 이 명세의 글과 PR 1을 한 PR(#1767)로 올린다 · 대화 하나는 열린 PR을 하나만 가지고, 글만 먼저 합치면 사용자가 한 번 더 허락해야 한다.
고침: 2026-12-27 · 푸시 앞 재검사가 `apps/server/src/appWorktreeRewind.ts`의 `pushWork`에 「올릴 커밋」 인자 하나를 더한다 · #1777이 첫 푸시를 그 함수로 옮겼다. 「건드릴 영역」에 없는 고위험 파일이라 질문 카드로 물었고, 사용자가 「고치기」를 골랐다. 승인한 칸은 그대로 두었다.
