// 개념노트를 사본에서 고치고 반영하기 (명세 175 PR 2, C5)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { ConceptBrief, ConceptList } from '@rw/core/contract/concepts'
import type { DocBlocks, DocMoved, DocMovePlaces, DocMovePlan, DocTrashList } from '@rw/core/contract/docs'
import type { StudyBook, StudyBooks } from '@rw/core/contract/study'
import { beforeEach, expect, it } from 'vitest'
import YAML from 'yaml'
import { localDate } from './fsutil.js'
import { makeRepo, app, tmp, useSampleApp } from './testkit.js'

useSampleApp()
let lib: string
const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(lib, f)), { recursive: true }); fs.writeFileSync(path.join(lib, f), text) }
const text = (f: string) => fs.readFileSync(path.join(lib, f), 'utf8')
const head = (f: string): Record<string, unknown> => YAML.parse(text(f).split('---\n')[1]!)
const body = (f: string) => text(f).split('---\n').slice(2).join('---\n')
const files = () => Object.fromEntries(fs.readdirSync(lib, { recursive: true, encoding: 'utf8' }).filter((f) => !f.startsWith('.git') && fs.statSync(path.join(lib, f)).isFile()).sort().map((f) => [f, text(f)]))
const commit = () => { for (const a of [['add', '-A'], ['commit', '-qm', 'x']]) execFileSync('git', ['-c', 'user.name=Researcher', '-c', 'user.email=me@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: lib }) }
const call = async <T>(method: 'GET' | 'POST' | 'DELETE' | 'PATCH', url: string, payload?: object, status = 200, headers?: Record<string, string>): Promise<T> => {
  const r = await app.inject({ method, url, ...(payload && { payload }), ...(headers && { headers }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}

const MOVE = '/api/researches/_library/docs/move', FILE = 'concepts/planar.md', COPY = 'concepts/Planar graph (study copy)', COPY_FILE = `${COPY}.md`
const ONTO = { rid: '_library', group: null, onto: 'planar' }, AGENT = { 'x-rw-agent': 'claude-code' }
const BODY = '# Planar graph\n\nNo edges cross.\n\n> [!theorem] Euler\n> $V - E + F = 2$\n\n<!-- rw-claim: ab12c -->\n'
const make = (status = 200) => call<{ id: string; existed?: boolean }>('POST', '/api/library/study/book/copy', { concept: 'planar' }, status)
const places = () => call<DocMovePlaces>('GET', `${MOVE}?doc=${encodeURIComponent(COPY)}`)
const preview = (to: object = ONTO) => call<DocMovePlan>('POST', `${MOVE}/preview`, { doc: COPY, to })
const book = () => call<StudyBook>('GET', '/api/library/study/book')
const write = (f: string, add: string) => put(f, `${text(f)}${add}`)
const apply = async (status = 200) => { const at = await places(), p = await preview(); return call<DocMoved>('POST', MOVE, { doc: COPY, to: ONTO, plan: p.plan || 'none', body: at.polishing!.body }, status) }

beforeEach(async () => {
  lib = fs.mkdtempSync(path.join(tmp, 'study-copy-'))
  put('subjects.yaml', 'graph:\n  name: Graph Theory\n')
  put(FILE, `---\ntitle: Planar graph\naliases: [PG]\nsubjects: [graph]\n---\n${BODY}`)
  put('concepts/colour.md', '---\ntitle: Colouring\nsubjects: [graph]\n---\n# Colouring\n\nOf a [[Planar graph]].\n')
  put('study/book.yaml', 'title: Colouring book\nchapters:\n  - title: Five colours\n    concepts: [planar]\n')
  app.registry.setLibrary(lib)
  const d = await call<{ headHash: string }>('GET', '/api/researches/_library/docs/body?doc=planar')
  await call('PATCH', '/api/researches/_library/docs/head', { doc: 'planar', patch: { review: 'ok' }, baseHash: d.headHash })
})

it('사본은 본문이 같은 공부 노트이고, 사본을 고쳐도 개념노트와 지식은 그대로다', async () => {
  const before = text(FILE), list = async () => (await call<ConceptList>('GET', '/api/concepts/list?showEmpty=1')).items.map((x) => x.id).sort()
  expect(await make()).toEqual({ id: COPY })
  expect(body(COPY_FILE)).toBe(BODY)
  expect(head(COPY_FILE)).toMatchObject({ title: 'Planar graph', study_note: 'book', study_of: { id: 'planar' } })
  expect(head(COPY_FILE).checked).toBeUndefined()
  write(COPY_FILE, '\nEvery subgraph is planar.\n')
  expect(text(FILE)).toBe(before)
  expect(await list()).toEqual(['colour', 'planar'])
  // 장에는 원래 노트의 줄 하나이고, 그 줄이 사본을 안다
  const b = await book()
  expect(b.chapters[0]!.concepts).toMatchObject([{ id: 'planar', checked: 'ok', copy: COPY }])
  expect(b.loose).toBeUndefined()
  expect((await call<StudyBooks>('GET', '/api/library/study')).books[0]).toMatchObject({ polishing: 1 })
  // 다시 누르면 그 사본을 연다
  expect(await make()).toEqual({ id: COPY, existed: true })
})

it('사본이 있어도 [[이름]]과 블록은 원래 개념노트의 것이고, 같은 이름의 노트로 알리지 않는다', async () => {
  await make()
  for (const name of ['Planar graph', 'PG', 'planar']) expect(await call('GET', `/api/concepts/resolve?name=${encodeURIComponent(name)}`)).toMatchObject({ note: { id: 'planar' } })
  expect((await call<ConceptBrief>('GET', '/api/concepts/brief?detail=1')).check).toMatchObject({ sameNames: [] })
  // 사본을 연 화면이 제 블록을 찾게 사본의 블록도 주되, 이름으로 찾으면 원래 노트의 것이 먼저다
  const blocks = (await call<DocBlocks>('GET', '/api/researches/_library/docs/blocks')).blocks.filter((x) => x.note === 'Planar graph')
  expect(blocks.map((x) => x.doc)).toEqual(['planar', COPY])
})

it('반영하면 본문 · 확인한 날 · 장의 체크가 바뀌고 사본은 휴지통으로 가며, 되돌리면 모두 돌아온다', async () => {
  put(FILE, text(FILE).replace(/at: .*/, 'at: 2026-01-02'))
  await make()
  write(COPY_FILE, '\nEvery subgraph is planar.\n')
  const before = files(), at = await places(), p = await preview()
  expect(at.original).toEqual({ doc: 'planar', title: 'Planar graph', group: 'graph' })
  expect(at.here).toEqual({ rid: '_library', group: null, study: 'book' })
  expect(at.study).toEqual([{ id: 'book', title: 'Colouring book', no: 1 }])
  expect(p).toMatchObject({ text: { before: BODY, after: `${BODY}\nEvery subgraph is planar.\n` } })
  expect(files()).toEqual(before)
  const moved = await call<DocMoved>('POST', MOVE, { doc: COPY, to: ONTO, plan: p.plan, body: at.polishing!.body })
  expect(moved).toMatchObject({ rid: '_library', doc: 'planar', title: 'Planar graph' })
  expect(body(FILE)).toBe(`${BODY}\nEvery subgraph is planar.\n`)
  expect(head(FILE)).toMatchObject({ title: 'Planar graph', aliases: ['PG'], subjects: ['graph'], checked: { at: localDate() } })
  expect((await book()).chapters[0]!.concepts).toMatchObject([{ id: 'planar', checked: 'ok', done: true }])
  expect((await book()).chapters[0]!.concepts[0]!.copy).toBeUndefined()
  expect(fs.existsSync(path.join(lib, COPY_FILE))).toBe(false)
  expect((await call<DocTrashList>('GET', '/api/researches/_library/docs/trash')).items.map((x) => x.name)).toEqual(['Planar graph'])
  expect(await call('POST', '/api/docs/undo', { undo: moved.undo })).toMatchObject({ doc: COPY, skipped: [] })
  expect(files()).toEqual(before)
})

it('그사이 개념노트가 바뀌었으면 반영하지 않고 바뀐 글을 보이며, 본 뒤에는 반영한다', async () => {
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: lib })
  commit()
  await make()
  write(COPY_FILE, '\nFrom the copy.\n')
  write(FILE, '\nWritten elsewhere.\n')
  commit()
  const before = files(), p = await preview()
  expect(p).toMatchObject({ plan: '', changed: { was: BODY, now: `${BODY}\nWritten elsewhere.\n`, mine: `${BODY}\nFrom the copy.\n` } })
  expect(p.refuse).toContain('바뀌어 반영하지 않습니다')
  await apply(409)
  expect(files()).toEqual(before)
  const seen = (hash: string, status: number, headers?: Record<string, string>) => call('POST', '/api/library/study-copy/seen', { doc: COPY, hash }, status, headers)
  await seen(p.changed!.hash, 403, AGENT)
  // 본 뒤에 또 바뀌었으면 본 것으로 적지 않는다
  write(FILE, '\nAnd again.\n')
  await seen(p.changed!.hash, 409)
  await seen((await preview()).changed!.hash, 200)
  expect(body(COPY_FILE)).toBe(`${BODY}\nFrom the copy.\n`)
  await apply()
  expect(body(FILE)).toBe(`${BODY}\nFrom the copy.\n`)
})

it('git 기록에 바탕 글이 없어도 지금 글과 사본을 보인다', async () => {
  await make()
  write(FILE, '\nWritten elsewhere.\n')
  const p = await preview()
  expect(p.changed).toMatchObject({ now: `${BODY}\nWritten elsewhere.\n`, mine: BODY })
  expect(p.changed!.was).toBeUndefined()
})

it('창을 연 뒤 사본이나 개념노트가 바뀌었으면 반영하지 않는다', async () => {
  await make()
  const at = await places(), p = await preview(), go = (plan: string, seen?: string) => call('POST', MOVE, { doc: COPY, to: ONTO, plan, ...(seen && { body: seen }) }, 409)
  write(COPY_FILE, '\nLater words.\n')
  const before = files()
  await go(p.plan, at.polishing!.body)
  await go((await preview()).plan, at.polishing!.body)
  await go((await preview()).plan)
  expect(files()).toEqual(before)
  const again = await preview(), now = (await places()).polishing!.body
  write(FILE, '\nElsewhere.\n')
  const changed = files()
  await go(again.plan, now)
  expect(files()).toEqual(changed)
})

it('사본은 원래 개념노트로만 가고, 이름과 확인함은 사본에서 바꾸지 않으며, 에이전트는 반영하지 못한다', async () => {
  await make()
  const root = makeRepo(`copy-${path.basename(lib)}`, false)
  fs.mkdirSync(path.join(root, 'workbench'), { recursive: true }); fs.writeFileSync(path.join(root, 'workbench/research.yaml'), 'title: Study project\n')
  const { id: rid } = await call<{ id: string }>('POST', '/api/researches', { path: root })
  const before = files()
  for (const to of [{ rid: '_library', group: 'graph' }, { rid: '_library', group: null }, { rid, group: null }, { ...ONTO, onto: 'colour' }]) expect((await preview(to)).refuse).toContain('원래 개념노트에만')
  const d = await call<{ headHash: string }>('GET', `/api/researches/_library/docs/body?doc=${encodeURIComponent(COPY)}`)
  for (const patch of [{ review: 'ok' }, { title: 'Other name' }]) await call('PATCH', '/api/researches/_library/docs/head', { doc: COPY, patch, baseHash: d.headHash }, 409)
  await call('POST', MOVE, { doc: COPY, to: ONTO, plan: (await preview()).plan, body: (await places()).polishing!.body }, 403, AGENT)
  await call('POST', '/api/agent-moves', { rid: '_library', doc: COPY, to: ONTO, agent: 'claude', chat: 'c-1' }, 403)
  expect(files()).toEqual(before)
})

it('개념노트의 이름이 그사이 바뀌었으면 사본의 첫 줄도 지금 이름으로 반영한다', async () => {
  await make()
  write(COPY_FILE, '\nMore.\n')
  const d = await call<{ headHash: string }>('GET', '/api/researches/_library/docs/body?doc=planar')
  await call('PATCH', '/api/researches/_library/docs/head', { doc: 'planar', patch: { title: 'Plane graph' }, baseHash: d.headHash })
  await call('POST', '/api/library/study-copy/seen', { doc: COPY, hash: (await preview()).changed!.hash })
  await apply()
  expect(body(FILE)).toBe(`${BODY.replace('Planar graph', 'Plane graph')}\nMore.\n`)
})

it('원래 개념노트를 지웠으면 사본은 보통의 공부 노트처럼 분류로 옮긴다', async () => {
  await make()
  await call('DELETE', '/api/researches/_library/docs?doc=planar')
  const to = { rid: '_library', group: 'graph' }, at = await places(), p = await preview(to)
  expect(at.original).toBeUndefined()
  expect((await preview()).refuse).toContain('원래 개념노트가 없습니다')
  await call('POST', MOVE, { doc: COPY, to, plan: p.plan, body: at.polishing!.body })
  expect(head(COPY_FILE)).toMatchObject({ title: 'Planar graph', subjects: ['graph'] })
  expect(head(COPY_FILE).study_of ?? head(COPY_FILE).study_note).toBeUndefined()
  expect(await call('GET', '/api/concepts/resolve?name=Planar%20graph')).toMatchObject({ note: { id: COPY } })
})

it('잠긴 개념노트와 장에 없는 노트의 사본은 만들지 않고, 잠근 노트에는 반영하지 않는다', async () => {
  await call('POST', '/api/library/study/book/copy', { concept: 'colour' }, 409)
  await make()
  put(FILE, text(FILE).replace('title:', 'locked: true\ntitle:'))
  expect((await preview()).refuse).toContain('잠긴')
  fs.rmSync(path.join(lib, COPY_FILE))
  await make(423)
  expect(fs.existsSync(path.join(lib, COPY_FILE))).toBe(false)
})
