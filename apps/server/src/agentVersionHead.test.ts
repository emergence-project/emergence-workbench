// 앱 고치기 · 중앙 대화의 차례 머리에 도는 앱의 버전 한 줄 (11/29 0½단계)
import { describe, expect, it } from 'vitest'
import { Inbox } from './agentInbox.js'
import type { AgentRunner, RunEvent, RunInput, Turn } from './agentRun.js'
import { withVersionHead } from './agentVersionHead.js'
import { VERSION_MARK } from './appVersion.js'

/** 받은 지시를 적어 두는 실행기: 지시 하나를 읽을 때마다 차례가 끝났다고 알리고, 줄이 닫히면 끝난다 */
function recorder() {
  const seen: string[] = []
  const runner: AgentRunner = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    seen.push(input.prompt)
    yield { type: 'result', ok: true }
    if (input.inbox) for await (const t of input.inbox) { seen.push(t.prompt); yield { type: 'result', ok: true } }
  }
  return { seen, runner }
}
/**
 * 실제 실행기(agentRunner.ts)처럼 가져간 지시를 「아직 읽히지 않음」에 쥐고 control로 알리는 실행기.
 * 에이전트가 읽었다고 알리지 않으므로 가져간 지시는 모두 되돌릴 것으로 남는다
 */
function holder() {
  const taken: Turn[] = []
  let calls = 0
  const runner: AgentRunner = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    calls++
    input.control?.({ interrupt: async () => true, unread: () => [...taken] })
    taken.push({ prompt: input.prompt })
    yield { type: 'session', id: 's1' }
    if (input.inbox) for await (const t of input.inbox) taken.push(t)
  }
  return { runner, taken, calls: () => calls }
}
const input = (over: Partial<RunInput>): RunInput => ({ prompt: '고쳐 줘', cwd: '/work', extraDirs: [], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...over } as RunInput)
const drain = async (it: AsyncIterable<RunEvent>) => { for await (const _ of it) { /* 끝까지 */ } }
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms))

describe('차례 머리의 버전 한 줄', () => {
  it('앱 고치기 대화: 첫 지시에는 늘 붙이고, 이어지는 지시에는 차례가 끝날 때 다시 읽은 줄이 바뀌었을 때만 붙인다', async () => {
    const { seen, runner } = recorder()
    let line = `${VERSION_MARK} Running app = aaa.`
    const inbox = new Inbox<Turn>()
    const run = drain(withVersionHead(runner, async () => line)(input({ appChat: 'c-1', inbox })))
    await tick()
    inbox.push({ prompt: '둘째' })
    await tick()
    // 둘째 차례가 도는 동안 작업 사본의 커밋이 바뀌었다: 그 차례가 끝날 때 다시 읽어 다음 지시에 붙인다
    line = `${VERSION_MARK} Running app = bbb.`
    inbox.push({ prompt: '셋째' })
    await tick()
    inbox.push({ prompt: '넷째' })
    inbox.push({ prompt: '/compact' })
    inbox.close()
    await run
    expect(seen).toEqual([`${VERSION_MARK} Running app = aaa.\n\n고쳐 줘`, '둘째', '셋째', `${VERSION_MARK} Running app = bbb.\n\n넷째`, '/compact'])
  })

  it('열어 둔 채 쉬는 동안에도 몇 분마다 줄을 다시 읽는다', async () => {
    const { seen, runner } = recorder()
    let line = `${VERSION_MARK} Running app = aaa.`
    const inbox = new Inbox<Turn>()
    const run = drain(withVersionHead(runner, async () => line, 5)(input({ central: true, inbox })))
    await tick()
    line = `${VERSION_MARK} Running app = aaa, 1 commit behind main.`
    await tick(30)
    inbox.push({ prompt: '둘째' })
    inbox.close()
    await run
    expect(seen[1]).toBe(`${VERSION_MARK} Running app = aaa, 1 commit behind main.\n\n둘째`)
  })

  // 11/29 검토: 넘기는 길에서 줄을 기다리면, 줄에서 꺼낸 지시가 그동안 줄에도 실행기에도 없어 대화가 닫힐 때 사라졌다
  it('줄을 읽는 일이 오래 걸려도, 넘기던 지시는 어느 순간에도 되돌릴 수 있는 곳(실행기의 읽히지 않음 · 줄)에 있다', async () => {
    const h = holder()
    let n = 0
    // 첫 줄은 바로, 그 뒤로는 끝나지 않는다 (git이 멈춘 것처럼)
    const lineFor = () => (n++ === 0 ? Promise.resolve(`${VERSION_MARK} x`) : new Promise<string>(() => {}))
    const inbox = new Inbox<Turn>()
    let unread: (() => Turn[]) | undefined
    const run = drain(withVersionHead(h.runner, lineFor, 1)(input({ appChat: 'c-1', inbox, control: (c) => { unread = c.unread } })))
    await tick()
    inbox.push({ prompt: '보낸 글' })
    await tick()
    // 이때 대화가 닫힌다 (오류 · 한도 · 중단): 앱은 읽히지 않은 것과 줄에 남은 것을 「다음에 보냄」으로 되돌린다 (agentChatsRun.ts)
    const left = [...(unread?.() ?? []), ...inbox.drain()]
    expect(left.map((t) => t.prompt)).toContain('보낸 글')
    inbox.close()
    await run
  })

  it('되돌아가는 지시는 버전 줄 없이 저장된다', async () => {
    const h = holder()
    const inbox = new Inbox<Turn>()
    let unread: (() => Turn[]) | undefined
    const run = drain(withVersionHead(h.runner, async () => `${VERSION_MARK} Running app = aaa.`)(input({ appChat: 'c-1', inbox, control: (c) => { unread = c.unread } })))
    await tick()
    expect(h.taken[0]!.prompt).toBe(`${VERSION_MARK} Running app = aaa.\n\n고쳐 줘`)
    expect(unread?.().map((t) => t.prompt)).toEqual(['고쳐 줘'])
    inbox.close()
    await run
  })

  // 11/29 검토: 첫 줄을 기다리는 동안 누른 멈춤을 실행기가 듣지 못해 차례가 그대로 돌았다
  it('첫 지시의 줄을 읽는 동안 멈추면 에이전트를 열지 않는다', async () => {
    const h = holder()
    const abort = new AbortController()
    let ready: (line: string) => void = () => {}
    const lineFor = () => new Promise<string>((r) => { ready = r })
    const run = drain(withVersionHead(h.runner, lineFor)(input({ appChat: 'c-1', signal: abort.signal })))
    await tick()
    abort.abort()
    ready(`${VERSION_MARK} x`)
    await run
    expect(h.calls()).toBe(0)
  })

  it('줄은 원래 줄 그대로다: 넣기 · 닫기 · 남은 것 꺼내기가 감싼 뒤에도 같은 줄에 닿는다', async () => {
    let handed: Inbox<Turn> | undefined
    const runner: AgentRunner = async function* (i: RunInput): AsyncGenerator<RunEvent> { handed = i.inbox; yield { type: 'result', ok: true } }
    const inbox = new Inbox<Turn>()
    await drain(withVersionHead(runner, async () => `${VERSION_MARK} x`)(input({ central: true, inbox })))
    expect(handed!.push({ prompt: '남은 것' })).toBe(true)
    expect(inbox.drain()).toEqual([{ prompt: '남은 것' }])
    handed!.close()
    expect(inbox.closed).toBe(true)
    expect(handed!.closed).toBe(true)
  })

  it('연구 대화에는 붙이지 않고, 줄을 읽지 못하거나 붙일 줄이 없으면 지시를 그대로 넘긴다', async () => {
    const a = recorder()
    await drain(withVersionHead(a.runner, async () => `${VERSION_MARK} x`)(input({ chat: 'c-2' })))
    expect(a.seen).toEqual(['고쳐 줘'])
    const b = recorder()
    await drain(withVersionHead(b.runner, async () => { throw new Error('git') })(input({ appChat: 'c-1' })))
    await drain(withVersionHead(b.runner, async () => null)(input({ central: true })))
    expect(b.seen).toEqual(['고쳐 줘', '고쳐 줘'])
  })

  it('실행기에 딸린 모델 목록 · 곁 질문 · 검토는 그대로 둔다', () => {
    const { runner } = recorder()
    const side = async () => '답'
    const wrapped = withVersionHead(Object.assign(runner, { side }), async () => null)
    expect(wrapped.side).toBe(side)
    expect(wrapped.models).toBeUndefined()
  })
})
