// 앱 고치기 · 중앙 대화의 차례 머리에 도는 앱의 버전 한 줄 (11/29 0½단계)
import { describe, expect, it } from 'vitest'
import { Inbox } from './agentInbox.js'
import type { AgentRunner, RunEvent, RunInput, Turn } from './agentRun.js'
import { withVersionHead } from './agentVersionHead.js'
import { VERSION_MARK } from './appVersion.js'

/** 받은 지시를 적어 두는 실행기: 첫 지시와 줄의 지시를 차례로 읽고 줄이 닫히면 끝난다 */
function recorder() {
  const seen: string[] = []
  const runner: AgentRunner = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    seen.push(input.prompt)
    if (input.inbox) for await (const t of input.inbox) seen.push(t.prompt)
    yield { type: 'result', ok: true }
  }
  return { seen, runner }
}
const input = (over: Partial<RunInput>): RunInput => ({ prompt: '고쳐 줘', cwd: '/work', extraDirs: [], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...over } as RunInput)
const drain = async (it: AsyncIterable<RunEvent>) => { for await (const _ of it) { /* 끝까지 */ } }

describe('차례 머리의 버전 한 줄', () => {
  it('앱 고치기 대화: 첫 지시에는 늘 붙이고, 이어지는 지시에는 줄이 바뀌었을 때만 붙인다', async () => {
    const { seen, runner } = recorder()
    let line = `${VERSION_MARK} Running app = aaa.`
    const inbox = new Inbox<Turn>()
    const run = drain(withVersionHead(runner, async () => line)(input({ appChat: 'c-1', inbox })))
    inbox.push({ prompt: '둘째' })
    await new Promise((r) => setTimeout(r, 10))
    line = `${VERSION_MARK} Running app = bbb.`
    inbox.push({ prompt: '셋째' })
    inbox.push({ prompt: '/compact' })
    inbox.close()
    await run
    expect(seen).toEqual([`${VERSION_MARK} Running app = aaa.\n\n고쳐 줘`, '둘째', `${VERSION_MARK} Running app = bbb.\n\n셋째`, '/compact'])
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
