import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto'
import { ownCleanupRemoved } from './chat-cleanup'

// 작업 폴더 /w/wt 와 그 안에 이미 있는 파일
const have = new Set(['/w/wt', '/w/wt/packages', '/w/wt/packages/core', '/w/wt/packages/core/src', '/w/wt/packages/core/src/memo.ts', '/w/wt/old.txt'])
const o = { cwd: '/w/wt', inside: (p: string) => p === '/w/wt' || p.startsWith('/w/wt/'), home: '/Users/u', exists: (p: string) => have.has(p) }
const noExists = { cwd: o.cwd, inside: o.inside, home: o.home }

const body = "import { parseMemo } from './memo'\nimport { test } from 'vitest'\ntest('x', () => { console.log(parseMemo('| a | b |')) })\n"
const make = (tail: string, file = 'src/zz-tmp.test.ts') => `cd /w/wt/packages/core; cat > ${file} <<'EOF'\n${body}EOF${tail}`

describe('같은 줄이 새로 만든 파일을 치우는 rm (12/1 피드백 「허락 카드」)', () => {
  it('새 테스트 파일을 쓰기만 하면 편집이다 (피드백의 입력 그대로)', () => {
    expect(commandKind(make(''), o)).toBe('edit')
  })
  it('쓰고 돌리고 치우면 지우기가 아니라 실행이다', () => {
    expect(commandKind(make('\nnpx vitest run src/zz-tmp.test.ts; rm src/zz-tmp.test.ts'), o)).toBe('run')
    expect(commandKind(make('\nnpx vitest run src/zz-tmp.test.ts 2>&1 | tail -20; rm -f src/zz-tmp.test.ts'), o)).toBe('run')
    expect(commandKind(make('\nnpx vitest run src/zz-tmp.test.ts && rm -fv ./src/../src/zz-tmp.test.ts'), o)).toBe('run')
  })
  it('실제 파일을 모르는 판정(화면 등)은 전처럼 지우기다', () => {
    expect(commandKind(make('\nrm src/zz-tmp.test.ts'), noExists)).toBe('delete')
  })
  it('이미 있던 파일을 덮어쓰고 지우면 지우기다', () => {
    expect(commandKind(make('\nrm src/memo.ts', 'src/memo.ts'), o)).toBe('delete')
  })
  it('만든 것과 다른 파일도 지우면 지우기다', () => {
    expect(commandKind(make('\nrm src/zz-tmp.test.ts src/memo.ts'), o)).toBe('delete')
    expect(commandKind(make('\nrm src/memo.ts'), o)).toBe('delete')
    expect(commandKind(make('\nrm -rf src'), o)).toBe('delete')
  })
  it('만들기 전에 지우거나 다른 길로 지우면 지우기다', () => {
    expect(commandKind(`rm /w/wt/new.txt; echo x > /w/wt/new.txt`, o)).toBe('delete')
    expect(commandKind(make('\nfind src -name zz-tmp.test.ts -delete'), o)).toBe('delete')
    expect(commandKind(make('\nxargs rm <<< src/zz-tmp.test.ts'), o)).toBe('delete')
  })
  it('만든 자리에 다른 파일을 옮겨 오면 지우기다', () => {
    expect(commandKind(make('\nmv src/memo.ts src/zz-tmp.test.ts; rm src/zz-tmp.test.ts'), o)).toBe('delete')
    expect(commandKind(make('\nln -sf /w/wt/old.txt src/zz-tmp.test.ts; rm src/zz-tmp.test.ts'), o)).toBe('delete')
    expect(commandKind(make('\ngit checkout HEAD -- src/zz-tmp.test.ts; rm src/zz-tmp.test.ts'), o)).toBe('delete')
  })
  it('자리를 바꾸면(상대 경로 cd · 괄호 · 변수 · 무늬) 따라가지 않고 지우기다', () => {
    expect(commandKind(`echo x > a.txt; cd packages; rm a.txt`, o)).toBe('delete')
    expect(commandKind(`echo x > /w/wt/a.txt; (cd /w/wt/packages; rm /w/wt/a.txt)`, o)).toBe('delete')
    expect(commandKind(`f=a.txt; echo x > $f; rm $f`, o)).toBe('delete')
    expect(commandKind(`echo x > a.txt; rm a.*`, o)).toBe('delete')
    expect(commandKind(`echo x > ~/a.txt; rm ~/a.txt`, o)).toBe('outside')
  })
  it('절대 경로 cd 를 따라 경로를 푼다', () => {
    expect(commandKind(`echo x > a.txt; cd /w/wt/packages/core; rm a.txt`, o)).toBe('delete')
    expect(commandKind(`cd /w/wt/packages/core; echo x > a.txt; cd /w/wt; rm packages/core/a.txt`, o)).toBe('edit')
  })
  it('뺀 rm 말고 나머지는 그대로 판정한다', () => {
    expect(commandKind(make('\nrm src/zz-tmp.test.ts; curl https://example.com'), o)).toBe('outside')
    expect(commandKind(`echo x > /etc/a.txt; rm /etc/a.txt`, o)).toBe('outside')
    expect(ownCleanupRemoved(make('\nrm src/zz-tmp.test.ts > /w/wt/log'), o)).toBeNull()
  })
})
