// ---------- 공부할 것: "모름"과 개념노트 초안 (shared-library/to-learn.yaml, 서버 learn.ts) ----------
import type { LearnAdded, LearnDrafted, NewLearnBody } from '@rw/core/contract/learn'
import { enc, json, req, send } from './http'

export type { LearnFrom, LearnItem, LearnList } from '@rw/core/contract/learn'

export const learnApi = {
  add: (input: NewLearnBody) => req('/api/learn', send('POST', input)).then((r) => json<LearnAdded>(r)),
  /** 맥의 Claude가 개념노트 초안을 쓴다 (몇 분 걸릴 수 있다) */
  draft: (id: string) => req(`/api/learn/${enc(id)}/draft`, { method: 'POST' }).then((r) => json<LearnDrafted>(r)),
}
