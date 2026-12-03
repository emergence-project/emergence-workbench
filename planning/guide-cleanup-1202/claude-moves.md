# CLAUDE.md에서 빠지는 내용과 갈 곳

초안(`CLAUDE.draft.md`, 약 6.6KB)에 남지 않는 내용이 어디로 가는지 적은 표다. 지금 CLAUDE.md는 34.8KB다.
「새로」라고 적은 곳은 아직 없는 파일이고, 그 단계에서 초안을 먼저 보이고 만든다.

| 지금 절 | 빠지는 내용 | 갈 곳 |
|---|---|---|
| 앱 소개가 정본 | `agent:about`이 `.md` 절만 보인다는 것, 앱 고치기 대화의 절 요약 | `rw-pr` (새로) |
| 반영 흐름 | 실사용 앱 폴더와 작업 폴더, `service:restart`, 앱이 10분 안에 받기 | `rw-pr` (새로) |
| 반영 흐름 | CI가 돌지 않는 경우(문서만 · Actions 분량), TeX는 맥에서, tex.yml · 나눔 글꼴 · zsh | `rw-pr` (새로). CI 내부는 워크플로 파일에도 있음 |
| 반영 흐름 | shots 세부(235개, `.sandbox-shots`, `.fixture-stamp`, L5 · L2b, `CHROMIUM_PATH`) | `rw-screen` (새로) + `docs/design-system.md` 8절 (이미 있음) |
| 반영 흐름 | 브라우저 검사(`test:browser`)와 사례를 더할 때 | `rw-screen` (새로) |
| 반영 흐름 | 소개 1대1: 절 파일 모양, `prs/<번호>.json`, `check-about.mjs`, `소개: 그대로`, 「확인 전」 | `rw-pr` (새로) |
| 반영 흐름 | 기호를 바꾸면 「기호와 의미」 쪽도 | `rw-screen` (새로) |
| 고위험 영역 | 검토 절차: Fable · Opus 대체, 판정 차이, PR 설명, 브리핑 네 가지, `High-risk area:` 줄 | `rw-pr` (새로). 목록 다섯 줄은 CLAUDE.md에 그대로 (테스트가 읽음) |
| 권한은 단순하게 | #962 · #947 근거, 「격리가 걸린 대화는 묻지 않는다」 | 결정 표. 격리 동작은 소개 절에 이미 있는지 확인 필요 |
| 내려받는 앱 | 관리자에게 보내는 기능은 꺼 둠, 공용 OAuth 예외, 공증된 dmg만 | `rw-release` (새로) + `docs/release-contract.md` (이미 있음) |
| (따로 줄) | 브랜치 이름 검사, PR 묶기 · 나누기 기준, 「열린 PR 하나」를 푼 근거 | `rw-pr` (새로). 근거는 `registry.json` `one-open-pr`에 이미 있음 |
| 피드백 규약 | `cases.json`부터 고친다, 다른 앱도 따른다 | `docs/feedback/README.md` (이미 있는지 확인 필요) |
| 이식 안내서 | `about:` · `code:` · `port:` 짝, 옮길 때 고친다 | `docs/ports/README.md` (이미 있음) |
| 규칙 점검 | `agent:rules`, 실험의 `owns` · `seams`, 답이 남는 곳 | `docs/rules/README.md` (이미 있음) |
| 관리자 개인 규칙 | `personalRepo.ts`가 받아 두는 사본 | 첫 문단 한 줄로 줄임 |
| 용어 | 노트 폴더 위치(`topics/` · `notes/`), 옛 배치, 흐름의 판정 · 방향 보고 상세, 옛 흐름 점 | `docs/repo-format.md` §4 · §14 · §16 (이미 있음) |
| 화면 기준 | 색 · 부품 · 기호 · 글 · 배치 · 목록 · 거르기 · 주황 · 머리줄 · 설정 (4KB) | `rw-screen` (새로), 본문은 `docs/design-system.md` 절을 가리킴 |
| 코드 지도 | 갈래별 파일 설명 전부 (11.4KB) | `docs/code-map.md` (새로, 그대로 옮김). 규칙 네 가지는 CLAUDE.md 「앱 코드를 고칠 때」로 올림 |
| 생성한 명령 | 실행기가 하는 일, `--jobs`, 하위 에이전트에 맡길 때, 남은 프로세스 확인 | `rw-contained` (새로). 「`agent:contained`로만」 한 줄은 CLAUDE.md에 |
| 여러 절 | 결정 날짜와 따옴표 인용(40여 곳) | 결정 표. 11/25 브라우저 검사 결정은 결정 표에 없어서 옮겨 적어야 함 |

## 함께 생각할 것

- **앱 고치기 대화:** 이 대화는 CLAUDE.md만 읽으라는 안내를 받는다. 빠진 차례는 줄 옆의 경로를 따라가야 읽는다. 앱 안 정리는 나중에 하기로 했으므로, 그때까지는 경로 줄로 버틴다.
- **테스트:** `highRisk.test.ts` · `centralRules.test.ts`는 「**고위험 영역」부터 「**내려받는 앱」까지를 잘라 읽는다. 초안은 두 표지와 목록 다섯 줄을 그대로 두어서 그대로 통과한다(목록 경로 14개를 계산해 확인함).
- **`registry.json`:** 「어디에 적혀 있나」가 CLAUDE.md를 가리키는 32줄은 옮기는 단계마다 고친다.
