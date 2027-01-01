import path from 'node:path'
import fs from 'node:fs'
// 앱 밖 에이전트(pnpm mcp)의 피드백 도구 (12/1 사용자 결정 「자주 쓰는 피드백 일은 셸 명령 대신 MCP 도구로」):
// feedback_list · feedback_read(take로 맡기) · feedback_answer가 앱 서버 API를 거쳐 맡고 적는다. 맡기는 pnpm agent:feedback --me와 같은 handoff.yaml
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import { createMcpServer } from './mcp.js'
import { feedbackAgentName } from './mcpChats.js'
import { tmp, useSampleApp } from './testkit.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { judge, type PolicyCtx } from './agentChats.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { machineName } from './backup.js'
import { thisDevice, writeDevice } from './devices.js'
import { addFeedbackComment } from './feedback.js'

useSampleApp()

const textOf = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { type: string; text: string }[])[0]!.text

async function setup(name: string, more: Partial<Parameters<typeof buildApp>[0]> = {}) {
  const dir = path.join(tmp, `feedback-${name}`)
  const fb = buildApp({ ...more, configDir: path.join(tmp, `config-${name}`), feedbackDir: dir, agentApp: sampleAppWork(path.join(tmp, `wt-${name}`)), agentRunner: async function* () { yield { type: 'session', id: 's1' }; yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } } })
  const f = (async (input: string | URL, init?: RequestInit) => {
    const u = new URL(String(input))
    const res = await fb.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json' } }) })
    return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, outside: true }).connect(a)
  const c = new Client({ name: 'test', version: '0' })
  await c.connect(b)
  // 같은 분에 같은 부위면 키가 같아진다: 부위를 항목마다 다르게
  let n = 0
  const add = async (kind: string, text: string) => {
    const e = (await fb.inject({ method: 'POST', url: '/api/feedback', payload: { kind, target: `홈 › 달력 ${++n}`, text } })).json().entry
    return `${e.date} ${e.time} ${e.target}`
  }
  const status = () => (fs.existsSync(path.join(dir, 'status.yaml')) ? YAML.parse(fs.readFileSync(path.join(dir, 'status.yaml'), 'utf8')) ?? {} : {}) as Record<string, Record<string, unknown>>
  const claims = () => (fs.existsSync(path.join(dir, 'handoff.yaml')) ? YAML.parse(fs.readFileSync(path.join(dir, 'handoff.yaml'), 'utf8')) ?? {} : {}) as Record<string, { machine: string }>
  /** 같은 앱에 다른 입구로 붙은 클라이언트 (대화 종류별) */
  const other = async (o: { central?: boolean; appChat?: string; chat?: string }) => {
    const [x, y] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, ...o }).connect(x)
    const cl = new Client({ name: 'test', version: '0' })
    await cl.connect(y)
    return cl
  }
  return { fb, c, dir, add, status, claims, other }
}

describe('앱 밖 에이전트의 피드백 도구 (12/1)', () => {
  it('세 도구가 붙고, 차례 보기 → 맡기 → 처리 기록이 앱을 거쳐 적힌다', async () => {
    const { fb, c, add, status, claims } = await setup('mcp-out')
    const names = (await c.listTools()).tools.map((x) => x.name).filter((n) => /feedback/.test(n)).sort()
    // 피드백을 남기는 카드(feedback_add)는 중앙에만
    expect(names).toEqual(['feedback_answer', 'feedback_list', 'feedback_read', 'feedback_release', 'feedback_report', 'feedback_report_results'])
    expect(c.getInstructions()).toContain('feedback_list → feedback_read with take: true')
    const key = await add('질문', '달력의 점은 무슨 뜻인가요?')
    const turns = JSON.parse(textOf(await c.callTool({ name: 'feedback_list', arguments: {} }))) as { key: string; reasons: string[]; by?: string; group?: number }[]
    expect(turns.find((x) => x.key === key)).toMatchObject({ key, reasons: [expect.any(String)] })
    expect(turns[0]!.group).toBeUndefined()
    // take: 읽으며 이 이름으로 맡는다
    const took = textOf(await c.callTool({ name: 'feedback_read', arguments: { key, take: true, me: 'agent-test' } }))
    expect(took).toMatch(/^Taken as agent-test until /)
    expect(claims()[key]?.machine).toBe('agent-test')
    const again = JSON.parse(textOf(await c.callTool({ name: 'feedback_list', arguments: {} }))) as { key: string; by?: string }[]
    expect(again.find((x) => x.key === key)?.by).toBe('agent-test')
    // 처리 기록: 유형표 밖의 상태는 도구가 막는다
    expect((await c.callTool({ name: 'feedback_answer', arguments: { key, state: '승인', note: 'x', me: 'agent-test' } })).isError).toBe(true)
    // state에는 note가 있어야 한다 (계약)
    expect((await c.callTool({ name: 'feedback_answer', arguments: { key, state: '답변', me: 'agent-test' } })).isError).toBe(true)
    expect(status()[key]).toBeUndefined()
    const out = textOf(await c.callTool({ name: 'feedback_answer', arguments: { key, state: '답변', note: '답변: 있음\n오늘 한 일이 있는 날입니다.', understood: '점의 뜻', me: 'agent-test' } }))
    expect(out).toBe(`Recorded 답변 on ${key}. The feedback screen shows it now.`)
    expect(status()[key]).toMatchObject({ state: '답변', note: '답변: 있음\n오늘 한 일이 있는 날입니다.', understood: '점의 뜻', by: 'agent-test' })
    // 처리한 뒤에는 사용자 차례: 다시 적지 않는다
    const late = await c.callTool({ name: 'feedback_answer', arguments: { key, state: '답변', note: '답변: 없음', me: 'agent-test' } })
    expect(late.isError).toBe(true)
    expect(textOf(late)).toMatch(/^409 /)
    expect(status()[key]?.note).toBe('답변: 있음\n오늘 한 일이 있는 날입니다.')
    await fb.close()
  })

  it('다른 이름이 맡았거나 앱의 대화가 맡은 항목은 맡지도 적지도 않는다', async () => {
    const { fb, c, dir, add, status, claims } = await setup('mcp-claim')
    const key = await add('수정', '달력 칸이 좁습니다')
    // 다른 에이전트(pnpm agent:feedback --me other)가 이번 차례에 맡았다
    const at = new Date()
    fs.writeFileSync(path.join(dir, 'handoff.yaml'), YAML.stringify({ [key]: { machine: 'agent-other', at: at.toISOString(), until: new Date(at.getTime() + 3600_000).toISOString() } }))
    const take = await c.callTool({ name: 'feedback_read', arguments: { key, take: true, me: 'agent-test' } })
    expect(take.isError).toBe(true)
    expect(textOf(take)).toContain('agent-other')
    const ans = await c.callTool({ name: 'feedback_answer', arguments: { key, state: '반영', note: '수정 완료 (#9)', pr: 9, me: 'agent-test' } })
    expect(ans.isError).toBe(true)
    expect(status()[key]).toBeUndefined()
    expect(claims()[key]?.machine).toBe('agent-other')
    // 같은 이름이면 이어서 맡고 적는다 (commit은 pr에서)
    expect(textOf(await c.callTool({ name: 'feedback_answer', arguments: { key, state: '반영', note: '수정 완료 (#9)', pr: 9, me: 'agent-other', done_when: [{ text: '칸이 넓다.', pr: true }, { text: '맥 앱 창에서도 같다.', user: true }] } }))).toBe(`Recorded 반영 on ${key}. The feedback screen shows it now.`)
    expect(status()[key]).toMatchObject({ state: '반영', commit: '#9', by: 'agent-other' })
    // 새 판이 통과 표시를 떼면 답이 그 수를 알린다 (12/28): 전에는 「Recorded 반영」뿐이라 7/8이 0/8이 된 것을 몰랐다
    const redo = () => fb.inject({ method: 'PUT', url: '/api/feedback/review', payload: { key, verdict: '반려', note: '다시' } })
    const answer = async (extra: object) => textOf(await c.callTool({ name: 'feedback_answer', arguments: { key, state: '반영', note: '수정 완료 (#9)', pr: 9, me: 'agent-other', ...extra } }))
    expect((await redo()).statusCode).toBe(200)
    expect(await answer({})).toContain('1 done_when line lost the pr or app mark')
    expect(status()[key]).toMatchObject({ done_when: [{ text: '칸이 넓다.' }, { text: '맥 앱 창에서도 같다.', user: true }] })

    // 앱의 피드백 대화가 맡은 항목
    const k2 = await add('질문', '달력은 몇 주를 보이나요?')
    const ho = await fb.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: k2 } })
    expect(ho.statusCode, ho.body).toBe(200)
    const turns = JSON.parse(textOf(await c.callTool({ name: 'feedback_list', arguments: {} }))) as { key: string; chat?: string }[]
    expect(turns.find((x) => x.key === k2)?.chat).toBeTruthy()
    const busy = await c.callTool({ name: 'feedback_answer', arguments: { key: k2, state: '답변', note: '답변: 있음', me: 'agent-test' } })
    expect(busy.isError).toBe(true)
    expect(textOf(busy)).toMatch(/^409 /)
    expect(status()[k2]).toBeUndefined()
    await fb.close()
  })

  it('이 사본에서 차례가 아니면 개인 저장소를 한 번 받고 다시 본 뒤에 거절한다 (12/13 에이전트 제안: 서버 컴퓨터의 사본이 막 누른 진행을 아직 받지 않음)', async () => {
    let onPull = () => {}
    const pulls = vi.fn(async () => { onPull(); return { ok: true } })
    const { c, dir, add } = await setup('mcp-stale', { feedbackSync: pulls, feedbackPublish: true })
    const key = await add('수정', '달력 칸이 좁습니다')
    // 처리해 둔 항목 (사용자 차례)
    const [date, time] = key.split(' ')
    const handled = new Date(`${date}T${time}:00`).getTime() + 60_000
    const local = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    fs.writeFileSync(path.join(dir, 'status.yaml'), YAML.stringify({ [key]: { state: '반영', note: '수정 완료 (#9)', commit: '#9', handled_at: local(handled), by: 'agent-test' } }))
    // 사용자 차례: 받아도 그대로면 처음 까닭(차례 아님)으로 거절한다
    const before = pulls.mock.calls.length
    const no = await c.callTool({ name: 'feedback_read', arguments: { key, take: true, me: 'agent-test' } })
    expect(no.isError).toBe(true)
    expect(textOf(no)).toContain('에이전트 차례가 아닌')
    expect(pulls.mock.calls.length).toBe(before + 1)
    // 다른 컴퓨터에서 누른 진행이 받기로 들어오면 차례가 되어 맡기로 넘어간다 (여기서는 올릴 저장소가 없어 올리기에서 멈춘다)
    onPull = () => fs.writeFileSync(path.join(dir, 'reviews.yaml'), YAML.stringify({ [key]: { at: local(handled + 60_000), verdict: '진행' } }))
    const took = await c.callTool({ name: 'feedback_read', arguments: { key, take: true, me: 'agent-test' } })
    expect(textOf(took)).not.toContain('에이전트 차례가 아닌')
  })

  it('맡음 풀기: 이 이름의 맡음만 푼다 (12/8 #926, pnpm agent:feedback --release와 같다)', async () => {
    const { fb, c, dir, add, claims } = await setup('mcp-release')
    const k1 = await add('질문', '달력의 주는 어디서 시작하나요?')
    const k2 = await add('질문', '달력의 오늘은 어떻게 보이나요?')
    const k3 = await add('질문', '달력을 접을 수 있나요?')
    for (const k of [k1, k2]) expect(textOf(await c.callTool({ name: 'feedback_read', arguments: { key: k, take: true, me: 'agent-test' } }))).toMatch(/^Taken as agent-test/)
    // 다른 이름의 맡음은 그대로 둔다
    const at = new Date()
    const doc = YAML.parse(fs.readFileSync(path.join(dir, 'handoff.yaml'), 'utf8')) as Record<string, unknown>
    fs.writeFileSync(path.join(dir, 'handoff.yaml'), YAML.stringify({ ...doc, [k3]: { machine: 'agent-other', at: at.toISOString(), until: new Date(at.getTime() + 3600_000).toISOString() } }))
    // key 하나만
    expect(textOf(await c.callTool({ name: 'feedback_release', arguments: { key: k1, me: 'agent-test' } }))).toBe('Released 1 item taken as agent-test.')
    expect(Object.keys(claims()).sort()).toEqual([k2, k3].sort())
    // key 없이: 이 이름의 남은 맡음 모두
    expect(textOf(await c.callTool({ name: 'feedback_release', arguments: { me: 'agent-test' } }))).toBe('Released 1 item taken as agent-test.')
    expect(Object.keys(claims())).toEqual([k3])
    expect(textOf(await c.callTool({ name: 'feedback_release', arguments: { me: 'agent-test' } }))).toBe('Nothing is taken as agent-test.')
    // 푼 항목은 다시 맡을 수 있다
    expect(textOf(await c.callTool({ name: 'feedback_read', arguments: { key: k1, take: true, me: 'agent-again' } }))).toMatch(/^Taken as agent-again/)
    await fb.close()
  })

  it('맡음 풀기는 컴퓨터 이름을 받지 않고, 이 컴퓨터의 대화가 맡은 항목은 이름이 같아도 그대로 둔다 (12/9 #928 지적 5)', async () => {
    const backup = path.join(tmp, 'backup-mcp-release-guard')
    writeDevice(backup, thisDevice('other-mac', undefined))
    const { fb, c, dir, add, claims } = await setup('mcp-release-guard', { backup: { dir: backup, remote: null } })
    const k1 = await add('질문', '달력의 주는 어디서 시작하나요?')
    const k2 = await add('질문', '달력의 오늘은 어떻게 보이나요?')
    // k2는 이 컴퓨터의 피드백 대화가 맡았다
    expect((await fb.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: k2 } })).statusCode).toBe(200)
    const at = new Date(), until = new Date(at.getTime() + 3600_000).toISOString()
    fs.writeFileSync(path.join(dir, 'handoff.yaml'), YAML.stringify({ [k1]: { machine: 'agent-test', at: at.toISOString(), until }, [k2]: { machine: 'agent-test', at: at.toISOString(), until } }))
    // 이 컴퓨터 · 다른 컴퓨터의 이름은 거절한다 (앱 대화가 맡을 때 쓰는 이름)
    for (const me of [machineName(), 'other-mac']) {
      const r = await c.callTool({ name: 'feedback_release', arguments: { me } })
      expect(r.isError, me).toBe(true)
      expect(textOf(r)).toMatch(/^400 /)
    }
    expect(Object.keys(claims()).sort()).toEqual([k1, k2].sort())
    // 이 이름의 맡음 가운데 앱 대화가 맡은 k2는 두고 k1만 푼다
    expect(textOf(await c.callTool({ name: 'feedback_release', arguments: { me: 'agent-test' } }))).toBe('Released 1 item taken as agent-test.')
    expect(Object.keys(claims())).toEqual([k2])
    expect(textOf(await c.callTool({ name: 'feedback_release', arguments: { key: k2, me: 'agent-test' } }))).toMatch(/^Nothing is taken as agent-test/)
    await fb.close()
  })

  it('앞 차례를 앱 대화가 다룬 항목도, 그 뒤 앱 밖 에이전트가 맡았으면 풀 수 있다 (12/9 #928 N2)', async () => {
    const { fb, c, dir, add, claims } = await setup('mcp-release-later')
    const k = await add('질문', '달력의 주 번호를 보일 수 있나요?')
    expect((await fb.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: k } })).statusCode).toBe(200)
    // 그 뒤(코멘트 시각은 분 단위라 한 시간 뒤로) 사용자가 코멘트를 달아 새 차례가 되고, 앱 밖 에이전트가 맡는다
    addFeedbackComment(dir, k, '주 번호는 왼쪽에요', new Date(Date.now() + 3600_000))
    expect(textOf(await c.callTool({ name: 'feedback_read', arguments: { key: k, take: true, me: 'agent-test' } }))).toMatch(/^Taken as agent-test/)
    expect(textOf(await c.callTool({ name: 'feedback_release', arguments: { me: 'agent-test' } }))).toBe('Released 1 item taken as agent-test.')
    expect(claims()[k]).toBeUndefined()
    await fb.close()
  })

  it('앱 고치기 · 피드백 대화는 차례 목록(feedback_list)을 보되 맡기 · 풀기 도구는 없다 (12/8 #926)', async () => {
    const { fb, add, other } = await setup('mcp-app-turns')
    const key = await add('질문', '달력의 칸 수는?')
    const app = await other({ appChat: 'c-1', chat: 'c-1' })
    const names = (await app.listTools()).tools.map((x) => x.name)
    expect(names).toContain('feedback_list')
    expect(names).not.toContain('feedback_release')
    const turns = JSON.parse(textOf(await app.callTool({ name: 'feedback_list', arguments: {} }))) as { key: string; group?: number }[]
    expect(turns.find((x) => x.key === key)).toBeTruthy()
    expect(turns.every((x) => x.group === undefined)).toBe(true)
    // 프로젝트 대화에는 없다
    expect((await (await other({ chat: 'p-1' })).listTools()).tools.some((x) => x.name === 'feedback_list')).toBe(false)
    await fb.close()
  })

  it('앱의 피드백 대화도 새 판이 통과 표시를 떼면 그 수와 다시 다는 길을 듣는다 (12/28)', async () => {
    const { fb, add, other, status } = await setup('mcp-app-dropped')
    const key = await add('수정', '달력 칸이 좁다')
    const ho = await fb.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key } })
    expect(ho.statusCode, ho.body).toBe(200)
    const id = ho.json().chat.id as string
    const idle = () => vi.waitFor(async () => expect((await fb.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))
    await idle()
    expect((await fb.inject({ method: 'POST', url: `/api/agent-chats/${id}/app/submit`, payload: { title: '달력 칸', body: '' } })).statusCode).toBe(200)
    const app = await other({ appChat: id, chat: id })
    const answer = async (extra: object) => textOf(await app.callTool({ name: 'feedback_answer', arguments: { state: '반영', note: '수정 완료 (#234)', ...extra } }))
    const lines = [{ text: '칸이 넓다.', pr: true }, { text: '글이 다 보인다.', pr: true }, { text: '맥 앱 창에서도 같다.', user: true }]
    // 떨어진 것이 없으면 말하지 않는다
    expect(await answer({ done_when: lines })).not.toContain('lost the pr or app mark')
    const redo = async () => expect((await fb.inject({ method: 'PUT', url: '/api/feedback/review', payload: { key, verdict: '반려', note: '다시' } })).statusCode).toBe(200)
    await redo()
    // done_when을 빼면 글만 이어진다. 「내가 확인」은 통과 표시가 아니라 남고, 떨어진 수에도 들지 않는다
    const out = await answer({})
    expect(out).toContain('2 done_when lines lost the pr or app mark in this new version.')
    expect(out).toContain('Send done_when alone (no state)')
    expect(status()[key]!.done_when).toEqual([{ text: '칸이 넓다.' }, { text: '글이 다 보인다.' }, { text: '맥 앱 창에서도 같다.', user: true }])
    // 안내대로 명세만 보내면 표시가 돌아오고 더 말하지 않는다
    expect(textOf(await app.callTool({ name: 'feedback_answer', arguments: { done_when: lines } }))).not.toContain('lost the pr or app mark')
    expect(status()[key]!.done_when).toEqual(lines)
    await fb.close()
  })

  it('맡기 · 처리 기록 도구는 outside로 밝힌 입구에만: id 없이 열린 입구와 중앙 · 앱 대화에는 없다 (12/1 검토)', async () => {
    const { fb, other } = await setup('mcp-kinds')
    const tools = async (o: Parameters<typeof other>[0]) => (await (await other(o)).listTools()).tools
    for (const o of [{}, { central: true }, { appChat: 'c-1', chat: 'c-1' }, { chat: 'p-1' }]) {
      const ts = await tools(o)
      const read = ts.find((x) => x.name === 'feedback_read')
      expect(read?.inputSchema.properties ?? {}, JSON.stringify(o)).not.toHaveProperty('take')
      expect(ts.some((x) => x.name === 'feedback_answer' && !o.appChat), JSON.stringify(o)).toBe(false)
      expect(ts.some((x) => x.name === 'feedback_release'), JSON.stringify(o)).toBe(false)
    }
    expect((await (await other({})).getInstructions())).not.toContain('feedback_list')
    await fb.close()
  })

  it('개인 저장소가 없어도 앱 밖 에이전트가 맡은 항목은 저절로 맡기기 · 손으로 맡기기 · 중앙의 차례 목록이 건너뛴다 (12/1 검토)', async () => {
    const { fb, c, add, claims } = await setup('mcp-skip')
    const k = await add('질문', '달력은 언제부터 보이나요?')
    expect(textOf(await c.callTool({ name: 'feedback_read', arguments: { key: k, take: true, me: 'agent-test' } }))).toMatch(/^Taken as agent-test/)
    expect(claims()[k]?.machine).toBe('agent-test')
    // 중앙이 보는 목록: 맡음
    const central = await (await fb.inject({ method: 'GET', url: '/api/agent-central/feedback' })).json() as { items: { key: string; taken: boolean }[] }
    expect(central.items.find((x) => x.key === k)?.taken).toBe(true)
    // 손으로 맡기기는 409
    const ho = await fb.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: k } })
    expect(ho.statusCode).toBe(409)
    expect(ho.json().error).toContain('agent-test')
    // 바로 맡기기를 켜고 새 항목을 남기면 그 항목만 맡긴다
    const cur = (await fb.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    expect((await fb.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { ...cur, feedback: 'instant' } })).statusCode).toBe(200)
    const k2 = await add('질문', '달력 색은 무슨 뜻인가요?')
    await vi.waitFor(async () => {
      const items = (await fb.inject({ method: 'GET', url: '/api/agent-central/feedback' })).json().items as { key: string; chat?: string }[]
      expect(items.find((x) => x.key === k2)?.chat).toBeTruthy()
    })
    const items = (await fb.inject({ method: 'GET', url: '/api/agent-central/feedback' })).json().items as { key: string; chat?: string }[]
    expect(items.find((x) => x.key === k)?.chat).toBeUndefined()
    await fb.close()
  })

  it('앱 안 대화의 판정은 전과 같다: 중앙 · 읽기 전용 대화도 feedback_read는 부르고, 중앙은 처리 기록을 적지 못한다', () => {
    // 앱 밖 입구의 feedback_read가 고치는 표시라 성격 표가 write로 묶어도 연구 쓰기가 아니다 (mcpToolKinds.ts NOT_RESEARCH_WRITES)
    expect(isResearchWrite('feedback_read')).toBe(false)
    const ctx = (rid: string): PolicyCtx => ({ rid, write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined })
    expect(judge(ctx('_central'), 'mcp__workbench__feedback_read', { key: 'k' }).kind).toBe('allow')
    expect(judge(ctx('_central'), 'mcp__workbench__feedback_list', {}).kind).toBe('allow')
    expect(judge(ctx('_central'), 'mcp__workbench__feedback_answer', {}).kind).toBe('deny')
    // 앱 고치기 · 피드백 대화도 차례 목록을 부른다 (12/8 #926)
    const app: PolicyCtx = { rid: '_app', write: 'notes', mode: 'edit', planOk: false, scope: { kind: 'app' }, repo: '/w/x', readable: [], claimedBy: () => undefined }
    expect(judge(app, 'mcp__workbench__feedback_list', {}).kind).toBe('allow')
    expect(isResearchWrite('feedback_release')).toBe(false)
  })

  it('맡는 이름의 기본값은 pnpm agent:feedback과 같다', () => {
    expect(feedbackAgentName({ FEEDBACK_AGENT: 'night-run' }, 'h')).toBe('night-run')
    expect(feedbackAgentName({}, 'Mac Studio.local')).toBe('agent-Mac-Studio.local')
  })
})
