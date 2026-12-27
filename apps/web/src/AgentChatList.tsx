import { useMemo, useState, type ReactNode } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, type ChatRow } from './api'
import { newChatIn } from './agentPanelOpen'
import { ChatLine, useChatList, useProjects } from './AgentChats'
import { claimsOutside, OutsideLine, useSpecClaims } from './appdocs/claims'
import { RepoLine } from './ReposPage'
import { ALL, REPO_PAGE, STATE_GROUP, STATES, stateOf, targetName, useChatTarget, type ListState } from './agentChatGroups'
import { isUnseen } from './agentSeen'
import { CHATS_PAGE, ChatsLine } from './AgentChatsPage'
import { CENTRAL_PAGE, CentralLine } from './CentralChat'
import { OUTPUTS_PAGE, OutputsLine } from './OutputsInbox'
import { t } from './i18n'
import { Icon } from './icons'
import type { MoreItem } from './parts/MoreMenu'
import { go } from './router'
import { SideTabs } from './SectionToc'
import { store, strings } from './store'
import { EmptyBox } from './parts/Empty'
import { IconButton } from './parts/Button'

/**
 * 에이전트 화면 사이드바의 대화 목록 (11/20 시안 1절 추천안, 피드백 09:23 · 00:30):
 * 맨 위 머리줄(11/29 사용자 결정 안 A: 다른 사이드바와 같은 부품)에 「에이전트」와 새 대화 · 목록 · 목차 · ⋯(대상),
 * 그 아래 중앙 · 작업물(받은편지함, 12/8) · 대화 목록(12/16) · 저장소(12/23) 줄, 그 아래는 「다음에 누가 움직여야 하나」로 묶은 상태 묶음(내 차례 · 작업 중 · 대기 · 합치기 전 · 종료, 머리에 수와 접기. 종료는 처음에 접힘. 빈 묶음은 숨기되(11/29) 「작업 중」은 비어도 보인다, 12/27).
 * 여러 개 고르기 · 보관함은 12/16에 가운데 「대화 목록」 쪽(AgentChatsPage.tsx)으로 옮겼다. 그 전(10/28–12/15)에는 머리줄 ⋯ 「여러 개 보관」과 맨 아래 보관함 아이콘이 사이드바 안에서 했다
 */

const FOLD_KEY = 'rw-agent-fold-state'

export function AgentSide({ id, project }: { id?: string; project?: string }) {
  const listQuery = useChatList()
  const listed = listQuery.data
  const list = useMemo(() => (listed?.chats ?? []).filter((c) => c.rid !== CENTRAL_RID), [listed])
  const projects = useProjects()
  const { targets, at, setTarget, inTarget } = useChatTarget(list, listed?.app, projects)
  const [fold, setFoldState] = useState<string[]>(() => store.get<string[]>(FOLD_KEY, ['done'], strings))
  const toggle = (k: string) => { const v = fold.includes(k) ? fold.filter((x) => x !== k) : [...fold, k]; setFoldState(v); store.set(FOLD_KEY, v) }

  const live = list.filter((c) => !c.machine && !c.archived)
  const shown = list.filter((c) => !c.archived && inTarget(c))

  const newChat = () => { if (at === ALL || at === LIBRARY_RID || (at === APP_RID && !listed?.app)) go({ page: 'agent' }); else newChatIn(at) }
  const line = (c: ChatRow) => <ChatLine key={c.id} c={c} on={c.id === id} actions onOpen={() => go({ page: 'agent', id: c.id })} />

  /** 접는 묶음 하나: 머리(접기 › · 이름 · 수) */
  const group = (key: string, name: string, chats: ChatRow[], ui: string) => foldable(key, name, ui, chats.length,
    key === 'live' && !chats.length ? <div className="ac-line-meta">{t('지금 일하는 대화가 없습니다', 'No conversation is working now')}</div> : chats.map(line),
    chats.filter((c) => c.id === id || (key === 'done' && isUnseen(c))).map(line))
  /** rest: 접혀도 보이는 줄 (연 대화, 「종료」에서는 열어 보지 않은 끝도 12/27) */
  const foldable = (key: string, name: string, ui: string, n: number, lines: ReactNode, rest?: ReactNode) => {
    const open = !fold.includes(key)
    return (
      <div key={key} className="ac-group" data-ui={ui} data-ui-item={name}>
        <div className={`ac-group-h${open ? ' open' : ''}`}>
          <button className="ac-group-name" aria-expanded={open} onClick={() => toggle(key)} title={name}>
            <span className="tree-chev" aria-hidden><span>›</span></span>
            <span className="label">{name}</span>
            <span className="n">{n}</span>
          </button>
        </div>
        {open ? lines : rest}
      </div>
    )
  }

  // 프로젝트의 주 대화 (12/15 사용자): 상태 묶음 위 「주 대화」 묶음에 고정한다. 상태는 줄의 점으로 보인다
  const mains = shown.filter((c) => c.main && !c.machine).sort((a, b) => a.title.localeCompare(b.title))
  const byState = (s: ListState) => shown.filter((c) => stateOf(c) === s && !mains.includes(c)).sort(s === 'queued' ? (a, b) => (a.queue ?? 99) - (b.queue ?? 99) : (a, b) => b.updated.localeCompare(a.updated))

  const atName = targetName(at, projects)
  // 머리줄 (11/30 피드백 08:51 시안 2절 안 B): 주 행동 「새 대화」 하나만 보이고, 대상(거르기)은 맨 끝 ⋯ 안. 대상으로 거르는 중이면 ⋯에 불
  const actions = <IconButton sm className="tip-end" data-ui="새 대화 아이콘" data-tip={t('새 대화', 'New conversation')} aria-label={at === ALL ? t('새 대화', 'New conversation') : t(`${atName}에서 새 대화`, `New conversation in ${atName}`)} aria-current={!id ? 'page' : undefined} onClick={newChat}>{Icon.compose}</IconButton>
  const more: MoreItem[] = targets.map((r, i): MoreItem => ({
    label: targetName(r, projects), radio: { group: 'target', ui: '대상 메뉴' }, checked: r === at, note: String((r === ALL ? live : live.filter((c) => c.rid === r)).length),
    divider: i === 1 || r === LIBRARY_RID || (i > 1 && targets[i - 1] === APP_RID), ui: '대화 대상', onClick: () => setTarget(r),
  }))
  // 「작업 중」은 비어도 보인다 (12/27): 숨기면 일하는 대화가 없는 것인지 안 보이는 것인지 알 수 없다. 대화가 하나도 없으면 아래의 빈 상자가 말한다
  const states = STATES.filter((s) => byState(s).length || (s === 'live' && shown.length > 0))
  // 앱 밖 에이전트가 맡은 명세 (명세 133): 앱 저장소의 일이라 「전체」와 「앱 수정」에서 보인다. 대화는 여기에 없어 줄은 그 명세로 간다
  const claims = useSpecClaims(), outside = at === ALL || at === APP_RID ? claimsOutside(claims) : []

  return (
    <SideTabs label={t('에이전트', 'Agents')} actions={actions} more={more} moreOn={at !== ALL}>
      <div className="set-side ac-list" data-ui="대화 목록">
        {(listed?.app || listed?.chats.some((c) => c.rid === CENTRAL_RID)) && <CentralLine row={listed?.chats.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)} on={id === CENTRAL_PAGE || listed?.chats.some((c) => c.id === id && c.rid === CENTRAL_RID) === true} />}
        {/* 작업물 받은편지함 (12/8, 12/2 시안 F 안 A): 중앙 바로 아래. 모든 프로젝트의 기다림 수 */}
        <OutputsLine on={id === OUTPUTS_PAGE} />
        {/* 대화 목록 (12/16 사용자 결정): 모든 대화를 가운데에서 보고 여러 개 보관 · 지우기, 보관함도 그 쪽의 버튼 */}
        <ChatsLine on={id === CHATS_PAGE} />
        {/* 저장소 (12/23, 시안 A): 고른 대상이나 연 대화의 프로젝트가 GitHub와 같은지. 누르면 그 저장소가 가운데에 */}
        <RepoLine on={id === REPO_PAGE} shown={project} at={at} chatRid={list.find((c) => c.id === id)?.rid} />
        {/* 목록을 받지 못했으면 빈 묶음("답할 대화가 없습니다") 대신 이유를 보인다 (11/21) */}
        {listQuery.error && !listed ? <EmptyBox>{t(`대화 목록을 불러오지 못했습니다: ${listQuery.error.message}`, `Could not load conversations: ${listQuery.error.message}`)}</EmptyBox>
          /* 빈 묶음은 숨긴다 (11/29 안 A): 대화가 생기면 그 묶음이 나타난다 */
          : states.length || mains.length || outside.length ? <>{mains.length > 0 && group('main', t('주 대화', 'Main'), mains, '주 대화 묶음')}{states.map((s) => group(s, STATE_GROUP[s], byState(s), '상태 묶음'))}{outside.length > 0 && foldable('outside', t('앱 밖', 'Outside the app'), '앱 밖 묶음', outside.length, outside.map((c) => <OutsideLine key={`${c.pr}${c.spec}`} claim={c} />))}</> : listed && <EmptyBox>{at === ALL ? t('아직 대화가 없습니다', 'No conversations yet') : t(`${atName}의 대화가 없습니다`, `No conversations in ${atName}`)}</EmptyBox>}
      </div>
    </SideTabs>
  )
}
