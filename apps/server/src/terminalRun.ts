/**
 * 대화의 「터미널에서 실행」으로 넣은 명령이 끝난 것을 알아본다 (1/1 피드백 13:38 안 A): 끝나면 그 대화가 결과를 읽고 이어서 한다.
 * 명령의 글은 바꾸지 않는다: 사용자가 누른 Enter부터, 셸이 다시 입력을 기다리고 출력이 잠잠해질 때까지를 본다. 그래서 종료 번호는 모른다.
 * 사용자가 직접 친 명령은 보지 않는다. 넣은 명령을 Enter 전에 지우면(Ctrl-C · Ctrl-U · Ctrl-D) 잊는다
 */
import { execFile } from 'node:child_process'
import { foreground, type TermLog } from './terminal.js'

/** 끝났다고 보기까지: Enter 뒤 이만큼 지나고(명령이 막 시작되는 틈), 출력이 이만큼 잠잠해야 한다 */
const START_MS = 1_000
const QUIET_MS = 700
/** 셸을 다시 보는 간격. 오래 도는 명령은 드물게 본다 */
const LOOK_MS = 500
const LOOK_LONG_MS = 3_000
const LONG_MS = 60_000

/** 셸이 입력을 기다리는가: 터미널의 앞 프로세스 그룹이 셸 자신이다. 이름으로 견주면(foreground) zsh에서 돌린 zsh 스크립트를 쉬는 것으로 읽는다 */
export function shellWaits(proc: { pid: number; process: string }, shell: string): Promise<boolean> {
  const byName = () => !foreground(proc.process, shell).busy
  if (process.platform === 'win32') return Promise.resolve(byName())
  return new Promise((done) => {
    // ps를 띄울 수 없으면(EPERM) execFile이 바로 던진다: 그때도 이름으로 견준다
    try {
      execFile('ps', ['-o', 'tpgid=', '-p', String(proc.pid)], { timeout: 2_000 }, (e, out) => {
        const group = Number(out.trim())
        done(e || !group ? byName() : group === proc.pid)
      })
    } catch { done(byName()) }
  })
}

// 붙여 넣은 글 속의 줄 바꿈은 Enter가 아니다 (bracketed paste)
// eslint-disable-next-line no-control-regex
const PASTED = /\u001b\[200~[\s\S]*?\u001b\[201~/g
// eslint-disable-next-line no-control-regex
const DROPPED = /[\u0003\u0004\u0015]/

/** 그 명령을 넣은 대화와 그 대화의 프로젝트 */
export type RunFor = { chat: string; rid: string }
interface Deps {
  log: TermLog
  /** 마지막으로 출력이 나온 때 */
  heard(): number
  /** 셸이 입력을 기다리는가. 다른 기기에 ssh로 들어간 셸은 알 수 없어 없다: 명령을 넣기 전의 프롬프트가 다시 나오는지로 본다 */
  waits?: (() => Promise<boolean>) | undefined
  /** 끝났다: Enter를 누른 줄부터의 출력 (끝의 새 프롬프트는 뺀다) */
  done(run: RunFor, lines: string[]): void
  /** Enter 전에 지웠다 */
  dropped(): void
}

export class RunWatch {
  private run: (RunFor & { prompt: string; from?: number; at: number }) | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  constructor(private readonly deps: Deps) {}

  /** 명령을 넣는다 (넣기 바로 전에 부른다). 대화가 없는 명령이면 앞의 것을 잊는다 */
  put(run?: RunFor): void {
    this.stop()
    this.run = run && { ...run, prompt: this.last(), at: 0 }
  }

  /** 셸에 들어가는 글 */
  typed(d: string): void {
    const r = this.run
    if (!r || r.from !== undefined) return
    const keys = d.replace(PASTED, '')
    const enter = keys.search(/[\r\n]/), drop = keys.search(DROPPED)
    if (drop >= 0 && (enter < 0 || drop < enter)) { this.stop(); this.deps.dropped(); return }
    if (enter < 0) return
    r.from = this.deps.log.here()
    r.at = Date.now()
    this.look(r, false)
  }

  stop(): void {
    clearTimeout(this.timer)
    this.run = undefined
  }

  private last(): string { return this.deps.log.since(this.deps.log.here()).at(-1)?.trim() ?? '' }

  /** was = 지난번에도 쉬고 있었다: 이어진 명령(a && b) 사이의 틈을 끝으로 보지 않게 두 번 잇달아 본다 */
  private look(r: NonNullable<RunWatch['run']>, was: boolean): void {
    this.timer = setTimeout(() => void this.rests(r).then((rests) => {
      if (this.run !== r) return
      if (!rests || !was) return this.look(r, rests)
      const lines = this.deps.log.since(r.from ?? 0)
      if (r.prompt && lines.at(-1)?.trim() === r.prompt) lines.pop()
      this.stop()
      this.deps.done({ chat: r.chat, rid: r.rid }, lines)
    }), Date.now() - r.at > LONG_MS ? LOOK_LONG_MS : LOOK_MS)
    this.timer.unref?.()
  }

  private async rests(r: NonNullable<RunWatch['run']>): Promise<boolean> {
    const now = Date.now()
    if (now - r.at < START_MS || now - this.deps.heard() < QUIET_MS) return false
    return this.deps.waits ? this.deps.waits() : !!r.prompt && this.deps.log.here() > (r.from ?? 0) && this.last() === r.prompt
  }
}
