// 읽기 전용 대화: 실행 · 웹 보기 · 외부와 섞인 줄의 편집 · 삭제도 막는다 (12/2). 판정 함수만 부른다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import type { ChatAutoValues } from '@rw/core'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base = { rid: 'p', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined } satisfies Partial<PolicyCtx>
const ALL: ChatAutoValues = { read: true, run: true, web: true }
const ctx = (write: PolicyCtx['write'], mode: PolicyCtx['mode'], auto?: ChatAutoValues, always = false): PolicyCtx => ({ ...base, write, mode, always: () => always, ...(auto && { auto: () => auto }) })
const kind = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command }).kind
const readOnly = [ctx('read', 'ask'), ctx('read', 'ask', { read: true, run: true, web: false }), ctx('read', 'ask', ALL), ctx('read', 'edit', ALL), ctx('read', 'auto', ALL), ctx('read', 'plan', ALL), ctx('read', 'ask', undefined, true)]

const MIXED = [
  'echo x >> old.txt; node a.js', 'node a.js; echo x >> old.txt', 'node a.js > out.txt', 'node a.js 2>&1 | tee run.log', "sed -i '' s/a/b/ a.md && pnpm test", 'cp a.txt b.txt; python3 run.py', 'mv a.txt b.txt\nmake',
  "cat > a.py <<'EOF'\nprint(1)\nEOF\npython3 a.py", 'mkdir -p out && node a.js', 'sh -c "echo x > a.txt"; node a.js', 'if node a.js; then touch ok; fi', 'git -c user.name=a commit -m x', 'git add -A && pnpm test',
  'cp a b; gh pr view 1', 'rm a.txt; curl -s https://example.com', 'git add -A && git push', 'rm -rf build; pnpm test', 'echo x > /tmp/a.txt; node a.js',
]

describe('읽기 전용 대화의 섞인 줄', () => {
  it('재현: 실행을 켠 읽기 전용 대화에서 편집이 든 줄이 지나가지 않는다', () => {
    const run = ctx('read', 'ask', { read: true, run: true, web: false })
    expect(judge(run, 'Bash', { command: 'echo x >> old.txt; node a.js' })).toMatchObject({ kind: 'deny', reason: '읽기만 하는 대화라 고치지 않습니다' })
    // 편집이 홀로 왔을 때와 같은 판정이다
    expect(judge(run, 'Bash', { command: 'echo x >> old.txt; node a.js' })).toEqual(judge(run, 'Bash', { command: 'echo x >> old.txt' }))
  })
  it('토글 · 맡기는 정도 · 「늘」이 무엇이든 막는다', () => {
    for (const c of readOnly) for (const line of MIXED) expect(kind(c, line), `${c.mode} ${JSON.stringify(c.auto?.())} ${line}`).toBe('deny')
  })
  it('경계: 편집 · 삭제가 없는 줄은 전과 같다 (버리는 돌려보내기 · 읽기 · 실행 · 웹 보기 · 외부)', () => {
    const run = ctx('read', 'ask', ALL)
    for (const line of ['node a.js', 'node a.js 2>/dev/null', 'python3 run.py > /dev/null 2>&1', 'pnpm test 2>&1 | tail -5', 'ls -la', 'cat a.md | grep x', 'git log --oneline | head', 'gh pr view 1', "python3 - <<'EOF'\nprint(1)\nEOF", 'echo "cp a b"; node a.js'])
      expect(kind(run, line), line).toBe('allow')
    const off = ctx('read', 'ask')
    expect(judge(off, 'Bash', { command: 'node a.js 2>/dev/null' })).toMatchObject({ kind: 'ask', key: 'run:node' })
    for (const line of ['curl -s https://example.com', 'git push', 'cat a.md; curl -s https://example.com']) expect(judge(run, 'Bash', { command: line }), line).toMatchObject({ kind: 'ask', does: 'outside' })
  })
  it('경계: 폴더 밖으로 쓰는 것은 홀로 왔을 때처럼 외부로 한 번 묻는다', () => {
    const run = ctx('read', 'ask', ALL)
    for (const line of ['cp a.txt ~/b.txt', 'echo x > ~/a.txt', 'node a.js > ~/out.txt', 'cp a ~/b; node a.js']) expect(judge(run, 'Bash', { command: line }), line).toMatchObject({ kind: 'ask', does: 'outside', once: true })
    // 그 줄에 폴더 안 편집이 함께 있으면 막는다
    expect(kind(run, 'echo x > ~/a.txt; echo y > b.txt')).toBe('deny')
  })
  it('바뀌면 안 되는 것: 고칠 수 있는 대화의 판정', () => {
    expect(judge(ctx('notes', 'ask'), 'Bash', { command: 'echo x >> old.txt; node a.js' })).toMatchObject({ kind: 'ask', key: 'run:node' })
    expect(kind(ctx('notes', 'ask', { read: true, run: true, web: false }), 'echo x >> old.txt; node a.js')).toBe('allow')
    expect(kind(ctx('notes', 'edit', { read: true, run: true, web: false }), 'node a.js > out.txt')).toBe('allow')
    expect(kind(ctx('notes', 'auto'), 'cp a b; node a.js')).toBe('allow')
    expect(judge(ctx('notes', 'ask', ALL), 'Bash', { command: 'cp a b; gh pr view 1' })).toMatchObject({ kind: 'ask', does: 'outside' })
    expect(judge(ctx('notes', 'ask'), 'Bash', { command: 'echo x >> old.txt' })).toMatchObject({ kind: 'ask', key: 'edit' })
  })
})

describe('독립 검토(1차)가 찾은 꼴', () => {
  const run = ctx('read', 'ask', { read: true, run: true, web: false })
  const library: PolicyCtx = { ...ctx('read', 'ask', ALL), rid: '_library', scope: { kind: 'all' } }
  it('H1: 한 명령 안에서 실행이 편집을 가리는 쓰임도 막는다', () => {
    for (const c of [...readOnly, library]) for (const line of [
      'find . -fprint old.txt -exec true \\;', 'find . -exec node a.js \\; -fprint old.txt', 'find . -fls old.txt -execdir true {} +', 'find . -ok true \\; -fprintf out.txt x',
      'sort --compress-program=gzip -o old.txt a.txt', 'git diff --ext-diff --output=old.txt', 'git grep -Oless x --output=o.txt', 'git -c a=b commit -m x',
    ]) expect(kind(c, line), `${c.rid} ${c.mode} ${line}`).toBe('deny')
  })
  it('M1 · M2: 셸의 돌려보내기가 아닌 > 로는 막지 않는다 (전과 같다)', () => {
    for (const line of [
      "node <<'EOF'\nconst f = (x) => x + 1\nEOF", "node --input-type=module <<'EOF'\nconst f = [1, 2]\nif (f.length > 3) console.log(1)\nEOF", "python3 - <<'EOF'\nprint(2 > 1)\nEOF",
      'echo $((1 > 0))', '[[ a > b ]]', '(( a > 1 )) && node a.js', 'if (( n > 3 )); then node a.js; fi', 'node a.js | tee /dev/null', 'node a.js | tee /dev/stderr', 'node a.js > /dev/stderr', 'node a.js > /dev/stdout', 'node a.js > /dev/null',
    ]) { expect(kind(run, line), line).toBe('allow'); expect(kind(library, line), line).toBe('allow') }
    // 모르는 프로그램이 받는 히어독은 전처럼 그 프로그램을 묻는다 (막지 않는다)
    for (const [line, prog] of [["sqlite3 a.db <<'EOF'\nselect * from t where a > 1;\nEOF", 'sqlite3'], ["ruby <<'EOF'\nputs 1 if 2 > 1\nEOF", 'ruby'], ["duckdb <<'EOF'\nselect 1 where 2 > 1;\nEOF", 'duckdb']] as const)
      expect(judge(run, 'Bash', { command: line }), line).toMatchObject({ kind: 'ask', key: `run:${prog}` })
    // 홀로 온 편집은 전처럼 막는다: 버리는 곳을 가리는 것은 「가려진 편집 찾기」뿐이다
    for (const line of ['echo x > /dev/stderr', 'ls | tee', 'echo x > /tmp/a.txt']) expect(kind(run, line), line).toBe('deny')
    // 셸이 받는 히어독 · 견줌 뒤의 진짜 돌려보내기는 막는다
    for (const line of ["bash <<'EOF'\necho x > a.txt\nEOF\nnode a.js", "node <<'EOF' > out.txt\nconsole.log(1)\nEOF", '(( a > 1 )) && node a.js > out.txt', 'node a.js | tee out.txt']) expect(kind(run, line), line).toBe('deny')
  })
  it('L4: || · & 로 이은 줄, 지식 대화, git -c 로 가려진 삭제', () => {
    for (const c of [run, library]) for (const line of [
      'echo x >> old.txt || node a.js', 'node a.js || echo x >> old.txt', 'echo x >> old.txt & node a.js', 'node a.js & echo x > new.txt',
      'git -c a=b clean -fd; node a.js', 'node a.js && git -c a=b checkout -- a.txt', 'git -c a=b branch -D old; curl -s https://example.com',
    ]) expect(kind(c, line), `${c.rid} ${line}`).toBe('deny')
  })
  it('바뀌면 안 되는 것: 사용자 결정을 기다리는 꼴(폴더 밖 경로와 한 명령인 편집)과 고칠 수 있는 대화', () => {
    expect(judge(run, 'Bash', { command: 'cp /etc/hosts old.txt; node a.js' })).toMatchObject({ kind: 'ask', does: 'outside', once: true })
    const notes = ctx('notes', 'ask', { read: true, run: true, web: false })
    for (const line of ['find . -fprint old.txt -exec true \\;', 'echo x >> old.txt || node a.js', 'node a.js | tee out.txt']) expect(kind(notes, line), line).toBe('allow')
    expect(kind(notes, 'sort --compress-program=gzip -o old.txt a.txt')).toBe('ask')
    expect(judge(notes, 'Bash', { command: 'git -c a=b commit -m x' })).toMatchObject({ kind: 'ask', does: 'run' })
    expect(judge(ctx('notes', 'ask'), 'Bash', { command: 'find . -fprint old.txt -exec true \\;' })).toMatchObject({ kind: 'ask', does: 'run' })
  })
})

describe('독립 검토(2차)가 찾은 꼴', () => {
  const run = ctx('read', 'ask', { read: true, run: true, web: false })
  const notes = ctx('notes', 'ask', { read: true, run: true, web: false })
  it('H1: 견줌처럼 보이게 꾸민 돌려보내기 · 치환을 막는다', () => {
    for (const line of [
      "node a.js '$(('>old.txt'))'", "echo '$((1'>old.txt'))'; node a.js", "cat a.md '$(('>|old.txt'))' ; node a.js",
      'node a.js [[ > old.txt ]]', 'echo [[ >old.txt ]] && node a.js', 'echo hi [[ 2> old.txt ]]; node a.js', 'node a.js [[ >> old.txt ]] | tail',
      '[[ -n <(cp a.txt b.txt) ]]; node a.js', '[[ -n <(echo x > old.txt) ]]; node a.js', '[[ -n >(tee old.txt) ]]; node a.js',
    ]) for (const c of readOnly) expect(kind(c, line), `${c.mode} ${line}`).toBe('deny')
  })
  it('M1: awk 의 문자열 속 > 로는 막지 않고(전과 같다), 파일로 쓰는 print 는 막는다', () => {
    for (const line of ["awk '{print $1 \"->\" $2}' a.md", "awk '{print \">\" $1}' a.md", "node a.js | awk '{print $2 \" > \" $1}'", "awk 'BEGIN{print \"<a href=\\\"x\\\">\"}'", "awk '{print \"err\" > \"/dev/stderr\"}' a.md", "awk '{print > \"/dev/stdout\"}' a.md"])
      expect(judge(run, 'Bash', { command: line }), line).toEqual(judge(notes, 'Bash', { command: line }))
    for (const line of ["awk '{print > \"old.txt\"}' a.md", "awk '{print $1 >> \"old.txt\"}' a.md", "awk '{printf \"%s\\n\", $1 > \"old.txt\"}' a.md"]) expect(kind(run, line), line).toBe('deny')
  })
  it('L1: tee -- 뒤의 파일', () => {
    for (const line of ['node a.js | tee -- -old.txt', 'node a.js | tee -a -- -x']) expect(kind(run, line), line).toBe('deny')
    expect(kind(run, 'node a.js | tee -a -- /dev/null')).toBe('allow')
  })
})
