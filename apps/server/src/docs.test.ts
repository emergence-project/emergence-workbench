// 노트 문서 (명세 70): 개념노트와 프로젝트 마크다운 노트가 같은 경로 · 같은 모양으로 동작한다
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { app, R, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../fixtures/knowledge')
const RID = R.split('/').pop()!
let noteDoc = ''

beforeAll(async () => {
  const lib = path.join(tmp, 'docs-library')
  fs.cpSync(path.join(fixtures, 'library'), lib, { recursive: true })
  app.registry.setLibrary(lib)
  expect((await app.inject({ method: 'POST', url: `${R}/notes`, payload: { kind: 'note', name: 'Doc parity' } })).statusCode).toBe(200)
  const notes = (await app.inject({ method: 'GET', url: `${R}/notes` })).json().notes as { file: string; title: string }[]
  noteDoc = notes.find((n) => n.title === 'Doc parity')!.file
})

const url = (rid: string, p: string) => `/api/researches/${rid}/docs${p}`
const get = async (rid: string, doc: string) => app.inject({ method: 'GET', url: url(rid, `/body?doc=${encodeURIComponent(doc)}`) })
const put = async (rid: string, doc: string, body: string, baseHash: string) => app.inject({ method: 'PUT', url: url(rid, '/body'), payload: { doc, body, baseHash } })
const head = async (rid: string, doc: string, patch: Record<string, unknown>, baseHash: string) => app.inject({ method: 'PATCH', url: url(rid, '/head'), payload: { doc, patch, baseHash } })

describe.each([
  { kind: 'concept', rid: LIBRARY_RID, doc: () => 'discharging-method' },
  { kind: 'note', rid: RID, doc: () => noteDoc },
])('노트 문서: $kind', ({ kind, rid, doc }) => {
  it('읽기 · 본문 고치기 · 머리말(이름 · 요약 · 사용자 확인 · 잠금)이 같은 모양으로 동작한다', async () => {
    const d0 = (await get(rid, doc())).json()
    expect(d0).toMatchObject({ rid, kind, locked: false })
    expect(d0.file).toBeTruthy()

    const wrote = await put(rid, doc(), `${d0.body}\n\nZebrafinch paragraph ${kind}.\n`, d0.hash)
    expect(wrote.statusCode).toBe(200)
    expect(wrote.json().body).toContain('Zebrafinch paragraph')
    expect((await put(rid, doc(), 'stale', d0.hash)).statusCode).toBe(409)

    const named = await head(rid, doc(), { title: `Renamed ${kind}`, summary: 'One line.', review: 'ok' }, wrote.json().headHash)
    expect(named.statusCode).toBe(200)
    expect(named.json()).toMatchObject({ title: `Renamed ${kind}`, summary: 'One line.', review: 'ok' })
    // 개념노트는 이름을 바꾸면 본문 첫 줄 「# 옛 제목」도 바뀐다 (명세 83). 프로젝트 노트 본문은 그대로
    expect(named.json().body).toBe(kind === 'concept' ? wrote.json().body.replace(/^# [^\n]*/, `# Renamed ${kind}`) : wrote.json().body)

    const edited = await put(rid, named.json().doc, `${named.json().body}More.\n`, named.json().hash)
    expect(edited.json().review).toBe('changed')

    const locked = await head(rid, edited.json().doc, { locked: true, summary: null }, edited.json().headHash)
    expect(locked.json()).toMatchObject({ locked: true })
    expect(locked.json().summary).toBeUndefined()
    expect((await put(rid, locked.json().doc, 'x', locked.json().hash)).statusCode).toBe(423)
    const open = await head(rid, locked.json().doc, { locked: false }, locked.json().headHash)
    expect(open.json().locked).toBe(false)
  })

  it('찾기 · 링크 수 · 지우기 · 되살리기', async () => {
    const found = (await app.inject({ method: 'GET', url: '/api/docs/search?q=zebrafinch' })).json().items as { rid: string; kind: string; hits: { text: string }[] }[]
    expect(found.find((f) => f.rid === rid && f.kind === kind)?.hits[0]?.text).toContain('Zebrafinch')

    const links = await app.inject({ method: 'GET', url: url(rid, `/backlinks?doc=${encodeURIComponent(doc())}`) })
    expect(typeof links.json().count).toBe('number')

    const del = await app.inject({ method: 'DELETE', url: url(rid, `?doc=${encodeURIComponent(doc())}`) })
    expect(del.statusCode).toBe(200)
    expect((await get(rid, doc())).statusCode).toBe(404)
    const trash = (await app.inject({ method: 'GET', url: url(rid, '/trash') })).json().items as { id: string }[]
    expect(trash.map((x) => x.id)).toContain(del.json().id)
    const back = await app.inject({ method: 'POST', url: url(rid, `/trash/${del.json().id}/restore`) })
    expect(back.json().doc).toBe(doc())
    expect((await get(rid, doc())).json().body).toContain('Zebrafinch')
  })
})

describe('제목을 파일 이름으로 쓰는 개념노트 (id가 경로)', () => {
  it.each(['concepts/Vertex cover', 'Algebra/Lie group'])('%s: 지우면 파일이 휴지통으로 가고, 되살리면 같은 id로 돌아온다', async (id) => {
    const file = path.join(tmp, 'docs-library', `${id}.md`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `---\ntitle: ${id.split('/').pop()}\n---\nBody of the note.\n`)
    expect((await get(LIBRARY_RID, id)).json().file).toBe(`${id}.md`)
    const del = await app.inject({ method: 'DELETE', url: url(LIBRARY_RID, `?doc=${encodeURIComponent(id)}`) })
    expect(del.statusCode).toBe(200)
    expect(fs.existsSync(file)).toBe(false)
    expect((await get(LIBRARY_RID, id)).statusCode).toBe(404)
    const back = await app.inject({ method: 'POST', url: url(LIBRARY_RID, `/trash/${del.json().id}/restore`) })
    expect(back.json().doc).toBe(id)
    expect(fs.readFileSync(file, 'utf8')).toContain('Body of the note.')
  })
})

describe('개념노트 이름 바꾸기는 제목 바꾸기(명세 58)와 같다', () => {
  const meta = async (id: string) => (await app.inject({ method: 'GET', url: `/api/concepts/${id}` })).json().meta as { title: string; aliases: string[] }
  it('옛 제목을 별칭으로 남기고, 다른 노트의 이름이면 409, 잠긴 노트는 423', async () => {
    const id = 'planar-graph'
    const d0 = (await get(LIBRARY_RID, id)).json()
    const old = d0.title as string
    const taken = await head(LIBRARY_RID, id, { title: (await meta('graph-coloring')).title }, d0.headHash)
    expect(taken.statusCode).toBe(409)

    const named = await head(LIBRARY_RID, id, { title: 'Plane graph' }, d0.headHash)
    expect(named.statusCode).toBe(200)
    expect(await meta(id)).toMatchObject({ title: 'Plane graph', aliases: expect.arrayContaining([old]) })
    // 옛 이름으로 되돌리면 그 별칭은 빠지고 새로 쓴 이름이 별칭이 된다
    const back = await head(LIBRARY_RID, id, { title: old }, named.json().headHash)
    const m = await meta(id)
    expect(m.title).toBe(old)
    expect(m.aliases).toContain('Plane graph')
    expect(m.aliases).not.toContain(old)

    const locked = (await head(LIBRARY_RID, id, { locked: true }, back.json().headHash)).json()
    expect((await head(LIBRARY_RID, id, { title: 'Plane graph 2' }, locked.headHash)).statusCode).toBe(423)
    expect((await head(LIBRARY_RID, id, { title: 'Bad [name]' }, locked.headHash)).statusCode).toBe(400)
    await head(LIBRARY_RID, id, { locked: false }, locked.headHash)
  })
})

describe('잠금은 다른 길에도 걸린다', () => {
  it('잠긴 노트는 원고 편집기의 저장도 423', async () => {
    const d = (await get(RID, noteDoc)).json()
    const locked = (await head(RID, noteDoc, { locked: true }, d.headHash)).json()
    const part = (await app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent(noteDoc)}` })).json()
    expect((await app.inject({ method: 'PUT', url: `${R}/manuscript/part`, payload: { file: noteDoc, content: 'x', baseHash: part.hash } })).statusCode).toBe(423)
    await head(RID, noteDoc, { locked: false }, locked.headHash)
  })

  it('.tex 노트는 이 경로로 다루지 않는다 (400)', async () => {
    const tex = ((await app.inject({ method: 'GET', url: `${R}/notes` })).json().notes as { file: string; format: string }[]).find((n) => n.format === 'tex')!
    expect((await get(RID, tex.file)).statusCode).toBe(400)
  })
})

describe('[@ 인용 찾기', () => {
  it('프로젝트 노트 편집기는 프로젝트 bib의 키를 앞에, 라이브러리 bib을 뒤에 함께 보인다 (명세 70 10번)', async () => {
    const wb = app.registry.get(RID)
    const repo = path.dirname(wb.root)
    const listed = wb.readResearch().sources.bib
    const bibFile = path.join(repo, listed[0] ?? 'zz-docs-test.bib')
    const before = fs.existsSync(bibFile) ? fs.readFileSync(bibFile, 'utf8') : ''
    fs.writeFileSync(bibFile, `${before}\n@article{zebrafinchProject2024, title = {Zebrafinch project paper}, author = {Sample, Bea}, year = {2024}}\n`)
    const keys = async (q: string) => (await app.inject({ url: `/api/concepts/bib?${q}` })).json().items.map((e: { key: string }) => e.key) as string[]
    const library = await keys('q=')
    expect(library).not.toContain('zebrafinchProject2024')
    const both = await keys(`q=&rid=${RID}`)
    expect(both).toContain('zebrafinchProject2024')
    expect(library.length).toBeGreaterThan(0)
    expect(both.indexOf('zebrafinchProject2024')).toBeLessThan(both.indexOf(library[0]!))
    expect(await keys(`q=zebrafinch&rid=${RID}`)).toEqual(['zebrafinchProject2024'])
  })
})
