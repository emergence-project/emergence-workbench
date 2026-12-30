// 개념노트의 새 글은 확인하지 않은 노트에서도 단위(성질 하나)마다 제안으로 남고, 어떤 차례로 승인해도 쓴 차례로 놓인다 (12/28 피드백 「개념노트 성질별 제안 카드」)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CONCEPT_TEMPLATE } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'

const P = ['1. **Monotone.** A.\n\n**Proof.** pa ∎', '2. **Clique bound.** B, then\n\n$$\nx \\ge m.\n$$\n\n**Proof.** pb ∎', '3. **Greedy.** C.\n\n**Proof.** pc ∎']
/** 성질과 증명의 빈 자리가 있는 노트 (12/30 전의 기본 틀) */
const BLANK = '## Definition\n\n## Properties\n\n1. \n\n**Proof.** ∎\n\n## Examples\n'
const HEAD = '---\ntitle: Colors\n---\n'
const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]

describe('개념노트의 새 글은 단위마다 제안 하나', () => {
  let tmp: string, file: string, app: ReturnType<typeof buildApp>
  const read = () => fs.readFileSync(file, 'utf8'), body = () => read().slice(HEAD.length)
  const put = (s: string) => fs.writeFileSync(file, HEAD + s)
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload })
  const write = async (edits: object[], chat = 'c1') => { const r = await post('/api/agent-edits/write', { target: { kind: 'concept', id: 'colors' }, baseHash: hashOf(read()), edits, agent: 'claude', chat }); expect(r.statusCode).toBe(200); return r.json() }
  const list = async () => (await app.inject({ url: '/api/agent-edits?scope=library' })).json().suggestions as { id: string; before: string; after: string; reason?: string; add?: { seq: number } }[]
  const take = async (id: string, more: object = {}) => (await post('/api/agent-edits/suggestions', { id, take: true, ...more })).statusCode
  const fill = (chat?: string) => write([{ old: '1. \n\n**Proof.** ∎', new: P.join('\n\n'), reason: '성질을 채움' }], chat)

  beforeEach(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-parts-'))
    fs.mkdirSync(path.join(tmp, 'library/concepts'), { recursive: true })
    fs.mkdirSync(path.join(tmp, 'config'))
    fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${path.join(tmp, 'library')}\nresearches: []\n`)
    file = path.join(tmp, 'library/concepts/colors.md')
    put(BLANK)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
  })
  afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('파일은 그대로이고, 제목 · 식 · 증명이 한 제안이며 이유가 붙는다', async () => {
    const before = read()
    expect(await fill()).toMatchObject({ changes: 0, suggested: 3 })
    expect(read()).toBe(before)
    expect((await list()).map((s) => [s.before, s.after, s.reason])).toEqual(P.map((p) => ['## Properties', `## Properties\n\n${p}`, '성질을 채움']))
  })

  it.each(orders)('승인 차례 %i %i %i: 본문은 쓴 차례이고 빈 틀의 자리는 없어진다', async (...order) => {
    await fill()
    const ids = (await list()).map((s) => s.id)
    for (const k of order) expect(await take(ids[k]!)).toBe(200)
    expect(body()).toBe(`## Definition\n\n## Properties\n\n${P.join('\n\n')}\n\n## Examples\n`)
    expect(await list()).toEqual([])
  })

  it.each(orders)('빈 본문도 같다 (%i %i %i)', async (...order) => {
    put('')
    await write([{ old: '', new: P.join('\n\n') }])
    // 제목이 없으면 번호가 붙은 것끼리 나뉜다
    const ids = (await list()).map((s) => s.id)
    expect(ids).toHaveLength(3)
    for (const k of order) expect(await take(ids[k]!)).toBe(200)
    expect(body().trim()).toBe(P.join('\n\n'))
  })

  it('답을 쓰는 사이 고친 글로 승인한 뒤 같은 성질이 늦게 와도 본문은 그대로이고 제안으로만 남는다 (12/28)', async () => {
    await fill()
    const [s] = await list(), mine = '1. **Monotone.** My words.\n\n**Proof.** pa ∎'
    expect(await take(s!.id, { text: `## Properties\n\n${mine}`, seen: s!.after })).toBe(200)
    const saved = read()
    expect(saved).toContain(mine)
    expect(await write([{ old: mine, new: `${mine}\n\n1. **Monotone.** Late.\n\n**Proof.** late ∎` }])).toMatchObject({ suggested: 1 })
    expect(await write([{ old: 'My words.', new: 'Late words.' }])).toMatchObject({ suggested: 1 })
    expect(read()).toBe(saved)
  })

  it('나눠 보내도 앞의 제안이 남고, 같은 이름을 다시 보내면 갈음한다', async () => {
    for (const p of P) await write([{ old: '## Properties', new: `## Properties\n\n${p}` }])
    expect((await list()).map((s) => s.after.slice('## Properties\n\n'.length))).toEqual(P)
    const again = P[0]!.replace('A.', 'A again.')
    expect(await write([{ old: '## Properties', new: `## Properties\n\n${again}` }])).toMatchObject({ suggested: 1, replaced: 1 })
    expect((await list()).map((s) => s.after.slice('## Properties\n\n'.length))).toEqual([again, P[1], P[2]])
    // 다른 대화의 같은 이름은 갈음하지 않는다
    await write([{ old: '## Properties', new: '## Properties\n\n1. **Monotone.** Other.' }], 'c2')
    expect(await list()).toHaveLength(4)
  })

  it('고쳐서 승인하거나 승인한 글을 다시 고쳐도 남은 제안을 승인할 수 있다', async () => {
    await fill()
    const [a, b] = await list()
    expect(await take(a!.id, { text: a!.after.replace('pa ∎', 'mine ∎'), seen: a!.after })).toBe(200)
    fs.writeFileSync(file, read().replace('mine ∎', 'mine again ∎'))
    expect(await take(b!.id)).toBe(200)
    expect(await take((await list())[0]!.id)).toBe(200)
    expect(body()).toBe(`## Definition\n\n## Properties\n\n${P.join('\n\n').replace('pa ∎', 'mine again ∎')}\n\n## Examples\n`)
  })

  it('있던 문단의 고침에 이어 쓴 글도 바로 들어가지 않는다. 증명 없는 번호 목록에 더한 성질도 제안이다', async () => {
    put('## Properties\n\n1. One.\n\n2. Two.\n')
    const before = read()
    expect(await write([{ old: '2. Two.', new: '2. Two.\n\n3. Three.\n\n4. Four.' }])).toMatchObject({ changes: 0, suggested: 2 })
    expect(read()).toBe(before)
    for (const s of (await list()).reverse()) expect(await take(s.id)).toBe(200)
    expect(body().trim()).toBe('## Properties\n\n1. One.\n\n2. Two.\n\n3. Three.\n\n4. Four.')
    put('A text.\n')
    const kept = read()
    expect((await write([{ old: 'A text.', new: 'A better text.\n\nAnd more.' }])).suggested).toBe(1)
    expect(read()).toBe(kept)
  })

  it('맨 앞에 넣는 글과, 절이 다른 글을 한 번에', async () => {
    put('## Definition\n\nOld.\n\n## Examples\n')
    await write([{ old: '## Definition', new: '## Motivation\n\nWhy.\n\n## Definition' }, { old: '## Examples', new: '## Examples\n\n**Example 1.** x\n\n**Example 2.** y' }])
    const all = await list()
    expect(all).toHaveLength(3)
    for (const s of [...all].reverse()) expect(await take(s.id)).toBe(200)
    expect(body().trim()).toBe('## Motivation\n\nWhy.\n\n## Definition\n\nOld.\n\n## Examples\n\n**Example 1.** x\n\n**Example 2.** y')
  })

  it.each([[0, 1, 2], [2, 1, 0]])('새 기본 틀을 에이전트가 채우면 요약은 제목 바로 아래, 더한 절은 Definition 뒤에 놓인다 (12/30, 명세 171) %i %i %i', async (...order) => {
    put(`# Colors\n\n${CONCEPT_TEMPLATE}`)
    await write([{ old: '## Definition', new: 'What it is.\n\n## Definition\n\nExact.' }, { old: '## Examples', new: '## Steps\n\nDo it.\n\n## Examples' }])
    const ids = (await list()).map((s) => s.id)
    expect(ids).toHaveLength(3)
    for (const k of order) expect(await take(ids[k]!)).toBe(200)
    expect(body().replace(/\n{3,}/g, '\n\n')).toBe('# Colors\n\nWhat it is.\n\n## Definition\n\nExact.\n\n## Steps\n\nDo it.\n\n## Examples\n\n## Applications\n')
  })

  // 정보 조각은 파일에 없는 글이라 새 문단을 붙일 자리가 아니다 (12/28 피드백 「수정 검토 › 제안 › 승인 (개념노트)」)
  describe.each(['잠긴 노트', '확인하지 않은 노트'])('첫 문단 앞의 새 문단도 승인된다 (%s)', (kind) => {
    const locked = kind === '잠긴 노트', head = locked ? HEAD.replace('\n---\n', '\nlocked: true\n---\n') : HEAD
    it.each([
      ['새 문단만', 'First.\n\nSecond.\n', 'First.', 'New.\n\nFirst.'],
      ['새 문단 둘과 첫 문단의 고침', 'First words here.\n\nSecond.\n', 'First words here.', 'New.\n\nMore.\n\nFirst words here now.'],
      ['첫 문단을 다른 글 둘로 바꿈', 'First.\n\nSecond.\n', 'First.', 'Alpha beta gamma\n\nDelta epsilon zeta'],
      ['문단 하나뿐인 본문을 다른 글 둘로 바꿈', 'First.\n', 'First.', 'Alpha beta gamma\n\nDelta epsilon zeta'],
      ['첫 문단과 같은 글이 또 있음', 'Same.\n\nSame.\n\nLast.\n', 'Same.\n\nSame.\n\nLast.', 'New.\n\nSame.\n\nSame.\n\nLast.'],
    ])('%s', async (_, text, old, next) => {
      fs.writeFileSync(file, head + text)
      expect((await write([{ old, new: next }])).suggested).toBeGreaterThan(0)
      expect(read()).toBe(head + text)
      expect((await list()).filter((s) => s.before.includes('concept-info') || s.after.includes('concept-info'))).toEqual([])
      if (locked) fs.writeFileSync(file, HEAD + text)
      for (let s = (await list())[0]; s; s = (await list())[0]) expect(await take(s.id)).toBe(200)
      expect(body().trim()).toBe(text.replace(old, next).trim())
    })
  })
})
