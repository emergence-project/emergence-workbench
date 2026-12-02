import { useRef, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { agentChatsApi, api, APP_RID, CENTRAL_RID, DEBATE_RID, type Chat, type ChatItem } from './api'
import { relativeTime } from './format'
import { go } from './router'
import { inBackground } from './agentSeen'
import { useChatAccount } from './ClaudeAccountsSettings'
import { chatGroupName, stateName, useProjects } from './AgentChatParts'
import { PlaceMark, placeName } from './PlaceMark'
import { onWindows, revealLabel, t } from './i18n'
import { flash } from './flash'
import { useTerminalAvailable } from './TerminalPane'
import { Icon } from './icons'
import { qk } from './queries'
import { SideTabs, useTakeSection, type PaneTab, type SideTab, type useSideColumn } from './WorkAside'
import { CONTEXT_SECTION, FreshStartButton } from './CentralFresh'
import { compactsOf } from './centralLong'
import { secondsName } from './WorkLog'
import { otherAppName, scopeName } from './AgentProjectPick'
import { AgentChip, effortsOf, familyName, familyOf, isClaude, useModels } from './AgentPick'
import { paneTabIn, paneTabsFor } from './agentPaneTab'
import { useRoom } from './CentralRoom'
import { EFFORT_NAME, effortLabel } from './ChatComposer'
import { costName, useChat } from './AgentChats'
import { SpendBar } from './ConsoleSpend'
import { costOf, tokensName } from './agentTokens'

/** 요약하는 선(없으면 컨텍스트 창)의 이만큼 차면 곧 요약된다고 알린다 */
const COMPACT_HINT = 0.8

/**
 * 「이 대화」 칸 맨 위 「기본정보」 (11/30 시안 chat-screen 1절 안 C: 대화 머리의 둘째 줄을 여기로, 문서 정보 칸과 같은 양식):
 * 담당 영역(12/1 피드백: 에이전트가 고칠 수 있는 곳과 읽기만 하는 곳) · 종류(직접 연 대화 · 기록의 질문 · 지시 · 중앙, 중앙의 하위 대화면 「중앙의 하위 대화 ›」) · 상태 · PR · 컴퓨터 · 계정 · 시작과 마지막 · 작업 폴더
 */
export function ChatBasic({ chat }: { chat: Chat }) {
  const projects = useProjects()
  const topics = useQuery({ queryKey: qk.topics(chat.rid), queryFn: () => api.research(chat.rid).topics(), enabled: chat.scope.kind === 'topic' }).data
  const account = useChatAccount(chat)
  // 바깥 단추(Finder · 터미널)는 이 컴퓨터에서 연 화면 · 이 컴퓨터의 대화만 (터미널 칸과 같은 가림)
  const here = useTerminalAvailable() && !chat.machine
  return (
    <section className="ac-info" data-ui="이 대화 기본정보">
      <h3>{t('기본정보', 'Basic info')}</h3>
      <dl className="ac-info-list">
        <ChatArea chat={chat} projects={projects} topics={topics} />
        <dt>{t('종류', 'Kind')}</dt><dd>{chat.rid === CENTRAL_RID ? t('중앙', 'Central') : chatGroupName(chat)}
          {chat.parent && <> · <button className="a" data-ui="중앙 작업 현황으로" data-tip={t('중앙의 작업 현황에서 다른 맡긴 일과 함께 보기', 'See it with the other handed-off work in Central')} onClick={() => go({ page: 'agent', id: chat.parent })}>{t('중앙의 하위 대화 ›', 'Central sub-conversation ›')}</button></>}</dd>
        <dt>{t('상태', 'State')}</dt><dd>{stateName(chat)} · {relativeTime(Date.parse(chat.updated))}{inBackground(chat) && <span data-ui="대화 백그라운드 명령"> · {t(`백그라운드 명령 ${chat.tasks}개`, `${chat.tasks} background command${chat.tasks! > 1 ? 's' : ''}`)}</span>}{chat.archived && <span className="muted"> · {t('보관함', 'Archived')}</span>}</dd>
        {chat.pr && <><dt>PR</dt><dd className="ac-info-out"><a className="a" data-ui="대화 PR" href={chat.pr.url} target="_blank" rel="noreferrer">#{chat.pr.number}</a>
          <a className="icon-btn sm" data-ui="PR GitHub에서 열기" data-tip={t('GitHub에서 열기', 'Open on GitHub')} aria-label={t(`GitHub에서 열기 — PR #${chat.pr.number}`, `Open PR #${chat.pr.number} on GitHub`)} href={chat.pr.url} target="_blank" rel="noreferrer">{Icon.external}</a></dd></>}
        <dt>{t('컴퓨터', 'Computer')}</dt><dd>{chat.machine ?? t('이 컴퓨터', 'This computer')}</dd>
        {account && <><dt>{t('계정', 'Account')}</dt><dd data-ui="대화 계정" title={[account.email, account.plan].filter(Boolean).join(' · ') || undefined}>{account.name}{account.spend && <span className="muted"> · {t('API 사용량 청구', 'API usage billing')}</span>}</dd></>}
        {account?.spend && <><dt>{t('콘솔 지출', 'Console spend')}</dt><dd><SpendBar s={account.spend} /></dd></>}
        <dt>{t('시작', 'Started')}</dt><dd>{when(chat.created)} <span className="muted">· {t('마지막', 'last')} {when(chat.updated)}</span></dd>
        {chat.branch && <><dt>{t('작업 폴더', 'Work folder')}</dt><dd className="ac-info-out"><span className="mono ac-file" title={chat.branch}>{chat.branch}</span>{here && <>
          <button className="icon-btn sm" data-ui="작업 폴더 Finder에서 보기" data-tip={revealLabel()} aria-label={revealLabel()} onClick={() => outside(() => agentChatsApi.reveal(chat.id))}>{Icon.reveal}</button>
          {onMac && <button className="icon-btn sm" data-ui="터미널에서 이어 하기" data-tip={t('터미널에서 이어 하기', 'Continue in Terminal')} aria-label={t('터미널에서 이어 하기 (claude --resume)', 'Continue in Terminal (claude --resume)')} onClick={() => outside(() => agentChatsApi.terminal(chat.id))}>{Icon.terminal}</button>}</>}</dd></>}
      </dl>
    </section>
  )
}
/**
 * 담당 영역 (12/1 피드백 「정보에도 에이전트가 담당하는 권한을 가진 영역을」): 고칠 수 있는 곳을 레일과 같은 표시와 이름으로, 그 아래에 읽기만 하는 곳.
 * 서버의 판정(agentPolicy.ts changeable · inScope, agentPrompts.ts의 범위 안내)과 같은 말: 이 프로젝트와 함께 고를 프로젝트(also)만 고치고, 주제 · 노트 범위면 그 폴더만, 그 밖은 읽기만.
 * 중앙 · 토론은 참가와 권한 칸이 따로 있어 두지 않는다
 */
function ChatArea({ chat, projects, topics }: { chat: Chat; projects?: { id: string; title: string }[]; topics?: { id: string; title: string }[] }) {
  if (chat.rid === CENTRAL_RID || chat.rid === DEBATE_RID) return null
  const s = chat.scope
  const place = (rid: string) => (
    <span key={rid} className="ac-info-place"><PlaceMark rid={rid} projects={projects} tip={false} />
      {rid === LIBRARY_RID ? placeName(rid) : <button className="a" data-ui="대화 프로젝트" onClick={() => go({ page: 'overview', rid })}>{placeName(rid, projects)}</button>}</span>
  )
  const app = chat.rid === APP_RID
  const where = app ? <span>{s.app ? t(`${otherAppName(s.app)} 저장소`, `${otherAppName(s.app)} repository`) : t('이 앱의 저장소', 'This app\'s repository')}</span>
    : <>{[chat.rid, ...(s.kind === 'project' ? s.also ?? [] : [])].map(place)}{(s.kind === 'topic' || s.kind === 'note') && <span className="muted">{scopeName(s, topics)}</span>}{s.kind === 'all' && <span className="muted">{t('모든 프로젝트 · 지식 라이브러리', 'Every project and the knowledge library')}</span>}</>
  const rest = app ? t('작업 폴더에서만 고칩니다 · 연구 프로젝트는 읽기만', 'Edits only in its work folder · research projects are read-only')
    : chat.rid === LIBRARY_RID ? t('개념노트를 고칩니다 · 연구 프로젝트는 읽기만', 'Edits concept notes · research projects are read-only')
      : s.kind === 'all' ? t('이 프로젝트 밖은 고칠 때마다 묻습니다', 'Asks each time before changing outside this project')
        : s.kind === 'project' ? t('다른 프로젝트와 개념노트는 읽기만', 'Other projects and concept notes are read-only')
          : t('이 범위 밖은 읽기만 (다른 프로젝트 · 개념노트 포함)', 'Read-only outside this scope (other projects and concept notes too)')
  return <><dt>{t('담당 영역', 'Works in')}</dt><dd data-ui="대화 담당 영역"><span className="ac-info-area">{where}</span><span className="muted ac-info-sub">{rest}</span></dd></>
}

/** 터미널에서 이어 하기는 맥만 (osascript로 터미널 앱을 연다) */
const onMac = !onWindows && typeof navigator !== 'undefined' && /Mac/.test(navigator.userAgent)
const outside = (run: () => Promise<unknown>) => { run().catch((e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })) }
const when = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }


/**
 * 「이 대화」 칸 맨 아래 「모델 · 컨텍스트」 (10/28 20:10 피드백 "컨텍스트 윈도우, 기본정보등이 다 있으면", 11/30 차례: 기본정보부터 중요한 것 순):
 * 모델 · 지금(쓴 양 / 요약하는 선) · 요약 n번(마지막 시각) · 무채색 막대, 중앙이면 그 아래 「새로 시작」(11/30 사용자 결정), 그다음 쓴 토큰과 가격 · 일한 시간.
 * 차례가 끝나기 전에도 보인다. 중앙 입력란 위 띠의 「컨텍스트 보기 ›」가 이 절로 내려온다
 */
export function ChatUsage({ chat }: { chat: Chat }) {
  const models = useModels(chat.agent)
  const ref = useRef<HTMLElement>(null)
  useTakeSection(CONTEXT_SECTION, () => ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  const billed = !!useChatAccount(chat)?.spend
  const results = chat.items.filter((i): i is Extract<ChatItem, { kind: 'result' }> => i.kind === 'result')
  const cost = costOf(results)
  const secs = results.reduce((s, r) => s + (r.seconds ?? 0), 0)
  const tokens = results.reduce((s, r) => s + (r.tokens ? r.tokens.in + r.tokens.out : 0), 0)
  const context = [...results].reverse().find((r) => r.context)?.context
  const compacts = compactsOf(chat.items)
  // 막대는 요약하는 선까지 (11/23: 1M 창 대비 9%로 보이다 갑자기 요약돼서)
  const limit = context ? context.compactAt ?? context.window : 0
  const share = context ? Math.min(1, context.used / limit) : 0
  return (
    <section ref={ref} className="ac-info" data-ui="이 대화 정보">
      <h3>{t('모델 · 컨텍스트', 'Model · context')}</h3>
      <dl className="ac-info-list">
        <dt>{t('모델', 'Model')}</dt><dd><AgentChip agent={chat.agent} /> {familyName(chat.model, models)}{isClaude(chat.agent) ? effortsOf(chat.model, models).length > 0 && ` · ${EFFORT_NAME[chat.effort]}` : familyOf(chat.model, models).suffix && ` · ${effortLabel(familyOf(chat.model, models).suffix)}`}</dd>
        <dt>{t('지금', 'Now')}</dt><dd data-ui="컨텍스트" title={context?.compactAt ? t(`${tokensName(context.compactAt)}쯤 되면 앞 내용을 요약합니다 (모델 컨텍스트 창 ${tokensName(context.window)})`, `Summarized around ${tokensName(context.compactAt)} (model context window ${tokensName(context.window)})`) : undefined}>{context ? <>{tokensName(context.used)} / {tokensName(limit)} <span className="muted">· {Math.round(share * 100)}%</span></> : <span className="muted">{t('첫 차례가 끝나면 보입니다', 'Shown after the first turn')}</span>}</dd>
        {(isClaude(chat.agent) || compacts.count > 0) && <><dt>{t('요약', 'Summarized')}</dt><dd data-ui="요약 횟수" title={t('앞 내용을 요약한 횟수 (자동 · /compact)', 'Times earlier turns were summarized (auto or /compact)')}>{compacts.last ? <>{t(`${compacts.count}번`, `${compacts.count} time${compacts.count > 1 ? 's' : ''}`)} <span className="muted">· {t('마지막', 'last')} {when(compacts.last)}</span></> : <span className="muted">{t('아직 없음', 'Not yet')}</span>}</dd></>}
      </dl>
      {context && <div className="ac-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label={t('컨텍스트', 'Context')}><i style={{ width: `${share * 100}%` }} /></div>}
      {context && share >= COMPACT_HINT && isClaude(chat.agent) && <span className="muted ac-hint">{context.compactAt ? t('곧 앞 내용을 자동으로 요약합니다. 나눌 만한 곳이면 /compact로 먼저 요약할 수 있습니다', 'Earlier turns will be summarized soon. At a good break, /compact summarizes them now') : t('컨텍스트가 많이 찼습니다. /compact로 앞 내용을 요약할 수 있습니다', 'The context window is nearly full. /compact summarizes earlier turns')}</span>}
      {chat.rid === CENTRAL_RID && !chat.machine && !chat.archived && <div className="ac-fresh-row"><FreshStartButton chat={chat} /></div>}
      <dl className="ac-info-list">
        <dt>{t('사용 토큰', 'Tokens used')}</dt><dd>{tokens > 0 ? `${tokensName(tokens)} (${t(`차례 ${results.length}번`, `${results.length} turn${results.length > 1 ? 's' : ''}`)})` : t('아직 없음', 'None yet')}{cost > 0 && <span className="muted" data-ui="대화 비용" title={costName(cost, billed)}> · {billed ? t(`API로 청구됨 · 약 $${cost.toFixed(2)}`, `billed to the API · about $${cost.toFixed(2)}`) : t(`API 가격 약 $${cost.toFixed(2)}`, `about $${cost.toFixed(2)} at API prices`)}</span>}</dd>
        {secs > 0 && <><dt>{t('일한 시간', 'Time worked')}</dt><dd>{secondsName(secs)}</dd></>}
      </dl>
    </section>
  )
}

/** 이 대화의 오른쪽 사이드바 칸과 지금 보일 칸. 머리줄(ChatSideTabs)과 본문(WorkColumn)이 같은 값을 쓴다:
 *  기억한 칸은 모든 대화가 함께 쓰는 한 키라, 이 대화에 없거나 흐린 칸(토론 대화의 변경사항 등)이면 「이 대화」로 */
export function usePaneTab(chat: Chat | undefined, want: PaneTab | null) {
  // 단체방 · 토론이 꺼져 있으면(12/2 새 설치) 서버가 중앙 상태에 방을 보내지 않는다: 토론 기록 칸도 없다
  const room = !!useRoom()
  const tabs = paneTabsFor({ central: chat?.rid === CENTRAL_RID, debate: !!chat?.debate, room })
  return { tabs, tab: chat ? paneTabIn(want, tabs) : want }
}

/** 오른쪽 사이드바 머리줄의 보기 단추 (11/30 사용자 결정, 시안 chat-screen 3절 안 C 「구조 통일」): 모든 대화가 같은 셋
 *  이 대화(ⓘ) · 작업 현황(클립보드) · 변경사항(둥근 네모 안 ±, 고친 곳이 있으면 초록 점, +n −n은 툴팁), 넷째부터 ⋯(중앙의 토론 기록 · 터미널).
 *  칸 안의 내용만 대화 종류(보통 · 중앙 · 토론)에 맞게 채운다. 검토(Codex · Gemini)는 변경사항 칸 안 */
export function ChatSideTabs({ id, col }: { id: string; col: ReturnType<typeof useSideColumn> }) {
  const chat = useChat(id).data
  const { tabs, tab: at } = usePaneTab(chat, col.tab)
  if (!chat) return null
  const [added, removed] = chat.items.reduce(([a, r], i) => (i.kind === 'edit' ? [a + i.added, r + i.removed] : [a, r]), [0, 0])
  const central = chat.rid === CENTRAL_RID
  const tab = (key: PaneTab, ui: string, icon: ReactNode, label: string, tip: string): SideTab => ({ key, ui, icon, label, tip, on: at === key, disabled: tabs.off.includes(key), onClick: () => col.show(key) })
  const all: Record<PaneTab, SideTab> = {
    info: tab('info', '이 대화 칸 버튼', Icon.info, t('이 대화', 'This conversation'), t('이 대화 (기본정보 · 참가와 권한 · 사용 중인 파일 · 모델 · 컨텍스트)', 'This conversation (basics, members and permissions, claimed files, model, context)')),
    work: tab('work', '작업 현황 칸 버튼', Icon.task, t('작업 현황', 'Work status'), central ? t('작업 현황 (맡긴 하위 대화 · 피드백의 단계)', 'Work status (stages of handed-off conversations and feedback)')
      : chat.debate ? t('작업 현황 (토론의 답과 판정)', 'Work status (debate answers and verdicts)') : t('작업 현황 (계획 · 할 일 단계 · 뒤에서 도는 명령)', 'Work status (plan, to-do steps, background commands)')),
    changes: tab('changes', '변경사항 칸 버튼', <>{Icon.diff}{(added > 0 || removed > 0) && <i className="ac-side-dot" />}</>, t('변경사항', 'Changes'),
      chat.debate ? t('변경사항 (토론은 고치지 않습니다)', 'Changes (a debate edits nothing)') : central ? t('변경사항 (하위 대화가 바꾼 것)', 'Changes (what sub-conversations changed)')
        : added || removed ? t(`변경사항 +${added} −${removed} · 검토`, `Changes +${added} −${removed} · review`) : t('변경사항 (아직 없음) · 검토', 'Changes (none yet) · review')),
    log: tab('log', '토론 기록 칸 버튼', Icon.history, t('토론 기록', 'Debate log'), t('토론 기록', 'Debate log')),
  }
  return <SideTabs tabs={tabs.main.map((k) => all[k])} more={[...tabs.more.map((k) => all[k]), ...(col.termTab ? [col.termTab] : [])]} />
}
