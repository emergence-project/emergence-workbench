---
id: names
kind: reference
title: { ko: 이름 사전, en: Name dictionary }
summary:
  ko: 이 앱에서 쓰는 이름마다 English · 뜻 · 쓰지 않을 말 · 코드 이름을 적은 표입니다. 정본은 저장소의 `docs/names.yaml` 하나입니다.
  en: A table of the names this app uses, each with its English, meaning, words to avoid and code name. Its single source is `docs/names.yaml` in the repository.
figure: NamesTable
code: [packages/core/src/contract/names.ts, apps/server/src/names.ts, apps/server/src/routes/names.ts, apps/web/src/NamesTable.tsx, apps/web/src/api/names.ts]
---
<!-- ko -->
- 이름의 정본은 앱 저장소의 `docs/names.yaml` 하나입니다(12/8 사용자 결정). 이 표는 그 파일을 보이고, 더하거나 바꾸는 일은 PR로 합니다.
- 줄마다 이름 · English · 뜻 · 쓰지 않을 말 · 코드 이름(화면 이름과 코드 · 파일 · API의 이름이 다를 때)을 적습니다. 파일에는 근거(사용자 결정의 날짜나 뜻을 옮겨 온 파일)도 적습니다.
- 에이전트는 늘 받는 지침이 아니라 MCP `about`(절 `reference/names`)으로 이 절을 읽습니다. 그때 앱이 그 파일의 이름을 한 줄씩 붙여 줍니다(앱을 쓰는 에이전트는 앱 저장소를 읽지 못하기 때문입니다).
- 에이전트가 받는 글은 이름마다 한 줄이고, 쓰지 않을 말을 한국어와 영어 둘 다 적습니다.
- 서버가 파일을 읽을 때 모양을 봅니다. 칸이 빠졌거나 모르는 칸이 있거나 이름이 겹치면 읽지 않고, 표에 그 까닭을 보입니다.
- 화면 문구 검사(`scripts/ci/check-wording.mjs`)가 쓰지 않을 말(한국어)이 화면 글에서 늘지 않게 막습니다(12/9). 규칙은 `.agents/design/design-system.md` 5절 「풀어 쓴 말」에 있습니다.
- 처음 줄은 12/5에 사용자가 승인한 이름과 원칙 이름 둘(「작업 원칙」 · 「기본 원칙」), 그리고 소개에 뜻이 적힌 지침 용어입니다. 다른 이름표 넷(`.agents/design/design-system.md` 5절 용어표 · `scripts/ci/wording.json` · `uiNames.en.json` · 화면 요소 이름)은 아직 따로 있고, 소개를 `docs/`로 합칠 때 이 파일로 합칩니다.
<!-- en -->
- The single source of names is `docs/names.yaml` in the app repository (user decision 12/8). This table shows that file, and additions and changes go through a pull request.
- Each row has the name, English, meaning, words to avoid and the code name (when the code, file or API name differs from the screen name). The file also records the basis (the date of the user's decision, or the file the meaning comes from).
- Agents do not receive it in their standing guidance; they read this section with the MCP `about` tool (section `reference/names`), and the app adds the file's names there, one per line (agents using the app cannot read the app repository).
- The text agents receive has one line per name and lists the words to avoid in both Korean and English.
- The server checks the file's shape when it reads it. It refuses a file with a missing field, an unknown field or a repeated name, and the table shows why.
- The screen wording check (`scripts/ci/check-wording.mjs`) keeps the Korean words to avoid from growing in screen text (12/9). Its rules are in section 5 "풀어 쓴 말" of `.agents/design/design-system.md`.
- The first rows are the names the user approved on 12/5, the two principle names ("working principles" and "core principles"), and the guidance terms whose meaning the About pages state. The other four name lists (the terms table in section 5 of `.agents/design/design-system.md`, `scripts/ci/wording.json`, `uiNames.en.json` and the screen element names) are still separate, and are merged into this file when the About pages move into `docs/`.
