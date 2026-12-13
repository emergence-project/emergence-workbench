---
id: registry
kind: norm
title: { ko: 규칙 목록, en: Rule list }
summary:
  ko: 규칙마다 대상과 방식을 적고, 잰 것과 코드로 옮길 길을 함께 보입니다. 결정 필요인 줄은 사용자가 답합니다.
  en: Each rule lists its audience and how it is kept, with what was measured and a way to move it into code. The user answers the rows that need a decision.
figure: RulesTable
---
<!-- ko -->
- 규칙마다 두 갈래를 적습니다(11/27 사용자 코멘트). **대상**: 앱을 쓰는 에이전트(연구 저장소에서 일함) · 앱을 고치는 에이전트 · 둘 다. **방식**: 글(지시문으로 주고 지키기를 기대함) · 코드(앱이나 검사가 막아서 어기면 실행되지 않음) · 글과 코드. 표는 대상으로 묶지 않은 하나의 목록이고 결정 필요인 줄이 맨 위입니다(12/2, 전에는 대상별 묶음). 대상은 위의 대상 필터로 거르고, 줄을 펼치면 「대상」에 보입니다.
- **잰 것**은 최근 30일 커밋에서 그 규칙 때문에 쓴 줄의 비율(예: "소개: 그대로" 줄)이나 그 규칙이 지키는 파일을 고친 커밋 수입니다. 터미널의 `pnpm agent:rules`와 같은 계산입니다.
- 글로만 지키는 규칙은 펼치면 **코드로 옮길 길**이 적혀 있습니다. 기계적으로 지킬 수 있는 것은 앱이 맡아, 에이전트에게는 짧고 분명한 지시만 남깁니다.
- 판정이 결정 필요인 줄만 주황으로 펼쳐져 있고 「진행」 · 「그대로 두기」를 누를 수 있습니다. 누른 답은 개인 저장소의 피드백 폴더(`rules.yaml`)에 남고, 에이전트가 다음 규칙 점검에서 PR로 반영합니다. **안전** 규칙은 이 답으로만 풉니다.
<!-- en -->
- Each rule carries two labels (user comment 11/27). **Audience**: agents using the app (working in research repositories) · agents fixing the app · both. **How**: written (given as instructions and expected to be followed) · code (the app or a check blocks it, so breaking it does not run) · both. The table is one list, not grouped by audience, with rows that need a decision on top (12/2; it used to be grouped by audience). Filter by audience with the filter above, and an expanded row shows its audience under "For".
- **Measured** is the share of recent commits (30 days) that wrote a line because of the rule (such as an "About: unchanged" line), or the number of commits that touched the files it guards. It is the same calculation as `pnpm agent:rules` in the terminal.
- A written-only rule shows **a way to move it into code** when expanded. What can be kept mechanically is handed to the app, so agents get short, clear instructions.
- Only rows whose verdict is Needs decision are orange and open, with "Proceed" and "Leave as is". The user's answer is saved in the feedback folder of their personal repository (`rules.yaml`), and an agent applies it in a PR at the next rules review. A **Safety** rule is relaxed only through this answer.
