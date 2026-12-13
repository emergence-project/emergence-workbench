---
id: display
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 화면, en: Display }
goal:
  ko: 사용자는 언어 · 테마 · 글자 크기 · 촘촘함 · 강조 색을 골라 앱 전체를 자기 눈에 맞춘다.
  en: The user picks the language, theme, text size, density and accent color, and fits the whole app to their eyes.
summary:
  ko: 설정 › 화면에서 언어, 테마, 글자 크기, 촘촘함, 강조 색, 하이라이트 처음 색을 고릅니다. 새로 설치한 앱은 언어를 고르기 전까지 시스템 언어를 따르고, 연구 파일에 쓰는 글은 언어와 상관없이 한국어입니다.
  en: In Settings › Display the user picks the language, theme, text size, density, accent color and first highlight color. A new install follows the system language until they pick a language, and text written into research files is Korean whatever the language.
code: [apps/web/src/SettingsPage.tsx, apps/web/src/ui.ts, apps/server/src/registryConfig.ts, apps/web/src/api/settings.ts]
---
<!-- ko -->
- 화면에서 언어, 테마, 글자 크기, 촘촘함, 강조 색, 하이라이트 처음 색을 고릅니다. 강조 색은 상태 색(진행 파랑 · 멈춤 주황 · 폐기 회색 · 해결 청록)과 겹치지 않는 것만 고를 수 있습니다.
- 언어는 한국어 · English · 시스템 따름(브라우저 언어)이고, 바꾸면 화면을 다시 엽니다.
  - 새로 설치한 앱(새 설치 표식 `firstRun`이 있는 컴퓨터)은 언어를 고르기 전까지 시스템 따름으로 시작합니다(서버 `registryConfig.ts`의 `withLanguage`).
  - 그 전부터 쓰던 설치는 그대로입니다. 언어를 적지 않았으면 프로젝트가 있을 때 한국어, 없을 때 시스템 따름입니다.
  - 일지 머리 · `STATUS.md` · 코멘트 파일처럼 연구 파일에 쓰는 글은 언어와 상관없이 한국어입니다.
- 테마의 시스템 따름은 컴퓨터의 라이트 · 다크를 따르고, 테마는 여기에서만 바꿉니다.
- 부품의 모양은 [부품 모양](#/about/settings/part-look)에서 고릅니다.
### 목적
- 언어와 눈의 편함은 사람마다 다르고, 공개 배포에서는 한국어를 모르는 사람도 앱을 받습니다.
### 의도
- 앱 전체의 언어와 보기를 한 화면에서 고르고, 연구 파일에 쓰는 글은 언어와 상관없이 같게 둡니다.
### 종결 조건
- 사용자는 화면 설정을 실제 연구에 쓴다.
- 사용자가 언어를 바꾸면 앱 전체가 그 언어로 다시 열린다.
- 새로 설치한 사용자는 자기 컴퓨터 언어의 화면으로 시작한다.
### 범위 밖
- 연구 파일에 쓰는 글의 언어는 바꾸지 않습니다. 늘 한국어입니다.
### 중단 조건
- 사용자가 화면 값을 시스템 설정에만 맡기는 편이 낫다고 판단할 때.
### 지킬 것
- 강조 색은 상태 색과 겹치지 않습니다.
- 연구 파일에 쓰는 글은 언어와 상관없이 한국어입니다.
- 새 설치의 시스템 따름 시작은 그 전부터 쓰던 설치를 바꾸지 않습니다.
- 테마는 여기에서만 바꿉니다.
### 결정
- **새로 설치한 앱은 시스템 언어를 따라 시작한다. 전부터 쓰던 설치는 그대로다.** (2026-12-12)
  - 까닭: 공개 배포를 받는 사람이 자기 컴퓨터 언어로 바로 읽는다. 2026-12-02의 「영어로 시작」을 바꾼다.
  - 다시 볼 때: 한국어 · English 밖의 화면 언어가 생길 때.
  - 출처: 사용자 결정(12/12 「시스템 언어 따르기」)

<!-- en -->
- In Display the user picks the language, theme, text size, density, accent color and first highlight color. Only accent colors that do not clash with the status colors (in progress blue, paused orange, dropped gray, solved teal) can be chosen.
- The language is 한국어, English or Follow system (the browser language), and changing it reopens the screen.
  - A new install (a computer with the new-install mark `firstRun`) starts in Follow system until the user picks a language (`withLanguage` in the server's `registryConfig.ts`).
  - Installs in use before that stay as they were. Without a language set, it is Korean when there are projects and Follow system when there are none.
  - Text written into research files, such as journal headings, `STATUS.md` and comment files, is Korean whatever the language.
- Follow system for the theme follows the computer's light or dark mode, and the theme changes only here.
- The look of parts is picked in [Component look](#/about/settings/part-look).
### Purpose
- Language and eye comfort differ from person to person, and a public release reaches people who do not read Korean.
### Intent
- Pick the whole app's language and look on one screen, and keep text written into research files the same whatever the language.
### Done when
- The user actually uses the Display settings in their research.
- When the user changes the language, the whole app reopens in that language.
- A person who installs the app new starts with a screen in their computer's language.
### Out of scope
- The language of text written into research files does not change. It is always Korean.
### Stop when
- The user decides it is better to leave the display values to the system settings only.
### Keep
- The accent color does not clash with the status colors.
- Text written into research files is Korean whatever the language.
- Starting new installs in Follow system does not change installs in use before.
- The theme changes only here.
### Decisions
- **A new install starts by following the system language; installs in use before stay as they were.** (2026-12-12)
  - Why: people who get the public release read the app in their computer's language right away. This replaces "starts in English" from 2026-12-02.
  - Revisit when: a display language other than Korean and English is added.
  - Source: user decision (12/12)
