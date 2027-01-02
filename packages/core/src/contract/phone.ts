/**
 * 폰에서 보기 API의 계약 (Tailscale로 이 맥의 앱을 내 기기에서 열기, 서버 routes/phone.ts · 화면 api/phone.ts).
 */
import { z } from 'zod'

/** GET /phone, POST /phone/on, POST /phone/off */
export const PhoneStatus = z.object({
  /** 이 맥에 Tailscale이 깔려 있는지 */
  installed: z.boolean(),
  /** Tailscale에 로그인해 이어져 있는지 */
  running: z.boolean(),
  /** 이 앱을 Tailscale 주소로 열어 두었는지 */
  on: z.boolean(),
  /** 이 맥의 Tailscale 이름 (예: mac.tail1234.ts.net) */
  host: z.string().nullable(),
  /** 이 맥이 로그인한 Tailscale 계정 */
  login: z.string().nullable(),
  /** 폰에서 열 주소 (켜져 있을 때) */
  url: z.string().nullable(),
  /** 켜지 못했을 때: tailnet에서 HTTPS를 허락할 주소 */
  enableUrl: z.string().nullable().optional(),
  error: z.string().optional(),
}).strict()

export type PhoneStatus = z.infer<typeof PhoneStatus>

/** POST /app-key/ticket: 앱을 한 번 열 수 있는 경로 (`/__open?t=…`, 10분). 서버가 열쇠를 쓰지 않으면(예제 모드) 비어 있다 */
export const AppTicket = z.object({ open: z.string().optional() }).strict()
export type AppTicket = z.infer<typeof AppTicket>
/** POST /app-key/page: 화면이 브라우저 저장소에 둘 열쇠. 열쇠를 쓰지 않거나 쿠키로 충분하면(예제 모드 · 설치판 · 폰) 비어 있다 */
export const AppPageKey = z.object({ key: z.string().optional() }).strict()
export type AppPageKey = z.infer<typeof AppPageKey>
/** 앱 열쇠가 없어 거절한 답(401)에 붙는 머리. 화면은 이것으로 다른 401과 가른다 (서버 appKey.ts, 화면 api/http.ts) */
export const UNLINKED_HEADER = 'x-rw-unlinked'

// ---------- 폰마다의 열쇠와 지문 (명세 187, 서버 phoneKeys.ts · phoneUnlock.ts) ----------

/** 어떻게 이었는가: link = QR · 한 번 쓰는 링크, passkey = 지문, password = 앱 비밀번호, computer = 다른 컴퓨터의 앱이 엶, before = 기기마다 열쇠를 주기 전부터 */
export const PhoneHow = z.enum(['link', 'passkey', 'password', 'computer', 'before'])
export type PhoneHow = z.infer<typeof PhoneHow>
export const PhoneLink = z.object({ id: z.string(), name: z.string(), how: PhoneHow, made: z.string(), seen: z.string(),
  /** 이 화면을 연 기기 */ here: z.literal(true).optional(), /** 지금 화면이 이어져 있다 */ live: z.literal(true).optional(), /** 이 기기가 등록했거나 열 때 쓴 지문 (PhonePasskey의 id) */ passkey: z.string().optional() }).strict()
export type PhoneLink = z.infer<typeof PhoneLink>
export const PhonePasskey = z.object({ id: z.string(), name: z.string(), made: z.string(), used: z.string().optional() }).strict()
export type PhonePasskey = z.infer<typeof PhonePasskey>
/** GET /phone/links. offer = 이 기기에 지문 등록을 권할 수 있는가: 폰의 주소로 열었고, 비밀번호를 정했고, 이 기기가 아직 등록하지 않았다 */
export const PhoneLinks = z.object({ links: z.array(PhoneLink), passkeys: z.array(PhonePasskey), offer: z.boolean() }).strict()
export type PhoneLinks = z.infer<typeof PhoneLinks>
/** DELETE /phone/links/:id. finger = 그 기기의 지문도 함께 제거 (잃어버렸을 때) */
export const PhoneCut = z.object({ finger: z.boolean().optional() }).strict()
/** GET /phone/server: 서버로 정한 다른 컴퓨터에 이어진 폰 (서버 routes/phoneServer.ts). 서버가 없거나 이 컴퓨터가 서버면 null. error = 읽지 못한 까닭 */
export const ServerPhones = z.object({ server: z.object({ name: z.string(), phones: PhoneLinks.optional(), error: z.string().optional() }).strict().nullable() }).strict()
export type ServerPhones = z.infer<typeof ServerPhones>

/** 브라우저의 지문 창에 그대로 넘기는 값과, 그 답 (WebAuthn의 JSON 꼴). 안은 라이브러리가 본다 */
export const PasskeyOptions = z.object({ options: z.record(z.string(), z.unknown()) }).strict()
export type PasskeyOptions = z.infer<typeof PasskeyOptions>
export const PasskeyAnswer = z.object({ answer: z.record(z.string(), z.unknown()) }).strict()
export type PasskeyAnswer = z.infer<typeof PasskeyAnswer>
/** POST /__unlock/password */
export const UnlockPassword = z.object({ password: z.string().max(1000) }).strict()
export const Unlocked = z.object({ ok: z.literal(true) }).strict()
export type Unlocked = z.infer<typeof Unlocked>

// ---------- 앱을 닫아도 오는 알림 (명세 194, 서버 phoneAlerts.ts) ----------

/** GET · PUT · DELETE /phone/alerts. can = 이 화면을 연 기기가 이어진 폰인가, error = 마지막으로 보내지 못한 까닭 */
export const PhoneAlertState = z.object({ can: z.boolean(), on: z.boolean(), error: z.string().optional() }).strict()
export type PhoneAlertState = z.infer<typeof PhoneAlertState>
/** POST /phone/alerts/key: 폰이 등록할 때 쓰는 공개 열쇠 */
export const PhoneAlertKey = z.object({ key: z.string() }).strict()
export type PhoneAlertKey = z.infer<typeof PhoneAlertKey>
/** PUT /phone/alerts: 브라우저가 준 받는 주소 (PushSubscription의 JSON에서 이 둘만) */
export const PhoneAlertSub = z.object({ endpoint: z.string().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }).strict() }).strict()
export type PhoneAlertSub = z.infer<typeof PhoneAlertSub>
