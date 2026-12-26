/**
 * 앱 개발 대화의 격리를 앱에서 켜기 (명세 134 「앱에서 켜기」, 서버 routes/appBox.ts · 화면 AppBoxRow.tsx).
 */
import { z } from 'zod'

/**
 * GET /app-box, POST /app-box/on. on = 켜져 있음, off = 켤 수 있음, restarting = 스위치를 켰고 앱이 다시 시작하는 중,
 * cannot = 이 앱이나 이 기기에서는 켜지 못함(why). chats = 다시 시작이 끊을 일하는 대화 수(뒤에서 명령이 도는 대화도 센다): 0이 아니면 켜기를 거절한다. late = 다시 시작이 2분을 넘겼다
 */
export const AppBoxView = z.object({ state: z.enum(['on', 'off', 'restarting', 'cannot']), why: z.string().optional(), chats: z.number().int().nonnegative(), late: z.boolean().optional() }).strict()
export type AppBoxView = z.infer<typeof AppBoxView>

/** POST /app-box/on. chrome = 누른 화면이 크롬이라, 다시 켠 뒤 기본 브라우저 대신 크롬을 잇는다. 열쇠는 주고받지 않는다 */
export const AppBoxOnBody = z.object({ chrome: z.boolean() }).strict()
export type AppBoxOnBody = z.infer<typeof AppBoxOnBody>
