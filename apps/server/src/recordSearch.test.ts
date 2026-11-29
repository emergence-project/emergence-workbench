// 전역 검색의 기록 찾기 (11/29 사용자 결정 「기록이 많아져도」): 글 · 인용 · 답, 보관은 「보관 포함」일 때만
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import type { RecordSearch } from '@rw/core/contract/search'
import { buildApp } from './app.js'
import { archiveRecords } from './recordArchive.js'
import { searchRecords } from './recordSearch.js'
import { ARCHIVE_CACHE_MAX, forgetRecordsOutside, recordCacheSize } from './commentsRead.js'
import { fileCache } from './readCache.js'
import { app, R, repo, useSampleApp } from './testkit.js'

const find = async (a: { inject: typeof app.inject }, q: string, archived = false): Promise<RecordSearch> => {
  const res = await a.inject({ method: 'GET', url: `/api/search/records?q=${encodeURIComponent(q)}${archived ? '&archived=1' : ''}` })
  expect(res.statusCode).toBe(200)
  return res.json()
}

describe('프로젝트 기록 찾기', () => {
  useSampleApp()

  it('글 · 인용 · 답에서 찾고, 종류 · 프로젝트 · 대상 · 상태를 함께 낸다', async () => {
    const add = (target: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `${R}/comments/${target}`, payload: { title: '노트 Kempe 사슬', ...payload } })
    expect((await add('project', { kind: '할 일', title: '프로젝트', text: '방전 규칙의 예외를 정리하기' })).statusCode).toBe(200)
    expect((await add('note-kempe-chains', { kind: '메모', source: 'workbench/notes/kempe-chains/main.tex', text: '여기 다시 볼 것', quote: 'Kempe chain swap' })).statusCode).toBe(200)
    const body = await find(app, '방전 예외')
    expect(body.items).toHaveLength(1)
    expect(body.items[0]).toMatchObject({ rid: 'sample-research', project: '예제 연구 — 5색 정리 재유도', target: 'project', kind: '할 일', state: '대기', field: 'body', text: '방전 규칙의 예외를 정리하기' })
    expect(body.items[0]!.archived).toBeUndefined()
    // 인용으로 찾으면 인용 한 줄을 보인다 (대소문자를 가리지 않는다)
    const quoted = await find(app, 'kempe CHAIN swap')
    expect(quoted.items[0]).toMatchObject({ target: 'note-kempe-chains', kind: '메모', field: 'quote', text: 'Kempe chain swap', source: 'workbench/notes/kempe-chains/main.tex' })
    // 답으로 찾기: 파일에 답을 덧붙이면 바로 찾는다 (색인을 따로 다시 만들지 않는다)
    const file = path.join(repo, 'workbench/comments/project.md')
    fs.appendFileSync(file, '\n### 답 · claude · 2026-11-29 10:00\n\n교차 수를 세는 보조정리로 됩니다\n\n- 상태: 답함\n')
    const answered = await find(app, '교차 수')
    expect(answered.items[0]).toMatchObject({ target: 'project', field: 'answer', text: '교차 수를 세는 보조정리로 됩니다' })
    // 아무것도 맞지 않으면 빈 목록, 빈 말은 찾지 않는다
    expect((await find(app, 'zzzz-없는-말')).items).toEqual([])
    expect((await find(app, '  ')).total).toBe(0)
    // 같은 이름을 두 번 보내도 500이 아니다 (배열은 받지 않는다)
    const twice = await app.inject({ method: 'GET', url: '/api/search/records?q=a&q=b&limit=1&limit=2' })
    expect(twice.statusCode).toBe(200)
    expect(twice.json().total).toBe(0)
  })

  it('보관한 기록은 처음에는 세기만 하고, 「보관 포함」이면 보관이라고 적어 낸다', async () => {
    const add = await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '할 일', title: '프로젝트', text: '오래된 정리 거리' } })
    const { entry, hash } = add.json() as { entry: { id: string }; hash: string }
    expect((await app.inject({ method: 'PATCH', url: `${R}/comments/project/${entry.id}`, payload: { state: '끝냄', baseHash: hash } })).statusCode).toBe(200)
    // 지금으로부터 1년 뒤로 정리하면 방금 끝낸 기록도 90일이 지난 것이 된다
    const moved = archiveRecords(path.join(repo, 'workbench'), Date.now() + 365 * 24 * 3600_000)
    expect(moved.flatMap((m) => m.ids)).toContain(entry.id)
    const plain = await find(app, '오래된 정리')
    expect(plain.items).toEqual([])
    expect(plain.archived).toBe(1)
    const all = await find(app, '오래된 정리', true)
    expect(all.items).toHaveLength(1)
    expect(all.items[0]).toMatchObject({ id: entry.id, target: 'project', archived: true, state: '끝냄' })
    expect(all.archived).toBe(0)
  })

  it('보관하지 않은 기록이 앞에, 글에 통째로 맞는 것이 앞에, 그다음 최근 것', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-record-search-'))
    try {
      const comments = path.join(tmp, 'workbench', 'comments')
      fs.mkdirSync(path.join(comments, 'archive'), { recursive: true })
      const rec = (id: string, body: string, answer?: string) => `## ${id} · 메모 · 전체\n\n${body}\n${answer ? `\n### 답 · claude · 2026-11-01 10:00\n\n${answer}\n` : ''}\n`
      fs.writeFileSync(path.join(comments, 'project.md'), `# 코멘트 · 프로젝트\n\n${rec('c-20261101-0900', '색칠 바꾸기 사슬')}${rec('c-20261102-0900', '사슬 색칠')}${rec('c-20261103-0900', '다른 글', '사슬로 색칠')}`)
      fs.writeFileSync(path.join(comments, 'archive', 'project.md'), `# 코멘트 · 프로젝트\n\n${rec('c-20261201-0900', '사슬 색칠 보관')}`)
      const r = searchRecords([{ rid: 'x', project: 'X', root: path.join(tmp, 'workbench') }], '사슬 색칠', { archived: true })
      expect(r.items.map((h) => h.id)).toEqual(['c-20261102-0900', 'c-20261101-0900', 'c-20261103-0900', 'c-20261201-0900'])
      expect(searchRecords([{ rid: 'x', root: path.join(tmp, 'workbench') }], '사슬', { limit: 2 })).toMatchObject({ total: 3, archived: 1 })
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  })
})

describe('보관 몫 · 기억의 크기', () => {
  const rec = (id: string, body: string) => `## ${id} · 메모 · 전체\n\n${body}\n\n`
  const make = () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-record-search-room-'))
    const comments = path.join(tmp, 'workbench', 'comments')
    fs.mkdirSync(path.join(comments, 'archive'), { recursive: true })
    return { tmp, root: path.join(tmp, 'workbench'), comments }
  }

  it('살아 있는 기록이 10개여도 「보관 포함」이면 보관한 기록이 보이고, 전체 수를 낸다', () => {
    const { tmp, root, comments } = make()
    try {
      fs.writeFileSync(path.join(comments, 'project.md'), `# 코멘트 · 프로젝트\n\n${Array.from({ length: 10 }, (_, i) => rec(`c-20261110-09${String(i).padStart(2, '0')}`, `사슬 메모 ${i}`)).join('')}`)
      fs.writeFileSync(path.join(comments, 'archive', 'project.md'), `# 코멘트 · 프로젝트\n\n${rec('c-20260101-0900', '사슬 보관 메모')}`)
      const places = [{ rid: 'x', root }]
      const off = searchRecords(places, '사슬', { limit: 6 })
      expect(off).toMatchObject({ total: 10, archived: 1 })
      expect(off.items).toHaveLength(6)
      expect(off.items.some((h) => h.archived)).toBe(false)
      const on = searchRecords(places, '사슬', { limit: 6, archived: true })
      expect(on.total).toBe(11)
      expect(on.items).toHaveLength(6)
      expect(on.items.filter((h) => h.archived).map((h) => h.id)).toEqual(['c-20260101-0900'])
      // 살아 있는 것이 먼저, 보관이 뒤
      expect(on.items.at(-1)!.archived).toBe(true)
      // 보관에서만 맞으면 자리를 모두 쓴다
      expect(searchRecords(places, '보관', { limit: 6, archived: true }).items.map((h) => h.id)).toEqual(['c-20260101-0900'])
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  })

  it('보관 파일이 많아도 같은 검색을 다시 하면 파일을 다시 읽지 않고, 등록하지 않은 곳의 기억은 버린다', () => {
    const { tmp, root, comments } = make()
    const realNow = Date.now
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 60_000)
    try {
      forgetRecordsOutside([])
      for (let i = 0; i < 600; i++) fs.writeFileSync(path.join(comments, 'archive', `note-n${i}.md`), `# 코멘트 · 노트 ${i}\n\n${rec('c-20260101-0900', `보관 ${i}`)}`)
      fs.writeFileSync(path.join(comments, 'project.md'), `# 코멘트 · 프로젝트\n\n${rec('c-20261110-0900', '살아 있음')}`)
      const places = [{ rid: 'x', root }]
      // 「보관 포함」을 끈 채로도 보관에서 맞은 수를 세느라 보관 파일을 모두 읽는다
      expect(searchRecords(places, '보관').archived).toBe(600)
      const read = vi.spyOn(fs, 'readFileSync')
      expect(searchRecords(places, '보관').archived).toBe(600)
      expect(searchRecords(places, '보관', { archived: true, limit: 50 }).total).toBe(600)
      expect(read).not.toHaveBeenCalled()
      expect(recordCacheSize()).toMatchObject({ archive: 600, files: 1 })
      expect(ARCHIVE_CACHE_MAX).toBeGreaterThanOrEqual(600)
      forgetRecordsOutside([])
      expect(recordCacheSize()).toEqual({ files: 0, archive: 0, anchors: 0 })
    } finally { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) }
  })

  it('기억의 상한을 넘으면 가장 오래 안 쓴 파일부터 잊는다', () => {
    const { tmp, comments } = make()
    const realNow = Date.now
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 60_000)
    try {
      const files = ['a', 'b', 'c'].map((n) => { const f = path.join(comments, `${n}.md`); fs.writeFileSync(f, n); return f })
      const parse = vi.fn((text: string) => text)
      const cache = fileCache(parse, { settle: true, max: 2 })
      cache(files[0]!); cache(files[1]!); cache(files[0]!) // a를 다시 써서 b가 가장 오래 안 쓴 것
      cache(files[2]!) // b를 잊는다
      expect(cache.size()).toBe(2)
      parse.mockClear()
      cache(files[0]!); cache(files[2]!)
      expect(parse).not.toHaveBeenCalled()
      cache(files[1]!)
      expect(parse).toHaveBeenCalledTimes(1)
    } finally { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) }
  })

})

describe('지식 라이브러리 기록 찾기', () => {
  let tmp: string
  let lib: string
  let libApp: ReturnType<typeof buildApp>
  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-record-search-lib-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'planar-graph.md'), '---\ntitle: Planar graph\n---\n\n## Definition\n\nA graph is planar when it can be drawn without crossings.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    libApp = buildApp({ configDir: path.join(tmp, 'config') })
  })
  afterAll(async () => {
    await libApp.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('개념노트 기록도 찾고, 프로젝트 이름 없이 _library로 낸다', async () => {
    const add = await libApp.inject({ method: 'POST', url: `/api/researches/${LIBRARY_RID}/comments/concept-planar-graph`, payload: { kind: '질문', title: '개념노트 Planar graph', source: 'concepts/planar-graph.md', text: 'Kuratowski 정리를 더할까?', quote: 'without crossings' } })
    expect(add.statusCode).toBe(200)
    const r = await find(libApp, 'kuratowski')
    expect(r.items).toHaveLength(1)
    expect(r.items[0]).toMatchObject({ rid: LIBRARY_RID, target: 'concept-planar-graph', kind: '질문', state: '대기', place: '개념노트 Planar graph' })
    expect(r.items[0]!.project).toBeUndefined()
  })
})
