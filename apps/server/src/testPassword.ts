// 시험에서 앱 비밀번호를 묻는 라우트를 화면처럼 부른다 (명세 140). 해시는 가장 가볍게
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import { AppPassword } from './appPassword.js'

export const TEST_PASSWORD = 'only-for-tests-140'
export const SCREEN = { 'x-rw-screen': '1' }
export const fastPassword = (configDir: string, now?: () => number): AppPassword => new AppPassword(configDir, { cost: 2, ...(now && { now }) })

/** 비밀번호를 정하고, 화면의 머리와 비밀번호를 붙여 부르는 함수를 돌려준다. 이미 정했으면 그대로 쓴다 */
export async function asUser(app: FastifyInstance, password = TEST_PASSWORD): Promise<(o: InjectOptions & { payload?: object }) => Promise<LightMyRequestResponse>> {
  await app.inject({ method: 'POST', url: '/api/app-password', headers: SCREEN, payload: { password } })
  return (o) => app.inject({ ...o, headers: { ...SCREEN, ...o.headers }, payload: { ...o.payload, [PASSWORD_FIELD]: password } })
}

/** 비밀번호를 다루지 않는 시험에서: 화면의 요청이면 언제나 맞은 것으로 본다 */
class Passed extends AppPassword { override check(): Promise<void> { return Promise.resolve() } }
export const passedPassword = (configDir: string): AppPassword => new Passed(configDir, { cost: 2 })
export const withPassword = (configDir: string): { configDir: string; appPassword: AppPassword } => ({ configDir, appPassword: passedPassword(configDir) })
