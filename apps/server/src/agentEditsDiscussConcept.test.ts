// 개념노트에 이미 들어간 고침에서 묻기 (12/28): 물은 것과 답은 라이브러리의 그 개념노트 기록에 남고, 고친 글은 다시 검토받는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'

/** 사람이 쓴 문단: 비면 모두 에이전트의 것이다 */
const human = new Set<string>()
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set(human) }))

describe('개념노트의 바뀐 곳에서 묻기', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const target = { kind: 'concept', id: 'rough' }, key = 'concept:rough'
  type Hunk = { id: string; base: string; current: string; reason?: { reason: string } }
  type Comment = { kind: string; edit?: string; body: string; quote?: string; editBase?: string; state: string; answers: { by: string; body: string }[] }
  const text = () => fs.readFileSync(path.join(lib, 'concepts', 'rough.md'), 'utf8')
  const get = async (url: string) => (await app.inject({ method: 'GET', url })).json()
  const review = async (): Promise<{ hash: string; hunks: Hunk[]; record: unknown }> => (await get(`/api/agent-edits/review?key=${encodeURIComponent(key)}`)).review
  const write = async (payload: object) => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target, baseHash: (await get('/api/concepts/rough')).hash, agent: 'claude-code', edits: [], ...payload } })
  const talks = async (): Promise<Comment[]> => (await get('/api/researches/_library/comments/concept-rough')).comments
  const discuss = async (find: (h: Hunk) => boolean, say: string) => {
    const r = await review()
    return app.inject({ method: 'POST', url: '/api/agent-edits/discuss', payload: { key, hash: r.hash, hunk: r.hunks.find(find)!.id, ask: '수정', text: say } })
  }
  let answer = ''
  const ask = vi.fn(async (_job: { cwd: string; prompt: string }) => answer)
  const isInfo = (h: Hunk) => h.current.includes('aliases: ')

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-discuss-concept-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'rough.md'), '---\ntitle: Rough\n---\n# Rough\n\nAlpha.\n\nBeta.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), ask, agentCommits: false })
    expect((await write({ edits: [{ old: 'Alpha.', new: 'Alpha, sharper.' }, { old: 'Beta.', new: 'Beta!' }] })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('물은 것은 그 개념노트의 기록에 질문으로 남고 답이 이어진다 (노트는 그대로)', async () => {
    expect((await review()).record).toEqual({ rid: '_library', target: 'concept-rough', title: '개념노트 Rough', source: 'concepts/rough.md' })
    answer = 'Because the original was vague.'
    const before = text(), res = await discuss((h) => h.base === 'Alpha.', 'Why?')
    expect(res.statusCode).toBe(200)
    expect(res.json().file.comments).toMatchObject([{ kind: '질문', edit: '수정', editBase: 'Alpha.', quote: 'Alpha, sharper.', body: 'Why?', state: '대기' }])
    await vi.waitFor(async () => expect((await talks())[0]).toMatchObject({ state: '답함', answers: [{ by: 'claude', body: answer }, { by: '앱' }] }))
    expect(text()).toBe(before)
    expect(ask.mock.calls.at(-1)![0].cwd).toBe(lib)
    expect(ask.mock.calls.at(-1)![0].prompt).toContain('concepts/rough.md')
  })

  it('다시 고친 글은 노트에 들어가고 같은 바뀐 곳으로 검토를 기다린다', async () => {
    answer = 'Shorter.\n\n```before\nBeta!\n```\n\n```after\nBeta, done.\n```\n'
    expect((await discuss((h) => h.base === 'Beta.', 'shorter please')).statusCode).toBe(200)
    await vi.waitFor(() => expect(text()).toContain('Beta, done.'))
    expect((await review()).hunks.find((h) => h.base === 'Beta.')).toMatchObject({ current: 'Beta, done.', reason: { reason: 'shorter please' } })
  })

  it('그사이 사용자의 문단이 되었으면 바로 쓰지 않고 제안으로 남는다', async () => {
    expect((await write({ edits: [{ old: 'Alpha, sharper.', new: 'Alpha, sharper.\n\nGamma.' }] })).statusCode).toBe(200)
    human.add('# Rough')
    answer = '```before\n# Rough\n```\n```after\n# Rough idea\n```'
    const before = text()
    await discuss((h) => h.current.includes('Gamma.'), 'rename the heading')
    await vi.waitFor(async () => expect((await get('/api/agent-edits?scope=library')).suggestions).toMatchObject([{ before: '# Rough', after: '# Rough idea' }]))
    expect(text()).toBe(before)
    human.clear()
  })

  it('정보에도 물을 수 있고, 답이 바꾼 칸만 바뀐다', async () => {
    expect((await write({ info: { aliases: ['Rough draft'] }, infoReason: 'other name' })).statusCode).toBe(200)
    answer = 'Added one.\n\n```before\naliases: ["Rough draft"]\n```\n```after\nsubjects: []\naliases: ["Rough draft","Sketch"]\nrelated: []\nsources: []\n```'
    expect((await discuss(isInfo, 'add Sketch')).statusCode).toBe(200)
    await vi.waitFor(() => expect(text()).toContain('Sketch'))
    const c = (await talks()).at(-1)!
    // 본문에 없는 글이라 인용하지 않고, 기록 파일의 숨은 줄을 깨뜨리는 표시도 넣지 않는다
    expect(c.quote).toBeUndefined()
    expect(c.editBase).toMatch(/^subjects: /)
    expect(ask.mock.calls.at(-1)![0].prompt).not.toContain('concept-info')
    answer = '```before\nx\n```\n```after\nnot info\n```'
    await discuss(isInfo, 'again')
    await vi.waitFor(async () => expect((await talks()).at(-1)!.answers.at(-1)).toMatchObject({ by: '앱' }))
  })
})
