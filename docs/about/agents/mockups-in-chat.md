---
id: mockups-in-chat
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 시안을 대화에서 바로, en: Mockups right in the conversation }
goal:
  ko: 사용자는 앱 고치기 대화가 만든 화면 시안을 대화 안에서 크게 보고, 그 자리에서 고칠 것을 지시하고, 화면을 바꾸기 전에 진행을 정한다.
  en: The user views an app fix's screen mockups large inside the conversation, gives instructions on them in place, and decides whether to go ahead before the screen changes.
summary:
  ko: 앱 고치기 대화는 화면 시안을 작업 폴더의 mockups/에 그림(과 html)으로 만들고, 대화 글에 그 경로가 나오면 시안이 그 아래에 보입니다. 크게 본 시안 옆에서 바로 지시하고, 화면을 바꾸기 전에는 시안 카드로 사용자에게만 진행을 묻습니다.
  en: An app fix makes screen mockups as pictures (and html) in mockups/ of its work folder, and when that path appears in the conversation the mockup shows under it. The user gives instructions next to the large view, and before changing a screen the agent asks the user alone with a mockup card.
code:
  - apps/web/src/Mockups.tsx
  - apps/web/src/PictureChat.tsx
  - apps/web/src/ChatItemBody.tsx
  - apps/web/src/FileViewer.tsx
  - apps/server/src/appChatEdit.ts
  - apps/web/src/pictureMarks.ts
  - apps/web/src/MarkLayer.tsx
  - apps/web/src/markPage.ts
  - apps/web/src/attachCrop.ts
  - apps/server/src/mockupPlace.ts
  - apps/server/src/agentMockupChats.ts
  - apps/server/src/agentMockupAsk.ts
  - apps/server/src/agentMockupText.ts
  - apps/server/src/routes/agentMockups.ts
---
<!-- ko -->
- **시안을 대화에서 바로**(11/19): 앱 고치기 대화는 화면 시안을 자기 작업 폴더의 `mockups/`에 그림(png)과, 있으면 html로 만들고 그 경로를 글과 보고에 적습니다. 대화 글 · 사용자의 지시에 그 경로가 나오면 글 아래에 시안 그림이 작게 보이고, 누르면 앱 안에서 크게 봅니다. 「새 창에서 열기」는 html이, 없으면 그림이 열립니다.
- **그림 + 대화**(12/18, 11/23 시안 지시를 바꿈): 크게 본 시안 옆에 이 대화가 그대로 보입니다. 앞 대화를 처음부터 올려 읽을 수 있고, 시안이 나온 답이 가운데에 오게 열립니다(그 답을 따로 칠하지 않습니다, 12/28). 입력란에는 그 시안이 붙고, 보내면 이 대화의 보통 지시로 갑니다(일하는 중이면 그 차례에 섞어 읽음). 위 줄 알약 막대의 「댓글」(12/22)을 켜고 그림을 누르면 점, 끌면 영역 옆에 댓글 칸이 열립니다. 「보내기」는 그 말과 위치(그림 대비 % · 픽셀)를 이 대화로 바로 보내고, 「모으기」는 ①②로 옆 입력란에 붙입니다. 긴 시안 html은 스크롤한 만큼 더해 쪽 전체 기준으로 위치를 적고, 표시한 곳의 글도 함께 보냅니다. 스크롤하면 표시도 따라 움직입니다(12/27). 막대로 그림을 키우고 줄이기도 합니다. 입력란이 없는 대화(다른 컴퓨터의 대화 등)에는 「댓글」이 없습니다. 같은 부품(`PictureChat`)이 대화 글 속 그림 · pdf 링크도 엽니다(에이전트 답 읽기). 창의 위 줄은 그림 쪽(이름 · 단추)과 대화 쪽(접기 · ×)으로 나뉘고, 두 칸 사이와 위 줄 아래에 경계선이 있습니다(12/23).
- **댓글로 고른 영역**(12/28): 그림에서 영역을 끌어 댓글을 달면 그때의 그림에서 그 영역을 잘라 둡니다. 보낸 말풍선에는 이름 칩 위에 영역의 그림이 보이고, 누르면 크게 봅니다. 「모으기」로 붙인 것은 입력란에 영역의 그림과 번호로 보입니다. 그림을 나중에 다시 그려도 잘라 둔 그림은 그대로입니다. 이 그림은 사용자가 보는 것이고, 에이전트에게는 위치 글만 갑니다. 대화를 지우면 함께 지웁니다.
  - 시안 html은 같은 이름의 그림 파일이 그 쪽과 가로세로 비율이 같을 때 그 그림에서 자릅니다. 비율이 다르면 그때 보고 있던 쪽의 모습에서 자릅니다(1/1). 쪽 안의 칸만 스크롤했거나 밖의 그림을 쓰는 시안처럼 똑같이 그릴 수 없을 때는 자르지 않습니다. 자를 수 없으면 이름 칩만 보이고 댓글은 그대로 갑니다. 점으로 찍은 댓글과 표 · 글 · PDF의 댓글에도 그림이 없습니다.
  - 이름 칩을 누르면 그 시안이 열립니다. 창 안에서 누르면 처음 열었던 그림들로 돌아갑니다. 피드백의 그림 창에서 단 댓글의 칩도 같습니다(1/1).
- **크게 본 파일 고치기**(12/28): 크게 본 코드 · 글 파일의 막대에도 작업물과 같은 「보기 · 수정 · 저장」이 있습니다. 앱 고치기 대화의 파일은 그 대화의 작업 폴더에 저장되고, 커밋하지 않으며 다음 PR에 함께 올라갑니다. 프로젝트의 파일은 [파일 탭](#/about/project/files)과 같은 규칙으로 저장합니다.
  - 여는 사이 에이전트가 그 파일을 고쳤으면 저장하지 않고 알립니다. 고친 글은 남습니다.
  - 작업 폴더를 치운 대화의 파일, 잠긴 글, 링크, 1MB가 넘거나 UTF-8이 아닌 파일, 웹 쪽(html)에는 「수정」이 없습니다.
- 앱은 그 대화 작업 폴더의 `mockups/` 안 그림 · html만 내주고, 그 밖을 가리키는 파일은 막습니다.
- PR을 합치거나 대화를 보관해 작업 폴더를 치운 뒤에도(11/25) 시안은 앱 설정 폴더에 남아 대화에서 그대로 보이고, 대화를 지우면 함께 지웁니다.
- **시안 카드**(11/30): 화면을 바꾸기 전에는 시안 카드로 사용자에게만 진행을 묻습니다. 중앙은 시안 카드에 답하지 않습니다. 시안이 둘 이상이면 카드에 「시안 3개」처럼 수를 보이고, 그림을 카드 폭에 맞춰 나란히 줄입니다(12/27).
### 목적
- 화면을 바꾸기 전에 사용자가 시안을 보고 고칠 것을 말하고, 진행을 정합니다.
### 의도
- 시안은 대화 안에서 보고 그 자리에서 지시합니다. 화면을 바꿀지는 사용자만 정합니다.
### 종결 조건
- 사용자는 대화 속 시안을 실제 연구에 쓴다.
- 사용자는 크게 본 시안 옆에서 고칠 것을 적어 보낸다.
- 사용자는 작업 폴더를 치운 뒤에도 그 대화의 시안을 다시 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 시안을 대화 밖(디자인 도구 · 웹 견본)에서만 보는 편이 낫다고 판단할 때.
### 지킬 것
- 앱은 그 대화 작업 폴더의 `mockups/` 안 그림 · html만 내줍니다. 그 밖을 가리키는 파일은 막습니다.
- 크게 본 파일의 저장은 사용자만 하고, 그 대화의 작업 폴더 밖(도는 앱의 폴더 등)에는 쓰지 않습니다.
- 시안 카드는 사용자만 답합니다.
- 작업 폴더를 치워도 시안은 남기고, 대화를 지울 때 함께 지웁니다.
### 결정
- **대화 글에 나온 시안(`mockups/`)을 그 아래 그림으로 보이고, 크게 보기 · 새 창 링크를 둔다.** (2026-11-19)
  - 출처: #468
- **크게 본 시안에서 바로 에이전트에게 지시한다.** (2026-11-23)
  - 출처: #641
- **끝난 앱 고치기 대화의 작업 폴더와 브랜치를 저절로 치우고 시안은 남긴다.** (2026-11-25)
  - 출처: #689
- **화면 시안은 사용자만 답하는 카드로 묻는다.** (2026-11-30)
  - 출처: #877
- **크게 본 그림 옆에는 그 대화를 그대로 두고, 그림 위 위치를 찍어 붙인다. 이 「그림 + 대화」는 한 부품으로 대화 속 그림 · 시안과 피드백 그림 창에 함께 쓴다.** (2026-12-18)
  - 까닭: 사용자(12/18) 「파일을 눌렀을 때 시안보는 페이지처럼 그림을 두고 오른쪽에 채팅창」 · 「이전의 대화도 옆 채팅창에서」 · 「시안의 위치를 지칭할 수 있는 도구」 · 「그림 + 채팅 도구 자체를 만들고 공통으로」, 시안 카드 A.
  - 다시 볼 때: 사용자가 크게 본 그림 옆의 대화가 좁거나, 위치 찍기를 쓰지 않는다고 할 때.
  - 출처: 12/18 사용자 대화와 시안 카드
- **「위치 찍기」를 알약 막대의 「댓글」로 합친다. 고른 곳 옆에서 바로 말하고, 앱의 다른 보는 곳과 같은 막대를 쓴다(사용자 승인, 명세 122).** (2026-12-22)
  - 까닭: 위치를 찍은 뒤 옆 입력란으로 가서 말을 적어야 했고, 같은 일을 하는 도구가 화면마다 달랐다.
  - 다시 볼 때: 댓글 칸이 그림을 가려 불편하다고 할 때.
  - 출처: 사용자 결정(12/22 「공통적으로 사용할 수 있도록 해줘」)
- **대화에서 무엇을 열어도 그 대화는 옆에 남는다. 그 프로젝트의 사이드바에서는 가운데 탭, 그 밖에서는 「그림 + 대화」 창으로 연다. 이 창은 그림뿐 아니라 표 · 글 · 웹 쪽 · 파일도 보인다(사용자 승인, 명세 124).** (2026-12-22)
  - 까닭: 에이전트 화면에서 작업물을 누르면 프로젝트 화면으로 옮겨 가, 보던 대화로 바로 돌아오지 못했다. 누르자마자 가운데 탭으로 옮기는 안은 잠깐 볼 때도 화면이 통째로 바뀌고, 대화 없는 팝업은 고칠 점을 말할 수 없어 고르지 않았다.
  - 다시 볼 때: 늘 「탭으로 열기」를 누를 때.
  - 출처: 사용자 결정(12/22 「일관된 규칙을 세워보자」, 시안을 본 뒤 「진행」)
- **크게 본 작업물과 코드 · 글 파일을 그 창에서 바로 고친다. 막대에 가운데 탭과 같은 「보기 · 수정 · 저장」을 둔다(사용자 결정).** (2026-12-27)
  - 까닭: 고칠 곳을 보고도 탭으로 옮겨야 고칠 수 있었다. 처음에는 크게 보기에서 댓글과 확대만 하기로 했다(명세 124).
  - 다시 볼 때: 저장하지 않은 것을 묻는 창이 자주 방해가 될 때.
  - 출처: 사용자 결정(12/27 피드백 「크게보기 창에서도 바로 편집할 수 있으면」, 시안을 본 뒤 「추천대로 하자」)
- **막대는 이름과 같은 줄에 둔다. 다 들어가지 않을 때만 선으로 나뉜 둘째 줄로 간다. 크게 보기와 작업물 탭이 같다(사용자 결정).** (2026-12-28)
  - 까닭: 막대가 제 줄을 차지해 보는 것이 50px 내려갔다. 좁을 때 단추를 숨기거나 옆으로 굴리면 도구가 보이지 않는다.
  - 다시 볼 때: 창 폭을 바꿀 때 막대가 줄을 오가는 것이 거슬린다고 할 때.
  - 출처: 사용자 결정(12/28 「툴바때문에 영역이 조금씩 다 내려가는건가?」, 「한줄 더 만들게 할까」, 시안을 본 뒤 「둘째 줄과 첫째줄 사이에 구분선을」)
- **댓글로 고른 영역을 댓글을 단 때의 그림에서 잘라 대화에 보인다. 에이전트에게는 보내지 않는다(사용자 승인).** (2026-12-28)
  - 까닭: 보낸 뒤에는 이름과 번호만 남아 ①이 어디였는지 알 수 없었다. 볼 때마다 다시 자르면 시안을 다시 그린 뒤 다른 모습이 보인다.
  - 다시 볼 때: html 시안에서 그림 없이 칩만 남는 일이 잦을 때.
  - 출처: 사용자 결정(12/28 피드백 「영역을 crop해서 보는 경우, 대화에서도 확인할 수 있으면」, 시안을 본 뒤 「진행」)

<!-- en -->
- **Mockups right in the conversation** (11/19): an app fix puts screen mockups in `mockups/` of its work folder as a picture (png) and, if it made one, html, and writes the path in its text and report. When that path appears in an agent's text or the user's message, a small picture of the mockup shows under it; click it to view it large in the app. "Open in a new window" opens the html, or the picture when there is no html.
- **Picture + conversation** (12/18, replaces the 11/23 mockup instruction box): the large mockup shows this conversation beside it as it is. The user can scroll up through the whole conversation, and it opens with the reply that showed the mockup in the middle (that reply is not shaded, 12/28). The mockup is attached to the input, and a sent message goes to this conversation as a normal message (read within the current turn if the agent is working). Turn on "Ask" in the pill bar of the top row (12/22), then click the picture for a point or drag for an area, and an input opens beside it. "Send" sends the words and the position (% and pixels of the picture) to this conversation right away; "Collect" adds them to the input beside the picture, numbered ①②. On a long html mockup the position counts the scrolled distance, so it is relative to the whole page, and the text at the marked place is sent too. The marks move with the page when it scrolls (12/27). The bar also zooms the picture. A conversation without an input (one on another computer, for example) has no "Ask". The same part (`PictureChat`) also opens picture and pdf links in conversation text (Reading agent replies). The top row splits into a picture side (name, buttons) and a conversation side (fold, ×), with border lines between the two parts and under the row (12/23).
- **The area picked for an ask** (12/28): when the user drags an area on a picture to ask about it, the app cuts that area out of the picture as it is then. The sent message shows the cut picture above the name chip; click it to view it large. A collected ask shows in the input as the cut picture with its number. The cut picture stays the same when the original is drawn again. It is for the user to see: the agent gets only the position text. Deleting the conversation deletes it too.
  - For an html mockup the area is cut from the picture file of the same name, when that file has the same width-to-height ratio as the page. When the ratio differs, it is cut from the page as the user saw it then (1/1). Nothing is cut when the page cannot be drawn the same, for example when only a pane inside it was scrolled or it uses outside pictures. When nothing can be cut, only the name chip shows and the ask is sent as usual. Asks on a point, and on tables, texts and PDFs, have no picture either.
  - Click the name chip to open that mockup. Inside the large view it goes back to the pictures the view was opened with. The chip of an ask made in the feedback picture view works the same (1/1).
- **Editing a file shown large** (12/28): the bar of a large code or text file has the same "View", "Edit" and "Save" as an output. A file of an app fix is saved in the work folder of that conversation, without a commit, and goes up with its next pull request. A project file is saved by the same rules as in a [file tab](#/about/project/files).
  - If the agent changed the file in the meantime, nothing is saved and a notice says so. The user's text stays.
  - There is no "Edit" on files of a conversation whose work folder was cleared, locked texts, links, files over 1 MB or not in UTF-8, and web pages (html).
- The app serves only pictures and html inside `mockups/` of that conversation's work folder and blocks files that point elsewhere.
- After the work folder is cleared when the pull request is merged or the conversation is archived (11/25), mockups stay in the app settings folder and still show in the conversation; deleting the conversation deletes them too.
- **Mockup card** (11/30): before changing a screen, the agent asks the user alone, with a mockup card, whether to go ahead. Central does not answer mockup cards. With two or more mockups the card shows how many ("3 mockups") and shrinks the pictures to fit side by side in its width (12/27).
### Purpose
- Before a screen changes, the user sees the mockup, says what to change, and decides whether to go ahead.
### Intent
- Mockups are viewed inside the conversation and instructions are given in place. Only the user decides whether a screen changes.
### Done when
- The user actually uses mockups in conversations in their research.
- The user types what to change next to a large mockup and send it.
- The user sees a conversation's mockups again after its work folder was cleared.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to view mockups only outside the conversation (a design tool or web samples).
### Keep
- The app serves only pictures and html inside `mockups/` of that conversation's work folder. Files that point elsewhere are blocked.
- Only the user saves a file shown large, and nothing is written outside the work folder of that conversation (such as the folder of the running app).
- Only the user answers mockup cards.
- Mockups stay when the work folder is cleared, and go when the conversation is deleted.
### Decisions
- **Mockups (`mockups/`) named in a conversation show as pictures under the text, with a large view and a new-window link.** (2026-11-19)
  - Source: #468
- **The user instructs the agent right from the large mockup view.** (2026-11-23)
  - Source: #641
- **Finished app fixes clear their work folder and branch by themselves and keep the mockups.** (2026-11-25)
  - Source: #689
- **Screen mockups ask with a card only the user answers.** (2026-11-30)
  - Source: #877
- **A large picture keeps its conversation beside it as it is, and spots on the picture can be marked and attached. This "picture + conversation" is one part shared by pictures and mockups in conversations and the feedback picture view.** (2026-12-18)
  - Why: the user (12/18) "when I click a file, show the picture like the mockup page with the chat on the right", "the earlier conversation must show in that chat too", "a tool to point at a spot on the mockup", "make the picture + chat tool itself and share it", mockup card A.
  - Revisit when: the user finds the conversation beside the picture too narrow, or does not use marking.
  - Source: the user's 12/18 conversation and mockup card
- **"Mark a spot" becomes "Ask" in the pill bar. The user writes right beside the place, with the same bar as the other viewing places in the app (user approval, spec 122).** (2026-12-22)
  - Why: after marking a spot the user had to go to the input to write, and each screen had its own tool for the same thing.
  - Revisit when: the input beside the place covers the picture too much.
  - Source: user decision (12/22)
- **Whatever the user opens from a conversation, that conversation stays beside it. From that project's sidebar it opens as a tab in the center, from anywhere else in the "picture + conversation" view, which now also shows tables, texts, web pages and files (user approval, spec 124).** (2026-12-22)
  - Why: clicking an output on the agent page moved to the project page, with no direct way back to the conversation. Not chosen: moving to a center tab at once with the conversation in the sidebar (the whole screen changes even for a quick look); a popup without the conversation (no way to say what to fix).
  - Revisit when: the user always presses "Open in a tab".
  - Source: user decision (12/22)
- **An output or a code or text file shown large is edited right in that window. Its bar has the same "View", "Edit" and "Save" as the center tab (user decision).** (2026-12-27)
  - Why: the user saw what to change but had to move to a tab to change it. At first the large view only had comments and zoom (spec 124).
  - Revisit when: the question about unsaved edits gets in the way too often.
  - Source: user decision (12/27 feedback, "go with the recommendation" after the mockup)
- **The bar sits in the same row as the name. Only when it does not fit does it move to a second row, with a line between the rows. The large view and the output tab work the same way (user decision).** (2026-12-28)
  - Why: a bar with its own row pushed the content down by 50px. Hiding buttons or scrolling them sideways when space is short would keep tools out of sight.
  - Revisit when: the bar moving between rows while a window is resized is distracting.
  - Source: user decision (12/28 "does the toolbar push everything down?", "add one more row?", and a line between the rows after the mockup)
- **The area picked for an ask is cut out of the picture as it was when asked, and shown in the conversation. It is not sent to the agent (user approval).** (2026-12-28)
  - Why: after sending, only the name and number were left, so the user could not tell where ① was. Cutting again on every view would show something else after the mockup is redrawn.
  - Revisit when: asks on html mockups often end up with only the chip.
  - Source: user decision (12/28 feedback, "go ahead" after the mockup)
