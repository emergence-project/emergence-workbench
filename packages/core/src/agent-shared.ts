// 서버와 맞추는(sync: on, 12/1) 에이전트 설정의 칸. 화면(AgentServerSync.tsx)과 서버(serverRelay.ts)가 이 목록과 함수를 함께 쓴다:
// 목록이 둘로 나뉘어 있을 때 free와 limits가 화면 쪽에서 빠졌다 (12/27, 12/28)
import { CHAT_ENVS } from './agent-kinds.js'
import { AGENT_PREF_KINDS, KIND_ROWS, type AgentSettings } from './agent-settings.js'

/** 자동 검토 · 그 검토자(reviewBy, 명세 168) · 에이전트 상한 · 자동 허용 · 하는 일(per) · 새 대화의 시작 권한 · 모델 · 노력(kinds) · 「묻지 않게 바꾸기」를 누른 환경(free, 명세 138) · 새 설치의 시작 권한 표식(start, 12/26) · 앱이 정하는 값(limits, 12/2). 묻는 줄이 다른 것을 이 차례로 보인다 */
export const SYNCED_KEYS = ['review', 'reviewBy', 'per', 'kinds', 'free', 'start', 'limits', 'proposals'] as const
export type SyncedKey = (typeof SYNCED_KEYS)[number]
export type SharedSettings = Pick<AgentSettings, 'per' | 'review' | 'kinds'> & { [K in 'reviewBy' | 'free' | 'start' | 'limits' | 'proposals']?: AgentSettings[K] | undefined }

/** 받는 쪽이 v와 같아지는 바꾸기 몸: 없는 칸은 null · false로 보내 지운다. SYNCED_KEYS에 칸을 더하고 여기에 빠뜨리면 형식 검사가 실패한다 */
export function sharedBody(v: SharedSettings) {
  return {
    per: Object.fromEntries(AGENT_PREF_KINDS.map((k) => [k, { trust: v.per[k].trust, role: v.per[k].role, auto: v.per[k].auto ?? null }])),
    review: v.review,
    reviewBy: v.reviewBy ?? null,
    kinds: Object.fromEntries(KIND_ROWS.map((r) => [r, { trust: v.kinds[r].trust ?? null, model: v.kinds[r].model ?? null, effort: v.kinds[r].effort ?? null }])),
    free: Object.fromEntries(CHAT_ENVS.map((e) => [e, !!v.free?.includes(e)])),
    start: v.start ?? null,
    proposals: v.proposals ?? [],
    limits: { chats: v.limits?.chats ?? null, compactCentralPct: v.limits?.compactCentralPct ?? null, compactOtherPct: v.limits?.compactOtherPct ?? null },
  } satisfies Record<SyncedKey, unknown>
}

/** 두 값이 다른 칸 (보내는 몸으로 견주므로, 보내는 것과 견주는 것이 어긋나지 않는다) */
export function sharedDiff(a: SharedSettings, b: SharedSettings): SyncedKey[] {
  const x = sharedBody(a), y = sharedBody(b)
  return SYNCED_KEYS.filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]))
}
