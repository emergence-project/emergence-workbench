// 폰 · 다른 기기(ts.net)마다의 열쇠와 등록한 지문 (명세 187). 설정 폴더의 secrets/phone-keys.json(0600)에 둔다: 격리 안의 명령은 읽지 못한다.
// - 기기는 앱의 열쇠 대신 자기만의 값(token)을 쿠키로 갖는다. 여기에는 그 값이 아니라 앱 열쇠로 만든 HMAC만 둔다.
//   그래서 파일이 새도 쿠키를 만들지 못하고, 앱 열쇠를 새로 만들면(appBox.ts freshKeyForBox) 전의 기기는 모두 저절로 끊긴다.
// - 지문은 공개 열쇠만 둔다. 앱 열쇠가 바뀌어도 그대로다.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { PhoneHow, type PhoneLink, type PhonePasskey } from '@rw/core/contract/phone'
import { z } from 'zod'
import { writeAtomic } from './fsutil.js'

/** 쿠키의 기한(appKey.ts KEEP_SECONDS)과 같다: 그동안 열지 않은 기기는 쿠키도 사라졌다 */
const KEEP_MS = 400 * 86_400_000
/** 본 때를 적는 간격: 화면을 열 때마다 파일을 쓰지 않게 */
const SEEN_MS = 10 * 60_000
const MAX_LINKS = 50
const MAX_PASSKEYS = 20

const Link = z.object({ id: z.string(), mac: z.string().regex(/^[0-9a-f]{64}$/), name: z.string(), how: PhoneHow, made: z.string(), seen: z.string(), passkey: z.string().optional() })
const Passkey = z.object({ id: z.string(), key: z.string(), counter: z.number(), host: z.string(), name: z.string(), made: z.string(), used: z.string().optional() })
/** tag: 어느 앱 열쇠로 만든 목록인가 (열쇠를 알 수는 없는 값) */
const Saved = z.object({ v: z.literal(1), tag: z.string(), /** 지문을 등록할 때 쓰는 사용자 번호: 같은 폰에서 다시 등록하면 전의 것을 바꾸게 */ user: z.string(), links: z.array(Link), passkeys: z.array(Passkey) })
type Saved = z.infer<typeof Saved>
export type SavedPasskey = z.infer<typeof Passkey>

/** 목록에 보일 이름: 브라우저가 알려 주는 글에서 종류만 고른다 (그 글을 그대로 두지 않는다) */
export function deviceName(agent: string | undefined): string {
  const a = agent ?? ''
  const device = /iPhone/.test(a) ? 'iPhone' : /iPad/.test(a) ? 'iPad' : /Android/.test(a) ? 'Android' : /Macintosh/.test(a) ? 'Mac' : /Windows/.test(a) ? 'Windows' : /Linux/.test(a) ? 'Linux' : ''
  const browser = /SamsungBrowser/.test(a) ? 'Samsung Internet' : /Edg/.test(a) ? 'Edge' : /OPR\//.test(a) ? 'Opera' : /Firefox|FxiOS/.test(a) ? 'Firefox' : /Chrome|CriOS/.test(a) ? 'Chrome' : /Safari/.test(a) ? 'Safari' : ''
  return [device, browser].filter(Boolean).join(' · ') || '?'
}

/** 지문 하나를 빼고, 그것을 가리키던 기기에서도 지운다 */
const without = (passkeys: SavedPasskey[], links: Saved['links'], id: string): Pick<Saved, 'passkeys' | 'links'> => ({
  passkeys: passkeys.filter((p) => p.id !== id), links: links.map(({ passkey, ...l }) => (passkey && passkey !== id ? { ...l, passkey } : l)),
})

export class PhoneKeys {
  private readonly file: string
  private data: Saved

  constructor(configDir: string, private readonly appKey: string, private readonly now: () => number = Date.now) {
    this.file = path.join(configDir, 'secrets', 'phone-keys.json')
    this.data = this.read()
  }

  /** 없거나 깨졌으면 아무도 잇지 않은 것으로 본다: 여는 쪽이 아니라 잠기는 쪽이다 */
  private read(): Saved {
    const tag = createHmac('sha256', this.appKey).update('phones').digest('hex').slice(0, 16)
    try {
      const s = Saved.parse(JSON.parse(fs.readFileSync(this.file, 'utf8')))
      // 앱 열쇠가 바뀌었으면 전의 기기는 어차피 열리지 않는다: 목록에서도 뺀다
      return s.tag === tag ? s : { ...s, tag, links: [] }
    } catch { return { v: 1, tag, user: randomBytes(16).toString('hex'), links: [], passkeys: [] } }
  }
  /** 적은 뒤에만 기억을 바꾼다: 적지 못했는데 끊은 것처럼 보이지 않게 */
  private save(next: Saved): void {
    writeAtomic(this.file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 })
    this.data = next
  }
  private mac(token: string): string { return createHmac('sha256', this.appKey).update(`phone:${token}`).digest('hex') }
  private iso(): string { return new Date(this.now()).toISOString() }

  /** 이 값을 가진 기기의 번호. 모르는 값이면 undefined */
  find(token: string | undefined): string | undefined {
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return undefined
    const mac = Buffer.from(this.mac(token))
    return this.data.links.find((l) => timingSafeEqual(Buffer.from(l.mac), mac) && Date.parse(l.seen) + KEEP_MS > this.now())?.id
  }

  /** 새 기기의 값을 만든다. 값은 여기서 한 번만 나간다 */
  link(how: PhoneHow, agent: string | undefined, passkey?: string): string {
    const token = randomBytes(32).toString('hex'), at = this.iso()
    const live = this.data.links.filter((l) => Date.parse(l.seen) + KEEP_MS > this.now()).sort((a, b) => b.seen.localeCompare(a.seen)).slice(0, MAX_LINKS - 1)
    this.save({ ...this.data, links: [{ id: randomBytes(8).toString('hex'), mac: this.mac(token), name: deviceName(agent), how, made: at, seen: at, ...(passkey && { passkey }) }, ...live] })
    return token
  }

  /** 화면을 열었다 */
  saw(id: string): void {
    const l = this.data.links.find((x) => x.id === id)
    if (!l || this.now() - Date.parse(l.seen) < SEEN_MS) return
    // 본 때를 적지 못했다고 화면을 막지 않는다
    try { this.save({ ...this.data, links: this.data.links.map((x) => (x.id === id ? { ...x, seen: this.iso() } : x)) }) } catch { /* 다음에 다시 */ }
  }

  /** 연결을 끊는다. finger: 그 기기의 지문도 한 번에 제거한다 (하나만 되고 멈추지 않게) */
  cut(id: string, finger = false): boolean {
    const gone = this.data.links.find((l) => l.id === id)
    if (!gone) return false
    const key = finger ? gone.passkey : undefined, links = this.data.links.filter((l) => l.id !== id)
    this.save(key ? { ...this.data, ...without(this.data.passkeys, links, key) } : { ...this.data, links })
    return true
  }

  /** live: 지금 화면이 이어진 기기들 */
  links(here?: string, live?: ReadonlySet<string>): PhoneLink[] {
    return this.data.links.filter((l) => Date.parse(l.seen) + KEEP_MS > this.now())
      
      .map(({ id, name, how, made, seen, passkey }) => ({ id, name, how, made, seen, ...(id === here && { here: true as const }), ...(live?.has(id) && { live: true as const }), ...(passkey && { passkey }) })).sort((a, b) => b.seen.localeCompare(a.seen))
  }
  registered(id: string): boolean { return !!this.data.links.find((l) => l.id === id)?.passkey }

  /** 이 주소에서 등록한 지문. 컴퓨터의 이름이 바뀌면 전의 지문은 쓰지 못한다 */
  passkeysOn(host: string): SavedPasskey[] { return this.data.passkeys.filter((p) => p.host === host) }
  passkeys(): PhonePasskey[] { return this.data.passkeys.map(({ id, name, made, used }) => ({ id, name, made, ...(used && { used }) })) }
  get user(): string { return this.data.user }
  full(): boolean { return this.data.passkeys.length >= MAX_PASSKEYS }

  /** 등록: 이 기기(link)가 등록했다는 것도 함께 적는다 */
  addPasskey(p: { id: string; key: string; counter: number; host: string }, agent: string | undefined, link: string | undefined): void {
    this.save({ ...this.data, passkeys: [...this.data.passkeys.filter((x) => x.id !== p.id), { ...p, name: deviceName(agent), made: this.iso() }],
      links: this.data.links.map((l) => (l.id === link ? { ...l, passkey: p.id } : l)) })
  }
  usedPasskey(id: string, counter: number): void {
    this.save({ ...this.data, passkeys: this.data.passkeys.map((p) => (p.id === id ? { ...p, counter, used: this.iso() } : p)) })
  }
  removePasskey(id: string): boolean {
    if (!this.data.passkeys.some((p) => p.id === id)) return false
    this.save({ ...this.data, ...without(this.data.passkeys, this.data.links, id) })
    return true
  }
}
