// 어느 화면에서나 오른쪽 사이드바로 에이전트와 대화 (11/16 사용자 "모든 페이지에서 오른쪽 사이드바를 통해서 메인 에이전트 또는 에이전트와 대화").
// 프로젝트 밖 화면(홈 · 피드백 · 소개 · 설정 …)의 오른쪽 사이드바: 맨 위에 「중앙」, 그 아래 모든 프로젝트의 최근 대화, 아래 입력란은 중앙에게 말한다.
// 대화를 누르면 이 사이드바 안에서 연다(페이지를 옮기지 않음). 프로젝트 화면은 원래의 오른쪽 사이드바 에이전트 탭을 쓰고, 그 목록 맨 위에도 「중앙」이 있다
import { useEffect, useState, type ReactNode } from 'react'
import { Composer } from './ChatComposer'
import { PopButton } from './parts/PopButton'
import { useNewChatAccount, useStartKinds } from './AgentPick'
import { kindStart } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, CENTRAL_RID, CLAUDE_START_MODEL, devicesApi, type ChatEffort, type ChatMessageBody } from './api'
import { readOnlyText, serverSkew } from './DeviceList'
import { ChatLine, NewChat, PanelChat, rank, useChatList } from './AgentChats'
import { CENTRAL_PAGE, CentralLine, ChatListError } from './CentralChat'
import { agentPanelKey, ANYWHERE, usePanelOpen, usePanelShows } from './agentPanelOpen'
import { t } from './i18n'
import { screenLine } from './screenView'
import { Icon } from './icons'
import { useRightMode, useRightSlotsOwner, type RightMode } from './noteScreen'
import { usePhone } from './phoneLayout'
import { qk } from './queries'
import { go } from './router'
import { store, str } from './store'
import { SideResize } from './sideWidth'
import { SideTerminalClose, TerminalPane, useTerminalAvailable } from './TerminalPane'
import { IconButton } from './parts/Button'
export { useTerminalAvailable } from './TerminalPane'

const KEY = agentPanelKey(ANYWHERE)
/** 사이드바 목록에 보일 최근 대화 수 (나머지는 에이전트 화면에서) */
const RECENT = 12

/** 프로젝트 밖 화면의 오른쪽 사이드바 에이전트. except = 가운데에 이미 연 대화 (에이전트 화면, 12/27): 같은 대화가 둘이 되지 않게 목록 · 연 대화 · 중앙 줄과 입력란에서 뺀다 */
export function GlobalAgentPanel({ except, onSaved }: { except?: string; onSaved(m: string): void }) {
  const [open, setOpenState] = useState<string | null>(() => store.get<string | null>(KEY, null, str))
  const setOpen = (v: string | null) => { setOpenState(v); store.set(KEY, v) }
  usePanelOpen(ANYWHERE, setOpenState)
  const list = useChatList().data?.chats
  const central = list?.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)
  const current = open && open !== except && (!list || list.some((c) => c.id === open)) ? open : null
  const centralHere = !!except && central?.id === except
  usePanelShows(ANYWHERE, current)
  const wide = (id: string) => (
    <IconButton sm data-ui="넓게 보기" data-tip={t('에이전트 화면에서 넓게 보기', 'Open wide in the agent page')} aria-label={t('넓게 보기', 'Open wide')} onClick={() => go({ page: 'agent', id })}>{Icon.widen}</IconButton>
  )
  if (current) return (
    <div className="rs ac-panel" data-ui="에이전트 패널">
      <PanelChat key={current} id={current} onBack={() => setOpen(null)} onDeleted={() => setOpen(null)} onSaved={onSaved} tools={wide(current)} />
    </div>
  )
  const recent = (list ?? []).filter((c) => !c.archived && c.rid !== CENTRAL_RID && c.id !== except).sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated)).slice(0, RECENT)
  return (
    <div className="rs ac-panel" data-ui="에이전트 패널">
      {/* 머리줄은 다른 사이드바와 같은 부품(.rs-head.rs-name, 높이 36px로 왼쪽 사이드바 머리줄 · 탭 바와 같은 선, 11/30) */}
      <div className="rs-head rs-name ac-panel-head" data-ui="오른쪽 사이드바 머리줄">
        <span className="rs-name-t">{t('에이전트', 'Agents')}</span>
        {!centralHere && wide(central?.id ?? CENTRAL_PAGE)}
      </div>
      <div className="rs-scroll ac-panel-list">
        <div className="set-side">
          <ChatPlaceNote />
          <ChatListError />
          {!centralHere && <CentralLine row={central} on={false} onOpen={setOpen} />}
          {!!recent.length && <div className="ac-sub-h">{t('최근 대화', 'Recent conversations')}</div>}
          {recent.map((c) => <ChatLine key={c.id} c={c} on={false} onOpen={() => setOpen(c.id)} />)}
        </div>
      </div>
      {!centralHere && <div className="ac-compose ac-new-dock"><TalkToCentral onOpened={setOpen} /></div>}
    </div>
  )
}

/** 대화가 서버에서 돌면 한 줄로 (3단계). 닿지 못하면 그 까닭 */
function ChatPlaceNote() {
  const q = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: 60_000 })
  const p = q.data
  if (!p?.remote) return null
  const name = p.server?.label ?? p.server?.machine ?? ''
  return <>
    <p className={`ac-place${p.error ? ' error-text' : ''}`} data-ui="대화 서버">{p.error ? t(`서버(${name})에 닿지 않습니다`, `Cannot reach the server (${name})`) : t(`대화는 ${name}에서 돕니다`, `Conversations run on ${name}`)}</p>
    {/* 읽기만이면 그 줄이 버전이 다르다는 것과 할 일을 함께 말하므로 버전 줄은 숨긴다 */}
    {!p.error && !p.readOnly && <ServerSkewNote />}
    {/* 계약 번호가 달라 읽기만 (11/29 결정 14): 보내면 거절되니 어느 쪽을 업데이트할지 먼저 알린다 */}
    {p.readOnly && <p className="ac-place ac-skew" data-ui="서버 읽기만">{readOnlyText(p)}</p>}
  </>
}

/** 서버의 앱 버전이 이 컴퓨터와 다르면 한 줄 (11/21: 서버가 옛 버전이라 중앙 대화 화면이 죽었다). 서버는 일하는 대화가 있으면 다시 시작을 미룬다 */
function ServerSkewNote() {
  const skew = serverSkew(useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, refetchInterval: 60_000 }).data?.devices)
  if (!skew) return null
  return <p className="ac-place ac-skew" data-ui="서버 버전 다름">{t(`${skew.name}의 앱(${skew.server})이 이 컴퓨터(${skew.here})와 다릅니다: ${skew.gap}. 대화 화면이 맞지 않으면 두 컴퓨터를 새 버전으로 다시 시작하세요`, `The app on ${skew.name} (${skew.server}) differs from this computer (${skew.here}): ${skew.gap}. If conversation screens look wrong, restart both on the new version`)}</p>
}

/** 프로젝트 밖 화면의 터미널: rid의 폴더(중앙은 앱 저장소, 못 찾으면 홈)에서 연다. rid를 아직 모르면(대화 목록을 받는 중) 기다린다.
 *  한 번 열면 다른 갈래 · 다른 대화로 가도 셸을 그대로 둔다. close: 닫기 단추로 터미널 갈래에서 나갈 수 있게 (터미널뿐인 칸에는 두지 않는다) */
function useSideTerminal(mode: RightMode, rid: string | null = CENTRAL_RID, close = true) {
  const able = useTerminalAvailable()
  const [opened, setOpened] = useState(false)
  useEffect(() => { if (able && mode === 'terminal' && rid !== null) setOpened(true) }, [able, mode, rid])
  const on = able && mode === 'terminal'
  return { able, on, pane: able && opened && <div className="rs-col" hidden={!on}><TerminalPane rid={rid ?? undefined} tools={close ? <SideTerminalClose /> : undefined} /></div> }
}

/** 에이전트 화면에서 연 대화의 프로젝트 (중앙 · 대화를 고르지 않음은 중앙). 목록을 받는 중이면 null */
function useChatRid(id: string | undefined): string | null {
  const list = useChatList().data?.chats
  if (!id || id === CENTRAL_PAGE) return CENTRAL_RID
  if (!list) return null
  return list.find((c) => c.id === id)?.rid ?? CENTRAL_RID
}

const INFO_AGENT: RightMode[] = ['info', 'agent']
const INFO_RECORDS_AGENT: RightMode[] = ['info', 'records', 'agent']

/** 자기 오른쪽 사이드바가 있는 화면(지식 · 논문 · 그림 첫 화면, 소개의 이력 · 수정)의 사이드바: 오른쪽 레일(정보 · 에이전트 대화, 11/28 RightRail.tsx)로 그 화면 정보와 에이전트를 오간다.
 *  records를 주면(연 논문, 11/29 「논문 정리를 기록으로」) 레일에 기록 칸도 생긴다: 머리줄 「기록」과 그 기록 칸.
 *  터미널은 갈래 아이콘에 없다(11/23: 에이전트 대화 창 안). 코드 블록 「터미널에서 실행」만 이 칸을 터미널로 연다.
 *  고른 갈래는 화면 종류마다 기억한다(rightSide.ts) */
export function InfoOrAgent({ ui, onSaved, infoClass, ownSlots = true, records, review, agent, children }: { ui: string; onSaved(m: string): void; infoClass?: string; /** false면 칸 목록을 바깥 화면이 알린다 (사이드바가 닫혀 있어도 레일에 수정 검토를 두는 앱 문서의 편집기) */ ownSlots?: boolean; /** 기록 칸 (있으면 레일에 기록 버튼) */ records?: ReactNode; /** 수정 검토 칸 (앱 문서의 편집기: 내가 바꾼 곳) */ review?: ReactNode; /** 에이전트 칸에 보일 것 (앱 문서: 이 글을 맡은 대화, 지식 · 논문: 지식 라이브러리의 대화). 없으면 모든 곳의 대화 */ agent?: ReactNode; children: ReactNode }) {
  const chosen = useRightMode()
  const term = useSideTerminal(chosen)
  const mode: RightMode = chosen === 'agent' || term.on || (chosen === 'records' && records) || (chosen === 'review' && review) ? chosen : 'info'
  const side = mode === 'agent' || mode === 'terminal'
  useRightSlotsOwner(ownSlots ? (records ? INFO_RECORDS_AGENT : INFO_AGENT) : null)
  return (
    <aside className={`kh-side kh-side-tabs${side ? ' kh-side-agent' : infoClass ? ` ${infoClass}` : ''}`} data-ui={mode === 'agent' ? '에이전트 사이드바' : mode === 'terminal' ? '터미널 사이드바' : mode === 'review' ? '수정 검토' : ui}>
      {/* 정보 칸의 머리줄은 어느 화면에서나 「정보」 하나 (11/28 틀). 자기 머리줄을 가진 칸(infoClass)은 그대로 */}
      {mode === 'info' && !infoClass && <div className="rs-head rs-name kh-info-head" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{t('정보', 'Info')}</span></div>}
      {mode === 'records' && <div className="rs-head rs-name kh-info-head" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{t('기록', 'Records')}</span></div>}
      {mode === 'agent' ? agent ?? <GlobalAgentPanel onSaved={onSaved} /> : mode === 'review' ? review : mode === 'info' && children}
      {/* 기록 칸은 다른 칸으로 가도 내려 두지 않는다 (RightSidebar.tsx와 같게: 고른 기록 · 펼친 것이 남는다) */}
      {records && <div className="rs-col" hidden={mode !== 'records'}>{records}</div>}
      {term.pane}
      <SideResize edge="right" />
    </aside>
  )
}

/** 문서가 없는 화면(홈 · 설정 · 피드백 · 새 대화 …)의 오른쪽 사이드바 (App.tsx): 에이전트와 이 화면의 정보(12/27 사용자 결정 「정보도 공통으로」, ScreenInfo.tsx).
 *  에이전트 화면(agentPage: 새 대화 · 중앙 · 대화 목록)에는 터미널도 있어 레일의 단추로 연다. 그 밖의 화면에서는 「터미널에서 실행」만 터미널로 연다(11/23).
 *  대화를 연 화면은 자기 칸을 쓴다(WorkAside.tsx). 폰은 예전 그대로다: 에이전트 화면은 터미널만, 그 밖은 에이전트만 */
export function AgentSideBody({ onSaved, agentPage, chatId, info }: { onSaved(m: string): void; agentPage?: boolean; chatId?: string; info: ReactNode }) {
  const phone = usePhone(), chosen = useRightMode()
  const chatRid = useChatRid(agentPage ? chatId : undefined)
  const term = useSideTerminal(phone && agentPage ? 'terminal' : chosen, chatRid, !agentPage)
  return <>
    {!term.on && !(phone && agentPage) && (chosen === 'info' && !phone ? info : <GlobalAgentPanel onSaved={onSaved} />)}
    {term.pane}
  </>
}

/**
 * 사이드바 아래 입력란 (11/30 시안 3절 안 A 「입력란 하나로 통일 + 보낼 곳 칩」): 대화 화면과 같은 입력란(Composer)이라 ＋ 메뉴 · 화면 고르기 ·
 * 그림 · 글머리 · 첨부 칩이 어디서나 같다. 왼쪽 아래 보낼 곳 칩으로 「중앙에게」(기본) · 「새 대화」를 고른다. 새 대화는 「새 대화」 입력란(프로젝트 고르기 ·
 * 권한 · 모델)을 그대로 쓰고, 중앙의 설정은 건드리지 않는다. 보낸 뒤 그 대화를 사이드바에서 연다
 */
type SideDest = 'central' | 'new'
function TalkToCentral({ onOpened }: { onOpened(id: string): void }) {
  const client = useQueryClient()
  const [dest, setDest] = useState<SideDest>(() => store.get<SideDest>(DEST_KEY, 'central'))
  const pickDest = (d: SideDest) => { setDest(d); store.set(DEST_KEY, d) }
  const central = useChatList().data?.chats.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)
  // 중앙을 열 때의 모델 · 노력: 입력란에서 바꾼 칸만 보내고(12/1), 나머지는 서버가 대화 기본 설정의 값으로 정한다
  const [start, setStart] = useState<{ model?: string; effort?: ChatEffort }>({})
  const kinds = useStartKinds(), shownStart = kinds ? kindStart(kinds, 'central', 'claude-code') : undefined
  const acc = useNewChatAccount('claude', 'central', (v) => setStart((o) => ({ ...o, ...(v.model && { model: v.model }), ...(v.effort && { effort: v.effort }) })))
  const chip = (
    <PopButton ui="보낼 곳" tip={t('보낼 곳', 'Send to')} pill label={<span className="ac-dest-text">{dest === 'central' ? t('중앙', 'Central') : t('새 대화', 'New conversation')} ▾</span>}>
      {(close) => ([['central', t('중앙에게', 'Send to Central'), t('질문 · 앱 고치기 · 프로젝트 작성을 한곳에서', 'Questions, app fixes and project writing in one place')], ['new', t('이 화면에서 새 대화', 'New conversation from here'), t('중앙을 거치지 않고 고른 프로젝트에서 바로', 'Straight in the chosen project, without Central')]] as const).map(([d, name, hint]) => (
        <button key={d} role="menuitemradio" aria-checked={dest === d} className={`ac-pop-item${dest === d ? ' on' : ''}`} onClick={() => { close(); pickDest(d) }}>
          <span className="ac-pop-check" aria-hidden>{dest === d ? Icon.check : null}</span>
          <span className="ac-pop-what"><span>{name}</span><span className="muted">{hint}</span></span>
        </button>))}
    </PopButton>
  )
  if (dest === 'new') return <div className="ac-side-talk" data-ui="중앙에게 말하기"><NewChat lead={chip} onCreated={(c) => onOpened(c.id)} /></div>
  const submit = async (m: ChatMessageBody) => {
    // 중앙이 있으면 그 대화로(그림 · 첨부 그대로), 없으면 열면서 첫 말 (첫 말에는 그림을 붙일 수 없다: 중앙 시작과 같음)
    if (!central && m.images?.length) throw new Error(t('중앙의 첫 말에는 그림을 붙일 수 없습니다. 연 뒤에 붙이세요', 'Images can be attached after Central opens'))
    const c = central ? await agentChatsApi.send(central.id, { ...m, view: screenLine() }) : await agentChatsApi.talk(m.text, screenLine(), { ...start, ...(acc.picked && { account: acc.picked }) }, m.attach)
    client.setQueryData(qk.agentChat(c.id), c)
    void client.invalidateQueries({ queryKey: qk.agentChatLists })
    onOpened(c.id)
    return true
  }
  return (
    <div className="ac-side-talk" data-ui="중앙에게 말하기">
      <Composer rid={CENTRAL_RID} keep="side:central" upTo={{ chat: central?.id }} agentFixed noTrust lead={chip}
        settings={central ? { trust: 'read', agent: 'claude', model: central.model, effort: central.effort, account: central.account ?? 'default', accountBy: central.accountBy ?? (central.account ? 'pick' : 'kind') } : { trust: 'read', agent: 'claude', model: start.model ?? shownStart?.model ?? CLAUDE_START_MODEL, effort: start.effort ?? shownStart?.effort ?? 'medium', ...acc.shown }}
        onSettings={(v) => { if (central) void agentChatsApi.settings(central.id, { ...(v.model && { model: v.model }), ...(v.effort && { effort: v.effort }), ...(v.account && { account: v.account }) }).then((c) => client.setQueryData(qk.agentChat(c.id), c), () => undefined); else acc.onSettings(v) }}
        onSubmit={submit} placeholder={t('중앙에게 말하기 · 붙여넣기 · 그림', 'Talk to Central · paste · images')} />
    </div>
  )
}
const DEST_KEY = 'rw-side-talk-dest'
