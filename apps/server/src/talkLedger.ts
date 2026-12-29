/**
 * 대화끼리 말하기의 장부 (명세 111): 예산 · 부탁의 기한 · 아직 전하지 않은 말. 대화 기록 폴더의 talks.ledger 한 파일이라 앱을 다시 켜도 이어진다.
 * 여기는 장부의 셈만 하고, 대화를 깨우는 일은 agentTalk.ts가 한다
 */
import crypto from 'node:crypto'
import { TALK_TURNS, TALK_WAIT_MIN } from '@rw/core/contract/agentTalk'
import { readJsonKeepingCorrupt, writeAtomic } from './fsutil.js'

/** 부탁 하나. root = 그 예산의 뿌리 대화 */
export interface TalkAsk { id: string; root: string; from: string; to: string; text: string; due: number; state: 'wait' | 'answered' | 'none' }
/** 중앙이 맡긴 요청: kid = 일을 맡은 대화, from = 요청한 대화 */
interface HelpJob { kid: string; from: string; text: string }
/** 아직 에이전트에게 전하지 않은 말. quiet = 깨우지 않고 다음 차례에 (알림 · help 중앙에 보낸 요청의 결과 · review 하위 대화의 검토가 끝남), none = 답 없음 소식 (gone = 전하기 전에 받는 대화가 보관되거나 지워짐) */
export interface TalkPost { to: string; from: string; title: string; what: 'ask' | 'answer' | 'tell' | 'none' | 'help' | 'review'; text: string; root: string; ask?: string; gone?: true }
interface Data {
  /** 대화 → 지금 그 대화가 쓰는 예산의 뿌리. 없으면 자기 자신 */
  of: Record<string, string>
  /** 뿌리 → 쓴 차례 */
  used: Record<string, number>
  /** 사용자가 「여기서 멈춤」을 누른 뿌리 */
  stopped: string[]
  asks: TalkAsk[]
  posts: TalkPost[]
  /** 중앙에 보낸 요청(central_help): 대화 → 글. done = 중앙이 답함 (답한 뒤에도 중앙은 그 대화에 말할 수 있다). open = 아직 어떤 결과도 알리지 않음 (사용자가 그 대화에 말해도 남는다) */
  helps: Record<string, { text: string; done?: true; open?: true }>
  /** 하위 대화가 맡아 아직 끝나지 않은 요청들 */
  jobs: HelpJob[]
}
/** 닫힌 부탁을 남겨 두는 때 (늦은 답을 알아보게) */
const KEEP_MS = 7 * 24 * 3600_000

export const quietPost = (p: TalkPost): boolean => p.what === 'tell' || p.what === 'help' || p.what === 'review'

export class TalkLedger {
  private readonly d: Data
  constructor(private readonly file: string) {
    const empty: Data = { of: {}, used: {}, stopped: [], asks: [], posts: [], helps: {}, jobs: [] }
    this.d = { ...empty, ...readJsonKeepingCorrupt<Partial<Data>>(file) }
  }
  save(now = Date.now()): void {
    this.d.asks = this.d.asks.filter((a) => a.state === 'wait' || now - a.due < KEEP_MS)
    writeAtomic(this.file, JSON.stringify(this.d))
  }

  root(id: string): string { return this.d.of[id] ?? id }
  join(id: string, root: string): void { this.d.of[id] = root }
  /** 사용자가 그 대화에 말함: 그 대화가 새 예산의 뿌리가 된다 */
  fresh(id: string): void { this.d.of[id] = id; this.renew(id); const h = this.d.helps[id]; if (h) h.done = true }
  renew(root: string): void { this.d.used[root] = 0; this.d.stopped = this.d.stopped.filter((x) => x !== root) }
  stop(root: string): void { if (!this.d.stopped.includes(root)) this.d.stopped.push(root) }
  isStopped(root: string): boolean { return this.d.stopped.includes(root) }
  used(root: string): number { return this.d.used[root] ?? 0 }
  /** n차례를 예약한다. 모자라면 false (아무것도 쓰지 않는다) */
  reserve(root: string, n: number): boolean {
    if (this.isStopped(root) || this.used(root) + n > TALK_TURNS) return false
    this.d.used[root] = this.used(root) + n
    return true
  }
  refund(root: string, n: number): void { this.d.used[root] = Math.max(0, this.used(root) - n) }

  addAsk(a: Omit<TalkAsk, 'id' | 'due' | 'state'>, now = Date.now()): TalkAsk {
    const ask: TalkAsk = { ...a, id: `a-${crypto.randomBytes(3).toString('hex')}`, due: now + TALK_WAIT_MIN * 60_000, state: 'wait' }
    this.d.asks.push(ask)
    return ask
  }
  ask(id: string): TalkAsk | undefined { return this.d.asks.find((a) => a.id === id) }
  waiting(): TalkAsk[] { return this.d.asks.filter((a) => a.state === 'wait') }

  post(p: TalkPost): void { this.d.posts.push(p) }
  posts(to: string): TalkPost[] { return this.d.posts.filter((p) => p.to === to) }
  /** 깨울 말이 기다리는 대화들 */
  loud(): string[] { return [...new Set(this.d.posts.filter((p) => !quietPost(p)).map((p) => p.to))] }
  drop(of: readonly TalkPost[]): void { this.d.posts = this.d.posts.filter((p) => !of.includes(p)) }
  putBack(of: readonly TalkPost[]): void { this.d.posts.unshift(...of) }

  help(id: string): { text: string; done?: true } | undefined { return this.d.helps[id] }
  setHelp(id: string, text: string): void { this.d.helps[id] = { text, open: true } }
  helpDone(id: string): void { const h = this.d.helps[id]; if (h) { h.done = true; delete h.open } }
  /** 아직 어떤 결과도 알리지 않은 요청의 대화들 */
  openHelps(): string[] { return Object.keys(this.d.helps).filter((id) => this.d.helps[id]!.open) }
  /** 읽음을 알림: 요청은 아직 처리되지 않은 채로 둔다 */
  helpRead(id: string): void { delete this.d.helps[id]?.open }

  /** 그 요청을 하위 대화가 맡음. 이미 적힌 것이면 false */
  addJob(kid: string, from: string): boolean {
    const text = this.d.helps[from]?.text ?? ''
    if (this.d.jobs.some((j) => j.kid === kid && j.from === from && j.text === text)) return false
    this.d.jobs.push({ kid, from, text })
    return true
  }
  /** 하위 대화를 닫음: 그 대화가 맡았던 요청의 대화들 (꺼내고 지운다) */
  endJobs(kid: string): string[] {
    const mine = this.d.jobs.filter((j) => j.kid === kid)
    this.d.jobs = this.d.jobs.filter((j) => j.kid !== kid)
    return [...new Set(mine.map((j) => j.from))]
  }
  /** 중앙이 그 대화의 마지막 요청을 직접 닫음: 맡긴 대화가 나중에 닫혀도 다시 알리지 않게 */
  dropJob(from: string): void { const text = this.d.helps[from]?.text; this.d.jobs = this.d.jobs.filter((j) => j.from !== from || j.text !== text) }
}
