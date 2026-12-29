// 앱 비밀번호 (명세 140): 로그인 · 키 · 돈이 드는 계정을 바꾸는 요청에 화면이 함께 보내는 비밀번호.
// 서버는 소금을 친 해시만 두고, 비밀번호는 어느 답에도 싣지 않는다 (apps/server/src/appPassword.ts)
import { z } from 'zod'

/** 비밀번호를 싣는 칸: 그 일의 요청 몸에 함께 온다. 서버가 라우트에 넘기기 전에 뺀다 (주소에는 싣지 않는다) */
export const PASSWORD_FIELD = 'appPassword'
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 200

/**
 * none = 정한 적 없음, set = 정함, lost = 정한 적이 있는데 확인할 값이 없거나 읽을 수 없음(「잊었을 때」의 길로만 새로 정한다).
 * here = 이 화면에서 처음 정하거나 잊었을 때 새로 정할 수 있는가 (앱이 도는 컴퓨터의 화면), until = 여러 번 틀려 기다리는 때 (ISO)
 */
export const AppPasswordView = z.object({ state: z.enum(['none', 'set', 'lost']), here: z.boolean(), until: z.string().optional() }).strict()
export type AppPasswordView = z.infer<typeof AppPasswordView>

export const AppPasswordSetBody = z.object({ password: z.string() }).strict()
export const AppPasswordChangeBody = z.object({ old: z.string(), password: z.string() }).strict()

/**
 * 잊었을 때 지우는 것 한 갈래: 수와, 알아볼 이름(요금제 · 회사).
 * next = 지우면 대화가 넘어가는 기기 기본 로그인에 돈이 들 수 있음(paid) · 드는지 확인하지 못함(unknown). 없으면 구독으로만 돈다
 */
export const SavedLogin = z.object({ kind: z.enum(['claude', 'codex', 'key', 'google']), count: z.number().int().positive(), names: z.array(z.string()), next: z.enum(['paid', 'unknown']).optional() }).strict()
export type SavedLogin = z.infer<typeof SavedLogin>
export const SavedLogins = z.object({ items: z.array(SavedLogin) }).strict()
export type SavedLogins = z.infer<typeof SavedLogins>
