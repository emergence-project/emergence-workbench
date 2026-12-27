---
id: note-proofread
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 노트 교정, en: Note proofreading }
goal:
  ko: 사용자는 노트 · 개념노트의 교정을 대화에서 맡기고, 고칠 것은 제안 · 수정 검토로, 판단할 것은 질문으로 받는다.
  en: The user asks for proofreading of a note or concept note in a conversation, and gets fixes as suggestions or edit reviews and things to judge as questions.
summary:
  ko: 대화 입력란의 /교정으로 노트 · 개념노트의 교정을 맡깁니다. 에이전트가 앱이 가진 지침을 읽고, 고칠 것은 문단마다 이유와 함께 제안 · 수정 검토로, 판단할 것은 질문 기록으로 남깁니다.
  en: Ask for proofreading of a note or concept note with /proofread in the conversation input box. The agent reads the guide the app keeps; fixes arrive per paragraph with a reason as suggestions or edit reviews, and things to judge as question records.
code:
  - apps/server/src/mcpRuleDocs.ts
mcp: [rules]
---
<!-- ko -->
- 노트 · 개념노트의 검토는 버튼이 아니라 대화에서 맡깁니다. 노트 화면의 에이전트 대화(또는 에이전트 화면의 대화) 입력란에서 `/교정`을 고르면 「노트 교정 지침을 읽고 이 노트를 교정해 줘」가 채워지고, 뒤에 범위를 말로 이어 적어 보냅니다. 명령 없이 「노트 교정해 줘」라고 말할 때도 찾을 수 있게, 에이전트가 일을 시작하며 읽는 도구 `rules`의 목록과 연결할 때의 안내에 지침의 이름이 적혀 있습니다.
- **범위**: 말한 범위(절 · 문단)만, 말이 없으면 문서 전체, 「바뀐 곳만」이면 마지막으로 올린 뒤 바뀐 문단(git으로 봄). 문장 · 문단 하나에 대한 요청은 본문의 그 자리에 기록을 남기며 에이전트를 부르는 쪽이 맞습니다.
- **보는 것** 다섯: 문장 · 문법, 논리의 빈틈, 출처 없는 주장, 다른 노트 · 개념노트와 어긋남, 기호 · 용어의 일관성.
- **근거 검사**: 「/교정 근거만」이라고 보내면 출처 없는 주장과, 인용한 문장이 논문과 맞는지만 봅니다. 에이전트가 논문 PDF의 그 자리를 읽고 셋으로 가릅니다. 맞으면 인용에 쪽을 붙이는 고침을 냅니다. 다르면 그 문장에 논문의 쪽 · 구절 · 다른 점을 적은 질문을 남깁니다. PDF가 없거나 글을 읽지 못하면 「확인 못 함」으로 보고에 적습니다. 구절은 앱이 그 쪽에서 찾아 준 것만 옮깁니다. 한 번에 인용 스무 곳까지 봅니다. LaTeX 원고에는 질문과 제안을 붙일 수 없어 줄 번호와 함께 보고에 적습니다. 연결을 적는 꼴은 [인용](#/about/common/citations)에 있습니다.
- 「읽기만」 대화에서는 에이전트가 고치지 않고, 고칠 것을 말합니다.
- **내놓는 방식**: 고칠 것(문장 · 문법, 분명한 기호 · 용어)은 앱의 도구 `edit_note` · `edit_concept`로 문단마다 이유 한 줄과 함께 고칩니다. 오타 · 띄어쓰기 · 깨진 링크 같은 작은 실수는 바로 고쳐 버전 기록에 이유를 남깁니다. 그 밖에 사용자가 쓴 문단은 바뀌지 않고 제안으로(본문의 그 문단에 제안이 표시되고, 수정 검토에서 승인 · 거절), 에이전트가 쓴 문단은 바로 바뀌어 [수정 검토](#/about/common/edits)에 오릅니다. 판단할 것(논리 · 출처 · 어긋남 · 수식)은 고치지 않고 그 자리에 질문 기록으로 남습니다. 마지막 글 끝의 「보고」에 제안 몇 군데 · 질문 몇 개 · 보지 않은 것이 적힙니다.
- **지침은 앱이 가진 글**입니다: `docs/note-proofread.ko.md`(영어 `docs/note-proofread.md`). 에이전트는 앱의 도구 `rules`의 `part: "proofread"`로 읽고, 앱의 말이 한국어면 한국어판을 받습니다. 연구 저장소에는 아무 파일도 넣지 않고, 내려받은 앱에도 들어 있습니다. 앱의 도구로 주므로 Claude · Codex · Gemini 대화와 바깥에서 붙인 에이전트(MCP)가 같은 글을 읽습니다.
- 프로젝트 노트(연구노트 · 계산 노트)와 지식 라이브러리의 개념노트에 같은 지침입니다. 개념노트는 개념노트 규칙(`rules`의 `part: "concepts"`)도 함께 읽습니다.
- 아직 없는 것: 지침을 앱 안에서 고치는 화면(지금은 앱에 든 글 그대로), 교정을 주기적으로 저절로 돌리는 일.
### 목적
- 노트 교정을 지침 없는 버튼이 아니라, 지침을 읽은 에이전트에게 범위를 말해 맡깁니다.
### 의도
- 고침은 사용자의 글을 덮어쓰지 않고 제안 · 수정 검토로 오며, 뜻 · 수식처럼 판단할 것은 사람이 정하게 질문으로 남깁니다. 지침은 어느 에이전트나 같은 글을 읽게 앱의 도구로 줍니다.
### 종결 조건
- 사용자는 /교정으로 실제 연구노트 · 개념노트의 교정을 맡겨 쓴다.
- 사용자는 제안과 질문 기록을 보고 받아들이거나 거절한다.
### 범위 밖
- 「검토 맡기기」 같은 버튼으로 교정을 맡기는 것. 대화에서 맡깁니다.
- 지침을 Claude Code 스킬 파일로 연구 저장소에 넣는 것.
### 중단 조건
- 교정 제안이 뜻이나 수식을 바꾸는 일이 거듭되면 멈추고 지침을 고칠지 사용자에게 묻습니다.
### 지킬 것
- 에이전트는 노트 파일을 직접 덮어쓰지 않습니다: 고침은 `edit_note` · `edit_concept`만 거칩니다(작은 실수는 버전 기록, 사용자의 문단은 제안, 에이전트 문단은 수정 검토).
- 뜻을 바꾸는 고침과 수식 내용(식 · 부호 · 수치) 바꾸기는 하지 않고 질문 기록으로 남깁니다. 같은 노트의 다른 식이나 정의로 확인되는 부호 · 첨자 · 단위의 실수만 고칩니다. 확인된 노트와 잠긴 노트의 고침은 제안으로 남습니다.
- 지침 두 판(한국어 · 영어)은 함께 고칩니다. 지침에 적는 도구 이름은 실제 도구여야 합니다(`mcp.test.ts`가 봅니다).
### 결정
- **개념노트 · 노트의 검토는 「검토 맡기기」 버튼으로 하지 않고, 「노트 교정」 지침을 두고 대화에서 맡긴다.** (2026-12-01)
  - 까닭: 버튼은 지침도 방향도 없이 「검토하라」만 해서 에이전트가 헷갈립니다.
  - 출처: #890
- **지침은 Claude Code 스킬 파일(Claude 대화만 읽음)이 아니라 앱의 도구로 준다.** (2026-12-01)
  - 까닭: Codex · Gemini 대화와 설치판에서도 같아야 하고, 연구 저장소마다 파일을 넣지 않으려고.
  - 출처: #890
- **제안은 수정 검토에서 승인 · 거절하고, 의견을 보내면 에이전트가 다시 제안한다.** (2026-12-01)
  - 출처: #925
<!-- en -->
- Reviewing a note or concept note is asked for in a conversation, not with a button. In the agent conversation on a note's page (or a conversation on the agent screen), pick `/proofread` in the input box: it fills in "Read the note proofreading guide and proofread this note", and the user adds the scope in words before sending. So that it can also be found when the user just says "proofread this note", the list in the `rules` tool (which agents read when they start) and the instructions given on connecting name the guide.
- **Scope**: the scope the user names (a section, a paragraph); without one, the whole document; "only what changed" means the paragraphs changed since the last push (read from git). A request about one sentence or paragraph is better left as a record at that place in the text, which calls the agent.
- **What it looks at**, five things: sentences and grammar, gaps in the logic, claims without a source, contradictions with other notes and concept notes, consistent symbols and terms.
- **Source check**: send "/proofread sources only" to look only at claims without a source and at whether cited sentences match the papers. The agent reads that place in the paper's PDF and puts each citation in one of three groups. When it agrees, the agent sends an edit that adds the page to the citation. When it differs, the agent leaves a question on that sentence with the page of the paper, the phrase and the difference. When there is no PDF or its text cannot be read, the report says that it could not be checked. Only phrases that the app found on that page are quoted. It looks at up to twenty citations at a time. A LaTeX manuscript cannot hold questions or suggestions, so the results go in the report with line numbers. How the link is written is in [Citations](#/about/common/citations).
- In a Read only conversation the agent changes nothing and says what it would change.
- **How results arrive**: fixes (wording, grammar, clear cases of symbols and terms) are made with the app's tools `edit_note` and `edit_concept`, one per paragraph with a one-line reason. Small mistakes such as typos, spacing and broken links are fixed at once and leave the reason in the version history. Other changes to paragraphs the user wrote do not go into the file and become a suggestion (marked on that paragraph in the note, approved or rejected in the edit review); paragraphs an agent wrote change at once and go to the [edit review](#/about/common/edits). Things to judge (logic, sources, contradictions, equations) are not changed and become question records at that place. The report at the end of the last message counts suggestions, questions and what was not looked at.
- **The guide is text the app keeps**: `docs/note-proofread.md` (Korean `docs/note-proofread.ko.md`). The agent reads it with `part: "proofread"` of the app's `rules` tool and gets the Korean version when the app's language is Korean. Nothing is added to research repositories, and the downloaded app carries it too. Because it comes through the app's tool, Claude, Codex and Gemini conversations and agents connected from outside (MCP) read the same text.
- The guide is the same for project notes (research and calculation notes) and for concept notes in the knowledge library. For a concept note the agent also reads the concept-note rules (`part: "concepts"` of `rules`).
- Not there yet: a screen to edit the guide inside the app (for now it is the text shipped with the app), and running a proofread by itself on a schedule.
### Purpose
- Proofreading is asked of an agent that has read the guide, with a scope in words, not through a button with no guide.
### Intent
- Fixes do not overwrite the user's text; they come as suggestions or edit reviews, and things to judge such as meaning and equations stay as questions for a person to decide. The guide comes through the app's tool so every agent reads the same text.
### Done when
- The user actually uses /proofread on real research notes and concept notes.
- The user reads the suggestions and question records and accepts or rejects them.
### Out of scope
- Asking for proofreading with a button such as "delegate a review". It is asked in a conversation.
- Putting the guide into research repositories as a Claude Code skill file.
### Stop when
- If suggestions keep changing meaning or equations, stop and ask the user whether to change the guide.
### Keep
- The agent never overwrites note files: edits go only through `edit_note` and `edit_concept` (the user's paragraphs become suggestions, agent paragraphs go to the edit review).
- No edits that change the meaning and no changes to what an equation says (expressions, signs, numbers); those become question records. Only a wrong sign, index or unit that another equation or definition in the same note confirms is fixed. Edits to checked or locked notes stay as suggestions.
- Change both versions of the guide (Korean and English) together. Tool names written in the guide must be real tools (`mcp.test.ts` checks).
### Decisions
- **Reviewing concept notes and notes is not done with a "delegate a review" button; a "note proofreading" guide is kept and the user asks in a conversation.** (2026-12-01)
  - Why: a button only says "review this", with no guide or direction, and confuses the agent.
  - Source: #890
- **The guide is given through the app's tool, not as a Claude Code skill file read only by Claude conversations.** (2026-12-01)
  - Why: it must work the same in Codex and Gemini conversations and in the downloaded app, without adding files to each research repository.
  - Source: #890
- **Suggestions are approved or rejected in the edit review, and sending a comment makes the agent suggest again.** (2026-12-01)
  - Source: #925
