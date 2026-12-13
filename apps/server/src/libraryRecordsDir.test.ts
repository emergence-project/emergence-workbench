import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readComments } from './commentsRead.js'
import { LIBRARY_RECORDS_DIR, libraryRecordsRoot, moveLibraryRecordsDir } from './libraryRecordsDir.js'

// 명세 86 PR 1: 지식 라이브러리의 기록 폴더를 workbench/에서 점 폴더 .workbench/로 (옵시디언 목록에 보이지 않게)
const card = (id: string, text: string) => `## ${id} · 메모 · 전체\n- 상태: 열림\n\n${text}\n`
const file = (id: string, ...cards: string[]) => `# 기록 · 개념노트 ${id}\n<!-- rw-source: concepts/${id}.md -->\n\n${cards.join('\n')}`

describe('라이브러리 기록 폴더 옮기기', () => {
  let lib: string
  const old = (rel: string) => path.join(lib, 'workbench', rel)
  const now = (rel: string) => path.join(lib, LIBRARY_RECORDS_DIR, rel)
  const put = (p: string, text: string) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text) }
  beforeEach(() => { lib = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-records-')) })
  afterEach(() => { fs.rmSync(lib, { recursive: true, force: true }); vi.restoreAllMocks() })

  it('기록 폴더는 <라이브러리>/.workbench', () => {
    expect(libraryRecordsRoot(lib)).toBe(path.join(lib, '.workbench'))
  })

  it('옛 폴더가 없으면 아무것도 하지 않는다', () => {
    expect(moveLibraryRecordsDir(lib)).toEqual({ moved: [], merged: [], kept: [] })
    expect(moveLibraryRecordsDir(null)).toEqual({ moved: [], merged: [], kept: [] })
    expect(fs.existsSync(now(''))).toBe(false)
  })

  it('기록 · 일지 · 휴지통을 같은 자리로 옮기고 옛 폴더를 지운다', () => {
    put(old('comments/concept-a.md'), file('a', card('c-20261201-1000', '하나')))
    put(old('log/2026-12.md'), '# 일지\n')
    put(old('.trash/concept-memos/a.memo.md'), '옛 메모\n')
    const r = moveLibraryRecordsDir(lib)
    expect(r.moved.sort()).toEqual([path.join('.trash', 'concept-memos', 'a.memo.md'), path.join('comments', 'concept-a.md'), path.join('log', '2026-12.md')])
    expect(readComments(libraryRecordsRoot(lib), 'concept-a').comments.map((c) => c.id)).toEqual(['c-20261201-1000'])
    expect(fs.readFileSync(now('.trash/concept-memos/a.memo.md'), 'utf8')).toBe('옛 메모\n')
    expect(fs.existsSync(path.join(lib, 'workbench'))).toBe(false)
  })

  it('같은 글이 양쪽에 있으면 옛 것만 지운다', () => {
    const text = file('a', card('c-20261201-1000', '하나'))
    put(old('comments/concept-a.md'), text)
    put(now('comments/concept-a.md'), text)
    expect(moveLibraryRecordsDir(lib).moved).toEqual([path.join('comments', 'concept-a.md')])
    expect(fs.readFileSync(now('comments/concept-a.md'), 'utf8')).toBe(text)
    expect(fs.existsSync(path.join(lib, 'workbench'))).toBe(false)
  })

  it('다른 컴퓨터의 옛 앱이 옛 자리에 카드를 더하면 새 자리에 없는 카드만 덧붙인다 (같은 id는 새 자리의 것을 둔다)', () => {
    put(now('comments/concept-a.md'), file('a', card('c-20261201-1000', '하나 (새 자리에서 고침)'), card('c-20261202-1000', '새 자리에서 더함')))
    put(old('comments/concept-a.md'), file('a', card('c-20261201-1000', '하나'), card('c-20261203-1000', '옛 앱에서 더함')))
    const r = moveLibraryRecordsDir(lib)
    expect(r.merged).toEqual([path.join('comments', 'concept-a.md')])
    const cards = readComments(libraryRecordsRoot(lib), 'concept-a').comments
    expect(cards.map((c) => c.id)).toEqual(['c-20261201-1000', 'c-20261202-1000', 'c-20261203-1000'])
    expect(cards[0]!.body).toContain('새 자리에서 고침')
    expect(cards[2]!.body).toContain('옛 앱에서 더함')
    expect(fs.existsSync(old('comments/concept-a.md'))).toBe(false)
    // 다시 돌려도 바뀌지 않는다
    const after = fs.readFileSync(now('comments/concept-a.md'), 'utf8')
    expect(moveLibraryRecordsDir(lib)).toEqual({ moved: [], merged: [], kept: [] })
    expect(fs.readFileSync(now('comments/concept-a.md'), 'utf8')).toBe(after)
  })

  it('기록 파일이 아닌 다른 파일이 서로 다르면 옛 자리에 두고 알린다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    put(old('log/2026-12.md'), '옛\n')
    put(now('log/2026-12.md'), '새\n')
    expect(moveLibraryRecordsDir(lib).kept).toEqual([path.join('log', '2026-12.md')])
    expect(fs.readFileSync(old('log/2026-12.md'), 'utf8')).toBe('옛\n')
    expect(fs.readFileSync(now('log/2026-12.md'), 'utf8')).toBe('새\n')
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('옛 자리가 폴더가 아니면 건드리지 않는다', () => {
    fs.writeFileSync(path.join(lib, 'workbench'), 'note')
    expect(moveLibraryRecordsDir(lib)).toEqual({ moved: [], merged: [], kept: [] })
    expect(fs.readFileSync(path.join(lib, 'workbench'), 'utf8')).toBe('note')
  })
})
