// 다른 프로젝트의 블록 찾기와 Mathlib 찾기 (명세 123 C11)
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { findBlocks } from '@rw/core/plugins/verification'
import type { VerificationAll } from '@rw/core/contract/verification'
import { app, makeRepo, useSampleApp } from '../../testkit.js'
import { declarations, searchMathlib } from './mathlib.js'
import { foundText } from './mcp.js'

useSampleApp()

const block = (title: string, label: string, tag = '') => `> [!lemma] ${title}\n> Body of ${title}\n${tag && `> #${tag}\n`}<!-- rw-claim: ${label} -->\n\n`
const put = (repo: string, note: string, text: string) => { const f = path.join(repo, `workbench/notes/${note}/note.md`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const add = async (repo: string) => (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json().id as string
const all = async () => (await app.inject({ method: 'GET', url: '/api/verification/all' })).json() as VerificationAll
let one = '', two = ''

beforeAll(async () => {
  const a = makeRepo('find-one'), b = makeRepo('find-two')
  put(a, 'n', `# N\n\n${block('Purity of states', 'aa111', 'entropy')}`)
  put(b, 'm', `# M\n\n${block('Mixing', 'bb222')}`)
  one = await add(a); two = await add(b)
  await app.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})

describe('범위 「모두」', () => {
  it('모든 프로젝트의 블록에 프로젝트가 붙는다', async () => {
    const got = (await all()).blocks
    expect(got.find((b) => b.label === 'aa111')).toMatchObject({ rid: one, project: expect.any(String), state: 'none' })
    expect(got.find((b) => b.label === 'bb222')).toMatchObject({ rid: two })
  })
  it('글 · 태그 · 개념노트의 다른 이름 · Lean 이름 · 조건으로 찾는다', async () => {
    const [a] = (await all()).blocks.filter((b) => b.label === 'aa111')
    const b = { ...a!, condition: 'finite dimension', lean: { name: 'States.purity_le', file: 'A.lean', statement: '', stage: 'proved' as const, assumes: [], axioms: [], at: '' } }
    const hit = (q: string) => findBlocks([b], q, { entropy: ['Entropy', '엔트로피'] }).length
    expect(['body purity', 'entropy', '엔트로피', 'purity_le', 'finite dimension', 'Purity 엔트로피'].map(hit)).toEqual([1, 1, 1, 1, 1, 1])
    expect(hit('purity mixing')).toBe(0)
  })
  it('에이전트에게는 상태와 조건을 말하고, 승인하지 않은 것에 기대지 말라고 알린다', async () => {
    const list = await all()
    expect(foundText(list, 'purity')).toMatch(/not checked by the user/)
    expect(foundText(list, 'purity')).toContain('aa111')
    expect(foundText(list, 'nothing like this')).toContain('No block')
  })
})

describe('Mathlib', () => {
  const src = 'import X\n\n/-- doc -/\n@[simp] theorem trace_mul_comm (A : Matrix m n R)\n    (B : Matrix n m R) : trace (A * B) = trace (B * A) := by\n  simp [secret]\n\nprotected lemma Foo.bar : 1 = 1 := rfl\n'
  it('선언의 이름과 문장만 읽고 증명은 뺀다', () => {
    expect(declarations(src)).toEqual([
      { kind: 'theorem', name: 'trace_mul_comm', line: 4, statement: '@[simp] theorem trace_mul_comm (A : Matrix m n R) (B : Matrix n m R) : trace (A * B) = trace (B * A)' },
      { kind: 'lemma', name: 'Foo.bar', line: 8, statement: 'protected lemma Foo.bar : 1 = 1' },
    ])
  })
  it('낱말이 모두 든 선언을 찾는다', async () => {
    const root = makeRepo('mathlib-like')
    fs.mkdirSync(path.join(root, 'Mathlib/A'), { recursive: true })
    fs.writeFileSync(path.join(root, 'Mathlib/A/B.lean'), src)
    expect(await searchMathlib(root, 'Trace comm')).toMatchObject({ total: 1, items: [{ name: 'trace_mul_comm', file: 'Mathlib/A/B.lean', line: 4 }] })
    expect((await searchMathlib(root, 'secret')).total).toBe(0)
    expect((await searchMathlib(root, '  ')).total).toBe(0)
  })
  it('다시 찾을 때 파일을 다시 읽지 않고, 바뀐 파일만 다시 읽는다', async () => {
    const root = makeRepo('mathlib-index'), at = (name: string) => path.join(root, 'Mathlib', name)
    fs.mkdirSync(path.join(root, 'Mathlib/A'), { recursive: true })
    fs.writeFileSync(at('A/B.lean'), src)
    fs.writeFileSync(at('C.lean'), 'theorem other_fact : 2 = 2 := rfl\n')
    const read = vi.spyOn(fs.promises, 'readFile')
    try {
      const names = async (q: string) => (await searchMathlib(root, q)).items.map((x) => x.name)
      expect(await names('trace comm')).toEqual(['trace_mul_comm'])
      expect(read).toHaveBeenCalledTimes(2)
      // Other words, and two searches at the same time: nothing is read again
      expect(await Promise.all([names('other'), names('foo.bar'), names('trace')])).toEqual([['other_fact'], ['Foo.bar'], ['trace_mul_comm']])
      expect(read).toHaveBeenCalledTimes(2)
      // A changed file is read again, alone, and the new declaration replaces the old one
      fs.writeFileSync(at('C.lean'), 'theorem other_fact_renamed (n : Nat) : n = n := rfl\n')
      expect(await names('other')).toEqual(['other_fact_renamed'])
      expect(read).toHaveBeenCalledTimes(3)
      expect(read.mock.calls.at(-1)![0]).toBe(at('C.lean'))
      // A new file is found, a removed file is forgotten
      fs.writeFileSync(at('A/D.lean'), 'lemma new_fact : 3 = 3 := rfl\n')
      fs.rmSync(at('C.lean'))
      expect([await names('new_fact'), await names('other')]).toEqual([['new_fact'], []])
      expect(read).toHaveBeenCalledTimes(4)
    } finally { read.mockRestore() }
  })
  it('받아 둔 것이 없으면 그렇다고 답한다', async () => {
    expect((await app.inject({ method: 'GET', url: `/api/researches/${one}/verification/mathlib?q=trace` })).json()).toEqual({ total: 0, items: [], missing: true })
  })
})

it('프로젝트 5개에 블록 2,500개가 있어도 바로 찾는다', async () => {
  for (let p = 0; p < 5; p++) {
    const repo = makeRepo(`find-many-${p}`)
    for (let k = 0; k < 25; k++) put(repo, `n${k}`, `# N${k}\n\n${Array.from({ length: 20 }, (_, j) => block(`B${p}x${k * 20 + j}`, `${'vwxyz'[p]}${String(k * 20 + j).padStart(4, '0')}`, `t${j}`)).join('')}`)
    await add(repo)
  }
  const t0 = performance.now(), first = await all(), t1 = performance.now(), list = await all(), t2 = performance.now(), hit = findBlocks(list.blocks, 'B3x77 t17', list.tagNames), t3 = performance.now()
  console.info(`블록 ${first.blocks.length}개: 처음 ${Math.round(t1 - t0)}ms · 다시 ${Math.round(t2 - t1)}ms · 찾기 ${Math.round(t3 - t2)}ms`)
  expect(hit).toHaveLength(1)
  expect(t1 - t0).toBeLessThan(15_000)
})
