---
title: { ko: 읽으며 묻기, en: Asking while reading }
port: 'pdf-comments'
summary:
  ko: 사용자는 노트, 편집기, PDF에서 글을 골라 하이라이트, 코멘트, 질문을 남깁니다. 에이전트 대화가 질문에 답합니다.
  en: Select text in a note, the editor or a PDF to leave a highlight, a comment or a question. An agent conversation answers the question.
code:
  - apps/web/src/Comments.tsx
  - apps/web/src/pdfLayers.tsx
  - apps/server/src/comments.ts
  - apps/server/src/routes/comments.ts
  - apps/server/src/ask.ts
prs: [300, 315, 335, 460, 469, 483]
---
<!-- ko -->
- **앱은 읽을 것을 노트 옆에 엽니다.** 두 패널이 켜져 있고 사용자가 노트를 쓰는 동안 참고 자료, 진술, 개념노트를 열면 앱이 옆 패널에 보입니다.
- **사용자가 글을 끌어 고르면 고른 글 메뉴가 나옵니다.** 이 메뉴는 노트, 편집기, PDF에서 같습니다.
  - 하이라이트 네 색은 고른 글을 칠합니다.
  - 「코멘트」는 고른 글을 붙인 기록 입력란을 엽니다.
  - 「질문」은 오른쪽 사이드바의 기록 입력란을 엽니다. 앱은 입력란에 고른 글과 `@claude`를 넣습니다. 사용자는 `@codex`나 `@gemini`로 바꿀 수 있습니다.
- 사용자가 하이라이트를 누르면 색 바꾸기, 코멘트 달기, 삭제가 나옵니다.
- **에이전트 대화가 질문에 답합니다.** 대화는 질문한 파일을 읽습니다. 앱은 대화의 마지막 글을 기록에 답으로 적습니다. 사용자가 AI의 API 키를 설정했으면 그 AI가 한 번 답합니다.
- 앱은 `@`로 에이전트를 부른 질문을 바로 보냅니다. 설정 › 에이전트 › 권한과 자동화 범위 › 질문 처리는 앱이 다른 질문을 보내는 때를 정합니다. 값은 「직접 부탁」, 「바로」, 「하루 한 번」입니다. 사용자는 기록 카드 ⋯ 메뉴의 「에이전트에게 보내기」로 질문을 직접 보낼 수 있습니다. 앱 밖에서 일하는 에이전트도 답이 없는 질문에 답할 수 있습니다.
- 앱은 프로젝트 PDF의 기록을 `workbench/comments/<대상>.md`에 저장합니다. 사용자가 카드의 쪽 번호를 누르면 앱이 PDF의 그 자리로 갑니다.
- **에이전트 대화는 사용자가 보는 화면을 압니다.** 앱은 사용자가 말을 보낼 때마다 화면 이름, 프로젝트, 노트나 파일을 대화에 함께 보냅니다. 화면이 앞과 같으면 대화는 그 줄을 읽지 않습니다. 사용자가 여러 기기를 쓰면 앱은 마지막으로 보낸 기기의 화면을 보냅니다.
- 입력란의 ＋ › 「지금 화면 추가」는 지금 화면을 칩으로 붙입니다. ＋ › 「고른 글 추가」는 마지막으로 고른 글을 칩으로 붙입니다.
### 결정
- 2026-11-21 **메모에서 `@`로 에이전트를 부르면 그 메모는 질문이 된다.**
<!-- en -->
- **The app opens reading material next to the note.** If two panes are on and you open a reference, a statement or a concept note while you write a note, the app shows it in the side pane.
- **Drag over text to select it and open the selection menu.** The menu is the same in notes, the editor and PDFs.
  - The four highlight colors color the selected text.
  - "Comment" opens the record input with the selected text attached.
  - "Question" opens the record input in the right sidebar. The app puts the selected text and `@claude` in the input. You can change it to `@codex` or `@gemini`.
- Click a highlight to change its color, add a comment or delete it.
- **An agent conversation answers the question.** The conversation reads the file that the question is about. The app writes the last message of the conversation in the record as the answer. If you set an API key for an AI, that AI answers once.
- The app immediately sends a question that calls an agent with `@`. Settings › Agents › Permissions and automation › Questions sets when the app sends other questions: when you ask, right away, or once a day. You can also send a question with "Send to agent" in the ⋯ menu of the record card. Agents that work outside the app can also answer questions that have no answer.
- The app saves the records of a project PDF in `workbench/comments/<target>.md`. Click the page number on a card to go to that place in the PDF.
- **An agent conversation knows the screen that you see.** When you send a message, the app also sends the screen name, the project, and the note or file. If the screen did not change, the conversation does not read that line. If you use more than one device, the app sends the screen of the device that sent the last message.
- ＋ › "Add current screen" in the input attaches the current screen as a chip. ＋ › "Add selected text" attaches the text that you last selected as a chip.
### Decisions
- 2026-11-21 **A memo that calls an agent with `@` becomes a question.**
