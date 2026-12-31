---
id: leaving-feedback
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
figure: FeedbackFlowFigure
title: { ko: 남기기, en: Leaving feedback }
goal:
  ko: 사용자는 앱을 쓰다 화면 부위를 골라 그 순간의 그림과 함께 수정 · 질문 · 제안을 남긴다.
  en: While using the app, the user picks a part of the screen and leaves a fix, question or suggestion with a picture of that moment.
summary:
  ko: 피드백 모드에서 화면 부위를 눌러 유형(수정 · 질문 · 제안)을 고르고 남깁니다. 그 순간의 그림이 함께 남고, 개인 저장소로 저절로 올라가며, 적던 글은 등록할 때까지 이 브라우저에 남습니다.
  en: In feedback mode the user clicks a part of the screen, picks a kind (fix, question, suggestion) and leaves it. A picture of that moment is saved with it, it goes up to the user's personal repository on its own, and an unsent draft stays in this browser until they submit it.
code:
  - apps/web/src/FeedbackMode.tsx
  - apps/web/src/feedbackDraft.ts
  - apps/server/src/feedback.ts
  - apps/server/src/feedbackPublish.ts
  - apps/web/src/elementPicker.tsx
  - apps/web/src/screenCapture.ts
  - apps/web/src/feedbackNote.ts
---
<!-- ko -->
- 피드백 모드를 켜고 화면 부위를 눌러 남깁니다. 창(프로젝트 등록 같은 창 · 검색 · 빠른 메모)이 열려 있어도 피드백 모드는 켜지고, 창 안의 부위에도 남깁니다.
- 부위를 누르면 먼저 보낼 곳을 고릅니다(11/30). 「피드백으로 남기기」는 피드백 창을 엽니다. 「열린 대화에 붙이기」는 그 부위를 그림과 함께 대화 입력란에 붙입니다.
  - 프로젝트 안에서는 그 프로젝트의 에이전트 입력란에 붙입니다. 프로젝트 밖 화면(저장소 · 설정 · 피드백 · 소개 등)에서는 오른쪽 사이드바에 열린 대화(중앙 · 앱 고치기 등)의 입력란에 붙입니다(12/2).
  - 열린 입력란이 여럿이면 화면에 보이는 것 가운데 마지막에 연 입력란에 붙입니다. 열린 입력란이 없으면 「열린 대화에 붙이기」를 고를 수 없습니다.
  - 대화 입력란의 「화면 고르기」와 한 도구입니다. 거기서 고른 부위도 「피드백으로 남기기」를 고르면 피드백 창으로 열립니다.
- 마우스를 올린 부위에 노란 상자와 이름이 뜹니다. 부위가 화면의 4분의 1보다 크면(피드백 · 설정 화면처럼 화면 전체가 부위 하나인 곳) 그 안의 글 한 덩이(줄 · 칸 · 제목 · 단추 · 링크 · 그림)에 상자를 그리고 이름 뒤에 그 글을 붙입니다. 이름은 부위 이름 그대로이고, 그 글이 「가리킨 글자」로 남습니다(12/13).
- 글을 끌어서 고르면 고른 글만 「가리킨 글자」로 남깁니다(12/13). 피드백 모드는 누르기를 막아 브라우저가 글을 고르지 못하므로 앱이 누른 자리와 놓은 자리 사이의 글을 고릅니다. 끄는 사이 화면이 스크롤돼도 시작한 글자는 그대로이고, 목록 밖에서 놓아도 끝은 그 목록 안에 남습니다(12/26).
- 「가리킨 글자」의 수식은 끌어 고르든 눌러 고르든 원문의 `$TeX$`로 한 번만 남습니다. 일부만 끌어 고른 수식도 통째로 남습니다(12/28).
- 등록하기 전에 유형(수정 · 질문 · 제안)을 꼭 고릅니다. 고르지 않으면 등록되지 않습니다. 「부위 없이 적기」로 연 창은 제안이 골라진 채로 열립니다.
- 부위 이름은 화면에서 부르는 이름을 따릅니다. 가운데 작업 화면은 한 패널이면 「패널」, 둘로 나누면 「왼쪽 패널」 · 「오른쪽 패널」입니다(11/23).
- 입력란에서 줄 맨 앞의 `-` · `*` 뒤에 빈칸을 치면 글머리 •로 보이고, 줄을 바꾸면 •가 이어집니다. 저장은 `- `로 됩니다.
- 말로도 적습니다(12/31). 받아쓰기를 켠 맥의 로컬 앱에서는 「의견 등록」 왼쪽에 마이크가 보입니다. 정지하면 인식한 글이 커서 자리에 들어가고, 등록은 직접 누릅니다. 말하는 중의 `Esc`는 받아쓰기만 취소합니다. 켜는 법과 교정 후보는 [대화 입력란](#/about/agents/chat-input)과 같습니다. 이미 남긴 글을 고치는 칸과 대화의 피드백 카드에서도 됩니다. 폰의 새 피드백과, 보고서의 완료 조건 · 건드릴 영역을 고치는 칸에는 없습니다.
- 항목마다 그 순간의 화면 그림이 개인 저장소의 `feedback/pictures/`에 함께 남아, 에이전트가 같은 화면을 봅니다. 그림은 등록할 때 찍어서, 쓰는 동안 화면이 멈추지 않습니다. 고르기 상자도 화면에 보이던 이름 그대로 찍힙니다(11/5). 내려 둔 화면도 보이던 자리 그대로 찍히고, 찍는 동안 화면은 움직이지 않습니다(12/26). 피드백 창과 단추의 말풍선은 그림에서 뺍니다(12/26). 표의 줄은 화면에서 보이던 높이로 찍힙니다(12/27). 대화에서 연 크게 보기 창도 잘리지 않고 찍힙니다. 크게 본 html 시안의 자리에는 같은 시안의 그림이 찍힙니다(12/29).
- 등록한 피드백은 마지막 항목 뒤 설정 › 동기화의 올리기 간격(처음 30초)이 지나면 개인 저장소로 저절로 올라갑니다. 올리기가 수동이면 「피드백 등록」을 누를 때만 올라갑니다.
- 등록하지 않고 창을 닫거나 다른 화면으로 가도, 적던 글은 이 브라우저에 남습니다. 다시 피드백 모드를 켜면 이어 쓰거나 버립니다.
  - 이어 쓰면 처음 화면으로 돌아가 같은 부위의 창이 열리고, 등록하면 적던 글이 지워집니다. 같은 부위를 다시 눌러도 빈 창 대신 적던 글이 열립니다(11/21).
  - 적던 글은 20개까지 둡니다(10/21). 오늘 전에 적은 글은 날짜도 보입니다.
### 목적
- 앱을 쓰다 걸린 것을 그 자리에서 잊기 전에 남기고, 에이전트가 사용자가 본 화면을 그대로 봅니다.
### 의도
- 어느 화면에서든 부위 하나를 눌러 남기고, 유형을 사용자가 정해 에이전트가 말의 뜻을 짐작하지 않게 합니다.
### 종결 조건
- 사용자는 피드백 남기기를 실제 연구에 쓴다.
- 사용자는 창이 열린 화면에서도 부위를 골라 피드백을 남긴다.
- 사용자는 등록하지 않은 글을 다른 화면을 본 뒤 이어 쓴다.
### 범위 밖
- 공개 저장소에 피드백 하나를 이슈로 바로 보내는 것. 등록한 피드백은 개인 저장소로 갑니다(10/22).
### 중단 조건
- 사용자가 피드백을 앱 밖(메모 · 대화)에서 남기는 편이 낫다고 판단할 때.
### 지킬 것
- 유형을 고르지 않으면 등록하지 않습니다. 질문을 고친 요청으로 읽지 않게 하려는 것입니다.
- 말풍선 기호는 연구 내용의 코멘트에만 씁니다. 피드백에는 쓰지 않습니다.
- 피드백은 앱 저장소가 아니라 개인 저장소에 쌓습니다. 그래서 앱 업데이트와 부딪히지 않습니다.
- 그림은 부위를 누를 때가 아니라 등록할 때 찍습니다. 그래서 입력 창이 바로 뜹니다.
### 결정
- **적던 글을 아래 띠에서 이어 쓰고, 그림은 등록할 때 찍는다.** (2026-10-21)
  - 출처: #212
- **적던 글을 여러 개 두고 목록에서 고른다.** (2026-10-21)
  - 출처: #225
- **유형 고르기와 등록을 늘 한 줄에 두고, 공개 저장소의 GitHub로 보내기는 뺀다.** (2026-10-22)
  - 출처: #247
- **그림에서 고르기 상자가 빈 칸으로 찍히지 않게 한다.** (2026-11-05)
  - 출처: #372
- **같은 부위를 다시 누르면 적던 글이 열린다.** (2026-11-21)
  - 출처: #594
- **작업 화면 패널의 부위 이름을 사이드바가 아니라 「패널」로 한다.** (2026-11-23)
  - 출처: #647
- **화면 고르기를 하나로 한다: 대화 입력란에 피드백과 같은 도구, 고른 뒤 「열린 대화에 붙이기」.** (2026-11-30)
  - 출처: #850
- **입력란 아래에 같은 목록을 한 번 더 그리던 미리보기를 없앤다.** (2026-12-01)
  - 까닭: 입력란이 목록을 바로 보이게 된 뒤로 같은 글을 두 번 보였다.
  - 출처: #903
- **프로젝트 밖 화면에서도 「열린 대화에 붙이기」가 열린 대화의 입력란에 붙인다.** (2026-12-02)
  - 출처: #999
- **큰 부위 안에서는 글 한 덩이에 상자를 그리고, 글을 끌어 고를 수 있게 한다.** (2026-12-13)
  - 까닭: 피드백 화면은 가리킨 자리의 4분의 3이 화면 전체인 부위여서 상자가 화면 테두리에 붙어 보이지 않았고, 보고서 줄처럼 제 상자가 없는 부위(display: contents)는 상자가 왼쪽 위 구석의 점이 되었다.
  - 다시 볼 때: 화면마다 작은 부위 이름이 충분히 붙을 때.
  - 출처: #1275, 사용자 피드백 12/13 14:03

<!-- en -->
- Turn on feedback mode and click a part of the screen to leave feedback. Feedback mode works while a dialog (such as Register project, search or quick memo) is open, and the user can leave feedback on parts inside the dialog.
- Clicking a part first asks where it goes (11/30). "Leave as feedback" opens the feedback box. "Attach to the open chat" attaches the part with its picture to a chat input.
  - Inside a project it goes to that project's agent input. On screens outside a project (Repositories, Settings, Feedback, About and so on) it goes to the input of the conversation open in the right sidebar (Central, an app fix and so on) (12/2).
  - With several open inputs it goes to the input opened last among those on screen. With no open input, the user cannot choose "Attach to the open chat".
  - It is the same tool as "Pick on screen" in the chat input. A part picked there also opens the feedback box when the user chooses "Leave as feedback".
- Before the user submits, they must pick a kind (fix, question, suggestion). Without one, nothing is submitted. A box opened with "Without a part" starts with Suggestion picked.
- Part names follow what the screen calls them. The central work area is "Pane" with one pane, and "Left pane" and "Right pane" when split (11/23).
- A yellow box and name show on the part under the mouse. When the part is larger than a quarter of the screen (screens such as Feedback and Settings, where the whole screen is one part), the box goes on one chunk of text inside it (a row, cell, heading, button, link or picture) and the name is followed by that text. The name stays the part's name, and the text is kept as "Pointed text" (12/13).
- Dragging over text picks just that text as "Pointed text" (12/13). Feedback mode blocks presses, so the browser cannot select text; the app selects the text between where the press started and ended. The first character stays the same when the screen scrolls during the drag, and the end stays inside the list when the user lets go outside it (12/26).
- A formula in "Pointed text" is kept once, as its source `$TeX$`, whether the user drags or clicks. A formula picked only in part is kept whole (12/28).
- In the input, a `-` or `*` at the start of a line followed by a space shows as a bullet •, and a new line continues the •. It is saved as `- `.
- The user can also dictate (12/31). In the local app on a Mac with dictation on, a microphone shows to the left of "Submit". Stopping puts the recognized text at the cursor, and the user submits it separately. `Esc` while speaking cancels only the dictation. Turning it on and the suggestions work as in [The conversation input box](#/about/agents/chat-input). It also works in the boxes that edit feedback already left and in the feedback card of a conversation. New feedback on the phone, and the boxes that edit the done conditions and areas of a report, do not have it.
- Each item saves a picture of the screen at that moment in `feedback/pictures/` of the user's personal repository, so agents see the same screen. The picture is taken when the user submits, so the screen never stalls while they type. Select boxes show the same name as on screen (11/5). A scrolled screen is pictured exactly where the user left it, and the screen does not move while the picture is taken (12/26). Table rows keep the height they had on screen (12/27). A large view opened from a conversation is pictured whole. In place of a large html mockup, the picture shows the image file of the same mockup (12/29).
- Submitted feedback goes up to the user's personal repository on its own once the push interval in Settings › Sync has passed after the last item (30 seconds at first). When pushing is manual, it goes up only when the user presses "Register feedback".
- If the user closes the box or goes to another screen without submitting, their draft stays in this browser. When they turn on feedback mode again, they continue it or discard it.
  - Continue takes the user back to the first screen and opens the box on the same part; submitting clears the draft. Clicking the same part again also opens the draft instead of an empty box (11/21).
  - Up to 20 drafts are kept (10/21). Drafts from before today also show their date.
### Purpose
- Leave what got in the user's way where it happened, before they forget it, and let agents see the screen exactly as they saw it.
### Intent
- Leave feedback from any screen by clicking one part, and the user sets the kind so agents do not guess what they meant.
### Done when
- The user actually uses leaving feedback in their research.
- The user picks a part and leaves feedback on a screen with a dialog open.
- The user continues an unsent draft after looking at another screen.
### Out of scope
- Sending one item straight to the public repository as an issue. Submitted feedback goes to the personal repository (10/22).
### Stop when
- The user decides it is better to leave feedback outside the app (memos, conversations).
### Keep
- Without a kind, nothing is submitted. This keeps a question from being read as a request to change something.
- The speech bubble mark is used only for comments on research content. Feedback does not use it.
- Feedback is kept in the personal repository, not the app repository. So it never collides with an app update.
- The picture is taken when the user submits, not when they click a part. So the input box opens at once.
### Decisions
- **Continue drafts from the bottom bar, and take the picture when the user submits.** (2026-10-21)
  - Source: #212
- **Keep several drafts and pick one from a list.** (2026-10-21)
  - Source: #225
- **Keep the kind picker and Submit on one line, and drop sending to GitHub in the public repository.** (2026-10-22)
  - Source: #247
- **Select boxes no longer come out blank in the picture.** (2026-11-05)
  - Source: #372
- **Clicking the same part again opens the draft.** (2026-11-21)
  - Source: #594
- **A part in the work area is named "Pane", not a sidebar.** (2026-11-23)
  - Source: #647
- **One way to pick on screen: the chat input has the same tool as feedback, and after picking the user can "Attach to the open chat".** (2026-11-30)
  - Source: #850
- **Remove the preview that drew the same list again below the input.** (2026-12-01)
  - Why: once the input itself showed the list, the same text showed twice.
  - Source: #903
- **On screens outside a project, "Attach to the open chat" also attaches to the input of the open conversation.** (2026-12-02)
  - Source: #999
- **Inside a large part, box one chunk of text, and let the user drag to pick text.** (2026-12-13)
  - Why: on the Feedback screen three quarters of the pointed spots were a part that covers the whole screen, so the box hugged the screen edge and could not be seen, and parts without a box of their own (display: contents, such as report rows) drew the box as a dot in the top-left corner.
  - Revisit when: every screen has enough small part names.
  - Source: #1275, the user's feedback 12/13 14:03
