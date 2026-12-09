# 규칙 점검

에이전트에게 지우는 규칙과 검사를 늘 의심하고, 꼭 필요한지 확인하는 절차다 (2026-11-27 사용자 결정).
실험 기능(단체방 · 토론 · 흐름처럼 해 보는 중인 것)도 같은 목록 · 같은 차례로 다룬다: 해 보고 좋으면 남기고, 별로면 이유를 남기고 되돌린다 (같은 날 사용자 결정).
앱의 소개 › 실험 · 에이전트 규칙(두 쪽, 12/1 쪽 이름 「연구」 → 「실험」)이 이 목록을 표로 보이고, 결정을 기다리는 줄은 알림 「답할 것」에 뜬다.
다시 볼 날이 된 줄(지켜보는 실험, 결정을 기다리는 실험 · 규칙)은 알림 「새 소식」에 한 줄이 뜬다(12/1, 주황 수 · 배너 없음, 읽으면 빠짐).
모델이 나아지면 예전에 필요했던 규칙이 짐이 된다. 규칙은 쌓이기만 하기 쉬우므로, 규칙마다 효과를 잴 방법과 다시 볼 날을 같이 둔다.

## 목록

`registry.json`에 규칙 · 실험 하나가 한 항목이다. 모양은 `packages/core/src/contract/rules.ts`가 검사하고(`pnpm test`의 `apps/server/src/ruleRegistry.test.ts`), 계산은 `apps/server/src/ruleRegistry.ts` 하나를 화면과 `pnpm agent:rules`가 같이 쓴다.

| 칸 | 뜻 |
| --- | --- |
| `id` · `rule` · `where` | 이름, 한 줄 내용, 어디에 적혀 있거나 무엇이 검사하는지 |
| `kind` | `safety`(비밀값 · 고위험 합치기 · 저장 공간 같은 사고 막기) · `quality`(코드 · 화면 품질) · `process`(일하는 차례) · `format`(글의 모양) · `experiment`(실험 기능) |
| `audience` | 규칙의 대상: `uses`(앱을 쓰는 에이전트, 연구 저장소에서 일함) · `fixes`(앱을 고치는 에이전트) · `both`. 규칙은 반드시, 실험은 적지 않음 |
| `enforce` | 규칙을 지키게 하는 방식: `prompt`(글: 지시문으로 주고 지키기를 기대함) · `code`(앱 · 검사가 막음) · `both`. 규칙은 반드시 |
| `toCode` | 글로만 지키는 규칙을 코드로 옮길 길 (있으면) |
| `gauge` | 잴 것을 말로 (git으로 셀 수 없는 것). 실험은 반드시 |
| `since` · `why` | 언제 무엇 때문에 생겼는지 |
| `measure` | 잴 것. `attest`: 이 규칙 때문에 커밋 메시지에 쓰는 줄(정규식), `touch`: 이 규칙이 지키는 파일. 없으면 `null` |
| `review` | 다시 볼 날. 새 규칙은 30일 뒤, 효과를 확인한 규칙은 60일 뒤 |
| `verdict` · `note` | 지금 판단(`keep` 유지 · `relaxed` 완화 · `removed` 없앰 · `ask` 결정 필요 · `watch` 지켜봄 · `hold` 보류 · `reverted` 되돌림)과 근거. 보류 · 되돌림 · 없앰은 알리지 않고, 되돌림 · 없앰도 줄은 지우지 않는다(화면에서 접힘) |
| `en` | 영어 화면에 보일 글: `rule` · `why` · `where` · `note`(있으면 `gauge` · `toCode`)의 영어. 소개 › 실험 · 에이전트 규칙, 알림 종, 홈 달력이 영어 화면에서 이것을 보인다(12/2). 새 줄을 더하거나 글을 고치면 함께 고친다 |

결정을 기다리는 줄(`ask`)에 사용자가 화면에서 누른 답(「진행」 · 「그대로 두기」)과, 다시 볼 날이 된 지켜보는 실험 줄의 답(「그대로 두기」 · 「나중에 다시」, 12/1)은 개인 저장소 `feedback/rules.yaml`에 남는다(`answer: 진행 | 그대로 | 나중에`). 「나중에」는 그 답의 14일 뒤에 다시 알리고, 그만두는 것은 사용자가 말로 정한다(11/29). 다시 볼 날 뒤에 한 답만 그날의 답으로 보므로, 반영하며 `review`를 옮기면 새 날에 다시 알린다. `pnpm agent:rules`가 답을 보이면(맥에서는 개인 저장소 사본을 저절로 읽고, 다른 곳은 `--answers <피드백 폴더>`) 그대로 반영하는 PR을 올리고 `verdict`를 고친다.

## 차례

1. **새 규칙을 더할 때**: 목록에 한 줄을 더한다. 이유와 잴 것을 못 적으면 규칙이 아니라 이번 한 번의 지시다. 기계가 판정할 수 있으면 글로 적기보다 검사나 앱 기능으로 만든다(에이전트가 외울 것을 줄인다).
2. **다시 볼 때**: `pnpm agent:rules`(기본 30일)가 다시 볼 날이 지난 규칙과 커밋의 25% 넘게 의례 줄을 쓰게 하는 규칙을 알린다. 매달 한 번, 그리고 에이전트의 모델이 바뀐 주에 돌린다.
3. **판단**: 알린 규칙마다 막은 것(CI 실패 가운데 진짜 문제를 잡은 것, 사고)과 치른 것(의례 줄, 숫자만 고친 커밋, 기다린 시간)을 본다.
   - 막은 것이 있다 → `keep`, `review`를 60일 뒤로.
   - 막은 것이 없고 치른 것이 있다 → 풀자고 사용자에게 제안하고, 허락받으면 `relaxed` · `removed`.
   - 자료가 모자라다 → `watch`, 무엇을 더 잴지 `measure`에 적는다.
   - 실험: 효과가 있다 → `keep`. 사용자가 멈췄다 → `hold`. 효과가 없다 → 되돌리자고 제안하고(`ask`), 허락받으면 기능을 되돌리는 PR과 함께 `reverted`와 이유. 실험의 다시 볼 날은 `pnpm agent:rules`와 소개 › 실험의 표, 알림 종의 「새 소식」이 알리기만 하고, 지났다고 PR을 막는 검사는 없다(11/29).
4. **안전 규칙**(`safety`)은 효과가 보이지 않아도 사용자 허락 없이 풀지 않는다. 사고는 드물게 일어나서 몇 주의 이력으로는 효과를 잴 수 없다.
5. **푸는 PR**에는 전후 수(의례 줄 비율, 실패 수)를 적고, 고위험 영역(`scripts/ci/` 등)이면 독립 검토와 브리핑 뒤 사용자 승인으로 합친다.

## 실험 기능의 울타리

화면 · 서버 곳곳에 걸린 실험(지금은 흐름)은 목록의 `code:`에 그 기능이 가진 파일(`owns`, `*`는 `/` 밖의 아무 글자)과 그 파일을 불러도 되는 바깥 파일(`seams`, 이음매)을 적는다 (2026-11-27 사용자 결정 "실험 기능은 단계별로 켜고 끄고, 별로면 깨끗이 떼어 낸다"). `pnpm test`의 `scripts/ci/check-experiments.mjs`가 본다. 실험이 아니어도 끌 수 있게 가르는 기본 확장(지금은 피드백, 규칙 줄 `feedback-fence`)은 같은 칸을 적고 같은 검사를 받는다(2026-11-30 결정 9 A, `.agents/notes/designs/2026-11-28-plugin-frame.md` 9.5). 그런 규칙 줄은 `enforce`를 `code`로 적는다.

- 이음매가 아닌 파일이 실험 파일을 import하면 실패한다(`tsImport('…')`, 이음매가 `export *`로 다시 내보낸 이름을 가져오는 것 포함). 그 자리가 꼭 필요하면 `seams`에 더하고, 아니면 이미 있는 이음매를 거친다. 끄거나 지울 때 고칠 코드 연결이 이 목록이다.
- 이음매가 더는 실험 파일을 부르지 않거나, `owns`의 무늬에 맞는 파일이 없으면 실패한다(목록이 낡지 않게).
- 날짜는 보지 않는다(2026-11-29 사용자 결정 "실험 단계인 기능은 내가 판단한다, 태그로 적어 두기만"). 실험 줄의 다시 볼 날(`review`)이 지나도 이 검사는 실패하지 않고 미리 알리지도 않는다. 남길지 없앨지는 사용자가 말로 정하고, 그때 `verdict` · `note`와 그 기능 이름표의 `stage`(설정 › 기능의 태그: 실험 · 베타, 안정이면 태그 없음)를 고친다.
- 테스트 파일은 부르는 쪽으로 세지 않는다. import가 아닌 연결(주소 · 페이지 이름 같은 문자열, 화면 그림 목록, `package.json`의 명령)은 세지 않으니, 지울 때는 `problems` 같은 이름도 찾아본다.

### 흐름: 검사가 세지 않는 연결 (2026-11-27)

흐름의 import 이음매는 셋(서버 등록부 `apps/server/src/plugins/index.ts`, 화면 등록부 `apps/web/src/plugins/index.tsx`, CSS 차례 때문에 남긴 `apps/web/src/main.tsx`)이다. 흐름 파일은 이름표 · 근거 세기를 `@rw/core/plugins/flow`에서, 화면 호출은 `./api/problems`에서 직접 가져온다(본체 `api.ts` · core `index.ts`는 다시 내보내지 않는다). 흐름을 떼어 낼 때는 아래 글자 연결도 고친다.

- 서버: `watcher.ts`(흐름 파일 알림), `changes.ts`(변경 기록의 흐름 항목), `routes/recordsPublish.ts`(자동 올리기의 `problems`), 에이전트 도구 이름 목록 `agentPolicy.ts`(고위험 영역) · `agentAcp.ts` · `agentRunner.ts`, 안내문 `mcp.ts` · `agentStatus.ts`, 연구 목록 계약 `packages/core/src/contract/research.ts`의 흐름 수.
- 화면: 주소 `router.ts`, 화면 캐시 키 `queries.ts`, 탭 `workspaceTabs.ts` · `App.tsx` · `appCrumbs.ts`, 파일 나무 `FileTree.tsx`, 변경 화면 `ChangesPage.tsx`, 홈 카드 `HomePage.tsx`, 알림 종 `NoticeBell.tsx`, 프로젝트 정보 `ProjectInfoPage.tsx`, 폰 차례 `phone/PhoneTurns.tsx`, 연구 알림 타입 `api/research.ts`.
- 그 밖: 화면 그림 목록 `scripts/shots/screens.mjs` · `scripts/shots/changes.mjs`, `package.json`의 `agent:problem`, 예제 `fixtures/**/workbench/problems/`.

### 피드백: 이음매와 검사가 세지 않는 연결 (2026-11-30)

화면 요소를 지목하는 것(`elementPicker.tsx`, `uiNames.*`)은 본체이고, 피드백(쌓기 · 모아 보기 · 처리)은 끌 수 있는 기본 확장으로 가르기로 했다(11/28). 코드는 아직 옮기지 않았고, 처음 이음매 26곳은 지금 코드가 피드백 파일을 부르는 곳을 그대로 적은 것이다. 실제로 끌 수 있게 만들 때 줄일 곳이다.

- 이음매 26곳(무리별): 서버 등록과 시작(`app.ts` · `server.ts`), 에이전트 대화 · 중앙(`agentCentral.ts` · `agentCentralReview.ts` · `agentChatsBase.ts` · `agentPrompts.ts` · `routes/agentChats.ts` · `mcpChats.ts`), 두 컴퓨터 합치기(`personalRepo.ts`가 `feedbackMerge.ts`를 부름, 고위험 영역), 피드백 계약에 들어 있는 기록 올리기 타입(`routes/recordsPublish.ts` · `routes/sync.ts` · 화면 `api/comments.ts` · `api/research.ts`), core 계약과 묶음(`contract/agentChats.ts` · `index.ts`), 화면(`App.tsx` · `globalPages.tsx` · `main.tsx`의 CSS · `api.ts` · `AgentSettings.tsx` · `AppLinkText.tsx` · `NoticeBell.tsx` · `aboutFigures.tsx` · `phone/PhoneTurns.tsx` · `phone/turns.ts`), 지목 쪽 본체가 피드백을 부르는 곳 하나(`uiNames.ts`가 `feedbackJump.ts`의 `parseUiPath`를 부름).
- 검사가 못 보는 import: `api.ts`의 `api` 묶음에 펼친 피드백 호출(`api.addFeedback` 등: `AboutFix.tsx` · `AboutHistorySide.tsx`, `api.personalRepo`: `ReposPage.tsx`)과 `export type { … } from`으로 다시 내보낸 타입(`FeedbackItem`)은 이름으로 세지 않는다. core 묶음(`@rw/core`)에서 피드백 이름을 가져오는 화면은 `feedbackBuckets.ts`를 거친다.
- 글자 연결: 서버 `appupdate.ts` · `watcher.ts` · `routes/settings.ts` · 기기 중계(`deviceServer.ts` · `serverRelay.ts` · `routes/devices.ts`), 도구 이름 `agentPolicy.ts`(고위험 영역) · `mcpToolKinds.ts`, 설정 계약 `packages/core/src/agent-settings.ts` · `contract/settings.ts`. 화면 주소 `router.ts`, 화면 캐시 키 `queries.ts`, 중앙 `centralBoard.ts` · `CentralChat.tsx`, `appLinks.ts`, `SetupChecklist.tsx`, `TopBar.tsx`, 소개의 피드백 쪽(`apps/web/src/about/feedback/`). 그 밖: 그림 목록 `scripts/shots/`, `package.json`의 `agent:feedback`, 규약 `docs/feedback/`.

## 첫 점검 (2026-11-27)

커밋 784개 · PR 754개 · 11/19–11/26 CI 400번(실패 35번 중 19번 분류)을 봤다. 결과와 판단은 `registry.json`의 `note`에 있다.
