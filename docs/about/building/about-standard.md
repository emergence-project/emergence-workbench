---
id: about-standard
code:
  - docs/about/*/*.md
  - apps/web/src/about/principles/*.md
  - apps/web/src/about/*.tsx
  - apps/web/src/AboutPage.tsx
  - apps/web/src/AboutParts.tsx
  - apps/web/src/aboutContent.tsx
  - apps/server/src/routes/about.ts
  - apps/server/src/aboutFiles.ts
  - packages/core/src/about-md.ts
  - apps/web/src/aboutFigures.tsx
mcp: [about]
title: { ko: 소개 기준, en: How this About is written }
summary:
  ko: 소개는 목적 · 동작 · 지킬 것 · 결정의 정본이고, 화면 배치와 구현은 코드가 정본입니다. 모든 절은 앱 구성 · 기능 · 원칙 · 절차 · 참조 · 앞으로 여섯 종류 중 하나이고, 앱 구성과 기능은 정해진 란을 가진 양식으로 씁니다. 옛 절은 새 양식으로 바꿉니다.
  en: The About is the source of truth for purpose, behavior, what to keep and decisions; screen layout and implementation belong to the code. Every section falls in one of six kinds (app structure, features, principles, procedures, reference, ahead), and app structure and features are written in a format with fixed fields. Old sections are converted to the new format.
---
<!-- ko -->
- **소개와 코드의 역할 (12/5–12/6).** 소개는 기능의 목적, 사용자가 겪는 동작, 지킬 것, 결정과 그 까닭을 적습니다. 화면 배치 · 버튼 자리 · 구현 방식 · 파일 형식의 세부는 코드가 정본이라 소개에 적지 않습니다. 둘은 서로 다른 것의 정본이라 정본이 둘이 되지 않습니다.
  - 독자는 사용자와 에이전트입니다. 사용자는 「이건 왜 이렇지?」를 찾고, 에이전트는 고치기 전에 바꾸면 안 되는 것과 그 까닭을 찾습니다.
- **화면 배치는 소개에 쓰지 않습니다 (12/7).** 어디에 무슨 단추가 있는지는 앱 안의 첫 실행 · 튜토리얼 안내가 맡습니다(아직 없음, 소개 › 앞으로). 모양은 웹 견본의 「모양 보기 →」 링크로 보입니다. 소개에서 빼는 배치 설명은 버리지 않고 튜토리얼 재료로 모읍니다.
- **여섯 종류.** 모든 절은 이 가운데 하나입니다. 앱을 이루는 것은 앱 구성과 기능이고, 나머지 넷은 그 둘을 돕습니다.
  - **앱 구성** — 이미 큰 틀에서 정해진 앱의 뼈대. 구성요소마다 그 정의(무엇이고 왜 있는지)를 적습니다. 드물게, 증류가 있을 때만 바뀝니다. 본체 여섯 묶음(라이브러리 · 프로젝트 · 공통 요소 · 네트워크 · 에이전트와 함께 일하기 · 앱 전체)과 따로 모은 확장 묶음입니다.
  - **기능** — 정의 안에서 정돈하고 넓혀 가는 일 하나. 새 기능은 대부분 여기에 들어옵니다.
  - **원칙** — 무엇을 만들든 늘 지키는 것(작업 · 개발 · 디자인 원칙, 안전과 운영, 에이전트 규칙).
  - **절차** — 일하는 순서(PR과 합치기 · 피드백 처리 등).
  - **참조** — 찾아보는 표(기호와 의미 · 이름 사전 · 단축키 등).
  - **앞으로** — 아직 없는 것과 답을 기다리는 것. 기능 절이 되기 전의 후보입니다.
- **정의와 기능 절.** 정의는 목적 · 의도 · 지킬 것 · 결정 · 기능 표, 기능 절은 목적 · 의도 · 목표 · 종결 조건 · 범위 밖 · 중단 조건 · 지킬 것 · 결정과 상태(진행 · 완료 · 중단)를 갖습니다. 둘 다 단계(본체 · 기본 확장 · 선택 확장)를 갖고, 확장인지는 묶음 이름이 아니라 이 단계로 보입니다. 확장 절은 역할(목적) · 붙는 자리 · 단계 · 끄면 달라지는 것을 갖고, 지킬 것 · 결정은 있으면 씁니다. 정의 · 기능 절의 첫 란 위 항목은 「동작」(사용자가 겪는 동작)입니다. 구성요소는 정의의 란이고 따로 절을 두지 않습니다.
- **절 양식 (12/7).** 절 머리말의 `card`(definition · feature · extension) · `tier` · `id`와, 기능 절의 `status` · `goal` · `definition` · `component`, 확장 절의 `attaches`로 씁니다. 란은 본문의 `###` 제목입니다. 기능 표와 「붙는 확장」은 손으로 쓰지 않고, 앱이 다른 절의 머리말을 모아 그립니다. 형식과 검사는 `packages/core/src/about-md.ts`에 있고, 머리말만 새 양식인 옛 절은 `unmoved: true`로 「바꾸기 전」을 표시합니다. 바꾸기 전 기능 절은 목표를 비워 두고, 바꿀 때 사용자와 정합니다. 절 파일은 목차를 바꿔도 옮기지 않습니다. 주소는 앱이 목차에서 찾습니다.
  - 목표는 다 되면 사용자가 무엇을 할 수 있는지 한 문장입니다. 종결 조건은 사용자가 하는 일로 적은 확인할 수 있는 문장이고, 첫 줄은 늘 「사용자가 실제로 쓴다」입니다.
  - 구성요소(화면 · 파일 · 면)는 따로 절을 두지 않고, 정의 안의 구성요소란에만 둡니다. 기능 절은 머리말에 정의와 구성요소를 적습니다.
  - 왼쪽 목록은 연 기능 쪽의 절을 구성요소마다 묶습니다. 같은 구성요소의 절이 둘 이상이면 접는 소제목 하나(이름과 절 수)로 보이고, 지금 연 절이 든 소제목만 펼칩니다. 하나뿐이면 절 줄이 구성요소 이름을 보이고, 절 제목은 마우스를 올리면 보입니다. 구성요소가 없는 기능 절(확장 아래)은 속한 정의 · 확장의 이름으로 묶습니다.
  - 확장 절은 그 확장의 정의(역할 · 붙는 자리 · 단계 · 끄면 달라지는 것)이고, 그 안의 일 하나하나는 단계가 확장인 기능 절입니다. 나누는 기준은 [본체와 확장](#/about/building/core-and-extensions)에 있습니다.
  - 기능 절 하나는 「이 기능을 왜 만들었더라?」를 따로 물을 만한 일 하나입니다. 다른 절 없이 설명되지 않으면 합칩니다. 수의 상한은 두지 않습니다.
  - 의도는 사용자의 말입니다. 에이전트는 지난 결정과 피드백에서 초안을 만들고, 사용자가 확정합니다. 확정하면 머리말에 `intent: confirmed`를 적습니다. 그 전에는 앱이 정보 패널과 의도란 제목 옆에 「초안」을 보이고, `about` 도구도 초안이라고 밝힙니다.
- **증류.** 기능이 쌓여 공통점이 보이면 그것을 추상화해 정의로 올립니다. 정의는 끝나는 것이 아니라 다듬어지는 것이라 종결 조건이 없습니다.
- **바꾸기.** 앱 구성 · 확장 · 기능 쪽의 절은 12/7에 모두 새 양식으로 바꿨습니다(사용자 결정 「내용까지 통일」). 에이전트가 초안을 쓰고, 목적과 의도는 사용자가 앱에서 확인합니다. 그 밖의 쪽(원칙 · 절차 · 참조)의 옛 절은 그 절을 다음에 고칠 때 바꿉니다. 앱 구성 · 확장 · 기능 쪽에 새 양식이 아닌 절이 남으면 앱이 「옛 절 · 새 양식으로 바꾸기 전」을 달아, 옛 절을 새 양식의 절처럼 믿지 않게 합니다.
  - 다른 도구가 읽는 절(스킬 · 지침 · 이식 안내서 · MCP)은 자리를 옮겨도 없애지 않습니다. 옮기면 그 도구가 새 자리를 읽게 바꾼 뒤 옛 자리를 지웁니다.
  - 옛 절에 섞인 보이지 않는 동작(무엇을 세는지 · 언제 사라지는지 · 무엇을 지키는지)은 배치 설명과 함께 버리지 않고 새 양식의 절이나 원칙으로 옮깁니다.
- **이력과 확인.** 끝난 피드백에서 오래 지킬 결정은 소개가 정본입니다. 같은 지적이 여러 번 오면 하나로 묶어 한 번만 적습니다. 절을 확인한 기록은 개인 저장소의 `feedback/about.yaml`에 두고, 고쳐 보낸 것이 반영되면 그 줄은 다시 확인 전이 됩니다. V2(12/7)에서 절마다의 PR 이력(`prs` 줄과 `about/prs/` 조각)을 비웠습니다. 그래서 「확인 전」은 V2 뒤에 합친 PR부터 셉니다. 옛 이력은 git에 남고, 확인 기록 파일은 그대로 두며, 옛 쪽 주소로 적힌 기록은 더 맞지 않습니다.
- **결정 양식 (12/4, 12/12).** 결정 하나는 첫 줄에 굵은 결정 문장과 끝의 날짜 `(YYYY-MM-DD)`를 쓰고, 그 밑에 두 칸 들여 `까닭` · `다시 볼 때` · `출처`를 이 차례로 한 줄씩 씁니다. 옛 결정을 바꾼 결정에만 `바꾼 것`을 더합니다. 영어는 `Why` · `Revisit when` · `Source` · `Replaces`입니다. PR 번호는 `출처`에 적습니다.
  - 2026-12-12부터 적는 결정은 ko · en 모두 세 칸을 갖춰야 하고, 그런 결정이 있는 절은 결정을 10개까지 둡니다. 꼴이 틀리거나 칸이 빠지면 소개 테스트가 실패합니다. 그 전의 결정은 있던 까닭과 출처만 칸으로 나눴고, 빈 칸은 비워 둡니다(12/12 사용자 결정 「새 결정부터」).
  - 앱은 결정 문장과 날짜만 보이고, 까닭은 펼쳐 봅니다. 다시 볼 때 · 출처 · 바꾼 것은 `about` 도구로 받습니다.
- **결정 번호 (12/7).** 앱이 모든 절의 결정을 날짜 · 절 키 · 절 안 차례로 세어 번호를 붙이고, 참조 › 결정 목록에 달마다 모읍니다. 절의 결정란은 줄 앞의 `D번호`로 목록을 가리키고, 목록의 줄 끝은 그 절로 돌아갑니다. 번호는 손으로 쓰지 않습니다. 날짜가 없는 줄(결정이 아직 없다는 자리 채움)은 세지 않습니다. 번호 앞의 `D`는 PR 번호 `#804`와 가르려고 붙입니다.
- **용어 (12/7).** 한 말은 한 뜻으로만 씁니다.
  - 앱을 쓰는 사람은 「사용자」(en: the user)라고 부릅니다. 「나」 · 「you」로 부르지 않습니다.
  - 절 안의 `###` 묶음(목적 · 의도 · 지킬 것 …)은 「란」(목적란 · 의도란), 화면의 나뉜 부분은 「패널」(정보 패널 · 대화 패널), 글을 넣는 곳은 「입력란」(찾기 입력란)이라고 부릅니다. 「칸」은 표의 칸과 파일 형식의 값 자리에만 씁니다.
  - 글의 형식을 새 양식으로 고치는 것은 「바꾼다」, 파일이나 목차의 자리를 바꾸는 것은 「옮긴다」라고 씁니다.
### 지킬 것
- 정의의 기능 표와 본체 정의의 「붙는 확장」 줄은 손으로 쓰지 않습니다. 앱이 기능 절과 확장 절의 머리말에서 모아 그립니다. 본체 정의는 확장을 직접 적지 않습니다(코드에서 본체가 확장을 모르는 것과 같음).
- 원칙과 절차 종류의 지침 · 스킬 본문은 앱 안 지침의 고정 사본 `app-guide/`에 있고, 소개 절은 `source:`로 그 파일을 보입니다(12/9 「떼어 두기」. 그 전에는 `.agents/`가 정본이었고, 지금 `.agents/`는 앱 밖 개발 지침의 정본입니다). 길면 대화마다 비용이 드니 짧게 씁니다.
- 탭 구조와 목차는 사용자가 정합니다. 에이전트는 초안만 냅니다.
- 소개만 보고 구현이 있다고 말하지 않습니다. 아직 없는 것은 「아직 없음」이나 앞으로에 둡니다.
### 결정
- **소개를 「앱이 어떻게 생겼나」의 설명서에서 「무엇을 왜 만들었고, 어떤 것을 약속했나」의 기록으로 바꾼다.** (2026-12-06)
  - 까닭: 소개가 길고 장황하며 정의와 기능이 섞여, 코드와 함께 읽는 에이전트에게 서로 어긋나기 쉬웠다(12/5 점검에서 80곳, 노트 쪽 9곳).
- **(12/7 결정으로 바뀜: 앱 구성 · 확장 · 기능 쪽은 모두 새 양식으로 바꿨다) 바꾸기는 기능을 다음에 고칠 때 한다.** (2026-12-06)
  - 까닭: 결정 줄 111개 가운데 까닭이 적힌 것은 29개뿐이라 목적과 의도는 기록에서 뽑을 수 없고 사용자가 새로 적어야 한다.
- **정의(같은 날 종류 이름을 「앱 구성」으로 바꿈)는 본체 여섯 묶음과 확장 묶음, 기능 절은 「기능」 탭에 정의 → 구성요소 차례로 둔다. 목차는 사용자가 확정했다.** (2026-12-07)
- **화면 배치 안내는 소개가 아니라 앱 안의 첫 실행 · 튜토리얼이 맡는다(사용자 결정).** (2026-12-07)
- **새 소개는 V2로 내며 이력과 확인 기록을 처음부터 다시 센다(사용자 결정).** (2026-12-07)
- **기능 절은 수가 아니라 기준으로 나눈다(사용자 승인).** (2026-12-07)
- **종류 이름을 바꾼다: 정의 → 앱 구성(「정의」는 앱 구성 쪽 안에서 구성요소마다의 정의로만 쓴다), 약속 → 원칙. 화면과 소개 글에서 「카드」라는 말을 뺀다. 기능 쪽의 모든 절을 같은 양식으로 맞춘다(사용자 결정 「내용까지 통일」).** (2026-12-07)
- **절 파일은 목차를 바꿔도 옮기지 않고, 바꾸기 전 기능 절의 목표는 비워 두며, 첫 란 위 항목을 「동작」으로 둔다.** (2026-12-07)
  - 까닭: 독립 검토(Fable · Gemini)에서 파일을 옮기면 박힌 절 키 · 보호 경로 · 링크가 조용히 깨지고, 짐작한 목표가 확정된 것처럼 보이고, 동작을 둘 란이 없다고 짚었다.
- **결정을 번호를 붙인 한 목록으로 모으고, 절은 그 번호로 링크한다. 번호는 날짜 차례로 앱이 센다(앱 소개 개편 8단계).** (2026-12-07)
- **기능 쪽의 왼쪽 목록은 구성요소마다 접는 소제목으로 묶는다(사용자 결정 「소제목 방식」).** (2026-12-07)
  - 까닭: 기능 쪽마다 절이 18–25개라 한 줄로 늘어놓으면 정돈되지 않고 길다. 절을 합치는 것은 글을 다시 써야 해서, 그 기능을 다음에 고칠 때 한다.
- **사용자를 「사용자」로 부르고, 절 안의 묶음은 「란」, 화면 부분은 「패널」, 글 넣는 곳은 「입력란」, 형식 고치기는 「바꾼다」로 쓴다(사용자 결정).** (2026-12-07)
  - 까닭: 독립 검토(Fable, ASD-STE100 기준)에서 「나 · you · 사용자」가 섞이고 「칸」 · 「옮기다」가 여러 뜻으로 쓰여 에이전트가 헷갈린다고 짚었다.
- **의도는 사용자가 확정하기 전까지 초안으로 보인다(머리말 `intent: confirmed`, 사용자 결정 「사이드바 + 본문 「의도」 제목 옆」).** (2026-12-07)
  - 까닭: 에이전트가 쓴 의도가 사용자의 말처럼 읽히지 않게 한다.
- **끝난 피드백에서 되풀이된 판단은 원칙 쪽의 갈래별 지침(`principles/guide-*`)으로 두고, 스킬로 그 상황에만 읽는다. 지침은 갈래마다 200자 이내, 제목은 읽는 상황이다. 갈래는 기능이 아니라 오래 가는 판단의 종류로 나누고, 피드백을 보관할 때마다 새 판단을 200자 안에서 합치거나 바꿔 증류한다. 원문은 개인 저장소의 피드백 보관함에 둔다.** (2026-12-07)
  - 까닭: 같은 지적이 화면마다 되풀이됐고, 원문 대신 추상화한 원칙을 필요할 때 분명히 읽게 하려고(사용자 결정).
- **절이 하나뿐인 구성요소도 왼쪽 목록에 구성요소 이름을 보인다(사용자 결정).** (2026-12-09)
  - 까닭: 소제목은 구성요소 이름인데 혼자인 줄만 절 제목이라, 한 쪽 안에서 「지식 · 그림 라이브러리」처럼 이름이 섞였다. 이제 왼쪽 목록이 쪽 머리말의 구성요소 줄과 같다.

<!-- en -->
- **What the About and the code each own (12/5–12/6).** The About records a feature's purpose, the behavior the user experiences, what to keep, and decisions with their reasons. Screen layout, button placement, implementation and file-format details belong to the code and are not written here. Each is the source of truth for different things, so there are never two sources for one thing.
  - Readers are the user and the agents. The user looks for "why is this like this?"; agents look for what must not change before they edit, and why.
- **Screen layout is not written in the About (12/7).** Where each button sits is shown by the in-app first-run and tutorial guidance (not built yet, About › Ahead). The look is shown through "See the look →" links to the web samples. Layout text taken out of the About is kept as material for the tutorial.
- **Six kinds.** Every section belongs to one of these. App structure and features make up the app; the other four support them.
  - **App structure** — the frame of the app, already settled. Each component gets its definition (what it is and why it exists). They change rarely, only through distillation. The six core groups (Library, Projects, Shared elements, Network, Working with agents, The whole app) and a separate group of extensions.
  - **Features** — one piece of work that refines and extends a definition. Most new work lands here.
  - **Principles** — what is always kept, whatever is built (work, development and design principles, safety and operations, agent rules).
  - **Procedures** — the order of work (PRs and merging, handling feedback, and so on).
  - **Reference** — tables to look things up (symbols and meanings, the glossary, shortcuts, and so on).
  - **Ahead** — what does not exist yet and what waits for an answer. Candidates before they become feature sections.
- **Definitions and feature sections.** A definition has purpose, intent, what to keep, decisions and a feature table; a feature section has purpose, intent, goal, done conditions, out of scope, stop conditions, what to keep, decisions and a status (active, done, stopped). Both have a tier (core, default extension, optional extension), and whether something is an extension shows in this field, not in a group name. An extension section has a role (purpose), where it attaches, a tier and what changes when it is off, plus what to keep and decisions when there are any. On definition and feature sections, the items above the first field are the behavior (what the user experiences). Components are a field of the definition and get no section of their own.
- **Section format (12/7).** Sections are written with the section front matter `card` (definition, feature, extension), `tier` and `id`, plus `status`, `goal`, `definition` and `component` on feature sections and `attaches` on extension sections. Fields are `###` headings in the body. The feature table and the extensions line are not written by hand; the app gathers them from other sections' front matter. The format and its checks live in `packages/core/src/about-md.ts`, and an old section whose front matter alone is in the new format is marked "Not converted yet" with `unmoved: true`. A feature section not converted yet leaves its goal empty; the goal is set with the user when the section is converted. Section files stay where they are when the contents change; the app finds each section's address from the contents.
  - The goal is one sentence on what the user can do once it is done. Done conditions are checkable sentences written as things the user does, and the first is always "the user actually uses it".
  - Components (screens, files, views) get no sections of their own; they are listed only in the "Components" field of the definition. A feature section names its definition and component in its front matter.
  - The left list groups the open feature page's sections by component. Two or more sections of one component show as one folding subheading (its name and section count), and only the subheading holding the open section is expanded. A component with one section shows that section's row under the component's name, and the section title shows on hover. Feature sections with no component (under an extension) are grouped by the name of their definition or extension.
  - An extension section is that extension's definition (role, where it attaches, tier, what changes when it is off); each piece of work inside it is a feature section whose tier is an extension. The rule for splitting is in [Core and extensions](#/about/building/core-and-extensions).
  - One feature section is one piece of work one could ask "why did we build this?" about on its own. If it cannot be explained without another section, merge them. There is no upper limit on the count.
  - Intent is the user's own words. Agents draft it from past decisions and feedback, and the user confirms it. Once confirmed, the front matter gets `intent: confirmed`. Until then the app shows "Draft" in the info panel and next to the Intent field heading, and the `about` tool says it is a draft.
- **Distillation.** When features pile up and share something, abstract it and lift it into a definition. A definition is refined rather than finished, so it has no done conditions.
- **Converting.** On 12/7 every section on the app structure, extension and feature pages was converted to the new format (the user's decision, "unify the content too"). An agent writes the draft, and the user checks the purpose and intent in the app. Old sections on the other pages (principles, procedures, reference) are converted the next time they are changed. If a section that is not in the new format stays on the app structure, extension or feature pages, the app marks it "Old section · not converted to the new format yet", so nobody trusts it as a section in the new format.
  - Sections other tools read (skills, guides, porting guides, MCP) are never removed, even when moved. When one moves, the tool is pointed at the new place before the old one is deleted.
  - Invisible behavior mixed into old sections (what is counted, when something disappears, what is protected) is not thrown away with the layout text; it moves into a section in the new format or a principle.
- **History and review.** For lasting decisions from finished feedback, the About is the source of truth. When the same point comes up several times, it is written once. Review records for sections live in the personal repository's `feedback/about.yaml`, and once a sent fix lands, that line goes back to not reviewed. In V2 (12/7) each section's PR history (the `prs` lines and the `about/prs/` fragments) was cleared, so "not reviewed" counts from PRs merged after V2. The old history stays in git, the review record file is left as is, and records written under old page addresses no longer match.
- **Decision format (12/4, 12/12).** A decision's first line is the decision sentence in bold with the date `(YYYY-MM-DD)` at the end. Under it, indented two spaces, come `Why`, `Revisit when` and `Source`, one line each in this order. Only a decision that replaces an older one adds `Replaces`. Korean uses `까닭` · `다시 볼 때` · `출처` · `바꾼 것`. PR numbers go in `Source`.
  - Decisions dated 2026-12-12 or later must have all three lines in Korean and English, and a section with such a decision keeps at most 10 decisions. A wrong form or a missing line fails the About tests. Older decisions only had their existing reason and source split into lines, and empty lines stay empty (the user's decision on 12/12, 「새 결정부터」).
  - The app shows only the decision sentence and the date, and Why unfolds. Revisit when, Source and Replaces come through the `about` tool.
- **Decision numbers (12/7).** The app numbers every section's decisions by date, section key and order within the section, and gathers them by month in Reference › Decision list. A section's Decisions field points to the list with a `D` number in front of each line, and each line in the list ends with a link back to its section. Nobody writes the numbers by hand. Lines without a date (placeholders saying no decision is recorded yet) are not counted. The `D` keeps these numbers apart from PR numbers like `#804`.
- **Terms (12/7).** Each word is used in one meaning only.
  - The person who uses the app is "the user" (ko: 사용자), not "you" or "I".
  - A `###` group inside a section (purpose, intent, keep …) is a "field" (ko: 란), a divided part of the screen is a "panel" (ko: 패널, the info panel, the conversation panel), and a place to type is an "input box" (ko: 입력란, the search box). "Cell" (ko: 칸) is used only for table cells and value slots of a file format.
  - Changing a text into the new format is "convert" (ko: 바꾼다); changing the place of a file or a table-of-contents entry is "move" (ko: 옮긴다).
### Keep
- The feature table of a definition and the "Extensions attached" line of a core definition are not written by hand. The app gathers them from the front matter of feature sections and extension sections. A core definition does not name its extensions (just as the core does not know its extensions in the code).
- The text of guides and skills in the Principles and Procedures kinds lives in `app-guide/`, the frozen copy of the in-app guidance, and About sections show those files through `source:` (12/9 "keep them apart"; before that `.agents/` was the source, and now `.agents/` is the source for development outside the app). Long text costs every conversation, so keep them short.
- The user decides the tab structure and the table of contents. Agents only draft.
- Do not claim something is implemented from the About alone. What does not exist yet says "not yet" or goes in Ahead.
### Decisions
- **The About changes from a manual of "what the app looks like" into a record of "what was built and why, and what was promised".** (2026-12-06)
  - Why: it was long, mixed definitions with features, and easily contradicted the code for agents reading both (80 mismatches in the 12/5 check, 9 on the notes pages).
- **(Changed by the 12/7 decision: every section on the app structure, extension and feature pages was converted) Sections are converted the next time their feature is changed.** (2026-12-06)
  - Why: only 29 of 111 decision lines carry a reason, so purpose and intent cannot be extracted from records and the user has to write them anew.
- **Definitions (renamed App structure the same day) are six core groups plus an extensions group; feature sections live in a "Features" tab, ordered by definition then component. The user settled the table of contents.** (2026-12-07)
- **Screen-layout guidance belongs to the in-app first-run and tutorial, not the About (the user's decision).** (2026-12-07)
- **The new About ships as V2, and history and review records start over (the user's decision).** (2026-12-07)
- **Feature sections are split by a rule, not a count (the user approved).** (2026-12-07)
- **Kind names change: Definitions → App structure ("definition" is used only inside App structure, for each component's definition), Commitments → Principles. The word "card" is removed from the screen and the About text. All sections on the feature pages use the same format (the user's decision, "unify the content too").** (2026-12-07)
- **Section files stay put when the contents change, feature sections not converted yet leave their goal empty, and the items above the first field are the behavior.** (2026-12-07)
  - Why: independent reviews (Fable, Gemini) found that moving files silently breaks hard-coded section keys, protected paths and links, that guessed goals would look settled, and that behavior had no field.
- **Decisions are gathered into one numbered list, and sections link to the numbers. The app counts the numbers in date order (step 8 of the About redesign).** (2026-12-07)
- **The left list of a feature page groups its sections under folding subheadings, one per component (user decision "subheadings").** (2026-12-07)
  - Why: each feature page has 18–25 sections, and one flat list of them was long and untidy. Merging sections means rewriting them, so that waits until the feature is next changed.
- **The user is called "the user"; a group inside a section is a field (란), a part of the screen is a panel (패널), a place to type is an input box (입력란), and changing a format is "convert" (바꾼다) (the user's decision).** (2026-12-07)
  - Why: an independent review (Fable, by ASD-STE100) found "I", "you" and "the user" mixed, and 칸 and 옮기다 used in several meanings, which confuses agents.
- **Intent shows as a draft until the user confirms it (front matter `intent: confirmed`; the user's decision "sidebar plus next to the Intent heading").** (2026-12-07)
  - Why: so an intent an agent wrote is not read as the user's own words.
- **Judgments repeated across closed feedback become guides per branch on the Principles page (`principles/guide-*`), read as skills only in their situation. Each guide stays within 200 characters and its title names when to read it. Branches are lasting kinds of judgment, not features; each time feedback is archived, new judgments are merged or swapped in within the 200 characters. The original items stay in the feedback archive in the personal repository.** (2026-12-07)
  - Why: the same remarks came back screen after screen, and abstracted principles should be read clearly when needed instead of raw feedback (user decision).
- **A component with one section also shows the component's name in the left list (user decision).** (2026-12-09)
  - Why: subheadings used component names while lone rows used section titles, so one page mixed names like "Knowledge" and "Figure library". The left list now matches the page's components line.
