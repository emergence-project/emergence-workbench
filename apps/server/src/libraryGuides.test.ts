// 빈 라이브러리의 인터뷰와, 라이브러리 대화가 카드로 제안하는 글 둘 (명세 171 PR 2)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID, subjectsYaml } from '@rw/core'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { buildApp } from './app.js'
import { SCREEN } from './testPassword.js'

type Card = Extract<ChatItem, { kind: 'guide' }>

describe('라이브러리의 인터뷰와 카드', () => {
  let tmp: string, lib: string, app: ReturnType<typeof buildApp>
  const prompts: string[] = []
  const runner: AgentRunner = async function* (o): AsyncIterable<RunEvent> {
    prompts.push(JSON.stringify(o))
    yield { type: 'session', id: 's1' }
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  const at = (f: string) => path.join(lib, f), read = (f: string) => fs.readFileSync(at(f), 'utf8')
  const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text) }
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload })
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  /** 라이브러리의 주 대화를 처음 연다 */
  const open = async () => {
    const id = (await post('/api/agent-chats/main', { rid: LIBRARY_RID })).json().chat.id as string
    await post(`/api/agent-chats/${id}/open-main`, {}); await idle(id)
    return id
  }
  const propose = (chat: string, file: string, edits: { old: string; new: string }[]) => post('/api/agent-central/guide/add', { chat, file, edits })
  const answer = (chat: string, card: string, more: object = {}) => app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/guide-card`, headers: SCREEN, payload: { card, answer: 'approve', ...more } })
  const cards = async (chat: string) => (await chatOf(chat)).items.filter((x): x is Card => x.kind === 'guide')

  beforeEach(() => {
    prompts.length = 0
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-lib-guide-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(lib); fs.mkdirSync(path.join(tmp, 'config'))
    fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner })
  })
  afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('빈 라이브러리는 인터뷰로 시작한다. README와 서식만 있어도 빈 것이다 (C5)', async () => {
    put('README.md', '# lib\n'); put('preamble/base.tex', '% x\n')
    await open()
    expect(prompts[0]).toContain('Interview the user briefly in Korean')
    expect(prompts[0]).not.toContain('First run a basic check')
    // 노트의 구조는 틀 파일이 아니라 규칙(README의 표)으로 제안한다 (12/30 사용자)
    expect(prompts[0]).toContain('the table of sections to add for each kind of concept')
    expect(prompts[0]).not.toMatch(/template of new notes/)
    expect(fs.readdirSync(lib).sort()).toEqual(['README.md', 'preamble'])
  })

  it.each([
    ['분류', 'subjects.yaml', 'a:\n  name: A\n'], ['개념노트', 'concepts/A.md', '# A\n'], ['논문', 'references.bib', '@article{k,\n title={T}\n}\n'],
  ])('%s가 있으면 기본 점검으로 시작한다 (C5)', async (_, file, text) => {
    put(file, text)
    await open()
    expect(prompts[0]).toContain('First run a basic check')
  })

  it('분류 카드를 승인하면 subjects.yaml이 생기고 분류를 더할 수 있다. 읽히지 않는 분류와 이미 있는 파일에는 카드가 열리지 않는다 (C6)', async () => {
    const id = await open(), add = (text: string) => propose(id, 'subjects.yaml', [{ old: '', new: text }])
    for (const bad of ['a: [', 'Economy: { name: 경제사 }', 'a/b: { name: B }', '# 없음']) {
      const r = await add(bad)
      expect(r.statusCode, bad).toBeGreaterThanOrEqual(400); expect(r.json().error, bad).toBeTruthy()
    }
    expect(await cards(id)).toEqual([])
    const r = await add('economy: { name: 경제사 }\nsources: { name: 사료 }\neconomy/trade:\n  name: 무역\n')
    expect(r.statusCode, r.body).toBe(200)
    const items = [{ id: 'economy', name: '경제사' }, { id: 'economy/trade', name: '무역' }, { id: 'sources', name: '사료' }]
    expect((await cards(id))[0]!.guide).toMatchObject({ fresh: 'library', edits: [{ old: '', new: subjectsYaml(items) }] })
    expect(fs.existsSync(at('subjects.yaml'))).toBe(false)
    const renamed = subjectsYaml([{ id: 'economy', name: '경제' }, ...items.slice(1)])
    expect((await answer(id, r.json().card, { texts: [renamed.trimEnd()] })).statusCode).toBe(200)
    expect((await cards(id))[0]!.answer).toBe('applied')
    const tree = (await app.inject({ url: '/api/subjects' })).json()
    expect(tree.items.map((s: { name: string }) => s.name)).toEqual(['경제', '무역', '사료'])
    expect((await post('/api/subjects', { name: 'Letters', parent: 'sources', baseHash: tree.hash })).statusCode).toBe(200)
    const was = read('subjects.yaml'), again = await add('x: { name: X }')
    expect(again.statusCode).toBe(409); expect(read('subjects.yaml')).toBe(was)
  })

  it('그새 분류가 생겼으면 승인해도 덮지 않는다', async () => {
    const id = await open(), card = (await propose(id, 'subjects.yaml', [{ old: '', new: 'a: { name: A }' }])).json().card
    put('subjects.yaml', 'mine:\n  name: Mine\n')
    expect((await answer(id, card)).statusCode).toBe(200)
    expect((await cards(id))[0]!.answer).toBe('stale')
    expect(read('subjects.yaml')).toBe('mine:\n  name: Mine\n')
  })

  it('README.md는 concepts 절만 고친다. 다른 절과 제목 줄은 그대로다', async () => {
    put('README.md', '# lib\n\n## concepts/ — 규칙\n\n- 출처를 적습니다.\n\n## preamble/\n\n- 그대로\n')
    const id = await open()
    for (const bad of [{ old: '## concepts/', new: '## other/' }, { old: '', new: '## 새 절\n\n- x' }]) expect((await propose(id, 'README.md', [bad])).statusCode).toBe(400)
    expect((await propose(id, 'README.md', [{ old: '- 그대로', new: '- 바꿈' }])).statusCode).toBe(400)
    const r = await propose(id, 'README.md', [{ old: '', new: '- 제목은 한국어로 씁니다.' }])
    expect(r.statusCode, r.body).toBe(200)
    await answer(id, r.json().card)
    expect(read('README.md')).toBe('# lib\n\n## concepts/ — 규칙\n\n- 출처를 적습니다.\n- 제목은 한국어로 씁니다.\n\n## preamble/\n\n- 그대로\n')
  })

  it('README.md가 없으면 앱의 기본 규칙에 더해 만든다', async () => {
    const id = await open(), r = await propose(id, 'README.md', [{ old: '', new: '- 제목은 한국어로 씁니다.' }])
    expect(r.statusCode, r.body).toBe(200)
    expect((await cards(id))[0]!.guide.fresh).toBe('library')
    await answer(id, r.json().card)
    expect(read('README.md')).toMatch(/^# 라이브러리\n\n## concepts\//)
    expect(read('README.md')).toMatch(/- 제목은 한국어로 씁니다\.\n$/)
    expect((await app.inject({ url: '/api/concepts/rules' })).json().rules.text).toMatch(/^## concepts\//)
  })

  it('성격에 따라 더할 절의 표에 줄을 더하면 에이전트가 읽는 규칙에 들어간다 (12/30 사용자, 명세 171)', async () => {
    const id = await open(), last = /^\| 양:.*$/m.exec((await app.inject({ url: '/api/concepts/rules' })).json().rules.text)![0]
    const row = '| 사건: 왜 일어났고 무엇이 바뀌었나 | **Background**, **Course**, **Consequences** |'
    const r = await propose(id, 'README.md', [{ old: last, new: `${last}\n${row}` }])
    expect(r.statusCode, r.body).toBe(200)
    expect(fs.existsSync(at('README.md'))).toBe(false)
    await answer(id, r.json().card)
    const text = (await app.inject({ url: '/api/concepts/rules' })).json().rules.text as string
    expect(text).toContain(`${last}\n${row}\n`)
    for (const w of ['**요약**', '**Definition**', '**Steps**']) expect(text).toContain(w)
  })

  it('라이브러리 대화는 그 밖의 파일을 제안하지 못한다', async () => {
    const id = await open()
    for (const file of ['AGENTS.md', 'common', '../x.md', 'papers.yaml', '.workbench/concept-template.md']) expect((await propose(id, file, [{ old: '', new: 'x' }])).statusCode, file).toBe(403)
  })
})
