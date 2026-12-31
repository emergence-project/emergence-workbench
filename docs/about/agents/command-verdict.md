---
id: command-verdict
card: feature
tier: core
status: active
definition: layout/agents
component: 권한
title: { ko: 명령 판정, en: Command checks }
goal:
  ko: 사용자는 에이전트의 셸 명령이 하는 일대로 나뉘어, 읽기만 하는 명령은 묻지 않고 지나가고 앱이 끝까지 읽지 못한 명령은 한 번 묻는 것을 본다.
  en: The user sees an agent's shell commands sorted by what they do, so read-only commands pass without asking and commands the app could not read fully ask once.
summary:
  ko: 앱은 명령을 읽기 · 편집 · 삭제 · 실행 · 웹 보기 · 외부로 나눕니다. 끝까지 읽은 명령만 묻지 않고 지나가고, 경로는 적힌 글자와 실제 자리 둘 다로 봅니다. 판정은 글을 읽는 것이라 모든 꼴을 막지 못하고, 그것은 OS 격리가 막습니다.
  en: The app sorts commands into read, edit, delete, run, web view and outside. Only commands it read fully pass without asking, and paths are checked both as written and by where they really point. The check reads text, so it cannot stop every form; OS isolation stops the rest.
code:
  - apps/server/src/agentPolicy.ts
  - apps/server/src/restorableDelete.ts
  - apps/server/src/agentPlaces.ts
  - apps/server/src/agentOutside.ts
  - apps/server/src/agentAppTree.ts
  - apps/server/src/agentTemp.ts
  - apps/server/src/agentSettingsPlace.ts
  - packages/core/src/chat-tree.ts
  - packages/core/src/chat-auto.ts
  - packages/core/src/chat-cleanup.ts
  - packages/core/src/chat-envdump.ts
  - packages/core/src/chat-evaluates.ts
  - packages/core/src/chat-gh.ts
  - packages/core/src/chat-known.ts
  - packages/core/src/chat-less.ts
  - packages/core/src/chat-loopback.ts
  - packages/core/src/chat-once.ts
  - packages/core/src/chat-place.ts
  - packages/core/src/chat-pycode.ts
  - packages/core/src/chat-readings.ts
  - packages/core/src/chat-sure.ts
  - packages/core/src/chat-units.ts
  - packages/core/src/chat-readonly.ts
  - packages/core/src/chat-sed.ts
  - packages/core/src/chat-shell.ts
  - packages/core/src/chat-unwrap.ts
  - packages/core/src/chat-vars.ts
  - packages/core/src/chat-xargs.ts
  - apps/server/src/mcpToolKinds.ts
  - apps/server/src/mcpResearchWrites.ts
---
<!-- ko -->
- **하는 일로 나누기**(10/28): 앱은 명령을 **읽기**(ls · cat · grep · git log, 프로젝트와 등록한 폴더 안) · **편집**(sed -i · mv, 읽는 프로그램의 쓰는 옵션 `less -o` · `file -C`도) · **삭제**(rm · 고친 것 버리기) · **실행**(python · julia · pnpm test, 모르는 명령도) · **웹 보기**(웹 검색 · 페이지 읽기, 그리고 `gh`로 읽기만 하는 명령) · **외부**(폴더 밖 · git push · `gh`로 쓰기 · 설치 · 내려받기)로 나눕니다.
  - `less` · `more`는 아는 옵션만 읽기로 둡니다(12/30). 그 밖의 인자는 셸 명령을 돌릴 수 있다고 보아 실행으로 나누고, 읽지 못한 명령으로 묻습니다. 시작할 때 돌릴 명령(`+!…`)과 열쇠 설정(`--lesskey-src` · `-k`)이 그렇습니다. 흔한 옵션과 `+F` · `+G` · `+/글` · `+10`은 전처럼 읽기입니다. 값을 모르는 낱말(`less $x` · `xargs less`)은 아직 묻지 않습니다.
- **gh 읽기**(11/26): `gh pr view` · `gh pr checks` · `gh pr list` 같은 보기 · 목록 · GET은 전에는 모두 「외부」라 그때마다 물었습니다. 이제는 글자 그대로 적은 읽기 명령이고, 출력이 화면이나 읽기만 하는 프로그램(`tail` · `grep` · `jq` …)으로만 갈 때 「웹 보기」로 봅니다. 변수 · 치환이 든 것, `| sh`처럼 받아 온 글을 돌리는 것, 파일에 쓰는 것, 다른 주소로 보내는 것은 전처럼 「외부」입니다.
- **값을 모르는 변수**(11/26): 값을 알 수 없는 변수가 `find` · `fd` · `git` · `sed`의 인자 맨 앞에 오면(`find . $x` · `git log $branch`) 무엇이 될지 몰라 「외부」로 한 번 묻습니다. 값이 `-delete`면 지우고 `-i`면 파일을 고치기 때문입니다. 그 줄에 글자 그대로 적은 값(`x=a`), 글자로 시작하는 낱말만 도는 반복 변수(`for f in src/*.ts`), 낱말 가운데의 변수(`src/$f`), `find -name "$pat"`처럼 값 자리의 변수는 묻지 않습니다.
  - `xargs`가 붙이는 낱말도 값을 모르는 낱말입니다(12/28). 붙는 낱말에 따라 파일을 쓸 수 있는 프로그램은 읽기로 보지 않고 묻습니다. 붙는 낱말이 `awk`의 코드가 되는 줄(`echo x | xargs awk`)도 묻습니다(12/29). 옵션 하나로 다른 명령을 돌리는 `rg` · `ag`도 붙는 낱말이 옵션 자리에 오면 묻습니다. `ls | xargs grep 글`은 묻지 않습니다(12/31). 붙는 낱말이 하는 일을 바꾸지 못하는 줄(`ls | xargs wc -l`)은 묻지 않습니다. `xargs` 뒤의 명령에서도 작은따옴표 안의 `$`는 변수로 보지 않습니다(`ls | xargs awk '{print $1}'`, 12/30).
- **이음표와 돌려보내기**(12/23, 보관된 명세 `.agents/specs/archive/126-shell-reading.md`): 앱은 이음표(`|` · `&`)와 돌려보내기 기호를 zsh가 읽는 대로 나눕니다. bash가 다르게 읽는 기호가 있으면 bash로도 읽고 무거운 쪽을 씁니다. 표에 없는 이름의 명령은 언제나 모르는 프로그램입니다.
  - 받는 파일의 이름은 치환이나 펼침으로 적어도 끝까지 읽고, 프로세스 치환 안의 명령도 봅니다(12/23, 보관된 명세 `.agents/specs/archive/127-shell-reading-rest.md`). 감싼 셸이 dash · ksh일 수 있으면 그 셸로도 읽습니다. 이름의 끝을 셸마다 다르게 읽으면 앱이 끝을 정하지 않고, 빈칸마다 그 뒤를 명령으로도 봅니다. 다르게 읽어 찾은 「외부」는 한 번 묻고, 편집을 막는 대화(읽기 전용 · 계획 승인 전)에서는 전처럼 막습니다.
  - 줄 앞의 따옴표 글 · 펼침 · 치환이 뒤 명령을 가리지 못하게, 셸마다의 읽기로도 읽습니다(12/23, 명세 `.agents/specs/archive/128-shell-quote-reading.md`). 어느 셸이나 똑같이 읽는 것이 확실한 데까지만 따옴표를 믿고, 그 뒤는 빈칸 · 이음표마다 명령으로도 봅니다. 맨 바깥 줄이 하는 일은 에이전트의 셸인 zsh의 읽기로만 정합니다. 커밋 · PR 글이나 셸 스크립트가 아닌 파일로 가는 히어독 본문은 이 읽기에서 뺍니다. 따옴표 없는 구분자로 쓴 본문에서는 실제로 도는 치환만 봅니다.
- **되살릴 수 있는 지우기**(12/23): 「자동」에서는 git으로 그대로 되살릴 수 있는 지우기를 묻지 않습니다. 줄이 `rm` · `git rm`만으로 되어 있고, 지우는 것이 모두 저장소 안의 커밋한 그대로인 파일일 때입니다. 고친 파일, git이 모르거나 무시하는 파일, 보호 경로, 무늬 · 변수 · 따옴표가 든 줄, 자리를 모르는 상대 경로는 전처럼 묻습니다.
- **읽기 줄의 낱말**(12/24): 「자동」과 앱 고치기 대화에서, 줄 전체가 읽기이거나 `gh` 읽기면 줄에 든 낱말 때문에 묻지 않습니다. 전에는 `cat docs/curl.md`나 `gh issue view 3`을 「외부로 보내기」로 물었습니다. 단순한 한 줄만 그렇습니다. 여러 줄 · 백틱 · `env` · `/dev/tcp`가 든 줄, 비밀이 든 곳을 읽는 줄, 끝까지 읽지 못한 줄은 전처럼 묻습니다. 앱이 읽기로 잘못 본 한 줄은 묻지 않고 지나갈 수 있고, 이 위험은 받아들였습니다(명세 132).
- **heredoc 본문**(11/26): `cat`이나 `python`이 받는 heredoc(`<<`)의 본문은 명령으로 읽지 않습니다. 본문에 든 소스 글의 경로 모양 · 명령 모양 낱말로 묻지 않습니다.
  - python 코드는 폴더 밖을 가리키는 글(홈 · 시스템 폴더의 경로, `..`으로 벗어나는 경로, 홈을 얻는 코드)만 외부로 봅니다. 다른 프로그램을 돌리는 코드(`os.system` · `subprocess`)가 있거나 python의 출력을 `| sh`처럼 다른 프로그램이 받으면 전처럼 본문 전체를 읽습니다(`tail` · `grep`처럼 출력을 읽기만 하는 것이 받을 때는 뺍니다).
  - 비밀이 든 곳 · 밖으로 보내기 · 앱 다시 시작을 한 번 묻는 판정과, 앱 수정 대화에서 앱이 맡는 명령(`git push` · `gh pr`)을 막는 판정은 `cat`이 받는 본문만 빼고 봅니다. 메모에 그런 낱말이 들어 있다고 막거나 묻지 않습니다. python이 받는 본문은 이 판정들에서 빼지 않습니다(코드는 파일을 스스로 읽고 프로그램을 스스로 돌립니다). 격리가 걸리고 환경의 폴더만 읽는 앱 수정 대화(맥)는 그 낱말을 말하기만 하는 것이 분명한 줄(상태만 보는 명령 · 글을 적은 커밋)을 막지 않습니다(12/26, [명령의 OS 격리](#/about/promises/command-sandbox)).
  - 틀림없는 꼴에서만 그렇습니다: `<<` 앞과 받는 줄에 따옴표 · 치환 · 묶음이 없고, 앞의 명령이 `cd` · `mkdir` 같은 것뿐일 때입니다. 본문을 다른 프로그램이 받는 꼴(`cat … | sh` · `bash <<`)과 그 밖의 꼴은 전처럼 본문도 명령으로 읽습니다. 파일로 쓴 뒤 그 파일을 돌리는 것은 쓰기 도구로 쓰고 돌리는 것과 같아서, 파일의 내용은 보지 않습니다.
  - 끝까지 읽지 못한 줄은 강제 푸시 · 되돌리기 같은 막는 일의 낱말만 있어도 막습니다. 셸 스크립트가 아닌 파일에 `cat`이나 `tee`로 적는 본문의 낱말은 여기서 뺍니다(12/31). 그래서 코드의 `items.push(…)`를 강제 푸시로 보지 않습니다. 구분자에 따옴표가 있고, 나머지 명령이 모두 파일을 셸로 돌리지 않는다고 아는 것(`cat` · `rm` · `node` · 단순한 `sed` · `git status` 등)이며, 그 명령이 쓰는 파일도 모두 셸 스크립트가 아닌 것을 확장자로 알 때만 뺍니다. 모르는 명령이 하나라도 있거나 줄에 `.git` · `hooks` · `package.json`이 있으면 빼지 않습니다.
- **끝까지 읽은 명령만 묻지 않고 지나갑니다**(11/27, OS 격리 밖의 대화): 자동 · 편집 자동 · 실행을 켠 묻기에서 묻지 않던 명령도, 앱이 끝까지 읽지 못했으면 한 번 묻습니다. 아는 프로그램(읽기 · 편집 · 삭제 · 외부로 나눈 것과 `git` · `pnpm` · `node` · `python3` 같은 개발 도구, 저장소 안의 스크립트)과 아는 셸 문법만으로 된 줄이 읽은 줄입니다.
  - 모르는 프로그램은 「실행 · 이름」으로 묻고 「늘」로 그 프로그램을 허락할 수 있습니다.
  - 그 밖의 줄은 「읽지 못한 명령 · 까닭」으로 그 줄만 한 번 묻습니다: 변수로 정한 프로그램(`$cmd a`), 풀지 못한 치환, 값을 모르는 변수를 옵션 자리나 쓰는 곳에 둔 것(`sort $o f` · `tree $x` · `uniq $x` · `cp a "$dest"`), 다른 프로그램을 바꾸는 환경 변수(`PATH=…` · `GIT_PAGER=…`), 다시 읽히는 글이나 다루지 않는 문법(`eval` · `source` · `alias` · 함수 정의 · `setopt` · zsh 펼침 플래그).
  - 값을 모르는 변수 때문에 「외부」로 묻는 줄도, 변수 말고 다른 까닭으로 끝까지 못 읽었으면 「읽지 못한 명령 · 까닭」으로 묻습니다(12/12, `git -C $(…) -c a=b log` · `git --exec-path=… log $(…)`). 변수만 모르는 줄(`git log "$x"`)과 밖으로 보내기 · 앱 서버 부르기 카드는 그대로입니다.
  - `cat` · `git` · `python3` 등이 받는 따옴표 붙은 heredoc 본문은 자료라서 읽지 않습니다(커밋 메시지의 It's 같은 글로 묻지 않게). `python3 -c`의 코드처럼 프로그램이 받는 글 속은 읽지 않습니다(앱 설정 폴더만은 아래처럼 찾습니다). 이미 묻거나 막는 판정은 그대로라, 이 검사로 가벼워지는 줄은 없습니다.
  - 「읽지 못한 명령」 카드는 사용자만 답합니다(12/2 사용자 결정): 중앙의 `chat_answer`는 거절되고, 작업 현황의 내 차례에 보입니다([중앙이 하는 것과 남기는 것](#/about/agents/central-rules)).
  - 명령에 앱 설정 폴더(`~/.config/research-workspace`, `RW_CONFIG_DIR`로 옮겼으면 그 폴더)가 보이면 한 번 묻습니다(12/29 사용자 결정, OS 격리 밖의 대화). `python3 -c`의 코드처럼 프로그램이 받는 글 속에 적힌 것도 봅니다. 카드 이름은 「앱 설정 폴더」이고 「늘」이 없으며 사용자만 답합니다. 읽기나 웹 보기만 하는 명령과 그 대화의 작업 폴더를 적은 명령은 전과 같습니다. 코드가 이어 붙여 만든 경로, 셸의 무늬로 적은 경로, 코드 속에 상대 경로로 적은 새 파일, 스크립트 파일의 속은 보지 못합니다.
- **경로는 글자와 실제 자리 둘 다로 봅니다**(11/27 보안 검토): 앱은 명령의 경로를 적힌 글자로도, 이 컴퓨터의 파일로도 보고 둘 다 안이어야 안으로 칩니다. 프로젝트 안의 링크는 따라갑니다(링크가 홈의 열쇠나 다른 폴더를 가리키면 그곳으로, 대상이 없는 링크는 밖으로 봅니다).
  - 「편집 자동」은 git 내부(`.git`, 훅과 설정은 git이 실행합니다)를 건드리는 명령을 「git 내부」로 한 번 묻습니다: `.git/…`을 적은 경로, 그곳을 가리키는 링크, `.g*`처럼 맞을 수 있는 무늬, `cd "$(git rev-parse --git-dir)"`. 실행을 켠 대화와 자동 모드 · 앱 고치기 대화도 그렇습니다.
  - 앱 고치기 대화의 파일 쓰기 도구도 실제로 써질 자리로 봅니다(12/22). 링크를 따라간 자리가 작업 폴더 밖이거나, 대상이 없는 링크이거나, 경로에 `.git` 폴더가 있으면(`.GIT` 같은 대소문자 · 하위 폴더의 `.git` 포함) 묻지 않고 막습니다. 보호 경로와 다른 대화가 고친 파일도 그 자리의 실제 파일 이름으로 견줍니다.
  - 정해 둔 원격 이름이 아닌 주소와 주고받기(`git fetch https://…` · `git ls-remote …` · `git remote show <주소>`), 원격 주소 정하기(`git remote add` · `set-url`), 이 저장소의 git 설정 쓰기(`git config core.hooksPath …`)는 「외부」입니다. 주소에 읽은 글을 실어 보내거나 git이 돌릴 프로그램을 바꿀 수 있어서입니다(읽기 전용 대화에서는 막습니다).
  - 읽기 전용 대화는 파일이나 git을 고치는 일이 든 줄을 막습니다(12/26). 돌린 명령의 출력은 `/tmp/…`처럼 그대로 적은 임시 폴더의 파일에 받을 수 있습니다. 그 자리를 변수(`$TMPDIR`는 됩니다)나 상대 경로로 적으면 막습니다. 읽기 명령의 출력을 `>`나 `| tee`로 임시 폴더 바로 아래의 파일에 받는 줄은 읽기로 봅니다(12/28, `git log > /tmp/x.log`). 아래 폴더 · 무늬 · 비밀이 든 줄과 계획 승인 전은 전처럼 막습니다.
  - 맡긴 일 · 일지 · 흐름 기록 도구도 쓰기로 세어, 읽기 전용 · 계획 승인 전에는 막고 묻기면 묻습니다. 앱 서버의 열쇠는 서버만 쥐고, 앱이 띄우는 git · 에이전트 · 터미널은 물려받지 않습니다.
- **`printf` · `test` · `[`는 아는 꼴만**(12/26): 중앙 대화가 묻지 않고 돌리는 「상태만 보는 명령」에는 이 셸 내장 명령들의 안전하다고 아는 꼴만 둡니다. 나머지는 묻습니다.
  - `printf`는 서식이 글자 그대로여야 하고, 역슬래시는 `\n` · `\t` · `\\`만, 자리는 `%%` · `%s` · 수 자리만 됩니다. 글자 자리(`%s`)에는 무엇이든 되고, 너비는 수로 적은 것만 됩니다. 수 자리(`%d`)가 하나라도 있으면 인자가 모두 글자 그대로이고 그 자리는 수 글자여야 합니다. 그래서 `printf '%d' "$(wc -l < f)"`는 묻고, `%s`로 적으면 묻지 않습니다. 변수를 바꾸는 옵션과, 변수 · 치환이 든 서식에 인자를 붙인 줄은 뺍니다.
  - `test` · `[`는 연산자가 글자 그대로이고, 변수와 치환은 따옴표로 싸야 합니다(`[ -n "$x" ]`). 수 비교(`-eq` · `-gt`)가 있으면 인자가 모두 글자 그대로여야 합니다. 그래서 `[ "$(ls | wc -l)" -gt 0 ]`는 묻습니다. 변수는 이름만 적은 `"$x"` · `"${x}"` 꼴만 됩니다.
  - 입력을 파일에서 받거나 낱말의 경계가 분명하지 않은 `printf` · `test` · `[`는 뺍니다(12/27). `2>/dev/null`은 됩니다.
  - 배열의 첨자는 수 · `@` · `*`만 됩니다.
  - `${#x}`는 늘 수이지만, `${ }` 안의 고침은 전부터 모두 막습니다. 이 규칙은 그대로 두었습니다. `${x:-0}`은 x의 값을 몰라 막습니다.
  - 반복문(`for f in …`)의 변수는 소문자로 시작하는 이름이나 한 글자 대문자만 됩니다. 셸이나 다른 프로그램이 쓰는 이름은 막습니다.
- 판정은 명령 글을 읽는 것이라 모든 꼴을 막지는 못합니다(무늬로 링크를 가리키기 · 줄 안에서 `cd`로 옮긴 뒤의 상대 경로 · 함께 읽는 폴더에 쓰기 등). 그것은 [OS 격리](#/about/promises/command-sandbox)로 막을 일입니다.
### 목적
- 읽기만 하는 명령까지 묻느라 에이전트가 멈추지 않게 하고, 무엇을 할지 모르는 명령은 사용자에게 묻습니다.
### 의도
- 앱은 명령을 끝까지 읽고 하는 일대로 나눕니다. 읽지 못한 것은 묻는 쪽으로 기울이고, 글 판정이 닿지 못하는 것은 OS 격리에 맡깁니다.
### 종결 조건
- 사용자는 명령 판정을 실제 연구에 쓴다.
- 사용자는 `gh pr view` · heredoc 메모 같은 읽기 명령에 허락 카드가 뜨지 않는 것을 본다.
- 사용자는 앱이 읽지 못한 명령에 그 까닭이 적힌 카드를 받는다.
### 범위 밖
- 명령 글 판정만으로 모든 꼴을 막는 것. 글이 닿지 못하는 꼴은 OS 격리가 막습니다(11/27 보안 검토).
### 중단 조건
- 사용자가 모든 대화를 OS 격리 안에서 돌려 글 판정이 필요 없다고 판단할 때.
### 지킬 것
- 끝까지 읽지 못한 명령은 묻지 않고 지나가지 않습니다. 이미 묻거나 막는 판정은 이 검사로 가벼워지지 않습니다.
- 경로는 적힌 글자와 실제 자리가 둘 다 안일 때만 안으로 칩니다.
- 「읽지 못한 명령」 카드는 사용자만 답합니다.
- 앱 서버의 열쇠는 서버만 쥐고, 앱이 띄우는 git · 에이전트 · 터미널에 물려주지 않습니다.
### 결정
- **에이전트 대화의 명령을 하는 일(읽기 · 편집 · 삭제 · 실행 · 웹 보기 · 외부)로 나눈다.** (2026-10-28)
  - 출처: #298
- **파일을 고치는 heredoc 명령을 덜 묻는다: `cat` · `python`이 받는 본문은 명령으로 읽지 않는다.** (2026-11-26)
  - 출처: #712
- **`cat`으로 쓰는 메모의 글로 막거나 묻지 않고, python 출력을 다른 프로그램이 받는 꼴은 본문을 읽는다.** (2026-11-26)
  - 출처: #713
- **값을 알 수 없는 변수가 `find` · `fd` · `git` · `sed`의 인자 맨 앞에 오면 한 번 묻는다.** (2026-11-26)
  - 까닭: `find . $x`가 `-delete`일 수 있다.
  - 출처: #722
- **끝까지 읽은 명령만 묻지 않고 지나간다.** (2026-11-27)
  - 출처: #725
- **링크를 따라가고, git 내부 쓰기 · 새 주소와 주고받기 · git 설정 쓰기는 묻는다.** (2026-11-28)
  - 까닭: 11/27 앱 전체 보안 검토.
  - 출처: #768
- **읽지 못한 명령의 허락 카드는 사용자만 답한다.** (2026-12-02)
  - 출처: #971, 사용자 결정
- **이름으로 모르는 git 하위 명령은 읽지 못한 명령이다. 셸이 펼치는 하위 명령(`git "$(echo push)"`) · xargs 가 붙이는 하위 명령 · 별칭으로 앱 고치기 대화의 올리기 막기가 카드 없이 지나갔다(할 일 31 검토).** (2026-12-09)
- **git 전역 옵션 뒤의 따옴표 밖 치환은 다시 읽지 못한 명령이다.** (2026-12-12)
  - 까닭: 명세 57(#1193)이 치환을 값을 모르는 변수로 보며 이런 줄이 가벼운 「외부」로 내려갔다.
  - 다시 볼 때: 명령 판정이 따옴표 밖 치환의 값을 읽을 수 있게 될 때.
  - 출처: #1208, 명세 82
- **자동에서는 git으로 그대로 되살릴 수 있는 지우기를 묻지 않는다. 12/9의 「지우기는 모두 무겁다」를 자동에서만 좁힌다.** (2026-12-23)
  - 까닭: 되돌릴 수 있는 일로 자동 대화가 멈추지 않게(사용자 요청 12/14). 12/9에 걱정한 둘은 이렇게 막는다: 저장소 설정의 프로그램을 돌리지 않는 git 읽기만 쓰고, 셸의 자리는 절대 경로나 앞의 `cd <절대 경로>`로만 안다.
  - 다시 볼 때: 자동 대화의 명령이 모두 OS 격리 안에서 돌게 될 때.
  - 출처: #1310, 사용자 요청 12/14

<!-- en -->
- **Sorted by what they do** (10/28): the app sorts commands into **read** (ls, cat, grep, git log, inside the project and registered folders), **edit** (sed -i, mv, and writing options of reading programs such as `less -o` and `file -C`), **delete** (rm, discarding changes), **run** (python, julia, pnpm test, unknown commands too), **web view** (web search, reading pages, and read-only `gh` commands) and **outside** (outside the folders, git push, writing with `gh`, installing, downloading).
  - `less` and `more` count as reads only with options the app knows (12/30). Any other argument is taken as one that can run a shell command: the line counts as run and asks as a command not read. Examples are commands to run at the start (`+!…`) and key settings (`--lesskey-src`, `-k`). Common options, `+F`, `+G`, `+/text` and `+10` stay reads. Words of unknown value (`less $x`, `xargs less`) do not ask yet.
- **Reading with gh** (11/26): views, lists and GETs such as `gh pr view`, `gh pr checks` and `gh pr list` used to count as "outside" and asked every time. Now a read command written out literally, whose output goes only to the screen or to read-only programs (`tail`, `grep`, `jq` …), counts as "web view". Ones with variables or substitutions, ones that run fetched text like `| sh`, ones that write files and ones that send to another address stay "outside".
- **Variables of unknown value** (11/26): when a variable of unknown value comes first in the arguments of `find`, `fd`, `git` or `sed` (`find . $x`, `git log $branch`), the app cannot tell what it becomes and asks once as "outside": as `-delete` it deletes, as `-i` it edits files. A value written literally on that line (`x=a`), a loop variable over words that start with letters (`for f in src/*.ts`), a variable inside a word (`src/$f`) and a variable in a value position such as `find -name "$pat"` do not ask.
  - Words that `xargs` adds are words of unknown value too (12/28). A program that can write a file depending on the added words does not count as a read and asks. A line where the added words become the code of `awk` (`echo x | xargs awk`) asks too (12/29). `rg` and `ag`, which run another command with one option, also ask when the added words can be options. `ls | xargs grep text` does not ask (12/31). A line where the added words cannot change what the program does (`ls | xargs wc -l`) does not ask. In the command after `xargs` too, a `$` inside single quotes is not read as a variable (`ls | xargs awk '{print $1}'`, 12/30).
- **Joins and redirections** (12/23, archived spec `.agents/specs/archive/126-shell-reading.md`): the app splits joins (`|`, `&`) and redirections the way zsh reads them. Where bash reads a sign differently, the app reads the line as bash too and keeps the heavier result. A command whose name is not in a table is always an unknown program.
  - The app reads a redirection's file name to its end even when it is written with a substitution or an expansion, and it checks the commands inside process substitutions (12/23, archived spec `.agents/specs/archive/127-shell-reading-rest.md`). Where an inner shell may be dash or ksh, the app reads the text as those shells too. Where shells disagree on where the name ends, the app does not pick one end: it also reads the text after every space as a command. An outside action found by such a reading asks once; conversations that block edits (read-only, plan not yet approved) still block it as before.
  - The app also reads every quoted text, expansion and substitution in a line to its end, the way each shell does (12/23, spec `.agents/specs/archive/128-shell-quote-reading.md`). The app trusts quotes only up to where every shell surely reads the line the same way; after that it also reads the text after every space and join as a command. What the outermost line does is decided only by readings of zsh, the agent's shell. These readings leave out heredoc text that goes to a commit, a PR or a file that is not a shell script. In text written with an unquoted delimiter, the app checks only the substitutions, which do run.
- **Deletes that can be restored** (12/23): in Auto, a delete that git can restore exactly does not ask. The line must hold only `rm` and `git rm`, and everything it deletes must be files in the repository that are unchanged since the commit. Changed files, files git does not know or ignores, protected paths, lines with patterns, variables or quotes, and relative paths from an unknown folder ask as before.
- **Words in a read-only line** (12/24): in Auto and in app-fixing conversations, a line that only reads, or only reads with `gh`, does not ask because of a word in it. `cat docs/curl.md` and `gh issue view 3` used to ask as "sending something outside". This holds only for a simple single line. A line with several lines, a backtick, `env` or `/dev/tcp`, a line that reads a place with secrets, and a line the app could not read to the end still ask. A single line that the app wrongly takes for a read can pass without a question; this risk is accepted (spec 132).
- **Heredoc bodies** (11/26): the body of a heredoc (`<<`) that `cat` or `python` takes is not read as commands. Path-like or command-like words in source text inside it do not make it ask.
  - In python code only text that points outside the folders (paths under home or system folders, paths that escape with `..`, code that gets the home folder) counts as outside. When the code runs other programs (`os.system`, `subprocess`), or another program takes python's output like `| sh`, the whole body is read as before (except when a read-only program such as `tail` or `grep` takes it).
  - The checks that ask once for secret places, sending outside and restarting the app, and the check that blocks commands the app handles in an app fix (`git push`, `gh pr`), leave out only a body `cat` takes. A word in a memo does not block or ask. A body python takes is not left out of these checks (code reads files and runs programs by itself). In an app-fixing conversation that is inside the isolation and reads only the environment's folders (Mac), a line that clearly only mentions those words (a command that only looks at state, or a commit with a written message) is not blocked (12/26, [OS isolation of commands](#/about/promises/command-sandbox)).
  - This holds only in unambiguous forms: no quotes, substitutions or groups before `<<` or on the receiving line, and only commands like `cd` or `mkdir` before it. A form where another program takes the body (`cat … | sh`, `bash <<`) and every other form read the body as commands, as before. Writing a file and then running it is the same as writing with the write tool and running it, so the file's content is not looked at.
  - A line the app could not read fully is blocked when it only contains a word of a blocked action, such as force push or reset. Words in a body that `cat` or `tee` writes to a file that is not a shell script are left out of this (12/31), so `items.push(…)` in code is not taken for a force push. The body is left out only when the delimiter has quotes and every other command on the line is known not to run a file in a shell (`cat`, `rm`, `node`, a simple `sed`, `git status` and the like) and writes only to files whose extension shows they are not shell scripts. One unknown command, or `.git`, `hooks` or `package.json` on the line, keeps the body in.
- **Only commands read fully pass without asking** (11/27, conversations outside OS isolation): in Auto, Auto edit, and Ask with running allowed, a command that would not ask still asks once if the app could not read it fully. A line made only of known programs (those sorted into read, edit, delete and outside, development tools such as `git`, `pnpm`, `node` and `python3`, and scripts in the repository) and known shell syntax is a read line.
  - An unknown program asks as "Run · name", and "Always" can allow that program.
  - Any other line asks once, for that line only, as "Command not read · reason": a program set by a variable (`$cmd a`), a substitution that could not be resolved, a variable of unknown value in an option or write position (`sort $o f`, `tree $x`, `uniq $x`, `cp a "$dest"`), environment variables that change another program (`PATH=…`, `GIT_PAGER=…`), and text read again or syntax not handled (`eval`, `source`, `alias`, function definitions, `setopt`, zsh expansion flags).
  - A line that asks as "outside" because of a variable of unknown value also asks as "Command not read · reason" when something other than the variable kept the app from reading it fully (12/12, `git -C $(…) -c a=b log`, `git --exec-path=… log $(…)`). A line whose only unknown is a variable (`git log "$x"`) and the sending-outside and app-server cards stay as they are.
  - A quoted heredoc body that `cat`, `git`, `python3` and the like take is data and is not read (so text like It's in a commit message does not ask). Text a program takes, like the code of `python3 -c`, is not read either (only the app's settings folder is looked for, as below). Checks that already ask or block stay as they are, so no line becomes lighter through this check.
  - Only the user answers "Command not read" cards (12/2 user decision): Central's `chat_answer` is refused, and the card shows under Your turn in Work status ([What Central does and leaves](#/about/agents/central-rules)).
  - A command that shows the app's settings folder (`~/.config/research-workspace`, or where `RW_CONFIG_DIR` moved it) asks once (12/29 user decision, conversations outside OS isolation), even when it is written inside text a program takes, like the code of `python3 -c`. The card is named "App settings folder", has no "Always", and only the user answers it. Commands that only read or only view the web, and commands that name the conversation's own work folder, stay as before. Paths that code puts together, paths written as shell patterns, new files written as relative paths inside code, and the contents of script files are not seen.
- **Paths are checked as written and where they really point** (11/27 security review): the app looks at a command's paths both as written text and as files on this computer, and counts them inside only when both are inside. Links inside the project are followed (a link to keys in the home folder or to another folder counts as that place; a link to nothing counts as outside).
  - "Auto edit" asks once, as "git internals", before commands that touch git internals (`.git`; git runs its hooks and settings): a path naming `.git/…`, a link pointing there, a pattern that could match it like `.g*`, and `cd "$(git rev-parse --git-dir)"`. So do conversations with running allowed, Auto and app fixes.
  - The file write tools of app-fix conversations are judged by the place that would really be written (12/22). The app blocks, without asking, a path that leaves the work folder once links are followed, a link to nothing, and any path with a `.git` folder in it (`.GIT` in any letter case and a `.git` in a subfolder too). Protected paths and files another conversation changed are compared by that real file name.
  - Talking to an address that is not a set remote name (`git fetch https://…`, `git ls-remote …`, `git remote show <address>`), setting a remote address (`git remote add`, `set-url`) and writing this repository's git settings (`git config core.hooksPath …`) count as "outside": they can carry text that was read out in an address or change the program git runs (Read only conversations block them).
  - Read only conversations block a line that changes files or git (12/26). The output of a command can still go to a file in the temporary folder when the path is written out, like `/tmp/…`. A path given through a variable (other than `$TMPDIR`) or as a relative path is blocked. A line that only sends the output of read commands with `>` or `| tee` to a file directly in the temporary folder counts as reading (12/28, `git log > /tmp/x.log`). Subfolders, patterns, lines that touch secrets, and conversations whose plan is not approved are blocked as before.
  - Tools for delegated tasks, the log and flow records count as writing too: blocked in Read only and before a plan is approved, asked in Ask. Only the server holds the app server's key; git, agents and terminals the app starts do not inherit it.
- **Only known forms of `printf`, `test` and `[`** (12/26): the "status-only commands", which the central conversation runs without asking, include only the forms of these shell builtins that are known to be safe. Every other form asks.
  - The format of `printf` must be literal, with only the escapes `\n`, `\t` and `\\` and only the slots `%%`, `%s` and number slots. A text slot (`%s`) takes anything. A width must be a written number. If there is any number slot (`%d`), every argument must be literal and that slot must hold a written number. So `printf '%d' "$(wc -l < f)"` asks, and the same line with `%s` does not. The option that changes a variable is out. So is a format with a variable or substitution followed by arguments.
  - The operators of `test` and `[` must be literal, and variables and substitutions must be quoted (`[ -n "$x" ]`). With a number comparison (`-eq`, `-gt`), every argument must be literal. So `[ "$(ls | wc -l)" -gt 0 ]` asks. A variable must be a plain name, like `"$x"` or `"${x}"`.
  - `printf`, `test` and `[` that read input from a file, or whose word boundaries are unclear, are out (12/27). `2>/dev/null` is fine.
  - An array subscript may hold only numbers, `@` and `*`.
  - `${#x}` is always a number, but the app has always blocked every modifier inside `${ }`, and that rule stays. `${x:-0}` is blocked because the value of x is unknown.
  - The variable of a loop (`for f in …`) must be a name that starts with a lowercase letter, or one capital letter. Names that the shell or another program uses are blocked.
- The check reads command text, so it cannot stop every form (pointing at a link with a pattern, relative paths after a `cd` inside the line, writing to a folder that is also read, and so on). Those are for [OS isolation](#/about/promises/command-sandbox) to stop.
### Purpose
- Keep agents from stalling on cards for commands that only read, and ask the user about commands whose effect is unknown.
### Intent
- The app reads each command to the end and sorts it by what it does. What it cannot read leans toward asking, and what text checks cannot reach is left to OS isolation.
### Done when
- The user actually uses command checks in their research.
- The user sees read commands such as `gh pr view` or heredoc memos pass without a permission card.
- The user gets a card that states the reason when the app could not read a command.
### Out of scope
- Stopping every form by text checks alone. Forms text cannot reach are stopped by OS isolation (11/27 security review).
### Stop when
- The user decides every conversation runs inside OS isolation, so text checks are no longer needed.
### Keep
- A command not read fully never passes without asking. This check never makes existing asks or blocks lighter.
- A path counts as inside only when both the written text and the real place are inside.
- Only the user answers "Command not read" cards.
- Only the server holds the app server's key; git, agents and terminals the app starts never inherit it.
### Decisions
- **Agent conversation commands are sorted by what they do (read, edit, delete, run, web view, outside).** (2026-10-28)
  - Source: #298
- **Ask less for heredoc commands that edit files: bodies `cat` and `python` take are not read as commands.** (2026-11-26)
  - Source: #712
- **Do not block or ask because of text in a memo written with `cat`; read the body when another program takes python's output.** (2026-11-26)
  - Source: #713
- **Ask once when a variable of unknown value comes first in the arguments of `find`, `fd`, `git` or `sed`.** (2026-11-26)
  - Why: `find . $x` could be `-delete`.
  - Source: #722
- **Only commands read fully pass without asking.** (2026-11-27)
  - Source: #725
- **Follow links, and ask before writing git internals, talking to new addresses and writing git settings.** (2026-11-28)
  - Why: the 11/27 security review of the whole app.
  - Source: #768
- **Only the user answers permission cards for commands not read.** (2026-12-02)
  - Source: #971, user decision
- **A git subcommand that is not known by name is a command not read. A subcommand that the shell expands (`git "$(echo push)"`), a subcommand that xargs adds, or an alias let a push pass the app conversation's push block without a card (found in the to-do 31 review).** (2026-12-09)
- **An unquoted substitution after a git global option is a command not read again.** (2026-12-12)
  - Why: spec 57 (#1193) treated the substitution as a variable of unknown value, and such lines fell to a light "outside" card.
  - Revisit when: the command verdict can read the value of an unquoted substitution.
  - Source: #1208, spec 82
- **In Auto, a delete that git can restore exactly does not ask. This narrows "every delete is heavy" (12/9) in Auto only.** (2026-12-23)
  - Why: an Auto conversation should not stop for a step that can be undone (user request 12/14). The two concerns of 12/9 are handled so: the app uses only git reads that run no program from repository config, and it knows the shell's folder only from absolute paths or a leading `cd <absolute path>`.
  - Revisit when: every Auto conversation runs its commands inside OS isolation.
  - Source: #1310, user request 12/14
