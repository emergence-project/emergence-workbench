// pnpm agent:problem — 끈 명령 (2026-12-26 사용자 결정). 흐름은 읽기만 한다 (명세 113, docs/repo-format.md §16).
// 옛 기록이나 옛 안내를 보고 치는 에이전트에게 대신할 것을 한 줄로 알리고, 아무것도 읽거나 쓰지 않는다. 말은 agent-check.mjs처럼 한국어 (RW_LANG=en이면 영어)
console.error(process.env.RW_LANG === 'en'
  ? 'pnpm agent:problem is off. Put new questions and results in a task (the Tasks screen, MCP report_task). Read old flows on the Flow screen or with MCP problems · problem_read; without the app, read the files in workbench/problems/.'
  : 'pnpm agent:problem은 껐습니다. 새 질문과 결과는 「작업」에 적습니다(앱의 작업 화면, MCP report_task). 옛 흐름은 앱의 흐름 화면이나 MCP problems · problem_read로 읽고, 앱이 없으면 workbench/problems/의 파일을 읽습니다.')
process.exit(1)
