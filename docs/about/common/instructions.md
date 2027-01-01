---
id: instructions
card: feature
tier: core
status: active
definition: layout/common
component: 기록
title: { ko: 작업, en: Tasks }
goal:
  ko: 사용자는 끝이 분명한 일을 완료 조건과 함께 에이전트에게 맡기고, 에이전트가 채운 보고서를 읽고 승인하거나 의견을 보낸다.
  en: The user hands an agent work with a clear end together with a done condition, and reads the report the agent filled in and approves it or sends a comment.
summary:
  ko: 작업(옛 이름 「맡긴 일」 · 「완료 조건이 있는 지시」)은 파일 하나가 보고서입니다. 에이전트가 앱 밖에서 일하며 「지금」 줄을 덮어쓰고, 사용자는 작업 목록에서 작업을 열어 승인 · 의견 보내기 · 멈춤 · 폐기를 고릅니다.
  en: A task (formerly a "delegated task" or an "instruction with a done condition") is one file, and that file is its report. The agent works outside the app and overwrites the "Now" line, and the user opens it from the list of tasks and chooses approve, send comment, blocked or drop.
code:
  - apps/web/src/canon.tsx
  - apps/web/src/MoveNotes.tsx
  - apps/web/src/AgentCanonCard.tsx
  - apps/server/src/canon.ts
  - apps/server/src/agentCanonCard.ts
  - apps/server/src/routes/canon.ts
  - packages/core/src/contract/canon.ts
  - apps/web/src/TaskNotes.tsx
  - apps/web/src/taskPlan.ts
  - packages/core/src/note-task.ts
  - apps/web/src/TaskListPage.tsx
  - apps/web/src/taskList.ts
  - apps/web/src/WorkTasks.tsx
  - apps/web/src/TaskReport.tsx
  - apps/web/src/TaskDoc.tsx
  - apps/web/src/TaskClaim.tsx
  - apps/web/src/ClaimToNote.tsx
  - apps/server/src/claimToNote.ts
  - apps/server/src/routes/claimNotes.ts
  - packages/core/src/claim-link.ts
  - packages/core/src/contract/claimNotes.ts
  - apps/web/src/TaskStart.tsx
  - apps/web/src/taskStartText.ts
  - apps/web/src/TaskRunTable.tsx
  - apps/web/src/RunCheck.tsx
  - apps/web/src/ProofReview.tsx
  - apps/server/src/runCheck.ts
  - apps/server/src/proofReview.ts
  - apps/server/src/agentAsked.ts
  - apps/server/src/agentAskedTools.ts
  - packages/core/src/run-check.ts
  - packages/core/src/proof-review.ts
  - apps/web/src/TaskOldDoc.tsx
  - apps/web/src/TaskConvert.tsx
  - apps/server/src/taskConvert.ts
  - apps/web/src/TaskDocInfo.tsx
  - apps/web/src/taskFacts.ts
  - apps/web/src/taskDocData.ts
  - apps/web/src/taskSide.tsx
  - apps/web/src/taskHolder.ts
  - apps/web/src/TaskInfo.tsx
  - apps/web/src/taskView.ts
  - apps/server/src/tasks.ts
  - apps/server/src/taskNew2.ts
  - apps/server/src/taskStart.ts
  - packages/core/src/record-task.ts
  - apps/server/src/taskValidation.ts
  - apps/server/src/taskVerdict.ts
  - apps/server/src/taskMarks.ts
  - apps/server/src/filePrint.ts
  - apps/server/src/taskOpinions.ts
  - apps/server/src/taskHolder.ts
  - apps/server/src/routes/tasks.ts
  - apps/server/src/mcpTasks.ts
  - apps/server/src/taskAttempts.ts
  - apps/web/src/api/tasks.ts
  - apps/web/src/TurnConfirmTasks.tsx
  - apps/web/src/TurnGroup.tsx
  - packages/core/src/task-turn.ts
  - apps/web/src/taskAnswerNotes.ts
  - apps/server/src/agentTaskCard.ts
  - apps/server/src/routes/agentTaskCard.ts
  - packages/core/src/contract/taskCard.ts
  - packages/core/src/task-ref.ts
  - apps/web/src/AgentTaskCard.tsx
  - apps/web/src/AgentTaskEdit.tsx
  - apps/web/src/taskCardFields.ts
mcp: [task_list, task_read, task_add, task_propose, canon_propose, task_report, task_run_add, task_attempt_start, task_attempt_end, task_checkpoint]
figure: TaskFlowFigure
was: [project/instructions]
---
<!-- ko -->
- 작업은 완료 조건과 보고서가 있는 `workbench/tasks/` 파일입니다. 「지시」는 기록 종류와 대화에 보낸 말만 가리킵니다. 이름만 바꾸었고, 옮기거나 바꾼 자료는 없습니다.
- 예전 작업 파일은 그 자리(`workbench/tasks/*.md`)에서 그대로 읽고, 새 작업도 같은 파일 형식으로 만듭니다. 에이전트 도구(`pnpm agent:*`, MCP `task_list` · `task_read` · `task_report` 등)는 그대로 씁니다.
- 옛 형식으로 만드는 저장소에서는 작업 목록의 「＋ 작업 추가」가 여는 「맡기기」 창에서 제목 · 주제 · 맡을 에이전트(Claude Code · Codex) · 작업 내용 · 완료 조건(에이전트가 먼저 제안 / 직접 적기) · 참고 자료 · 하지 않을 것을 적습니다.
- 작업 하나가 `workbench/tasks/<날짜>-<이름>.md` 파일 하나이고, 그 파일이 보고서입니다. 이름은 제목의 영문 낱말이고, 영문이 없는 한국어 제목이면 `task-<짧은 해시>`라 겹치지 않습니다. 에이전트의 `task_add`는 영어 이름 `slug`도 받습니다.
- 에이전트가 작업을 만들거나 읽거나 보고하면 도구의 답에 그 작업의 앱 주소가 함께 옵니다. 에이전트는 그 주소를 사용자에게 링크로 건넵니다.
- 옛 형식 작업의 실행은 앱 밖(맥의 Claude Code · Codex)이고, 「에이전트에게 줄 말 복사」로 넘깁니다.
- 작업의 상태는 진행 · 완료 조건 승인 대기 · 판정 대기 · 멈춤 · 해결 · 폐기입니다.
- 판단할 작업의 보고서에는 「의견 보내기」 · 「승인」이 있고, ⋯ 안에 「고쳐서 승인」(완료 조건 제안) · 「멈춤으로 두기」 · 「폐기」가 있습니다. 의견 보내기는 고칠 것 한 줄을 받고, 작업 파일에는 전처럼 돌려보냄으로 적힙니다. 목록에서는 판단하지 않습니다.
- 작업 목록: 왼쪽 목차의 「작업」이 작업 파일을 모두 보입니다. 보기는 카드(처음)와 표이고, 카드에는 문서 본문의 앞부분이 보입니다. 목록의 항목을 누르면 보고서가 열립니다. 상태는 상태 글 앞의 점 하나와 줄이지 않은 글로 보입니다.
- 작업 목록의 차례는 내 차례(재확인 필요 → 판정 대기 → 의견 전달 못 함 → 완료 조건 확인 대기) → 에이전트 차례 → 멈춘 것 → 접힌 「해결 · 닫음 n」 → 읽지 못하는 파일입니다. 같은 상태 안에서는 최근 고친 것이 먼저입니다. 정렬을 바꿔도 「해결 · 닫음」과 읽지 못하는 파일의 자리는 그대로입니다.
- 작업 목록의 「내 차례 n」은 작업 단위로 셉니다. 작업마다 상태 글에 주장 수를 붙입니다(예: 「재확인 필요 1 · 판정 대기 2」). 「보기」에서 내 차례 · 상태 하나 · 주제 하나를 고릅니다.
- 작업을 열었다 목록으로 돌아오면 보기 · 고른 것 · 정렬 · 접기 · 스크롤이 그대로입니다. 앱을 새로 열면 처음 모양입니다.
- 기계 검증에서 블록을 맡겨 생긴 주장은 첫 보고가 올 때까지 「첫 보고 대기」이고, 내 차례로 세지 않습니다.
- 담당 대화가 일하는 중이거나 오류로 멈추면 카드에 작은 표시가 보입니다. 이 표시는 내 차례 수에 넣지 않습니다. 형식 2가 아닌 작업에는 「옛 형식」 태그가 있습니다.
- 작업 목록은 파일만 읽어 상태를 계산합니다. 근거가 바뀌었는지는 작업을 열 때 견주므로, 목록에는 「재확인 필요」가 아직 보이지 않습니다.
- 판단 기록에는 「의견 보냄 · 말」로 보입니다. 폰의 내 차례 · 프로젝트 화면은 아직 옛 판단 카드입니다.
- 「지금」 줄: 맡은 에이전트가 일하는 도중 고비마다(가설을 확인하거나 반증했을 때, 막혔을 때, 다음 단계로 넘어갈 때) 덮어쓰는 한 줄입니다. 대화를 열지 않아도 어디까지 왔는지 압니다. 결과를 보고하면 이 줄은 지워집니다.
- 작업 목록의 카드나 줄을 누르면 보고서가 탭으로 열립니다. 보고서 본문 맨 위에는 판단에 쓰는 세 줄만 있습니다: 맡길 때 적은 작업 내용 · 완료 조건 · 검증. 보고서는 결론 · 확인 요청 · 미확인 · 남은 일 · 근거입니다.
- 보고서의 정보 패널은 「기본정보」(종류 작업 · 파일 · 고친 때: 작업 파일의 마지막 커밋의 날짜와 누가, 커밋하지 않은 고침이 있으면 「올리기 전 고침 있음」)와 「보고서」(프로젝트 · 주제 · 맡긴 날 · 결과 · 이어받은 일)입니다. 빈 칸은 숨깁니다.
- 보고서 본문(결론 · 근거)에서 글을 고르면 노트와 같은 고른 글 메뉴(하이라이트 · 코멘트)가 뜨고, 기록은 그 작업에 남습니다(기록 › 그 밖).
- 남은 일을 승인하면 그대로 새 일이 됩니다.
- 작업은 한 번에 끝나는 일(정리 · 옮기기 · 고치기처럼 끝이 분명한 일)을 맡기는 자리입니다. 질문에 답을 찾아 가는 일은 형식 2 작업에서 주장과 근거로 합니다. 옛 「흐름」은 읽기만 합니다(12/23).
- 읽기 전용 작업: 작업 파일이 이 앱이 모르는 형식(`format` 칸이 있고 `1` · `2`가 아님)이거나 머리말에 오류가 있으면(깨진 YAML, 모르는 상태 값 등), 그 작업은 목록에 「읽기 전용」 태그로 남습니다. 카드와 보고서는 주의 글과 오류 위치(파일 · 줄 · 이유)만 보이고 판단 · 답 · 남은 일 단추가 없습니다. 앱은 그 파일의 내용을 풀지 않고, 서버는 그 파일의 모든 쓰기(판단 · 답 · 남은 일 · 보고 · 「지금」 줄)를 거절합니다. 앱은 그 파일을 고쳐 주지 않습니다.
- 형식 2 작업(`format: 2`): 서버는 형식 2 작업 파일을 읽고 씁니다. 다섯 절(1 목표 · 완료 조건 · 계획, 2 결론, 3 과정, 4 미확인 · 남은 일, 5 사용자 의견)과 머리말의 주장(`claims`) · 남은 일(`next`)을 풀고, 상태는 파일에 저장하지 않고 읽을 때마다 계산합니다(닫음 · 재확인 필요 · 판정 대기 · 의견 전달 못 함 · 완료 조건 확인 대기 · 에이전트 차례 · 멈춘 주장 있음 · 해결). 새 작업을 형식 2로 만드는 것은 저장소마다 켭니다: `workbench/research.yaml`에 `task-format: 2`가 있을 때만입니다. 앱이 새로 만드는 프로젝트는 처음부터 켜져 있습니다(12/25 사용자 결정). 있는 프로젝트의 파일은 앱이 바꾸지 않고, 두 컴퓨터의 앱이 모두 형식 2를 읽는 판이 된 뒤에 사용자가 켭니다. 켜지 않은 저장소는 지금처럼 옛 형식으로 만듭니다.
- 형식 2 작업의 보고: 에이전트는 MCP `task_report`로 2–4절과 주장 · 남은 일 · 작업물을 보냅니다. 보낸 칸만 바뀌고, 보낸 절은 그 절의 글을 통째로 바꿉니다. 주장 번호(C-01 …)는 서버가 매깁니다. 1절은 사용자가 승인하기 전까지 몇 번이고 다시 제안할 수 있고, 승인한 뒤에는 쓰지 못합니다. 보고가 사용자가 쓴 문단을 바꾸거나 빼면 그 문단은 그대로 두고 제안으로 남깁니다(12/29, 명세 156). 5절 · 판정 · 닫음은 에이전트가 쓰지 못합니다. 사용자가 「의견 보내기」로 돌려보낸 주장을 에이전트가 고치면 그 판정은 이력으로 내려가고 다시 판정 대기가 됩니다. 에이전트가 아직 읽지 않은 의견이 있는 주장을 고치려 하면 서버는 저장하지 않고 의견을 건넵니다. 에이전트가 읽고 다시 보내면 받으므로, 전달하지 못한 의견이 사라지지 않습니다. 다른 판정을 받은 주장은 고쳐도 판정이 남습니다. 사용자가 1절 · 5절이나 판정을 고친 직후의 보고는 거절하지 않고, 그사이 바뀐 것을 에이전트에게 알립니다. 사용자가 닫은 작업의 보고는 거절합니다. 앱 안 연구 대화에는 대화마다 작업이 하나이고, 첫 보고가 그 작업을 만듭니다. 문헌 근거에는 확인 수준(원문 확인 · 초록만)을 적습니다.
- 실행 기록: 에이전트는 계산 · 형식 검증 · 빌드를 돌릴 때마다 MCP `task_run_add`로 작업 옆 파일 `workbench/tasks/<id>.runs.jsonl`에 한 줄을 덧붙입니다. 있는 줄은 고치거나 지우지 않고, 틀린 실행은 고친 실행이 가리킵니다. 에이전트는 실행의 종류(계산 · 형식 검증 · 빌드)를 적고, 주장을 시험한 계산이면 수치 · 기호 결과와 근거의 세기를 함께 적습니다. 서버가 실행 번호(R1 …) · 시각 · 대화 · 그 대화의 모델(앱이 알 때) · 커밋 · 커밋 안 한 코드로 돌렸는지 · 환경 · 만든 파일의 해시를 채웁니다. 같은 요청을 두 번 보내도 한 줄만 남습니다. 닫은 작업에도 덧붙일 수 있습니다. 다른 실행을 다시 돌린 검산에서 일치 · 불일치는 쓴 기준이 있어야 하고, 기준 없이 돌린 검산은 「기준 없음」과 본 차이로 적습니다.
- 시도 기록: 에이전트는 무엇을 해 보기 전에 MCP `task_attempt_start`로 이유 · 예상 · 방법 · 근거로 쓴 앞 시도를, 끝난 뒤 `task_attempt_end`로 결과를 적습니다. 둘은 작업 옆 파일 `workbench/tasks/<id>.attempts.jsonl`에 한 줄씩 덧붙습니다. 이유와 예상은 뒤에 고치지 못합니다. 사용자는 이름 · 방법 · 바꾼 것 · 근거를 고칠 수 있고, 처음 적은 줄은 남습니다(고치는 화면은 아직 없습니다). 닫은 작업에는 덧붙이지 않습니다.
  - 독립 검산: 사용자가 주장의 계산 근거 줄, 실행 표, 부록 머리의 메뉴에서 엽니다. 새 대화는 주장 · 명령 · 커밋 · 입력 · 견줄 값을 받고, 원래 대화 · 작성자 · 판정 · 앞선 검산 · 3절은 받지 않습니다. 앱이 그 커밋의 코드를 임시 폴더에 꺼내므로 프로젝트 파일은 그대로입니다. 비교 기준은 사용자가 창에서 정하고, 비우면 차이만 보고합니다. 검산 대화는 그 검산의 결과만 적을 수 있고, 보고를 마치면 저절로 보관됩니다.
  - 증명 검토: 같은 메뉴에서 열고, 주장 하나와 3절의 제목 하나를 고릅니다. 새 대화는 주장 · 조건 · 고른 글 · 1절의 정의와 가정만 받아 반론을 찾습니다. 결과는 「반론 있음」 · 「반론 못 찾음」 · 「판단 불가」입니다. 「반론 못 찾음」은 증명됨이 아니라서 확인 표시를 달지 않습니다. 반론이 있으면 승인한 주장이 「재확인 필요」가 됩니다. 주장이나 글이 바뀌면 「옛 글을 검토함」으로 보이고 재확인 사유로 세지 않습니다.
  - 검산이 불일치하면 승인한 주장은 「재확인 필요」가 되고, 사용자가 다시 판정하거나 그 검산을 정정할 때까지 「노트에 반영」이 막힙니다. 뒤에 온 일치는 불일치를 지우지 않습니다. 커밋이 없는 실행, 커밋하지 않은 코드로 돌린 실행, 이 컴퓨터에 커밋이 없는 실행은 검산할 수 없고 단추가 까닭을 보입니다. 앱은 임시 폴더의 사본을 지우지 않습니다. 검산 대화가 작업 파일을 스스로 열어 보는 것은 막지 못합니다.
- 형식 2 작업의 판정: 주장의 판정, 절과 주장의 문장 고치기, 제목 고치기, 완료 조건 확인과 그 취소, 닫기와 다시 열기는 사용자만 합니다. 서버는 에이전트의 같은 요청을 거절합니다. 서버는 판정할 때마다 주장과 근거의 글 · 문헌의 확인 수준, 그리고 근거가 가리키는 것(실행 기록 · 파일 · 문헌 · 기록)의 지문(SHA-256)을 적습니다. 사용자가 작업을 열면 서버가 승인한 주장을 그 지문과 견줍니다. 근거가 바뀌었으면 「재확인 필요」가 되고, 이 기기에서 견줄 수 없으면(git 밖 파일이 없음 · 읽을 수 없음 · 파일이 300개를 넘는 폴더 · 판정 때 그 항목의 지문을 적지 않음) 주의로만 알립니다. 사용자가 읽은 뒤 주장이나 근거가 바뀌었으면 판정을 거절합니다. 「의견 보내기」의 의견은 10초 동안 모아, 담당 대화의 차례가 끝난 뒤 한 번에 넣습니다. 담당 대화가 없거나 보관 · 삭제됐으면 프로젝트의 주 대화가 받습니다. 사용자가 멈춰 둔 대화는 깨우지 않습니다. 담당 대화도 주 대화도 받지 못하면(주 대화를 아직 열지 않음 등) 새 대화를 열지 않으며, 작업은 「의견 전달 못 함」이 됩니다. 대화를 되살리거나 이어 간 뒤, 또는 앱이 다시 켜진 뒤에는 사용자가 「다시 보내기」로 보냅니다. 「계획 승인」과 1절 · 5절 저장은 대화를 깨우지 않습니다. 「승인하고 시작」은 승인을 적은 뒤 담당 대화(없으면 주 대화)에 시작하라고 바로 한 번 보냅니다. 사용자가 그 대화에 직접 말한 것과 같아서 멈춰 둔 대화도 다시 시작합니다. 받을 대화가 이 컴퓨터에 없으면 승인도 적지 않고 까닭을 알립니다.
- 작업 문서(형식 2 작업의 화면): 한 쪽에 다섯 절과 부록 「실행 · 검증 기록」을 보입니다. 다섯 절을 모두 사용자가 거기서 고칩니다. 에이전트가 제안한 1절에는 사용자가 승인할 때까지 주의 태그 「에이전트 제안 · 승인 전」이 붙고, 이 기기에서 지난번에 본 계획과 다르면 「계획이 바뀜 · 승인 전」이 됩니다. 보는 사이 계획이 바뀌었으면 승인하기 전에 한 번 묻습니다. 아직 보고가 없고 시작할 대화가 이 컴퓨터에 있으면 「계획 승인」 옆에 「승인하고 시작」이 있고, 누르면 그 대화가 바로 일을 시작합니다. 「계획 승인」만 누르면 에이전트가 저절로 시작하지는 않으므로, 알림이 오른쪽 에이전트 칸에서 시작을 말하라고 알립니다. 2절에는 주장마다 카드가 하나 있어 조건 · 종류별 근거 · 판정할 것을 보이고, 사용자는 승인 · 의견 보내기 · 멈춤 · 폐기를 한 줄 이유와 함께 고릅니다. 근거의 사실(다시 돌렸는지 · 커밋하지 않은 코드 · 허용 공리 밖 · 초록만)은 실행 기록과 근거 칸에서 계산하고, 앱이 등급을 매기지 않습니다. 실행이 적어 둔 파일이 그 뒤에 바뀌었으면 그 실행의 줄에 「실행 뒤 …이 바뀜」이 주의로 보입니다. 그대로 승인할지는 사용자가 정합니다. 승인한 주장에서 달라진 항목은 그 이름이 재확인 사유로 보입니다. 견주지 못한 것과 닫은 작업의 근거 변경은 주의 태그로만 보이고 내 차례가 아닙니다. 주장이 없는 작업은 「완료 조건 확인」으로 해결되고, 결론이 비어 있으면 누르기 전에 한 번 묻습니다. 적는 사이 글이 바뀌었으면 적은 글을 남기고 지금 글을 옆에 보입니다.
  - 1절의 화면 이름은 「요청」입니다(12/29, 명세 156). 목표와 완료 조건은 보이고, 「계획」 제목부터는 접혀 있습니다. 계획이 승인 전이면 접힌 줄이 그렇다고 알립니다. 「계획」 제목이 없으면 접지 않습니다. 작업 파일은 바뀌지 않습니다.
  - 1–4절은 절 머리의 「수정」을 누르면 읽던 자리에서 노트와 같은 편집기로 고칩니다(12/29, 명세 156). 수식과 굵은 글씨는 그린 모습이고, 커서가 있는 줄만 원문입니다. ⌘S나 ⌘↵로 저장합니다. 5절은 늘 열려 있고, 칸을 떠날 때 저장합니다. 적는 사이 그 글이 바뀌었으면 저장하지 않고 지금 글을 보이며, 덮어쓸지는 사용자가 고릅니다.
  - 1절의 「저장」은 승인 상태를 바꾸지 않습니다. 승인 전이고 완료 조건이 적혀 있으면 「저장하고 승인」이 함께 있습니다.
  - 사용자가 쓴 문단에 온 제안은 그 절 아래와 [수정 검토](#/about/common/edits)에 보입니다. 누가 쓴 문단인지는 노트처럼 git 기록으로 가립니다. 앱은 보고가 쓴 문단을 이 컴퓨터에 따로 적어 두어, 판정을 저장할 때 함께 커밋된 에이전트의 글을 사용자의 글로 보지 않습니다.
  - 주장의 ⋯에 있는 「문장 수정」으로 주장의 문장을 고칩니다. 판정한 주장이면 앞의 판정이 이력에 남고 다시 판정 대기가 됩니다. 에이전트가 그 주장을 다시 보고할 때까지 「수정」 줄이 보입니다. 고치는 동안에는 판정 단추가 없습니다. 고친 문장은 에이전트의 보고가 바꾸지 못하고, 에이전트는 다른 문장을 새 주장으로 올립니다. 조건과 근거는 고치지 않고 「의견 보내기」로 보냅니다.
  - 작업 노트는 작업에 딸리고 주제가 없는 노트입니다. 「요청」 아래의 「읽을 글」에 모이고, 최근에 고친 것이 위입니다. 작업 노트가 없으면 「읽을 글」도 없습니다. 작업 노트는 주제 화면과 「주제 없는 노트」에 나오지 않습니다.
  - 「읽을 글」의 줄마다 「정본으로 옮기기」가 있습니다(명세 156). 받을 주제를 고르고 「옮기고 확인함」을 누르면 노트가 그 주제의 ✓ 노트가 됩니다. 정본으로 옮긴 보고 노트(성격 「요약」)는 「읽을 글」 맨 위에 ✓와 함께 남습니다.
  - 옮길 노트가 둘 이상이면 「읽을 글」 머리에 「골라서 정본으로 옮기기…」가 보입니다. 처음에는 고른 노트가 없습니다. 창을 연 뒤 본문이 바뀐 노트는 옮기지 않고 까닭을 보입니다. LaTeX 노트는 「확인함」이 없어 고르지 못합니다.
  - 에이전트는 정본이 될 만한 작업 노트를 도구 `canon_propose`로 제안합니다. 그 대화와 노트 위에 「정본으로 옮길까요?」 카드가 열립니다. 카드에는 근거 넷(잘 안 바뀜 · 빈틈 없음 · 혼자 읽힘 · 같은 내용의 정본)이 있습니다. 사용자는 「옮기고 확인함」 · 「있는 정본에 합치기」 · 「옮기지 않기」로 답하고, 에이전트는 답하지 못합니다.
  - 에이전트가 작업을 맡은 대화에서 새 노트를 만들면 그 작업에 딸립니다. 닫은 작업에는 딸리지 않습니다. 이미 있는 노트는 사용자가 [노트 옮기기](#/about/knowledge/moving-notes)에서 작업을 골라 딸리게 합니다. 앱은 작업 번호를 노트 정보 파일(`note.yaml`)의 `task`에 적습니다.
  - 문서의 머리줄은 글을 내려도 그대로 있습니다. 왼쪽은 상태이고, 오른쪽은 지금 할 일 하나(「계획 승인」과 「승인하고 시작」 · 「완료 조건 확인」 · 「확인 취소」 · 「다시 열기」)입니다. 판정할 주장이 있으면 오른쪽이 비고, 판정은 주장 카드에서 합니다. 상태 이름을 누르면 노트와 같은 진행 · 멈춤 · 폐기 · 해결에서 고릅니다. 판정 대기처럼 앱이 계산한 상태는 고르지 않고, 주장을 모두 판정해 해결된 작업은 판정을 바꿔야 진행으로 돌아갑니다.
  - 제목이나 그 옆의 연필을 누르면 제목을 그 자리에서 고칩니다(Enter 저장 · Esc 취소). 파일 이름 · 작업 번호 · 주소는 그대로이고, 에이전트의 다음 보고는 제목을 되돌리지 않습니다. 적는 사이 제목이 바뀌었으면 저장하지 않고, 바뀐 제목을 둘지 내 제목으로 덮어쓸지 묻습니다.
  - 문서 옆의 에이전트 칸은 그 작업을 맡은 대화를 먼저 엽니다. 머리줄 맨 왼쪽의 뒤로를 누르면 프로젝트의 대화 목록과 새 대화 입력란이 보입니다. 거기서 묻는 말에는 이 작업 문서가 붙고, 뺄 수 있습니다. 다른 대화에 물어도 작업을 맡은 대화는 바뀌지 않습니다.
  - 맡은 대화가 없거나 이 컴퓨터에 없거나 보관되었으면 프로젝트의 주 대화를 먼저 엽니다(12/26). 주 대화를 아직 한 번도 열지 않았으면 대화 목록이 보입니다: 주 대화를 처음 열면 인터뷰나 기본 점검이 시작되므로 여는 것은 사용자가 합니다.
  - 기록은 프로젝트에 남깁니다. 작업에 의견을 말하는 길은 5절과 「의견 보내기」입니다.
  - `task-format: 2`를 켠 저장소에서 옛 형식 작업은 읽기 화면(작업 · 완료 조건 · 결론 · 판정 이력 · 본문)으로 열립니다. 파일에 적혀 있으면 하지 않을 것 · 참고 자료 · 확인 요청과 답 · 미확인 · 남은 일 · 산출물 · 검증도 읽기만 하는 줄로 보입니다. 켜지 않은 저장소의 옛 형식 작업은 답과 판단이 되는 옛 화면 그대로이고, 형식 2 작업은 읽기만 합니다.
  - 작업 목록은 형식 2 작업을 계산한 상태로 보이고, 누르면 이 문서를 엽니다.
- 옛 형식 작업을 새 형식으로 옮기기: `task-format: 2`를 켠 저장소에서 사용자가 누를 때만 합니다. 옛 작업의 읽기 화면에는 판정 대기 · 제안이면 「새 형식으로 옮기기」, 진행 · 멈춤이면 「옮기고 이어서 하기」가 있습니다. 판정을 기다리는 옛 작업이 있으면 작업 목록 위의 띠가 그 수를 알리고, 「옮기기 ›」에서 여러 작업을 골라 새 대화 하나에 맡깁니다.
  - 서버가 옛 글을 모두 새 문서의 절로 옮기고(작업 · 완료 조건은 1절, 결론은 2절, 본문은 3절, 미확인과 남은 일은 4절), 원문을 `workbench/tasks/archive/<id>.md`에 그대로 보관합니다. 앱이 옛 작업을 만들 때 본문에 넣은 안내 주석과 빈 제목 둘만 옮기지 않습니다. 옛 파일에 새 형식의 칸(`chat` · `claims` 등)이 있으면 그 값은 3절의 「옮기기 전 기록」으로 옮깁니다. 이어서 일하는 대화는 3절을 보고할 때 옮긴 글과 이 기록 아래에 덧붙입니다. 대화의 에이전트는 이어서 주장을 뽑고, 뽑은 주장은 모두 「판정 대기」로 시작합니다. 옛 작업 전체의 판정은 3절의 「옮기기 전 기록」에 이력으로만 남습니다.
  - 옮길 수 있는 것은 그 대화를 열 때 사용자가 고른 작업뿐입니다. 끝남 · 중단한 작업과 읽기 전용 작업은 옮기지 않습니다.
  - 여러 작업을 한꺼번에 옮기면 멈춘 작업은 새 형식에서도 「닫음 · 멈춤」입니다(12/26). 옮기는 대화가 주장을 더해도 멈춤은 풀리지 않고, 사용자가 다시 열면 그 주장이 판정 대기가 됩니다. 멈춘 작업 하나만 옮기면 그 대화가 이어서 하므로 멈춤이 풀립니다.
- 형식 2를 켠 저장소에서 작업 만들고 맡기기: 작업 목록의 「＋ 작업 추가」 · 4절 남은 일의 「새 작업으로 ›」 · 내가 쓴 질문과 옛 지시 기록의 「작업으로 전환 ›」이 같은 창을 엽니다. 칸은 제목 · 주제 · 목표 · 완료 조건 · 참고 자료이고, 아래 줄에서 대화 입력란과 같은 고르기로 에이전트 · 모델 · 계정 · 노력을 고릅니다. 「만들고 맡기기」를 누르면 앱이 작업 파일을 만들고 이 컴퓨터에 새 대화를 열어 1절을 첫 말로 보냅니다. 완료 조건을 비우면 에이전트가 완료 조건과 계획을 한 번 제안하고, 사용자가 적은 목표는 그대로 둡니다.
  - 전환한 기록: 1절에 원문을 인용하고, 기록에 작업 링크와 「전환함 · 자동 처리 멈춤」을 붙입니다. 작업 문서의 1절에는 「원래 기록 ›」이 있어 그 기록으로 갑니다(1절의 출처 줄에서 읽으므로 그 줄을 지우면 없어집니다). 같은 기록을 다시 전환하면 있는 작업을 엽니다. 답하기 · 완료는 그대로입니다.
  - 노트에 반영: 승인했고 근거가 그대로인 주장에 있습니다. 사용자가 Markdown 노트와 절을 고르면 앱이 주장마다 문단 하나(주장 문장 · 조건 · 출처 링크)를 그 절 끝에 넣습니다. 에이전트를 부르지 않고, 있는 문단은 바꾸지 않습니다. 쓰기 직전에 주장과 노트가 화면에서 본 것과 다르면 아무것도 쓰지 않습니다. 넣은 문단은 [수정 검토](#/about/common/edits)에 올라갑니다. 카드는 그 주장이 든 노트를 보이고, 다시 승인해 버전이 달라지면 노트의 문단도 다시 반영할지 묻습니다. 「⋯」의 「출처 링크 복사」로 얻은 링크를 손으로 쓴 글 뒤에 붙여도 똑같이 셉니다.
  - 주 대화의 작업 제안(12/26, 도구 `task_propose`): 프로젝트의 주 대화는 작업 하나에 「작업을 만들까요?」 카드 하나를 냅니다. 답은 사용자만 합니다.
    - 「만들기」는 작업만 만들고 대화를 열지 않습니다. 맡은 대화와 보고가 없는 새 형식 작업은 「시작 전」으로 보입니다.
    - 카드에는 제목 · 내용 · 이유가 늘 보입니다. 지금까지 한 것 · 완료 조건 · 하지 않을 것 · 남길 결과 · 참고 자료는 에이전트가 채웠거나 물을 때만 보입니다.
    - 에이전트는 모르는 것을 지어내지 않고 카드에 묻습니다(둘까지). 물음을 누르면 「작업 고쳐서 만들기」 창이 그 칸에서 열립니다. 답하지 않은 물음은 작업 문서에 「아직 모르는 것」으로 남습니다.
    - 창을 닫아도 고친 글은 남습니다. 고친 글이 있으면 카드의 「만들기」는 그 글이 담긴 창을 엽니다. 에이전트가 같은 제목의 새 카드를 내면 고친 칸은 새 카드로 이어지고, 손대지 않은 칸만 새 글이 됩니다. 카드에 답하면 어느 기기에서 답했든 고친 글은 끝나고, 같은 제목의 다음 카드로 이어지지 않습니다.
    - 참고 자료가 없는 파일 · 개념 · 논문을 가리키면 카드가 열리지 않고 에이전트가 까닭을 받습니다.
    - 카드로 만든 새 형식 작업의 계획은 사용자가 확인한 것으로 적습니다. `task-format: 2`를 켜지 않은 저장소에서는 옛 형식의 작업으로 만듭니다.
  - 담당 대화가 없는 작업(12/26): 맡은 대화가 없거나 보관 · 삭제되었으면 오른쪽 에이전트 칸에 프로젝트의 주 대화가 열립니다. 보관한 대화면 작업 문서에 「대화 복원」이 보입니다. 사용자는 에이전트 칸에 할 말만 적고, 주 대화가 직접 하거나 하위 대화에 넘깁니다.
    - 직접 할 때: 주 대화는 보고(`task_report`)와 실행 기록(`task_run_add`)에 작업 번호(`taskId`)를 적습니다. 주 대화는 그 작업을 맡은 대화가 되지 않습니다.
    - 넘길 때: 주 대화가 `chat_open`에 작업 번호와 덧붙일 말만 보냅니다. 연 하위 대화가 작업을 맡은 대화가 되고, 전달하지 못한 의견을 함께 받습니다. 목표 · 완료 조건 · 계획 · 참고 자료는 하위 대화가 작업 파일에서 읽습니다. 이미 맡은 대화가 일할 수 있는 작업은 서버가 넘기지 않습니다. 다른 컴퓨터의 대화가 맡은 작업도 그렇습니다.
    - 맡지 않은 대화의 보고(`task_report`)는 서버가 거절하고, 실행 기록(`task_run_add`)은 받습니다. 맡은 대화가 보관 · 삭제되었을 때 주 대화의 보고만 받습니다.
    - 참고 자료는 @나 [[로 노트 · 개념노트 · 문헌 · 파일을 찾아 칩으로 넣고, 목록에 없는 것은 글이나 주소로 적습니다. http · https 주소 하나만 적은 참고 자료는 칩을 눌러 펼치면 「열기」 링크가 있고, 다른 꼴의 주소는 글로만 보입니다. 「작업 추가」 창도 같습니다. 작업 파일에는 전처럼 글 목록으로 적힙니다.
  - 주장으로 남기기: 에이전트의 답에서 글을 고르면 뜨는 메뉴에 있습니다. 고른 문장이 그 대화의 작업에 판정할 주장으로 들어가고, 작업이 없으면 대화 제목으로 만듭니다. 노트에는 쓰지 않습니다.
- 서버는 작업 파일을 저장하기 직전에 형식과 해시를 다시 검사합니다. 검사한 뒤 저장하기 전에 파일이 바뀌면 쓰지 않습니다. 앱이 뜻을 모르는 머리말 칸은 쓰기 뒤에도 그대로 남고, 그대로 둘 수 없으면 쓰지 않습니다.
- 작업을 흐름의 주장으로 올리기와 작업 나누기는 아직 없고, 다음 업데이트에서 합니다.
### 목적
- 끝이 분명한 일을 에이전트에게 맡기면, 언제 끝났는지와 결과가 맞는지를 사용자가 판단해야 합니다.
### 의도
- 맡길 때 완료 조건을 적고, 에이전트가 채운 보고서 하나로 판단합니다. 승인은 사용자만 합니다.
### 종결 조건
- 사용자는 작업을 실제 연구에 쓴다.
- 사용자는 보고서 맨 위의 세 줄과 결론만 읽고 승인하거나 의견을 보낸다.
- 사용자는 대화를 열지 않고 「지금」 줄로 일이 어디까지 왔는지 안다.
### 범위 밖
- 질문에 답을 찾아 가는 일은 작업이 아니라 흐름에서 합니다. 작업은 흐름을 만들거나 바꾸지 않습니다.
### 중단 조건
- 사용자가 끝이 분명한 일도 에이전트 대화에서 바로 맡기는 편이 낫다고 판단할 때.
### 지킬 것
- 작업 하나는 파일 하나이고, 그 파일이 보고서입니다. 예전 작업 파일도 그 자리에서 그대로 읽습니다.
- 승인은 사용자만 합니다.
- 작업은 흐름을 만들거나 바꾸지 않습니다.
- 「지금」 줄은 결과를 보고하면 지워집니다.
- 앱은 모르는 형식이거나 머리말에 오류가 있는 작업 파일에 쓰지 않습니다.
### 결정
- **사용자는 작업의 모든 절과 주장의 문장을 고칠 수 있다. 사용자가 쓴 문단은 에이전트의 보고가 바꾸지 못하고 제안으로 남는다. 1절의 「저장」과 「저장하고 승인」을 나눈다.** (2026-12-29)
  - 까닭: 사용자가 2–4절의 틀린 글을 직접 고칠 수 없었습니다. 1절은 글을 조금만 고쳐도 계획이 승인되었습니다. 사용자의 말은 「모든 절들을 직접 읽고, 직접 고칠 수 있어야할 것 같아.」입니다.
  - 다시 볼 때: 사용자가 고친 문단에 제안이 자주 쌓여 정하는 일이 부담이 될 때.
  - 출처: 명세 156의 Q5 · Q6. 2026-12-17의 「2–4절은 에이전트가 쓴다」와 「1절을 저장하면 승인이다」를 바꿈
- **계획을 승인하면서 바로 일을 시작하게 하는 「승인하고 시작」을 둔다. 전에는 승인한 뒤 대화에 시작하라고 따로 말해야 했다.** (2026-12-28)
  - 까닭: 계획을 승인한 사용자가 일이 시작된 줄 알고 기다릴 수 있습니다. 승인만 하는 「계획 승인」도 그대로 두고, 저장은 전처럼 대화를 깨우지 않습니다.
  - 다시 볼 때: 사용자가 「계획 승인」을 거의 누르지 않아 단추 하나로 충분할 때.
  - 출처: 피드백 2026-12-28 21:39, 사용자의 말 「승인하고 시작을 만들어 줘」
- **에이전트는 사용자가 1절을 승인하기 전까지 계획을 다시 낼 수 있다. 전에는 계획이 없을 때 한 번만 제안했다.** (2026-12-28)
  - 까닭: 사용자가 승인하기 전에 말한 점을 에이전트가 1절에 반영하지 못했습니다. 사용자의 말은 「바꿀 수 있게하자. 그리고 작업의 명세 같아 지는 부분은 피해야할 것 같아」입니다. 그래서 새 칸이나 양식은 두지 않고 태그로만 바뀐 것을 알립니다.
  - 다시 볼 때: 계획이 자주 바뀌어 사용자가 무엇을 승인하는지 알기 어려울 때.
  - 출처: 사용자의 말 2026-12-28
- **주 대화는 작업 하나를 카드 하나로 제안하고, 사용자가 만들면 작업만 생긴다. 일은 시작하지 않는다.** (2026-12-26)
  - 까닭: 다음 할 일을 작업으로 남기려 해도 주 대화에는 길이 없었고, 하위 대화를 열면 일이 바로 시작됐습니다. 작업은 종류가 다양해 제목 · 내용 말고는 칸을 강제하지 않습니다.
  - 다시 볼 때: 카드로 만든 작업이 시작되지 않고 쌓이거나, 사용자가 카드를 거의 매번 고쳐서 만들 때.
  - 출처: 피드백 2026-12-26 19:15
- **작업 문서 옆에서도 프로젝트의 대화를 쓴다. 전에는 작업을 맡은 대화 하나만 보였다.** (2026-12-26)
  - 까닭: 사용자가 결론과 근거를 읽다가 내용을 바로 물을 수 있어야 합니다.
  - 다시 볼 때: 작업에 줄 의견을 다른 대화에 적어 맡은 대화에 닿지 않는 일이 잦을 때.
  - 출처: 피드백 2026-12-25 18:56
- **맡은 대화가 없는 작업은 프로젝트의 주 대화가 받고, 주 대화가 직접 하거나 하위 대화에 넘긴다.** (2026-12-26)
  - 까닭: 맡기기 전에 보이던 카드(12/23)의 내용은 이미 작업 파일에 있어 같은 일을 두 번 하게 했습니다.
  - 다시 볼 때: 주 대화가 작업을 알맞은 대화에 넘기지 못하거나, 주 대화의 컨텍스트가 작업 이야기로 자주 찰 때.
  - 출처: 피드백 2026-12-25 18:56
- **맡긴 일을 기록의 「지시」로 합친다. 파일과 에이전트 도구는 그대로 둔다.** (2026-11-30)
  - 출처: #868, 사용자 결정 「안 A」
- **보고서 본문 맨 위에는 판단에 쓰는 세 줄만 두고, 나머지는 정보 패널에 둔다.** (2026-11-30)
  - 출처: #830
- **모르는 형식이거나 머리말에 오류가 있는 작업 파일은 사라지지 않고 읽기 전용으로 남으며, 앱은 그 파일에 쓰지 않는다. 그 전에는 오류가 하나라도 있으면 목록에서 사라졌다.** (2026-12-18)
  - 까닭: 작업 형식 2를 쓰기 시작하면 옛 판의 앱이 새 형식 파일을 숨기거나 옛 모양으로 덮어쓸 수 있다. 오류가 있는 작업이 목록에서 사라지면 사용자가 그 작업을 찾지 못한다.
  - 다시 볼 때: 앱이 작업 형식 2를 읽고 쓰게 될 때(명세 106), 읽기 전용으로 둘 범위를 다시 정한다.
  - 출처: 명세 105
- **검산은 원래 대화를 보지 않은 새 대화가 계산을 다시 돌리고, 비교 기준은 돌리기 전에 사용자가 정한다.** (2026-12-23)
  - 까닭: 자기 일을 검산하는 대화는 같은 실수를 되풀이하고, 차이를 본 뒤에 고른 기준은 늘 맞습니다. 프로젝트 폴더에서 다시 돌리면 승인한 주장이 기대는 결과 파일을 덮어쓰므로, 앱이 그 커밋의 코드를 임시 폴더에 꺼냅니다.
  - 다시 볼 때: 실제 검산에서 「검산 불가」가 일치와 불일치보다 많을 때.
  - 출처: #1463, 명세 110

<!-- en -->
- A task is a file in `workbench/tasks/` with a done condition and a report. "Instruction" means only the record kind and what is sent to a conversation. Only the name changed; no data was moved or converted.
- Old task files are read where they are (`workbench/tasks/*.md`), and a new task uses the same file format. The agent tools (`pnpm agent:*`, MCP `task_list` · `task_read` · `task_report` and so on) work as before.
- In a repository that creates old-format tasks, "+ Add task" in the list of tasks opens the "Delegate" dialog, where the user writes the title, topic, agent (Claude Code · Codex), task description, done condition (the agent proposes first / the user writes it), reference materials and what the task won't do.
- Each task is one file, `workbench/tasks/<date>-<name>.md`, and that file is the report. The name is the English words of the title. A Korean title with no English words gets `task-<short hash>`, so names do not collide. An agent's `task_add` also takes an English name, `slug`.
- When an agent creates, reads or reports on a task, the tool's answer includes the in-app address of that task. The agent gives that address to the user as a link.
- The work of an old-format task runs outside the app (Claude Code or Codex on the Mac). Hand it over with "Copy prompt for agent".
- The status of a task is In progress, Awaiting done-condition approval, Awaiting verdict, Blocked, Solved or Dropped.
- The report of a task to decide has "Send comment" and "Approve", and inside ⋯ "Edit and approve" (for proposed criteria), "Leave as blocked" and "Drop". Send comment takes one line on what to change, and the task file records it as a send-back, as before. Nothing is decided in the list.
- List of tasks: "Tasks" in the left sidebar shows every task file, as cards (the default) or as a table. A card previews the start of the document. Click an item to open its report. The status shows as one dot in front of its text, and the text is not cut.
- The order of the list is the user's turn (needs recheck → awaiting verdict → comment not delivered → awaiting criteria check) → the agent's turn → paused → the folded "Solved · Closed n" → files the app cannot read. Within one status the most recently edited comes first. Changing the sort keeps "Solved · Closed" and the unreadable files in their places.
- A claim made by handing over a block (Machine verification) is "Awaiting first report" until the first report, and does not count as the user's turn.
- "Your turn n" in the list counts tasks, and the status text of each task carries the number of claims (for example "Needs recheck 1 · Awaiting verdict 2"). "Show" selects the user's turn, one status or one topic.
- When the user opens a task and comes back to the list, the view, the filter, the sort, the unfolded part and the scroll position are as they were. Reopening the app starts from the default view.
- When the conversation that does the task is working or has stopped with an error, the card shows a small mark. It is not counted as the user's turn. A task that is not format 2 has an "Old format" tag.
- The list computes the status from the files alone. Whether evidence changed is compared when the user opens a task, so "Needs recheck" does not show in the list yet.
- The decision history says "Comment sent · text". The phone's Your turn and project screens still use the old decision card.
- The "Now" line is one line the agent overwrites at milestones (a hypothesis confirmed or refuted, a blocker, a move to the next step), so the user knows how far it got without opening the conversation. The line is removed when the result is reported.
- Click a card or a row in the list of tasks to open its report in a tab. The top of the report body keeps only the three rows the user decides with: the task description the user wrote when delegating, the done condition and the verification. A report has conclusion, review requests, what is not checked, remaining work and grounds.
- The Info panel of a report has "Basic info" (kind Task, file, last changed: the date and author of the last commit to the task file, and "Changes not yet committed" when there are any) and "Report" (project, topic, delegated on, result, follows from). Empty rows are hidden.
- Select text in the report body (conclusion, grounds) and the same selection menu as in notes (highlight · comment) appears. The record stays on that task (Records › Other).
- Approve the remaining work and it becomes a new task as it is.
- A task is for work that ends in one go (tidying, moving, fixing: work with a clear end). Work that looks for the answer to a question goes in a format 2 task, as claims and their evidence. The older "Flow" is read-only (12/23).
- Read-only tasks: when a task file has a format this app does not know (a `format` field that is not `1` or `2`) or errors in its front matter (broken YAML, an unknown status value and so on), the task stays in the list with a "Read-only" tag. The card and the report show only a caution note and the error positions (file, line, reason), with no decide, answer or remaining-work buttons. The app does not interpret the file's content, and the server refuses every write to it (decision, answer, remaining work, report, the "Now" line). The app does not repair the file.
- Format 2 tasks (`format: 2`): the server reads and writes format 2 task files. It reads the five sections (1 goal, done condition and plan; 2 conclusion; 3 process; 4 not checked and remaining work; 5 user comments) and the claims (`claims`) and the remaining work (`next`) in the front matter, and it computes the status each time it reads instead of storing it in the file (closed, recheck needed, awaiting judgment, comment not delivered, awaiting end-condition confirmation, the agent's turn, paused claims, finished). Creating new instructions in format 2 is turned on per repository: only when `workbench/research.yaml` has `task-format: 2`. A project that the app creates has it on from the start (12/25, user decision). The app does not change the file of an existing project; the user turns it on there after the app on both computers is a version that reads format 2. A repository without it creates instructions in the old format as before.
- Reports on a format 2 task: the agent sends sections 2–4, claims, remaining work and outputs with MCP `task_report`. Only the fields it sends change, and a section it sends replaces the whole text of that section. The server assigns the claim numbers (C-01 …). Section 1 can be proposed again and again until the user approves it; after the user approves it, the agent cannot write it. When a report changes or drops a paragraph the user wrote, the paragraph stays and the change is left as a suggestion (12/29, spec 156). The agent never writes section 5, verdicts or closing. When the agent fixes a claim the user sent back, that verdict moves to the history and the claim waits for judgment again. When the agent tries to change a claim that has a comment it has not read yet, the server saves nothing and hands it the comment. The report is accepted once the agent sends it again after reading, so an undelivered comment is never lost. A claim with any other verdict keeps its verdict when it is changed. A report sent right after the user changed section 1, section 5 or a verdict is not refused; the agent is told what changed meanwhile. A report on a task the user closed is refused. A research conversation inside the app has one task per conversation, and its first report creates that task. Literature evidence carries how far it was checked (full text or abstract only).
- Run records: each time the agent runs a calculation, a formal check or a build, it appends one line to the file beside the task, `workbench/tasks/<id>.runs.jsonl`, with MCP `task_run_add`. Existing lines are never changed or removed; a corrected run points to the wrong one. The agent says what kind of run it is (calculation, formal check or build) and, for a calculation that tests a claim, the numerical or symbolic result with how strong it is. The server fills the run number (R1 …), the time, the conversation, that conversation's model (when the app knows it), the commit, whether the code had uncommitted changes, the environment and the hashes of the files it made. Sending the same request twice leaves one line. A closed task still accepts run records. When a run re-runs another, match and mismatch need the criterion used; a re-run with no criterion is recorded as “no criterion” with the difference seen.
- Attempt records: before trying something the agent records why, what it expects, the method and the earlier attempts it rests on with MCP `task_attempt_start`, and afterwards the result with `task_attempt_end`. Each is one line appended to the file beside the task, `workbench/tasks/<id>.attempts.jsonl`. The reason and the expectation can never be changed later. The user can correct the title, method, change and earlier attempts used, and the first line stays (there is no screen for this yet). A closed task accepts no attempts.
  - Independent check: the user opens it from a computation under a claim, from the run table, or from the menu at the head of the appendix. A new conversation gets the claim, the command, the commit, the inputs and the value to compare, but not the original conversation, its author, the verdict, earlier checks or section 3. The app puts the code of that commit in a temporary folder, so the project files stay as they are. The user sets the criterion in the window; without one only the difference is reported. The checking conversation can write nothing but the result of that check, and it is archived by itself once it has reported.
  - Proof review: the user opens it from the same menu and picks one claim and one heading of section 3. A new conversation looks for objections with only the claim, its condition, that text and the definitions and assumptions of section 1. The result is "Objection", "No objection found" or "Undecided". "No objection found" does not mean proved, so it has no check mark. An objection sends an approved claim to "Recheck needed". When the claim or the text changes, the review shows "Reviewed older text" and no longer counts as a reason to recheck.
  - A mismatch turns an approved claim into "Recheck" and blocks "Put in note" until the user judges again or the check is corrected. A later match does not clear it. A run without a commit, with uncommitted code, or whose commit is not on this computer cannot be checked, and the button says why. The app does not delete the temporary copy, and it cannot keep the conversation from opening the task file by itself.
- Judging a format 2 task: only the user judges claims, edits the sections, the statements of claims and the title, confirms the done condition or cancels that, and closes or reopens a task. The server refuses the same requests from an agent. With each verdict the server stores a fingerprint (SHA-256) of the claim, of the note on each piece of evidence and how far each reference was read, and of what the evidence points to (run records, files, references, records). When the user opens the task, the server compares an approved claim with that fingerprint: changed evidence makes it "needs re-check", and evidence that cannot be compared on this device (a file outside git that is not here, a file that cannot be read, a folder with more than 300 files, an item whose fingerprint was not stored at the verdict) is only a caution. A verdict is refused when the claim or its evidence changed after the user read it. Comments sent back are collected for 10 seconds and put into the conversation in charge at once, after its turn ends. If the task has no such conversation, or it is archived or deleted, the project's main conversation gets the comments. A conversation the user stopped is not woken. If neither can receive them (for example, the main conversation was never opened), the server opens no new conversation and the task shows "comment not delivered". After the user restores or continues the conversation, or after the app restarts, the user sends the comments with "Send again". "Approve the plan" and saving sections 1 and 5 wake no conversation. "Approve and start" records the approval and at once sends one message to the conversation in charge (or the main conversation when there is none) to start. It counts as the user speaking in that conversation, so a stopped conversation starts again. If no conversation on this computer can receive it, the approval is not recorded either and the app says why.
- The task document (the screen of a format 2 task): one page shows the five sections and the appendix "Runs and checks". You can edit all five there; section 1 that the agent proposed carries the caution tag "Proposed by the agent · not approved" until you approve it, and "Plan changed · not approved" when it differs from the plan you last saw on this device. If the plan changed while you were viewing it, the app asks once before approving. When there is no report yet and a conversation on this computer can start, "Approve and start" is next to "Approve the plan", and that conversation starts the work at once. "Approve the plan" alone does not start the agent, so the notice tells you to ask for the start in the agent panel on the right. Section 2 has one card per claim with its condition, evidence by kind and what to judge, and you approve it, send a comment, pause it or drop it, with a one-line reason. The facts of the evidence (rerun or not, uncommitted code, axioms outside the allowed ones, abstract only) come from the run log and the evidence fields; the app gives no grade. When a file a run recorded has changed since that run, the run's line shows the caution "… changed after the run", and you decide whether to approve anyway. A changed item of an approved claim shows by name as the reason to recheck. What could not be compared, and changed evidence of a closed task, is a caution tag and not your turn. A task without claims is solved when you press "Confirm the done condition"; if the conclusion is empty, the app asks once first. If the text changed while you were writing, your draft stays and the current text is shown next to it.
  - On the screen, section 1 is called "Request" (12/29, spec 156). The goal and the done condition show, and everything from the "Plan" heading on is folded. When the plan is not approved, the folded line says so. Without a "Plan" heading nothing is folded. The task file does not change.
  - Press "Edit" on the head of sections 1–4 to edit the text where you read it, in the same editor as a note (12/29, spec 156). Math and bold text stay drawn; only the line with the cursor shows its source. ⌘S or ⌘↵ saves. Section 5 is always open and is saved when you leave it. When the text changed while you were writing, nothing is saved: the app shows the current text and you choose whether to overwrite it.
  - "Save" in section 1 does not change whether the plan is approved. When it is not approved and has a done condition, "Save and approve" is next to it.
  - A suggestion on a paragraph you wrote shows under its section and in [Edit review](#/about/common/edits). As in notes, the git history tells who wrote a paragraph. The app also records on this computer the paragraphs that reports wrote, so agent text committed together with your verdict does not count as yours.
  - "Edit statement" in the ⋯ menu of a claim edits its statement. If you had judged the claim, that verdict moves to the history and the claim waits for judgment again. An "Edited" row shows until the agent reports the claim again. The condition and the evidence are not edited here; use "Send comment".
  - A task note is a note that belongs to a task and has no topic. Task notes gather in "Reading" under the request, last edited first. Without task notes there is no "Reading". Task notes do not show on topic screens or in "Notes without a topic".
  - Each row in "Reading" has "Move to canon" (spec 156). Pick a topic and press "Move and mark reviewed", and the note becomes a ✓ note of that topic. A report note (kind "Summary") moved to the canon stays at the top of "Reading" with ✓.
  - With two or more notes to move, the head of "Reading" shows "Pick notes for the canon…". Nothing is picked at first. A note whose text changed after the dialog opened is not moved, and the dialog says why. LaTeX notes cannot be picked because they have no "Reviewed" mark.
  - An agent proposes a task note that could be canonical with the tool `canon_propose`. A "Move to canon?" card opens in that conversation and above the note. The card gives four reasons: stable, no gaps, reads alone, and a canonical note with the same content. The user answers "Move and mark reviewed", "Merge into that note" or "Do not move"; an agent cannot answer.
  - A new note that an agent makes in the conversation that holds a task belongs to that task. A closed task gets no new notes. For an existing note, the user picks the task in [Moving notes](#/about/knowledge/moving-notes). The app writes the task id to `task` in the note's info file (`note.yaml`).
  - Beside the document, the Agent pane first opens the conversation that holds the task. The back button at the far left of its header shows the project's conversations and the new conversation box. A message there has this task document attached, and you can remove it. Asking another conversation does not change which conversation holds the task.
  - When no conversation holds the task, or it is not on this computer or is archived, the project's main conversation opens first (12/26). If you have never opened the main conversation, the conversation list shows instead: opening it for the first time starts the interview or the basic check, so you decide when.
  - Records go to the project. To give a comment on a task, use section 5 or "Send comment".
  - In a repository with `task-format: 2`, an old-format task opens as a read-only page (task, done condition, conclusion, verdict history, body). When the file has them, it also shows what the task won't do, references, questions and answers, what is not checked, remaining work, outputs and verification as read-only rows. In a repository without it, old-format tasks keep the old screen with its answers and decisions, and a format 2 task is read-only.
  - The task list shows a format 2 task with its computed status, and clicking it opens this document.
- Converting old-format tasks: in a repository with `task-format: 2`, and only when the user asks for it. The read-only page of an old task has "Convert to the new format" when it awaits judgment or is proposed, and "Convert and go on" when it is active or paused. When old tasks await judgment, a strip above the task list shows how many, and "Convert ›" lets the user pick several and hand them to one new conversation.
  - The server moves all of the old text into the sections of the new document (task and done condition to section 1, conclusion to section 2, body to section 3, what is not checked and the remaining work to section 4) and keeps the original as it was in `workbench/tasks/archive/<id>.md`. Only the note and the two empty headings that the app put in the body when it made the old task are not moved. When the old file has fields of the new format (`chat`, `claims` and so on), their values move to the record at the end of section 3. A conversation that goes on with the work adds its report of section 3 below the moved text and this record. The agent of the conversation then draws the claims, and every claim starts as "Awaiting judgment". The verdict on the old task as a whole stays only as history, in section 3.
  - Only the tasks the user picked when opening that conversation can be converted. Finished and stopped tasks and read-only tasks are not converted.
  - When several tasks are converted together, a paused task stays "Closed · Paused" in the new format (12/26). Claims that the converting conversation adds do not lift the pause; when the user reopens the task, those claims await judgment. When only one paused task is converted, its conversation goes on with the work, so the pause ends.
- Creating and handing over a task in a repository with format 2: "+ Add task" in the task list, "Start as a new task ›" on remaining work in section 4, and "Turn into a task ›" on a question you wrote or an old instruction record all open the same dialog. It has title, topic, goal, done condition and references, and its bottom row has the same picker as the conversation input for agent, model, account and effort. "Create and hand over" makes the task file, opens a new conversation on this computer and sends section 1 as its first message. If you leave the done condition empty, the agent proposes a done condition and a plan once, and the goal you wrote stays as it is.
  - A record turned into a task: section 1 quotes the original text, and the record gets a link to the task and "Turned into a task · automatic handling stopped". Turning the same record again opens the existing task. Replying and completing work as before.
  - Put in a note: available on a claim that is approved and whose evidence has not changed. Choose a Markdown note and a section, and the app adds one paragraph per claim (statement, condition, source link) at the end of that section. It calls no agent and changes no existing paragraph. If the claim or the note differs from what the screen showed right before writing, nothing is written. The paragraphs go to [Edit review](#/about/common/edits). The card shows the notes that hold the claim, and when a new approval changes its version, it asks whether to update the paragraph too. A link from "Copy source link" in the "⋯" menu counts the same when you paste it after your own text.
  - Tasks proposed by the main conversation (12/26, tool `task_propose`): the project's main conversation opens one "Create this task?" card per task. Only the user answers.
    - "Create" only creates the task and opens no conversation. A new-format task with no conversation and no report shows as "Not started".
    - The card always shows the title, the task and the reason. What was done so far, the done condition, what not to do, the result to leave and the references show only when the agent filled them in or asks about them.
    - The agent does not make up what it does not know; it asks on the card (two questions at most). Clicking a question opens the "Edit and create the task" window at that field. A question left unanswered stays in the task document under "아직 모르는 것" (not known yet).
    - Closing the window keeps the edited text. When there is edited text, "Create" on the card opens the window with it. When the agent opens a new card with the same title, the edited fields carry over to it and only the untouched fields take the new text. Answering the card, on any device, ends the edited text: it does not carry over to a later card with the same title.
    - When a reference points to a file, concept or paper that does not exist, no card opens and the agent gets the reason.
    - The plan of a new-format task created from a card is recorded as confirmed by the user. In a repository without `task-format: 2`, the card creates an old-format task.
  - A task that no conversation holds (12/26): when it has none, or the conversation is archived or deleted, the agent panel on the right opens the project's main conversation. For an archived conversation the task document shows "Restore conversation". You write only what you want in the agent panel; the main conversation does the work itself or hands it to a sub-conversation.
    - Doing it itself: the main conversation passes the task id (`taskId`) with its report (`task_report`) and run records (`task_run_add`). It does not become the conversation that holds the task.
    - Handing it over: the main conversation sends `chat_open` only the task id and what it adds. The sub-conversation it opens holds the task and gets the comments that were not delivered. It reads the goal, done condition, plan and references from the task file. The server does not hand over a task whose conversation can still work, including one on another computer.
    - The server refuses a report (`task_report`) from a conversation that does not hold the task and accepts its run records (`task_run_add`). When the conversation that held it is archived or deleted, it accepts reports from the main conversation only.
    - References: type @ or [[ to find a note, concept note, paper or file and add it as a chip, or write text or an address for anything not in the list. A reference that is one http or https address has an "Open" link when you click its chip to expand it. An address of any other kind stays plain text. The "Add task" dialog works the same. The task file still stores them as a list of text.
  - Keep as a claim: it is in the menu that appears when you select text in an agent's answer. The sentence goes into that conversation's task as a claim to judge, and if there is no task, one is made with the conversation's title. Notes are not changed.
- The server checks the format and the hash again right before it saves a task file. If the file changed after the check and before the save, it does not write. Front matter fields the app does not understand stay as they are after a write; if they cannot be kept, the app does not write.
- Raising a task into a flow claim and splitting a task are not here yet. They come in a later update.
### Purpose
- When the user hands an agent work with a clear end, the user must judge when it is done and whether the result is right.
### Intent
- Write the done condition when the user hands over the work, and judge from the one report the agent fills in. Only the user approves.
### Done when
- The user actually uses tasks in the user's research.
- The user reads only the three rows at the top of the report and the conclusion, and the user approves or sends a comment.
- The user knows how far the work got from the "Now" line without opening the conversation.
### Out of scope
- Work that looks for the answer to a question goes in a flow, not in a task. Tasks do not create or change flows.
### Stop when
- The user decides it is better to hand over work with a clear end directly in an agent conversation.
### Keep
- One task is one file, and that file is the report. Old task files are still read where they are.
- Only the user approves.
- Tasks do not create or change flows.
- The "Now" line is removed when the result is reported.
- The app does not write a task file with an unknown format or front matter errors.
### Decisions
- **The user can edit every section of a task and the statement of a claim. An agent's report cannot change a paragraph the user wrote; the change stays as a suggestion. In section 1, "Save" and "Save and approve" are separate.** (2026-12-29)
  - Why: the user could not fix wrong text in sections 2–4. In section 1, even a small edit approved the plan. The user said they should be able to read and edit every section directly.
  - Revisit when: suggestions pile up on edited paragraphs and deciding on them becomes a burden.
  - Source: spec 156, Q5 and Q6. It changes "the agent writes sections 2–4" and "saving section 1 approves it" of 2026-12-17
- **"Approve and start" approves the plan and starts the work at once. Before, the user had to ask for the start in the conversation after approving.** (2026-12-28)
  - Why: a user who approved the plan could wait, thinking the work had started. "Approve the plan" stays for approving only, and saving still wakes no conversation.
  - Revisit when: the user hardly ever presses "Approve the plan", so one button is enough.
  - Source: feedback 2026-12-28 21:39, the user's words
- **The agent can propose the plan again until the user approves section 1. Before, it could propose only once, while there was no plan.** (2026-12-28)
  - Why: the agent could not put into section 1 what the user said before approving it. The user said to allow changes and to keep the task from turning into a spec, so no field or form was added and only a tag shows that the plan changed.
  - Revisit when: plans change so often that the user cannot tell what they approve.
  - Source: the user's words, 2026-12-28
- **The main conversation proposes one task per card, and when the user creates it, only the task is made. No work starts.** (2026-12-26)
  - Why: the main conversation had no way to leave the next steps as tasks, and opening a sub-conversation started the work at once. Tasks vary a lot, so only the title and the task itself are required.
  - Revisit when: tasks created from cards pile up without being started, or the user edits almost every card before creating.
  - Source: feedback 2026-12-26 19:15
- **The project's conversations are available beside a task document too. Before, only the conversation that holds the task showed.** (2026-12-26)
  - Why: the user has to be able to ask about the content while reading the conclusion and its evidence.
  - Revisit when: comments meant for the task often go to another conversation and do not reach the one that holds it.
  - Source: feedback 2026-12-25 18:56
- **A task that no conversation holds goes to the project's main conversation, which does it itself or hands it to a sub-conversation.** (2026-12-26)
  - Why: the card shown before handing over (12/23) repeated what the task file already says, so the user did the same work twice.
  - Revisit when: the main conversation hands tasks to the wrong place, or task talk often fills its context.
  - Source: feedback 2026-12-25 18:56
- **Merge delegated tasks into the record kind "instruction". Files and agent tools stay as they are.** (2026-11-30)
  - Source: #868, the user's decision "option A"
- **The top of the report body keeps only the three rows the user decides with, and the rest goes to the Info panel.** (2026-11-30)
  - Source: #830
- **A task file with an unknown format or front matter errors no longer disappears: it stays read-only, and the app does not write it. Before, one error removed the task from the list.** (2026-12-18)
  - Why: once task format 2 is written, an older version of the app could hide a new-format file or overwrite it in the old shape. When a task with an error disappears from the list, the user cannot find it.
  - Revisit when: the app reads and writes task format 2 (spec 106); decide again what stays read-only.
  - Source: spec 105
- **A check reruns a computation in a new conversation that never saw the original one, and the user sets the criterion before it runs.** (2026-12-23)
  - Why: a conversation that checks its own work repeats its own mistakes, and a criterion picked after seeing the difference always fits. A rerun in the project folder would overwrite the result files that approved claims rest on, so the app puts the code of that commit in a temporary folder.
  - Revisit when: "unable" comes up more often than match and mismatch in real checks.
  - Source: #1463, spec 110
