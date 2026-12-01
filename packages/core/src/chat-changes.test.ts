// 줄의 판정(가장 무거운 하나)에 가려지는 편집 · 삭제 조각 찾기 (12/2). 글만 읽는다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto.js'
import { commandParts } from './chat-changes.js'

const o = { cwd: '/w/p', home: '/home/u', inside: (abs: string) => abs === '/w/p' || abs.startsWith('/w/p/'), slashes: true }
const parts = (c: string) => commandParts(c, o)

describe('commandParts: 섞인 줄의 편집 · 삭제', () => {
  it('실행 · 웹 보기 · 외부로 판정되는 줄에서도 편집 · 삭제 조각을 알린다', () => {
    for (const [c, kind] of [
      ['echo x >> old.txt; node a.js', 'run'], ['node a.js; echo x > new.txt', 'run'], ['node a.js > out.txt', 'run'], ['node a.js | tee out.txt', 'run'], ['pnpm test &> test.log', 'run'],
      ["sed -i '' s/a/b/ a.md && pnpm test", 'run'], ['cp a b\npython3 run.py', 'run'], ['mkdir -p out && node a.js', 'run'], ["cat > a.py <<'EOF'\nprint(1)\nEOF\npython3 a.py", 'run'],
      ['sh -c "cp a b"', 'run'], ['if node a.js; then touch ok; fi', 'run'], ['( mv a b ); make', 'run'], ['for f in a b; do cp $f $f.bak; done; make', 'run'], ['echo "$(cp a b)"; make', 'run'],
      ['find . -name "*.md" -exec cp {} {}.bak \;', 'run'], ['git -c user.name=a commit -m x', 'run'], ['A=1 cp a b', 'run'],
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
