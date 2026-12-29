import { queryOptions } from '@tanstack/react-query'
import type { AgentSettings } from '@rw/core/contract/settings'
import { api } from './api'
import { qk } from './queries'

/** 서버의 값을 읽지 못한 동안 다시 읽는 사이 */
export const AWAY_MS = 20_000
const away = (s: AgentSettings | undefined) => !!s?.place?.error

/**
 * 에이전트 설정을 읽는다. 서버의 값을 읽지 못했으면(place.error) 읽힐 때까지 스스로 다시 읽는다 (12/28):
 * 읽지 못한 것도 이 컴퓨터의 앱에게는 성공한 답이라, 그대로 두면 한 번 실패한 글이 캐시에 남는다.
 * place.error를 보이거나 그것으로 잠그는 화면은 이것으로 읽는다
 */
export const agentSettingsQuery = queryOptions({
  queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000,
  refetchInterval: (q) => (away(q.state.data) ? AWAY_MS : false),
  refetchOnWindowFocus: (q) => (away(q.state.data) ? 'always' : false),
})
