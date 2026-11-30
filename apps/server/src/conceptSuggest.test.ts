import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { humanBlocks } from './agentSuggest.js'
import { buildApp } from './app.js'

// 개념노트의 내 문단도 제안으로 (12/1 「개념노트 초안 검토」 시안 ③): 라이브러리가 git 저장소일 때 사람이 쓴 문단은 에이전트가 바로 바꾸지 못한다
describe('개념노트의 내 문단에 대한 제안', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const ME: [string, string] = ['Researcher', 'me@example.com']
  const CLAUDE: [string, string] = ['Claude', 'claude@agents.emergence-workbench']
  const file = (id: string) => path.join(lib, 'concepts', `${id}.md`)
  const text = (id: string) => fs.readFileSync(file(id), 'utf8')
  const commit = (who: [string, string]) => {
    const g = (...a: string[]) => execFileSync('git', ['-c', `user.name=${who[0]}`, '-c', `user.email=${who[1]}`, '-c', 'commit.gpgsign=false', ...a], { cwd: lib })
    g('add', '-A'); g('commit', '-qm', 'x')
  }
  const hash = async (id: string) => (await app.inject({ method: 'GET', url: `/api/concepts/${id}` })).json().hash as string
  const write = async (id: string, edits: { old: string; new: string; reason?: string }[]) => app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: { kind: 'concept', id }, baseHash: await hash(id), edits, agent: 'claude', summary: 'review' } })
  const held = async (scope = 'library') => (await app.inject({ method: 'GET', url: `/api/agent-edits/suggestions?scope=${encodeURIComponent(scope)}` })).json().suggestions as { id: string; key: string; before: string; after: string; reason?: string; section?: string; by?: string }[]
  const decide = (id: string, take: boolean) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id, take } })

  const HEAD = '---\ntitle: Rough\n---\n'
  const BODY = '# Rough\n\nv 차수 낮으면 바꿔서 칠하면 됨\n\n## 성질\n\n다섯 색이면 늘 됨.\n'

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-concept-suggest-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: lib })
    fs.writeFileSync(file('rough'), HEAD + BODY)
    commit(ME)
    // 에이전트가 덧붙인 문단 하나 (에이전트 이름의 커밋)
    fs.writeFileSync(file('rough'), `${HEAD}${BODY}\n에이전트가 쓴 문단.\n`)
    commit(CLAUDE)
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('본문만 문단으로 나눠 사람 문단을 안다 (머리말에 붙은 제목 줄도)', async () => {
    const body = text('rough').slice(HEAD.length)
    const mine = await humanBlocks(file('rough'), body)
    expect([...mine!].sort()).toEqual(['# Rough', '## 성질', 'v 차수 낮으면 바꿔서 칠하면 됨', '다섯 색이면 늘 됨.'].sort())
  })

  it('사람이 쓴 문단을 바꾸는 고침은 파일에 쓰지 않고 제안으로 남는다', async () => {
    const before = text('rough')
    const r = await write('rough', [{ old: 'v 차수 낮으면 바꿔서 칠하면 됨', new: 'A coloring of $G - v$ extends to $G$ around a vertex of low degree.', reason: '영어 본문 틀로 다듬음' }])
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ ok: true, changes: 0, suggested: 1, key: 'concept:rough' })
    // 받기 전에는 본문이 그대로다
    expect(text('rough')).toBe(before)
    const list = await held()
    expect(list).toMatchObject([{ key: 'concept:rough', before: 'v 차수 낮으면 바꿔서 칠하면 됨', after: 'A coloring of $G - v$ extends to $G$ around a vertex of low degree.', reason: '영어 본문 틀로 다듬음', by: 'claude', section: 'Rough' }])
    // 지식의 수정 검토 목록(scope=library)에도, 노트 key로도 보이고, 프로젝트 범위에는 없다
    expect((await app.inject({ method: 'GET', url: '/api/agent-edits?scope=library' })).json().suggestions).toHaveLength(1)
    expect(await held('concept:rough')).toHaveLength(1)
    expect(await held('some-project')).toEqual([])
  })

  it('같은 문단을 다시 고치자고 해도 제안이 겹쳐 쌓이지 않는다 (새 것이 옛 것을 갈음)', async () => {
    await write('rough', [{ old: 'v 차수 낮으면 바꿔서 칠하면 됨', new: 'A coloring of $G - v$ extends to $G$ by a Kempe recoloring.', reason: '다시 다듬음' }])
    const list = await held()
    expect(list).toHaveLength(1)
    expect(list[0]!.after).toBe('A coloring of $G - v$ extends to $G$ by a Kempe recoloring.')
  })

  it('에이전트가 쓴 문단은 지금처럼 바로 고치고 수정 검토에 오른다', async () => {
    const r = await write('rough', [{ old: '에이전트가 쓴 문단.', new: '에이전트가 고친 문단.' }])
    expect(r.json()).toMatchObject({ ok: true, changes: 1 })
    expect(r.json().suggested).toBeUndefined()
    expect(text('rough')).toContain('에이전트가 고친 문단.')
    expect(await held()).toHaveLength(1)
  })

  it('받기를 누른 문단만 파일에 들어가고, 버리면 파일은 그대로다', async () => {
    await write('rough', [{ old: '다섯 색이면 늘 됨.', new: 'Five colors always suffice.' }])
    const list = await held()
    expect(list).toHaveLength(2)
    const [first, second] = list
    const taken = await decide(first!.id, true)
    expect(taken.statusCode).toBe(200)
    expect(taken.json().hash).toBe(await hash('rough'))
    expect(text('rough')).toContain('A coloring of $G - v$ extends to $G$ by a Kempe recoloring.')
    expect(text('rough')).toContain('다섯 색이면 늘 됨.')
    // 머리말은 그대로
    expect(text('rough').startsWith(HEAD)).toBe(true)
    const kept = text('rough')
    expect((await decide(second!.id, false)).json()).toEqual({ ok: true })
    expect(text('rough')).toBe(kept)
    expect(await held()).toEqual([])
  })

  it('그사이 그 문단을 고쳤으면 받지 못하고(409) 제안은 남는다', async () => {
    await write('rough', [{ old: '다섯 색이면 늘 됨.', new: 'Five colors always suffice.' }])
    const [s] = await held()
    fs.writeFileSync(file('rough'), text('rough').replace('다섯 색이면 늘 됨.', '다섯 색이면 됨 (평면 그래프).'))
    expect((await decide(s!.id, true)).statusCode).toBe(409)
    expect(await held()).toHaveLength(1)
    expect(text('rough')).toContain('다섯 색이면 됨 (평면 그래프).')
  })
})
