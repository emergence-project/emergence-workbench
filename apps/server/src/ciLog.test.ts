// 실패한 CI 기록 줄이기 (12/25 피드백 「app_checks · github_read run-log」: 끝부분만 남겨 실패한 시험 이름이 잘렸다)
import { describe, expect, it } from 'vitest'
import { failedFirst } from './ciLog.js'

const filler = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `ok line ${from + i} ${'.'.repeat(40)}`)

describe('failedFirst', () => {
  it('한도 안이면 그대로 둔다', () => {
    expect(failedFirst('a\nFAIL b\nc', 100)).toBe('a\nFAIL b\nc')
  })

  it('실패한 줄과 앞뒤 세 줄을 앞에, 끝부분을 뒤에 싣고 한도를 넘지 않는다', () => {
    const log = [...filler(500), ' FAIL  src/x.test.ts > adds', 'AssertionError: expected 1 to be 2', ...filler(500, 500), ' × keeps order', ...filler(800, 1000), 'Process completed with exit code 1.'].join('\n')
    const out = failedFirst(log, 6000)
    expect(out.length).toBeLessThanOrEqual(6000)
    expect(out.startsWith('Failing lines (3 found')).toBe(true)
    const head = out.slice(0, out.indexOf('End of the log:'))
    for (const l of [' FAIL  src/x.test.ts > adds', 'AssertionError: expected 1 to be 2', ' × keeps order', 'ok line 497', 'ok line 502']) expect(head, l).toContain(l)
    expect(head).not.toContain('ok line 300 ')
    // 떨어진 두 묶음 사이는 … 로 나눈다
    expect(head).toMatch(/ok line 502[^\n]*\n…\n/)
    expect(out.endsWith('Process completed with exit code 1.')).toBe(true)
  })

  it('TypeError · ✗ · ##[error]도 실패한 줄로 보고, "0 errors"는 아니다', () => {
    const log = [...filler(300), 'TypeError: x is undefined', ...filler(300, 300), '✗ pnpm type-check', ...filler(300, 600), '##[error]Process completed', ...filler(300, 900), 'found 0 errors'].join('\n')
    const out = failedFirst(log, 5000)
    const head = out.slice(0, out.indexOf('End of the log:'))
    expect(head).toContain('Failing lines (3 found')
    for (const l of ['TypeError: x is undefined', '✗ pnpm type-check', '##[error]Process completed']) expect(head).toContain(l)
  })

  it('node --test의 not ok 줄(실패한 시험의 이름)을 싣고, 통과한 ok 줄은 세지 않는다', () => {
    const passed = (n: number, from: number) => Array.from({ length: n }, (_, i) => `ok ${from + i} - passes ${from + i}\n  ---\n  duration_ms: 1.2\n  ...`)
    const log = [...passed(3, 1), 'not ok 4 - keeps the folder', '  ---', '  duration_ms: 3.1', "  location: 'x.test.mjs:9:1'", ...passed(400, 5), '# fail 1'].join('\n')
    const out = failedFirst(log, 4000)
    expect(out).toContain('Failing lines (1 found')
    expect(out).toContain('not ok 4 - keeps the folder')
  })

  it('실패한 줄이 없으면 전처럼 끝부분만, 실패한 줄이 너무 많으면 자리의 2/3에서 자르고 끝을 붙인다', () => {
    const plain = filler(1000).join('\n')
    expect(failedFirst(plain, 3000)).toBe(plain.slice(-3000))
    const many = Array.from({ length: 2000 }, (_, i) => `FAIL test ${i}`).concat(['END']).join('\n')
    const out = failedFirst(many, 3000)
    expect(out.length).toBeLessThanOrEqual(3000)
    expect(out).toContain('more failing lines cut')
    expect(out.endsWith('END')).toBe(true)
  })
})
