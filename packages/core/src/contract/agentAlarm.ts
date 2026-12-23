/**
 * 확인 예약 (12/23 피드백 「백그라운드 작업」): 에이전트가 긴 계산의 예상 시간을 적으면 그 시각에 앱이 대화를 깨운다 (서버 apps/server/src/agentAlarm.ts, MCP wake_later).
 * 화면에는 대화의 백그라운드 일(ChatJob) 한 줄로 보이고, 그 줄의 ×(jobs/:job/stop)가 예약을 지운다.
 */
import { z } from 'zod'

/** 예약하는 시간 (분): 5분에서 7일 */
export const ALARM_MIN_MIN = 5
export const ALARM_MAX_MIN = 7 * 24 * 60

/** POST /api/agent-chats/:id/alarm (wake_later): 새로 예약하면 앞의 것을 바꾼다 */
export const AlarmBody = z.object({ minutes: z.number().int().min(ALARM_MIN_MIN).max(ALARM_MAX_MIN), check: z.string().trim().min(1).max(1000) }).strict()
export type AlarmBody = z.infer<typeof AlarmBody>
/** at = 깨울 시각, replaced = 아직 울리지 않은 앞의 예약을 바꿈 */
export const AlarmSet = z.object({ at: z.string(), replaced: z.boolean() }).strict()
export type AlarmSet = z.infer<typeof AlarmSet>
