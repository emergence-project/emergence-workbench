---
id: rules
card: feature
tier: core
status: done
definition: layout/project
component: 프로젝트 정보
title: { ko: 규칙, en: Rules }
goal:
  ko: 사용자는 에이전트가 이 저장소에서 읽는 규칙과 결정을 한 쪽에서 보고, 지침 파일을 고치고 잠근다.
  en: The user sees on one page the rules and decisions that agents read in this repository, and edits and locks the guidance files.
summary:
  ko: 「프로젝트 정보」의 규칙은 에이전트가 이 저장소에서 읽는 것(`AGENTS.md` · `CLAUDE.md`, `workbench/rules/`, `STATUS.md`의 규칙 절, 결정)을 보입니다. 사용자는 지침 파일을 탭으로 열어 고치고 잠급니다.
  en: Rules in "Project info" shows what agents read in this repository (`AGENTS.md` · `CLAUDE.md`, `workbench/rules/`, the rule sections of `STATUS.md`, and decisions). The user opens a guidance file in a tab to edit and lock it.
code:
  - apps/web/src/ProjectInfoPage.tsx
  - apps/web/src/GuideFile.tsx
  - apps/web/src/RuleRows.tsx
  - apps/server/src/guideFiles.ts
  - apps/server/src/guideLocks.ts
  - apps/server/src/operatingDocs.ts
  - apps/server/src/routes/operatingDocs.ts
  - apps/server/src/agentLockedWrite.ts
  - apps/server/src/routes/rules.ts
  - apps/server/src/mcpRuleDocs.ts
  - apps/server/src/agentRules.ts
  - apps/server/src/agentGuideCard.ts
  - apps/server/src/mcpGuide.ts
  - apps/server/src/routes/agentGuideCard.ts
  - apps/web/src/AgentGuideCard.tsx
mcp: [rules, guide_propose]
---
<!-- ko -->
- 규칙은 에이전트가 이 저장소에서 읽는 것입니다. 위에서부터 지침 파일, 결정, 앱이 모은 글을 보입니다. 긴 글은 접어 두어 첫 화면에서 무엇이 있는지 봅니다(12/23).
- 지침 파일은 `AGENTS.md` · `CLAUDE.md`(늘 읽음)와 `workbench/rules/`의 파일(필요할 때 읽음)입니다. 한 줄에 하나씩, 잠긴 것은 「잠김」으로 보입니다. 누르면 가운데 탭으로 엽니다.
- 결정(`workbench/decisions/`)은 새것부터 다섯 개를 보이고, 나머지는 「n개 더 보기」로 폅니다. 뒤집힌 결정은 흐립니다. 누르면 본문을 펼칩니다.
- 앱이 모은 글은 `STATUS.md`의 규칙 절(공통 규칙 포함)과 이 프로젝트의 대화가 받는 지침 전체입니다. 읽기만 하고, 누르면 펼칩니다.
- 지침 파일의 탭에서 연필을 누르면 원문을 고칩니다. 머리말은 보이지 않고 그대로 남습니다. 그 사이 바깥에서 파일이 바뀌었으면 저장하지 않고 알립니다. 저장하지 않은 글은 앱을 새로 고치기 전까지 남습니다.
- 「잠그기」를 켜면 파일 머리말에 `locked: true`를 적고, 풀기 전에는 앱에서 고치지 않습니다. 고치기와 잠금은 사용자만 합니다. 에이전트의 요청은 거절합니다.
- 에이전트는 지침을 바꾸자고 「지침 제안」 카드로 청합니다(`guide_propose`). 카드는 바뀔 파일과 바뀐 줄을 보이고, 사용자가 「승인」을 눌러야 파일에 들어갑니다. 「거절」하면 파일은 그대로입니다. 그 사이 파일이 바뀌었으면 넣지 않고 알립니다. 답은 사용자의 다음 말과 함께 에이전트에게 전합니다.
  - 프로젝트 대화는 같은 카드로 새 결정과 새 규칙도 제안합니다(12/28). 카드에 「새 파일」이 보이고, 승인해야 파일이 생깁니다. 머리말(`status: accepted`)은 앱이 씁니다. 같은 이름의 파일이 있으면 덮어쓰지 않습니다. 옛 결정을 대신하는 결정이면 카드에 옛 결정을 보이고, 승인하면 옛 결정의 상태만 `superseded`로 바꿉니다.
  - 파일 이름과 폴더는 글 상자 밖에 보이고 카드에서 고치지 않습니다. 「수정」을 누르면 글 상자가 입력란이 되고, 「고친 글로 승인」하면 고친 글이 들어갑니다. 지울 줄은 고치는 동안에도 보입니다. 「취소」하면 제안한 글로 돌아갑니다(12/28).
  - 「의견 쓰기」의 ↑는 의견만 보냅니다. 파일은 그대로이고 카드는 닫히며, 에이전트가 바로 이어서 일합니다. 의견을 적고 승인이나 거절을 누르면 의견도 그 답과 함께 바로 갑니다. 에이전트는 사용자가 고친 글도 받습니다. 고치던 글과 적던 의견은 다른 화면을 보고 와도 남습니다(12/28).
- 프로젝트 대화는 그 프로젝트의 지침 파일과 새 결정만, 중앙 대화는 공통 규칙만 제안합니다. 앱 고치기 대화는 같은 카드로 [앱 문서](#/about/settings/app-docs)의 글을 제안합니다. 잠긴 지침의 카드에는 「잠긴 지침」이 보이고, 승인하면 그 한 번만 들어가고 잠금은 남습니다.
- 프로젝트 대화는 지침 파일을 이 카드로만 바꾸라는 안내를 받습니다. 노트 도구로 지침 파일을 열거나 고치려 하면 거절하고 이 카드를 알립니다(12/26).
- 프로젝트 대화는 잠긴 지침을 쓰기 도구로도 셸 명령으로도 고치지 못합니다. 격리된 대화는 OS 격리가, 격리가 없는 대화는 명령 판정이 막습니다. 거절된 에이전트는 바꿀 글을 사용자에게 보이라는 안내를 받습니다. 새로 만드는 규칙과 잠기지 않은 규칙은 막지 않습니다. 있는 지침을 읽지 못하면 잠긴 것으로 봅니다.
- 잠그거나 풀면 격리가 없는 대화에는 바로 듣습니다. 격리된 대화의 셸에는 다음 지시부터 듣습니다(뒤에서 도는 명령이 있으면 그것이 끝난 뒤).
- 확실히 막는 것은 격리입니다. 격리가 없는 대화의 셸은 명령 글을 읽어 흔한 꼴만 막습니다. 앱 밖 에이전트의 쓰기는 미리 막지 못합니다. 바뀐 것은 `agent:check`가 알립니다.
- 공통 규칙은 설정 › 에이전트 › 공통 규칙에서 고칩니다. 지침 파일 목록의 「공통 규칙」 줄이 그리로 갑니다.
- 지식 라이브러리(에이전트가 쓰는 이름 `_library`)는 프로젝트가 아닙니다. 그래도 지식 화면의 대화가 규칙 · 현황을 물으면(`rules` · `project_status`), 라이브러리 폴더의 `AGENTS.md` · `CLAUDE.md`와 짧은 현황(무엇인지 · 쓸 도구 · 답할 질문과 지시 · 끝나지 않은 라이브러리 작업의 수)으로 답합니다(12/2).
- 운영 문서(`workbench/operations/`)는 기호표 · 용어 · 파일 안내처럼 에이전트가 승인 없이 고쳐 가며 쓰는 참고 글입니다(12/29, 명세 158). 지금은 에이전트가 만들고 읽고 고치는 길만 있고, 이 쪽에는 아직 보이지 않습니다.
  - 에이전트가 자기 글을 고친 것은 바로 들어가고 버전 기록에 남습니다. 사용자가 쓴 문단과 누가 썼는지 모르는 문단은 제안으로 남습니다([내 문단에 대한 제안](#/about/common/suggestions)).
  - 에이전트에게는 `STATUS.md`에 제목과 경로만 보이고, 지시가 아니라 참고하는 글이라고 알립니다. 본문은 대화의 지침에 넣지 않습니다.
  - 에이전트는 운영 문서를 운영 안의 폴더 사이로만 옮깁니다. 규칙과 운영 문서 사이로 옮기는 요청은 거절합니다.
### 목적
- 에이전트가 무엇을 읽고 일하는지 사용자가 같은 글로 확인하고, 그 자리에서 고치고 싶습니다.
### 의도
- 규칙의 정본은 저장소의 파일입니다. 앱은 그것을 모아 보이고, 고친 글을 그 파일에 바로 씁니다.
### 종결 조건
- 사용자는 규칙 쪽을 실제 연구에 쓴다.
- 사용자는 에이전트가 읽는 규칙과 결정을 한 쪽에서 확인한다.
### 범위 밖
- 있는 결정의 본문과 `STATUS.md`의 규칙 절은 고치지 않습니다. 결정을 뒤집을 때는 새 결정을 씁니다.
- 지침 파일을 옮기거나 지우지 않습니다. 새 파일은 사용자가 카드에서 승인한 결정과 규칙만 만듭니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 지침 파일을 고치고 잠그는 것과 지침 제안을 승인하는 것은 사용자만 합니다.
- 바깥에서 바뀐 지침 파일을 덮어쓰지 않습니다.
- 에이전트가 읽는 규칙과 같은 글을 보입니다.
### 결정
- **지식 라이브러리의 대화가 규칙 · 현황을 물으면 라이브러리 폴더의 규칙과 짧은 현황으로 답한다. 그 전에는 「등록되지 않은 프로젝트」로 거절했다.** (2026-12-02)
  - 출처: #976
- **공통 규칙은 설정 › 에이전트 아래에서 고친다.** (2026-12-05)
  - 출처: #1044
- **규칙 쪽에서 지침 파일을 고치고 잠근다. 그 전에는 읽기 전용이었다. 잠금은 앱 저장소의 보호 목록이 아니라 노트와 같은 `locked: true`로 한다.** (2026-12-23)
  - 까닭: 사용자가 지침을 앱에서 고치고 싶어 했다. 보호 목록은 앱을 고치는 대화에만 듣고, `locked: true`는 노트와 `agent:check`가 이미 쓴다.
  - 다시 볼 때: 잠근 지침이 앱 밖에서 자주 바뀔 때.
  - 출처: 피드백 12/13 19:34, 명세 126
- **규칙 쪽은 지침 파일 목록으로 시작하고, 긴 글은 접는다. 왼쪽 목록은 「규칙」 한 줄로 둔다. 그 전에는 `AGENTS.md` 전문이 먼저 나왔다.** (2026-12-23)
  - 까닭: 지침이 긴 프로젝트에서 쪽이 화면 열 개 길이라, 파일 목록과 결정이 보이지 않았다. 왼쪽 「규칙」 아래에 파일마다 한 줄을 두는 안과 견주어 사용자가 골랐다.
  - 다시 볼 때: 사용자가 `AGENTS.md`를 보려고 매번 한 번 더 누르는 것이 불편할 때.
  - 출처: 피드백 12/13 19:34, 명세 126
- **에이전트의 지침 변경은 대화의 「지침 제안」 카드로 받고, 카드는 바뀐 줄을 처음부터 보인다.** (2026-12-23)
  - 까닭: 사용자가 바뀔 글을 읽고 승인해야 지침이 모르는 사이에 바뀌지 않는다. 바뀐 줄을 버튼 뒤에 접는 안과 견주어 사용자가 골랐다.
  - 다시 볼 때: 바뀐 줄이 길어 카드가 대화를 자주 가릴 때.
  - 출처: 피드백 12/13 19:34, 명세 126
- **새 결정과 새 규칙도 같은 카드로 받는다. 카드에서 글을 고쳐 승인하고 의견을 보낼 수 있다. 파일 이름은 글 상자 밖에 두고, 글 상자에는 바뀌는 글만 둔다.** (2026-12-28)
  - 까닭: 프로젝트 대화는 `workbench/`를 직접 쓰지 못해, 사용자가 정한 것을 결정으로 남길 길이 없었다. 글 상자에 이름과 「처음 글로 되돌리기」를 두는 안과 견주어 사용자가 골랐다.
  - 다시 볼 때: 사용자가 카드의 글을 매번 많이 고칠 때.
  - 출처: 피드백 12/28 02:21
- **자주 고치는 참고 글은 규칙과 나누어 운영 문서로 두고, 에이전트가 승인 없이 고친다.** (2026-12-29)
  - 까닭: 기호표나 파일 안내는 일하면서 자주 바뀌어, 고칠 때마다 카드로 승인하면 일이 멈춘다. 지시와 참고를 폴더로 나누면 에이전트가 고친 글이 지시가 되지 않는다.
  - 다시 볼 때: 에이전트가 운영 문서를 지시처럼 따를 때.
  - 출처: 명세 158

<!-- en -->
- Rules is what agents read in this repository. From the top it shows guidance files, decisions, and text gathered by the app. Long text is folded, so the first screen shows what there is (12/23).
- Guidance files are `AGENTS.md` and `CLAUDE.md` (always read) and the files in `workbench/rules/` (read when needed). Each has one row, and a locked one says "Locked". Clicking a row opens the file in a center tab.
- Decisions (`workbench/decisions/`) show the newest five, and "Show n more" opens the rest. Reversed decisions are faded. Clicking one unfolds its text.
- Text gathered by the app is the rule sections of `STATUS.md` (including the common rules) and the full guidance this project's conversations receive. It is read only and unfolds on click.
- The pencil in a guidance file's tab edits the source. The front matter is not shown and stays as it is. If the file changed elsewhere in the meantime, the app does not save and says so. Unsaved text stays until the app is reloaded.
- "Lock" writes `locked: true` in the front matter, and the app does not edit the file until it is unlocked. Only the user edits and locks. Requests from agents are refused.
- An agent asks to change guidance with a "Guidance proposal" card (`guide_propose`). The card shows the file and the changed lines, and the text goes into the file only when the user presses "Approve". "Decline" leaves the file as it is. If the file changed in the meantime, the app does not write and says so. The answer reaches the agent with the user's next message.
  - A project's conversation also proposes new decisions and new rules with this card (12/28). The card says "New file", and the file is made only on approval. The app writes the front matter (`status: accepted`). A file with the same name is not overwritten. When the decision replaces an old one, the card shows the old one, and approval changes only its status to `superseded`.
  - The file name and folder are outside the text box and cannot be changed on the card. "Edit" turns the text box into an input, and "Approve the edited text" writes the edited text. The lines to remove stay visible while editing. "Cancel" returns to the proposed text (12/28).
  - In "Write a comment", ↑ sends only the comment. The file stays the same, the card closes, and the agent goes on at once. If the user writes a comment and presses Approve or Decline, the comment goes at once with that answer. The agent also gets the text that the user edited. Edited text and an unsent comment stay when the user looks at another screen (12/28).
- A project's conversation proposes only that project's guidance files and new decisions, and Central proposes only the common rules. A conversation that fixes the app proposes text of the [App docs](#/about/settings/app-docs) with the same card. The card of a locked file says "Locked guidance"; approval writes that one time only, and the lock stays.
- Project conversations are told to change guidance files only with this card. When an agent opens or edits a guidance file with the note tools, the app refuses and points to the card (12/26).
- Project conversations cannot change locked guidance, neither with the write tools nor with shell commands. The OS isolation blocks it in isolated conversations, and the command check refuses it in conversations without isolation. A refused agent is told to show the user the new text. New rules and rules that are not locked are not blocked. Guidance that exists but cannot be read counts as locked.
- Locking or unlocking takes effect at once in conversations without isolation. In the shell of an isolated conversation it takes effect from the next instruction (after background commands finish, if any run).
- Only the isolation blocks for certain. In conversations without isolation the app reads the command text and refuses common forms only. The lock does not stop writes by agents outside the app beforehand. `agent:check` reports such changes.
- The common rules are edited in Settings › Agents › Common rules. The "Common rules" row in the guidance file list goes there.
- The knowledge library (agents call it `_library`) is not a project. But when a conversation on the knowledge screen asks for rules or status (`rules` · `project_status`), the app answers with the library folder's `AGENTS.md` · `CLAUDE.md` and a short status (what it is, which tools to use, questions and instructions to answer, the number of unfinished library tasks) (12/2).
- Operating documents (`workbench/operations/`) are working references such as a symbol table, terms or a file guide, which agents keep up to date without approval (12/29, spec 158). For now agents can create, read and edit them; this page does not show them yet.
  - An agent's edit of its own text goes in at once and stays in the version history. Edits to a paragraph the user wrote, or one whose author is unknown, stay as suggestions ([Suggestions on my paragraphs](#/about/common/suggestions)).
  - Agents see only the title and path in `STATUS.md`, with a note that it is a reference and not an instruction. The text is not put into the guidance of a conversation.
  - An agent moves an operating document only between the folders of operations. Requests to move between rules and operating documents are refused.
### Purpose
- The user wants to check, in the same text, what agents read before they work, and to edit it right there.
### Intent
- The source of the rules is the repository's files. The app gathers and shows them, and writes edits straight to those files.
### Done when
- The user actually uses the Rules page in the user's research.
- The user checks the rules and decisions that agents read on one page.
### Out of scope
- The text of an existing decision and the rule sections of `STATUS.md` are not edited here. To reverse a decision, write a new one.
- The app does not move or delete guidance files. It creates only the decisions and rules that the user approves on a card.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Only the user edits and locks guidance files and approves guidance proposals.
- A guidance file changed elsewhere is not overwritten.
- It shows the same text of the rules that agents read.
### Decisions
- **When a conversation in the knowledge library asks for rules or status, answer with the library folder's rules and a short status. Before, it refused with "Project not registered".** (2026-12-02)
  - Source: #976
- **The common rules are edited under Settings › Agents.** (2026-12-05)
  - Source: #1044
- **Guidance files are edited and locked from the Rules page. Before, it was read only. The lock is `locked: true`, the same as for notes, not the app repository's protected list.** (2026-12-23)
  - Why: the user wanted to edit guidance in the app. The protected list only applies to conversations that change the app, while notes and `agent:check` already use `locked: true`.
  - Revisit when: locked guidance often changes outside the app.
  - Source: feedback 12/13 19:34, spec 126
- **The Rules page starts with the list of guidance files and folds long text. The left list keeps one "Rules" row. Before, the full `AGENTS.md` came first.** (2026-12-23)
  - Why: in a project with long guidance the page was ten screens long, and the file list and decisions were out of sight. The user chose this over one row per file under "Rules" in the left list.
  - Revisit when: the extra click to read `AGENTS.md` gets in the user's way.
  - Source: feedback 12/13 19:34, spec 126
- **An agent's guidance change comes as a "Guidance proposal" card in the conversation, and the card shows the changed lines from the start.** (2026-12-23)
  - Why: guidance does not change unnoticed when the user reads the new text before approving. The user chose this over folding the changed lines behind a button.
  - Revisit when: long changes often make the card cover the conversation.
  - Source: feedback 12/13 19:34, spec 126
- **New decisions and new rules come on the same card. The user can edit the text on the card before approving it and can send a comment. The file name is outside the text box, and the box holds only the text that changes.** (2026-12-28)
  - Why: a project's conversation cannot write in `workbench/`, so there was no way to record what the user decided. The user chose this over a labeled box with "Back to the first text".
  - Revisit when: the user rewrites much of the text on most cards.
  - Source: feedback 12/28 02:21
- **References that change often are kept apart from rules as operating documents, and agents edit them without approval.** (2026-12-29)
  - Why: a symbol table or a file guide changes while the work goes on, and a card for every edit would stop the work. With separate folders for instructions and references, text that an agent edited does not become an instruction.
  - Revisit when: agents follow an operating document as if it were an instruction.
  - Source: spec 158
