// 앱 고치기 · 중앙 대화의 차례 머리에 도는 앱의 버전 한 줄을 붙인다 (2026-11-29 0½단계 ②).
// 실행기를 감싸서 한다: 에이전트를 열 때의 첫 지시에는 늘 붙이고, 열어 둔 채 넘기는 다음 지시에는 그 줄이 바뀌었을 때만 붙인다
// (같은 줄은 이미 읽었다. 앱이 다시 켜지면 에이전트를 새로 여니 다시 붙는다). 화면에 보이는 사용자의 글은 그대로다
import { CC_COMMAND } from './agentPrompts.js'
import type { AgentRunner, RunEvent, RunInput, Turn } from './agentRun.js'
import type { Inbox } from './agentInbox.js'
import { withVersionLine } from './appVersion.js'

/** 지시 줄을 그대로 쓰되, 읽어 갈 때만 지시를 고친다 (넣기 · 닫기 · 남은 것 꺼내기는 원래 줄이 한다) */
function mapped(inbox: Inbox<Turn>, map: (t: Turn) => Promise<Turn>): Inbox<Turn> {
  return new Proxy(inbox, {
    get(target, key) {
      if (key === Symbol.asyncIterator) return async function* () { for await (const x of target) yield await map(x) }
      const v: unknown = Reflect.get(target, key, target)
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
}

/** lineFor = 이 대화에 붙일 한 줄 (붙이지 않을 대화면 null) */
export function withVersionHead(runner: AgentRunner, lineFor: (input: RunInput) => Promise<string | null>): AgentRunner {
  const run = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    if (!input.appChat && !input.central) { yield* runner(input); return }
    let last: string | null = null
    const head = async <T extends Turn>(turn: T, always: boolean): Promise<T> => {
      // Claude Code 명령(/compact · /context)은 그대로 넘긴다
      if (CC_COMMAND.test(turn.prompt.trim())) return turn
      const line = await lineFor(input).catch(() => null)
      if (!line || (!always && line === last)) return turn
      last = line
      return { ...turn, prompt: withVersionLine(turn.prompt, line) }
    }
    const first = await head(input, true)
    yield* runner({ ...first, ...(input.inbox && { inbox: mapped(input.inbox, (t) => head(t, false)) }) })
  }
  return Object.assign(run, { ...(runner.models && { models: runner.models }), ...(runner.side && { side: runner.side }), ...(runner.review && { review: runner.review }) })
}
