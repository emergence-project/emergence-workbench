// 제안에 의견 보내기 (12/1 사용자 결정): 의견은 그 문단의 질문 기록으로 남고, 에이전트가 같은 문단의 새 제안으로 바꾼다. 에이전트는 가짜(ask)로 돌린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { revisedAfter } from './agentSuggest.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { fixture } from './testkit.js'

// 문단은 모두 사람이 쓴 것으로 둔다: 에이전트 쓰기가 모두 제안이 된다 (누구의 문단인지 가르는 것은 agentSuggest · conceptSuggest 시험이 본다)
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set(['Alpha.', 'Beta.', 'Beta, mine.','Gamma one. Gamma two.', '다섯 색이면 늘 됨.']) }))

describe('새 제안 글 뽑기 (revisedAfter)', () => {
  const s = { before: 'Gamma one. Gamma two.' }
  it('문단 그대로의 before 뒤 after가 새 글이고, 블록 밖의 글은 이유가 된다', () => {
    expect(revisedAfter(s, 'Kept the first sentence.\n\n```before\nGamma one. Gamma two.\n```\n\n```after\nGamma one. Gamma 2.\n```\n')).toEqual({ after: 'Gamma one. Gamma 2.', say: 'Kept the first sentence.' })
  })
  it('문단의 일부만 적으면 그 부분만 바꾼 문단이 새 글이다', () => {
    expect(revisedAfter(s, '```before\nGamma two.\n```\n```after\nGamma II.\n```')?.after).toBe('Gamma one. Gamma II.')
  })
  it('다른 문단의 고침 · 고침 없는 답 · 지금 글과 같은 새 글은 받지 않는다', () => {
    expect(revisedAfter(s, '```before\nElsewhere.\n```\n```after\nX\n```')).toBeNull()
    expect(revisedAfter(s, 'I would keep it.')).toBeNull()
    expect(revisedAfter(s, '```before\nGamma one. Gamma two.\n```\n```after\nGamma one. Gamma two.\n```')).toBeNull()
  })
  it('after가 비면 지우자는 제안이다', () => {
    expect(revisedAfter(s, '```before\nGamma one. Gamma two.\n```\n```after\n```')?.after).toBe('')
  })
})

describe('제안에 의견 보내기', () => {
  let tmp: string
  let repo: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const RID = 'sample-research'
  const noteFile = 'workbench/notes/talk/note.md'
  const target = { kind: 'note', rid: RID, file: noteFile }
  const NOTE = '# Talk\n\nAlpha.\n\nBeta.\n\nGamma one. Gamma two.\n'
  const noteText = () => fs.readFileSync(path.join(repo, noteFile), 'utf8')
  const records = () => fs.readFileSync(path.join(repo, 'workbench/comments/note-talk.md'), 'utf8')
  type Held = { id: string; before: string; after: string; reason?: string; by?: string; at: string; revising?: boolean; reviseError?: string }
  const held = async (scope = RID) => (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${encodeURIComponent(scope)}` })).json().suggestions as Held[]
  const one = async (before: string, scope = RID) => (await held(scope)).find((x) => x.before === before)!
  const opinion = (id: string, text: string) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions/opinion', payload: { id, text } })
  const suggest = async (old: string, next: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target, baseHash: hashOf(noteText()), agent: 'codex', edits: [{ old, new: next, reason: 'first try' }] } })
    expect(r.json()).toMatchObject({ ok: true, suggested: 1 })
    return one(old)
  }
  /** 가짜 에이전트: 부를 때마다 answer()를 답한다. hold를 걸면 풀 때까지 기다린다 */
  let answer: () => string = () => ''
  let hold: Promise<void> | null = null
  const ask = vi.fn(async (_job: { prompt: string }) => { if (hold) await hold; return answer() })
  const idle = (before: string, scope = RID) => vi.waitFor(async () => expect((await one(before, scope))?.revising).toBeUndefined())

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-opinion-'))
    repo = path.join(tmp, RID)
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/talk'), { recursive: true })
    fs.writeFileSync(path.join(repo, noteFile), NOTE)
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'rough.md'), '---\ntitle: Rough\n---\n# Rough\n\n다섯 색이면 늘 됨.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), ask, agentCommits: false })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })
  beforeEach(() => { hold = null; ask.mockClear() })

  it('의견은 그 문단을 인용한 질문 기록으로 남고, 에이전트가 쓰는 동안 그 제안에 revising이 붙는다', async () => {
    const s = await suggest('Alpha.', 'Alpha, sharper.')
    let release = () => {}
    hold = new Promise((r) => { release = r })
    answer = () => 'Kept it short.\n\n```before\nAlpha.\n```\n\n```after\nAlpha, short.\n```\n'
    const res = await opinion(s.id, '더 짧게')
    expect(res.statusCode).toBe(200)
    expect(res.json().suggestion).toMatchObject({ id: s.id, after: 'Alpha, sharper.', revising: true })
    expect(res.json().file.comments).toMatchObject([{ kind: '질문', quote: 'Alpha.' }])
    expect(res.json().file.comments[0].body.startsWith('더 짧게')).toBe(true)
    expect(res.json().file.comments[0].body).toContain('Alpha, sharper.')
    expect(await one('Alpha.')).toMatchObject({ after: 'Alpha, sharper.', revising: true })
    // 쓰는 중에 다시 보내면 받지 않는다
    expect((await opinion(s.id, '또')).statusCode).toBe(409)
    release()
    await idle('Alpha.')
    // 같은 제안(id · 문단)이 새 글 · 이유 · 쓴 이로 바뀐다. 파일은 그대로다
    const next = await one('Alpha.')
    expect(next).toMatchObject({ id: s.id, before: 'Alpha.', after: 'Alpha, short.', reason: 'Kept it short.', by: 'claude' })
    expect(next.at >= s.at).toBe(true)
    expect(next.reviseError).toBeUndefined()
    expect(noteText()).toBe(NOTE)
    // 대화가 기록에 보인다: 답의 설명과 제안을 바꿨다는 말 (고침 블록은 옮기지 않는다: 정할 곳은 수정 검토)
    expect(records()).toContain('Kept it short.')
    expect(records()).toContain('제안을 새 글로 바꿨습니다')
    expect(records()).not.toContain('```after')
    // 에이전트는 지금 문단 · 제안했던 글 · 의견을 받는다
    const prompt = String(ask.mock.calls.at(-1)?.[0]?.prompt)
    expect(prompt).toContain('Alpha, sharper.')
    expect(prompt).toContain('더 짧게')
    expect(prompt).toContain('first try')
  })

  it('승인하면 다시 제안한 글이 파일에 쓰인다', async () => {
    const s = await one('Alpha.')
    const r = await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true } })
    expect(r.statusCode).toBe(200)
    expect(noteText()).toBe(NOTE.replace('Alpha.', 'Alpha, short.'))
    expect(await one('Alpha.')).toBeUndefined()
  })

  it('답에 그 문단의 새 글이 없으면 제안은 그대로이고 까닭이 제안과 기록에 남는다', async () => {
    const s = await suggest('Beta.', 'Beta!')
    answer = () => 'I think the original reads fine.'
    expect((await opinion(s.id, '이유를 더 밝혀 주세요')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Beta.')).reviseError).toBeTruthy())
    const now = await one('Beta.')
    expect(now).toMatchObject({ id: s.id, after: 'Beta!', by: 'codex' })
    expect(now.revising).toBeUndefined()
    expect(records()).toContain('I think the original reads fine.')
    expect(records()).toContain('다시 제안하지 못했습니다')
  })

  it('에이전트를 부르지 못해도 제안은 남고 까닭이 보이며, 다시 보내면 까닭이 지워진다', async () => {
    const s = await one('Beta.')
    answer = () => { throw new Error('no agent here') }
    expect((await opinion(s.id, '다시')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Beta.')).reviseError).toContain('no agent here'))
    answer = () => '```before\nBeta.\n```\n```after\nBeta, again.\n```'
    expect((await opinion(s.id, '한 번 더')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Beta.')).after).toBe('Beta, again.'))
    await idle('Beta.')
    expect((await one('Beta.')).reviseError).toBeUndefined()
  })

  it('쓰는 사이 거절한 제안은 되살아나지 않는다', async () => {
    const s = await one('Beta.')
    let release = () => {}
    hold = new Promise((r) => { release = r })
    answer = () => '```before\nBeta.\n```\n```after\nBeta, late.\n```'
    expect((await opinion(s.id, '늦은 의견')).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: false } })).statusCode).toBe(200)
    release()
    await vi.waitFor(() => expect(records()).toContain('새 글로 바꾸지 않았습니다'))
    expect(await one('Beta.')).toBeUndefined()
    expect(noteText()).toContain('Beta.')
  })

  it('쓰는 사이 고친 글로 승인하면 노트에는 그 글이 있고, 늦은 답은 기록에 남는다 (12/28)', async () => {
    for (const [old, late] of [['Beta.', 'Late reason.\n\n```before\nBeta.\n```\n```after\nBeta, late.\n```'], ['Beta, mine.', 'Only an answer.']] as const) {
      const s = await suggest(old, `${old} More.`)
      let release = () => {}
      hold = new Promise((r) => { release = r })
      answer = () => late
      expect((await opinion(s.id, '왜?')).statusCode).toBe(200)
      const mine = old === 'Beta.' ? 'Beta, mine.' : 'Beta.'
      expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true, text: mine, seen: s.after } })).statusCode).toBe(200)
      release()
      await vi.waitFor(() => expect(records()).toContain(late.split('\n')[0]))
      expect(noteText()).toContain(`\n\n${mine}\n\n`)
      expect(noteText()).not.toContain('late')
      expect(await one(old)).toBeUndefined()
    }
  })

  it('문단의 일부만 고친 답도 같은 문단의 제안이 된다', async () => {
    const s = await suggest('Gamma one. Gamma two.', 'Gamma 1. Gamma 2.')
    answer = () => 'Only the second sentence.\n\n```before\nGamma two.\n```\n\n```after\nGamma II.\n```'
    expect((await opinion(s.id, '첫 문장은 그대로')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Gamma one. Gamma two.')).after).toBe('Gamma one. Gamma II.'))
    await idle('Gamma one. Gamma two.')
  })

  it('빈 의견 · 없는 제안은 받지 않는다', async () => {
    const s = await one('Gamma one. Gamma two.')
    expect((await opinion(s.id, '  ')).statusCode).toBe(400)
    expect((await opinion('nope', 'x')).statusCode).toBe(404)
    expect(ask).not.toHaveBeenCalled()
  })

  it('개념노트의 제안은 라이브러리 기록(concept-<id>)에 의견이 남고 같은 길로 바뀐다', async () => {
    const hash = (await app.inject({ method: 'GET', url: '/api/concepts/rough' })).json().hash as string
    const w = await app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'concept', id: 'rough' }, baseHash: hash, agent: 'claude', edits: [{ old: '다섯 색이면 늘 됨.', new: 'Five colors always suffice.' }] } })
    expect(w.json()).toMatchObject({ ok: true, suggested: 1 })
    const s = await one('다섯 색이면 늘 됨.', 'library')
    answer = () => '한국어로 둡니다.\n\n```before\n다섯 색이면 늘 됨.\n```\n\n```after\n다섯 색이면 언제나 칠할 수 있다.\n```'
    const res = await opinion(s.id, '한국어로')
    expect(res.statusCode).toBe(200)
    expect(res.json().file.target).toBe('concept-rough')
    await vi.waitFor(async () => expect((await one('다섯 색이면 늘 됨.', 'library')).after).toBe('다섯 색이면 언제나 칠할 수 있다.'))
    await idle('다섯 색이면 늘 됨.', 'library')
    const rec = fs.readFileSync(path.join(lib, '.workbench/comments/concept-rough.md'), 'utf8')
    expect(rec).toContain('한국어로')
    expect(rec).toContain('제안을 새 글로 바꿨습니다')
    expect(fs.readFileSync(path.join(lib, 'concepts', 'rough.md'), 'utf8')).toContain('다섯 색이면 늘 됨.')
  })
})
