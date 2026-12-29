---
area: 앱 문서
goal: 2026-12-24-vision
summary: "다른 대화의 PR을 기다리는 피드백을 「#n을 기다림」으로 보이고, 그 자리에서 맡은 대화에 합치기를 요청합니다."
---
# 145 다른 PR을 기다리는 피드백

## 내가 읽을 것

- **변경.** 다른 대화의 PR을 기다리는 피드백은 「#n을 기다림」으로 보인다. 기다리는 동안 단추는 「합치기 요청」 하나다. 누르면 그 PR을 맡은 대화가 합칠 준비를 한다. PR이 합쳐지거나 닫히면 기다리던 대화가 한 번 깨어나 이어서 일한다.
- **정할 것.** 없음. 단추의 수와 이름은 2026-12-26에 시안을 보고 정했다.
- **위험.** 고위험 파일 `apps/server/src/agentFeedbackTick.ts`와 잠긴 글 `.agents/skills/rw-feedback/SKILL.md`(한 줄 더함)를 고친다. 잘못되면 대화를 되풀이해 깨워 토큰을 쓴다. 합치기의 관문과 허락 카드는 고치지 않는다. 그래서 요청한 뒤 고위험 PR은 허락 카드로 묻고, 고위험이 아닌 PR은 지금처럼 합치기 설정에 따라 묻지 않고 합쳐질 수 있다.
- **확인할 것.** 다른 PR을 기다리는 피드백 하나에서 「합치기 요청」을 눌러 본다.

## 에이전트가 읽을 것

**목표.** 사용자가 누른 것이 기다리는 일을 실제로 나아가게 한다. 지금은 「이대로 진행」이 그 피드백의 대화만 깨워, 같은 물음과 진행이 되풀이된다.

**지금의 까닭.**
- 처리 기록에 다른 PR을 기다린다는 칸이 없다. 에이전트는 그것을 물음으로 적고, 화면은 「진행 승인」으로 보인다.
- 피드백 대화와 앱 고치기 대화에는 다른 대화에 말을 보내는 도구가 없다.
- 고위험 PR은 맡은 대화가 `app_merge`를 부를 때 뜨는 허락 카드로만 합쳐진다. 그 대화가 쉬고 있으면 카드가 뜨지 않는다.

**변경.**

- PR 1: 다른 PR을 기다리는 피드백
  - 처리 기록에 칸 `waits_pr`(PR 번호 하나)을 더한다. `feedback_answer`에 같은 이름의 인자를 더한다. 열려 있는 PR만 받고, 아니면 까닭과 함께 거절하고 아무것도 적지 않는다. 칸이 없는 옛 기록은 전과 같다.
  - 차례: `waits_pr`이 있고 그 PR이 열려 있으면 사용자 차례도 에이전트 차례도 아니다. 사용자가 새 말을 보내면 여느 항목처럼 에이전트 차례가 된다.
  - 표의 상태는 「#n을 기다림」이다. 보고서에는 「PR #n이 합쳐지기를 기다립니다. 합쳐지면 이 피드백은 저절로 이어집니다.」와, 그 PR의 제목 · 맡은 대화 · 검사 결과 · 내 허락이 필요한지를 보인다.
  - 표의 「기다리는 PR」 줄에 있는 맡은 대화의 이름을 누르면 그 PR을 만든 대화가 열린다. 여는 단추는 따로 두지 않는다. 앱의 대화가 만든 PR이 아니면 PR의 주소를 여는 링크를 두고, 「합치기 요청」은 보이지 않는다.
  - 「합치기 요청」은 그 대화에 정해진 글을 한 번 보낸다: main과 부딪힌 곳을 풀고, 고위험 PR이면 독립 검토를 받고 `app_merge`를 불러 달라는 글이다. 이 글은 허락이 아니라고 함께 적는다. 단추 옆에는 「바로 합쳐지지 않습니다.」를 둔다.
  - 같은 PR의 같은 커밋에는 한 번만 보낸다. 보낸 뒤에는 단추가 없어지고 「요청했습니다.」가 보인다. 주황 표시도 꺼진다. 그 PR에 새 커밋이 올라오면 단추가 다시 보인다.
  - 기다리는 동안 「의견 보내기」 단추는 두지 않는다. 할 말은 보고서 아래 입력란에 적는다.
  - PR이 합쳐지거나 닫히면 기다림을 풀고, 기다리던 대화를 한 번 깨운다. 닫혔으면 합쳐지지 않았다고 알린다. PR의 상태를 읽지 못한 동안에는 그대로 둔다.
  - 처리 규칙과 앱 소개의 보고서 절에 이 칸을 적는다.

**완료 조건.**

- [x] C1. 열려 있지 않은 PR 번호를 `waits_pr`로 보내면 거절하고 처리 기록이 바뀌지 않는다. (시험)
  - 근거: #1779 · `apps/server/src/feedbackWaits.test.ts`
- [x] C2. PR이 열려 있는 동안 표와 보고서에 「#n을 기다림」이 보이고 「이대로 진행」은 보이지 않는다. (시험 · 그림)
  - 근거: #1779 · `apps/server/src/feedbackWaits.test.ts` · `apps/web/src/feedbackRowState.test.ts` · 2026-12-29에 main에서 `pnpm shots`의 그림 `feedback-wait`를 찍어 보았다. 표와 보고서에 「#234을 기다림」이 있고 「이대로 진행」은 없다.
- [x] C3. 보고서에 그 PR의 제목, 맡은 대화, 검사 결과, 내 허락이 필요한지가 보인다. (그림)
  - 근거: #1779 · 2026-12-29에 main에서 `pnpm shots`의 그림 `feedback-wait`를 찍어 보았다. 「기다리는 PR」 줄에 제목, 맡은 대화, 검사 통과, 내 허락이 필요하다는 말이 있다.
- [x] C4. 맡은 대화의 이름을 누르면 그 대화가 열린다. 앱의 대화가 만들지 않은 PR이면 PR의 주소가 열리고 「합치기 요청」은 없다. (시험)
  - 근거: #1779 · `apps/server/src/feedbackWaits.test.ts` · `apps/web/src/FeedbackWait.test.tsx`
- [x] C5. 「합치기 요청」을 두 번 눌러도 글은 한 번만 간다. 앱을 다시 켠 뒤에도 같다. 누른 뒤에는 「요청했습니다.」가 보인다. (시험 · 그림)
  - 근거: #1779 (요청한 뒤의 화면을 찍어 본 기록) · `apps/server/src/feedbackWaits.test.ts` · `apps/web/src/FeedbackWait.test.tsx`
- [x] C6. 「합치기 요청」은 합치기를 부르지 않는다. 고위험 PR은 전처럼 허락 카드에서 사용자가 허락해야 합쳐지고, 고위험이 아닌 PR은 전처럼 합치기 설정을 따른다. (시험)
  - 근거: #1779 · `apps/server/src/feedbackWaits.test.ts`
- [x] C7. PR이 합쳐지거나 닫히면 기다리던 대화가 한 번만 깨어난다. PR을 읽지 못한 동안에는 깨어나지 않는다. (시험)
  - 근거: #1779 · `apps/server/src/feedbackWaits.test.ts`
- [x] C8. 사용자가 기다리는 피드백에 코멘트를 보내면 에이전트 차례가 된다. (시험)
  - 근거: #1779 · `apps/server/src/feedbackWaits.test.ts`
- [x] C9. `waits_pr`이 없는 기록의 차례는 전과 같다. `docs/feedback/cases.json`이 모두 통과한다. (시험)
  - 근거: #1779 · `docs/feedback/cases.json` · `packages/core/src/feedback-cases.test.ts`
- C10. 실제로 기다리는 피드백에서 「합치기 요청」이 맡은 대화를 깨운다. (사용자 확인)
  - 해 보기: 다른 PR을 기다리는 피드백을 열고 「합치기 요청」을 누르면 맡은 대화가 이어서 일한다 · 화면 #/feedback

**하지 않을 것.**

- 「진행」의 뜻과 저장 방식을 바꾸지 않는다.
- 합치기의 관문 · 허락 카드 · 고위험 PR의 독립 검토를 바꾸지 않는다.
- 다른 PR이 고친 파일을 막는 규칙을 바꾸지 않는다.
- PR 둘 이상을 함께 기다리는 것은 다루지 않는다.

**건드릴 영역.**

- 고위험: `apps/server/src/agentFeedbackTick.ts`
- 잠긴 글: `.agents/skills/rw-feedback/SKILL.md`(6절에 `waits_pr` 한 줄)
- `packages/core/src/feedback-buckets.ts` · `packages/core/src/contract/feedback.ts` · `apps/server/src/feedback.ts` · `apps/server/src/routes/feedback.ts`
- `apps/web/src/FeedbackReport.tsx` · `apps/web/src/feedbackRowState.ts`
- 새 파일: `apps/server/src/agentFeedbackWait.ts`(깨우기 · 요청) · `apps/server/src/prNow.ts`(PR 읽기) · `packages/core/src/contract/feedbackWait.ts` · `apps/web/src/FeedbackWait.tsx`
- `docs/feedback/README.md` · `docs/feedback/cases.json` · `docs/about/feedback/work-spec.md`

**차례.** PR #1736과 명세 142의 PR 1이 같은 파일을 고친다. #1736이 합쳐진 뒤에 시작한다.

**잠긴 글에 넣을 글.** `.agents/skills/rw-feedback/SKILL.md` 6절 끝에:

> 남은 일이 다른 PR을 기다리면 `ask`로 묻지 않고 `waits_pr: <PR 번호>`를 적습니다. 그 PR이 합쳐지거나 닫히면 앱이 맡은 대화를 깨웁니다.

**승인.**

- 2026-12-26, 사용자: 「승인하고 합치기」를 골랐다. 단추 하나 「합치기 요청」으로 고친 명세를 승인하고 PR #1779로 합칠지 물은 카드의 답이다. 잠긴 글에 넣을 한 줄은 같은 날 「모두 예하고, 마무리.」로 먼저 승인했다.

견줌: 2026-12-26 · 17544f607339ef375b77002aff23eb2b8145b34f · 글 `1ba1258fee48ad` · 빠짐 — 잠긴 글 `.agents/skills/rw-feedback/SKILL.md`를 고친다는 것이 「내가 읽을 것」의 「위험」에 없다.
