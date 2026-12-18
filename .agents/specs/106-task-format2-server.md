# 106 작업 형식 2를 서버가 읽고 쓰고, 상태를 계산한다 (M1-1)

상위 목표: [작업 기반 흐름](../goals/2026-12-16-flow-reports.md)

설계 정본: [명세 102](102-flow-reports-design.md) 절 1(본문 관례) · 2(저장 모양) · 3(만드는 때와 1절) · 4(실행 기록) · 5(MCP 도구) · 7(상태 계산) · 11(Parallel Change ① · ②). 이 파일은 그 절을 가리키고 다시 적지 않는다. 맡은 항목은 [대응표](../notes/2026-12-18-m1-split-coverage.md)에 있다.

**목표.** 서버가 `format: 2` 작업 파일을 읽고, 에이전트가 MCP로 보고와 실행 기록을 쓰며, 작업 상태를 저장하지 않고 계산한다. 화면은 이 조각에서 바꾸지 않는다.

**바꿀 것.** PR 둘로 나눈다(Parallel Change의 ① · ②와 같다).
- PR 1 (읽기 · 상태 계산, ①): 
  - `packages/core`: 형식 2 계약(다섯 절 · 머리말 칸 · `claims` · `next`)과 상태 계산 함수(사유 목록 + 대표 상태). 지문 비교 결과는 입력으로 받는다(107이 채운다).
  - `apps/server/src/tasks.ts`: 형식 2 읽기. 옛 형식 읽기는 그대로다.
- PR 2 (쓰기 · 도구 · 스위치, ②):
  - `apps/server/src/tasks.ts` · `routes/tasks.ts` · `mcpTasks.ts` · `mcp.ts`: `report_task` 새 계약, `record_run`과 `<id>.runs.jsonl`, `read_task` 넓히기, `add_task`를 앱 안 연구 대화에서 빼기, 도구 표시 나누기.
  - 스위치 `workbench/research.yaml`의 `task-format: 2`.
  - `apps/server/src/agentChanges.ts`: MCP 밖 직접 쓰기 검사(1 · 5절 · 판정 칸).
  - `apps/server/src/routes/agentFileCommits.ts`: 새 쓰기 라우트를 에이전트 커밋 목록에 더한다.
  - `apps/server/src/mcpInstructions.ts` · `mcpTasks.ts`의 도구 설명과 작업 규칙 글(절 1의 본문 관례).
  - `docs/repo-format.md` §7과 소개.

**완료 조건.**
- C1. 서버가 형식 2 파일을 읽는다: 다섯 절, 머리말 칸, `claims`, `next`. 근거 `kind`의 저장값은 `run` · `lit` · `reason` · `user` 넷이고 다른 값은 오류다. 머리말 칸의 자리가 절 2와 같다(그대로 둔 칸 · 본문 1 · 2 · 4절로 옮긴 칸 · 주장으로 옮긴 `judged` · 없앤 칸 · 머리말에 남긴 `next`). 옛 형식 파일은 지금처럼 읽힌다(옛 `state`는 화면 상태로, `plan-by`는 `user`로). 시험: 두 형식의 예시 파일과 칸 갈래마다 하나.
- C2. 상태 계산이 명세 102 절 7의 표와 같다: 대표 상태 여덟, 5와 6의 경계, 「끝남」의 조건, 닫은 작업, 재보고. 시험: 경우마다 하나. 계산은 작업 파일과 지문 비교 결과만 받고 대화 상태를 읽지 않는다(시험: 대화 저장소 없이 돈다). `state`를 파일에 쓰지 않는다.
- C3. `task-format: 2`가 없는 저장소는 새 작업을 옛 형식으로 만들고, 있는 저장소는 형식 2로 만든다. 켜기 전 조건(105가 두 맥에 깔림)을 PR 설명의 점검 줄에 적는다.
- C4. `report_task`가 절 5의 계약대로 돈다: 보낸 칸만 고침, 보낸 절은 그 절 본문을 통째로 바꿈, `next`와 주제 후보 네 칸(`near` · `gap` · `rests[]` · `first`), `claims.add` · `claims.update`의 전부 아니면 전무, 서버가 주장 id를 매김, `negative`는 「안 됨」 하나(「없다」 주장인지와 그 `condition`은 서버가 검사하지 않음), 판정 · 지문 · `from` · `plan-by` · 상태 칸 거절, `baseHash` 규칙과 `userChanged`, 응답 모양, `result-at`을 적는 때. 시험: 규칙마다 하나.
- C5. 사용자 구역을 지킨다: 1절은 `plan-by: none`일 때 한 번만 받고, 5절은 늘 거절한다. 쓰기 뒤 1 · 5절의 바이트가 같다. 절이 없거나 겹치거나 순서가 다르면 거절한다. `pnpm agent:check`가 MCP 밖에서 1 · 5절이나 판정 칸을 고친 변경을 오류로 알린다(쓴 뒤 알림. 쓰기 전에 막지 않는다).
- C6. 작업은 「프로젝트 + 대화」마다 하나만 생긴다(시험: 첫 보고와 첫 `record_run`을 동시에 보낸다). 작업 id는 절 2의 규칙을 따르고 만든 뒤 바뀌지 않는다. 앱 밖 에이전트는 `taskId`로 고치거나 새로 만든다. `chat`은 만들 때와 「새 대화에 맡기기」 때만 적히고, 앱 밖 에이전트와 `add_task` 인계로 생긴 작업은 비어 있다.
- C7. `record_run`이 절 4 · 5의 계약대로 돈다: 덧붙이기만, `requestId` 멱등, 서버가 실행 id와 사실 값(커밋 · `dirty` · 환경 · 작업물 판과 sha)을 채움, 결과 1,000자 · Lean 출력 16KiB 한도와 넘을 때의 처리, `checks{taskId, runId, result: match | mismatch | unable, criterion?, diff?}` · 원래 실행의 선택 칸 `compare` · `supersedes`, 닫은 작업에도 덧붙임, 줄마다 `format: 1`. 시험: 규칙마다 하나.
- C8. `read_task`가 id 없이 지금 대화의 작업과 5절 의견 · 주장별 의견 · 실행 기록을 돌려준다. `add_task`는 앱 안 연구 대화의 도구 목록에 없다. 보고와 실행 추가의 도구 표시가 다르다. 쓰기 도구는 `report_task` · `record_run`이고 `record_review`는 110이 더한다.
- C9. 판정한 주장을 에이전트가 고쳐도 판정과 지문이 남는다. 「의견 보내기」를 받은 주장을 고치면 판정이 `history`로 내려가고 판정 대기가 된다. `replaces`가 옛 주장에 `replaced-by`를 적는다. `history`는 덧붙이기만 한다.
- C10. 닫은 작업은 `report_task`를 거절하고 「사용자가 닫음」을 돌려준다.
- C11. 도구 설명과 작업 규칙 글이 절 1의 본문 관례(과정의 모양 · 검색 기록 · 버린 근거 · 주제 탐색 · 「제목이 한국어면 `slug`」)를 담는다. 서버는 절 안의 모양을 검사하지 않는다.
- C12. 에이전트의 새 쓰기(형식 2 보고 · `runs.jsonl`)가 새 파일이어도 에이전트 이름으로 커밋된다(시험: 추적하지 않는 새 파일).
- C13. `docs/repo-format.md` §7과 소개가 형식 2를 적는다. `pnpm type-check` · `pnpm test` 통과.

**하지 않을 것.**
- 화면을 바꾸지 않는다(107 · 108). 판정 · 지문 쓰기를 넣지 않는다(107).
- 옛 형식 파일을 저절로 바꾸지 않는다(113). 옛 쓰기 길을 지우지 않는다(Parallel Change ③, M1 뒤).
- `record_review`와 검산 대화의 가림을 넣지 않는다(110).
- 주장 사이 관계 칸(`dependsOn`)을 두지 않는다(M2).

**건드릴 영역.** 고위험 파일 없음(`highRisk.ts` 목록 기준). 저장 형식(`docs/repo-format.md` §7 · `workbench/tasks/`)에 새 형식을 더한다. 있는 파일은 옮기지 않는다. 열린 PR #1329가 `mcpInstructions.ts`를 고친다: 그 뒤에 한다.

**의존.** 105(스위치를 켜는 조건). PR 1은 105 없이 합칠 수 있다.

**정한 것 (12/18 사용자 「추천대로」, 글은 명세 102의 그 절).** MCP 밖 직접 쓰기 검사는 쓴 뒤 알린다(절 2). 근거 `kind`의 저장값(절 2). `negative`는 「안 됨」 하나(절 2 · 6). `checks`의 모양과 `compare`(절 4 · 5 · 10).

**빈칸 (문서로 정할 수 없음).**
- 「문헌 겹침 / 긴장」 태그의 자료: 목표의 「부품 셋」에 쓰임으로 나오지만 근거 칸에 적는 자리가 없다.

**승인.** 2026-12-18, 사용자가 이 명세의 글 전체를 대화에서 본 뒤: 「이 글로 승인」
