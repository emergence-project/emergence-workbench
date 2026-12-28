// 본문이 빈 노트 · 개념노트에 에이전트가 글을 넣는다 (12/28): 빈 old 하나. 본문이 있으면 거절한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fillBlank, splitBlocks } from './agentEditsDiff.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { fixture } from './testkit.js'

const RID = 'sample-research'
const NEW = 'First.\n\nSecond.\n'

describe('빈 본문 채우기', () => {
  it('머리말은 그대로 두고 따로 된 문단으로 넣는다. 본문이 있으면 null', () => {
    expect(fillBlank('', 'A')).toBe('A\n')
    expect(fillBlank('  \n  ', 'A\n')).toBe('  \nA\n')
    for (const head of ['---\nid: x\n---', '---\nid: x\n---\n', '---\nid: x\n---\n\n', '---\r\nid: x\r\n---\r\n']) {
      const out = fillBlank(head, 'A')!
      expect(out.startsWith(head)).toBe(true)
      expect(splitBlocks(out).map((b) => b.trim())).toEqual([head.trim(), 'A'])
    }
    expect(fillBlank('---\nid: x\n---\ntext', 'A')).toBeNull()
  })
})

describe.each(['note', 'concept'] as const)('빈 본문에 에이전트가 글을 넣는다 (%s)', (kind) => {
  let tmp: string, file: string, app: ReturnType<typeof buildApp>
  const target = kind === 'note' ? { kind, rid: RID, file: 'workbench/notes/blank/note.md' } : { kind, id: 'blank' }
  const HEAD = '---\ntitle: Blank\n---\n'
  const put = (s: string) => fs.writeFileSync(file, s)
  const read = () => fs.readFileSync(file, 'utf8')
  const bodyOf = () => read().slice(read().indexOf('---\n', 4) + 4)
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload })
  const write = (edits: object[], more: object = {}) => post('/api/agent-edits/write', { target, baseHash: hashOf(read()), edits, agent: 'claude', ...more })
  const review = async (key: string) => (await app.inject({ method: 'GET', url: `/api/agent-edits/review?key=${encodeURIComponent(key)}` })).json().review
  const suggestions = async () => (await app.inject({ method: 'GET', url: '/api/agent-edits/suggestions' })).json().suggestions as { id: string; before: string; after: string; reason?: string }[]

  beforeEach(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-blank-'))
    const lib = path.join(tmp, 'library'), repo = path.join(tmp, RID)
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/blank'), { recursive: true })
    file = kind === 'note' ? path.join(repo, 'workbench/notes/blank/note.md') : path.join(lib, 'concepts/blank.md')
    put(HEAD)
    fs.mkdirSync(path.join(tmp, 'config'))
    fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
    expect((await post('/api/researches', { path: repo })).statusCode).toBe(200)
  })
  afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  // 개념노트는 빈 본문의 글도 제안으로 남는다 (12/28 피드백 「개념노트 성질별 제안 카드」, conceptParts.test.ts)
  it.runIf(kind === 'concept')('개념노트에서는 파일을 두고 제안으로 남긴다. small을 붙여도 같다', async () => {
    for (const small of [false, true]) {
      const r = await write([{ old: '', new: NEW, small, reason: '처음 씀' }])
      expect(r.json()).toMatchObject({ ok: true, changes: 0, suggested: 1 })
      expect(read()).toBe(HEAD)
      expect(await suggestions()).toMatchObject([{ before: '', after: NEW.trim(), reason: '처음 씀' }])
    }
  })

  const direct = it.runIf(kind === 'note')
  direct.each([['빈 본문', ''], ['공백뿐인 본문', '\n  \n\n']])('%s: 넣은 글이 수정 검토에 보이고, 거절하면 빈 본문으로 돌아간다', async (_, blank) => {
    put(HEAD + blank)
    const r = await write([{ old: '', new: NEW, reason: '처음 씀' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 2 })
    expect(r.json().suggested).toBeUndefined()
    expect(read().startsWith(HEAD)).toBe(true)
    expect(bodyOf().trim()).toBe(NEW.trim())
    let v = await review(r.json().key)
    expect(v.hunks.map((h: { base: string; current: string }) => [h.base, h.current])).toEqual([['', 'First.'], ['', 'Second.']])
    expect(v.hunks[0].reason.reason).toBe('처음 씀')
    while (v) v = (await post('/api/agent-edits/review', { key: v.key, hash: v.hash, hunk: v.hunks[0].id, action: 'revert' })).json().review
    expect(read().startsWith(HEAD)).toBe(true)
    expect(bodyOf().trim()).toBe('')
    // 거절한 뒤에도 다시 넣을 수 있고, 묶음을 거절해도 빈 본문이 된다
    const again = await write([{ old: '', new: NEW }])
    v = await review(again.json().key)
    expect((await post('/api/agent-edits/bundle', { key: v.key, hash: v.hash, bundle: v.bundles[0].id, action: 'revert' })).statusCode).toBe(200)
    expect(bodyOf().trim()).toBe('')
  })

  direct('머리말 없는 빈 파일도 채우고 거절할 수 있다', async () => {
    put('\n')
    const r = await write([{ old: '', new: NEW }])
    expect(r.json()).toMatchObject({ changes: 2 })
    const v = await review(r.json().key)
    await post('/api/agent-edits/bundle', { key: v.key, hash: v.hash, bundle: v.bundles[0].id, action: 'revert' })
    expect(read().replace(/^---\n[\s\S]*?\n---\n/, '').trim()).toBe('')
  })

  direct('small을 붙여도 넣은 글은 바로 쓰고 검토에 올린다', async () => {
    const r = await write([{ old: '', new: 'Tiny.', small: true, reason: '처음 씀' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 1 })
    expect(r.json().suggested).toBeUndefined()
    expect(bodyOf().trim()).toBe('Tiny.')
  })

  it('본문이 있을 때, 빈 old 둘, 빈 new, 지운 뒤 채우기는 거절하고 파일을 바꾸지 않는다', async () => {
    const refused = async (edits: object[]) => {
      const before = read(), r = await write(edits)
      expect(r.statusCode).toBe(400)
      expect(r.json().error).toContain('빈 old')
      expect(read()).toBe(before)
    }
    await refused([{ old: '', new: 'A' }, { old: '', new: 'B' }])
    await refused([{ old: '', new: ' \n' }])
    put(`${HEAD}Mine.\n`)
    await refused([{ old: '', new: 'A' }])
    await refused([{ old: 'Mine.', new: '' }, { old: '', new: 'A' }])
  })

  it('hash가 다르면 409이고 쓰지 않는다', async () => {
    expect((await write([{ old: '', new: NEW }], { baseHash: 'stale' })).statusCode).toBe(409)
    expect(read()).toBe(HEAD)
  })

  it('잠긴 노트는 파일을 두고 제안으로 남긴다. 잠금을 풀고 승인하면 본문이 되고, 그사이 본문이 생겼으면 덮지 않는다', async () => {
    // 노트의 잠금은 옆의 note.yaml에, 개념노트의 잠금은 머리말에 있다
    const locked = kind === 'note' ? HEAD : '---\ntitle: Blank\nlocked: true\n---\n'
    const lockFile = file.replace(/\.md$/, '.yaml')
    if (kind === 'note') fs.writeFileSync(lockFile, 'locked: true\n')
    put(locked)
    const send = (text: string, chat: string) => write([{ old: '', new: text, reason: '처음 씀' }], { chat })
    expect((await send(NEW, 'c1')).json()).toMatchObject({ changes: 0, suggested: 1 })
    expect((await send('Other.', 'c2')).json()).toMatchObject({ suggested: 1 })
    expect(read()).toBe(locked)
    // 다른 대화의 글은 서로 지우지 않는다
    const all = await suggestions()
    expect(all).toMatchObject([{ before: '', after: NEW.trim(), reason: '처음 씀' }, { before: '', after: 'Other.' }])
    fs.rmSync(lockFile, { force: true })
    put(HEAD)
    expect((await post('/api/agent-edits/suggestions', { id: all[0]!.id, take: true })).statusCode).toBe(200)
    expect(read().startsWith(HEAD)).toBe(true)
    expect(bodyOf().trim()).toBe(NEW.trim())
    if (kind === 'concept') {
      // 개념노트의 기다리던 글은 방금 승인한 글 뒤로 자리를 옮긴다 (12/28)
      expect((await post('/api/agent-edits/suggestions', { id: all[1]!.id, take: true })).statusCode).toBe(200)
      expect(bodyOf().trim()).toBe(`${NEW.trim()}\n\nOther.`)
      return
    }
    const filled = read()
    expect((await post('/api/agent-edits/suggestions', { id: all[1]!.id, take: true })).statusCode).toBe(409)
    expect(read()).toBe(filled)
  })
})
