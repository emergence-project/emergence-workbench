// 앱 고치기 · 중앙 대화의 차례 머리에 도는 앱의 버전 한 줄을 붙인다 (2026-11-29 0½단계 ②).
// 실행기를 감싸서 한다: 에이전트를 열 때의 첫 지시에는 늘 붙이고, 열어 둔 채 넘기는 다음 지시에는 그 줄이 바뀌었을 때만 붙인다
// (같은 줄은 이미 읽었다. 앱이 다시 켜지면 에이전트를 새로 여니 다시 붙는다). 화면에 보이는 사용자의 글은 그대로다.
//
// 줄은 차례 밖에서 미리 계산해 둔다 (git을 여러 번 부른다): 에이전트를 열기 전에 한 번, 그 뒤로는 차례가 끝날 때마다와 몇 분마다 뒤에서.
// 지시를 넘길 때는 계산해 둔 줄을 기다림 없이 붙인다. 넘기는 길에서 기다리면 줄(inbox)에서 꺼낸 지시가 그동안 줄에도 실행기에도 없어,
// 그 사이 대화가 닫히면 「다음에 보냄」으로 되돌아오지 못하고 사라지고, 멈춘 직후에 새 차례가 시작될 수 있다 (11/29 검토).
import { CC_COMMAND } from './agentPrompts.js'
import type { AgentRunner, RunEvent, RunInput, Turn } from './agentRun.js'
import type { Inbox } from './agentInbox.js'
import { withVersionLine, withoutVersionLine } from './appVersion.js'

/** 열어 둔 동안 줄을 뒤에서 다시 계산하는 간격 (새 main은 앱 업데이트 확인이 받아 올 때 바뀐다) */
export const HEAD_REFRESH_MS = 5 * 60_000

/** 지시 줄을 그대로 쓰되, 읽어 갈 때만 지시를 고친다 (넣기 · 닫기 · 남은 것 꺼내기는 원래 줄이 한다). map은 기다리지 않는다 */
function mapped(inbox: Inbox<Turn>, map: (t: Turn) => Turn): Inbox<Turn> {
  return new Proxy(inbox, {
    get(target, key) {
      if (key === Symbol.asyncIterator) return async function* () { for await (const x of target) yield map(x) }
      const v: unknown = Reflect.get(target, key, target)
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
}

/** lineFor = 이 대화에 붙일 한 줄 (붙이지 않을 대화면 null) */
export function withVersionHead(runner: AgentRunner, lineFor: (input: RunInput) => Promise<string | null>, refreshMs = HEAD_REFRESH_MS): AgentRunner {
  const run = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    if (!input.appChat && !input.central) { yield* runner(input); return }
    let line = await lineFor(input).catch(() => null)
    // 줄을 읽는 동안 멈췄으면 시작하지 않는다: 이미 끊긴 신호에는 실행기가 리스너를 걸어도 듣지 못해 차례가 그대로 돈다
    if (input.signal.aborted) return
    let last: string | null = null
    let reading = false
    const refresh = () => {
      if (reading) return
      reading = true
      // 읽지 못하면 앞의 줄을 그대로 쓴다
      void lineFor(input).then((l) => { line = l }, () => undefined).finally(() => { reading = false })
    }
    const head = <T extends Turn>(turn: T, always: boolean): T => {
      // Claude Code 명령(/compact · /context)은 그대로 넘긴다
      if (CC_COMMAND.test(turn.prompt.trim())) return turn
      if (!line || (!always && line === last)) return turn
      last = line
      return { ...turn, prompt: withVersionLine(turn.prompt, line) }
    }
    const bare = <T extends Turn>(turn: T): T => ({ ...turn, prompt: withoutVersionLine(turn.prompt) })
    const timer = setInterval(refresh, refreshMs)
    timer.unref()
    try {
      const events = runner({
        ...head(input, true),
        ...(input.inbox && { inbox: mapped(input.inbox, (t) => head(t, false)) }),
        // 에이전트가 읽지 못해 되돌아가는 지시는 줄 없이 저장한다 (다음에 넘길 때 그때의 줄을 붙인다)
        ...(input.control && { control: (c) => input.control?.({ ...c, ...(c.unread && { unread: () => (c.unread?.() ?? []).map(bare) }) }) }),
      })
      for await (const e of events) {
        // 차례가 끝났다: 다음 지시에 붙일 줄을 미리 읽어 둔다 (이 차례에 작업 사본의 커밋이 바뀌었을 수 있다)
        if (e.type === 'result') refresh()
        yield e
      }
    } finally { clearInterval(timer) }
  }
  return Object.assign(run, { ...(runner.models && { models: runner.models }), ...(runner.side && { side: runner.side }), ...(runner.review && { review: runner.review }), ...(runner.usage && { usage: runner.usage }) })
}
