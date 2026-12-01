---
id: read-only-commands
title: { ko: 읽기 전용 대화가 막는 명령, en: Commands a Read only conversation blocks }
summary:
  ko: 읽기 전용 대화는 폴더 안의 파일을 고치거나 지우는 명령을 막습니다. 그 편집이 실행 · 웹 보기 · 외부와 한 줄에 섞여 있거나 한 명령 안에서 실행에 가려져 있어도, 홀로 왔을 때처럼 막습니다. 실행 토글 · 「늘」과 상관없습니다.
  en: A Read only conversation blocks commands that edit or delete files inside its folders. It blocks them the same way when the edit is mixed with Run, Web or Outside on one line, or hidden behind a run inside one command. The Run switch and "Always" do not change this.
code:
  - packages/core/src/chat-changes.ts
  - apps/server/src/agentPolicy.ts
---
<!-- ko -->
- **무엇을 막나:** 읽기 전용 대화에서 폴더 안의 파일을 고치거나 지우는 명령입니다. 파일로 쓰는 돌려보내기(`>` · `>>`), `tee 파일`, `sed -i`, `cp` · `mv` · `mkdir` · `touch`, `rm`, `git add` · `commit` · `fetch` 같은 것이고, 임시 폴더에 쓰는 것도 편집입니다.
- **섞인 줄도 막습니다**(12/2): 앱은 한 줄의 판정을 가장 무거운 일 하나로 정하는데, 그 셈에서 편집은 실행 · 웹 보기보다, 삭제는 외부보다 가볍습니다. 그래서 `echo x >> a.txt; node b.js` · `node a.js > out.txt` · `cp a b; gh pr view 1` 같은 줄이 「실행」이나 「외부」로만 판정돼, 실행을 켠 읽기 전용 대화에서 묻지 않고 지나갔습니다. 이제 명령 하나 · 쓰는 돌려보내기 하나마다 따로 보고, 하나라도 폴더 안을 고치거나 지우면 그 줄을 막습니다. `;` · `&&` · `||` · `|` · `&` · 줄바꿈으로 이은 것, `sh -c` · `find -exec` · `xargs` · `$( )` · 묶음 안에 든 것 모두 같습니다.
- **한 명령 안에서 가려진 편집도 막습니다:** 다른 프로그램을 돌려서 「실행」이 되는 명령이 파일도 쓰는 쓰임입니다. `find . -fprint f -exec …`, `sort --compress-program=… -o f`, `git diff --ext-diff --output=f`, `git -c k=v commit`, `awk '{print > "f"}'`.
- **막지 않는 것(전과 같음):** 파일을 남기지 않는 실행(`node a.js` · `pnpm test 2>&1 | tail`), 버리는 곳으로 보내는 것(`> /dev/null` · `> /dev/stderr` · `| tee /dev/null`)이 실행에 붙은 줄, 셸의 돌려보내기가 아닌 `>`(`(( a > 1 ))` · `$(( ))` · `[[ a > b ]]` 안의 견줌, `node` · `sqlite3` · `ruby` 같은 셸이 아닌 프로그램이 받는 따옴표 친 heredoc 본문 속 `=>` · `>`).
- **폴더 밖으로 쓰는 것**은 전처럼 「외부」로 한 번 묻습니다(`cp a ~/b` · `echo x > ~/a.txt`). 편집 프로그램이 폴더 밖 경로와 한 명령에 있을 때(`cp /etc/hosts old.txt`)도 「외부」로 묻습니다.
- **한계:** 프로그램이 스스로 쓰는 파일(`python3 run.py` 안의 쓰기, `dd of=`, `--out` 옵션)은 글에서 알 수 없어 「실행」입니다. 이것은 OS 격리가 막습니다([명령 격리](#/about/agents/command-sandbox): 읽기 전용 대화는 작업 폴더도 읽기만).
- 고칠 수 있는 대화 · 앱 고치기 · 중앙의 판정은 이 규칙으로 바뀌지 않습니다.

<!-- en -->
- **What is blocked:** in a Read only conversation, commands that edit or delete files inside its folders: redirects into a file (`>` · `>>`), `tee file`, `sed -i`, `cp` · `mv` · `mkdir` · `touch`, `rm`, `git add` · `commit` · `fetch` and the like. Writing to a temporary folder is an edit too.
- **Mixed lines are blocked too** (12/2): the app gives a line one verdict, its heaviest action, and in that order an edit is lighter than Run and Web, and a delete lighter than Outside. So lines like `echo x >> a.txt; node b.js` · `node a.js > out.txt` · `cp a b; gh pr view 1` were judged only Run or Outside and passed unasked in a Read only conversation with Run switched on. Now each command and each writing redirect is looked at by itself, and the line is blocked if any of them edits or deletes inside the folders. This holds for parts joined with `;` · `&&` · `||` · `|` · `&` · newlines and for parts inside `sh -c` · `find -exec` · `xargs` · `$( )` · groups.
- **Edits hidden inside one command are blocked too:** a command that counts for Run because it runs another program, and also writes a file. `find . -fprint f -exec …`, `sort --compress-program=… -o f`, `git diff --ext-diff --output=f`, `git -c k=v commit`, `awk '{print > "f"}'`.
- **Not blocked (unchanged):** runs that leave no file (`node a.js` · `pnpm test 2>&1 | tail`), a run whose output goes to a discard (`> /dev/null` · `> /dev/stderr` · `| tee /dev/null`), and a `>` that is not a shell redirect (comparisons inside `(( a > 1 ))` · `$(( ))` · `[[ a > b ]]`, and `=>` · `>` in a quoted heredoc body received by a program that is not a shell, such as `node` · `sqlite3` · `ruby`).
- **Writing outside the folders** is still asked once under Outside (`cp a ~/b` · `echo x > ~/a.txt`), and so is an edit program with an outside path in the same command (`cp /etc/hosts old.txt`).
- **Limit:** files a program writes by itself (writes inside `python3 run.py`, `dd of=`, an `--out` option) cannot be seen in the text and count for Run. OS isolation blocks those ([Command isolation](#/about/agents/command-sandbox): a Read only conversation cannot write its work folder either).
- Verdicts of conversations that can edit, app-fix conversations and Central do not change with this rule.
