// 설정 제안 카드의 길 (명세 139, agentSettingCard.ts): 중앙의 settings_read · setting_propose와 사용자의 답
import type { FastifyInstance } from 'fastify'
import type { SettingSource } from '@rw/core'
import * as C from '@rw/core/contract/agentChats'
import * as S from '@rw/core/contract/agentSettingCard'
import { ClaudeAccounts } from '@rw/core/contract/claudeAccounts'
import { PluginsView } from '@rw/core/contract/plugins'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import { centralOnly, type ReadSource } from '../agentSettingCard.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { innerCall } from './appVersion.js'
import { byUser, type AccountsRelay } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

export { centralMark } from '../agentSettingCard.js'

export function registerSettingCard(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'opts'>, relay: Pick<AccountsRelay, 'device'>): void {
  /** 설정 화면이 읽는 응답을 그대로 읽는다 */
  const read: ReadSource = async (source: SettingSource) => {
    const r = await innerCall(app, ctx, 'GET', `/api/${source}`)
    if (r.statusCode !== 200) throw new WorkbenchError(503, t('설정을 읽지 못했습니다', 'Could not read the setting'))
    return source === 'plugins' ? { plugins: PluginsView.parse(r.json()) } : { [source]: ClaudeAccounts.parse(r.json()) }
  }
  /** 목록과 제안은 중앙 대화의 도구만 부른다. 다른 대화 · 바깥 에이전트 · 부른 쪽을 알 수 없는 요청은 403이고 카드도 남지 않는다 */
  app.get('/api/agent-central/settings', replies(S.SettingRows), async (req): Promise<S.SettingRows> => { centralOnly(req.headers, relay.device); return chats.settingList(read) })
  app.post('/api/agent-central/setting', replies(S.SettingAsked), async (req): Promise<S.SettingAsked> => { centralOnly(req.headers, relay.device); return chats.settingCardAsk(parseBody(S.SettingAskBody, req.body), read) })
  /** 답은 사용자만: 화면의 머리가 있거나, 다른 컴퓨터의 앱이 거기서 화면인지 보고(chatPlace.ts) 기기 열쇠로 넘긴 것 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/setting-card', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    if (!byUser(req, relay)) throw new WorkbenchError(403, t('설정 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers a settings card, on the card in that conversation'))
    return { chat: await chats.settingCardAnswer(req.params.id, parseBody(S.SettingAnswerBody, req.body), read) }
  })
}
