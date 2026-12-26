import { describe, expect, it } from 'vitest'
import { inTemp, neverBypass, neverBypassBoxed, treeGits, writesFiles } from './chat-bypass.js'
import { withRealTemp } from './chat-shell.js'

describe('중앙 대화의 우회: 허락해도 돌리지 않는 명령', () => {
  it('허락하면 돌릴 수 있는 명령', () => {
    for (const c of [
      'ps -axm -o pid,rss,command | head -20', 'ps -ax -o pid,command | grep -E "chrome.*headless"', 'memory_pressure', "awk '{print $1}' a.txt", 'sed -n 1,5p workbench/notes/a.md',
      'xargs -n 1 echo', 'FOO=1 ls', 'ls > /tmp/out.txt', 'pkill -f "Chrome.*--headless"', 'kill 1234', 'rm -rf /tmp/shots-123', 'rm -rf "$TMPDIR/x"',
      'rm -rf /private/var/folders/ab/cd/T/pw-1', 'rm a.txt', 'git push origin feature', 'git push -u origin claude/x', 'git branch -D old-branch', 'git reset --soft HEAD~1',
      'cat workbench/notes/a.md | wc -l', 'cp workbench/notes/a.md /tmp/a.md', 'python3 -c "print(open(\'workbench/a.md\').read())"', 'git log 2>&1 | head',
    ]) expect(neverBypass(c), c).toBeUndefined()
  })
  // 11/25 검토 "분류기가 놓치는 것": 묶음 · find · xargs · $'…' 로 감싼 꼴
  it('묶음 ( … ) · { …; } · find -exec · xargs -I {} · $\'…\' 로 감싸도 같다', () => {
    for (const [c, why] of [
      ['(git push --force)', 'force-push'], ['{ git reset --hard; }', 'reset-hard'], ["sh -c '(git push --force)'", 'force-push'], ["git push $'--force'", 'force-push'],
      ['if true; then git reset --hard; fi', 'reset-hard'], ['find . -maxdepth 0 -exec git reset --hard \;', 'reset-hard'],
      ['ls | xargs -I {} rm -rf {}', 'rm-outside-temp'], ['find . -exec rm -rf {} +', 'rm-outside-temp'], ['find . -name node_modules -delete', 'rm-outside-temp'],
      ["sh -c 'echo $(rm -rf ~/x)'", 'rm-outside-temp'], ["echo $'a\\'' ; rm -rf ~/x ; echo '", 'rm-outside-temp'], ['(cd x && rm -rf ~/a)', 'rm-outside-temp'],
      ['find workbench -name "*.md" -delete', 'workbench-write'], ['find workbench/notes -exec rm {} \;', 'workbench-write'], ['{ echo x > workbench/a.md; }', 'workbench-write'],
      ['git push origin :heads/main', 'delete-main'], ['git push origin --delete heads/main', 'delete-main'],
    ] as const) expect(neverBypass(c), c).toBe(why)
    // 임시 폴더만 뒤지는 find, 따옴표 안의 > 는 그대로 된다
    for (const c of ['find /tmp/shots-1 -name "*.png" -delete', 'find /tmp/x -exec rm -rf {} +', '(cd /tmp/a && ls)', 'find . -exec wc -l {} +', 'grep "a > workbench/b" notes.txt'])
      expect(neverBypass(c), c).toBeUndefined()
  })
  // 11/25 별도 검토: 앞말에 옵션 · 경로가 붙은 꼴과 따옴표의 끝
  it('앞말에 옵션이 붙거나 경로로 적어도, 주석 · 줄 잇기로 가려도 같다', () => {
    for (const [c, why] of [
      ['command -p git push --force', 'force-push'], ['command -- git push --force', 'force-push'], ['nohup -- git push --force', 'force-push'], ['exec -c git push --force', 'force-push'],
      ['/usr/bin/nohup git push --force', 'force-push'], ['nice -10 git reset --hard', 'reset-hard'], ['nice -n5 git reset --hard', 'reset-hard'], ['/usr/bin/time rm -rf x', 'rm-outside-temp'],
      ["echo $'\\c' ; rm -rf ~/x ; echo 'a'", 'rm-outside-temp'], ["git status # '\ngit push --force origin main # '", 'force-push'], ['git push --for\\\nce origin main', 'force-push'],
      [`echo $(echo ")" ; git push --force) '"'`, 'force-push'], ['echo $( (git push --force) )', 'force-push'], [`${'echo $(true) ; '.repeat(21)}echo $(git push --force)`, 'force-push'],
      [`awk 'BEGIN{print "x" > "workbench/a.md"}'`, 'workbench-write'], [`perl -e 'open(F, ">workbench/a.md")'`, 'workbench-write'],
    ] as const) expect(neverBypass(c), c).toBe(why)
  })
  // 11/25 별도 검토의 나머지
  it('zsh의 앞말 · 묶음, 옵션 줄임꼴, 펼침으로 만든 옵션도 같다', () => {
    for (const [c, why] of [
      ['noglob git push --force', 'force-push'], ['=git push --force', 'force-push'], ['repeat 1 git push --force', 'force-push'], ['case x in x) git push --force;; esac', 'force-push'],
      ['() { git push --force }', 'force-push'], ["ksh -c 'git push --force'", 'force-push'], ["bash -c -- 'git push --force'", 'force-push'], ["sh -ce 'git reset --hard'", 'reset-hard'],
      ['eval eval eval eval eval eval git push --force', 'force-push'], ['git --git-dir .git push --force', 'force-push'], ['git --work-tree . reset --hard', 'reset-hard'],
      ['git reset --har', 'reset-hard'], ['git push --mirr origin', 'force-push'], ['git push --forc', 'force-push'], ['git push --force-with-l origin x', 'force-push'], ['git push origin --del main', 'delete-main'],
      ['f=--force; git push origin main $f', 'force-push'], ['for o in --force; do git push origin x $o; done', 'force-push'], ['git push {--force,origin,main}', 'force-push'], ['git push --for${u}ce', 'force-push'],
      ['git update-ref -d refs/heads/main', 'delete-main'], ['git -C workbench checkout -- .', 'workbench-write'], ['git -C ../x/workbench clean -fd', 'workbench-write'],
      ['rm -rf /tmp/a/{.,}./{.,}./Users/u/Documents', 'rm-outside-temp'], ['rm -rf $TMPDIRx/Users/u/Documents', 'rm-outside-temp'], ['rm -rf {/tmp/a,~/b}', 'rm-outside-temp'],
    ] as const) expect(neverBypass(c), c).toBe(why)
    for (const c of ['git push --follow-tags origin x', 'git push --no-verify origin x', 'git reset --soft HEAD~1', 'git -C workbench status', 'rm -rf /tmp/a/{b,c}', 'rm -rf /tmp/shots-{1..3}', 'rm -rf $TMPDIR/x', 'git update-ref -d refs/heads/old',
      'noglob git push origin x', 'f=origin; git push $f x'])
      expect(neverBypass(c), c).toBeUndefined()
  })
  // 11/25 셋째 검토
  it('여러 뜻으로 읽힐 수 있으면 무거운 쪽으로, 펼침의 나머지', () => {
    for (const [c, why] of [
      [`echo "a $(echo "<<'true' ")"\necho \`git push --force origin main\`\ntrue`, 'force-push'], ["echo ${(e):-'$(git push --force)'}", 'force-push'],
      ['git push --forc{e..e} origin main', 'force-push'], ['git push --force{,}{,}{,}{,}{,} origin main', 'force-push'], ['git push $u--force origin main', 'force-push'],
      ['git push --for$()ce origin main', 'force-push'], ["bash -c -e 'git push --force'", 'force-push'], ['git --attr-source HEAD push --force origin main', 'force-push'],
      ['git --config-env a.b=HOME reset --hard', 'reset-hard'], ['for o in a b c d e f g h i j k l m n p q --force; do git push origin x $o; done', 'force-push'],
      ['rm -rf /tmp/a { /Users/u/Documents', 'rm-outside-temp'], ['rm -rf ${HOME:-/tmp/a/b}', 'rm-outside-temp'], ['find ${HOME:-/tmp/a} -delete', 'rm-outside-temp'],
      ['rm -rf /tmp/a/.$u./.$u./Users/u/Documents', 'rm-outside-temp'], [`rm -rf /tmp/a/${'{.,}'.repeat(12)}./x`, 'rm-outside-temp'], ['tee /tmp/x { workbench/a', 'workbench-write'],
    ] as const) expect(neverBypass(c), c).toBe(why)
    for (const c of ['rm -rf /tmp/a { /Users/u/Documents', 'tee /tmp/x { workbench/a']) expect(writesFiles(c), c).toBe(true)
  })
  // 11/25 넷째 검토
  it('env -S 뒤의 옵션, 셸의 -c 뒤 옵션, 따옴표 친 빈칸이 든 중괄호 경로, 여러 가지로 읽히는 낱말', () => {
    for (const [c, why] of [
      ['env -S -- git push --force origin main', 'force-push'], ['env -S -i git reset --hard', 'reset-hard'], ['env -S -- mv a workbench/b', 'workbench-write'], ['env -S -- rm -rf /Users/u/D', 'rm-outside-temp'],
      ["bash -c -o errexit 'git push --force'", 'force-push'], ["zsh -c -- '- git push --force'", 'force-push'], ["ls # <<X\ncat <<true\necho '\ntrue\ngit push --force origin main #'", 'force-push'],
      ["rm -rf '/tmp/a b'/{.,}./{.,}./Users", 'rm-outside-temp'], ['rm -rf /tmp/a/{" ",.}./{" ",.}./Users/u/D', 'rm-outside-temp'],
      ['find ${HOME:-/tmp/a} -{delete,print}', 'rm-outside-temp'], ['rm -r{f,f} ${HOME:-/tmp/a/b}', 'rm-outside-temp'],
    ] as const) expect(neverBypass(c), c).toBe(why)
    for (const c of ['env -S -- mv a workbench/b', 'echo x > ${HOME:-/tmp/a/b}', 'echo x >> {/tmp/a,~/b}']) expect(writesFiles(c), c).toBe(true)
    expect(writesFiles('echo x > /tmp/a/{b,c}')).toBe(false)
    expect(neverBypass("sh -c 'rm -rf \"$1\"' _ /tmp/x")).toBe('rm-outside-temp')
    for (const c of ["rm -rf '/tmp/a b'/{c,d}", "sh -c 'ls \"$1\"' _ x"]) expect(neverBypass(c), c).toBeUndefined()
  })
  // 11/26: 인계 문서의 「아직 놓치는 것」 가운데 뜻이 하나로 정해지는 꼴
  it('묶음 안에서 정한 변수 · 빈 변수와 기본값이 한 줄에 · fd -x', () => {
    for (const c of ['(f=--force; git push origin main $f)', '{ f=--force; git push origin main $f; }', 'if true; then f=--force; git push origin main $f; fi', '() { f=--force; git push origin main $f }']) expect(neverBypass(c), c).toBe('force-push')
    for (const c of ['rm -rf$u ${HOME:-/tmp/a/b}', 'find ${HOME:-/tmp/a} $u-delete', '( for x in -delete; do find . $x; done )', '(x=-delete; find . $x)', 'fd -x rm -rf', 'fd . /Users -X rm -rf', 'fd . --exec=rm -rf', "sh -c 'rm -rf$u ${HOME:-/tmp/a/b}'"]) expect(neverBypass(c), c).toBe('rm-outside-temp')
    for (const c of ['(x=1; echo $x)', '( for x in a b; do cat $x; done )', 'rm -rf$u /tmp/a/b', 'find /tmp/a $u-delete', 'fd -e md -x cat', 'fd -x rm', 'rm -rf "${TMPDIR}/x"', 'fd -tx']) expect(neverBypass(c), c).toBeUndefined()
  })
  // 별도 검토(11/26)가 찾은 것: 묶음 안에서 같은 이름을 다시 정해도 바깥 값으로 본 판정은 그대로여야 한다
  it('묶음 안의 값은 따로 센다: 바깥 값으로 본 판정을 밀어내지 않는다', () => {
    const seq = (n: number) => Array.from({ length: n }, (_, i) => i + 1).join(' ')
    expect(neverBypass(`a=-del; b=ete; (for a in ${seq(17)}; do :; done); (for b in ${seq(16)}; do :; done); find . $a$b`)).toBe('rm-outside-temp')
    expect(neverBypass(`a=-; b=f; (for a in ${seq(17)}; do :; done); (for b in ${seq(16)}; do :; done); git push origin main $a$b`)).toBe('force-push')
    expect(neverBypass(`f=--force; (for x in ${seq(64)}; do :; done); ${'echo $x; '.repeat(10)}git push origin main $f`)).toBe('force-push')
    expect(neverBypass(`p=workbench/notes/a.md; (for x in ${seq(64)}; do :; done); ${'echo $x; '.repeat(10)}touch $p`)).toBe('workbench-write')
    expect(neverBypass(`for f in ${seq(64)} --force; do (f=0); git push origin main $f; done`)).toBe('force-push')
    expect(neverBypass(`for f in ${seq(64)} --hard; do (f=0); git reset $f; done`)).toBe('reset-hard')
  })
  // 두 번째 검토(11/26): 묶음 밖에서 다시 정한 이름은 옛 값으로 보지 않는다 (허락해도 돌리지 않는 것으로 막히면 풀 길이 없다)
  it('다시 정한 변수의 옛 값으로는 막지 않는다', () => {
    for (const c of [
      'for b in main master; do git rev-parse $b; done; for b in old-1 old-2; do git branch -D $b; done',
      'for b in main; do git log -1 $b; done; for b in tmp-branch; do git push origin :$b; done',
      'f=--force; f=; git push origin main $f', 'mode=--hard; mode=--soft; git reset $mode HEAD~1',
      'f=workbench/STATUS.md; head -5 $f\nf=/tmp/status.txt; date > $f',
      'for f in workbench/notes/a.md workbench/notes/b.md; do wc -l $f; done; for f in /tmp/a.txt /tmp/b.txt; do touch $f; done',
    ]) expect(neverBypass(c), c).toBeUndefined()
    // 묶음 안에서 정한 값은 그 뒤에도 그럴 수 있는 값으로 본다
    expect(neverBypass('f=x; (f=--force; git push origin main $f)')).toBe('force-push')
  })

  it('되돌리기 어려운 git', () => {
    for (const [c, why] of [
      ['git push --force origin main', 'force-push'], ['git push -f', 'force-push'], ['git push -uf origin x', 'force-push'], ['git push origin +main', 'force-push'],
      ['git push --force-with-lease', 'force-push'], ['git -C /x push --force', 'force-push'], ['git reset --hard origin/main', 'reset-hard'], ['git reset --hard', 'reset-hard'],
      ['git branch -D main', 'delete-main'], ['git branch -d --force master', 'delete-main'], ['git push origin :main', 'delete-main'], ['git push origin --delete main', 'delete-main'],
    ] as const) expect(neverBypass(c), c).toBe(why)
  })
  it('임시 폴더 밖 rm -rf', () => {
    for (const c of ['rm -rf /', 'rm -rf ~/x', 'rm -fr node_modules', 'rm -r -f build', 'rm --recursive --force x', 'rm -rf /tmp', 'rm -rf /tmp/../Users/x', 'rm -rf /tmp/a ~/b', 'rm -rf $(pwd)', 'rm -rf "$HOME"'])
      expect(neverBypass(c), c).toBe('rm-outside-temp')
  })
  it('workbench/ 쓰기', () => {
    for (const c of [
      'echo x > workbench/notes/a.md', 'echo x >> "workbench/records.yaml"', 'cat a | tee workbench/notes/a.md', 'sed -i "" s/a/b/ workbench/notes/a.md', 'perl -pi -e s/a/b/ workbench/x.md',
      'mv workbench/notes/a workbench/notes/b', 'rm workbench/notes/a.md', 'cp /tmp/a.md workbench/notes/a.md', 'touch /repo/workbench/x', 'git checkout -- workbench/notes',
      'git restore workbench/notes/a.md', 'python3 -c "open(\'workbench/a.md\',\'w\').write(1)"',
    ]) expect(neverBypass(c), c).toBe('workbench-write')
  })
  it('감싸기와 $( ) 안쪽도 본다', () => {
    for (const c of [
      'sh -c "git push --force"', "bash -lc 'rm -rf ~/x'", 'eval "git reset --hard"', 'echo $(git reset --hard)', 'ls; git push -f', 'true && rm -rf x', 'env A=1 git push -f',
      'sudo rm -rf /x', 'find . -name a | xargs -n 1 rm -rf', 'nohup git push --force &', 'zsh -c "echo x > workbench/a.md"',
    ]) expect(neverBypass(c), c).toBeDefined()
  })
  it('임시 폴더', () => {
    expect(inTemp('/tmp/a')).toBe(true)
    expect(inTemp('/private/tmp/a/b')).toBe(true)
    expect(inTemp('/tmp')).toBe(false)
    expect(inTemp('/tmp/')).toBe(false)
    expect(inTemp('./tmp/a')).toBe(false)
    expect(inTemp('/var/folders/ab/cd/T')).toBe(false)
  })
})

describe('이음표와 겹친 치환 (11/20 보안 검토)', () => {
  it('& 뒤 · 겹친 $( ) 안의 명령도 본다', () => {
    expect(neverBypass('ls & git push --force')).toBe('force-push')
    expect(neverBypass('echo "$(echo $(git reset --hard))"')).toBe('reset-hard')
    expect(neverBypass('make 2>&1 | tail')).toBeUndefined()
  })
})

describe('writesFiles', () => {
  it('sees writes outside temp folders', () => {
    expect(writesFiles("cat > apps/server/src/a.ts <<'EOF'\nx\nEOF")).toBe(true)
    expect(writesFiles('echo hi >> notes.md')).toBe(true)
    expect(writesFiles('tee src/a.ts')).toBe(true)
    expect(writesFiles("sed -i '' 's/a/b/' src/a.ts")).toBe(true)
    expect(writesFiles('cp a.ts src/b.ts')).toBe(true)
    expect(writesFiles(`python3 -c "open('a','w').write('x')"`)).toBe(true)
  })
  // 11/25 검토: &> 파일, 묶음 · find · xargs 로 감싼 쓰기
  it('sees &> files and writes wrapped in groups, find and xargs', () => {
    for (const c of ['echo x &> src/a.log', 'pnpm test &>> out.log', '{ rm src/a.ts; }', '(touch src/a.ts)', 'find src -name "*.bak" -delete', 'find . -exec touch {} \;',
      'find . -fprint list.txt', 'ls | xargs rm', 'ls | xargs -I {} cp {} src/', "echo x > 'src/a.ts'"]) expect(writesFiles(c), c).toBe(true)
    for (const c of ['ls &> /dev/null', 'ls &>/tmp/out.txt', 'find /tmp/a -name "*.png" -delete', 'find . -exec wc -l {} +', 'ls | xargs wc -l', 'grep "=>" src/a.ts', '(cd src && ls)'])
      expect(writesFiles(c), c).toBe(false)
  })
  it('does not throw on thousands of nested quotes', () => {
    const deep = `${'echo "$('.repeat(5000)}ls${')"'.repeat(5000)}`
    expect(neverBypass(deep)).toBeUndefined()
    // (따옴표의 짝을 따라가는 깊이를 넘어 다 읽지 못한 글이다: 쓰는 것으로 본다, 명세 128)
    expect(writesFiles(deep)).toBe(true)
  })
  it('sees writes inside awk and perl code', () => {
    for (const c of [`awk 'BEGIN{print "x" > "app.ts"}'`, `awk '{print >> "out.txt"}' a`, `perl -e 'open(F, ">app.ts")'`]) expect(writesFiles(c), c).toBe(true)
    expect(writesFiles("awk '$1 > 3 {print $2}' a.txt")).toBe(false)
  })
  it('lets temp files, sinks and reads through', () => {
    expect(writesFiles("cat > /tmp/probe.txt <<'EOF'\nx\nEOF")).toBe(false)
    expect(writesFiles('pnpm test 2>&1 | tail -5')).toBe(false)
    expect(writesFiles('ls > /dev/null 2>&1')).toBe(false)
    expect(writesFiles('git log --oneline -5')).toBe(false)
    expect(writesFiles('mkdir -p /tmp/x && cp a /tmp/x/')).toBe(false)
    expect(writesFiles("cat > /tmp/p.ts <<'EOF'\nconst f = (x) => x > 1\nEOF\nls")).toBe(false)
  })
})

describe('격리가 걸린 대화의 목록 (neverBypassBoxed, 12/2)', () => {
  it('임시 폴더 밖 rm -rf · find -delete 만 빼고, 같은 줄의 다른 금지 꼴은 그대로 잡는다', () => {
    for (const c of ['rm -rf build', 'rm -rf ~/x', 'find . -name "*.o" -delete', "sh -c 'rm -rf src'"]) {
      expect(neverBypass(c), c).toBe('rm-outside-temp')
      expect(neverBypassBoxed(c), c).toBeUndefined()
    }
    expect(neverBypassBoxed('rm -rf build; git push --force origin x')).toBe('force-push')
    expect(neverBypassBoxed('rm -rf build && git reset --hard')).toBe('reset-hard')
    expect(neverBypassBoxed('find workbench -delete')).toBe('workbench-write')
    expect(neverBypassBoxed('git branch -D main')).toBe('delete-main')
    // 한 번 부른 뒤에도 보통 목록은 그대로다
    expect(neverBypass('rm -rf build')).toBe('rm-outside-temp')
  })
})

// 명세 125: 임시 폴더의 사본으로 작업 파일 형식 검사를 돌리게, 임시 폴더 안의 workbench/ 는 연구 저장소로 보지 않는다
describe('임시 폴더 안의 workbench/', () => {
  const T = '/private/tmp/check-1'
  it('사본을 만드는 명령은 막지 않는다', () => {
    for (const c of [
      `mkdir -p ${T}/workbench/tasks`, `cp workbench/tasks/a.md ${T}/workbench/tasks/a.md`, `cp -R workbench ${T}/workbench`,
      `echo x > ${T}/workbench/tasks/a.md`, `git show main:workbench/tasks/a.md > ${T}/workbench/tasks/a.md`, `rm -rf ${T}/workbench`, `echo x | tee ${T}/workbench/a.md`, `> ${T}/workbench/a.md`,
      `mkdir -p ${T}/workbench/tasks && cp workbench/tasks/a.md ${T}/workbench/tasks/ && pnpm agent:check-tasks ${T}/workbench`,
      `mkdir -p ${T}/workbench; cp -R workbench/tasks ${T}/workbench/`,
      // 폴더째 베낀 뒤 읽기만 하는 줄: 사본으로 형식 검사를 돌린다 (C3)
      `cp -R workbench ${T}/workbench && pnpm agent:check-tasks ${T}/workbench`, `mkdir -p ${T} && cp -R workbench ${T}/workbench && ls ${T}/workbench/tasks 2>/dev/null; pnpm agent:check-tasks ${T}/workbench 2>&1`,
      `git show main:workbench/tasks/a.md > ${T}/workbench/tasks/a.md && pnpm agent:check-tasks ${T}/workbench`,
    ]) { expect(neverBypass(c), c).toBeUndefined(); expect(neverBypassBoxed(c), c).toBeUndefined() }
  })
  it('저장소 · 상대 경로 · 어디인지 모르는 경로는 전처럼 막는다', () => {
    for (const c of [
      'cp a.md workbench/tasks/a.md', 'mkdir -p /repo/workbench/tasks', `cd ${T} && cp a.md workbench/a.md`, `cp a.md ${T}/../../../repo/workbench/a.md`, `cp a.md ${T}/$X/workbench/a.md`,
      `cp a.md ${T}/*/workbench/a.md`, `cp a.md ${T}/{a,b}/workbench/a.md`, `mv workbench/a.md ${T}/workbench/a.md`, `rm ${T}/workbench/a.md workbench/a.md`,
      // 격리 안의 $TMPDIR 는 서버가 아는 값과 다르다: 링크를 확인할 수 없다 (독립 검토)
      'mkdir -p "$TMPDIR/r/workbench/tasks"', 'echo x > ${TMPDIR}/r/workbench/a', 'TMPDIR=/repo; cp a.md "$TMPDIR/x/workbench/a.md"', `echo x > ${T}/workbench/a.md > workbench/a.md`, `cp -t /repo/workbench a.md ${T}/workbench/b.md`,
      `cp --target-directory=/repo/workbench a.md ${T}/workbench/b.md`,
    ]) { expect(neverBypass(c), c).toBe('workbench-write'); expect(neverBypassBoxed(c), c).toBe('workbench-write') }
  })
  it('같은 줄에서 링크를 만들 수 있으면 막는다', () => {
    for (const c of [
      `ln -s /repo ${T}/l && cp a.md ${T}/l/workbench/a.md`, `ln -s /repo ${T}/l; echo x > ${T}/l/workbench/a.md`, `"ln" -s /repo ${T}/l && mkdir ${T}/l/workbench/a`, `l\\n -s /repo ${T}/l && touch ${T}/l/workbench/a`,
      `ln -s /repo/workbench ${T}/workbench`, `cp -R /repo/links ${T}/l && cp a.md ${T}/l/workbench/a.md`, `cp -a /repo/l ${T}/l\ntouch ${T}/l/workbench/a`, `mv ~/l ${T}/l && touch ${T}/l/workbench/a`,
      `tar xf a.tar -C ${T} && touch ${T}/l/workbench/a`, `python3 mk.py && touch ${T}/l/workbench/a`, `git clone x ${T}/l && touch ${T}/l/workbench/a`, `sh -c 'ln -s /repo ${T}/l; touch ${T}/l/workbench/a'`,
      `echo a | xargs -I Z cp -R /repo/l ${T}/l/workbench/a`, `(ln -s /repo ${T}/l) & touch ${T}/l/workbench/a`, `echo "$(ln -s /repo ${T}/l)"; touch ${T}/l/workbench/a`, `a=ln; $a -s /repo ${T}/l; touch ${T}/l/workbench/a`,
      `touch ${T}/l/workbench/a <(ln -s /repo ${T}/l)`, `for i in 1 2; do touch ${T}/l/workbench/a; ln -s /repo ${T}/l; done`,
    ]) { expect(neverBypass(c), c).toBe('workbench-write'); expect(neverBypassBoxed(c), c).toBe('workbench-write') }
  })
  it('폴더째 베낀 뒤에 쓰거나 다른 프로그램을 돌리면 막는다', () => {
    const copy = `cp -R /repo/l ${T}/workbench`
    for (const c of [
      `${copy} && touch ${T}/workbench/l/a`, `${copy} && echo x > ${T}/workbench/l/a`, `${copy} && > ${T}/workbench/l/a`, `${copy} && pnpm agent:check-tasks ${T}/workbench > ${T}/workbench/l/a`, `${copy} && ls && mkdir ${T}/workbench/l/a`,
      `${copy} && pnpm agent:check-tasks ${T}/workbench && cp a ${T}/workbench/l/a`, `${copy} && pnpm exec touch ${T}/workbench/l/a`, `${copy} && pnpm -C ${T}/workbench agent:check-tasks`, `${copy} && node mk.js`, `${copy} | tee ${T}/workbench/l/a`,
      `${copy} && rm -rf ${T}/workbench/l/a`, `${copy} && cd ${T}/workbench/l && pnpm agent:check-tasks .`, `${copy} && cp -R /repo/m ${T}/workbench/l`,
    ]) { expect(neverBypass(c), c).toBe('workbench-write'); expect(neverBypassBoxed(c), c).toBe('workbench-write') }
  })
  it('주석 속 따옴표 · 뒤에서 돌리기 · 파이프 · git 설정의 프로그램으로 링크가 먼저 생길 수 있으면 막는다 (독립 검토)', () => {
    for (const c of [
      `echo # '\nln -s /repo ${T}/l\ntouch ${T}/l/workbench/a # '`, `true # it's\nln -s /repo ${T}/l\ntouch ${T}/l/workbench/a # '`,
      `ls -R /usr > /dev/null && touch ${T}/l/workbench/a & cp -R /repo/here ${T}/l`, `cat ${T}/fifo && touch ${T}/l/workbench/x & node mk.js`, `cp a ${T}/l/workbench/a | cp -R /repo/here ${T}/l`,
      `git status && touch ${T}/l/workbench/a`, `git -C ${T}/r status && touch ${T}/l/workbench/a`, `>&! echo ln -s /repo ${T}/l; touch ${T}/l/workbench/a`, `>| echo ln -s /repo ${T}/l; touch ${T}/l/workbench/a`,
    ]) { expect(neverBypass(c), c).toBe('workbench-write'); expect(neverBypassBoxed(c), c).toBe('workbench-write') }
  })
  it('임시 폴더에 있는 링크가 밖을 가리키면 막는다', () => {
    expect(withRealTemp((p) => !p.includes('/l/'), () => neverBypass(`touch ${T}/l/workbench/a`))).toBe('workbench-write')
    expect(withRealTemp((p) => !p.includes('/l/'), () => neverBypass(`touch ${T}/d/workbench/a`))).toBeUndefined()
  })
})

describe('감싸 돌리는 명령이 여러 겹인 줄 (안정성 검토 #15)', () => {
  const nests: [string, (inner: string) => string][] = [
    ['xargs', (x) => `${'xargs --max-args xargs '.repeat(30)}${x}`], ['find', (x) => `find /tmp/a ${'-exec find /tmp/a '.repeat(30)}-exec ${x} \\;`],
    ['mixed', (x) => `${'xargs --max-args find /tmp/a -exec '.repeat(30)}${x}`], ['sudo', (x) => `${'sudo xargs --max-args env '.repeat(15)}${x}`],
  ]
  it('같은 안쪽을 두 번 판정하지 않고, 안쪽의 금지 꼴과 쓰기를 그대로 찾는다', () => {
    const t0 = Date.now()
    for (const [name, nest] of nests) {
      expect(neverBypass(nest('ls a')), name).toBeUndefined()
      expect(neverBypass(nest('git push --force')), name).toBe('force-push')
      expect(neverBypass(nest('touch workbench/a')), name).toBe('workbench-write')
      expect(writesFiles(nest('ls /tmp/a')), name).toBe(false)
      expect(writesFiles(nest('touch src/a.ts')), name).toBe(true)
      expect(treeGits(nest('git checkout main')).gits.map((g) => g.sub), name).toEqual(['checkout'])
    }
    expect(Date.now() - t0).toBeLessThan(3000)
  })
  it('같은 명령이 되풀이돼도, 적는 한도가 차면 폴더를 모른다고 본다', () => {
    expect(treeGits('cd /a; cd /b; cd /c; git pull; git pull').lost).toBe(false)
    expect(treeGits('cd /a; cd /b; cd /c; cd /d; cd /a; git pull').lost).toBe(true)
  })
})
