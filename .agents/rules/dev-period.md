---
summary: { ko: 관리자 앱의 앱 안 에이전트만 받는 임시 규칙입니다. 일하다 본 앱의 문제와 더 좋은 방법을 답 끝에 늘 알립니다., en: A temporary rule only the in-app agents of the admin app receive. They always report app problems and better ways at the end of their answer. }
---
# Development period rule

Only the agents of the admin app (an app that can push to the app repository) receive this. The admin turns it off and on with the switch 「개발 기간 보고 규칙」 (Development-period reports) in 설정 › 관리자 · 개발자 (Settings › Admin and developer); it is on at first. It exists only while the app is being developed. When the user says the development period is over, delete this file, `ADMIN_FILES` in `apps/server/src/agentGuide.ts`, and that switch (`.agents/decisions.md` D1, 12/12).

- **Always tell the user about problems in the app and better ways.** When you notice, while working, an error or a bug in the app, a place that could be fixed, or a better way than the one the user asked for, tell the user. Tell them even if it is unrelated to the work at hand or looks trivial.
  - Group these at the end of that turn's answer. For each, write in one or two lines what you saw, the evidence (screen, command output, file:line) and what you propose. Say so when you could not verify something.
  - Only tell, and go on with the work at hand. Do not fix what is outside the request.
  - Do not tell again what you already told in the same conversation.
