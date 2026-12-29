/**
 * 보고 없이 끝난 하위 대화 (11/30 사용자 피드백: 하위 대화가 보고 없이 끝나면 중앙은 마지막 줄만 본다. agentCentral.ts의 touch가 부른다).
 * 중앙이 연 하위 대화가 쉬며(기다림 · 멈춤 · 오류가 아니라) 차례를 끝냈는데 「## 보고」 절이 없으면, 앱이 그 대화에 보고를 한 번 다시 부탁한다.
 * - 부탁은 사용자 말풍선이 아니라 흐린 앱 줄(사용자 말의 auto, 부탁 표시 nudge)로 보이고, 중앙이 저절로 보내는 횟수(AUTO_SEND_MAX)에 들지 않는다.
 * - 부탁한 차례가 끝날 때 중앙을 깨운다: 한 일에 중앙이 두 번 깨지 않는다 (일하는 동안 깨우기는 그 대화를 건너뛴다, agentCentralWake.ts).
 * - 하위 에이전트가 뒤에서 도는 채 끝난 차례에는 부탁도 깨우기도 미룬다 (12/26, ReportLater): 부탁이 「이어 가지 말라」고 해서 일이 끊겼다.
 * - 한 차례에 한 번: 부탁한 차례(마지막 사용자 말이 부탁)는 다시 부탁하지 않는다. 그래도 보고가 없으면 kidOf가 noReport(작업 현황의 「보고 없음」)를 붙인다.
 */
import type { FormField } from '@rw/core'
import type { ChatMessageBody } from '@rw/core/contract/agentChats'
import { LIVE, type Stored } from './agentChatsBase.js'
import { kidReport, nudgedLast } from './agentCentralDigest.js'
import { reportNudge } from './agentPrompts.js'
import { t } from './i18n.js'

/**
 * 보고를 다시 부탁할 하위 대화: 보관하지 않았고, 이번 차례에 보고 절이 없고, 이번 차례가 이미 부탁한 차례가 아니고,
 * 사용자가 답할 시안 · 계획 카드가 열려 있지 않음 (11/30: 카드를 남기고 끝난 차례는 일이 끝난 것이 아니다)
 */
export const wantsReport = (c: Stored) => !c.archived && !kidReport(c.items) && !nudgedLast(c.items)
  && !c.items.some((it) => it.kind === 'ask' && !it.answer && (!!it.mockup || it.plan !== undefined))

/**
 * 뒤에서 하위 에이전트가 돈다: 차례는 끝났어도 일은 끝나지 않았다 (12/26 피드백). 끝나면 에이전트가 스스로 이어서 새 차례를 연다.
 * 셸 명령 · 모니터는 세지 않는다 (개발 서버처럼 끝나지 않는 것이 있다). tasks도 보는 까닭: 끝났다는 알림을 놓친 일이 「도는 중」으로 남아도 붙잡히지 않게
 */
export const helpersRun = (c: Pick<Stored, 'live' | 'tasks' | 'jobs'>): boolean => !!c.live && (c.tasks ?? 0) > 0 && !!c.jobs?.some((j) => j.kind === 'agent' && j.state === 'running')

/** 하위 에이전트가 끝난 뒤 에이전트가 스스로 이어 가기를 기다리는 시간: 생각하는 동안에는 아직 쉬는 것으로 보여, 바로 부탁하면 그 차례와 섞인다 */
export const REPORT_WAIT_MS = 3 * 60_000

/** 하위 에이전트가 도는 채 끝난 차례의 뒷일을 미뤄 둔다. 미룬 것은 대화 파일의 reportLater에 남는다 */
export class ReportLater {
  private readonly timers = new Map<string, NodeJS.Timeout>()
  constructor(private readonly o: {
    wait(): number
    /** 그 대화의 에이전트와 마지막으로 무엇이 오간 때 (닫혔으면 없음) */
    last(id: string): number | undefined
    /** 기다렸는데 이어 가지 않음: 차례 끝을 다시 본다 */
    go(c: Stored): void
    /** 이어 가지 못하고 멈춤 · 오류가 됨: 중앙에 알린다 */
    note(c: Stored): void
    save(c: Stored): void
  }) {}

  /** 미룬 대화가 바뀔 때마다: 다시 일하면 그 차례의 끝이 맡으므로 지우고, 하위 에이전트가 다 끝났으면 잠시 뒤 본다 */
  changed(c: Stored): void {
    if (!c.reportLater) return
    if (c.state !== 'idle' || c.archived) {
      this.drop(c)
      if (!LIVE.has(c.state) && !c.archived) this.o.note(c)
    } else if (helpersRun(c)) this.clear(c.id)
    else if (!this.timers.has(c.id)) this.arm(c, this.o.wait())
  }

  stop(): void { for (const id of [...this.timers.keys()]) this.clear(id) }

  private arm(c: Stored, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(c.id)
      const left = (this.o.last(c.id) ?? 0) + this.o.wait() - Date.now()
      if (left > 0) return this.arm(c, left) // 그사이 오간 것이 있다: 이어 가는 중일 수 있다
      this.drop(c)
      this.o.go(c)
    }, ms)
    timer.unref?.()
    this.timers.set(c.id, timer)
  }
  private drop(c: Stored): void { this.clear(c.id); delete c.reportLater; this.o.save(c) }
  private clear(id: string): void { clearTimeout(this.timers.get(id)); this.timers.delete(id) }
}

export interface KidTurnEnd {
  /** 중앙을 깨우는 「차례 끝남」을 적는다 */
  note(): void
  /** 이 대화에 보낸다 (보일 글, 에이전트에게 줄 글) */
  send(m: ChatMessageBody, prompt: string): void
  /** 「중앙에 보고」의 칸 (앱을 쓰는 대화만). 없으면 앱의 양식 */
  report?(): FormField[] | undefined
  /** 바꾼 대화를 저장하고 화면에 알린다 */
  save(): void
  /** 아직 보낼 수 있는가 (앱이 꺼지는 중이 아니고 같은 대화가 남아 있음) */
  open(): boolean
  /** 에이전트에게 넘겼지만 아직 읽지 않은 지시가 있는가 (그 지시의 차례가 먼저다) */
  unread(): boolean
  /** 하위 에이전트가 끝난 뒤에 다시 본다 (ReportLater). 그때까지 중앙도 깨우지 않는다 */
  later(): void
}

/** 중앙의 하위 대화가 차례를 끝냈다: 쉬며 끝났고 보고가 없으면 끝내는 길 밖에서(차례를 마무리한 뒤) 한 번 부탁하고, 아니면 바로 깨운다 */
export function kidTurnEnded(c: Stored, o: KidTurnEnd): void {
  // 줄 선 지시가 있으면 그 차례가 먼저다 (부탁이 그 지시와 한 글로 섞이지 않게): 그 차례도 보고 없이 끝나면 그때 부탁한다
  if (c.state !== 'idle' || c.pending?.length || o.unread() || !wantsReport(c)) return o.note()
  if (helpersRun(c)) return o.later()
  // 부탁하지 못했을 때 일하는 중이면 그 차례가 끝날 때 다시 온다
  queueMicrotask(() => { if (!askReport(c, o) && !LIVE.has(c.state)) o.note() })
}

/** 보고를 한 번 부탁한다. 그사이 바뀌었거나 보내지 못하면 false */
function askReport(c: Stored, o: KidTurnEnd): boolean {
  if (!o.open() || c.state !== 'idle' || c.pending?.length || o.unread() || !wantsReport(c)) return false
  try { o.send({ text: t('보고가 없어 앱이 한 번 다시 부탁했어요', 'No report, so the app asked once more') }, reportNudge(undefined, o.report?.())) } catch { return false }
  const u = [...c.items].reverse().find((it) => it.kind === 'user')
  if (u?.kind === 'user') { u.auto = true; u.nudge = true; o.save() }
  return true
}
