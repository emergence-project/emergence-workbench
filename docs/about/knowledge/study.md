---
id: study
card: feature
tier: core
status: done
definition: layout/library
component: 공부
title: { ko: 공부, en: Study }
goal:
  ko: 사용자는 공부 주제를 열면 다음에 할 것을 바로 알고, 장마다 읽고 정리한 것을 공부 노트에서 다듬어 개념노트로 옮긴다.
  en: The user opens a study topic, sees at once what to do next, polishes study notes chapter by chapter, and moves settled ones to concept notes.
summary:
  ko: 공부 주제(시험 범위 · 강좌 · 책 · 개념)마다 설명 · 참고 자료 · 목차를 두고, 다음에 할 것과 읽을 것 · 할 일을 위에서 보입니다. 정리는 공부 노트에서 다듬고 안정된 것만 개념노트로 옮깁니다. 주제 하나는 라이브러리의 파일 하나에 계획과 진도만 적습니다.
  en: Keeps a description, references and an outline for each study topic (an exam, course, book or concept), and shows what to do next, read and finish at the top. Notes are polished as study notes, and only settled ones move to concept notes. One topic is one library file holding only its plan and progress.
code:
  - apps/web/src/Study.tsx
  - apps/web/src/StudyList.tsx
  - apps/web/src/StudyTopic.tsx
  - apps/web/src/StudyViews.tsx
  - apps/web/src/StudyDialogs.tsx
  - apps/web/src/StudyParts.tsx
  - apps/web/src/studyDraft.ts
  - apps/web/src/studyMerge.ts
  - apps/web/src/useStudyMerge.tsx
  - apps/web/src/StudyActions.tsx
  - apps/web/src/StudyOutputs.tsx
  - apps/web/src/StudyFile.tsx
  - apps/server/src/studyOutputs.ts
  - apps/web/src/StudyReadAdd.tsx
  - apps/web/src/StudyAddTo.tsx
  - apps/web/src/StudyProblems.tsx
  - apps/web/src/StudySolve.tsx
  - apps/web/src/StudySolveTalk.tsx
  - apps/web/src/QuizAsk.tsx
  - apps/web/src/StudyAnswer.tsx
  - packages/core/src/studyAnswer.ts
  - apps/web/src/StudyTalk.tsx
  - apps/web/src/StudyTalkLine.tsx
  - apps/web/src/StudyKeep.tsx
  - apps/web/src/studyModel.ts
  - apps/web/src/studyData.ts
  - apps/web/src/studyNote.tsx
  - apps/server/src/studyNotes.ts
  - apps/server/src/studyCopy.ts
  - apps/server/src/studyIds.ts
  - apps/server/src/studyTitle.ts
  - apps/server/src/studyLinks.ts
  - apps/server/src/study.ts
  - apps/server/src/studyProblems.ts
  - apps/server/src/mcpStudyProblems.ts
  - apps/server/src/routes/study.ts
  - apps/server/src/agentStudyCard.ts
  - apps/server/src/routes/agentStudyCard.ts
  - packages/core/src/study.ts
  - packages/core/src/contract/study.ts
  - packages/core/src/studyReview.ts
  - packages/core/src/contract/studyProblems.ts
  - packages/core/src/contract/studyCard.ts
  - apps/web/src/ObsidianMarkdown.tsx
  - apps/web/src/api/study.ts
  - apps/server/src/mcpLibraryReads.ts
was: [ext-features/study, ext/study]
---
<!-- ko -->
- 왼쪽 레일의 라이브러리 아래 「공부」에서 엽니다. 주제 하나는 시험의 범위 전체, 강좌 하나, 책 한 권, 또는 연구하다 막힌 개념 하나입니다.
- 왼쪽 탭은 「공부」와 「목록」입니다. 「목록」을 누르면 주제 목록이 열리고 최근에 공부한 주제 다섯이 아래에 펼쳐집니다. 목록에서 다시 누르면 접힙니다.
- 「공부」는 공부 현황입니다. 마지막으로 공부한 주제 셋은 큰 카드이고, 나머지는 「다른 주제」의 작은 카드입니다. 여섯을 넘으면 「n개 더 보기」가 목록을 엽니다. 맨 아래에는 최근 7일에 공부한 날, 남은 할 일, 아직 쓰지 않은 노트가 있습니다. 카드의 아래 줄에는 다듬는 중인 공부 노트의 수가 보입니다.
- 주제 목록은 주제마다 긴 블럭 하나입니다. 이름과 설명으로 찾고, 상태(공부 중 · 시작 전 · 멈춤 · 끝냄)로 거르고, 최근 공부 · 이름 · 진도로 정렬합니다. 상태는 앱이 정합니다. 두 주 넘게 쉰 주제는 「멈춤」입니다.
- 카드와 블럭의 ⋯에는 「수정」 · 「보관」 · 「삭제」가 있습니다. 보관 · 삭제는 주제 화면의 머리에도 있습니다. 보관한 주제는 공부 현황과 왼쪽 탭에서 빠지고 목록의 「보관」에 진도 그대로 있으며, 언제든 꺼냅니다. 삭제한 주제는 목록의 「지운 주제」에 15일 있고 그동안 되살립니다. 노트와 참고 자료와 작업물은 지우지 않습니다. 삭제한 주제의 공부 노트는 지식에 확인 전 개념노트로 보이고, 주제를 되살리면 다시 공부 노트가 됩니다.
- 「주제 추가」에서 이름을 적고 「에이전트와 정하기」나 「직접 적기」를 고릅니다. 에이전트는 몇 가지를 묻고 설명과 목차의 초안을 화면에 보입니다. 물음은 건너뛸 수 있고, 「이대로 만들기」를 누르기 전에는 저장하지 않습니다. 정하는 중인 주제는 왼쪽 탭에 「초안」으로 보입니다.
- 개념노트의 「더 보기」에서 「공부 주제로 만들기」를 누르면 그 개념이 주제의 이름이 되고, 주제가 그 노트를 가리킵니다. 대화하다가 막힌 개념도 에이전트에게 주제로 만들어 달라고 할 수 있습니다.
- 주제를 열면 맨 위에 한 줄 설명과 진도, 끝낼 날까지 남은 날이 있습니다. 그 아래 「다음에 할 것」 · 「읽을 것」 · 「할 일」 · 「복습」은 「접기」로 한 줄이 됩니다. 접은 상태는 기기마다 기억합니다.
- 「이어서 하기」는 지금 공부하는 장에서 아직 정리하지 않은 첫 노트로 갑니다.
- 주제를 열면 왼쪽 사이드바의 「목차」 보기에 「주제 설명」, 「참고 자료」, 「문제와 복습」, 목차가 보이고, 가운데에 고른 것의 내용이 보입니다. 다른 주제로 갈 때는 사이드바를 「목록」 보기로 바꿉니다. 사이드바를 닫으면 목차도 함께 닫힙니다. 장을 과목으로 묶을 수 있고, 과목이 둘 이상이면 지금 공부하는 장의 과목만 펼칩니다. 폰에서는 목차를 먼저 보이고, 장을 누르면 내용이 열립니다.
- 「에이전트와 목차 조율」은 바꿀 곳을 대화로 말하는 화면입니다. 에이전트의 제안은 목차에 「제안」 · 「수정 제안」 · 「이동 제안」 · 「제거 제안」으로 표시하고, 「적용」을 눌러야 저장합니다. 제안이 나온 뒤 사용자가 고친 이름 · 설명 · 목차는 덮지 않고 다시 제안받게 합니다. 이 대화에서 새 주제를 부탁하면 있던 주제는 그대로 두고 새 주제의 초안을 냅니다. 있던 장의 상태 · 공부한 날 · 노트는 그대로입니다.
- 장에는 상태(아직 · 읽는 중 · 끝), 학습 목표, 「공부 노트와 작업물」이 있습니다. 노트는 앞부분만 보이고, 누르면 노트 전체가 열립니다. 노트는 개념마다, 장 전체로, 작업물 하나마다 쓸 수 있고, 이름은 사용자가 정합니다. 아직 없는 노트는 「노트 쓰기」로 그 이름의 공부 노트를 만듭니다. 목차에 소문자로 적힌 이름은 그 주제의 장 제목과 학습 목표에 적힌 대문자 표기(LSTM, Hopfield)를 따릅니다. 새 공부 노트는 절 없이 빈 노트로 시작합니다.
- 공부 노트는 공부 안에서 열리고, 지식의 목록 · 지도 · 점검에는 나오지 않습니다. 에이전트가 자기가 쓴 문단을 고치거나 새 글을 더하면 바로 반영되고, 사용자의 문단은 제안으로 고칩니다. 다듬는 중인 수는 목차의 장 줄 오른쪽에 보입니다. 장에서 제거한 공부 노트는 목차 아래의 「장에 없는 공부 노트」에 남습니다.
- 안정된 공부 노트는 ⋯ 「옮기기…」로 지식 라이브러리에 옮깁니다. 그러면 확인한 개념노트가 되고 장의 체크가 켜집니다. 알림에서 되돌릴 수 있습니다. 확인하지 않은 개념노트가 장에 있으면 같은 창에서 공부 노트로 돌릴 수 있습니다.
- 지식에 있는 개념노트를 공부하며 고칠 때는 장의 노트 ⋯ 「공부 노트에서 수정」을 누릅니다. 같은 글의 사본이 공부 노트로 열리고, 반영하기 전까지 지식의 개념노트는 그대로입니다. 장에는 카드 하나가 「수정 중 · 지식에는 아직 반영 안 함」으로 보입니다. 사본의 ⋯ 「옮기기…」에서 바뀌는 글을 보고 「반영하고 확인함」을 누르면 개념노트가 새 글로 바뀌고, 사본은 휴지통으로 갑니다. 알림에서 되돌릴 수 있습니다. 사본을 만든 뒤 개념노트가 바뀌었으면 반영하지 않고 바뀐 글을 보입니다. 필요한 글을 사본에 옮기고 「바뀐 글을 확인했음」을 누르면 반영할 수 있습니다. 원래 개념노트를 지웠으면 사본은 「장에 없는 공부 노트」에 보이고, 장에서 「노트 쓰기」를 누르면 그 사본이 장에 이어집니다.
- 「공부 노트와 작업물」의 노트 아래에는 그 장을 공부하며 만들거나 올린 파일을 카드로 둡니다. 누르면 앱 안에서 열립니다.
- 공부하며 쓰는 파일은 공부 주제가 직접 가집니다. 이 칸에 파일을 끌어다 놓거나, ＋ 다음 「파일 올리기…」로 이 컴퓨터의 파일을 고릅니다. 파일 하나는 200MB까지입니다. 카드에 「이 공부 주제」라고 적히고, 누르면 공부 안에서 열려 프로젝트의 작업물처럼 보고 고칩니다. 이름이 같은 파일을 또 올려도 앞의 것을 덮지 않습니다.
- ＋ 다음 「작업물 고르기…」는 이미 있는 것을 고르는 창입니다. 왼쪽에서 이 공부 주제나 프로젝트를 고르고 오른쪽의 카드를 훑습니다. 프로젝트의 작업물은 프로젝트에 그대로 있고 장은 가리키기만 합니다. 장에서 제거해도 파일은 남아 이 창에서 다시 고를 수 있습니다. 삭제한 작업물은 이름과 「작업물을 찾지 못했습니다」로 보입니다.
- 공부한 개념을 지식에 넣고 싶으면 대화로 말합니다. 에이전트가 공부 노트에서 그 개념만 골라 새 공부 노트로 쓰고, 정리하던 노트는 그대로 둡니다. 지식에 이미 있는 개념이면 그 사본에 씁니다. 대화의 「지식에 넣을 노트」 줄이나 장의 노트를 누르면 노트가 가운데에, 그 대화가 오른쪽에 열립니다. 읽으면서 직접 고치거나 대화로 고쳐 달라고 하고, 노트 아래의 「지식에 넣기…」로 「노트 옮기기」 창을 엽니다. 거기서 「옮기고 확인함」을 눌러야 들어갑니다. 「넣지 않기」를 누르면 지식은 그대로이고 노트는 공부에 남습니다. 넣은 뒤 알림에서 「되돌리기」를 누르면 노트가 공부로 돌아오고, 대화의 줄도 다시 기다립니다.
- 「문제와 복습」에는 오늘 복습할 것, 문제 묶음, 틀린 문제가 있습니다. 「문제 추가」로 기출이나 과제를 적거나, 「에이전트에게 부탁」으로 문제를 받습니다. 에이전트가 낸 묶음에는 「에이전트가 냄」이 붙고, 부탁하지 않으면 내지 않습니다.
- 문제는 하나씩 풉니다. 모양은 앱의 템플릿 다섯입니다: 고르기(맞는 것이 여럿이면 「여러 개 고르기」), O/X, 빈칸, 순서, 짧은 답. 어느 템플릿에나 그림 · 코드 · 식 · 표를 보이는 자료 칸을 답 위에 둘 수 있습니다. 에이전트는 템플릿을 고르고 내용만 채웁니다.
- 답하기 전에는 정답과 풀이가 보이지 않습니다. 앱이 채점하고, 빈칸은 띄어쓰기와 대소문자를 가리지 않으며 틀림으로 나와도 「맞은 것으로」로 바로잡습니다. 짧은 답은 모범 답과 견주어 사용자가 「맞음」이나 「틀림」을 고릅니다.
- 결과는 바로 저장합니다. 머리줄의 뒤로 단추로 나오면 「문제와 복습」에 「풀던 문제」가 보이고, 「이어서 풀기」로 그 자리에서 잇습니다. 마치면 다시 볼 것과 맞힌 것을 나눠 보이고, 틀린 것만 다시 풀 수 있습니다.
- 문제 화면 옆에는 대화가 있습니다. 「힌트」처럼 바로 보낼 말을 누르거나 직접 적으면 지금 푸는 문제가 함께 갑니다. 답하기 전에는 정답을 붙이지 않습니다. 문제를 틀리면 대화에 결과 한 줄이 남고 에이전트가 까닭을 두 번까지 되묻습니다. 두 번 답하거나 「그냥 알려줘」나 「풀이 보기」를 누르면 정답과 풀이가 보이고, 에이전트가 같은 개념을 다른 각도에서 한 번 더 묻습니다. 대화를 닫아 두면 되묻지 않고 바로 보입니다.
- 푸는 동안 에이전트가 더한 문제는 맨 뒤에 이어집니다. 다른 대화에서 문제를 부탁하면 그 대화에 「문제 풀기」 카드가 놓이고, 누르면 그 묶음이 열립니다. 맞는 주제가 없을 때만 대화 안의 퀴즈 카드로 풉니다.
- 틀린 것은 다음 날, 맞힌 것은 3 · 7 · 14 · 30일로 간격을 늘려 다시 나옵니다. 처음 푼 문제는 맞혀도 다음 날 나옵니다. 다시 나올 날보다 먼저 맞힌 것은 날짜를 바꾸지 않습니다.
- 「끝」으로 바꾼 장의 노트도 다음 날부터 복습에 나옵니다. 이름과 학습 목표만 먼저 보이고, 「노트 펼치기」로 확인한 뒤 「기억남」이나 「모름」을 고릅니다. 아직 비어 있는 노트는 나오지 않습니다.
- 주제 설명은 목표 · 범위 · 제외 범위 · 계기 · 현재 수준 · 공부 방법 · 에이전트 지침의 칸입니다. 이 주제 옆에서 새로 여는 대화의 에이전트가 이 글을 먼저 받습니다.
- 참고 자료의 정본은 라이브러리에 한 번만 있고, 주제는 쓰는 자료를 잇기만 합니다. 라이브러리에서 고르거나, PDF 파일을 넣거나, 주소를 적습니다. 파일이 없어 에이전트가 읽지 못하는 자료에는 「파일 없음」이 붙습니다.
- 읽을 것과 할 일은 주제 전체의 목록입니다. 장에 딸린 것에는 장이 적히고, 장이 없는 것도 둘 수 있습니다. 체크하면 바로 저장됩니다.
- 「읽을 것 추가」에서는 참고 자료나 노트를 고릅니다. 노트는 지식 라이브러리와 모든 프로젝트에서 이름으로 찾습니다. 더한 노트는 칩으로 보이고, 누르면 앱 안에서 열립니다. 노트를 옮기거나 제목을 바꾸면 칩도 따라가고, 되돌리면 함께 돌아옵니다. 사용자가 따로 적은 이름은 그대로 둡니다. 없어진 노트는 이름이 흐리게 남습니다.
- 개념노트와 프로젝트 노트, 작업물 탭의 ⋯ 「공부에 추가…」로 있는 공부의 장에 더하거나 새 「모음」을 만듭니다. 모음은 책이나 강의 없이 노트와 작업물로 하는 공부입니다. 노트는 「읽을 것」에, 작업물은 장의 「공부 노트와 작업물」에 들어갑니다.
- 주제 설명 · 학습 목표 · 할 일은 마크다운으로 보입니다. 수식(`$…$` · `$$…$$`), 굵게, 코드, 링크, 코드 블록, 표를 쓸 수 있습니다. 한 줄 설명은 코드 블록과 표를 뺀 나머지를, 장 제목은 `$…$` 수식만 그립니다. 에이전트가 낸 초안과 제안에서도 같습니다. 위의 좁은 칸과 목록에서는 표시를 뗀 한 줄로 줄입니다.
- 학습 목표와 할 일을 적을 때 Shift+Enter는 줄을 바꾸고 Enter는 다음으로 넘어갑니다. 닫지 않은 코드 블록과 `$$` 수식 안에서는 Enter도 줄을 바꿉니다. 주제 설명은 한 줄이 항목 하나이고, 코드 블록 · 표 · `$$` 수식은 윗줄의 항목에 이어집니다.
- 공부한 날은 앱이 적습니다. 장의 상태를 읽는 중 · 끝으로 바꾸거나 장의 항목을 체크한 날입니다.
- 이름 · 설명 · 목차를 고치는 사이 다른 곳에서 같은 주제를 저장했으면, 겹치지 않은 고침은 합쳐 저장합니다. 겹치면 병합 편집기를 열어 저장본과 내 초안을 견주고, 곳마다 고른 뒤 「저장」을 눌러야 저장합니다. 두 글을 언제 · 누가 고쳤는지는 이름 옆에 보이며, 커밋하지 않은 저장본은 누가 고쳤는지 알 수 없어 시각만 보입니다. 어느 쪽이 맞는지는 창 오른쪽의 대화에서 물을 수 있습니다. 충돌이 남은 다른 주제의 초안도 같은 창에서 ‹ ›로 넘기고, 제목을 누르면 이름과 남은 충돌 수를 봅니다. 고치던 글과 고른 것은 창을 닫거나 새로 고쳐도 남습니다. 다른 곳에서 삭제한 장은 저절로 되살리지 않습니다.
- 주제 하나는 라이브러리의 `study/<id>.yaml` 한 파일입니다. 문제와 푼 기록은 그 옆의 `study/<id>.problems.yaml`에, 주제가 가진 파일은 `study/<id>/outputs/`에 있습니다. 주제를 삭제해도 그 파일은 남고, 주제를 되살리면 다시 보입니다. 전에 만든 책과 강의도 저마다 주제 하나로 열립니다. 앱이 모르는 칸은 지우지 않습니다.
- 에이전트는 MCP 도구 `study_chapter`로 주제의 설명 · 자료 · 할 것과, 한 장의 학습 목표 · 읽을 것 · 할 일, 그 장의 노트마다 상태(없음 · 공부 노트 · 빈 틀 · 초안 · 확인함)를 읽습니다. 확인한 뒤 바뀐 노트는 초안으로 세고 그렇다고 적습니다. 읽을 것에 더한 노트는 이름과 주소를 함께 읽습니다. 읽기만 합니다. 주제의 초안과 고칠 안은 `study_propose`로 내고, 사용자가 화면에서 답합니다. 사용자가 부탁한 문제는 `study_problems_add`로 더합니다. 더하기만 할 수 있고, 있던 문제나 푼 기록은 고치지 못합니다. 공부하며 만든 파일은 `output_add`에 공부 주제와 장을 적어 건네고, 그러면 그 장의 카드로 보입니다. 라이브러리의 대화는 사용자가 지식에 넣자고 한 개념의 노트를 `study_note_ready`로 마련합니다. 공부 안에만 쓰고, 지식에 넣지는 못합니다.
### 목적
- 배우는 것을 주제마다 계획하고, 다음에 할 것과 진도를 잃지 않습니다.
### 의도
- 아직 틀릴 수 있는 정리가 지식에 섞이지 않게 공부 노트에서 다듬고, 안정된 것은 연구가 인용하는 개념노트로 옮깁니다.
### 종결 조건
- 사용자는 공부를 실제 연구에 쓴다.
- 사용자는 주제 하나를 장마다 계획하고 진도를 표시한다.
- 사용자는 공부에서 옮긴 개념노트를 연구 노트에서 인용한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 공부의 계획을 앱 밖에서 하는 편이 낫다고 판단할 때.
### 지킬 것
- 공부의 파일에는 계획과 진도(공부한 날 포함)만 적습니다. 정리는 공부 노트에서 다듬습니다.
- 공부 노트를 개념노트로 옮기는 것은 사용자만 합니다. 에이전트는 사용자가 말한 개념의 노트를 공부 안에 마련하기만 하고, 사용자가 그 노트를 읽고 넣습니다.
- 학습 목표는 체크하지 않습니다. 장을 끝낼 때의 기준입니다.
### 결정
- **공부는 확장이 아니라 기본 기능이고, 레일의 라이브러리 아래에 네트워킹과 한 묶음으로 둔다(사용자 결정).** (2026-12-29)
  - 까닭: 공부는 라이브러리의 주목적이 아니면서 지식과 논문을 함께 쓴다.
  - 다시 볼 때: 공부를 거의 열지 않아 레일의 단추가 자리만 차지할 때.
  - 출처: 2026-12-29 대화의 사용자 결정
  - 바꾼 것: 「기본 확장으로 정한다」(2026-11-28, #782)와 지식 왼쪽 목록의 자리(2026-11-10)
- **공부의 첫 화면은 주제로 묶은 현황판이다. 최근 주제 셋은 큰 카드, 나머지는 「다른 주제」의 작은 카드, 모든 주제에 걸친 것은 맨 아래에 둔다(사용자 결정).** (2026-12-29)
  - 까닭: 공부할 것과 공부한 것을 주제마다 한눈에 본다. 같은 카드를 좌우로 넘기는 안은 오래 멈춘 주제가 처음에 보이지 않아 고르지 않았다.
  - 다시 볼 때: 주제가 많아 「다른 주제」가 한 화면을 넘을 때.
  - 출처: 2026-12-29 대화의 사용자 결정
- **공부의 정리는 공부 노트에서 다듬고, 안정된 것만 「노트 옮기기」 창으로 개념노트에 옮긴다. 노트를 쓰는 단위(개념 · 장 · 작업물)는 앱이 정하지 않는다. 장의 노트와 작업물은 「공부 노트와 작업물」 한 칸에 두고, 새 공부 노트는 빈 노트로 시작한다. 있는 개념노트는 사본에서 고쳐 반영하고, 그동안 장에는 카드 하나만 보인다. 에이전트와 지식에 넣을 때는 카드로 묻지 않고, 노트를 보면서 사이드바에서 이야기한다(사용자 결정).** (2027-01-01)
  - 까닭: 지식에 넣을 글은 꼼꼼히 읽어야 해서 카드보다 노트 화면이 맞다. 아직 틀릴 수 있는 글이 지식에 섞이고, 에이전트와 함께 고칠 때마다 제안이 쌓였다. 무엇마다 노트를 쓸지는 사용자의 취향과 주제에 따라 다르고, 개념노트의 절(Definition · Examples)은 장이나 작업물을 정리하는 노트에 맞지 않는다.
  - 다시 볼 때: 옮기지 않은 공부 노트가 쌓이기만 할 때. 옮긴 노트의 절을 다시 나누는 일이 잦을 때.
  - 출처: 명세 175
  - 바꾼 것: 「공부의 정리는 처음부터 개념노트로 쌓는다」(2026-11-04), 「공부 노트는 개념마다 하나다」(2026-12-29), 장에서 노트와 작업물을 따로 둔 차례와 새 공부 노트의 개념노트 틀(2026-12-30)
- **주제 하나는 파일 하나이고, 주제 화면은 위젯 없이 자리를 고정한다. 목차는 왼쪽 사이드바의 「목차」 보기에, 고른 것의 내용은 가운데에 둔다. 읽을 것과 할 일은 주제 전체의 것이라 위에 둔다(사용자 결정).** (2027-01-01)
  - 까닭: 주제를 열면 다음에 할 것이 바로 보이고, 목차와 장의 내용과 노트는 늘 같은 자리에 있다. 사이드바의 「목차」 보기는 제목 두 줄만 보여 비어 있었고, 본문 안의 목차는 폭을 차지했다. 「목록」 보기 아래에 두는 안은 왼쪽 탭이 길어져 고르지 않았다.
  - 다시 볼 때: 책 여럿을 한 주제로 묶어야 할 때. 사이드바를 닫고 공부하느라 목차를 자주 다시 열 때.
  - 출처: 명세 181, 2027-01-01 피드백의 사용자 결정
  - 바꾼 것: 주제 화면 안의 왼쪽 목차 칸(2026-12-30)
- **주제 목록은 표가 아니라 긴 블럭이고, 왼쪽 탭에는 「공부」와 「목록」만 둔다(사용자 결정).** (2026-12-30)
  - 까닭: 주제가 많아져도 왼쪽 탭이 길어지지 않고, 설명과 지금 공부하는 장이 목록에서 보인다.
  - 다시 볼 때: 주제가 많아 블럭으로 훑기 어려울 때.
  - 출처: 명세 181
- **주제의 범위와 목차는 에이전트가 묻고 초안을 내거나 사용자가 직접 정한다. 에이전트의 안은 사용자가 눌러야 저장한다(사용자 결정).** (2026-12-30)
  - 까닭: 시험의 범위나 강좌의 목차를 처음부터 손으로 적지 않아도 되고, 정하는 것은 사용자다.
  - 다시 볼 때: 초안을 거의 고치지 않거나, 거의 늘 버릴 때.
  - 출처: 명세 181
- **공부 현황의 큰 카드 셋은 본문이 좁아도 한 줄에 둔다. 카드가 200px보다 좁아질 때만 둘로, 폰에서는 하나로 놓는다(사용자 결정).** (2026-12-31)
  - 까닭: 둘씩 놓으면 셋째 카드 옆이 비고 「다른 주제」가 화면 아래로 밀린다. 대신 긴 장 이름은 끝이 잘린다.
  - 다시 볼 때: 잘린 이름 때문에 다음에 공부할 것을 알아보기 어려울 때.
  - 출처: 2026-12-31 피드백의 사용자 결정
- **문제와 노트의 복습은 정해진 간격(1 · 3 · 7 · 14 · 30일)으로 하고, 문제는 주제마다 따로 둔 파일 하나에 저장한다(사용자 결정).** (2026-12-30)
  - 까닭: 문제마다 간격을 계산하는 방식(FSRS)보다 단순하고, 푼 기록을 남기므로 나중에 바꿀 수 있다.
  - 다시 볼 때: 오늘 복습할 것이 많이 쌓여 미루게 될 때.
  - 출처: 명세 181
- **공부하며 만들거나 올린 파일은 공부 주제가 직접 가진다. 프로젝트의 작업물은 전처럼 가리키기만 한다. 파일은 장에 끌어 놓거나 「파일 올리기…」로 올리고, 있는 작업물은 프로젝트와 라이브러리를 훑으며 고른다(사용자 결정).** (2027-01-01)
  - 까닭: 강의 슬라이드처럼 어느 프로젝트의 것도 아닌 파일은 장에 둘 수 없었다. 이름으로 찾는 창은 무엇이 있는지 모르면 고르기 어렵다.
  - 다시 볼 때: 한 파일을 여러 주제나 프로젝트에서 함께 써야 할 때. 올린 파일이 커서 라이브러리 저장소가 무거워질 때.
  - 출처: 2027-01-01 피드백과 시안의 사용자 결정
- **문제는 대화의 카드가 아니라 따로 둔 문제 화면에서 풀고, 모양은 앱의 템플릿 다섯으로 정한다. 에이전트는 내용만 채운다. 옆의 대화는 막혔을 때 돕고, 틀렸을 때만 먼저 되묻는다(사용자 결정).** (2027-01-01)
  - 까닭: 문제와 푼 결과는 주제에 남고, 대화가 먼저 말하지 않아야 스스로 떠올릴 수 있다. 틀린 직후의 되묻기는 까닭을 스스로 찾게 한다. 모양이 정해져 있으면 문제마다 화면이 달라지지 않는다.
  - 다시 볼 때: 되묻기를 거의 늘 건너뛰거나, 대화를 닫고 풀 때.
  - 출처: 명세 181

<!-- en -->
- Open it from Study in the left rail, below the library. One topic is the whole scope of an exam, one course, one book, or one concept the user got stuck on in research.
- The left tabs are Study and List. List opens the list of topics and unfolds the five topics studied last. Clicking it again on the list folds them.
- Study is the overview. The three topics studied last are large cards, and the rest are small cards under Other topics; past six, "n more" opens the list. The bottom shows the days studied in the last 7 days, the to-dos left, and the notes not written yet. The lower line of a card shows how many study notes are being polished.
- The list has one long block per topic. Search by name and description, filter by state (studying, not started, paused, finished), and sort by last studied, name or progress. The app sets the state. A topic left for two weeks or more is Paused.
- The ⋯ of a card or block has Edit, Archive and Delete. Archive and Delete are also in the header of the topic screen. An archived topic leaves the overview and the left tabs, stays under Archived in the list with its progress, and can be taken out at any time. A deleted topic stays under Deleted topics in the list for 15 days and can be restored until then. Notes, references and outputs are not deleted. Study notes of a deleted topic show in Knowledge as unreviewed concept notes, and become study notes again when the topic is restored.
- In "Add topic", type a name and pick "Set it up with an agent" or "Write it myself". The agent asks a few questions and shows a draft of the description and outline on the screen. Any question can be skipped, and nothing is saved until "Make it". A topic being set up shows as Draft in the left tabs.
- "Make it a study topic" in the More menu of a concept note names the topic after the concept, and the topic points to that note. The user can also ask an agent in any conversation to make a topic of a concept they got stuck on.
- A topic opens with its one-line description, progress and the days left until it should be finished. Below, Up next, Reading, To do and Review fold into one line with Collapse. Each device remembers that.
- Continue goes to the first note not done yet in the chapter being studied.
- Opening a topic shows About this topic, References, Problems and review, and the outline in the Contents view of the left sidebar, and what the user picked in the middle. To go to another topic, switch the sidebar to its list view. Closing the sidebar closes the outline too. Chapters can be grouped into parts; with two or more parts, only the part being studied is unfolded. On a phone the outline comes first, and a chapter opens its content.
- "Adjust the outline with an agent" is where the user says what to change. The agent's proposal is marked in the outline as Proposed, Edit proposed, Move proposed or Removal proposed, and is saved only with Apply. If the user changed the name, description or outline after the proposal, it is not applied and the user asks for a new one. Asking for a new topic in this conversation leaves the existing topic as it is and brings a draft of the new one. Existing chapters keep their state, days studied and notes.
- A chapter has a state (not started, reading, done), learning goals, and "Study notes and outputs". Only the beginning of a note shows, and clicking it opens the whole note. A note can be about a concept, a whole chapter or one output, and the user names it. "Write the note" starts a study note under the planned name. A name written in lowercase in the outline takes the capitals used in the topic's chapter titles and learning goals (LSTM, Hopfield). A new study note starts empty, without sections.
- Study notes open inside Study and do not show in the Knowledge list, map or checks. An agent's edits to its own paragraphs and its new text apply at once; the user's paragraphs change through suggestions. The number being polished shows at the right of the chapter row in the outline. A study note removed from its chapter stays under "Study notes in no chapter" below the outline.
- Move a settled study note to the knowledge library with ⋯ "Move…". It becomes a reviewed concept note and its chapter is ticked. The notice can undo it. An unreviewed concept note in a chapter can go back to a study note in the same window.
- To change a concept note of Knowledge while studying, use ⋯ "Edit in a study note" on the note in its chapter. A copy of the same text opens as a study note, and the concept note in Knowledge stays as it is until the copy is applied. The chapter keeps one card, marked "Editing · not in Knowledge yet". ⋯ "Move…" on the copy shows the text that changes; "Apply and mark reviewed" puts the new text into the concept note, and the copy goes to the trash. The notice can undo it. If the concept note changed after the copy was made, the copy is not applied and the changed text shows. Bring what you need into the copy and press "I have read the changes"; then it can be applied. If the concept note was deleted, the copy shows under "Study notes in no chapter", and "Write the note" in the chapter links that copy to the chapter.
- Below the notes, "Study notes and outputs" holds the files made or uploaded while studying the chapter, as cards that open inside the app.
- The study topic itself owns the files used for study. Drop a file on this section, or use ＋ and then "Upload a file…" to pick one on this computer, up to 200 MB each. Its card says "This study topic" and opens inside Study, where it is read and edited like a project's output. Uploading another file with the same name does not overwrite the first one.
- ＋ and then "Pick an output…" picks something that is already there: choose this topic or a project on the left and look through the cards on the right. A project's output stays in its project and the chapter only points to it. Removing a file from the chapter keeps it, and it can be picked again in this window. A deleted output shows its name with "Output not found".
- To put a concept you studied into Knowledge, say so in the conversation. The agent takes that one concept from your study notes and writes it as a new study note; the notes you wrote stay as they are. If Knowledge already has the concept, it writes in a copy. The line "Note for Knowledge" in the conversation, or the note in its chapter, opens the note in the middle with that conversation on the right. Read it, edit it yourself or ask for changes, then open the "Move note" window with "Put in Knowledge…" under the note. It goes in only when you press "Move and mark reviewed" there. "Do not put in" leaves Knowledge as it is, and the note stays in Study. "Undo" in the notice after a move brings the note back to Study, and the line in the conversation waits again.
- Problems and review holds today's review, the problem sets and the wrong answers. "Add problem" takes past exam or homework problems, and "Ask an agent" gets new ones. Sets made by an agent say "By an agent", and an agent makes none unless asked.
- Problems come one at a time, in one of the app's five templates: pick one (or several, when more than one is right), O/X, fill in the blank, put in order, and short answer. Any template can show a picture, code, a formula or a table above the answer. An agent picks the template and fills in only the content.
- The right answer and explanation do not show before the user answers. The app grades. A blank ignores spaces and upper or lower case, and an answer marked wrong can be corrected to right. For a short answer, the user compares it with the model answer and picks Right or Wrong.
- Each result is saved at once. After leaving with the back button in the header, Problems and review shows the set being solved, and the user can go on from the same place. At the end the screen lists what to look at again and what was right, and only the wrong ones can be solved again.
- A conversation sits beside the problem. A quick message such as Hint, or what the user types, goes with the current problem. The right answer is not attached before the user answers. After a wrong answer one short line with the result stays in the conversation, and the agent asks back up to twice about the reason. The right answer and explanation show when the user has replied twice or clicks "Just tell me" or "Show the solution", and the agent then asks once more about the same idea from another angle. With the conversation closed they show at once.
- Problems the agent adds while the user is solving join at the end. When problems are asked for in another conversation, a card with "Solve" appears there and opens that set. Only when no topic fits does a quiz card in the conversation take its place.
- What was wrong comes back the next day, and what was right after 3, 7, 14 and 30 days. A problem solved for the first time comes back the next day even when right. Getting one right before its day does not change the day.
- Notes of a chapter set to done also come up for review from the next day. Only the name and the learning goal show first; the user opens the note, then picks Remembered or Forgot. Notes still empty do not come up.
- The description has these fields: goal, scope, out of scope, why it started, current level, how to study, and agent instructions. An agent in a new conversation opened beside the topic gets this text first.
- References live once in the library, and a topic only links the ones it uses. Pick from the library, add a PDF file, or write a URL. References agents cannot read because no file is attached are marked "No file".
- Reading and to-dos are lists of the whole topic. Items of a chapter name that chapter, and items without a chapter are fine too. Ticking a box saves at once.
- "Add reading" picks a reference or a note. Notes are found by name across the knowledge library and all projects. An added note shows as a chip and opens inside the app. When the note moves or its title changes, the chip follows, and undoing brings it back. A name the user wrote stays as it is. A deleted note keeps its name, dimmed.
- ⋯ "Add to Study…" on a concept note, a project note or an output tab adds it to a chapter of an existing topic or makes a new collection. A collection is a study made of notes and outputs, without a book or a course. Notes go to Reading, and outputs go to "Study notes and outputs" of the chapter.
- About this topic, learning goals and to-dos show as Markdown: math (`$…$`, `$$…$$`), bold, code, links, code blocks and tables. The one-line description shows all of these but code blocks and tables, and chapter titles show only `$…$` math. The same goes for an agent's drafts and proposals. The narrow tiles at the top and the lists shorten the text to one plain line.
- When writing a goal or a to-do, Shift+Enter breaks the line and Enter goes on to the next one. Inside an unclosed code block or `$$` math, Enter breaks the line too. In About this topic one line is one item, and a code block, table or `$$` math joins the item above.
- The app records the days studied: a day when a chapter was set to reading or done, or an item of a chapter was ticked.
- If the same topic was saved elsewhere while the name, description or outline was being edited, changes that do not overlap are saved together. If they overlap, the merge editor opens with the saved version and the draft, and nothing is saved until the user has picked for each place and pressed Save. Beside each name is when and by whom it was changed. A saved version that is not committed yet shows only the time. You can ask which side is right in the conversation on the right. Drafts of other topics that still conflict turn as files in the same window. The draft and the choices stay after closing the window or reloading. A chapter deleted elsewhere does not come back by itself.
- One topic is one file `study/<id>.yaml` in the library. Problems and results are beside it in `study/<id>.problems.yaml`, and the files the topic owns are in `study/<id>/outputs/`. Deleting a topic keeps those files, and restoring it shows them again. Books and lectures made earlier each open as a topic. Fields the app does not know are kept.
- With the MCP tool `study_chapter`, an agent reads a topic's description, references and lists, and one chapter's goals, readings and to-dos with the state of each note (missing, study note, empty, draft, checked). A note changed since the check counts as a draft and says so. Notes in the reading list come with their name and address. The tool only reads. It proposes drafts and changes with `study_propose`, and the user answers on the screen. Problems the user asked for go in with `study_problems_add`, which only adds and cannot change existing problems or results. An agent hands over a file made while studying with `output_add`, naming the topic and the chapter, and it shows as a card in that chapter. In a library conversation it gets the note for a concept the user wants in Knowledge ready with `study_note_ready`. That writes inside Study only and cannot put anything in Knowledge.
### Purpose
- Plan what the user learns topic by topic, and never lose track of the next step and progress.
### Intent
- Unsettled writing stays out of Knowledge: it is polished as study notes, and settled notes move to concept notes that research cites.
### Done when
- The user actually uses Study in the user's research.
- The user plans one topic chapter by chapter and marks progress.
- The user cites a concept note moved from Study in a research note.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to plan study outside the app.
### Keep
- Study files hold only the plan and progress (including the days studied). Notes are polished as study notes.
- Only the user moves a study note to concept notes. An agent only gets the note of a concept the user named ready inside Study, and the user reads it and puts it in.
- Learning goals are not ticked. They are the standard for finishing a chapter.
### Decisions
- **Study is a built-in feature, not an extension, and sits in the rail below the library, grouped with Networking (the user's decision).** (2026-12-29)
  - Why: Study is not the main purpose of the library, and it uses both knowledge and papers.
  - Revisit when: Study is hardly opened and its rail button only takes up space.
  - Source: the user's decision in a conversation on 2026-12-29
  - Replaces: "Study is set as a default extension" (2026-11-28, #782) and its place in the Knowledge sidebar (2026-11-10)
- **The first screen of Study is a board grouped by topic: the three latest topics as large cards, the rest as small cards under Other topics, and what spans all topics at the bottom (the user's decision).** (2026-12-29)
  - Why: The user sees what to study and what was studied per topic at a glance. Paging the same cards sideways was not chosen because topics paused for long would not show at first.
  - Revisit when: There are so many topics that Other topics fills more than one screen.
  - Source: the user's decision in a conversation on 2026-12-29
- **Notes from study are polished as study notes, and only settled ones move to concept notes in the "Move note" window. The app does not decide what a note covers (a concept, a chapter or an output). The notes and outputs of a chapter share one section, "Study notes and outputs", and a new study note starts empty. An existing concept note is edited in a copy and then applied, and the chapter shows one card meanwhile. To put something in Knowledge with an agent, the user reads the note and talks in the sidebar; no card asks (the user's decision).** (2027-01-01)
  - Why: text for Knowledge needs careful reading, which fits the note page better than a card. Writing that could still be wrong mixed into Knowledge, and every shared edit became a suggestion. What to write a note about depends on the user's taste and the topic, and the sections of a concept note (Definition, Examples) do not fit a note on a chapter or an output.
  - Revisit when: study notes only pile up without being moved, or moved notes often have to be split into sections again.
  - Source: spec 175
  - Replaces: "Notes from study go into concept notes from the start" (2026-11-04), "There is one study note per concept" (2026-12-29), and the separate sections for notes and outputs in a chapter and the concept note template in new study notes (2026-12-30)
- **One topic is one file, and the topic screen is fixed, without widgets: the outline in the Contents view of the left sidebar and what the user picked in the middle. Reading and to-dos belong to the whole topic, so they sit at the top (the user's decision).** (2027-01-01)
  - Why: The next step shows as soon as a topic opens, and the outline, chapters and notes are always in the same place. The Contents view of the sidebar showed only two headings, while an outline inside the page took its width. Putting it under the list view was not chosen because the left tabs would grow long.
  - Revisit when: Several books have to be grouped into one topic, or the user studies with the sidebar closed and keeps reopening it for the outline.
  - Source: spec 181, the user's decision on feedback of 2027-01-01
  - Replaces: the outline column on the left of the topic screen (2026-12-30)
- **The list of topics uses long blocks, not a table, and the left tabs hold only Study and List (the user's decision).** (2026-12-30)
  - Why: The left tabs stay short with many topics, and the list shows the description and the current chapter.
  - Revisit when: There are so many topics that blocks are hard to scan.
  - Source: spec 181
- **The agent asks and drafts the scope and outline of a topic, or the user writes them. What the agent proposes is saved only when the user clicks (the user's decision).** (2026-12-30)
  - Why: The user does not have to type the scope of an exam or the outline of a course, and still decides it.
  - Revisit when: Drafts are hardly ever changed, or almost always discarded.
  - Source: spec 181
- **The three large cards of the Study overview stay in one row even when the content is narrow. Only when a card would get narrower than 200px do they go two in a row, and on a phone one (the user's decision).** (2026-12-31)
  - Why: Two in a row leaves an empty space beside the third card and pushes Other topics off the screen. In return, long chapter names are cut at the end.
  - Revisit when: The cut names make it hard to tell what to study next.
  - Source: the user's decision on app feedback on 2026-12-31
- **Problems and notes are reviewed at fixed intervals (1, 3, 7, 14 and 30 days), and problems go in one separate file per topic (the user's decision).** (2026-12-30)
  - Why: It is simpler than computing an interval per problem (FSRS), and since results are kept it can change later.
  - Revisit when: So much piles up for today that reviews are put off.
  - Source: spec 181
- **The study topic itself owns the files made or uploaded while studying. A project's outputs are still only pointed to. Files go in by dropping them on the chapter or with "Upload a file…", and existing outputs are picked by looking through the projects and the library (the user's decision).** (2027-01-01)
  - Why: A file that belongs to no project, such as lecture slides, could not be put in a chapter. A window that searches by name is hard to use when the user does not know what is there.
  - Revisit when: One file has to be shared by several topics or projects, or uploads make the library repository heavy.
  - Source: the user's decision on app feedback and mockups on 2027-01-01
- **Problems are solved on their own screen, not on a card in the conversation, in one of the app's five templates. An agent fills in only the content. The conversation beside it helps when the user is stuck, and speaks first only after a wrong answer (the user's decision).** (2027-01-01)
  - Why: The problems and results stay with the topic, and the user can recall alone when the conversation does not speak first. Asking back right after a mistake lets the user find the reason. With fixed templates the screen stays the same from problem to problem.
  - Revisit when: The question is skipped almost always, or the user solves with the conversation closed.
  - Source: spec 181
