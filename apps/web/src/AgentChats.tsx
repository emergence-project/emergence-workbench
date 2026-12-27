import { useOpenMain } from './projectMain'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { autoCustom, LIBRARY_RID } from '@rw/core'
import { agentChatsApi, APP_RID, CENTRAL_RID, type Attach, type Chat, type ChatMessageBody, type ChatRow, type ChatScope } from './api'
import { askConfirm } from './askText'
import { t } from './i18n'
import { Icon } from './icons'
import { AppLinkProvider, MemoText } from './memo'
import { qk } from './queries'
import { go } from './router'
import { StatusDot } from './parts/StatusDot'
import { store, str, strings } from './store'
import { PANE_NAME, showChangesNext, SideName, useSideColumn, WorkAside, type PaneTab } from './WorkAside'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { useUpdateHolding } from './AppUpdate'
import { openRight, toggleRight } from './rightSide'
import { useTerminalAvailable } from './TerminalPane'
import { ChatBasic, ChatUsage, ChatViewRail, usePaneTab } from './AgentChatInfo'
import { KidChanges, WorkSheetButton, WorkTab } from './AgentSidePanes'
import { chatLog, isAgentStep, ProcLine, type Step } from './WorkLog'
import { ChatWorking } from './ChatWorking'
import { chatFold } from './talkFold'
import { OlderToggle, PastHead } from './OlderToggle'
import { useChatPlace } from './chatPlace'
import { usePastItems } from './usePastItems'
import { todosNow, useMarkSeen } from './agentSeen'
import { Overwritten } from './AgentOverwritten'
import { Changes } from './AgentChanges'
import { openRecordComposer } from './RecordContext'
import { useRecords } from './projectQueries'
import { agentPanelKey, NEW_CHAT_PICK, usePanelOpen, usePanelShows } from './agentPanelOpen'
import { ForeignBar } from './AgentForeign'
import { PermTable } from './AgentPermTable'
import { AppFixHint, ProjectPick, RecentChats, rememberOtherApps } from './AgentProjectPick'
import { ChatPlaceChip, useChatHere } from './ChatHere'
import { CloudCard } from './CloudChat'
import { cloudLine, cloudName } from './cloudName'
import { queuedHint } from './queuedHint'
import { accountRoleOf, chatIsolated, useAgentPrefs, useChatSettings, useNewChatAccount } from './AgentPick'
import { isClaude } from './agentKind'
import { isReviewCommand, ReviewPane, useReviewers } from './AgentReview'
import { CENTRAL_PAGE, CentralLine, CentralStart, ChatListError } from './CentralChat'
import { hostWhoAt, RoomManage, RoomStrip, useComposerRoom, VerdictLog } from './CentralRoom'
import { DebatePanel, DebateStrip, debateComposer } from './Debate'
import { APP_HINT, ChatQuoteMenu, Composer, CUSTOM_NAME, sideQuestion, TRUST_NAME, type Fill, type Settings } from './ChatComposer'
import { useKeepClaim } from './ChatQuote'
import { settingsOf, trustOf } from './chatTrust'
export { isLive, stateName, waitLine, USER_WAIT, ChatStateMark, Delta, costName, useChatList, chatTitles, useChat, useProjects, projectName, chatGroupName, rank, ChatLine, useBulkChats, notifyOn, setNotifyOn, notifyPermission, inDesktopWindow, askNotify, notifyWhy, useAgentNotify, AgentRailCount } from './AgentChatParts'
import { isLive, useChatList, useChat, useProjects, rank, ChatLine, askNotify, useBulkChats } from './AgentChatParts'
import { TodoBar, ItemView, ChatHead, QueuedBar } from './AgentChatItems'
import { AnswerView } from './AgentAnswer'
import { StoppedView } from './AgentStopped'
import { TurnEdits } from './AgentTurnEdits'
import { appFilesRid } from './appFiles'
import { RepoPathContext } from './repoPaths'
import { ChatViewContext } from './PictureChat'
import { BesideContext } from './chatOpen'
import { ChatOpenHost } from './ChatOpenHost'
import { LongBand, OldCentralBar } from './CentralFresh'
import { AskDock } from './AgentAskDock'
import { HandedCard } from './TaskHandOver'
import { PlaceMark } from './PlaceMark'
import { EmptyBox } from './parts/Empty'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { useNarrow } from './phoneLayout'

/**
 * 에이전트 대화 (10/21 "프로젝트 관리 먼저", 같은 날 "에이전트 창 구조 다시" · "코덱스와 Claude 앱 더 참고"):
 * 앱이 맥의 Claude Code를 띄워 프로젝트 하나 · 일 하나의 대화를 돌린다(서버 agentChats.ts).
 * - 레일 "에이전트" 화면(AgentPage · AgentSide): 모든 프로젝트의 대화 목록 · 대화 · 오른쪽 세부 패널(바뀐 곳 · 작업)
 * - 오른쪽 사이드바의 에이전트 탭(AgentPanel, 10/22 안 A): 지금 프로젝트의 대화. 지금 보는 노트가 저절로 붙는다
 * - 입력란(Composer, ChatComposer.tsx): / 명령 · @ 붙이기 · 그림, 아래 줄 ＋ · 맡기는 정도 ▾ · 모델 · 생각 ▾ · 보내기(도는 중에는 멈추기)
 * - 대화: 에이전트 글은 본문처럼, 생각 · 도구는 오른쪽 세부 패널의 작업 로그로 빼고 그 자리에 「과정 n」 한 줄, 계획 · 허락은 번호 붙은 세 답(1 · 2 · 3)
 * - 입력란 바로 위: 할 일 한 줄, 도는 동안 보낸 말("다음에 보냄")
 * 범위 밖 고치기와 파일 바로 쓰기는 서버가 막고, 명령은 허락 카드로 묻는다(사용자 차례 = 주황).
 */

export { effortsOf, fitEffort, modelName } from './AgentPick'
import { docAttach, type AutoDoc } from './ChatChips'
export { AGENT_OPEN, sendToAgent } from './ChatChips'
export { CENTRAL_PAGE } from './CentralChat'

/** 대화 하나: 머리, 주고받은 줄, 입력란 위의 할 일 · 다음에 보냄, 입력란 (auto = 지금 보는 노트) */
export function ChatView({ id, auto, head = true, fold, pane, onPane, onChanges, tools, onBack, onDeleted, onSaved, fillIn, onSent, at, shown }: {
  id: string
  auto?: Attach
  head?: boolean
  /** 화면에 보이는가 (없으면 보인다): 뒤에 있는 탭의 대화는 false */
  shown?: boolean
  /** 피드백 화면(자동 처리를 켠 항목, 12/25): 마지막 두 글과 내 마지막 말부터의 답만 보이고 나머지는 「이전 n개 ›」로 접는다(chatFold). 답할 카드 · 입력란은 접지 않는다 */
  fold?: boolean
  /** 그림 + 대화(PictureChat): 바깥에서 붙일 것(모은 댓글) · 보낸 뒤 · 처음 맞출 줄(data-pic 값) */
  fillIn?: Fill
  onSent?(): void
  at?: string
  pane?: boolean
  onPane?(): void
  /** 사이드바를 열고 변경사항 칸으로 (대화 줄의 고친 곳에서) */
  onChanges?(): void
  /** 머리 오른쪽 아이콘 단추 (좁은 폭의 작업 현황 시트, 사이드바 패널의 넓게 보기) */
  tools?: ReactNode
  onBack?(): void
  onDeleted(): void
  onSaved(m: string): void
}) {
  const client = useQueryClient()
  const { data: chat, error } = useChat(id)
  useOpenMain(chat) // 열어 보지 않은 주 대화: 처음 열 때 기본 점검을 시작한다
  const keepClaim = useKeepClaim(chat)
  const [fail, setFail] = useState<string | null>(null)
  const [fill, setFill] = useState<Fill>()
  const listRef = useRef<HTMLOListElement>(null)
  // 줄 선 까닭: 업데이트 기다림이 새 차례를 붙들고 있는지 (입력란 안내 글)
  const holding = useUpdateHolding()
  const prefs = useAgentPrefs()
  // 고른 설정은 서버 답을 기다리지 않고 바로 보이고(over), 고친 순서대로 하나씩 보낸다 (⇧⇥를 빨리 눌러도 하나도 잃지 않게)
  const [over, setOver] = useState<Partial<Settings>>({})
  const saving = useRef({ chain: Promise.resolve(), n: 0 })
  // 대화는 마지막 400줄만 두어 줄 수가 그대로일 수 있다: 바뀐 시각으로 본다
  const changed = chat?.updated
  useMarkSeen(id, changed, shown)
  const [unfolded, setUnfolded] = useState(false)
  const { items, past, togglePast, pastError } = usePastItems(id, chat)
  useEffect(() => { setOver({}); setUnfolded(false) }, [id])
  useEffect(() => { if (fillIn) setFill(fillIn) }, [fillIn?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  const room = useComposerRoom(chat?.rid === CENTRAL_RID)
  // 줄들은 대화 내용이 바뀔 때만 다시 그린다. 쓰는 중인 글(agent-draft)은 몇 번이고 오는데, 그때마다 긴 대화의 모든 줄(마크다운 · 수식)을 다시 그리면 화면이 무거워진다
  const act = useRef<{ rewind(point: string): void; changes?(): void }>({ rewind: () => undefined })
  const view = useMemo(() => {
    if (!chat || !items) return null
    const { blocks, log } = chatLog(items, chat.rid === APP_RID, isLive(chat.state))
    const onChanges = onPane ? () => act.current.changes?.() : undefined
    return { ...chatFold(blocks), lines: blocks.map((b, i) => b.kind === 'proc' ? <ProcLine key={i} from={b.from} to={b.to} log={log} />
      : b.kind === 'answer' ? <AnswerView key={i} chat={chat} b={b} who={chat.rid === CENTRAL_RID && hostWhoAt(blocks, i)} onChanges={onChanges} /> : b.kind === 'edits' ? <li key={i}><TurnEdits chatId={chat.id} edits={b.edits} onChanges={onChanges} /></li>
      : b.kind === 'stopped' ? <StoppedView key={i} chatId={chat.id} b={b} log={log} onChanges={onChanges} /> : <Fragment key={i}>
        <ItemView chat={chat} it={b.item} who={chat.rid === CENTRAL_RID && hostWhoAt(blocks, i)} docked={!chat.machine} onError={setFail} onChanges={onChanges} onRewind={(p) => act.current.rewind(p)} onPass={(text) => setFill({ text, n: Date.now() })} />
        {b.item.kind === 'user' && b.item.task && <HandedCard rid={chat.rid} task={b.item.task} />}
      </Fragment>) }
  }, [id, items, chat?.state, chat?.updated, chat?.rid, chat?.machine, !!onPane]) // eslint-disable-line react-hooks/exhaustive-deps -- 쓰는 중인 글(draft)만 바뀐 chat은 줄을 다시 그리지 않는다
  // 열면 마지막으로 보던 자리에서 (chatPlace.ts). at이 있으면 그 그림 링크가 있던 줄을 가운데에
  const { behind, onScroll, toEnd } = useChatPlace(listRef, { id, lines: view, changed, aim: at ? (el) => {
    const hit = [...el.querySelectorAll<HTMLElement>('[data-pic]')].filter((x) => x.dataset.pic === at).pop()?.closest('li')
    hit?.classList.add('ac-aimed')
    return hit
  } : undefined })
  if (!chat) return <EmptyBox center>{error ? (error as Error).message : t('불러오는 중…', 'Loading…')}</EmptyBox>
  const live = isLive(chat.state)
  const settings: Settings = { ...(chatIsolated(chat, prefs) && { isolated: true }), trust: trustOf(chat), model: chat.model, effort: chat.effort, agent: chat.agent, account: chat.account ?? 'default', accountBy: chat.accountBy ?? (chat.account ? 'pick' : 'kind'), accountRole: accountRoleOf(chat), ...(chat.rid !== APP_RID && autoCustom(chat) && !over.trust && { custom: true }), ...over }
  const change = (s: Partial<Settings>) => {
    // 계정은 서버가 정한 값이 온 뒤에 보인다 (「설정을 따름」이 어느 계정인지는 서버가 안다)
    const { account: _a, ...now } = s
    setOver((o) => ({ ...o, ...now }))
    setFail(null)
    const q = saving.current
    q.n++
    q.chain = q.chain.then(async () => {
      try {
        client.setQueryData(qk.agentChat(id), await agentChatsApi.settings(id, { ...(s.trust && settingsOf(s.trust)), ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }), ...(s.account && { account: s.account }) }))
        // 설정 › 대화 기본 설정의 「다른 계정을 직접 고른 대화」 수가 달라진다
        if (s.account) { void client.invalidateQueries({ queryKey: qk.claudeAccounts }); void client.invalidateQueries({ queryKey: qk.codexAccounts }) }
      } catch (e) { setFail((e as Error).message) }
      if (--q.n === 0) setOver({})
    })
    if (live) onSaved(t('다음 차례부터 바뀝니다', 'Applies from the next turn'))
  }
  const send = async (m: ChatMessageBody) => {
    setFail(null)
    askNotify()
    // 곁 질문: 에이전트에게 보내지 않고 작은 모델이 따로 답한다
    const side = sideQuestion(m.text)
    client.setQueryData(qk.agentChat(id), await (isReviewCommand(m.text) ? agentChatsApi.review(id) : side ? agentChatsApi.side(id, side) : agentChatsApi.send(id, m)))
    onSent?.()
    return true
  }
  const stop = async () => { try { client.setQueryData(qk.agentChat(id), await agentChatsApi.stop(id)) } catch (e) { setFail((e as Error).message) } }
  // 되돌리기 (Claude Code의 rewind): 이 지시와 그 뒤를 지우고, 지운 지시는 입력란에서 고쳐 다시 보낸다
  const rewind = async (point: string) => {
    const app = chat.rid === APP_RID
    if (!await askConfirm({
      title: t('여기로 되돌릴까요?', 'Rewind to here?'),
      hint: app
        ? t('이 지시와 그 뒤 대화를 지우고, 작업 폴더의 파일도 이 지시를 보내기 전으로 되돌립니다. 지운 지시는 입력란에 다시 넣습니다.', 'Deletes this message and everything after it, and puts the work folder files back to before it. The message goes back into the input.')
        : t('이 지시와 그 뒤 대화를 지웁니다. 노트 고침은 수정 검토에 그대로 남으니 거기서 되돌리세요. 지운 지시는 입력란에 다시 넣습니다.', 'Deletes this message and everything after it. Note edits stay in edit review; revert them there. The message goes back into the input.'),
      ok: t('되돌리기', 'Rewind'),
    })) return
    setFail(null)
    try {
      const r = await agentChatsApi.rewind(id, point)
      client.setQueryData(qk.agentChat(id), r.chat)
      setFill({ text: r.text, attach: r.attach, n: Date.now() })
      onSaved(r.files ? t(`되돌렸습니다 · 파일 ${r.files}개`, `Rewound · ${r.files} file${r.files > 1 ? 's' : ''}`) : t('되돌렸습니다', 'Rewound'))
    } catch (e) { setFail((e as Error).message) }
  }
  const resume = async () => { setFail(null); try { client.setQueryData(qk.agentChat(id), await agentChatsApi.resume(id)) } catch (e) { setFail((e as Error).message) } }
  // 오류 · 멈춤(앱 재시작 포함)으로 끝난 대화는 같은 세션에서 이어 한다
  // 다시 켠 뒤 남은 허락 · 계획 카드가 있으면 그 카드에 답해서 잇는다 (11/28)
  const canResume = (chat.state === 'error' || chat.state === 'stopped') && !chat.wait
  const cloud = cloudLine(chat) !== null ? chat.cloud : undefined // 클라우드에 있는 대화 (명세 154): 쓴 말은 클라우드로 간다
  const placeholder = cloud ? t(`${cloudName(cloud.kind)}에 이어서 말하기`, `Continue in ${cloudName(cloud.kind)}`) : chat.state === 'waiting' ? t('위 카드에 답하거나 이어서 쓰기', 'Answer the card above, or keep writing')
    : chat.state === 'queued' ? (holding ? t('업데이트 기다림이 끝나면 시작합니다 · 이어서 쓰기', 'Starts once the update wait is over · keep writing') : queuedHint(chat.queueWhy))
      : live ? t('보내면 다음 차례에 읽습니다', 'Sent now, read next turn')
        : chat.rid === APP_RID ? t('이어서 쓰기 · 파일 붙여넣기', 'Continue · paste files') : t('이어서 쓰기 · / 명령 · @ 붙이기', 'Continue · / commands · @ attach')
  const showTodos = chat.todos.length > 0 && (live || chat.todos.some((x) => x.state !== 'completed'))
  const openChanges = onChanges ?? (onPane ? () => { if (!pane) onPane() } : undefined)
  const working = chat.state === 'running' && <ChatWorking key={chat.id} chat={chat} />
  act.current = { rewind: (p) => void rewind(p), changes: openChanges }
  // 글 속 파일 경로를 찾을 곳. 중앙은 여러 프로젝트를 다뤄 어느 저장소의 경로인지 알 수 없다
  const files = chat.rid === CENTRAL_RID ? null : { rid: chat.rid === APP_RID ? appFilesRid(chat) : chat.rid }
  return (
    <AppLinkProvider feedback={chat.rid === CENTRAL_RID || chat.rid === APP_RID}><RepoPathContext.Provider value={files}><ChatViewContext.Provider value={ChatView}><ChatOpenHost chat={chat.id}><div className="ac-chat" data-ui="에이전트 대화">
      {head && <ChatHead chat={chat} pane={pane} onPane={onPane} tools={tools} onBack={onBack} onDeleted={onDeleted} onSaved={onSaved} onError={setFail} />}{head && chat.rid === CENTRAL_RID && <RoomStrip />}{head && <DebateStrip chat={chat} />}
      {chat.record && <RecordBanner rid={chat.rid} record={chat.record} />}
      <ol ref={listRef} className="ac-items" data-ui="대화 줄들" role="log" onScroll={onScroll}>
        {!(fold && !unfolded && view?.older) && <PastHead chat={chat} open={past} error={pastError} onToggle={togglePast} />}
        {fold && !!view?.older && <OlderToggle n={view.older} open={unfolded} onToggle={() => setUnfolded((v) => !v)} />}
        {fold && !unfolded ? view?.shown.map((i) => view.lines[i]) : view?.lines}
        {!!chat.draft && <li className="ac-text ac-draft" data-ui="쓰는 중인 글"><MemoText text={chat.draft} /></li>}
        {!!chat.tasks && chat.state !== 'running' && <li className="ac-note muted" data-ui="뒤에서 도는 명령" aria-live="polite"><StatusDot s="in-progress" name={t(`백그라운드 명령 ${chat.tasks}개가 도는 중 · 끝나면 이어서 합니다`, `${chat.tasks} background command${chat.tasks > 1 ? 's' : ''} running · continues when done`)} label /></li>}
        {canResume && <li className="ac-note"><Button sm data-ui="이어 하기" onClick={() => void resume()}>{t('이어 하기', 'Continue')}</Button><span className="muted ac-hint">{chat.cloud && !chat.branch ? t('이 컴퓨터에서 처음부터', 'From the start, on this computer') : t('같은 대화에서 멈춘 곳부터', 'From where it stopped, in the same conversation')}</span></li>}
        <CloudCard key={`cloud-${chat.id}`} chat={chat} onError={setFail} />
      </ol><ChatQuoteMenu list={listRef} chat={chat} onQuote={(a) => setFill({ attach: [a], n: Date.now() })} onClaim={keepClaim} />
      {chat.machine ? <>{working}<ForeignBar chat={chat} /></> : chat.rid === CENTRAL_RID && chat.archived ? <OldCentralBar /> : chat.oldMain ? <OldCentralBar main={chat} /> : <div className="ac-compose">
        {behind && <Button sm className="ac-latest" data-ui="최신으로" onClick={toEnd}>{Icon.down}{t('최신으로', 'Latest')}</Button>}
        {showTodos && <TodoBar todos={todosNow(chat)} />}
        <AskDock chat={chat} onError={setFail} />
        <QueuedBar chat={chat} onEdit={(f) => setFill({ ...f, n: Date.now() })} onError={setFail} />
        {(chat.rid === CENTRAL_RID || chat.main) && <LongBand chat={chat} />}
        {working}
        <Composer rid={chat.rid} keep={chat.id} upTo={{ chat: chat.id }} auto={auto} settings={settings} agentFixed onSettings={(s) => void change(s)} onSubmit={send} onStop={live ? () => void stop() : undefined}
          cloud={!!cloud} placeholder={placeholder} fail={fail} fill={fill} room={debateComposer(chat) ?? room} />
        <div className="muted ac-keys">{/* 토론 입력란에는 권한 단추가 없다 */!chat.debate && !cloud && t('⇧⇥ 권한 · ', '⇧⇥ permissions · ')}{t('⌘↵ 보내기', '⌘↵ send')}{live && t(' · Esc 멈추기', ' · Esc stop')}</div>
      </div>}
    </div></ChatOpenHost></ChatViewContext.Provider></RepoPathContext.Provider></AppLinkProvider>
  )
}

// ---------- 새 대화 ----------

/** 새 대화: 고칠 프로젝트(rid가 없을 때, 여럿) · 입력란 하나 */
/** lead: 입력란 아래 줄 맨 앞에 더할 것 (오른쪽 사이드바의 보낼 곳 칩, 11/30) */
export function NewChat({ rid: fixed, note, onCreated, lead: before }: { rid?: string; note?: AutoDoc; onCreated(c: Chat): void; lead?: ReactNode }) {
  const client = useQueryClient()
  const projects = useProjects()
  // 앱 고치기 대화는 에이전트 화면에서만, 앱 저장소가 있는 맥에서만 (2단계 10/21)
  const listed = useChatList().data
  const appOk = !fixed && !!listed?.app
  const [pick, setPick] = useState(() => store.get<string>('rw-agent-project', ''))
  useEffect(() => {
    const on = (e: Event) => setPick((e as CustomEvent<string>).detail)
    window.addEventListener(NEW_CHAT_PICK, on)
    return () => window.removeEventListener(NEW_CHAT_PICK, on)
  }, [])
  const rid = fixed ?? (projects?.some((p) => p.id === pick) || (appOk && pick === APP_RID) ? pick : projects?.[0]?.id ?? '')
  const app = rid === APP_RID
  // 앱 고치기면 고칠 앱 (11/20): 빈 값 = 이 앱, 아니면 이 컴퓨터에 받아 둔 다른 앱
  const [appPick, setAppPick] = useState(() => store.get<string>('rw-agent-app', ''))
  const apps = listed?.apps ?? []
  rememberOtherApps(apps)
  const target = app && apps.some((a) => a.id === appPick) ? appPick : ''
  // 고른 프로젝트만 고치고 다른 프로젝트 · 개념노트는 읽기만 (11/19 사용자 결정, '전체' 범위는 없앰). 함께 고칠 프로젝트는 also
  const [also, setAlso] = useState(() => store.get<string[]>('rw-agent-also', [], strings))
  const here = useChatHere(), [settings, change, picked] = useChatSettings(app ? 'app' : 'project', here.here), acc = useNewChatAccount(settings.agent, app ? 'app' : 'project', change)
  const more = fixed || app ? [] : also.filter((r) => r !== rid && projects?.some((p) => p.id === r)), scope: ChatScope = app ? { kind: 'app', ...(target && { app: target }) } : { kind: 'project', ...(more.length && { also: more }) }
  const cloudOk = app && !target // 클라우드에는 이 앱의 대화만 맡긴다 (명세 154)
  const start = async (m: ChatMessageBody) => {
    if (!rid) return false
    askNotify()
    // 입력란에서 바꾼 칸만 보낸다 (12/1): 나머지는 서버가 대화 기본 설정에서 정한다 (agentStartTrust.ts)
    const c = await agentChatsApi.create({ rid, ...m, ...(here.here && { here: true }), ...(cloudOk && here.cloud && { cloud: here.cloud }), scope, ...picked, ...(acc.picked && { account: acc.picked }) })
    void client.invalidateQueries({ queryKey: qk.agentChats })
    onCreated(c)
    return true
  }
  // 프로젝트가 하나도 없으면 고르기 칸이 비어 이유가 안 보인다 (10/21 맥미니): 무엇을 하면 되는지 적는다
  if (!fixed && projects && !projects.length && !appOk) return (
    <div className="ac-new" data-ui="새 대화"><p className="muted">{t('대화는 프로젝트 하나에서 엽니다. 등록한 프로젝트가 아직 없습니다: 레일의 ＋로 프로젝트를 등록하세요.', 'A conversation opens in one project, and no project is registered yet. Register one with ＋ on the rail.')}</p></div>
  )
  // 고칠 프로젝트는 입력란 아래 줄의 알약 버튼 하나 (11/8 14:16 제안, 시안 1-2절). 프로젝트가 정해진 좁은 패널은 그 프로젝트만
  const lead = <>{before}{!fixed && <ProjectPick picked={rid ? [rid, ...more] : []} projects={projects ?? []} appOk={appOk} apps={apps} appTarget={target} onAppTarget={(id) => { setAppPick(id); store.set('rw-agent-app', id) }} onPick={([r = '', ...rest]) => { setPick(r); store.set('rw-agent-project', r); setAlso(rest); store.set('rw-agent-also', rest) }} />}</>
  return (
    <div className="ac-new" data-ui="새 대화">
      {rid && <Composer key={rid} rid={rid} keep={`new:${rid}`} lead={lead} auto={note && docAttach(note)} settings={{ ...settings, ...acc.shown }} onSettings={acc.onSettings} onSubmit={start} upTo={{ here: here.here }} cloud={cloudOk && !!here.cloud} place={<ChatPlaceChip h={here} cloudOk={cloudOk} />}
        placeholder={app ? t('고칠 것을 쓰세요 · 파일 붙여넣기', 'What should change in the app? · paste files') : t('맡길 일을 쓰세요 · / 명령 · @ 노트 붙이기 · 파일 붙여넣기', 'What should the agent do? · / commands · @ attach · paste files')} />}
      {app && <AppFixHint name={target && (apps.find((a) => a.id === target)?.name ?? target)} />}
    </div>
  )
}

// ---------- 오른쪽 세부 패널: 바뀐 곳 · 작업 (에이전트 화면) ----------

const PERM_OPEN_KEY = 'rw-agent-perm-open'
/** 세부 패널: 이 대화(맥락 창 · 기본 정보) · 바뀐 곳(있으면) · 잡은 파일(다른 대화 것도) · 이 대화의 허락 · 하위 에이전트 */
export function WorkColumn({ id, onSaved, tab = 'info', tabs }: { id: string; onSaved(m: string): void; tab?: PaneTab; tabs?: ReactNode }) {
  const client = useQueryClient()
  const [permOpen, setPermOpen] = useState(() => store.get<boolean>(PERM_OPEN_KEY, false))
  const setPerm = (v: boolean) => { setPermOpen(v); store.set(PERM_OPEN_KEY, v) }
  const chat = useChat(id).data
  const reviewers = useReviewers()
  const work = useQuery({ queryKey: qk.agentWork, queryFn: () => agentChatsApi.work() }).data
  if (!chat) return null
  const others = (work?.chats ?? []).filter((c) => c.id !== chat.id && c.rid === chat.rid && c.claims.length)
  const agents = chat.items.filter((i): i is Step => i.kind === 'step' && isAgentStep(i))
  const forget = async (label: string) => client.setQueryData(qk.agentChat(id), await agentChatsApi.forget(id, label))
  const trust = trustOf(chat)
  const hasEdits = chat.items.some((i) => i.kind === 'edit')
  // 모든 대화가 같은 세 칸 (11/30 「구조 통일」, agentPaneTab.ts): 칸 안의 내용만 대화 종류에 맞게
  const central = chat.rid === CENTRAL_RID, debate = !!chat.debate
  const canReview = isClaude(chat.agent) && !chat.machine && reviewers.length > 0
  return (
    <WorkAside>
      {tabs}
      {tab === 'log' ? <VerdictLog />
        : tab === 'work' ? <WorkTab chat={chat} onSaved={onSaved} />
          : tab === 'changes' ? (central ? <KidChanges chat={chat} /> : <>
            {hasEdits && !chat.machine && <Changes key={chat.id} chat={chat} onSaved={onSaved} />}
            <Overwritten key={`copies-${chat.id}`} chat={chat} none={hasEdits && !chat.machine ? undefined : <span className="muted ac-hint">{t('아직 변경사항이 없습니다', 'Nothing has changed yet')}</span>} />
            {/* 검토는 고친 것을 읽는 일이라 변경사항 칸 안 (11/30, 예전 「검토」 칸) */}
            {canReview && <section data-ui="변경사항 검토"><h3>{t('검토', 'Review')}</h3><ReviewPane chat={chat} onError={onSaved} /></section>}
          </>)
          : <>
      {/* 기본정보부터 중요한 것 순 (11/30 시안 chat-screen 1절 안 C · 댓글): 기본정보 → 참가와 권한 → 사용 중인 파일 → 하위 에이전트 → 모델 · 컨텍스트.
          참가와 권한은 대화 종류마다: 중앙은 방 사람과 권한 · 초대, 토론은 참가 에이전트와 토론 설정 (3절 안 C) */}
      <ChatBasic chat={chat} />
      {central ? <RoomManage chat={chat} /> : debate ? <DebatePanel chat={chat} /> : cloudLine(chat) === null && <>
      {/* 권한은 이름 한 줄만, 토글은 「상세 보기」로 펼쳐서 (10/28 21:19 수정 요청) */}
      <section data-ui="이 대화의 허락">
        <h3>{t('이 대화의 권한', 'Permissions here')}</h3>
        <div className="ac-work-row">
          <span className="ac-perm-name">{chat.rid !== APP_RID && autoCustom(chat) ? CUSTOM_NAME : TRUST_NAME[trust]}</span>
          {!!chat.always.length && <span className="muted">{t(`늘 허락 ${chat.always.length}`, `${chat.always.length} always allowed`)}</span>}
          <TextButton sm data-ui="권한 상세 보기" aria-expanded={permOpen} onClick={() => setPerm(!permOpen)}>{permOpen ? t('접기', 'Collapse') : t('상세 보기 ›', 'Details ›')}</TextButton>
        </div>
        {permOpen && (chat.rid === APP_RID ? <span className="muted ac-hint">{APP_HINT[trust]}</span> : <PermTable chat={chat} onSaved={onSaved} />)}
        {permOpen && chat.always.map((a) => (
          <div key={a} className="ac-work-row">
            <span className="ac-file" title={a}>{a}</span><span className="muted">{t('늘', 'Always')}</span>
            <IconButton sm aria-label={t('늘 허락 제거', 'Stop always allowing')} data-tip={t('다시 묻게 합니다', 'Ask again next time')} onClick={() => void forget(a)}>{Icon.x}</IconButton>
          </div>
        ))}
      </section>
      <section data-ui="잡은 파일">
        <h3>{t('사용 중인 파일', 'Claimed files')}</h3>
        {chat.claims.map((f) => <div key={f} className="ac-work-row"><span className="mono ac-file" title={f}>{f}</span><Tag>{t('이 대화', 'This')}</Tag></div>)}
        {others.flatMap((o) => o.claims.map((f) => <div key={`${o.id}${f}`} className="ac-work-row"><span className="mono ac-file muted" title={f}>{f}</span><TextButton sm className="ac-other" title={o.title} onClick={() => go({ page: 'agent', id: o.id })}>{o.title}</TextButton></div>))}
        {!chat.claims.length && !others.length && <span className="muted ac-hint">{t('지금 고치는 파일이 없습니다', 'No file is being changed now')}</span>}
        <span className="muted ac-hint">{t('다른 대화가 사용 중인 파일은 읽기만 합니다', 'Files claimed by another conversation are read only')}</span>
      </section>
      </>}
      {!!agents.length && (
        <section data-ui="하위 에이전트">
          <h3>{t('하위 에이전트', 'Subagents')}</h3>
          {agents.map((s, i) => <div key={i} className="ac-work-row"><span className="ac-file" title={s.summary}>{s.summary}</span></div>)}
        </section>
      )}
      {cloudLine(chat) === null && <ChatUsage chat={chat} />}
          </>}
    </WorkAside>
  )
}

// ---------- 레일 "에이전트" 화면 ----------

export function AgentPage({ id, onSaved, side, agent }: { id?: string; onSaved(m: string): void; side?: { open: boolean; onOpen(): void }; /** 오른쪽 에이전트 칸에 둘 것 (다른 화면과 같은 중앙 · 최근 대화, AgentSide.tsx) */ agent?: ReactNode }) {
  const chatPage = !!id && id !== CENTRAL_PAGE, chat = useChat(id ?? '', chatPage).data, col = useSideColumn(chatPage, chat?.rid) // 오른쪽 칸: 세부 패널 · 터미널
  const narrow = useNarrow() // 세부 패널을 둘 자리가 없는 폭: 오른쪽 위 버튼이 작업 현황을 시트로 연다 (명세 133 C5)
  const paneTab = usePaneTab(chat, col.tab).tab // 레일과 같은 칸 (기억한 칸이 이 대화에 없으면 「이 대화」)
  return (
    <main className="stage full" data-ui="에이전트">
      <section className="pane">
        {id === CENTRAL_PAGE ? <CentralStart /> : id
          ? <div className="ac-page">
            <ChatView key={id} id={id} pane={col.work} onPane={toggleRight} onChanges={() => col.show('changes')} tools={narrow && chat && <WorkSheetButton chat={chat} onSaved={onSaved} />} onDeleted={() => go({ page: 'agent' })} onSaved={onSaved} />
            {col.work && paneTab === 'agent' && <WorkAside key={`agent:${id}`} ui="에이전트 사이드바" className="ac-side-agent">{agent}</WorkAside>}
            {col.work && paneTab !== 'agent' && /* 칸도 대화마다 새로(쓰던 코멘트 초안이 다른 대화로 넘어가지 않게). 키가 위 대화 칸과 같으면 앞 대화가 화면에 남는다 */ <WorkColumn key={`work:${id}`} id={id} onSaved={onSaved} tab={paneTab ?? 'info'} tabs={<SideName name={PANE_NAME[paneTab ?? 'info']} />} />}{col.terminal}<ChatViewRail chat={chat} col={col} />
          </div>
          : <div className="scroll"><div className="page-body ac-start">
            <h1 className="ac-h">{t('새 대화', 'New conversation')}</h1>
            <NewChat onCreated={(c) => go({ page: 'agent', id: c.id })} />
            {side && !side.open && <RecentChats onAll={side.onOpen} line={(c) => <ChatLine key={c.id} c={c} on={false} onOpen={() => go({ page: 'agent', id: c.id })} />} />}
          </div></div>}
      </section>
    </main>
  )
}

// ---------- 오른쪽 사이드바의 에이전트 탭 패널 ----------

/** 지금 프로젝트의 대화. 머리줄(11/28): 대화가 열린 곳의 표시(12/1) · 「에이전트 대화」와 나란히 · 넓게 보기, 대화를 열면 맨 왼쪽에 목록으로 가는 뒤로(12/26). 연 대화는 그 아래 둘째 줄(제목, 묶음과 상태 · 시각)에 보이고 프로젝트마다 기억한다 */
export function AgentPanel({ rid, note, onSaved, onBeside, terminal, recordTarget, start }: {
  rid: string
  /** 처음 보일 것 (앱 문서의 글 명세 133, 작업 문서 12/26): 기억한 대화 대신 이 대화를, null이면 목록과 새 대화를 연다. 여기서 옮겨도 기억하지 않는다.
   * note는 목록 위의 한 줄. knows = 처음 여는 대화는 그 문서를 이미 안다(작업을 맡은 대화): 거기에는 문서를 저절로 붙이지 않는다 */
  start?: { chat: string | null; note?: ReactNode; knows?: boolean }
  note?: AutoDoc
  onSaved(m: string): void
  /** 연 대화를 노트 옆 패널의 탭으로 */
  onBeside?(id: string): void
  /** 이 사이드바에 터미널 칸이 있다 (머리줄의 터미널 버튼) */
  terminal?: boolean
  /** 오른쪽 사이드바 적기 칸의 대상 (「기록으로 남기기」 초안이 그 칸에 뜬다) */
  recordTarget?: { target: string; title: string; source?: string }
}) {
  const key = agentPanelKey(rid)
  const [open, setOpenState] = useState<string | null>(() => (start ? start.chat : store.get<string | null>(key, null, str)))
  const setOpen = (v: string | null) => { setOpenState(v); if (!start) store.set(key, v) }
  // 기록 · 수정 검토의 「대화 보기」가 이 패널에서 대화를 연다 (agentPanelOpen.ts)
  usePanelOpen(rid, setOpenState)
  // 이 프로젝트를 함께 보는 대화(scope.also)도 목록에 (명세 59): 그런 줄에는 「함께 봄」
  const list = useChatList(rid, true).data?.chats, centralRow = useChatList().data?.chats.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)
  const known = open && (list?.some((c) => c.id === open) || open === centralRow?.id)
  const current = open && (known || !list) ? open : null
  usePanelShows(rid, current)
  const auto: Attach | undefined = note && !(start?.knows && current === start.chat) ? docAttach(note) : undefined
  const sorted = [...(list ?? [])].filter((c) => !c.archived || c.id === current).sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated))
  // 보관한 대화는 목록 아래 접은 묶음에서 열고 되살린다 (명세 59)
  const archived = (list ?? []).filter((c) => c.archived && c.id !== current).sort((a, b) => b.updated.localeCompare(a.updated))
  // 머리줄 (11/28 틀): 왼쪽 이름(누르면 넓게 보기, 12/8), 오른쪽에 변경사항 · 터미널, 나머지(나란히 · 넓게 보기)는 ⋯ 안
  const opened = useChat(current ?? '', !!current).data
  const [added, removed] = (opened?.items ?? []).reduce(([x, y], i) => (i.kind === 'edit' ? [x + i.added, y + i.removed] : [x, y]), [0, 0])
  const canTerm = useTerminalAvailable() && !!terminal, projects = useProjects()
  const widen = () => go(current ? { page: 'agent', id: current } : { page: 'agent' })
  const more: MoreItem[] = [
    ...(onBeside ? [{ label: t('노트 옆 패널에 나란히', 'Side by side with the note'), ui: '대화 자리', disabled: !current, note: current ? undefined : t('대화를 먼저 여세요', 'Open a conversation first'), onClick: () => { if (current) onBeside(current) } }] : []),
    { label: t('에이전트 화면에서 넓게 보기', 'Open wide in the agent page'), ui: '넓게 보기', onClick: widen },
  ]
  const head = (
    <div className="rs-head rs-name ac-panel-head" data-ui="오른쪽 사이드바 머리줄">
      {/* 목록으로 돌아가기는 맨 왼쪽의 뒤로 (12/26 피드백): 프로젝트 밖 에이전트 칸(ChatHead의 onBack)과 같은 단추. 목록을 볼 때는 없다 */}
      {current && <IconButton sm data-ui="대화 목록으로" data-tip={rid === LIBRARY_RID ? t('지식의 대화 목록', 'Knowledge conversations') : rid === APP_RID ? t('앱 수정 대화 목록', 'App repair chats') : t('이 프로젝트의 대화 목록', 'Conversations in this project')}
        aria-label={t('대화 목록으로', 'Back to conversations')} onClick={() => setOpen(null)}>{Icon.back}</IconButton>}
      {/* 이름 앞에 대화가 열린 곳 (12/1 피드백): 연 대화의 곳, 목록이면 이 패널의 곳. 중앙처럼 레일에 표시가 없는 곳은 없음 */}
      <PlaceMark rid={opened?.rid ?? rid} projects={projects} />
      {/* 제목을 누르면 넓게 보기 (12/8 사용자 결정): 단추를 늘리지 않고 위젯 제목처럼 크게 연다. ⋯ 안의 항목도 그대로 */}
      <span className="rs-name-t"><TextButton inherit data-ui="패널 제목 넓게 보기" data-tip={t('넓게 보기', 'Open wide')} onClick={widen}>{t('에이전트 대화', 'Agent conversation')}</TextButton></span>
      <IconButton sm className="ac-panel-changes" data-ui="패널 변경사항" disabled={!current || !opened?.changed.length}
        data-tip={!current ? t('변경사항 (대화를 먼저 여세요)', 'Changes (open a conversation first)') : opened?.changed.length ? t(`변경사항 +${added} −${removed} · 에이전트 화면에서 보기`, `Changes +${added} −${removed}, view in the agent page`) : t('변경사항 (아직 없음)', 'Changes (none yet)')}
        aria-label={t('변경사항', 'Changes')} onClick={() => { if (current) { showChangesNext(); go({ page: 'agent', id: current }) } }}>{Icon.diff}{!!opened?.changed.length && <i className="ac-side-dot" />}</IconButton>
      {canTerm && <IconButton sm data-ui="패널 터미널" data-tip={t('터미널 (이 프로젝트 폴더)', 'Terminal (this project folder)')} aria-label={t('터미널', 'Terminal')} onClick={() => openRight('terminal')}>{Icon.terminal}</IconButton>}
      <MoreMenu small items={more} />
    </div>
  )
  // 안 A (10/28 23:08 결정): 목록 ↔ 대화. 대화를 열면 둘째 줄이 제목 · 묶음 · 상태 · ⋯ 이다
  if (current) return (
    <div className="rs ac-panel" data-ui="에이전트 패널">
      {head}
      <BesideContext.Provider value={rid === LIBRARY_RID ? null : rid}><PanelChat key={current} id={current} auto={auto} onDeleted={() => setOpen(null)} onSaved={onSaved} recordTarget={recordTarget} /></BesideContext.Provider>
    </div>
  )
  return (
    <div className="rs ac-panel" data-ui="에이전트 패널">
      {head}
      {/* 새 대화의 범위 · 입력란은 연 대화의 입력란처럼 패널 아래에 고정하고, 대화 목록은 그 위에서 스크롤 (10/27 17:06 피드백) */}
      <div className="rs-scroll ac-panel-list"><div className="ac-panel-chats">
        {start?.note}
        <div className="set-side"><ChatListError rid={rid} /><CentralLine row={centralRow} on={false} onOpen={centralRow ? setOpen : undefined} />{sorted.map((c) => <ChatLine key={c.id} c={c} on={false} withRid={rid} onOpen={() => setOpen(c.id)} />)}</div>
        <ArchivedChats list={archived} rid={rid} onOpen={setOpen} />
      </div></div>
      <div className="ac-compose ac-new-dock"><NewChat rid={rid} note={note} onCreated={(c) => setOpen(c.id)} /></div>
    </div>
  )
}

/** 에이전트 칸 목록 아래의 「보관한 대화」 (명세 59): 처음은 접고, 펼치면 줄을 눌러 열고 「복원」으로 목록에 돌려놓는다 (보관함 화면과 같은 말) */
function ArchivedChats({ list, rid, onOpen }: { list: ChatRow[]; rid: string; onOpen(id: string): void }) {
  const [open, setOpen] = useState(false)
  const { busy, restore } = useBulkChats()
  if (!list.length) return null
  return (
    <div className="ac-archived" data-ui="보관한 대화">
      <button className={`ctx-fold${open ? ' open' : ''}`} data-ui="보관한 대화 펼치기" aria-expanded={open} onClick={() => setOpen(!open)}>{Icon.caret}{t('보관한 대화', 'Archived conversations')} <span className="muted">{list.length}</span></button>
      {open && <div className="set-side">{list.map((c) => (
        <div key={c.id} className="ac-line-wrap">
          <ChatLine c={c} on={false} withRid={rid} onOpen={() => onOpen(c.id)} />
          <span className="ac-line-actions hover-actions" data-ui="보관한 대화 복원">
            <Button sm disabled={busy} onClick={() => void restore([c.id])}>{t('복원', 'Restore')}</Button>
          </span>
        </div>
      ))}</div>}
    </div>
  )
}

/** 기록에 딸린 대화의 맨 위 (10/28 시안 2절): 맡은 기록 하나와 「기록으로 가기 ›」. 답은 차례가 끝나면 앱이 그 기록에 적는다 */
function RecordBanner({ rid, record }: { rid: string; record: { target: string; id: string } }) {
  const files = useRecords(rid).data?.files
  const file = files?.find((f) => f.target === record.target)
  const c = file?.comments.find((x) => x.id === record.id)
  // 기록 보기 (10/28 사용자 정정): 기록 화면으로 가지 않고 이 자리에서 기록의 답을 펼친다
  const [open, setOpen] = useState(false)
  return (
    <div className="ac-record" data-ui="맡은 기록">
      <div className="ac-record-h muted">{t('이 대화는 기록 하나를 맡았습니다. 차례가 끝나면 마지막 글이 그 기록의 답으로 붙습니다.', 'This conversation handles one record. When a turn ends, its last message is added to that record as the answer.')}</div>
      <div className="ac-record-body">
        <span className="ac-record-kind" aria-hidden>{c?.kind === '지시' ? Icon.send : Icon.ask}</span>
        <span className="ac-record-text" title={c?.body}>{c ? c.body.split('\n')[0] : files ? t('기록을 찾지 못했습니다 (지웠을 수 있음)', 'Record not found (it may have been deleted)') : '…'}</span>
      </div>
      <div className="ac-record-foot muted">
        <span>{file ? (file.target === 'project' ? t('이 프로젝트', 'This project') : file.title) : ''}</span>
        <span className="sp" />
        {c && c.answers.length > 0 && <TextButton data-ui="기록 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('기록 접기', 'Hide the record') : t(`기록 보기 · 답 ${c.answers.length} ›`, `Show the record · ${c.answers.length} answers ›`)}</TextButton>}
      </div>
      {open && c && <div className="ac-record-answers">
        {c.answers.map((a, i) => <div key={i} className="ac-record-answer"><div className="muted ac-record-who">{a.by === 'claude' ? 'Claude' : a.by} · {a.at}</div><MemoText text={a.body} /></div>)}
      </div>}
    </div>
  )
}

/** 패널 안의 대화: 둘째 줄(제목 · 묶음 · 상태 · ⋯)과 대화. 목록으로 가기는 머리줄의 대화 목록 버튼이나 onBack(머리줄이 없는 곳). 바뀐 곳은 에이전트 화면에서 */
export function PanelChat({ id, auto, onBack, onDeleted, onSaved, tools, recordTarget }: { id: string; auto?: Attach; onBack?(): void; onDeleted(): void; onSaved(m: string): void; tools?: ReactNode; recordTarget?: { target: string; title: string; source?: string } }) {
  const chat = useChat(id).data
  const [fail, setFail] = useState<string | null>(null)
  const [drafting, setDrafting] = useState(false)
  // 기록으로 남기기 (10/28 시안 2절): 에이전트가 대화에서 초안을 쓰고, 초안은 적기 칸에 뜬다. 사용자가 고쳐 「저장」해야 기록이 된다
  const keep = recordTarget && chat && !chat.record && chat.rid !== APP_RID ? async () => {
    if (drafting) return
    setDrafting(true); setFail(null)
    try {
      const d = await agentChatsApi.recordDraft(chat.id, recordTarget.target === 'project' ? t('이 프로젝트', 'this project') : recordTarget.title)
      openRecordComposer(chat.rid, recordTarget, {}, { text: d.text, kind: '메모' })
    } catch (e) { setFail((e as Error).message) } finally { setDrafting(false) }
  } : undefined
  return (
    <div className="ac-panel-chat">
      {chat && <ChatHead chat={chat} compact onBack={onBack} tools={tools} onRecord={keep} onDeleted={onDeleted} onSaved={onSaved} onError={setFail} />}
      {drafting && <div className="muted ac-hint" role="status">{t('기록 초안을 쓰는 중…', 'Writing a record draft…')}</div>}
      {fail && <div className="error-text ac-hint">{fail}</div>}
      <ChatView id={id} auto={auto} head={false} onDeleted={onDeleted} onSaved={onSaved} />
    </div>
  )
}

/** 노트 옆 패널의 대화 탭: 머리 · 대화 · 입력란 (지금 보는 노트가 저절로 붙는다) */
export function ChatTab({ id, auto, shown, onSaved }: { id: string; auto?: Attach; shown?: boolean; onSaved(m: string): void }) {
  return <div className="ac-tab"><ChatView id={id} auto={auto} shown={shown} onDeleted={() => onSaved(t('대화를 지웠습니다. 탭을 닫으세요', 'Conversation deleted. Close the tab'))} onSaved={onSaved} /></div>
}
