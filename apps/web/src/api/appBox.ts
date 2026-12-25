// 앱 개발 대화의 격리 켜기 (명세 134, 서버 routes/appBox.ts)
import { AppBoxView, type AppBoxOnBody } from '@rw/core/contract/appBox'
import { json, req, send } from './http'

export type { AppBoxView } from '@rw/core/contract/appBox'
export const appBoxApi = {
  view: () => req('/api/app-box').then((r) => json<AppBoxView>(r)),
  on: (body: AppBoxOnBody) => req('/api/app-box/on', send('POST', body)).then((r) => json<AppBoxView>(r)),
  /** 다시 켜지는 동안 묻기. unlinked = 앱은 켜졌는데 이 창에 새 열쇠가 없다, null = 아직 답이 없다 */
  again: async (): Promise<AppBoxView | 'unlinked' | null> => {
    const r = await req('/api/app-box').catch(() => null)
    if (r?.status === 401) return 'unlinked'
    const got = AppBoxView.safeParse(r?.ok ? await r.json().catch(() => null) : null)
    return got.success ? got.data : null
  },
}
