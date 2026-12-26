---
id: flow
card: feature
tier: default
status: stopped
definition: ext/flow
title: { ko: 흐름, en: Flow }
goal:
  ko: 사용자는 예 · 아니오로 답할 질문 하나를 열고, 주장마다 다른 쪽이 판정한 시도를 근거로 쌓아, 근거가 선 주장을 승인해 답을 닫는다.
  en: The user opens one yes/no question, builds grounds for each claim from attempts judged by someone other than the worker, and closes the answer by approving the claims that hold.
summary:
  ko: 예 · 아니오로 답할 질문 하나 아래에 주장을 세우고, 주장마다 시도를 근거로 달아 판정합니다. 판정은 작업한 쪽이 아닌 쪽이 하고, 주장을 사실로 받아들이는 일은 흐름을 닫을 때 사용자만 합니다. 실제 연구에서 아직 쓰이지 않아 보류 중입니다.
  en: One yes/no question with claims under it, each claim judged on the attempts that back it. The side that did not do the work gives the verdict, and only the user accepts a claim as fact, when the user closes the flow. It is on hold because it has not been used in real research yet.
code:
  - apps/web/src/Problems.tsx
  - apps/web/src/Problem*.tsx
  - apps/web/src/problemNames.tsx
  - apps/web/src/plugins/flow/*
  - apps/server/src/plugins/flow/*
  - packages/core/src/plugins/flow/*
  - apps/server/src/problems.ts
  - apps/server/src/routes/problems.ts
  - apps/server/src/mcpProblems.ts
  - packages/core/src/problems.ts
  - packages/core/src/contract/problems.ts
  - apps/web/src/api/problems.ts
  - apps/server/src/problem*.ts
  - apps/web/src/problemLayout.ts
mcp: [problems, problem_brief, problem_read]
was: [project/flow]
---
<!-- ko -->
- **읽기만 합니다**(12/23): 새 질문은 「작업」에서 시작합니다. 화면에는 쓰는 단추가 없고, 서버는 흐름을 쓰는 요청을 거절하며, 에이전트 도구는 읽기 넷만 남았습니다. 흐름은 내 차례에 들지 않습니다. `workbench/problems/`의 파일은 그대로 둡니다. 앱 서버 없이 쓰던 명령 `pnpm agent:problem`도 껐습니다(12/26). 치면 대신 쓸 것을 한 줄로 알립니다.
- **보류 중**(11/27): 흐름은 실제 연구에서 아직 쓰이지 않아 연구 단계 기능으로 멈춰 두었습니다. 아래는 흐름을 쓰던 때의 규칙이고, 남은 흐름을 읽을 때의 뜻입니다. 켜고 끄는 것은 [흐름 확장](#/about/ext/flow)에 있습니다.
- 흐름 하나는 예 · 아니오로 답할 수 있는 질문 하나에서 시작하고, 그 아래에 판단할 수 있는 주장이 나무로 달리며, 주장마다 해 본 방법인 시도가 근거로 붙어 판정과 방향 결정까지 이어집니다(11/13). 흐름 하나가 폴더 하나(`workbench/problems/<흐름>/`), 주장 하나와 시도 하나가 각각 파일 하나입니다.
  - 긴 이름은 프로젝트 성격을 따라 「연구 흐름」 또는 「업무 흐름」입니다.
  - 점과 선으로 그리던 옛 흐름 차트와 그 판단 화면은 11/11에 없앴고, 차트의 모양만 11/12에 지금의 흐름을 그리는 보기로 되살렸습니다. 옛 점 파일(`workbench/flow/`)은 저장소에 그대로 있고 앱은 읽지 않습니다.
- 흐름은 차트와 목록 두 보기로 봅니다(11/12). 차트에서 점 하나가 주장 하나이고 선은 근거입니다(오른쪽 주장이 왼쪽 주장을 받칩니다). 색은 상태이고, 성립한 뒤 진술이나 파일이 바뀐 주장은 따로 표시됩니다. 옛 차트의 점 종류 기호와 반박 · 사용 선은 되살리지 않았습니다.
  - 형제 주장은 근거의 날(그 주장을 겨눈 시도 가운데 가장 이른 날) 순으로 놓여, 위에서 아래로 시간이 흐릅니다(11/14). 아직 해 보지 않은 후보도 보여, 앞으로 할 일이 어느 주장을 겨누는지 보입니다.
- 흐름은 진행 · 쓰는 중 · 제안 · 종료로 나뉩니다. 질문을 적으면 쓰는 중으로 생기고, 제안은 에이전트가 일하다 올린 질문이며 출처가 함께 보입니다.
- **흐름 열기**: 흐름은 메시지(답이 예일 때와 아니오일 때 논문에 쓸 한 문장씩)와 독자를 사용자가 써야 시작됩니다. 둘 중 한 문장이라도 쓸 수 없으면 아직 흐름을 열 때가 아닙니다.
  - 에이전트는 메시지와 독자를 쓰지 않고 가치 의견도 적지 않으며, 사용자가 판단할 사실만 더합니다: 문헌 대조(같은 일 · 가까운 일을 한 논문마다 사실 한 줄), 첫 시험(가장 싸게 방향이 틀렸음을 보일 시험), 채점(무엇으로 맞음을 가리나. 비우면 탐색). 칸마다 누가 쓰는지(사용자 · 에이전트)가 적혀 있습니다.
- **시도**: 주장(없으면 질문)을 겨눈 방법 하나입니다. 일하기 전에 후보를 먼저 늘어놓고(에이전트도 늘어놓음), 에이전트는 「다음」이 붙은 후보부터 시작합니다. 이름은 글자(A · B · C)이고, 상태는 후보 · 진행 · 판정 대기 · 성립 · 폐기입니다. 시도마다 제안 · 작업 · 판정 단계를 누가 언제 했는지와 결과 · 작업 내용 · 파일 · 실행 · 검사가 남습니다.
- **주장**(11/13): 판단할 수 있는 한 문장(진술)과 그 문장이 성립하는 범위(조건)입니다. 이름은 번호(1 · 2)입니다.
  - 주장은 두 길로 생깁니다: 먼저 세우거나, 시도의 보고에 진술을 적으면 그 진술이 새 주장이 되고 그 시도가 첫 근거가 됩니다.
  - 질문 바로 아래의 주장에는 어느 답을 받치는지(예 근거 · 아니오 근거 · 무관)를 함께 적고, 다른 주장 아래의 주장은 그 주장의 근거입니다.
  - 주장의 상태는 적지 않고 근거에서 계산됩니다. 겨눈 시도 하나가 성립하고 폐기하지 않은 아래 주장이 모두 성립하면 성립, 시도는 성립했는데 아래 주장이 남았으면 근거 대기, 판정을 기다리는 시도가 있으면 판정 대기, 시도가 모두 폐기되면 폐기입니다.
  - 성립한 시도가 없는 주장은 아래 주장이 모두 성립해도 성립이 되지 않습니다. 주장 없이 질문을 바로 겨눈 시도는 성립으로 판정하지 못합니다.
- **판정**은 작업한 쪽이 아닌 쪽이 합니다. 판정이 답하는 것은 하나입니다: 이 시도가 겨눈 주장이 이 시도의 근거(결과 · 파일 · 검사)에서 따라 나오는가. 흐름의 질문에 대한 답과, 그 주장을 사실로 받아들일지는 판정이 정하지 않습니다.
  - 판정에는 근거(다시 돌리거나 읽은 것과 나온 값)를 적고, 성립이면 교차 검증(다른 크기 · 다른 매개변수 · 독립 구현 · 극한), 폐기면 폐기 사유 한 줄과 다시 열 조건(선택)을 적습니다. 폐기 사유는 모여서 다음 시도가 같은 길을 되풀이하지 않게 합니다.
  - 11/11에 말을 정돈했습니다: 교훈 → 폐기 사유, 맞춘 조건 밖의 확인 → 교차 검증, 한 일 → 작업 내용, 올린 이 · 일한 이 → 제안 · 작업 단계.
- **실행과 검사**(11/11): 보고에는 실행(결과를 낸 명령과 그때의 커밋)과 검사(판정하는 쪽이 다시 돌리는 명령)가 있습니다. 검사 명령이 있는 시도는 에이전트가 다시 돌려 통과한 결과를 적어야 성립을 줄 수 있고, 실패면 성립이 되지 않습니다. 사용자는 미실행 · 통과 · 실패를 고릅니다.
  - 성립으로 판정하면 앱이 그때의 파일 지문을 남기고, 뒤에 그 파일이나 주장의 진술이 바뀌면 그 시도와 주장에 「판정 후 변경」이 붙습니다. 판정은 그대로 두고 알리기만 합니다.
- **근거 기준**(11/20, 프로젝트와 상관없이 같음): 근거는 세 가지 세기로 봅니다. 다시 돌림(명령을 돌려 같은 결과가 나옴: 실행 · 검사 명령), 다시 읽음(글을 따라가면 같은 결론: 노트 절 · 증명 · bib 키), 가리킴만(무엇이 있었는지만 알려 줌: PR 번호 · 커밋 · 작업 파일). 가리킴만인 근거는 그것만으로 성립을 주지 못합니다.
  - 시도 하나의 근거는 한 커밋에 닫고 커밋 메시지 끝에 `Attempt: <흐름>/<글자>` 한 줄을 붙입니다. 보고 커밋에 이 줄이 없으면 보고는 받되 실행 칸에 「꼬리말 없음」이 붙고 예외 기록에 경고로 남습니다(2주 동안 경고만, 그 뒤 예외 기록을 보고 다시 정함).
- **한도와 방향 보고**: 시작한 시도가 한도(처음 6)에 닿거나, 폐기가 셋 이어지거나, 후보도 진행 중인 시도도 남지 않으면 에이전트는 새 시도를 시작하지 못하고 방향 보고를 냅니다. 보고는 사실만, 사용자의 메시지에 맞춰 나눠 적습니다: 「예」를 받치는 결과 · 「아니오」를 받치는 결과 · 어느 쪽도 아닌 결과. 계속할지는 권하지 않습니다.
  - 사용자가 계속 · 좁히기 · 종료를 고르고(계속 · 좁히기는 새 한도와 함께), 종료한 흐름은 이유와 나무가 그대로 남습니다. 종료는 정상 결과입니다.
- **종료와 승인**(11/11 시험판, 11/13부터 주장에): 종료할 때 답을 예 · 아니오 · 답 없음 가운데 고릅니다. 예나 아니오를 고르면 사용자가 쓴 그 문장과, 그 답이 기대는 성립한 주장(그 쪽을 받치는 질문 바로 아래의 주장과 그 아래의 주장)이 근거로 모입니다.
  - 주장마다 승인 · 수정 · 기각을 고르고, 수정과 기각에는 사유를 적습니다. 모두 승인이어야 흐름이 그 답으로 닫히고, 승인한 주장에는 「승인」이 붙습니다.
  - 수정이면 그 주장의 성립한 시도가 「수정 요청」과 함께 진행으로 돌아가 다시 보고와 판정을 받고, 기각이면 그 주장이 폐기가 됩니다(시도의 판정은 그대로 남습니다). 기대는 주장이 없는 답으로는 닫지 못합니다.
- **올리기**(11/13): 흐름 파일(질문 · 주장 · 시도 · 예외)은 기록처럼 쓰고 30초쯤 뒤 이 컴퓨터가 GitHub에 저절로 올립니다(그 폴더만 커밋 · 푸시, 설정 › 동기화의 올리기가 자동일 때). 그래서 클라우드와 다른 컴퓨터의 에이전트도 방금 쓴 질문 · 주장 · 판정을 읽고, 에이전트가 올린 시도는 저절로 받기로 돌아옵니다. 올리기가 수동이면 흐름 파일은 앱이 올리지 않습니다.
- 에이전트는 흐름 하나를 이어받기 요약(질문 · 메시지 · 주장과 그 근거 · 폐기 사유 · 다음 후보 · 한도, 3KB 이하)으로 읽고 시작합니다. 그래서 새 대화도 지난 시도를 다시 읽지 않고 이어 갑니다. 형식은 `docs/repo-format.md` 16절, 에이전트 도구는 `docs/guides/agent-mcp.ko.md`에 있습니다.
### 목적
- 질문 하나에 대한 답을 한 번에 쓰지 않고, 판단할 수 있는 주장과 그 근거인 시도로 나누어 쌓습니다.
### 의도
- 판정은 작업한 쪽이 아닌 쪽이 원자료로 하고, 주장을 사실로 받아들이는 일은 사용자만 흐름을 닫을 때 합니다.
### 종결 조건
- 사용자는 흐름을 실제 연구에 쓴다.
- 사용자는 메시지와 독자를 써서 흐름을 열고, 다른 에이전트가 판정한 시도로 주장이 성립하는 것을 본다.
- 사용자는 성립한 주장을 승인해 흐름을 예나 아니오로 닫는다.
### 범위 밖
- 옛 흐름 차트의 점 종류 기호와 반박 · 사용 선. 선은 근거 한 가지입니다(11/12).
### 중단 조건
- 흐름이 실제 연구에서 쓰이지 않아 보류했습니다(11/27). 사용자가 다시 쓰기로 하기 전까지 멈춰 둡니다.
### 지킬 것
- 에이전트는 자기가 한 시도를 판정하지 못합니다.
- 에이전트는 메시지와 독자를 쓰지 않고 가치 의견을 적지 않습니다.
- 주장의 상태는 적지 않고 근거에서 계산합니다.
- 주장을 사실로 받아들이는 일은 흐름을 닫을 때 사용자만 합니다.
- 흐름 화면에는 주황을 쓰지 않습니다. 읽기만 해서 사용자가 답할 것이 없습니다(12/23).
- 앱은 명령을 돌리지 않습니다.
### 결정
- **옛 흐름을 없애고 「문제」를 「흐름」으로 한다: 연구 흐름 · 업무 흐름, 결정 대기는 내 차례에.** (2026-11-11)
  - 출처: #427
- **시도에 실행 · 검사 칸과 「판정 후 변경」 표시를 둔다.** (2026-11-11)
  - 출처: #428
- **시도 · 판정의 말과 모양을 정돈한다: 단계 띠, 짧은 칸 이름, 폐기 사유 · 교차 검증.** (2026-11-11)
  - 출처: #429
- **흐름 시험판 1: 시도마다 판단할 주장 하나, 흐름을 닫을 때 승인, 예외 기록.** (2026-11-12)
  - 출처: #430
- **흐름에 차트 보기를 되살린다.** (2026-11-12)
  - 출처: #431
- **흐름의 점을 주장으로 하고, 시도는 그 주장의 근거로 한다.** (2026-11-13)
  - 출처: #434
- **화면에서 쓴 흐름을 GitHub에 저절로 올린다.** (2026-11-13)
  - 까닭: 클라우드 에이전트가 읽게.
  - 출처: #435
- **흐름 근거의 공통 기준: 가리킴만인 근거로는 성립 불가, 커밋 꼬리말이 없으면 경고.** (2026-11-20)
  - 출처: #524
- **판정 대기 점의 색을 짙은 회색으로 적는다.** (2026-11-27)
  - 출처: #749
- **흐름은 실제 연구에서 아직 쓰이지 않아 보류한다.** (2026-11-27)
  - 출처: #779

<!-- en -->
- **Read-only** (12/23): new questions start in "Tasks". The screen has no buttons that write, the server refuses requests that write a flow, and agents keep only the four read tools. Flows are not part of Your turn. The files in `workbench/problems/` stay as they are. The command `pnpm agent:problem`, which wrote without the app server, is off too (12/26). Running it prints one line that says what to use instead.
- **On hold** (11/27): Flow has not been used in real research yet, so it is paused as a research-stage feature. What follows are the rules from when flows were written; they tell how to read the flows that remain. Turning it on and off is in the [Flow extension](#/about/ext/flow).
- One flow starts from one question with a yes or no answer; claims that can be judged hang under it as a tree, and each claim carries the attempts (methods tried) as its grounds, leading to verdicts and a decision on direction (11/13). One flow is one folder (`workbench/problems/<flow>/`); each claim and each attempt is one file.
  - The long name follows the kind of project: "Research flow" or "Workflow".
  - The older flow chart of dots and lines and its judgment screen were removed on 11/11; only the look of the chart came back on 11/12 as a view of the present flows. The old dot files (`workbench/flow/`) stay in the repository and the app does not read them.
- The user sees a flow in two views, chart and list (11/12). On the chart one dot is one claim and a line means grounds (the claim on the right supports the one on the left). Color is the state, and a claim whose statement or files changed after it held is marked. The old chart's symbols for kinds of dots and its refute and use lines did not come back.
  - Sibling claims are placed by the day of their grounds (the earliest day among the attempts aimed at them), so time runs from top to bottom (11/14). Candidates not tried yet show too, so the user sees which claim upcoming work aims at.
- Flows are Open, Draft, Proposed or Closed. Writing a question creates a draft; a proposal is a question an agent raised while working, shown with its source.
- **Opening a flow**: a flow starts only when the user writes its message (one sentence for the paper if the answer is yes, and one if it is no) and its reader. If the user cannot write either sentence, it is too early to open a flow.
  - Agents do not write the message or the reader and give no value opinions; they only add facts for the user to judge with: literature (one factual line per paper that did the same or close), first test (the cheapest check that would show the direction is wrong) and grading (how a result is judged right; empty means exploratory). Each field says who writes it (the user or an agent).
- **Attempts**: an attempt is one method aimed at a claim (or at the question when there is none). Candidates are listed before any work (agents list them too), and agents start from the one marked "Next". The name is a letter (A · B · C), and the states are Candidate, Working, To judge, Holds and Dropped. Each attempt keeps who did the Proposed, Work and Verdict steps and when, plus the result, work done, files, run and test.
- **Claim** (11/13): one sentence that can be judged true or false (the statement) and where that sentence holds (the condition). The name is a number (1 · 2).
  - A claim comes about in two ways: the user sets it up first, or an attempt's report carries a statement, which becomes a new claim with that attempt as its first ground.
  - A claim right under the question also says which answer it supports (For yes, For no, For neither); a claim under another claim is a ground of that claim.
  - A claim's state is not written down; it is computed from its grounds. It holds when one attempt aimed at it holds and every claim below it that was not dropped holds; it is awaiting grounds when an attempt holds but claims below are still open; To judge when an attempt waits for a verdict; Dropped when all its attempts were dropped.
  - A claim with no attempt that holds does not hold even when every claim below it does. An attempt aimed straight at the question, with no claim, cannot be judged to hold.
- The **verdict** comes from the side that did not do the work. A verdict answers one thing: does the claim this attempt aims at follow from this attempt's grounds (result, files, test). It does not answer the flow's question and does not decide whether the claim is accepted as fact.
  - A verdict records the basis (what was rerun or read, and what came out), and for holds a cross-check (another size, other parameters, an independent implementation, a limit); for dropped, one line on why it was dropped and an optional condition to reopen. Those lines gather so the next attempt does not repeat the same path.
  - The wording was tidied on 11/11: lesson → why dropped, check outside the fitted condition → cross-check, work done → work, and listed-by and worked-by → the Proposed and Work steps.
- **Run and test** (11/11): a report has the run (the command that produced the result and the commit at that time) and the test (a command the judging side reruns). When an attempt has a test command, an agent can give holds only with the result of rerunning it (passed), and a failed test cannot hold. The user picks not run, passed or failed.
  - At a holds verdict the app records fingerprints of the files; when one of them or the claim's statement changes later, the attempt and the claim get "Changed after verdict". The verdict stays; the app only tells the user.
- **Evidence rules** (11/20, the same in every project): evidence comes in three strengths. Rerun (run a command and get the same result: a run or test command), reread (follow the text to the same conclusion: a note section, a proof, a bib key) and pointer only (it only tells what existed: a PR number, a commit, a task file). Pointer-only evidence cannot make a holds on its own.
  - Close the evidence of one attempt in one commit and end the commit message with the line `Attempt: <flow>/<letter>`. When the report commit lacks it, the report is still taken, the Run row gets "No trailer" and a warning goes into the exceptions log (warnings only for two weeks, then decided again from that log).
- **Limit and direction report**: when started attempts reach the limit (6 at first), three in a row are dropped, or no candidate and no active attempt is left, agents cannot start another attempt and file a direction report. It holds facts only, sorted by the user's message: results that support "yes", results that support "no", and results that bear on neither. It does not recommend whether to continue.
  - The user chooses Continue, Narrow or Close (continue and narrow come with a new limit), and a closed flow keeps its reason and its tree. Closing is a normal outcome.
- **Closing and approval** (11/11 trial; on claims since 11/13): when the user closes, the user picks the answer: Yes, No or No answer. With Yes or No, the sentence the user wrote for that answer and the claims that hold and that the answer rests on (the claims right under the question that support that side, and the claims below them) gather as its grounds.
  - For each claim the user picks Approve, Send back or Reject; send back and reject need a reason. The flow closes with that answer only when every claim is approved, and approved claims get "Accepted".
  - Send back returns the claim's held attempts to working with "Sent back" and the user's reason, to be reported and judged again; reject drops the claim (the attempts keep their verdicts). An answer with no claims to rest on cannot close a flow.
- **Uploading** (11/13): flow files (question, claims, attempts, exceptions) are written like records and pushed to GitHub by this computer about 30 seconds later (only that folder is committed and pushed, when Settings › Sync has pushing on automatic). So agents in the cloud and on other computers read the question, claims and verdicts the user just wrote, and the attempts they push come back with the automatic pull. With pushing on manual, the app does not push flow files.
- An agent picks up one flow from its brief (question, message, claims and their grounds, why attempts were dropped, next candidate and limit, under 3KB), so a new conversation continues without rereading past attempts. The format is in `docs/repo-format.md` §16 and the agent tools in `docs/guides/agent-mcp.ko.md`.
### Purpose
- Build the answer to one question not in one go, but from claims the user can judge and attempts that ground them.
### Intent
- The side that did not do the work judges from the raw data, and only the user accepts a claim as fact, when the user closes the flow.
### Done when
- The user actually uses Flow in the user's research.
- The user opens a flow by writing its message and reader, and sees a claim hold on attempts another agent judged.
- The user approves the claims that hold and closes the flow with Yes or No.
### Out of scope
- The old chart's symbols for kinds of dots and its refute and use lines. A line means one thing, grounds (11/12).
### Stop when
- Flow was put on hold because it was not used in real research (11/27). It stays paused until the user decides to use it again.
### Keep
- An agent cannot judge its own attempt.
- Agents do not write the message or the reader and give no value opinions.
- A claim's state is not written down; it is computed from its grounds.
- Only the user accepts a claim as fact, when the user closes the flow.
- The flow screen does not use orange. It is read-only, so there is nothing for the user to answer (12/23).
- The app does not run commands.
### Decisions
- **Remove the old flow and rename "problem" to "flow": research flow or workflow, with flows waiting for a decision in Your turn.** (2026-11-11)
  - Source: #427
- **Attempts get run and test fields and a "Changed after verdict" mark.** (2026-11-11)
  - Source: #428
- **Tidy the words and look of attempts and verdicts: a step strip, short field names, why dropped and cross-check.** (2026-11-11)
  - Source: #429
- **Flow trial 1: one claim to judge per attempt, approval when the flow closes, an exceptions log.** (2026-11-12)
  - Source: #430
- **Bring back the chart view of flows.** (2026-11-12)
  - Source: #431
- **A dot of the flow is a claim, and attempts are the grounds of that claim.** (2026-11-13)
  - Source: #434
- **Flows written on the screen are pushed to GitHub on their own.** (2026-11-13)
  - Why: so cloud agents can read them.
  - Source: #435
- **Common evidence rules for flows: pointer-only evidence cannot hold, and a missing commit trailer is a warning.** (2026-11-20)
  - Source: #524
- **The dot of an attempt waiting for a verdict is written as dark gray.** (2026-11-27)
  - Source: #749
- **Flow is put on hold because it has not been used in real research yet.** (2026-11-27)
  - Source: #779
