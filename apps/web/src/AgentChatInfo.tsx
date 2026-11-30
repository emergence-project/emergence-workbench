import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { api, APP_RID, CENTRAL_RID, type Chat, type ChatItem } from './api'
import { relativeTime } from './format'
import { go } from './router'
import { inBackground } from './agentSeen'
import { useChatAccount } from './ClaudeAccountsSettings'
import { chatGroupName, projectName, stateName, useProjects } from './AgentChatParts'
import { t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { SideTabs, type PaneTab, type SideTab, type useSideColumn } from './WorkAside'
import { secondsName } from './WorkLog'
import { scopeName } from './AgentProjectPick'
import { AgentChip, effortsOf, familyName, familyOf, isClaude, useAgentKinds, useModels } from './AgentPick'
import { paneTabIn, paneTabsFor } from './agentPaneTab'
import { useReviewers } from './AgentReview'
import { EFFORT_NAME, effortLabel } from './ChatComposer'
import { costName, useChat } from './AgentChats'
import { tokensName } from './agentTokens'

/** 요약하는 선(없으면 컨텍스트 창)의 이만큼 차면 곧 요약된다고 알린다 */
const COMPACT_HINT = 0.8

/**
 * 「이 대화」 칸 맨 위 「기본정보」 (11/30 시안 chat-screen 1절 안 C: 대화 머리의 둘째 줄을 여기로, 문서 정보 칸과 같은 양식):
 * 종류(프로젝트 · 앱 수정 · 중앙 · 지식과 범위, 중앙의 하위 대화면 「중앙의 하위 대화 ›」) · 상태 · PR · 컴퓨터 · 계정 · 시작과 마지막 · 작업 폴더
 */
export function ChatBasic({ chat }: { chat: Chat }) {
  const projects = useProjects()
  const topics = useQuery({ queryKey: qk.topics(chat.rid), queryFn: () => api.research(chat.rid).topics(), enabled: chat.scope.kind === 'topic' }).data
  const account = useChatAccount(chat)
  const project = projectName(chat.rid, projects)
  const plain = chat.rid === CENTRAL_RID || chat.rid === APP_RID || chat.rid === LIBRARY_RID
  return (
    <section className="ac-info" data-ui="이 대화 기본정보">
      <h3>{t('기본정보', 'Basic info')}</h3>
      <dl className="ac-info-list">
        <dt>{t('종류', 'Kind')}</dt><dd>{plain ? (chat.rid === CENTRAL_RID ? t('중앙', 'Central') : project) : <button className="a" data-ui="대화 프로젝트" onClick={() => go({ page: 'overview', rid: chat.rid })}>{project}</button>} · {chatGroupName(chat)} · {scopeName(chat.scope, topics)}
          {chat.parent && <> · <button className="a" data-ui="중앙 작업 현황으로" data-tip={t('중앙의 작업 현황에서 다른 맡긴 일과 함께 보기', 'See it with the other handed-off work in Central')} onClick={() => go({ page: 'agent', id: chat.parent })}>{t('중앙의 하위 대화 ›', 'Central sub-conversation ›')}</button></>}</dd>
        <dt>{t('상태', 'State')}</dt><dd>{stateName(chat)} · {relativeTime(Date.parse(chat.updated))}{inBackground(chat) && <span data-ui="대화 백그라운드 명령"> · {t(`백그라운드 명령 ${chat.tasks}개`, `${chat.tasks} background command${chat.tasks! > 1 ? 's' : ''}`)}</span>}{chat.archived && <span className="muted"> · {t('보관함', 'Archived')}</span>}</dd>
        {chat.pr && <><dt>PR</dt><dd><a className="a" data-ui="대화 PR" href={chat.pr.url} target="_blank" rel="noreferrer">#{chat.pr.number}</a></dd></>}
        <dt>{t('컴퓨터', 'Computer')}</dt><dd>{chat.machine ?? t('이 컴퓨터', 'This computer')}</dd>
        {account && <><dt>{t('계정', 'Account')}</dt><dd data-ui="대화 계정" title={[account.email, account.plan].filter(Boolean).join(' · ') || undefined}>{account.name}</dd></>}
        <dt>{t('시작', 'Started')}</dt><dd>{when(chat.created)} <span className="muted">· {t('마지막', 'last')} {when(chat.updated)}</span></dd>
        {chat.branch && <><dt>{t('작업 폴더', 'Work folder')}</dt><dd className="mono ac-file" title={chat.branch}>{chat.branch}</dd></>}
      </dl>
    </section>
  )
}
const when = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** 「이 대화」의 기본정보 + 모델 · 컨텍스트 (중앙 · 토론의 접힌 칸처럼 한 덩어리로 보일 때) */
export function ChatInfo({ chat }: { chat: Chat }) {
  return <><ChatBasic chat={chat} /><ChatUsage chat={chat} /></>
}

/**
 * 「이 대화」 칸 맨 아래 「모델 · 컨텍스트」 (10/28 20:10 피드백 "컨텍스트 윈도우, 기본정보등이 다 있으면", 11/30 차례: 기본정보부터 중요한 것 순):
 * 컨텍스트 창 막대 · 모델 · 쓴 토큰과 가격 · 일한 시간. 차례가 끝나기 전에도 보인다
 */
export function ChatUsage({ chat }: { chat: Chat }) {
  const models = useModels(chat.agent)
  const results = chat.items.filter((i): i is Extract<ChatItem, { kind: 'result' }> => i.kind === 'result')
  const cost = results.reduce((s, r) => s + (r.cost ?? 0), 0)
  const secs = results.reduce((s, r) => s + (r.seconds ?? 0), 0)
  const tokens = results.reduce((s, r) => s + (r.tokens ? r.tokens.in + r.tokens.out : 0), 0)
  const context = [...results].reverse().find((r) => r.context)?.context
  // 막대는 요약하는 선까지 (11/23: 1M 창 대비 9%로 보이다 갑자기 요약돼서)
  const limit = context ? context.compactAt ?? context.window : 0
  const share = context ? Math.min(1, context.used / limit) : 0
  return (
    <section className="ac-info" data-ui="이 대화 정보">
      <h3>{t('모델 · 컨텍스트', 'Model · context')}</h3>
      <div className="ac-work-row"><span>{t('컨텍스트', 'Context')}</span>
        <span className="muted" title={context?.compactAt ? t(`${tokensName(context.compactAt)}쯤 되면 앞 내용을 요약합니다 (모델 컨텍스트 창 ${tokensName(context.window)})`, `Summarized around ${tokensName(context.compactAt)} (model context window ${tokensName(context.window)})`) : undefined}>{context ? `${tokensName(context.used)} / ${tokensName(limit)} · ${Math.round(share * 100)}%` : t('첫 차례가 끝나면 보입니다', 'Shown after the first turn')}</span></div>
      {context && <div className="ac-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label={t('컨텍스트', 'Context')}><i style={{ width: `${share * 100}%` }} /></div>}
      {context && share >= COMPACT_HINT && isClaude(chat.agent) && <span className="muted ac-hint">{context.compactAt ? t('곧 앞 내용을 자동으로 요약합니다. 나눌 만한 곳이면 /compact로 먼저 요약할 수 있습니다', 'Earlier turns will be summarized soon. At a good break, /compact summarizes them now') : t('컨텍스트가 많이 찼습니다. /compact로 앞 내용을 요약할 수 있습니다', 'The context window is nearly full. /compact summarizes earlier turns')}</span>}
      <dl className="ac-info-list">
        <dt>{t('모델', 'Model')}</dt><dd><AgentChip agent={chat.agent} /> {familyName(chat.model, models)}{isClaude(chat.agent) ? effortsOf(chat.model, models).length > 0 && ` · ${EFFORT_NAME[chat.effort]}` : familyOf(chat.model, models).suffix && ` · ${effortLabel(familyOf(chat.model, models).suffix)}`}</dd>
        <dt>{t('사용 토큰', 'Tokens used')}</dt><dd>{tokens > 0 ? `${tokensName(tokens)} (${t(`차례 ${results.length}번`, `${results.length} turn${results.length > 1 ? 's' : ''}`)})` : t('아직 없음', 'None yet')}{cost > 0 && <span className="muted" title={costName(cost)}> · {t(`API 가격 약 $${cost.toFixed(2)}`, `about $${cost.toFixed(2)} at API prices`)}</span>}</dd>
        {secs > 0 && <><dt>{t('일한 시간', 'Time worked')}</dt><dd>{secondsName(secs)}</dd></>}
      </dl>
    </section>
  )
}

/** 이 대화의 오른쪽 사이드바에 보이는 세부 패널 칸과 지금 보일 칸. 머리줄(ChatSideTabs)과 본문(WorkColumn)이 같은 값을 쓴다:
 *  기억한 칸은 모든 대화가 함께 쓰는 한 키라, 검토를 연 채 검토가 없는 대화(Codex · Gemini · 다른 컴퓨터)로 가면 「이 대화」로 (11/29) */
export function usePaneTab(chat: Chat | undefined, want: PaneTab | null) {
  const reviewers = useReviewers()
  const kinds = useAgentKinds()
  const single = !!chat && (!!chat.debate || chat.rid === CENTRAL_RID)
  // 에이전트 목록을 받는 동안은 검토를 연 채로 둔다(받은 뒤 검토자가 없으면 그때 「이 대화」로)
  const review = !!chat && isClaude(chat.agent) && !chat.machine && (reviewers.length > 0 || (kinds === undefined && want === 'review'))
  const shown = paneTabsFor({ single, review })
  return { single, shown, tab: chat ? paneTabIn(want, shown) : want }
}

/** 중앙 · 토론 대화의 한 칸 이름: 본문이 작업 현황 · 토론 설정이라 그 이름으로 (11/29) */
const singleName = (chat: Chat) => (chat.debate ? t('토론', 'Debate') : t('작업 현황', 'Work status'))

/** 오른쪽 사이드바 머리줄의 보기 단추 (11/23 시안 chat-head-icons 안 B, chat-resolve-circle 2, side-icons-review-changes 안 가, 11/29 머리줄 안 A): 이 대화 · 검토(돋보기 안 체크, 검토자가 있는 Claude 대화) ·
 *  변경사항(둥근 네모 안 ±, 고친 곳이 있으면 초록 점, +n −n은 툴팁) · 터미널. 토론 · 중앙은 세부 패널이 한 칸뿐이라 그 칸(이름은 토론 · 작업 현황)과 터미널만 */
export function ChatSideTabs({ id, col }: { id: string; col: ReturnType<typeof useSideColumn> }) {
  const chat = useChat(id).data
  const { single, shown, tab: at } = usePaneTab(chat, col.tab)
  if (!chat) return null
  const [added, removed] = chat.items.reduce(([a, r], i) => (i.kind === 'edit' ? [a + i.added, r + i.removed] : [a, r]), [0, 0])
  const tab = (key: PaneTab, ui: string, icon: ReactNode, label: string, tip: string): SideTab => ({ key, ui, icon, label, tip, on: at === key, onClick: () => col.show(key) })
  const all: Record<PaneTab, SideTab> = {
    info: single ? tab('info', '이 대화 칸 버튼', Icon.info, singleName(chat), singleName(chat))
      : tab('info', '이 대화 칸 버튼', Icon.info, t('이 대화', 'This conversation'), t('이 대화 (컨텍스트 · 모델 · 사용 중인 파일 · 권한)', 'This conversation (context, model, claimed files, permissions)')),
    review: tab('review', '검토 칸 버튼', Icon.inspect, t('검토', 'Review'), t('검토 (Codex · Gemini가 각자 읽기만 하며 검토 · 지난 검토)', 'Review (Codex, Gemini each review read-only; past reviews)')),
    changes: tab('changes', '변경사항 칸 버튼', <>{Icon.diff}{(added > 0 || removed > 0) && <i className="ac-side-dot" />}</>, t('변경사항', 'Changes'), added || removed ? t(`변경사항 +${added} −${removed}`, `Changes +${added} −${removed}`) : t('변경사항 (아직 없음)', 'Changes (none yet)')),
  }
  return <SideTabs tabs={[...shown.map((k) => all[k]), ...(col.termTab ? [col.termTab] : [])]} />
}
