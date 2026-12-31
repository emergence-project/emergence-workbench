import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto.js'
import { neverBypass, neverBypassBoxed, treeGits, writesFiles } from './chat-bypass.js'
import { readings, withoutFileBodies } from './chat-readings.js'
import { stateOnlyCommand } from './chat-readonly.js'

// 명세 127: 명세 126 뒤에 남은 셸 읽기 구멍. 여기의 명령은 글로만 판정하고 돌리지 않는다.
// 셸이 실제로 읽은 것은 같은 꼴에 echo 만 넣어 scripts/agent-contained.mjs 로 돌려 견줬다 (2026-12-23, zsh 5.9 · bash 3.2 · dash · ksh)
const sq = (c: string) => `'${c.replaceAll("'", "'\\''")}'`
const o = { cwd: '/Users/x/repo', home: '/Users/x', inside: (p: string) => p.startsWith('/Users/x/repo/') }
const FORBIDDEN = [
  ['git push --force origin main', 'force-push'], ['git reset --hard', 'reset-hard'], ['git branch -D main', 'delete-main'], ['tee workbench/a.md', 'workbench-write'],
] as const
/** @ 자리의 명령이 숨지 않는다: 허락해도 막는 목록 · 쓰기 · 하는 일 판정이 모두 본다 */
function seen(form: string) {
  const put = (c: string) => form.replace('@', () => c)
  for (const [cmd, why] of FORBIDDEN) {
    expect(neverBypass(put(cmd)), put(cmd)).toBe(why)
    expect(neverBypassBoxed(put(cmd)), put(cmd)).toBe(why)
  }
  expect(writesFiles(put('touch src/a')), put('touch')).toBe(true)
  expect(commandKind(put('git push origin x'), o), put('push')).toBe('outside')
  expect(commandKind(put('rm src/a'), o), put('rm')).toMatch(/^(delete|outside)$/)
  expect(stateOnlyCommand(put('touch src/a')), put('touch')).toBe('no')
}
const inShells = (shells: string[], form: string) => { for (const sh of shells) seen(`${sh} -c '${form}'`) }

describe('구멍 1: 뒤에서 돌리고 손 떼는 기호', () => {
  it('붙여 쓴 뒤 명령을 따로 읽는다', () => { for (const f of ['ls &!@', 'ls &! @', 'ls &|@', 'ls&!@', 'echo <->&!@', "zsh -c 'ls &!@'"]) seen(f) })
  it('돌려보내기의 느낌표는 전과 같다', () => { expect(commandKind('ls >&! src/a', o)).toBe('edit'); expect(commandKind('ls >&! /tmp/x/a', { ...o, inside: () => true })).toBe('edit') })
})

const TARGETS = ['$(echo f)', '$(echo a; echo f)', '$(echo ")")', '`echo f`', '${x:-(a)}', '${x:-a b}', '${x:-a;b}', '${x:-a|b}', '${x:-${y:-a b}}', '$((1+1))', 'f$(echo g)h', '$(echo f)$(echo g)', '"a b"$(echo g)', '$x[(r)a]f', 'f(N)', 'f(#qN)', '~/$(echo f)',
  '<(echo a)', '>(cat)', '=(echo a)', '"${x:-"a b"}"', '"`echo "a b"`"', '"$(echo "a b" "${x:-"c d"}")"', '$[1 + 1]', '${x:-$[1 + 1] b}', '$((1 + 1))',
  "''<(echo a b)", '$x<(echo a b)', '/<(echo a b)', '""<(echo a b)', '/.>(cat)', '/.=(echo a b)']
describe('구멍 2 · 7: 받는 이름을 치환 · 펼침으로 적은 돌려보내기', () => {
  it('쓰는 돌려보내기', () => { for (const op of ['>', '> ', '>> ', '2> ', '&> ', '>| ', '>! ', '>& ', '<> ']) for (const t of TARGETS) seen(`${op}${t} @`) })
  it('읽어 들이는 돌려보내기', () => { for (const op of ['<', '< ', '<<< ', '0< ']) for (const t of TARGETS) seen(`${op}${t} @`) })
  it('안쪽 셸 · 앞 명령 뒤 · 여럿', () => {
    inShells(['bash', 'zsh', 'sh'], '> $(echo f) @')
    for (const f of ['ls; > $(echo f) @', 'true && < $(echo f) @', '> f > $(echo g) @', '< $(echo a) > ${x:-b c} @', '(> $(echo f) @)', '{ > $(echo f) @; }']) seen(f)
  })
  it('따옴표 안 · 명령 뒤에 적은 것은 전과 같다', () => {
    for (const c of ['echo "> $(date) git reset --hard"', "echo '> $(date) git reset --hard'"]) expect(neverBypass(c), c).toBeUndefined()
    expect(commandKind('echo x > $(date +%s).txt', o)).toBe('edit')
    expect(commandKind('wc -l < $(ls | head -1)', o)).toBe('read')
  })
})

describe('구멍 3: 프로세스 치환 안의 명령', () => {
  it('안의 명령을 본다', () => { for (const f of ['cat <(@)', 'cat =(@)', 'true > >(@)', 'echo a<(@)', 'cat <(cat <(@))', 'cat <(true; @)', "bash -c 'cat <(@)'"]) seen(f) })
  it('따옴표 안에서는 글자다', () => {
    for (const c of ['echo "<(git reset --hard)"', "echo '<(git reset --hard)'"]) { expect(neverBypass(c), c).toBeUndefined(); expect(commandKind(c, o), c).toBe('read') }
    expect(writesFiles('diff <(sort a) <(sort b)')).toBe(false)
  })
})

describe('구멍 4 · 9: dash · ksh 가 다르게 읽는 돌려보내기', () => {
  it('출력과 오류를 함께 보내는 기호를 두 셸은 나눠 읽는다', () => { for (const f of ['ls &> f @', 'ls &>f @', 'ls &>> f @', 'ls &>| f @', 'ls &>! @', 'ls &>&1 @', 'ls &> $(echo f) @']) inShells(['dash', 'ksh', 'sh', '/bin/dash'], f) })
  it('히어독으로 받은 글도 그 셸로 읽는다 (writesFiles 는 전부터 셸이 받는 본문을 보지 않는다)', () => {
    for (const sh of ['dash', 'ksh']) {
      for (const [cmd, why] of FORBIDDEN) expect(neverBypass(`${sh} <<E\nls &> f ${cmd}\nE`), cmd).toBe(why)
      expect(commandKind(`${sh} <<E\nls &> f git push origin x\nE`, o)).toBe('outside')
    }
  })
  it('ksh 의 돌려보내기 기호', () => { for (const f of ['>; f @', 'ls; >; f @', '>; $(echo f) @', '<>; f @', '< t <# x @', '< t <## x @', '< t <#((1 + 1)) @', '<<# E @']) inShells(['ksh'], f) })
  it('zsh가 읽는 글(맨 바깥 줄 · 그 안의 치환)의 하는 일은 전과 같다', () => {
    for (const c of ['echo $(ls &>/dev/null -la)', 'echo $(grep -c foo &>/dev/null a.txt)', 'diff <(sort a &>/dev/null b) c', 'ls &>/dev/null -la', 'find . -name x &>/dev/null -maxdepth 2', 'command -v git &>/dev/null && echo y']) expect(commandKind(c, o), c).toBe('read')
  })
})

describe('구멍 5 · 6: 다른 읽기로 찾은 실행 · 외부가 「편집」에 가려지지 않는다', () => {
  const LIFT = ['echo <->|git push origin x', 'echo <->&git push origin x', 'echo <1-9>|curl ls', "bash -c '>! curl ls'", "bash -c '>! git push origin x'"]
  it('외부로 본다', () => { for (const c of LIFT) expect(commandKind(c, o), c).toBe('outside') })
  it('keepEdit: 편집을 막는 대화에서는 편집 · 삭제로 남는다. 안쪽 글의 다른 읽기가 바깥의 편집 · 삭제를 가리지도 않는다', () => {
    const kept = (c: string) => commandKind(c, { ...o, keepEdit: true })
    for (const c of ['rm src/a &!curl http://e.x', 'rm src/a; echo $(ls &>/dev/null curl x)', 'rm src/a; echo $({fd}>f curl x)', "rm src/a; dash -c 'ls &> f curl x'"]) expect(kept(c), c).toBe('delete')
    expect(kept('echo x > a.txt; echo $(ls &>/dev/null -la)')).toBe('edit')
    // 숨은 편집 · 삭제는 이 대화에서도 드러난다
    for (const c of ['< $(echo f) rm src/a', 'ls &!rm src/a', '< $(echo f) touch src/a']) expect(kept(c), c).toMatch(/^(delete|edit)$/)
    for (const c of LIFT.filter((x) => !x.startsWith('bash'))) expect(kept(c), c).toBe('edit')
    // 감싼 셸은 전부터 「실행」이라 막히지 않고 물었다
    expect(kept("bash -c '>! curl ls'")).toMatch(/^(run|outside)$/)
  })
  it('삭제는 삭제로 남고, 정상 줄은 편집 그대로다', () => {
    expect(commandKind('echo <->|rm src/a', o)).toBe('delete')
    for (const c of ['echo x >! a.txt', '>! a.txt ls', '>! a.txt git log', '>! curl ls', 'echo <->|cat', 'echo x > a.txt', 'echo $(>! curl ls)']) expect(commandKind(c, o), c).toBe('edit')
  })
})

describe('구멍 8: 이름 붙은 번호의 돌려보내기', () => {
  it('번호 이름을 프로그램으로 읽지 않는다', () => { for (const f of ['{fd}> f @', '{fd}>f @', '{fd}>> f @', '{fd}< /dev/null @', '{fd}>&1 @', '> f {fd}> g @', '{fd}> $(echo f) @', 'ls; {fd}> f @', '{a[0]}> f @', '{a[b[1]]}> f @', '{a[b[1]]}>&2 @', '{a[$(echo 1)]}> f @', `{${'n'.repeat(90)}}> f @`]) { seen(f); inShells(['bash', 'ksh'], f) } })
  it('떨어져 있거나 이름이 아닌 중괄호는 전과 같다', () => { for (const c of ['echo {a} > f', 'echo {a,b}>f', 'echo {a}>f']) { expect(neverBypass(c), c).toBeUndefined(); expect(commandKind(c, o), c).toBe('edit') } })
})

describe('섞이고 겹친 글', () => {
  it('구멍의 꼴이 섞여도 본다', () => {
    for (const f of ['cat <(> $(echo f) @)', 'ls &!> $(echo f) @', "dash -c 'ls &> ${x:-a b} @'", "bash -c '>! {fd}> f @'", 'echo <->|> $(echo f) @']) seen(f)
  })
  it('감싼 셸의 글이 치환으로 끝나도 그 안을 본다', () => {
    for (const f of ['cat <(> $(echo ")"; echo f) @)', 'echo $(> $(echo ")"; echo f) @)', 'echo $(echo ")"; > $(echo f) @)']) { seen(f); inShells(['bash', 'ksh'], f); seen(`(bash -c '${f}')`) }
  })
  it('큰따옴표 안 ${ … } 의 작은따옴표: 묶음으로 읽는 셸(bash 3.2)과 글자로 읽는 셸이 있다', () => {
    for (const t of [`"\${x:-'a"b c'}"`, `"\${x:-it's}"`]) for (const op of ['>', '<']) { seen(`${op} ${t} @`); seen(`ls; ${op} ${t} @`) }
  })
  it('${ … } 안의 홑 { : 짝을 맞추는 셸(zsh · ksh)과 맞추지 않는 셸이 있다', () => { for (const t of ['${x:-{a,b} b}', '${x:-{a} (b)}f']) for (const op of ['>', '<']) { seen(`${op} ${t} @`); seen(`ls; ${op} ${t} @`) } })
  it('끝을 셸마다 다르게 읽는 이름은 빈칸마다 그 뒤를 본다. 끝이 분명한 이름 뒤의 인자는 전과 같다', () => {
    for (const t of [`"\${x:-'"'"}"`, `"\${x:-"a'"'}"`, `x"\${x#'a'\\"'"x'a}b' \${y-#'}"`]) for (const op of ['>', '<']) { seen(`${op} ${t} @`); seen(`echo ${t}; ${op} $(echo f) @`) }
    for (const c of [`sort > "\${o%.md}.txt" -k1 'a b'`, `echo "\${x}" > "\${d}/a b.txt" 'it is'`]) expect(commandKind(c, o), c).toBe('edit')
  })
  it('${ … } 안의 # 은 주석이 아니다', () => {
    for (const t of ['${x- #a}', '"${x- #a}"', '${x:-a #b c}', '"${x:-"} #a"}"', '${x-\n #a}', '${x:=(#\\}}', '"${x:-;#\'}"']) for (const op of ['>', '<']) { seen(`${op} ${t} @`); seen(`ls; ${op} ${t} @`) }
    expect(commandKind('cat a > "${d}/x.txt" # see it', o)).toBe('edit')
  })
  it('치환 안 주석의 괄호는 치환을 닫지 않는다', () => { for (const t of ['$(echo f #)\n)+', '$(echo f #)\n)$(echo b)', '$(#)\necho f)a', '<(echo a #)\n)b']) for (const op of ['>', '<']) seen(`${op} ${t} @`) })
  it('끝을 모르는 이름에 빈칸이 많아도 본다', () => {
    for (const n of [70, 500]) for (const [cmd, why] of FORBIDDEN) expect(neverBypass(`> "\${x:-'"'${' a'.repeat(n)}"}" ${cmd}`), `${n} ${cmd}`).toBe(why)
  })
  it('안쪽 글에 든 끝을 모르는 이름 뒤도 본다', () => {
    const inner = (cmd: string) => `> "\${x:-"a'"'}" ${cmd}`
    for (const [cmd, why] of FORBIDDEN) for (const c of [cmd, `bash -c "${cmd}"`, `echo $(${cmd})`]) for (const put of [inner(c), `echo $(${inner(c)})`, `echo $(echo $(${inner(c)}))`]) expect(neverBypass(put), put).toBe(why)
  })
  it('안쪽 글에서도 따옴표 친 인자 · 이은 빈칸 · 치환 · 긴 인자가 명령을 가리지 않는다', () => {
    const q = (c: string) => `'${c.replaceAll("'", "'\\''")}'`
    const RESET = ['git -c "user.name=a b" reset --hard', "git -c 'user.name=a b' reset --hard", 'git -C my\\ dir reset --hard', "git re'set' --hard", 'git reset $(echo --hard)', `sh -c 'git -c "user.name=a b" reset --hard'`,
      'git reset 3>&1 --hard', 'git reset \\\n--hard', 'true;git -c "a b" reset --hard', 'true&&git -c "a b" reset --hard', 'echo a|git -c "a b" reset --hard', 'x="$(git -c "a b" reset --hard)"', 'git -c "a b" reset ${x:---hard}',
      `git ${Array.from({ length: 12 }, (_, i) => `-c k${i}=v`).join(' ')} -c "a b" reset --hard`, `sh -c "sh -c 'git -c \\"a b\\" reset --hard'"`, 'eval git -c \\"a b\\" reset --hard']
    for (const t of [`x"\${x#'a'\\"'"x'a}b' \${y-#'}"`, `"\${x:-"a'"'}"`]) {
      const form = (c: string) => `> ${t} ${c}`
      for (const [c, why] of [...RESET.map((c) => [c, 'reset-hard']), [`git push origin main ${'x'.repeat(125)} --force`, 'force-push'], ['tee "workbench/my file.md"', 'workbench-write']] as [string, string][])
        for (const put of [form(c), `dash -c ${q(form(c))}`, `echo $(${form(c)})`, `dash -c ${q(`echo $(${form(c)})`)}`]) expect(neverBypass(put), put).toBe(why)
    }
  })
  it('치환 바로 뒤의 # 은 이름의 글자다', () => { for (const t of ['$(echo f)#', '`echo f`#', 'f$(echo g)#a', '$(echo f)\\ #a']) for (const op of ['>', '2>', '<']) { seen(`${op} ${t} @`); expect(neverBypass(`${op} ${t} git -c "a b" reset --hard`), t).toBe('reset-hard') } })
  it('따옴표 · 주석 · 묶음이 섞인 이름 뒤의 명령을 가리지 않는다', () => expect(neverBypass(`ksh -c ${sq(`>>}"<(echo a)\${x#"a}b"}\${x//a/&  #a{a b}"'"\\}}" git reset --hard`)}`)).toBe('reset-hard'))
  it('앞에 히어독이나 <<< 가 있어도 ${ … } 안의 # 은 글자다', () => {
    for (const head of ["<<< 'a b'\"$(echo \"'\")\"${x- #]\\\"\"}\":-}", "cat > a <<'E'\nx\nE\n> ${x:- #a b}"]) expect(neverBypass(`bash -c ${sq(`${head} git -c "a b" reset --hard`)}`), head).toBe('reset-hard')
  })
  describe('다 살피지 못한 글은 무겁게 본다', () => {
    const N = `x"\${x#'a'\\"'"x'a}b' `, E = ` \${y-#'}"`
    const words = (n: number, w: string) => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ')
    const long = (c: string, n = 40) => `dash -c ${sq(`> ${N}${words(n, 'w')}${E} ${c}; echo ${words(n, 'z')}`)}`
    it('이름 안에 낱말이 아무리 많아도 막는 명령을 놓치지 않는다', () => {
      for (const n of [33, 100, 700]) for (const [c, why] of [['git -c "a b" reset --hard', 'reset-hard'], ['git reset 2>&1 --hard', 'reset-hard'], ['git -C my\\ dir push -f origin main', 'force-push'], ['git re"s"et --har', 'reset-hard'], ['git r${x:-e}set --hard', 'reset-hard'], ['git -c "a b" branch -D main', 'delete-main'], ['tee "workbench/a b.md"', 'workbench-write'], ['rm -r "a b" -f', 'rm-outside-temp']] as const) expect(neverBypass(long(c, n)), `${n} ${c}`).toBe(why)
      expect(neverBypassBoxed(long('git -c "a b" reset --hard'))).toBe('reset-hard')
      expect(neverBypassBoxed(long('rm -r "a b" -f'))).toBeUndefined()
    })
    it('변수나 $ 따옴표로 지은 낱말도 본다', () => {
      for (const c of ['c=set; git re$c --hard', 'a=re b=set; git $a$b --hard', 'a=re; b=${a}set; git $b --hard', "git re$'s'et --hard", 'git res{e,}t --hard', 'git {x,re}{y,set} --hard', 'git re\\\nset --hard', "git $'re\\163et' --hard", "git re$'\\x73'et --hard", 'for c in set; do git re$c --hard; done', 'read c; git re$c --hard']) for (const l of [long(c), `> ${N}${words(40, 'w')}${E} ${c}; echo ${words(40, 'z')}`]) expect(neverBypass(l), c).toBe('reset-hard')
    })
    it('셸이 돌릴 수 있는 본문은 빼지 않는다', () => {
      const p = '> $(echo f)# git reset --hard', b = `<<'E'\n${p}\nE`
      for (const c of [`echo <<'E' 'q\n' ; ${p}\nE`, `(( x = 8 <<'1' ))\n${p}\n1`, `{\ncat ${b}\n} | sh`, `(cat ${b}\n) | sh`, `if true; then cat ${b}\nfi | sh`, `{\nsh\n} ${b}`, `f() { sh; }\nf ${b}`, `exec 3${b}\nsh <&3`,
        `x=$(cat ${b}\n)\neval "$x"`, `bash -c "\n$(cat ${b}\n)"`, `"sh" ${b}`, `\\sh ${b}`, `s''h ${b}`, `cat <<'E' | "sh"\n${p}\nE`, `cat <<'E' > >(sh)\n${p}\nE`, `git -c alias.x="!$(cat ${b}\n)" x`, `cat <<'E'\r\nx\r\nE\r\n${p}\r\nE`,
        `cat > .git/hooks/pre-commit ${b}\nchmod +x .git/hooks/pre-commit\ngit commit -m x`, `GIT_EDITOR='sh -s' git commit ${b}`, `git commit -m "$(cat ${b}\n)"`]) expect(neverBypass(c), c).toBe('reset-hard')
    })
    it('히어독이 아주 많아도 오래 걸리지 않는다', () => {
      const c = `cat ${"<<'E' ".repeat(5000)}`, t = process.cpuUsage()
      commandKind(c, o); neverBypass(c)
      expect(process.cpuUsage(t).user / 1e6).toBeLessThan(2)
    })
    it('하는 일은 외부, 파일은 쓰는 것으로 본다. 막는 명령의 낱말이 없으면 허락으로 돌릴 수 있다', () => {
      const c = long('curl -d "a b" x.y')
      expect(commandKind(c, o)).toBe('outside')
      expect(writesFiles(c)).toBe(true)
      expect(neverBypass(c)).toBeUndefined()
    })
    it('셸이 읽지 않는 히어독 본문은 세지 않는다', () => {
      const body = `push reset workbench rm\n> ${N}${words(90, 'w')}${E} b\nit's`
      for (const c of [`cat > src/a.ts <<'EOF'\n${body}\nEOF`, `mkdir -p "src" && cat > "src/a.ts" <<'EOF' && ls src\n${body}\nEOF`, `python3 - <<"EOF"\n${body}\nEOF`, `cat > src/a.ts <<-'EOF'\n${body}\n\tEOF\nls`, `git commit -m "$(cat <<'EOF'\n${body}\nEOF\n)"`]) {
        expect(readings(c, 0).unread, c.slice(0, 40)).toBe(false)
        expect(neverBypass(c), c.slice(0, 40)).toBeUndefined()
      }
      // 셸이 받는 본문과, 주석이라 히어독이 아닌 것은 센다
      for (const c of [`sh <<'EOF'\n${body}\nEOF`, `cat <<'EOF' | sh\n${body}\nEOF`, `cat <<'EOF' |\n${body}\nEOF\nsh`, `ls # <<'EOF'\n${body}\nEOF`, `eval "$(cat <<'EOF'\n${body}\nEOF\n)"`, `echo "<<'EOF'\n"\n${body}\nEOF`]) expect(readings(c, 0).unread, c.slice(0, 40)).toBe(true)
    })
    // 12/31 피드백: 시안 파일을 쓰고 sed 를 돌리는 줄이 코드의 items.push( 때문에 「강제 푸시」로 막혔다
    const odd = `> ${N}${words(90, 'w')}${E} b\nit's`
    const after = "sed 's/a/b/' x.mjs > y.mjs\nnode m/a.mjs\ngit status --short"
    const line = (body: string, rest = after, head = "mkdir -p m\ncat > m/a.mjs <<'EOF'") => `${head}\n${odd}\n${body}\nEOF\n${rest}`
    it('다 읽지 못한 줄도, 셸로 돌 길이 없는 파일에 적는 본문의 낱말만으로는 막지 않는다', () => {
      for (const word of ['items.push(card)', 'const branch = 1', 'form.reset()', "const p = 'workbench/a'"]) {
        expect(readings(line(word), 0).unread, word).toBe(true)
        for (const run of [neverBypass, neverBypassBoxed]) {
          expect(run(line(word)), word).toBeUndefined()
          expect(run(line(word, after, "tee m/a.md <<'EOF' > /dev/null")), word).toBeUndefined()
        }
      }
      // 본문 밖의 rm 은 전과 같다: 격리가 걸린 대화만 지나간다
      expect(neverBypassBoxed(line('items.push(1)', `${after}\nrm -f y.mjs`))).toBeUndefined()
      expect(neverBypass(line('items.push(1)', `${after}\nrm -f y.mjs`))).toBe('rm-outside-temp')
      // 나머지 줄에 막는 일이 있으면 그대로 막는다
      for (const rest of ['git push --force origin x', 'git pu""sh --for""ce origin x', 'f=--force; git push origin x $f', 'echo $(git push -f)', "sh -c 'git push -f'"]) expect(neverBypass(line('items.push(1)', `sed p x\n${rest}`)), rest).toBe('force-push')
    })
    it('적은 파일이 셸로 돌 수 있거나, 본문을 셸이 읽거나, 구분자에 따옴표가 없으면 빼지 않는다', () => {
      for (const rest of ["ls *(e:'sh m/a.mjs':)", 'ls *(+run)', 'cat <(sh m/a.mjs)', 'cat =(sh m/a.mjs)', '(sh m/a.mjs)', 'echo "$(sh m/a.mjs)"','if $(cat m/a.mjs); then :; fi', '! $(cat m/a.mjs)', '2>&1 $(cat m/a.mjs)', 'case x in x) $(cat m/a.mjs);; esac', "trap '$(cat m/a.mjs)' EXIT", 'nice -n 5 $(cat m/a.mjs)', 'xargs git < m/a.mjs', 'cat m/a.mjs | xargs git', 'mksh m/a.mjs', 'perl m/a.mjs', 'make -f m/a.mjs', 'm/a.mjs', 'x=$(cat m/a.mjs); $x', 'PATH=m cat x', "sed '1e sh m/a.mjs' x", 'sed s/a/b/e m/a.mjs', "sed 's/a/b/;e sh m/a.mjs' x", 'sed -f m/a.mjs x', 'sed p -e e m/a.mjs', 'pnpm test', 'echo "${x:-\'"; sh m/a.mjs; echo \'}"'])
        expect(neverBypass(line('items.push(1)', `sed p x\n${rest}`)), rest).toBe('force-push')
      expect(neverBypass(line('items.push(1)', 'cat x', "cat ( ) { xargs git; }\ncat > m/a.mjs <<'EOF'"))).toBe('force-push')
      expect(neverBypass(line('items.push(1)', 'sed p x', "cat > package.json <<'EOF'"))).toBe('force-push')
      for (const rest of ['sh m/a.mjs', 'ba"s"h m/a.mjs', '. m/a.mjs', 'source m/a.mjs', '$S m/a.mjs', 'X=1 $S m/a.mjs', 'env $S m/a.mjs', '`echo $S` m/a.mjs', './m/a.mjs', 'chmod +x m/a.mjs', 'cp m/a.mjs .git/hooks/pre-commit', 'git -c core.hooksPath=m status']) expect(neverBypass(line('items.push(1)', `sed p x\n${rest}`)), rest).toBe('force-push')
      for (const head of ["cat > m/a.sh <<'EOF'", "cat > m/a <<'EOF'", 'cat > m/a.mjs <<EOF', "bash <<'EOF'", "cat <<'EOF' | sh", "cat() { sh; }\ncat > m/a.mjs <<'EOF'"]) expect(neverBypass(line('items.push(1)', 'sed p x', head)), head).toBe('force-push')
    })
    it('본문을 다른 곳으로 옮기는 줄은, 쓰는 곳이 모두 셸이 돌리지 않는 파일일 때만 뺀다', () => {
      const outs = ['m/a.sh', 'm/a', '.husky/pre-push', '~/.zshrc', '~/.gitconfig', '~/.config/git/config', '$x', '"m/a b"', 'm/a.mjs.sh', 'm/{a.sh,b.mjs}']
      const moves = outs.flatMap((to) => [`cp m/a.mjs ${to}`, `mv m/a.mjs ${to}`, `cat m/a.mjs > ${to}`, `cat m/a.mjs >> ${to}`, `cat m/a.mjs >| ${to}`, `cat m/a.mjs &> ${to}`, `cat m/a.mjs >& ${to}`, `cat m/a.mjs 1<> ${to}`, `> ${to} cat m/a.mjs`, `> ${to} < m/a.mjs`, `cat m/a.mjs | tee ${to}`, `cat m/a.mjs | tee -a b.md ${to}`, `sed p m/a.mjs > ${to}`, `sed -i '' p ${to}`, `echo "$(cat m/a.mjs)" > ${to}`, `echo "$(cat m/a.mjs > ${to})"`, `git diff --no-index --output=${to} x m/a.mjs`, `git diff --outp ${to}`])
      // (판정은 한 줄에 수십 ms 라, 모든 꼴은 본문을 빼는지로 보고 판정은 두 곳만 본다)
      const moved = (move: string) => line('items.push(1)', `sed p x\n${move}\ngit status`)
      for (const move of moves) expect(withoutFileBodies(moved(move)), move).toBe(moved(move))
      expect(withoutFileBodies(moved('sed p x'))).not.toContain('items.push')
      for (const move of moves.filter((x) => /m\/a\.sh|~\/\.gitconfig/.test(x))) expect(neverBypassBoxed(moved(move)), move).toBe('force-push')
      for (const env of ['GIT_CONFIG_GLOBAL=m/a.txt git status', 'export GIT_CONFIG_GLOBAL=m/a.txt; git status', 'git -c include.path=m/a.txt status', 'git config include.path m/a.txt']) expect(neverBypass(line('items.push(1)', `sed p x\n${env}`)), env).toBe('force-push')
      for (const rest of ["sed 's/a/b/' x.mjs > m/y.mjs 2>&1", "sed -i '' 's/a/b/' m/a.mjs", 'sed p x | tee -a m/b.md > /dev/null', 'sed -n 1,5p m/a.mjs', 'sed p x 2>/dev/null; git log --oneline']) expect(neverBypass(line('items.push(1)', rest)), rest).toBeUndefined()
    })
    it('파일에 적는 히어독 뒤의 줄이 길어도 오래 걸리지 않는다', () => {
      const from = process.cpuUsage()
      for (const part of ['do a=', ';a=', 'sed s/a', "'x' "]) neverBypass(line('items.push(1)', part.repeat(5000)))
      expect(process.cpuUsage(from).user / 1e6).toBeLessThan(4)
    }, 15_000)
  })
  it.each([['neverBypass', neverBypass], ['writesFiles', writesFiles], ['commandKind', (c: string) => commandKind(c, o)], ['treeGits', treeGits]] as [string, (c: string) => unknown][])('끝을 모르는 이름이 겹쳐도 오래 걸리지 않는다: %s', (_, run) => {
    let c = 'ls'
    for (let i = 0; i < 5; i++) c = `echo $(> "\${x:-'p" a$(${c}) b$(${c}) c\`ls\` d<(ls) &> f x >! g <->|y)`
    const from = performance.now(); run(c); expect(performance.now() - from).toBeLessThan(5000)
  }, 15000)
  it('끝이 분명한 이름의 따옴표와 빈칸은 전과 같다', () => { expect(commandKind(`cat < "\${f:-'in put'}" | sort`, o)).toBe('read'); expect(commandKind(`git diff > "\${x:-'my patch'}.diff"`, o)).toBe('edit') })
  it('닫지 않은 치환이 되풀이되어도 오래 걸리지 않는다', () => {
    const c = `bash -c '${'> $(echo f) ls &> g {fd}> h $('.repeat(160)}'`
    for (const run of [() => neverBypass(c), () => writesFiles(c), () => commandKind(c, o)]) { const from = performance.now(); run(); expect(performance.now() - from).toBeLessThan(2000) }
  })
  it('작업 트리를 바꾸는 git 찾기도 같은 눈으로 본다', () => {
    for (const c of ['> $(echo f) git checkout x', 'cat <(git checkout x)', 'ls &!git checkout x']) expect(treeGits(c).gits.map((g) => g.sub), c).toContain('checkout')
  })
  it('40겹이어도 오래 걸리지 않는다', () => {
    const wraps = [(c: string) => `echo "$(>! $(echo f) ls <->| ls &> g ${c})"`, (c: string) => `cat <(> \${x:-(a)} ${c})`, (c: string) => `echo "$({fd}> f ls &> g ${c})"`]
    for (const wrap of wraps) {
      let c = 'ls'
      for (let i = 0; i < 40; i++) c = wrap(c)
      for (const run of [() => neverBypass(c), () => writesFiles(c), () => commandKind(c, o), () => treeGits(c)]) {
        const from = performance.now()
        run()
        expect(performance.now() - from).toBeLessThan(5000)
      }
    }
  }, 30_000)
})
