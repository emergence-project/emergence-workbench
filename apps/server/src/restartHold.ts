// 서버 다시 시작의 기다림 (2026-11-29 결정 12 「새 차례를 줄 세우고 돌던 차례를 20분까지 기다린 뒤 다시 시작, 돌던 대화는 이어 가기」).
// 전에는 일하는 대화가 모두 끝날 때까지 미뤄서, 대화가 늘 도는 서버 컴퓨터만 옛 버전에 남았다.
// 이 파일은 기다림의 상태와 판단만 가진다 (언제부터 · 몇 개를 · 상한이 지났나 · 새 차례를 줄 세우나).
// 상태를 바꾸는 곳은 routes/settings.ts 하나다 (restartAfterAgents가 begin, stopWaiting이 end). 나머지는 읽기만 한다:
// 에이전트 대화의 줄 세우기(active), 기기 관리의 「기다리는 중」과 버전 알림(view), 창의 「늦어도 hh:mm」(deadline).

/** 돌던 차례를 기다리는 상한 */
export const RESTART_HOLD_MS = 20 * 60_000

/**
 * 상한이 되었을 때 차례 안에서 명령이 도는 중이면 그 명령이 끝나기를 더 기다리는 한도 (12/22 사용자 「시험 끊김부터 고치고」).
 * 전에는 상한이 되는 순간 도는 시험 · PR 올리기도 한가운데서 끊겨, 다시 켜진 뒤 처음부터 다시 돌렸다. 명령과 명령 사이에서 끊으면 잃는 것이 없다.
 * 10분: Claude Code가 차례 안의 명령 하나에 주는 가장 긴 시간과 같다. 넘으면 전처럼 끊는다
 */
export const COMMAND_GRACE_MS = 10 * 60_000

/**
 * 에이전트 대화가 일하는 동안 저절로 다시 켜는 최소 간격 (2026-12-02 사용자 결정 A1 「일할 때는 30–60분에 한 번만」).
 * 마지막으로 켜진 때(이 프로세스가 시작한 때)부터 이만큼 지나기 전에는 새 버전이 준비돼도 기다림(위 20분)을 시작하지 않는다.
 * 45분: PR이 30분쯤 간격으로 합쳐지는 날 다시 켜기가 합치기마다 오지 않고 두세 개씩 묶이고, 받기(10분) · 기다림(20분 상한)을
 * 더해도 일하는 동안 새 버전이 늦어도 한 시간 남짓 안에 들어온다. 쉬는 중이면 이 간격 없이 지금처럼 바로 다시 켠다.
 * 설정 › 동기화에서 고르지 않았을 때의 처음 값이다 (명세 162, core sync-settings.ts RESTART_EVERY).
 * 사용자가 화면에서 누른 업데이트 · 다시 시작에는 걸지 않는다 (routes/settings.ts)
 */
export const BUSY_RESTART_GAP_MS = 45 * 60_000

/** 앱 안 대화의 앱 도구가 앱에 보내는 요청의 표시: 도구가 도는 것은 대화로 세므로(agentChatsView.ts restartHolds) 요청으로 또 세지 않는다 */
export const CHAT_TOOL_HEADER = 'x-rw-chat-tool'

export interface HoldCounts {
  /** 차례가 도는 대화 */
  running: number
  /** 차례는 끝났지만 뒤에서 명령(수치 계산 등)이 도는 대화 */
  background: number
  /** running 가운데 지금 명령의 결과를 기다리는 대화 (시험 · PR 올리기 등) */
  command?: number
  /** 다시 켜도 이어지는 대화(에이전트 백그라운드 실행기) 가운데 앱 도구가 도는 것. 도구는 앱 안에서 돌아 다시 켜면 끊긴다 (명세 162) */
  tools?: number
  /** 허락 · 계획 카드를 띄우고 기다리는 대화. 세지 않는다: 다시 켜도 카드가 남고 답하면 이어 간다 (agentAskRestore.ts). 자리만 둔다 (정책이 바뀌면 여기서 센다) */
  asking?: number
}
/** 상한이 지난 뒤 뒤에서 도는 명령을 어떻게 할까: wait = 끝날 때까지 더 기다린다, cut = 차례처럼 끊고 다시 시작한다 */
export type BackgroundPolicy = 'wait' | 'cut'

export class RestartHold {
  private since: number | null = null
  private seen = 0
  private restarting = false
  /** 상한이 지나 도는 명령만 기다리는 중 (holds가 적는다): 곧 다시 시작하니 새 차례는 계속 줄 세운다 */
  private lastCommands = false
  /** 준비가 잠깐 풀려 멈춘 기다림: 그때까지 실제로 기다린 시간과 멈춘 때 (pause) */
  private paused: { waited: number; at: number } | null = null
  constructor(private readonly capMs = RESTART_HOLD_MS, private readonly background: BackgroundPolicy = 'wait') {}

  /**
   * 새 버전이 준비돼 기다리기 시작한다. 이미 기다리는 중이면 처음 시각을 지킨다 (상한은 처음부터 센다).
   * 준비가 풀려 멈췄다가(pause) 상한 안에 다시 준비됐으면 멈추기 전에 실제로 기다린 시간만 이어 센다: 새 커밋이 올 때마다 20분이
   * 처음부터 다시 돌면 커밋이 잇달아 오는 동안 돌던 차례가 끝없이 다시 시작을 미룬다 (11/30, #800 검토). 멈춘 동안의 시간은 세지 않는다:
   * 처음 시각을 그대로 이어 쓰면 멈춘 사이 시작한 차례가 기다림 없이 바로 끊길 수 있다 (11/30, #818 검토)
   */
  begin(now = Date.now()): void {
    if (this.since === null && this.paused && now - this.paused.at < this.capMs) this.since = now - this.paused.waited
    this.paused = null
    this.since ??= now
  }
  /** 다시 시작했거나 새 버전이 없어졌다 */
  end(): void { this.since = null; this.seen = 0; this.restarting = false; this.paused = null; this.lastCommands = false }
  /** 준비가 풀려(새 커밋이 더 옴 · 빌드 실패 등) 기다림을 멈춘다: 줄은 풀고, 기다린 시간은 곧 다시 준비되면 이어 세도록 기억한다 */
  pause(now = Date.now()): void {
    const since = this.since
    this.end()
    if (since !== null) this.paused = { waited: Math.max(0, now - since), at: now }
  }
  /** 기다리는 중인가 (다시 시작을 걸어 프로세스가 끝나기를 기다리는 동안도) */
  get active(): boolean { return this.since !== null || this.restarting }
  /** 다시 시작을 걸었나 (closing 뒤 end 전): 이때는 중앙 · 사용자가 보낸 말도 줄 세운다 (agentChatsBase.ts holdsBack) */
  get called(): boolean { return this.restarting }
  /** 다시 시작을 걸었다: 프로세스가 끝날 때까지 새 차례를 줄 세운다 (그 틈에 시작한 차례는 끊긴 채 남는다). end가 푼다 */
  closing(): void { this.restarting = true }
  /**
   * 새 차례를 시작하지 않고 줄을 세울 때인가: 기다리기 시작해 상한이 될 때까지, 상한 뒤 도는 명령만 기다리는 동안(길어야 10분), 다시 시작을 건 뒤.
   * 상한이 지나 뒤에서 도는 계산만 기다리는 동안에는 줄 세우지 않는다 (긴 계산 하나 때문에 다른 대화가 몇 시간 멈추지 않게.
   * 그때 시작한 차례는 다시 시작할 때 끊기고 같은 세션으로 이어 간다). 그래서 줄 세우기는 길어야 상한 + 명령 한도(30분)만큼이다
   */
  queues(now = Date.now()): boolean { return this.restarting || (this.since !== null && (!this.due(now) || this.lastCommands)) }
  /**
   * 새 차례를 어떻게 할까 (agentChatsStored.ts holding). kept = 에이전트 백그라운드 실행기를 켰다: 새 차례도 다시 켠 뒤 이어지므로
   * 기다리는 동안 줄 세우지 않는다 (명세 162). 다시 시작을 건 뒤에는 여는 도중에 끊기므로 전처럼 모두 줄 세운다
   */
  holding(kept = false): boolean | 'closing' { return !this.queues() ? false : this.restarting ? 'closing' : !kept }
  /** 상한이 지났나 */
  due(now = Date.now()): boolean { return this.since !== null && now - this.since >= this.capMs }
  /**
   * 다시 시작이 아직 기다릴 대화 수. 0이면 다시 시작해도 된다.
   * 상한 전에는 차례가 도는 대화와 뒤에서 명령이 도는 대화를 모두 기다리고, 상한이 지나면 차례는 더 기다리지 않는다
   * (「지금 다시 시작」과 같은 길: 돌던 차례는 다시 켜진 뒤 같은 세션으로 이어 간다).
   * 다만 그 차례가 명령의 결과를 기다리는 중이면 COMMAND_GRACE_MS까지 더 기다려, 명령 사이에서 끊는다. 도는 앱 도구(tools)도 그때까지 기다린다
   */
  holds(c: HoldCounts, now = Date.now()): number {
    const late = this.due(now)
    const background = late && this.background === 'cut' ? 0 : c.background
    const command = late && this.since !== null && now - this.since < this.capMs + COMMAND_GRACE_MS ? (c.command ?? 0) + (c.tools ?? 0) : 0
    this.lastCommands = late && command > 0 && background === 0
    const n = (late ? command : c.running + (c.tools ?? 0)) + background
    if (this.since !== null) this.seen = n
    return n
  }
  /** 상한이 되는 때 (창의 「늦어도 hh:mm」). 상한 뒤 도는 명령만 기다리는 동안에는 그 한도까지. 기다리지 않으면 없다 */
  deadline(): string | undefined { return this.since === null ? undefined : new Date(this.since + this.capMs + (this.lastCommands ? COMMAND_GRACE_MS : 0)).toISOString() }
  /** 기기 관리의 줄 「대화 M개를 기다리는 중 · 언제부터」 */
  view(): { chats: number; since: string } | undefined {
    return this.since === null ? undefined : { chats: this.seen, since: new Date(this.since).toISOString() }
  }
}
