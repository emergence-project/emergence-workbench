/**
 * 구글 계정 API의 계약 (로그인 · 달력 주소 · 설정 동기화, 서버 routes/google.ts · 화면 api/google.ts).
 */
import { z } from 'zod'

/** lastPush: 마지막으로 구글에 올린 때 (GET /google에만) */
export const GoogleStatus = z.object({
  /** 연결에 쓸 클라이언트가 있는지 (직접 만든 것 또는 설치판의 공용 클라이언트) */
  configured: z.boolean(),
  /** 설치판에 공용 클라이언트가 들었는지 (11/30). ID · 비밀값은 보내지 않는다 */
  builtIn: z.boolean(),
  connected: z.boolean(),
  email: z.string().optional(),
  /** 구글 계정의 이름 (profile 권한, 마지막 로그인 때) */
  name: z.string().optional(),
  /** 로그인 때 구글 계정으로 채운 칸 */
  filled: z.object({ at: z.string(), items: z.array(z.enum(['name', 'email', 'photo'])) }).strict().optional(),
  /** 예제 모드의 가짜 구글 */
  mock: z.boolean(),
  synced: z.boolean(),
  /** 직접 만든 클라이언트의 ID (공용 클라이언트 ID는 보내지 않는다) */
  clientId: z.string().optional(),
  /** 로그인이 만료되었거나 끊김 (계정 화면에서 다시 연결) */
  expired: z.literal(true).optional(),
  lastPush: z.object({ at: z.string(), error: z.string().optional() }).strict().nullable().optional(),
}).strict()

/** 구글 로그인 시작: 끝난 뒤 돌아올 화면 → 브라우저가 갈 주소 */
export const GoogleConnectBody = z.object({ return: z.string().optional() }).strict()
export const GoogleConnect = z.object({ url: z.string() }).strict()

/** 한 일 달력에 겹쳐 보이는 달력 일정 (iCal 비공개 주소에서 받음, 11/30. 이름은 처음 구글 캘린더 API로 받던 때의 것) */
export const GoogleEvent = z.object({
  id: z.string(),
  /** 달력 이름 (넣을 때 적은 이름이나 달력의 이름) */
  calendar: z.string(),
  title: z.string(),
  /** 시작하는 날 (YYYY-MM-DD) */
  date: z.string(),
  /** 끝나는 날 (포함) */
  endDate: z.string(),
  /** 종일 일정이면 없음. HH:MM */
  time: z.string().optional(),
  endTime: z.string().optional(),
  location: z.string().optional(),
  link: z.string().optional(),
}).strict()
/**
 * GET /google/events. feeds: 넣은 달력 주소 수 (0이면 달력 아래에 「구글 캘린더 연결」).
 * failed: 받지 못한 달력의 이름과 까닭 (주소는 보내지 않는다).
 * googleConnected: 구글 계정은 연결되어 있음. 주소가 없으면 예전에 계정 연결로 캘린더를 보던 사람에게 「이제 주소로」를 알린다
 */
export const GoogleEvents = z.object({
  feeds: z.number(),
  events: z.array(GoogleEvent),
  failed: z.array(z.object({ label: z.string(), error: z.string() }).strict()).optional(),
  googleConnected: z.literal(true).optional(),
}).strict()

/** 넣은 달력 주소 하나. 주소는 보내지 않고 이름 · 호스트만. missing: 이 컴퓨터의 보안 저장소에 주소가 없음 */
export const CalendarFeed = z.object({ id: z.string(), label: z.string(), host: z.string(), added: z.string(), missing: z.literal(true).optional() }).strict()
/**
 * 달력 주소를 내 컴퓨터끼리 맞춘 상태 (2027-01-01, calendarSync.ts). connected: 구글에 연결되어 맞추는 중. expired: 구글 로그인이 만료되어 맞추지 못함.
 * at: 앱이 켜진 뒤 마지막으로 맞춘 때. error: 마지막 맞추기가 안 된 까닭 (주소는 넣지 않는다)
 */
export const CalendarSyncState = z.object({ connected: z.boolean(), expired: z.literal(true).optional(), running: z.boolean(), at: z.string().nullable(), error: z.string().nullable() }).strict()
/** GET · POST · DELETE /google/calendars, POST /google/calendars/sync */
export const CalendarFeeds = z.object({ calendars: z.array(CalendarFeed), sync: CalendarSyncState }).strict()

export const SyncedResearch = z.object({ id: z.string(), title: z.string(), tags: z.array(z.string()), remote: z.string().nullable(), folder: z.string() }).strict()
/** 구글 드라이브에 둔 설정. 화면은 savedAt · machine · researches만 읽는다 */
export const SyncedSettings = z.object({
  version: z.literal(1),
  savedAt: z.string(),
  machine: z.string(),
  ui: z.unknown(),
  engine: z.string().optional(),
  latexTemplates: z.unknown().optional(),
  latexDefault: z.unknown().optional(),
  authors: z.unknown().optional(),
  people: z.unknown().optional(),
  researches: z.array(SyncedResearch),
}).strict()
/** GET /google/sync: 구글의 설정과 이 컴퓨터 비교 */
export const GoogleSync = z.object({
  remote: SyncedSettings.nullable(),
  missing: z.array(SyncedResearch),
  matched: z.array(z.object({ remote: SyncedResearch, localId: z.string() }).strict()),
  localCount: z.number(),
}).strict()
export const GooglePushed = z.object({ ok: z.literal(true), lastPush: z.object({ at: z.string() }).strict() }).strict()
/** POST /google/sync/restore. missing: 아직 이 컴퓨터에 없는 프로젝트 (화면에서 GitHub 주소로 받는다) */
export const GoogleRestored = z.object({ ok: z.literal(true), restored: z.number(), missing: z.array(SyncedResearch) }).strict()

// ---------- 요청 ----------
export const GoogleClientBody = z.object({ clientId: z.string(), clientSecret: z.string() })
/** POST /google/calendars: iCal 주소와 (적으면) 이름 */
export const CalendarFeedBody = z.object({ url: z.string().max(2000), label: z.string().max(200).optional() })
/** PATCH /google/calendars/:id: 화면에 보일 이름 */
export const CalendarRenameBody = z.object({ label: z.string().max(200) })

export type GoogleStatus = z.infer<typeof GoogleStatus>
export type GoogleConnect = z.infer<typeof GoogleConnect>
export type GoogleEvent = z.infer<typeof GoogleEvent>
export type GoogleEvents = z.infer<typeof GoogleEvents>
export type CalendarFeed = z.infer<typeof CalendarFeed>
export type CalendarFeeds = z.infer<typeof CalendarFeeds>
export type CalendarSyncState = z.infer<typeof CalendarSyncState>
export type CalendarFeedBody = z.input<typeof CalendarFeedBody>
export type SyncedResearch = z.infer<typeof SyncedResearch>
export type SyncedSettings = z.infer<typeof SyncedSettings>
export type GoogleSync = z.infer<typeof GoogleSync>
export type GooglePushed = z.infer<typeof GooglePushed>
export type GoogleRestored = z.infer<typeof GoogleRestored>
export type GoogleClientBody = z.input<typeof GoogleClientBody>
