// 줄의 판정(가장 무거운 하나)에 가려지는 편집 · 삭제 조각 찾기 (12/2). 글만 읽는다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto.js'
import { commandParts, quiet } from './chat-changes.js'

const o = { cwd: '/w/p', home: '/home/u', inside: (abs: string) => abs === '/w/p' || abs.startsWith('/w/p/'), slashes: true }
const parts = (c: string) => { const p = commandParts(c, o); return { kind: p.kind, changes: p.changes() } }

describe('commandParts: 섞인 줄의 편집 · 삭제', () => {
  it('실행 · 웹 보기 · 외부로 판정되는 줄에서도 편집 · 삭제 조각을 알린다', () => {
    for (const [c, kind] of [
      ['echo x >> old.txt; node a.js', 'run'], ['node a.js; echo x > new.txt', 'run'], ['node a.js > out.txt', 'run'], ['node a.js | tee out.txt', 'run'], ['pnpm test &> test.log', 'run'],
      ["sed -i '' s/a/b/ a.md && pnpm test", 'run'], ['cp a b\npython3 run.py', 'run'], ['mkdir -p out && node a.js', 'run'], ["cat > a.py <<'EOF'\nprint(1)\nEOF\npython3 a.py", 'run'],
      ['sh -c "cp a b"', 'run'], ['if node a.js; then touch ok; fi', 'run'], ['( mv a b ); make', 'run'], ['for f in a b; do cp $f $f.bak; done; make', 'run'], ['echo "$(cp a b)"; make', 'run'],
      ['find . -name "*.md" -exec cp {} {}.bak \\;', 'run'], ['git -c user.name=a commit -m x', 'run'], ['A=1 cp a b', 'run'],
      ['cp a b; gh pr view 1', 'outside'], ['rm a.txt; curl -s https://example.com', 'outside'], ['git add -A && git push', 'outside'], ['rm a.txt; node a.js', 'delete'], ['echo x > a.txt; echo y > ~/b.txt', 'outside'],
    ] as const) expect(parts(c), c).toEqual({ kind, changes: true })
  })
  it('편집 · 삭제가 없는 줄은 아니다 (버리는 돌려보내기 · 읽기 · 실행 · 웹 보기 · 외부)', () => {
    for (const c of ['node a.js', 'node a.js 2>/dev/null', 'python3 run.py > /dev/null 2>&1', 'pnpm test 2>&1 | tail -5', 'ls -la | grep x', 'cat a.md', 'git log --oneline | head', 'git -c core.pager=cat log',
      "python3 - <<'EOF'\nprint(1)\nEOF", 'gh pr view 1', 'curl -s https://example.com', 'git push', 'cat a.md; node a.js; gh pr list', "grep -rn 'echo x > a' docs", 'echo "cp a b"'])
      expect(parts(c).changes, c).toBe(false)
  })
  it('조각의 일은 홀로 왔을 때의 판정이다: 폴더 밖을 건드리는 명령 · 폴더 밖으로 쓰는 돌려보내기는 외부이지 편집이 아니다', () => {
    for (const c of ['cp a.txt ~/b.txt', 'echo x > ~/a.txt', 'echo x > ../x.txt', 'mv a.txt /etc/x', 'node a.js > ~/out.txt', 'cp a ~/b; node a.js']) expect(parts(c), c).toEqual({ kind: 'outside', changes: false })
    // 임시 폴더에 쓰는 것은 홀로 와도 편집이다
    for (const c of ['echo x > /tmp/a.txt', 'node a.js > /tmp/out.txt', 'mkdir -p /tmp/w && node a.js']) expect(parts(c).changes, c).toBe(true)
  })
  it('줄의 판정은 commandKind 와 같다 (알리는 것은 판정을 바꾸지 않는다)', () => {
    for (const c of ['echo x >> old.txt; node a.js', 'cp a b', 'rm a', 'ls', 'git -c a=b commit -m x', 'git -c a=b clean -fd', 'git -C sub -c a=b log', 'cp a ~/b', 'find . -{delete,print}', 'sh -c "rm a"; curl x', 'x=-delete; find . $x'])
      expect(parts(c).kind, c).toBe(commandKind(c, o))
    expect(parts('git -c a=b clean -fd')).toEqual({ kind: 'delete', changes: true })
    expect(parts('git -c a=b log')).toEqual({ kind: 'run', changes: false })
  })
})

describe('한 명령 안에서 실행이 편집을 가리는 쓰임 (검토 H1)', () => {
  it('find 의 쓰는 옵션 + -exec, sort --compress-program -o, git 의 --ext-diff · -O + --output, git -c, awk 의 print > "파일"', () => {
    for (const c of [
      'find . -fprint old.txt -exec true \\;', 'find . -exec node a.js \\; -fprint old.txt', 'find . -fls old.txt -execdir true {} +', 'find . -ok true \\; -fprintf out.txt x', 'find . -okdir true \\; -fprint0 o',
      'sort --compress-program=gzip -o old.txt a.txt', 'git diff --ext-diff --output=old.txt', 'git grep -Oless x --output=o.txt', 'git -c a=b commit -m x', 'git -c a=b diff --ext-diff --output=o', 'xargs find . -fprint o.txt -exec true \\; < l',
      "awk '{print > \"o.txt\"}' a", "awk '{print $1 >> \"o.txt\"}' a",
    ]) expect(parts(c), c).toEqual({ kind: 'run', changes: true })
    // 감싼 명령이 외부여도 find 가 쓰는 파일은 폴더 안 편집이다
    expect(parts('find . -fprint old.txt -exec curl -s https://example.com \\;')).toEqual({ kind: 'outside', changes: true })
  })
  it('가려진 편집이 없는 실행은 아니다', () => {
    for (const c of ['find . -name "*.md" -exec grep -l x {} \\;', 'sort --compress-program=gzip a.txt', 'git diff --ext-diff', 'git -c core.pager=cat log', 'git grep -Oless x', "awk '{print | \"sort\"}' a", "awk '{ print ($1 > 3) }' a", 'fd -x wc -l', 'rg --pre cat x'])
      expect(parts(c), c).toEqual({ kind: 'run', changes: false })
  })
})

describe('셸의 돌려보내기가 아닌 > (검토 M1 · M2)', () => {
  it('셸이 아닌 프로그램이 받는 따옴표 친 히어독의 본문은 가려진 편집으로 읽지 않는다', () => {
    for (const c of [
      "node <<'EOF'\nconst f = (x) => x + 1\nEOF", "node --input-type=module <<'EOF'\nif (f.length > 3) console.log(1)\nEOF", "sqlite3 a.db <<'EOF'\nselect * from t where a > 1;\nEOF", "ruby <<'EOF'\nputs 1 if 2 > 1\nEOF",
      "julia <<'EOF'\nprintln(2 > 1)\nEOF", "Rscript - <<'EOF'\nx <- 3 > 2\nEOF", "duckdb <<'EOF'\nselect 1 where 2 > 1;\nEOF", "npx tsx <<'EOF'\nconst f = (x: number) => x > 1\nEOF", 'node <<"EOF"\na > b\nEOF\nnode b.js',
    ]) expect(parts(c).changes, c).toBe(false)
  })
  it('셸이 받는 본문 · 따옴표 없는 히어독 · 받는 줄의 돌려보내기 · 본문 뒤의 명령 · 히어독이 아닌 << 는 그대로 읽는다', () => {
    for (const c of [
      "bash <<'EOF'\necho x > a.txt\nEOF\nnode a.js", "sh <<'EOF'\nnode a.js > o.txt\nEOF", "zsh -s <<'EOF'\nnode a.js > o.txt\nEOF", "env bash <<'EOF'\nnode a.js > o.txt\nEOF", "/bin/sh <<'EOF'\nnode a.js > o.txt\nEOF", "sudo -u x sh <<'EOF'\nnode a.js > o.txt\nEOF",
      "cat <<'EOF' | sh\nnode a.js > o.txt\nEOF", "node <<'EOF' | xargs -I{} sh -c '{}'\nnode a.js > o.txt\nEOF", "$SHELL <<'EOF'\nnode a.js > o.txt\nEOF", "node <<EOF\nnode a.js > o.txt\nEOF", "node <<'EOF' > out.txt\nconsole.log(1)\nEOF",
      "node <<'EOF'\n1\nEOF\necho x >> old.txt", "echo \"<<'E'\"\necho x >> old.txt\nE\nnode a.js", "node a.js # <<'E'\necho x >> old.txt\nE",
    ]) expect(parts(c).changes, c).toBe(true)
  })
  it('(( )) · $(( )) · [[ ]] 안의 견줌은 돌려보내기가 아니다', () => {
    for (const c of ['(( a > 1 )) && node a.js', 'if (( n > 3 )); then node a.js; fi', 'node a.js $((1 > 0))', '[[ $a > b ]] && node a.js', 'if [[ $x > y ]]; then node a.js; fi', 'while (( i < n )); do node a.js; done', '! [[ a > b ]] && node a.js', 'node a.js; (( a >= 1 ))'])
      expect(parts(c), c).toEqual({ kind: 'run', changes: false })
    // 그 밖의 > 는 그대로다: 묶음 뒤 · 홑 [ ] 안(셸이 돌려보내기로 읽는다) · 겹친 묶음 · 안에 치환이 든 것
    for (const c of ['(( a > 1 )) && node a.js > out.txt', '[[ a > b ]]; node a.js > out.txt', '[ a > b ]; node a.js', '((echo x > f); node a.js)', '((echo x > f)); node a.js', '[[ -n $(echo x > f) ]] && node a.js', '(( $(echo 1 > f) > 0 )); node a.js'])
      expect(parts(c).changes, c).toBe(true)
  })
  it('버리는 곳으로 쓰는 것과 파일 없는 tee 는 가려진 편집이 아니다', () => {
    for (const c of ['node a.js > /dev/null', 'node a.js > /dev/stderr', 'node a.js > /dev/stdout', 'node a.js 2> /dev/null | tee', 'node a.js | tee /dev/null', 'node a.js | tee -a /dev/stderr', 'node a.js | tee'])
      expect(parts(c), c).toEqual({ kind: 'run', changes: false })
    for (const c of ['node a.js | tee out.txt', 'node a.js | tee /dev/null out.txt', 'node a.js > /dev/null; node b.js > o.txt']) expect(parts(c).changes, c).toBe(true)
  })
  it('quiet 는 틀림없는 꼴만 뺀다', () => {
    expect(quiet("node <<'EOF'\na > b\nEOF\nls")).toBe('node </dev/null\nls')
    expect(quiet('(( a > 1 )) && [[ b < c ]]')).toBe('(( a   1 )) && [[ b   c ]]')
    for (const c of ["sh <<'EOF'\na > b\nEOF", 'node <<EOF\na > b\nEOF', '((echo x > f))', 'echo "(( a > b ))" > f', '[ a > b ]', 'x[[1]]=2 > f']) expect(quiet(c), c).toBe(c)
  })
})

describe('잇기 · 삭제 (검토 L4)', () => {
  it('|| · & 로 이은 줄과 git -c 로 가려진 삭제', () => {
    for (const c of ['echo x >> old.txt || node a.js', 'node a.js || echo x >> old.txt', 'echo x >> old.txt & node a.js', 'node a.js & echo x > new.txt', 'node a.js |& tee o.txt']) expect(parts(c), c).toEqual({ kind: 'run', changes: true })
    for (const c of ['git -c a=b clean -fd; node a.js', 'node a.js; git -c a=b checkout -- a.txt', 'git -c a=b branch -D old || node a.js']) expect(parts(c), c).toEqual({ kind: 'delete', changes: true })
    expect(parts('git -c a=b clean -fd; curl -s https://example.com')).toEqual({ kind: 'outside', changes: true })
  })
})

describe('독립 검토(2차): 확실하지 않으면 빼지 않는다', () => {
  it('H1: 따옴표 안의 글자 $(( · 인자 자리의 [[ · 구간 안의 치환은 견줌이 아니다 (돌려보내기를 그대로 읽는다)', () => {
    for (const c of [
      "node a.js '$(('>old.txt'))'", "node a.js '$(('>>old.txt'))'", "echo '$((1'>old.txt'))'; node a.js", "node a.js '$((' >old.txt'))'", "echo 'a$((b'>old.txt'c))d'; node a.js", "cat a.md '$(('>|old.txt'))' ; node a.js", "node a.js '$(('>old.txt 2>'))'",
      'node a.js [[ > old.txt ]]', 'node a.js [[ >> old.txt ]]', 'cat a.md [[ > old.txt ]] ; node a.js', 'echo hi [[ 2> old.txt ]]; node a.js', 'node a.js [[ > old.txt ]] | tail', 'echo [[ >old.txt ]] && node a.js', 'node a.js (( > old.txt ))',
      '[[ -n <(echo x > old.txt) ]]; node a.js', '[[ -n <(cp a.txt b.txt) ]]; node a.js', '[[ -n >(tee old.txt) ]]; node a.js', '[[ -n =(echo x > old.txt) ]]; node a.js', '[[ -n ${x:-$(cp a.txt b.txt)} ]]; node a.js', '[[ -n ${x:=`cp a.txt b.txt`} ]]; node a.js',
      '(( a > 1 )) > old.txt; node a.js', '[[ a > b ]] > old.txt; node a.js', 'node a.js "$((1))" > old.txt',
    ]) expect(parts(c).changes, c).toBe(true)
  })
  it('H1: 확실하지 않은 견줌은 빼지 않는다 (더 막을 뿐이다)', () => {
    for (const c of ['if [[ "$x" > "y z" ]]; then node a.js; fi', 'for ((i=3; i>0; i--)); do node a.js; done', '(( a > 1 && b > 2 )) && node a.js', '[[ a > b || c > d ]] && node a.js', '(( ${n} > 1 )) && node a.js', 'x=[[ ; node a.js > f ]]'])
      { expect(quiet(c), c).toBe(c); expect(parts(c).changes, c).toBe(true) }
    expect(quiet("node a.js '$(('>old.txt'))'")).toBe("node a.js '$(('>old.txt'))'")
    expect(quiet('node a.js [[ > old.txt ]]')).toBe('node a.js [[ > old.txt ]]')
  })
  it('M1: awk 의 문자열 속 > · 버리는 곳으로 쓰기는 편집이 아니다, 진짜 쓰기는 편집이다', () => {
    for (const c of ["awk '{print $1 \"->\" $2}' a.md", "awk '{print \">\" $1}' a", "node a.js | awk '{print $2 \" > \" $1}'", "awk 'BEGIN{print \"<a href=\\\"x\\\">\"}'", "awk '{print \"err\" > \"/dev/stderr\"}' a", "awk '{print > \"/dev/stdout\"}' a", "awk '{ print ($1 > 3) }' a", "awk '$1 > 3 { print }' a"])
      expect(parts(c).changes, c).toBe(false)
    for (const c of ["awk '{print > \"old.txt\"}' a", "awk '{print $1 >> \"old.txt\"}' a", "awk '{printf \"%s\\n\", $1 > \"old.txt\"}' a", "node a.js | awk '{print \">\" $1 > \"o.txt\"}'"]) expect(parts(c), c).toEqual({ kind: 'run', changes: true })
  })
  it('L1: tee 의 -- 뒤는 - 로 시작해도 파일이다', () => {
    for (const c of ['node a.js | tee -- -old.txt', 'node a.js | tee -a -- -x', 'node a.js | tee -- /dev/null -x']) expect(parts(c).changes, c).toBe(true)
    for (const c of ['node a.js | tee --', 'node a.js | tee -a -- /dev/null', 'node a.js | tee -']) expect(parts(c).changes, c).toBe(false)
  })
})
