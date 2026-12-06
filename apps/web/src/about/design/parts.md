---
id: parts
kind: reference
title: { ko: 부품 견본, en: Component samples }
summary:
  ko: 여러 화면이 같이 쓰는 컴포넌트의 실제 모양입니다. 화면이 쓰는 컴포넌트를 그대로 그리므로, 컴포넌트를 고치면 견본도 바뀝니다.
  en: How the components shared by several screens really look. These are the same components the screens use, so changing a component changes the sample too.
figure: PartsFigure
code: [apps/web/src/partsFigure.tsx, apps/web/src/partsStates.tsx, apps/web/src/parts/**]
---
<!-- ko -->
- **새 화면은 이 컴포넌트로 만듭니다.** 맞는 것이 없으면 `apps/web/src/parts/`에 컴포넌트를 더하고 견본에 줄을 더합니다.
- **화면마다 다른 것은 자리뿐입니다.** 여백과 폭은 `className`으로 주고, 색 · 글자 크기 · 높이는 컴포넌트가 정합니다.
- **모양 변형은 속성으로 고릅니다 (12/5).** 글자 버튼은 `sm` · `muted` · `strong` · `inherit`, 버튼은 `sm` · `lg` · `on` · `primary` · `ghost` · `danger`, 아이콘 버튼은 `sm` · `muted` · `on`, 고르기 상자는 `mini` · `quiet` · `lg`, 세그먼트는 `small` · `full`, 태그는 `label` · `line` · `dim` · `strong` · `mid` · `plain` · `danger`, 빈 상태는 `center`입니다. 화면 CSS가 부품의 모양을 다시 적으면 `parts.test.ts`가 실패하고, 꼭 필요한 곳은 그 규칙에 `부품 예외: 이유`를 적습니다.
- **사용자는 설정 › 화면 › 부품 모양에서 모서리 · 버튼 높이 · 켜짐 표시 · 글자 버튼 굵기 · 밑줄을 고릅니다 (12/5).** 부품 CSS는 이 값을 `styles/parts/look.css`의 `data-part-*` · `data-link-*` 표시로 받으므로, 새 부품도 모서리는 `--r-*`, 높이는 `--input-h-*`로 적습니다.
- **상태별 모양도 견본에 있습니다 (12/5).** 가리킬 때 · 누를 때 · 초점 · 못 누름을 밝게 · 어둡게 두 판에 멈춰 보입니다. 견본은 앱의 CSS에서 `:hover` 같은 상태 규칙을 읽어 클래스로 바꾼 사본을 쓰므로, 규칙을 고치면 견본도 바뀝니다. 버튼 부품은 자기 초점 모양이 없어 브라우저 기본 초점선이 보입니다.
- **목록 화면은 목록 페이지 부품으로 짭니다 (12/5).** 지식 · 논문 · 그림 목록과 프로젝트 작업물이 같이 씁니다. `PageHead`(맨 위 가운데 찾기 칸, 그 아래 머리줄: 왼쪽 무엇 · 수, 가운데 표 · 카드, 오른쪽 정렬 · 열 고르기, 이름 붙은 작은 고르기 상자는 `HeadPick`), `FindBox`(42px 찾기 칸과 바로 가는 키 「/」), `ListTable`(위에 붙은 머리줄, 머리를 누르면 정렬, 경계를 끌면 폭, 줄 하나의 가리킴 · 고름 · 초점 모양), `AddRow`(표 맨 위 점선 줄과 카드 격자 맨 앞 점선 카드가 한 모양, 파일을 놓는 곳도 됨), `CardGrid`(카드 폭은 격자의 값 하나)입니다. 정렬은 한 규칙입니다: 표는 머리를 누르고, 카드는 머리줄 오른쪽 「정렬」 상자 하나로 고릅니다. 프로젝트 기록 목록은 카드가 이어지는 한 줄 목록이라 이 부품을 쓰지 않습니다.
- **첫 화면은 위젯 격자 `WidgetGrid`로 만듭니다 (12/5).** 화면은 위젯 정의(이름 · 기본 크기 · 최소 크기 · 기본 자리 · 고를 것 · 그리는 함수)만 주고, 가로 4칸 · 줄 96px · 간격 16px 격자, 좁은 화면 접기, 배치 고치기(옮기기 · 크기 · 제거 · 「+ 위젯」 · 키보드)와 저장할 배치는 부품이 맡습니다. 계산은 `@rw/core`의 `home-layout.ts`, 모양은 `styles/parts/widget-grid.css`입니다. 프로젝트 첫 화면과 지식 · 논문 · 그림 라이브러리 첫 화면(12/6)이 씁니다. 찾기 칸처럼 위젯 밖으로 결과 판이 떠 나오는 위젯은 정의에 `spill`을 주어 자르지 않습니다.

<!-- en -->
- **New screens are built from these components.** When none fits, add a component to `apps/web/src/parts/` and a row to the samples.
- **Only placement differs per screen.** Margins and widths go through `className`; color, text size and height are set by the component.
- **Look variants are props (12/5).** The text button has `sm` · `muted` · `strong` · `inherit`; the button has `sm` · `lg` · `on` · `primary` · `ghost` · `danger`; the icon button has `sm` · `muted` · `on`; the select has `mini` · `quiet` · `lg`; the segmented control has `small` · `full`; the tag has `label` · `line` · `dim` · `strong` · `mid` · `plain` · `danger`; the empty state has `center`. When screen CSS restates a component's look, `parts.test.ts` fails; where it must, the rule carries `부품 예외: <reason>`.
- **Users pick corners, button height, on state, and text button weight and underline in Settings › Display › Component look (12/5).** Component CSS receives these through the `data-part-*` · `data-link-*` marks in `styles/parts/look.css`, so new components take corners from `--r-*` and heights from `--input-h-*`.
- **Looks by state are in the samples too (12/5).** Hover, pressed, focus and disabled are frozen in a light and a dark panel. The sample reads state rules such as `:hover` from the app's CSS and copies them as classes, so changing a rule changes the sample. Buttons have no focus look of their own, so the browser's default focus ring shows.
- **List screens are built from the list page parts (12/5).** The Knowledge, Papers and Figures lists and project Outputs share them. `PageHead` (a search box at top center, then the header row: what and how many on the left, table or cards in the middle, sort and column picking on the right; the small labeled select is `HeadPick`), `FindBox` (the 42px search box with the / shortcut), `ListTable` (a sticky header, header click sorts, edge drag resizes, one hover, selected and focus look per row), `AddRow` (the dashed row on top of a table and the dashed card first in a grid share one look, and can take dropped files) and `CardGrid` (the card width is one value of the grid). Sorting has one rule: tables sort by header click, cards by the one Sort box at the right of the header row. The project records list is a single column of cards, so it does not use these parts.
- **Home screens are built with the widget grid `WidgetGrid` (12/5).** A screen gives only widget definitions (name, default size, minimum size, default place, options and a render function); the component handles the 4-column, 96px-row, 16px-gap grid, folding on narrow screens, Edit layout (move, resize, remove, "+ Widget", keyboard) and the layout to save. The math is in `home-layout.ts` of `@rw/core`, the look in `styles/parts/widget-grid.css`. The project home and the Knowledge, Papers and Figures library homes (12/6) use it. A widget whose result panel floats out of it, like a search box, sets `spill` in its definition so the panel is not cut off.
