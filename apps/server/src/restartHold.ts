// 서버 다시 시작의 기다림 (2026-11-29 결정 12 「새 차례를 줄 세우고 돌던 차례를 20분까지 기다린 뒤 다시 시작, 돌던 대화는 이어 가기」).
// 전에는 일하는 대화가 모두 끝날 때까지 미뤄서, 대화가 늘 도는 서버 컴퓨터만 옛 버전에 남았다.
// 이 파일은 기다림의 상태와 판단만 가진다 (언제부터 · 몇 개를 · 상한이 지났나 · 새 차례를 줄 세우나).
// 실제로 다시 시작하는 일은 routes/settings.ts, 새 차례를 줄 세우는 일은 에이전트 대화(canStart)가 이 판단을 읽어서 한다.

/** 돌던 차례를 기다리는 상한 */
export const RESTART_HOLD_MS = 20 * 60_000

export interface HoldCounts {
  /** 차례가 도는 대화 */
  running: number
  /** 차례는 끝났지만 뒤에서 명령(수치 계산 등)이 도는 대화 */
  background: number
}
/** 상한이 지난 뒤 뒤에서 도는 명령을 어떻게 할까: wait = 끝날 때까지 더 기다린다, cut = 차례처럼 끊고 다시 시작한다 */
export type BackgroundPolicy = 'wait' | 'cut'

export class RestartHold {
  private since: number | null = null
  private seen = 0
  constructor(private readonly capMs = RESTART_HOLD_MS, private readonly background: BackgroundPolicy = 'wait') {}

  /** 새 버전이 준비돼 기다리기 시작한다. 이미 기다리는 중이면 처음 시각을 지킨다 (상한은 처음부터 센다) */
  begin(now = Date.now()): void { this.since ??= now }
  /** 다시 시작했거나 새 버전이 없어졌다 */
  end(): void { this.since = null; this.seen = 0 }
  /** 기다리는 중인가. 이 동안 새 차례는 시작하지 않고 줄을 세운다 (다시 켜진 뒤 줄 선 차례가 시작한다) */
  get active(): boolean { return this.since !== null }
  /** 상한이 지났나 */
  due(now = Date.now()): boolean { return this.since !== null && now - this.since >= this.capMs }
  /**
   * 다시 시작이 아직 기다릴 대화 수. 0이면 다시 시작해도 된다.
   * 상한 전에는 차례가 도는 대화와 뒤에서 명령이 도는 대화를 모두 기다리고, 상한이 지나면 차례는 더 기다리지 않는다
   * (「지금 다시 시작」과 같은 길: 돌던 차례는 다시 켜진 뒤 같은 세션으로 이어 간다)
   */
  holds(c: HoldCounts, now = Date.now()): number {
    const n = !this.due(now) ? c.running + c.background : this.background === 'wait' ? c.background : 0
    this.seen = n
    return n
  }
  /** 기다리는 대화 수를 밖에서 본 값으로 적는다 (begin + 수) */
  observe(chats: number | undefined, now = Date.now()): void {
    if (chats === undefined) { this.end(); return }
    this.begin(now)
    this.seen = chats
  }
  /** 기기 관리의 줄 「대화 M개를 기다리는 중 · 언제부터」 */
  view(): { chats: number; since: string } | undefined {
    return this.since === null ? undefined : { chats: this.seen, since: new Date(this.since).toISOString() }
  }
}
