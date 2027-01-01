// 설정 제안 카드의 길 (명세 139, agentSettingCard.ts): 중앙의 settings_read · setting_propose와 사용자의 답. 목록의 설정을 저장하는 길은 사용자의 화면만 쓴다
import type { FastifyInstance } from 'fastify'
import { SETTING_SAVES, type SettingSource, type SettingSources } from '@rw/core'
import * as C from '@rw/core/contract/agentChats'
import * as S from '@rw/core/contract/agentSettingCard'
import { ClaudeAccounts } from '@rw/core/contract/claudeAccounts'
import { MultiDevice } from '@rw/core/contract/devices'
import { PluginsView } from '@rw/core/contract/plugins'
import { AgentSettings, AiKeyView, CodexStatus, SettingsView, SyncSettingsView } from '@rw/core/contract/settings'
import { outsideApp } from '../adminApp.js'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import { centralOnly, type SettingReader } from '../agentSettingCard.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { innerCall } from './appVersion.js'
import { byUser, type AccountsRelay } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

/** 읽은 응답을 계약으로 확인해 그 이름의 칸에 담는다 */
const PARSE: { readonly [K in Exclude<SettingSource, 'browser'>]: (v: unknown) => Pick<SettingSources, K> } = {
  'claude-accounts': (v) => ({ 'claude-accounts': ClaudeAccounts.parse(v) }),
  'codex-accounts': (v) => ({ 'codex-accounts': ClaudeAccounts.parse(v) }),
  plugins: (v) => ({ plugins: PluginsView.parse(v) }),
  settings: (v) => ({ settings: SettingsView.parse(v) }),
  'settings/agents': (v) => ({ 'settings/agents': AgentSettings.parse(v) }),
  'settings/sync': (v) => ({ 'settings/sync': SyncSettingsView.parse(v) }),
  'settings/ai-key': (v) => ({ 'settings/ai-key': AiKeyView.parse(v) }),
  'settings/codex': (v) => ({ 'settings/codex': CodexStatus.parse(v) }),
  'multi-device': (v) => ({ 'multi-device': MultiDevice.parse(v) }),
  'agent-chats/models': (v) => ({ 'agent-chats/models': C.ChatModels.parse(v) }),
  'agent-chats/agents': (v) => ({ 'agent-chats/agents': C.ChatAgents.parse(v) }),
}

/** 목록의 설정을 저장하는 길(core SETTING_SAVES)은 사용자의 것만 받는다: 이 컴퓨터의 화면이거나, 다른 컴퓨터의 앱이 거기서 확인하고 기기 열쇠로 넘긴 것 */
function guardSettingSaves(app: FastifyInstance, relay: Pick<AccountsRelay, 'device'>): void {
  app.addHook('preHandler', async (req) => {
    if (SETTING_SAVES.includes(`${req.method} ${req.routeOptions.url ?? ''}`) && !byUser(req, relay)) throw new WorkbenchError(403, t('설정은 사용자가 화면에서 바꿉니다. 중앙 대화는 도구 setting_propose로 카드에 제안합니다', 'The user changes settings on the screen. The central conversation proposes a change on a card with the tool setting_propose'))
  })
}

export function registerSettingCard(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'opts'>, relay: Pick<AccountsRelay, 'device'>): void {
  guardSettingSaves(app, relay)
  /** 설정 화면이 읽는 응답을 그대로 읽는다. 대화의 목록(모델 · 에이전트)은 중앙이 도는 이 컴퓨터의 것 */
  const read: SettingReader['read'] = async (source) => {
    if (source === 'browser') return {}
    const r = await innerCall(app, ctx, 'GET', `/api/${source}${source.startsWith('agent-chats/') ? '?here=1' : ''}`)
    if (r.statusCode !== 200) throw new WorkbenchError(503, t('설정을 읽지 못했습니다', 'Could not read the setting'))
    return PARSE[source](r.json())
  }
  const reader = (): SettingReader => ({ read, admin: !outsideApp(ctx.opts), away: async () => !!(await read('multi-device'))['multi-device']?.on })
  /** 목록과 제안은 중앙 대화의 도구만 부른다. 다른 대화 · 바깥 에이전트 · 부른 쪽을 알 수 없는 요청은 403이고 카드도 남지 않는다 */
  app.get('/api/agent-central/settings', replies(S.SettingRows), async (req): Promise<S.SettingRows> => { centralOnly(req.headers, relay.device); return chats.settingList(reader()) })
  app.post('/api/agent-central/setting', replies(S.SettingAsked), async (req): Promise<S.SettingAsked> => { centralOnly(req.headers, relay.device); return chats.settingCardAsk(parseBody(S.SettingAskBody, req.body), reader()) })
  /** 답은 사용자만: 화면의 머리가 있거나, 다른 컴퓨터의 앱이 거기서 화면인지 보고(chatPlace.ts) 기기 열쇠로 넘긴 것 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/setting-card', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    if (!byUser(req, relay)) throw new WorkbenchError(403, t('설정 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers a settings card, on the card in that conversation'))
    return { chat: await chats.settingCardAnswer(req.params.id, parseBody(S.SettingAnswerBody, req.body), reader()) }
  })
}
