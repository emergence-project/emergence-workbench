---
area: [대화, 앱 문서]
goal: 2026-12-24-vision
summary: "앱을 고치는 대화를 앱 화면에서 클라우드에 맡기고, 결과를 PR로 받아 이 컴퓨터에서 확인하고 합칩니다."
---
# 154 앱을 고치는 대화를 클라우드에서도 한다

## 1. 목표

이 컴퓨터의 자리가 모자라도 앱을 고치는 대화를 기다리지 않고 시작한다. 앱 화면을 떠나지 않는다.

## 2. 배경

동시에 도는 대화 수는 이 컴퓨터의 메모리와 CPU로 정해진다. 사용자는 대화 10개로 모자란다고 했다. 클라우드의 대화는 이 컴퓨터의 자리를 쓰지 않는다.

## 3. 변경

- 새 대화의 「대화 도는 곳」에 클라우드(Claude · Codex · Antigravity)를 더한다. 지금은 Claude만 고를 수 있다. Codex는 시험한 뒤에 켜고, Antigravity는 맡기는 길을 찾지 못했다.
- 줄 선 대화의 카드에서 「클라우드에서 하기」로 옮긴다.
- 맡기면 앱이 터미널에 명령을 넣는다. 사용자가 Enter를 누르면 Claude의 일반 클라우드 대화가 열린다. 정기 작업은 쓰지 않는다. 누르기 전에는 보낼 글을 보거나 이 컴퓨터에서 하기로 되돌린다.
- 사용자가 직접 연 앱 수정 대화의 글과 정해 둔 작업 지시만 보낸다. 이메일 · 열쇠 · 폴더 경로 · 연구 프로젝트 이름이 든 글과 첨부, 중앙이나 앱이 연 대화는 보내지 않는다.
- 결과를 확인하기 전까지 그 대화에 이어 쓴 말도 클라우드로 간다. 같은 것이 들어 있으면 보내지 않는다.
- 결과는 PR로 받는다. 일하는 동안은 초안 PR이고, 한 일 · 다음 · 물어볼 것을 대화의 카드에 보인다. 「확인하고 합치기」를 누르면 이 컴퓨터의 에이전트가 확인하고 지금의 관문으로 합친다.
- 다른 곳에서 만든 브랜치를 이어받은 대화는 모두, 이 컴퓨터에서 확인했거나 올린 커밋만 합친다. 클라우드의 결과만이 아니라 다른 에이전트의 일을 이어받은 때도 같다.
- 피드백을 정기 작업에 맡기던 「클라우드에서 처리」 스위치를 없앤다.

## 4. 정할 것

없음. 계정은 이 컴퓨터의 Claude Code 기본 로그인을 쓴다. 따로 연결할 것은 없다.

## 5. 위험

- 클라우드는 이 컴퓨터의 기본 로그인의 한도를 쓴다. 자리는 늘지만 한도는 늘지 않는다.
- 대화가 도는 컴퓨터의 화면에서만 맡길 수 있다. 폰이나 다른 컴퓨터에서는 Enter를 누를 터미널이 없다.
- 클라우드가 PR을 올리려면 이 저장소에 Claude GitHub App이 있어야 한다. 앱은 클라우드의 일을 멈추지 못하고, 클라우드가 스스로 합치는 것을 미리 막지 못한다. 합쳐졌으면 알린다.
- 피드백을 맡기던 claude.ai의 옛 정기 작업은 스위치를 없애도 멈추지 않는다. 사용자가 claude.ai에서 직접 지워야 멈춘다.
- 잠긴 글인 스킬 `rw-feedback`과 소개 `agents/central-rules.md`에 옛 스위치의 설명이 남는다. 고치려면 사용자의 허락이 따로 필요하다.
- 고위험 파일 `apps/server/src/appPasswordGuard.ts`에서 클라우드 연결의 두 줄을 뺀다. 연결 창이 없어져 비밀번호를 물을 일이 없다. 시험 `apps/server/src/chatShelf.test.ts`는 상태 이름만 맞춘다.
- 고위험 파일 `apps/server/src/appTake.ts`와 `apps/server/src/appWorktreeRewind.ts`에 이어받은 브랜치의 커밋을 합치기 바로 앞에서 보는 확인을 더한다. 합치기를 더 막기만 한다. 그 시험은 고위험 파일 `apps/server/src/appTake.test.ts`에 더한다.
- 고위험 파일 `apps/server/src/agentFeedbackTick.ts`는 주석 한 줄만 지운다. 동작은 바뀌지 않는다.

## 6. 확인할 것

대화 하나를 클라우드에 맡겨, PR과 결과가 그 대화로 돌아오는 것. 12/28에 작은 수정 하나를 앱에서 맡겨, 대화가 열리고 이어 말하기가 되고 정해 준 브랜치로 PR(#2046)이 오는 것을 봤다. 남은 것은 결과를 확인하고 합치는 것과, 초안 PR의 소식이 카드에 보이는 것이다.

## 7. 작업 계획

PR 셋. #1863과 여는 방법을 정기 작업에서 터미널의 Enter로 바꾼 #2028은 합쳤다. 셋째 PR은 일하는 동안의 소식을 카드에 보인다(`cloudNews.ts`).

- 서버: `agentCloud.ts`(보낼 글 두기 · 결과 보기 · 확인하고 합치기), `cloudLink.ts`(터미널에 넣을 명령 · 보내기 전 검사 · 이어 말하기), `cloudWatch.ts`(열린 대화의 주소 읽기), `routes/agentCloud.ts`, `routes/terminal.ts`.
- 화면: `CloudChat.tsx`(고르는 줄과 카드), `cloudName.ts`, `ChatHere.tsx`(「대화 도는 곳」). 연결 창 `CloudConnect.tsx`는 없앤다.
- 옛 스위치: 설정의 줄, 서버의 길, `feedback/cloud.yaml`에 쓰는 코드를 없앤다. 있는 파일은 지우지 않고 시간대만 읽는다.
- 소개와 화면 그림을 함께 고친다.

## 8. 완료 조건

- [x] C1. 사용자가 고르고 터미널에서 Enter를 누르지 않으면 아무것도 보내지 않는다 (시험)
  - 근거: #2028 · `apps/server/src/agentCloud.test.ts`
- [x] C2. 이메일 · 열쇠 · 폴더 경로 · 연구 프로젝트 이름이 든 글과 첨부는 보내지 않는다 (시험)
  - 근거: #1863 · `apps/server/src/agentCloud.test.ts` · `apps/server/src/cloudLink.test.ts`
- [x] C3. 대화가 열리면 보낼 글을 지워, 같은 명령을 다시 돌려도 둘이 되지 않는다 (시험)
  - 근거: #2028 · `apps/server/src/agentCloud.test.ts`
- [x] C4. 클라우드의 대화는 동시 실행 수에 들지 않는다 (시험)
  - 근거: #1863 · `apps/server/src/agentCloud.test.ts`
- [x] C5. 결과는 PR의 검사가 끝난 뒤 한 번 알리고, 새 커밋이 오면 다시 알린다. 검사가 30분이 지나도 끝나지 않으면 먼저 알리고, 끝나면 그 결과를 한 번 더 알린다 (시험)
  - 근거: #1863 · `apps/server/src/agentCloud.test.ts`
- [x] C6. 합치기는 이 컴퓨터의 에이전트가 확인한 뒤 지금의 관문으로만 한다 (시험)
  - 근거: #1863 · `apps/server/src/agentCloud.test.ts` · `apps/server/src/appTake.test.ts`
- [x] C7. 앱이 넣은 명령이 연 대화만 그 대화에 잇고(같은 셸에서 다른 명령이 겹치거나 사용자가 직접 열어도), 앱은 명령을 스스로 실행하지 않는다 (시험)
  - 근거: #2028 · `apps/server/src/cloudLink.test.ts`
- C8. 실제 대화 하나가 클라우드에서 PR로 돌아온다 (사용자 확인)
- [x] C9. 이어받은 브랜치는 이 컴퓨터에서 확인했거나 올린 커밋만 합친다 (시험)
  - 근거: #1863 · `apps/server/src/appTake.test.ts`
- [x] C10. 초안 PR은 결과로 알리지 않고 그 소식을 카드에 글자 그대로 보인다. 새 물음은 한 번 알린다. 15분 넘게 PR이 없으면 권한이 없을 수 있다고 알린다 (시험 · 화면 그림)
  - 근거: #2048 · `apps/server/src/agentCloud.test.ts` · 2026-12-29에 main에서 `pnpm shots`의 그림 `agent-cloud-working` · `agent-cloud-question` · `agent-cloud-no-pr`를 찍어 보았다.

## 9. 하지 않을 것

- 피드백을 앱이 저절로 클라우드에 넘기는 것.
- 연구 저장소와 연구 대화, 중앙이나 앱이 연 대화를 클라우드로 보내는 것.
- 여러 계정 가운데 앱이 고르는 것.
- 자리 계산(#1775) · PR 기다림(#1779) · 앱 확인(#1844)의 동작을 바꾸는 것.

## 10. 건드릴 영역

- 고위험: `apps/server/src/appPasswordGuard.ts` · `apps/server/src/agentFeedbackTick.ts` · `apps/server/src/appTake.ts` · `apps/server/src/appTake.test.ts` · `apps/server/src/appWorktreeRewind.ts` · `apps/server/src/chatShelf.test.ts`
- `agentFeedbackTick.ts`는 주석 한 줄만 고친다. `appTake.ts`와 `appWorktreeRewind.ts`에는 막는 확인만 더한다(C9).
- 서버의 대화 코드: `agentChatsBase.ts` · `agentChatsStored.ts` · `agentDebate.ts` · `agentShare.ts` · `routes/agentChats.ts` · `routes/chatPlace.ts` · `routes/context.ts`
- 서버의 터미널: `terminal.ts` · `routes/terminal.ts`(넣은 명령과 출력에서 클라우드 대화의 주소만 찾는다)
- 화면: 새 대화 · 대화 끝의 카드 · 대화 목록 · 「이 대화」 칸 · 자동으로 하는 일의 설정
- 소개: 앱에서 맡기는 대화 · 동시에 도는 대화와 대기 · 자동 처리 · 자동으로 하는 일과 알림 · 에이전트 계정 · 에이전트가 앱을 고치는 길 · 터미널
- 잠긴 글은 고치지 않는다. 스킬 `rw-feedback`과 소개 `agents/central-rules.md`에 옛 스위치의 설명이 남는다.

## 11. 참고

### 확인한 사실 (2026-12-27 · 28)

- `claude --cloud "할 일"`은 사람이 쓰는 터미널에서만 된다. 출력을 파이프로 받으니 거절되었다(12/27 시험). 문서도 `-p`와 함께 쓰면 거절한다고 적는다.
- 앱 안의 터미널에서 사용자가 돌리니 일반 클라우드 대화가 열리고, 대화의 주소를 찍고 끝났다(12/28 시험). GitHub을 연결하거나 `/web-setup`을 하라는 말은 없었다. 출력은 세 줄이다: `Created cloud session: <제목>` · `View: https://claude.ai/code/session_<영문 숫자 24자>?from=cli&m=0` · `Resume with: claude --teleport session_<같은 번호>`.
- 앱에서 맡긴 첫 일은 커밋까지 하고 push가 403으로 막혔다(12/28). 사용자가 GitHub 연결을 고치고 다시 말하게 하니 PR #2046이 왔다. PR의 작성자는 Claude에 연결한 GitHub 계정이다. 클라우드의 답은 앱에 보이지 않아 사용자가 옮겨 적었다.
- `/web-setup`은 쓰지 않는다. 이 컴퓨터의 GitHub 토큰을 클라우드로 보내기 때문이다.
- 이어 말하기는 `claude -p "말" --cloud <대화 번호>`다. 클라우드 대화를 읽거나 멈추는 명령은 문서에 없다.
- 출처: [정기 작업](https://code.claude.com/docs/en/routines) · [클라우드 대화](https://code.claude.com/docs/en/claude-code-on-the-web) · [명령](https://code.claude.com/docs/en/cli-reference)

### 고르지 않은 안

- claude.ai 정기 작업의 API 트리거를 앱이 부르기: #1863에서 만들었다가 #2028에서 바꿨다. 사용자가 원한 것은 일반 대화이고, 정기 작업과 토큰을 따로 만들어야 했다.
- 앱이 가짜 터미널로 `claude --cloud`를 부르기: 제한을 피해 가는 것이고 버전이 바뀌면 깨진다.
- 개인 저장소를 읽는 옛 정기 작업을 넓히기: 비공개 내용을 보내지 않는다는 조건에 맞지 않는다.
- 피드백을 저절로 넘기기: 사용자가 뺐다. 「앱 피드백 시험 말고, 앱 수정을 claude cloude에서 할 수 있으면 되.」

### 사용자가 정한 것

- 계정: 「일단 계정하나만 하자.」 (12/27)
- 옛 스위치: 「정기작업 스위치는 없애고, 내가 클라우드 정기작업도 없앨게.」 (12/27)
- 화면: 시안 넷(시작 · 기다림 · 일하는 중 · 결과)에 「이대로 진행」을 골랐다. 이 명세의 글을 승인한 것은 아니다. (12/27)
- 여는 방법: 「내가 원하는 것은 정기 작업이 아니라 클라우드에서 일반 대화를 하는거야.」 터미널에서 Enter를 누르는 시안 둘에 「이대로 진행」을 골랐다. (12/28)
- 여러 클라우드: 「claude 만클라우드가 있지 않을거야. Codex/antigravity도 있을거야.」 (12/27)

### 미확인

- 클라우드가 초안 PR을 먼저 열고 「진행」 칸을 단계마다 고치는지, 스스로 초안을 푸는지는 다음 실제 대화에서 본다. 풀지 못하면 「상태: 끝」 줄로 알리게 했다. `--model`이 `--cloud`에 듣는지도 모른다.
- Codex의 `codex exec --cloud`는 시험하지 않았다. Antigravity는 프로그램으로 맡기는 길을 찾지 못했다.

### 다시 볼 때

- Codex나 Antigravity에 맡기는 길을 확인했을 때, 계정 하나의 한도가 자주 찰 때.

## 12. 승인

2026-12-28 앱에서 「승인」 단추를 누름 · 글 `edd99bf14b5a` · 칸 `f52e95c5105b`.

없음

견줌: 2026-12-28 · 3eac66baa232bdb27c9268fabfbfda93beba5173 · 글 `094fe0eeb10c4a` · 맞음

고침: 2026-12-28 · 위험 · 완료 조건 · 건드릴 영역에 C9(이어받은 브랜치의 합치기 앞 확인)와 고위험 파일 셋(`appTake.ts` · `appTake.test.ts` · `appWorktreeRewind.ts`)을 더함 · 첫 독립 검토의 고침(#1863)
고침: 2026-12-28 · 완료 조건 C5에 검사가 30분 넘게 걸릴 때의 알림을 더함 · 둘째 독립 검토의 고침(#1863)
고침: 2026-12-28 · 변경 · 정할 것 · 위험 · 확인할 것 · 완료 조건 C1 · C3 · C7 · 건드릴 영역을 정기 작업에서 터미널의 Enter로 바꿈 · 사용자의 말과 시안 선택(#2028)
고침: 2026-12-28 · 완료 조건 C7을 셸이 아니라 명령마다로 좁힘 · 독립 검토의 고침(#2028)
고침: 2026-12-28 · 변경 · 위험 · 확인할 것 · 작업 계획 · 완료 조건 C10에 일하는 동안의 소식을 더함 · 사용자의 말 「그래 진행해.」와 시안 선택
