---
id: part-look
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 부품 모양, en: Component look }
goal:
  ko: 사용자는 모서리 · 버튼 높이 · 켜짐 표시 · 글자 버튼 모양을 골라, 앱 전체의 부품이 함께 바뀌는 것을 견본에서 바로 본다.
  en: The user picks corners, button height, the on mark and the text-button style, and sees every part of the app change together in the sample at once.
summary:
  ko: 설정 › 화면의 부품 모양에서 모서리 · 버튼 높이 · 켜짐 표시 · 글자 버튼 굵기 · 밑줄을 고릅니다. 견본이 실제 부품으로 곧바로 바뀌고 앱 전체가 함께 따릅니다. 기본값은 정리 전의 모양과 같습니다.
  en: Component look in Settings › Display picks corners, button height, the on mark, text-button weight and underline. The sample changes at once with the real parts, and the whole app follows. The defaults match the look before the cleanup.
code: [apps/web/src/SettingsPage.tsx, apps/web/src/PartsSample.tsx, apps/web/src/styles/parts/look.css]
---
<!-- ko -->
- 부품 모양에서 고르는 것:
  - 모서리 — 각지게 · 보통 · 둥글게.
  - 버튼 높이 — 낮게 · 보통 · 높게. 입력란 · 고르기 상자 · 아이콘 버튼도 함께 바뀝니다.
  - 켜짐 표시 — 바탕 · 테두리 · 강조 색.
  - 글자 버튼 굵기 — 보통 · 중간 · 굵게.
  - 글자 버튼 밑줄 — 가리킬 때 · 늘.
- 견본이 실제 부품으로 곧바로 바뀌고, 앱 전체가 함께 따릅니다. 기본값은 정리 전의 모양과 같습니다.
- 고른 값은 다른 화면 설정처럼 `config.yaml`의 `ui:`에 남습니다. 화면은 기본값이 아닌 값만 `<html>`에 `data-part-*` · `data-link-*`로 달아 `styles/parts/look.css`가 읽습니다.
- 제목처럼 주변 글자를 따르는 글자 버튼(`inherit`)은 굵기를 바꾸지 않습니다.
### 목적
- 부품의 모양을 정할 때 시안만 보고 고르면, 실제 앱에서 어떻게 보일지 알기 어렵습니다.
### 의도
- 공용 부품의 모양을 값 몇 개로 골라, 실제 부품의 견본과 앱 전체에서 함께 봅니다.
### 종결 조건
- 사용자는 부품 모양을 실제 연구에 쓴다.
- 사용자가 값을 고르면 견본과 앱 전체의 부품이 함께 바뀐다.
- 사용자가 아무것도 고르지 않으면 정리 전의 모양이 그대로다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 부품 모양을 하나로 정해 고를 필요가 없다고 판단할 때.
### 지킬 것
- 기본값은 정리 전의 모양과 같습니다.
- 화면은 기본값이 아닌 값만 `<html>`에 답니다.
- 주변 글자를 따르는 글자 버튼(`inherit`)은 굵기를 바꾸지 않습니다.
### 결정
- **버튼을 공용 컴포넌트로 옮기고, 공용 모양을 직접 쓰면 테스트가 막는다.** (2026-12-05)
  - 출처: #1050
- **설정 › 화면에서 부품 모양을 고른다.** (2026-12-05)
  - 출처: #1054

<!-- en -->
- What Component look picks:
  - Corners — sharp · normal · round.
  - Button height — low · normal · tall. Inputs, select boxes and icon buttons change with it.
  - On mark — fill · outline · accent color.
  - Text-button weight — normal · medium · bold.
  - Text-button underline — on hover · always.
- The sample changes at once with the real parts, and the whole app follows. The defaults match the look before the cleanup.
- The chosen values are kept in `ui:` in `config.yaml`, like the other display settings. The screen puts only non-default values on `<html>` as `data-part-*` and `data-link-*`, and `styles/parts/look.css` reads them.
- Text buttons that follow the surrounding text, such as titles (`inherit`), do not change weight.
### Purpose
- When the user picks the look of parts from a mockup alone, it is hard to know how it will look in the real app.
### Intent
- Pick the look of the shared parts with a few values, and see it in a sample of the real parts and in the whole app together.
### Done when
- The user actually uses Component look in their research.
- When the user picks a value, the sample and the parts across the app change together.
- When the user picks nothing, the look before the cleanup stays.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to settle the look of parts once, so it no longer needs choosing.
### Keep
- The defaults match the look before the cleanup.
- The screen puts only non-default values on `<html>`.
- Text buttons that follow the surrounding text (`inherit`) do not change weight.
### Decisions
- **Buttons move to a shared component, and a test blocks using the shared look directly.** (2026-12-05)
  - Source: #1050
- **Component look is picked in Settings › Display.** (2026-12-05)
  - Source: #1054
