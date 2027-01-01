import { useRef, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { costOf, LIBRARY_RID } from '@rw/core'
import { agentChatsApi, api, APP_RID, CENTRAL_RID, DEBATE_RID, type Chat, type ChatItem } from './api'
import { relativeTime } from './format'
import { go } from './router'
import { inBackground, inCloud } from './agentSeen'
import { cloudLine, cloudName } from './cloudName'
import { useChatAccount } from './ClaudeAccountsSettings'
import { chatKindName, ChatOpenedFrom } from './ChatOrigin'
import { hasRecords, useChatRecords } from './ChatRecords'
import { hasLinks } from './RelatedLinks'
import { costName, stateName, useChat, useProjects } from './AgentChatParts'
import { PlaceMark, placeName } from './PlaceMark'
import { onWindows, revealLabel, t } from './i18n'
import { chatHash, copyChatLink } from './copyChatLink'
import { flash } from './flash'
import { useTerminalAvailable } from './TerminalPane'
import { Icon } from './icons'
import { qk } from './queries'
import { PANE_NAME, useTakeSection, type PaneTab, type useSideColumn } from './WorkAside'
import { ChatRail } from './chatRail'
import type { RailItem } from './railButtons'
import { toggleRight } from './rightSide'
import { CONTEXT_SECTION } from './CentralFresh'
import { useCentralId } from './CentralChat'
import { turnCount, useBoard } from './WorkBoard'
import { ChatContext } from './AgentChatContext'
import { ChatCi } from './AgentChatCi'
import { secondsName } from './WorkLog'
import { otherAppName, scopeName } from './AgentProjectPick'
import { AgentChip, effortsOf, familyName, familyOf, useModels } from './AgentPick'
import { envName, guideRoute } from './agentGuideNames'
import { isClaude } from './agentKind'
import { isExtTab, paneTabIn, paneTabsFor } from './agentPaneTab'
import { useCanReview } from './AgentReview'
import { useRoom } from './CentralRoom'
import { EFFORT_NAME, effortLabel } from './ModelPick'
import { SpendBar } from './ConsoleSpend'
import { tokensName } from './agentTokens'
import { SpecLink } from './specLink'
import { IconButton, TextButton } from './parts/Button'

/**
 * 「이 대화」 칸 맨 위 「기본정보」 (11/30 시안 chat-screen 1절 안 C: 대화 머리의 둘째 줄을 여기로, 문서 정보 칸과 같은 양식):
 * 담당 영역(12/1 피드백: 에이전트가 고칠 수 있는 곳과 읽기만 하는 곳) · 종류 · 연 곳(12/28, ChatOrigin.tsx) · 상태 · PR · CI(12/23, AgentChatCi.tsx) · 컴퓨터 · 계정 · 시작과 마지막 · 작업 폴더 · 링크(12/28, copyChatLink.ts)
 */
export function ChatBasic({ chat }: { chat: Chat }) {
  const projects = useProjects()
  const topics = useQuery({ queryKey: qk.topics(chat.rid), queryFn: () => api.research(chat.rid).topics(), enabled: chat.scope.kind === 'topic' }).data
  const own = useChatAccount(chat), cloud = cloudLine(chat) !== null ? chat.cloud : undefined, account = cloud ? undefined : own
  const env = chat.rid === CENTRAL_RID ? 'central' : chat.rid === APP_RID ? 'app' : 'project'
  // 바깥 단추(Finder · 터미널)는 이 컴퓨터에서 연 화면 · 이 컴퓨터의 대화만 (터미널 칸과 같은 가림)
  const here = useTerminalAvailable() && !chat.machine
  return (
    <section className="ac-info" data-ui="이 대화 기본정보">
      <h3>{t('기본정보', 'Basic info')}</h3>
      <dl className="ac-info-list">
        <ChatArea chat={chat} projects={projects} topics={topics} />
        <dt>{t('종류', 'Kind')}</dt><dd data-ui="대화 종류">{chatKindName(chat)}</dd>
        <ChatOpenedFrom chat={chat} />
        <dt>{t('상태', 'State')}</dt><dd>{cloud ? cloud.state === 'tidy' ? t('클라우드로 올리려고 정리하는 중', 'Getting ready to move to the cloud') : cloud.state === 'enter' ? t('터미널에서 Enter를 기다리는 중', 'Waiting for Enter in the terminal') : inCloud(chat) ? t('클라우드에서 일하는 중', 'Working in the cloud') : t('결과 확인 전', 'Result not checked yet') : stateName(chat)} · {relativeTime(Date.parse(chat.updated))}{inBackground(chat) && <span data-ui="대화 백그라운드 명령"> · {t(`백그라운드 명령 ${chat.tasks}개`, `${chat.tasks} background command${chat.tasks! > 1 ? 's' : ''}`)}</span>}{chat.archived && <span className="muted"> · {t('보관함', 'Archived')}</span>}{chat.handedTo && <> · <TextButton data-ui="넘겨받은 대화로" onClick={() => go({ page: 'agent', id: chat.handedTo })}>{t('이어서 하는 대화 ›', 'Conversation that continues ›')}</TextButton></>}</dd>
        {chat.spec && <><dt>{t('맡은 명세', 'Spec')}</dt><dd><SpecLink path={chat.spec} sm={false} /></dd></>}
        {chat.pr && <><dt>PR</dt><dd className="ac-info-out"><TextButton data-ui="대화 PR" href={chat.pr.url} target="_blank" rel="noreferrer">#{chat.pr.number}</TextButton>
          <IconButton sm muted data-ui="PR GitHub에서 열기" data-tip={t('GitHub에서 열기', 'Open on GitHub')} aria-label={t(`GitHub에서 열기 — PR #${chat.pr.number}`, `Open PR #${chat.pr.number} on GitHub`)} href={chat.pr.url} target="_blank" rel="noreferrer">{Icon.external}</IconButton></dd></>}
        {chat.checks && <ChatCi checks={chat.checks} />}
        {chat.rid !== DEBATE_RID && <><dt>{t('받는 지침', 'Guidance')}</dt><dd><TextButton data-ui="대화가 받는 지침" data-tip={t('이 대화가 받는 규칙 · 스킬 · 훅', 'Rules, skills and hooks this conversation receives')} onClick={() => go(guideRoute({ kind: 'env', id: env }))}>{envName(env)} ›</TextButton></dd></>}
        <dt>{t('컴퓨터', 'Computer')}</dt><dd data-ui="대화 컴퓨터">{cloud ? cloudName(cloud.kind) : chat.machine ?? t('이 컴퓨터', 'This computer')}</dd>
        {cloud && <><dt>{t('격리', 'Isolation')}</dt><dd>{t('클라우드의 별도 컴퓨터', 'A separate computer in the cloud')}</dd></>}
        {!cloud && chat.isolated !== undefined && <><dt>{t('격리', 'Isolation')}</dt><dd data-ui="대화 격리" data-tip={chat.isolated ? t('명령은 이 환경의 폴더 안에서 묻지 않고 돕니다. 밖은 막습니다', 'Commands run in the folders of this environment without asking. Anything outside is blocked') : t('이 대화의 명령은 격리되지 않아 권한에 따라 묻습니다', 'Commands of this conversation are not isolated and ask as its permissions say')}>{chat.isolated ? t('격리됨', 'Isolated') : t('격리 없음', 'Not isolated')}{!chat.isolated && chat.unboxed && <span className="muted" data-ui="격리하지 못한 이유"> · {unboxedText(chat.unboxed)}</span>}</dd></>}
        {account && <><dt>{t('계정', 'Account')}</dt><dd data-ui="대화 계정" title={[account.email, account.plan].filter(Boolean).join(' · ') || undefined}>{account.name}{account.spend && <span className="muted"> · {t('API 사용량 청구', 'API usage billing')}</span>}</dd></>}
        {account?.spend && <><dt>{t('콘솔 지출', 'Console spend')}</dt><dd><SpendBar s={account.spend} /></dd></>}
        <dt>{t('시작', 'Started')}</dt><dd>{when(chat.created)} <span className="muted">· {t('마지막', 'last')} {when(chat.updated)}</span></dd>
        {chat.branch && <><dt>{t('작업 폴더', 'Work folder')}</dt><dd className="ac-info-out"><span className="mono ac-file" title={chat.branch}>{chat.branch}</span>{here && <>
          <IconButton sm muted data-ui="작업 폴더 Finder에서 보기" data-tip={revealLabel()} aria-label={revealLabel()} onClick={() => outside(() => agentChatsApi.reveal(chat.id))}>{Icon.reveal}</IconButton>
          {onMac && <IconButton sm muted data-ui="터미널에서 이어 하기" data-tip={t('터미널에서 이어 하기', 'Continue in Terminal')} aria-label={t('터미널에서 이어 하기 (claude --resume)', 'Continue in Terminal (claude --resume)')} onClick={() => outside(() => agentChatsApi.terminal(chat.id))}>{Icon.terminal}</IconButton>}</>}</dd></>}
        <dt>{t('링크', 'Link')}</dt><dd className="ac-info-out"><span className="mono ac-file" title={chatHash(chat.id)}>{chatHash(chat.id)}</span>
          <IconButton sm muted data-ui="대화 링크 복사" data-tip={t('링크 복사', 'Copy link')} aria-label={t('링크 복사', 'Copy link')} onClick={() => void copyChatLink(chat)}>{Icon.copy}</IconButton></dd>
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
      {rid === LIBRARY_RID ? placeName(rid) : <TextButton data-ui="대화 프로젝트" onClick={() => go({ page: 'overview', rid })}>{placeName(rid, projects)}</TextButton>}</span>
  )
  const app = chat.rid === APP_RID
  const where = app ? <span>{s.app ? t(`${otherAppName(s.app)} 저장소`, `${otherAppName(s.app)} repository`) : t('이 앱의 저장소', 'This app\'s repository')}</span>
    : <>{[chat.rid, ...(s.kind === 'project' ? s.also ?? [] : [])].map(place)}{(s.kind === 'topic' || s.kind === 'note') && <span className="muted">{scopeName(s, topics)}</span>}{s.kind === 'all' && <span className="muted">{t('모든 프로젝트 · 지식 라이브러리', 'Every project and the knowledge library')}</span>}</>
  const rest = app ? t('작업 폴더에서만 고칩니다 · 연구 프로젝트는 읽기만', 'Edits only in its work folder · research projects are read-only')
    : chat.rid === LIBRARY_RID ? t('개념노트를 고칩니다 · 연구 프로젝트는 읽기만', 'Edits concept notes · research projects are read-only')
      : s.kind === 'all' ? t('이 프로젝트 밖은 고칠 때마다 묻습니다', 'Asks each time before changing outside this project')
        : s.kind === 'project' ? t('다른 프로젝트와 개념노트는 읽기만', 'Other projects and concept notes are read-only')
          : t('노트는 이 범위만, 코드는 이 프로젝트 안에서 · 다른 프로젝트와 개념노트는 읽기만', 'Notes only in this scope, code inside this project · other projects and concept notes are read-only')
  return <><dt>{t('담당 영역', 'Works in')}</dt><dd data-ui="대화 담당 영역"><span className="ac-info-area">{where}</span><span className="muted ac-info-sub">{rest}</span></dd></>
}

/** 터미널에서 이어 하기는 맥만 (osascript로 터미널 앱을 연다) */
const onMac = !onWindows && typeof navigator !== 'undefined' && /Mac/.test(navigator.userAgent)
const outside = (run: () => Promise<unknown>) => { run().catch((e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })) }
/** Codex 대화를 격리하지 못한 이유 (서버 codexBox.ts) */
const unboxedText = (why: NonNullable<Chat['unboxed']>): string => ({
  version: t('시험하지 않은 Codex 버전', 'This Codex version was not tested'),
  config: t('작업 폴더에 Codex 설정(.codex)이 있음', 'The work folder has Codex settings (.codex)'),
  login: t('git 설정에 원격 저장소의 로그인이 적혀 있음', 'The git settings hold a sign-in for a remote repository'),
  mcp: t('Codex 설정의 다른 MCP 서버를 끌 수 없음', 'Other MCP servers in the Codex settings could not be turned off'),
  check: t('막히는 것을 확인하지 못함', 'The blocking could not be confirmed'),
})[why]
const when = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }


/**
 * 「이 대화」 칸 맨 아래 「모델 · 컨텍스트」 (10/28 20:10 피드백 "컨텍스트 윈도우, 기본정보등이 다 있으면", 11/30 차례: 기본정보부터 중요한 것 순):
 * 모델, 컨텍스트(12/2 사용자 결정 「Claude Code의 컨텍스트 절처럼」, AgentChatContext.tsx: 쓴 양 / 압축 창 · 항목별 막대 · 지금 압축 · 중앙이면 「새로 시작」 · 압축 n번 · 자동 압축 기준 · 항목별 목록),
 * 그다음 쓴 토큰과 가격 · 일한 시간.
 * 차례가 끝나기 전에도 보인다. 중앙 입력란 위 띠의 「컨텍스트 보기 ›」가 이 절로 내려온다
 */
export function ChatUsage({ chat }: { chat: Chat }) {
  const models = useModels(chat.agent, !!chat.local)
  const ref = useRef<HTMLElement>(null)
  useTakeSection(CONTEXT_SECTION, () => ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  const billed = !!useChatAccount(chat)?.spend
  const results = chat.items.filter((i): i is Extract<ChatItem, { kind: 'result' }> => i.kind === 'result')
  // 오래된 줄이 잘린 대화(trimmed)는 남은 첫 차례 앞의 누적값부터 (서버 mcpCentralRead.ts와 같은 셈)
  const [first] = results
  const before = chat.trimmed && first?.cost !== undefined && first.spent !== undefined ? Math.max(0, first.cost - first.spent) : 0
  const cost = before + costOf(results)
  const secs = results.reduce((s, r) => s + (r.seconds ?? 0), 0)
  const tokens = results.reduce((s, r) => s + (r.tokens ? r.tokens.in + r.tokens.out : 0), 0)
  return (
    <section ref={ref} className="ac-info" data-ui="이 대화 정보">
      <h3>{t('모델 · 컨텍스트', 'Model · context')}</h3>
      <dl className="ac-info-list">
        <dt>{t('모델', 'Model')}</dt><dd><AgentChip agent={chat.agent} /> {familyName(chat.model, models)}{isClaude(chat.agent) ? effortsOf(chat.model, models).length > 0 && ` · ${EFFORT_NAME[chat.effort]}` : familyOf(chat.model, models).suffix && ` · ${effortLabel(familyOf(chat.model, models).suffix)}`}</dd>
      </dl>
      <ChatContext chat={chat} />
      <dl className="ac-info-list ctx-after">
        <dt>{t('사용 토큰', 'Tokens used')}</dt><dd>{tokens > 0 ? `${tokensName(tokens)} (${t(`차례 ${results.length}번`, `${results.length} turn${results.length > 1 ? 's' : ''}`)})` : t('아직 없음', 'None yet')}{cost > 0 && <span className="muted" data-ui="대화 비용" title={costName(cost, billed)}> · {billed ? t(`API로 청구됨 · 약 $${cost.toFixed(2)}`, `billed to the API · about $${cost.toFixed(2)}`) : t(`API 가격 약 $${cost.toFixed(2)}`, `about $${cost.toFixed(2)} at API prices`)}</span>}</dd>
        {secs > 0 && <><dt>{t('일한 시간', 'Time worked')}</dt><dd>{secondsName(secs)}</dd></>}
      </dl>
    </section>
  )
}

/** 이 대화의 오른쪽 사이드바 칸과 지금 보일 칸. 레일(ChatViewRail)과 본문(WorkColumn)이 같은 값을 쓴다:
 *  기억한 칸은 모든 대화가 함께 쓰는 한 키라, 이 대화에 없는 칸(토론 대화의 변경사항 등)이면 「이 대화」로 */
export function usePaneTab(chat: Chat | undefined, want: PaneTab | null) {
  // 단체방 · 토론이 꺼져 있으면(12/2 새 설치) 서버가 중앙 상태에 방을 보내지 않는다: 토론 · 토론 기록 칸도 없다
  const room = !!useRoom()
  const review = useCanReview(chat)
  const tabs = paneTabsFor({ central: chat?.rid === CENTRAL_RID, debate: !!chat?.debate, room, review, links: hasLinks(chat?.rid), records: hasRecords(chat?.rid) })
  return { tabs, tab: chat ? paneTabIn(want, tabs) : want }
}

/** 작업 현황 패널의 「내 차례」 수 (2027-01-01 피드백). 패널(AgentSidePanes.tsx WorkTab)과 같은 대화를 센다: 중앙의 패널은 늘 지금 중앙의 것이고, 토론에는 내 차례가 없다 */
function useWorkTurns(chat: Chat | undefined): number {
  const centralId = useCentralId(), id = chat?.rid === CENTRAL_RID ? centralId : chat?.debate ? undefined : chat?.id
  const shown = useChat(id ?? '', !!id).data, { rows } = useBoard(id)
  return id && shown ? turnCount(shown, rows) : 0
}

type PaneItem = Omit<RailItem, 'key' | 'on' | 'onClick'>
/** 칸마다의 이름 · 기호 · 설명 · 내 차례 수. 오른쪽 레일(ChatViewRail)과 대화의 도구(ChatTools.tsx)가 같은 것을 쓴다 */
export function usePaneItems(chat: Chat | undefined): { tabs: PaneTab[]; items: Record<PaneTab, PaneItem> } {
  const { tabs } = usePaneTab(chat, null)
  const [added, removed] = (chat?.items ?? []).reduce(([a, r], i) => (i.kind === 'edit' ? [a + i.added, r + i.removed] : [a, r]), [0, 0])
  const central = chat?.rid === CENTRAL_RID
  const turns = useChatRecords(chat)?.turns ?? 0, workTurns = useWorkTurns(chat)
  const item = (key: PaneTab, ui: string | undefined, icon: ReactNode, tip: string): PaneItem => ({ ui, icon, label: PANE_NAME[key], tip })
  return { tabs, items: {
    agent: item('agent', undefined, Icon.spark, t('에이전트 대화 (중앙 · 최근 대화)', 'Agent chat (Central, recent conversations)')),
    info: item('info', '이 대화 칸 버튼', Icon.info, central || chat?.debate ? t('이 대화 (기본정보 · 모델 · 컨텍스트)', 'This conversation (basics, model, context)')
      : t('이 대화 (기본정보 · 권한 · 사용 중인 파일 · 모델 · 컨텍스트)', 'This conversation (basics, permissions, claimed files, model, context)')),
    links: item('links', '링크 칸 버튼', Icon.link, chat?.rid === APP_RID ? t('링크 (관련 피드백 · PR)', 'Links (related feedback, pull requests)') : t('링크 (맡은 작업 · 고친 노트 · 건넨 작업물)', 'Links (tasks, changed notes, outputs)')),
    records: { ...item('records', '기록 칸 버튼', Icon.comment, t('기록 (이 대화가 남긴 기록 · 맡은 기록)', 'Records (written or handled by this conversation)')), count: turns, countLabel: t(`내 차례 ${turns}`, `Your turn: ${turns}`) },
    work: { ...item('work', '작업 현황 칸 버튼', Icon.task, central ? t('작업 현황 (맡긴 하위 대화 · 피드백의 단계)', 'Work status (stages of handed-off conversations and feedback)')
      : chat?.debate ? t('작업 현황 (토론의 답과 판정)', 'Work status (debate answers and verdicts)') : t('작업 현황 (계획 · 할 일 단계 · 뒤에서 도는 명령)', 'Work status (plan, to-do steps, background commands)')),
      count: workTurns, countLabel: t(`내 차례 ${workTurns}`, `Your turn: ${workTurns}`) },
    changes: item('changes', '변경사항 칸 버튼', <>{Icon.diff}{(added > 0 || removed > 0) && <i className="ac-side-dot" />}</>,
      central ? t('변경사항 (하위 대화가 바꾼 것)', 'Changes (what sub-conversations changed)')
        : added || removed ? t(`변경사항 +${added} −${removed}`, `Changes +${added} −${removed}`) : t('변경사항 (아직 없음)', 'Changes (none yet)')),
    review: item('review', '검토 칸 버튼', Icon.inspect, t('검토 (다른 에이전트가 읽기만 하며 검토 · 지난 검토)', 'Review (other agents review read-only; past reviews)')),
    debate: item('debate', '토론 칸 버튼', Icon.debate, t('토론 (참가자 · 사회자 · 묻는 차례)', 'Debate (participants, moderator, turns)')),
    log: item('log', '단체방 칸 버튼', Icon.debate, t('단체방 · 토론 (참가와 권한 · 방 규칙 · 토론 기록)', 'Group room and debate (members and permissions, room rules, debate log)')),
  } }
}

/** 오른쪽 레일의 단추 (12/27 사용자 승인 시안 chat-rail-v2. 그 전에는 사이드바 머리줄): 모든 대화가 같다
 *  구분선 위는 다른 화면과 같은 에이전트와 이 대화(ⓘ, 정보 자리), 아래는 링크 · 기록(12/28, 노트의 레일과 같은 기호. 기록의 주황 수는 이 대화의 기록 가운데 내 차례) · 작업 현황(클립보드, 주황 수는 패널의 「내 차례」) · 변경사항(둥근 네모 안 ±, 고친 곳이 있으면 초록 점, +n −n은 툴팁. 토론에는 없다) · 검토(돋보기 안 체크, 2027-01-01에 변경사항에서 나눔. 중앙과 토론, 검토자가 없는 대화에는 없다) · 터미널, 그 아래 구분선 밑은 확장 「단체방 · 토론」(토론 대화의 토론, 중앙의 단체방 · 토론. 12/29 · 12/31 사용자 결정).
 *  켜진 단추를 다시 누르면 사이드바가 닫힌다. 칸 안의 내용만 대화 종류(보통 · 중앙 · 토론)에 맞게 채운다.
 *  대화를 받는 동안에도 단추는 그대로 두어 대화를 옮길 때 깜박이지 않는다 */
export function ChatViewRail({ chat, col }: { chat: Chat | undefined; col: ReturnType<typeof useSideColumn> }) {
  const { tab: at } = usePaneTab(chat, col.tab), { tabs, items } = usePaneItems(chat)
  const tab = (key: PaneTab): RailItem => {
    const on = col.work && at === key
    return { ...items[key], key, on, onClick: on ? toggleRight : () => col.show(key) }
  }
  return <ChatRail common={[tab('agent'), tab('info')]} own={[...tabs.filter((k) => k !== 'info' && !isExtTab(k)).map(tab), ...(col.termTab ? [col.termTab] : [])]}
    exts={tabs.filter(isExtTab).map(tab)} />
}
