---
kind: norm
title: { ko: 실제 연구에 닿지 않게, en: Keeping real research safe }
summary:
  ko: 개발은 예제 모드에서 하고, 실제 연구 저장소는 사용자가 확인한 뒤에만 바꿉니다.
  en: Development happens in sample mode, and real research repositories change only after the user has reviewed the change.
was: [agents/keeping-real-research-safe]
---
<!-- ko -->
- 개발은 예제 모드(`pnpm dev`, 저장소 안 `.sandbox/` 복사본)에서 합니다. 화면 위 배너가 예제 모드 표시입니다.
- 실제 연구 저장소는 사용자가 확인한 뒤에만 바꿉니다. Overleaf와 이어진 원고는 앱이 밀어 올리지 않습니다.
<!-- en -->
- Development happens in sample mode (`pnpm dev`, a copy in `.sandbox/` inside the repository). The banner at the top of the screen marks sample mode.
- Real research repositories change only after the user has reviewed the change. A manuscript linked to Overleaf is never pushed by the app.
