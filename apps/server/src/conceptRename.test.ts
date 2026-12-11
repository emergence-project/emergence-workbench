// 개념노트 이름 바꾸기 (명세 83): 옛 제목을 다른 이름에 더해 [[옛 이름]] 링크가 계속 이어지고, 되돌리기 · 링크를 새 이름으로 · 같은 이름 점검
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { LIBRARY_RID } from '@rw/core'
import type { ConceptBrief, ConceptMissing, ConceptRelinked } from '@rw/core/contract/concepts'
import type { NoteDoc } from '@rw/core/contract/docs'
import { renamedAliases } from './docs.js'
import { app, R, tmp, useSampleApp } from './testkit.js'

useSampleApp()
const LONG = 'A sentence with enough actual prose to pass the forty character empty note threshold.'
let lib: string
const file = (id: string) => path.join(lib, 'concepts', `${id}.md`)
const note = (id: string, fm: Record<string, unknown>, body: string) => fs.writeFileSync(file(id), `---\n${YAML.stringify(fm)}---\n${body}`)
const frontOf = (id: string) => YAML.parse(fs.readFileSync(file(id), 'utf8').split('---\n')[1]!) as Record<string, unknown>
const url = (p: string) => `/api/researches/${LIBRARY_RID}/docs${p}`
const read = async (doc: string) => (await app.inject({ url: url(`/body?doc=${encodeURIComponent(doc)}`) })).json<NoteDoc>()
const head = async (doc: string, patch: Record<string, unknown>, baseHash: string) => app.inject({ method: 'PATCH', url: url('/head'), payload: { doc, patch, baseHash } })
const resolve = async (name: string) => (await app.inject({ url: `/api/concepts/resolve?name=${encodeURIComponent(name)}` })).json<{ note: { id: string } | null }>().note?.id ?? null

beforeAll(() => {
  lib = path.join(tmp, 'rename-library')
  fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
  note('berry', { title: 'Berry phase', aliases: ['geometric phase'] }, `${LONG}\n\n## Adiabatic loop\n\nText.\n`)
  note('uses-berry', { title: 'Uses Berry' }, `${LONG} See [[Berry phase]] and [[Berry phase#Adiabatic loop]].\n`)
  note('frozen', { title: 'Frozen note', locked: true }, `${LONG}\n`)
  note('no-title', {}, `${LONG}\n`)
  note('twin-a', { title: 'Twin A', aliases: ['twin'] }, `${LONG}\n`)
  note('twin-b', { title: 'twin' }, `${LONG}\n`)
  app.registry.setLibrary(lib)
})

describe('renamedAliases', () => {
  it('옛 제목을 더하고, 새 제목과 같은 다른 이름은 뺀다 (링크와 같은 key로)', () => {
    expect(renamedAliases(['geometric phase'], 'Berry phase', 'Berry 위상')).toEqual(['geometric phase', 'Berry phase'])
    expect(renamedAliases(['Berry 위상', 'x'], 'Berry phase', 'berry  위상')).toEqual(['x', 'Berry phase'])
    // 옛 제목이 이미 다른 이름에 있거나, 새 제목과 같은 key면 더하지 않는다
    expect(renamedAliases(['berry phase'], 'Berry phase', 'Berry 위상')).toEqual(['berry phase'])
    expect(renamedAliases([], 'Berry phase', 'berry phase')).toEqual([])
    // 머리말에 제목이 없던 노트는 파일 이름이 이미 링크를 받는다
    expect(renamedAliases([], null, 'New')).toEqual([])
  })
})

describe('개념노트 이름 바꾸기', () => {
  it('옛 제목이 다른 이름으로 남아 [[옛 이름]]이 같은 노트를 연다. 되돌리기는 옛 다른 이름 그대로', async () => {
    const d0 = await read('berry')
    const r = await head('berry', { title: 'Berry 위상' }, d0.headHash)
    expect(r.statusCode).toBe(200)
    expect(r.json<NoteDoc>().title).toBe('Berry 위상')
    expect(frontOf('berry').aliases).toEqual(['geometric phase', 'Berry phase'])
    expect(await resolve('Berry phase')).toBe('berry')
    expect(await resolve('Berry 위상')).toBe('berry')

    // 옛 이름을 링크한 개념노트: 이 노트로 이어지니 「아직 없는 노트」가 아니고, 링크를 새 이름으로 바꿀 수 있다
    const m = (await app.inject({ url: `/api/concepts/missing?name=${encodeURIComponent('Berry phase')}` })).json<ConceptMissing>()
    expect(m.note?.id).toBe('berry')
    expect(m.concepts.map((c) => c.id)).toEqual(['uses-berry'])
    const relinked = await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Berry phase', to: 'berry', notes: Object.fromEntries(m.concepts.map((c) => [c.id, c.hash])) } })
    expect(relinked.statusCode).toBe(200)
    expect(relinked.json<ConceptRelinked>().changed).toEqual(['uses-berry'])
    expect(fs.readFileSync(file('uses-berry'), 'utf8')).toContain('[[Berry 위상|Berry phase]] and [[Berry 위상#Adiabatic loop|Berry phase]]')

    const d1 = await read('berry')
    const back = await head('berry', { title: 'Berry phase', aliases: ['geometric phase'] }, d1.headHash)
    expect(back.statusCode).toBe(200)
    expect(frontOf('berry')).toMatchObject({ title: 'Berry phase', aliases: ['geometric phase'] })
  })

  it('그 사이 바뀐 노트는 409, 잠긴 노트는 423 (잠금을 같은 patch에 적은 되돌리기는 받는다)', async () => {
    const d0 = await read('berry')
    expect((await head('berry', { title: 'Stale' }, 'not-the-hash')).statusCode).toBe(409)
    expect(frontOf('berry').title).toBe(d0.title)

    const f = await read('frozen')
    expect((await head('frozen', { title: 'Thawed' }, f.headHash)).statusCode).toBe(423)
    expect(frontOf('frozen').title).toBe('Frozen note')
    const kept = await head('frozen', { title: 'Thawed', aliases: [], locked: true }, f.headHash)
    expect(kept.statusCode).toBe(200)
    expect(frontOf('frozen')).toMatchObject({ title: 'Thawed', locked: true })
    expect(frontOf('frozen').aliases).toBeUndefined()
  })

  it('제목이 없던 노트는 다른 이름을 더하지 않는다 (파일 이름이 링크를 받는다)', async () => {
    const d = await read('no-title')
    expect((await head('no-title', { title: 'Has title' }, d.headHash)).statusCode).toBe(200)
    expect(frontOf('no-title').aliases).toBeUndefined()
    expect(await resolve('no-title')).toBe('no-title')
  })

  it('프로젝트 노트는 다른 이름을 받지 않는다 (400)', async () => {
    expect((await app.inject({ method: 'POST', url: `${R}/notes`, payload: { kind: 'note', name: 'Alias guard' } })).statusCode).toBe(200)
    const notes = (await app.inject({ url: `${R}/notes` })).json().notes as { file: string; title: string }[]
    const doc = notes.find((n) => n.title === 'Alias guard')!.file
    const d = (await app.inject({ url: `${R}/docs/body?doc=${encodeURIComponent(doc)}` })).json<NoteDoc>()
    const r = await app.inject({ method: 'PATCH', url: `${R}/docs/head`, payload: { doc, patch: { aliases: ['x'] }, baseHash: d.headHash } })
    expect(r.statusCode).toBe(400)
  })
})

describe('점검: 같은 이름', () => {
  it('둘 이상의 노트가 같은 이름을 쓰면 묶음 하나, [[이름]]이 여는 노트를 앞에', async () => {
    const brief = (await app.inject({ url: '/api/concepts/brief?recent=1' })).json<ConceptBrief>()
    const twin = brief.check.sameNames.find((g) => g.name.toLowerCase() === 'twin')
    expect(twin).toBeTruthy()
    // 제목(twin-b)이 다른 이름(twin-a)보다 먼저: resolve와 같은 노트
    expect(twin!.notes).toEqual([
      { id: 'twin-b', title: 'twin', how: 'title', opens: true },
      { id: 'twin-a', title: 'Twin A', how: 'alias', opens: false },
    ])
    expect(await resolve('twin')).toBe('twin-b')
    // 이름을 바꾼 뒤 되돌린 노트는 같은 이름이 없다
    expect(brief.check.sameNames.some((g) => g.notes.some((n) => n.id === 'berry'))).toBe(false)
  })
})
