# 디자인 시스템 점검 (2026-11-29)

읽기 전용 점검이다. 코드는 고치지 않았고, 이 문서의 ③은 다음 작업(틀 원칙을 앱 전체에 반영)이 할 일 목록으로 쓴다.

- **기준:** `docs/design-system.md` 1–8절, 틀 원칙(2026-11-28, 레일 · 사이드바 · 머리줄 · 둘째 줄 · 기록 카드. 비공개 문서라 「틀 원칙 N절」로만 가리킨다), 정한 규칙 다섯(넷 이상은 고르기 상자 · 기록 종류 줄은 예외 / 알림 종은 「답할 것」 · 「소식」 둘 / 주황은 내 차례 · 멈춤, 노랑은 주의 / 지식 지도 점 색은 분야 / 전 · 후 그림 이름은 「전」 · 「후」).
- **본 것:** main(`f7fcfde8`)의 `apps/web/src` 스타일 파일 94개(규칙 약 4,600개)와 화면 코드, `pnpm shots` 그림 158장(1200×735 라이트 144 · 다크 2 · 폰 폭 12).
- **확인 칸의 뜻:** 「그림」은 shots 그림을 직접 보고 확인한 것, 「코드」는 코드로만 본 것, 「그림+코드」는 둘 다.
- 크기는 CSS px로 적었다(그림은 2배라 반으로 줄였다). 「약」이 붙은 값은 그림에서 잰 것이다.

## 요약

| 무엇 | 수 |
| --- | --- |
| 토큰 (`tokens.css` `:root`) | 159개. 쓰이지 않는 것 0개(26개는 이름을 이어 붙여 쓴다) |
| 스타일 파일에 직접 박힌 색 · 글자 크기 px · 숫자 굵기 · 4px 넘는 모서리 | 0곳. `디자인 예외:` 주석도 0곳 |
| 토큰이 아닌 간격 값 (`check-design.mjs` 경고) | 126곳 (5px 30 · 7px 27 · 14px 16 · 18px 12 · 9px 7 · 20px 7 …) |
| 토큰 없이 직접 쓰는 값 | 그림자 25가지 28곳, 줄 높이 19가지, 불투명도 17가지, `color-mix` 34곳(섞는 비율 25가지), 폭 · 높이 px 59가지 |
| 같은 일을 하는 부품의 사본 | 태그 36개 클래스, 색 점 17개 클래스, 사이드바 절 이름 12개 클래스, 고르기 상자 5모양, 입력란 초점 6모양 |
| ③ 원칙 위반 | **69건**: 묻지 않고 고칠 수 있는 것 44건(큼 2 · 중간 10 · 작음 32), 물어야 하는 것 25건 |
| ④ 문서의 빈 곳 · 어긋난 곳 | 17건 |

**값은 잘 지켜지고 있다.** 색 · 글자 크기 · 굵기 · 모서리는 검사가 막아 직접 박힌 값이 없다. 어긋난 곳은 검사가 보지 못하는 세 군데에 모여 있다.

1. **브라우저 기본 모양이 새는 곳.** 체크 상자 15곳과 입력란 초점이 기본 파랑으로 나오고, `<a class="a">` 56곳이 늘 밑줄이다. 전역 규칙 몇 줄이 빠져서다.
2. **11/28 틀이 닿지 않은 화면.** 소개 · 논문 · 그림 · 네트워킹 · 개념노트의 사이드바는 머리줄 · 절 이름 · 칸 고르기가 옛 모양이고, 연 논문의 기록 카드도 옛 모양이다.
3. **화면마다 다시 만든 부품.** 태그 · 점 · 절 이름 · 고르기 상자를 화면 파일이 따로 선언해 모양이 조금씩 다르다. 주황은 일곱 모양으로 쓰인다.

### 가장 큰 것 다섯

1. 옆 패널의 에이전트 대화 탭 헤더가 한 글자씩 세로로 끊겨 대화 본문이 보이지 않는다 (V20, 큼).
2. 연 논문의 「정리」 칸이 머리줄 대신 고르기 줄을 쓰고, 카드가 11/28 기록 카드가 아닌 옛 모양이다 (V11 · Q14, 큼).
3. 프로젝트 › 기록의 넓은 화면이 필터 층 셋(차례 세그먼트 · 종류 줄 · 대상 목록)과 상태별 묶음을 쓴다. 오른쪽 기록 칸은 목록 하나에 필터 버튼 하나다 (Q1, 큼. 과거 결정과 부딪혀 물어야 한다).
4. 체크 상자와 입력란 초점이 브라우저 기본 파랑이다. 화면 20곳 넘게 걸리지만 `base.css` 두 줄로 고친다 (V1 · V2).
5. 소개의 사이드바 15줄 가운데 13줄에 옅은 주황 알약이 붙고, 주황 바탕 알약 · 카드를 화면 파일이 새로 선언했다 (Q6, 큼).

### 고칠 차례 추천

효과가 크고 작은 것부터, 한 PR에 묶을 수 있는 것끼리 적었다. 괄호는 ③의 번호다.

| 차례 | 묶음 | 든 것 | 까닭 |
| --- | --- | --- | --- |
| 1 | 전역 기본값 (`base.css` 몇 줄) | V1 체크 상자 색 · V2 입력란 초점 · V6 링크 밑줄 · V7 `.btn.small` · V3 `--select-bg` · V8 맨 `<h1>` | 줄 수는 적고 화면 수십 곳이 함께 바뀐다. 그림 전후를 넓게 본다 |
| 2 | 색의 뜻 바로잡기 | V4 「입장 바꿈」 노랑 · V5 확인 체크 무채색 · V27 주황 수 · 점 사본 | 한 줄씩. 주황 · 노랑 규칙(11/27)에 답이 있다 |
| 3 | 사이드바 틀 | V9 · V10 소개, V13 · V14 논문 · 그림, V15 절 이름, V16 · V17 개념노트, V18 왼쪽 레일 기호 | 틀 원칙 3 · 4 · 6 · 8절. 같은 부품(`SideTabs` · `.side-label` · `.rs-head.rs-name`)으로 옮기는 일이라 한 PR |
| 4 | 좁은 폭 · 겹침 | V20 옆 패널 대화 헤더 · V21 배지 겹침 · V22 폰 · V23 탭 태그 | 화면이 깨져 보이는 것. 3과 따로 올릴 수 있다 |
| 5 | 연 논문의 기록 카드 | V11 (Q14를 먼저 묻는다) | 가장 큰 작업. 카드 틀은 정해져 있고, 칸을 어디에 둘지만 묻는다 |
| 6 | 선택지 수 | V26 설정 › LaTeX (Q4와 함께) | 예외 범위를 물은 뒤 한 번에 |
| 7 | 부품 정리 | V28 분야 태그 · V37 죽은 스타일 · V38 겹친 정의 · ②의 R1 · R3 · R4 | 화면은 거의 그대로, 사본을 줄인다. 죽은 스타일 · 겹친 정의를 지운 것은 그림 전후가 같아야 한다 |
| 8 | 문서 | ④ 전부 | 1–7과 같은 PR에서 해당 줄을 고친다 |

물어야 하는 25건은 「지금 / 바꾼 뒤」 시안과 함께 한 번에 묻는다. Q1 · Q2 · Q6 · Q10 · Q13은 시안이 있어야 정할 수 있다.

---

## ① 토큰 · 부품 표

### 검사가 이미 막는 것과 사람이 봐야 하는 것

| `check-design.mjs`가 막는 것 | 검사가 보지 않는 것 (이 점검에서 찾은 곳) |
| --- | --- |
| 스타일 파일의 색 글자(#, rgb), 글자 크기 px, 숫자 굵기, 4px 넘는 모서리, 10 이상 `z-index`, 4·8·12·16·24·32px 간격 | 브라우저 기본 모양(체크 상자 · 초점 · `<a>` 밑줄) |
| 화면 코드의 색 글자 `'#…'` | 화면 코드의 인라인 px(`paddingLeft: 18`, `width: 170`, `fontSize: '12px'`) |
| 다크 값 두 곳의 짝 | 규칙이 없는 클래스(`.btn.small`), 쓰이지 않는 클래스 |
| 버튼 말 · 옛 용어 · 기호(✕ ↻ ● ★) | 색 토큰을 뜻 밖에 쓰기(`--select-bg` 말풍선, `--s-solved` 「켜짐」), `color-mix`로 만든 옅은 색 |
| 아이콘 사전(그림마다 뜻과 쓰임) | 세그먼트의 칸 수, 한 화면의 주 버튼 수, 사이드바 구조 |
| 간격 경고(실패 아님) | 폭 · 높이 px, 그림자 · 줄 높이 · 불투명도의 직접 값, `phone.css` 밖의 600px 규칙 |

### 색 토큰과 쓰임

쓰임은 스타일 파일의 `var(--…)` 횟수 + 화면 코드의 횟수다.

| 역할 | 토큰 (쓰임) | 본 것 |
| --- | --- | --- |
| 바탕 | `--bg` 196 · `--bg-hover` 144 · `--bg-sunken` 83 · `--bg-side` 37 · `--card-bg` 15 | |
| 선 | `--line` 361 · `--line-strong` 201 | 선이 가장 많이 쓰이는 값이다(②의 R16) |
| 글자 | `--text-3` 430 · `--text-2` 363 · `--text` 323 | 옅은 글자가 본문 글자보다 많다 |
| 강조 | `--primary` 23 · `--on-primary` 7 | 주 버튼 · 스위치 · 초점 패널 막대 · 보내기 · 선택 고리. `map.css:42` · `base.css:192`는 섞어 쓴다 |
| 상태 | `--s-blocked` 54 · `--s-progress` 23 · `--s-solved` 17 · `--s-stopped` 4 | 주황이 다른 상태 색을 합친 것보다 많다. 파일 20개에서 쓴다 |
| 주의 | `--s-caution` 12 · `--s-caution-dot` 6 | 11/27에 더한 뒤 9개 파일로 옮겨졌다 |
| 위험 | `--danger` 37 · `--danger-bg` 4 | 오류 · 삭제 밖의 쓰임은 `.ac-del`(−n 글자) 하나 |
| 표시 | `--focus-line` 25 · `--focus` 9 · `--hl-bg` 8 · `--select-bg` 4 · `--mark-bg` 1 · `--link` 10 | `--select-bg`가 PDF 글자 선택 밖 두 곳에 쓰인다(V3) |
| 하이라이트 | `--paint-green` 3 · `--paint-pink` 3 + `--paint-${색}`로 15곳 | 초록 · 분홍은 수정 검토의 넣은 글 · 뺀 글에도 쓴다(문서에 적힘) |
| 에이전트 | `--ag-cc` 2 · `--ag-cx` 3 · `--ag-gm` 2, 바탕 5, 로고 4 | |
| 프로젝트 · 분야 · 카드 | `--proj-1…5` 7, `--field-*` 12개(`KnowledgeGraph.tsx:51`에서 이름으로), `--tc-*` 11 · `--tc-mix` 3 | 분야 색은 지도 밖에서 쓰이지 않는다(예외 범위 안) |
| 편집기 | `--code-*` 20 · `--math-*` 10(화면 코드에서만) · `--editor-font` 18 · `--editor-size` 6 · `--editor-lh` 5 | `--editor-*` 셋은 문서 2절에 없다(④ D8) |
| 기타 | `--paper` 14 · `--shadow` 36 · `--shadow-sm` 5 · `--scrim` 3 · `--on-color` 4 · `--banner-*` 5 · `--record-menu-ink` 3 · `--qr-*` 2 | |

### 글자 · 간격 · 모서리 토큰과 쓰임

| 토큰 | 쓰임 | 본 것 |
| --- | --- | --- |
| `--fs-2xs` 10.5 | 90 | |
| `--fs-xs` 11.5 | 510 | **가장 많이 쓰는 크기.** 전체 글자 크기 선언 1,103곳의 45% |
| `--fs-sm` 12.5 | 392 | |
| `--fs-md` 13.5 (본문 기본) | 69 | `body`가 기본으로 주므로 선언은 적다. 그래도 화면 글의 절반 가까이가 본문보다 두 단계 작다 |
| `--fs-lg` 16 · `--fs-xl` 21 | 34 · 12 | |
| `--fw-strong` 600 | 208 | 굵기 선언 371곳의 56%. 「선택 · 태그 · 주 버튼」용 굵기가 이름 굵기 `--fw-medium`(69)의 세 배 |
| `--fw-normal` · `--fw-medium` · `--fw-title` | 50 · 69 · 42 | |
| `--sp-1…6` | 629 · 893 · 465 · 226 · 67 · 46 | 합 2,326. `--sp-5` · `--sp-6`은 드물다 |
| `--r-xs` · `--r-sm` · `--r-md` · `--r-lg` · `--r-pill` | 45 · 145 · 89 · 60 · 53 | |
| `--input-h` · `-lg` · `-sm` · `-xl` | 34 · 15 · 4 · 1 | |
| `--z-*` 8개 | 25 | 부품 안 1–7은 24곳 |
| 표 · 카드 폭(`--pl-col-*` · `--kl-col-*` · `--kc-*` · `--lib-*` · `--card-picker-*` 등 43개) | 한두 곳씩 | 화면 하나의 치수를 토큰 파일에 둔 것이 토큰의 4분의 1이다 |

### 토큰 없이 직접 쓰는 값

검사가 막지 않아 화면 파일에 그대로 있는 값이다.

| 무엇 | 값과 횟수 | 본 것 |
| --- | --- | --- |
| 간격 (작은 맞춤 값, 문서가 허용) | 2px 188 · 6px 142 · 10px 59 · 3px 54 · 1px 35 | 6px(142곳)는 `--sp-1`과 `--sp-2` 사이의 사실상 일곱째 단계다 |
| 간격 (경고) | 5px 30 · 7px 27 · 14px 16 · 18px 12 · 9px 7 · 20px 7 · 28px 5 · 22px 3 · 11px 2 … 126곳 | 5 · 6 · 7px가 한 자리에서 섞인다(예: 줄 여백 `5px var(--sp-2)` · `7px var(--sp-2)`) |
| 모서리 | 50% 42 · 0 17 · 2px 11 · 3px 8 | 허용 범위 |
| 그림자 | 토큰 39곳, 직접 25가지 28곳 | 직접 값은 대부분 고리 · 안쪽 선(`0 0 0 2px var(--bg), 0 0 0 3.5px var(--text)` 3곳, `inset 3px 0 0 …` 3곳) |
| 줄 높이 | 19가지 91곳: 1 · 1.3 · 1.35 · 1.4 · 1.45 · 1.5 · 1.55 · 1.6 · 1.65 · 1.7 · 1.8, px 다섯 가지 | 0.05 차이 값이 여섯 쌍 |
| 불투명도 | 17가지 81곳: .25 · .3 · .35 · .4 · .45 · .5 · .55 · .6 · .7 · .8 · .85 · .88 | 흐림 단계가 정해져 있지 않다 |
| `color-mix` | 34곳, 비율 25가지. 주황 8 · 14 · 22 · 24 · 55%, 청록 7 · 14%, 파랑 6 · 14%, 노랑 10 · 14%, 강조 6 · 10% | 옅은 색 바탕의 단계가 토큰에 없어 화면마다 섞는다 |
| 폭 · 높이 px | 높이만 59가지. 폭과 합쳐 14px 52 · 16px 52 · 12px 33 · 22px 33 · 18px 27 · 13px 25 · 8px 24 · 28px 21 | 아이콘 12 · 13 · 14 · 15 · 16 · 18px, 점 6 · 7 · 8 · 9 · 11px이 섞인다 |
| 글자 크기 em | 13곳 | 글 본문(마크다운 · 편집기) 안이라 문서의 예외 |
| 화면 코드의 px | `AppUpdate.tsx:314` · `322`(`paddingLeft: 18`), `MapPage.tsx:174` · `195`(`width: 170` · `150`), `Editor.tsx:118`(`fontSize: '12px'`), `TerminalPane.tsx:65`(`fontSize: 12`) | 인라인 `style` 62곳 가운데 나머지는 좌표 · 토큰 |
| 고정폭 글꼴 | `"SF Mono", Menlo, …`를 직접 쓴 곳 4곳(`base.css:19` · `agent-chats.css:115` · `block.css:25` · `dialogs.css:36`) | `--editor-font`와 따로 |

### 부품과 쓰임

화면 코드의 `className`에서 센 수다.

| 부품 | 클래스 | 쓰임 | 정의 | 본 것 |
| --- | --- | --- | --- | --- |
| 버튼 | `.btn` | 308 (기본 139 · `.sm` 93 · `.primary` 83 · `.ghost` 9 · `.danger` 3 · `.btn-icon` 3 · `.small` 5, 겹쳐 셈) | `base.css:113` · `parts/button.css` | `.small`은 규칙이 없다(V7). `.ghost`는 문서 표에 없다 |
| 텍스트 버튼 | `.a` | 202 | `base.css:22` | `<a>`로 쓰면 늘 밑줄(V6) |
| 아이콘 버튼 | `.icon-btn` | 160 (28px 약 100 · `.sm` 57) | `note-screen.css` · `parts/button.css` | 노트 툴바만 32px에 테두리(`note-screen.css:34`), `about-fix.css:15` · `memo.css:85`는 크기를 따로 정함 |
| 세그먼트 | `.segmented` | 66 (`.small` 51 · 기본 15, 그 가운데 `.full` 3) | `base.css:48` · `parts/side-tabs.css:4` | 넷 이상인 곳은 V26 · Q4 |
| 고르기 상자 | `select` | 28 (`.rs-select` 12 · `.mini-select` 10 · `.tex-pick` 1 · `.ex-select` 1 · `.rp-select` 1(폰에서만) · 클래스 없음 3) | `parts/select.css` + 화면 파일 | 다섯 모양(Q5) |
| 토글 | `.switch` | 4 | `parts/switch.css` | 켬 · 끔에 체크 상자 · 버튼도 쓴다(Q9) |
| 태그 | `.tag` | 72 | `base.css:154` | 그 밖에 35개 클래스(②의 R1) |
| 배지 · 점 | `.rail-count` 34 · `.turn-dot` 45 · `.g`(`StatusDot`) | | `styles/rail-count.css` · `parts/turn.css` · `base.css:90` | 사본 4개(V27) |
| 빈 상태 | `.empty` 84 · `.empty.center` 20 | | `parts/empty.css` | 화면 파일의 `…-empty` 22개는 여백만 정한다(문서대로). 값은 아홉 가지 |
| 카드 | `.card` 3 · `.card-link` 6 · `.add-card` 7 | | `parts/card.css` | 카드 대부분은 화면마다의 클래스(`.kc` · `.pcard` · `.record-row` · `.tk` · `.ac-card`) |
| 메뉴 | `.menu` 17 | | `parts/menu.css` | |
| 입력란 | `.field` 58 · `.rs-select` · `.td-in` · `.kh-input` · `.cn-search` · `.rp-find` · `.fv-find` … | | 화면 파일마다 | 초점 모양 여섯(V2) |
| 툴바 | `.pane-head` 20 · `.bar3` 9 · `.lib-head` 3 | | `base.css` · `parts/toolbar.css` | |
| 배너 | `.banner` 51 | | `block.css:36` | |
| 사이드바 머리줄 | `SideTabs`(`.side-tabbar.side-head`) | 5곳: 프로젝트 · 지식 · 논문 · 설정 · 에이전트 세부 | `frame.css:18` | 그림 · 네트워킹 · 소개 · 에이전트 목록은 안 쓴다(V9 · V14 · Q2 · Q13) |
| 큰 제목 | `.h-title` | 11 | `base.css:125` | 저장소 화면은 맨 `<h1>`(V8) |

---

## ② 반복 · 남용

### R1. 태그가 36개 클래스다

「둥근 작은 이름」 한 부품이 화면마다 다시 선언돼 있다. 글자 크기 둘(`--fs-2xs` · `--fs-xs`), 모서리 넷(`--r-pill` · `--r-xs` · `--r-sm` · 3px), 여백 일곱(`0 5px` · `0 6px` · `0 7px` · `0 var(--sp-1)` · `0 var(--sp-2)` · `1px 9px` · `1px var(--sp-2)`), 겉모양 넷(채움 · 실선 · 점선 · 색 채움)이 섞인다.

| 모양 | 클래스 (정의, 쓰임) |
| --- | --- |
| 채움 네모 (`--bg-sunken`, `--r-xs`) | `.tag`(`base.css:154`, 72) · `.ph-chip`(`phone.css:88`, 3) · `.tk-chip`(`work-tab.css:68`, `--r-sm`, 1) · `.cmd-chip`(`dialogs.css:36`, 2) |
| 채움 알약 (`--bg-sunken`, `--r-pill`) | `.pc-field`(`home.css:84`, 5) · `.lib-status`(`library.css:4`, 2) · `.cmt-state`(`pdf.css:69`, 1) · `.about-pending`(`about.css:206`, 1) · `.fbp-state`(`feedback.css:58`, 3) · `.kn-st`(`library.css:42`, **0**) |
| 실선 알약 | `.chip`(`block.css:12`, 4) · `.pill`(`block.css:17`, 7) · `.dep-chip`(`block.css:52`, 10) · `.kc-chip`(`cards.css:33`) · `.memo-chip`(`memo.css:14`, 5) · `.nk-tag`(`note-kinds.css:6`, 4) · `.src-tag`(`dialogs.css:37`, 1) · `.repo-mark`(`register.css:23`, 2) · `.ov-loose`(`overview.css:135`, 1) · `.lh-row-from`(`library-home.css:38`, 1) · `.about-wait`(`about.css:148`, 1) · `.td-auto`(`topic-dialog.css:49`, 1) · `.room-chip`(`central-room.css:9`) · `.verdict-chip`(`central-room.css:31`, 3) · `.cb-stall`(`central.css:34`, 노랑, 1) |
| 실선 네모 | `.kc-kind`(`cards.css:34`, 3px) · `.fg-kind`(`figures.css:19`, 3) |
| 점선 알약 | `.cn-state`(`concepts.css:14`, 2) · `.lib-empty`(`library.css:6`, 2) · `.kc-chip.loose`(`cards.css:76`) · `.st-tag.plan`(`study.css:22`) · `.cn-mark`(`concepts.css:8`, **0**) |
| 색 채움 | `.kind-chip`(`block.css:48`, 6) · `.ag-chip`(`agent-pick.css:2`) · `.about-unsure` · `.about-nav-flag`(`about.css:29` · `69`, 옅은 주황) |

그림에서 본 결과: 주제 태그가 세 모양(노트 카드는 실선 알약, 노트 정보 칸은 채움 네모, 판단 카드는 채움), 분야 태그가 두 모양(V28), 한 화면에 태그 네 변형(shots의 `study.png`).

### R2. 주황이 일곱 모양이다

문서 2절은 사용자 차례를 「주황 하나의 모양(수 · 점)」으로 정했다. 실제로는 다음이 함께 쓰인다.

| 모양 | 어디 |
| --- | --- |
| 수 알약 | `.rail-count`(34곳) + 사본 `.ph-n`(`phone.css:72`) |
| 점 | `.turn-dot`(45곳) + 사본 `.rt-dot`(`research.css:18`) · `.rail-update-dot`(`base.css:65`) · `.am-dot`(11px, 문서의 예외) · `.cb-mark.user` |
| 주황 글자 | 「내 차례」(`records-sidebar.css:9` · `112`), 「결정 n · 멈춤 n」(`central.css:4`), `.ph-turn-n`(`phone.css:118`), 지난 마감(`overview.css:109`), 「입장 바꿈」(`central-room.css:33`), `.setup-left`(`settings.css:30`), `.kh-turn`, `.tk-*` 여섯 곳 |
| 주황 테두리 | 내 차례 기록 카드(`records-sidebar.css:111`), 소개 흐름 그림(`about.css:171`) |
| 옅은 주황 알약 | `.fbp-state.turn`(`feedback.css:86`), `.about-unsure` · `.about-nav-flag`(`about.css:29` · `69`), `.rail-count.pale`(`rail-count.css:16`) |
| 옅은 주황 바탕 | 소개 이력 카드 `.about-hist-row.todo`(`about.css:221`), 내 차례 하이라이트 `.record-highlight.turn`(`records.css:19`) |
| 주황 막대 · 고리 | `.fbp-ask`(`rail-count.css:8`), `.rt-row.you`(`research.css:9`), 흐름 차트 `.pb-c-turn`(`problems.css:183`) |

그림에서 본 결과: 한 화면에 주황이 가장 많은 곳은 소개(레일 배지 넷 + 종 + 사이드바 알약 13 + 절 제목 알약 + 이력 카드 바탕, 아래 그림)와 폰 내 차례(묶음 머리 점 셋 + 탭 배지 + 종)다. 내 차례 기록 카드 하나에 점 · 「내 차례」 글 · 주황 테두리 · 검은 답하기 버튼이 겹친다(Q18).

![소개: 사이드바 줄마다 주황 알약, 오른쪽 사이드바 맨 위 고르기 줄, 가운데 툴바의 시계](2026-11-29-design-system-audit/about-orange-pills.png)

### R3. 색 점이 17개 클래스다

`.g`(`StatusDot`) · `.turn-dot` 밖에 화면 파일이 6–8px 점을 따로 선언한다(15개): `.am-dot` · `.rt-dot` · `.rail-update-dot` · `.rail-new` · `.tb-bell-dot` · `.tb-bell-new` · `.net-new-dot` · `.feat-dot` · `.fv-mod` · `.ac-side-dot` · `.record-working-dot` · `.gallery-rail-dot` · `.rail-account-dot` · `.cb-mark` · `.sync-dot`(쓰이지 않음). 크기가 6 · 7 · 8 · 11px으로 갈린다(`.am-dot` 11px만 문서의 예외). 새 소식의 파란 점만 넷(`.rail-new` 8px, `.tb-bell-new` 7px, `.net-new-dot` 7px, `.tb-bell-dot`)이다.

### R4. 사이드바 절 이름이 12개 클래스이고, 대부분 항목보다 작다

`.side-label`(프로젝트, `frame.css:26`: `--fs-sm` 굵게) 하나만 틀 원칙 6절에 맞는다. 나머지는 `--fs-xs` `--text-3`이다: `.about-nav-head` · `.cn-tree-head` · `.fg-side-head` · `.net-side-h` · `.kh-side-label` · `.mat-grp` · `.rp-kind-h` · `.ac-sub-h` · `.ac-recent-h` · `.side-sec-h` · `.group-label`. `.side-label`은 `note-screen.css:97`에 옛 값으로 한 번 더 정의돼 있다(V38). ③의 V15.

### R5. 고르기 상자가 다섯 모양, 켬 · 끔이 세 부품이다

- `select.mini-select`(`block.css:15`): **점선** 알약 22px. 피드백 툴바 · 논문 툴바 · 알림 종. 같은 화면의 만들기 카드도 점선이라 점선이 두 뜻이 된다(아래 그림, Q5).
- `.rs-select`(`note-screen.css:154`): 실선 네모 28px. 정보 칸 · 설정.
- `.tex-pick`(`latex.css:38`) · `.ex-select`(`note-export.css:64`): 실선 네모, 높이를 여백으로 정함.
- 클래스 없는 `select` 3곳(`ProblemExceptions.tsx:74` · `SyncSettings.tsx:110` · `WorkTasks.tsx:386`).
- 켬 · 끔: `.switch`(기능 · 자동 처리), 체크 상자(자동 허용 · 방장이 초대 · 잠그기), 버튼(폰에서 보기 「끄기」).

![논문 툴바: 검은 채움 알약 넷, 점선 고르기 상자 둘, 세그먼트](2026-11-29-design-system-audit/papers-toolbar.png)

### R6. 입력란 초점이 여섯 모양이고, 나머지는 브라우저 기본 파랑이다

전역 초점 규칙이 없어 화면 파일 23곳이 따로 정한다: 테두리 `--link`(4곳) · `--line-strong`(9곳) · `--text`(2곳) · `--text-3`(3곳), 바깥선 `--link` 35%(3곳), 테두리 `--text` + 3px 고리(2곳). 정하지 않은 입력란은 기본 파랑 테두리가 나온다(V2).

### R7. 점선 테두리 27곳이 네 뜻으로 쓰인다

만들기 · 놓는 곳(`.add-card` · `.rail-proj.add` · `.cip-drop` · `.tk-next-own`), 고르기 상자(`.mini-select` · `.td-pick`), 「아직 아님 · 없음」 태그(`.cn-state` · `.lib-empty` · `.st-tag.plan` · `.record-marker.unsorted`), 그 밖의 상자와 구분선(`.ac-sideq` 곁 질문 · `.net-sug` 등록 추천 · `.record-archive-tidy` · `.pb-chart-row` · `.ae-ctx`).

### R8. 선택 표시가 다섯 모양이다

`.on` → `--bg-hover`(문서의 기준), 세그먼트의 흰 칸 + 그림자, 검은 채움 알약(논문 「찾는 곳」, `PaperFind.tsx:104`), 파란 `--select-bg`(`settings.css:60`), 강조 색을 6% 섞은 바탕(`map.css:42`). 지식 화면 사이드바는 부모 · 자식 두 줄에 선택 바탕이 함께 들어온다(shots의 `knowledge-note.png`, Q19).

### R9. 한 화면에 고르는 줄 · 상자가 겹치는 곳

| 화면 (shots) | 본 것 |
| --- | --- |
| 프로젝트 첫 화면 `project.png` | 세그먼트 넷(작업 필터 · 주제 정렬 · 노트 기간 · 노트 정렬) |
| 홈 `home.png` | 세그먼트 셋이 두 줄에(목록·카드, 성격, 진행 상태) |
| 넓은 기록 `records.png` | 차례 세그먼트 → 종류 줄 → 대상 목록, 세 층(아래 그림) |
| 프로젝트 정보 › 파일 `info-files.png` | 툴바 세 줄(폴더 · 파일 탭 · 파일 헤더)과 글 버튼 넷 |
| 피드백 펼친 항목 `feedback.png` | 상자 세 겹(펼친 칸 > 「지금 처리」 카드 > 대화 카드)에 태그 여섯 가지 |
| 흐름 차트 `problem-chart.png` | 차트 상자 + 미리보기 상자 + 그 안 표 |
| 설정 › 규칙 `about-rules.png` | 세그먼트 둘이 나란히, 둘 다 첫 칸이 「전체」 |

![넓은 기록 화면: 차례 세그먼트, 종류 줄, 대상 목록](2026-11-29-design-system-audit/records-wide-filters.png)

### R10. 창이 두 가족이다

`CardEditDialog`(프로젝트 · 주제 · 사람 수정: 색 막대 · 위치 · ×, 넓은 버튼에 Esc · ⌘↵ 글자, 초점은 진한 테두리 + 고리) 2–3곳과 `.dialog`류(맡기기 · 흐름 · 판정 · 공부: 제목만, 오른쪽 아래 작은 「취소 · 주 버튼」, 초점은 옅은 바깥선) 6곳 넘게. Q10.

### R11. 줄 목록이 네 모양이다

상자 안 표 줄(진술 · 현황), 줄마다 따로 상자(내 차례 질문 줄), 한 상자 안 묶음 줄(맡긴 일 목록), 상자 없는 표(저장소). 기록 › 에이전트 차례 한 화면에 둘이 섞인다(shots의 `records-agent.png`: 줄 높이 약 35px과 40px).

### R12. 설명 글과 화면 이름 반복

- 화면 이름을 본문에서 다시 크게 쓰는 화면: 원고 · 노트들 · 현황 · 변경사항 · 규칙 · 흐름 · 저장소 · 설정 › 계정 · 폰 프로젝트 · 폰 내 차례(Q11), 수정 검토 툴바(V32).
- 제목 아래 설명 문장이 붙는 화면: 현황 · 변경사항 · 규칙 · 저장소 · 프로젝트 정보, 네트워킹 첫 줄, 사람 화면 「새 논문」(세 줄), 설정 › 중앙 메모 · GitHub 로그인 · AI 키 · 에이전트 상세(절마다 두 줄에서 넷 줄).

### R13. 기본 부품의 자리가 문서와 다르다

문서 3절은 「여러 화면이 같이 쓰는 부품은 `styles/parts/`」라고 적는다. 실제로는 `.btn` · `.segmented` · `.tag` · `.a` · `.g`가 `base.css`에, `.chip` · `.pill` · `.mini-select` · `.kind-chip` · `.banner`가 `block.css`에, `.rail-count`가 `styles/rail-count.css`(피드백 · 소개 규칙과 한 파일)에, `.icon-btn`이 `note-screen.css`에 있다. 화면 파일(`block.css`)이 공용 부품을 갖고 있어 「남의 화면 파일은 고치지 않는다」와 부딪힌다.

---

## ③ 원칙 위반 목록

크기: 작음(한두 줄 · 한 파일) · 중간(한 화면이나 부품 하나) · 큼(여러 화면이나 흐름 하나).

### 가. 원칙에 답이 있어 묻지 않고 고칠 수 있는 것 (44건)

**전역 기본값과 색**

| 번호 | 화면 | 파일:줄 | 어느 원칙 | 고칠 방향 | 크기 | 확인 |
| --- | --- | --- | --- | --- | --- | --- |
| V1 | 체크 상자가 있는 화면 15곳(공부, 중앙 · 토론 패널, 설정 › 에이전트 상세, 검토자 고르기, 내보내기, 열 고르기, 등록 창 …) | `styles/base.css:16`(전역 규칙에 `accent-color` 없음). 쓰는 곳 `Study.tsx:137` · `CentralRoom.tsx:127` · `Debate.tsx:139` · `AgentPrefs.tsx:123` · `AgentReview.tsx:88` · `NoteExport.tsx:239` · `KnowledgeList.tsx:254` · `RegisterDialog.tsx:249` · `ConceptNoteSide.tsx:44` · `FeedbackSend.tsx:53` · `ProjectProfileFields.tsx:29` · `dialogs.tsx:86` · `LatexSetupPage.tsx:125` · `network/PersonEditDialog.tsx:91` · `110` | 2절 강조(선택 표시는 `--primary`), 「파랑은 진행 · 새 소식에만」 | `base.css`에 `accent-color: var(--primary)` 한 줄. 화면 파일 네 곳의 따로 선언(`overview.css:149` · `records-sidebar.css:48` · `83` · `topic-screen.css:32`, 값이 `--text`와 `--primary`로 갈림)은 지운다 | 작음 | 그림+코드 (`study.png` · `agent-central.png` · `agent-debate.png`) |
| V2 | 초점 잡힌 입력란: 피드백 그림 크게 보기의 글칸, 설정 › 규칙 수정, 소개 수정, 폰 메모 | 전역 초점 규칙 없음. 따로 정한 곳 23곳(`note-screen.css:157` · `160`, `dialogs.css:12`, `topic-dialog.css:22`, `records-sidebar.css:59`, `concepts.css:4`, `files.css:21`, `register.css:6` …) | 2절 「`--link`는 입력란 초점 테두리에만, 무채색」, 6절 「입력란은 한 모양」 | `base.css`에 `input · textarea · select`의 초점 한 모양(바깥선 없이 테두리 `--link`). 화면 파일의 다른 다섯 모양은 그 규칙으로 모은다 | 중간 | 그림+코드 (`feedback-mockup-decide.png` · `settings-rules-edit.png` · `about-fix.png` · `phone-memo.png`) |
| V3 | 피드백 그림 크게 보기의 내 글 말풍선, 설정 › 시작 준비의 고른 줄 | `styles/feedback.css:207`(`.fbp-mockup-thread li.me`), `styles/settings.css:60`(`.setup-pick-row.on`) | 2절 표시(`--select-bg`는 PDF 글자 선택), 3절 선택 표시(`.on` → `--bg-hover`) | 말풍선은 에이전트 대화의 내 글과 같은 `--bg-sunken`, 고른 줄은 `--bg-hover` | 작음 | 그림+코드 (`feedback-gallery.png`). 시작 준비 줄은 코드 |
| V4 | 토론 · 중앙의 「입장 바꿈」 | `styles/central-room.css:33`(`.verdict-stance`), `CentralRoom.tsx:144` · `Debate.tsx:61` | 정한 규칙(주황은 내 차례 · 멈춤, 다름 · 갈림은 노랑) | `--s-caution`. 같은 화면의 「엇갈림」은 이미 노랑 | 작음 | 그림+코드 (`agent-debate.png`) |
| V5 | 공부의 개념노트 태그 속 확인 체크 | `styles/study.css:23`(`.st-ok`), `Study.tsx:165` | 4절 표시 기호(확인함은 무채색 체크) | `stroke: var(--text-2)` | 작음 | 그림+코드 (`study.png`) |
| V6 | `<a className="a">` 56곳: 설정 › 에이전트 「계정에서 관리 ›」, 설정 › 기능 상세 「소개에서 자세히 보기」 … | `styles/base.css:22`(`.a`에 `text-decoration: none` 없음. 소개만 `about.css:68`이 끈다), 예 `AgentPrefs.tsx:104` · `FeatureSettings.tsx:128` | 3절 텍스트 버튼(가리키면 밑줄) | `.a`에 `text-decoration: none`. `about.css:68`의 따로 선언은 지운다 | 작음 | 그림+코드 (`settings-agents.png` · `settings-feature-detail.png`) |
| V7 | 논문 찾기 결과 · 추천 논문의 「＋ 추가」, 넣기 전 논문의 주 버튼, 기록 「보관으로 옮기기」 | `PaperFind.tsx:132` · `143`, `LibraryHome.tsx:196`, `PaperRead.tsx:54`, `RecordArchive.tsx:46`(`btn small`: 규칙이 없다) | 3절 parts(작은 버튼은 `.btn.sm`) | `sm`으로. 추천 논문 줄은 6절대로 아이콘 ＋로 바꿀 수 있다 | 작음 | 코드 |
| V8 | 저장소 화면 큰 제목이 다른 화면보다 크다(약 27px) | `ReposPage.tsx:26`(클래스 없는 `<h1>`) | 2절 `--fs-xl`, 3절 큰 제목 `.h-title` | `className="h-title"` | 작음 | 그림+코드 (`repos.png`) |

**틀 원칙 (사이드바 · 레일)**

| 번호 | 화면 | 파일:줄 | 어느 원칙 | 고칠 방향 | 크기 | 확인 |
| --- | --- | --- | --- | --- | --- | --- |
| V9 | 소개 왼쪽 사이드바: 머리줄이 없고 절 이름(시작 · 화면 · 일하는 방식 …)이 항목보다 작고 옅다 | `AboutPage.tsx:163`, `styles/about.css:4` | 틀 원칙 4절(머리줄) · 6절 | `SideTabs` 머리줄, 절 이름은 `.side-label` | 중간 | 그림+코드 (`about*.png` 12장) |
| V10 | 소개: 가운데 툴바의 시계가 오른쪽 사이드바를 열고, 그 사이드바 맨 위가 폭 가득 세그먼트 「이력 \| 수정」이다 | `AboutPage.tsx:98`(`HistoryButton`), `AboutHistorySide.tsx:49` | 틀 원칙 3절(툴바에 오른쪽 칸을 여는 버튼을 두지 않는다) · 4절 머리줄(고르기 줄을 쓰지 않는다) | 여닫기는 오른쪽 레일의 정보 버튼만. 머리줄 「정보」 + 보기 버튼(이력 시계 · 수정 연필) | 중간 | 그림+코드 (`about-check-history.png` · `about-fix.png`) |
| V11 | 연 논문의 「정리」 카드: 휴지통이 늘 보이고, 글 버튼 「Claude에게 묻기」 · 「끝냄」, 「에이전트 대기」 태그. 끝내기 ✓ · ⋯ · 답하기가 없다 | `Comments.tsx:295`–`296`, `AskButton.tsx:13`, `styles/pdf.css:54`–`69` | 3절 기록 카드(「새 처리 카드는 이 자리를 따른다」), 틀 원칙 10절, 6절(항목 행동은 아이콘) | `RecordList`의 기록 카드로 옮긴다. 칸의 자리와 쪽별 묶음은 Q14 | 큼 | 그림+코드 (`paper-open.png` · `paper-open-paint.png`, 아래 그림) |
| V12 | 넣기 전 논문(읽기)의 오른쪽 칸에 머리줄이 없다 | `PaperRead.tsx:61` | 틀 원칙 4절 | 「정보」 머리줄 | 작음 | 그림 (`paper-read.png` · `paper-read-doi.png`) |
| V13 | 고른 논문 · 그림의 오른쪽 칸: 머리가 종류 이름(「책」 · 「그림」) + 닫기 ×이고, 오른쪽 레일에 정보 버튼이 없다 | `FiguresPage.tsx:310`–`312`, `PaperInfo.tsx:89` 위 `.rs-head`, `PapersPage.tsx:421` | 틀 원칙 3절(버튼 하나가 칸 하나, 고른 항목의 미리 보기도 정보 칸) | 머리줄 「정보」, 레일 정보 버튼으로 여닫는다 | 중간 | 그림+코드 (`papers-picked.png` · `figures-picked.png`) |
| V14 | 그림 왼쪽 사이드바에 머리줄이 없다. 논문 머리줄 이름은 「라이브러리」(상단바는 「논문」) | `FiguresPage.tsx:79`–`80`(`SideTabs`를 쓰지 않음), `PapersPage.tsx:107` | 틀 원칙 4절, 1절 일관성 | 그림에도 `SideTabs`. 이름은 상단바와 같게 | 중간 | 그림+코드 (`figures*.png` · `papers*.png`) |
| V15 | 사이드바 절 이름이 항목보다 작다: 지식 「분류 · n개」, 그림 「프로젝트 전용」 · 「분류」, 네트워킹 「사람」, 라이브러리 정보 「저장 위치」, 참고 자료 묶음, 에이전트 칸 「최근 대화」 | `concepts.css:42` ← `ConceptNotes.tsx:184` / `figures.css:10` ← `FiguresPage.tsx:90` · `SubjectPicker.tsx:102` / `network.css:2` ← `NetworkSide.tsx:34` / `knowledge-home.css:55` ← `LibraryStorage.tsx:31` · `KnowledgeList.tsx:214` / `sidebar.css:8` ← `Materials.tsx:72` · `96` / `agent-chats.css:373` ← `AgentSide.tsx:54` | 틀 원칙 6절(절 이름은 항목보다 작아지지 않는다) | 모두 `.side-label`(`frame.css:26`) 하나로 | 중간 | 그림+코드 (`knowledge.png` · `figures.png` · `network.png` · `knowledge-agent.png`) |
| V16 | 지식 화면의 개념노트: 오른쪽 사이드바 머리줄이 노트 툴바 아래에서 시작해 왼쪽 사이드바 · 탭 바와 약 40px 어긋난다 | `ConceptNotes.tsx:388`(`.cn-side-col`), `styles/concepts.css:118` | 틀 원칙 4절(머리줄 높이는 세 곳이 같다) | 사이드바를 툴바 옆으로 올린다(프로젝트 탭의 개념노트와 같게) | 중간 | 그림+코드 (`knowledge-note.png` · `knowledge-edit.png` · `knowledge-records.png`) |
| V17 | 개념노트 정보 칸: 빈 절 셋이 「아직 없음」으로 보이고, 절 이름과 값이 노트 정보 칸보다 한 단계 작다 | `ConceptNoteSide.tsx:84` · `133` · `181`, `styles/concepts.css:131` · `148` | 3절 사이드바 머리줄(「빈 절은 숨기며」), 틀 원칙 6절 | 빈 절은 연필을 켰을 때만. 절 이름은 `.rs-label`, 값은 `.rs-value` | 중간 | 그림+코드 (`concept-tab.png` · `knowledge-note.png`, 아래 그림) |
| V18 | 왼쪽 레일의 에이전트(모든 대화)와 오른쪽 레일의 에이전트 대화가 같은 반짝이다 | `globalPages.tsx:122`, `RightRail.tsx:7` | 틀 원칙 8절 기호 규칙(모아 보기 = 같은 기호 + 목록 줄) | 목록 줄을 덧붙인 그림을 `icons.tsx`에 더하고 4절 표에 적는다 | 작음 | 그림+코드 (모든 그림) |
| V19 | 소개 「화면의 짜임」 그림이 옛 틀이다(레일에 홈, 사이드바의 고르기 줄, 오른쪽 레일 없음) | `aboutFigures.tsx:69` 부근 | 저장소 규칙 「소개와 업데이트는 1대1」, 틀 원칙 2–4절 | 그림을 11/28 틀로 | 중간 | 그림+코드 (`about-layout.png`) |

![연 논문의 오른쪽 칸: 고르기 줄과 옛 모양 카드](2026-11-29-design-system-audit/paper-records-old.png) ![개념노트 정보 칸: 툴바 아래에서 시작하는 머리줄, 작은 절 이름, 빈 절](2026-11-29-design-system-audit/concept-info-pane.png)

**좁은 폭 · 겹침 · 잘림**

| 번호 | 화면 | 파일:줄 | 어느 원칙 | 고칠 방향 | 크기 | 확인 |
| --- | --- | --- | --- | --- | --- | --- |
| V20 | 두 패널의 옆 패널에 연 에이전트 대화: 제목이 한 글자로 잘리고 덧붙임 줄이 한 글자씩 세로로 끊겨 패널 높이를 다 쓴다. 대화 본문은 맨 아래 20px만 보인다 | `styles/agent-chats.css:10`–`11`(`.ac-head` · `.ac-head-what`), `287`–`290`(`.ac-tab`) | 6절 좁은 폭(한 글자씩 세로 줄바꿈 금지, 덜 중요한 것부터 숨긴다), 체크리스트 22 | 제목 · 덧붙임 줄은 한 줄 말줄임, 버튼 묶음은 좁으면 아래 줄로(`@container`) | 큼 | 그림+코드 (`agent-beside.png`, 아래 그림) |
| V21 | 레일 배지가 두 자리 수(47 · 56)면 아이콘을 거의 덮는다. 왼쪽 사이드바 머리줄의 수도 이동 목록 아이콘을 덮는다 | `styles/rail-count.css:3` · `7`, `styles/frame.css:24`(`.side-head-n`) | 체크리스트 7, 3절 배지 | 두 자리부터 아이콘 밖으로 나가게 자리를 옮긴다 | 작음 | 그림+코드 (`home.png` · `info-files.png`) |
| V22 | 폰: 작업 화면에 탭 없는 탭 바와 두 패널 버튼이 남는다. 떠 있는 「+ 메모」가 줄의 꺾쇠를 덮는다. 대화 헤더의 가운뎃점이 줄 끝에 홀로 남는다 | `styles/phone.css`(탭 바 · `.ph-fab` 자리), `phone/PhoneTabs.tsx` | 6절 폰 폭 | 폰 폭에서 탭 바 · 두 패널 버튼 숨김, 목록 아래 여백, 덧붙임 묶음은 통째로 줄바꿈 | 작음 | 그림 (`phone-project.png` · `phone-tasks.png` · `phone-chat.png`) |
| V23 | 탭 바: 좁으면 탭 이름이 「Kemp…」로 잘리는데 종류 태그(노트 · 원고)는 남는다 | `Workspace.tsx:493`, `styles/base.css:196`–`197` | 6절 좁은 폭(덜 중요한 것부터 숨긴다) | 좁으면 `.nk-tag`부터 숨긴다 | 작음 | 그림+코드 (`note-select.png` · `chapter.png`) |
| V24 | 피드백: 「결정 필요」 표와 「확인만」 표의 열 자리가 다르다(「화면」 열이 약 130px 어긋남) | `FeedbackPage.tsx:165`(`.fbp-table`이 묶음마다 따로 그려진다) | 6절 자리는 움직이지 않는다 | 두 표가 같은 열 폭을 쓴다 | 작음 | 그림 (`feedback-agent.png`) |
| V25 | 흐름: 질문 제목 아래 「진행」이 색 점 없이 글자뿐이다. 「겨눈 곳」 고르기 상자의 글자 윗부분이 잘린다 | `Problems.tsx`의 질문 상태 줄, `styles/problems.css:264`(`.pb-target`) | 4절(상태는 색 점과 이름), 체크리스트 2 · 잘림 | `StatusDot`을 붙이고, 상자 높이를 `--input-h`로 | 작음 | 그림 (`problem-chart.png` · `problem-record.png`). 보류 영역이지만 버그라 고칠 수 있다 |

![옆 패널의 에이전트 대화 탭: 세로로 끊긴 헤더](2026-11-29-design-system-audit/side-chat-narrow.png)

**선택지 수 · 부품 · 글**

| 번호 | 화면 | 파일:줄 | 어느 원칙 | 고칠 방향 | 크기 | 확인 |
| --- | --- | --- | --- | --- | --- | --- |
| V26 | 설정 › LaTeX: 글꼴 4칸 · 글자 크기 7칸 · 줄 간격 4칸 세그먼트, 서식 필터 6칸 | `SettingsPage.tsx:135`–`137`(값 `packages/core/src/ui-settings.ts:15`–`17`), `LatexSetupPage.tsx:66` | 정한 규칙(넷 이상은 고르기 상자) | 넷 다 `select`로 | 작음 | 그림+코드 (`latex.png`: 줄 간격 · 서식. 글꼴 · 크기는 코드, 아래 그림) |
| V27 | 주황 수 · 점을 화면 파일이 다시 선언: 폰 탭 배지, 폰 프로젝트 카드의 점 + 주황 글자, 연구 표의 점, 레일의 새 버전 점 | `phone.css:72` ← `PhoneTabs.tsx:35` / `phone.css:118` ← `PhoneProjects.tsx:75` / `research.css:18` ← `ResearchTables.tsx:40` / `base.css:65` ← `AppUpdate.tsx:220` · `233` · `254` | 2절 사용자 차례(「화면 파일에 주황 바탕 알약 · 점을 새로 선언하지 않는다」), 4절(수는 어디서나 `.rail-count`) | `.rail-count` · `.turn-dot`을 그대로 쓰고 화면 파일에는 자리만 | 작음 | 그림+코드 (`phone-projects.png`). 나머지는 코드 |
| V28 | 분야 태그가 두 모양: 홈 · 프로젝트는 테두리 없는 알약, 네트워킹 · 사람 창은 테두리 있는 굵은 둥근 네모 | `styles/home.css:84`(`.pc-field`), `styles/network.css:54`–`55`(`.tag-x`) | 3절 「성격 · 분야 고르기」(읽을 때는 `.pc-field`) | 네트워킹도 `.pc-field` | 작음 | 그림+코드 (`home.png` · `network.png` · `person-edit.png`) |
| V29 | 사람 화면: 읽는 화면인데 분야 태그마다 ×와 「＋ 분야 추가」가 늘 열려 있다. 「연필을 눌러 적습니다」라고 적혀 있으나 연필은 가리켜야 보인다 | `network/PersonPage.tsx:178`(`FieldTags`) | 6절 수정(읽기가 기본), 3절(분야의 ×는 고르는 칸 안에서만), 6절(할 수 있는 일은 드러나야) | 읽을 때는 태그만. 수정은 사람 수정 창에서. 연필은 늘 보이게 | 중간 | 그림+코드 (`person.png`) |
| V30 | 버튼 글자 안의 단축키: 「보내기 (⌘↵)」, 「논의 보내기 (⌘↵)」, 「의견 등록 ⌘↵」 | `Mockups.tsx:92`, `FeedbackMockups.tsx:106`, `FeedbackMode.tsx:170` | 4절 기호만 쓰는 버튼(「단축키는 버튼 글자에 넣지 않고 툴팁에」) | 글자는 이름만, `data-tip`에 키. 수정 창의 「저장 ⌘↵」는 문서가 서로 어긋나 Q10 | 작음 | 그림+코드 (`agent-mockup-say.png` · `feedback-mockup-decide.png` · `feedback-mode-pane.png`) |
| V31 | 내 차례 목록의 「흐름 결정」 줄 오른쪽 「흐름에서 정하기 ›」 | `RecordTurns.tsx:62` | 6절(대상으로 가는 링크를 따로 두지 않는다) | 줄 전체를 누르면 간다. 글자는 뺀다 | 작음 | 그림+코드 (`todo.png` · `task-day.png`) |
| V32 | 수정 검토 툴바가 화면 이름을 다시 쓰고 오른쪽에 설명 글을 둔다. 중앙 대화 헤더 「중앙」 아래 「중앙 · 전체」 | `AgentEditsPage.tsx:60`, `AgentChats.tsx`의 대화 헤더 | 3절 툴바(화면 이름은 상단바가 보여 준다), 5절, 6절(설명 글을 늘어놓지 않는다) | 툴바에는 수와 행동만 | 작음 | 그림+코드 (`review.png` · `agent-central.png`) |
| V33 | 같은 수정 창을 여는 연필의 자리: 프로젝트 정보는 제목 바로 옆, 첫 화면은 줄 오른쪽 끝 | `ProjectInfoPage.tsx:86`, `OverviewPage.tsx:257` | 6절 툴바(연필 · 휴지통은 오른쪽 끝 한 묶음) | 프로젝트 정보도 오른쪽 끝 | 작음 | 그림+코드 (`info.png` · `project.png`) |
| V34 | 자료 값이 그대로 보인다: 기록 카드의 쓴 이 「claude-code」(폰은 「Claude Code」), 규칙 인용의 「(accepted)」 | `Author.tsx:5`(이름을 그대로 그린다. 화면 이름은 `taskView.ts:27`의 `agentName`), 프로젝트 정보 › 규칙의 공통 규칙 줄 | 7절(영어 태그 · 자료 값), 체크리스트 15 | 화면 이름으로 바꿔 보인다(`shown()`) | 작음 | 그림 (`records.png` · `knowledge-records.png` · `info-agents.png`) |
| V35 | 맡기기 창 「맡을 에이전트」 세그먼트에 로고가 없다 | `WorkTasks.tsx:388` | 2절 에이전트(이름이 나오는 곳에는 로고를 함께) | `AgentLogo`를 붙인다 | 작음 | 그림+코드 (`task-dialog.png`). 보류 영역(맡긴 일) |
| V36 | 폭 가득 회색 띠에 세그먼트 칸이 왼쪽에 몰린다: 설정 「질문에 답할 AI」, 흐름 종료 · 기록 창의 「답」 · 「판정」 | `AiKeySettings.tsx:113`, `ProblemDialogs.tsx:107` · `235` | 3절 세그먼트(가득 채울 때는 `.full`) | 띠를 칸 크기로(`inline-flex`) | 작음 | 그림+코드 (`settings-agents.png` · `problem-close.png`) |
| V37 | 쓰이지 않는 스타일: `.kn-st` · `.cn-mark` · `.sync-dot` | `styles/library.css:42`–`43`, `styles/concepts.css:8`, `styles/home.css:40` | 1절 한 가족 | 지운다. 3절 태그 줄이 대표로 적은 `.kn-st`도 고친다 | 작음 | 코드 |
| V38 | `.side-label`이 두 번 정의돼 있다(옛 값 `--fs-xs` `--text-3`과 새 값) | `styles/note-screen.css:97`, `styles/frame.css:26` | 1절 기초 토큰 먼저 | 옛 정의를 지우고 여백만 남긴다 | 작음 | 코드 |
| V39 | 화면 코드의 인라인 px | `AppUpdate.tsx:314` · `322`, `MapPage.tsx:174` · `195`, `Editor.tsx:118` | 2절 값, 8절 「더할 검사」 | 클래스와 토큰으로 | 작음 | 코드 |
| V40 | 개념노트 만들기 메뉴: 「직접 쓰기」에 수정 연필, 「에이전트에게 초안 맡기기」에 개념노트 마름모. 검색 창에서 「공부」가 「지식」과 같은 책 그림 | `KnowledgeHome.tsx:182`–`183`, `Search.tsx`의 화면 목록 | 4절(한 기호 한 뜻: 연필은 수정, 에이전트 행동은 반짝이) | 직접 쓰기는 ＋ 또는 메모지, 맡기기는 반짝이. 공부는 사이드바와 같은 그림 | 작음 | 그림+코드 (`knowledge-make.png` · `search.png`) |
| V41 | 사람 수정 창 맨 아래 줄: 입력란 34px 옆 「찾기」 버튼 27px | `network/PersonEditDialog.tsx`의 찾기 줄, `styles/person-dialog.css` | 6절 수정(같은 줄의 입력란과 버튼은 높이가 같다), 체크리스트 9 | 버튼 높이를 `--input-h-lg`로 | 작음 | 그림 (`person-edit.png`) |
| V42 | 홈 목록 아래 단서 「이니셜 아이콘을 끌어 순서 바꾸기」(문서는 「머리 글자 네모를 끌어」) | `HomePage.tsx:311` | 5절 글(문서와 같은 이름) | 한쪽에 맞춘다 | 작음 | 그림+코드 (`home.png`) |
| V43 | 기록 본문 입력란의 버튼 옆 글 「⌘↵ 저장」, 프로젝트 정보 › 규칙의 빈 상태가 상자 안 첫 줄 | `WorkRecordViews.tsx:80`, 프로젝트 정보 › 규칙 | 4절(단축키는 툴팁), 6절(빈 상태는 상자 없는 한 줄) | 툴팁으로, 상자 밖 한 줄로 | 작음 | 그림 (`log.png` · `info-agents.png`) |
| V44 | 긴 폴더 경로가 본문에 그대로 여러 줄로 보인다(설정 › 계정 · GitHub 로그인 · 라이브러리 관리 · 규칙) | 설정 화면들의 경로 줄 | 6절(긴 경로는 마지막 이름만, 전체는 가리키면) | 마지막 이름 + 툴팁 | 작음 | 그림 (`settings-accounts.png` · `settings-papers.png`) |

![설정 › LaTeX: 넷 · 여섯 칸 세그먼트](2026-11-29-design-system-audit/settings-segments.png)

### 나. 원칙만으로 답이 나오지 않거나 과거 결정과 부딪혀 물어야 하는 것 (25건)

| 번호 | 화면 | 파일:줄 | 무엇이 부딪히나 | 물을 것 | 크기 | 확인 |
| --- | --- | --- | --- | --- | --- | --- |
| Q1 | 프로젝트 › 기록(넓은 화면): 툴바 왼쪽 차례 세그먼트(내 차례 · 에이전트 차례 · 모두) → 종류 줄 → 대상 목록 → 상태별 묶음 | `LogPage.tsx:163`–`164` · `204` · `267` | 틀 원칙 5절(목록 하나, 종류는 필터 버튼 하나) ↔ 10/21 「기록 화면」 · 10/31 「기록 종류는 버튼 줄」. 보기 세그먼트가 가운데가 아니라 왼쪽인 것(6절 툴바)도 함께 | 오른쪽 기록 칸과 같은 목록 하나 · 같은 카드로 맞출까, 넓은 화면만 지금대로 둘까 | 큼 | 그림+코드 |
| Q2 | 에이전트 화면: 왼쪽 사이드바에 머리줄이 없고 상태 묶음 넷(빈 묶음도 「…대화가 없습니다」로 보임). 오른쪽 패널 맨 위는 이름 없는 아이콘 넷 줄 | `AgentChatList.tsx:82`, `WorkAside.tsx:66`(`.ac-side-tabs`), `styles/agent-chats.css:210` | 틀 원칙 4절 · 5절 ↔ 3절에 적힌 11/20 · 11/23 시안 | 에이전트 화면도 머리줄 + 목록 하나로 옮길까. 적어도 빈 묶음은 숨길까 | 큼 | 그림+코드 (`agent*.png` · `phone-chats.png`) |
| Q3 | 내 차례 묶음: 「결정 필요 · 확인만」, 폰은 종류별 묶음 머리 셋 | `TurnGroup.tsx`, `phone/PhoneTurns.tsx` | 틀 원칙 5절 ↔ 11/23 「내 차례 두 묶음」 | 묶음을 둘까, 순서와 옅은 모양만으로 가릴까 | 중간 | 그림 (`phone-turns.png` · `feedback-agent.png`) |
| Q4 | 넷 이상인 버튼 묶음 가운데 문서에 적힌 것: 피드백 답 종류 넷(화면마다 폭도 다름), 논문 「찾는 곳」 넷(검은 채움 알약), 프로젝트 첫 화면 작업 필터(다섯까지) | `FeedbackAnswer.tsx:83`, `PaperFind.tsx:104`, `OverviewPage.tsx:117` | 정한 규칙(넷 이상은 고르기 상자, 예외는 기록 종류 줄) ↔ 3절 「그림 크게 보기」(넷이 칸 폭을 나눈다) · 3절 프로젝트 첫 화면 | 셋 다 고르기 상자로 옮길까, 「쓸 때마다 고르는 값」을 예외로 넓힐까 | 중간 | 그림+코드 (`feedback.png` · `papers.png` · `project.png` · `phone-sheet.png`) |
| Q5 | 고르기 상자의 모양: `.mini-select`는 점선 알약인데 점선은 만들기 카드의 모양이다. 고르기 상자가 다섯 모양(R5) | `styles/block.css:15`, `note-screen.css:154`, `latex.css:38`, `note-export.css:64` | 1절 한 가족 ↔ 3절(바탕 · 테두리 · 높이는 화면 파일이 정한다) | 한 모양(실선)으로 모을까 | 중간 | 그림+코드 (`papers-cards.png` · `feedback.png`) |
| Q6 | 옅은 주황 바탕: 피드백 상태 태그 「동의 · 질의」, 소개 사이드바 「확인 n」(15줄 중 13줄) · 절 제목 「확인 전 ›」, 소개 이력 카드 바탕 | `styles/feedback.css:86`, `styles/about.css:29` · `69` · `221` | 2절 사용자 차례(주황 하나의 모양, 처리 상태 태그는 무채색) ↔ 10/15 · 11/11 「확인 전」 결정 | 수는 `.rail-count`(확인만이면 `.pale`), 태그는 무채색 + 점으로 바꿀까. 소개는 줄마다 둘까, 쪽 머리에 합만 둘까 | 큼 | 그림+코드 (`about*.png` · `feedback.png` · `phone-feedback.png`) |
| Q7 | 주황과 노랑의 경계: 지난 마감 글자, 흐름 「판정 후 변경」 고리 · 점, 라이브러리 「옮기지 않은 노트」 점, 「종료」 대화 앞 점, 시작 준비 「남음」, 작업 현황의 오류 점 | `overview.css:109`, `problems.css:183` · `192`, `LibraryStorage.tsx`, `agent-chats.css`의 대화 줄 점, `settings.css:30`, `central.css:41` | 11/27 규칙(주황은 내 차례 · 멈춤, 오래됨 · 다름은 노랑) ↔ 3절 · 4절에 주황으로 적힌 쓰임(④ D12) | 하나씩 주황에 둘지 노랑으로 옮길지 | 중간 | 그림+코드 |
| Q8 | 해결 색(청록) · 위험 색의 넓어진 쓰임: 「켜짐 · 됨 · 확정 · 로그인됨」 청록 점과 글자, 대화 줄 `+n` 청록 · `−n` 빨강 | `features.css:24`, `settings.css:31`, `agent-chats.css:111`–`112`(`AgentChatParts.tsx:47`) | 2절(상태 색은 상태 점에만, 빨강은 오류 · 삭제에만) ↔ 문서는 시작 준비 줄만 적음 | 문서에 쓰임을 넓혀 적을까, 무채색으로 바꿀까 | 중간 | 그림+코드 (`settings-*.png` · `agent-changes.png`) |
| Q9 | 설정 절의 모양이 화면마다 다르다: 절 제목 크기 둘, 상자 쓰임 셋(카드 표 · 줄 카드 · 상자 없음), 절마다 긴 설명 문단. 켬 · 끔이 스위치 · 체크 상자 · 버튼 | `SettingsPage.tsx`, `AgentSettings.tsx`, `LibrarySettings.tsx`, `FeatureSettings.tsx`, `styles/settings.css` | 6절(설정의 절은 모두 같은 모양, 설명 글을 늘어놓지 않는다) — 어느 모양이 기준인지 문서에 없다 | 기준 모양 하나와, 설명을 줄일 범위 | 중간 | 그림 (`settings*.png` 17장) |
| Q10 | 창이 두 가족이고(R10), 수정 창 버튼에 「Esc」 · 「⌘↵」가 들어 있다 | `CardEditDialog.tsx:103`, `styles/dialogs.css`, `styles/topic-dialog.css:22` | 6절 수정(창 한 모양, 「취소(Esc) · 저장(⌘↵)」) ↔ 4절(단축키는 버튼 글자에 넣지 않는다) | 만들기 · 판정 창까지 한 모양으로 할까. 버튼 속 단축키는 어느 쪽이 규칙인가 | 중간 | 그림+코드 (`project-edit.png` · `task-dialog.png` · `problem-edit.png`) |
| Q11 | 상단바와 같은 화면 이름을 본문 큰 제목으로 다시 쓰는 화면 열 곳 안팎(R12) | `NotesPage.tsx:67`, `Topics.tsx:169`, 프로젝트 정보 갈래들, `Problems.tsx` | 5절(같은 이름을 두 번 크게 쓰지 않는다) ↔ 3절 큰 제목(읽는 화면의 제목 한 번) | 목록 화면의 큰 제목을 뺄까 | 중간 | 그림 |
| Q12 | 탭이 아닌 화면(기록 · 현황 · 흐름 · 수정 검토 · 지도)에서 탭 바에 다른 탭만 흐리게 남는다 | `Workspace.tsx`의 탭 바 | 1절 위계 — 문서에 답이 없다 | 그 화면도 탭으로 보일까, 탭 바를 비울까 | 중간 | 그림 (`records.png` · `info*.png` · `review.png`) |
| Q13 | 세 라이브러리의 틀이 서로 다르다: 그림만 사이드바에 늘 열린 찾기 입력란, 논문 첫 화면은 목록 둘(문서는 카드 한 줄 · 점검 · 통계), 네트워킹 사이드바 맨 위는 계정 줄 | `FiguresPage.tsx:79`–`95`, `LibraryHome.tsx`, `network/NetworkSide.tsx:27` | 3절 「지식 · 논문 · 그림이 같은 틀」 ↔ 11/8 찾기 칸 시안 | 그림도 가운데 찾기 칸으로 옮길까. 논문 첫 화면은 문서를 고칠까 화면을 고칠까 | 중간 | 그림+코드 |
| Q14 | 연 논문의 오른쪽 사이드바: 머리줄 자리에 세그먼트 「정보 \| 정리 n」, 정리는 쪽별 묶음 | `PapersPage.tsx:421`–`424` | 틀 원칙 3절 · 4절(칸 고르기는 레일, 고르기 줄 없음) ↔ 정리를 기록 칸으로 볼지가 정해지지 않음 | 「정리」를 오른쪽 레일의 기록 칸으로 옮길까. 쪽별 묶음은 둘까 | 큼 | 그림+코드 (`paper-open.png`) |
| Q15 | 글 버튼으로 된 항목 행동: 인용한 논문의 「PDF 받기」 · 「문헌노트 만들기」, 그림 「원본 수정」, 「Finder에서 보기」 | `styles/cited.css`, `FiguresPage.tsx` | 6절(항목 행동은 글자 링크 대신 아이콘) ↔ 이름이 길어 기호만으로는 뜻이 안 읽힘 | 아이콘 + 툴팁으로 바꿀까, 긴 행동은 `.btn.sm`으로 둘까 | 작음 | 그림 (`statement.png` · `chapter-cited.png`) |
| Q16 | 프로젝트 정보 › 파일: 툴바 세 줄, 탭 바와 다른 모양의 둘째 탭 바, 작은 글 버튼 넷 | `RepoFileTab.tsx`, `styles/files.css` | 6절(행동은 툴바 한 줄), 1절 한 가족 | 파일 화면을 다시 짤까 | 중간 | 그림 (`info-files.png`) |
| Q17 | 한 화면의 주 버튼: 내 차례 카드마다 검은 「답하기」라 둘 · 셋이 된다. 폰은 카드의 「진행」 + 떠 있는 「+ 메모」 + 시트 「보내기」 | `RecordList.tsx`의 `.record-reply-btn.primary`, `styles/phone.css:163` | 3절 주 버튼(화면에서 하나) ↔ 3절 기록 카드(내 차례면 `.primary`) | 맨 위 카드만 주 버튼으로 할까 | 작음 | 그림 (`project-records.png` · `phone-turns.png`) |
| Q18 | 내 차례 강조가 겹친다: 주황 점 + 「내 차례」 주황 글 + 주황 테두리 + 주 버튼. 작업 패널 줄은 앞의 주황 점과 끝의 「멈춤」 태그가 같은 말 | `styles/records-sidebar.css:111`–`112`, `OverviewPage.tsx`의 `NowRow` | 1절 위계 · 틀 원칙 5절(주의 색은 하나에만) ↔ 3절 기록 카드(테두리도 주황) | 점 하나로 줄일까 | 작음 | 그림 (`records.png` · `project.png`) |
| Q19 | 지식 지도: 범례가 약 140px 높이에 「읽는 법」 설명 줄(끝이 …로 잘림), 미리 보기 「확인함」 고리가 분야 색, 초점 보기에서 사이드바 두 줄에 선택 바탕, 「이웃 \| 두 단계」가 알약 모양 세그먼트 | `KnowledgeMap.tsx:224`–`235`, `styles/knowledge-map.css:28` · `58` | 2절 분야 색(지도의 점에만) · 6절(설명 글) ↔ 11/28 결정이 범례 · 미리 보기까지 정했는지 문서에 없음 | 미리 보기의 분야 색을 둘까. 범례를 줄일까 | 작음 | 그림 (`knowledge-map.png` · `knowledge-map-focus.png`) |
| Q20 | 개념노트 화면에 연필이 둘(툴바의 본문 수정, 정보 머리줄의 정보 수정)이고 모양도 다르다(테두리 버튼 · 테두리 없는 아이콘) | `NoteToolbar.tsx`, `ConceptNoteSide.tsx` | 4절(한 기호 한 뜻) ↔ 틀 원칙 4절(수정은 머리줄의 연필 하나) | 둘을 그대로 둘까. V16을 고치면 간격은 벌어진다 | 작음 | 그림 (`knowledge-note.png`) |
| Q21 | 세그먼트가 한 화면에 셋 · 넷(홈, 프로젝트 첫 화면) | `HomePage.tsx:152`–`163`, `OverviewPage.tsx:117` · `356` · `464`, `Topics.tsx:192` | 1절(구조는 드러나지 않게) — 규칙에 수의 한도는 없다 | 정렬 · 기간은 틀 원칙의 필터 · 정렬 아이콘 메뉴로 옮길까 | 중간 | 그림 (`home.png` · `project.png`) |
| Q22 | 공부: 진도 막대가 파랑(진행 색), 태그가 네 모양(체크 든 테두리 · 굵은 채움 · 옅은 테두리 · 점선), 정보 칸 이름 「Study」 | `styles/study.css:11` · `22`, `ConceptNoteSide.tsx`의 「Study」 줄 | 2절(상태 색은 상태 점에만) — 진도를 진행의 뜻으로 볼 수 있다 | 막대를 무채색으로 할까. 「Study」를 「공부」로 적을까 | 작음 | 그림 (`study.png` · `concept-tab.png`) |
| Q23 | 보류 영역(흐름 · 맡긴 일)에서 본 것: 판정 대기 점이 짙은 회색 채움(문서는 `--s-blocked`), 늘 열린 입력란(방향 보고의 덧붙일 말 · 새 한도, 보고서의 덧붙일 말), 「메시지」 상자 속 입력란 둘, 판단 카드 주제 태그가 이름이 아닌 id(「coloring」) | `styles/problems.css:189`–`193`, `ProblemDialogs.tsx`, `TaskReport.tsx:186`, `WorkTasks.tsx` | 6절(입력란은 평소 닫혀 있다) ↔ 흐름 · 맡긴 일은 보류 | 흐름을 다시 볼 때 함께 볼 목록으로 넘길까 | 중간 | 그림 (`problem-chart.png` · `problem-decision.png` · `task-report.png`) |
| Q24 | 왼쪽 사이드바: 다른 주제 아래에 걸친 노트의 멈춤 점과 이름이 옅게 보인다(주 주제 아래에서는 진한 주황) | `Sidebar.tsx`의 주제 › 노트 나무 | 4절(상태 점은 늘 상태 색) ↔ 걸친 노트를 흐리게 한 의도로 보임 | 점은 진하게 두고 이름만 흐리게 할까 | 작음 | 그림 (`topic.png` · `dark-topic.png`) |
| Q25 | 에이전트에게 보내는 입력란이 두 모양(둥근 ↑ 보내기 · 글칸 + 「보내기」 버튼). 「곁 질문」은 점선 상자 | `ChatComposer.tsx:485`, `AgentSide.tsx`, `Mockups.tsx:92`, `styles/agent-chats.css:316` | 1절 한 가족 — 문서에 곁 질문 모양이 없다 | 작은 입력란도 `.ac-composer`로 맞출까 | 작음 | 그림 (`agent-side.png` · `agent-archive.png`) |

### 다. 예외로 본 것 (위반으로 세지 않음)

문서에 적힌 과거 결정이라 그대로 둔다.

- 지식 지도 점과 범례의 분야 색(11/28). 지도 밖에서 쓰이지 않는 것도 코드로 확인했다.
- 기록 종류 줄 다섯 칸(10/31), 넓은 기록 화면과 수정 칸의 종류 고르기.
- 알림 종: 구역이 「답할 것」(주황 점) · 「새 소식」(파란 점) 둘뿐이다. 규칙대로다(shots의 `notice-bell.png`).
- 그림 크게 보기의 「전 | 후」 이름. 규칙대로다(`feedback-gallery.png`).
- 에이전트 로고 색과 검토 카드 테두리, 프로젝트 색(레일 · 홈 달력 · 카드), 주제 카드 바탕 다섯 색, 하이라이트 네 색, 편집기 수식 색, 예제 모드 배너의 노랑, QR.
- 수정 검토 · 변경사항의 넣은 글 초록 · 뺀 글 분홍 칠, 변경사항 아이콘의 점.
- 그림 띠 · 그림 카드의 `--text` 테두리 선택, 레일 프로젝트의 고리.
- 사용량 막대의 노랑, 「엇갈림」 · 「업데이트 n개 남음」 노랑(주의). 중앙 줄 「결정 n · 멈춤 n」 주황.
- 내 차례 기록의 주황 하이라이트(`.record-highlight.turn`): 내 차례 기록에만 칠한다.
- 피드백 모드의 「끝내기 Esc」(4절에 적힘), 피드백 줄의 글 버튼 「반려」 · 「승인」.
- 노트 · 주제 · 프로젝트 카드, 맡긴 일의 「승인 · 반려」 이름은 바꾸지 않기로 정한 것이라 점검에서 뺐다.

---

## ④ 원칙 문서의 빈 곳 · 서로 어긋나는 곳

| 번호 | 어디 | 무엇 | 제안 |
| --- | --- | --- | --- |
| D1 | 4절 「기호만 쓰는 버튼」 ↔ 6절 「수정」 · 3절 「피드백 시안」 | 4절은 단축키를 버튼 글자에 넣지 않는다고 하고, 6절은 수정 창을 「취소(Esc) · 저장(⌘↵)」로, 3절은 「논의 보내기 (⌘↵)」로 적는다 | 어느 쪽이 규칙인지 정해 한쪽을 고친다(Q10) |
| D2 | 3절 「프로젝트 첫 화면」 | 작업 필터를 「필터 태그 `.memo-chip`」로 적었는데 코드는 `.segmented.small.full`이다(`OverviewPage.tsx:117`, 10/18 시안) | 문서를 코드에 맞추거나 Q4의 답대로 |
| D3 | 3절 「배지」 | 피드백 · 소개를 「글자 없는 주황 점 `.rail-count.dot`」으로 적었는데 그림은 수 알약(2 · 47)이고, 네트워킹 새 추천은 파란 점이다 | 표를 지금 화면으로 고친다 |
| D4 | 4절 「수정」 · 「이력 보기」 | 소개에 툴바 연필(수정 모드)이 있다고 적었는데 그림은 툴바에 시계만 있고 수정은 오른쪽 사이드바 칸이다. 시계가 사이드바를 여닫는다는 설명은 틀 원칙 3절과 어긋난다 | V10와 함께 고친다 |
| D5 | 3절 「수정 검토」 | 입력란 버튼을 「질문 · 수정 · 승인」으로 적었는데 화면은 「질문 · 반려 · 승인」이다(10/30 이름 결정) | 「반려」로 |
| D6 | 3절 「흐름」 | 판정 대기를 `--s-blocked` 채움으로 적었는데 그림은 짙은 회색 채운 점이다 | 흐름을 다시 볼 때 문서와 화면 가운데 하나로 |
| D7 | 2절 「다크」 문단 | 글자를 `#f0f0ee · #b4b4af · #a8a8a3`로 적었는데 표와 `tokens.css`는 `--text-2` `#c8c8c3`이다 | 문단의 값을 고친다 |
| D8 | 2절 토큰 표 | `--editor-font` · `--editor-size` · `--editor-lh`, `--pl-col-subjects` · `--pl-col-tags`가 없다 | 표에 더한다 |
| D9 | 3절 「태그」 · 5절 용어표 | 3절은 대표로 `.kn-st`(쓰이지 않음) · `.kind-chip`을 적고, 5절은 태그를 「둥근 작은 이름」이라 하는데 `.tag`는 `--r-xs` 네모다. 태그 클래스가 36개라 「있는 부품」이 무엇인지 문서로 알 수 없다 | 태그를 두세 변형(이름 태그 · 종류 태그 · 고르는 필터 태그)으로 정하고 클래스를 적는다(R1) |
| D10 | 3절 머리말 | 「공용 부품은 `styles/parts/`」인데 `.btn` · `.segmented` · `.tag` · `.icon-btn` · `.rail-count` · `.mini-select`는 다른 파일에 있다. `.btn.ghost`(9곳)는 표에 없고, 3절이 적은 `.btn.small`은 규칙이 없다 | 표에 있는 곳을 적거나 parts로 옮긴다(R13 · V7) |
| D11 | 3절 「고르기 상자」 | 넷 이상 규칙을 「보기 전환 · 필터」에만 적었다. 값 고르기(설정, 답 종류)에도 적용하는지, 예외가 기록 종류 하나뿐인지 문서로 알 수 없다 | 적용 범위를 한 줄로(Q4) |
| D12 | 2절 「주의」 ↔ 3절 · 4절 | 11/27 주의 색 뒤에도 주황으로 적힌 쓰임이 남아 있다: 라이브러리 「옮기지 않은 노트」 주황 점, 마감 깃발 「사용자 차례 주황」, 작업 현황 「오류 주황 점」, 흐름 「판정 후 변경 주황 고리」 | Q7의 답대로 한 번에 고친다 |
| D13 | 2절 색 표 | 적히지 않은 쓰임: `+n −n` 글자색, 청록 「켜짐 · 됨」(시작 준비 줄만 적힘), 옅은 색 바탕의 단계(`color-mix` 34곳) | 옅은 바탕 토큰(예: 주황 · 청록 · 노랑 한 단계씩)을 두거나 쓰지 않기로 적는다(Q8) |
| D14 | 3절 · 4절 ↔ 틀 원칙 | 11/28보다 앞선 설계가 그대로 적혀 있다: 에이전트 대화의 상태 묶음과 `.ac-side-tabs`, 내 차례 두 묶음, 기록 화면의 차례 세그먼트. 틀 원칙 6절(글꼴 단계)과 8절(모아 보기 기호)은 디자인 문서에 없다 | Q1–Q3을 정한 뒤 고치고, 글꼴 단계 표를 3절이나 6절에 더한다 |
| D15 | 6절 「폰 폭은 `styles/phone.css` 한 곳에서」 | 600px 아래 규칙이 화면 파일 일곱 곳에 여덟 개 있다(`papers.css:155` · `figures.css:88` · `work-tab.css:123` · `204` · `about.css:262` · `knowledge-map.css:103` · `notice-bell.css:38` · `central.css:61`) | `phone.css`로 옮기거나 문서에 예외를 적는다 |
| D16 | 저장소 `CLAUDE.md` 「화면 확인」 · `scripts/shots/screens.mjs` | 그림 수를 116 + 12로 적었는데 실제는 158장이다. 세 쌍이 바이트까지 같아 찍으려던 상태가 안 찍혔다: `phone-note` = `phone-project`(앞 사례의 메모 시트가 닫히지 않아 `phone-feedback`까지 세 장을 덮는다, `screens.mjs:266`–`269`), `agent-review` = `agent-terminal`, `settings-ai-pick` = `settings-agents` | 수를 고치고 세 사례를 고친다. 같은 그림이 둘이면 실패하게 할 수 있다 |
| D17 | 8절 「더할 검사」 | 이 점검에서 사람이 찾은 것 가운데 기계가 볼 수 있는 것 | 차례로: ① 스타일이 없는 클래스(`btn small`) ② `accent-color` · 초점 규칙이 전역에 있는지 ③ `tsx` 인라인 px(이미 적혀 있음) ④ 세그먼트 칸이 넷 이상인 곳(배열 길이) ⑤ `phone.css` 밖의 `max-width: 600px` ⑥ 화면 파일의 `background: var(--s-blocked)` · `color-mix(… --s-blocked …)` ⑦ 바이트가 같은 그림 |

---

## 보지 못한 것

- **폰 화면 세 장**(`phone-project` · `phone-note` · `phone-feedback`)은 메모 시트에 아래 절반이 덮여 있고, 폰 노트 화면은 찍히지 않았다(D16).
- **에이전트 검토 칸**(`agent-review`)과 **AI를 고른 설정 상태**(`settings-ai-pick`)는 다른 그림과 같은 그림이라 그 상태를 보지 못했다.
- **다크**는 기본 묶음의 두 장(`dark-topic` · `dark-note-info`)만 봤다. 전체 다크(`--theme dark`)와 1440×900, 영어 화면(`--lang en`), 분류 샘플(`--sample subjects`)은 찍지 않았다. 다른 작업이 main 그림을 「전」으로 쓰고 있어 다시 찍지 않았다.
- **실사용 앱 화면**은 보지 않았다. 예제 모드의 그림만 봤다.
- 가리킬 때만 보이는 것(`.hover-actions`, 툴팁 자리), 메뉴를 연 상태, 끌어 옮기기는 그림에 없어 확인하지 못했다.
- 그림 속 날짜 입력란의 `mm/dd/yyyy` 차례는 찍는 브라우저의 설정일 수 있어 위반으로 세지 않았다.
