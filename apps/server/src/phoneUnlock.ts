// 폰을 지문(패스키)과 앱 비밀번호로 잇는 곳 (명세 187). 잠김 화면(phoneLockPage.ts)이 부르는 길과, 설정의 목록 · 지문 등록.
// - 지문의 확인은 라이브러리(@simplewebauthn/server)가 한다. 여기서는 물음(challenge)을 만들고, 이 컴퓨터의 ts.net 이름과 주소에만 맞춘다.
// - 물음은 적어 두지 않고 이 서버만 만들 수 있는 글로 준다: 격리 안의 명령이 물음을 계속 받아도 사용자의 물음이 밀려나지 않는다. 쓴 물음은 기한까지 기억해 다시 받지 않는다.
// - 지문을 등록하는 물음은 앱 비밀번호를 넣어야 받는다 (appPasswordGuard.ts의 표). 열쇠만으로는 등록하지 못한다.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server'
import * as C from '@rw/core/contract/phone'
import { z } from 'zod'
import { cookieValue, KEEP_SECONDS, keyCookie, PAGE_PATH, registerKeyGate, TICKET_PATH, viaTailnet, type KeyMode, type PhoneDoor } from './appKey.js'
import type { AppPassword } from './appPassword.js'
import { parseBody, replies } from './contract.js'
import { t } from './i18n.js'
import { PhoneKeys } from './phoneKeys.js'
import { byUser, fromScreen } from './routes/claudeAccounts.js'
import { WorkbenchError } from './workbench.js'

const ASK_MS = 5 * 60_000

/** 이 서버만 만들 수 있고 기한이 있는 물음. bind: 무엇에 쓰는 물음인가 (열기, 또는 어느 기기의 등록) */
export function makeAsks(now: () => number = Date.now): { make(bind: string): string; fits(challenge: string, bind: string): boolean; spend(challenge: string): boolean } {
  const secret = randomBytes(32)
  const used = new Map<string, number>()
  const sign = (body: string, bind: string) => createHmac('sha256', secret).update(`${body}|${bind}`).digest('hex')
  return {
    make(bind) { const body = `${now() + ASK_MS}.${randomBytes(16).toString('hex')}`; return `${body}.${sign(body, bind)}` },
    /** 브라우저가 돌려준 물음은 base64url이다 */
    fits(challenge, bind) {
      const [until = '', random = '', mac = ''] = Buffer.from(challenge, 'base64url').toString().split('.')
      const want = Buffer.from(sign(`${until}.${random}`, bind)), got = Buffer.from(mac)
      return got.length === want.length && timingSafeEqual(got, want) && Number(until) > now() && !used.has(challenge)
    },
    spend(challenge) {
      for (const [c, until] of used) if (until <= now()) used.delete(c)
      if (used.has(challenge)) return false
      used.set(challenge, now() + ASK_MS)
      return true
    },
  }
}

// 라이브러리가 안을 다시 본다. 여기서는 라이브러리가 읽는 칸의 꼴만 맞춘다
const Base = z.object({ id: z.string().max(2048), rawId: z.string().max(2048), type: z.literal('public-key') })
const LoginAnswer = Base.extend({ response: z.object({ clientDataJSON: z.string(), authenticatorData: z.string(), signature: z.string(), userHandle: z.string().optional() }) })
const NewAnswer = Base.extend({ response: z.object({ clientDataJSON: z.string(), attestationObject: z.string() }) })

const challengeOf = (clientDataJSON: string): string => {
  try { return z.object({ challenge: z.string() }).parse(JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString())).challenge } catch { return '' }
}

export interface PhoneUnlockDeps {
  configDir: string
  key: string
  port: number
  /** 다시 켜도 같은 열쇠를 쓰고(KeyMode.keep) 열쇠 없는 요청을 막는가(required). 아니면 끊어도 다시 열리므로 여기의 일을 모두 쉰다 */
  required: boolean
  password: AppPassword
  /** 다른 컴퓨터의 앱이 맞는 기기 열쇠를 붙여 보낸 요청인가 (serverRelay.ts) */
  deviceOk: (headers: FastifyRequest['headers']) => boolean
  now?: () => number
}

/** 이어진 화면(eventSockets.ts)에서 쓰는 것: 끊은 기기의 것을 닫기, 지금 이어진 기기들 */
export interface PhoneScreens { closePhone(id: string): void; phones(): ReadonlySet<string>; /** 화면이 닫힐 때 부른다 */ left: (id: string) => void }

/** 문(appKey.ts)이 쓰는 것과, 문을 세운 뒤에 거는 라우트 */
function makePhoneUnlock(d: PhoneUnlockDeps): { door: PhoneDoor; register(app: FastifyInstance, host: () => string | null, screens: PhoneScreens): void } {
  const keys = new PhoneKeys(d.configDir, d.key, d.now)
  const asks = makeAsks(d.now)
  const hasPassword = () => d.password.view().state === 'set'
  const door: PhoneDoor = {
    of(headers) {
      if (!viaTailnet(headers.host)) return undefined
      const token = cookieValue(headers.cookie, keyCookie(d.port)), id = keys.find(token)
      return id && token ? { id, token } : undefined
    },
    has: (id) => keys.links().some((l) => l.id === id),
    link: (how, agent) => keys.link(how, agent),
    saw: (id) => keys.saw(id),
    cookie: (token) => `${keyCookie(d.port)}=${token}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${KEEP_SECONDS}`,
    ways: (host) => ({ passkey: keys.passkeysOn((host ?? '').toLowerCase()).length > 0, password: hasPassword() }),
  }

  const register = (app: FastifyInstance, host: () => string | null, screens: PhoneScreens): void => {
    screens.left = (id) => { door.saw(id) }
    /** 폰의 주소로 온 요청이어야 한다. 그 이름과 보낸 사람은 hostGuard.ts가 먼저 본다 */
    const here = (req: FastifyRequest): string => {
      const h = host()
      if (!d.required || !h || req.headers.host?.trim().toLowerCase() !== h) throw new WorkbenchError(404, t('폰의 주소에서만 됩니다', 'This works only at the phone address'))
      return h
    }
    /** device: 다른 컴퓨터의 설정 화면에서 온 것도 받는다. 그 컴퓨터가 화면의 요청인지 먼저 보고(routes/phoneServer.ts) 기기 열쇠로 넘긴다 */
    const screenOnly = (req: FastifyRequest, device = false): void => {
      if (!d.required) throw new WorkbenchError(404, t('이 앱은 폰마다의 열쇠를 쓰지 않습니다', 'This app does not use a key for each phone'))
      if (!(device ? byUser(req, { device: d.deviceOk }) : fromScreen(req))) throw new WorkbenchError(403, t('연결된 폰과 지문은 사용자가 설정 화면에서만 바꿉니다', 'Only the user changes connected phones and fingerprints, on the settings screen'))
    }
    const links = (req: FastifyRequest): C.PhoneLinks => {
      if (!d.required) return { links: [], passkeys: [], offer: false }
      const me = door.of(req.headers)?.id
      return { links: keys.links(me, screens.phones()), passkeys: keys.passkeys(), offer: !!me && req.headers.host?.toLowerCase() === host() && hasPassword() && !keys.registered(me) && !keys.full() }
    }

    // ---------- 잠김 화면: 열쇠 없이 부른다 ----------
    app.post('/__unlock/options', replies(C.PasskeyOptions), async (req, reply): Promise<C.PasskeyOptions> => {
      const h = here(req)
      reply.header('cache-control', 'no-store')
      // 어느 지문이 등록됐는지는 알려 주지 않는다: 폰이 이 주소의 것을 스스로 찾는다
      return { options: { ...await generateAuthenticationOptions({ rpID: h, challenge: asks.make('open'), userVerification: 'required', timeout: ASK_MS }) } }
    })
    app.post('/__unlock/passkey', replies(C.Unlocked), async (req, reply): Promise<C.Unlocked> => {
      const h = here(req)
      reply.header('cache-control', 'no-store')
      const no = () => new WorkbenchError(403, t('이 지문으로 열 수 없습니다. 앱 비밀번호나 QR로 여세요', 'This fingerprint cannot open the app. Use the app password or the QR code'))
      const r = LoginAnswer.safeParse(parseBody(C.PasskeyAnswer, req.body).answer)
      if (!r.success) throw no()
      const saved = keys.passkeysOn(h).find((p) => p.id === r.data.id)
      if (!saved) throw no()
      const answer: AuthenticationResponseJSON = { ...r.data, clientExtensionResults: {}, response: { clientDataJSON: r.data.response.clientDataJSON, authenticatorData: r.data.response.authenticatorData, signature: r.data.response.signature } }
      const seen = await verifyAuthenticationResponse({
        response: answer, expectedChallenge: (c) => asks.fits(c, 'open'), expectedOrigin: `https://${h}`, expectedRPID: h, requireUserVerification: true,
        credential: { id: saved.id, publicKey: new Uint8Array(Buffer.from(saved.key, 'base64url')), counter: saved.counter },
      }).catch(() => null)
      if (!seen?.verified || !asks.spend(challengeOf(answer.response.clientDataJSON))) throw no()
      // 확인하는 사이에 제거했을 수 있다
      if (!keys.passkeysOn(h).some((p) => p.id === saved.id)) throw no()
      keys.usedPasskey(saved.id, seen.authenticationInfo.newCounter)
      reply.header('set-cookie', door.cookie(keys.link('passkey', req.headers['user-agent'], saved.id)))
      return { ok: true }
    })
    app.post('/__unlock/password', replies(C.Unlocked), async (req, reply): Promise<C.Unlocked> => {
      here(req)
      reply.header('cache-control', 'no-store')
      await d.password.unlock(parseBody(C.UnlockPassword, req.body).password)
      reply.header('set-cookie', door.cookie(keys.link('password', req.headers['user-agent'])))
      return { ok: true }
    })

    // ---------- 이어진 화면 ----------
    app.get('/api/phone/links', replies(C.PhoneLinks), async (req): Promise<C.PhoneLinks> => links(req))
    app.delete<{ Params: { id: string } }>('/api/phone/links/:id', replies(C.PhoneLinks), async (req): Promise<C.PhoneLinks> => {
      screenOnly(req, true)
      const { finger } = parseBody(C.PhoneCut, req.body ?? {})
      const { offer } = links(req)
      if (keys.cut(req.params.id, finger)) screens.closePhone(req.params.id)
      return { ...links(req), offer }
    })
    app.delete<{ Params: { id: string } }>('/api/phone/passkeys/:id', replies(C.PhoneLinks), async (req): Promise<C.PhoneLinks> => {
      screenOnly(req, true)
      keys.removePasskey(req.params.id)
      return links(req)
    })
    /** 지문 등록의 첫 걸음. 앱 비밀번호는 표의 문(appPasswordGuard.ts)이 이미 확인했다 */
    app.post('/api/phone/passkeys/options', replies(C.PasskeyOptions), async (req): Promise<C.PasskeyOptions> => {
      const h = here(req), me = door.of(req.headers)?.id
      if (!me) throw new WorkbenchError(409, t('이 화면을 새로 고친 뒤 다시 해 보세요', 'Reload this screen and try again'))
      if (keys.full()) throw new WorkbenchError(409, t('등록한 지문이 많습니다. 설정에서 쓰지 않는 것을 제거하세요', 'Too many fingerprints are registered. Remove unused ones in Settings'))
      return { options: { ...await generateRegistrationOptions({
        rpName: 'Emergence Workbench', rpID: h, userName: 'Emergence Workbench', userID: new Uint8Array(Buffer.from(keys.user, 'hex')), challenge: asks.make(`add:${me}`), timeout: ASK_MS,
        attestationType: 'none', excludeCredentials: keys.passkeysOn(h).map((p) => ({ id: p.id })),
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
      }) } }
    })
    app.post('/api/phone/passkeys', replies(C.PhoneLinks), async (req): Promise<C.PhoneLinks> => {
      screenOnly(req)
      const h = here(req), me = door.of(req.headers)?.id
      const no = () => new WorkbenchError(400, t('지문을 등록하지 못했습니다. 다시 해 보세요', 'Could not register the fingerprint. Try again'))
      const r = NewAnswer.safeParse(parseBody(C.PasskeyAnswer, req.body).answer)
      if (!me || !r.success) throw no()
      const answer: RegistrationResponseJSON = { ...r.data, clientExtensionResults: {} }
      const seen = await verifyRegistrationResponse({ response: answer, expectedChallenge: (c) => asks.fits(c, `add:${me}`), expectedOrigin: `https://${h}`, expectedRPID: h, requireUserVerification: true }).catch(() => null)
      if (!seen?.verified || !asks.spend(challengeOf(answer.response.clientDataJSON))) throw no()
      const c = seen.registrationInfo.credential
      if (keys.full()) throw no()
      keys.addPasskey({ id: c.id, key: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter, host: h }, req.headers['user-agent'], me)
      return links(req)
    })
  }
  return { door, register }
}

/** 앱 열쇠의 문을 세운다 (app.ts). 라우트보다 먼저 부르고, 돌려준 register는 폰의 주소를 안 뒤에 부른다 */
export function registerKeys(app: FastifyInstance, o: { configDir: string; key?: string; port?: number; keyMode?: KeyMode }, password: AppPassword, deviceOk: (headers: FastifyRequest['headers']) => boolean): ReturnType<typeof makePhoneUnlock> {
  const port = o.port ?? 0
  const unlock = makePhoneUnlock({ configDir: o.configDir, key: o.key ?? '', port, required: !!o.key && !!o.keyMode?.keep && o.keyMode.required, password, deviceOk })
  if (o.key) registerKeyGate(app, o.key, port, deviceOk, o.keyMode, unlock.door)
  else {
    app.post(PAGE_PATH, replies(C.AppPageKey), async () => ({}))
    app.post(TICKET_PATH, replies(C.AppTicket), async () => ({}))
  }
  return unlock
}
