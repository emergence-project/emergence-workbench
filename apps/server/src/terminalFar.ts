// 다른 컴퓨터에서 연 터미널 읽기 (12/31 피드백 22:11): 대화는 서버에서 돌고 터미널은 사용자가 보는 맥에 있다.
// 에이전트가 읽을 때만 서버가 이어진 컴퓨터들에 묻고(실시간 알림 연결), 그 컴퓨터가 가린 출력을 답한다(POST /api/devices/terminal).
// 출력은 이 한 번의 읽기에만 쓰고 서버에 남기지 않는다. 셸을 열거나 치는 길은 없다
import { randomUUID } from 'node:crypto'
import type { TerminalAsk, TerminalShare } from '@rw/core/contract/terminal'

/** 답을 기다리는 시간: 잠든 컴퓨터나 이 물음을 모르는 앞 버전의 앱은 답하지 않는다 */
export const FAR_WAIT_MS = 3_000

export class FarTerminals {
  private readonly waits = new Map<string, (s: TerminalShare) => void>()
  constructor(private readonly waitMs = FAR_WAIT_MS) {}

  /** send = 이어진 컴퓨터들에 보내고 그 수를 돌려준다. 모두 답하거나 시간이 지나면 받은 답을 준다 */
  async ask(rid: string, lines: number, send: (m: TerminalAsk) => number): Promise<{ asked: number; got: TerminalShare[] }> {
    const ask = randomUUID()
    const got: TerminalShare[] = []
    let asked = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await new Promise<void>((done) => {
        this.waits.set(ask, (s) => { got.push(s); if (got.length >= asked) done() })
        asked = send({ type: 'terminal-ask', ask, rid, lines })
        if (got.length >= asked) done()
        else timer = setTimeout(done, this.waitMs)
      })
    } finally { clearTimeout(timer); this.waits.delete(ask) }
    return { asked, got }
  }

  /** 묻지 않았거나 늦은 답은 버린다 */
  take(s: TerminalShare): void { this.waits.get(s.ask)?.(s) }
}
