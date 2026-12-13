import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import type { ConceptMissing, ConceptRelinked, ConceptRelinkUndone } from '@rw/core/contract/concepts'
import { firstSentence } from './knowledge.js'
import { bodyHash } from './conceptNotes.js'
import { relinkBody, relinkRaw } from './conceptRelink.js'
import { topicKey } from './knowledge.js'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()
const LONG = 'A sentence with enough actual prose to pass the forty character empty note threshold.'
let lib: string
const file = (id: string) => path.join(lib, 'concepts', `${id}.md`)
const note = (id: string, extra: Record<string, unknown>, body: string) => fs.writeFileSync(file(id), `---\n${YAML.stringify({ title: id, ...extra })}---\n${body}`)
const missing = async (name: string) => {
  const r = await app.inject({ url: `/api/concepts/missing?name=${encodeURIComponent(name)}` })
  expect(r.statusCode).toBe(200)
  return r.json<ConceptMissing>()
}
const hashes = (m: ConceptMissing) => Object.fromEntries(m.concepts.map((c) => [c.id, c.hash]))

beforeAll(() => {
  lib = path.join(tmp, 'relink-library')
  fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
  note('kempe-chain-md', { title: 'Kempe chain', aliases: ['Kempe chains'] }, `## Definition\n\nA Kempe chain is a maximal connected two-colored subgraph. It is used in $1.5$ proofs.\n`)
  note('planar', { title: 'Planar', checked: { at: '2026-10-01', hash: bodyHash(`${LONG} A [[Kempe recoloring]] step and [[Kempe recoloring|that move]] and [[Kempe recoloring#Proof]].`) } },
    `${LONG} A [[Kempe recoloring]] step and [[Kempe recoloring|that move]] and [[Kempe recoloring#Proof]].`)
  note('coloring', { title: 'Coloring', related: ['Kempe recoloring', 'Planar'] }, `${LONG} Only the front matter links here.`)
  note('frozen', { title: 'Frozen', locked: true }, `${LONG} [[Kempe recoloring]]`)
  note('elsewhere', { title: 'Elsewhere' }, `${LONG} [[Other ghost]]`)
  fs.mkdirSync(path.join(repo, 'workbench/notes/relink-uses'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'workbench/notes/relink-uses/note.yaml'), 'name: Relink uses\n')
  fs.writeFileSync(path.join(repo, 'workbench/notes/relink-uses/note.md'), 'We recolor along a [[Kempe recoloring]] path.\n')
  app.registry.setLibrary(lib)
})

describe('링크 바꾸기 (글)', () => {
  const key = topicKey('Kempe recoloring')
  it('보이는 글은 그대로, 절은 버리지 않고, 코드 · 그림은 건드리지 않는다', () => {
    expect(relinkBody('[[Kempe recoloring]] [[kempe  Recoloring|alias]] [[Kempe recoloring#Sec]] [[Kempe recoloring#Sec|al]]', key, 'Kempe chain').text)
      .toBe('[[Kempe chain|Kempe recoloring]] [[Kempe chain|alias]] [[Kempe chain#Sec|Kempe recoloring]] [[Kempe chain#Sec|al]]')
    // 경로 꼴은 이름만 보이는 글로
    expect(relinkBody('[[Concepts/Kempe recoloring.md]]', key, 'Kempe chain').text).toBe('[[Kempe chain|Kempe recoloring]]')
    expect(relinkBody('![[Kempe recoloring]] `[[Kempe recoloring]]`\n```\n[[Kempe recoloring]]\n```\n[[Other]]', key, 'K').count).toBe(0)
  })
  it('머리말 related의 이름도 새 제목으로, 다른 칸과 본문 바이트는 그대로', () => {
    const raw = '---\ntitle: X\nrelated:\n  - "[[Kempe recoloring]]"\n  - Planar\naliases: [Y]\n---\nBody [[Kempe recoloring]]\n'
    const next = relinkRaw(raw, 'x', key, 'Kempe chain')
    expect(YAML.parse(next.split('---\n')[1]!)).toEqual({ title: 'X', related: ['[[Kempe chain]]', 'Planar'], aliases: ['Y'] })
    expect(next.endsWith('---\nBody [[Kempe chain|Kempe recoloring]]\n')).toBe(true)
  })
  it('한 줄 요약은 첫 문장 (수식 안의 마침표는 끝이 아니다)', () => {
    expect(firstSentence('Graphs with $x.y$ dots. Second one.')).toBe('Graphs with $x.y$ dots.')
    expect(firstSentence('A graph $G_1$ is **planar** when *drawn* with `code`. Next.')).toBe('A graph $G_1$ is planar when drawn with code.')
    expect(firstSentence(undefined)).toBe('')
  })
})

describe('없는 개념노트 API', () => {
  it('가리키는 곳은 개념노트와 프로젝트 노트로 세고, 비슷한 노트는 이름 trigram으로', async () => {
    const m = await missing('Kempe recoloring')
    expect(m.note).toBeNull()
    expect(m.concepts.map((c) => c.id)).toEqual(['coloring', 'frozen', 'planar'])
    expect(m.concepts.find((c) => c.id === 'frozen')!.locked).toBe(true)
    expect(m.projectNotes).toBe(1)
    expect(m.similar[0]).toMatchObject({ id: 'kempe-chain-md', title: 'Kempe chain', format: 'md', summary: 'A Kempe chain is a maximal connected two-colored subgraph.' })
    // 있는 이름(다른 이름)은 그 노트를 돌려준다
    expect((await missing('Kempe chains')).note?.id).toBe('kempe-chain-md')
  })

  it('하나라도 그 사이 바뀌었으면 409로 아무것도 쓰지 않는다', async () => {
    const m = await missing('Kempe recoloring')
    // 맨 끝에 대 보는 노트(planar)가 바뀌어도 앞 노트(coloring)는 쓰지 않는다: 쓰기 전에 모두 대 본다
    const before = fs.readFileSync(file('coloring'), 'utf8')
    const planar = fs.readFileSync(file('planar'), 'utf8')
    fs.appendFileSync(file('planar'), '\nedited elsewhere\n')
    const r = await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Kempe recoloring', to: 'kempe-chain-md', notes: hashes(m) } })
    expect(r.statusCode).toBe(409)
    expect(fs.readFileSync(file('coloring'), 'utf8')).toBe(before)
    fs.writeFileSync(file('planar'), planar)
  })

  it('잠긴 노트는 건너뛰고, 확인함은 다시 적지 않고, 되돌리기는 그 사이 바뀐 노트를 건너뛴다', async () => {
    const m = await missing('Kempe recoloring')
    const original = { planar: fs.readFileSync(file('planar'), 'utf8'), coloring: fs.readFileSync(file('coloring'), 'utf8'), frozen: fs.readFileSync(file('frozen'), 'utf8') }
    const r = await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Kempe recoloring', to: 'kempe-chain-md', notes: hashes(m) } })
    expect(r.statusCode).toBe(200)
    const out = r.json<ConceptRelinked>()
    expect(out).toMatchObject({ title: 'Kempe chain', changed: ['coloring', 'planar'], locked: ['frozen'], unchanged: [], failed: [] })
    expect(fs.readFileSync(file('frozen'), 'utf8')).toBe(original.frozen)
    const planar = fs.readFileSync(file('planar'), 'utf8')
    // 링크는 파일 이름으로 잇는다 (명세 86 PR 3)
    expect(planar).toContain('[[kempe-chain-md|Kempe recoloring]] step and [[kempe-chain-md|that move]] and [[kempe-chain-md#Proof|Kempe recoloring]].')
    expect(YAML.parse(planar.split('---\n')[1]!).checked.hash).toBe(YAML.parse(original.planar.split('---\n')[1]!).checked.hash)
    expect((await app.inject({ url: '/api/concepts/planar' })).json().checked).toBe('changed')
    expect(fs.readFileSync(file('coloring'), 'utf8')).toContain('- kempe-chain-md\n')
    // 프로젝트 노트는 그대로라 아직 가리킨다
    expect((await missing('Kempe recoloring')).projectNotes).toBe(1)
    expect((await missing('Kempe recoloring')).concepts.map((c) => c.id)).toEqual(['frozen'])

    // 되돌리기: coloring은 그 사이 또 바뀌어 건너뛴다
    fs.appendFileSync(file('coloring'), '\nanother edit\n')
    const u = await app.inject({ method: 'POST', url: '/api/concepts/relink/undo', payload: { undo: out.undo } })
    expect(u.statusCode).toBe(200)
    expect(u.json<ConceptRelinkUndone>()).toEqual({ restored: ['planar'], skipped: ['coloring'], failed: [] })
    expect(fs.readFileSync(file('planar'), 'utf8')).toBe(original.planar)
    // 한 번 되돌린 표는 다시 쓰지 못한다
    expect((await app.inject({ method: 'POST', url: '/api/concepts/relink/undo', payload: { undo: out.undo } })).statusCode).toBe(404)
  })

  it('없는 노트로는 바꾸지 않고, 그 사이 그 이름의 노트가 생겼으면 409', async () => {
    const m = await missing('Other ghost')
    // 링크로 쓸 수 없는 파일 이름 · 메모 파일은 받지 않는다
    note('A#B', { title: 'Odd' }, LONG)
    expect((await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Other ghost', to: 'concepts/A#B', notes: hashes(m) } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Other ghost', to: 'planar', notes: { 'planar.memo': 'x' } } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Other ghost', to: 'no-such', notes: hashes(m) } })).statusCode).toBe(404)
    note('ghost', { title: 'Other ghost' }, LONG)
    expect((await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Other ghost', to: 'planar', notes: hashes(m) } })).statusCode).toBe(409)
  })
})

describe('제목 바꾸기 (명세 58)', () => {
  const rename = (id: string, title: string, baseHash: string) => app.inject({ method: 'POST', url: `/api/concepts/${id}/title`, payload: { title, baseHash } })
  const hashOfNote = async (id: string) => (await app.inject({ url: `/api/concepts/${id}` })).json<{ hash: string }>().hash

  it('옛 제목은 별칭으로 남아 옛 링크가 이어지고, 옛 이름의 링크를 새 제목으로 바꿀 수 있다', async () => {
    note('euler', { title: 'Euler number' }, `${LONG}`)
    note('uses-euler', { title: 'Uses Euler' }, `${LONG} See [[Euler number]] and [[Euler number#Proof|the proof]].`)
    const r = await rename('euler', 'Euler characteristic', await hashOfNote('euler'))
    expect(r.statusCode).toBe(200)
    expect(r.json().meta).toMatchObject({ title: 'Euler characteristic', aliases: ['Euler number'] })
    expect(fs.readFileSync(file('euler'), 'utf8').split('---\n')[2]).toBe(LONG)
    // 옛 이름은 그 노트로 간다
    const m = await missing('Euler number')
    expect(m.note?.id).toBe('euler')
    expect(m.concepts.map((c) => c.id)).toEqual(['uses-euler'])
    // 옛 이름이 그 노트 자신의 별칭이라 바꾸기가 된다
    const out = await app.inject({ method: 'POST', url: '/api/concepts/relink', payload: { from: 'Euler number', to: 'euler', notes: hashes(m) } })
    expect(out.statusCode).toBe(200)
    expect(fs.readFileSync(file('uses-euler'), 'utf8')).toContain('[[euler|Euler number]] and [[euler#Proof|the proof]]')
  })

  it('별칭이던 이름을 제목으로 올리면 별칭에서 빼고, 다른 노트의 이름 · 잠긴 노트 · 링크에 못 쓰는 글자는 거절한다', async () => {
    note('genus', { title: 'Genus', aliases: ['genus of a surface'] }, LONG)
    const r = await rename('genus', 'Genus of a surface', await hashOfNote('genus'))
    expect(r.json().meta).toMatchObject({ title: 'Genus of a surface', aliases: ['Genus'] })
    expect((await rename('genus', 'Kempe chains', await hashOfNote('genus'))).statusCode).toBe(409)
    expect((await rename('genus', 'A#B', await hashOfNote('genus'))).statusCode).toBe(400)
    expect((await rename('genus', 'Genus', 'stale')).statusCode).toBe(409)
    expect((await rename('frozen', 'Frozen solid', await hashOfNote('frozen'))).statusCode).toBe(423)
  })

  it('본문 맨 앞의 "# 옛 제목" 줄도 새 제목으로 바꾸고, 확인함은 그대로 둔다 (명세 83)', async () => {
    note('kuratowski', { title: 'Kuratowski theorem' }, `# Kuratowski theorem\n\n${LONG}`)
    const h = await hashOfNote('kuratowski')
    // 사용자 확인은 노트 문서 경로(docs/head, 명세 70)로 고른다
    const ok = await app.inject({ method: 'PATCH', url: '/api/researches/_library/docs/head', payload: { doc: 'kuratowski', patch: { review: 'ok' }, baseHash: h } })
    expect(ok.json().review).toBe('ok')
    const r = await rename('kuratowski', "Kuratowski's theorem", ok.json().headHash)
    expect(r.json().body).toBe(`# Kuratowski's theorem\n\n${LONG}`)
    expect(r.json().checked).toBe('ok')
    // 되돌리기도 제목 줄을 옛 제목으로 돌려놓는다
    const back = await app.inject({ method: 'POST', url: '/api/concepts/kuratowski/title', payload: { title: 'Kuratowski theorem', baseHash: r.json().hash, aliases: [] } })
    expect(back.json().body).toBe(`# Kuratowski theorem\n\n${LONG}`)
    expect(back.json().checked).toBe('ok')
    // 맨 앞 줄이 다른 글이면 본문은 그대로
    note('wagner', { title: 'Wagner theorem' }, `# Minors\n\n${LONG}`)
    const w = await rename('wagner', "Wagner's theorem", await hashOfNote('wagner'))
    expect(w.json().body).toBe(`# Minors\n\n${LONG}`)
  })

  it('되돌리기는 제목과 별칭을 바꾸기 전 그대로 돌려놓는다 (명세 83)', async () => {
    note('betti', { title: 'Betti number', aliases: ['b_k'] }, LONG)
    const r = await rename('betti', 'Betti numbers', await hashOfNote('betti'))
    expect(r.json().meta).toMatchObject({ title: 'Betti numbers', aliases: ['b_k', 'Betti number'] })
    const back = await app.inject({ method: 'POST', url: '/api/concepts/betti/title', payload: { title: 'Betti number', baseHash: r.json().hash, aliases: ['b_k'] } })
    expect(back.statusCode).toBe(200)
    expect(back.json().meta).toMatchObject({ title: 'Betti number', aliases: ['b_k'] })
    // 별칭을 비우면 aliases 줄을 지운다
    note('chi', { title: 'Chi', aliases: ['x'] }, LONG)
    const empty = await app.inject({ method: 'POST', url: '/api/concepts/chi/title', payload: { title: 'Chi', baseHash: await hashOfNote('chi'), aliases: [] } })
    expect(empty.json().meta.aliases).toEqual([])
    expect(fs.readFileSync(file('chi'), 'utf8')).not.toContain('aliases')
  })

  it('점검의 같은 이름: 두 노트가 같은 이름을 가지면 세고, 링크가 여는 노트를 알린다', async () => {
    note('torus-a', { title: 'Torus' }, LONG)
    note('torus-b', { title: 'Ring torus', aliases: ['torus'] }, LONG)
    note('pg-a', { title: 'Planar graph', aliases: ['PG'] }, LONG)
    note('pg-b', { title: 'Projective geometry', aliases: ['PG'] }, LONG)
    const brief = (await app.inject({ url: '/api/concepts/brief' })).json()
    const same = brief.check.sameNames.find((s: { name: string }) => topicKey(s.name) === topicKey('Torus'))
    expect(same).toEqual({ name: 'Torus', to: 'torus-a', notes: [{ id: 'torus-a', title: 'Torus', as: 'title' }, { id: 'torus-b', title: 'Ring torus', as: 'alias' }] })
    // 별칭끼리 겹치면 별칭의 글자 그대로 (「PG」가 「pg」로 보이지 않게)
    expect(brief.check.sameNames.find((s: { name: string }) => topicKey(s.name) === topicKey('PG')).name).toBe('PG')
  })
})
