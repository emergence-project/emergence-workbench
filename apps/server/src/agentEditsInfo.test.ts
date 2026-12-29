// 개념노트 정보(분류 · 다른 이름 · 관련 개념 · 출처)의 에이전트 고침과 검토 (12/23, 피드백 「MCP concept_edit」)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { infoText, parseInfo } from '@rw/core/contract/conceptInfo'
import { buildApp } from './app.js'

const EMPTY = { subjects: [], aliases: [], related: [], sources: [], scope: [] }

describe('개념노트 정보의 에이전트 고침', () => {
  let tmp: string, lib: string, app: ReturnType<typeof buildApp>
  const BODY = '# Loss function\n\nFirst.\n\nSecond.\n'
  const file = (id: string) => path.join(lib, 'concepts', `${id}.md`)
  const text = (id = 'loss') => fs.readFileSync(file(id), 'utf8')
  const put = (id: string, head: string, body = BODY) => fs.writeFileSync(file(id), `---\n${head}\n---\n${body}`)
  const get = async (url: string) => (await app.inject({ method: 'GET', url })).json()
  const meta = async () => { const { subjects, aliases, related, sources, scope } = (await get('/api/concepts/loss')).meta; return { subjects, aliases, related, sources, scope: scope ? [scope] : [] } }
  const write = async (payload: object, id = 'loss') => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'concept', id }, baseHash: (await get(`/api/concepts/${id}`)).hash, edits: [], agent: 'claude', ...payload } })
  const review = async () => (await get('/api/agent-edits/review?key=concept:loss')).review
  const decide = async (hunk: number, action: string, more: object = {}) => { const v = await review(); return app.inject({ method: 'POST', url: '/api/agent-edits/review', payload: { key: 'concept:loss', hash: v.hash, hunk: v.hunks[hunk].id, action, ...more } }) }
  const suggestions = async () => (await get('/api/agent-edits/suggestions?scope=library')).suggestions as { id: string; before: string; after: string; section?: string; reason?: string }[]

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-info-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'subjects.yaml'), 'machine-learning: { name: Machine learning }\nmathematics: { name: Mathematics }\n')
    put('loss', 'title: Loss function\nsubjects: []\nstudy: keep me')
    fs.mkdirSync(path.join(tmp, 'config'))
    fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
  })
  afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('네 칸을 더하면 머리말에 쓰고 「정보」 변경사항 하나로 검토한다. 본문과 다른 머리말은 그대로다', async () => {
    const info = { subjects: ['machine-learning'], aliases: ['cost function', '손실 함수'], related: ['[[Gradient descent]]'], sources: ['key2020'] }
    const r = await write({ info, infoReason: '비어 있었음' })
    expect(r.json()).toMatchObject({ ok: true, changes: 1 })
    expect(r.json().suggested).toBeUndefined()
    expect(await meta()).toEqual({ ...info, related: ['Gradient descent'], scope: [] })
    expect(text()).toContain('study: keep me')
    expect(text().endsWith(`---\n${BODY}`)).toBe(true)
    const v = await review()
    expect(v.hunks).toHaveLength(1)
    expect(v.hunks[0]).toMatchObject({ section: '정보', reason: { reason: '비어 있었음' } })
    expect(parseInfo(v.hunks[0].base)).toEqual(EMPTY)
    // 되돌리면 정보만 돌아가고 본문은 그대로다
    expect((await decide(0, 'revert')).json().review).toBeNull()
    expect(await meta()).toEqual(EMPTY)
    expect(text().endsWith(`---\n${BODY}`)).toBe(true)
  })

  it('나무에 없는 분류 · 다른 노트의 이름은 거절하고 아무것도 쓰지 않는다', async () => {
    put('other', 'title: Cost function\nsubjects: []')
    const before = text()
    expect((await write({ info: { subjects: ['cooking'] } })).statusCode).toBe(400)
    expect((await write({ info: { aliases: ['Cost function'] } })).statusCode).toBe(409)
    // 함께 보낸 작은 고침도 쓰지 않는다: 전에는 그것만 쓰고 거절해, 같은 요청을 다시 보내면 409였다 (12/27)
    const small = [{ old: 'First.', new: 'First!', small: true, reason: '부호' }]
    expect((await write({ edits: small, info: { subjects: ['cooking'] } })).statusCode).toBe(400)
    expect((await write({ edits: small, info: { sources: ['x'.repeat(5000)] } })).statusCode).toBe(400)
    expect(text()).toBe(before)
    expect(await review()).toBeNull()
  })

  it('있던 값을 지우거나 바꾸는 칸은 제안으로 남고, 더하기만 하는 칸은 쓴다. 승인하면 그 칸만 바뀐다', async () => {
    put('loss', 'title: Loss function\nsubjects: [mathematics]\naliases: [objective]')
    const r = await write({ info: { subjects: ['machine-learning'], aliases: ['objective', 'cost function'] }, infoReason: '주 분류가 다름' })
    expect(r.json()).toMatchObject({ changes: 1, suggested: 1 })
    expect(await meta()).toEqual({ ...EMPTY, subjects: ['mathematics'], aliases: ['objective', 'cost function'] })
    // 같은 칸에 다시 보내면 같은 제안이 새 값으로 바뀐다
    const [first] = await suggestions()
    await write({ info: { subjects: [] } })
    const list = await suggestions()
    expect(list.map((s) => s.id)).toEqual([first!.id])
    expect(list[0]).toMatchObject({ section: '정보' })
    expect(parseInfo(list[0]!.after)!.subjects).toEqual([])
    // 그사이 다른 칸이 바뀌어도 승인할 수 있고, 에이전트가 더한 값은 여전히 되돌릴 수 있다
    await write({ info: { sources: ['key2020'] } })
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: first!.id, take: true } })).statusCode).toBe(200)
    expect(await meta()).toEqual({ ...EMPTY, aliases: ['objective', 'cost function'], sources: ['key2020'] })
    expect((await decide(0, 'revert')).statusCode).toBe(200)
    expect(await meta()).toEqual({ ...EMPTY, aliases: ['objective'] })
  })

  it('에이전트가 방금 더한 값은 에이전트가 바꿀 수 있고, 승인한 뒤에는 제안이 된다', async () => {
    await write({ info: { aliases: ['cost'] } })
    expect((await write({ info: { aliases: ['cost function'] } })).json().suggested).toBeUndefined()
    expect((await meta()).aliases).toEqual(['cost function'])
    expect((await decide(0, 'accept')).json().review).toBeNull()
    expect((await write({ info: { aliases: ['objective'] } })).json().suggested).toBe(1)
    expect((await meta()).aliases).toEqual(['cost function'])
  })

  it('사용자가 다시 고친 칸은 되돌리지 않고, 검토에서 직접 고칠 수 있다', async () => {
    await write({ info: { aliases: ['cost'] } })
    fs.writeFileSync(file('loss'), text().replace('- cost', '- my name'))
    expect((await decide(0, 'revert')).statusCode).toBe(409)
    expect((await decide(0, 'edit', { text: 'broken' })).statusCode).toBe(400)
    expect((await decide(0, 'edit', { text: infoText({ ...EMPTY, aliases: ['final'] }) })).json().review).toBeNull()
    expect((await meta()).aliases).toEqual(['final'])
  })

  // 사용자가 에이전트의 값 옆에 자기 값을 더한다 (머리말의 `- a1` 줄 아래에 한 줄)
  const addMine = () => fs.writeFileSync(file('loss'), text().replace(/^(\s*)- a1$/m, '$1- a1\n$1- mine'))
  const bundle = async (action: string) => { const v = await review(); return app.inject({ method: 'POST', url: '/api/agent-edits/bundle', payload: { key: 'concept:loss', hash: v.hash, bundle: v.bundles[0].id, action } }) }

  it('사용자가 다시 고친 칸은 다른 칸이 그 뒤에 바뀌어도 되돌리기와 에이전트의 바꾸기에서 지킨다', async () => {
    await write({ info: { aliases: ['a1'] } })
    addMine()
    expect((await meta()).aliases).toEqual(['a1', 'mine'])
    expect((await decide(0, 'revert')).statusCode).toBe(409)
    // 에이전트가 다른 칸을 더해 정보 조각의 글이 달라진다
    expect((await write({ info: { sources: ['key2020'] } })).statusCode).toBe(200)
    expect((await decide(0, 'revert')).statusCode).toBe(409)
    expect((await bundle('revert')).json()).toMatchObject({ kept: 1 })
    expect(await meta()).toEqual({ ...EMPTY, aliases: ['a1', 'mine'], sources: ['key2020'] })
    // 사용자의 값을 바꾸는 것은 제안으로 남고 파일은 그대로다. 뒤에 더하기만 하는 것은 쓴다
    const before = text()
    expect((await write({ info: { aliases: ['other'] } })).json()).toMatchObject({ ok: true, suggested: 1 })
    expect(text()).toBe(before)
    expect(await suggestions()).toHaveLength(1)
    expect((await write({ info: { aliases: ['a1', 'mine', 'more'] } })).json().suggested).toBeUndefined()
    expect((await decide(0, 'revert')).statusCode).toBe(409)
    // 승인하면 지금 값이 기준판이 되어 검토가 끝난다
    expect((await decide(0, 'accept')).json().review).toBeNull()
    expect((await meta()).aliases).toEqual(['a1', 'mine', 'more'])
  })

  it('사용자가 그 칸을 에이전트가 고치기 전 값으로 돌리면 보호가 풀린다', async () => {
    await write({ info: { aliases: ['a1'] } })
    addMine()
    await write({ info: { sources: ['key2020'] } })
    expect((await decide(0, 'revert')).statusCode).toBe(409)
    fs.writeFileSync(file('loss'), text().replace(/^aliases:\n(\s+- .*\n)+/m, ''))
    expect((await meta()).aliases).toEqual([])
    // 이제 그 칸에 사용자의 값이 없으니 에이전트가 바로 쓰고, 「정보」를 되돌릴 수 있다
    expect((await write({ info: { aliases: ['other'] } })).json().suggested).toBeUndefined()
    expect((await meta()).aliases).toEqual(['other'])
    expect((await decide(0, 'revert')).statusCode).toBe(200)
    expect(await meta()).toEqual(EMPTY)
  })

  const LONG = 'x'.repeat(320)
  it.each([
    ['긴 값', `sources:\n  - ${LONG}`],
    ['여러 줄 값', 'sources:\n  - |\n    line one\n    line two'],
    ['되풀이 값과 주석', 'aliases: [A, A]  # 주석'],
  ])('사용자가 적은 %s이 있는 노트도 본문을 고치고, 머리말은 바이트까지 그대로다', async (_name, extra) => {
    const head = `title: Loss function\nsubjects: []\n${extra}`
    put('loss', head)
    const same = () => expect(text().startsWith(`---\n${head}\n---\n`)).toBe(true)
    const add = () => write({ edits: [{ old: '# Loss function', new: '# Loss function\n\nNew.', reason: '더함' }] })
    /** 개념노트의 새 글은 제안으로 남으므로(12/28) 승인해 쓴다 */
    const take = async (more: object = {}) => {
      const [s] = (await get('/api/agent-edits/suggestions?scope=concept:loss')).suggestions
      return (await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true, ...more } })).statusCode
    }
    expect((await add()).statusCode).toBe(200)
    expect(text().endsWith(`---\n${BODY}`)).toBe(true)
    expect(await take()).toBe(200)
    expect(text()).toContain('\n\nNew.\n')
    same()
    // 직접 고쳐 승인하는 것도 같은 길로 쓴다
    put('loss', head)
    await add()
    expect(await take({ text: '# Loss function\n\nMine.' })).toBe(200)
    expect(text()).toContain('\n\nMine.\n')
    same()
  })

  it('사용자의 긴 값이 있는 칸에도 에이전트가 값을 더할 수 있고, 에이전트가 보낸 긴 값은 거절한다', async () => {
    put('loss', `title: Loss function\nsubjects: []\nsources:\n  - ${LONG}`)
    expect((await write({ info: { sources: [LONG, 'key2020'] } })).statusCode).toBe(200)
    expect((await meta()).sources).toEqual([LONG, 'key2020'])
    expect((await write({ info: { sources: [LONG, 'key2020', 'y'.repeat(301)] } })).statusCode).toBe(400)
    expect((await write({ info: { aliases: ['two\nlines'] } })).statusCode).toBe(400)
  })

  it('쓰기가 실패한 요청의 제안은 남지 않는다', async () => {
    // 머리말을 고칠 수 없는 노트(YAML이 깨짐): 본문 제안을 가른 뒤 정보 쓰기가 422로 실패한다
    put('loss', 'title: "Loss function')
    const before = text()
    const r = await write({ edits: [{ old: 'First.', new: 'One.', reason: '고침' }], info: { aliases: ['cost'] } })
    expect(r.statusCode).toBe(422)
    expect(text()).toBe(before)
    expect(await suggestions()).toEqual([])
    // 쓸 것 없이 제안만 남는 요청은 그대로 제안을 적는다
    expect((await write({ edits: [{ old: 'First.', new: 'One.', reason: '고침' }] })).json()).toMatchObject({ ok: true, suggested: 1 })
    expect(await suggestions()).toHaveLength(1)
  })

  it('본문과 함께 고치면 변경사항이 따로 생기고, 정보의 글은 본문 바꾸기에 걸리지 않는다', async () => {
    const r = await write({ edits: [{ old: '# Loss function', new: '# Loss function\n\nNew.', reason: '더함' }], info: { aliases: ['First.'] } })
    expect(r.statusCode).toBe(200)
    // 정보는 쓰고 검토에 오르고, 본문의 새 글은 제안으로 남는다 (12/28)
    expect(r.json()).toMatchObject({ changes: 1, suggested: 1 })
    expect((await review()).hunks.map((h: { section?: string }) => h.section)).toEqual(['정보'])
    // 'First.'는 별칭에도 있지만 본문의 한 곳만 센다 (git 밖이라 제안으로 남는다)
    expect((await write({ edits: [{ old: 'First.', new: 'One.', reason: '고침' }] })).json()).toMatchObject({ suggested: 1 })
  })

  it('잠긴 노트와 확인한 노트는 바뀌지 않고 제안으로 남는다', async () => {
    put('loss', 'title: Loss function\nlocked: true')
    const locked = text()
    expect((await write({ info: { aliases: ['cost'] } })).json()).toMatchObject({ suggested: 1 })
    expect(text()).toBe(locked)
    put('loss', 'title: Loss function')
    await app.inject({ method: 'PATCH', url: '/api/researches/_library/docs/head', payload: { doc: 'loss', patch: { review: 'ok' }, baseHash: (await get('/api/concepts/loss')).hash } })
    expect((await get('/api/concepts/loss')).checked).toBe('ok')
    expect((await write({ info: { aliases: ['cost'] } })).json()).toMatchObject({ suggested: 1 })
    expect((await meta()).aliases).toEqual([])
    const [s] = (await get('/api/agent-edits/suggestions?scope=concept:loss')).suggestions
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true } })).statusCode).toBe(200)
    expect((await meta()).aliases).toEqual(['cost'])
  })

  it('지식 종류는 더하기도 제안으로만 남고, 받아야 머리말에 적힌다 (명세 165 C3)', async () => {
    const before = text()
    expect((await write({ info: { scope: ['shared'] }, infoReason: '두 프로젝트가 씀' })).json()).toMatchObject({ changes: 0, suggested: 1 })
    expect(text()).toBe(before)
    // 함께 보낸 다른 칸은 전처럼 쓴다. 그 밖의 값은 거절한다
    expect((await write({ info: { scope: ['shared'], aliases: ['cost'] } })).json()).toMatchObject({ changes: 1, suggested: 1 })
    expect((await write({ info: { scope: ['general'] } })).statusCode).toBe(400)
    const [s] = await suggestions()
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s!.id, take: true } })).statusCode).toBe(200)
    expect(text()).toMatch(/^scope: shared$/m)
    expect(await meta()).toEqual({ ...EMPTY, aliases: ['cost'], scope: ['shared'] })
    // 일반지식으로 돌리는 것도 제안이다
    expect((await write({ info: { scope: [] } })).json()).toMatchObject({ suggested: 1 })
    expect((await meta()).scope).toEqual(['shared'])
  })

  it('본문만 적힌 예전 검토 기록도 그대로 이어진다', async () => {
    put('loss', 'title: Loss function\naliases: [objective]')
    // 12/28 전에 바로 들어간 새 문단의 기록: 정보를 고친 기록을 그 꼴로 바꾼다
    await write({ info: { aliases: ['objective', 'cost'] } })
    put('loss', 'title: Loss function\naliases: [objective]')
    fs.writeFileSync(file('loss'), text().replace('# Loss function', '# Loss function\n\nNew.'))
    const dir = path.join(tmp, 'config/agent-edits')
    const at = path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith('edits-'))!)
    const d = JSON.parse(fs.readFileSync(at, 'utf8'))
    d.pending[0].base = BODY
    d.pending[0].after = BODY.replace('# Loss function', '# Loss function\n\nNew.')
    delete d.pending[0].turns
    fs.writeFileSync(at, JSON.stringify(d))
    expect((await get('/api/agent-edits?scope=library')).reviews).toMatchObject([{ changes: 1 }])
    expect((await review()).hunks).toHaveLength(1)
    await decide(0, 'revert')
    expect(text().endsWith(BODY)).toBe(true)
    expect((await meta()).aliases).toEqual(['objective'])
  })
})
