---
id: agent-guides
title: { ko: 에이전트가 받는 지침, en: The guidance agents receive }
summary:
  ko: 지침은 앱 원칙 · 사용자 원칙 · 저장소 규칙 세 층이고, 정본은 모두 앱에 둡니다. 세 에이전트가 각 층을 어떤 길로 받는지와, 아직 만들지 않은 길입니다.
  en: Guidance has three layers (app principles, your principles, repository rules), and every source of truth lives in the app. How each of the three agents receives each layer, and the paths not built yet.
code:
  - packages/core/src/guide.ts
  - packages/core/src/chat-protected.ts
  - apps/server/src/protectedList.ts
  - apps/server/src/agentRules.ts
  - apps/server/src/aboutGuide.ts
  - apps/server/src/agentPrompts.ts
  - apps/server/src/agentGuide.ts
  - apps/server/src/agentExtras.ts
  - apps/web/src/AgentGuideView.tsx
  - apps/web/src/CommonRulesSettings.tsx
  - apps/web/src/ProjectInfoPage.tsx
mcp: [rules]
---
<!-- ko -->
- 에이전트는 셋입니다: 앱 밖에서 앱을 개발하는 에이전트(Claude Code · Codex), 앱 안에서 앱을 개발하는 에이전트(앱 고치기 · 피드백 대화), 앱 안에서 앱을 쓰는 에이전트(중앙 · 프로젝트 대화).
- **지침은 세 층입니다.**
  - 앱 원칙: 앱이 모든 에이전트에게 요구하는 것입니다. 소개 › 원칙에 있고, 모든 사용자에게 같습니다.
  - 사용자 원칙: 쓰는 사람이 에이전트에게 바라는 일하는 방식입니다. 설정 › 공통 규칙에서 쓰고, 개인 저장소에 저장됩니다. 「모든 에이전트」 · 「연구」 · 「앱 개발」 세 부분이고, 앱을 개발하는 에이전트는 모든 에이전트 · 앱 개발을, 앱을 쓰는 에이전트는 모든 에이전트 · 연구를 받습니다.
  - 저장소 규칙: 그 프로젝트의 규칙입니다. 프로젝트마다 저장소 맨 위의 `AGENTS.md`에 둡니다.
  - 저장소 규칙은 사용자 원칙에 더하거나 더 엄하게만 정합니다. 그 일에 대해 대화에서 사용자가 직접 정한 것이 둘보다 앞섭니다.
- **정본은 앱에 있습니다.** 앱 밖 에이전트는 앱 밖과 앱 안의 문서를 모두 읽지만, 앱 안 에이전트는 앱 밖의 문서를 읽지 못합니다. 그래서 세 층의 정본을 모두 앱에서 보고 고치고, 다른 곳의 사본(`CLAUDE.md` 등)은 정본에서 기계적으로 만듭니다.
- **지금 닿는 길.**
  - 조립기(`packages/core/src/guide.ts`)가 세 갈래(앱 밖 개발 · 앱 안 개발 · 앱 사용)마다 받을 글을 만듭니다. 절이 어느 갈래에 늘 가는지는 절 머리말 `guide:`에 적습니다. 앱을 쓰는 에이전트에게는 앱 원칙 가운데 작업 원칙만 갑니다.
  - 앱 밖 개발: `pnpm agent:guide`가 `guide:`에 앱 밖 개발이 적힌 절(작업 원칙 · 개발 원칙 · 관리 방침)로 `AGENTS.md`를 만들고, 에이전트가 그 파일을 커밋합니다. Claude는 `CLAUDE.md`(`@AGENTS.md` 한 줄)로, Codex는 `AGENTS.md`를 바로 읽습니다.
  - 앱 밖 개발의 사용자 원칙: `pnpm agent:guide --user`가 개인 저장소의 「모든 에이전트」 · 「앱 개발」 원칙을 Claude Code와 Codex의 사용자 파일(`~/.claude/CLAUDE.md` · `~/.codex/AGENTS.md`)의 표시 구역에 씁니다. 두 도구가 대화를 열 때 스스로 읽는 파일이라 훅이 필요 없습니다. 표시 구역 밖의 글은 건드리지 않습니다. 머리말에 `skill:`을 적은 사용자 원칙 파일(예: `rules/report.md`, 보고 양식)은 두 도구의 사용자 스킬(`~/.claude/skills/<이름>` · `~/.codex/skills/<이름>`)로 씁니다. 손으로 만든 같은 이름의 스킬은 덮어쓰지 않습니다.
  - 앱 밖 개발의 특정 일: 일의 순서는 스킬(`rw-pr` PR과 합치기, `rw-contained` 생성한 명령 돌리기, `rw-feedback` 피드백 처리)로 받습니다. 스킬 본문은 머리말에 `skill:`이 적힌 소개 절에서 만들어, Claude Code가 읽는 `.claude/skills/`와 Codex가 읽는 `.agents/skills/`에 둡니다. 고칠 파일의 소개 절은 `pnpm agent:about <파일>`로 읽습니다.
  - 앱 안 대화(앱 고치기 · 피드백 · 중앙 · 프로젝트): 앱 서버가 대화를 열 때 같은 조립기로 그 종류의 글을 만들어 프롬프트 끝에 넣습니다(`apps/server/src/agentGuide.ts`). 앱 원칙은 머리말 `guide:`로 고른 절이고, 사용자 원칙은 그 갈래의 파일입니다. 저장소 규칙은 프로젝트 대화만 받고, 그 저장소의 `AGENTS.md`입니다. 앱 고치기 대화는 작업 사본의 `AGENTS.md`가 같은 절의 사본이라 다시 받지 않습니다. 중앙은 저장소가 하나가 아니라 저장소 규칙이 없습니다.
  - 층은 앱 기본(`guide:`), 대화 종류, 프로젝트 차례로 겹칩니다. 뒤 층은 절을 더하거나 뺄 수 있지만, 앱 기본으로 받는 절은 빼지 못합니다. 지금 대화 종류 층은 피드백 대화에만 있어, 그 대화는 [피드백 처리 규칙](#/about/feedback) 절을 늘 받습니다. 이 층이 더한 절도 빼지 못합니다. 종류와 프로젝트 층을 고치는 길은 아직 없습니다. 개인 저장소의 에이전트 폴더로 고칠 계획입니다(STATUS 할 일 27).
  - 앱 안 대화의 MCP `rules`는 프롬프트에 이미 넣은 사용자 원칙을 다시 주지 않습니다. 앱 고치기 대화는 [소개 건네기](#/about/rules) 실험대로 다루는 파일의 절도 받습니다.
  - 앱 안 Claude 대화는 사용자 스킬과, 작업 폴더 저장소의 스킬(`.claude/skills/`)을 받습니다. 이름이 같으면 사용자 스킬을 씁니다. 저장소 스킬은 머리말의 `allowed-tools`를 빼고 넣습니다. 작업 폴더의 스킬은 에이전트나 다른 사람이 고칠 수 있어, 스킬이 앱의 허락 판정을 건너뛰지 못하게 하기 위해서입니다. 중앙과 토론방은 작업 폴더가 앱 저장소라도 저장소 스킬을 받지 않습니다.
  - 대화에서 쓰는 말은 설정 › 화면의 언어를 따릅니다. 언어가 「시스템」이면 마지막으로 연 화면의 말을 씁니다.
  - 내려받는 앱에도 소개 절 파일을 넣습니다. 그래서 앱 저장소가 없는 맥에서도 같은 글을 만듭니다.
  - 보기와 고치기: 앱 원칙은 소개 › 원칙(앱 고치기 대화로 고침), 사용자 원칙은 설정 › 공통 규칙(연필로 고침), 저장소 규칙은 프로젝트 정보 › 규칙(읽기만)입니다. 설정 › 에이전트 › 받는 지침에서 다섯 종류가 받는 글 전체를 펼쳐 읽고, 프로젝트 정보 › 규칙에서 그 프로젝트의 대화가 받는 글을 읽습니다. 두 화면의 글은 프롬프트에 넣는 글과 같은 함수로 만듭니다.
  - 보호 경로: 앱 고치기 대화가 [개발 원칙](#/about/principles)의 보호 경로를 고치기 도구로 고치려 하면, 맡기는 정도와 상관없이 「늘」 없는 크리티컬 카드로 한 번씩 묻습니다(`packages/core/src/chat-protected.ts`, `apps/server/src/protectedList.ts`). 목록은 대화의 작업 폴더가 아니라 도는 앱의 폴더에서 읽습니다. 에이전트가 작업 사본의 목록을 고쳐 제 보호를 풀지 못하게 하기 위해서입니다. 목록을 읽지 못하면 모든 고치기를 묻습니다. 경로는 대소문자 · 호환 글자를 접고, 작업 폴더 안의 링크를 따라간 자리로도 봅니다. 목록의 정본 파일은 고위험 영역이라, 그 줄을 지운 PR은 사용자 승인으로만 합칩니다. 명령으로 고친 것은 CI `protected`가 PR의 `허락:` 줄로 잡습니다. 설정 › 에이전트 › 받는 지침에서 같은 목록을 봅니다.
- **대화 종류마다 받는 도구 (12/4 코드 기준).** 역할은 글이 아니라 도구와 허락이 준다. 모두 앱 MCP의 읽기 도구 · `about` · `rules` · `app_version`을 받는다.
  - 앱 밖 개발: 피드백 처리 도구(`feedback_turns` · `feedback_read` · `feedback_answer`)를 더 받는다. 파일 고치기와 명령은 Claude Code · Codex의 권한 설정을 따르고, 앱의 판정은 걸리지 않는다. 스킬과 커넥터는 그 도구의 것이다.
  - 앱 고치기 · 피드백: PR 도구(`app_submit` · `app_checks` · `app_merge`)와 그림 묻기 · 대화 읽기 도구를 더 받고, 연구 기록을 쓰는 도구는 막힌다. 파일 고치기와 명령은 작업 사본 안에서만 열린다. OS 격리는 없다. `app_merge`는 피드백 대화에서 고위험이 아닌 PR이면 서버가 거절한다. 스킬은 사용자 스킬과 앱 저장소의 스킬이다.
  - 중앙: 대화를 열고 보내고 정리하는 도구(`chat_*`), 결정 · 저장소 도구를 더 받고, 연구 기록을 쓰는 도구와 PR 도구는 막힌다. 파일을 고치지 못하고, OS 격리가 켜져 있으면 명령은 읽기 전용 격리 안에서 돈다. 스킬은 사용자 스킬만이다.
  - 프로젝트: 연구 기록 · 노트 · 흐름 도구를 모두 받고, 노트는 고침 검토를 거쳐 쓴다. 범위 밖과 다른 프로젝트를 고치려 하면 막고 `central_help`(중앙에게 중재 청하기)를 가리킨다. 스킬은 사용자 스킬과 그 저장소의 스킬이다.
  - Codex · Gemini 대화는 앱 MCP만 받고 스킬 · 커넥터를 받지 않는다. 앱 MCP를 부를 때마다 같은 판정을 거친다.
- **만들 길 (아직 없음).**
  - 사용자가 설정 › 공통 규칙에서 원칙을 고치면 앱이 사용자 파일을 저절로 다시 씁니다.
  - 시작할 때 받는 상태와 찾을 때 읽는 안내도 에이전트마다 다릅니다. 앱 밖에서 개발하는 에이전트는 `STATUS.md`를, 앱 안에서 개발하는 에이전트는 앱이 맡긴 일 하나만, 앱을 쓰는 에이전트는 그 프로젝트의 상태를 받습니다. 앱을 개발하는 둘은 고치는 파일의 소개 절을, 앱을 쓰는 에이전트는 MCP `about` · `rules`를 찾아 읽습니다.
  - 프로젝트 정보 › 규칙에서 `AGENTS.md`를 연필로 고칩니다.
  - 설정에서 대화 종류마다, 프로젝트마다 받는 지침 · 스킬 · 훅 · 읽는 범위를 고칩니다. 훅과 읽는 범위는 권한 판정이라 고위험입니다.
  - 받는 지침 화면에 보호 영역 목록을 보이고, 앱 고치기 대화가 보호 경로를 고치기 전에 사용자에게 묻습니다.
  - 검사는 만든 파일(`AGENTS.md` · 스킬)이 조립 결과와 같은지와, 손으로 고치지 않았는지를 봅니다(`pnpm agent:guide --check`).
### 지킬 것
- 층마다 정본은 하나입니다. 다른 곳은 정본을 가리키거나 정본에서 만듭니다.
- 세 층은 모두 앱에서 보고 고칠 수 있어야 합니다.
### 결정
- 2026-12-03 역할은 환경이 정한다. 에이전트가 글을 읽고 자기 갈래를 판단하게 하지 않고, 갈래마다 프롬프트 · 도구 · 허락 · 훅이 역할을 준다.
- 2026-12-03 작은 세상을 먼저 만든다. 에이전트에게 그 일에 필요한 글과 도구만 준다. 지킬 글은 환경이 넣고, 자료는 에이전트가 필요할 때 가져오며, 지켰는지는 기계가 검사한다. 막는 훅은 마지막 안전망이다.
- 2026-12-03 늘 읽는 글은 짧게 둔다. 늘 지킬 것은 `AGENTS.md`에, 특정 일을 하는 순서는 스킬에 둔다. 기계가 볼 수 있는 것은 CI와 앱이 검사하고, 그래도 막지 못하는 것에만 훅을 쓴다.
- 2026-12-03 지침의 모든 줄은 다음을 지킨다: 없으면 에이전트가 틀리는 것만 적는다. 할 일로 적고, 지켰는지 확인할 수 있게 적는다. 한 곳에만 적고, 시험해서 나아지지 않으면 뺀다.
- 2026-12-04 저장소의 지침 파일은 `AGENTS.md` 하나다. Claude는 `CLAUDE.md`의 `@AGENTS.md`로 그 파일을 읽는다.
- 2026-12-04 정본은 앱에 두고 다른 곳은 정본에서 기계적으로 동기화한다. 앱 안 에이전트는 앱 밖의 문서를 읽지 못하기 때문이다.
- 2026-12-04 지침은 세 층이다: 앱 원칙은 소개 › 원칙, 사용자 원칙은 설정 › 공통 규칙(개인 저장소), 저장소 규칙은 각 저장소의 `AGENTS.md`.
- 2026-12-04 이 앱 저장소의 `AGENTS.md`에 있던 작업 원칙 다섯(두괄식 · 정본 하나 등)은 사용자 원칙이다. 정본은 설정 › 공통 규칙으로 옮기고, 이 저장소의 `AGENTS.md`는 저장소 규칙이 된다(12/3 「`AGENTS.md`에는 일반 원칙」을 바꿈).
- 2026-12-04 앱의 프로젝트마다 그 저장소의 `AGENTS.md`를 프로젝트 규칙으로 둘 수 있다.
- 2026-12-04 앱을 쓰는 에이전트에게는 앱 원칙 가운데 작업 원칙만 준다. 받는 에이전트는 절 머리말에 적는다.
- 2026-12-04 소개 › 작업 원칙에서 개발에만 맞는 두 줄(「고친 것은 바로 반영한다」 · 「남긴 말은 기록으로 이어진다」)을 뺐다. 앱을 쓰는 에이전트도 이 절을 받기 때문이다. 두 줄의 내용은 관리 방침과 피드백 쪽에 있다.
- 2026-12-04 사용자 원칙은 「모든 에이전트」(작업 원칙 다섯) · 「연구」 · 「앱 개발」 세 부분이다. 사람에 따라 달라지는 것만 두고, 한 저장소에만 걸리는 것은 저장소 규칙에 둔다. 개인 저장소 `rules/`에 파일 셋(`all.md` · `research.md` · `app-dev.md`)으로 둔다.
- 2026-12-04 시작할 때 받는 상태: 앱 밖 개발은 `STATUS.md`, 앱 안 개발은 앱이 맡긴 일 하나, 앱을 쓰는 에이전트는 그 프로젝트의 상태다. 앱 안 개발에 `STATUS.md`를 주지 않는 것은 그 대화가 요청 하나만 처리해, 할 일 전체가 그 일에 쓸모가 없기 때문이다(작은 세상). 필요한 「같은 파일의 열린 PR」은 앱이 대화를 열 때 확인한다.
- 2026-12-04 연구 진행의 결정과 논의는 그 연구 저장소에만 둔다. 앱 개발과 무관하고, 중앙 대화는 읽을 일이 없다. 앱 개발에 필요하면 앱 밖에서 읽거나, 중앙 대화가 그 프로젝트의 에이전트에게 묻는다.
- 2026-12-04 개인 저장소의 `DECISIONS.md`는 쓰지 않는다. 모든 에이전트가 따를 사용자의 결정은 사용자 원칙이 맡는다.
- 2026-12-04 규칙은 앱 밖 Claude의 메모리에 두지 않는다. 메모리는 그 맥의 앱 밖 Claude만 읽기 때문이다. 메모리에 있던 규칙은 사용자 원칙이나 그 스킬로 옮긴다.
- 2026-12-04 의도 장부는 중앙 대화에서 한 사용자의 말을 남기는 이력으로 둔다. 늘 지킬 규칙이 된 말은 맞는 층으로 옮기고, 장부는 출처로 남긴다.
- 2026-12-04 조립기가 지침 파일을 만들어 두고, 각 도구가 대화를 열 때 그 파일을 스스로 읽는다. 앱 밖 개발에는 `AGENTS.md`(커밋)와 도구의 사용자 파일(사용자 원칙)을, 앱 안 대화에는 앱 서버가 같은 조립기의 결과를 준다. 에이전트가 명령을 돌리거나 파일을 찾아 읽어야 받는 길은 확실하지 않기 때문이다. 대화 시작 훅이 대화마다 조립하는 안, 짧은 지도만 두는 안, `@` 가져오기 안은 이 까닭으로 고르지 않았다(「Codex에게는 `AGENTS.md` 끝에 `pnpm agent:guide` 한 줄」을 바꿈).
- 2026-12-04 앱의 결정은 그 소개 절의 「결정」에 결정 · 까닭 · 다시 볼 때 · 출처를 갖춰 적는다. 따로 둔 결정 문서는 없다. 사용자가 Claude Code 오른쪽 화면과 앱에서 바로 읽고, 결정 기록이 다섯 곳에 흩어져 있었기 때문이다.
- 2026-12-04 앱이 세 층을 건네면 세 층 모두를 앱에서 보고 고칠 수 있어야 하고, 앱 고치기 프롬프트의 「Read CLAUDE.md first」는 지운다.
- 2026-12-04 설정 › 에이전트에서 에이전트마다 실제로 받는 글을 볼 수 있게 한다.
- 2026-12-04 앱 밖 에이전트(Claude Code · Codex)의 사용자 파일에는 「모든 에이전트」 · 「앱 개발」 원칙만 쓴다. 까닭: 앱 밖 에이전트는 앱을 개발하는 갈래이고, 연구 원칙은 MCP `rules`로 받는다. 출처: 사용자 승인(12/4 PR B 설계도).
- 2026-12-04 사용자 파일에는 표시 구역(시작 줄과 끝 줄 사이)만 쓴다. 까닭: 사용자가 그 파일에 직접 쓴 글을 지우지 않는다(셸 설정 파일에 쓰는 도구들의 방식). 출처: 사용자 승인(12/4 PR B 설계도).
- 2026-12-04 스킬 본문은 소개 절에서 만든다. 까닭: 손으로 쓴 사본이 생기지 않는다. 출처: 사용자 승인(12/4 PR B 설계도).
- 2026-12-04 `AGENTS.md`를 지키는 것은 그 정본 절(머리말 `guide:`에 앱 밖 개발이 적힌 절)을 지키는 것이다. 까닭: `AGENTS.md`는 만든 파일이라 정본을 고쳐야 바뀐다. 다시 볼 때: C에서 보호 검사를 만들 때. 출처: 사용자 승인(12/4 PR B 설계도).
- 2026-12-04 보고 양식은 사용자 원칙 파일(`rules/report.md`)을 정본으로 두고, 사용자 스킬 `report`로 쓴다. 까닭: 보고 양식은 이 저장소 밖의 일에도 쓰고, 사용자 원칙은 모든 에이전트에게 간다. 출처: 사용자 승인(12/4 할 일 25 설계도).
- 2026-12-04 보호 영역의 목록은 개발 원칙 「허락 없이 고치지 않는 것」 하나다. `pnpm agent:guide`가 그 목록으로 Claude Code 묻기 규칙(`.claude/settings.json`의 `permissions.ask`)을 만들고, CI `protected`가 보호 경로를 고친 PR에 `허락:` 줄을 요구한다. 까닭: 보호 영역과 그 목록은 같은 개념이라 정본을 하나로 두고, 글보다 도구가 기계적으로 묻게 한다. Codex에는 경로마다 묻는 기능이 없어(12/4 공식 문서) CI 검사만 걸린다. 다시 볼 때: D에서 앱 안 에이전트와 설정 화면이 같은 목록을 쓸 때. 출처: 사용자 승인(12/4 C 설계도).
- 2026-12-04 앱 안 대화는 앱 서버가 대화를 열 때 조립한 받는 지침을 프롬프트 끝에 받는다. 설정과 프로젝트 정보 화면은 같은 함수로 만든 글을 보인다. 까닭: 에이전트가 파일을 찾아 읽어야 받는 길은 확실하지 않고, 사용자가 보는 글과 에이전트가 받는 글이 같아야 한다. 출처: 사용자 승인(12/4 D 설계도).
- 2026-12-04 받는 지침의 층은 앱 기본(`guide:`), 대화 종류, 프로젝트 차례로 겹치고, 앱 기본으로 받는 절은 빼지 못한다. 까닭: 뒤 설정이 앞 설정을 덮는 Claude Code 설정 차례와 같은 방식이고, 필수 원칙이 빠지지 않는다. 다시 볼 때: 층을 고치는 길을 만들 때(STATUS 할 일 27). 출처: 사용자 승인(12/4 D 설계도).
- 2026-12-04 앱 안 Claude 대화의 스킬은 사용자 스킬과 작업 폴더 저장소의 스킬이고, 이름이 같으면 사용자 스킬을 쓴다. 까닭: Claude Code도 개인 스킬을 프로젝트 스킬보다 앞에 둔다(code.claude.com/docs/en/skills). 출처: 사용자 승인(12/4 D 설계도).
- 2026-12-04 앱 안 대화의 말은 설정 › 화면의 언어를 따르고, 「시스템」이면 마지막으로 연 화면의 말을 쓴다. 까닭: 대화는 화면 요청 밖에서 열리기도 해 그때의 화면 말을 모른다. 출처: 사용자 승인(12/4 D 설계도).
- 2026-12-04 피드백 처리 규칙은 기능 절(소개 › 피드백)로 두고, 피드백 대화는 대화 종류 층으로 그 절을 늘 받는다. 까닭: 규범 절은 소개 건네기가 모든 앱 고치기 대화에 통째로 주므로, 피드백 대화에만 필요한 규칙이 다른 대화에 간다. 출처: D 설계도의 규범 절 안을 구현 중 바꿈(12/4 D2).
- 2026-12-04 개인 `CLAUDE.md`(관리자의 개인 규칙)는 쓰지 않는다. 남은 규칙은 맞는 층(피드백 처리 규칙 · 사용자 원칙)으로 옮겼다. 까닭: 한 맥의 앱 밖 Claude만 읽는 규칙은 다른 에이전트에게 닿지 않는다. 출처: 사용자 승인(12/4 D 설계도).
<<<<<<< HEAD
- 2026-12-04 앱 고치기 대화는 보호 경로를 고치기 전에 사용자만 답하는 카드로 묻고, 목록은 도는 앱의 폴더에서 읽는다. 까닭: 앱 밖 Claude Code의 묻기 규칙과 같은 보호를 앱 안에도 걸고, 에이전트가 작업 사본의 목록을 고쳐 보호를 풀지 못하게 한다. 출처: 사용자 승인(12/4 D 설계도, D3).
- 2026-12-04 피드백 대화가 묻지 않고 읽는 개인 저장소 자리는 그 저장소 폴더의 공개용 자리다. 까닭: 개인 규칙 파일을 지우면서 그 파일로 폴더를 찾던 길이 끊겼다. 출처: D3 구현 중 결정.
=======
>>>>>>> origin/main

<!-- en -->
- There are three agents: the agent that develops the app from outside it (Claude Code, Codex), the agent that develops the app inside it (App fixes and feedback conversations), and the agent that uses the app inside it (Central and project conversations).
- **Guidance has three layers.**
  - App principles: what the app asks of every agent. They are in About › Principles and are the same for everyone.
  - Your principles: how you want agents to work. You write them in Settings › Common rules, and they are saved in your personal repository. They have three parts, "All agents", "Research" and "App development": agents that develop the app receive all agents and app development, and the agent that uses the app receives all agents and research.
  - Repository rules: that project's rules, in the `AGENTS.md` at the top of each project's repository.
  - Repository rules only add to your principles or make them stricter. What you decide directly in a conversation about that work comes before both.
- **The source of truth is in the app.** Agents outside the app read documents both outside and inside the app, but agents inside the app cannot read documents outside it. So all three layers are viewed and edited in the app, and copies elsewhere (`CLAUDE.md` and so on) are generated from them mechanically.
- **How they arrive today.**
  - The assembler (`packages/core/src/guide.ts`) builds the text for each of the three branches (developing outside, developing inside, using the app). Which branches always receive a section is written in its front matter `guide:`. The agent using the app gets only the working principles among the app principles.
  - Developing from outside: `pnpm agent:guide` builds `AGENTS.md` from the sections whose `guide:` lists developing outside (working principles, development principles, how changes land), and the agent commits it. Claude reads it through `CLAUDE.md` (one line, `@AGENTS.md`); Codex reads `AGENTS.md` directly.
  - Your principles for developing outside: `pnpm agent:guide --user` writes the "All agents" and "App development" principles from your personal repository into a marked block of the user files of Claude Code and Codex (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`). Both tools read these files on their own when a conversation opens, so no hook is needed. Text outside the marked block is left alone. Principle files whose front matter has `skill:` (for example `rules/report.md`, the report format) become user skills of both tools (`~/.claude/skills/<name>`, `~/.codex/skills/<name>`). A hand-made skill with the same name is never overwritten.
  - Specific jobs when developing outside: the steps of a job arrive as skills (`rw-pr` for pull requests and merging, `rw-contained` for running generated commands, `rw-feedback` for handling feedback). Their bodies are built from the About sections whose front matter has `skill:` and placed in `.claude/skills/` (read by Claude Code) and `.agents/skills/` (read by Codex). The About section of a file to change is read with `pnpm agent:about <file>`.
  - Conversations in the app (App fixes, feedback, central, project): when the app server opens a conversation, it builds that kind's text with the same assembler and puts it at the end of the prompt (`apps/server/src/agentGuide.ts`). App principles are the sections chosen by front matter `guide:`, and your principles are that branch's files. Only project conversations receive repository rules, from that repository's `AGENTS.md`. App fixes conversations do not receive it again, because the `AGENTS.md` in their work copy is a copy of the same sections. Central has no repository rules, because it is not tied to one repository.
  - The layers stack in this order: the app default (`guide:`), the conversation kind, the project. A later layer can add or remove sections, but cannot remove a section the app default gives. For now only feedback conversations have a kind layer, so they always receive the [feedback handling rules](#/about/feedback) section. A section this layer adds cannot be removed either. There is no way yet to edit the kind and project layers; the plan is to edit them in agent folders in the personal repository (STATUS to-do 27).
  - The MCP `rules` tool in a conversation in the app does not return your principles again, since the prompt already has them. App fixes conversations also receive the sections for the files they handle (the [About handoff](#/about/rules) experiment).
  - Claude conversations in the app receive your user skills and the skills of the work folder's repository (`.claude/skills/`). When names clash, your user skill is used. Repository skills are passed in without the `allowed-tools` field of their front matter: skills in a work folder can be changed by the agent or by others, and a skill must not let a tool skip the app's permission checks. Central and the debate room get no repository skills, even though their work folder is the app repository.
  - Conversations write in the language set in Settings › Display. When it is "System", they use the language of the screen you opened last.
  - The downloaded app also includes the About section files, so it builds the same text on a Mac without the app repository.
  - Viewing and editing: app principles in About › Principles (edited through an App fixes conversation), your principles in Settings › Common rules (edited with the pencil), repository rules in Project info › Rules (read only). Settings › Agents › Guidance agents receive shows the full text each of the five kinds receives, and Project info › Rules shows the text that project's conversations receive. Both screens build the text with the same function as the prompt.
  - Protected paths: when an App fixes conversation tries to change a protected path in the [development principles](#/about/principles) with an edit tool, it asks once with a critical card that has no "always", whatever the trust level (`packages/core/src/chat-protected.ts`, `apps/server/src/protectedList.ts`). The list is read from the running app's folder, not from the conversation's work folder, so the agent cannot lift its own protection by editing its copy of the list. If the list cannot be read, every edit asks. Paths are compared with case and compatibility characters folded, and also at the place a link inside the work folder points to. The list's source file is a high-risk area, so a pull request that removes a line merges only with your approval. Changes made by commands are caught by CI `protected` through the pull request's `허락:` line. Settings › Agents › Guidance agents receive shows the same list.
- **Tools each conversation kind receives (code as of 12/4).** The role comes from tools and permissions, not text. Every kind gets the app MCP read tools, `about`, `rules` and `app_version`.
  - Developing outside: also gets the feedback tools (`feedback_turns`, `feedback_read`, `feedback_answer`). File edits and commands follow Claude Code's or Codex's own permission settings; the app's checks do not apply. Skills and connectors are that tool's own.
  - App fixes and feedback: also get the pull request tools (`app_submit`, `app_checks`, `app_merge`) and tools to ask about mockups and read conversations, and the tools that write research records are blocked. File edits and commands are open only inside the work copy. There is no OS sandbox. In a feedback conversation the server refuses `app_merge` for a pull request that is not high risk. Skills are your user skills and the app repository's skills.
  - Central: also gets tools to open, send to and tidy conversations (`chat_*`) and decision and repository tools, and the tools that write research records and the pull request tools are blocked. It cannot edit files, and when the OS sandbox is on, commands run inside it read only. Skills are your user skills only.
  - Project: gets all the research record, note and flow tools, and notes are written through edit review. Changes outside its scope or in another project are blocked, with a pointer to `central_help` (ask central to mediate). Skills are your user skills and that repository's skills.
  - Codex and Gemini conversations get only the app MCP, with no skills or connectors. Every app MCP call goes through the same checks.
- **Paths to build (not there yet).**
  - When you edit your principles in Settings › Common rules, the app rewrites the user files by itself.
  - The status received at the start and the guides looked up later also differ by agent. The agent developing from outside receives `STATUS.md`, the agent developing inside the app receives only the one job the app gave it, and the agent using the app receives that project's status. The two that develop the app look up the About sections of the files they change; the agent using the app looks things up with the MCP `about` and `rules` tools.
  - `AGENTS.md` can be edited with the pencil in Project info › Rules.
  - Settings let you edit, per conversation kind and per project, the guidance, skills, hooks and reading scope an agent receives. Hooks and reading scope decide permissions, so they are high risk.
  - The guidance screen shows the list of protected areas, and App fixes conversations ask you before they change a protected path.
  - The checks confirm that generated files (`AGENTS.md`, skills) match the assembler's output and were not edited by hand (`pnpm agent:guide --check`).
### Keep
- Each layer has one source of truth. Other places point to it or are generated from it.
- All three layers must be viewable and editable in the app.
### Decisions
- 2026-12-03 The environment sets the role. Agents do not read text to judge which kind they are; for each kind, the prompt, tools, permissions and hooks give the role.
- 2026-12-03 Build a small world first. Give an agent only the text and tools that the work needs. The environment puts in the text to follow, the agent fetches material when it needs it, and machines check that the rules were kept. Blocking hooks are the last safety net.
- 2026-12-03 Keep always-read text short. What to keep always goes in `AGENTS.md`, and the steps for a particular job go in a skill. What a machine can see is checked by CI and the app, and hooks are used only for what those cannot stop.
- 2026-12-03 Every line of guidance follows these rules: write only what an agent would get wrong without it. Write it as something to do, in a way that can be checked. Write it in one place only, and remove it if testing shows it does not help.
- 2026-12-04 A repository has one guidance file, `AGENTS.md`. Claude reads it through `@AGENTS.md` in `CLAUDE.md`.
- 2026-12-04 The sources of truth live in the app and other places are synced from them mechanically, because agents inside the app cannot read documents outside it.
- 2026-12-04 Guidance has three layers: app principles in About › Principles, your principles in Settings › Common rules (personal repository), repository rules in each repository's `AGENTS.md`.
- 2026-12-04 The five working principles in this app repository's `AGENTS.md` (bottom line first, one source of truth, and so on) are your principles. Their source of truth moves to Settings › Common rules, and this repository's `AGENTS.md` becomes repository rules (changes the 12/3 decision "general principles go in `AGENTS.md`").
- 2026-12-04 Each project in the app can have its repository's `AGENTS.md` as its project rules.
- 2026-12-04 The agent using the app gets only the working principles among the app principles. Which agents receive a section is written in its front matter.
- 2026-12-04 Two development-only lines ("Fixes ship right away", "What you leave turns into records") were removed from About › Working principles, because the agent using the app also receives that section. What they said is in How changes land and the Feedback pages.
- 2026-12-04 Your principles have three parts: "All agents" (the five working principles), "Research" and "App development". They hold only what depends on the person; what applies to one repository only is a repository rule. They are three files in the personal repository's `rules/` (`all.md`, `research.md`, `app-dev.md`).
- 2026-12-04 Status at the start: `STATUS.md` for the agent developing from outside, the one job the app gave for the agent developing inside, and that project's status for the agent using the app. The agent developing inside gets no `STATUS.md` because that conversation handles one request, and the whole to-do list does not help with it (small world). The one thing it needs, open PRs on the same files, the app checks when it opens the conversation.
- 2026-12-04 Decisions and discussion in the course of research stay only in that research repository. They have nothing to do with developing the app, and the central conversation has no need to read them. When app development needs one, it is read from outside the app, or the central conversation asks that project's agent.
- 2026-12-04 The personal repository's `DECISIONS.md` is not used. Your decisions that every agent should follow are your principles.
- 2026-12-04 Rules are not kept in the memory of Claude outside the app, because only Claude outside the app on that Mac reads it. Rules that were in memory move to your principles or to the skill they belong to.
- 2026-12-04 The intent ledger stays as the history of what you said in the central conversation. Words that became standing rules move to the right layer, and the ledger stays as their source.
- 2026-12-04 The assembler writes guidance files ahead of time, and each tool reads them on its own when a conversation opens. Developing from outside gets `AGENTS.md` (committed) and the tool's user file (your principles); conversations inside the app get the same assembler's output from the app server. A path where the agent has to run a command or look up a file to receive guidance is not reliable. For that reason we did not choose a conversation-start hook that assembles every time, a short map alone, or `@` imports (changes "for Codex, one line at the end of `AGENTS.md` pointing to `pnpm agent:guide`").
- 2026-12-04 App decisions go in the "Decisions" of their About section, each with the decision, why, when to revisit and source. There is no separate decision document. You read them directly in Claude Code's right pane and in the app, and decision records had been scattered over five places.
- 2026-12-04 Once the app hands over the three layers, all three must be viewable and editable in the app, and "Read CLAUDE.md first" is removed from the App fixes prompt.
- 2026-12-04 Settings › Agents shows the text each agent actually receives.
- 2026-12-04 The user files of agents outside the app (Claude Code, Codex) get only the "All agents" and "App development" principles. Why: agents outside the app are the branch that develops the app, and research principles come through the MCP `rules` tool. Source: your approval (12/4, PR B blueprint).
- 2026-12-04 Only a marked block (between a start line and an end line) of the user files is written. Why: text you wrote in those files yourself is never deleted (the way tools that write to shell config files do it). Source: your approval (12/4, PR B blueprint).
- 2026-12-04 Skill bodies are built from About sections. Why: no hand-written copies appear. Source: your approval (12/4, PR B blueprint).
- 2026-12-04 Protecting `AGENTS.md` means protecting its source sections (those whose front matter `guide:` lists developing outside). Why: `AGENTS.md` is generated, so it changes only when a source changes. Revisit: when C builds the protection check. Source: your approval (12/4, PR B blueprint).
- 2026-12-04 The report format lives in a principle file (`rules/report.md`) as its source and is written as the user skill `report`. Why: the report format is used for work outside this repository too, and your principles go to every agent. Source: your approval (12/4, to-do 25 blueprint).
- 2026-12-04 The list of protected areas is one list, "Never changed without permission" in the development principles. `pnpm agent:guide` builds Claude Code ask rules (`permissions.ask` in `.claude/settings.json`) from it, and CI `protected` requires a `허락:` line on a PR that changes a protected path. Why: the protected areas and that list are the same idea, so there is one source, and a tool asks mechanically instead of relying on text. Codex has no per-path ask feature (official docs, 12/4), so only the CI check applies to it. Revisit: when D makes in-app agents and the settings screen use the same list. Source: your approval (12/4, C blueprint).
- 2026-12-04 Conversations in the app receive, at the end of their prompt, the guidance the app server assembles when it opens the conversation. The settings and project info screens show text built with the same function. Why: a path where the agent has to look up a file to receive guidance is not reliable, and the text you see must be the text the agent receives. Source: your approval (12/4, D blueprint).
- 2026-12-04 The guidance layers stack as the app default (`guide:`), the conversation kind, then the project, and a section the app default gives cannot be removed. Why: this is how Claude Code settings stack (a later setting overrides an earlier one), and required principles never drop out. Revisit: when the way to edit the layers is built (STATUS to-do 27). Source: your approval (12/4, D blueprint).
- 2026-12-04 Skills in Claude conversations in the app are your user skills plus the work folder repository's skills, and your user skill wins when names clash. Why: Claude Code also puts personal skills ahead of project skills (code.claude.com/docs/en/skills). Source: your approval (12/4, D blueprint).
- 2026-12-04 Conversations in the app write in the language set in Settings › Display, and in the language of the screen you opened last when it is "System". Why: a conversation can open outside a screen request, when the screen language is unknown. Source: your approval (12/4, D blueprint).
- 2026-12-04 The feedback handling rules are a feature section (About › Feedback), and feedback conversations always receive it through the conversation kind layer. Why: the about hook hands norm sections in full to every App fixes conversation, so rules only feedback conversations need would reach the others. Source: changed from the D blueprint's norm section during implementation (12/4, D2).
- 2026-12-04 The personal `CLAUDE.md` (the maintainer's personal rules) is not used. Its remaining rules moved to the layer they belong to (the feedback handling rules, your principles). Why: rules only Claude outside the app on one Mac reads never reach other agents. Source: your approval (12/4, D blueprint).
<<<<<<< HEAD
- 2026-12-04 App fixes conversations ask with a card only you can answer before changing a protected path, and read the list from the running app's folder. Why: the same protection that Claude Code's ask rules give outside the app applies inside it, and the agent cannot lift its protection by editing the list in its work copy. Source: your approval (12/4, D blueprint, D3).
- 2026-12-04 The personal repository places a feedback conversation reads without asking are the public places of that repository's folder. Why: deleting the personal rules file cut the path that found the folder through it. Source: decided while implementing D3.
=======
>>>>>>> origin/main
