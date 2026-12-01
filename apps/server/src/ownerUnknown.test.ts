import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unknownOwnerBlocks } from './agentEdits.js'
import { buildApp } from './app.js'

// 주인을 모르는 문단은 제안으로 (12/1): 라이브러리가 git 저장소가 아니면 누가 쓴 문단인지 알 수 없으므로 사람 문단으로 본다.
// 에이전트가 쓴 뒤 수정 검토가 아직 기다리는 문단만 에이전트 것으로 알아 바로 고친다
describe('git 저장소가 아닌 라이브러리의 개념노트', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const file = () => path.join(lib, 'concepts', 'rough.md')
  const text = () => fs.readFileSync(file(), 'utf8')
  const hash = async () => (await app.inject({ method: 'GET', url: '/api/concepts/rough' })).json().hash as string
  const write = async (edits: { old: string; new: string; reason?: string }[]) => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'concept', id: 'rough' }, baseHash: await hash(), edits, agent: 'claude' } })
  const held = async () => (await app.inject({ method: 'GET', url: '/api/agent-edits/suggestions?scope=library' })).json().suggestions as { id: string; before: string; after: string }[]
  const review = async () => (await app.inject({ method: 'GET', url: '/api/agent-edits/review?key=concept:rough' })).json().review as { hash: string; hunks: { id: string }[] } | null

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-owner-unknown-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(file(), '---\ntitle: Rough\n---\n# Rough\n\n대충 적은 문단.\n\n둘째 문단.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('있던 문단을 바꾸는 고침은 파일에 쓰지 않고 제안으로 남는다', async () => {
    const before = text()
    const r = await write([{ old: '대충 적은 문단.', new: '다듬은 문단.', reason: '문장으로' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 0, suggested: 1 })
    expect(text()).toBe(before)
    expect(await held()).toMatchObject([{ before: '대충 적은 문단.', after: '다듬은 문단.' }])
  })

  it('새 문단은 바로 쓰이고, 방금 쓴 그 문단을 다시 고치는 것도 바로 쓰인다 (수정 검토가 기다리는 동안)', async () => {
    const added = await write([{ old: '둘째 문단.', new: '둘째 문단.\n\n에이전트가 더한 문단.' }])
    expect(added.json()).toMatchObject({ ok: true, changes: 1 })
    expect(added.json().suggested).toBeUndefined()
    const again = await write([{ old: '에이전트가 더한 문단.', new: '에이전트가 다시 고친 문단.' }])
    expect(again.json()).toMatchObject({ ok: true, changes: 1 })
    expect(again.json().suggested).toBeUndefined()
    expect(text()).toContain('에이전트가 다시 고친 문단.')
    expect(await held()).toHaveLength(1)
  })

  it('한 번에 온 고침에서 사람 문단 쪽만 제안으로 가고 에이전트 문단 쪽은 쓰인다', async () => {
    const r = await write([{ old: '둘째 문단.', new: '둘째 문단을 고침.' }, { old: '에이전트가 다시 고친 문단.', new: '에이전트가 세 번째로 고친 문단.' }])
    expect(r.json()).toMatchObject({ ok: true, suggested: 1 })
    expect(text()).toContain('둘째 문단.\n')
    expect(text()).toContain('에이전트가 세 번째로 고친 문단.')
    expect(await held()).toHaveLength(2)
  })

  it('사용자가 승인한 문단은 사용자 것이 되어, 그 뒤의 고침은 제안이다', async () => {
    const rv = (await review())!
    expect(rv.hunks).toHaveLength(1)
    const ok = await app.inject({ method: 'POST', url: '/api/agent-edits/review', payload: { key: 'concept:rough', hash: rv.hash, hunk: rv.hunks[0]!.id, action: 'accept' } })
    expect(ok.statusCode).toBe(200)
    const before = text()
    const r = await write([{ old: '에이전트가 세 번째로 고친 문단.', new: '승인 뒤에 또 고침.' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 0, suggested: 1 })
    expect(text()).toBe(before)
  })
})

describe('주인을 모르는 글의 사람 문단', () => {
  it('기록이 없으면 모든 문단, 있으면 에이전트가 쓴 뒤 그대로인 문단만 뺀다 (사용자가 다시 고친 것은 사람 것)', () => {
    expect([...unknownOwnerBlocks('# 제목\n\n하나.\n\n둘.\n')].sort()).toEqual(['# 제목', '둘.', '하나.'])
    const p = { base: '# 제목\n\n하나.\n', yours: ['사용자가 다시 고친 문단.'] }
    expect([...unknownOwnerBlocks('# 제목\n\n하나.\n\n에이전트 문단.\n\n사용자가 다시 고친 문단.\n', p)].sort()).toEqual(['# 제목', '사용자가 다시 고친 문단.', '하나.'])
  })
})
