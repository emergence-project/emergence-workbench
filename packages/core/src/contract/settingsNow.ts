/**
 * 지금 켜진 설정의 값 (GET /settings/now, 중앙 대화의 MCP settings_read, 12/27 「설정 읽기 도구 만들어」).
 * 읽기만 한다. 계정 · 메일 · 열쇠 · 서버 주소는 칸 자체가 없다 (.strict()). 읽지 못한 묶음은 비우지 않고 unread에 까닭을 적는다.
 */
import { z } from 'zod'
import { FEEDBACK_MERGES, FEEDBACK_PICKS, INSTRUCTION_MODES } from '../agent-settings.js'
import { Isolation } from './settings.js'
import { QUEUE_WHYS } from './agentChatsItems.js'

/** 기기 한 줄. behind · ahead = 이 컴퓨터가 도는 버전보다 몇 개 뒤 · 앞 */
const NowDevice = z.object({
  name: z.string(), this: z.boolean(), online: z.boolean(), seen: z.string(), server: z.literal(true).optional(),
  version: z.string().optional(), pr: z.number().int().optional(), behind: z.number().int().optional(), ahead: z.number().int().optional(),
  /** 피드백 돕기: 지금 도는 수 / 한 번에 맡는 수 */
  helper: z.object({ slots: z.number().int(), busy: z.number().int() }).strict().optional(),
}).strict()

export const SettingsNow = z.object({
  /** 서버로 정한 컴퓨터 (없으면 null). reached = 이 컴퓨터가 마지막으로 닿은 때, error = 닿지 못한 까닭 */
  server: z.object({ name: z.string(), this: z.boolean(), reached: z.string().optional(), error: z.string().optional() }).strict().nullable(),
  devices: z.array(NowDevice).optional(),
  /** 개인 저장소와 맞추지 않아 다른 기기가 보이지 않는다 */
  alone: z.literal(true).optional(),
  /** 앱 피드백: 서버가 따로 있으면 그 서버의 값(place = 서버 이름). 서버가 옛 버전이라 보내지 않은 칸은 없다. screening = 검수를 저절로 여는 주기(시간, 0 = 끔)와 그 시각들, null이면 에이전트 제안 기능이 꺼짐 */
  feedback: z.object({
    place: z.string().optional(),
    pick: z.enum(FEEDBACK_PICKS).optional(), merge: z.enum(FEEDBACK_MERGES).optional(), minutes: z.number().int().optional(), screening: z.object({ every: z.number().int(), times: z.array(z.string()) }).strict().nullable().optional(),
  }).strict().optional(),
  /** 이 컴퓨터에서 앱 고치기를 할 수 있나 (아니면 설정 화면에 앱 피드백 묶음이 없다) */
  appFixes: z.boolean(),
  /** 이 컴퓨터의 동시 실행: picked = 고른 수(없으면 자동), cap = 이 컴퓨터의 상한, why = 줄 선 까닭(restart = 앱이 다시 시작하기를 기다림) */
  chats: z.object({ picked: z.number().int().optional(), cap: z.number().int(), running: z.number().int(), queued: z.number().int(), why: z.enum([...QUEUE_WHYS, 'restart']).optional() }).strict().optional(),
  compact: z.object({ central: z.number(), other: z.number() }).strict(),
  answers: z.object({ questions: z.enum(INSTRUCTION_MODES), instructions: z.enum(INSTRUCTION_MODES), at: z.string() }).strict(),
  isolation: Isolation,
  unread: z.object({ devices: z.string().optional(), feedback: z.string().optional(), chats: z.string().optional() }).strict(),
}).strict()
export type SettingsNow = z.infer<typeof SettingsNow>
