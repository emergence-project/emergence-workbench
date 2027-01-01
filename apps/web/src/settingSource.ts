/**
 * 설정 제안 카드(AgentSettingCard.tsx)가 값을 읽고 저장하는 곳 (명세 139). 이 컴퓨터의 값을 서버의 값 대신 쓰지 않는다:
 * - mine(화면 모양 · 알림 · 피드백 돕기)은 카드를 누르는 이 컴퓨터의 값
 * - 계정은 서버가 스스로 넘긴다 (place)
 * - 그 밖은 중앙이 도는 컴퓨터의 값. 중앙이 서버에서 돌면 ?at=server로 서버의 것을 읽고 쓴다
 */
import { useQueries, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { BROWSER_SAVE, type BrowserAlerts, type CardSetting, type SettingSave, type SettingSource, type SettingSources } from '@rw/core'
import { devicesApi, type ClaudeAccounts } from './api'
import { json, req, send } from './api/http'
import { notifyOn, setNotifyOn } from './AgentChatParts'
import { agentOf } from './agentKind'
import { rememberAgent } from './AgentPick'
import { playChime, setSoundOn, soundOn } from './chatSound'
import { ACCOUNT_API, ACCOUNT_KEY } from './ClaudeAccountsSettings'
import { feedbackNotifyOn, setFeedbackNotifyOn } from './feedbackNotify'
import { askNotifyPermission } from './osNotify'
import { invalidatePluginChange } from './plugins'
import { qk } from './queries'
import { UI_SAVED } from './ui'

const KIND_OF = { 'claude-accounts': 'claude', 'codex-accounts': 'codex' } as const
const kindOf = (s: SettingSource | undefined) => s === 'claude-accounts' || s === 'codex-accounts' ? KIND_OF[s] : undefined
/** 같은 값을 보이는 다른 화면의 캐시: 저장한 뒤 함께 다시 읽는다 */
const SHOWN: Partial<Record<SettingSource, QueryKey[]>> = { 'settings/agents': [qk.agentSettings, qk.agentKinds], 'settings/ai-key': [qk.aiKey], 'multi-device': [qk.multiDevice, qk.chatPlace, qk.devices] }

const browserAlerts = (): BrowserAlerts => ({ chats: notifyOn(), feedback: feedbackNotifyOn(), sound: soundOn() })
/** 설정 › 알림에서 누른 것과 같다: 켜면 맥 알림의 허락을 묻고, 소리는 한 번 들려준다 */
function saveAlert(body: Record<string, unknown>): void {
  const set = { chats: setNotifyOn, feedback: setFeedbackNotifyOn, sound: setSoundOn }
  for (const k of ['chats', 'feedback', 'sound'] as const) {
    const on = body[k]
    if (typeof on !== 'boolean') continue
    set[k](on)
    if (on) void (k === 'sound' ? playChime() : askNotifyPermission())
  }
}

/** 응답 하나의 캐시 열쇠와 읽는 법. 계정과 확장은 설정 화면과 같은 캐시를 쓴다 */
function wayOf(source: SettingSource, at: string): { queryKey: QueryKey; queryFn: () => Promise<unknown> } {
  const kind = kindOf(source)
  if (kind) return { queryKey: ACCOUNT_KEY[kind], queryFn: () => ACCOUNT_API[kind].get() }
  if (source === 'browser') return { queryKey: qk.settingSource(source, ''), queryFn: async () => browserAlerts() }
  return {
    queryKey: source === 'plugins' ? (at ? qk.pluginsAtServer : qk.plugins) : qk.settingSource(source, at),
    queryFn: () => req(`/api/${source}${at}`).then((r) => json<unknown>(r)),
  }
}

/** setting이 없으면(화면만 여는 카드) 아무것도 읽지 않는다. local = 이 컴퓨터에서 도는 대화 */
export function useSettingSource(setting: CardSetting | undefined, local: boolean) {
  const client = useQueryClient()
  const sources: readonly SettingSource[] = setting?.sources ?? [], kind = kindOf(setting?.sources[0])
  /** 어느 컴퓨터의 것인지 물어야 아는 설정 */
  const asks = !!setting && !kind && !setting.mine
  const where = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, enabled: asks }).data
  const known = !asks || !!where, far = asks && !!where?.remote && !local, at = far ? '?at=server' : ''
  // 대화의 목록(모델 · 에이전트)은 늘 서버로 넘어가므로, 이 컴퓨터에서 도는 대화의 것만 여기서 답하게 한다
  const ways = sources.map((s) => wayOf(s, s.startsWith('agent-chats/') ? (local ? '?here=1' : '') : at))
  const data = useQueries({ queries: ways.map((w) => ({ ...w, enabled: known })) }).map((q) => q.data)
  const gather = (values: readonly unknown[]): Partial<SettingSources> => Object.assign({}, ...sources.map((s, i) => ({ [s]: values[i] })))
  const got = setting && known && data.every((x) => x !== undefined) ? gather(data) : undefined
  const accounts: ClaudeAccounts | undefined = kind && got?.[`${kind}-accounts`]
  const place: ClaudeAccounts['place'] = kind ? accounts?.place : far ? { server: where?.server?.label ?? where?.server?.machine ?? '' } : undefined
  return {
    kind, got, place, accounts, far, browser: setting?.sources[0] === 'browser',
    /** 저장하기 바로 전의 값. 어느 컴퓨터의 것인지 아직 모르면 읽지 않는다 (저장도 하지 않는다) */
    read: async (): Promise<Partial<SettingSources>> => {
      if (!known) return {}
      const fresh = await Promise.all(ways.map((w) => w.queryFn()))
      ways.forEach((w, i) => client.setQueryData(w.queryKey, fresh[i]))
      return gather(fresh)
    },
    save: async (s: SettingSave): Promise<void> => {
      try {
        if (s.url === BROWSER_SAVE) saveAlert(s.body)
        else await req(`${s.url}${at}`, send(s.method, s.body)).then((r) => json<unknown>(r))
      } finally {
        // 저장이 거절됐어도 서버의 값을 다시 읽는다
        if (sources.includes('plugins')) invalidatePluginChange(client)
        for (const queryKey of [...ways.map((w) => w.queryKey), ...(far ? [] : sources.flatMap((x) => SHOWN[x] ?? []))]) void client.invalidateQueries({ queryKey })
      }
    },
    /** 답을 알린 뒤에 할 일: 화면의 모양을 입힌다. 언어가 바뀌면 화면을 다시 여므로 답보다 먼저 하지 않는다 */
    saved: (s: SettingSave) => {
      if (far) return
      if (s.url === '/api/settings') window.dispatchEvent(new Event(UI_SAVED))
      // 새 대화의 입력란은 이 브라우저에서 마지막으로 고른 에이전트를 따른다 (설정 화면도 함께 적는다, AgentConversationSettings.tsx)
      if (s.url === '/api/settings/agents' && typeof s.body.agent === 'string') rememberAgent(agentOf(s.body.agent))
    },
  }
}
