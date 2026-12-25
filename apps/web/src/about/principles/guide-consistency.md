---
id: guide-consistency
kind: reference
title:
  ko: 부품 · 이름 · 화면 글을 만들 때
  en: When making components, names or screen text
summary:
  en: Read before adding or changing components, buttons, names or screen text, or drawing a screen mockup.
skill: rw-guide-consistency
source: .agents/skills/rw-guide-consistency/SKILL.md
---
<!-- ko -->
<!-- en -->
- One role is one component and one name across the app. Fixing one spreads to all of its kind.
- The same information lives in one place, in one form.
- Follow the conventions of familiar apps.
- What can be pressed looks pressable and reacts when pressed.
- Names are short words that say what they do; no internal words.
- **Parts come from the repository (screens and mockups alike)**
- Before making a screen or a mockup, first look in the repository for the app part and values with the same role: `docs/about/design/parts.md` (part samples), `apps/web/src/parts/`, `apps/web/src/tokens.css`, `apps/web/src/styles/`. Do not invent a new look.
- A mockup (HTML) also copies the app's frame, values and part structure. Put the app CSS into it with `pnpm agent:mockup-css <mockup.html> [styles/<screen>.css …]` and use the app's class names and markup. Do not redraw app parts by hand. A class that does not exist is silently ignored, so measure sizes in a browser.
- When no part fits, stop before making one and ask the user.
  - If widening an existing part is better: ask first which part to widen and how, and widen it after approval.
  - If a new part is better: say why widening does not work, and make it after permission.
