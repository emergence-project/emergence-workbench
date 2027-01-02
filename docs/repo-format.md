# 연구 저장소 파일 형식

이 문서는 앱이 디스크에서 **지금 실제로** 읽고 쓰는 파일 형식을 적는다. 사람·에이전트·앱이 같은 파일을 고치므로, 이 형식이 앱의 진짜 계약이다. 파일을 직접 쓰는 에이전트는 이 문서를 따른다.

- 2026-10-10 main 코드에서 옮겨 적었다. 형식은 바꾸지 않았다. 코드와 이 문서가 다르면 지금은 코드가 맞고, 이 문서를 고친다.
- 같은 파일을 코드의 여러 곳이 다르게 읽던 곳("어긋남")은 10/10에 모두 하나로 맞췄다(#19, #24). 새로 찾으면 여기에 "어긋남"으로 적고 맞춘다. 파일을 쓰는 쪽은 각 절의 "쓸 때" 모양을 따른다.
- 파일을 직접 쓴 뒤 `pnpm agent:check <저장소>`로 형식과 바뀐 것(§15)을 검사한다(읽기 전용).
- 근거 위치는 `apps/server/src/` 기준 파일 이름이다(`packages/core/src/`는 `core/`).

## 0. 모든 파일에 공통

| 항목 | 규칙 |
|---|---|
| 글자 | UTF-8. **BOM을 넣지 않는다**: 머리말 읽기가 모두 BOM 뒤의 `---`를 알아보지 못한다. |
| 줄 끝 | 읽기는 LF와 CRLF를 모두 받는다. 앱이 고칠 때는 대체로 파일의 줄 끝을 따르지만, 코멘트 덧붙이기·답 넣기는 LF만 쓴다(§6). 새 파일은 LF로 쓴다. |
| hash | `sha256(파일 글자를 UTF-8로).hex` 앞 16자 (`fsutil.ts` `hashOf`). 고치기 API의 `baseHash`가 이 값이다. 파일이 없으면 `''`. |
| 쓰기 | 같은 폴더에 `.<이름>.<8 hex>.tmp`로 쓴 뒤 이름을 바꾼다(`writeAtomic`). 심볼릭 링크는 따라가지 않고 링크 자리를 바꾼다(예외: `references.bib`가 `.bib`를 가리킬 때). |
| 날짜·시각 | 로컬 시각. 날짜 `YYYY-MM-DD`, 시각 `HH:MM`, 함께 쓸 때 `YYYY-MM-DD HH:MM`. YAML의 기본 스키마가 이것을 글자로 둔다. |
| 감시 | 이름이 `.`으로 시작하는 경로는 감시하지 않는다(`watcher.ts`). |
| 백업 사본 | 백업 동기화가 `<이름>.github-YYYYMMDD<확장자>`를 원본 옆에 둘 수 있다(`backup.ts`). 일지와 코멘트는 읽지 않고, 맡긴 일은 "백업 사본"이라는 진단으로 보인다(`fsutil.ts` `isBackupCopy`). 원본과 합친 뒤 지운다. |

### 0.1 머리말 (`---`)

Markdown 파일 첫 줄의 `---`부터 다음 `---`까지를 YAML 머리말로 읽는다. 읽는 코드는 하나다: `packages/core/src/front-matter.ts`의 `frontMatter`(와 `stripFrontMatter` · `frontMatterEnd` · `frontMatterLines`). 서버·화면·`agent:status`가 모두 이것을 쓴다.

- 여는 줄과 닫는 줄은 `---`이고 뒤 공백·탭은 괜찮다. `----`, `---x`는 닫는 줄이 아니다.
- 닫는 줄 뒤는 줄바꿈(`\n`·`\r\n`)이나 파일 끝이다.
- 닫히지 않으면 머리말이 없는 것으로 본다(파일 전체가 본문).
- 파일 앞의 BOM은 받지 않는다.
- 빈 머리말(`---` 바로 다음 줄이 `---`)은 머리말로 보지 않는다.

진술의 머리(`core/block-header.ts`, §3.1)는 80줄 제한과 tex의 `% ---`가 있는 다른 형식이라 따로 읽는다.

**쓸 때:** 첫 줄은 정확히 `---`, 닫는 줄도 정확히 `---`(앞뒤 공백 없음), 닫는 줄 뒤에 줄바꿈, 80줄 이내, BOM 없음.

## 1. 연구 저장소의 배치

연구 저장소 하나 = 프로젝트 하나. 앱은 `<저장소>/workbench/`만 자기 폴더로 쓴다.

```
<저장소>/
  workbench/
    research.yaml        프로젝트 정보 (§2)            사람·에이전트·앱
    preamble.tex         예전 블록 컴파일 머리 (지금은 읽지 않음)  사람 (처음 한 번 만들어 줌)
    macros.tex           프로젝트 매크로               사람·앱(노트 복사 때 덧붙임)
    topics/<주제>/       주제 폴더 (§2.2, 쓰는 프로젝트만)  사람·에이전트·앱
      topic.yaml         주제 정보
      <폴더>/            이 주제가 주인인 연구노트 (§4.4)
    notes/<폴더>/        연구노트 (§4). 주제 폴더를 쓰면 주제 없는 노트만  사람·에이전트·앱
    calc/<폴더>/         계산 노트 (§4)                같음
    figures/             프로젝트 그림 (§8)            사람·앱
    log/YYYY-MM-DD.md    일지 (§5)                     앱·사람·에이전트
    tasks/<id>.md        맡긴 일 (§7)                  앱·에이전트
    proposals/<id>.md    에이전트의 제안 (§7.2)         앱
    outputs/<날짜-이름>/  작업물 (§17): 대화가 건넨 결과 · 데이터 · 그림 · 보고서  앱·에이전트(output_add)·사람
    decisions/<날짜-이름>.md  결정 (§13)               사람·에이전트
    rules/<이름>.md      프로젝트 규칙 (§13)           사람·에이전트
    operations/[<폴더>/]<이름>.md  운영 문서 (§13.1)     사람·에이전트
    comments/<대상>.md   코멘트·기록 (§6)              앱
    materials/           내려받은 PDF (안에 .gitignore `*`)  앱·사람
    STATUS.md            자동 요약 (§9)                앱만. 고치지 않는다
    .build/              컴파일 산출물 (.gitignore)     앱만
    .trash/              지운 노트 (15일 뒤 비움)       앱만
  statements/            진술 (블록 머리 형식)
```

- **주제 폴더 배치 (2026-10-13 결정 "연구 저장소 폴더").** `workbench/topics/`가 있는 프로젝트는 주제 폴더를 쓴다: 주제 정보는 `topics/<주제>/topic.yaml`(§2.2), 연구노트는 주인 주제의 폴더 안(§4.4). 없으면 예전 배치(주제는 `research.yaml`, 노트는 `notes/`)로 읽는다. 한 프로젝트 안에서 두 모양이 섞여 있어도 읽는다(옮기는 중인 저장소).
- 처음 만들 때(`Workbench.scaffold`) 없는 것만 쓴다: `research.yaml`(`title`·`question`·`started`), `preamble.tex`, `.gitignore`(`.build/`, `STATUS.md`), `figures/.gitkeep`, `log/.gitkeep`. 새 프로젝트 창에서 정한 것이 있으면 `summary` · `image` · `latex-template` · `output-formats` · `concepts`와 `rules/project.md`도 쓰고, `agent-status: true`를 켠다(명세 171, 2026-12-30~).
- `STATUS.md`는 새로 만든 `workbench/.gitignore`가 git에서 뺀다. 그 전에 만든 저장소는 각 연구 저장소의 `.gitignore`가 뺀다.
- `workbench/`가 git에 한 번도 들어가지 않았으면(`research.yaml`이 추적되지 않음) 앱이 첫 화면과 현황에 알리고, 「커밋하고 올리기」(`POST /api/researches/:rid/repo/workbench`)가 `.gitignore`에 `.build/` · `STATUS.md`를 채운 뒤 `workbench/` 안만 커밋해 올린다(10/30).
- 저장소 밖에 두는 것: 에이전트 고침 기록, 개념 색인, 그림 캐시, 앱 설정(§11).

### 1.1 저장소 맨 위 폴더 (2026-10-13~)

사람이 폴더를 열어 일할 때도 같은 자리에 같은 것이 있도록 맨 위 폴더를 여섯으로 맞춘다(2026-10-13 결정 "연구 저장소 폴더"). 앱은 맨 위 폴더를 만들거나 옮기지 않고 읽기만 한다(`apps/server/src/projectFolders.ts`). 에이전트가 폴더마다 어떻게 고치는지는 `STATUS.md` "폴더와 편집 규칙" 절에 보인다(§9). 저장소의 `AGENTS.md`가 더 엄하면 그것을 따른다.

| 폴더 | 무엇 | 에이전트가 고칠 때 |
|---|---|---|
| `workbench/` | 앱: 주제·노트·작업·결정·규칙·일지 | 이 문서대로. 해결 노트·확인한 노트·`accepted` 규칙과 결정은 허락받은 뒤 |
| `docs/` | 우리가 쓴 글: 설계·안내·원고·검토 보고(`reviews/`) | 저장소 규칙대로. 원고는 사용자가 요청할 때만 |
| `sources/` | 원자료와 받은 원본 | 고치지 않는다. 근거로만 쓴다 |
| `code-space/` | 패키지·스크립트·예제·테스트·모형 정의 | 저장소 규칙대로 |
| `data-space/` | 계산이 만든 그림과 데이터 | 손으로 고치지 않고 스크립트로만 다시 만든다 |
| `archive/` | 더 고치지 않는 보존본 (`날짜-이름/`) | 고치지 않는다 |

- `data-space/`는 스크립트가 다시 만드는 산출물이고, 대화가 사람에게 건넨 결과물 하나하나(판 · 건넨 대화 · 상태가 붙는 것)는 `workbench/outputs/`의 작업물이다(§17.1, 12/2).
- 여섯 밖의 폴더(그 연구에만 있는 것, 예: `biz-space/`)는 고유 폴더로 `research.yaml` `folders:`에 `"폴더 — 설명"` 한 줄씩 적는다(§2). 앱이 맨 위에서 읽는 진술 폴더 `statements/`는 적지 않아도 고유 폴더로 세고, 옮기면 앱이 못 찾으니 옮기지 않는다. 점으로 시작하는 폴더, `node_modules`, `__pycache__`는 세지 않는다.
- **표준 배치를 쓰기 시작한 저장소**(주제 폴더 `workbench/topics/`나 `folders:`가 있는 것)에서만 `agent:check`가 표준도 `folders:`도 아닌 맨 위 폴더를 경고한다. 예전 배치의 저장소는 경고하지 않고 `STATUS.md`에 "표준 밖"으로만 보인다.

## 2. `research.yaml`

YAML 지도 하나. 깨진 YAML이면 프로젝트가 "열 수 없음"으로 보이고(주제 목록만 `[]`로 넘어감), 앱은 이 파일을 고치지 않는다(409).

| 키 | 모양 | 없을 때 |
|---|---|---|
| `title` | 글자 | 저장소 폴더 이름 |
| `question` | 글자 (연구의 질문) | `''` |
| `summary` | 카드에 보이는 짧은 설명, 한 줄 80자까지 (명세 171, 2026-12-30~) | 없음 (카드는 `question`을 보인다) |
| `started` | `YYYY-MM-DD` | `''` |
| `agent-status` | `true`일 때만 `STATUS.md`를 쓴다 | 쓰지 않음 |
| `latex-macros` | 저장소 기준 경로 (있어야 함) | `workbench/macros.tex` |
| `latex-template` | 서식 id | 앱 기본 |
| `image` | `figure:<범위>/<파일>` 또는 저장소 안 그림 경로 | 없음 |
| `concepts` | 개념노트 id 목록 | `[]` |
| `topics` | 주제 목록 (§2.2). 주제 폴더면 id 한 줄씩 (순서) | `[]` |
| `task-format` | `2`일 때만 새 작업을 형식 2로 만든다 (§7.1, 2026-12-18~). 앱이 새로 만드는 프로젝트에는 처음부터 적는다(2026-12-25~). 있는 프로젝트는 사용자가 켠다 | 옛 형식으로 만든다 |
| `output-formats` | 에이전트가 만드는 형식 (명세 163, 2026-12-29~). `report`(md · tex · html · pdf) · `table`(csv · tsv) · `figure`(svg · png · tikz · pdf) · `slides`(html · tex) 가운데 고른 칸만. `auto`는 자동(에이전트가 고름). 모르는 값은 없는 것으로 읽고 파일에는 남긴다 | 앱 설정을 따름 |
| `folders` | 표준 밖 맨 위 폴더 `"폴더 — 설명"` 목록 (§1.1). 표준 폴더·하위 경로는 적지 않는다 | `[]` |
| `sources` | 자료 지도 (§2.1) | |

### 2.1 `sources`

| 키 | 모양 |
|---|---|
| `canon` | `"경로 — 설명"` 목록. 없는 경로·저장소 밖 경로는 버린다. |
| `manuscript` | `"경로.tex — 이름"` 하나 또는 목록. **`.tex`만** 받는다. 첫째가 메인 원고. 이름이 없으면 부모 폴더 이름. |
| `tasks` | 경로 하나. 그 파일에서 `상태`(`Status`) 열과 `내용`(`작업`·`항목`·`Task`) 열이 함께 있는 첫 Markdown 표를 읽는다. 없으면 `상태` 열이 있는 첫 표, 그것도 없으면 첫 표. 작업 표 위에 일정표 같은 다른 표가 있어도 된다. |
| `bib` | 경로 하나 또는 목록. 없으면 저장소 맨 위의 `*.bib`. 노트가 인용한 키가 여기 없으면 공유 라이브러리 `references.bib`에서 찾는다(화면의 인용 정보, Markdown 노트 PDF의 참고문헌은 그 항목만 뽑은 `library-refs.bib`). 저장소 밖 경로는 받지 않는다. |
| `materials` | 경로 하나 또는 목록. 그 폴더 바로 아래의 PDF · 발표 · 그림과 글 문서(`.md` · `.txt` · `.docx` · `.html` 등)만 참고 자료에 보인다. 코드(`.py` · `.jl` · `.ipynb` …)와 데이터는 빼고, 저장소 쪽 파일 나무에서 본다. |
| `reviews` | 폴더 목록. 안의 `.md` 중 머리말에 `status:`가 있는 것을 읽고(`sources/`·`archive/` 폴더는 건너뜀), `in-review`(옛 이름 `proposed`·`needs-review`·`needs-revision` 포함)만 "검토 대기"(사용자 차례)로 센다. `draft`·`in-progress`는 쓰는 중, `accepted`·`closed`·`superseded`는 끝난 것이다(`core/review-status.ts`). |

- 경로와 설명은 `—` 또는 `-` 앞뒤 공백으로 나눈다. 그래서 **경로에 ` - `나 ` — `가 있으면 거기서 잘린다.** 이름에도 `—`·` - `를 쓰지 않는다.
- Markdown 노트는 `manuscript`로 적지 않는다. `notes/`·`calc/`의 노트는 앱이 저절로 원고 후보에 넣는다.

### 2.2 `topics`

두 모양이 있고 한 목록에 섞여도 된다.

**주제 폴더 (2026-10-13~).** `research.yaml`에는 주제의 순서만 id 한 줄씩 적고, 주제 정보는 `workbench/topics/<id>/topic.yaml`에 둔다(`topics.ts`).

```yaml
# research.yaml
topics:
  - kempe
  - discharging

# workbench/topics/kempe/topic.yaml
title: Kempe 사슬
description: …
star: true
```

- `topic.yaml`의 칸은 아래 예전 모양과 같다. id는 폴더 이름이고 `id:`는 읽지 않는다. `title`이 없으면 id가 이름이다.
- 목록에 없는 주제 폴더도 `topic.yaml`이 있으면 뒤에 붙여 읽고, 앱이 주제를 고칠 때 목록 끝에 id를 적는다. `topic.yaml`이 없는 폴더는 목록에 적었을 때만 주제다(이름은 id, 앱이 빈 `topic.yaml`을 만들지 않는다).
- 같은 id가 예전 모양(`- id: …` 지도)으로도 적혀 있으면 `research.yaml` 것을 읽는다.
- 앱이 고칠 때: 주제 폴더의 주제는 `topic.yaml`을, 예전 모양은 `research.yaml`을 고친다(목록 순서는 늘 `research.yaml`). 주제 폴더를 쓰는 프로젝트에서 새 주제는 주제 폴더로 만든다. 주제를 지우면 `topic.yaml`을 지우고, 그 주제가 주인인 노트를 다음 주제의 폴더나 `notes/`로 옮긴 뒤 빈 폴더를 지운다.
- 주제를 고칠 때 보내는 `baseHash`는 주제 폴더가 있으면 `research.yaml`과 모든 `topic.yaml`을 함께 본 값이다(없으면 `research.yaml`의 hash 그대로).

**예전 모양.** `research.yaml` 안에 주제마다 지도로 적는다.

```yaml
topics:
  - id: kempe            # [a-z0-9][a-z0-9-]*, 없으면 제목에서 만든다
    title: Kempe 사슬     # 필수, 80자
    description: …       # 300자, 20줄
    parts: [docs/note/a.tex]
    blocks: [kempe-chains]   # 예전 블록 노트 소속 (읽지 않고 둔다, §3)
    manuscript: …
    done: true
    star: true
    preview: { text: …, image: figure:…, color: violet|blue|teal|orange|gray }
```

- 100개까지. 읽지 못하는 항목은 건너뛰고, 앱이 고칠 때도 그 자리에 둔다.
- 노트가 어느 주제에 속하는지는 **노트 쪽**에 적는다(§3 `topics:`, §4 `note.yaml` `topics:`). 앞의 것이 대표 주제다. 주제 폴더 안 노트는 그 폴더의 주제가 대표(주인) 주제다(§4.4).

### 2.3 쓸 때

- 앱은 YAML 문서로 읽어 해당 키만 고친다(`researchYaml.ts` `editResearchYaml`). 주석과 다른 키는 남는다.
- 예외: 메인 원고 지정(`mainNote.ts`)은 글자를 직접 넣는다. `sources.manuscript`를 흐름 목록(`[…]`)이나 `|`·`>`로 쓰면 앱이 고치지 못한다(409). 블록 목록으로 쓴다.

## 3. 블록 노트 없앰 (2026-10-27)

- 예전의 블록 노트(`workbench/blocks/<id>.md|.tex`, 파일 머리에 정보를 적은 노트 한 파일)는 2026-10-27에 없앴다. 모든 노트는 §4의 노트 폴더 하나다. 앱은 `blocks/`를 읽지 않고, `pnpm agent:check`가 남은 파일을 오류로 알린다.
- 옮기는 법: `blocks/<id>.md` → `topics/<주제>/<id>/note.md`, `blocks/<id>.tex` → `…/<id>/main.tex`(주제가 없으면 `notes/<id>/`). 머리를 떼어 `note.yaml`에 적는다: `title` → `name`, `status` `blocked` → `state: paused`(`resume-condition` → `resume`), `stopped` → `stopped`, `solved` → `done`, `topics`·`concepts`·`kind`·`description`·`star`는 같은 이름. 머리의 나머지(`created`·`parent`·`blocked-reason`·`grounds:` 등)는 본문 끝에 적어 둔다.
- 기록 `comments/block-<id>.md`는 `comments/note-<id>.md`로 옮긴다(Markdown 노트만 기록이 붙는다, §6). 맡긴 일의 `workbench/blocks/…` 경로는 새 본문 경로로 바꾼다. 진술의 `proofs:`는 노트 폴더 이름을 그대로 쓴다.
- 예전 일지의 블록 id 대상은 같은 이름의 노트로 연다(없으면 프로젝트). `research.yaml` 주제의 `blocks:`(예전 기록)는 읽지 않고 남아 있어도 그대로 둔다.

### 3.1 머리 형식 (진술 · 개념노트가 쓴다)

```
---                                   % ---
id: list-coloring                     % id: five-color
title: 목록 색칠로 넓히기              % title: 5색 정리
status: blocked                       % status: in-progress
parent: kempe-chains                  % created: 2026-09-30
blocked-reason: …                     % topics: [coloring]
resume-condition: …                   % ---
created: 2026-10-04                   \section{5색 정리}
topics: [kempe, coloring]
kind: check
description: |-
  꼭짓점마다 …
---
```

- `.md`는 `---` 사이, `.tex`는 `% ---` 사이(안의 줄은 모두 `%`로 시작). 첫 줄에서 시작하고 **80줄 안에서 닫아야** 한다.
- **YAML이 아니라 줄 단위로 읽는다**(`core/block-header.ts`). 키는 소문자·숫자·`-`만(`_` 안 됨). 값은 그 줄 하나이고, `"…"`로 감싸면 JSON으로 푼다. 목록은 `[a, b]` 또는 `a, b`.
- 여러 줄 값(`|`, `>`, `- ` 목록)은 아래 표에 없는 키에서만 읽는다. **표의 키는 한 줄로 쓴다**(예: `alternatives:`를 `- ` 목록으로 쓰면 `[]`로 읽힌다).

| 키 | 뜻 |
|---|---|
| `id`, `created` | 만든 뒤 바꾸지 않는다 |
| `title` | 제목 |
| `status` | `in-progress` · `blocked` · `stopped` · `solved`. 없거나 틀리면 `in-progress` |
| `blocked-reason`, `resume-condition` | `blocked`일 때 둘 다 필요 |
| `stopped-reason` | `stopped`일 때 필요 |
| `concepts`, `topics` | 개념 id·주제 id 목록 |
| `kind` | `proof calc theory check summary explore design` |
| `description` | 200자, 20줄 |
| `star` | `true` 또는 없음 |

- 그 밖의 키(예: `grounds:`)는 그대로 둔다. 앱이 머리를 고칠 때 바이트를 지킨다.
- 앱은 머리만 고치고 본문 바이트는 그대로 둔다. 상태를 바꾸면 그날 일지에 `상태` 기록을 남긴다.

## 4. 연구노트·계산 노트 (`notes/`, `calc/`, `topics/<주제>/`)

```
workbench/notes/<폴더>/
  note.md 또는 main.tex     본문 (둘 다 있으면 note.md)
  note.yaml                 노트 정보
  note-macros.tex           (복사로 만든 노트) 노트 폴더의 .sty 불러오기
  그 밖의 그림·.bib·\input 파일
```

- id는 폴더 이름이다. 앱이 만들 때는 이름을 ASCII로 줄인 40자(`slugOf`), 겹치면 `-2`, `-3`.
- **노트 정보는 `note.yaml`에만 적는다.** `note.md`의 머리말은 건너뛰고 아무 키도 읽지 않는다. (예전 블록 노트는 반대로 파일 머리에 적었다, §3.)

### 4.1 `note.yaml`

```yaml
name: Kempe 사슬로 다시 칠하기
description: 차수 5인 꼭짓점의 이웃을 …
topics: [kempe]
kind: summary
star: true
```

| 키 | 모양 |
|---|---|
| `name` | 보이는 이름. 없으면 폴더 이름 |
| `from` | 복사해 온 원고 경로 (앱이 씀) |
| `description` | 요약. 옛 키 `summary`도 읽는다(앱이 고치면 `description`으로 바꿈) |
| `state` | `paused` · `stopped` · `done`. 진행 중이면 키를 두지 않는다. 옛 `done: true`도 `done`으로 읽는다 |
| `resume` | `paused`·`stopped`일 때 다시 시작할 조건 (300자) |
| `topics`, `concepts` | id 목록 |
| `task` | 나온 작업의 id(`workbench/tasks/<id>.md`). `task`가 있고 `topics`가 없으면 작업 노트다: 그 작업의 「노트와 작업물」에 보이고, 주제와 「주제 없는 노트」에는 보이지 않는다. 폴더는 주제 없는 노트와 같다. 그 작업 파일이 없으면 앱은 이 칸을 읽지 않는다 |
| `kind` | `proof calc theory check summary explore design`. `calc/`는 없으면 `calc`. `none`은 분류 안 함 |
| `star` | `true` 또는 없음 |
| `checked` | 사용자의 확인. `at`(확인한 날)과 `hash`(그때 본문의 해시)는 개념노트 머리말과 같은 칸이다(§10.1). `leans` · `leansAt`은 아래 |

- 화면 상태: `paused`→멈춤, `stopped`→폐기, `done`→해결, 그 밖→진행.
- **기댄 글의 해시**(2027-01-02~, 명세 156 C30~C32): 사용자가 「확인함」을 누르면 앱은 그 노트의 본문이 링크한 노트 · 개념노트마다 그때의 본문 해시를 `checked.leans`에 적는다. 지금 본문의 해시가 적은 것과 다르면 화면이 「기댄 글이 바뀜」을 보인다. 확인한 날 안에 바뀐 글과 커밋하지 않은 고침도 잡힌다.

  ```yaml
  checked:
    at: 2027-01-02
    hash: ee242587833dc928
    leans:
      - note: workbench/topics/kempe/chain-swap/note.md   # 같은 프로젝트의 노트 (확인할 때의 저장소 기준 경로)
        hash: 5f0c6a1b9d2e4c77
      - note: workbench/topics/discharging/rules/note.md  # 다른 프로젝트의 노트면 그 프로젝트의 id를 함께
        project: five-color
        hash: 0c1d2e3f4a5b6c7d
      - concept: planar-graph                             # 개념노트의 id
        hash: 1b7e90c2a4d3f688
  ```

  - 노트의 주인 주제가 바뀌어 폴더가 옮겨 가도 같은 노트로 본다(`workbench/topics/<주제>/<노트>/`와 `workbench/notes/<노트>/`).
  - `leans`가 없거나 거기에 없는 글(옛 확인, 확인한 뒤에 생긴 링크, 읽지 못한 글)은 날짜로 견준다: 그 글의 「그 날까지의 마지막 커밋」과 지금 본문을 견준다. 그 날은 `leansAt`이 있으면 `leansAt`, 없으면 `at`이다.
  - `leansAt`은 `leans`가 없는 확인에서 에이전트의 제안을 승인해 `at`만 오늘로 옮길 때 앱이 앞의 날을 남기는 칸이다. `leans`가 있는 확인에서 제안을 승인하면 `leans`를 그대로 둔다. 어느 쪽이든 사용자가 「확인함」을 다시 눌러야 새로 적힌다.
  - 앱은 이 칸이 없는 옛 노트를 저절로 고쳐 쓰지 않는다. 이 칸을 모르는 옛 버전의 앱은 읽을 때 건너뛰고, 「확인함」을 다시 적을 때 이 칸을 빼고 적는다(그 뒤로는 날짜로 견준다).
  - 개념노트 머리말의 `checked`에는 이 칸을 적지 않는다.
- `note.yaml`이 깨지면 이름은 폴더 이름으로 넘어가고, 앱은 고치지 않는다(400).

### 4.2 원고로서의 노트

- 모든 노트가 원고 후보다. `research.yaml`에 적은 `.tex` 원고가 먼저, 그다음 노트들.
- 원고의 부분: `.tex`는 `\begin{document}` 뒤의 `\input{}`·`\include{}`(없으면 `\section{}`마다), `\appendix` 뒤는 부록. `.md`는 코드·`$$` 밖의 `#`·`##` 제목마다, `\appendix` 한 줄 뒤는 부록.
- 처음 500자 안의 `%!TeX program = …`이 컴파일 엔진을 정한다.
- 컴파일은 노트 폴더에 아무것도 쓰지 않는다. 산출물은 `.build/manuscript[-<키>]/`.

### 4.3 휴지통

- 지우면 폴더를 `workbench/.trash/<폴더>-<YYYYMMDDTHHMMSS>/`로 옮기고 `trash.yaml`(`name`, `from`, `at`)을 쓴다. 15일 뒤 목록을 읽을 때 비운다.
- `research.yaml` 글 어딘가에 경로가 나오는 노트는 지우지 않는다.
- 되살리면 원래 자리(`from`)로 간다. 주제 폴더에서 지운 노트는 그 주제 폴더가 없어졌으면 `notes/`로 간다. 이름이 겹치면 `-2`, `-3`.

### 4.4 주제 폴더 안 노트 (2026-10-13~)

주제 폴더를 쓰는 프로젝트(§1)에서는 연구노트를 주인 주제의 폴더에 둔다. 안의 모양은 위 `notes/<폴더>/`와 같다.

```
workbench/topics/kempe/
  topic.yaml
  recolor-five/          주인 주제가 kempe인 노트
    note.md
    note.yaml            topics: [kempe, discharging]
workbench/notes/
  scratch-ideas/         주제 없는 노트
```

- **주인 주제 = 놓인 폴더.** `note.yaml` `topics:`에는 주인 주제를 맨 앞에, 다른 주제를 뒤에 적는다. 주인을 빠뜨리거나 다른 순서로 적어도 폴더가 이긴다(`noteList.ts`).
- **같은 노트.** `topics/<주제>/<폴더>/…`와 `notes/<폴더>/…`는 같은 노트다(`core/comment-target.ts` `canonicalNoteFile`). 코멘트 대상(`note-<폴더>`, §6.1), 컴파일 폴더(`.build/manuscript-<키>`), 에이전트 고침 기록이 이 이름으로 이어지므로 주제를 바꿔 옮겨도 따라간다. 옛 경로로 부르는 API(열어 둔 화면, 일지의 대상)도 지금 자리의 노트를 읽고 쓰고, 화면은 열린 탭과 주소를 지금 경로로 바꾼다. 맡긴 일의 `references:` 같은 글 속 경로는 고치지 않는다.
- 그래서 **노트 폴더 이름은 `notes/`와 모든 주제 폴더를 통틀어 하나다.** 앱은 만들 때 겹치면 `-2`를 붙이고, `agent:check`는 겹친 것을 오류로 잡는다.
- **옮기기.** 앱에서 노트의 첫 주제를 바꾸면 노트 폴더를 그 주제의 폴더로 옮긴다. 첫 주제가 없거나 예전 모양의 주제면 `notes/`로 옮기고, 비게 된 주제 폴더(`topic.yaml`도 없는 것)는 지운다. 옮길 자리에 같은 이름이 있으면 아무것도 고치지 않고 409. 사람·에이전트가 옮길 때도 폴더를 통째로 옮기고(`git mv`) `note.yaml` `topics:` 맨 앞을 새 주인으로 고친다.
- **계산 노트.** 주제 폴더를 쓰는 프로젝트에서 앱이 새로 만드는 계산 노트는 연구노트와 같은 자리에 `note.yaml` `kind: calc`로 만든다. 지금 있는 `calc/` 노트는 그대로 읽고 앱이 옮기지 않는다(코멘트 대상이 `calc-<폴더>`라 옮기면 기록이 끊긴다).

## 5. 일지 (`log/YYYY-MM-DD.md`)

```
# 2026-09-30

## 09:40 · 상태 · discharging
진행 중 → 막힘

## 16:05 · 완료 · kempe-chains
식 (3.5)의 유일성 조건 적기
<!-- rw-todo: block-kempe-chains/c-20260929-1120 -->
```

일지는 **있었던 일**만 적는다(2026-10-16 "할 일 원본 하나"). 할 일의 지금 상태는 기록 파일(§6)이 정본이고, 일지에는 할 일을 끝낸 날 `완료` 한 줄이 남는다.

- 파일 이름이 날짜(`^\d{4}-\d{2}-\d{2}\.md$`)인 것만 읽는다.
- 기록 머리: `## H:MM · <종류> · <대상>`. `·`는 U+00B7. 종류는 `메모` · `할 일` · `상태` · `완료` 넷뿐(**한국어 글자로 찾는다**). 대상은 `연구`, 노트·원고 경로(예전 기록의 블록 id는 같은 이름의 노트, §3). 앱은 `할 일`을 새로 쓰지 않는다(아래 "예전 할 일").
- 다른 `#`·`##` 줄은 기록을 끝내고, 그 뒤 글은 다음 기록 머리까지 버린다. `###`부터는 본문이다.
- `완료`: 끝낸 할 일의 글. 다음 줄의 `<!-- rw-todo: <기록 대상>/<기록 id> -->`가 그 할 일 기록을 가리킨다(§6.5). 주제와 경로를 모르는 노트의 할 일은 대상이 `연구`다.
- **예전 할 일**(10/16 전): 본문 첫 줄이 `- [ ] ` 또는 `- [x] `인 `할 일` 기록. 앱은 프로젝트를 열 때(그리고 받기 뒤) **끝내지 않은 것**을 그 대상의 기록 파일로 옮기고 일지에서 뺀다. 대상은 `연구` → `project`, 노트 경로 → `note-<폴더>`·`calc-<폴더>`, 그 밖(원고·`.tex` 노트)은 `project`이고 글 끝에 ` (<원래 대상>)`을 붙인다. 기록 id는 일지의 날짜·시각(`c-YYYYMMDD-HHMM`)이다. 이미 기록과 이어진 줄(`rw-todo`, 또는 같은 시각·같은 글의 기록)은 빼기만 한다. 끝낸 것(`[x]`)은 있었던 일이라 그대로 두고 읽기만 한다. 사람·에이전트도 일지에 할 일을 쓰지 않는다: 할 일은 기록으로 적는다(MCP `record_add`는 질문·메모용이고, 사용자의 할 일은 사용자가 적는다).
- 할 일 글 앞머리의 `M/D` 또는 `YYYY-M-D`(뒤에 공백·`까지`·끝)를 마감으로 읽는다(기록의 할 일도 같다. 연도가 없으면 적은 날 기준).
- 앱은 기록을 파일 끝에만 덧붙인다. 기록은 파일 안의 차례(0부터)로 가리키고, 고칠 때 그 기록의 지금 글(`was`)이 같은지 본다(hash 대신).
- 에이전트 고침 검토에서 프로젝트 노트의 문단을 되돌리면 `상태` 기록을 덧붙인다: `에이전트 고침 되돌림 · <에이전트들> · "<되돌린 문단의 에이전트 글 앞 60자>…"`. 대상은 저장소 기준 노트 본문 경로다. 발췌의 줄바꿈·공백은 한 칸으로 줄인다. 일지 쓰기가 실패해도 되돌리기는 성공으로 두고 오류만 로그에 남긴다. 개념노트에는 프로젝트 일지가 없어 기록하지 않는다.
- `상태` 기록은 고치거나 지울 수 없다. `완료` 기록은 지우기만 된다.

## 6. 코멘트·기록 (`comments/<대상>.md`)

노트·PDF·원고에 단 메모·할 일·질문·지시·하이라이트. **노트 파일은 고치지 않고** 여기에 위치(인용·앞뒤 글·줄)로 붙인다.

앱에서 사용자가 메모를 쓰며 글에 `@claude` · `@codex` · `@gemini`(이름 없는 `@`는 기본 에이전트)를 적으면 그 기록은 `질문`으로 저장되고 그 에이전트가 답한다(2026-11-21). 파일 형식은 그대로이고, 누가 답할지는 본문의 `@이름`에서 읽는다. 에이전트가 쓴 기록(`by`)의 `@`는 부르는 것으로 보지 않는다.

### 6.1 대상 이름

`^[a-z]+(?:-[A-Za-z0-9._-]{1,160})?$`, `..` 없음.

| 대상 | 무엇에 |
|---|---|
| `project` | 프로젝트 전체 |
| `note-<폴더>`, `calc-<폴더>` | 노트 (주제 폴더 안 노트도 `note-<폴더>`, §4.4) |
| `paper-<PDF 이름>` | 자료 PDF |
| `paper-<bib 키>` | 지식 라이브러리의 논문 (§10.3, 11/29~). 키의 `:` · `+`는 `_`로 쓰고, 원래 키는 `rw-source: <키>.pdf`에 남는다 |
| `manuscript`, `manuscript-<키>` | 원고 PDF |
| `statement-<id>` | 진술 |
| `topic-<id>` | 주제 (주제 화면에서 적은 것, 10/15) |
| `flow-<id>` | 옛 흐름 점의 기록(10/15~11/11). 점을 없앤 뒤로는 새로 쓰지 않고, 있는 파일은 그대로 읽는다 |

### 6.2 파일

```
# 코멘트 · 논문 sample2007
<!-- rw-source: sample2007.pdf -->

> 연구 작업대 앱의 기록. … (안내문, 읽지 않음)

## c-20261001-1612 · 질문 · p.4
<!-- rw: {"rects":[[72,140.5,300,11]]} -->
> "the Kempe chain length bounds the cost of a swap"
- 상태: 대기

여기서 속도 상한이 격자 상수에 어떻게 의존하는지?

### 답 · claude · 2026-10-01 16:40
…
- 상태: 답함
```

- 기록 머리: `## <id> · <종류> · <위치>`. id는 `c-YYYYMMDD-HHMM`(겹치면 `-2`). `·` 앞뒤는 공백 하나.
- 종류: `메모` · `할 일` · `질문` · `지시` · `하이라이트`. `코멘트`와 모르는 종류는 `메모`로 읽는다. 누가 움직이는지로 가른다: 메모는 아무도, 할 일은 사용자, 질문은 에이전트가 답하고, 지시(10/15)는 에이전트가 하고 답한다(완료 조건·보고서가 필요한 큰 일은 맡긴 일로).
- 위치: `p.N`(PDF 쪽), `L<n>`(줄), `전체`.
- 상태 줄 `- 상태: <대기|답함|끝냄>`: 질문·지시는 셋 다, 할 일은 `대기`·`끝냄`, 메모는 완료했을 때만 `끝냄`(2026-11-21, 다시 열면 줄을 지운다), 다른 종류는 없음. 기록 안 어디에 있어도 되고 마지막 것이 이긴다.
- 정보 줄 `<!-- rw: {JSON} -->`과 인용 `> "…"`은 머리 바로 아래, 본문 글보다 앞에만 둔다.
  - JSON 키: `rects`(PDF 점, 왼쪽 위 기준 `[x,y,w,h]`), `color`(`yellow green blue pink`), `line`, `prefix`·`suffix`(각 32자), `quoteMultiline`, `unsorted`, `split`, `pinned`(위에 고정, 11/28: `true`만 쓰고 풀면 키를 지운다), `edit`·`editBase`, `part`·`partText`, `by`, `chat`, `todo`, `field`·`fieldHash`. 옛 논문 정리에서 옮긴 기록(§10.3)에는 `project`(어느 프로젝트에서 남겼는지), `created`(처음 남긴 시각, ISO), 자리가 있으면 `pageHeight`(쪽 높이, Zotero 좌표로 되돌릴 때), 바꿀 수 없던 자리면 `oldRects`(옛 값 그대로)가 더 있다. 앱은 읽기만 하고 고칠 때 그대로 둔다. 예전 할 일의 `journal`·`journalIndex`(10/16 전 일지 연결)는 읽기만 하고 새로 쓰지 않는다.
  - `by`는 그 기록을 쓴 에이전트 이름이다(10/15, 영어 소문자 · 숫자 · `-`, 20자까지, 예: `claude-code`, `codex`). 에이전트가 아니면 앱이 `src`를 적는다(10/21 "기록의 쓴 이"): `user`는 사용자가 앱에서 쓴 것, `app`은 앱이 저절로 남긴 것(개념노트 초안의 할 일 등). `by`도 `src`도 없는 기록은 2026-10-22 전 id(`c-20261021-…`까지)면 사용자가 쓴 것으로 읽고, 그 뒤 id면 앱 · MCP를 거치지 않고 파일에 직접 쓴 것이라 화면이 "작성자 없음"을 오류 색으로 보이고 `pnpm agent:check`가 오류를 낸다. 그래서 에이전트는 기록을 MCP `record_add`로 쓰고, 직접 써야 하면 정보 줄에 `by`를 적는다. 에이전트가 쓴 질문 · 지시가 `대기`면 **사용자 차례**다(앱에서 주황, 홈 "확인 필요"와 왼쪽 띠의 수에 셈). 사용자가 쓴 질문 · 지시도 마지막 글이 에이전트의 답이고 그 뒤로 사용자가 이어 쓰지도 끝내지도 않았으면 사용자 차례로 센다(12/1 "닫기 전까지 점". 파일에 읽음을 적지 않고 답 순서와 상태에서 계산한다, 형식은 그대로). 에이전트 함(답 없는 질문 · 대기 중인 지시)에는 사용자가 쓴 것만 든다.
  - `chat`은 에이전트가 앱의 대화에서 쓴 기록의 그 대화 id다(12/28, 영문 · 숫자 · `-` · `_`, 64자까지, `by`와 함께만). 사용자가 그 기록에 단 글은 이 대화로 간다. 앱은 그 대화가 이 글을 썼는지 자기 기록으로 확인하고, 확인할 수 없으면 `chat`이 없는 기록과 같이 다룬다. 대화는 쓴 컴퓨터에만 있으므로 없을 수 있다. 에이전트가 쓴 메모에는 사용자가 `### 답 · 사용자 · …`을 달 수 있고, 그 뒤에 에이전트가 답한다. 메모라서 상태 줄은 적지 않으며, 마지막 글이 에이전트의 답이면 사용자 차례로 센다. 그 대화가 답 없이 끝나면 앱이 까닭을 `### 답 · 앱 · …`으로 단다. 사용자의 글 뒤에 이 줄이 마지막이면 그 메모도 사용자 차례다. 에이전트의 질문 · 지시도 같다: 상태가 `답함`이어도 완료로 보지 않는다.
  - `part`·`partText`는 적기 칸의 가리키기로 고른 화면 부위(피드백 모드와 같은 부위 이름, 바깥부터 ` › `로 잇는다)와 그 부위의 글자(10/15). 노트 본문 앵커가 아니라서 다시 찾지 않는다.
  - `edit`(`질문` · `수정`)은 고침 검토의 바뀐 곳에서 물은 질문이다(10/14). 인용은 물을 때의 지금 문단, `editBase`는 고치기 전 글의 앞 200자. `수정`은 그 문단을 다시 고쳐 달라는 것: 에이전트는 `note_edit`로 다시 고치고(검토 대상으로 남음) 무엇을 바꿨는지 답을 단다(MCP `record_answer`).
  - `todo`는 같은 파일의 할 일 id(`c-…`)다(10/19 결정 "할 일에 에이전트에게"). 그 할 일에 대해 사용자가 물은 질문 · 지시에만 붙고, 화면은 그 기록들을 할 일 아래 대화로 모아 보인다. 에이전트는 MCP `record_list` · `pnpm agent:records`에서 그 할 일의 글을 함께 받는다(`todo: { id, body }`). 답은 다른 질문 · 지시와 같이 그 기록 아래에 단다.
- 답: `### 답 · <누가> · YYYY-MM-DD HH:MM` 아래 본문, 그리고 상태 줄. 답은 여럿 이어질 수 있고 적힌 차례대로 대화로 읽는다. `<누가>`가 `사용자`이면 사용자가 앱에서 이어 쓴 글이다(10/15).
- 본문의 줄이 `#`, 상태 줄, 정보 줄처럼 보이면 앞에 `\`를 붙여 쓴다.
- 종류 바꾸기(10/21): 사용자가 쓰고 답이 없는 메모 · 할 일 · 질문 · 지시는 고칠 때 종류를 바꿀 수 있다(할 일 · 바뀐 곳에 이은 질문은 그대로). 앱은 머리의 종류를 바꾸고, 상태 줄을 지운 뒤 메모가 아니면 `- 상태: 대기`를 정보 줄 · 인용 다음에 두며, `unsorted`를 뗀다.

### 6.3 쓸 때

- 새 기록은 파일 끝에 덧붙인다(hash 없음). 답도 hash 없이 그 기록 끝에 넣는다.
- 고치기·지우기는 파일 전체의 `baseHash`가 필요하다. 바꾸는 기록 밖의 바이트는 그대로 둔다.
- 답이 달린 기록은 사용자가 답도 함께 지워진다는 것을 확인한 뒤에만 지운다.
- 에이전트가 질문에 답하거나 지시를 마쳤을 때: 그 기록 끝에 `### 답 · <이름> · <시각>`과 본문, `- 상태: 답함`을 덧붙인다. 다른 기록은 고치지 않는다.
- 사용자가 질문 · 지시 아래에 이어 쓸 때(10/15): 그 기록 끝에 `### 답 · 사용자 · <시각>`과 본문, 상태 줄을 덧붙인다. 사용자가 쓴 기록이면 `- 상태: 대기`(다시 에이전트 차례), 에이전트가 쓴 기록(`by`)이면 사용자가 답한 것이라 `- 상태: 답함`.
- 에이전트가 사용자에게 물을 때(10/15): 새 질문 기록을 정보 줄에 `by`를 넣어 덧붙인다(MCP `record_add`). 노트의 한 곳을 물으면 그 글을 인용으로 붙인다.
- **GitHub에 올리기(10/15):** 맥의 앱은 기록을 쓴 뒤(더하기 · 고치기 · 지우기 · 상태 · 답 · 이어 쓰기 · 분류 · 하이라이트, MCP 포함) 30초 조용하면 `workbench/comments/`와 일지 `workbench/log/`만 커밋해 푸시한다(일지 메모와 할 일 옮기기도 `log/`를 고친다, 10/18). 커밋 메시지는 `Add comments from the research workspace app`(GitHub에서도 바뀐 파일을 합친 커밋은 끝에 ` (merged with GitHub)`). 경로 밖 파일은 올리지 않는다. GitHub가 앞서 있으면 그 위에 기록 파일만 얹은 커밋을 올리고, 맥에만 있던 커밋이 모두 `comments/`·`log/` 안이면 맥의 브랜치를 그 커밋으로 옮긴다(`git reset --keep`, 저절로 받기가 막히지 않게). 클라우드 에이전트가 같은 파일에 답을 덧붙였으면 `git merge-file`로 합쳐 보고, 부딪히면 아무것도 바꾸지 않고 오른쪽 사이드바 기록에 실패 한 줄을 띄운다. 그래서 클라우드에서 기록 파일을 고칠 때도 다른 기록의 줄은 건드리지 않고 덧붙이기만 한다. 예제 모드는 올리지 않는다.

### 6.4 위치 다시 찾기

인용이 있고 쪽이 없는 기록은 읽을 때마다 원본에서 `prefix+quote+suffix`, 안 되면 `quote`를 저장된 줄에서 가장 가까운 곳으로 찾는다. 못 찾으면 "잃음"으로 보인다. 파일에 다시 쓰지는 않는다.

### 6.5 할 일 (2026-10-16 "할 일 원본 하나")

- 할 일의 정본은 이 기록 파일이다. 적을 때 일지에는 쓰지 않는다. 할 일은 `project`·노트·주제에 적는다.
- `끝냄`으로 바꾸면 앱이 그날 일지(§5) 끝에 `완료`와 `<!-- rw-todo: <대상>/<id> -->`를 덧붙인다. 기록과 일지를 함께 쓰고, 일지 쓰기가 실패하면 기록도 되돌린다(되돌리기 전에 바깥에서 바뀐 글은 보존하고 부분 저장을 알린다). 다시 `대기`로 바꾸거나 글을 고치거나 지워도 지난 `완료`는 그대로 둔다(있었던 일).
- 끝내지 않은 할 일은 사이드바 기록 옆 수, 첫 화면 할 일, 홈·작업 탭 달력의 마감, STATUS "할 일" 절, 한눈에 표가 모두 이 파일에서 읽는다(서버 `todos.ts openTodos`, 요약 `GET /api/researches/:rid`의 `todos`). 차례는 마감이 이른 것부터, 마감이 없으면 먼저 적은 것부터.

### 6.6 보관 (`comments/archive/<대상>.md`, 2026-11-23 "보관으로 옮기고")

오래된 완료 기록은 지우지 않고 `comments/archive/<대상>.md`로 옮긴다. 형식은 기록 파일과 같다(머리 · `## c-…` 덩어리 그대로).

- 옮기는 것: 완료 기록(상태 `끝냄`, 그리고 에이전트가 물은 것에 사용자가 답한 `답함`. 그 답을 받은 대화가 답 없이 끝난 것은 빼고) 가운데 마지막 글(기록을 쓴 때, 답이 있으면 마지막 답)에서 90일이 지난 것. 할 일과 그 할 일에 대해 물은 기록은 한 묶음이라, 모두 옮길 수 있을 때만 함께 옮긴다.
- 언제: 사용자가 기록 목록 맨 아래 「보관」에서 「보관으로 옮기기」를 누를 때만. 앱이 저절로 옮기지 않는다. 한 프로젝트의 완료 기록이 200개를 넘고 옮길 것이 있으면 알림 종이 소식으로 권한다.
- 읽기: 기록 목록 · 수 · `record_list` · `pnpm agent:records` · STATUS는 `comments/` 바로 아래만 읽으므로 보관한 것은 빠진다. 화면의 「보관 n」에서 읽기 전용으로 보고 「꺼내기」로 원래 파일에 되돌린다. 에이전트는 이 폴더를 직접 고치지 않는다.
- 옮길 때 보관 파일을 먼저 쓰고 원래 파일에서 뺀다. 사이에 멈추면 기록이 두 곳에 남고, 다음에 옮길 때 원래 파일에서만 빠진다(id로 겹침을 가린다). 다 꺼낸 보관 파일은 지운다.

## 7. 맡긴 일 (`tasks/<id>.md`)

규칙 문서는 [agent-delegated-work.md](agent-delegated-work.md). 여기서는 형식만 적는다.

- 파일 이름: `^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*\.md$`.
- 머리말: §0.1의 "쓸 때" 모양. 최소 한 줄.
- **모르는 형식 · 머리말 오류는 읽기 전용이다 (2026-12-18~, 명세 105).** 아래 가운데 하나라도 해당하면 그 일은 목록에 「읽기 전용」으로 남고, 오류 위치(파일 · 줄 · 이유)가 함께 보인다. 앱은 그 파일의 내용을 풀지 않고(제목만 읽는다), 그 파일에 쓰지 않는다.
  - `format` 칸이 있고 값이 `1` · `2`가 아니다. 옛 형식(이 절의 형식)은 `format` 칸이 없다. `format: 1`은 옛 형식으로 읽는다. `format: 2`는 형식 2로 읽는다(§7.1).
  - YAML 머리말이 없거나 깨졌다.
  - 아래 표의 모양에 맞지 않는 칸이 있다(모르는 `state` 값 포함).
  - 머리말 오류는 앱 안 프로젝트 대화의 에이전트가 Edit으로 머리말만 고칠 수 있다(2027-01-02~, 옛 형식만). 받는 조건은 `docs/agent-delegated-work.md` §3.3이다.
- **형식 2 작업은 이 절의 쓰기 길을 쓰지 않는다 (2026-12-18~, 명세 106).** 판단 · 답 · 다음 지시 · `kind`가 있는 보고는 옛 형식 작업만 받고, 형식 2 작업에는 409로 거절하며 파일을 그대로 둔다. 형식 2의 쓰기는 §7.1이다. 「지금」 줄(`checkpoint`)은 두 형식에 다 쓴다.
- **쓰기 검사.** 서버의 모든 쓰기 길(판단 · 답 · 다음 일 · 보고 · 지금 상태, HTTP와 MCP)은 먼저 형식을 검사해 읽기 전용 작업이면 422로 거절한다. 저장 직전에 파일을 다시 읽어 형식과 해시를 한 번 더 검사하고, 그새 바뀌었으면 쓰지 않는다(형식이 바뀌었으면 422, 내용만 바뀌었으면 409).
- **모르는 선택 칸.** 아래 표에 없는 맨 위 칸은 읽지 않고 그대로 둔다. 쓴 뒤에도 값이 같아야 하고, 같게 둘 수 없으면 쓰지 않는다(409).

| 키 | 모양 |
|---|---|
| `title`, `task` | 필수, 비지 않은 글자 |
| `state` | 필수: `working` · `proposed` · `result` · `done` · `paused` · `stopped` |
| `topic`, `agent`, `created`, `end-condition`, `avoid`, `result-at`, `conclusion`, `checkpoint`, `checkpoint-at` | 글자 또는 비움. **숫자는 안 된다**(`topic: 123` 오류, 따옴표로 감쌈) |
| `priority` | `1` 먼저 · `2` 보통 · `3` 나중 (2026-10-13~). 없으면 보통. 그 밖의 값은 오류. `STATUS.md` 맡긴 일 절이 이 순서로 보인다 |
| `end-check` | `pass` · `fail` · `unknown` |
| `references`, `outputs` | 글자 목록 |
| `proposal` | `state: proposed`일 때 필수: `{end-condition: [글자…], reason: 글자}` |
| `flow` | 없앰(2026-11-11). 옛 흐름 점을 가리키던 칸으로, 남아 있어도 읽지 않는다. 질문의 답을 찾는 일은 맡긴 일이 아니라 흐름(§16)의 시도로 한다 |
| `ask` | 3개까지: 글자 또는 `{q, options?: [글자]}` |
| `kind` | (맡기기 요청에만, 파일에는 없다) 만들 작업 점의 종류 `calc` · `analytic` · `proof` · `literature`, 비우면 `calc` (2026-10-30~) |
| `next` | 글자 또는 `{task, end-condition?, started?, dropped?}` |
| `issues` | 글자 또는 `{text, impact?, next?: 양의 정수}` |
| `answers` | `{n, answer, note?, at?}` (앱이 씀) |
| `judged` | `{verdict: approve|send-back|pause|discard, note?, at?, seconds?}` (앱이 씀) |
| `check` | `{machine?, repro?, human?}` |

- 본문의 `## 요약과 결론`, `## 근거`는 관례이고 앱이 읽지 않는다.
- 앱은 머리말만 다시 쓰고(주석은 남음) 본문 바이트는 그대로 둔다. 판단·답·다음 일은 파일 전체의 `baseHash`가 필요하다. 이 셋은 사용자만 한다: 에이전트 이름표(`x-rw-agent`)가 붙은 요청은 403이다(2026-12-22~).

### 7.1 형식 2 (`format: 2`, 2026-12-18~, 명세 106)

설계의 정본은 `.agents/specs/102-flow-reports-design.md` 절 1–5 · 7 · 11이다. 앱은 형식 2 파일을 읽고 상태를 계산하며, 에이전트의 보고와 실행 기록, 사용자의 판정 · 1절 · 5절 · 확인 · 닫기를 받아 쓴다. 사용자가 쓰는 화면은 아직 없다(명세 107 PR 2).

- **스위치.** `workbench/research.yaml`에 `task-format: 2`가 있는 저장소만 새 작업을 형식 2로 만든다(§2). 없으면 새 작업은 옛 형식이고, 형식 2 보고로 작업을 만들지 않는다(409). 앱이 새로 만드는 프로젝트는 처음부터 켜져 있다(2026-12-25~). 있는 프로젝트는 두 기기의 앱이 모두 형식 2를 읽는 판이 된 뒤에 사용자가 켠다.
- **작업 만들기.** id 규칙은 옛 형식과 같다(`slug` → 제목의 영어 낱말 → `task-<해시>`, 겹치면 `-2`. 작업 파일이 없어도 `<id>.runs.jsonl`이나 `data-space/task-runs/<id>/`가 남아 있으면 겹친 것이다). 사용자가 만든 작업은 적은 글이 1절에 들어가고 `plan-by: user`다. 에이전트가 `task_add`로 만든 작업은 `plan-by: agent`다. 앱 안 대화의 첫 보고나 첫 실행 기록이 만든 작업은 `plan-by: none`이고 `chat`에 그 대화 id를 적는다. 「프로젝트 + 대화」마다 작업은 하나다.

- **본문은 다섯 절이다.** 절 머리는 줄 맨 앞의 `## 1.` … `## 5.`이고 앱은 번호만 본다(뒤의 글은 보지 않는다). 코드 울타리(```` ``` ```` · `~~~`) 안의 줄은 절 머리가 아니다.
  - 1 목표 · 완료 조건 · 계획(사용자 구역) · 2 결론(요약. 주장은 머리말 `claims`) · 3 과정 · 4 미확인 · 남은 일(남은 일은 머리말 `next`. 옛 글의 제목은 「남은 문제 · 다음 일」이고, 앱은 절을 번호로 읽는다) · 5 사용자 의견(사용자 구역). 2–4절과 주장의 문장도 사용자가 앱에서 고칠 수 있다(2026-12-29~). 보고가 사용자가 쓴 문단을 바꾸면 그 문단은 그대로이고 제안이 앱 설정 폴더에 남는다.
  - 다섯 절이 한 번씩 1 → 5 차례로 있어야 한다. 없거나 겹치거나 차례가 다르면 앱은 절을 풀지 않고 까닭(`sectionsError`)을 알린다. 그 작업은 목록에 남고 머리말(주장 · 상태)은 읽힌다.
- **상태는 저장하지 않는다.** 앱이 읽을 때마다 머리말에서 계산한다(대표 상태 여덟과 「내 차례 사유」 목록, `packages/core/src/task-status.ts`). 파일에 `state`가 있어도 읽지 않는다.
- **머리말.** 모양이 틀린 칸이 있으면 옛 형식과 같이 읽기 전용이 된다.

| 키 | 모양 |
|---|---|
| `format` | `2` |
| `title` | 필수, 비지 않은 글자 |
| `topic`, `agent`, `created`, `chat`, `checkpoint`, `checkpoint-at`, `plan-confirmed-at`, `result-at`, `end-confirmed-at` | 글자 또는 비움. `chat` = 담당 대화 id |
| `priority`, `references`, `outputs` | 옛 형식과 같다 |
| `plan-by` | `none` · `agent` · `user` (1절을 누가 채웠나). 칸이 없으면 `user`로 읽는다. `none`은 완료 조건을 비운 작업이다: 승인을 기다리지 않고, 보고한 뒤에도 「진행 중」이다(2026-12-29~) |
| `plan-from` | 1절에서 에이전트의 제안이 시작하는 줄(첫 글줄이 0, 2026-12-28~). 다시 제안할 때 그 위의 글을 남긴다. 사용자가 1절을 확인하면 지운다. 없거나 그 줄이 소제목이 아니면 앱이 적은 「완료 조건 / 계획」 꼴의 마지막 자리를 쓰고, 그것도 없으면 있는 글을 모두 남긴다 |
| `closed` | `{kind: pause|drop|done, at, note?}` (사용자가 닫음) |
| `next` | 글자 또는 `{task, end-condition?, started?, dropped?, near?, gap?, rests?: [주장 id], first?}`. 뒤의 넷은 주제 탐색 후보의 칸 |
| `claims` | 주장 목록. 아래 |
| `types` | 작업의 유형 목록: `explore` 탐색 · `verify` 검증 · `explain` 규명 · `improve` 개선. 맨 앞이 종료 기준을 정한다 (이 줄부터 `follows`까지 2026-12-30~, 명세 180. 지금은 읽기만 한다) |
| `goal-result` | `met` 달성 · `unmet` 미달성 · `undecided` 판단 유보. 작업 상태와 따로다 |
| `questions` | 사용자가 정할 물음: `{id, text, at?, options?: [글자], state?, answer?, answered-at?}`. `state`는 `answered` · `later`(나중에 정하기) · `more`(근거를 더 요청함) · `skip`(정하지 않아도 됨)이고, 없으면 답을 기다린다 |
| `frozen` | 동결 기록: `{at, conclusion, why, limits?, claims?: [주장 id]}`. `why`는 그 결론이 그 자체로 완결된 이유다 |
| `follows` | 이은 앞 작업: `{task, why}`. `why`는 `extend` 추가 연구 · `recheck` 재검증 · `correct` 정정. 「정정됨」은 앞 작업에 적지 않고 이 칸에서 계산한다 |
| `task`, `end-condition`, `avoid`, `conclusion`, `issues`, `judged`, `state`, `check`, `end-check`, `ask`, `answers`, `proposal` | 형식 2에서 본문 · 주장으로 옮겼거나 없앤 칸. 파일에 있어도 읽지 않고 그대로 둔다 |

- **주장 하나.** `{id, statement, block?, evidence, uses?, tried?, condition?, negative?, question?, from?, verdict?, reason?, judged-at?, sent-at?, mark?, history?, replaced-by?}`.
  - `id`는 `C-01` 꼴이고 한 작업 안에서 겹치지 않는다. `statement`는 필수다. `evidence`는 필수인 목록이고 비어도 된다. 근거 하나는 `{kind, ref?, note?, level?}`다. `level`은 문헌 근거의 확인 수준(`full` 원문 확인 · `abstract` 초록만)이고 `kind: lit`에만 적는다. 다른 근거의 `level`과 모르는 값은 오류다(2026-12-18~).
  - `uses`(2026-12-23~)는 이 주장이 기댄 다른 정리의 목록이다: `{theorem, conditions: [{condition, why}]}`. `theorem`은 블록의 이름표나 정리의 이름이고, 조건마다 여기서 성립하는 까닭을 적는다. `tried`(2026-12-23~)는 막힌 길의 목록이다: `{at, method, why, evidence?}`. `evidence`(실행 id · 반례 · 오류)가 있으면 근거로 확인한 실패, 없으면 근거 없이 그만둔 것이다.
  - 근거 하나는 `{kind, ref?, note?}`이고 `kind`는 `run`(계산, `ref` = 실행 id) · `lit`(문헌) · `reason`(추론) · `user`(사용자 판단) 넷뿐이다. 다른 값은 오류다.
  - `block`은 이 주장이 확인하는 노트 블록의 이름표(소문자와 숫자 다섯 글자, `rw-claim`)다. `replaces`로 바꾼 새 주장에 앱이 그대로 옮긴다(2026-12-22~).
  - `negative`는 `true` · `false`이고 뜻은 「안 됨」(부정 결과) 하나다.
  - `verdict`는 `approve` · `send-back` · `pause` · `discard` · `reject`(기각, 2026-12-30~, 지금은 읽기만 한다. 이 값을 모르는 옛 앱에서는 그 작업이 읽기 전용이 된다). `discard-why`는 폐기 이유다: `direction` · `off-question` · `duplicate` · `method-error` · `bad-data`. 판정이 `discard`일 때만 읽는다. `from`은 `{chat, turn?}`. `mark`는 `{version, at?, items: [...], more?: [...]}`(판정 때의 지문, 아래).
  - `history`는 `{verdict, reason?, at, sent-at?, ended-at, by: rereport|replaced|rejudge, edited?}` 목록이다. `edited: true`(2026-12-29~)는 사용자가 문장을 고쳐 내려간 판정이고 `by`는 `rejudge`다. 주장의 `edited-at`은 사용자가 문장을 고친 때이고, 에이전트가 그 주장을 다시 보고하면 지운다. `statement-by: user`(2026-12-30~)는 사용자가 고친 문장이라는 표시다. 지우지 않으며, 이 표시가 있으면 앱은 에이전트의 보고가 그 문장을 바꾸는 것을 거절한다.

- **에이전트의 보고 (`POST /api/researches/:rid/task-reports`, MCP `task_report`에서 `kind` 없이).** 보낸 칸만 고친다.
  - 칸: `taskId?` · `chat?`(MCP 입구가 붙이는 앱 안 대화 id) · `baseHash?` · `title?` · `slug?`(둘은 만들 때만 읽음) · `plan?{goal, endCondition[], plan}` · `summary?`(2절) · `process?`(3절) · `issues?`(4절) · `claims?{add[], update[]}` · `next?[]` · `outputs?[]`. 다른 칸은 400이다(판정 · 지문 · `from` · `plan-by` · 상태 · 옛 `kind` · `conclusion` 등).
  - 보낸 절은 그 절 본문을 통째로 바꾸고, 빈 글은 그 절을 비운다. 1절과 5절의 바이트는 바뀌지 않는다. 보낸 글이 절의 틀을 깨면(줄 맨 앞의 `## 1.` … `## 5.`, 닫지 않은 코드 울타리) 400이다. 서버는 쓰기 전에 다섯 절의 글이 있어야 할 글과 바이트로 같은지 견준다(2026-12-22~). 작업을 만들 때 1절에 적는 글도 같다.
  - 주장 id는 서버가 `C-01`부터 매긴다. `claims`는 하나라도 실패하면 아무것도 저장하지 않는다. `update`는 `id`와 보낸 에이전트 칸(`statement` · `evidence` · `condition` · `negative` · `question`)만 고친다.
  - `uses`는 `{theorem, conditions: [{condition, holds, why}]}`로 보내고, `holds`가 거짓인 조건이 하나라도 있으면 보고 전체를 거절한다. `tried`는 더하기만 한다: 앞의 것은 바뀌거나 빠지지 않고, `tried`만 보낸 `update`는 주장의 판정과 상태를 바꾸지 않는다.
  - 판정한 주장을 고칠 때: `verdict: send-back`인 주장을 고치면 판정 칸(`verdict` · `reason` · `judged-at` · `sent-at` · `mark`)이 `history`로 내려가고(`by: rereport`) 판정 대기가 된다. 다른 판정은 판정과 `mark`를 그대로 둔다. `add`의 `replaces`는 옛 주장에 `replaced-by`를 적고, 옛 판정이 `send-back`이면 `history`로 내린다(`by: replaced`).
  - 아직 전달하지 못한 의견(`send-back`인데 `sent-at` 없음)이 있는 주장을 에이전트가 그 의견을 읽지 않은 채 고치거나 바꾸면 409이고 아무것도 쓰지 않는다. 답의 `error`에 의견의 글과 다시 보낼 `baseHash`가 있다. 그 `baseHash`(또는 `task_read`의 `v2.reportHash`)로 다시 보내면 받고, 그때를 `sent-at`으로 적어 `history`로 내린다. 의견의 글 없이 돌려주는 해시(보고의 응답 · 다른 409의 `currentHash`)는 판정 마디가 지금 값이 아니어서 의견을 읽은 것으로 치지 않는다(2026-12-22~).
  - `plan`은 사용자가 확인하기 전(`plan-by: none` · `agent`)에만 받는다(2026-12-28~, 그 전에는 `none`일 때 한 번): 1절에 「목표 / 완료 조건 / 계획」 소제목으로 적고 `plan-by: agent`로 바꾼다. 다시 보내면 앞의 제안만 바꾸고, 그 위에 사용자가 적은 글은 남긴다. `plan-by: user`면 409다.
  - `next`는 에이전트의 제안 목록을 통째로 바꾼다. 사용자가 시작하거나 뺀 항목(`started` · `dropped`)은 남는다.
  - `result-at`은 에이전트 구역(2–4절 · 주장의 에이전트 칸 · `next` · `outputs`)이 바뀌어 저장될 때만 적는다. `plan`만 보낸 보고와 실행 기록은 적지 않는다.
  - `baseHash`는 작업의 `v2.reportHash`다(파일 해시가 아니다). 네 마디를 점으로 이은 글이고 첫 마디가 에이전트 구역, 뒤 셋이 1절 · 5절 · 판정이다. 서버는 첫 마디만 충돌로 본다(409, 지금 값을 `currentHash`로 돌려준다). 뒤 마디가 다르면 저장하고 응답의 `userChanged`(`plan` · `opinion` · `verdicts`)로 알린다. `baseHash` 없이는 빈 절 · 빈 `next` · `outputs` 채우기와 `claims.add` · 첫 `plan`만 된다.
  - 닫은 작업(`closed`)의 보고는 409 「사용자가 닫음」이다.
  - 응답: `{taskId, hash, claimIds[], userChanged?}`.
- **사용자가 쓰는 것 (명세 107).** 에이전트 이름표(`x-rw-agent`)가 붙은 요청은 모두 403이다. `task-format: 2`를 켠 저장소의 형식 2 작업에만 쓴다(그 밖에는 409). 앞은 모두 `/api/researches/:rid/tasks/:id`다.
  - `GET …/marks` → `{hash, status, claims: [{id, seen, result?, text?, items[], drift?[]}], delivery}`. `seen`은 지금 주장과 근거, 그 주장의 판정의 지문이다. `result`(`match` · `changed` · `unable`)와 항목의 `now` · `why` · `text`는 승인한 주장에만 있다. `drift`(2026-12-22~)는 계산 근거의 실행이 `out` · `in`에 적은 해시와 지금 파일이 다른 것 `{run, text}`이다. 판정과 상관없이 알리고 상태와 판정에 쓰지 않는다. 해시가 없는 것 · 짧은 `in` 해시 · 폴더 · 이 기기에 없는 파일 · 같은 번호의 실행이 둘인 것은 견주지 않는다. `status`는 이 비교까지 본 상태다(`GET …/tasks/:id`의 상태는 지문을 보지 않는다). 파일에 아무것도 쓰지 않는다.
  - `POST …/claims/:cid/verdict` `{verdict, reason?, seen}` → `{task, delivery}`. `seen`이 지금과 다르거나 해시하는 동안 그 주장 · 근거가 바뀌면 409다. 그 주장의 판정이 다른 화면에서 바뀐 것도 409이고, 다른 주장의 판정은 막지 않는다(2026-12-30~). `send-back`은 `reason`이 꼭 있어야 한다. 앞 판정이 있으면 `history`로 내린다(`by: rejudge`). 닫은 작업은 409다.
  - `PUT …/plan` `{text?, approve?, start?, baseHash}` → `{task, started?}`. `text`만 보내면 글만 쓰고 승인 상태는 그대로다(「저장」, 2026-12-29~). `approve: true`(「저장하고 승인」)거나 `text`가 없으면(「계획 승인」, 본문은 그대로) `plan-by: user`와 `plan-confirmed-at`을 적는다. `start: true`(「승인하고 시작」, 2026-12-28~)면 승인을 적은 뒤 맡은 대화(없으면 주 대화)에 시작하라고 한 번 보낸다. 받을 대화가 이 컴퓨터에 없거나 이미 승인했거나 닫은 작업이면 아무것도 쓰지 않는다(409). `started: false`는 승인은 적었지만 보내지 못했다는 뜻이다. 파일에 새 칸은 없다. `PUT …/opinion` `{text, baseHash}` → `{task}`(5절). `baseHash`는 `v2.reportHash`이고 그 절의 마디만 견준다. `PUT …/section` `{n: 2|3|4, text, was}`와 `PUT …/claims/:cid/statement` `{text, was}`(2026-12-29~)는 `was`(고치기 시작할 때 본 글)가 지금 글과 다르면 409다.
  - `POST …/end-confirm` `{baseHash}`(주장이 없고 보고가 있는 작업) · `DELETE …/end-confirm`(확인 취소: `end-confirmed-at`을 지운다) · `POST …/close` `{kind: pause|drop|done, note?}`(닫은 작업은 다른 `kind`로 바꿀 때만) · `POST …/reopen` · `PUT …/title` `{title, was}`(머리말의 `title`만. `was` = 고치기 시작할 때 본 제목, 지금과 다르면 409) → `{task}`. 주장의 판정 칸은 바뀌지 않는다.
  - 노트에 반영 (명세 109, 2026-12-23~): `POST …/to-note` `{file, baseHash, section?, claims: [{id, mark}]}` · `POST …/to-note-again` `{file, baseHash, claim: {id, mark}}` → `{hash, key}`. `file` = 노트 파일, `baseHash` = 그 파일의 해시, `section` = `GET /api/researches/:rid/note-sections?file=`이 준 차례(없으면 노트 끝), `mark` = 화면이 본 지문의 해시, `key` = 수정 검토의 이름. `format: md` 노트에만 쓴다. 쓰기 직전에 지문과 노트를 다시 견주고 하나라도 다르면 아무것도 쓰지 않는다(409). `GET …/notes` → 이 작업의 주장이 든 노트, `GET /api/researches/:rid/note-claims?file=` → 그 노트의 출처 링크와 상태. 둘 다 노트 본문에서 계산하고 저장하지 않는다.
  - 의견 전달: `send-back`의 의견을 10초 모아 담당 대화에 한 번에 넣고, 넣은 뒤에만 `sent-at`을 적는다. 대화가 일하는 중이면 차례가 끝난 뒤에 넣는다. 맡은 대화가 없거나 보관했거나 이 컴퓨터의 이 프로젝트에 없으면 넣지 않고 새 대화도 열지 않는다. `POST …/send-opinions` → `{task, delivery}`는 남은 의견을 지금 보낸다. `delivery`는 `none`(보낼 것 없음) · `waiting`(모으는 중이거나 차례가 끝나기를 기다림) · `unsent`(남음) · `no-chat`(받을 대화 없음)이다.
- **옛 형식 작업 옮기기 (명세 113, 2026-12-23~).** `POST /api/researches/:rid/task-converts` `{tasks[], start}` → `{chat}`(사용자만, 새 대화를 연다) · `POST …/tasks/:id/convert` `{chat}` → `{taskId, archived?, task}`(그 대화가 연 때 고른 작업만, 그 밖에는 403. MCP `task_convert`). `task-format: 2`가 없는 저장소와 끝남 · 중단은 409, 읽기 전용은 422다.
  - 원문은 바꾸기 전에 `workbench/tasks/archive/<id>.md`에 그대로 둔다. 새 글이 쓰기 검사를 모두 통과한 뒤에 둔다: 거절된 옮기기는 보관 사본을 남기지 않는다. 작업 목록은 이 폴더를 읽지 않는다.
  - 옮기는 자리: `task` · `end-condition` · `avoid` → 1절, `conclusion`(결론) → 2절, 본문 → 3절(`#` · `##` 제목은 낮춘다), `issues` → 4절, `next`는 머리말에 그대로. `plan-by`는 `user`이고 `proposed`만 `agent`다. `claims`는 만들지 않는다.
  - 본문에서 빼는 것은 앱이 옛 작업을 만들 때 넣은 글뿐이다: 본문 맨 앞의 안내 주석(「결과는 머리말…에 적는다」)과, 그 본문에서 아래에 글이 없는 `## 요약과 결론` · `## 근거` 제목. 다른 주석과 글이 있는 제목은 그대로 옮긴다.
  - 형식 2에 자리가 없는 칸(상태 · 보고한 때 · 판정 · 기계 검사 · 확인 요청 · 앱이 모르는 칸)은 3절 끝 「옮기기 전 기록」에 글로 남긴다. 옛 파일에 형식 2의 칸(`chat` · `claims` · `closed` · `plan-by` 등)이 있으면 그 값도 여기 「그 밖의 칸」으로 옮긴다.
  - 옮기고 이어서 일하는 대화는 3절을 보고할 때 옮긴 글과 「옮기기 전 기록」을 그대로 두고 그 아래에 덧붙인다(`task_report`의 `process`는 절을 통째로 바꾼다). 서버는 이것을 검사하지 않고 대화의 첫 말로만 알린다.
- **노트의 출처 링크 (2026-12-23~).** `[작업 제목 · C-05](../tasks/<작업 id>.md#claim=C-05&mark=<sha256>)`. Markdown 노트의 글 뒤에 적는 보통 링크다. `mark`는 넣을 때 그 주장의 지문을 해시한 값이고, `at` · `git`과 항목의 차례는 넣지 않는다. 앱이 넣은 것과 사람 · 에이전트가 손으로 적은 것을 똑같이 읽는다. 머리말과 코드 안의 링크는 세지 않는다. 이 링크를 모르는 도구에서는 작업 파일로 가는 링크로 보인다.
- **판정 때의 지문 (`mark`).** `{version: 1, at, items[], more[]}`. 네 판정 모두에 적는다. 항목은 `{kind, ref?, path?, hash, git?}`이고 `hash`는 전체 SHA-256이다. 적지 못한 항목은 `hash` 없이 `skip: too-many | no-access`다.
  - `statement` · `condition` · `question` · `negative`(주장의 칸, 늘 넷) · `run`(`ref` = 실행 id, `runs.jsonl`의 그 줄) · `file`(그 실행의 `out` · `in`마다 하나, `path` = 저장소 기준 경로, `git` = 판정 때 git이 추적했나. 작업물은 `ref` = `<작업물 id>@<판>`) · `lit`(`ref` = 문헌 id, 서지의 키 · DOI · arXiv 번호) · `record`(`ref` = 기록 id, 본문) · `note`(`ref` = 근거의 차례, 추론 근거와 문헌 근거의 글). 저장소 안의 원문 PDF(`workbench/materials/` 등)는 `file`로 따로 적는다. 라이브러리의 PDF는 저장소 밖이라 적지 않는다.
  - `more`(2026-12-22~, 항목의 모양은 `items`와 같고 비어도 적는다): `evidence-note`(`ref` = 실행 id · 기록 id, 그 근거의 글. `ref`가 `uses`면 쓴 정리와 그 조건) · `level`(`ref` = 문헌 id, 확인 수준) · `correction`(`ref` = 정정한 실행, 불일치한 검산, 반론이 있는 증명 검토의 id, 판정 때 알던 것마다 하나). 빈 글은 적지 않는다. `more`가 없는 지문은 그 전의 것이라, 지금 글이나 확인 수준이 있는 근거만 「비교 못 함」이고, 정정은 예전처럼 시각으로 가린다(정정의 `at`이 지문의 `at`과 같거나 뒤면 바뀜). 이 칸을 모르는 옛 판의 앱은 `items`만 견주고, 판정을 새로 적지 않는 한 `more`를 그대로 둔다.
  - 바뀜: 해시가 다름 · 실행이 정정됨(`supersedes`, 판정 때 알던 정정은 뺀다) · 근거 실행의 검산이 불일치(`checks.result: mismatch`, 판정 때 알던 것과 `supersedes`로 정정한 것은 뺀다. 2026-12-23~) · 그 주장의 증명 검토에 반론이 있음(`result: objection`, 판정 때 알던 것과 정정한 것과 옛 글을 본 것은 뺀다. 2026-12-23~) · 근거가 더해지거나 빠짐 · git이 추적하던 파일이 없음. 비교 못 함: git 밖 파일이 없음 · 읽기 권한 없음 · 300개를 넘는 폴더 · `skip` · 서지를 찾지 못함 · 지문이 없거나 모르는 `version`.
- **실행 기록 (`workbench/tasks/<id>.runs.jsonl`, `POST /api/researches/:rid/task-runs`, MCP `task_run_add`).** 한 줄이 실행 하나인 JSON이다. 덧붙이기만 한다: 있는 줄을 고치거나 지우지 않는다. 작업 목록은 `.md`만 읽는다.
  - 에이전트가 넘기는 칸: `requestId`(필수) · `cmd` · `result` · `out?[]` · `kind?`(`calc` · `formal` · `build`, 비우면 줄에 적지 않고 `calc`로 읽는다) · `checks?{taskId, runId, result: match|mismatch|unable|no-criterion, criterion?, diff?}`(`match` · `mismatch`는 `criterion`이 필수, 기준 없이 다시 돌린 검산 `no-criterion`은 `diff`가 필수) · `in?[]` · `ext?[]`(`주소@40자 커밋`만) · `compare?`(`{rtol?, atol?}` 또는 글) · `supersedes?` · `lean?` · `finding?`(아래). 작업을 고르는 칸: `taskId?` · `chat?` · `title?` · `slug?`.
  - 서버가 채우는 칸: `format: 1` · `id`(`R1`…, 그 파일의 모든 줄 뒤 번호) · `at` · `agent` · `model`(앱이 그 대화에 정해 둔 모델, 모르면 없다. 에이전트가 보낸 값은 받지 않는다) · `chat` · `commit` · `dirty`(워크벤치 폴더 밖에 커밋 안 한 변경이 있는가) · `env{host, locks[경로#sha]}`(잠금 파일은 저장소 맨 위와, 실행의 `in` · `out` · `cmd`가 가리킨 파일의 폴더에서 맨 위까지 찾는다. 하위 폴더는 2027-01-02~) · `out`의 칸(`{path, sha, bytes}` 또는 작업물이면 `{output, version, sha, bytes}`, 없는 파일은 `missing: true`) · `in`의 `경로#sha` · `fingerprint`(넘긴 칸의 해시).
  - 같은 `requestId`에 같은 내용이면 앞의 `id`를 돌려주고(`existing: true`) 줄을 더하지 않는다. 내용이 다르면 409다.
  - `finding`은 계산이 주장에 대해 말하는 것이다(명세 123, 2026-12-23~). `kind`가 `calc`일 때만 받고 `method` · `result` · `tool`(방법과 도구)이 필수다. `numeric`의 `result`는 `none-found`(`coverage: sample|whole`과 `range` 필수) · `counterexample`(`at` 필수)이고, `symbolic`은 `holds`(`assumes[]` 필수, 없으면 빈 목록) · `differs`(다른 값 `at` 필수) · `undecided`다. 모르는 값이면 이 칸만 버리고 실행은 읽는다.
  - 줄의 `kind`가 `calc` · `formal` · `build`가 아니면 실행으로 읽지 않는다(아래의 검토 줄 `kind: review`, 뒤 판이 더한 종류).
  - `result`가 1,000자를 넘거나 `lean`이 16KiB를 넘으면 원문을 `data-space/task-runs/<작업 id>/<실행 id>-result.txt` · `-lean.txt`에 두고 줄에는 `resultFile` · `leanFile`(`{path, sha, bytes}`)만 적는다.
  - `taskId`가 있으면 그 작업에 덧붙이고 작업을 만들지 않는다. 없으면 `chat`의 작업에 적고, 없으면 그때 만든다. `checks`가 있으면 `taskId`가 필수다. 닫은 작업에도 덧붙인다. 앱이 독립 검산을 시켜 연 대화(명세 110)는 시킨 실행의 `checks`만 적을 수 있고, `criterion`(사용자가 정한 기준)과 `commit`(다시 돌린 커밋)은 서버가 채운다. 옛 형식 · 읽기 전용 작업에는 적지 않는다.
  - 읽을 때(`GET …/tasks/:id/runs`): `format`이 `1`이 아닌 줄과 깨진 줄은 건너뛰고 수(`skipped`)만 센다. 증명 검토 줄은 `reviews`에 따로 주고, 검토한 뒤 글이 바뀐 것에는 `old: true`를 붙인다(저장하지 않는다). 두 기기가 같은 `id`를 만들었으면 `duplicates`로 알린다.
- **시도 기록 (`workbench/tasks/<id>.attempts.jsonl`, `GET /api/researches/:rid/tasks/:id/attempts`, 명세 180, 2026-12-30~).** 덧붙이기만 하는 JSON 줄이다. 줄마다 `format: 1` · `at` · `agent?` · `chat?` · `requestId?`가 있다.
  - 시작: `{kind: "start", id, title, method, change?, why, expect?, uses?: [시도 id]}`. `id`는 `A1`부터다. `method`는 속한 방법의 이름, `uses`는 근거로 쓴 앞 시도다.
  - 끝: `{kind: "end", of, outcome, result, compare?, learned?, runs?: [실행 id], outputs?}`. `outcome`은 `support` · `against` · `unclear` · `stopped`다. 끝이 여럿이면 마지막 줄이 지금 결과다.
  - 고침: `{kind: "fix", of, by: "user"|"agent", set: {title?, method?, change?, uses?}}`. 시작할 때의 이유(`why`)와 예상(`expect`)은 고치지 못한다.
  - 읽지 못한 줄과 시작이 없는 끝 · 고침은 건너뛰고 수(`skipped`)만 센다. 같은 `id`로 시작한 줄이 둘이면 먼저 적힌 것을 쓰고 `duplicates`로 알린다.
  - 에이전트가 적는다: `POST …/task-attempts`(MCP `task_attempt_start` · `task_attempt_end`), 몸은 `{kind: "start"|"end", taskId?, chat?, requestId, …}`. `id` · `at` · `agent`는 서버가 채운다. `taskId`가 없으면 `chat`의 작업에 적고, 시작이면 없을 때 만든다(`taskTitle` · `slug`). 같은 `requestId`에 같은 내용이면 `existing: true`, 다르면 409다.
  - `uses`는 먼저 시작한 시도, `runs`는 이 작업의 실행, `outputs`는 있는 작업물만 받는다. 이미 끝난 시도의 끝은 `correct: true`일 때만 다시 받는다. 닫았거나 동결한 작업은 409다.
  - 사용자가 고친다: `POST …/tasks/:id/attempts/:aid/fix`, 몸은 `{seen, set}`. `seen`은 화면이 본 고침의 수이고 다르면 409다. 바뀐 칸만 `fix` 줄로 덧붙인다. 에이전트는 403이다.
- **증명 검토 줄 (같은 `<id>.runs.jsonl`, `POST /api/researches/:rid/task-reviews`, MCP `proof_review_add`, 명세 110, 2026-12-23~).** `{format: 1, id, kind: "review", at, agent, model?, chat, requestId, claim, part?, seen{statement, condition, proof}, result, note, supersedes?}`. 실행이 아니라 `cmd` · `commit` · `env`가 없다. `id`는 실행과 한 줄로 센다.
  - 앱이 증명 검토를 시켜 연 대화만 적는다. 넘기는 칸은 `requestId` · `result` · `note`(1,000자까지) · `supersedes?`(자기가 적은 검토만)이고, 나머지는 서버가 채운다.
  - `result`: `objection`(반론 있음) · `no-objection`(반론 못 찾음, 증명됨이 아니다) · `inconclusive`(판단 불가).
  - `part`는 3절의 제목이다. 상위 제목을 ` › `로 잇고, 같은 이름이 또 있으면 뒤에 ` (2)`를 붙인다. 없으면 3절 전체다.
  - `seen`은 대화에 건넨 주장 · 조건 · 증명 글의 SHA-256이다(조건이 없으면 빈 글의 해시). 지금 글과 하나라도 다르거나 그 제목이 없으면 옛 글을 본 검토다.
- **직접 쓰기 검사.** `pnpm agent:check`는 형식 2 작업 파일에서 MCP가 쓰는 꼴이 아닌 사용자 구역의 변화(1절 · 5절 · 판정 칸 · `plan-by` · `plan-confirmed-at` · `end-confirmed-at` · `closed` · 주장 지움)를 경고(`user-zone`, 「사용자 확인 필요」)로 알린다. 기준 커밋과 지금 파일만 견주어 사용자가 앱에서 한 변화도 걸리므로 오류가 아니다.

### 7.2 제안 (`proposals/<id>.md`, 2026-12-29~, 명세 164)

에이전트가 부탁받지 않고 먼저 낸 할 일. 제안 하나에 파일 하나이고, `id`는 작업처럼 `<날짜>-<영어 낱말>`이다. 설정에서 켠 프로젝트의 앱 안 대화만 내고, 앱이 쓴다. 끄면 앱이 보이지 않을 뿐 파일은 남는다. 앱 자체에 대한 제안은 여기에 두지 않는다(피드백 폴더의 `reports/`).

```yaml
what: 경계 항을 따로 확인한다          # 무엇을
evidence:                              # 근거, 하나 이상
  - kind: task                         # file · task · lit · concept
    ref: 2026-12-20-gap#R2             # 자리
    says: 경계 항을 빼고 계산했다
    guess: true                        # 열어 확인하지 않음 (화면의 「추정」). 없으면 확인함
expect: 가정 하나를 줄인다             # 기대하는 것
first-check: n = 2에서 계산한다        # 첫 확인
done: 값이 0이면 그만둔다              # 완료 조건
again: { id: 2026-12-01-old, changed: 새 계산이 있다 }   # 앞의 제안을 다시 낼 때만
from: { chat: c-…, task: 2026-12-20-gap }              # 나온 곳. 앱이 적는다
agent: codex
model: …                               # 앱이 아는 때만
created: 2026-12-29 16:20
verdicts:                              # 거르기의 판정, 덧붙이기만
  - { verdict: keep, reasons: [근거를 열어 보았다], at: 2026-12-29 17:00, chat: c-… }
answers:                               # 사용자의 답, 덧붙이기만
  - { answer: 'no', at: 2026-12-29 18:00, reason: 이미 해 보았다 }
```

- **근거의 자리.** `file`은 저장소 기준 경로(`#제목`을 붙여도 된다), `task`는 작업 id나 `<id>#C-01` · `<id>#R1`, `lit`은 `references.bib`의 키나 DOI · 주소, `concept`은 개념노트 id다. 없는 자리면 400으로 거절한다. DOI와 주소는 열어 보지 않는다.
- **판정(`verdict`).** `keep`(남김) · `merge`(합침, `into` 필수) · `drop`(거름, 어긋난 기준의 번호 `criterion` 필수) · `hold`(보류). 앱이 거르라고 연 대화만 적고, 제안한 대화는 자기 제안을 거르지 못한다. 기준 다섯의 정본은 `packages/core/src/project-proposals.ts`다.
- **답(`answer`).** `task`(작업으로 만듦, `task`에 작업 id) · `later`(나중에, `until` 날짜까지 숨김) · `no`(쓰지 않음, `reason`은 비워도 된다) · `restore`(되살림). 사용자만 적는다: `x-rw-agent`가 붙은 요청은 403이다.
- **상태는 저장하지 않는다.** 마지막 답이 있으면 답이, 없으면 마지막 판정이 정한다. 답한 제안은 다시 판정하지 않는다.
- 같은 `what`이 이미 있으면 409다. `again`에 달라진 것을 적으면 받는다.
- 모르는 칸과 본문은 그대로 둔다. 읽지 못하는 파일은 까닭과 함께 알리고(`broken`, `pnpm agent:check`의 오류) 쓰지 않는다.
- 독립 검산의 사본(§7.1)에는 `tasks/` · `comments/`와 함께 이 폴더도 넣지 않는다.
- API: `GET · POST /api/researches/:rid/proposals` · `POST …/proposals/screen` · `POST …/proposals/:id/answer` `{answer, until?, reason?, baseHash}`. MCP: `proposal_list` · `proposal_add` · `proposal_screen`.

## 8. 그림

- 프로젝트 그림 `workbench/figures/`, 공용 그림 `<라이브러리>/figures/`. 맨 위만 본다(하위 폴더 안 봄).
- 종류: `.tikz`·`.tex`(tikz), `.svg`, `.png`, `.jpg`·`.jpeg`, `.pdf`. 파일 이름 `^(?!\.)[\p{L}\p{N} ._()-]{1,120}$`.
- 같은 폴더의 `figures.yaml`: 파일 이름 → `{name?, description?, subjects?}`. `name`이 파일 이름(확장자 뺀 것)과 같으면 적지 않는다. `name`에 `[ ] | #`를 쓰지 않는다.
- 공용 그림의 `from`(2026-12-09~): 프로젝트 작업물(§17)에서 가져온 그림이면 `from: { project: <프로젝트 id>, output: <작업물 폴더>, v: <가져온 판> }`. 앱의 「공용으로 가져오기」(`POST /api/figures/import`)만 쓰고 고친다. 같은 파일 이름의 그림이 같은 작업물에서 왔으면 `replace`로 파일을 덮고 `v`를 고치고, 다른 곳에서 왔거나 `from`이 없으면 거절한다(다른 파일 이름으로). 작업물 하나는 공용 그림 하나로만 가져온다. 가져오는 형식은 위 종류뿐이다(gif · webp는 받지 않는다).

```yaml
# <라이브러리>/figures/figures.yaml
euler-check.svg:
  name: 오일러 식 점검
  description: 평면 그래프 318개에서 V − E + F
  from: { project: sample-research, output: 2026-11-27-euler-check, v: 2 }
```
- 노트에서 부르기: `![[x]]`(뒤에 `|폭`). x는 이름 · 파일 이름 · 확장자 뺀 파일 이름 · tikz의 `<확장자 뺀 파일 이름>.tikz.svg` 어느 것이든 된다. 또는 한 줄짜리 `![설명](파일)`인데 그 파일이 노트 폴더에 없을 때. 프로젝트 그림이 공용 그림보다 앞선다.
- 앱이 넣는 글(2026-12-13~, 명세 86-7): 옵시디언도 찾게 확장자 있는 파일 이름 `![[ring.png]]`, tikz는 `![[ring.tikz.svg]]`.
- tikz SVG 사본(2026-12-13~): 앱이 tikz를 SVG로 그리면 원본 옆 `<확장자 뺀 파일 이름>.tikz.svg`에도 쓴다(없거나 원본보다 오래되었을 때). 옵시디언이 보는 사본이라 그림 목록에 따로 세지 않고, 원본을 지우면 함께 지운다. 같은 폴더에 tikz 원본이 없는 `.tikz.svg`는 보통 그림이다.
- 개념노트의 `![[x.png]]`가 그림 라이브러리에 없으면: `concepts/attachments/x.png` 먼저, 그다음 라이브러리 어디서든 같은 파일 이름(그림 확장자만, 점 · `_` 폴더와 폴더 링크는 건너뜀)을 찾는다(옵시디언 첨부 폴더).
- `\documentclass`가 없는 tikz는 앱이 `standalone`으로 감싼다.
- tikz 미리 보기(2026-12-12~, 명세 73): 앱이 설정의 컴파일 엔진(`engine`)으로 DVI · XDV를 만들고 `dvisvgm`으로 SVG를 만든다. 감싼 문서는 라이브러리의 공용 서식(`preamble/*.tex`)을 맨 앞 → 뒤쪽 차례로 `\input` 한다. 캐시 이름은 `<원본 해시>-<엔진 · 서식 해시>.svg`라 서식이나 엔진을 바꾸면 다시 만든다.
- LaTeX 컴파일 · 내보내기의 svg(2026-12-12~, 명세 73): 앱이 PDF로 바꿔 `figure-library-svg/<범위>/<확장자 뺀 이름>.pdf`로 넣는다. 원본 svg는 zip 내보내기에만 담는다. 바꾸지 못한 svg만 이름 상자로 두고 README에 적는다. svg의 `<text>`는 PDF 기본 글꼴로 그려 한글 글자는 깨질 수 있다.
- 공용 그림 삭제(2026-12-10~): 정보 칸의 휴지통(`DELETE /api/figures`, `{ id, baseHash }`)이 그림 파일과 `figures.yaml`의 그 항목을 지운다. 휴지통이 없어 되돌릴 수 없고, `from`의 원본 작업물은 그대로 남는다. 화면의 사용자만(에이전트 403), 공용 그림만(프로젝트 그림 400), 노트 · 개념노트가 쓰지 않을 때만(400), 읽을 때의 `figures.yaml` hash(목록 행의 `subjectsHash`)가 같을 때만(다르면 409) 지운다.
- 원본 수정 · 새 그림(명세 92): 정보 칸의 「원본 수정」이 tikz · svg 원본을 앱 안 편집 창으로 연다(`GET /api/figures/source?id=` → `{ text, hash }`, `PUT /api/figures/source` `{ id, baseHash, text }`). 화면의 사용자만(에이전트 403), tikz · svg만(400), 읽을 때의 원본 hash가 같을 때만(다르면 409) 덮어쓴다. 판 기록은 두지 않고 git에 맡긴다. tikz는 고치는 동안 저장하지 않은 글을 옆에 그려 보인다(`POST /api/figures/preview` `{ text }` → PDF 한 쪽, 화면의 사용자만, 파일은 바뀌지 않음). 「새 tikz 그림」은 맨 위에 이름 붙인 값(`\tikzset` 모양 · `\colorlet` 색 · `\def` 간격)과 `tikzpicture` 하나인 틀로 `<이름>.tikz`를 지금 고른 칸에 만들고(`PUT /api/figures/upload`) 편집 창을 연다.

## 9. `STATUS.md`

- `research.yaml`에 `agent-status: true`일 때만 앱이 쓴다. **사람·에이전트는 고치지 않는다.** 고칠 것은 원본 파일에서 고친다.
- 둘째 줄 `> 연구 작업대 앱이 자동으로 쓰는 요약이다 …`에 시각이 있고, 이 줄 말고 바뀐 것이 없으면 다시 쓰지 않는다.
- 같은 내용을 `pnpm agent:status <저장소>`로 파일 없이 볼 수 있다. 기본은 짧은 요약(머리 · 목표 · 지금 할 것을 말하는 짧은 절, 다른 절은 이름과 크기만)이고, `--section <절 이름>`은 그 절만, `--full`은 전부다(MCP `project_status`도 같다. 에이전트가 읽는 양을 줄이려고, 10/15). 폴더를 여럿 주거나 연구 저장소들을 담은 폴더를 주거나 `--all`(이 컴퓨터 앱에 등록한 진행 중 프로젝트)이면 프로젝트마다 한 줄인 "한눈에" 표를 보인다(사용자 차례는 홈의 "확인 필요"와 같은 계산, MCP `overview`와 같은 표).
- Git 맨 위 폴더에 추적 브랜치가 있으면 마지막으로 받은 refs 기준 뒤처짐·앞섬을 첫 안내 줄 바로 뒤에 경고한다(뒤처짐은 `FETCH_HEAD` 시각과 겹치는 파일도 표시). 요약은 fetch하지 않으며 하위 폴더 예제는 건너뛴다. 앱에서 원격을 확인하거나 받으면 `agent-status: true`인 요약도 다시 쓴다.
- 앱 홈의 받기는 이 컴퓨터에만 있는 커밋이나 겹치는 파일이 없을 때 빨리 감기만 한다. 겹치지 않는 커밋 안 한 변경은 남겨 두고, 겹치면 파일 이름을 알리고 멈춘다(병합·리베이스·stash·덮어쓰기 없음).
- 절 차례: 정본 위치 → 공통 규칙 → 폴더와 편집 규칙 → 프로젝트 규칙 → 운영 문서 → 할 일 → 맡긴 일 → 흐름 → 에이전트 수정 검토 대기 → 대기 중인 질문 → 대기 중인 지시 → 사용자 검토 대기 문서 → 원고 → 주제 → 노트 → 진술 → 자료 → 최근 7일 기록. 비어 있는 선택 절은 생략한다.
- 공통 규칙 절은 모든 연구 저장소에 통하는 규칙 파일(설정 폴더의 개인 저장소 사본 `personal/rules/research.md`, 또는 `RW_COMMON_RULES`가 가리키는 파일)이 있을 때만 보인다. 머리말, 맨 위 `# 제목`, 첫 절 앞의 머리 글을 떼고 절 제목을 한 단계 내린 그대로이고, 파일 경로와 머리말의 `status`, 우선순위(저장소 규칙은 더하거나 더 엄하게만, 그 일에 대한 사용자의 직접 지시가 가장 앞섬)를 안내 줄에 적는다. 앱은 설정 › 에이전트 › 공통 규칙에서만 이 파일을 쓴다: 사용자가 저장하면 머리말의 다른 칸은 두고 `status: accepted` · `updated` · `reviewed-by: 사용자` · `reviewed-at`을 오늘로 적고(저장이 확인), 개인 저장소 사본이면 먼저 받은 뒤 이 파일만 커밋해 올린다(커밋 `Update common research rules`, §13).
- 폴더와 편집 규칙 절(§1.1)은 지금 있는 표준 폴더와 `folders:`의 고유 폴더, 그 밖의 맨 위 폴더를 보인다. `workbench/` 말고 표준 폴더가 없고 표준 배치도 쓰지 않으면 생략한다. 프로젝트 규칙 절은 `workbench/rules/`의 규칙을 제목·status와 함께 보인다(§13).
- 운영 문서 절은 `workbench/operations/`의 글을 제목과 경로로만 보이고, 참고하는 글이고 지시가 아니라고 적는다(§13.1). 글이 없으면 생략한다.
- 흐름 절은 흐름(§16)이 있을 때만 보인다. 진행 중인 흐름마다 한 줄(질문 · 시도 수와 한도 · 판정 대기 · 결정 대기)이고, 자세한 것은 이어받기 요약(`problem_brief`)으로 읽는다. 짧은 요약에서는 지금 할 것 절이다. 흐름은 읽기만 하므로 홈 · 레일의 수에 넣지 않는다(12/23).
- 맡긴 일 절은 `priority`가 앞인 것부터(없으면 2), 같으면 최근에 맡긴 것부터 보인다.
- 노트 절은 연구노트·계산 노트를 ● 진행 → ⏸︎ 멈춤 → ✓ 해결(사용자가 확인함, 고치기 전에 허락) → ■ 폐기 순으로 보인다. 같은 상태 안에서는 최근 고친 것부터다. 본문이 `note.md`이면 기록 대상 이름 `note-<폴더 slug>`·`calc-<폴더 slug>`도 보인다(영문·숫자·`.`·`_`·`-` 외 글자와 연속 `..`는 `_`로, 160자까지). `main.tex`에는 기록 칸이 없다.
- 에이전트 수정 검토 대기는 앱 설정의 `agent-edits/edits-*.json`을 읽기만 한다. 바뀐 곳 수·에이전트·첫 고침 시각과 확인된 노트의 허락 대기를 보이고, 쓰기·검토 결정 뒤에 갱신한다. CLI는 `RW_CONFIG_DIR` 또는 기본 설정 폴더가 없으면 이 절을 생략한다.
- 할 일 절의 "앱 할 일"은 기록 파일(§6.5)의 끝내지 않은 할 일을 대상마다 묶어 한 줄씩 보인다: `- [ ] 글 — 마감 YYYY-MM-DD · \`<대상>/<id>\``(본문은 싣지 않는다. 사용자가 할 일이라 에이전트는 대신하지 않고 맥락으로만 읽는다). 앱이 아직 옮기지 않은 예전 일지 할 일(§5)이 있으면 그 수를 한 줄로 알린다.
- 원고 절은 `sources.manuscript`에 명시한 `.tex`만 보인다. 한 파일 원고는 장·부록 수만, 다른 파일을 부르는 원고는 장 목록을 보인다. 노트는 원고 절을 따로 만들지 않고, 마지막 앱 컴파일에 오류가 있으면 노트 줄에 `컴파일 오류 N`과 다음 줄에 오류 3개까지 보인다.

## 10. 공용 라이브러리

앱 설정의 `library:`가 가리키는 폴더. 경로에 공백·`{}%\#~$^&`가 있으면 개념노트·문헌노트의 PDF만 만들지 못한다(bibtex가 읽지 못함). 라이브러리 자체의 작성 규칙은 그 저장소의 README가 정본이고, 여기서는 앱이 읽고 쓰는 모양만 적는다. git 저장소가 아니어도 된다: 설치 파일로 깐 앱이 처음 만드는 라이브러리는 git이 있으면 git 저장소로 시작하고(12/1, 첫 커밋 `Start from Emergence Workbench`에 틀의 파일), 이미 있는 폴더는 앱이 저장소로 바꾸지 않는다. git 기록이 없으면 에이전트 쓰기(`concept_edit`)는 누가 쓴 문단인지 알 수 없어 있던 문단의 고침을 모두 제안으로 둔다.

| 경로 | 무엇 |
|---|---|
| `concepts/<id>.md` | 개념노트 (§10.1). 새 노트는 여기에 만든다 |
| `<아무 폴더>/<이름>.md` | 개념노트 (12/12~, 아래 「노트로 읽는 범위」). id는 라이브러리 안 경로에서 `.md`를 뺀 것이다 |
| `concepts/<id>.memo.md` | 옛 개념노트 메모(10/18 전, 앱은 더 읽지 않음). 머리말 없는 자유 Markdown. `pnpm library:memos <라이브러리> --apply`가 기록 카드로 옮기고(제목 줄은 굵은 글로, 제목만 있는 절은 버린다) 원래 파일은 `.workbench/.trash/concept-memos/`로 보낸다 |
| `.workbench/comments/concept-<id>.md` | 개념노트 기록 (§10.5, 10/18~): 연구 저장소 기록(§6)과 같은 형식. 기록 폴더는 점 폴더다(아래). 경로 id는 `concept-<영문 슬러그>-<id의 sha256 앞 8자>.md` |
| `concepts/<id>.tex` | 옛 LaTeX 개념노트 (블록 머리 형식). 같은 id의 `.md`가 있으면 숨김 |
| `concepts/macros.tex` | 공용 매크로 |
| `concepts/attachments/` | 개념노트 그림 (없으면 라이브러리 어디서든 파일 이름으로, §8) |
| `papers/<키>.md` | 문헌노트 (11/5~). YAML 머리말 `title` · `status`(draft · reviewed) · `authors` · `year` · `eprint` · `created`, 본문은 `# 제목`과 절 `## 요약` · `## 핵심 주장` · `## 방법` · `## 질문·열린 문제` |
| `papers/<키>.tex` | 옛 LaTeX 문헌노트 (블록 머리 형식). 같은 키의 `.md`가 있으면 `.md`를 쓴다 |
| `references.bib` | 참고문헌. 앱은 끝에 덧붙이고, 사용자가 고른 arXiv 번호만 그 항목에 적는다(10.4) |
| `papers.yaml` | bib 키 → `{projects?, pdf?, subjects?}` |
| `.workbench/comments/paper-<키>.md` | 논문 기록 (§10.3, 11/29~): 연구 저장소 기록(§6)과 같은 형식 |
| `comments/<키>/c-*.md` | 옛 논문 정리 (11/29 전). 앱이 위 기록 파일로 옮기고 `comments/.migrated/<키>/`에 보관한다 (§10.3) |
| `figures/`, `figures/figures.yaml` | 공용 그림 (§8) |
| `subjects.yaml` | 분류 나무 (§10.2) |
| `recommend.yaml` | 추천 논문의 관심 분야 (`interests: [분류 id]`, 11/20~). 논문 첫 화면의 칩으로 고치며, 분류 나무에 없는 id는 읽을 때 무시한다. 없으면 최근 연 · 더한 논문을 기준으로 추천한다 |
| `study/<id>.yaml` | 공부 주제 하나 (§10.6, 11/10~) |
| `study/<id>.problems.yaml` | 그 주제의 문제와 복습 (§10.6, 12/31~) |
| `study/<id>/outputs/` | 그 주제가 가진 작업물 (§10.6, 2027-01-01~) |
| `to-learn.yaml` | 공부할 것 (`items: [{id, term, at, note?, from?, concept?}]`). 앱은 YAML 문서로 읽어 고친 항목만 바꾼다. 주석, 다른 키, 앱이 못 읽는 항목(id 없는 것 등)은 남는다 |
| `preamble/*.tex` | 컴파일 머리. 이름 `^[a-z0-9-]+\.tex$`, 머리 `% place: first|last` |

앱의 기록 폴더는 점 폴더 `.workbench/`다(12/12, [명세 86](../.agents/specs/archive/86-obsidian-vault-library.md)). 라이브러리를 옵시디언 볼트로 열어도 기록 파일이 노트 목록에 보이지 않고, git 기록에는 그대로 남는다. 연구 저장소의 기록 폴더는 그대로 `workbench/`다.

- 개념노트의 블록을 검증한 작업은 `.workbench/tasks/`(형식 2, 연구 저장소의 `workbench/tasks/`와 같은 꼴), 뜻 점검과 보관은 `.workbench/verification/`에 둔다(12/23~, §10.7). 계산과 Lean 코드, `lean.json`은 앱 설정 `libraryCode`가 가리키는 프로젝트의 저장소에 있다. 라이브러리의 기록을 저절로 올릴 때 이 두 폴더도 올린다.
- 12/12 전의 자리는 `workbench/`였다. 앱은 켤 때와 라이브러리 기록을 읽고 쓸 때, `pnpm agent:answer`는 쓰기 전에 옛 자리의 파일을 `.workbench/`의 같은 자리로 옮긴다(`libraryRecordsDir.ts`). 다른 컴퓨터의 옛 앱이 옛 자리에 다시 쓰면 다음에 또 옮긴다.
- 새 자리에 같은 글이 있으면 옛 것만 지운다. 기록 파일(`comments/*.md`)이 양쪽에 다르게 있으면 새 자리에 없는 카드(id)만 덧붙인다. 같은 id의 카드는 새 자리의 것을 둔다. 그 밖의 파일이 서로 다르면 옛 자리에 두고 서버 기록에 경고를 남긴다.
- `pnpm agent:records`는 아무것도 옮기지 않는다. 옛 자리에만 기록이 있으면 그곳을 읽는다.

노트로 읽는 범위(12/12, 명세 86 PR 2): 라이브러리 안의 모든 `.md`가 개념노트다. 그래서 옵시디언 볼트의 하위 폴더 · 한글 · 공백 이름 노트도 그대로 노트가 된다.

- id: `concepts/` 바로 아래의 영문 · 숫자 이름(`[A-Za-z0-9][A-Za-z0-9._-]*`)은 예전처럼 파일 이름이 id다. 그 밖은 라이브러리 안 경로에서 `.md`를 뺀 것(`topology/Lie group`)이다. 맨 위의 영문 · 숫자 이름 노트는 `concepts/`에 같은 이름이 없을 때만 읽는다.
- 빼는 것: 점으로 시작하는 폴더 · 파일, 맨 위와 `concepts/`의 `README.md`, 맨 위의 `AGENTS.md` · `CLAUDE.md` · `INTERFACES.md`, `.workbench/docs.yaml`의 `docs: [이름.md]`에 적힌 맨 위의 글(사용자가 운영 문서로 정한 것, 12/28~), 앱 폴더 `preamble/` · `study/` · `figures/` · `pdfs/` · `papers/` · `comments/` · `workbench/`, `concepts/attachments/`, 옆 메모 `*.memo.md`, 다른 git 저장소(`.git`이 든 폴더), 앱에 등록한 프로젝트 폴더.
- 읽지 않은 노트 꼴 파일(id가 겹치거나 id가 될 수 없는 이름)은 지식 화면이 알린다.

옵시디언 볼트로 쓸 때의 권장 배치: 작업 폴더(`<문서>/EmergenceWorkbench/`)를 볼트로 열고, 그 안에 라이브러리와 프로젝트 폴더를 나란히 둔다. 라이브러리와 프로젝트는 저마다 git 저장소이고, 작업 폴더는 git 저장소가 아니다. 다른 배치도 된다: 앱은 볼트의 뿌리를 가정하지 않는다. 볼트에 든 프로젝트의 `workbench/`는 옵시디언 설정의 Excluded files로 숨긴다.

### 10.1 개념노트 머리말

```
---
title: Subject example
aliases: [Classification example]
subjects: [math/graph/coloring, cs/ml]
sources: [doeStructurePlanar2004]
related: [planar-graph]
checked:
  at: 2026-10-04
  hash: ee242587833dc928
---
# Subject example
```

- id: §10의 「노트로 읽는 범위」. 앱이 새로 만드는 노트는 `concepts/<제목>.md`다(12/12, 명세 86 PR 3). 제목에서 파일 이름에 못 쓰는 글자 `/ \ : * ? " < > |`와 링크에 못 쓰는 `# ^ [ ]`만 `-`로 바꾼다. 같은 이름(대소문자만 다른 것 포함)이 있으면 `<제목> 2`, `<제목> 3` …이다. 옛 LaTeX 개념노트(`.tex`)는 예전처럼 영문 · 숫자 id다.
- 키: `title`, `aliases`, `subjects`(분류 나무가 있을 때) 또는 옛 `subject`("A › B"), `sources`(bib 키), `related`, `sources_unsorted`, `study`, `checked: {at, hash}`, `locked: true`, `review: todo`, `scope: shared`(프로젝트 공통지식. 없으면 일반지식이다, 명세 165), `study_note: <공부 id>`(그 공부에서 다듬는 공부 노트, 명세 175), `study_of: {id, hash}`(개념노트의 사본인 공부 노트. `id`는 원래 개념노트, `hash`는 바탕이 된 그 본문의 hash). 앱이 쓰기만 하는 키: `drafted_by`, `drafted`.
- `status` 키는 없다. "확인함"은 `checked.hash`가 지금 본문(CRLF→LF, 앞뒤 공백 제거)의 hash와 같을 때다. 머리말만 바꾸면 확인이 풀리지 않는다.
- `study_note`가 있는 노트는 공부 노트다(§10.6). 지식의 목록 · 지도 · 점검 · 수에서 빠지고 공부에서 열린다. 옮기면 이 키만 빠지고 파일의 자리와 id는 그대로라 링크가 이어진다. 이 키를 모르는 옛 앱은 확인 전 개념노트로 보인다. `study`는 옛 Study 노트의 출처이고 이 키와 다르다.
- `study_of`가 있는 공부 노트는 개념노트의 사본이다. 파일은 `concepts/<제목> (study copy).md`이고 `title`은 원래와 같다. 이름 · 별칭 · 블록으로 찾는 링크는 늘 원래 개념노트로 간다. 반영하면 원래 파일의 본문이 사본의 글로 바뀌고 `checked`가 새로 적히며, 사본은 휴지통으로 간다. 원래 본문의 hash가 `study_of.hash`와 다르면 반영하지 않는다. 사용자가 바뀐 글을 확인하면 앱이 `hash`만 지금 것으로 바꾼다. 원래 노트가 없으면 보통 공부 노트로 다룬다.
- `locked: true`인 노트는 앱이 본문을 고치지 않는다(423).
- "틀뿐"(`제목·틀뿐`), "빈 절", "TODO" 같은 미완성 표시는 본문에서 계산하며 저장하지 않는다.
- 인용은 본문에 `[@키]`, `[@키, 위치]`, `[@a; @b, 위치]`. 위치는 **괄호 안 마지막 키에만** 붙는다.
- 다른 노트 잇기: `[[이름]]`. 앱은 제목 · 별칭 · 파일 이름 순으로 찾고, `[[폴더/파일 이름]]`처럼 노트 경로와 꼭 맞으면 그 노트다.
- 앱이 쓰는 링크(12/12, 명세 86 PR 3): `[[` 자동완성과 「링크를 이 노트로」는 옵시디언과 같이 파일 이름으로 잇는다. 보이는 글이 다르면 `[[파일 이름|제목]]`, 같으면 `[[파일 이름]]`이다. 같은 파일 이름(대소문자 무시)의 노트가 또 있거나 그 파일 이름이 다른 노트의 제목 · 별칭이면 라이브러리 안 경로 `[[폴더/파일 이름|제목]]`으로 쓴다(`conceptLinks.ts`). 링크를 읽는 법은 그대로다.

### 10.2 분류 (`subjects.yaml`)

- 파일이 있으면 분류를 쓰고, 없으면 옛 `subject:` 글자를 쓴다.
- id → `{name}`. id는 `/`로 이은 3단계까지(`math/graph/coloring`), 부모가 있어야 한다.
- 노트·논문·그림의 `subjects`는 1~3개, 모두 있는 id여야 한다. 하나라도 틀리면 분류 안 됨으로 본다. 첫째가 대표.
- 맨 위 분류(분야)에는 `color:`를 둘 수 있다(2026-11-28 지식 지도의 점 색): `violet` · `indigo` · `blue` · `cyan` · `teal` · `green` · `olive` · `ochre` · `brown` · `pink` · `magenta` · `gray` 중 하나(`packages/core/src/field-colors.ts`). 모르는 이름은 없는 것으로 보고, 없으면 지도가 기본 차례로 정한다. 앱은 `PUT /api/subjects/colors`로 한 번에 여럿(맞바꾸기)을 고친다.

### 10.3 논문 기록 (2026-11-29 「논문 정리를 기록으로」)

논문의 메모 · 질문 · 하이라이트는 연구 저장소 기록(§6)과 같은 형식으로 `<라이브러리>/.workbench/comments/paper-<bib 키>.md`에 둔다. 논문 하나에 파일 하나이고, 개념노트 기록(§10.5)과 같은 자리 · 같은 API(`_library`)다. 첫 줄 머리는 `# 코멘트 · 논문 <제목>`(옮기기가 처음 만든 파일은 `# 코멘트 · 논문 <bib 키>`: 두 컴퓨터의 bib가 달라도 같은 바이트가 되게), 원문은 `<!-- rw-source: <bib 키>.pdf -->`이다. 쪽은 **1부터**, 사각형은 **왼쪽 위 기준** `[x, y, w, h]`(PDF 점)로 §6과 같다.

**옛 형식 옮기기.** 11/29 전에는 정리 하나가 파일 하나였다: `comments/<bib 키>/c-YYYYMMDD-HHMMSS.md`, 머리말 `id` · `kind`(`메모` · `코멘트` · `질문` · `하이라이트`) · `state`(질문만) · `color` · `project` · `page`(**0부터**) · `rects`(**왼쪽 아래 기준** `[x1, y1, x2, y2]`, Zotero 방식) · `pageHeight` · `quote: {exact}` · `created`, 답은 본문의 `### 답 · …`. 앱은 켤 때와 라이브러리 기록 · 논문 목록을 읽을 때 이 폴더가 있으면 한 번 옮긴다(`apps/server/src/paperNotesMigrate.ts`, 옛 폴더가 그대로면 다시 보지 않는다). 에이전트 도구(`record_list` · `pnpm agent:records <라이브러리>`)는 옮긴 뒤의 기록 파일만 읽는다: 앱이 아직 돌지 않은 곳에서는 옛 정리가 보이지 않는다.

- 바꾸는 것: 쪽 `page + 1`, 사각형 `[x1, y1, x2, y2]` → `[x1, pageHeight − y2, x2 − x1, y2 − y1]`(소수 둘째 자리), 종류 `코멘트` → `메모`. id · 답(쓴 이 · 시각 · 글) · 상태 · 색 · 인용은 그대로이고, `project` · `created` · `pageHeight`는 정보 줄에 남긴다(§6.2). 쓴 이는 `src: user`. 자리는 있는데 `pageHeight`가 없거나 자리 모양이 틀리면 자리 없이 옮기고(옛 화면도 자리 없이 보였다) 원래 값을 정보 줄 `oldRects`(왼쪽 아래 기준 그대로)에 남긴다. 파일 맨 앞 BOM과 CRLF는 읽을 때 뗀다. 본문 · 답의 줄이 머리 · 상태 줄로 읽히지 않게 §6.2처럼 `\`를 붙인다.
- 차례: 옛 파일을 읽고 → 기록 파일에 아직 없고 옮긴 적도 없는 id만 덧붙이며, 옮긴 id를 머리(첫 기록 앞)의 한 줄 `<!-- rw-migrated: <id> <id> … -->`에 적고(파일 전체를 임시 파일로 써서 바꾼다) → 다시 읽어 확인한 뒤 → 확인한 옛 파일만 `comments/.migrated/<bib 키>/`로 옮긴다. 앱 · 에이전트는 이 줄을 고치지 않는다. 지우지 않는다. 기록 파일에 원본 줄(`rw-source`)이 없으면(에이전트가 `record_add`로 먼저 만든 파일) 처음 손댈 때 제목 줄 다음에 더한다. 보관 폴더 `comments/.migrated/`에는 `*` 한 줄의 `.gitignore`를 두어(라이브러리 맨 위 `.gitignore`는 고치지 않는다) git이 보지 않는다: 누가 커밋해 다른 컴퓨터의 저절로 받기를 막는 일이 없게. 어디서 멈춰도 정리는 옛 자리나 기록 파일 가운데 적어도 한 곳에 있고, 다음에 돌면 남은 차례부터 잇는다.
- 두 컴퓨터: 같은 id는 두 번 쓰지 않는다. 받기로 옛 파일이 다시 와도 id가 기록 파일에 있거나 `rw-migrated`에 있으면(옮긴 뒤 지웠거나 보관으로 옮긴 기록도) 쓰지 않고 보관으로 옮긴다(보관에 같은 글이 있으면 옛 자리의 것만 빼고, 글이 다르면 `<id>.2.md`로 둘 다 남긴다). 옛 앱에서 글이나 답이 바뀌어 다시 온 것(보관에 옮긴 때의 옛 파일이 있으면 그것과, 없으면 기록 파일의 그 기록과 견주어 본문이 다르거나 기록에 없는 답(쓴 이 · 시각 · 글)이 있을 때)은 기록을 고치지 않고 앱 메모 한 장(`## <id>-changed · 메모 · 전체`, `src: app`)으로 알린다. 옮긴 뒤 앱에서 그 기록의 글을 고쳤으면 이 메모가 잘못 뜰 수 있다. 옮기기는 시각처럼 그때의 값을 쓰지 않아, 두 컴퓨터에 같은 옛 정리가 있고 기록 파일이 아직 없을 때만 같은 바이트가 된다. 두 컴퓨터가 같은 논문의 서로 다른 옛 정리를 각각 옮기면(또는 한쪽에 기록 파일이 이미 있으면) 두 쪽이 같은 파일을 따로 더한 것이라 기록 올리기의 세 갈래 합치기(`pathsync.ts`)가 부딪혀 라이브러리 올리기가 멈춘다. 그때는 터미널에서 `git pull --rebase`로 합친다(기록은 잃지 않는다). 옛 폴더를 지운 것은 기록 올리기(`.workbench/comments`만)에 들지 않아 커밋되지 않은 변경으로 남는다.
- 머리말을 읽지 못한 옛 파일(없거나 깨짐, 쪽이 정수가 아님)은 그 자리에 두고, 기록 파일에 앱이 쓴 메모 한 장(`## <id>-unread · 메모 · 전체`, `src: app`, 까닭은 짧은 말로만, 경로는 라이브러리 안 경로만)으로 알린다. 파일을 읽는 것 자체가 실패하면(권한 `EACCES`, iCloud에서 아직 받지 않음, 디스크 오류) 메모를 쓰지 않고 실패로 두어(서버 기록에 오류 이름만) 1분 뒤 다시 해 본다. 알림 메모는 목록의 기록 수에 넣지 않는다. 고치면 다음에 옮긴다(옛 폴더의 파일 이름 · 바뀐 때 · 크기가 달라지면 다시 본다. 이미 쓴 알림 메모는 남으니 끝냄으로 둔다). 키 하나를 옮기다 오류가 나도 다른 키는 옮긴다. bib 키를 대상 이름으로 바꾼 것이 다른 논문의 기록 파일(다른 `rw-source`, 또는 `rw-source`가 없는데 키에 `:` · `+`가 있어 대상 이름과 다름)과 겹칠 수 있으면 그 키는 옮기지 않는다.
- Zotero: 지금 앱에는 Zotero에서 가져오거나 내보내는 기능이 없다. 만들 때는 가져오며 위 식으로 왼쪽 위 기준으로 바꿔 쓰고, 내보낼 때 거꾸로 바꾼다(`screenToZotero`).

### 10.5 개념노트 기록 (2026-10-18 "지식 라이브러리도 같은 장치로")

개념노트의 메모 · 할 일 · 질문 · 지시는 (논문 기록 §10.3과 함께) 연구 저장소 기록(§6)과 같은 형식으로 `<라이브러리>/.workbench/comments/concept-<개념노트 id>.md`에 둔다. 개념노트 하나에 파일 하나이고, 카드는 그 파일 안에 쌓인다. 첫 줄 머리는 `# 코멘트 · 개념노트 <제목>`, 원문은 `<!-- rw-source: <노트 파일> -->`(예전 id는 `concepts/<id>.md`)이며, 해시를 붙인 기록 이름의 노트 id는 이 줄에서 읽는다.  고른 글의 줄 번호는 머리말을 센 파일 줄 번호다.

- 앱 API는 연구 기록과 같은 `/api/researches/:rid/comments…`에 rid 자리로 `_library`(`LIBRARY_RID`)를 넣는다. MCP 기록 도구(`record_list` · `record_read` · `record_answer` · `record_add`)도 `project: _library`로 같고, 앱 서버 없이는 `pnpm agent:records <라이브러리 폴더>` · `pnpm agent:answer <라이브러리 폴더> …`.
- 연구 저장소와 같은 장치가 돈다: 기록을 쓰면 30초 뒤 `.workbench/comments`(와 있으면 `.workbench/log`)와 옛 자리 `workbench/comments` · `workbench/log`만 올리고, 10분마다 받으며, 설정 › 에이전트의 지시 처리가 라이브러리의 지시도 맥의 Claude에게 넘긴다(작업 폴더는 라이브러리, 규칙은 라이브러리 `AGENTS.md`).
- 화면(10/18 3b): 개념노트 오른쪽 사이드바 "기록"은 프로젝트 기록과 같은 패널이다. 앱은 `concepts/<id>.memo.md`를 더 읽지도 쓰지도 않는다. Study에서 개념노트를 만들면 원문은 이 파일의 할 일 한 장(옮기기)과 메모 한 장(원문)이 된다.
- 라이브러리 기록 모음(`GET …/_library/records`)에는 빈 `project` 묶음이 없다(라이브러리에는 프로젝트가 없다).
- 논문 기록(§10.3, `paper-<bib 키>`)도 11/29부터 같은 자리 · 같은 API다.

### 10.6 공부 (`study/<id>.yaml`, 2026-11-10 "공부는 지식 라이브러리에", 11/11 "회차별 계획", 12/30 명세 181)

공부 주제(시험 범위 · 강좌 · 책 · 개념) 하나가 파일 하나다. 정리한 내용은 공부 노트(머리말에 `study_note: <주제 id>`가 있는 노트, §10.1)에서 다듬어 개념노트로 옮기고, 이 파일은 주제의 설명 · 자료와 장마다의 계획 · 진도만 가진다. 왼쪽 레일의 「공부」에서 보고 고친다. `title`과 `chapters`가 아닌 칸은 모두 선택이다.

```yaml
title: Graph Theory
kind: 강의            # 책 · 강의 · 모음(책이나 강의 없이 노트와 작업물로, 2027-01-01) (없거나 모르면 책). 화면에는 보이지 않는다
summary: 봄 시험까지 평면 그래프와 색칠을 한 번씩 증명한다   # 한 줄 설명
due: {date: 2027-05-16, name: 시험일}   # 끝낼 날. name은 선택
archived: true         # 보관한 주제만 (12/31). 공부 현황에서 빠진다
from: sample-research  # 이 주제가 시작된 프로젝트의 id
about:                 # 주제 설명. 칸마다 글 하나 또는 여러 줄. 에이전트가 먼저 읽는다
  goal: [다섯 색 정리를 보지 않고 증명한다]
  scope: [평면 그래프, 색칠]
  out: [네 색 정리의 컴퓨터 증명]
  why: [논문을 읽다가 막혔다]
  level: 정의는 안다
  how: 강의 한 주를 이틀에 나눠 듣는다
  agent: [막힌 곳만 힌트를 준다]
refs:                  # 참고 자료: 문헌 키 또는 글 + 주소. use는 쓰임
  - {key: doeStructurePlanar2004, use: 주교재}   # 주교재 · 목차의 근거 · 문제 · 보충
  - {text: Lecture notes, url: https://example.org, use: 보충}
read: []               # 딸린 장이 없는 읽을 것 (모양은 장의 read와 같다)
do: [시험 접수일 확인하기]   # 딸린 장이 없는 할 일
chapters:
  - title: Kempe chains and the five color theorem
    group: 색칠        # 과목: 같은 이름의 장끼리 묶인다
    state: 읽는 중     # 아직(적지 않음) · 읽는 중 · 끝
    days: [2026-12-26, 2026-12-28] # 공부한 날, 앱이 적는다 (12/29)
    goals:            # 학습 목표: 체크하지 않는다
      - Kempe 사슬로 다섯 색 정리를 증명한다
    read:             # 읽을 것: 문헌 키 + 쪽 · 절, 또는 글 + 주소
      - key: doeStructurePlanar2004
        at: §3
        done: true    # 체크한 것만 적는다
      - text: Lecture notes, week 3
        url: https://example.org/week3
      - text: Planar graph   # 노트: 이름과 앱 주소 (2027-01-01)
        url: "#/library/t/planar-graph"
    concepts:         # 노트 id(공부 노트 · 개념노트). 아직 없는 노트도 미리 적는다
      - kempe-chain
      - id: planar-graph
        done: true
    do:               # 할 일
      - 바퀴 그래프 W5에서 Kempe 사슬 바꾸기를 손으로 해 보기
      - text: 다섯 색 정리의 증명을 다시 쓰기
        done: true
  - Euler's formula   # 글자 하나면 제목만 있는 장
```

- id(파일 이름): `^[a-z0-9][a-z0-9-]{0,80}$`. 앱은 제목에서 만들고(영문이 없으면 `topic`), 겹치면 `-2` …를 붙인다. `list`는 앱의 주소라 쓰지 않는다.
- 체크리스트 셋(`read` · `concepts` · `do`)의 항목은 체크하지 않았으면 글자 하나(`read`는 글자 하나가 bib 키 모양이면 키, 아니면 글), 체크했으면 `done: true`가 붙은 묶음이다. `read`의 `key`는 `references.bib` 키(§10.4 모양)이고, 공부의 교재 · 논문도 bib에 등록한다(11/11).
- `read`의 `url`은 앱 주소일 수 있다: 개념노트 · 공부 노트 `#/library/t/…`, 프로젝트 노트 `#/r/<프로젝트>/w/…`, 작업물 `#/r/<프로젝트>/outputs/<id>`. 노트를 옮기거나 제목을 바꾸면 앱이 그 주소를 고치고, `text`가 옛 제목과 같으면 `text`도 고친다. 되돌리면 함께 돌아온다. 노트를 지워도 이 줄은 남고 화면에서 흐리게 보인다.
- 앱이 저장할 때는 파일 전체를 다시 쓴다(주석은 사라진다). 기본값(`state: 아직`, 빈 목록, `done: false`)은 적지 않는다. 앱이 모르는 칸은 어느 자리의 것이든 그대로 남긴다. YAML로 읽지 못하는 파일은 덮어쓰지 않는다(409).
- 옛 칸 `source`(교재 하나의 bib 키)는 읽을 때 첫 참고 자료(주교재)로 보인다. 참고 자료를 고쳐 저장하면 `refs`로 옮겨 적는다.
- 고칠 때는 바꾸는 칸만 보내고, 읽을 때 받은 hash를 `baseHash`로 보낸다. 그새 바뀌었으면 409. 화면의 체크 하나(`POST /api/library/study/<id>/check`)와 장의 상태(`…/state`)는 파일을 새로 읽어 그 칸만 바꾸고, 그 줄이 그새 바뀌었으면 409.
- 지운 주제(12/31)는 개념노트와 같은 휴지통 `workbench/.trash/<id>-<때>/`에 파일 그대로 15일 있다. 되살릴 때 그 id를 다른 주제가 쓰면 `-2` …를 붙인다. 가리키던 노트 · 문헌 · 작업물은 지우지 않는다. 주제의 파일이 없는 동안 그 주제의 공부 노트는 확인 전 개념노트로 읽어 지식에 보인다. `study_note`는 그대로 두므로 주제를 되살리면 다시 공부 노트다. 그사이 사용자가 「확인함」으로 둔 노트에서는 `study_note`를 뺀다.
- `days`(12/29)는 장의 상태를 읽는 중 · 끝으로 바꾸거나 항목을 체크한 날(그 컴퓨터의 날짜)이고, 장마다 최근 60일치를 남긴다. 목차를 고칠 때 화면은 장마다 고치기 전의 차례(`was`)를 보내 그 장의 날을 이어받는다. `was`가 없으면 같은 제목의 장에서, 다음으로 같은 차례의 장에서 이어받는다.
- 없는 노트 id는 지우지 않고 「아직 없음」(점선)으로 보인다. 새로 적는 id는 그 이름으로 만들 노트의 id(`concepts/<제목>`)다. 「노트 쓰기」(`POST /api/library/study/<id>/note`)는 그 이름의 공부 노트를 절 없이 빈 노트로 만든다. 옛 영문 id(`kempe-chain`)는 하이픈을 띄어 쓴 제목으로 만들고, 앱이 장의 id를 새 노트의 id로 고친다. 같은 이름의 노트가 이미 있으면 새로 만들지 않고 장에 그 노트를 적는다.
- **주제가 가진 작업물**(2027-01-01): 공부하며 만들거나 올린 파일은 `study/<id>/outputs/<날짜>-<이름>/`에 둔다. 폴더의 모양은 §17과 같다. 작업물 API는 프로젝트 id 자리에 `_study:<id>`를 받는다. 장은 `read`에 이름과 주소 `#/library/study/<id>/file/<작업물>`을 적는다(`done: true`). 이 주소를 모르는 옛 앱은 읽을 것의 링크로 보이고, 누르면 그 주제가 열린다. 올리기는 `PUT /api/library/study/<id>/files?name=&chapter=&title=`(파일 내용 그대로, 200MB까지, 사용자만)이고, 늘 새 작업물을 만든다. 에이전트는 `output_add`에 `_study:<id>`와 `chapter`(1부터)를 적는다. 주제를 지워도 이 폴더는 그대로 두고, 새 주제는 폴더가 남은 id를 쓰지 않는다.
- 공부 노트를 라이브러리의 분류로 옮기면 그 노트가 적힌 장의 `done`이 켜지고(새로 켠 장에는 공부한 날도) 노트에 `checked`가 적힌다. 옮기기는 사용자만 한다. 에이전트가 지식에 넣을 노트를 마련하면(`POST /api/agent-chats/<대화>/study-note`) 공부 노트나 사본(`study_of`)을 만들고 장의 `concepts` 끝에 적을 뿐이다. 그 노트를 기다린다는 표시는 대화에만 있고 파일에는 적지 않는다.

문제와 복습은 주제마다 `study/<id>.problems.yaml` 하나에 적는다(12/31, 명세 181 PR 4). 문제도 복습 기록도 없으면 파일이 없다.

```yaml
sets:                  # 문제 묶음. by는 사용자 · 에이전트
  - {id: s1, title: 2026년 1회 기출, by: 사용자}
problems:
  - id: p1
    set: s1
    chapter: Kempe chains and the five color theorem   # 장의 제목. 없으면 주제 전체의 문제
    group: 색칠        # 같은 제목의 장이 둘 이상일 때만 적는다
    q: 다섯 색 정리의 증명에서 고르는 꼭짓점의 차수는?
    choices: ["5 이하", "6 이상"]   # 없으면 짧은 답이다
    answer: 1          # 선택지의 번호(1부터) 또는 모범 답
    why: 평면 그래프에는 차수가 5 이하인 꼭짓점이 있다
    sources: ["[[Planar graph]]", "[@doeStructurePlanar2004]"]
    tries: [{on: 2026-12-29, right: false}]   # 푼 날과 결과
    next: 2026-12-30   # 다시 나올 날
  - id: p2             # 템플릿 (2027-01-01). kind가 없으면 고르기나 짧은 답이다
    set: s1
    kind: blank        # ox · blank · order
    q: 빈칸에 들어갈 말은?
    material: |-       # 자료 칸: 노트 본문과 같은 글(그림 · 코드 · 식 · 표). 빈칸 문제는 ___ 하나를 둔다
      연결된 평면 그래프에서 $V - E + F =$ ___ 이다.
    answer: "2"        # blank는 들어갈 말, ox는 O · X, 맞는 선택지가 여럿이면 [1, 3]. order는 없다
notes:                 # 한 번이라도 복습한 노트
  - {id: planar-graph, tries: [{on: 2026-12-29, right: true}], next: 2027-01-01}
```

- 순서(`kind: order`) 문제는 `choices`를 맞는 차례로 적고 `answer`를 두지 않는다. 앱이 섞어 보인다. 줄은 셋에서 여덟까지다.
- 이 앱이 모르는 `kind`의 문제는 화면에 보이지 않고 파일에 그대로 남는다. 2027-01-01 전의 앱은 `kind`를 모른다: 순서와 맞는 답이 여럿인 문제는 보이지 않고, O/X와 빈칸은 짧은 답으로 보인다.
- 처음 푼 문제와 틀린 문제는 다음 날 나온다. 그 뒤로 맞힐 때마다 3 · 7 · 14 · 30일로 늘린다. 다시 나올 날이 되기 전에 맞힌 것은 날짜를 바꾸지 않고, 틀린 것은 다음 날로 당긴다.
- 마친 장의 노트는 그 장을 마지막으로 공부한 다음 날부터 복습에 나온다. 복습하기 전에는 이 파일에 적지 않는다. 빈 노트는 나오지 않는다. 처음 기억난 노트는 3일 뒤에 나온다.
- 앱은 고친 칸만 바꾼다. 모르는 칸과 읽지 못하는 줄은 남긴다. YAML로 읽지 못하는 파일은 덮어쓰지 않는다(409).
- 앱에서 장의 이름이나 과목을 바꾸면 그 장의 문제에 적힌 `chapter` · `group`도 함께 고친다.

### 10.4 `references.bib`에 덧붙일 때

- 키: 첫 저자 성(ASCII 소문자) + 제목 첫 낱말(첫 글자 대문자) + 연도, 겹치면 `a`~`z`. `^[A-Za-z0-9][A-Za-z0-9_:.+-]{0,120}$`.
- 항목 사이 빈 줄 하나. `@type{키,` 모양(`(`는 쓰지 않는다).
- arXiv 찾기: `eprint`가 없는 항목에 사용자가 고른 번호를 적을 때는 그 항목의 닫는 `}` 앞에 `eprint = {번호},`와 `archiveprefix = {arXiv},` 두 줄만 넣고 다른 칸과 글은 그대로 둔다. 이미 `eprint`가 있거나 다른 항목에 같은 번호가 있으면 쓰지 않는다.

### 10.7 검사 명령과 Lean 결과 (`verification.yaml` · `verification/lean.json`, 2026-12-23~)

기계 검증 확장이 쓴다. 확장을 꺼도 파일은 남는다.

- **`workbench/verification.yaml`** (사람과 에이전트가 고친다): `check`(명령과 인자의 배열, 셸을 거치지 않는다) · `tools`(명령이 쓰는 파일이 든 폴더의 배열) · `lean`(Lean 코드 폴더). 셋 다 필수이고 다른 칸은 받지 않는다. 경로는 저장소 기준이고 링크와 저장소 밖은 받지 않는다. 바꾸면 사용자가 다시 허락해야 돈다.
- **명령에 주는 환경:** `RW_CHECK_LEAN`(= `lean`)과 `RW_CHECK_OUT`(결과를 적을 파일). 명령은 저장소가 아니라 앱 설정 폴더의 사본에서 돈다. 사본에는 `verification.yaml` · `tools` · `lean`의 파일만 있고(`.lake` · `.git` · `__pycache__`와 링크는 뺀다, 파일 하나 10MB, 모두 100MB까지), 쓰기는 사본의 `<lean>/.lake`와 `TMPDIR`만 된다.
- **`RW_CHECK_OUT`의 꼴:** `{version: 1, items: [{label, name, file, line?, statement, stage, assumes, axioms}], problems: []}`. `stage`는 `failed` · `statement` · `conditional` · `proved` · `definition`이다. 앱이 공리와 가정을 보고 `proved`를 낮출 수 있다.
- **`workbench/verification/lean.json`** (앱만 쓴다): `{format: 1, at, print, code, report}`. `print` = 허락한 것의 지문, `code` = Lean 코드의 지문. 앱은 이 글의 해시를 설정 폴더 `verification/checks.json`에 적고, 다르면 결과를 보이지 않는다.
- **`workbench/verification/meaning/<이름표>.json`** (앱만 쓴다, 뜻 점검의 결과): `{format: 1, at, agent, model?, result, statement, differences, seen}`. `result`는 `same` · `different`, `statement`는 검증한 것을 옮긴 글(Markdown · LaTeX), `differences`는 갈리는 점의 목록이다. `seen`(`block` · `lean?` · `runs?`)은 점검한 글 · Lean 문장 · 계산의 지문이고, 지금 것과 다르면 화면에 「다시 확인」이 붙는다. 다시 점검하면 파일을 바꾸므로 앞의 것은 git 이력에 있다.
- **`workbench/verification/archive.json`** (앱만 쓴다, 사용자가 보관한 블록): `{format: 1, blocks: {<이름표>: {at}}}`. 파일을 읽지 못하면 아무것도 숨기지 않고, 고치지도 않는다.
- Lean 코드에서는 `@[claim "이름표"]`가 노트의 블록(`rw-claim`)을 가리킨다.

## 11. 앱 설정 (연구 저장소 밖)

`~/.config/research-workspace/`(`RW_CONFIG_DIR`로 바꿈). 사용자 컴퓨터마다 다르고 git에 넣지 않는다.

| 파일 | 무엇 |
|---|---|
| `config.yaml` | 등록한 연구(`researches: [{id, path, kind?, kindName?, fields?, state?, rail?, chat?}]`; `kindName`은 사용자가 더한 유형의 이름, `chat`은 이 프로젝트의 새 대화가 시작하는 에이전트 · 모델 · 노력 · 권한(명세 171, 2026-12-30~); `rail: true`면 멈춤 · 완료여도 레일에 보인다), `library`, 라이브러리를 맞추는 방식 `librarySync`(`folder`면 동기화 폴더가 맞추고 앱은 라이브러리를 GitHub로 저절로 올리거나 받지 않는다. `off`면 「이 컴퓨터만」: 올리지도 받지도 않고 커밋까지만 한다. 없거나 `github`면 지금처럼. 컴퓨터마다 따로), `pdfFolders`(비면 라이브러리의 `pdfs/`), `personalRepo`, `engine`, `ui`(첫 화면 위젯 배치 `ui.layouts: {<화면 종류>: [{id, x, y, w, h, period?, amount?, view?}]}` 포함, 12/5: 화면 종류는 `project`, 라이브러리 첫 화면 `knowledge` · `papers` · `figures`, 앱 홈 `home`(위젯 `projects` · `calendar` · `memos` · `answers` · `notes`)(12/6), 목록에 없는 위젯은 숨김, 화면 종류가 없으면 기본 배치, 모르는 id는 읽을 때 버림), 서식, 내 정보(`authors` · `gitIdentity`, 고친 때 `meAt`)와 네트워킹 사람(`people`, 고친 때 `peopleAt`): 둘 다 개인 저장소의 `_settings/<컴퓨터>/config.yaml`을 거쳐 더 늦게 고친 컴퓨터를 따른다(`meSync.ts`. 사람 목록은 고친 때가 없던 예전 목록끼리 합친다). 켠 기능 `plugins: {<id>: {installed, at}}`(설정 › 확장 기능. 단체방 · 토론은 아직 플러그인이 아니어도 `group-room`으로 적는다)와 새 설치 표식 `firstRun`(ISO 시각, 12/2: 실사용 서버가 처음 켤 때 설정 파일 · `agent-chats/`가 없으면 이것만 적은 파일을 만든다. 있으면 실험인 흐름 · 에이전트 제안 · 단체방 · 토론이 처음에 꺼져 있고, 없으면 옛 설치라 `plugins:`에 적지 않은 그 실험을 켜진 것으로 본다. 파일은 바꾸지 않는다. 화면 언어 `ui.language`를 적지 않았으면 새 설치는 `en`(12/2 「배포 버전은 영어를 기본으로」), 옛 설치는 프로젝트가 있으면 `ko`, 없으면 `system`), 여러 기기로 쓰기 `multiDevice`(true · false, 설정 › 고급, 12/2: 없으면 `firstRun`이 있는 새 설치는 꺼짐, 옛 설치는 켜짐. 개인 저장소에 서버(`_settings/server.yaml`)가 정해져 있거나 폰에서 보기가 켜져 있으면 이 값과 상관없이 켜짐. 꺼져 있으면 여러 기기 칸을 숨길 뿐 서버 알림 · 대화 넘기기는 `server.yaml`을 따른다). 시작하기의 진행 `tutorial: {state?, at?, project?, note?, example?, since?}`(12/2: `state`는 `done` · `skipped`와 그 때 `at`, `project` · `note`는 ② 폴더 고르기에서 고른 프로젝트 id와 노트 파일, `example`은 시작하기가 예제 노트를 만들었으면 true, `since`는 ③에서 질문을 세기 시작한 기록 id 꼴 시각. `firstRun`이 있고 `state`가 없으면 앱이 홈 대신 시작하기를 연다. 다시 보기는 이 키를 지운다). 앱이 저장할 때 전체를 다시 쓰므로 주석은 사라진다. 앱이 모르는 맨 위 키(다른 맥의 새 버전이 더한 설정 등)는 저장할 때 그대로 남긴다 |
| `latex-files/` | 앱에 싣지 않는 서식 스타일 파일. `config.yaml` 서식의 `files:`에 적은 이름을 앱의 `templates/latex/`에서 먼저, 없으면 여기서 찾는다 |
| `index/concepts-*.sqlite` | 개념 색인 (지워도 다시 만듦) |
| `figure-cache/` | tikz 그림 캐시, 이름은 `<원본 해시>-<엔진 · 서식 해시>.svg` (지워도 됨) |
| `agent-edits/edits-*.json` | 에이전트 고침 기록. 깨지면 `.broken-<시각>`으로 옮기고 새로 시작 |
| `papers-opened.json` | 논문을 연 시각 |
| `trash/<id>/` | 앱 휴지통(명세 93). 저장 공간을 정리하며 옮긴, 다시 만들지 못하는 것. `trash.yaml`(`kind`, `name`, `place?`, `at`, `files: [{as, from}]`)과 `files/<as>`. `from`은 원래 경로다. 15일 뒤 목록을 읽을 때 비운다. `trash.yaml`을 읽지 못하는 항목은 저절로 비우지 않는다. 연구 저장소의 노트 휴지통(§4.3)과 다르다 |
| `personal/`, `backup/` | 개인 저장소·백업 사본 |
| `agent-chats/<id>.json` | 에이전트 대화 (보관하며 압축한 원문은 `<id>.items.json.gz`). `titleBy`는 누가 정한 제목인지다(12/2): `line` = 첫 말의 첫 줄이나 피드백 대화의 자른 원문(12/23)(첫 답을 마칠 때 에이전트가 `chat_title`로 한 번 짓는다) · `agent` = 에이전트가 지음 · `user` = 사용자가 바꿈(에이전트가 덮지 않는다). 없으면 앱 · 중앙이 주고 연 제목이나 12/2 전 대화라 그대로 둔다. `jobs`는 백그라운드 일(하위 에이전트 · 뒤에서 도는 명령 · 모니터: id = SDK task_id · 종류 · 이름 · 상태 · 시각 · 결과 한 줄 · 물은 허락 카드 id, 대화마다 30개까지, `agentJobs.ts`, 11/30)이고 앱이 다시 켜지면 돌던 일은 멈춤으로 적는다. 맞추기가 개인 저장소의 `_chats/<컴퓨터>/<id>.json`으로 줄인 사본(`{row, items}`: 내 지시 · 에이전트 글 · 물음 · 계획 · 시안 카드에 한 답 · 고친 파일 이름 · 오류)을 올리고, 다른 컴퓨터는 그것을 보관함에서 읽기만 한다(`agentShare.ts`, 11/20). 긴 대화에서 잘린 앞줄은 그 옆 `<id>.older.jsonl`(한 줄에 `{n, it}`)로 올린다. 대화에 붙인 그림과 파일 가운데 10MB 이하인 것은 `<id>.files/<올린 번호>/<이름>`에 한 번만 올린다(안의 비밀 값은 가리지 못한다). 붙인 그림은 이 컴퓨터의 사용자 줄에서는 `pics`(`agent-uploads/<대화>/`의 ref)이고, 올린 사본에서는 `ref`와 `crop`이 같은 `upload` 첨부다: 옛 버전의 앱도 줄을 읽게 하려는 것이다. 작업 목록은 같은 파일의 `workBoard`(다른 컴퓨터가 읽는 모양)와 `work`(원본, 이어 갈 때 가져온다)에 있다. 열쇠 · 토큰 · 달력 주소는 가려서 올린다. 사용자가 지운 대화의 id는 `agent-chats/deleted-chats.txt`에 한 줄씩 적고, 그 사본은 `_chats/<컴퓨터>/_deleted/`로 옮긴다. 이 컴퓨터에 없다는 것만으로는 지우지 않는다(`chatBackup.ts`, 명세 186). 이 컴퓨터의 이름으로 올렸는데 이 컴퓨터에 없는 대화도 보관함에서 읽기만 한다 |
| `account-sync.json` | 설치판 계정 동기화(`accountSync.ts`)가 다른 컴퓨터의 프로젝트를 모두 받은 계정 (`restored: [로그인]`). 계정마다 한 번만 받으므로, 뒤에 프로젝트를 빼도 다시 받지 않는다 |

## 12. 고치기 API의 충돌 검사 요약

| 무엇 | 검사 |
|---|---|
| `research.yaml`, `note.yaml`, 원고 부분, 주제(주제 폴더면 `research.yaml`과 `topic.yaml` 함께), 진술, 개념노트, 분류, 매크로 | `baseHash` 필수 → 다르면 409와 `currentHash` |
| 코멘트 고치기·지우기·분류 | 코멘트 파일 `baseHash` |
| 맡긴 일 판단·답·다음 일 | 맡긴 일 파일 `baseHash` |
| 일지 고치기·지우기 | 그 기록의 지금 글 `was` |
| 일지·코멘트·맡긴 일 새로 만들기, 답 넣기 | 없음 (덧붙이기) |
| 프로젝트 개념 넣기·빼기, 주제 그림, 그림 이름·설명(`figures.yaml`), 논문의 관련 프로젝트(`papers.yaml`), 메인 노트 빼기 | 없음. 쓰기 바로 전에 파일을 다시 읽어 그 칸만 바꾼다 (다른 칸·주석은 남는다. 같은 칸을 동시에 고치면 나중 것이 남는다) |
| arXiv PDF 받기 (`materials/<키>.pdf`) | 이미 있으면 409 (덮지 않는다) |
| `STATUS.md` | 없음 (앱만 씀) |
| 공용 그림 삭제 (`figures.yaml`, §8) | `baseHash`(목록 행 `subjectsHash`) 필수 → 다르면 409. 화면의 사용자만, 쓰는 노트가 있으면 거절 |
| 작업물 상태 · 설명, 삭제 (`outputs/<폴더>/output.yaml`, §17) | `baseHash` 필수 → 다르면 409. 상태 바꾸기 · 삭제는 화면의 사용자만, 근거로 쓰이면 보관 · 삭제 거절. 건네기(새 판)는 없음 |

## 13. 결정과 프로젝트 규칙 (`decisions/`, `rules/`, 2026-10-13~)

옛 `GOVERNMENT/Court-Precedents/`(결정)와 그 프로젝트에만 해당하는 `Agents-Bylaws/`(규칙)를 workbench 안으로 옮긴 자리다(2026-10-13 결정 "연구 저장소 폴더" R2·G1). 여러 연구에 공통인 규칙은 저장소마다 두지 않고 관리자 개인 저장소의 `rules/research.md`에 한 번만 둔다(R1). 각 저장소 `AGENTS.md` 첫 줄이 그 파일을 가리키고, 앱은 개인 저장소 사본에서 읽어 `STATUS.md` "공통 규칙" 절(§9)과 MCP `rules`에 보인다.

```
workbench/
  decisions/2026-10-08-research-notes-layout.md  결정 하나 (왜 그렇게 정했나)
  rules/writing-style.md                        이 프로젝트에만 해당하는 규칙 하나
```

- 파일 이름: 결정은 `^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*\.md$`, 규칙은 `^[a-z0-9][a-z0-9-]*\.md$`. `decisions/`는 맨 위만, `rules/`는 맨 위와 한 겹 폴더(`rules/<폴더>/`, 명세 158)를 읽는다.
- 머리말: `title`(없으면 첫 `# 제목`, 그것도 없으면 파일 이름)과 `status`. status는 검토 문서와 같은 말이다: `draft`·`in-progress` 쓰는 중, `in-review` 사용자 검토 대기, `accepted` 승인, `closed`·`superseded` 끝남(`core/review-status.ts`, 옛 이름도 받는다).
- 두 폴더의 문서는 `sources.reviews`에 적지 않아도 검토 문서로 읽는다: `in-review`면 "사용자 검토 대기 문서"에 들어가고 작업 탭의 검토 대기 수에 센다. `in-review`인 규칙도 따르되, 승인된 규칙으로 보고하지 않는다.
- `accepted` 규칙과 결정은 사용자가 허락한 뒤에만 고친다. 결정을 뒤집을 때는 고치지 않고 새 결정을 쓰고 옛 것을 `superseded`로 둔다.
- `STATUS.md` 정본 위치에 두 폴더의 수가, "프로젝트 규칙" 절에 규칙 목록이 보인다(§9). `agent:check`는 이름 모양, 머리말·YAML, `status`, 제목을 본다.
- 규칙과 맨 위 `AGENTS.md` · `CLAUDE.md`는 사용자가 프로젝트 정보 › 규칙과 운영에서 고치고 잠근다(명세 126, `guideFiles.ts`). 앱은 본문만 쓰고 머리말은 그대로 둔다. 잠금은 머리말의 `locked: true`이고, 잠긴 파일은 423, 그 사이 바뀐 파일은 409, 에이전트의 요청은 403으로 거절한다. 프로젝트 대화의 셸과 쓰기 도구도 잠긴 파일을 쓰지 못한다(`guideLocks.ts`). `agent:check`는 잠긴 파일이 바뀐 것을 알린다.
- 에이전트는 이 파일들을 바꿀 글을 `guide_propose`로 카드에 낸다(명세 126, `agentGuideCard.ts`). 사용자가 카드에서 승인할 때만 앱이 본문에 쓴다. 카드를 연 뒤 파일이 바뀌었으면 쓰지 않는다. 잠긴 파일은 승인한 그 한 번만 쓰고 `locked: true`는 남긴다.
- 새 결정과 새 규칙도 `guide_propose`로 낸다(12/28, `createGuide`). 사용자가 카드에서 승인할 때만 앱이 `status: accepted` 머리말을 붙여 파일을 만든다. 같은 이름이 있으면 쓰지 않는다. 옛 결정을 대신하는 결정이면 옛 결정의 머리말 `status`만 `superseded`로 바꾼다. 앱은 그 밖에는 `decisions/`를 쓰지 않는다.

### 13.1 운영 문서 (`operations/`, 명세 158)

기호표 · 용어 · 파일 안내처럼 일하면서 자주 고치는 참고 글이다. 규칙과 달리 에이전트가 승인 없이 고친다. 지시가 아니다. 규칙과 다르면 규칙을 따른다(`operatingDocs.ts`).

- 자리: `workbench/operations/<이름>.md`와 `workbench/operations/<폴더>/<이름>.md`. 폴더 이름이 화면에 보이는 이름이다. 더 깊은 폴더와 링크는 읽지 않는다. 파일 이름의 꼴과 제목을 정하는 법은 규칙과 같다. 앱은 `operations/`와 `rules/`를 통틀어 같은 파일 이름을 새로 만들지 않는다.
- 에이전트는 `note_read` · `note_edit`로 읽고 고친다. 자기가 쓴 문단은 바로 고치고 수정 검토에 올리지 않는다. 사용자가 쓴 문단과 누가 썼는지 모르는 문단의 고침은 제안이 된다. 커밋하지 못한 고침은 수정 검토에 올린다. 작업 노트(§4)와 같다.
- 새 글은 `note_new`의 `operations`로, 운영 안에서 폴더 옮기기는 `note_move`의 `to_group`으로 한다. 기다리는 제안이 있거나 같은 이름의 파일이 있으면 옮기지 않는다. 에이전트는 규칙이나 노트를 운영 문서로, 운영 문서를 그 밖으로 옮기지 못한다.
- 사용자는 화면에서 두 폴더(`rules/` · `operations/`)의 글과 한 겹 폴더를 만들고, 이름을 바꾸고, 서로 옮기고, 지운다(`docFolders.ts`). 옮길 때 파일 이름은 그대로이고, 옮긴 것은 사용자의 커밋 하나다. 이름 바꾸기는 `title` 머리말이나 첫 `# 제목`만 바꾼다. 지우면 노트와 같은 휴지통에 15일 둔다. 잠긴 글은 423, 제안이 기다리거나 이름이 겹치면 409, 에이전트의 요청은 403으로 거절한다.
- `STATUS.md`에는 제목과 경로만 보인다(§9). 본문은 대화의 지침과 MCP `rules`에 들어가지 않는다.
- 「문서 관리 방식」은 보통 규칙 `workbench/rules/documents.md`에 적는다. 앱은 이 글을 읽어 동작을 바꾸지 않는다. `STATUS.md`의 운영 문서 절이 그 경로를, 없으면 주 대화가 `guide_propose`로 제안하라는 안내를 보인다.

## 14. 옛 연구 흐름 없앰 (2026-11-11)

10/14부터 쓰던 흐름 점(`workbench/flow/<id>.yaml`, 점 하나에 파일 하나)과 그 화면 · 판단 화면 · 판단 대기열, MCP `flow_*` · `finish_work`, `pnpm agent:start` · `agent:integrate`, 맡긴 일의 `flow` 칸, 기록의 `field` · `fieldHash`는 11/11에 없앴다(결정 "옛 흐름 없애기"). 일을 하는 자리는 흐름(§16) 하나다.

- 앱은 `workbench/flow/`를 읽지 않는다. 남아 있는 파일은 그대로 두거나 `archive/`로 옮긴다(앱이 지우지 않는다). 변경사항 화면에는 보통 파일로 보인다.
- 옛 점은 새 흐름으로 바꾸지 않는다. 흐름의 메시지와 독자는 사용자만 쓰기 때문이다.
- 옛 점의 기록 파일 `comments/flow-<id>.md`는 기록 화면에서 그대로 읽힌다(§6.1).
- 옛 형식의 전문은 이 문서의 11/11 전 판(git 이력)에 있다.

## 15. 바뀐 것 검사 (`agent:check`, 2026-10-15~)

`pnpm agent:check <저장소> [--base <ref>]`는 형식 검사에 더해, 기준 커밋 이후 바뀐 파일을 공통 규칙에 비춰 본다(`agentChanges.ts`). 긴 규칙 글 대신 기계가 판정할 수 있는 규칙은 여기서 잡는다.

- **기준:** `--base`로 준 ref, 없으면 origin의 기본 브랜치(`origin/HEAD`, 없으면 `origin/main`·`origin/master`), 그다음 upstream과 갈라진 곳. 모두 없으면 커밋하지 않은 변경만 본다. 기준 뒤 올리지 않은 커밋, 커밋하지 않은 변경, 추적하지 않는 새 파일을 모두 본다.
- 기준 뒤의 **모든 변경**을 본다. 맥에서는 사용자가 앱에서 한 것(커밋 전)도 섞일 수 있으므로, 에이전트는 자기가 바꾼 것만 되돌리고 나머지는 그대로 둔다.
- 오류가 하나라도 있으면 종료 값 1. 줄 끝 `[이름]`이 검사 이름이다.

| 이름 | 무엇 | 기본 |
|---|---|---|
| `frozen-folder` | `sources/`·`archive/`의 있는 파일을 고치거나 지우거나 옮김. 새로 넣는 것과 폴더 맨 위 `README.md`(안내, 옛 경로 → 새 경로 표)는 아래 경고만 | 오류 |
| `locked` | 머리말(또는 YAML) `locked: true`인 파일을 고침 | 오류 |
| `approval` | 노트를 해결로(`note.yaml` `state: done`), 맡긴 일을 `done`으로, `judged`·`answers`를 씀 | 오류 |
| `attempt-skipped` | 진행 중인 흐름(§16)이 있는데, 바꾼 노트를 그 흐름들의 어느 시도도 `files`로 가리키지 않음(11/11, 옛 `flow-skipped`를 바꿈). 진행 중인 흐름이 없으면 보지 않는다. 흐름과 상관없는 손질이면 넘어가도 된다 흐름이 읽기만 하게 되어 기본은 끔이다(12/23) | 끔 |
| `nonstandard-new-file` | 표준 배치 저장소에서 표준도 `folders:`도 아닌 맨 위 폴더에 새 파일 | 경고 |
| `user-zone` | 형식 2 작업의 사용자 구역(1절 · 5절 · 판정 · 확인 · 닫음)이 MCP 도구 밖에서 바뀜. 사용자가 앱에서 한 것도 걸린다 | 경고 |
| `confirmed-edit` | 해결 노트, `status: accepted` 결정·규칙을 고침 | 경고 |
| `outside-workbench` | `workbench/` 밖 변경 (맨 위 폴더마다 한 줄) | 경고 |
| `move-delete` | 지우거나 옮긴 파일 (한 줄로 묶음) | 경고 |
| `problem-human` | 흐름(§16)에서 사용자만 하는 것: 있는 흐름의 질문 · 메시지(예이면 · 아니오이면) · 독자 · 한도 · 후보 순서 · 상태 · 시작 · 종료를 바꿈, 방향 보고에 결정(`decision`)을 씀, 새 흐름을 제안(`proposed`)이 아닌 상태로 만들거나 메시지 · 독자를 채움, 흐름을 지우거나 옮김, 판정에 `by: user`를 씀, 주장에 승인(`accepted`) · 기각(`rejected`)을, 시도에 수정 요청(`returned`)을 씀 | 오류 |
| `problem-verdict` | 시도의 판정 규칙: 작업한 쪽(`worker`)이 자기 시도를 판정, 판정 기록 없이 성립 · 폐기, 보고(`did` · `result`) 없는 시도를 판정, 성립에 `verdict.check` 없음, 겨눈 주장(`claim`)이 없는 시도를 성립으로 판정, 검사 명령(`test`)이 있는 시도의 성립에 `verdict.tested: pass` 없음, 해 본 시도의 폐기에 `lesson` 없음 | 오류 |
| `problem-work` | 일하는 규칙: 사용자가 시작하지 않은 흐름 · 종료한 흐름 · 흐름 파일이 없는 폴더에 시도를 씀, 시작한 시도 수가 한도를 넘음, 방향 보고가 결정을 기다리는 동안 시작, 시작한 시도에 `worker` 없음, 보고에 `did` · `result` 없음, 질문 바로 아래의 주장에 `side` 없음, 출처 없는 제안, 낸 방향 보고를 고치거나 지움 · 결정 전에 하나 더 냄. 폐기가 이어진 정체와 후보 순서는 쓰던 때의 앱만 막았다 | 오류 |

- **PR 관문** (10/23): 연구 저장소 PR마다 Actions로 이 검사를 돌려 오류가 있으면 PR이 실패한다. 연구 저장소에는 `.github/workflows/agent-check.yml` 하나에 `uses: emergence-project/emergence-workbench/.github/workflows/research-check.yml@main`만 두고(그 파일 머리에 전문), 기준은 PR의 base 브랜치다. 관문은 공통 규칙 파일이 없어 기본 세기로 돈다. 에이전트의 브랜치를 검사하는 것이므로, 사용자가 앱에서 한 판단은 그 브랜치가 아니라 main에 올린다.
- **세기 바꾸기:** 공통 규칙 파일(§9, 설정 폴더의 `personal/rules/research.md` 또는 `RW_COMMON_RULES`) 머리말의 `checks:`가 이름마다 `error` · `warning` · `off`를 정한다. 모르는 이름과 값은 넘어간다.

```yaml
---
title: 연구 공통 규칙
checks:
  outside-workbench: off   # 코드도 함께 고치는 저장소에서
---
```


## 16. 흐름: 질문 › 주장 › 시도 (`problems/<흐름>/`, 2026-11-11~)

프로젝트의 "흐름" 화면(왼쪽 사이드바)이 읽는 파일이다(11/11 결정 "흐름과 연구 프로젝트 재설계", `problems.ts` · `routes/problems.ts`). 흐름 하나에 폴더 하나, 그 안에 흐름 파일 `problem.yaml`, 주장 하나에 파일 하나(`<번호>.yaml`), 시도 하나에 파일 하나(`<글자>.yaml`)를 둔다. 11/13 사용자 결정 "점 = 주장, 시도는 근거"로 주장이 자기 파일을 갖게 됐다(`problemFormat.ts` · `problemClaims.ts`).

**읽기만 (12/23, 명세 113):** 앱은 이 폴더를 읽기만 한다. 화면의 쓰는 단추와 MCP 쓰기 도구 열을 없앴고, HTTP 쓰기 길 열넷은 409로 거절하며 대신할 도구를 알린다. 새 질문은 작업(§7)에서 시작한다. 아래의 쓰는 길과 규칙은 쓰던 때의 것이고, 남은 파일을 읽을 때의 뜻이다. 앱 서버 없이 쓰던 `pnpm agent:problem`도 껐다(12/26): 치면 대신 쓸 것을 한 줄로 알린다.

**이름 (11/11):** 11/11부터 "흐름"은 질문과 그 아래 주장 · 시도의 줄기를 뜻한다(옛 흐름 점은 §14). 화면의 긴 이름은 프로젝트 종류를 따라 연구는 "연구 흐름 · Research flow", 업무는 "업무 흐름 · Workflow"이고, 짧게는 어디서나 "흐름 · Flow"다. 처음 이름이 "문제"여서 폴더(`workbench/problems/`) · 파일(`problem.yaml`) · API 경로 · MCP 도구(`problem_*`) · 명령(`pnpm agent:problem`) · 검사 이름(`problem-*`)에는 그 말이 남아 있고, 바꾸지 않는다.

- **흐름**은 예 · 아니오로 답할 수 있는 질문 하나다. 사용자가 메시지(답이 예일 때와 아니오일 때 논문에 쓸 한 문장씩)와 독자를 쓰고 시작해야 `open`이 된다(메시지 관문). 에이전트는 흐름을 시작하지 못하고, 일하다 떠오른 질문을 출처와 함께 `proposed`로 올리기만 한다.
- **주장** (11/13): 판단할 수 있는 한 문장이다. 진술(`statement`: 맞는지 틀리는지 가릴 수 있는 한 문장)과 조건(`condition`: 그 문장이 성립하는 범위, 선택)을 갖는다. 화면 차트의 점 하나가 주장 하나다. 질문 바로 아래의 주장은 질문의 어느 답을 받치는지 쪽(`side`: 예 `for_yes` · 아니오 `for_no` · 어느 쪽도 아님 `neither`)을 적고, 다른 주장 아래의 주장(`under`)은 그 주장의 근거다.
- **시도**는 주장(없으면 질문)을 겨눈 방법 하나다(`claim`). 후보를 먼저 늘어놓고 차례로 해 본다. 방법(`method`)은 무엇을 해 볼지이고, 주장의 진술은 해 보니 무엇이 참인지다. 주장은 두 길로 생긴다: 먼저 세우거나(화면 "＋ 주장", MCP `claim_add`), 시도의 보고에 진술을 적으면 그 진술이 새 주장이 되고 그 시도가 첫 근거가 된다.
- **주장의 상태는 적지 않고 근거에서 계산한다** (`claimStates`): 기각됐으면 폐기. 겨눈 시도 하나가 성립이고 폐기가 아닌 아래 주장이 모두 성립이면 성립. 시도는 성립인데 아래 주장이 남았으면 진행이고 응답의 `waiting`이 참이다(화면 "근거 대기"). 겨눈 시도에 판정 대기가 있으면 판정 대기. 겨눈 시도가 진행이거나 아래 주장이 후보가 아니면 진행. 겨눈 시도가 모두 폐기면 폐기. 그 밖은 후보. 성립한 시도가 없는 주장은 아래 주장이 모두 성립해도 성립이 되지 않는다.
- **판정**은 작업한 쪽이 아닌 쪽이 시도에 한다. 판정이 답하는 것은 하나다: 이 시도가 겨눈 주장이 이 시도의 근거(결과 · 파일 · 검사)에서 따라 나오는가. 그래서 주장 없이 질문을 바로 겨눈 시도는 성립이 되지 못한다. 질문의 답이 무엇인지, 그 주장을 사실로 받아들일지는 판정이 정하지 않는다(아래 승인). 성립은 교차 검증(`check`: 맞춘 조건 밖의 확인)이, 폐기는 폐기 사유 한 줄(`lesson`)이 있어야 한다.
- **승인**은 사용자가 흐름을 답(예 · 아니오)과 함께 닫을 때 주장에 한다. 앱이 그 답이 기대는 주장(그 쪽을 받치는 질문 바로 아래의 성립 주장과 그 아래의 성립 주장)을 모으고, 사용자가 주장마다 승인 · 수정 · 기각을 고른다. 모두 승인이어야 닫힌다(아래 "답과 승인").
- **예외 기록:** 이 규칙대로 되지 않은 일을 한 줄씩 모은다(`_exceptions/`, 아래). 2주 뒤 이 구조를 평가하는 자료다. 화면의 칸 이름(11/11 정돈): `by` 제안 · `worker` 작업 · `did` 작업 내용 · `result` 결과 · `verdict.note` 근거 · `verdict.check` 교차 검증 · `lesson` 폐기 사유 · `reopen` 다시 열 조건. 파일의 키는 그대로다.
- **한도와 방향 보고:** 시작한 시도가 한도에 닿거나 폐기가 셋 이어지면 새 시도를 시작하지 못하고, 사실만 적은 방향 보고를 낸 뒤 사용자의 결정(계속 · 좁히기 · 종료)을 기다린다.

```
workbench/problems/
  kempe-degree-five/
    problem.yaml
    1.yaml · 2.yaml · 3.yaml             # 주장: 이름이 번호
    a.yaml · b.yaml · c.yaml             # 시도: 이름이 글자
  _exceptions/<시각>-<6자>.yaml  # 예외 기록, 하나에 파일 하나 (밑줄로 시작해 흐름 id가 될 수 없다)
  .trash/<id>-<시각>/          # 시작하지 않은 흐름을 지우면 폴더째 옮긴다. 앱은 읽지 않는다
```

흐름 id는 `^[a-z0-9][a-z0-9-]{0,60}$`(질문의 영문 · 숫자에서 40자까지 만들고, 없으면 `problem`, 겹치면 `-2`). 주장 id는 번호(`^[1-9][0-9]{0,3}$`, 만든 순서로 1부터)이고, 시도 id는 글자(`^[a-z][a-z0-9]{0,11}$`, 앱은 흐름 안에서 만든 순서로 `a`, `b`, … `z`, `aa`를 준다)다. 화면의 시도 이름은 대문자(`B`)다. 번호와 글자가 갈려 파일 이름만으로 주장과 시도를 가린다. 11/13 전에 쓴 자리 이름(`b1` · `c1a`)도 시도로 읽는다.

```yaml
# problem.yaml
format: 1
question: 켐페 사슬 바꾸기만으로 차수 5 꼭짓점을 다섯 색 안에서 칠할 수 있는가?
state: open              # proposed 제안 · draft 쓰는 중 · open 진행 · closed 종료
by: user                 # 만든 이: user 또는 에이전트 이름
created: 2026-11-11      # 흐름은 날짜, 그 밖의 시각은 2026-11-11T15:20 꼴
source: heawood1890 3절   # 제안일 때: 어디서 나온 질문인가
if_yes: 평면 그래프의 5색 정리는 켐페 사슬 바꾸기 한 가지로 증명된다.     # 사용자만
if_no: 차수 5 꼭짓점에는 사슬 바꾸기 말고 다른 축약이 필요하다.           # 사용자만
reader: 그래프 색칠 증명을 처음 따라가는 대학원생                         # 사용자만
literature:              # 문헌 대조: 같은 일 · 가까운 일을 한 논문마다 사실 한 줄
  - { ref: heawood1890, fact: 켐페의 4색 증명의 틈을 지적하고 같은 사슬 논증으로 다섯 색을 보였다., by: claude-code, at: 2026-11-11T15:31 }
first_test: 이웃 다섯이 모두 다른 색인 가장 작은 예에서 손으로 확인한다.     # 가장 싸게 방향이 틀렸음을 보일 시험
grading: 차수 5 이하 꼭짓점이 있는 모든 경우를 다룬다.                      # 채점 기준. 없으면 탐색(결과는 사실로만)
limit: 6                 # 해 볼 시도 수. 없으면 6
opened: 2026-11-11T15:40
order: [a, b, c]         # 사용자가 정한 후보 순서 (없으면 만든 순서)
reports:                 # 방향 보고와 사용자의 결정
  - at: 2026-11-12T10:05
    by: claude-code
    why: limit           # limit 한도 · stuck 폐기가 이어짐 · exhausted 후보 없음 · asked 결과가 질문에서 벗어남
    for_yes: "B: 2–4 사슬을 바꾸면 색 2가 빈다."       # "예"의 문장을 받치는 결과 (글 한 덩어리. 없으면 칸을 뺀다)
    for_no: …                                         # "아니오"의 문장을 받치는 결과
    neither: "A: 사슬 하나로는 부족하다."              # 어느 쪽도 아닌 결과
    decision: { at: 2026-11-12T11:00, verdict: continue, note: 차수 4 이하를 마저 적는다, limit: 9 }   # continue · narrow · close
closed: { at: 2026-11-13T09:00, reason: …, answer: yes, basis: ['1', '2'] }   # 종료일 때. answer(yes · no)와 basis(승인한 주장의 번호)는 답과 함께 닫았을 때만
```

```yaml
# 2.yaml (주장)
format: 1
statement: 평면 그림에서 1–3 사슬과 v가 만드는 닫힌 곡선을 2–4 사슬은 건너지 못한다.   # 진술: 판단할 수 있는 한 문장
condition: 평면에 그린 그래프 (조르당 곡선 정리)                                    # 조건 (선택)
under: "1"               # 위 주장의 번호: 이 주장은 그 주장의 근거다. 질문 바로 아래면 없다
side: for_yes            # 쪽: for_yes · for_no · neither. 질문 바로 아래의 주장에만 적는다 (under가 있으면 적지 않는다)
by: claude-code          # 세운 이
created: 2026-11-11T16:00
from: e                  # 시도의 보고에서 생긴 주장이면 그 시도 (앱만 쓴다)
accepted: { at: 2026-11-13T09:00, by: user }          # 승인: 사용자가 흐름을 닫으며 이 주장을 받아들임 (앱만 쓴다)
rejected: { at: 2026-11-13T09:00, by: user, note: … } # 기각: 사용자가 닫으며 물리침. 이 주장은 폐기로 읽는다 (앱만 쓴다)
```

주장 파일에 상태는 없다(위 "근거에서 계산한다").

```yaml
# e.yaml (시도)
format: 1
method: 두 사슬이 교차하지 못함을 조르당 곡선 정리로 적는다
claim: "2"               # 겨눈 주장의 번호. 질문을 바로 겨누면 없다
state: reported          # candidate 후보 · active 진행 · reported 판정 대기 · holds 성립 · dropped 폐기
by: claude-code          # 후보를 적은 이
created: 2026-11-11T16:00
worker: claude-code      # 시작한 이 (시작할 때 적는다)
started: 2026-11-11T16:02
did: 평면 그림에서 2–4 사슬의 변이 닫힌 곡선과 만나는 자리를 따졌다.     # 작업 내용
result: 곡선 위 꼭짓점의 색은 1 · 3뿐이라 만나지 못한다.                  # 결과 (사실)
files: [workbench/topics/coloring/kempe-chains/note.md]                   # 원자료 · 코드 · 노트 (저장소 기준 경로, 폴더도 됨)
run:                                                                     # 실행 (선택): 결과를 낸 명령과 그때의 커밋
  command: python code/kempe_chains.py --graph icosahedron
  commit: 3f2a1b9c0d4e                                                   # 비우면 보고할 때의 HEAD를 앱이 적는다
  trailer: false                                                         # 그 커밋에 꼬리말 Attempt: <흐름>/<글자>가 없을 때만 앱이 적는다 (경고)
test: python code/kempe_chains.py --self-test                            # 검사 (선택): 판정하는 쪽이 다시 돌리는 명령
reported: 2026-11-11T17:10
verdict:
  at: 2026-11-11T18:00
  by: codex
  note: 다시 따라가 봤다
  check: 꼭짓점 8개인 다른 그림에서도 같다                               # 성립일 때
  tested: pass                                                           # 검사 명령을 다시 돌린 결과 (pass · fail)
  files: { workbench/topics/coloring/kempe-chains/note.md: 5c1d0e9a77b2 }  # 성립일 때 앱이 적는 파일 지문
  claim: 9a41c07be2d3                                                    # 성립일 때 앱이 적는, 겨눈 주장의 지문 (진술 + 조건)
when: 2026-10-12         # 한 날 (선택): 지난 일을 적을 때 그 일을 한 날. 비우면 근거 파일이 처음 커밋된 날을 앱이 적는다
origin: past             # 지난 일을 나중에 적은 것 (「＋ 한 일」, 앱만 쓴다)
returned: { at: 2026-11-12T20:00, by: user, note: … } # 수정 요청: 사용자가 그 주장을 돌려보냄. 다시 보고하고 판정받으면 없어진다 (앱만 쓴다)
lesson: …                # 폐기일 때: 다음 시도가 되풀이하지 않을 것 한 줄
reopen: …                # 고르기: 다시 열 조건
```

- **11/13 전의 시도 파일:** 그때는 시도가 진술 · 쪽 · 위 시도를 자기 파일에 적었다(`statement` · `condition` · `side` · `parent` · `needs` · `accepted`). 지금 앱은 그 칸을 모르는 칸으로 남겨 두고 읽지 않는다. 그런 시도는 질문을 바로 겨눈 시도로 보인다.
- **없는 주장을 가리킬 때:** 시도의 `claim`이나 주장의 `under`가 없는 번호면 질문 바로 아래로 읽고 `diagnostics`로 알린다.
- 읽기는 너그럽다: 모르는 칸은 남기고(쓸 때 그대로 둔다), 틀린 값은 그 칸만 버린다. 읽지 못한 파일은 `GET …/problems`의 `diagnostics`로 알린다.
- **누가 쓰나** (`routes/problems.ts`): 부른 쪽은 요청 머리 `x-rw-agent`(MCP 입구가 붙인다)가 있으면 그 에이전트, 없으면 사용자다.

| 하는 일 | 사용자 | 에이전트 |
|---|---|---|
| 흐름 만들기 | 쓰는 중(`draft`) | 제안(`proposed`)만, `source`가 있어야 하고 메시지 · 독자는 거절 |
| 질문 · 메시지 · 독자 · 한도 · 순서 고치기 | 됨 | 거절 |
| 문헌 대조 · 첫 시험 · 채점 | 됨 | 됨 |
| 시작(`open`): 메시지 둘과 독자가 있어야 | 됨 | 거절 |
| 종료(답과 주장 승인 · 수정 · 기각), 방향 보고에 결정, 시작 전 흐름 지우기 | 됨 | 거절 |
| 주장 세우기 · 후보 늘어놓기 · 시작 · 보고 | 됨 | 진행 흐름에서만. 순서가 있으면 다음 후보만 시작 |
| 판정 | 됨 | 자기가 작업한 시도와 지난 일(`origin: past`)은 거절 |
| 지난 일 적기 | 곧바로 판정된 근거 | 확인 대기로만 (`outcome` 거절) |
| 방향 보고 | 됨 | 됨 |
| 예외 기록 한 줄 | 됨 | 됨 (`refused` · `warned`는 앱만) |

- **보고와 주장** (`POST …/attempts/:aid/report`): 몸의 `statement`가 없으면 겨눈 주장을 그대로 받친다(질문을 바로 겨눈 시도는 근거 없는 보고로 남고 성립이 되지 못한다). `statement`가 겨눈 주장의 진술과 다르면 그 진술로 새 주장을 겨눈 주장 아래에 만들고(`from`에 이 시도), 시도의 `claim`을 새 주장으로 바꾼다. 질문을 바로 겨눈 시도면 새 주장은 질문 바로 아래에 생기고 `side`가 있어야 한다. 겨눈 주장이 이 시도의 보고에서 생긴 것이거나 이 시도가 돌려보내진 것(`returned`)이면 새로 만들지 않고 그 주장의 진술 · 조건을 고친다.
- **답과 승인** (`POST …/problems/:id/close`, 11/11 "흐름 시험판 1", 11/13부터 주장에): 몸은 `{ baseHash, reason?, answer?: yes|no, reviews?: [{ id: <주장 번호>, verdict: approve|return|reject, note? }] }`다. 답 없이 닫으면 사유(`reason`)가 있어야 한다. 답과 함께 닫으면 그 답이 기대는 주장(응답의 `basis.yes` · `basis.no`: 쪽이 그 답인 질문 바로 아래의 성립 주장과, 그 아래의 성립 주장)마다 검토가 있어야 하고, 기대는 주장이 하나도 없으면 거절한다. 수정(`return`)과 기각(`reject`)은 사유가 있어야 한다. 수정이면 그 주장을 겨눈 성립 시도가 진행(`active`)으로 돌아가 `returned`가 붙고 판정 · 보고 시각은 지워진다(작업한 쪽이 다시 보고하고 다른 쪽이 다시 판정). 기각이면 주장에 `rejected`가 적혀 그 주장이 폐기가 된다(시도의 판정은 그대로 남고, 그 주장과 아래 주장을 겨눈 후보는 시작하지 못한다). 하나라도 수정 · 기각이면 흐름은 닫히지 않고 그 처리만 저장된다. 모두 승인이면 주장마다 `accepted`를 적고 `closed`에 `answer`와 `basis`를 남긴다. 결정을 기다리던 방향 보고에는 종료 결정이 적힌다.
- **지난 일** (`POST …/attempts/record`, 11/14 "추천대로 시작"): 흐름을 열기 전이나 흐름 밖에서 한 일을 그 한 날(`when`)과 함께 적는다(화면 "＋ 한 일", MCP `attempt_record`). 몸은 `{ method, result, when?, claim?, did?, statement?, condition?, side?, files?, outcome?, lesson? }`이고 시도 파일에 `origin: past`가 붙는다. 한도와 정체(폐기 연속)에 세지 않는다. 사용자가 적으면 `outcome`(기본 성립)으로 곧바로 판정된 근거가 된다. 에이전트가 적으면 판정 대기로 남고, 그 판정(확인)은 사용자만 한다(에이전트는 `user-only`로 거절, `outcome`도 거절). 확인 전의 기록은 주장의 상태 계산에 들지 않고(주장 응답의 `unconfirmed`, 시도 응답의 `turn`, 목록 줄의 `confirm` 수), 화면은 사용자 차례로 주황을 붙인다. 사용자가 성립으로 확인할 때는 교차 검증을 묻지 않는다.
- **근거 공통 기준** (11/20 결정 "흐름 근거 공통 기준", 프로젝트와 상관없이 같다): ① 지난 일의 `when`을 비우면 `files`의 저장소 안 경로(절 표시 `#…`를 뗀 것) 가운데 가장 먼저 커밋된 날을 앱이 적는다(git에서 계산한 사실, 고칠 수 있다). ② 근거의 세기는 셋이다(`attemptStrength`, `packages/core/src/problems.ts`): 다시 돌림(실행 명령 `run.command`이나 검사 명령 `test`) · 다시 읽음(노트 절 · 증명 · `bib:` 키 등 그 밖의 경로) · 가리킴만(`pr:` · `commit:` · `issue:` · `#번호` · 커밋 해시 · GitHub PR · 커밋 주소 · `workbench/tasks/` · `workbench/log/`). 근거가 가리킴만이면 성립 판정과 성립으로 적는 지난 일을 `pointer-only`로 거절한다(출처로만 보인다). ③ 한 시도의 근거는 한 커밋에 닫고 그 커밋 메시지 끝에 꼬리말 `Attempt: <흐름>/<글자>`(예: `Attempt: kempe-degree-five/b`)를 붙인다. 보고할 때 그 커밋(`run.commit`, 비우면 HEAD)에 꼬리말이 없으면 보고는 받고 `run.trailer: false`를 적고 예외 기록에 `warned`(`no-trailer`)를 남긴다(2주 경고, 그 뒤 예외 기록과 함께 오류로 바꿀지 다시 본다). 꼬리말이 없던 지난 일은 근거에 커밋 해시를 적는 것으로 대신한다.
- **날과 순서:** 주장 응답의 `when`은 그 주장을 겨눈 시도 가운데 가장 이른 날(`when`, 없으면 `started`, 없으면 `created`), 시도가 없으면 주장을 세운 날이다. 형제 주장(같은 위 주장 아래)은 이 날 순으로 놓이고, 같은 날이면 번호 순이다.
- **주장이 바뀜:** 성립으로 판정할 때 앱이 겨눈 주장의 진술과 조건의 지문을 그 시도의 `verdict.claim`에 적는다. 뒤에 진술이나 조건이 바뀌면 그 시도 응답의 `restated`와 주장 응답의 `stale`이 참이 되고 화면은 파일이 바뀐 것과 같이 "판정 후 변경"으로 알린다.
- **예외 기록** (`problemExceptions.ts`, `GET · POST …/:rid/problem-exceptions`): 파일 하나가 한 줄이다.

```yaml
# _exceptions/20261111-1432-a1b2c3.yaml
format: 1
at: 2026-11-11T14:32
by: claude-code          # user 또는 에이전트 이름
kind: refused            # refused 거절(앱만) · warned 경고(앱만) · no-claim 진술 불가 · no-verdict 판정 불가 · needs-user 결정 필요 · workaround 우회 · other 기타
rule: self-verdict       # 거절일 때: user-only · not-open · order · not-yours · self-verdict · no-claim · test-not-run · no-basis · pointer-only, 경고일 때: no-trailer
problem: kempe-degree-five   # 선택
attempt: b1                  # 선택
what: 작업한 쪽은 판정하지 않습니다. 다른 에이전트나 사용자가 원자료로 판정합니다
instead: …               # 대처 (선택)
```

  앱 · MCP가 흐름의 규칙으로 요청을 거절하면 그 사실을 `refused`로 적는다(같은 날 같은 이 · 규칙 · 흐름 · 시도는 한 번). 한도 · 정체 · 결정 대기로 멈춘 것, 빠진 칸, 없는 id는 적지 않는다. 에이전트와 사용자는 규칙이 맞지 않았던 일을 한 줄로 더한다(무슨 일이 있었나를 사실로, 대처는 선택). 화면은 흐름 목록과 흐름 하나의 맨 아래에 접어서 보인다.

- **실행과 검사** (11/11 "옛 흐름 없애기" 나, `problemFiles.ts`): 보고의 `run.command`는 결과를 낸 명령(저장소 맨 위에서 돌릴 수 있게), `run.commit`은 그때의 코드다. 명령이나 파일이 있는 보고에서 커밋을 비우면 앱이 저장소의 HEAD 앞 12자를 적는다(git을 부르지 않고 `.git`을 읽는다. 저장소 맨 위에 `.git`이 없으면 적지 않는다). `test`는 판정하는 쪽이 다시 돌리는 검사 명령이고, 그 결과를 판정의 `tested`에 적는다. 검사 명령이 있는 시도는 에이전트가 `tested: pass` 없이 성립을 주지 못하고, `fail`이면 누구도 성립을 주지 못한다. 사용자는 돌리지 않고도 판정할 수 있다(화면에 "다시 돌리지 않음"). 앱은 명령을 돌리지 않는다.
- **판정 후 변경:** 성립으로 판정할 때 앱이 `files`의 경로마다 지문을 `verdict.files`에 적는다(파일은 내용 sha256의 앞 12자, 폴더는 그 안 파일 지문을 모은 값, 없는 경로는 `-`. 숨김 폴더 · `node_modules` · `__pycache__`는 빼고, 파일이 300개를 넘는 폴더는 적지 않는다). 읽을 때 지금 지문과 다르면 응답의 `changed`에 그 경로가 실리고(파일에는 쓰지 않는다), 화면의 "판정 후 변경" 표시와 이어받기 요약의 "판정 뒤에 파일이 바뀐 성립"으로 보인다. 판정을 되돌리지는 않는다: 다시 확인할지는 사람과 다음 에이전트가 정한다.
- **시도의 길:** `candidate` → (시작) `active` → (보고) `reported` → (판정) `holds` · `dropped`. 사용자는 해 보지 않은 후보나 진행 중인 시도도 폐기할 수 있다(후보는 폐기 사유 없이도). 겨눈 주장이나 그 위 주장이 기각됐으면 그 후보는 시작하지 못한다.
- **다음 후보**(`next`)는 일하는 순서(`order`, 그다음 만든 시각 순)에서 시작할 수 있는 첫 후보다.
- **멈춤**(`stop`, 앞의 것이 먼저): `decision` 방향 보고가 결정을 기다림 · `limit` 시작한 시도 수(`worker`가 있는 시도)가 한도 이상 · `stuck` 마지막 결정 뒤의 판정 가운데 최근 셋이 모두 폐기 · `exhausted` 시작할 후보도 진행 · 판정 대기도 없음. 멈춤이면 시작을 거절한다. 결정이 계속 · 좁히기면 한도를 올린다(준 값, 없으면 쓴 수와 한도 가운데 큰 쪽 + 3).
- **이어받기 요약** (`GET …/problems/:id/brief`, `problemBrief.ts`): 질문 · 메시지 · 독자 · 채점 · 주장(번호 · 계산된 상태 · 쪽이나 위 주장 · 진술 · 조건 · 근거가 된 시도) · 폐기 사유 · 사용자가 돌려보낸 시도 · 판정 뒤에 파일이나 주장이 바뀐 성립 · 판정 대기(겨눈 주장 · 검사 명령과 함께) · 진행 · 후보 · 다음 후보 · 한도를 3KB 안에 싣는다(`BRIEF_MAX`, 주장이 한 층 더 생겨 11/13에 2KB에서 올림). 넘치면 후보, 진행, 판정 대기 순으로 줄을 줄이고 주장과 폐기 사유를 끝까지 남긴다. STATUS(§9)의 "흐름" 절은 진행 중인 흐름을 한 줄씩 싣는다.
- **앱에서 고치기:** `GET · POST …/problems`, `GET · PATCH · DELETE …/problems/:id`, `POST …/problems/:id/open · close · claims · attempts · report · decide`, `POST …/problems/:id/attempts/:aid/start · report · verdict`, `GET · POST …/problem-exceptions`. 흐름 파일을 고치는 요청(`PATCH` · `open` · `close` · `DELETE`)은 읽을 때 받은 `hash`를 `baseHash`로 보낸다. 주장 세우기(`claims`: `{ statement, condition?, under?, side? }`)와 시도는 hash가 없다(시도는 상태로 막는다: 이미 시작한 후보는 다시 시작하지 못한다).
- **GitHub에 올리기(11/13):** 맥의 앱은 흐름 파일을 쓴 뒤(화면 · MCP) 기록과 같은 장치(§6.3 "GitHub에 올리기")로 `workbench/problems/`만 커밋해 푸시한다(설정 › 동기화의 올리기가 자동일 때, 커밋 제목 `Update flows from the research workspace app`). GitHub에서 다른 파일이 바뀌었으면 그 위에 올리고, 같은 파일이 양쪽에서 바뀌면 줄 단위로 합쳐 보며 부딪히면 올리지 않고 기록 올리기 실패로 알린다. 기록 탭의 "안 올린 기록" 수에는 세지 않는다. 수동이면 올리지 않는다(사람이나 에이전트가 커밋한다).
- **파일을 직접 고쳤을 때:** 위 규칙을 어긴 변경은 `pnpm agent:check`가 잡는다(§15의 `problem-human` · `problem-verdict` · `problem-work`). 읽지 못한 흐름 · 주장 · 시도 파일은 형식 검사의 오류다. 주장 파일에서는 사용자만 쓰는 칸(`accepted` · `rejected`)과 질문 바로 아래 주장의 `side`를 본다.

## 17. 작업물 (`outputs/<날짜>-<이름>/`, 2026-12-02~)

작업물은 **노트와 원고를 뺀 파일**이다: 대화가 사용자에게 건네는 계산 결과 · 데이터 · 그림 · 보고서 · 시안(2026-12-02 사용자 결정 「작업물 · Outputs」). 대화가 만든 파일의 경로만 글에 남기면 찾기 어려워서, 에이전트는 MCP `output_add`(앱 API `POST /api/researches/:rid/outputs`)으로 건네고 사용자는 프로젝트 › 자료 › 작업물에서 본다. 노트 · 원고는 작업물이 아니다(`note_new` · `note_edit`).

공부하며 쓰는 파일은 프로젝트가 아니라 공부 주제가 가진다: 같은 모양의 폴더가 라이브러리의 `study/<id>/outputs/`에 있다(§10.6, 2027-01-01).

### 17.1 폴더

```
workbench/outputs/
  2026-11-30-kempe-sec2/        <처음 건넨 날>-<이름의 영문 · 숫자> (같으면 -2, -3 …)
    output.yaml                 정보 (아래)
    2절 유도 점검 보고.md        지금 판의 파일 (이름은 건넬 때 정한 그대로)
    .versions/1/2절 유도 점검 보고.md   판마다 사본 (10MB 이하만, 지금 판도)
    .versions/2/…
    .gitignore                  10MB가 넘는 파일만: 그 이름 한 줄
```

- 폴더 이름은 `^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$`. 뒷부분은 파일 이름의 영문 · 숫자(없으면 `output`)이고, 폴더 이름은 한 번 정하면 바꾸지 않는다(근거가 이 경로로 가리킨다).
- 파일 이름은 한 단계(`/` · `\` · 제어 문자 없음, 120자까지)이고 `output.yaml` · `.gitignore` · `.versions`는 쓰지 않는다.
- **`data-space/`와 다른 점.** `data-space/`(§1.1)는 스크립트가 다시 만드는 산출물을 두고 손으로 고치지 않는다. 작업물은 대화가 사람에게 건넨 결과물 하나하나이고, 판 · 건넨 대화 · 상태가 붙으며 사용자가 폴더에서 고쳐도 된다(새 판이 된다). 스크립트가 늘 다시 만드는 것은 `data-space/`에, 대화가 「이것을 보라」고 건네는 것은 작업물에 둔다.

### 17.2 `output.yaml`

```yaml
format: 1
name: 2절 유도 점검 보고.md      # 지금 판의 파일 이름
description: 2절 식 (3)의 유도를 한 줄씩 따라간 보고   # 한두 문장 (선택)
kind: report                    # 옛 종류: figure · data · report · mockup · other. 읽기만 하고, 화면은 확장자로 정한 갈래(파일 · 데이터)와 형식을 보인다 (12/9)
chat: <대화 id>                  # 처음 건넨 대화 (없으면 대화 밖)
state: checked                  # waiting(기다림) · checked(확인함) · archived(보관)
archived: 2026-12-01T10:00      # 보관한 때 (보관일 때만)
changed: [workbench/notes/kempe/note.md]   # 마지막 새 판이 올 때 이 작업물을 쓰던 노트 (있을 때만, 17.5)
created: 2026-11-30T15:42
versions:                       # 오래된 것부터
  - n: 1
    at: 2026-11-30T15:42
    by: <대화 id>                # 건넨 대화. 폴더에서 고친 판은 me
    title: 켐페 노트 2절 다듬기    # 그때의 대화 이름 (선택)
    agent: claude-code          # 건넨 에이전트 (선택)
    note: 첫 판                  # 이 판의 한 줄 (선택)
    size: 812
    sha: <sha256 앞 12자>        # 10MB 이하만: 사용자 고침을 알아보는 값
```

- 모르는 칸은 앱이 고쳐 쓸 때도 그대로 둔다.
- **상태.** `waiting`은 건넨 뒤 사용자가 아직 보지 않은 것(사용자 차례, 주황 점 하나), `checked`는 본 것, `archived`는 보관한 것이다. 화면의 넷째 상태 **쓰임**(`used`)은 파일에 적지 않고 근거에서 계산한다(17.5).
- 상태(확인함 · 보관 · 꺼내기)는 사용자만 바꾼다(앱 화면, 에이전트 호출은 403). 근거로 쓰이거나 진행 중인 작업이 가리키는 동안은 보관하지 않는다(17.5).

### 17.3 판

- **건네기.** 같은 대화(대화 밖이면 같은 에이전트)가 같은 이름을 다시 건네면 그 폴더의 새 판이 되고 상태는 다시 `waiting`, 보관했으면 꺼낸다. 다른 대화면 새 폴더.
- 저장소 안의 파일은 커밋 전이어도 원본을 그대로 두고 복사한다(2026-12-23~). 임시 폴더의 파일은 옮긴다. 이 사본과 판의 사본은 디스크가 받쳐 주면(맥 APFS 등) 복제로 만들어, 같은 내용이 디스크를 한 번만 쓴다. 한쪽을 고쳐도 다른 쪽은 그대로다. 안 되는 디스크에서는 보통 복사다. 저장소 · 임시 폴더 밖, 링크, 폴더, `.git` 안, 이미 작업물인 파일은 거절한다.
- **사용자 고침.** 사용자가 폴더에서 지금 판을 고쳐 저장하면, 앱이 목록을 읽을 때 마지막 판의 `sha`와 견주어 달라졌으면 그 내용을 `.versions/<n+1>/`에 복사하고 `by: me`인 새 판으로 적는다. 기다림이었으면 확인함으로 센다. 예전 판의 사본은 그대로 남아 연다.
- **앱에서 고치기**(명세 92): 글 형식(`md · txt · tex · tikz · svg · csv · tsv`)인 작업물은 작업물 탭의 「수정」으로 앱 안에서 고친다(정보 칸의 「수정」은 그 탭을 수정 상태로 연다). `html`은 보고서로 건넨 것 말고는 보던 자리에서 고친다(명세 169). 글마다 주소(`data-text-path`)가 있으면 그 글만, 하나도 없으면 앱이 찾은 글을 고치고 파일에 표시를 남기지 않는다. 장은 머리의 앞 4KB에 적은 `<meta name="hz:slide-selector">`로 찾고, 없으면 `.slide`와 `.slides > section`으로 찾는다. 저장하면 지금 판 파일을 바꾸고 위 「사용자 고침」과 같이 `by: me`인 새 판이 된다. 사용자만(에이전트 호출 403), 읽을 때의 `output.yaml` hash가 같고 지금 판이 마지막 판의 `sha`와 같을 때만(폴더에서 고친 것을 아직 판으로 세지 않았으면 409). 10MB가 넘거나 git 밖인 파일은 거절한다. 에이전트는 고치지 않고 `output_add`로 다음 판을 건넨다. 옮긴 상자는 그 요소의 인라인 `translate: <x>px <y>px`로 남는다(12/28).
- **앱에서 만들기**(12/28): 사용자가 앱에서 새 HTML 슬라이드나 슬라이드의 사본을 만들면 첫 판이 `by: me`이고 상태는 `checked`다. 이런 작업물만 앱에서 이름을 바꾼다: `name`과 지금 판 · 모든 판 사본의 파일 이름이 함께 바뀌고, 폴더 이름과 확장자는 그대로다. 노트나 작업이 가리키거나 git 밖이면 바꾸지 않는다(400). 에이전트는 `output_add`의 `output`(폴더 이름)으로 이 작업물에 새 판을 건넨다. 첫 판이 `me`이거나 같은 대화가 건넨 것만 되고(아니면 403), 파일 이름은 그 작업물의 것을 쓴다.
- **10MB가 넘는 파일**은 git에서 뺀다: 작업물 폴더의 `.gitignore`에 그 이름 한 줄(`* ? [ ] ! #`와 앞뒤 공백은 `\`로). 이 컴퓨터에만 있고(화면 「이 컴퓨터에만」 · 「git 밖」), 지금 판의 사본을 두지 않으며 사용자 고침도 판으로 세지 않는다. 새 판이 오면 앞 판의 파일을 `.versions/<n>/`로 옮겨 둔다.
- 앱은 아무것도 저절로 지우지 않는다. 보관한 지 30일이 넘고 근거로 쓰이지 않는 것은 화면에 「정리해도 될 것 n개」로 알리기만 한다.

### 17.4 삭제

`DELETE /api/researches/:rid/outputs/:id`(`{ baseHash }`)는 화면의 사용자만(에이전트 호출 403), 읽을 때의 `output.yaml` hash가 같을 때만(다르면 409), 근거로 쓰이지 않고 닫지 않은 작업이 가리키지 않을 때만(400, 17.5) 그 폴더를 통째로 지운다. 화면은 확인 창에서 무엇이 사라지고 무엇이 남는지 적는다. git에 올렸던 판은 지난 커밋에 남는다.

### 17.5 근거로 가리키기와 「쓰임」

근거는 작업물을 **저장소 기준 경로** `workbench/outputs/<폴더>/<파일>`로 가리킨다.

- 노트 본문: 링크나 글에 그 경로(노트 폴더에서의 상대 경로 `../../outputs/<폴더>/…`도 된다). 그림 문단 `![설명](../../outputs/<폴더>/<파일>)`은 그 그림을 노트에 보인다. 저장소 안의 다른 그림(`../../../docs/figures/<파일>`)도 같다. 숨은 폴더(`.git` · `.versions`)의 것은 보이지 않는다.
- 흐름 시도의 `files:`(§16): `- workbench/outputs/<폴더>/<파일>` (`#절`은 붙여도 된다).
- 공용 그림으로 가져온 작업물: 공용 `figures.yaml` 항목의 `from`(§8)이 이 프로젝트 · 작업물이면, 그 그림을 `![[이름]]`으로 넣은 노트 · 개념노트가 쓰임이다. 쓰임은 노트마다 하나다.

앱은 목록을 읽을 때마다 노트 본문과 시도 파일에서 이 경로를 찾아 **쓰임**을 계산한다(`apps/server/src/outputUses.ts`). `output.yaml`에 적지 않는 까닭: 흐름의 주장 상태처럼(§16) 근거가 정본이어서, 근거에서 빼는 순간 저절로 적어 둔 상태로 돌아가고 두 곳이 어긋날 일이 없다. 쓰이는 동안은 보관 · 삭제를 거절한다.

**새 판 알림**(2026-12-23~, 명세 114): 노트는 판 번호 없이 지금 파일을 가리켜, 새 판이 오면 노트의 그림도 바뀐다. 건넨 새 판이 올 때 앱은 그 작업물을 바로 가리키던 노트를 `changed:`에 적는다. 앞 판도 아직 `waiting`이었으면 그때 적은 것에 더한다. `state`가 `waiting`이고 `changed:`의 노트가 지금도 가리키면 화면 상태는 쓰임이 아니라 기다림이고, API의 그 쓰임에 `changed: true`가 붙는다. `checked`로 바꾸면 쓰임으로 돌아간다. 새 판 뒤에 넣은 노트 · 공용 그림(사본)을 거친 노트 · 흐름 시도 · 사용자가 고친 판은 알리지 않는다. 그 사이 노트의 폴더를 옮기면 알림도 사라진다.

**작업의 참조**(2026-12-23~, 명세 114): 작업의 `outputs:`와 실행 기록(`runs.jsonl`)의 `out`이 작업물의 id나 `workbench/outputs/<폴더>/…`를 가리키면 쓰임 목록에 `kind: task`로 넣는다. 어느 작업의 것인지는 `output.yaml`에 적지 않는다. 작업은 최근에 고친 것부터 놓는다. 작업의 참조는 에이전트가 적으므로 노트 · 흐름의 근거와 다르게 다룬다(`packages/core/src/output-uses.ts`).

| 가리키는 것 | 상태 | 보관 | 삭제 |
|---|---|---|---|
| 노트 · 개념노트 · 흐름 시도 | 쓰임 | 거절 | 거절 |
| 진행 중인 작업(읽지 못하는 작업도) | 그대로 | 거절 | 거절 |
| 끝난 작업(「이대로 끝냄」 포함) | 그대로 | 됨 | 거절 |
| 버리거나 멈춰 닫은 작업만 | 그대로 | 됨 | 됨 |

### 17.6 API와 도구

- `GET …/outputs`(목록 · 모든 판 크기 · 정리해도 될 것) · `GET …/outputs/:id` · `GET …/outputs/:id/file?v=<판>`(스크립트는 돌지 않게) · `POST …/outputs/slides`(새 HTML 슬라이드, `{ from? }`, 사용자만) · `PATCH …/outputs/:id`(`{ baseHash, state?, description?, name? }`) · `PUT …/outputs/:id/text`(`{ baseHash, text }`, 앱에서 고치기 §17.3) · `DELETE …/outputs/:id` · `POST …/outputs/:id/reveal`(폴더에서 보기) · `POST …/outputs/:id/open`(`{ v?, print? }`, 기본 앱으로. `print`는 슬라이드의 인쇄 쪽을 기본 브라우저로) · `POST …/outputs`(건네기, `{ path, name?, output?, description?, kind?, note?, chat? }`). 계약은 `packages/core/src/contract/outputs.ts`.
- MCP `output_list` · `output_add`(`docs/guides/agent-mcp.md`).
- **라이브러리에서 가져오기**(화면만, 2026-12-09~, 12/2의 「라이브러리로 올리기」를 바꿈): 라이브러리 › 작업물 › 프로젝트별이 그림 형식(§8의 종류)인 작업물을 보인다(`GET /api/figures/outputs?rid=`, 보관 · 파일 없는 것은 뺀다. 가져온 것은 `pulled: { id, v }`, 그 뒤 새 판이 있으면 `newer: true`). 「공용으로 가져오기」(`POST /api/figures/import`, `{ rid, output, file?, name, description?, replace? }`)가 지금 판을 공용 그림에 사본으로 두고 `figures.yaml`에 `from`을 적는다(§8). 작업물 폴더와 상태는 그대로다. 가져온 공용 그림을 지워도(`DELETE /api/figures`, §8) 작업물은 남는다. 지식(개념노트 초안)으로 올리는 길은 없앴다. 노트가 가져온 공용 그림을 쓰면 원본 작업물의 쓰임으로 센다(§17.5).
