// 정본으로 옮기기 (명세 156 PR 3): 노트 하나를 옮기는 길, 여럿 고르는 창이 견주는 해시, 후보 카드와 그 답
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { CanonBodies, CanonCard, CanonCards, CanonMoved } from '@rw/core/contract/canon'
import type { NoteRow } from '@rw/core/contract/notes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { bodyHash } from './conceptNotes.js'

const AGENT = { 'x-rw-agent': 'claude-code' }, R = '/api/researches/p'
const WHY = { stable: '식이 굳었다', complete: '두 방법으로 셌다', alone: '기호를 풀어 적었다' }
let tmp: string, repo: string, app: ReturnType<typeof buildApp>, task: string, chat: string
const seen: RunInput[] = []
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> { seen.push(input); yield { type: 'session', id: 's' }; yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } }

const abs = (f: string) => path.join(repo, f)
const put = (id: string, head: Record<string, unknown> = {}, body = `${id} 본문\n`, name = 'note.md') => {
  const f = `workbench/notes/${id}/${name}`
  fs.mkdirSync(path.dirname(abs(f)), { recursive: true })
  fs.writeFileSync(abs(f), body); fs.writeFileSync(path.join(path.dirname(abs(f)), 'note.yaml'), YAML.stringify({ name: id, ...head }))
  return f
}
const call = async <T>(method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object, headers = {}, status = 200): Promise<T> => {
  const r = await app.inject({ method, url, headers, ...(payload && { payload }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}
const row = async (title: string) => (await call<{ notes: NoteRow[] }>('GET', `${R}/notes`)).notes.find((n) => n.title === title)
const bodies = async (...files: string[]) => (await call<CanonBodies>('GET', `${R}/canon/bodies?${files.map((f) => `file=${encodeURIComponent(f)}`).join('&')}`)).notes
const move = async (file: string, topic: string, body?: string, headers = {}, status = 200) => call<CanonMoved>('POST', `${R}/canon`, { file, topic, body: body ?? (await bodies(file))[0]!.body }, headers, status)
const ask = (payload: object, status = 200, c = chat) => call<{ card: string; replaced: boolean }>('POST', `/api/agent-chats/${c}/canon`, { why: WHY, ...payload }, AGENT, status)
const answer = (payload: object, headers = {}, status = 200) => call('POST', `/api/agent-chats/${chat}/canon-card`, payload, headers, status)
const chatOf = async (id = chat) => (await call<{ chat: Chat }>('GET', `/api/agent-chats/${id}`)).chat
const cards = async (id = chat): Promise<CanonCard[]> => (await chatOf(id)).items.filter((x: ChatItem): x is CanonCard => x.kind === 'canon')
const waiting = async () => (await call<CanonCards>('GET', `${R}/canon/cards`)).cards.map((x) => x.card.title)
const idle = (id = chat) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
const open = async () => { const id = (await call<{ chat: Chat }>('POST', '/api/agent-chats', { rid: 'p', text: '안녕' })).chat.id; await idle(id); return id }

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-canon-')); repo = path.join(tmp, 'p'); seen.length = 0
  for (const [id, title] of [['t', '꼭짓점 세기'], ['u', '사슬']]) { fs.mkdirSync(abs(`workbench/topics/${id}`), { recursive: true }); fs.writeFileSync(abs(`workbench/topics/${id}/topic.yaml`), `title: ${title}\n`) }
  fs.writeFileSync(abs('workbench/research.yaml'), 'title: P\ntask-format: 2\ntopics: [t, u]\n')
  fs.mkdirSync(path.join(tmp, 'library/concepts'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'config'))
  fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${path.join(tmp, 'library')}\nresearches:\n  - id: p\n    path: ${repo}\n`)
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner }); await app.ready()
  task = (await call<{ task: { id: string } }>('POST', `${R}/tasks`, { title: 'Check colours', task: 'Count.', endCondition: 'A table.' })).task.id
  chat = await open()
})
afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('노트 하나를 정본으로 옮긴다', () => {
  it('고른 주제의 ✓ 노트가 되고 「나온 작업」이 남는다. 폴더도 그 주제로 간다. 되돌릴 수 있다', async () => {
    const file = put('sum', { task })
    const done = await move(file, 't')
    expect(done.file).toBe('workbench/topics/t/sum/note.md')
    expect(await row('sum')).toMatchObject({ topics: ['t'], task, review: 'ok' })
    await call('POST', '/api/docs/undo', { undo: done.undo })
    expect(await row('sum')).toMatchObject({ file, topics: [], task })
    expect((await row('sum'))?.review).toBeUndefined()
  })

  it('옮기며 확인하므로 그 노트가 링크한 글의 본문 해시도 함께 적는다: 창에서 옮길 때와 카드에서 옮길 때 (C30)', async () => {
    const base = put('base', {}, '# base\n\nOne.\n'), mark = [{ note: base, hash: bodyHash('# base\n\nOne.\n') }]
    const checked = (file: string) => (YAML.parse(fs.readFileSync(path.join(path.dirname(abs(file)), 'note.yaml'), 'utf8')) as { checked?: { leans?: unknown } }).checked?.leans
    const done = await move(put('sum', { task }, '# sum\n\nUses [[base]].\n'), 't')
    expect(checked(done.file)).toEqual(mark)
    const { card } = await ask({ file: put('a', { task }, '# a\n\nUses [[base]].\n'), topic: 'u' })
    await answer({ card, answer: 'move', topic: 'u' })
    expect(checked('workbench/topics/u/a/note.md')).toEqual(mark)
  })

  it('보고 노트(성격 「요약」)도 옮긴다 (C20)', async () => {
    await move(put('report', { task, kind: 'summary' }), 't')
    expect(await row('report')).toMatchObject({ topics: ['t'], task, kind: 'summary', review: 'ok' })
  })

  it('주제에 있던 확인 전 노트는 「옮기기」와 같이 주 주제만 바뀌고 나머지 주제는 남는다', async () => {
    fs.mkdirSync(abs('workbench/topics/v'), { recursive: true }); fs.writeFileSync(abs('workbench/topics/v/topic.yaml'), 'title: 색\n')
    fs.writeFileSync(abs('workbench/research.yaml'), 'title: P\ntask-format: 2\ntopics: [t, u, v]\n')
    await move(put('old', { topics: ['u', 'v'] }), 't')
    expect((await row('old'))?.topics).toEqual(['t', 'v'])
  })

  it('그새 본문이 바뀌었으면 옮기지 않는다. 본문이 그대로면 노트 정보가 바뀌어도 옮긴다 (C29)', async () => {
    const file = put('a', { task }), body = (await bodies(file))[0]!.body
    fs.appendFileSync(abs(file), '더함\n')
    await move(file, 't', body, {}, 409)
    expect(await row('a')).toMatchObject({ topics: [], task })
    expect((await row('a'))?.review).toBeUndefined()
    const b = put('b', { task }), hash = (await bodies(b))[0]!.body
    fs.writeFileSync(path.join(path.dirname(abs(b)), 'note.yaml'), YAML.stringify({ name: 'b', task, star: true }))
    await move(b, 't', hash)
    expect(await row('b')).toMatchObject({ topics: ['t'], star: true, review: 'ok' })
  })

  it('에이전트 · 없는 주제 · LaTeX 노트 · 이미 정본인 노트는 거절한다', async () => {
    const file = put('a', { task }), tex = put('l', { task }, '\\section{L}\n', 'main.tex'), canon = put('c', { topics: ['t'] })
    await move(file, 't', undefined, AGENT, 403)
    await move(file, 'gone', undefined, {}, 400)
    await move(tex, 't', undefined, {}, 400)
    await move(canon, 't')
    const now = (await row('c'))!.file
    await move(now, 'u', undefined, {}, 409)
    expect((await bodies(file, tex, now)).map((x) => x.no)).toEqual([undefined, 'latex', 'canon'])
    expect(await row('a')).toMatchObject({ topics: [], task })
  })
})

describe('정본 후보 카드 (C7)', () => {
  it('카드만 열리고 노트는 그대로다. 노트 위에서 볼 목록에도 나온다', async () => {
    const file = put('a', { task })
    await ask({ file, topic: 't' })
    expect((await cards())[0]).toMatchObject({ title: 'a', task, topic: 't', why: WHY })
    expect(await row('a')).toMatchObject({ topics: [] })
    expect(await waiting()).toEqual(['a'])
    const list = await call<{ chats: { id: string; waiting?: { text: string } }[] }>('GET', '/api/agent-chats')
    expect(list.chats.find((c) => c.id === chat)?.waiting?.text).toBe('정본으로 옮길까요? · P › a')
  })

  it('「옮기고 확인함」을 누르면 고른 주제의 정본이 된다. 에이전트는 답하지 못하고, 답은 다음 말에 전한다', async () => {
    const { card } = await ask({ file: put('a', { task }), topic: 't' })
    for (const x of [{ card, answer: 'move', topic: 't' }, { card, answer: 'drop' }]) await answer(x, AGENT, 403)
    expect(await row('a')).toMatchObject({ topics: [] })
    await answer({ card, answer: 'move', topic: 'u' })
    expect(await row('a')).toMatchObject({ topics: ['u'], task, review: 'ok' })
    expect((await cards())[0]).toMatchObject({ answer: 'moved', to: '사슬' })
    expect(await waiting()).toEqual([])
    await answer({ card, answer: 'drop' }, {}, 409)
    await call('POST', `/api/agent-chats/${chat}/messages`, { text: '다음은?' })
    await idle()
    expect(seen.at(-1)?.prompt).toContain('moved it to the topic "사슬" and marked it as reviewed')
  })

  it('카드가 열린 뒤 본문이 바뀌었으면 옮기지 않고 카드가 남는다', async () => {
    const file = put('a', { task }), { card } = await ask({ file })
    fs.appendFileSync(abs(file), '더함\n')
    await answer({ card, answer: 'move', topic: 't' }, {}, 409)
    expect((await cards())[0]?.answer).toBeUndefined()
    expect(await row('a')).toMatchObject({ topics: [] })
  })

  it('다른 길로 옮기면 기다리던 카드도 닫힌다', async () => {
    const file = put('a', { task })
    await ask({ file })
    await move(file, 't')
    expect((await cards())[0]).toMatchObject({ answer: 'moved', to: '꼭짓점 세기' })
  })

  it('「있는 정본에 합치기」는 이 대화에 바로 맡기고 작업 노트는 그대로다', async () => {
    const same = await move(put('canon', { topics: ['t'] }), 't'), file = put('a', { task })
    const { card } = await ask({ file, same: { file: same.file, why: '같은 표다' } })
    await answer({ card, answer: 'merge' })
    await idle()
    expect(seen.at(-1)?.prompt).toContain(`add what is missing to ${same.file} with note_edit`)
    expect((await cards())[0]).toMatchObject({ answer: 'merging', told: true })
    expect(await row('a')).toMatchObject({ topics: [], task })
  })

  it('한 노트의 카드는 하나다: 다른 대화의 옛 카드도 새 카드가 대신한다', async () => {
    const file = put('a', { task }), first = await ask({ file }), other = await open()
    expect(await ask({ file })).toMatchObject({ card: first.card, replaced: false })
    expect((await ask({ file, topic: 't' }, 200, other)).replaced).toBe(true)
    expect((await cards())[0]?.answer).toBe('withdrawn')
    expect(await waiting()).toEqual(['a'])
  })

  it('주제에 있는 노트 · LaTeX 노트 · 정본이 아닌 same · 없는 주제로는 카드를 열지 않는다', async () => {
    const file = put('a', { task }), topic = put('b', { topics: ['t'] })
    await ask({ file: topic }, 400)
    await ask({ file: put('l', { task }, '\\section{L}\n', 'main.tex') }, 400)
    await ask({ file, same: { file: topic, why: '같다' } }, 400)
    await ask({ file, topic: 'gone' }, 404)
    expect(await cards()).toEqual([])
  })
})
