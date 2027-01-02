---
id: debate
card: feature
tier: optional
status: active
definition: ext/group-room
title: { ko: 토론, en: Debate }
goal:
  ko: 사용자는 틀리면 비싼 판정을 사회자가 조율하는 여러 에이전트의 토론에 묻고, 결론과 뒤집힌 비율을 기록으로 본다.
  en: The user puts verdicts that are costly if wrong to a moderated debate among several agents, and sees the conclusion and the share of flipped verdicts in a log.
summary:
  ko: 판정 · 검증처럼 틀리면 비싼 물음은 어느 대화에서나 /토론으로 따로 연 토론 대화에서 묻습니다. 참가자가 각자 답하면, 사회자가 이름을 가린 답을 읽고 물어 가며 조율한 뒤 투표 없이 세 줄로 정리합니다. 단체방과 같은 실험이라 새 설치에서는 꺼져 있습니다.
  en: Questions that are costly if wrong, such as verdicts and checks, go to a separate debate conversation opened with /debate from any conversation. The participants answer alone; a moderator reads the answers with names hidden, asks what is worth asking, and sums up in three lines without a vote. Like the group room it is an experiment and is off on a new install.
code:
  - apps/server/src/agentDebate.ts
  - apps/server/src/debatePrompts.ts
  - apps/web/src/Debate.tsx
was: [agents/debate]
---
<!-- ko -->
- **토론 열기**(11/20): 판정 · 검증처럼 틀리면 비싼 물음은 `/토론 물음 @Codex @Gemini`(또는 `/debate`)로 따로 연 토론 대화에서 묻습니다. 부르지 않으면 방장 말고 방 사람 모두가 참가하고, 그것이 한 사람뿐이면 방장도 참가합니다(12/29). 둘 이상 넷까지입니다. 물음에서는 부른 이름만 빼고, `@property`처럼 부른 것이 아닌 말은 그대로 둡니다. 방장도 MCP `debate_open`으로 엽니다.
- **어느 대화에서나**(12/29): 중앙 · 프로젝트의 주 대화 · 하위 대화 · 앱 고치기 대화 · 지식 대화에서 엽니다. 중앙 밖에서는 사용자가 입력란에 직접 쓴 `/토론`만 토론을 엽니다. 토론 대화와 보관한 대화에서는 열지 않고 까닭을 알립니다. 다른 컴퓨터의 대화에는 입력란이 없고, 화면이 읽기만 한다고 알립니다.
- **가져온 글**(12/29): 중앙 밖에서 열면 그 대화의 첫 요청과 마지막 요청 · 변경사항 · 마지막 답이 참가자에게 함께 갑니다. 토론의 첫 물음 아래에서 그 글을 펼쳐 봅니다.
- **참가자가 읽는 파일**(12/29): 중앙 밖에서 열면 참가자는 그 대화의 폴더를 읽기만 합니다. 격리된 대화에서 연 토론이면 Codex만 폴더를 읽고, 다른 참가자는 받은 글만 봅니다.
- **진행**(12/29): 사회자가 조율하고, 앱은 최소안만 지킵니다.
  - 각자 답: 역할 없이, 서로 못 보고 동시에 답합니다.
  - 사회자의 물음: 사회자(처음 Claude)가 이름을 가린 답(답 A · 답 B)을 읽고 누구에게 무엇을 물을지 정합니다. 비판에서 볼 것도 사회자가 나눕니다. 한 차례에 참가자마다 한 번까지 묻고, 까닭과 물음은 화면에 그대로 보입니다.
  - 물음의 답: 판정을 바꾸려면 「새 근거:」 한 줄을 적고, 없이 바꾸면 「근거 없음」이 붙습니다.
  - 정리: 사회자가 투표하지 않고 세 줄(동의 · 갈린 곳 · 고른 안)을 씁니다. 더 물을 것이 없으면 차례가 남아도 정리하고, 그 까닭이 한 줄로 보입니다.
- **진행 방식 정하기**(12/29): 물음에 진행 방식을 적으면 사회자가 그 안에서 따릅니다.
- **사회자의 답이 정해진 꼴이 아닐 때**(12/29): 한 번 다시 묻고, 또 아니면 바로 정리합니다.
- **붙인 것**(12/29): 붙인 글과 올린 파일의 내용은 각자 답 · 사회자의 물음 · 그 답을 묻는 글에 모두 들어가고, 더 물을 때도 다시 들어갑니다. 긴 파일은 앞부분만 넣고 그렇다고 알립니다. 그림과 글을 뽑을 수 없는 파일은 참가자에게 「볼 수 없다」고 알립니다.
- **멈추기와 한도**(12/29): 토론을 멈추면 묻고 있던 실행도 함께 끝납니다. 「이어 하기」는 멈춘 물음을 그대로 다시 묻습니다. 참가자의 답은 6분까지 기다리고, 넘으면 그 답만 오류로 두고 이어 갑니다. 빈 답, 쓰다가 거절로 끝난 답, 고른 모델을 적용하지 못한 답도 오류이고, 뒤의 물음과 정리에 들지 않습니다.
- 지금 단계와, 답마다 판정 · 입장 바꿈이 보입니다.
- **토론 설정**: 토론 대화의 오른쪽 레일 아래쪽, 다른 확장과 같은 자리의 토론 단추로 엽니다(12/29). 중앙에서는 그 자리의 「단체방 · 토론」 패널에 토론 기록이 있습니다(12/31). 사회자가 묻는 차례의 한도(0에서 4, 처음 2) · 참가자마다 모델과 노력 · 사회자를 고르고, 고른 값은 다음 토론에도 쓰입니다. 더 물으면 앞 정리를 맥락으로 각자 답부터 다시 돕니다.
- **사회자와 같은 회사**(12/29): 사회자와 같은 회사의 모델이 참가하면 단계 띠와 토론 설정에 알립니다. 막지는 않습니다.
- **전에 끝낸 토론**(12/29): 네 단계(각자 답 · 서로 비판 · 고친 답 · 정리)로 끝낸 토론은 그 모습 그대로 보입니다. 더 물으면 사회자가 조율합니다.
- 부른 대화에는 「토론 · 물음 · 결과 · 열기 ›」 한 줄만 남습니다. 중앙 밖에서는 토론을 끝내면 그 줄에 「넘기기」가 생기고, 누르면 결론이 입력란에 들어갑니다. 그 대화의 에이전트는 사용자가 보내기 전에는 결론을 받지 않습니다(12/29).
- **끝내기와 기록**: 토론을 끝내면 토론 기록에 한 줄(판정 · 물은 차례 · 바꾼 수), 부른 대화의 줄에 결론이 적히고, 중앙에서 연 토론이면 방장은 다음 차례에 결론을 받으며(앱을 다시 켜도 남습니다), 대화는 지우지 않고 보관함에 들어갑니다. 토론 기록의 「뒤집힘 표시」로 나중에 틀린 것으로 드러난 판정을 세어, 뒤집힌 비율이 보입니다. 여러 번 물었으면 정리까지 끝난 마지막 물음과 그 결론을 함께 적습니다(12/29). 정리가 하나도 없으면 기록하지 않고, 방장에게 결론이 없다고 알립니다.
- 단체방과 같은 실험이라 새 설치에서는 꺼져 있고, 켜짐은 같은 `group-room` 한 줄입니다([단체방](#/about/ext-features/group-room)).
### 목적
- 틀리면 비싼 판정을 한 에이전트의 답으로 정하지 않고, 사회자가 갈린 곳을 물어 근거가 남는 결론을 얻습니다.
### 의도
- 이름을 가려 권위에 쏠리지 않게 하고, 판정을 바꾸려면 새 근거를 적게 합니다. 정리는 투표가 아니라 답의 근거로 하고, 뒤집힌 판정을 세어 토론이 맞았는지 나중에 봅니다.
### 종결 조건
- 사용자는 토론을 실제 연구에 쓴다.
- 사용자는 판정 물음을 `/토론`으로 열어 사회자가 조율한 세 줄 정리를 받는다.
- 사용자는 토론 기록에서 뒤집힌 판정의 비율을 본다.
### 범위 밖
- 투표로 결론을 정하는 것. 사회자는 투표하지 않습니다.
### 중단 조건
- 점검한 뒤 사용자가 토론이 쓸모없다고 판단할 때(본체와 확장: 「점검 뒤 뗄 예정」).
### 지킬 것
- 각자 답 단계에서는 서로의 답을 보지 않습니다. 그 뒤에는 이름을 가리고, 사회자에게도 가립니다.
- 근거 없이 바꾼 판정에는 「근거 없음」을 붙입니다.
- 토론을 끝내도 대화는 지우지 않고 보관함에 넣습니다.
### 결정
- **중앙에서 /토론으로 토론 대화를 연다: 각자 답 · 서로 비판 · 고친 답 · 정리. 12/29에 바뀌었다: 어느 대화에서나 열고, 네 단계 대신 사회자가 조율한다(아래 두 결정).** (2026-11-20)
  - 출처: #549
- **토론을 어느 대화에서나 연다. 여는 것은 사용자이고, 결론을 그 대화의 에이전트에게 넘기는 것도 사용자다.** (2026-12-29)
  - 까닭: 판정이 필요한 맥락이 프로젝트의 대화에 있어, 중앙에서만 열면 내용을 옮겨 적어야 한다.
  - 다시 볼 때: 사용자가 넘기지 않고 결론을 늘 다시 적을 때
  - 출처: 명세 168
- **토론은 사회자가 조율하고, 앱은 최소안만 지킨다. 비판에서 볼 것도 사회자가 나눈다.** (2026-12-29)
  - 까닭: 물음마다 알맞은 진행이 달라, 앱이 정한 네 단계는 필요 없는 비판을 시키거나 필요한 물음을 빼먹는다.
  - 다시 볼 때: 답을 아는 물음으로 견준 결과가 네 단계나 한 에이전트에게 여러 번 묻기보다 못할 때
  - 출처: 명세 168
- **단체방 · 토론은 실험이라 새 설치에서 처음에 꺼 둔다.** (2026-12-02)
  - 출처: #974

<!-- en -->
- **Opening a debate** (11/20): for questions that are costly if wrong (verdicts, checks), type `/debate question @Codex @Gemini` (or `/토론`) to open a separate debate conversation. Without names, every room member except the host joins, and the host joins too when that is only one member (12/29); two to four. Only the called names are taken out of the question; other @words such as `@property` stay. The host can open one with the MCP tool `debate_open`.
- **From any conversation** (12/29): Central, a project's main conversation, sub-conversations, app-fix conversations and knowledge conversations. Outside Central only a `/debate` the user types into the input opens one. Debate conversations and archived ones refuse and say why. A conversation on another computer has no input here, and the screen says it is read-only.
- **What it brings** (12/29): outside Central, the conversation's first and last requests, its changes and its latest answer go to the participants. They unfold under the debate's first question.
- **Files participants read** (12/29): outside Central, participants read that conversation's folder and never write. From an isolated conversation only Codex reads the folder; the others see only the text they are given.
- **How it runs** (12/29): a moderator runs the debate, and the app keeps only the minimum.
  - Answer alone: all answer at once, without roles and without seeing each other.
  - Moderator's questions: the moderator (Claude at first) reads the answers with names hidden (answer A, answer B) and decides whom to ask what. It also splits what each participant looks at in critique. It asks each participant at most once a turn, and its reason and questions show as written.
  - Replies: changing a verdict needs a "New reason:" line; a change without it is marked "no reason".
  - Sum up: the moderator writes three lines (agree, differ, chosen) without voting. With nothing left to ask it sums up early, and its reason shows in one line.
- **Shaping the debate** (12/29): when the question says how to run it, the moderator follows that within these limits.
- **When the moderator's reply is not in the set form** (12/29): it is asked once more, and if that fails too the debate goes straight to the summary.
- **Attachments** (12/29): attached text and the contents of uploaded files go into the prompts for the answers, the moderator's questions and the replies, and again when the user asks more. A long file is cut to its beginning and marked as cut. Participants are told about images and files whose text cannot be read.
- **Stopping and the time limit** (12/29): stopping a debate also ends the runs being asked. "Continue" asks the stopped question again as it was. An answer is waited for up to 6 minutes; past that it becomes an error and the others go on. An empty answer, one that ends in a refusal halfway, and one whose chosen model could not be applied are errors too, and stay out of later questions and the summary.
- The current step shows, and each answer shows its verdict and any change.
- **Debate settings**: open them with the debate button in the lower part of the right rail of a debate, where other extensions have theirs (12/29). In Central, the Group room and debate panel at that place holds the debate log (12/31). Choose how many turns the moderator may ask (0 to 4; 2 at first), the model and effort per participant, and the moderator; the user's picks carry over to the next debate. Asking more starts again from the answers with the earlier summary as context.
- **Same company as the moderator** (12/29): when a participant's model comes from the moderator's company, the strip and the settings say so. It is not blocked.
- **Debates ended before** (12/29): debates that ran in four steps (answer, critique, revise, sum up) keep that look. Asking more runs them with the moderator.
- The conversation that opened it keeps one line: "Debate · question · result · Open ›". Outside Central, ending the debate adds "Pass on" to that line, which puts the conclusion into the input. That conversation's agent does not get the conclusion until the user sends it (12/29).
- **Ending and the log**: ending a debate adds a line to the debate log (verdicts, rounds, changes) and writes the conclusion on that line; for a debate opened in Central the host gets the conclusion next turn (kept across an app restart); the conversation is archived, not deleted. "Mark flipped" in the log counts verdicts that later proved wrong and shows the flipped share. After several questions, it records the last question that reached a summary together with that conclusion (12/29). Without any summary nothing is logged, and the host is told there is no conclusion.
- Like the group room it is an experiment, off on a new install, and turned on by the same `group-room` line ([Group room](#/about/ext-features/group-room)).
### Purpose
- Settle verdicts that are costly if wrong through a moderated debate with reasons, not by one agent's answer.
### Intent
- Hide names so no one defers to authority, and require a new reason to change a verdict. The summary rests on the reasons in the answers, not on a vote, and flipped verdicts are counted to see later whether debates were right.
### Done when
- The user actually uses debates in their research.
- The user opens a verdict question with `/debate` and gets a three-line summary from the moderated debate.
- The user sees the share of flipped verdicts in the debate log.
### Out of scope
- Deciding by vote. The moderator does not vote.
### Stop when
- After its review, the user decides debate is not worth keeping (Core and extensions: "to be split off after their review").
### Keep
- In the answer-alone step no one sees the others' answers. After that names are hidden, from the moderator too.
- A verdict changed without a reason is marked "no reason".
- Ending a debate archives the conversation; it is never deleted.
### Decisions
- **A debate conversation opens with /debate in Central: answer alone, critique, revise, sum up. Changed on 12/29: it opens from any conversation, and a moderator runs it instead of the four steps (the two decisions below).** (2026-11-20)
  - Source: #549
- **Debates open from any conversation. The user opens them, and the user passes the conclusion to that conversation's agent.** (2026-12-29)
  - Why: the context of a verdict is in the project's conversations, so opening debates only in Central means copying it over.
  - Revisit when: the user always retypes conclusions instead of passing them on
  - Source: spec 168
- **A moderator runs the debate and the app keeps only the minimum. The moderator also splits what each participant critiques.** (2026-12-29)
  - Why: each question needs a different course; fixed steps force critique that is not needed and skip questions that are.
  - Revisit when: on questions with known answers it does worse than the four steps or than asking one agent several times
  - Source: spec 168
- **Group room and debate are an experiment, so they start off on a new install.** (2026-12-02)
  - Source: #974
