// 노트 옮기기 · 프로젝트 노트의 제목 바꾸기 (12/28)
import fs from 'node:fs'
import path from 'node:path'
import { conceptRecordTarget } from '@rw/core'
import type { DocHeadSaved, DocMoved, DocMovePlaces, DocMovePlan, DocUndone, NoteDoc } from '@rw/core/contract/docs'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { bodyHash } from './conceptNotes.js'
import { noteLinks } from './noteList.js'
import { app, makeRepo, tmp, useSampleApp } from './testkit.js'

useSampleApp()
let lib: string, a: string, b: string, A: string, B: string, n = 0
const put = (root: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text) }
const get = (root: string, f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const has = (root: string, f: string) => fs.existsSync(path.join(root, f))
const concept = (id: string, head: Record<string, unknown>, body: string) => put(lib, `concepts/${id}.md`, `---\n${YAML.stringify(head)}---\n${body}`)
const note = (root: string, id: string, name: string, body: string, more: Record<string, unknown> = {}) => { put(root, `workbench/notes/${id}/note.md`, body); put(root, `workbench/notes/${id}/note.yaml`, YAML.stringify({ name, ...more })) }
const file = (id: string, topic?: string) => `workbench/${topic ? `topics/${topic}` : 'notes'}/${id}/note.md`
const address = (rid: string, f: string) => `#/r/${rid}/w/${encodeURIComponent(f)}`

const call = async <T>(method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object, status = 200): Promise<T> => {
  const r = await app.inject({ method, url, ...(payload && { payload }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}
const preview = (rid: string, doc: string, to: { rid: string; group: string | null }) => call<DocMovePlan>('POST', `/api/researches/${rid}/docs/move/preview`, { doc, to })
const move = async (rid: string, doc: string, to: { rid: string; group: string | null }) => {
  const p = await preview(rid, doc, to)
  expect(p.refuse).toBeUndefined()
  return { p, moved: await call<DocMoved>('POST', `/api/researches/${rid}/docs/move`, { doc, to, plan: p.plan }) }
}
const undo = (token: string) => call<DocUndone>('POST', '/api/docs/undo', { undo: token })
const read = (rid: string, doc: string) => call<NoteDoc>('GET', `/api/researches/${rid}/docs/body?doc=${encodeURIComponent(doc)}`)
/** 폴더의 모든 파일과 글 */
const snapshot = (root: string): Record<string, string> => Object.fromEntries(fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => !f.startsWith('.git') && fs.statSync(path.join(root, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(root, f), 'latin1')]))

const project = async (name: string) => {
  const root = makeRepo(name, false)
  put(root, 'workbench/research.yaml', `title: ${name}\ntopics: [t]\n`)
  put(root, 'workbench/topics/t/topic.yaml', 'title: Topic T\n')
  const { id } = await call<{ id: string }>('POST', '/api/researches', { path: root })
  return [root, id] as const
}
beforeEach(async () => {
  n++
  lib = path.join(tmp, `lib-${n}`)
  put(lib, 'subjects.yaml', 'graph:\n  name: Graph Theory\ngraph/colour:\n  name: Colouring\n')
  ;[a, A] = await project(`alpha-${n}`)
  ;[b, B] = await project(`beta-${n}`)
  app.registry.setLibrary(lib)
})

describe('개념노트를 프로젝트로', () => {
  const BODY = '# Kempe chain\n\nSee [[Planar graph]] and [[Kempe chain#Proof]].\n\n![[chain.png|300]]\n\n![[shared.png]]\n'
  beforeEach(() => {
    concept('Kempe chain', { title: 'Kempe chain', aliases: ['K-chain'], subjects: ['graph'], summary: 'Two colours.', sources: ['x2020'], checked: { at: '2026-12-01', hash: bodyHash(BODY) } }, BODY)
    concept('planar', { title: 'Planar graph', related: ['Kempe chain', 'Other'] }, '[[Kempe chain]] · [[K-chain|a chain]] · [[Kempe chain#Proof]] · [link](#/library/t/concepts%2FKempe%20chain) · `[[Kempe chain]]`\n')
    concept('frozen', { title: 'Frozen', locked: true }, 'A [[Kempe chain]].\n')
    put(lib, 'concepts/attachments/chain.png', 'PNG')
    put(lib, 'figures/shared.png', 'SHARED')
    put(lib, 'study/book.yaml', 'title: Book\nchapters:\n  - title: One\n    concepts: [concepts/Kempe chain, planar]\n')
    note(a, 'uses', 'Uses', 'By [[Kempe chain]] and [[k-chain]].\n', { concepts: ['concepts/Kempe chain'] })
    note(b, 'far', 'Far', 'By [[Kempe chain|the chain]].\n')
  })
  const target = conceptRecordTarget('concepts/Kempe chain')

  it('링크 · 그림 · 기록 · 주제를 함께 옮기고, 보이는 글은 그대로다', async () => {
    put(lib, `.workbench/comments/${target}.md`, '# 코멘트 · Kempe chain\n<!-- rw-source: concepts/Kempe chain.md -->\n\n## c-20261201-100000 · 메모 · 전체\n\nNote.\n')
    const before = [snapshot(lib), snapshot(a), snapshot(b)]
    const { p, moved } = await move('_library', 'concepts/Kempe chain', { rid: A, group: 't' })
    const at = file('kempe-chain', 't')
    expect(moved).toMatchObject({ rid: A, doc: at, title: 'Kempe chain', links: 3 })
    expect(p.links.map((l) => l.title).sort()).toEqual(['Far', 'Planar graph', 'Uses'])
    expect(p).toMatchObject({ records: 1, pictures: [{ name: 'chain.png', copy: false }] })
    expect(p.breaks.map((x) => `${x.title}:${x.why}`).sort()).toEqual(['Frozen:locked', 'Planar graph:list', 'Planar graph:section', 'Uses:list', `${'공부 계획'}:list`].sort())
    // 라이브러리와 다른 프로젝트에서는 앱 주소로, 받은 프로젝트에서는 이름으로
    const to = address(A, at)
    expect(get(lib, 'concepts/planar.md')).toContain(`[Kempe chain](${to}) · [a chain](${to}) · [Kempe chain](${to}) · [link](${to}) · \`[[Kempe chain]]\``)
    expect(YAML.parse(get(lib, 'concepts/planar.md').split('---\n')[1]!).related).toEqual(['Other'])
    expect(get(b, file('far'))).toBe(`By [the chain](${to}).\n`)
    // 받은 프로젝트: 제목으로는 이미 닿고, 다른 이름으로 이은 것만 바꾼다
    expect(get(a, file('uses'))).toBe('By [[Kempe chain]] and [[Kempe chain|k-chain]].\n')
    expect(get(lib, 'concepts/frozen.md')).toContain('A [[Kempe chain]].')
    expect(YAML.parse(get(lib, 'study/book.yaml')).chapters[0].concepts).toEqual(['planar'])
    // 노트: 첫 줄의 제목은 떼고 머리말은 note.yaml로
    expect(get(a, at)).toBe('See [[Planar graph]] and [[Kempe chain#Proof]].\n\n![[chain.png|300]]\n\n![[shared.png]]\n')
    expect(YAML.parse(get(a, 'workbench/topics/t/kempe-chain/note.yaml'))).toMatchObject({ name: 'Kempe chain', topics: ['t'], description: 'Two colours.', aliases: ['K-chain'], sources: ['x2020'] })
    expect((await read(A, at)).review).toBe('ok')
    expect(get(a, 'workbench/figures/chain.png')).toBe('PNG')
    expect(has(lib, 'concepts/attachments/chain.png')).toBe(false)
    expect(has(lib, 'figures/shared.png')).toBe(true)
    expect(has(lib, 'concepts/Kempe chain.md')).toBe(false)
    expect(get(a, 'workbench/comments/note-kempe-chain.md')).toContain(`<!-- rw-source: ${at} -->`)
    expect(has(lib, `.workbench/comments/${target}.md`)).toBe(false)
    // 되돌리면 모두 그대로
    expect(await undo(moved.undo)).toEqual({ rid: '_library', doc: 'concepts/Kempe chain', skipped: [] })
    expect([snapshot(lib), snapshot(a), snapshot(b)]).toEqual(before)
    expect(has(a, 'workbench/topics/t/kempe-chain')).toBe(false)
    expect(has(a, 'workbench/topics/t')).toBe(true)
  })

  it('다른 노트도 쓰는 그림은 복사하고, 같은 이름의 다른 그림이 있으면 옮기지 않는다', async () => {
    concept('also', { title: 'Also' }, '![[chain.png]]\n')
    const { p } = await move('_library', 'concepts/Kempe chain', { rid: A, group: null })
    expect(p.pictures).toEqual([{ name: 'chain.png', copy: true }])
    expect(get(lib, 'concepts/attachments/chain.png')).toBe('PNG')
    expect(get(a, 'workbench/figures/chain.png')).toBe('PNG')
    concept('Second', { title: 'Second' }, '![[chain.png]]\n')
    put(b, 'workbench/figures/chain.png', 'OTHER')
    expect((await preview('_library', 'Second', { rid: B, group: null })).refuse).toContain('chain.png')
    expect(get(b, 'workbench/figures/chain.png')).toBe('OTHER')
  })

  it('그사이 노트가 하나라도 바뀌었으면 409로 아무것도 하지 않는다', async () => {
    const to = { rid: A, group: null }, p = await preview('_library', 'concepts/Kempe chain', to)
    note(b, 'far', 'Far', 'Now two: [[Kempe chain]] [[Kempe chain]].\n')
    const before = [snapshot(lib), snapshot(a), snapshot(b)]
    await call('POST', '/api/researches/_library/docs/move', { doc: 'concepts/Kempe chain', to, plan: p.plan }, 409)
    expect([snapshot(lib), snapshot(a), snapshot(b)]).toEqual(before)
  })

  it('되돌릴 때 그사이 바뀐 노트는 그대로 두고 알리고, 옮긴 노트를 고쳤으면 되돌리지 않는다', async () => {
    const { moved } = await move('_library', 'concepts/Kempe chain', { rid: A, group: null })
    put(b, file('far'), 'Mine now.\n')
    expect(await undo(moved.undo)).toMatchObject({ skipped: ['Far'] })
    expect(get(b, file('far'))).toBe('Mine now.\n')
    const again = (await move('_library', 'concepts/Kempe chain', { rid: A, group: null })).moved
    put(a, again.doc, 'Edited.\n')
    await call('POST', '/api/docs/undo', { undo: again.undo }, 409)
    expect(get(a, again.doc)).toBe('Edited.\n')
  })

  it('같은 이름의 노트가 있거나 잠긴 노트면 까닭을 알리고 옮기지 않는다', async () => {
    note(a, 'x', 'kempe  chain', 'Mine.\n')
    expect((await preview('_library', 'concepts/Kempe chain', { rid: A, group: null })).refuse).toContain('같은 이름')
    expect((await preview('_library', 'frozen', { rid: B, group: null })).refuse).toContain('잠긴')
  })
})

describe('프로젝트 노트를 다른 곳으로', () => {
  beforeEach(() => {
    note(a, 'lemma', 'Main lemma', 'Uses [[Setup]], [data](../../data/run.csv) and [self](note.md).\n\n![Plot](plot.png)\n\n![[chart]]\n', { topics: ['t'], description: 'Key step', state: 'paused' })
    put(a, 'workbench/notes/lemma/plot.png', 'PLOT')
    put(a, 'workbench/figures/chart.svg', '<svg/>')
    put(a, 'workbench/figures/figures.yaml', 'chart.svg: { name: chart, description: A chart }\nold.svg: { name: old }\n')
    note(a, 'setup', 'Setup', 'Then [[Main lemma]], [[lemma|it]], [rel](../lemma/note.md), ![[Main lemma#Part]].\n')
    note(b, 'far', 'Far', `See [the lemma](${address('PLACE', 'x')}).\n`)
    put(b, file('far'), `See [the lemma](${address(A, file('lemma'))}).\n`)
  })

  it('라이브러리로: 개념노트가 되고, 어디서나 링크가 이어진다', async () => {
    concept('other', { title: 'Other' }, `[x](${address(A, file('lemma'))})\n`)
    const before = [snapshot(lib), snapshot(a), snapshot(b)]
    const { p, moved } = await move(A, file('lemma'), { rid: '_library', group: 'graph/colour' })
    expect(moved).toMatchObject({ rid: '_library', doc: 'concepts/Main lemma' })
    expect(p.pictures).toEqual([{ name: 'chart.svg', copy: false }, { name: 'plot.png', copy: false }])
    const raw = get(lib, 'concepts/Main lemma.md')
    expect(YAML.parse(raw.split('---\n')[1]!)).toEqual({ title: 'Main lemma', summary: 'Key step', subjects: ['graph/colour'], state: 'paused' })
    const setup = address(A, file('setup'))
    expect(raw.split('---\n')[2]).toBe(`# Main lemma\n\nUses [Setup](${setup}), [data](#/r/${A}/f/workbench%2Fdata%2Frun.csv) and [self](#/library/t/concepts%2FMain%20lemma).\n\n![Plot](plot.png)\n\n![[chart]]\n`)
    expect(get(lib, 'figures/plot.png')).toBe('PLOT')
    expect(YAML.parse(get(lib, 'figures/figures.yaml'))).toEqual({ 'chart.svg': { name: 'chart', description: 'A chart' } })
    expect(YAML.parse(get(a, 'workbench/figures/figures.yaml'))).toEqual({ 'old.svg': { name: 'old' } })
    expect(has(a, 'workbench/notes/lemma')).toBe(false)
    const to = '#/library/t/concepts%2FMain%20lemma'
    expect(get(a, file('setup'))).toBe(`Then [[Main lemma]], [[Main lemma|it]], [rel](${to}), ![[Main lemma#Part]].\n`)
    expect(get(b, file('far'))).toBe(`See [the lemma](${to}).\n`)
    expect(get(lib, 'concepts/other.md')).toContain(`[x](${to})`)
    await undo(moved.undo)
    expect([snapshot(lib), snapshot(a), snapshot(b)]).toEqual(before)
  })

  it('다른 프로젝트로: 폴더째 옮기고, 원고도 쓰는 그림은 복사한다', async () => {
    put(a, 'workbench/tasks/t1.md', 'Uses chart.svg\n')
    put(a, 'workbench/notes/lemma/calc.py', 'print(1)\n')
    const { p, moved } = await move(A, file('lemma'), { rid: B, group: 't' })
    expect(moved.doc).toBe(file('lemma', 't'))
    expect(p.pictures).toEqual([{ name: 'chart.svg', copy: true }])
    expect(get(b, 'workbench/topics/t/lemma/calc.py')).toBe('print(1)\n')
    expect(get(b, 'workbench/topics/t/lemma/plot.png')).toBe('PLOT')
    expect(get(a, 'workbench/figures/chart.svg')).toBe('<svg/>')
    expect(get(a, file('setup'))).toContain(`Then [Main lemma](${address(B, moved.doc)}), [it](`)
    expect(get(b, file('far'))).toBe(`See [the lemma](${address(B, moved.doc)}).\n`)
    expect(get(b, moved.doc)).toContain(`[Setup](${address(A, file('setup'))})`)
  })

  it('다른 프로젝트로 가면 보이지 않게 될 블록을 알린다: 이 노트의 블록을 쓰는 노트와, 남의 블록을 쓰는 이 노트', async () => {
    note(a, 'gives', 'Gives', '> [!lemma] L\n> Text.\n<!-- rw-claim: aa111 -->\n\n![[Holds#^bb222]]\n')
    note(a, 'holds', 'Holds', '> [!lemma] M\n> Text.\n<!-- rw-claim: bb222 -->\n')
    note(a, 'embeds', 'Embeds', '![[Gives#^aa111]]\n')
    const blocks = (p: DocMovePlan) => p.breaks.filter((x) => x.why === 'block').map((x) => x.title).sort()
    expect(blocks(await preview(A, file('gives'), { rid: B, group: null }))).toEqual(['Embeds', 'Gives'])
    // 라이브러리의 블록은 어느 프로젝트에서나 보인다
    expect(blocks(await preview(A, file('holds'), { rid: '_library', group: null }))).toEqual([])
  })

  it('라이브러리로 옮길 때 폴더에 다른 파일이 있으면 까닭을 알린다', async () => {
    put(a, 'workbench/notes/lemma/calc.py', 'print(1)\n')
    expect((await preview(A, file('lemma'), { rid: '_library', group: null })).refuse).toContain('calc.py')
  })

  it('같은 프로젝트 안에서는 주제만 바꾸고 되돌린다', async () => {
    const before = snapshot(a)
    const places = await call<DocMovePlaces>('GET', `/api/researches/${A}/docs/move?doc=${encodeURIComponent(file('lemma'))}`)
    expect(places.here).toEqual({ rid: A, group: 't' })
    expect(places.projects.find((p) => p.rid === A)).toMatchObject({ notes: 2, loose: 1, topics: [{ id: 't', title: 'Topic T', notes: 1 }] })
    expect(places.library).toMatchObject({ enabled: true, subjects: [{ id: 'graph' }, { id: 'graph/colour', parent: 'graph' }] })
    expect((await preview(A, file('lemma'), places.here)).refuse).toContain('이미')
    const { moved } = await move(A, file('setup'), { rid: A, group: 't' })
    expect(moved.doc).toBe(file('setup', 't'))
    expect(await undo(moved.undo)).toMatchObject({ doc: file('setup') })
    expect(snapshot(a)).toEqual(before)
  })

  it('받는 프로젝트의 노트에 이름이 가려지는 개념노트는 앱 주소로 잇는다', async () => {
    concept('Graph', { title: 'Graph' }, 'G.\n')
    note(a, 'g', 'Has graph', 'On [[Graph]].\n')
    note(b, 'graph', 'Graph', 'Mine.\n')
    const { moved } = await move(A, file('g'), { rid: B, group: null })
    expect(get(b, moved.doc)).toBe('On [Graph](#/library/t/Graph).\n')
  })
})

describe('프로젝트 노트의 제목 바꾸기', () => {
  const rename = async (doc: string, title: string) => call<DocHeadSaved>('PATCH', `/api/researches/${A}/docs/head`, { doc, patch: { title }, baseHash: (await read(A, doc)).headHash })
  beforeEach(() => {
    note(a, 'step', 'First step', 'Self [[First step#Two]].\n')
    note(a, 'uses', 'Uses', '[[First step]] [[first  step|that]] [[First step#Two]] [[step]] `[[First step]]`\n')
    note(a, 'frozen', 'Frozen', '[[First step]]\n', { locked: true })
  })

  it('그 제목의 링크를 새 제목으로 바꾸고, 잠긴 노트는 세고, 함께 되돌린다', async () => {
    const before = snapshot(a)
    const r = await rename(file('step'), 'Second step')
    expect(r.title).toBe('Second step')
    expect(r.relinked).toMatchObject({ changed: 2, locked: 1 })
    expect(get(a, file('uses'))).toBe('[[Second step]] [[Second step|that]] [[Second step#Two]] [[step]] `[[First step]]`\n')
    expect(get(a, file('step'))).toBe('Self [[Second step#Two]].\n')
    expect(noteLinks(app.registry.get(A), file('uses'), null, { rid: A }).notes.map((x) => x.title)).toEqual(['Second step'])
    expect(noteLinks(app.registry.get(A), file('step'), null, { rid: A })).toMatchObject({ missing: [], citedBy: [{ title: 'Uses' }] })
    expect(await undo(r.relinked!.undo)).toEqual({ rid: A, doc: file('step'), skipped: [] })
    expect(snapshot(a)).toEqual(before)
  })

  it('이름이 같은 노트가 있으면 폴더 이름으로 잇고, 다른 노트로 가던 링크는 바꾸지 않는다', async () => {
    note(a, 'a-twin', 'Twin', 'T.\n')
    await rename(file('step'), 'Twin')
    expect(get(a, file('uses'))).toBe('[[step|Twin]] [[step|that]] [[step#Two|Twin]] [[step]] `[[First step]]`\n')
    note(a, 'uses', 'Uses', '[[Twin]]\n')
    // [[Twin]]은 목록에서 앞선 a-twin으로 간다
    await rename(file('step'), 'Third')
    expect(get(a, file('uses'))).toBe('[[Twin]]\n')
    // 새 제목이 다른 노트로 가던 링크를 가로채지 않는다
    note(a, 'z-last', 'Zed', 'Z.\n')
    note(a, 'uses', 'Uses', '[[Zed]]\n')
    await rename(file('step'), 'Zed')
    expect(get(a, file('uses'))).toBe('[[z-last|Zed]]\n')
  })
})
