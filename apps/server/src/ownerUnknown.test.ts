import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AgentEditStore, agentWrite, pendingAgentBlocks, readTarget, unknownOwnerBlocks, type EditTarget, type TargetIo } from './agentEdits.js'
import { buildApp } from './app.js'

/** 맡긴 초안처럼 바로 쓰는 글(approved). 에이전트가 그냥 보낸 새 문단은 개념노트에서 제안으로 남는다 (12/28, conceptParts.test.ts) */
function writeNow(tmp: string, lib: string, id: string, old: string, next: string) {
  const io: TargetIo = { lib, wbOf: () => { throw new Error('개념노트는 연구 저장소를 쓰지 않는다') } }, target: EditTarget = { kind: 'concept', id }
  const store = new AgentEditStore(AgentEditStore.fileFor(path.join(tmp, 'config'), lib))
  return agentWrite(io, store, { approved: true, target, baseHash: readTarget(io, target).hash, edits: [{ old, new: next }], agent: 'claude' })
}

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

  it('에이전트가 방금 쓴 문단을 다시 고치는 것은 바로 쓰인다 (수정 검토가 기다리는 동안)', async () => {
    expect(writeNow(tmp, lib, 'rough', '둘째 문단.', '둘째 문단.\n\n에이전트가 더한 문단.')).toMatchObject({ ok: true, changes: 1 })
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
    const p = { base: '# 제목\n\n하나.\n', after: '# 제목\n\n하나.\n\n에이전트 문단.\n\n에이전트가 쓴 것.\n', yours: ['사용자가 다시 고친 문단.'] }
    expect([...unknownOwnerBlocks('# 제목\n\n하나.\n\n에이전트 문단.\n\n사용자가 다시 고친 문단.\n', p)].sort()).toEqual(['# 제목', '사용자가 다시 고친 문단.', '하나.'])
  })
  it('기록에 에이전트가 마지막에 쓴 글이 없으면(옛 기록) 에이전트 문단으로 보지 않고, 같은 글이 기록 밖에도 있으면 빼지 않는다', () => {
    expect(pendingAgentBlocks('# 제목\n\n하나.\n\n둘.\n', { base: '# 제목\n\n하나.\n' }).size).toBe(0)
    const text = '# 제목\n\n같은 글.\n\n같은 글.\n'
    expect([...pendingAgentBlocks(text, { base: '# 제목\n\n같은 글.\n', after: text })]).toEqual([])
    expect(unknownOwnerBlocks(text, { base: '# 제목\n\n같은 글.\n', after: text }).has('같은 글.')).toBe(true)
  })
})

// git 저장소의 커밋하지 않은 고침 (12/1 #904 후속): git blame은 커밋하지 않은 줄을 사람 것으로 보므로, 파일에 커밋하지 않은 고침이 있으면
// 에이전트가 방금 쓴 문단도 사람 것으로 보였다. 수정 검토가 기다리는 에이전트 문단은 git 밖과 같은 기준으로 바로 고친다.
// 반대 방향은 풀리면 안 된다: 사람이 쓴 문단 · 사용자가 그 뒤 손댄 문단 · 승인한 문단은 그대로 제안이다
describe('git 저장소에서 커밋하지 않은 고침이 있는 개념노트', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const file = () => path.join(lib, 'concepts', 'dirty.md')
  const text = () => fs.readFileSync(file(), 'utf8')
  const hash = async () => (await app.inject({ method: 'GET', url: '/api/concepts/dirty' })).json().hash as string
  const write = async (edits: { old: string; new: string }[]) => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'concept', id: 'dirty' }, baseHash: await hash(), edits, agent: 'claude' } })
  const held = async () => (await app.inject({ method: 'GET', url: '/api/agent-edits/suggestions?scope=library' })).json().suggestions as { before: string; after: string }[]
  const review = async () => (await app.inject({ method: 'GET', url: '/api/agent-edits/review?key=concept:dirty' })).json().review as { hash: string; hunks: { id: string }[] } | null
  // 사용자가 편집기 밖에서 고침 (다음 에이전트 쓰기가 수정 검토 기록에 옮긴다: carryUserEdits)
  const saveAsUser = (from: string, to: string) => fs.writeFileSync(file(), text().replace(from, to))

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-owner-dirty-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    const g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=Researcher', '-c', 'user.email=me@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: lib })
    g('init', '-q', '-b', 'main')
    fs.writeFileSync(file(), '---\ntitle: Dirty\n---\n# Dirty\n\n사람이 올린 문단.\n\n둘째 문단.\n')
    g('add', '-A'); g('commit', '-qm', 'x')
    // 사람의 커밋하지 않은 고침: 그래서 에이전트 쓰기가 커밋되지 않고 파일은 계속 더럽다
    fs.writeFileSync(file(), text().replace('둘째 문단.', '둘째 문단 (아직 안 올림).'))
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('사람이 올린 문단과 커밋하지 않은 사람 문단을 바꾸는 고침은 제안으로 남는다', async () => {
    const before = text()
    const r = await write([{ old: '사람이 올린 문단.', new: '에이전트 안.' }, { old: '둘째 문단 (아직 안 올림).', new: '에이전트 안 둘.' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 0, suggested: 2 })
    expect(text()).toBe(before)
  })

  it('에이전트가 새로 쓴 문단을 다시 고치는 것은 바로 쓰인다 (그 문단은 커밋되지 않았어도)', async () => {
    expect(writeNow(tmp, lib, 'dirty', '둘째 문단 (아직 안 올림).', '둘째 문단 (아직 안 올림).\n\n에이전트가 더한 문단.')).toMatchObject({ ok: true, changes: 1 })
    expect(execFileSync('git', ['status', '--porcelain'], { cwd: lib }).toString()).toContain('dirty.md')
    const again = await write([{ old: '에이전트가 더한 문단.', new: '에이전트가 다시 고친 문단.' }])
    expect(again.json()).toMatchObject({ ok: true, changes: 1 })
    expect(again.json().suggested).toBeUndefined()
    expect(text()).toContain('에이전트가 다시 고친 문단.')
    expect(await held()).toHaveLength(2)
  })

  it('사용자가 그 뒤 손댄 에이전트 문단은 사람 것이라 제안으로 남는다', async () => {
    saveAsUser('에이전트가 다시 고친 문단.', '사용자가 손댄 문단.')
    const before = text()
    const r = await write([{ old: '사용자가 손댄 문단.', new: '에이전트가 또 고침.' }])
    expect(r.json()).toMatchObject({ ok: true, suggested: 1 })
    expect(text()).toBe(before)
  })

  it('승인한 에이전트 문단은 사람 것이라 그 뒤의 고침은 제안이다', async () => {
    expect(writeNow(tmp, lib, 'dirty', '사용자가 손댄 문단.', '사용자가 손댄 문단.\n\n에이전트 새 문단.')).toMatchObject({ ok: true })
    expect(text()).toContain('에이전트 새 문단.')
    // 바뀐 곳을 모두 승인한다 (사용자가 손댄 곳도 함께)
    for (let rv = await review(); rv?.hunks.length; rv = await review()) {
      const ok = await app.inject({ method: 'POST', url: '/api/agent-edits/review', payload: { key: 'concept:dirty', hash: rv.hash, hunk: rv.hunks[0]!.id, action: 'accept' } })
      expect(ok.statusCode).toBe(200)
    }
    const before = text()
    const r = await write([{ old: '에이전트 새 문단.', new: '승인 뒤에 또 고침.' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 0, suggested: 1 })
    expect(text()).toBe(before)
  })
})

// 답을 쓰는 동안 고친 글로 승인할 수 있다 (12/28): 그 뒤에 늦게 온 에이전트의 고침이 사용자의 글을 바로 바꾸면 안 된다
describe('고친 글로 승인한 문단 (git에 커밋됨)', () => {
  it('승인 직후에도, 커밋된 뒤에도 그 문단의 고침은 제안이다', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-owner-taken-')), lib = path.join(tmp, 'library'), file = path.join(lib, 'concepts', 'taken.md')
    const g = (...a: string[]) => execFileSync('git', a, { cwd: lib, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(tmp, 'remote.git')])
    g('init', '-q', '-b', 'main'); g('config', 'user.name', 'Researcher'); g('config', 'user.email', 'me@example.com'); g('config', 'commit.gpgsign', 'false')
    fs.writeFileSync(file, '---\ntitle: Taken\n---\n# Taken\n\n첫 문단.\n\n둘째 문단.\n')
    g('add', '-A'); g('commit', '-qm', 'x'); g('remote', 'add', 'origin', path.join(tmp, 'remote.git')); g('push', '-q', '-u', 'origin', 'main')
    const app = buildApp({ configDir: path.join(tmp, 'config') })
    try {
      const hash = async () => (await app.inject({ method: 'GET', url: '/api/concepts/taken' })).json().hash as string
      const write = async (old: string, next: string) => (await app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'concept', id: 'taken' }, baseHash: await hash(), edits: [{ old, new: next }], agent: 'claude' } })).json()
      expect(await write('첫 문단.', '에이전트의 첫 문단.')).toMatchObject({ suggested: 1 })
      const s = (await app.inject({ method: 'GET', url: '/api/agent-edits/suggestions?scope=library' })).json().suggestions[0] as { id: string; after: string }
      expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true, text: '내가 고친 첫 문단.', seen: s.after } })).statusCode).toBe(200)
      expect(await write('내가 고친 첫 문단.', '늦게 온 글.')).toMatchObject({ suggested: 1 })
      await vi.waitFor(() => expect(g('log', '-1', '--format=%an|%s')).toBe('Researcher|제안 받기: Taken'), { timeout: 10_000 })
      expect(await write('내가 고친 첫 문단.', '더 늦게 온 글.')).toMatchObject({ suggested: 1 })
      expect(fs.readFileSync(file, 'utf8')).toContain('\n\n내가 고친 첫 문단.\n\n둘째 문단.\n')
    } finally { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
  })
})
