// 앱을 닫아도 폰에 오는 알림 (명세 194, Web Push): 대화가 새로 사용자를 기다리면 1분 뒤 이어진 폰에 보낸다.
// - 무엇이 답할 대화인지는 화면과 같은 규칙(core chat-turn.ts toAnswer)으로 센다.
// - 보내는 열쇠(VAPID)와 폰의 받는 주소는 설정 폴더의 secrets/phone-alerts.json(0600)에 둔다: 격리 안의 명령은 읽지 못한다.
// - 대화 제목 · 프로젝트 이름 · 물음의 글은 보내지 않는다. 글은 폰의 열쇠로 잠겨(RFC 8291) 알림 서버가 읽지 못하지만, 잠근 화면에서 다른 사람이 볼 수 있다.
// - 보낸 것으로 적은 뒤에 보낸다: 앱이 다시 켜져도 같은 것을 두 번 보내지 않는다.
/// <reference path="./web-push.d.ts" />
import fs from 'node:fs'
import path from 'node:path'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { toAnswer } from '@rw/core'
import { z } from 'zod'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'

/** 이만큼 기다렸다가 보낸다: 그 사이 맥에서 답한 것은 폰을 울리지 않는다 */
export const WAIT_MS = 60_000
/** 이 안에 때가 되는 것은 한 번에 보낸다 */
const TOGETHER_MS = 5_000
/** 보내지 못하면 다시 보낼 때까지 */
const AGAIN_MS = [60_000, 5 * 60_000, 15 * 60_000]
/** 폰이 꺼져 있으면 알림 서버가 맡아 두는 시간(초) */
const KEEP_S = 24 * 60 * 60
/** 안드로이드의 크롬과 삼성 인터넷이 쓰는 알림 서버. 다른 주소로는 보내지 않는다 */
const PUSH_HOST = 'fcm.googleapis.com'

const Sub = z.object({ endpoint: z.string(), keys: z.object({ p256dh: z.string(), auth: z.string() }) })
export type PushSub = z.infer<typeof Sub>
const Keys = z.object({ publicKey: z.string(), privateKey: z.string() })
export type PushKeys = z.infer<typeof Keys>
const Saved = z.object({
  v: z.literal(1), keys: Keys,
  /** id = 이어진 기기의 번호 (phoneKeys.ts) */
  phones: z.array(z.object({ id: z.string(), sub: Sub })),
  /** 기다리는 대화 가운데 다시 알리지 않을 것. sent = 알림을 보냄, old = 켤 때 이미 기다렸거나 그 뒤 폰에서 앱을 열어 봄 */
  told: z.record(z.string(), z.enum(['sent', 'old'])),
})
type Saved = z.infer<typeof Saved>

/** 폰이 받는 글 (apps/web/public/offline-worker.js가 읽는다) */
export interface PushNote { title: string; body: string; /** 누르면 여는 화면 */ to: string; tag: string }
export interface PushOptions { keys: PushKeys; ttl: number; /** 같은 주제로 아직 닿지 않은 것은 새것으로 바뀐다 */ topic?: string }
/** 알림 서버로 보내는 길. 답의 상태를 돌려주고, 닿지 못하면 던진다 */
export interface PushLine { keys(): Promise<PushKeys>; send(sub: PushSub, text: string, o: PushOptions): Promise<number> }

/** 실제로 보내는 길. 처음 쓸 때 라이브러리를 읽는다 */
export const webPushLine: PushLine = {
  keys: async () => (await import('web-push')).generateVAPIDKeys(),
  async send(sub, text, { keys, ttl, topic }) {
    const lib = await import('web-push')
    // subject는 알림 서버가 보낸 이에게 물을 곳이다. 사용자의 주소를 적지 않고 앱의 공개 주소를 쓴다
    const vapidDetails = { subject: 'https://github.com/emergence-project/emergence-workbench', ...keys }
    try {
      return (await lib.sendNotification(sub, text, { vapidDetails, TTL: ttl, urgency: 'high', timeout: 15_000, ...(topic && { topic }) })).statusCode
    } catch (e) {
      // 거절한 답도 오류로 온다: 상태가 있으면 그대로 돌려준다
      if (e instanceof Error && 'statusCode' in e && typeof e.statusCode === 'number') return e.statusCode
      throw e
    }
  },
}

/** 브라우저가 준 받는 주소가 맞는가: 서버가 아무 주소로나 보내지 않게 한다 */
export function goodSub(s: PushSub): boolean {
  let u: URL
  try { u = new URL(s.endpoint) } catch { return false }
  return s.endpoint.length < 1000 && u.protocol === 'https:' && u.host === PUSH_HOST && !u.username && !u.password && /^[\w-]{80,100}={0,2}$/.test(s.keys.p256dh) && /^[\w-]{16,32}={0,2}$/.test(s.keys.auth)
}

type Why = 'ask' | 'plan' | 'mockup' | 'question' | 'login'
const whyOf = (c: Pick<ChatRow, 'state' | 'wait' | 'asks' | 'fix'>): Why => c.wait ?? (c.state === 'waiting' ? 'ask' : c.fix ? 'login' : 'question')
const WHY: [Why, () => string, () => string][] = [
  ['ask', () => t('허락을 기다림', 'Waiting for permission'), () => t('허락', 'permission')],
  ['plan', () => t('계획 승인을 기다림', 'Waiting for plan approval'), () => t('계획', 'plan')],
  ['mockup', () => t('시안의 답을 기다림', 'Waiting on a mockup'), () => t('시안', 'mockup')],
  ['question', () => t('답을 기다림', 'Waiting for your answer'), () => t('질문', 'question')],
  ['login', () => t('로그인이 필요함', 'Sign-in needed'), () => t('로그인', 'sign-in')],
]
/** 알림의 글: 종류와 수만. 하나면 그 대화로, 여럿이면 「내 차례」로 간다 */
export function noteOf(rows: Pick<ChatRow, 'id' | 'state' | 'wait' | 'asks' | 'fix'>[]): PushNote {
  const kinds = WHY.flatMap(([k, long, short]) => { const n = rows.filter((c) => whyOf(c) === k).length; return n ? [{ n, long: long(), short: short() }] : [] })
  const [one] = rows
  if (one && rows.length === 1) return { title: `${kinds[0]?.long} 1`, body: t('눌러서 답하기', 'Tap to answer'), to: `#/agent/${encodeURIComponent(one.id)}`, tag: 'phone-alert' }
  return { title: t(`답할 대화 ${rows.length}`, `${rows.length} conversations to answer`), body: kinds.map((k) => `${k.short} ${k.n}`).join(' · '), to: '#/turns', tag: 'phone-alert' }
}

export interface PhoneAlertsDeps {
  configDir: string
  /** 이 컴퓨터의 대화 모두 */
  rows: () => ChatRow[]
  /** 아직 이어진 기기인가: 끊은 폰에는 보내지 않는다 */
  linked: (id: string) => boolean
  line?: PushLine
}

export class PhoneAlerts {
  private readonly file: string
  private readonly line: PushLine
  private data: Saved | null
  /** 새로 기다리는 대화 → 알릴 때 */
  private readonly due = new Map<string, number>()
  private timer: NodeJS.Timeout | undefined
  /** 보내지 못한 폰 → 그 까닭과, 몇 번 다시 보냈는가 */
  private readonly failed = new Map<string, { why: string; tries: number; timer?: NodeJS.Timeout }>()

  constructor(private readonly d: PhoneAlertsDeps) {
    this.file = path.join(d.configDir, 'secrets', 'phone-alerts.json')
    this.line = d.line ?? webPushLine
    this.data = this.read()
  }

  private read(): Saved | null {
    try { return Saved.parse(JSON.parse(fs.readFileSync(this.file, 'utf8'))) } catch { return null } // 없거나 깨졌으면 꺼진 것: 폰이 앱을 열 때 다시 등록한다
  }
  /** 파일에 먼저 쓴다: 쓰지 못하면 아무것도 바뀌지 않는다 */
  private save(next: Saved): void {
    writeAtomic(this.file, JSON.stringify(next), { mode: 0o600 })
    this.data = next
  }

  /** 앱이 켜졌다: 꺼진 사이 답한 것은 잊고, 새로 기다리는 것은 지금부터 1분을 센다. 대화의 목록이 선 뒤에 부른다: 빈 목록으로 부르면 알린 것을 모두 잊어 같은 알림이 다시 간다 */
  start(): void {
    if (!this.data?.phones.length) return
    const waiting = this.d.rows().filter(toAnswer), ids = new Set(waiting.map((c) => c.id))
    const told = Object.fromEntries(Object.entries(this.data.told).filter(([id]) => ids.has(id)))
    if (Object.keys(told).length !== Object.keys(this.data.told).length) this.trySave({ ...this.data, told })
    for (const c of waiting) this.changed(c)
  }
  private trySave(next: Saved): boolean {
    try { this.save(next); return true } catch (e) { console.error(`[폰 알림] ${e instanceof Error ? e.message : String(e)}`); return false }
  }

  /** 대화가 바뀌었다 */
  changed(c: ChatRow): void {
    const now = this.data
    if (!now?.phones.length) return
    if (!toAnswer(c)) {
      this.due.delete(c.id)
      if (c.id in now.told) { const { [c.id]: _, ...told } = now.told; this.trySave({ ...now, told }) }
      return
    }
    if (c.id in now.told || this.due.has(c.id)) return
    this.due.set(c.id, Date.now() + WAIT_MS)
    this.arm()
  }
  private arm(): void {
    clearTimeout(this.timer)
    if (!this.due.size) return
    this.timer = setTimeout(() => void this.fire(), Math.max(0, Math.min(...this.due.values()) - Date.now()))
    this.timer.unref()
  }
  private async fire(): Promise<void> {
    const ripe = [...this.due].filter(([, at]) => at <= Date.now() + TOGETHER_MS).map(([id]) => id)
    for (const id of ripe) this.due.delete(id)
    this.arm()
    const now = this.data, ids = new Set(this.d.rows().filter(toAnswer).map((c) => c.id)), fresh = ripe.filter((id) => ids.has(id))
    if (!now || !fresh.length) return
    // 적지 못하면 보내지 않는다: 다시 켤 때마다 같은 알림이 가게 된다. 1분 뒤 다시 해 본다
    if (!this.trySave({ ...now, told: { ...now.told, ...Object.fromEntries(fresh.map((id) => [id, 'sent' as const])) } })) {
      for (const id of fresh) this.due.set(id, Date.now() + WAIT_MS)
      this.arm()
      return
    }
    for (const p of this.data?.phones ?? []) { this.calm(p.id); await this.tell(p.id) }
  }

  /** 지금 알릴 것: 알렸고 아직 답하지 않은 대화 */
  private waiting(): ChatRow[] { const told = this.data?.told ?? {}; return this.d.rows().filter((c) => told[c.id] === 'sent' && toAnswer(c)) }

  /** 이 폰에 지금 기다리는 것을 알린다. 닿지 못하면 몇 번 다시 */
  private async tell(id: string): Promise<void> {
    const rows = this.waiting()
    if (!rows.length) return
    const r = await this.post(id, noteOf(rows), { ttl: KEEP_S, topic: 'answer' })
    if (r !== 'again') return
    const f = this.failed.get(id), wait = f && AGAIN_MS[f.tries]
    if (!f || wait === undefined) return
    f.tries++
    f.timer = setTimeout(() => void this.tell(id), wait)
    f.timer.unref()
  }
  /** 다시 보내려던 것을 거둔다 */
  private calm(id: string): void { clearTimeout(this.failed.get(id)?.timer); this.failed.delete(id) }

  /** ok = 알림 서버가 받음, gone = 등록이 사라져 지움, again = 다시 보낼 만함, no = 거절 */
  private async post(id: string, note: PushNote, o: Omit<PushOptions, 'keys'>): Promise<'ok' | 'gone' | 'again' | 'no'> {
    const now = this.data, sub = now?.phones.find((p) => p.id === id)?.sub
    if (!now || !sub) return 'gone'
    if (!this.d.linked(id)) { this.off(id); return 'gone' }
    let status = 0, why = ''
    try { status = await this.line.send(sub, JSON.stringify(note), { ...o, keys: now.keys }) } catch (e) { why = e instanceof Error ? e.message : String(e) }
    if (status >= 200 && status < 300) { this.calm(id); return 'ok' }
    // 404 · 410: 폰에서 앱을 지웠거나 알림을 막았다. 기다리는 사이에 새로 등록했으면 그것은 둔다
    if (status === 404 || status === 410) { if (this.data?.phones.find((p) => p.id === id)?.sub.endpoint === sub.endpoint) this.off(id); return 'gone' }
    // 까닭에 받는 주소가 섞이지 않게 화면에는 상태만 보인다
    this.failed.set(id, { tries: this.failed.get(id)?.tries ?? 0, why: status ? t(`알림 서버가 거절함 (${status})`, `The notification server refused it (${status})`) : t('알림 서버에 닿지 못함', 'Could not reach the notification server') })
    if (why) console.error(`[폰 알림] ${why.replaceAll(sub.endpoint, '…')}`)
    return !status || status === 429 || status >= 500 ? 'again' : 'no'
  }

  // ---------- 설정 화면 ----------
  view(id: string): { on: boolean; error?: string } {
    const why = this.failed.get(id)?.why
    return { on: !!this.data?.phones.some((p) => p.id === id), ...(why && { error: why }) }
  }
  /** 폰이 등록할 때 쓰는 공개 열쇠. 처음 켤 때 만든다 */
  async key(): Promise<string> {
    if (!this.data) {
      const keys = await this.line.keys()
      if (!this.data) this.save({ v: 1, keys: { publicKey: keys.publicKey, privateKey: keys.privateKey }, phones: [], told: {} })
    }
    return this.data?.keys.publicKey ?? ''
  }
  /** 이 폰에 보낸다. 켤 때와 폰에서 앱을 열 때마다 부른다: 그때까지 기다리던 것은 본 것으로 친다 */
  on(id: string, sub: PushSub): void {
    const now = this.data
    if (!now) throw new Error('no push keys')
    const waiting = this.d.rows().filter(toAnswer).map((c) => c.id)
    // 처음 켜는 폰이면 지금 기다리는 모두를, 아니면 이미 알린 것만. 1분을 세는 중인 것은 그대로 보낸다
    const seen = now.phones.length ? Object.keys(now.told) : waiting
    // 끊은 폰의 등록은 이때 치운다
    const phones = [...now.phones.filter((p) => p.id !== id && p.sub.endpoint !== sub.endpoint && this.d.linked(p.id)), { id, sub }]
    const next = { ...now, phones, told: Object.fromEntries(seen.map((x) => [x, 'old' as const])) }
    if (JSON.stringify(next) !== JSON.stringify(now)) this.save(next)
    this.calm(id)
  }
  off(id: string): void {
    this.calm(id)
    const now = this.data
    if (!now?.phones.some((p) => p.id === id)) return
    const phones = now.phones.filter((p) => p.id !== id)
    if (!phones.length) { this.due.clear(); clearTimeout(this.timer) }
    this.trySave({ ...now, phones, told: phones.length ? now.told : {} })
  }
  /** 시험 알림. 폰을 켠 채 누르므로 오래 맡아 두지 않는다 */
  async test(id: string): Promise<void> {
    await this.post(id, { title: t('시험 알림', 'Test notification'), body: t('이 폰에 알림이 옵니다', 'Notifications reach this phone'), to: '#/settings/alerts', tag: 'phone-alert-test' }, { ttl: 60 })
  }

  close(): void {
    clearTimeout(this.timer)
    for (const id of [...this.failed.keys()]) this.calm(id)
  }
}
