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
