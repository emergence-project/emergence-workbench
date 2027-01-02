// 공부 노트 (명세 175): 만들기 · 지식에서 빼기 · 에이전트의 고침 · 옮기기
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { ConceptBrief, ConceptList } from '@rw/core/contract/concepts'
import type { DocMoved, DocMovePlaces, DocMovePlan } from '@rw/core/contract/docs'
import type { KnowledgeInfo } from '@rw/core/contract/knowledge'
import type { StudyBook, StudyBooks } from '@rw/core/contract/study'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { app, makeRepo, tmp, useSampleApp } from './testkit.js'

useSampleApp()
let lib: string
const ME: [string, string] = ['Researcher', 'me@example.com'], CLAUDE: [string, string] = ['Claude', 'claude@agents.emergence-workbench']
const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(lib, f)), { recursive: true }); fs.writeFileSync(path.join(lib, f), text) }
const text = (f: string) => fs.readFileSync(path.join(lib, f), 'utf8')
const head = (f: string) => YAML.parse(text(f).split('---\n')[1]!) as Record<string, unknown>
const commit = ([name, mail]: [string, string]) => { for (const a of [['add', '-A'], ['commit', '-qm', 'x']]) execFileSync('git', ['-c', `user.name=${name}`, '-c', `user.email=${mail}`, '-c', 'commit.gpgsign=false', ...a], { cwd: lib }) }
const files = () => Object.fromEntries(fs.readdirSync(lib, { recursive: true, encoding: 'utf8' }).filter((f) => !f.startsWith('.git') && fs.statSync(path.join(lib, f)).isFile()).sort().map((f) => [f, text(f)]))
const call = async <T>(method: 'GET' | 'POST' | 'DELETE' | 'PATCH' | 'PUT', url: string, payload?: object, status = 200, headers?: Record<string, string>): Promise<T> => {
  const r = await app.inject({ method, url, ...(payload && { payload }), ...(headers && { headers }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}
const MOVE = '/api/researches/_library/docs/move', NOTE = 'concepts/Kempe chain', FILE = `${NOTE}.md`
const places = (doc = NOTE) => call<DocMovePlaces>('GET', `${MOVE}?doc=${encodeURIComponent(doc)}`)
const preview = (to: object, doc = NOTE) => call<DocMovePlan>('POST', `${MOVE}/preview`, { doc, to })
const undo = (token: string) => call('POST', '/api/docs/undo', { undo: token })
const make = (concept = NOTE) => call<{ id: string; existed?: boolean }>('POST', '/api/library/study/book/note', { concept })
const book = () => call<StudyBook>('GET', '/api/library/study/book')
const GRAPH = { rid: '_library', group: 'graph' }, STUDY = { rid: '_library', group: null, study: 'book' }
const BOOK = (id: string, more = '') => `title: Colouring book\nkind: 책\n${more}chapters:\n  - title: Five colours\n    concepts: [${id}, planar]\n  - title: Again\n    concepts: [${id}]\n`
const listed = () => (YAML.parse(text('study/book.yaml')) as { chapters: { concepts: unknown[] }[] }).chapters.map((c) => c.concepts)

beforeEach(() => {
  lib = fs.mkdtempSync(path.join(tmp, 'study-notes-'))
  put('subjects.yaml', 'graph:\n  name: Graph Theory\n')
  put('concepts/planar.md', '---\ntitle: Planar graph\nsubjects: [graph]\n---\n# Planar graph\n\nSee [[kempe-chain]].\n')
  put('study/book.yaml', BOOK(NOTE))
  app.registry.setLibrary(lib)
})

/** 지식에 보이는 것: 목록 · 첫 화면의 수와 점검 · 지도 */
const knowledge = async () => {
  const [list, brief, map] = await Promise.all([call<ConceptList>('GET', '/api/concepts/list?showEmpty=1'), call<ConceptBrief>('GET', '/api/concepts/brief?detail=1'), call<KnowledgeInfo>('GET', '/api/knowledge')])
  return { list: list.items.map((x) => x.id), total: brief.total, check: brief.check, recent: brief.recent.map((x) => x.id), topics: map.topics.map((x) => x.title).sort() }
}

describe('공부 노트 만들기', () => {
  it('장에 적은 노트를 만들면 공부 노트가 되고, 지식의 목록 · 지도 · 점검은 그대로다', async () => {
    const before = await knowledge()
    expect((await book()).chapters[0]!.concepts[0]).toMatchObject({ id: NOTE, missing: true })
    expect(await make()).toEqual({ id: NOTE })
    expect(head(FILE)).toMatchObject({ title: 'Kempe chain', study_note: 'book' })
    expect((await book()).chapters[0]!.concepts[0]).toMatchObject({ id: NOTE, title: 'Kempe chain', missing: false, studying: true })
    const after = await knowledge()
    // 직접 적은 링크는 이어지므로 끊긴 링크에서만 빠진다
    expect({ ...after, check: { ...after.check, brokenLinks: null }, topics: null }).toEqual({ ...before, check: { ...before.check, brokenLinks: null }, topics: null })
    expect(after.topics).not.toContain('Kempe chain')
    expect(after.list).toEqual(['planar'])
    // 다시 누르면 그 노트를 연다
    expect(await make()).toEqual({ id: NOTE, existed: true })
    await call('POST', '/api/library/study/book/note', { concept: 'not-listed' }, 409)
  })

  it('옛 영문 id로 적힌 노트는 제목의 이름으로 만들고, 모든 장이 새 노트를 가리킨다', async () => {
    put('study/book.yaml', BOOK('kempe-chain', 'mine: kept\n'))
    expect(await make('kempe-chain')).toEqual({ id: NOTE })
    expect(head(FILE)).toMatchObject({ title: 'Kempe chain', study_note: 'book' })
    expect(listed()).toEqual([[NOTE, 'planar'], [NOTE]])
    expect(text('study/book.yaml')).toContain('mine: kept')
  })

  it('만든 노트의 제목은 화면에 보이던 이름과 같다: 약어는 장 제목의 표기를 따른다', async () => {
    put('study/book.yaml', BOOK('lstm').replace('Five colours', '순서가 있는 자료 — LSTM'))
    expect((await book()).chapters.map((c) => c.concepts[0]!.title)).toEqual(['LSTM', 'LSTM'])
    expect((await call<StudyBooks>('GET', '/api/library/study')).books[0]!.parts[0]!.missing).toEqual([{ id: 'lstm', title: 'LSTM' }])
    const { id } = await make('lstm')
    expect(head(`concepts/${id.replace('concepts/', '')}.md`)).toMatchObject({ title: 'LSTM', study_note: 'book' })
    expect((await book()).chapters[1]!.concepts[0]).toMatchObject({ id, title: 'LSTM', missing: false })
  })

  it('같은 이름의 개념노트가 이미 있으면 만들지 않고 장에 그 노트를 잇는다', async () => {
    put('study/book.yaml', BOOK('kempe-chain'))
    put(FILE, '---\ntitle: Kempe chain\n---\n# Kempe chain\n')
    expect(await make('kempe-chain')).toEqual({ id: NOTE, existed: true })
    expect(listed()).toEqual([[NOTE, 'planar'], [NOTE]])
    expect(head(FILE).study_note).toBeUndefined()
  })

  it('형식이 깨진 주제의 파일은 덮어쓰지 않고, 노트도 만들지 않는다', async () => {
    put('study/book.yaml', `${BOOK(NOTE)}broken: [\n`)
    const before = files()
    await call('POST', '/api/library/study/book/note', { concept: NOTE }, 409)
    expect(files()).toEqual(before)
  })

  it('다듬는 중인 공부 노트의 수는 여러 장에 적혀도 한 번 센다', async () => {
    const row = async () => (await call<StudyBooks>('GET', '/api/library/study')).books[0]!
    expect((await row()).polishing).toBeUndefined()
    await make()
    expect((await row()).polishing).toBe(1)
  })

  it('장의 목록에서 뺀 공부 노트도 공부에 남아 보인다', async () => {
    await make()
    put('study/book.yaml', 'title: Colouring book\nchapters:\n  - title: Five colours\n    concepts: [planar]\n')
    expect((await book()).loose).toEqual([{ id: NOTE, title: 'Kempe chain' }])
  })

  it('에이전트가 장에 적어 둔 이름으로 만들어도 공부 노트이고 검토에 오르지 않는다', async () => {
    put('study/book.yaml', BOOK('kempe-chain'))
    const r = await call<{ id: string; study?: string; changes: number }>('POST', '/api/agent-edits/new-concept', { title: 'Kempe chain', agent: 'claude' })
    expect(r).toMatchObject({ id: NOTE, study: 'book', changes: 0 })
    expect(head(FILE).study_note).toBe('book')
    expect(listed()).toEqual([[NOTE, 'planar'], [NOTE]])
    // 보관한 주제에 적힌 이름이면 개념노트다
    put('study/old.yaml', 'title: Old\narchived: true\nchapters:\n  - title: A\n    concepts: [concepts/Old idea]\n')
    expect((await call<{ study?: string }>('POST', '/api/agent-edits/new-concept', { title: 'Old idea', agent: 'claude' })).study).toBeUndefined()
    expect((await call<{ study?: string }>('POST', '/api/agent-edits/new-concept', { title: 'Something else', agent: 'claude' })).study).toBeUndefined()
  })
})

it('에이전트가 자기 문단을 고치거나 더하면 바로 쓰고, 사용자의 문단은 제안이 된다', async () => {
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: lib })
  put(FILE, '---\ntitle: Kempe chain\nstudy_note: book\n---\n# Kempe chain\n\nMy own words.\n')
  commit(ME)
  put(FILE, `${text(FILE)}\nAgent words.\n`)
  commit(CLAUDE)
  const write = async (edits: object[]) => call<{ changes: number; suggested?: number }>('POST', '/api/agent-edits/write', { target: { kind: 'concept', id: NOTE }, baseHash: (await call<{ hash: string }>('GET', `/api/concepts/${encodeURIComponent(NOTE)}`)).hash, edits, agent: 'claude' })
  expect(await write([{ old: 'Agent words.', new: 'Better agent words.\n\nOne more paragraph.' }])).toMatchObject({ changes: 0 })
  expect(text(FILE)).toContain('Better agent words.\n\nOne more paragraph.')
  expect(await write([{ old: 'My own words.', new: 'Your words, rewritten.' }])).toMatchObject({ suggested: 1 })
  expect(text(FILE)).toContain('My own words.')
})

describe('공부 노트 옮기기', () => {
  const polish = async () => { await make(); put(FILE, text(FILE).replace(/# Kempe chain[\s\S]*/, '# Kempe chain\n\nTwo colours alternate.\n')) }

  it('분류로 옮기면 확인한 개념노트가 되고 장의 체크가 켜지며, 링크가 이어지고, 되돌리면 모두 돌아온다', async () => {
    await polish()
    const before = files(), at = await places()
    expect(at.here).toEqual({ rid: '_library', group: null, study: 'book' })
    expect(at.study).toEqual([{ id: 'book', title: 'Colouring book', no: 1 }])
    expect(at.polishing).toMatchObject({ subject: null })
    const p = await preview(GRAPH)
    expect(p.refuse).toBeUndefined()
    const moved = await call<DocMoved>('POST', MOVE, { doc: NOTE, to: GRAPH, plan: p.plan, body: at.polishing!.body })
    expect(moved).toMatchObject({ rid: '_library', doc: NOTE, links: 0 })
    expect(head(FILE)).toMatchObject({ subjects: ['graph'], checked: { hash: at.polishing!.body } })
    expect(head(FILE).study_note).toBeUndefined()
    const now = await book()
    expect(now.chapters.map((c) => c.concepts.find((x) => x.id === NOTE))).toEqual([0, 1].map(() => expect.objectContaining({ checked: 'ok', done: true })))
    // 새로 체크한 장에는 공부한 날도 적힌다
    expect(now.chapters.map((c) => c.days.length)).toEqual([1, 1])
    expect(now.chapters[0]!.concepts[0]!.studying).toBeUndefined()
    expect((await knowledge()).list.sort()).toEqual([NOTE, 'planar'])
    expect((await call<{ note: { id: string } | null }>('GET', '/api/concepts/resolve?name=kempe-chain'))).toMatchObject({ note: { id: NOTE } })
    await undo(moved.undo)
    expect(files()).toEqual(before)
  })

  it('창을 연 뒤 본문이 바뀌었거나 본문의 해시가 없으면 옮기지 않는다', async () => {
    await polish()
    const seen = (await places()).polishing!.body
    put(FILE, `${text(FILE)}\nSomeone else wrote this.\n`)
    const before = files(), { plan } = await preview(GRAPH)
    await call('POST', MOVE, { doc: NOTE, to: GRAPH, plan, body: seen }, 409)
    await call('POST', MOVE, { doc: NOTE, to: GRAPH, plan }, 409)
    expect(files()).toEqual(before)
  })

  it('에이전트는 공부 노트를 옮기지도, 개념노트를 공부 노트로 돌리지도 못한다', async () => {
    await polish()
    const before = files(), body = (await places()).polishing!.body, agent = { 'x-rw-agent': 'claude-code' }
    await call('POST', MOVE, { doc: NOTE, to: GRAPH, plan: (await preview(GRAPH)).plan, body }, 403, agent)
    const back = { rid: '_library', group: null, study: 'book' }
    await call('POST', MOVE, { doc: 'planar', to: back, plan: (await preview(back, 'planar')).plan }, 403, agent)
    await call('POST', '/api/agent-moves', { rid: '_library', doc: NOTE, to: GRAPH, agent: 'claude', chat: 'c-1' }, 403)
    expect(files()).toEqual(before)
  })

  it('확인하지 않은 개념노트는 장에 적은 공부로 돌아가고, 확인했거나 잠긴 노트는 그대로다', async () => {
    const to = { rid: '_library', group: null, study: 'book' }, before = files()
    expect((await places('planar')).study).toEqual([{ id: 'book', title: 'Colouring book', no: 1 }])
    const moved = await call<DocMoved>('POST', MOVE, { doc: 'planar', to, plan: (await preview(to, 'planar')).plan })
    expect(head('concepts/planar.md')).toMatchObject({ study_note: 'book', subjects: ['graph'] })
    expect((await knowledge()).list).toEqual([])
    expect((await places('planar')).polishing!.subject).toBe('graph')
    await undo(moved.undo)
    expect(files()).toEqual(before)
    expect((await preview({ ...to, study: 'other' }, 'planar')).refuse).toBeTruthy()
    put('concepts/planar.md', '---\ntitle: Planar graph\nlocked: true\n---\nx\n')
    expect((await places('planar')).study).toBeUndefined()
    expect((await preview(to, 'planar')).refuse).toContain('잠긴')
  })

  it('자리는 과목과 장이고, 보관한 주제로는 돌리지 않지만 그 주제의 공부 노트는 옮긴다', async () => {
    put('study/book.yaml', `title: Colouring book\nchapters:\n  - {title: A, group: One}\n  - {title: B, group: Two}\n  - {title: C, group: Two, concepts: [${NOTE}, planar]}\n`)
    await polish()
    expect((await places()).study).toEqual([{ id: 'book', title: 'Colouring book', no: 2, part: 2 }])
    await call('POST', '/api/library/study/book/archive', { archived: true })
    expect((await places('planar')).study).toBeUndefined()
    expect((await preview(STUDY, 'planar')).refuse).toBeTruthy()
    const at = await places()
    expect(at.study).toHaveLength(1)
    await call('POST', MOVE, { doc: NOTE, to: GRAPH, plan: (await preview(GRAPH)).plan, body: at.polishing!.body })
    expect(head(FILE).study_note).toBeUndefined()
  })

  it('주제의 파일을 고칠 수 없으면 아무것도 옮기지 않는다', async () => {
    await polish()
    put('study/book.yaml', `${text('study/book.yaml')}broken: [\n`)
    expect((await preview(GRAPH)).refuse).toContain('형식이 잘못되어')
  })

  it('에이전트 입구로는 노트의 잠금과 확인 표시를 바꾸지 못하고, 이름과 요약은 바꾼다', async () => {
    await polish()
    const HEAD = '/api/researches/_library/docs/head', agent = { 'x-rw-agent': 'claude-code' }
    const hash = async () => (await call<{ headHash: string }>('GET', `/api/researches/_library/docs/body?doc=${encodeURIComponent(NOTE)}`)).headHash
    const before = files()
    await call('PATCH', HEAD, { doc: NOTE, patch: { review: 'ok' }, baseHash: await hash() }, 403, agent)
    await call('PATCH', HEAD, { doc: NOTE, patch: { locked: true }, baseHash: await hash() }, 403, agent)
    await call('PATCH', HEAD, { doc: NOTE, patch: { summary: 'Chains of two colours', locked: true }, baseHash: await hash() }, 403, agent)
    expect(files()).toEqual(before)
    await call('PATCH', HEAD, { doc: NOTE, patch: { summary: 'Chains of two colours' }, baseHash: await hash() }, 200, agent)
    expect(head(FILE)).toMatchObject({ summary: 'Chains of two colours', study_note: 'book' })
    expect(head(FILE).checked).toBeUndefined()
    // 화면의 사용자는 그대로 확인한다
    await call('PATCH', HEAD, { doc: NOTE, patch: { review: 'ok' }, baseHash: await hash() })
    expect(head(FILE).checked).toBeDefined()
  })

  it('주제를 지우면 공부 노트가 지식에 확인 전 개념노트로 보이고, 되살리면 다시 공부 노트다', async () => {
    await polish()
    expect((await knowledge()).list).toEqual(['planar'])
    const gone = await call<{ id: string }>('DELETE', '/api/library/study/book')
    expect((await knowledge()).list.sort()).toEqual([NOTE, 'planar'])
    const url = `/api/concepts/${encodeURIComponent(NOTE)}`, read = () => call<{ checked: string; meta: { studyNote?: string } }>('GET', url)
    expect(await read()).toMatchObject({ checked: 'none' })
    expect((await read()).meta.studyNote).toBeUndefined()
    expect((await places()).polishing).toBeUndefined()
    await call('POST', `/api/library/study-trash/${encodeURIComponent(gone.id)}/restore`)
    expect((await knowledge()).list).toEqual(['planar'])
    expect((await read()).meta.studyNote).toBe('book')
    // 지운 동안 확인한 노트는 되살려도 개념노트다
    const again = await call<{ id: string }>('DELETE', '/api/library/study/book')
    const head0 = await call<{ headHash: string }>('GET', `/api/researches/_library/docs/body?doc=${encodeURIComponent(NOTE)}`)
    await call('PATCH', '/api/researches/_library/docs/head', { doc: NOTE, patch: { review: 'ok' }, baseHash: head0.headHash })
    await call('POST', `/api/library/study-trash/${encodeURIComponent(again.id)}/restore`)
    expect(head(FILE).study_note).toBeUndefined()
    expect((await knowledge()).list.sort()).toEqual([NOTE, 'planar'])
  })

  it('프로젝트로 옮기면 확인 전 연구노트가 되고 공부의 표시는 가져가지 않는다', async () => {
    await polish()
    const root = makeRepo(`study-${path.basename(lib)}`, false)
    fs.mkdirSync(path.join(root, 'workbench'), { recursive: true }); fs.writeFileSync(path.join(root, 'workbench/research.yaml'), 'title: Study project\n')
    const { id: rid } = await call<{ id: string }>('POST', '/api/researches', { path: root })
    const to = { rid, group: null }, moved = await call<DocMoved>('POST', MOVE, { doc: NOTE, to, plan: (await preview(to)).plan })
    const yaml = YAML.parse(fs.readFileSync(path.join(root, path.dirname(moved.doc), 'note.yaml'), 'utf8'))
    expect(yaml).toMatchObject({ name: 'Kempe chain' })
    expect(yaml.study_note ?? yaml.checked).toBeUndefined()
  })
})
