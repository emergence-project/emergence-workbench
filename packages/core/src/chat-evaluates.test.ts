import { describe, expect, it } from 'vitest'
import { stateOnlyCommand } from './chat-readonly.js'

// 안의 명령은 해 없는 echo 뿐이다. 아래 「돈다」는 zsh 5.9에서 실제로 echo 가 돈 꼴이다 (pnpm agent:contained)
const T = '`echo HIT`', D = '$(echo HIT)'
const verdicts = (list: string[], want: string) => {
  for (const c of list) for (const o of [{}, { fetch: true }]) expect(stateOnlyCommand(c, o), c).toBe(want)
}

describe('셸 내장 명령이 따옴표 안의 글을 식으로 계산하는 꼴 (12/26)', () => {
  it('printf -v 는 이름의 첨자를 계산한다: 붙여 쓰거나 쪼개거나 펼쳐 만들어도 막는다', () => {
    verdicts([
      `printf -v 'b[${D}]' x`, `printf '-vb[${T}]' x`, String.raw`printf -v 'b['$\(echo\ HIT\)']' x`, `printf "-v" 'b[${T}]' x`, `'printf' -v 'b[${T}]' x`,
      `printf {-v,'b[${T}]'} x`, `printf "$(echo -v)" 'b[${T}]' x`, `for o in v; do printf -$o 'b[${T}]' x; done`, 'for o in a-v; do printf ${o#a} PATH /tmp/x; done',
      `echo "$(printf -v 'b[${D}]' x)"`,
    ], 'no')
  })
  it('printf -v 는 변수를 바꿔 뒤 명령의 판정을 틀리게 한다', () => {
    verdicts(['printf -v PATH /tmp/x; ls', "for f in a; do printf -v f -- '-delete'; find . $f; done"], 'no')
  })
  it('printf 의 수 자리(%d · %f · 너비 * · %1$d · 돌아온 자리)를 계산한다', () => {
    verdicts([
      `printf '%d' 'path[${D}]'`, String.raw`printf '%d' 'path['$\(echo\ HIT\)']'`, `printf '%5.1f' 'path[${T}]'`, `printf '%*d' 'path[${T}]' 1`, `printf '%.*s' 'path[${T}]' a`, `printf '%n' 'path[${T}]'`,
      `printf '%1$d' 'path[${T}]'`, `printf '%s%d' a 'path[${T}]'`, `printf '%s %d' a 1 b 'path[${T}]'`, `printf -- '%d' 'path[${T}]'`, `printf '%d' '1+path[${T}]'`, `printf "$(echo %d)" 'path[${T}]'`,
      `for c in %d; do printf $c 'path[${T}]'; done`, `for c in d; do printf "%$c" 'path[${T}]'; done`,
    ], 'no')
  })
  it('수 자리에 온 치환의 출력 · 앞 명령의 글을 담은 변수도 계산한다', () => {
    verdicts([
      String.raw`printf '%d' "$(printf 'path[\140echo HIT\140]')"`, String.raw`printf '%s%d' $(printf 'a path[\140echo_HIT\140]')`,
      `echo 'path[${T}]'; printf '%d' $_`, `echo 'path[${T}]'; printf '%d' _`, "printf '%d' 'PATH=5'; ls",
    ], 'no')
  })
  it('test · [ 의 -v · -t 는 값을 계산한다', () => {
    verdicts([
      `[ -v 'path[${D}]' ]`, `test -v 'path[${T}]'`, `[ -t 'path[${T}]' ]`, `test -t 'path[${T}]'`, `[ ! -v 'path[${T}]' ]`, `[ 1 -eq 1 -a -t 'path[${T}]' ]`, `[ \\( -v 'path[${T}]' \\) ]`,
      `[ {-v,'path[${T}]'} ]`, `[ "$(echo -v)" 'path[${T}]' ]`, `for o in v; do [ -$o 'path[${T}]' ]; done`, `for o in a-v; do [ \${o#a} 'path[${T}]' ]; done`,
    ], 'no')
  })
  it('무작위로 만든 명령을 실제로 돌려 찾은 꼴: 빈 변수로 사라지는 낱말 · 치환이 만든 값', () => {
    verdicts([
      `printf $x '%d' 'path[${T}]'`, `printf '%s%d' $x a 'path[${T}]'`, `[ -n a -o "$x"-t 'path[${T}]' ]`, `[ -f a -o "$(echo -v)" 'path[${T}]' ]`, String.raw`[ -v "$(printf 'path[\140echo HIT\140]')" ]`,
    ], 'no')
  })
  it('$배열[첨자] 와 반복 변수로 옮긴 글도 계산한다', () => {
    verdicts([
      `for y in 'path[${T}]'; do echo $path[y]; done`, `for y in 'path[${T}]'; do printf '%d' $y; done`, `for y in '${T}'; do printf '%d' "path[$y]"; done`,
      `echo 'path[${T}]'; echo $path[_]`, "for y in 'path[_]'; do echo $path[y]; done", String.raw`echo "$path[$(printf 'path[\140echo HIT\140]')]"`,
    ], 'no')
  })
  it('수만 내놓는지 모르는 치환은 수 자리에서, 이름을 정하지 않은 -v 는 어디서든 묻는다 (보통의 줄 가운데 무거워진 것)', () => {
    verdicts(['printf \'%d\\n\' "$(cat n.txt)"', 'printf "$(date) %s\\n" a', 'printf "$f: %s\\n" a', "printf -v out '%s' a", "printf '%d\\n' $x"], 'no')
    verdicts(['printf \'%s\\n\' "$(cat n.txt)"', 'printf "$(date)\\n"'], 'ok')
  })
  it('독립 검토가 찾은 꼴 (12/26): 개수 세기를 흉내 낸 치환 · -- 뒤의 서식 · 역슬래시 서식 · 늘어나는 낱말', () => {
    verdicts([
      `printf '%d' "$(cat n.txt || wc -l)"`, `printf '%d' "$(grep -e x n.txt -e '|date +%s')"`, `printf '%d' "$(grep -ec n.txt)"`, `printf '%d' "$(grep -rc x dir)"`, `printf '%d' "$(grep -c x a b)"`, `printf '%d' "$(cat n.txt # | wc -l)"`,
      `printf '%d' "_+$(ls | wc -l)"`, `printf '%d' "PATH=$(ls | wc -l)"; ls`,
      `printf -- $x '%d' 'path[${T}]'`, `printf -- {%d,'path[${T}]'}`, 'printf -- $(cat f)', 'printf $(cat f)', '[ $(cat f) ]', '[ $(cat f) = a ]',
      `for c in d; do printf "%l$c" 'path[${T}]'; done`, String.raw`printf '%\144' 'path[x]'`, String.raw`printf '%5\x64' 'path[x]'`, `printf '%s%d' $@ a 'path[${T}]'`, `printf '%s%d' "$@" a 'path[${T}]'`, "printf '%d' *", "printf '%s %d' * 1",
      `echo 'path[${T}]'; echo "$=path[_]"`, `echo 'path[${T}]'; echo "$path[1][_]"`,
    ], 'no')
  })
  it('재검토 1: 개수 세기의 옵션은 따옴표를 벗긴 값으로 본다', () => {
    verdicts([
      `printf '%d' "$(grep -c '-r' x)"`, `printf '%d' "$(grep -c "-H" x f)"`, `printf '%d' "$(grep '-r' -c x)"`, `printf '%d' "$(grep -c ''-r x)"`, `printf '%d' "$(git rev-list --count --left-right a...b)"`, `printf '%d' "$(stat -f %z '-L')"`,
      `for o in {-r,x}; do printf '%d' "$(grep -c $o d)"; done`, `echo '-r'; printf '%d' "$(grep -c $_ d)"`,
    ], 'no')
  })
  it('재검토 2: 따옴표 없는 치환은 낱말 수를 몰라 test 에서 막는다', () => {
    verdicts(['--show-toplevel', '--git-dir', '--show-prefix', '--abbrev-ref --all', 'a..b', 'HEAD^@', 'HEAD^!', 'HEAD^-', 'HEAD'].map((x) => `[ $(git rev-parse ${x}) = /x ]`), 'no')
    verdicts(['[ "$(git rev-parse HEAD)" = a ]', '[ "$(git rev-parse --show-toplevel)" = /x ]'], 'ok')
  })
  it('재검토 3: 치환이 무엇을 내놓든 수 자리가 있는 printf 는 막는다. 글자 자리만 있으면 그대로', () => {
    verdicts([`printf '%s %s\\n' "$(basename a/b)" "$(wc -l < f)"`, `echo "$(ls | wc -l)"; printf '%d' 1`, `for f in docs/*.md; do printf '%5s %s\\n' "$(grep -c x "$f")" "$(basename "$f")"; done`], 'ok')
    verdicts([
      `printf '%s %d\\n' "$(basename a/b)" "$(wc -l < f)"`, `echo "$(date)"; printf '%d' "$(wc -l < f)"`,
      `printf '%d %s\\n' "$(basename a/b)" "$(wc -l < f)"`, `echo "$(ls | wc -l)"; printf '%d' "$(cat f)"`, `echo SUBST "$(ls | wc -l)"; printf '%d' "$(cat f)"`, `printf '%s%d' SUB''ST "$(cat f)"`, `echo SUBST; printf '%d %d' "$(ls | wc -l)" "$(cat f)"`,
      `[ $(ls | wc -l) -gt 3 -a $(cat f) = a ]`,
    ], 'no')
  })
  it('셋째 검토: 겹친 치환 · 글자로 적힌 자리표가 있으면 짝을 짓지 않고 막는다', () => {
    verdicts([
      `printf '%d' "$(cat f; echo $(wc -l < g))"; echo SUBST`, `printf '%d' "$(cat f; echo $(wc -l < g))"`, `printf '%d' "$(echo "$(cat f)" | cat)" SUBST`, `echo SUBST; printf '%d' "$(ls | wc -l)"`, `printf '%s %d' SUB''ST "$(ls | wc -l)"`,
    ], 'no')
  })
  it('셋째 검토: 파일 무늬로 받은 반복 변수는 - 로 시작하는 파일 이름일 수 있다', () => {
    verdicts(['*', '?r', '[-a]r', '*.md', '{-r,x}', '~', './*', 'a b'].map((x) => `for f in ${x}; do printf '%d' "$(grep -c x "$f")"; done`), 'no')
    verdicts([`printf '%d' "$(grep -c x "$f")"`, `for f in a; do printf '%d' "$(grep -c x "\${f#a}")"; done`], 'no')  })
  it('넷째 검토: 수를 계산하는 자리가 있으면 치환 · 변수 · 무늬 · 중괄호가 하나도 없어야 한다', () => {
    verdicts([
      String.raw`printf '%d' "$(printf 'path[\140echo HIT\140]%.0s' $(date +%s))"; echo SUBST`, `printf '%s%d%s' $(wc -l < /nope) 1 'path[${T}]'`, `printf '%s%d%s' $y 1 'path[${T}]'; for y in a; do echo $y; done`,
      `printf '%s %d' "$x" 1`, `printf '%d %s' 1 $x`, `printf '%d %s' 1 "$(date)"`, "printf '%d' {1..3}", "printf '%s %d' a* 1", "printf '%*s' $n a", "printf '%.*f' 2 $x", "for i in 1 2; do printf '%d' $i; done", `printf '%d' "$(wc -l < f)"`, 'printf "%d" $?',
      '[ "$(ls | wc -l)" -gt 0 ]', '[ $(ls | wc -l) -gt 0 ]', '[ "$n" -ge 2 ]', '[ $? -eq 0 ]', 'test 1 -eq 1 -a "$x" = a', `[ 'path[${T}]' -eq 0 ]`, '[ 1 -eq a ]',
    ], 'no')
    verdicts(["printf '%d %s\\n' 1 a",'[ 1 -eq 1 ]', '[ 2 -gt 1 -a -f a ]', '[ "$x" = 1 ]', '[ "$(ls | wc -l)" = 0 ]'], 'ok')
  })
  it('넷째 검토: test 의 따옴표 없는 변수 · 치환은 낱말이 늘 수 있어 막는다 (낱말을 쪼개는 셸에서 -v 와 그 값이 된다)', () => {
    verdicts([`for x in ' -v path[${T}]'; do [ $x ]; done`, `for x in ' -v path[${T}] -o a'; do test $x = b; done`, `echo ' -v path[${T}]'; [ \${_} ]`, '[ $(git rev-parse HEAD) = a ]', '[ $a = b ]'], 'no')
  })
  it('zsh 의 printf 는 -: 도 옵션으로 읽는다', () => {
    verdicts([`printf -:v 'path[${T}]' x`, `printf -: '%d' 'path[${T}]'`, `printf '-:v' 'path[${T}]' x`, `printf -vv '%d' 'path[${T}]'`], 'no')
    verdicts([`printf '--- %s\\n' a`, `printf '- %s\\n' "$x"`], 'ok')
  })
  it('다섯째 검토: 서식은 아는 역슬래시(\\n · \\t · \\\\)와 아는 자리만. \\u0025 는 % 가 된다', () => {
    verdicts([
      ...[String.raw`\x25d`, String.raw`\45d`, String.raw`\045d`, String.raw`\u0025d`, String.raw`\U00000025d`].map((f) => `printf '${f}' 'path[${T}]'`),
      String.raw`printf '\u0025s' a`, "printf '%b' a", "printf '%q %c' a b", "printf '%*d' 5 1", "printf '%n' 1", "printf '%5' a", "printf '%' a",
    ], 'no')
    verdicts([String.raw`printf 'a\t%s\n' "$x"`, String.raw`printf '%s\\n' a`, `printf '%-20s|%5.2f|%03d%%\\n' a 1.5 7`], 'ok')
  })
  it('다섯째 검토: 입력 리디렉션의 파일을 서식이나 프로그램으로 읽지 않는다', () => {
    verdicts([
      `printf < /etc/hosts '%d' 'path[${T}]'`, `printf 0< f '%d' 'path[${T}]'`, `< cat printf '%d' 'path[${T}]'`, `<cat printf '%d' 'path[${T}]'`, `for x in a; do < cat printf '%d' 'path[${T}]'; done`, `[ < /etc/hosts -v 'path[${T}]' ]`, `< '/a b/cat' printf '%d' 'path[${T}]'`,
      `cat < a 2>/dev/null | printf < f '%d' 'path[${T}]'`, 'printf a < f',
    ], 'no')
    verdicts(['wc -l < f', 'cat < f 2>/dev/null | sort', "printf '%s\\n' a 2>/dev/null", '[ -f a ] 2>/dev/null', '[ "$x" = a ] 2>&1'], 'ok')
  })
  it('다섯째 검토: 변수는 이름만 적은 꼴만 한 낱말이다. "$=x" 는 따옴표 안에서도 쪼갠다', () => {
    verdicts([
      `for x in '! -v path[${T}]'; do [ "$=x" ]; done`, `for x in '%d path[${T}]'; do printf "$=x"; done`, `for x in '%d path[${T}]'; do printf -- "$=x"; done`,
      ...['$=x', '$~x', '$^x', '$+x', '$#x', '$x[1]', '${x}[1]', '$x:h', '$ab[1]', '$ab:h', '$a$=x', '$@', '$*', '${=x}', '${x#a}', '${x:-a}'].flatMap((v) => [`[ -n "${v}" ]`, `printf "${v}"`]),
    ], 'no')
    verdicts(['[ -n "$x" ]', '[ -n "a${x}b$y" ]', '[ "$1" = a ]', '[ "$?" = 0 ]', '[ "$#" = 0 ]', 'printf "$x: ${y}\\n"', `printf '%s\\n' "$=x"`], 'ok')
  })
  it('배열의 첨자에는 이름을 두지 않는다: 이름만 적어도 그 값을 식으로 계산한다', () => {
    verdicts([`for a in 'path[${T}]'; do echo "$path[a-z]"; done`, `echo 'path[${T}]'; echo "$path[_]"`, 'echo "$x[a-z]"'], 'no')
    verdicts(['echo "$x[1]"', 'echo "$x[1,3]"', 'echo "$x[@]"', 'echo "$x[-1]"'], 'ok')
  })
  it('재검토 4: 반복 변수의 이름은 셸이나 다른 프로그램이 쓰지 않는 것만 (PATH 를 바꾸면 뒤 명령이 다른 프로그램이다)', () => {
    verdicts(['PATH', 'path', 'cdpath', 'fpath', 'module_path', 'IFS', 'HOME', 'ZDOTDIR', 'GIT_EXTERNAL_DIFF', 'DYLD_INSERT_LIBRARIES', 'https_proxy', 'npm_config_registry', 'argv', 'options', '_'].map((n) => `for ${n} in /tmp/x; do ls; done`), 'no')
    verdicts(['f', 'file', 'i', 'pr', 'file2', 'my_file', 'file_path','fileName', 'N'].map((n) => `for ${n} in a b; do ls; done`), 'ok')
  })
  it('${#x} · ${x:-0} 은 전부터 막던 펼침이라 수 자리에서도 그대로다', () => {
    verdicts(['printf \'%d\\n\' "${#x}"', 'printf \'%d\\n\' "${x:-0}"', 'echo "${#x}"'], 'no')
  })
  it('계산하지 않는 자리의 같은 글은 그대로 묻지 않는다', () => {
    verdicts([
      `printf '%s\\n' 'b[${D}]'`, `printf '%s %-20s' 'b[${T}]' 'b[${T}]'`,`printf '%%d' 'b[${T}]'`, `printf 'x[${D}]%d' 1`, `printf '%s %d' 'b[${D}]' 1`, `echo 'b[${D}]'`, `echo -v 'b[${T}]'`,
      `[ -n 'b[${D}]' ]`, `[ 'b[${T}]' = x ]`, `[ -v = 'b[${T}]' ]`, `/usr/bin/printf '%d' 'b[${D}]'`, `/bin/test -v 'b[${D}]'`, `grep -v 'b[${D}]' f`, `printf -- -v 'b[${T}]' x`,
    ], 'ok')
  })
  it('입력 파일의 이름이 어떻게 적혀도 그 뒤의 printf · test · [ 를 찾는다 (12/27: 입력 이름 읽기와 만나는 꼴)', () => {
    const names = ['cat', '/bin/cat', '"cat"', "'/a b/cat'", 'a\\ b', '$HOME/cat', '${HOME}/cat', '"$HOME/a b"', '노트/가.md', 'a < b', '$(git rev-parse --show-toplevel)/a']
    for (const n of names) {
      verdicts([
        `< ${n} printf '%d' 'path[${T}]'`, `<${n} printf '%d' 'path[${T}]'`, `0< ${n} printf '%d' 'path[${T}]'`, `printf < ${n} '%d' 'path[${T}]'`, `printf '%s' < ${n} a`, `2>/dev/null < ${n} printf '%d' 'path[${T}]'`,
        `< ${n} test -t 'path[${T}]'`, `[ < ${n} -v 'path[${T}]' ]`, `[ -f a ] < ${n}`, `for x in a; do < ${n} printf '%d' 'path[${T}]'; done`, `cat < ${n} | printf < ${n} '%d' 'path[${T}]'`, `echo "$(< ${n} printf '%d' 'path[${T}]')"`,
        `cat < ${n}; printf '%d' 'path[${T}]'`, `cat < ${n} | [ -t 'path[${T}]' ]`, `cat < ${n}; for PATH in /tmp/x; do ls; done`, `cat < ${n}; echo "$path[_]"`,
      ], 'no')
      verdicts([`cat < ${n}`, `cat < ${n}; printf '%s\\n' a`, `cat < ${n} && [ -f a ]`, `for f in a b; do wc -l < ${n}; printf '%s\\n' "$f"; done`], 'ok')
    }
  })
  it('셸이 나누지 않는 빈칸이 따옴표 밖에 있으면 자리를 셀 수 없어 막는다. 따옴표 안은 글자다 (12/27)', () => {
    for (const s of ['\r', '\v', '\f', '\u00a0', '\u3000', '\ufeff']) {
      verdicts([`printf '%s%d' a${s}1 'path[${T}]'`, `printf '%s' a${s}b`, `[ -n${s}a ]`, `test a${s}= b`, `printf${s}a`], 'no')
      verdicts([`printf '%s\\n' 'a${s}b'`, `[ "$x" = "a${s}b" ]`, `echo a${s}b`], 'ok')
    }
  })
  it('builtinSafe 가 보지 않는 두 가지는 stateOnlyCommand 가 막는다: 파일 이름이 아닌 입력 돌려보내기 · 명령 이름 앞의 낱말 (12/27 독립 검토)', () => {
    const inputs = ['<<< a', '<<<a', '<<E', '<(ls)', '< <(ls)', '<&0', '<& 0', '<>f', '< >f']
    const before = ['!', '{', 'x=1', 'if', 'then', 'else', 'while', 'time', 'command', 'builtin', 'exec', 'noglob', 'nocorrect', '-', 'do do', 'do !', 'env', 'eval']
    for (const cmd of [`printf '%d' 'path[${T}]'`, `test -t 'path[${T}]'`, `[ -t 'path[${T}]' ]`]) {
      verdicts([...inputs, ...before].map((x) => `${x} ${cmd}`), 'no')
      verdicts(inputs.map((x) => cmd.replace(' ', ` ${x} `)), 'no')
    }
  })
  it('너비를 * 로 받는 서식은 인자가 수 글자여도 막는다', () => {
    verdicts(["printf '%*d' 5 1", "printf '%*s' 5 a", "printf '%.*f' 2 1.5"], 'no')
  })
  it('보통의 printf · test · echo 는 그대로 묻지 않는다', () => {
    verdicts([
      "printf 'a\\n'", "printf '%s\\n' a b", 'printf "$HOME\\n"', "printf '%s\\n' {1..5}", "printf '%s\\n' {a,b}", "printf '%03d\\n' 7", "for i in 1 2 3; do printf '%s\\n' $i; done",
      `printf '{"a":%d,"b":%d}\\n' 1 2`, `for f in src/*.ts; do printf '%s %s\\n' "$f" "$(wc -l < "$f")"; done`,
`printf '%-20s %s\\n' a "$(git log -1 --format=%s)"`, "printf '%d%%\\n' 50", "printf '%.2f\\n' 3.14159", "printf -- '---\\n'", "printf '--- %s ---\\n' a",
      '[ -f a ]', '[ ! -f a ] && echo no', '[ -n "$x" ]', '[ "$x" = "$y" ]', '[ "$(git branch --show-current)" = main ]', 'test -d src', 'test -z "$x" -o -z "$y"', '[ -v HOME ]', '[ -t 1 ]', '[ $? = 0 ]',
      'for f in a b; do [ -f "$f" ] && echo "$f"; done', '[ "$x" != "" ] && [ "$y" = 2 ]', String.raw`[ \( -n "$x" \) -a -f a ]`, 'test 1 -eq 1', 'echo "$x[1]"', 'grep "$x[0-9]" f', 'echo $path[1]',
    ], 'ok')
  })
})
