/**
 * 끼어들기: 도는 차례에 보낸 말을 Codex · Grok이 다음 단계에서 읽게 한다 (12/30). 전에는 차례가 끝난 뒤에야 읽혔는데 화면에는 바로 전해진 것으로 보였다.
 * ACP(v1)에는 끼어드는 말이 없어 에이전트마다 제 확장을 쓴다. 하던 명령은 끊지 않는다.
 * - Codex 연결부: `_session/steering` (initialize가 steering.supported로 알린다). 받을 차례가 없으면 promptRequired라 답하고, 그 말은 다음 차례가 된다.
 * - Grok: `_x.ai/interject` (1.0.122에서 확인). 차례가 막 끝난 뒤에 받으면 Grok이 스스로 차례를 하나 연다: 그 차례가 끝날 때까지 기다린다.
 * - Gemini · Antigravity · OpenCode: 길이 없거나 확인하지 못했다. 차례가 끝난 뒤 읽는다(「다음에 보냄」, Gemini CLI의 기본도 같다). Gemini에 session/prompt를 겹쳐 보내면 하던 명령이 끊기고 맥락을 잃을 수 있다.
 * 둘 다 멈추면 아직 읽지 않은 말을 버린다. 그래서 읽었다고 볼 수 있을 때까지 여기서 쥐고 있다가 앱에 돌려준다(「다음에 보냄」).
 */
import { GROK_ID } from './acpGuard.js'
import type { Inbox } from './agentInbox.js'
import type { Turn } from './agentRun.js'

type Json = Record<string, unknown>
const rec = (v: unknown): Json => ({ ...(v && typeof v === 'object' && !Array.isArray(v) ? v : {}) })

/** 지시 하나를 ACP 내용 조각으로 */
export function blocksOf(text: string, x: Turn, images: boolean): Json[] {
  return [{ type: 'text', text }, ...(images ? (x.images ?? []).map((i) => ({ type: 'image', mimeType: i.type, data: i.data })) : [])]
}

/** 말 하나를 도는 차례에 넣는다. true = 에이전트가 받음, false = 다음 차례로 */
export type SteerSend = (x: Turn, id?: number) => Promise<boolean>

/** 백그라운드 실행기 아래의 대화 (acpKeeper.ts): 넣은 말을 적어 두고, 앱이 다시 켜지면 그 줄 뒤에 되살린다. replay = 되살리는 중 */
/** first = 되돌아왔다가 다시 넣은 말이면 처음 넣은 때의 번호: 파일에서 되살려도 같은 말 하나로 본다 */
export interface SteerSent { id: number; at: number; x: Turn; first?: number }
export interface SteerBook { readonly replay: boolean; note(x: Turn): number; save(): void }

/** 그 에이전트가 끼어들기를 받는 길. images = 그림도 함께 넣을 수 있나, grok = Grok의 알림으로 단계를 안다 */
export interface SteerWay { send: SteerSend; images: boolean; grok?: true }
/** 없으면 undefined */
export function steerWay(id: string, init: unknown, request: (method: string, params: Json, id?: number) => Promise<unknown>, sessionId: string, images: boolean): SteerWay | undefined {
  if (id === GROK_ID) return { images: false, grok: true, send: async (x, id) => rec(rec(await request('_x.ai/interject', { sessionId, text: x.prompt }, id)).result).status === 'queued' }
  if (rec(rec(rec(init)._meta).steering).supported !== true) return undefined
  return { images, send: async (x, id) => rec(await request('_session/steering', { sessionId, prompt: blocksOf(x.prompt, x, images), _meta: { steering: { idleBehavior: 'promptRequired' } } }, id)).outcome === 'injected' }
}

/** Grok이 끼어든 말로 스스로 연 차례의 번호 */
const OWN_TURN = 'interject-fallback-'

interface Held { x: Turn; taken?: true; back?: true; /** 받은 뒤 한 단계가 끝났다: 다음 단계는 이 말을 읽는다 */ stepped?: true }

export class Steer {
  private held: Held[] = []
  private line = Promise.resolve()
  private busy = false
  private ownEnded = 0
  private wake?: () => void
  /** Grok이 끼어든 말로 스스로 차례를 열었다 */
  private opened = false

  /** gone = 에이전트가 끝났다 (기다리다 멈추지 않게) */
  constructor(private readonly inbox: Inbox<Turn>, private readonly way: SteerWay, private readonly gone: Promise<unknown>, private readonly lateMs = 15_000, private readonly book?: SteerBook) {
    inbox.take = (x) => this.take(x)
  }

  /** 도는 차례에 넣을 수 있는 말인가 (명령과 홀로 가는 글은 아니다) */
  fits(x: Turn): boolean { return !x.apart && !x.prompt.startsWith('/') && (this.way.images || !x.images?.length) }

  private take(x: Turn): boolean {
    if (!this.busy || this.book?.replay || this.inbox.size || !this.fits(x)) return false
    this.hold(x, this.book?.note(x))
    return true
  }

  /** 앞의 앱이 넣은 말을 되살린다. 그 앱이 줄로 되돌렸다가 다시 넣은 말이면 줄에서 뺀다 */
  again(s: SteerSent): void {
    const xs = this.inbox.drain(), i = xs.indexOf(s.x)
    if (i >= 0) xs.splice(i, 1)
    if (xs.length) this.inbox.unshift(xs)
    this.hold(s.x, s.id)
  }

  private hold(x: Turn, id?: number): void {
    const h: Held = { x }
    this.held.push(h)
    this.line = this.line.then(async () => {
      // 앞의 말이 다음 차례로 밀렸으면 뒤의 말도 민다 (차례가 바뀌지 않게)
      if (!this.held.some((o) => o.back) && await this.way.send(x, id).catch(() => false)) h.taken = true
      else h.back = true
      if (this.held.every((o) => o.taken || o.back)) this.giveBack((o) => !!o.back)
    })
  }

  private giveBack(which: (h: Held) => boolean): void {
    const back = this.held.filter(which)
    this.held = this.held.filter((h) => !back.includes(h))
    if (back.length) this.inbox.unshift(back.map((h) => h.x))
  }

  /** 지시를 넘기기 직전 */
  start(): void { this.busy = true; this.opened = false }

  /** 사용자가 멈췄다: 이제 온 말은 넣지 않고 줄에 둔다. 에이전트가 그 차례와 함께 버린다 */
  halt(): void { this.busy = false }

  /**
   * 차례가 도는 동안의 일: step = 모델의 한 단계가 끝남(다음 단계는 받은 말을 읽는다), read = 그다음 단계가 낸 글이나 도구.
   * 도구 하나가 끝난 것만으로는 읽었다고 보지 않는다: 한 단계의 도구가 차례로 돌면 다음 도구가 그 뒤에 시작한다
   */
  saw(what: 'step' | 'read'): void {
    if (what === 'read') { this.held = this.held.filter((h) => !h.stepped); return }
    for (const h of this.held) if (h.taken) h.stepped = true
    this.retry()
  }
  /** 차례가 열리기 전에 보내 줄에 남은 말을 다시 넣어 본다 */
  private retry(): void {
    if (!this.busy || this.held.length) return
    const xs = this.inbox.drain()
    while (xs[0] && this.take(xs[0])) xs.shift()
    if (xs.length) this.inbox.unshift(xs) // 닫힌 줄에도 남긴다: 앱이 되돌릴 말이다
    if (this.held.length) this.book?.save() // 보내기(다음 틱) 앞에 적는다
  }

  /**
   * 에이전트의 알림마다 (실제 CLI로 본 차례, .agents/notes/2026-12-30-agent-restart-trial.md).
   * - Codex: 한 단계의 답과 그 도구가 모두 끝나면 usage_update를 내고 모델에 다시 묻는다.
   * - Grok: 답이 끝나면 response_completed, 그다음 도구. 다음 단계의 답은 글이나 tool_call_delta_chunk로 시작한다. tool_call은 앞 단계의 것일 수 있다.
   */
  note(method: string, params: Json): void {
    const u = rec(params.update), kind = String(u.sessionUpdate), done = /^tool_call/.test(kind) && /^(completed|failed)$/.test(String(u.status))
    if (method === 'session/update') {
      if (/^agent_(message|thought)_chunk$/.test(kind) ? rec(u.content).text : kind === 'tool_call' && !this.way.grok) this.saw('read')
      if (kind === 'usage_update' || (done && this.way.grok)) this.saw('step')
      else if (done) this.retry()
    } else if (method === '_x.ai/queue/changed') { if (String(params.runningPromptId).startsWith(OWN_TURN)) this.opened = true }
    else if (method === '_x.ai/session_notification') {
      if (kind === 'tool_call_delta_chunk') this.saw('read')
      else if (kind === 'response_completed') this.saw('step')
      else if (kind === 'turn_completed' && String(u.prompt_id).startsWith(OWN_TURN)) { this.ownEnded++; this.wake?.() }
    }
  }

  /**
   * 넘긴 지시의 답이 왔다. ok = 끝까지 돈 차례: 그 안에 받은 말은 모두 읽혔다. 아니면(취소, 길이 제한 등) 받은 말도 버려졌으니 다음 차례로 돌린다.
   * stopped = 사용자가 멈춤: 읽지 않은 말을 쥔 채 두어 앱이 「다음에 보냄」으로 되돌린다
   */
  async end(ok: boolean, stopped: () => boolean): Promise<void> {
    this.busy = false
    const late = this.held.filter((h) => !h.taken), before = this.ownEnded
    await this.line
    if (stopped()) return
    if (!ok) { this.giveBack(() => true); return }
    // 답이 온 뒤에야 받은 말: Grok이 연 차례에서 읽힌다
    if (late.some((h) => h.taken) && this.ownEnded === before) {
      let timer: NodeJS.Timeout | undefined
      const quiet = new Promise<'quiet'>((r) => { timer = setTimeout(() => { if (!this.opened) r('quiet') }, this.lateMs) })
      const how = await Promise.race([this.gone, quiet, new Promise<void>((r) => { this.wake = r })])
      clearTimeout(timer); this.opened = false
      if (how === 'quiet' && !stopped()) { this.giveBack(() => true); return } // 차례를 열지 않았다: 다음 차례로
    }
    if (!stopped()) this.held = []
  }

  /** 넘겼지만 아직 읽었다고 볼 수 없는 말 */
  unread(): Turn[] { return this.held.map((h) => h.x) }
  close(): void { this.busy = false; delete this.inbox.take }
}

/** 그 에이전트의 길로 연다. 길이 없거나 이어 받을 지시가 없는 물음이면 undefined */
export function steerFor(inbox: Inbox<Turn> | undefined, way: ReturnType<typeof steerWay>, gone: Promise<unknown>, book?: SteerBook): Steer | undefined {
  return inbox && way && new Steer(inbox, way, gone, undefined, book)
}
