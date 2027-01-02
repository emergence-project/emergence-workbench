// 실패한 CI 기록 줄이기 (12/25 피드백 「app_checks · github_read run-log」: 끝부분만 남겨 실패한 시험 이름이 잘렸다)
import { describe, expect, it } from 'vitest'
import { failedFirst } from './ciLog.js'

const filler = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `ok line ${from + i} ${'.'.repeat(40)}`)

describe('failedFirst', () => {
  it('한도 안이면 그대로 둔다', () => {
    expect(failedFirst('a\nFAIL b\nc', 100)).toBe('a\nFAIL b\nc')
  })

  it('실패한 줄과 앞뒤 세 줄을 앞에, 끝부분을 뒤에 싣고 한도를 넘지 않는다', () => {
    const log = [...filler(500), 'Test FAILED: adds', 'AssertionError: expected 1 to be 2', ...filler(500, 500), 'TypeError: keeps order', ...filler(800, 1000), 'Process completed with exit code 1.'].join('\n')
    const out = failedFirst(log, 6000)
    expect(out.length).toBeLessThanOrEqual(6000)
    expect(out.startsWith('Failing lines (3 found')).toBe(true)
    const head = out.slice(0, out.indexOf('End of the log:'))
    for (const l of ['Test FAILED: adds', 'AssertionError: expected 1 to be 2', 'TypeError: keeps order', 'ok line 497', 'ok line 502']) expect(head, l).toContain(l)
    expect(head).not.toContain('ok line 300 ')
    // 떨어진 두 묶음 사이는 … 로 나눈다
    expect(head).toMatch(/ok line 502[^\n]*\n…\n/)
    expect(out.endsWith('Process completed with exit code 1.')).toBe(true)
  })

  it('TypeError · 줄 안의 ✗ · ##[error]도 실패한 줄로 보고, "0 errors"는 아니다', () => {
    const log = [...filler(300), 'TypeError: x is undefined', ...filler(300, 300), 'step ✗ pnpm type-check',...filler(300, 600), '##[error]Process completed', ...filler(300, 900), 'found 0 errors'].join('\n')
    const out = failedFirst(log, 5000)
    const head = out.slice(0, out.indexOf('End of the log:'))
    expect(head).toContain('Failing lines (3 found')
    for (const l of ['TypeError: x is undefined', '✗ pnpm type-check', '##[error]Process completed']) expect(head).toContain(l)
  })

  it('node --test의 not ok 줄(실패한 시험의 이름)을 싣고, 통과한 ok 줄은 세지 않는다', () => {
    const passed = (n: number, from: number) => Array.from({ length: n }, (_, i) => `ok ${from + i} - passes ${from + i}\n  ---\n  duration_ms: 1.2\n  ...`)
    const log = [...passed(3, 1), 'not ok 4 - keeps the folder', '  ---', '  duration_ms: 3.1', "  location: 'x.test.mjs:9:1'", ...passed(400, 5), '# fail 1'].join('\n')
    const out = failedFirst(log, 4000)
    expect(out.startsWith('Failures (1):\nnot ok 4 - keeps the folder\n')).toBe(true)
    expect(out).toContain("location: 'x.test.mjs:9:1'")
  })

  it('실패한 줄이 없으면 전처럼 끝부분만, 실패한 줄이 너무 많으면 자리의 2/3에서 자르고 끝을 붙인다', () => {
    const plain = filler(1000).join('\n')
    expect(failedFirst(plain, 3000)).toBe(plain.slice(-3000))
    const many = Array.from({ length: 2000 }, (_, i) => `TypeError ${i}`).concat(['END']).join('\n')
    const out = failedFirst(many, 3000)
    expect(out.length).toBeLessThanOrEqual(3000)
    expect(out).toContain('more failing lines cut')
    expect(out.endsWith('END')).toBe(true)
  })
})

// 12/28 피드백 「app_checks」: 통과한 시험의 stderr가 자리를 채워 실패한 시험이 하나만 보였다
describe('failedFirst: 이름이 있는 실패', () => {
  const at = (l: string, step = 'check\tRun pnpm test') => `${step}\t2026-12-27T03:56:47.6807446Z ${l}`
  const server = (l: string) => at(`apps/server test: ${l}`)
  const web = (l: string) => at(`apps/web test: ${l}`)
  /** 통과한 시험이 일부러 낸 오류 */
  const noise = (n: number) => Array.from({ length: n }, (_, i) => [
    server('(node:1) [FSTDEP022] FastifyWarning: deprecated'), server(`stderr | src/n${i}.test.ts > passes`),
    server(`[POST /api/x] Error: 보내지 못함 ${i}`), server('    at send (/home/runner/a.ts:1:1)'), server(`   ✓ passes ${i} 3ms`)]).flat()
  const head = (out: string) => out.slice(0, out.indexOf('End of the log:'))

  it('실패한 시험의 이름을 모두 맨 앞에, 실패마다 오류를 다음에 싣고 통과한 시험의 stderr는 싣지 않는다', () => {
    const log = [...noise(200), server('     × same bytes 19ms'), ...noise(200), server('     × no cycles 5ms'), ...noise(200),
      server('⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯'), server(''),
      server(' FAIL  src/guide.test.ts > guide > same bytes'), web('   ✓ other package 1ms'), server('AssertionError: expected a to be b'), server(''), server(' ❯ src/guide.test.ts:12:3'), server('⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯'), server(''),
      server(' FAIL  src/cycles.test.ts > no cycles'), server('AssertionError: expected [ x ] to equal []'), server('⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯'),
      ...Array.from({ length: 300 }, (_, i) => at(`  - apps/web/src/F${i}.tsx 타입 단언 2 → 1`)), at('실패: 패키지 테스트')].join('\n')
    const out = failedFirst(log)
    expect(out.length).toBeLessThanOrEqual(12_000)
    expect(out.startsWith('Failures (2):\napps/server: FAIL src/guide.test.ts > guide > same bytes\napps/server: FAIL src/cycles.test.ts > no cycles\n\nErrors:\n')).toBe(true)
    for (const l of ['AssertionError: expected a to be b', '❯ src/guide.test.ts:12:3', 'AssertionError: expected [ x ] to equal []']) expect(head(out), l).toContain(l)
    for (const l of ['보내지 못함', 'FastifyWarning', 'other package']) expect(head(out), l).not.toContain(l)
    expect(out.endsWith('실패: 패키지 테스트')).toBe(true)
    // 끝부분은 자리의 1/6까지
    expect(out.length - head(out).length).toBeLessThan(2_100)
  })

  it('코드 조각 뒤에 적힌 원래 오류(Caused by)도 싣고, 다음 실패의 것은 섞지 않는다', () => {
    const code = Array.from({ length: 12 }, (_, i) => server(`     ${i}| code`))
    const out = failedFirst([...noise(300), server(' FAIL  src/a.test.ts > a'), server('Error: 찍지 못함'), ...code, server(''), server('Caused by: Error: timeout after 20s'), server('⎯⎯⎯⎯[1/2]⎯'),
      server(' FAIL  src/b.test.ts > b'), server('Error: 다른 것'), server('⎯⎯⎯⎯[2/2]⎯'), ...noise(50)].join('\n'))
    expect(head(out)).toContain('  Caused by: Error: timeout after 20s\napps/server: FAIL src/b.test.ts > b\n  Error: 다른 것')
    expect(head(out)).not.toContain('11| code')
  })

  it('색 글자가 든 줄도 알아보고, 끝의 요약이 없으면 × 줄의 이름을 싣는다', () => {
    const out = failedFirst([...noise(200), server('     \u001b[31m×\u001b[39m first\u001b[32m 4ms\u001b[39m'), ...noise(100), server('   × second 1.5s'), ...noise(100)].join('\n'))
    expect(out.startsWith('Failures (2):\napps/server: × first\napps/server: × second\n')).toBe(true)
  })

  it('오류를 함께 쓰는 실패는 이름을 모두 싣고, 묶음 안의 이름이 >로 이어진 ×도 두 번 세지 않는다', () => {
    const out = failedFirst([...noise(300), server('   × grp > a 1ms'), server(' FAIL  src/s.test.ts > grp > a'), server(' FAIL  src/s.test.ts > grp > b'), server('TypeError: boom'), ...noise(50)].join('\n'))
    expect(out.startsWith('Failures (2):\n')).toBe(true)
    expect(head(out)).toContain('FAIL src/s.test.ts > grp > b\n  TypeError: boom')
  })

  it('다 싣지 못하면 보이지 않은 실패의 수를 적고 한도를 넘지 않는다', () => {
    const many = (n: number) => failedFirst(Array.from({ length: n }, (_, i) => [server(` FAIL  src/f${i}.test.ts > case ${i}`), server(`AssertionError: ${'x'.repeat(300)}`), server('⎯⎯⎯⎯')]).flat().join('\n'))
    const errorsCut = many(60)
    expect(errorsCut.length).toBeLessThanOrEqual(12_000)
    expect(errorsCut).toContain('FAIL src/f59.test.ts > case 59\n')
    const shown = head(errorsCut).split('Errors:\n')[1]!.match(/FAIL /g)!.length
    expect(shown).toBeGreaterThan(0)
    expect(errorsCut).toContain(`(errors of ${60 - shown} more failures not shown)`)
    const namesCut = many(1000)
    expect(namesCut.length).toBeLessThanOrEqual(12_000)
    expect(namesCut).toContain(`(${1000 - head(namesCut).match(/FAIL /g)!.length} more failures not shown)`)
  })

  it('이름 없이 떨어진 다른 단계(형식 검사 등)의 실패한 줄도 싣는다', () => {
    const out = failedFirst([at('src/a.ts(1,2): error TS2345: bad', 'types\tRun type-check'), at('##[error]Process completed with exit code 2.', 'types\tRun type-check'), ...noise(300), server(' FAIL  src/a.test.ts > a'), ...noise(50)].join('\n'))
    expect(out.startsWith('Failures (1):\n')).toBe(true)
    expect(head(out)).toContain('error TS2345: bad')
  })
})
