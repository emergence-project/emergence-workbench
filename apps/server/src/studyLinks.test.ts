// 노트와 작업물로 공부하기 (명세 175 PR 3): 읽을 것에 더한 노트의 주소와 이름이 노트를 따라간다 · 「모음」
import fs from 'node:fs'
import path from 'node:path'
import { appAddressOf, conceptIdOfFile, studyOutputUrl } from '@rw/core'
import type { DocHeadSaved, DocMoved, DocMovePlan, NoteDoc } from '@rw/core/contract/docs'
import type { StudyBook, StudyBooks } from '@rw/core/contract/study'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { studyChapterText } from './mcpLibraryReads.js'
import { relinkStudy } from './studyLinks.js'
import { app, makeRepo, tmp, useSampleApp } from './testkit.js'

useSampleApp()
let lib: string, root: string, rid: string, n = 0
const put = (at: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), text) }
const call = async <T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: object): Promise<T> => {
  const r = await app.inject({ method, url, ...(payload && { payload }) })
  expect(r.statusCode, r.body).toBe(200)
  return r.json<T>()
}
const book = () => call<StudyBook>('GET', '/api/library/study/book')
const raw = () => fs.readFileSync(path.join(lib, 'study/book.yaml'), 'utf8')
const reads = async () => (await book()).chapters[0]!.read.map((r) => [r.label, r.url, r.missing])
const concept = (id: string) => appAddressOf({ kind: 'concept', id }), note = (file: string) => appAddressOf({ kind: 'note', rid, file })
const move = async (from: string, doc: string, to: object) => {
  const p = await call<DocMovePlan>('POST', `/api/researches/${from}/docs/move/preview`, { doc, to })
  expect(p.refuse).toBeUndefined()
  return call<DocMoved>('POST', `/api/researches/${from}/docs/move`, { doc, to, plan: p.plan })
}
const rename = async (at: string, doc: string, title: string) => {
  const d = await call<NoteDoc>('GET', `/api/researches/${at}/docs/body?doc=${encodeURIComponent(doc)}`)
  return call<DocHeadSaved>('PATCH', `/api/researches/${at}/docs/head`, { doc, patch: { title }, baseHash: d.headHash })
}
const MEMO = 'workbench/notes/memo/note.md', KEMPE = 'concepts/Kempe chain'

beforeEach(async () => {
  n++
  lib = path.join(tmp, `study-links-lib-${n}`)
  put(lib, 'subjects.yaml', 'graph:\n  name: Graph Theory\n')
  put(lib, `${KEMPE}.md`, '---\ntitle: Kempe chain\nsubjects: [graph]\n---\n# Kempe chain\n\nTwo colours.\n')
  root = makeRepo(`study-links-${n}`, false)
  put(root, 'workbench/research.yaml', 'title: Sample\ntopics: [t]\n')
  put(root, 'workbench/topics/t/topic.yaml', 'title: Topic T\n')
  put(root, MEMO, 'Proof.\n')
  put(root, 'workbench/notes/memo/note.yaml', 'name: Proof memo\n')
  rid = (await call<{ id: string }>('POST', '/api/researches', { path: root })).id
  put(lib, 'study/book.yaml', YAML.stringify({ title: 'Book', mine: 'kept', read: [{ text: 'My own words', url: concept(KEMPE) }], chapters: [{ title: 'One', read: [{ text: 'Kempe chain', url: concept(KEMPE), pages: 'kept' }, { text: 'Proof memo', url: note(MEMO), done: true }, { text: 'Web', url: 'https://example.org' }] }] }))
  app.registry.setLibrary(lib)
})

describe('읽을 것에 더한 노트 (C8)', () => {
  it('개념노트와 프로젝트의 노트를 찾고, 지운 것은 없다고 알린다', async () => {
    expect(await reads()).toEqual([['Kempe chain', concept(KEMPE), false], ['Proof memo', note(MEMO), false], ['Web', 'https://example.org', false]])
    fs.rmSync(path.join(root, 'workbench/notes/memo'), { recursive: true })
    await call('DELETE', `/api/researches/_library/docs?doc=${encodeURIComponent(KEMPE)}`)
    expect((await reads()).map((r) => r[2])).toEqual([true, true, false])
    expect(studyChapterText(await book(), 0)).toContain(`Proof memo (note of project ${rid}, file ${MEMO}, not found)`)
  })

  it('프로젝트의 노트를 라이브러리로 옮기면 주소가 따라가고, 되돌리면 함께 돌아온다', async () => {
    const before = raw(), moved = await move(rid, MEMO, { rid: '_library', group: 'graph' })
    expect((await reads())[1]).toEqual(['Proof memo', concept(moved.doc), false])
    expect((await book()).chapters[0]!.read[1]!.done).toBe(true)
    await call('POST', '/api/docs/undo', { undo: moved.undo })
    expect(raw()).toBe(before)
  })

  it('개념노트를 프로젝트로 옮겨도 이어지고, 사람이 달리 적은 이름과 모르는 칸은 남는다', async () => {
    const moved = await move('_library', KEMPE, { rid, group: null })
    expect((await reads())[0]).toEqual(['Kempe chain', note(moved.doc), false])
    expect((await book()).read[0]).toMatchObject({ text: 'My own words', url: note(moved.doc) })
    expect(raw()).toContain('pages: kept')
    expect(raw()).toContain('mine: kept')
  })

  it('같은 프로젝트의 주제로 옮겨 파일의 자리가 바뀌어도 따라간다', async () => {
    const before = raw(), moved = await move(rid, MEMO, { rid, group: 't' })
    expect(moved.doc).not.toBe(MEMO)
    expect((await reads())[1]).toEqual(['Proof memo', note(moved.doc), false])
    await call('POST', '/api/docs/undo', { undo: moved.undo })
    expect(raw()).toBe(before)
  })

  it('제목을 바꾸면 적은 이름도 바뀌고, 되돌리면 함께 돌아온다', async () => {
    const before = raw(), saved = await rename(rid, MEMO, 'Proof, again')
    expect((await reads())[1]![0]).toBe('Proof, again')
    await call('POST', '/api/docs/undo', { undo: saved.relinked!.undo })
    expect(raw()).toBe(before)
    await rename('_library', KEMPE, 'Kempe component')
    expect((await reads())[0]).toEqual(['Kempe component', concept(KEMPE), false])
    expect((await book()).read[0]!.text).toBe('My own words')
  })

  it('YAML로 읽지 못하는 파일은 그대로 둔다', () => {
    const at = { kind: 'concept' as const, id: 'a' }
    expect(relinkStudy('title: [', [{ from: at, to: at, was: 'A', title: 'B' }])).toBe('title: [')
  })
})

describe('모음 (C9)', () => {
  it('책 없이 작업물 하나로 만들고, 장을 끝내면 공부 현황에 공부한 것으로 나온다', async () => {
    const read = [{ text: 'plot.svg', url: studyOutputUrl(rid, '2026-12-01-plot'), done: true }]
    const { id } = await call<{ id: string }>('POST', '/api/library/study', { title: 'My plots', kind: '모음', chapters: [{ title: 'First plot', read }] })
    const made = await call<StudyBook>('GET', `/api/library/study/${id}`)
    expect(made).toMatchObject({ kind: '모음', refs: [], chapters: [{ title: 'First plot', read: [{ ...read[0], missing: false }] }] })
    await call('POST', `/api/library/study/${id}/state`, { chapter: 0, title: 'First plot', state: '끝' })
    const row = (await call<StudyBooks>('GET', '/api/library/study')).books.find((b) => b.id === id)
    expect(row).toMatchObject({ kind: '모음', chapters: 1, done: 1, parts: [{ title: 'First plot', state: '끝', days: [expect.any(String)] }] })
  })
})

it('개념 · 장 · 작업물의 이름으로 만든 노트는 모두 틀 없이 빈 공부 노트다 (C11)', async () => {
  for (const title of ['Colouring', 'One', 'Plot of colours']) {
    const now = await book(), id = conceptIdOfFile(`concepts/${title}.md`)!, file = `concepts/${title}.md`
    await call('PUT', '/api/library/study/book', { baseHash: now.hash, chapters: now.chapters.map((c, was) => ({ was, title: c.title, state: c.state, concepts: [...c.concepts.map((x) => x.id), id] })) })
    expect(await call('POST', '/api/library/study/book/note', { concept: id })).toEqual({ id })
    expect(fs.readFileSync(path.join(lib, file), 'utf8')).toBe(`---\ntitle: ${title}\nstudy_note: book\nsubjects: []\n---\n# ${title}\n\n`)
  }
  expect((await book()).chapters[0]!.concepts.map((c) => [c.title, c.studying, c.empty])).toEqual([['Colouring', true, true], ['One', true, true], ['Plot of colours', true, true]])
})
