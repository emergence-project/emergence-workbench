---
id: first-run
title: { ko: 시작하기, en: First steps }
summary:
  ko: 에이전트를 고르고 대화로 앱을 둘러봅니다. 첫 프로젝트를 만들 때 폴더를 정하고 질문을 연습할 수 있습니다.
  en: Choose an agent for a conversational tour. Pick a folder and practice asking a question when creating your first project.
code: [apps/web/src/NextActions.tsx, apps/server/src/agentCentral.ts, apps/server/src/agentMainChat.ts, apps/web/src/RegisterDialog.tsx, apps/web/src/App.tsx, apps/web/src/RecordComposer.tsx, apps/web/src/AgentTour.tsx, apps/server/src/tour.ts, apps/web/src/ChatGptConnect.tsx, apps/web/src/Tutorial.tsx, apps/web/src/tutorialGuide.tsx, apps/web/src/styles/tutorial.css, apps/web/src/styles/parts/guide.css, apps/web/src/api/tutorial.ts, apps/server/src/tutorial.ts, apps/server/src/routes/tutorial.ts, packages/core/src/contract/tutorial.ts]
was: [home/first-run]
---
<!-- ko -->
- 새 설치에서 처음 앱을 열면 **시작하기**가 열립니다. **건너뛰기**로 닫거나 설정 › 앱 기본정보에서 다시 볼 수 있습니다.

- **에이전트 로그인**에서 사용할 에이전트를 고릅니다. ChatGPT 계정은 **ChatGPT · Codex**를 선택합니다. 선택한 에이전트는 새 대화와 노트 질문에도 쓰입니다.
- **둘러보기 시작**을 누르면 입력란 위에 **다음 행동**이 펼쳐집니다. 항목을 누르면 그 질문을 보냅니다. 직접 질문을 써도 됩니다. 에이전트가 아직 보지 않은 화면에 관한 질문을 제안합니다. 추천이 없거나 꺼져 있으면 기본 길잡이가 나옵니다. 오른쪽 사이드바에서 대화하면서 화면을 이동합니다. 읽기 전용 예시의 실험 노트, 논문 찾기, 개념노트 만들기, 책 · 강의 추가에서 강조된 곳을 누르면 확인 표시와 설명이 나옵니다. **접기**로 닫은 뒤 오른쪽 위 사이드바 단추로 다시 엽니다.

- 둘러보기는 **중앙** 대화에서 진행합니다. 중앙이 없으면 선택한 에이전트로 엽니다. 이미 있으면 그 대화를 이어갑니다. 안내 중에는 지금 화면과 연습 상태를 함께 보냅니다. **끝내기**를 눌러도 대화와 기록은 그대로 남고 자동 화면 이동만 끝납니다. 이때 나오는 끝 화면에서 **중앙과 이어서 정하기**를 누르면 쓰는 방법을 중앙과 이어서 정합니다.

- 둘러보기의 **프로젝트 만들기**나, 끝낸 뒤 레일의 ＋(프로젝트 등록)를 누르면 새 프로젝트 창이 열립니다. 거기서 제목과 폴더를 정합니다. **시작 준비**에서 중앙이 정리한 프로젝트 설명 초안을 읽고 필요하면 고친 뒤 **이 내용 확인**을 누릅니다. **가져오지 않기**를 누르면 직접 적거나 비워 둘 수 있습니다. **에이전트와 만들기**는 확인한 설명을 프로젝트 주 대화의 첫 질문에 포함합니다. **바로 만들기**는 설명을 저장하고 프로젝트 첫 화면을 엽니다.
- 첫 프로젝트의 첫 화면에서 **연습하기**를 선택하면 노트가 열립니다. 노트가 없을 때만 예제 노트를 만듭니다. 글을 선택하고 **질문**을 눌러 보내면 기록에서 답을 확인할 수 있습니다.

<!-- en -->
- First steps opens on a new installation. Skip it or replay it from Settings › About this app.

- Choose your agent for new chats and note questions. For ChatGPT, select **ChatGPT · Codex**.
- **Start tour** opens Central with your chosen agent or continues the existing Central conversation. **Next steps** opens above the input box. Pick a question to send it or type your own. The agent suggests questions about unvisited screens. Built-in navigation appears when suggestions are off or absent. Follow the highlights in the sidebar.
- During the tour the agent receives screen and practice status. Finish stops automatic navigation and leaves the conversation open with its history. The last screen has **Continue with Central**, which goes on to settle how you want to use the app.
- **Create project** in the tour, or ＋ (Register project) on the rail afterwards, opens the New project window. Choose a title and folder. In Getting ready, review Central’s draft, edit it and choose **Confirm this text**. Choose **Skip import** to write your own or leave it blank. Create with the agent to pass the confirmed description to the project’s main conversation. Creating directly saves the description and opens the overview. The full Central conversation stays separate.
- Choose **Practice** on the first project overview to open a note. This creates one sample note only if none exist. Select text and send a question to see the reply in records.
