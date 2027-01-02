---
area: [노트]
goal: 2026-12-24-vision
summary: "공부에 주제 목록을 두고, 주제 화면 하나에서 다음에 할 것 · 설명 · 자료 · 목차 · 문제와 복습을 봅니다."
---
# 181 공부의 주제 목록과 주제 화면

## 1. 목표

사용자는 공부 주제가 많아져도 목록에서 바로 찾고, 주제를 열면 다음에 할 것을 바로 알고, 읽고 풀고 복습하는 일을 한 화면에서 이어 간다. 에이전트는 주제 설명을 읽고 그 주제에 맞게 돕는다.

## 2. 배경

왼쪽 탭은 책을 모두 늘어놓아 주제가 늘면 끝없이 길어진다. 주제 화면에는 설명과 목차가 없고, 책이 하나인 주제는 주제 화면 없이 책을 연다. 사용자가 2026-12-30에 시안을 보며 모양을 정했다. 같은 날 사용자는 주제의 뜻도 말했다. 시험이면 시험 범위 전체가, 대학 강좌면 강좌 하나가, 연구하다 모르는 개념을 만나면 그 개념이 주제 하나다. 주제는 인터뷰로 정하거나 사용자가 직접 적는다. 목차는 공부할 범위와 단위이고 에이전트와 조율해 정한다. 책으로 공부하면 책의 차례가 목차가 될 수 있다. 목차와 장의 내용과 노트는 위젯이 아니라 고정이다. 왼쪽에 목차, 오른쪽에 고른 장의 내용을 둔다. 읽을 것과 할 일은 장이 아니라 주제 전체의 것이라 위에 두고, 다음에 할 것도 위에서 바로 안내한다. 설명은 에이전트가 읽고 도울 만큼 자세해야 하고, 문제 풀기 · 복습 · 참고 자료를 다루는 자리가 있어야 한다.

## 3. 변경

- **주제.** 블럭 하나가 주제 하나다. 목차는 주제의 범위이고, 책 · 강의 · 논문은 그 주제의 참고 자료다. 범위가 크면 장을 과목으로 묶는다.
- **주제 추가.** 이름을 적고 「에이전트와 정하기」나 「직접 적기」를 고른다. 에이전트는 세 가지까지 묻고 설명과 목차의 초안을 보인다. 사용자가 「이대로 만들기」를 눌러야 저장된다. 연구에서 만난 개념은 노트의 메뉴와 대화 양쪽에서 주제로 만든다.
- **왼쪽 탭.** 「공부」와 「목록」 두 줄이다. 「목록」을 누르면 목록이 열리고 최근 주제 다섯이 아래에 펼쳐진다. 책을 늘어놓은 줄은 없앤다.
- **목록.** 주제마다 긴 블럭 하나다. 이름으로 찾고, 상태 알약으로 거르고, 최근 공부 · 이름 · 진도로 정렬한다. 첫 화면의 「n개 더 보기」도 목록을 연다.
- **주제 화면.** 맨 위는 제목 · 한 줄 설명 · 진도다. 그 아래에 「다음에 할 것」 · 「읽을 것」 · 「할 일」 · 「복습」을 나란히 둔다. 처음에는 펼쳐 있고, 「접기」를 누르면 다음에 할 장과 「이어서 하기」, 나머지 셋의 수만 한 줄로 남는다. 접은 상태는 기기마다 기억하고 모든 주제에 같이 쓴다. 장이 없는 주제에서는 접지 않는다. 그 아래 왼쪽은 「주제 설명」 · 「참고 자료」 · 「문제와 복습」과 목차이고, 오른쪽은 고른 것의 내용이다. 모두 고정이고 이 화면에는 위젯이 없다. 장의 내용은 학습 목표 · 노트 · 문제 · 작업물이다. 노트는 앞부분만 보이고, 누르면 노트 전체가 열린다. 처음에는 지금 공부하는 장이 열린다. 끝낼 날이 있으면 남은 날을, 연구에서 나온 주제면 시작한 프로젝트를 진도 옆에 보인다. 폰에서는 목차를 먼저 보이고 장을 누르면 내용이 열린다.
- **주제 설명.** 여섯 칸이다: 목표 · 범위 · 제외 범위 · 현재 수준 · 공부 방법 · 에이전트 지침. 개념 주제에는 「계기」를 더할 수 있다. 이 주제에서 연 대화는 에이전트에게 이 글을 먼저 준다. 사용자가 고치거나 에이전트와 조율한다.
- **읽을 것과 할 일.** 주제의 목록이다. 장에 딸린 항목은 지금처럼 그 장에 저장하고, 딸린 장이 없는 항목만 주제에 저장한다. 화면은 둘을 한 목록으로 보이고, 장에 딸린 항목에는 장을 적는다. 위에는 남은 것 둘만 보이고, 제목을 누르면 전체가 오른쪽에 열린다.
- **참고 자료.** 자료의 정본은 라이브러리에 한 번만 두고, 주제에는 쓰는 자료를 잇는다. 줄마다 쓰임(주교재 · 목차의 근거 · 문제 · 보충)을 보이고, 파일이 없어 에이전트가 읽지 못하는 자료만 표시한다. 「자료 추가」에서 라이브러리 · 파일 · 주소를 고르고, 자료에서 읽을 부분을 골라 「읽을 것」에 넣는다.
- **문제와 복습.** 오늘 복습할 것, 문제 묶음, 틀린 문제를 둔다. 문제는 직접 더하거나 에이전트에게 부탁한다. 답을 고르면 정답과 풀이와 근거가 보인다. 틀린 것은 다음 날, 맞힌 것은 1 · 3 · 7 · 14 · 30일로 간격을 늘려 다시 나온다. 장을 마치면 그 장의 노트도 같은 간격으로 복습에 나온다. 노트는 제목을 먼저 보이고, 펼쳐 본 뒤 「기억남」이나 「모름」을 고른다.
- **목차 조율.** 「에이전트와 목차 조율」을 누르면 오른쪽에 대화가 열린다. 에이전트가 바꾸자는 곳은 목차에 「제안」으로 보이고, 사용자가 「적용」을 눌러야 바뀐다. 있던 장의 진도와 노트는 그대로다.
- **저장.** 지금의 `study/<id>.yaml` 하나가 주제 하나다. 아래 칸을 더한다. 모두 선택 칸이라 지금 있는 파일은 그대로 열린다. #2229가 더하려던 `subject`(책을 묶는 이름)는 뺀다. 아직 합치지 않은 칸이다.

```yaml
title: 정보처리기사 필기
kind: 책
summary: 2027년부터 쓰는 출제기준의 네 과목을 봄 시험까지 한 번씩 끝낸다   # 한 줄 설명
due: { date: 2027-05-16, name: 시험일 }   # 끝낼 날
from: example-research                    # 시작한 프로젝트
about:                                    # 주제 설명. 칸마다 여러 줄
  goal: [필기에 합격한다]
  scope: [출제기준의 네 과목]
  out: [실기 시험]
  level: [프로그래밍은 해 보았다]
  how: [장마다 읽고 문제를 푼다]
  agent: [답을 바로 주지 말고 먼저 묻는다]
  why: [논문을 읽다가 막혔다]             # 계기
refs:                                     # 참고 자료. 문헌 키 또는 글과 주소
  - { key: exampleBook2027, use: 주교재 }
  - { text: 요약 강의, url: https://example.org, use: 보충 }
read: []                                  # 딸린 장이 없는 읽을 것
do: [시험 접수일 확인하기]                 # 딸린 장이 없는 할 일
chapters:
  - title: 요구사항 확인
    group: 소프트웨어 개발                 # 과목
```

  문제와 답은 주제마다 새 파일 `study/<id>.problems.yaml` 하나에 둔다(PR 4). 답을 자주 적으므로 주제 파일과 나눈다. 지금 앱은 이 이름을 주제로 읽지 않는다.

```yaml
sets:
  - { id: s1, title: 2026년 1회 기출, by: 사용자 }
problems:
  - id: p1
    set: s1
    chapter: 요구사항 확인
    q: 폭포수 모형의 특징은?
    choices: [앞 단계를 마친 뒤 다음으로 간다, 위험 분석을 되풀이한다]
    answer: 1
    why: 단계를 차례로 밟는다
    sources: [software-life-cycle]
    tries: [{ on: 2026-12-29, right: false }]
    next: 2026-12-30
notes:                                    # 노트의 복습
  - { id: software-life-cycle, tries: [{ on: 2026-12-29, right: true }], next: 2026-12-30 }
```

## 4. 정한 것

2026-12-30에 사용자가 시안과 함께 정했다(「이대로 하고 추천대로 하자」).

- 화면은 시안대로 한다.
- 복습 간격은 정해진 간격(라이트너 방식)이다. 문제마다 간격을 계산하는 FSRS보다 단순하고, 푼 기록을 남기므로 나중에 바꿀 수 있다.
- 장에서는 노트의 앞부분만 보인다.
- 연구에서 만난 개념은 노트의 메뉴와 대화 양쪽에서 주제로 만든다.
- 문제와 답은 주제마다 따로 둔 파일 하나에 저장한다.
- 목록과 주제 화면을 먼저 만들고, 인터뷰와 목차 조율, 작업물, 문제와 복습을 차례로 더한다.

## 5. 위험

- **옛 앱.** 라이브러리의 저장 형식에 선택 칸이 는다. 옛 앱은 파일을 읽을 수 있지만, 옛 앱에서 그 주제를 고치거나 체크하면 새 칸이 지워진다. 여러 컴퓨터에서 쓰면 모두 새 앱으로 올린 뒤 새 칸을 쓴다. PR 1부터는 앱이 모르는 칸을 지우지 않고 남긴다.
- **지금 있는 책과 강의.** 저마다 주제 하나로 보인다. 파일은 사용자가 고칠 때까지 바꾸지 않는다.
- **에이전트가 만든 범위와 문제.** 틀릴 수 있다. 근거 문서를 참고 자료와 문제의 근거에 남긴다.
- 고위험 파일은 고치지 않는다.

## 6. 확인할 것

실제 책으로 목록과 주제 화면을 열어 본다(C6).

## 7. 작업 계획

- PR 1: 목록과 주제 화면 (#2229의 첫 화면을 함께 담는다)
- PR 2: 주제 추가의 인터뷰와 목차 조율
- PR 3: 장의 작업물
- PR 4: 문제와 복습

**PR 1.** 시안은 `.agents/notes/designs/2026-12-30-study-topic/`에 있다.
- 주제 설명 · 참고 자료 · 위의 「다음에 할 것」 · 「읽을 것」 · 「할 일」까지 담는다. 「복습」은 PR 4에서 더한다.
- 「이어서 하기」는 그 장에서 아직 하지 않은 첫 항목으로 간다. 「다음에 할 것」은 읽는 중인 장이고, 없으면 아직 마치지 않은 첫 장이다. 까닭은 그 장에 남은 읽을 것과 할 일로 앱이 적는다.
- 위 칸의 단추는 칸의 오른쪽 아래에 둔다. PR 2의 「이대로 만들기」와 「적용」은 앱의 하단 띠 `DecideBar`에 둔다.
- 상태는 앱이 정한다. 모든 장을 마치면 「끝냄」, 공부한 적이 없으면 「시작 전」, 2주 넘게 쉬면 「멈춤」, 나머지는 「공부 중」이다.
- 파일의 `title`이 주제의 이름이다. 이름이 같은 주제를 둘 수 있다.
- 과목이 둘 이상이면 지금 공부하는 장이 든 과목만 펼친다.
- 옛 주소 `#/library/study/<책 id>/<장>`은 그 주제의 화면에서 그 장을 펼친다.

**PR 2.** 명세 171의 인터뷰처럼 질문 카드를 쓴다. 답을 주제의 유형으로 저장하지 않는다. 물음은 모두 건너뛸 수 있다.
- 에이전트는 도구 `study_propose`로 안을 낸다. 안은 대화의 카드로만 남고, 사용자가 화면에서 누를 때 앱이 파일에 쓴다.
- 새 주제의 초안은 `#/library/study/_new/<대화>`, 목차 조율은 `#/library/study/<id>/outline`에서 본다. 정하는 중인 주제는 왼쪽 탭에 「초안」으로 보인다.
- 안의 장은 지금 장의 번호로 이어서, 이름과 차례가 바뀌어도 상태 · 공부한 날 · 노트가 따라간다. 안을 낸 뒤 목차가 바뀌었으면 적용하지 않는다.
- 초안에는 시안의 ＋와 연필을 두지 않는다. 고칠 것은 대화로 말하거나, 만든 뒤에 고친다.
- 폰의 「대화 보기」는 그 대화의 화면으로 간다.

**PR 3.** 명세 175의 PR 3과 같은 저장 방식을 쓴다. 장의 「읽을 것」에 작업물의 이름과 앱 주소를 적고, 장의 「작업물」은 그 주소를 카드로 보인다.
- 주소는 `#/r/<프로젝트>/outputs/<작업물>`이다. 새 칸이 없으므로 옛 앱에서는 「읽을 것」에 이름과 주소로 보인다. 남은 것으로 세지 않게 `done: true`로 적는다.
- 장에 이은 작업물은 「읽을 것」의 목록과 남은 수에서 뺀다. 도구 `study_chapter`도 따로 적는다.
- 작업물은 프로젝트에 그대로 있다. 삭제했거나 이 컴퓨터에 없는 프로젝트의 것은 적어 둔 이름과 까닭을 보이고, 사용자가 장에서 제거한다.

**PR 4.** 만들기 전에 노트 복습의 화면을 시안으로 먼저 보인다.
- 문제 카드는 명세 176의 퀴즈 카드(#2234)의 모양과 답하기를 다시 쓴다. #2234를 먼저 사용자와 검토한다. 저장 · 다시 풀기 · 결과 기록 · 복습 날짜는 새로 만든다.
- 에이전트에게는 사용자가 부탁할 때만 문제를 받는다. 명세 170의 공부할 주제와 순서 제안은 만들지 않는다.
- 에이전트는 도구 `study_problems_add`로 문제를 더하기만 한다. 바로 저장하고 묶음에 「에이전트가 냄」을 적는다. 있던 문제와 푼 기록은 고치지 못한다. 권한 단계는 노트 쓰기와 같다.
- 3절 예시의 `sources`는 실제로는 노트 본문과 같은 모양(`"[[노트]]"`, `"[@키]"`)으로 적는다. 파일의 모양은 `docs/repo-format.md` §10.6에 있다.
- 처음 푼 문제는 맞혀도 다음 날 나온다. 다시 나올 날보다 먼저 맞힌 것은 날짜를 바꾸지 않는다.
- 마친 장의 노트는 파일에 옮겨 적지 않고 장의 상태에서 찾는다. 마지막으로 공부한 다음 날 나오고, 처음 「기억남」이면 3일 뒤에 다시 나온다. 빈 노트는 나오지 않는다.
- 문제의 모양은 템플릿 다섯이다: 고르기(여러 개 고르기 포함), O/X, 빈칸, 순서, 짧은 답(2027-01-01 사용자 결정, 시안 `.agents/notes/designs/2027-01-01-study-problem-templates/`). 칸 `kind`에 `ox` · `blank` · `order`를 적고, 없으면 선택지가 있는 것은 고르기, 없는 것은 짧은 답이다. 답이 여럿이면 `answer`에 번호를 늘어놓는다. 계산과 짝 맞추기는 나중에 정한다.
- 칸 `material`은 어느 템플릿에나 두는 자료(그림 · 코드 · 식 · 표)다. 앱이 모르는 `kind`는 보이지 않고 파일에는 남는다.
- 짧은 답은 모범 답을 보고 사용자가 「맞음」이나 「틀림」을 고른다.
- 문제나 노트만 복습한 날도 목록의 「최근 공부」에 센다.
- 문제는 대화의 카드가 아니라 문제 화면에서 풀고, 옆에 대화를 둔다(2027-01-01 사용자 결정, 시안 `.agents/notes/designs/2027-01-01-study-quiz-talk/`). 대화는 사용자가 부를 때 돕는다.
- 앱이 채점하는 문제를 틀리면 에이전트가 까닭을 두 번까지 되묻는다(둘째는 더 좁은 물음). 두 번 답하거나 「그냥 알려줘」나 「풀이 보기」를 누르면 정답과 풀이를 보이고, 에이전트가 다른 각도로 한 번 더 묻는다. 대화가 닫혀 있거나 보내지 못하면 바로 보인다.
- 대화는 처음 말할 때 지식 라이브러리에 하나 열리고, 말마다 지금 푸는 문제를 붙인다. 정답을 보기 전의 글에는 정답 · 풀이 · 근거를 적지 않는다.
- 다른 대화의 에이전트가 문제를 더하면 앱이 그 대화에 「문제 풀기」 카드를 놓는다. 맞는 주제가 없을 때만 명세 176의 퀴즈 카드를 쓴다.
- 문제 화면에는 앱의 머리줄과 뒤로 단추를 둔다. 나가면 「문제와 복습」에 「풀던 문제」가 보이고 「이어서 풀기」로 잇는다.
- 주제를 삭제하면 문제 파일도 함께 휴지통으로 가고, 되살리면 함께 돌아온다.

## 8. 완료 조건

- [x] C1. 「목록」을 누르면 목록이 열리고 최근 주제 다섯이 펼쳐진다. 다시 누르면 접힌다. (시험)
  - 근거: #2268 · `scripts/shots/study-topic.mjs`의 study-recent
- [x] C2. 목록에서 찾기 · 상태 · 정렬이 맞는 주제만 맞는 차례로 보인다. (시험)
  - 근거: #2268 · `apps/web/src/Study.test.ts`
- [x] C3. 주제의 이름 · 설명 · 끝낼 날을 고치면 그 주제의 파일에 남고, 장의 진도와 공부한 날은 그대로다. 그새 바뀐 파일은 덮어쓰지 않는다. (시험)
  - 근거: #2268 · `apps/server/src/study.test.ts`
- [x] C4. 지금 있는 책 · 강의와 옛 책 주소가 주제 화면을 열고, 장의 체크가 전처럼 된다. (시험)
  - 근거: #2268 · `apps/server/src/study.test.ts` · `apps/web/src/router.test.ts` · `apps/web/src/Study.test.ts`
- C5. 주제가 없을 때 · 하나 · 60개, 긴 이름, 장 40개인 주제가 넓은 화면 · 좁은 화면 · 폰 · 어두운 화면에서 넘치지 않는다. (그림)
- C6. 사용자가 실제 책으로 목록과 주제 화면을 본다. (사용자 확인)
  - 해 보기: 레일의 「공부」에서 「목록」을 누르고 주제를 연다 · 화면 #/library/study/list
- [x] C7. 장에 더한 작업물이 그 장의 내용에 보이고, 누르면 앱 안에서 열린다. (시험)
  - 근거: #2272 · `scripts/shots/study-topic.mjs`의 study-outputs · `apps/web/src/Study.test.ts` · `packages/core/src/study.test.ts` · `apps/server/src/mcpLibraryReads.test.ts`
- [x] C8. 인터뷰의 초안은 「이대로 만들기」를 누르기 전에는 파일로 남지 않는다. (시험)
  - 근거: #2271 · `apps/server/src/agentStudyCard.test.ts` · `scripts/shots/study-talk.mjs`의 study-new-topic
- [x] C9. 목차에서 장을 누르면 오른쪽에 그 장의 내용이 열리고, 목차와 내용은 따로 스크롤된다. (시험)
  - 근거: #2268 · #2395 · `scripts/shots/study-topic.mjs`의 study-panes
- [x] C10. 목차 조율의 제안을 적용해도 있던 장의 상태 · 공부한 날 · 노트가 그대로다. (시험)
  - 근거: #2271 · `apps/server/src/agentStudyCard.test.ts` · `scripts/shots/study-talk.mjs`의 study-adjust
- [x] C11. 이 주제에서 연 대화의 에이전트가 주제 설명을 받는다. (시험)
  - 근거: #2268 · `scripts/shots/study-topic.mjs`의 study-brief · `apps/server/src/mcpLibraryReads.test.ts`
- [x] C12. 참고 자료에 이은 것은 라이브러리의 자료를 가리키고, 주제에서 빼도 라이브러리에 남는다. (시험)
  - 근거: #2268 · `apps/server/src/study.test.ts`
- [x] C13. 답하기 전에는 정답과 풀이가 보이지 않고, 답한 결과와 다음 복습 날짜가 앱을 다시 켜도 남는다. (시험)
  - 근거: #2335 · #2373 · `scripts/shots/study-quiz.mjs`의 study-solve · `apps/server/src/studyProblems.test.ts` · `apps/web/src/Study.test.ts` · `scripts/shots/study-solve.mjs` · `packages/core/src/studyReview.test.ts`
- [x] C14. 위의 네 칸을 접으면 한 줄이 되고, 다른 주제를 열거나 앱을 다시 켜도 그대로다. (시험)
  - 근거: #2268 · #2317 · `scripts/shots/study-topic.mjs`의 study-fold
- [x] C15. 앱이 모르는 칸이 든 주제 파일을 고치거나 체크해도 그 칸이 남는다. (시험)
  - 근거: #2268 · #2335 · `apps/server/src/study.test.ts` · `apps/server/src/studyProblems.test.ts`

## 9. 하지 않을 것

- 첫 화면의 다른 부분을 바꾸는 일.
- 주제를 지식 라이브러리의 분류와 잇는 일.
- 장의 상태 이름(아직 · 읽는 중 · 끝)을 바꾸는 일.
- 왼쪽 탭에 노트 · 할 일 · 작업물의 줄을 두는 일.

## 10. 건드릴 영역

- 서버: `apps/server/src/study.ts`, `apps/server/src/routes/study.ts`, `apps/server/src/mcpLibraryReads.ts`(에이전트가 주제 설명을 읽는 도구), `apps/server/src/libraryWatch.ts`와 `apps/server/src/watcher.ts`(에이전트가 고친 주제 파일을 화면에 알림)
- 화면: `apps/web/src/Study.tsx`, `apps/web/src/StudyList.tsx`, `apps/web/src/StudyTopic.tsx`, `apps/web/src/StudyViews.tsx`, `apps/web/src/StudyDialogs.tsx`, `apps/web/src/StudyParts.tsx`, `apps/web/src/studyModel.ts`, `apps/web/src/studyData.ts`, `apps/web/src/styles/study.css`, `apps/web/src/router.ts`, `apps/web/src/globalPages.tsx`, `apps/web/src/phone/screen.ts`, `apps/web/src/api/study.ts`, `apps/web/src/App.tsx`
- 새 대화에 주제 설명 붙이기: `apps/web/src/ChatChips.tsx`, `apps/web/src/AgentChats.tsx`
- 형식과 소개: `packages/core/src/study.ts`, `packages/core/src/contract/study.ts`, `docs/repo-format.md`, `docs/about/knowledge/study.md`
- 인터뷰와 목차 조율(PR 2): `packages/core/src/contract/studyCard.ts`, `apps/server/src/agentStudyCard.ts`, `apps/server/src/routes/agentStudyCard.ts`, `apps/server/src/mcpTalk.ts`, `apps/web/src/StudyTalk.tsx`, `apps/web/src/StudyTalkLine.tsx`, `apps/web/src/AgentChatItems.tsx`, `apps/web/src/ConceptNotes.tsx`
- 장의 작업물(PR 3): `apps/web/src/StudyOutputs.tsx`, `packages/core/src/study.ts`, `apps/server/src/mcpLibraryReads.ts`
- 문제와 복습(PR 4): `packages/core/src/studyReview.ts`, `packages/core/src/studyAnswer.ts`, `packages/core/src/contract/studyProblems.ts`, `apps/server/src/studyProblems.ts`, `apps/server/src/mcpStudyProblems.ts`, `apps/server/src/mcp.ts`, `packages/core/src/tool-names.ts`, `apps/web/src/StudyProblems.tsx`, `apps/web/src/StudySolve.tsx`, `apps/web/src/StudySolveTalk.tsx`, `apps/web/src/StudyAnswer.tsx`, `apps/web/src/AgentChatItems.tsx`, `apps/web/src/QuizAsk.tsx`, `apps/web/src/AgentScreenQuiz.tsx`, `apps/web/src/AgentScreenCard.tsx`, `apps/web/src/AgentChats.tsx`, `apps/server/src/agentScreenCard.ts`, `packages/core/src/contract/screenCard.ts`
- 시험: `scripts/shots/study-quiz.mjs`, `scripts/shots/study-topic.mjs`, `scripts/shots/study-talk.mjs`, `scripts/shots/screens.mjs`
- 고위험: 없음

## 11. 참고

- 고르지 않은 안: 주제의 이름과 설명을 새 파일 `study-topics.yaml`에 적기. 책 여럿을 한 주제로 묶을 때 필요했다. 주제 하나가 파일 하나면 필요 없다.
- 고르지 않은 안: 목록을 표로 두기. 설명과 지금 공부하는 장이 보이지 않아 사용자가 블럭으로 정했다(2026-12-30).
- 고르지 않은 안: 참고 자료 · 노트 · 작업물을 위젯으로 두기. 처음에는 이렇게 정했다가, 사용자가 목차와 장의 내용은 고정이라고 다시 정했다(2026-12-30).

## 12. 승인

2026-12-30, 사용자: 「최종적으로 꼼꼼하게 점검하고 문제없으면 만들자.」. 시안과 이 명세를 보인 뒤의 답이다. 점검에서 막는 문제가 없었다. 칸 `81636e919df7`
