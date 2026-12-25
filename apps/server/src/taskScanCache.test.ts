// scanTasks remembers the parsed task per file (readCache.ts fileCache): a second scan reads nothing, and every change on disk is seen
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withLang } from './i18n.js'
import { SETTLE_MS } from './readCache.js'
import { listTasks, scanTasks } from './tasks.js'
import { Workbench } from './workbench.js'

const task = (title = '점검', extra = '') => `---\ntitle: ${title}\ntask: 대조\nstate: working\n${extra}---\n## 근거\n본문\n`

describe('scanTasks의 파일 캐시', () => {
  let tmp = '', wb: Workbench
  const dir = () => path.join(tmp, 'workbench', 'tasks')
  const write = (name: string, content: string) => fs.writeFileSync(path.join(dir(), name), content)
  /** The files are older than the settle time from here on (a just-written file is never remembered) */
  const settle = () => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + SETTLE_MS + 1000)
  /** Task files a scan read from disk */
  const readsOf = (run: () => void): string[] => {
    const reads = vi.spyOn(fs, 'readFileSync')
    try { run(); return reads.mock.calls.map(([f]) => String(f)).filter((f) => f.startsWith(dir())).map((f) => path.basename(f)) } finally { reads.mockRestore() }
  }
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-scan-'))
    fs.mkdirSync(dir(), { recursive: true })
    wb = new Workbench(path.join(tmp, 'workbench'))
  })
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('두 번째 훑기는 작업 파일을 다시 읽지 않고, 결과는 캐시 없이 읽은 것과 같다', () => {
    write('2026-10-07-a.md', task('가'))
    write('2026-10-07-b.md', task('나', 'conclusion: 결론: 깨진 YAML\n'))
    write('2026-10-07-c.md', '# 머리말 없음\n')
    write('wrong-name.md', task())
    const fresh = scanTasks(wb) // just written: nothing is remembered yet
    expect(fresh.tasks.map((t) => t.id)).toEqual(['2026-10-07-c', '2026-10-07-b', '2026-10-07-a'])
    expect(fresh.diagnostics.length).toBeGreaterThanOrEqual(3)
    settle()
    expect(readsOf(() => scanTasks(wb))).toEqual(['2026-10-07-a.md', '2026-10-07-b.md', '2026-10-07-c.md'])
    let again!: ReturnType<typeof scanTasks>
    expect(readsOf(() => { again = scanTasks(wb) })).toEqual([])
    expect(again).toEqual(fresh)
  })

  it('막 쓴 파일(3초 안)은 기억하지 않고 늘 새로 읽는다', () => {
    write('2026-10-07-a.md', task('가'))
    scanTasks(wb)
    expect(readsOf(() => scanTasks(wb))).toEqual(['2026-10-07-a.md'])
    // the same size and, on a coarse clock, the same time: still the new text
    write('2026-10-07-a.md', task('나'))
    expect(scanTasks(wb).tasks[0]!.title).toBe('나')
  })

  it('파일을 고치면 새 내용이, 지우면 목록에서 빠지고, 새 파일은 보인다', () => {
    write('2026-10-07-a.md', task('가'))
    write('2026-10-07-b.md', task('나'))
    const now = settle()
    scanTasks(wb)
    expect(readsOf(() => scanTasks(wb))).toEqual([])
    // change one file (a later time, as on a real disk), delete one, add one
    const later = new Date(Date.now() - 1000)
    write('2026-10-07-a.md', task('가 고침', 'conclusion: 끝\n'))
    fs.utimesSync(path.join(dir(), '2026-10-07-a.md'), later, later)
    fs.rmSync(path.join(dir(), '2026-10-07-b.md'))
    write('2026-10-08-c.md', task('다'))
    now.mockReturnValue(Date.now() + 2 * SETTLE_MS)
    let scan!: ReturnType<typeof scanTasks>
    expect(readsOf(() => { scan = scanTasks(wb) }).sort()).toEqual(['2026-10-07-a.md', '2026-10-08-c.md'])
    expect(scan.tasks.map((t) => [t.id, t.title, t.conclusion])).toEqual([['2026-10-08-c', '다', undefined], ['2026-10-07-a', '가 고침', '끝']])
    expect(scan.tasks[1]!.mtime).toBe(fs.statSync(path.join(dir(), '2026-10-07-a.md')).mtimeMs)
    // a file that comes back under a deleted name is read again
    write('2026-10-07-b.md', task('나 다시'))
    expect(scanTasks(wb).tasks.map((t) => t.title)).toContain('나 다시')
  })

  it('부르는 쪽이 받은 작업을 고쳐도 다음 훑기의 값은 그대로다', () => {
    write('2026-10-07-a.md', task('가', 'references: [legacy/a.py]\n'))
    settle()
    const first = listTasks(wb)[0]!
    first.title = '고침'
    first.references.push('x')
    expect(listTasks(wb)[0]).toMatchObject({ title: '가', references: ['legacy/a.py'] })
  })

  it('진단 문장은 요청의 언어를 따른다 (언어마다 따로 기억)', () => {
    write('wrong-name.md', task())
    write('2026-10-07-a.md', '# 머리말 없음\n')
    settle()
    const lang = process.env.RW_LANG
    delete process.env.RW_LANG
    try {
      const ko = withLang('ko', () => scanTasks(wb)), en = withLang('en', () => scanTasks(wb))
      expect(withLang('ko', () => scanTasks(wb))).toEqual(ko)
      expect(en.diagnostics.map((d) => d.message)).not.toEqual(ko.diagnostics.map((d) => d.message))
      expect(en.diagnostics.every((d) => !/[가-힣]/.test(d.message))).toBe(true)
    } finally { process.env.RW_LANG = lang }
  })

  it('링크와 폴더는 읽지 않는다 (캐시를 거치지 않는다)', () => {
    write('2026-10-07-a.md', task('가'))
    fs.symlinkSync(path.join(dir(), '2026-10-07-a.md'), path.join(dir(), '2026-10-07-link.md'))
    fs.mkdirSync(path.join(dir(), '2026-10-07-dir.md'))
    settle()
    for (let i = 0; i < 2; i++) {
      const scan = scanTasks(wb)
      expect(scan.tasks.map((t) => t.id)).toEqual(['2026-10-07-a'])
      expect(scan.diagnostics.map((d) => [d.file, d.code])).toEqual([['workbench/tasks/2026-10-07-dir.md', 'read'], ['workbench/tasks/2026-10-07-link.md', 'read']])
    }
  })
})
